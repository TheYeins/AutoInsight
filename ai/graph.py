"""LangGraph workflow — 4-step pipeline.

Step 1 — Neutral Coding   : single-pass hat-neutral coding of all utterances (chunked)
Step 2 — Hat Theme Build  : 5 hats each interpret shared codes → themes
Step 3 — Discussion       : Prep → Sequential Floor (each hat presents, others react, rebuttal, Blue synthesis)
Step 4 — Orchestration    : final synthesis

API call count (scientists ~1160 utterances, CHUNK_SIZE=50):
  Step 1: ~23 chunks
  Step 2: 5
  Step 3: 5 prep (parallel) + 5×(1 present + 4 react parallel + 1 rebuttal) + 1 synthesis = ~36
  Step 4: 1
  Total: ~65
"""
from __future__ import annotations
import asyncio
import logging
from typing import Any, Awaitable, Callable, TypedDict

from langgraph.graph import StateGraph, END

from . import prompts
from .llm import LLMClient
from back import storage

log = logging.getLogger(__name__)

CODING_CHUNK_SIZE = 50

Emitter = Callable[[str, dict], Awaitable[None]]


class GraphState(TypedDict, total=False):
    session_id: str
    raw: list[dict]
    neutral_codes: list[dict]       # all codes from neutral coding
    hat_themes: dict[str, dict]     # hat -> {themes: [...]}
    discussion: list[dict]          # [{round, hat, role, text}] — role: prep|present|react|rebuttal|synthesis
    final: dict


def build_graph(llm: LLMClient, emit: Emitter):

    async def _run_hats(coro_fn, *, step_label: str, step_num: int) -> dict[str, Any]:
        await emit("step", {"step": step_num, "label": step_label})
        results: dict[str, Any] = {}
        for hat in prompts.HATS:
            await emit("agent_progress", {"hat": hat, "step": step_num, "status": "running"})
            try:
                result = await coro_fn(hat)
            except Exception as e:
                log.exception("hat %s step %s failed", hat, step_num)
                await emit("agent_progress", {"hat": hat, "step": step_num, "status": "error", "error": str(e)})
                raise
            await emit("agent_result", {"hat": hat, "step": step_num, "result": result})
            results[hat] = result
        return results

    def _collect_raw_ids(themes: list[dict]) -> set[int]:
        ids: set[int] = set()
        for t in (themes or []):
            ids.update(t.get("raw_ids") or [])
            for eq in (t.get("evidence_quotes") or []):
                rid = eq.get("raw_id")
                if rid:
                    ids.add(rid)
        return ids

    def _get_relevant_raw(raw: list[dict], ids: set[int]) -> list[dict]:
        return [r for r in raw if r["idx"] in ids]

    def _fallback_highlight(quote: str) -> str:
        """Extract a short key phrase from the quote when highlight is missing."""
        if not quote:
            return ""
        # Take up to 40 chars, trim to last complete word
        if len(quote) <= 40:
            return quote
        trimmed = quote[:40]
        last_space = trimmed.rfind(" ")
        return trimmed[:last_space] if last_space > 0 else trimmed

    def _validate_codes(codes: list[dict], raw: list[dict]) -> list[dict]:
        """Validate quote is verbatim substring of raw text; highlight is substring of quote.
        Fills in a fallback highlight from the quote when the field is missing."""
        raw_by_id = {r["idx"]: r["text"] for r in raw}
        for code in (codes or []):
            rid = code.get("raw_id")
            quote = code.get("quote") or ""
            highlight = code.get("highlight") or ""
            if not rid or rid not in raw_by_id:
                continue
            if quote and quote not in raw_by_id[rid]:
                code["quote"] = None
                code["highlight"] = None
                continue
            if highlight and quote and highlight not in quote:
                code["highlight"] = None
            if quote and not code.get("highlight"):
                code["highlight"] = _fallback_highlight(quote)
        return codes

    def _fix_quotes_final(themes: list[dict], raw: list[dict]) -> list[dict]:
        """Validate supporting_quotes in the orchestration output.
        Fills in a fallback highlight from the quote when the field is missing."""
        raw_by_id = {r["idx"]: r["text"] for r in raw}
        for theme in (themes or []):
            for sq in (theme.get("supporting_quotes") or []):
                rid = sq.get("raw_id")
                quote = sq.get("quote") or ""
                highlight = sq.get("highlight") or ""
                if not rid or rid not in raw_by_id:
                    continue
                if quote and quote not in raw_by_id[rid]:
                    sq["quote"] = None
                    sq["highlight"] = None
                    continue
                if highlight and quote and highlight not in quote:
                    sq["highlight"] = None
                if quote and not sq.get("highlight"):
                    sq["highlight"] = _fallback_highlight(quote)
        return themes

    # ── Node 1: Neutral Coding ───────────────────────────────────────────
    async def node_neutral_coding(state: GraphState) -> dict:
        existing = state.get("neutral_codes")
        if existing is not None:
            await emit("step", {"step": 1, "label": "Neutral Coding (resumed)"})
            await emit("agent_progress", {"hat": "neutral", "step": 1, "status": "done"})
            await emit("agent_result", {"hat": "neutral", "step": 1, "result": {"codes": existing}})
            return {"neutral_codes": existing}

        sid = state["session_id"]
        raw = state["raw"]
        chunks = [raw[i:i + CODING_CHUNK_SIZE] for i in range(0, len(raw), CODING_CHUNK_SIZE)]
        n_chunks = len(chunks)

        await emit("step", {"step": 1, "label": f"Neutral Coding ({n_chunks} chunks)"})
        await emit("agent_progress", {"hat": "neutral", "step": 1, "status": "running"})

        all_codes: list[dict] = []
        for i, chunk in enumerate(chunks):
            log.info("neutral coding chunk %d/%d …", i + 1, n_chunks)
            try:
                sys, usr = prompts.neutral_coding_chunk(chunk)
                out = await llm.json(sys, usr, max_tokens=1500)
                all_codes.extend(out.get("codes", []) or [])
                log.info("neutral coding chunk %d/%d done (%d codes so far)", i + 1, n_chunks, len(all_codes))
            except Exception as e:
                log.warning("neutral coding chunk %d/%d failed (skipping): %s", i + 1, n_chunks, e)

        all_codes = _validate_codes(all_codes, raw)

        # Remove only exact duplicates (same raw_id + same code label) from chunk overlap.
        seen: set[tuple] = set()
        deduped: list[dict] = []
        for code in all_codes:
            key = (code.get("raw_id"), (code.get("code") or "").lower().strip())
            if key not in seen:
                seen.add(key)
                deduped.append(code)
        all_codes = deduped

        storage.save_agent_result(sid, "neutral", 1, {"codes": all_codes})
        await emit("agent_result", {"hat": "neutral", "step": 1, "result": {"codes": all_codes}})
        log.info("neutral coding complete: %d codes from %d chunks", len(all_codes), n_chunks)
        return {"neutral_codes": all_codes}

    # ── Node 2: Hat Theme Building ───────────────────────────────────────
    async def node_hat_themes(state: GraphState) -> dict:
        existing = state.get("hat_themes") or {}
        if all(h in existing for h in prompts.HATS):
            await emit("step", {"step": 2, "label": "Hat Theme Building (resumed)"})
            for h in prompts.HATS:
                await emit("agent_progress", {"hat": h, "step": 2, "status": "done"})
                await emit("agent_result", {"hat": h, "step": 2, "result": existing[h]})
            return {"hat_themes": existing}

        sid = state["session_id"]
        neutral_codes = state["neutral_codes"]

        async def one(hat: str):
            sys, usr = prompts.hat_theme_build(hat, neutral_codes)
            out = await llm.json(sys, usr, max_tokens=4000)
            storage.save_agent_result(sid, hat, 2, out)
            return out

        results = await _run_hats(one, step_label="Hat Theme Building", step_num=2)
        return {"hat_themes": results}

    # ── Node 3: Discussion (Prep → Sequential Floor) ────────────────────
    async def node_discussion(state: GraphState) -> dict:
        sid = state["session_id"]
        hat_themes = state["hat_themes"]
        summaries = {h: hat_themes[h].get("themes", []) for h in prompts.HATS}
        history: list[dict] = []

        await emit("step", {"step": 3, "label": "Discussion"})

        # Phase 1: Prep (parallel) ──────────────────────────────────────
        await emit("discussion_round", {"round": 0, "label": "Preparation"})

        async def do_prep(hat: str) -> tuple[str, dict]:
            sys, usr = prompts.hat_prep(hat, summaries)
            out = await llm.json(sys, usr, max_tokens=800)
            return hat, out

        prep_pairs = await asyncio.gather(*[do_prep(h) for h in prompts.HATS])
        prep_results: dict[str, dict] = {}
        for hat, result in prep_pairs:
            prep_results[hat] = result
            await emit("discussion_message", {"round": 0, "hat": hat, "role": "prep", "text": result})

        # Phase 2: Sequential floor (each hat presents → others react → rebuttal)
        for turn, presenting_hat in enumerate(prompts.HATS, start=1):
            await emit("discussion_round", {"round": turn, "label": f"{presenting_hat.capitalize()} Hat's floor"})

            # Present
            sys, usr = prompts.hat_present(presenting_hat, prep_results[presenting_hat], summaries)
            presentation_out = await llm.json(sys, usr, max_tokens=800)
            presentation_text = presentation_out.get("text", "")
            storage.save_discussion(sid, turn, presenting_hat, presentation_text)
            history.append({"round": turn, "hat": presenting_hat, "role": "present", "text": presentation_text})
            await emit("discussion_message", {"round": turn, "hat": presenting_hat, "role": "present", "text": presentation_text})

            # React (parallel — all other hats simultaneously)
            other_hats = [h for h in prompts.HATS if h != presenting_hat]

            async def do_react(hat: str) -> tuple[str, str]:
                sys, usr = prompts.hat_react(hat, presenting_hat, presentation_text, summaries, history)
                out = await llm.json(sys, usr, max_tokens=600)
                return hat, out.get("text", "")

            reaction_pairs = await asyncio.gather(*[do_react(h) for h in other_hats])
            reactions: list[dict] = []
            for hat, text in reaction_pairs:
                storage.save_discussion(sid, turn, hat, text)
                history.append({"round": turn, "hat": hat, "role": "react", "text": text})
                await emit("discussion_message", {"round": turn, "hat": hat, "role": "react", "text": text})
                reactions.append({"hat": hat, "text": text})

            # Rebuttal
            sys, usr = prompts.hat_rebuttal(presenting_hat, presentation_text, reactions)
            rebuttal_out = await llm.json(sys, usr, max_tokens=400)
            rebuttal_text = rebuttal_out.get("text", "")
            storage.save_discussion(sid, turn, presenting_hat, rebuttal_text)
            history.append({"round": turn, "hat": presenting_hat, "role": "rebuttal", "text": rebuttal_text})
            await emit("discussion_message", {"round": turn, "hat": presenting_hat, "role": "rebuttal", "text": rebuttal_text})

        # Phase 3: Blue synthesis
        await emit("discussion_round", {"round": 99, "label": "Blue synthesis"})
        sys, usr = prompts.blue_discussion_synthesis(history)
        synthesis_out = await llm.json(sys, usr, max_tokens=800)
        synthesis_text = synthesis_out.get("text", "")
        storage.save_discussion(sid, 99, "blue", synthesis_text)
        history.append({"round": 99, "hat": "blue", "role": "synthesis", "text": synthesis_text})
        await emit("discussion_message", {"round": 99, "hat": "blue", "role": "synthesis", "text": synthesis_text})

        return {"discussion": history}

    # ── Node 4: Orchestration ────────────────────────────────────────────
    async def node_orchestrate(state: GraphState) -> dict:
        sid = state["session_id"]
        raw = state["raw"]
        hat_themes = state["hat_themes"]
        summaries = {h: hat_themes[h].get("themes", []) for h in prompts.HATS}
        discussion = state["discussion"]

        all_ids: set[int] = set()
        for h in prompts.HATS:
            all_ids.update(_collect_raw_ids(hat_themes[h].get("themes", [])))
        relevant_raw = _get_relevant_raw(raw, all_ids) if all_ids else raw[:50]

        await emit("step", {"step": 4, "label": "Orchestration"})
        sys, usr = prompts.orchestrate(summaries, discussion, relevant_raw)
        out = await llm.json(sys, usr, max_tokens=3000)
        out["themes"] = _fix_quotes_final(out.get("themes", []), raw)
        storage.save_final(sid, out)
        await emit("final_result", out)
        return {"final": out}

    g = StateGraph(GraphState)
    g.add_node("step_neutral_coding", node_neutral_coding)
    g.add_node("step_hat_themes", node_hat_themes)
    g.add_node("step_discussion", node_discussion)
    g.add_node("step_orchestrate", node_orchestrate)

    g.set_entry_point("step_neutral_coding")
    g.add_edge("step_neutral_coding", "step_hat_themes")
    g.add_edge("step_hat_themes", "step_discussion")
    g.add_edge("step_discussion", "step_orchestrate")
    g.add_edge("step_orchestrate", END)

    return g.compile()
