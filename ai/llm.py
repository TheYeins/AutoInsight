"""Multi-provider LLM client with JSON output support."""
from __future__ import annotations
import json
import asyncio
import logging
import random
import re
from typing import Any

log = logging.getLogger(__name__)

PROVIDERS = ("openai", "anthropic", "gemini", "ollama")

_GLOBAL_SEM = asyncio.Semaphore(2)   # cloud providers: 2 concurrent
_OLLAMA_SEM = asyncio.Semaphore(1)   # local GPU: 1 at a time
MAX_RETRIES = 5


def _is_rate_limit(err: Exception) -> bool:
    name = type(err).__name__.lower()
    msg = str(err).lower()
    return (
        "rate" in name
        or "ratelimit" in name
        or "429" in msg
        or "rate_limit" in msg
        or "tokens per min" in msg
        or "quota" in msg
    )


def _retry_after_seconds(err: Exception) -> float | None:
    m = re.search(r"try again in ([\d.]+)\s*s", str(err), re.I)
    if m:
        try:
            return float(m.group(1))
        except ValueError:
            pass
    return None


def _strip_think_tags(text: str) -> str:
    """Remove Qwen3-style <think>...</think> blocks before JSON parsing."""
    import re as _re
    return _re.sub(r"<think>.*?</think>", "", text, flags=_re.DOTALL).strip()


def _strip_fences(text: str) -> str:
    text = _strip_think_tags(text)
    if text.startswith("```"):
        text = text.split("```", 2)[1]
        if text.startswith("json"):
            text = text[4:]
        if "```" in text:
            text = text.rsplit("```", 1)[0]
    return text.strip()


def _truncate_to_last_complete(text: str) -> str:
    """Walk the text and remember the last position where the JSON was 'safe'
    to truncate (i.e. just after a complete value at depth>=1). Anything past
    that — partial number, partial string, partial object — is dropped."""
    depth_obj = 0
    depth_arr = 0
    in_str = False
    escape = False
    last_safe = 0  # index just after a comma or after an opening bracket
    for i, ch in enumerate(text):
        if escape:
            escape = False
            continue
        if ch == "\\":
            escape = True
            continue
        if ch == '"':
            in_str = not in_str
            continue
        if in_str:
            continue
        if ch == "{":
            depth_obj += 1
            last_safe = i + 1
        elif ch == "[":
            depth_arr += 1
            last_safe = i + 1
        elif ch == "}":
            depth_obj -= 1
            last_safe = i + 1
        elif ch == "]":
            depth_arr -= 1
            last_safe = i + 1
        elif ch == "," and depth_obj + depth_arr > 0:
            last_safe = i  # truncate AT the comma so trailing partial value is dropped
    return text[:last_safe]


def _balance_braces(text: str) -> str:
    """Truncate any incomplete trailing token, then close open brackets in the
    correct reverse order using a stack (so nested arrays inside objects close
    as `]}` not `]}`-scrambled)."""
    text = _truncate_to_last_complete(text)
    stack: list[str] = []  # 'o' = object, 'a' = array
    in_str = False
    escape = False
    for ch in text:
        if escape:
            escape = False
            continue
        if ch == "\\":
            escape = True
            continue
        if ch == '"':
            in_str = not in_str
            continue
        if in_str:
            continue
        if ch == "{":
            stack.append("o")
        elif ch == "}" and stack and stack[-1] == "o":
            stack.pop()
        elif ch == "[":
            stack.append("a")
        elif ch == "]" and stack and stack[-1] == "a":
            stack.pop()
    if in_str:
        text += '"'
    text = text.rstrip().rstrip(",").rstrip()
    for t in reversed(stack):
        text += "]" if t == "a" else "}"
    return text


def _try_parse_json(text: str):
    """Attempt several recoveries before giving up."""
    if not text:
        return None
    s = _strip_fences(text)
    try:
        return json.loads(s)
    except json.JSONDecodeError:
        pass
    # find first { ... last }
    first = s.find("{")
    last = s.rfind("}")
    if first >= 0 and last > first:
        candidate = s[first : last + 1]
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            pass
    # try balancing truncated JSON
    candidate = s[s.find("{"):] if s.find("{") >= 0 else s
    candidate = _balance_braces(candidate)
    try:
        return json.loads(candidate)
    except json.JSONDecodeError:
        return None


class LLMClient:
    def __init__(self, provider: str, api_key: str, model: str):
        if provider not in PROVIDERS:
            raise ValueError(f"unknown provider: {provider}")
        self.provider = provider
        self.api_key = api_key
        self.model = model

    async def json(self, system: str, user: str, *, max_tokens: int = 2048) -> dict[str, Any]:
        """Call the LLM and parse the response as JSON, with one repair retry."""
        text = await self._call(system, user, max_tokens=max_tokens, json_mode=True)
        parsed = _try_parse_json(text)
        if isinstance(parsed, dict):
            return parsed

        # Repair attempt: ask the same model to fix its own broken JSON.
        log.warning("JSON parse failed; asking model to repair (%d chars)", len(text))
        repair_sys = (
            "You are a JSON repair tool. The input is meant to be a single valid JSON object"
            " but contains syntax errors (likely unescaped quotes inside string values, or"
            " trailing commas, or truncated content). Fix it and return ONLY the corrected"
            " JSON object, with no markdown fences and no explanation."
        )
        repair_user = f"Broken JSON to fix:\n\n{text}"
        try:
            fixed = await self._call(repair_sys, repair_user, max_tokens=max_tokens, json_mode=True)
        except Exception as e:
            raise RuntimeError(f"LLM JSON parse failed and repair call failed: {e}\n{text[:500]}")
        parsed = _try_parse_json(fixed)
        if isinstance(parsed, dict):
            return parsed
        raise RuntimeError(f"LLM did not return valid JSON even after repair.\nOriginal: {text[:300]}\nRepaired: {fixed[:300]}")

    async def text(self, system: str, user: str, *, max_tokens: int = 1024) -> str:
        return await self._call(system, user, max_tokens=max_tokens, json_mode=False)

    async def _call(self, system: str, user: str, *, max_tokens: int, json_mode: bool) -> str:
        async def once() -> str:
            if self.provider == "openai":
                return await self._call_openai(system, user, max_tokens, json_mode)
            if self.provider == "anthropic":
                return await self._call_anthropic(system, user, max_tokens, json_mode)
            if self.provider == "gemini":
                return await self._call_gemini(system, user, max_tokens, json_mode)
            if self.provider == "ollama":
                return await self._call_ollama(system, user, max_tokens, json_mode)
            raise ValueError(self.provider)

        sem = _OLLAMA_SEM if self.provider == "ollama" else _GLOBAL_SEM
        async with sem:
            last: Exception | None = None
            for attempt in range(MAX_RETRIES):
                try:
                    return await once()
                except Exception as e:
                    last = e
                    if not _is_rate_limit(e) or attempt == MAX_RETRIES - 1:
                        raise
                    delay = _retry_after_seconds(e)
                    if delay is None:
                        delay = min(60.0, (2 ** attempt) + random.uniform(0, 1))
                    log.warning("rate limited (attempt %d), sleeping %.1fs: %s", attempt + 1, delay, e)
                    await asyncio.sleep(delay)
            assert last is not None
            raise last

    async def _call_openai(self, system: str, user: str, max_tokens: int, json_mode: bool) -> str:
        from openai import AsyncOpenAI
        client = AsyncOpenAI(api_key=self.api_key)
        kwargs: dict[str, Any] = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "max_tokens": max_tokens,
            "temperature": 0.3,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        resp = await client.chat.completions.create(**kwargs)
        return resp.choices[0].message.content or ""

    async def _call_anthropic(self, system: str, user: str, max_tokens: int, json_mode: bool) -> str:
        from anthropic import AsyncAnthropic
        client = AsyncAnthropic(api_key=self.api_key)
        sys_text = system
        if json_mode:
            sys_text = system + "\n\nReply with a single valid JSON object and nothing else."
        resp = await client.messages.create(
            model=self.model,
            max_tokens=max_tokens,
            system=sys_text,
            messages=[{"role": "user", "content": user}],
            temperature=0.3,
        )
        # collect text blocks
        out: list[str] = []
        for block in resp.content:
            if getattr(block, "type", None) == "text":
                out.append(block.text)
        return "".join(out)

    async def _call_gemini(self, system: str, user: str, max_tokens: int, json_mode: bool) -> str:
        import google.generativeai as genai
        genai.configure(api_key=self.api_key)
        cfg: dict[str, Any] = {"max_output_tokens": max_tokens, "temperature": 0.3}
        if json_mode:
            cfg["response_mime_type"] = "application/json"
        model = genai.GenerativeModel(self.model, system_instruction=system, generation_config=cfg)
        resp = await asyncio.to_thread(model.generate_content, user)
        return resp.text or ""

    async def _call_ollama(self, system: str, user: str, max_tokens: int, _json_mode: bool) -> str:
        import httpx
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "think": False,
            "stream": False,
            "options": {"temperature": 0.3, "num_predict": max_tokens},
        }
        async with httpx.AsyncClient(timeout=httpx.Timeout(600.0, connect=10.0)) as client:
            try:
                resp = await asyncio.wait_for(
                    client.post("http://localhost:11434/api/chat", json=payload),
                    timeout=600.0,
                )
            except asyncio.TimeoutError:
                raise RuntimeError(f"Ollama call timed out after 600s (model={self.model})")
        resp.raise_for_status()
        data = resp.json()
        return data.get("message", {}).get("content", "")


def normalize_model(provider: str, model_label: str) -> str:
    """Map a UI label like 'OpenAI GPT-4o' to the provider's model id."""
    label = (model_label or "").lower()
    if provider == "openai":
        if "4.1" in label:
            return "gpt-4.1"
        if "4o-mini" in label or "mini" in label:
            return "gpt-4o-mini"
        return "gpt-4o"
    if provider == "anthropic":
        if "3.7" in label or "3-7" in label:
            return "claude-3-7-sonnet-latest"
        return "claude-3-5-sonnet-latest"
    if provider == "gemini":
        if "flash" in label:
            return "gemini-2.5-flash"
        if "2.5" in label or "2-5" in label:
            return "gemini-2.5-pro"
        return "gemini-1.5-pro"
    if provider == "ollama":
        if "3.6" in label and "27b" in label and "q4" in label:
            return "qwen3.6:27b-q4_K_M"
        if "3.6" in label and "27b" in label:
            return "qwen3.6:27b-mlx-bf16"
        if "3.6" in label or ("mlx" in label and "35b" in label):
            return "qwen3.6:35b-a3b-mlx-bf16"
        if "3.5" in label and "35b" in label:
            return "qwen3.5:35b"
        if "14b" in label:
            return "qwen3:14b"
        if "4b" in label:
            return "qwen3:4b"
        if "8b" in label or "qwen" in label:
            return "qwen3:8b"
        return model_label  # pass-through for any custom ollama model
    return model_label


def provider_from_label(label: str) -> str:
    l = (label or "").lower()
    if "ollama" in l or "qwen" in l:
        return "ollama"
    if "openai" in l or "gpt" in l:
        return "openai"
    if "claude" in l or "anthropic" in l:
        return "anthropic"
    if "gemini" in l or "google" in l:
        return "gemini"
    return "openai"
