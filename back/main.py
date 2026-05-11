"""FastAPI entrypoint.

Endpoints
---------
POST /api/sessions                   create session, parse uploaded file
POST /api/sessions/{sid}/run         start the LangGraph workflow (background)
GET  /api/sessions/{sid}/events      SSE stream of progress events
GET  /api/sessions/{sid}             session metadata
GET  /api/sessions/{sid}/raw         raw rows
GET  /api/sessions/{sid}/results     all agent + discussion + final results
POST /api/sessions/{sid}/qa          ask the orchestrator a question
"""
from __future__ import annotations
import asyncio
import csv
import io
import json
import logging
import re
import uuid
from typing import Any

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from ai import prompts
from ai.graph import build_graph
from ai.llm import LLMClient, normalize_model, provider_from_label
from back import storage

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("qual")

app = FastAPI(title="Qualitative Analysis (Six Hats × LangGraph)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

storage.init_db()

# In-memory per-session state: API key (never persisted) + event queue + status
_SESSIONS: dict[str, dict[str, Any]] = {}


def _session_state(sid: str) -> dict[str, Any]:
    s = _SESSIONS.get(sid)
    if not s:
        raise HTTPException(404, "session not found in memory; please re-upload")
    return s


# ── Models ───────────────────────────────────────────────────────────────────
class CreateSessionBody(BaseModel):
    provider: str            # "openai" | "anthropic" | "gemini"
    model_label: str         # UI label e.g. "OpenAI GPT-4o"
    api_key: str
    file_name: str
    file_text: str           # raw file contents (csv/txt) sent inline


class QABody(BaseModel):
    question: str


class ResumeBody(BaseModel):
    """Re-attach to an existing session (from DB) and continue with a possibly
    different model/key. Used to recover a half-finished run cheaply."""
    provider: str
    model_label: str
    api_key: str


# ── File parsing ─────────────────────────────────────────────────────────────
def parse_file(name: str, text: str) -> list[dict]:
    """Return [{speaker, text}] from JSONL, CSV, or TXT.

    JSONL: each line is {transcript_id, turns:[{role, content}]}
           extracts only user turns, filters < 10 words.
    CSV transcript_id/text: full transcript per row, extracts User: turns.
    CSV speaker/text: one utterance per row.
    TXT: one utterance per line.
    """
    name_lower = (name or "").lower()

    # ── JSONL: one transcript object per line ────────────────────────────
    if name_lower.endswith(".jsonl"):
        out = []
        for line in text.splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            transcript_id = obj.get("transcript_id") or None
            for t in (obj.get("turns") or []):
                if t.get("role") != "user":
                    continue
                content = (t.get("content") or "").strip()
                if content and len(content.split()) >= 10:
                    out.append({"speaker": transcript_id, "text": content})
        return out

    if name_lower.endswith(".csv"):
        reader = csv.reader(io.StringIO(text))
        rows = list(reader)
        if not rows:
            return []
        header = [c.strip().lower() for c in rows[0]]
        body = rows[1:] if len(rows) > 1 else []

        # ── Interview transcript format: transcript_id + text ────────────
        if "transcript_id" in header and "text" in header:
            tid_i = header.index("transcript_id")
            txt_i = header.index("text")
            out = []
            for r in body:
                if not r or txt_i >= len(r):
                    continue
                transcript_id = r[tid_i].strip() if tid_i < len(r) else ""
                full_text = r[txt_i]
                # Extract participant (User:) turns only
                turns = re.findall(
                    r'User:\s*(.*?)(?=\n\n(?:Assistant|AI|User):|$)',
                    full_text,
                    re.DOTALL,
                )
                for turn in turns:
                    turn = turn.strip()
                    # Skip short non-substantive responses (greetings, consent phrases)
                    if turn and len(turn.split()) >= 10:
                        out.append({"speaker": transcript_id or None, "text": turn})
            return out

        # ── Standard utterance-per-row format ───────────────────────────
        si = header.index("speaker") if "speaker" in header else 0
        ti = header.index("text") if "text" in header else (1 if len(header) > 1 else 0)
        out = []
        for r in body:
            if not r:
                continue
            spk = r[si].strip() if si < len(r) else ""
            txt = r[ti].strip() if ti < len(r) else r[0].strip()
            if txt:
                out.append({"speaker": spk or None, "text": txt})
        return out

    # ── TXT fallback: one utterance per non-empty line ───────────────────
    out = []
    for ln in text.splitlines():
        ln = ln.strip()
        if not ln:
            continue
        if ":" in ln[:8]:
            spk, _, body = ln.partition(":")
            out.append({"speaker": spk.strip(), "text": body.strip()})
        else:
            out.append({"speaker": None, "text": ln})
    return out


# ── SSE emitter wiring ───────────────────────────────────────────────────────
def make_emitter(sid: str):
    async def emit(event: str, payload: dict) -> None:
        s = _SESSIONS.get(sid)
        if not s:
            return
        q: asyncio.Queue = s["events"]
        await q.put({"event": event, "data": payload})
    return emit


# ── Endpoints ────────────────────────────────────────────────────────────────
@app.post("/api/sessions")
async def create_session(body: CreateSessionBody):
    raw_rows = parse_file(body.file_name, body.file_text)
    if not raw_rows:
        raise HTTPException(400, "could not parse any rows from the uploaded file")

    provider = body.provider or provider_from_label(body.model_label)
    if provider not in ("openai", "anthropic", "gemini", "ollama"):
        raise HTTPException(400, f"unknown provider: {provider}")
    if provider != "ollama" and not body.api_key.strip():
        raise HTTPException(400, "api_key is required")

    model_id = normalize_model(provider, body.model_label)
    sid = uuid.uuid4().hex[:12]

    raw_with_idx = [{"idx": i + 1, **r} for i, r in enumerate(raw_rows)]
    storage.create_session(sid, provider, body.model_label, model_id, body.file_name, raw_rows)
    _SESSIONS[sid] = {
        "api_key": body.api_key,
        "provider": provider,
        "model_id": model_id,
        "events": asyncio.Queue(maxsize=1024),
        "raw": raw_with_idx,
        "task": None,
    }
    log.info("session %s created (%s / %s, %d rows)", sid, provider, model_id, len(raw_rows))
    return {"session_id": sid, "row_count": len(raw_rows), "raw": raw_with_idx}


@app.post("/api/sessions/{sid}/resume")
async def resume_session(sid: str, body: ResumeBody):
    """Pick up a session from DB and continue from the first unfinished step.

    Loads previously saved agent_results / discussion / final from SQLite,
    rebuilds in-memory state, and runs the LangGraph from that point.
    """
    db = storage.get_session(sid)
    if not db:
        raise HTTPException(404, "session not found in DB")
    raw = storage.get_raw(sid)
    if not raw:
        raise HTTPException(400, "session has no raw data")

    provider = body.provider or provider_from_label(body.model_label)
    if provider not in ("openai", "anthropic", "gemini", "ollama"):
        raise HTTPException(400, f"unknown provider: {provider}")
    if provider != "ollama" and not body.api_key.strip():
        raise HTTPException(400, "api_key is required")
    model_id = normalize_model(provider, body.model_label)

    raw_with_idx = [{"idx": r["idx"], "speaker": r.get("speaker"), "text": r["text"]} for r in raw]

    # Reconstruct per-hat results that have been saved. Steps 1..4 saved as
    # JSON payloads; we feed the same shapes back in.
    saved = storage.get_agent_results(sid)
    by_step: dict[int, dict[str, Any]] = {}
    for row in saved:
        by_step.setdefault(row["step"], {})[row["hat"]] = row["payload"]

    # Step numbering: 1=neutral_codes (hat="neutral"), 2=hat_themes
    state: dict[str, Any] = {"session_id": sid, "raw": raw_with_idx}
    if "neutral" in by_step.get(1, {}):
        state["neutral_codes"] = by_step[1]["neutral"].get("codes", [])
    if all(h in by_step.get(2, {}) for h in prompts.HATS):
        state["hat_themes"] = by_step[2]
    state["discussion"] = storage.get_discussion(sid) or []

    _SESSIONS[sid] = {
        "api_key": body.api_key,
        "provider": provider,
        "model_id": model_id,
        "events": asyncio.Queue(maxsize=1024),
        "raw": raw_with_idx,
        "task": None,
    }
    s = _SESSIONS[sid]
    llm = LLMClient(provider, body.api_key, model_id)
    emit = make_emitter(sid)
    graph = build_graph(llm, emit)

    async def go():
        storage.set_status(sid, "running")
        try:
            await emit("started", {"session_id": sid, "resumed": True})
            await graph.ainvoke(state)
            storage.set_status(sid, "done")
            await emit("done", {})
        except Exception as e:
            log.exception("resume failed for %s", sid)
            storage.set_status(sid, "error", str(e))
            await emit("error", {"message": str(e)})
        finally:
            await s["events"].put(None)

    s["task"] = asyncio.create_task(go())
    completed = sorted(by_step.keys())
    return {"status": "resumed", "completed_steps": completed, "model": model_id}


@app.post("/api/sessions/{sid}/run")
async def run_session(sid: str):
    s = _session_state(sid)
    if s.get("task") and not s["task"].done():
        return {"status": "already_running"}

    llm = LLMClient(s["provider"], s["api_key"], s["model_id"])
    emit = make_emitter(sid)
    graph = build_graph(llm, emit)

    async def go():
        storage.set_status(sid, "running")
        try:
            await emit("started", {"session_id": sid})
            await graph.ainvoke({"session_id": sid, "raw": s["raw"]})
            storage.set_status(sid, "done")
            await emit("done", {})
        except Exception as e:
            log.exception("workflow failed for %s", sid)
            storage.set_status(sid, "error", str(e))
            await emit("error", {"message": str(e)})
        finally:
            # Sentinel so the SSE stream can close cleanly
            await s["events"].put(None)

    s["task"] = asyncio.create_task(go())
    return {"status": "started"}


@app.get("/api/sessions/{sid}/events")
async def stream_events(sid: str, request: Request):
    s = _session_state(sid)
    q: asyncio.Queue = s["events"]

    async def gen():
        # Optionally: replay a hello so the client knows we're connected
        yield f"event: hello\ndata: {json.dumps({'session_id': sid})}\n\n"
        while True:
            if await request.is_disconnected():
                break
            try:
                item = await asyncio.wait_for(q.get(), timeout=15.0)
            except asyncio.TimeoutError:
                # keepalive
                yield ": keepalive\n\n"
                continue
            if item is None:
                yield "event: close\ndata: {}\n\n"
                break
            payload = json.dumps(item["data"], ensure_ascii=False)
            yield f"event: {item['event']}\ndata: {payload}\n\n"

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/sessions/{sid}")
async def get_session(sid: str):
    row = storage.get_session(sid)
    if not row:
        raise HTTPException(404, "session not found")
    return row


@app.get("/api/sessions/{sid}/raw")
async def get_raw(sid: str):
    if not storage.get_session(sid):
        raise HTTPException(404, "session not found")
    return storage.get_raw(sid)


@app.get("/api/sessions/{sid}/results")
async def get_results(sid: str):
    if not storage.get_session(sid):
        raise HTTPException(404, "session not found")
    return {
        "agent_results": storage.get_agent_results(sid),
        "discussion": storage.get_discussion(sid),
        "final": storage.get_final(sid),
        "qa": storage.get_qa(sid),
    }


@app.post("/api/sessions/{sid}/qa")
async def ask_qa(sid: str, body: QABody):
    s = _session_state(sid)
    final = storage.get_final(sid)
    if not final:
        raise HTTPException(400, "analysis not finished yet")
    raw = storage.get_raw(sid)
    history = storage.get_qa(sid)
    storage.save_qa(sid, "user", body.question)

    llm = LLMClient(s["provider"], s["api_key"], s["model_id"])
    sys, usr = prompts.qa(body.question, final, raw, history)
    out = await llm.json(sys, usr, max_tokens=1200)
    answer = out.get("answer", "")
    citations = out.get("citations", []) or []
    storage.save_qa(sid, "assistant", answer, citations)
    return {"answer": answer, "citations": citations}


@app.get("/api")
async def api_root():
    return {"ok": True, "service": "qualitative-analysis"}


# ── Static frontend — serve the entire frontend/ directory.
# API routes registered above take priority over this catch-all mount.
_FRONT_DIR = Path(__file__).resolve().parent.parent / "front"

app.mount("/", StaticFiles(directory=str(_FRONT_DIR), html=True), name="frontend")
