"""Prompts for neutral coding, hat theme building, discussion, and orchestration.

Pipeline:
  Step 1 — Neutral Coding   : single-pass, hat-neutral, produces codes with quote + highlight
  Step 2 — Hat Theme Build  : each hat interprets the shared code list into themes
  Step 3 — Discussion       : Prep → Sequential Floor (present / react / rebuttal) → Blue synthesis
  Step 4 — Orchestration    : final synthesis
"""
from __future__ import annotations
import json

HATS = ["red", "yellow", "green", "black", "white"]

LANGUAGE_NOTE = (
    "\n\n[Language] The interview data is in English. "
    "All your output — labels, descriptions, codes, quotes, rationale — must be in English."
)

JSON_ESCAPE_NOTE = (
    '\n\n[JSON rules] If a quote contains double-quotes ("), escape them with backslash (\\"). '
    "Use \\n for newlines inside strings. "
    "Output a single JSON object only — no markdown fences, no commentary outside the JSON."
)

OUTPUT_SIZE_NOTE = (
    "\n\n[Output size] Limit themes to 3–6. "
    "evidence_quotes: one entry per raw_id cited, "
    "quote ≤ 150 chars verbatim, highlight ≤ 40 chars (key phrase within quote)."
)

HAT_PERSONA = {
    "red": (
        "You are the Red Hat in Six Thinking Hats. Focus on emotions, intuition, and gut reactions. "
        "Surface emotional tension, ambivalence, and affective cues in the participants' language."
    ),
    "yellow": (
        "You are the Yellow Hat in Six Thinking Hats. Focus on optimism, benefits, and opportunities. "
        "Highlight possibilities, utility, and positive change visible in the data."
    ),
    "green": (
        "You are the Green Hat in Six Thinking Hats. Focus on creativity and new possibilities. "
        "Offer interpretations that break existing frames, propose alternative groupings, "
        "and suggest novel theme candidates."
    ),
    "black": (
        "You are the Black Hat in Six Thinking Hats. Focus on critique, risks, and weaknesses. "
        "Identify data limitations, contradictions, tensions, and potential sampling biases."
    ),
    "white": (
        "You are the White Hat in Six Thinking Hats. Focus on facts, frequency, and neutral data. "
        "Catalogue directly observable information, explicit statements, and measurable patterns."
    ),
}

BLUE_PERSONA = (
    "You are the Blue Hat in Six Thinking Hats — the facilitator and process manager. "
    "While the five hats each advocate their perspective, you maintain the meta-view: "
    "setting the agenda, synthesising contributions, surfacing conflict points, "
    "and steering the next question."
)


def _raw_block(raw: list[dict], *, ids: list[int] | None = None) -> str:
    rows = raw if ids is None else [r for r in raw if r["idx"] in set(ids)]
    return "\n".join(
        f"[id={r['idx']}] {r.get('speaker') or 'Anonymous'}: {r['text']}" for r in rows
    )


def _summarize_themes(themes: list[dict]) -> list[dict]:
    """Slim representation for discussion and orchestration inputs — keeps all raw_ids."""
    out = []
    for t in themes or []:
        out.append({
            "label": t.get("label"),
            "description": t.get("description") or "",
            "raw_ids": t.get("raw_ids") or [],
        })
    return out


# ── Step 1: Neutral Coding (chunked, no hat persona) ─────────────────────────
def neutral_coding_chunk(raw_chunk: list[dict]) -> tuple[str, str]:
    system = (
        "You are a thorough qualitative researcher performing open coding. "
        "Assign short, descriptive codes to every substantive segment in the data below. "
        "Apply no particular theoretical lens — be comprehensive and neutral. "
        "For each code provide: "
        "  • raw_id: the utterance id "
        "  • quote: verbatim excerpt copied word-for-word from that utterance (≤ 150 chars) "
        "  • highlight: the single most important phrase within the quote (≤ 40 chars, "
        "    must be a substring of quote) — the core of what this code captures "
        "  • rationale: why this segment was coded this way "
        "Respond in JSON only. Format: "
        '{"codes": [{"code": "short label", "raw_id": 1, '
        '"quote": "verbatim excerpt", "highlight": "key phrase", "rationale": "..."}]}'
    ) + LANGUAGE_NOTE + JSON_ESCAPE_NOTE
    user = "[Data chunk — code every substantive segment]\n" + _raw_block(raw_chunk)
    return system, user



# ── Step 2: Hat Theme Building (replaces Searching + Reviewing) ──────────────
def hat_theme_build(hat: str, neutral_codes: list[dict]) -> tuple[str, str]:
    system = HAT_PERSONA[hat] + LANGUAGE_NOTE + (
        "\n\nA neutral researcher has coded the full interview dataset. "
        "Your task: "
        "(1) Select the codes most relevant to your hat's perspective. "
        "(2) Group them into 3–6 themes that reflect your unique viewpoint. "
        "(3) For evidence_quotes, copy the quote and highlight fields from the neutral codes "
        "    exactly as-is — do not change a single character. "
        "\nRules: "
        "A theme needs at least 2 distinct raw_ids to be included — discard thin ones. "
        "raw_ids: list every raw_id whose code supports this theme. "
        "\nRespond in JSON only. Format: "
        '{"themes": [{"label": "...", "description": "...", '
        '"raw_ids": [1,2,...], '
        '"supporting_codes": ["code label", ...], '
        '"evidence_quotes": [{"raw_id": 1, '
        '"quote": "exact copy from neutral codes", '
        '"highlight": "exact copy from neutral codes"}], '
        '"confidence": 0.0}]}'
    ) + JSON_ESCAPE_NOTE + OUTPUT_SIZE_NOTE
    user = (
        "[Neutral codes from the full dataset — interpret and group from your hat's perspective]\n"
        + json.dumps(neutral_codes, ensure_ascii=False, indent=2)
    )
    return system, user


# ── Discussion: Prep → Sequential Floor ──────────────────────────────────────
_ROLE_TAG = {
    "prep": "[PREP]",
    "present": "[PRESENTS]",
    "react": "[REACTS]",
    "rebuttal": "[REBUTS]",
    "synthesis": "[SYNTHESIS]",
}


def _trim_history(history: list[dict], n: int = 100) -> str:
    if not history:
        return "(Discussion has not started yet)"
    tail = history[-n:]
    lines = []
    for m in tail:
        tag = _ROLE_TAG.get(m.get("role", ""), "")
        lines.append(f"[{m['hat'].upper()}{tag}] {m['text']}")
    return "\n".join(lines)


def _slim_summaries(hat_summaries: dict[str, list[dict]]) -> str:
    return json.dumps(
        {h: _summarize_themes(ts) for h, ts in hat_summaries.items()},
        ensure_ascii=False,
    )


def hat_prep(hat: str, hat_summaries: dict[str, list[dict]]) -> tuple[str, str]:
    system = HAT_PERSONA[hat] + LANGUAGE_NOTE + (
        "\n\nBefore the group discussion, review all five hats' theme analyses and prepare your position. "
        "(1) What is the single most important argument your perspective adds to the analysis? "
        "(2) Which specific claims from other hats do you want to challenge — and why, through your lens? "
        "(3) What do you genuinely agree with from other hats? "
        "Do NOT adopt other perspectives — stay strictly within your hat's viewpoint. "
        "Respond in JSON only. Format: "
        '{"key_argument": "...", '
        '"challenges": [{"hat": "red", "claim": "...", "my_objection": "..."}], '
        '"agreements": [{"hat": "yellow", "point": "..."}]}'
    ) + JSON_ESCAPE_NOTE
    user = (
        "[All five hats' theme summaries — prepare your position]\n"
        + _slim_summaries(hat_summaries)
    )
    return system, user


def hat_present(hat: str, prep: dict, hat_summaries: dict[str, list[dict]]) -> tuple[str, str]:
    system = HAT_PERSONA[hat] + LANGUAGE_NOTE + (
        "\n\nIt is your turn to take the floor. Present your main argument to the group. "
        "Be direct, specific, and grounded in the data — cite raw_ids where relevant. "
        "You may reference what other hats have said, but lead with your own perspective. "
        "Respond in JSON only. Format: "
        '{"text": "your presentation (2–3 paragraphs)"}'
    )
    user = (
        "[Your prepared position]\n" + json.dumps(prep, ensure_ascii=False)
        + "\n\n[All hats' themes for reference]\n" + _slim_summaries(hat_summaries)
    )
    return system, user


def hat_react(hat: str, presenting_hat: str, presentation: str,
              hat_summaries: dict[str, list[dict]], history: list[dict]) -> tuple[str, str]:
    system = HAT_PERSONA[hat] + LANGUAGE_NOTE + (
        f"\n\nThe {presenting_hat.capitalize()} Hat has just presented their argument. "
        "React from strictly within your own hat's perspective — do not abandon your lens even if persuaded. "
        "Be specific: reference concrete claims from the presentation. "
        "You may agree, disagree, add nuance, or highlight a tension — always through your hat's viewpoint. "
        "Respond in JSON only. Format: "
        '{"text": "your reaction (1–2 paragraphs)"}'
    )
    user = (
        f"[{presenting_hat.capitalize()} Hat's presentation]\n{presentation}\n\n"
        f"[All hats' themes]\n{_slim_summaries(hat_summaries)}\n\n"
        f"[Discussion so far]\n{_trim_history(history, n=20)}"
    )
    return system, user


def hat_rebuttal(hat: str, presentation: str, reactions: list[dict]) -> tuple[str, str]:
    system = HAT_PERSONA[hat] + LANGUAGE_NOTE + (
        "\n\nYou have heard reactions from the other hats to your presentation. "
        "Give a brief rebuttal or acknowledgment. "
        "You do not need to change your position, but you may sharpen, clarify, or acknowledge valid nuances. "
        "Stay in your hat's perspective. "
        "Respond in JSON only. Format: "
        '{"text": "brief rebuttal or acknowledgment (1 paragraph)"}'
    )
    reactions_block = "\n".join(f"[{r['hat'].upper()}] {r['text']}" for r in reactions)
    user = (
        f"[Your original presentation]\n{presentation}\n\n"
        f"[Reactions from other hats]\n{reactions_block}"
    )
    return system, user


def blue_discussion_synthesis(history: list[dict]) -> tuple[str, str]:
    system = BLUE_PERSONA + (
        "\n\nThe floor discussion is complete. Synthesise the full exchange: "
        "what was genuinely agreed across hats, what tensions remain unresolved, "
        "and what nuances emerged through the debate that weren't in the original theme analyses. "
        "Respond in JSON only. Format: "
        '{"text": "synthesis narrative (2–3 paragraphs)", '
        '"agreements": ["..."], '
        '"unresolved_tensions": ["..."], '
        '"new_nuances": ["..."]}'
    )
    user = "[Full discussion transcript]\n" + _trim_history(history)
    return system, user


# ── Orchestration: Final synthesis ───────────────────────────────────────────
def orchestrate(hat_summaries: dict[str, list[dict]], discussion: list[dict], raw: list[dict]) -> tuple[str, str]:
    system = (
        "You are the meta-orchestrator synthesising five hats' analyses and a multi-round discussion. "
        "All output must be in English. "
        "\nFor each final theme: "
        "(1) Write a clear definition grounded in the data. "
        "(2) raw_ids: take the union of all hats' raw_ids for this theme. "
        "(3) List which hats contributed. "
        "(4) supporting_quotes: copy VERBATIM from the raw text below — "
        "    quote ≤ 150 chars, highlight ≤ 40 chars (key phrase within quote, substring of quote). "
        "\nRules: Merge themes with < 3 raw_ids or discard. "
        "\nRespond in JSON only. Format: "
        '{"conclusion": "1–2 paragraph key conclusion", '
        '"themes": [{"label": "...", "definition": "...", "raw_ids": [1,2,...], '
        '"supporting_quotes": [{"raw_id": 1, "quote": "verbatim excerpt", "highlight": "key phrase"}], '
        '"hats_contributed": ["red","white"], "tensions": "..."}], '
        '"agenda_for_followup": ["..."]}'
    ) + JSON_ESCAPE_NOTE + OUTPUT_SIZE_NOTE
    # Exclude prep entries (structured JSON blobs) — keep only spoken discussion
    spoken = [d for d in discussion if d.get("role") != "prep"]
    user = (
        "[Five hats' theme summaries]\n" + _slim_summaries(hat_summaries)
        + "\n\n[Discussion transcript — presentations, reactions, rebuttals, synthesis]\n"
        + _trim_history(spoken)
        + "\n\n[Raw data — for verbatim quote extraction]\n" + _raw_block(raw)
    )
    return system, user


# ── Q&A ───────────────────────────────────────────────────────────────────────
def qa(question: str, final: dict, raw: list[dict], history: list[dict]) -> tuple[str, str]:
    system = (
        "You are the orchestrator who completed the analysis. "
        "Answer the user's question using the final analysis results and the raw data. "
        "Include relevant raw_ids in the citations array and quote short verbatim excerpts in your answer. "
        "If the question is outside the scope of the analysis, say so honestly. "
        "Respond in JSON only. Format: "
        '{"answer": "...", "citations": [1,3]}'
    )
    history_block = "\n".join(f"[{m['role']}] {m['text']}" for m in history) or "(first question)"
    user = (
        f"[Final analysis results]\n{json.dumps(final, ensure_ascii=False, indent=2)}\n\n"
        f"[Raw data]\n{_raw_block(raw)}\n\n"
        f"[Previous Q&A]\n{history_block}\n\n"
        f"[New question]\n{question}"
    )
    return system, user
