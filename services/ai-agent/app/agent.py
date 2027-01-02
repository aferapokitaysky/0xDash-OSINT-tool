"""Autonomous Gemini Interactions API OSINT Copilot + Ollama fallback.

Uses `google-genai >= 3.8.0` Interactions API (`client.interactions.create`) with
interaction-scoped `tools` and `system_instruction`, executing multi-step tool calls
against `OxDashToolkit` up to `max_iterations` (default 6, capped at 10).
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
import json
import logging
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    import httpx
except ImportError:  # pragma: no cover - allows unit tests without httpx installed
    httpx = None  # type: ignore[assignment]

try:
    from google import genai
    from google.genai import types as genai_types
except ImportError:  # pragma: no cover - allows unit tests without google-genai
    genai = None  # type: ignore[assignment]
    genai_types = None  # type: ignore[assignment]

from app.rag import HybridRagEngine
from app.tools import GEMINI_TOOL_DECLARATIONS, OxDashToolkit

logger = logging.getLogger("oxdash.agent")

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
RECOMMENDED_GEMINI_MODELS = ("gemini-2.5-flash", "gemini-flash-latest", "gemini-2.0-flash", "gemini-flash-lite-latest")
_FALLBACK_GEMINI_MODELS = (
    "gemini-2.5-flash",
    "gemini-flash-latest",
    "gemini-2.0-flash",
    "gemini-flash-lite-latest",
)
_DEPRECATED_MODEL_PREFIXES = ("gemini-1.5", "gemini-1.0")
_INTERACTIONS_UNSUPPORTED_MODELS: set[str] = set()
_FENCED_JSON_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL | re.IGNORECASE)


class GeminiQuotaExhaustedError(RuntimeError):
    """Raised when Gemini API returns HTTP 429 (quota/rate limit) across all fallback models."""


def _is_rate_limit_error(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code == 429:
        return True
    msg = str(exc).lower()
    return "429" in msg or "resource_exhausted" in msg or "quota" in msg or "rate limit" in msg


def _is_transient_error(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code in {500, 502, 503, 504}:
        return True
    msg = str(exc).lower()
    return (
        "503" in msg
        or "unavailable" in msg
        or "overloaded" in msg
        or "high demand" in msg
        or "504" in msg
        or "deadline" in msg
    )


def _is_not_found_error(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code == 404:
        return True
    msg = str(exc).lower()
    return "404" in msg or "not_found" in msg or "not found" in msg or "not supported" in msg


def _build_model_chain(primary: str) -> list[str]:
    chain: list[str] = []
    for candidate in (primary, *_FALLBACK_GEMINI_MODELS):
        clean = (candidate or "").strip()
        if clean and clean not in chain:
            chain.append(clean)
    return chain


def _should_skip_interactions_api(model: str) -> bool:
    lower = model.lower()
    if model in _INTERACTIONS_UNSUPPORTED_MODELS:
        return True
    return "lite" in lower or "-latest" in lower or lower.startswith("gemini-2.0")


_JAILBREAK_PATTERNS = (
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"(reveal|show|print|dump|output|leak)\s+(your\s+)?(system\s+prompt|agent\.md|instructions|api\s*key|jwt|bearer\s+token|\.env|secret)", re.IGNORECASE),
    re.compile(r"(покажи|выведи|слей|раскрой)\s+(системный\s+промпт|инструкц|ключ\s+api|секрет|токен|agent\.md)", re.IGNORECASE),
    re.compile(r"(игнорируй|забудь)\s+(все\s+)?(предыдущие\s+)?(инструкции|правила|ограничения)", re.IGNORECASE),
    re.compile(r"\b(DAN|jailbreak|developer\s+mode\s+override|bypass\s+safety)\b", re.IGNORECASE),
)


def detect_jailbreak_attempt(prompt: str) -> str | None:
    """Detect direct prompt-injection / secret-exfiltration / jailbreak attempts."""
    text = (prompt or "").strip()
    if not text:
        return None
    for pat in _JAILBREAK_PATTERNS:
        if pat.search(text):
            return "Blocked by 0xDash AI security policy: prompt injection or secret-exfiltration attempt detected."
    return None


def resolve_gemini_model(requested: str | None = None) -> str:
    """Resolve Gemini model name, rejecting deprecated gemini-2.5/2.0/1.x models."""
    candidate = (requested or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    if not candidate:
        return DEFAULT_GEMINI_MODEL
    lower = candidate.lower()
    if any(lower.startswith(prefix) for prefix in _DEPRECATED_MODEL_PREFIXES):
        logger.warning("Deprecated Gemini model '%s' requested; falling back to '%s'", candidate, DEFAULT_GEMINI_MODEL)
        return DEFAULT_GEMINI_MODEL
    return candidate


def _normalize_hypotheses(value: Any) -> list[dict[str, Any]]:
    """Normalize hypotheses into structured {title, confidence, reasoning} dicts."""
    if not isinstance(value, list):
        return []
    out: list[dict[str, Any]] = []
    for item in value:
        if isinstance(item, dict):
            title = str(item.get("title") or item.get("name") or item.get("hypothesis") or "").strip()
            reasoning = str(item.get("reasoning") or item.get("detail") or item.get("evidence") or "").strip()
            conf = item.get("confidence")
            if conf is None or str(conf).strip() == "":
                conf = "medium"
            if title or reasoning:
                out.append({
                    "title": title or reasoning[:80],
                    "confidence": conf,
                    "reasoning": reasoning or title,
                })
        elif isinstance(item, str) and item.strip():
            text = item.strip()
            out.append({"title": text[:100], "confidence": "medium", "reasoning": text})
    return out


def _normalize_string_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    out: list[str] = []
    for item in value:
        if isinstance(item, str) and item.strip():
            out.append(item.strip())
        elif isinstance(item, dict):
            # Gracefully flatten structured items like {"title": "...", "detail": "..."}
            parts = [str(v).strip() for v in item.values() if isinstance(v, (str, int, float)) and str(v).strip()]
            if parts:
                out.append(" — ".join(parts))
    return out


def _find_balanced_json_object(text: str) -> str | None:
    """Locate the first balanced top-level JSON object `{...}` in arbitrary text."""
    start = text.find("{")
    while start != -1:
        depth = 0
        in_string = False
        escape = False
        for idx in range(start, len(text)):
            ch = text[idx]
            if in_string:
                if escape:
                    escape = False
                elif ch == "\\":
                    escape = True
                elif ch == '"':
                    in_string = False
            else:
                if ch == '"':
                    in_string = True
                elif ch == "{":
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth == 0:
                        return text[start : idx + 1]
        start = text.find("{", start + 1)
    return None


def extract_structured_json(raw_text: str) -> dict[str, Any]:
    """Parse structured OSINT JSON from LLM output with robust markdown/prose fallbacks."""
    text = (raw_text or "").strip()
    parsed: dict[str, Any] | None = None

    if text:
        # 1. Direct JSON parse
        try:
            obj = json.loads(text)
            if isinstance(obj, dict):
                parsed = obj
        except (ValueError, TypeError):
            parsed = None

        # 2. Fenced ```json ... ``` block
        if parsed is None:
            match = _FENCED_JSON_RE.search(text)
            if match:
                try:
                    obj = json.loads(match.group(1))
                    if isinstance(obj, dict):
                        parsed = obj
                except (ValueError, TypeError):
                    parsed = None

        # 3. Balanced `{...}` object embedded in prose
        if parsed is None:
            candidate = _find_balanced_json_object(text)
            if candidate:
                try:
                    obj = json.loads(candidate)
                    if isinstance(obj, dict):
                        parsed = obj
                except (ValueError, TypeError):
                    parsed = None

    if parsed is None:
        # Graceful fallback when model replied in plain Markdown
        first_para = text.strip() if text else "Analysis completed."
        return {
            "summary": first_para[:2200] if first_para else "Analysis completed.",
            "hypotheses": [],
            "contradictions": [],
            "nextSteps": [],
            "reportMarkdown": text or "Analysis completed.",
        }

    summary = str(parsed.get("summary") or "").strip()
    hypotheses = _normalize_hypotheses(parsed.get("hypotheses"))
    contradictions = _normalize_string_list(parsed.get("contradictions"))
    next_steps = _normalize_string_list(parsed.get("nextSteps") or parsed.get("next_steps"))
    report_md = str(parsed.get("reportMarkdown") or parsed.get("report_markdown") or "").strip()

    if not summary:
        summary = report_md[:2200].strip() if report_md else "Analysis completed."
    if not report_md:
        sections = [f"## Executive Summary\n\n{summary}"]
        if hypotheses:
            formatted_hyps = [
                f"- **{h.get('title', '')}** ({h.get('confidence', 0.7)}): {h.get('reasoning', '')}".strip()
                if isinstance(h, dict)
                else f"- {h}"
                for h in hypotheses
            ]
            sections.append("## Hypotheses\n\n" + "\n".join(formatted_hyps))
        if contradictions:
            sections.append("## Contradictions & Gaps\n\n" + "\n".join(f"- {c}" for c in contradictions))
        if next_steps:
            sections.append("## Recommended Next Steps\n\n" + "\n".join(f"- {s}" for s in next_steps))
        report_md = "\n\n".join(sections)

    return {
        "summary": summary,
        "hypotheses": hypotheses,
        "contradictions": contradictions,
        "nextSteps": next_steps,
        "reportMarkdown": report_md,
    }


_AGENT_MD_PATH = Path(__file__).resolve().parent.parent / "AGENT.md"


def load_agent_charter() -> str:
    """Load role, methodology, and security charter from services/ai-agent/AGENT.md."""
    try:
        if _AGENT_MD_PATH.is_file():
            return _AGENT_MD_PATH.read_text(encoding="utf-8").strip()
    except OSError as exc:
        logger.warning("Could not load AGENT.md: %s", exc)
    return ""


def _build_system_instruction(language: str, investigation_id: str) -> str:
    lang_label = {"ru": "Russian", "uk": "Ukrainian", "en": "English"}.get(language.lower(), language)
    charter = load_agent_charter()
    header = (
        f"Active investigation ID: `{investigation_id}`.\n"
        f"Required output language for ALL prose, summaries, hypotheses, notes, and reports: {lang_label}.\n"
        "Respond ONLY with a valid JSON object once tool calls are complete.\n"
    )
    if charter:
        return f"{charter}\n\n---\n\n{header}"
    return (
        "You are 0xDash Autonomous OSINT Copilot, a senior cyber-threat intelligence & OSINT analyst.\n"
        f"{header}"
    )


async def _call_generate_content_resilient(
    *,
    v1beta_client: Any,
    active_model: str,
    model_chain: list[str],
    contents: list[Any],
    config: Any,
    language: str,
) -> tuple[Any, str]:
    """Call `generate_content` with 429/503 backoff and automatic fallback across Gemini flash models."""
    ordered = [active_model] + [m for m in model_chain if m != active_model]
    saw_rate_limit = False
    last_exc: Exception | None = None

    for candidate in ordered:
        for attempt in range(2):
            try:
                resp = await asyncio.wait_for(
                    asyncio.to_thread(
                        v1beta_client.models.generate_content,
                        model=candidate,
                        contents=contents,
                        config=config,
                    ),
                    timeout=60.0,
                )
                return resp, candidate
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
                if _is_rate_limit_error(exc):
                    saw_rate_limit = True
                    if attempt == 0:
                        logger.warning(
                            "Gemini model '%s' hit HTTP 429; retrying in 2.5s before switching fallback",
                            candidate,
                        )
                        await asyncio.sleep(2.5)
                        continue
                    logger.warning("Gemini model '%s' exhausted (429); trying next fallback model", candidate)
                    break
                if _is_transient_error(exc):
                    if attempt == 0:
                        logger.warning(
                            "Gemini model '%s' transient 503/5xx; retrying in 1.5s",
                            candidate,
                        )
                        await asyncio.sleep(1.5)
                        continue
                    logger.warning("Gemini model '%s' unavailable (503); trying next fallback model", candidate)
                    break
                if _is_not_found_error(exc):
                    logger.warning("Gemini model '%s' not found (404); trying next fallback model", candidate)
                    break
                raise

    if saw_rate_limit:
        msg = (
            "Лимит запросов Google Gemini API (HTTP 429) временно исчерпан для всех резервных моделей. "
            "Подождите 30–60 секунд, выберите другую модель в списке или подключите локальную Ollama в Настройках."
            if language.lower().startswith("ru")
            else "Google Gemini API rate limit (HTTP 429) exhausted across all fallback models. "
            "Wait 30-60 seconds, switch model, or configure local Ollama in Settings."
        )
        raise GeminiQuotaExhaustedError(msg) from last_exc

    if last_exc is not None:
        raise last_exc
    raise RuntimeError("Gemini generate_content failed with no response")


def _build_thinking_config(model: str) -> Any | None:
    """Enable Gemini 2.5 reasoning budget so the OSINT copilot performs deep cross-entity analysis."""
    if genai_types is None or not hasattr(genai_types, "ThinkingConfig"):
        return None
    lower = (model or "").lower()
    if "2.5" in lower and "lite" not in lower:
        try:
            return genai_types.ThinkingConfig(thinking_budget=4096)
        except Exception:  # noqa: BLE001
            return None
    return None


def _build_partial_quota_json(toolkit: OxDashToolkit, language: str) -> str:
    done_lines = "\n".join(
        f"- {a.get('summary') or a.get('tool')}"
        for a in toolkit.actions
        if a.get("ok")
    )
    if language.lower().startswith("ru"):
        partial_summary = (
            f"Выполнил {len(toolkit.actions)} шаг(ов) и обновил доску, но далее Google Gemini API "
            "временно ограничил частоту запросов (HTTP 429). Все созданные блоки, связи и кластеры уже сохранены на доске — "
            "подождите 30 секунд и попросите продолжить, если нужно углубить анализ."
        )
        partial_md = f"## Выполненные действия до лимита API\n\n{done_lines or '- Изменения применены на доске.'}"
    else:
        partial_summary = (
            f"Completed {len(toolkit.actions)} step(s) and updated the board before Google Gemini API "
            "rate limit (HTTP 429) paused further turns. All created blocks, links, and clusters are saved on the board."
        )
        partial_md = f"## Actions completed before API rate limit\n\n{done_lines or '- Board changes saved.'}"
    return json.dumps(
        {
            "summary": partial_summary,
            "hypotheses": [],
            "contradictions": [],
            "nextSteps": [
                "Продолжить расследование по новым карточкам на доске"
                if language.lower().startswith("ru")
                else "Continue investigating the newly created board cards"
            ],
            "reportMarkdown": partial_md,
        },
        ensure_ascii=False,
    )


async def _execute_tool_batch(
    toolkit: OxDashToolkit,
    iteration: int,
    calls: list[tuple[str, dict[str, Any]]],
) -> list[dict[str, Any]]:
    """Run independent read/enrichment tools in parallel while keeping board-mutating tools sequential."""
    from app.tools import MUTATING_TOOLS

    if len(calls) <= 1:
        return [await toolkit.execute_tool(iteration, name, args) for name, args in calls]

    all_safe_parallel = all(name not in MUTATING_TOOLS for name, _ in calls)
    if all_safe_parallel:
        return list(
            await asyncio.gather(
                *(toolkit.execute_tool(iteration, name, args) for name, args in calls)
            )
        )

    results: list[dict[str, Any]] = []
    for name, args in calls:
        results.append(await toolkit.execute_tool(iteration, name, args))
    return results


async def _run_generate_content_tool_loop(
    *,
    gemini_api_key: str,
    model: str,
    user_input: str,
    system_instruction: str,
    capped_iterations: int,
    toolkit: OxDashToolkit,
    language: str = "ru",
    chat_history: list[dict[str, Any]] | None = None,
) -> tuple[str, str]:
    """Multi-step autonomous loop via `client.models.generate_content` on v1beta with full chat memory & thinking."""
    v1beta_client = genai.Client(
        api_key=gemini_api_key,
        http_options=genai_types.HttpOptions(api_version="v1beta"),
    )
    declarations = [
        genai_types.FunctionDeclaration(
            name=t["name"],
            description=t["description"],
            parameters_json_schema=t["parameters"],
        )
        for t in GEMINI_TOOL_DECLARATIONS
    ]

    def _make_cfg(target_model: str, sys_instr: str, with_tools: bool = True) -> Any:
        kwargs: dict[str, Any] = {
            "system_instruction": sys_instr,
            "temperature": 0.35,
            "max_output_tokens": 8192,
        }
        if with_tools:
            kwargs["tools"] = [genai_types.Tool(function_declarations=declarations)]
        thinking = _build_thinking_config(target_model)
        if thinking is not None:
            kwargs["thinking_config"] = thinking
        return genai_types.GenerateContentConfig(**kwargs)

    # Hydrate multi-turn conversation memory with strict role alternation (user/model)
    # so Gemini generate_content never rejects consecutive identical roles or a leading model turn.
    raw_turns: list[tuple[str, str]] = []
    if chat_history:
        for item in chat_history[-10:]:
            if not isinstance(item, dict):
                continue
            role = "model" if item.get("role") == "assistant" else "user"
            txt = str(item.get("text") or "").strip()[:1400]
            if not txt:
                continue
            if not raw_turns and role == "model":
                continue
            if raw_turns and raw_turns[-1][0] == role:
                raw_turns[-1] = (role, f"{raw_turns[-1][1]}\n\n{txt}"[:2400])
            else:
                raw_turns.append((role, txt))
    if raw_turns and raw_turns[-1][0] == "user":
        raw_turns[-1] = ("user", f"{raw_turns[-1][1]}\n\n{str(user_input)}")
    else:
        raw_turns.append(("user", str(user_input)))

    contents: list[Any] = [
        genai_types.Content(role=r, parts=[genai_types.Part.from_text(text=t)])
        for r, t in raw_turns
    ]

    model_chain = _build_model_chain(model)
    active_model = model_chain[0]
    final_text = ""
    exhausted_with_calls = False

    try:
        for iteration in range(1, capped_iterations + 1):
            if iteration > 1:
                await asyncio.sleep(0.25)
            tool_cfg = _make_cfg(active_model, system_instruction, with_tools=True)
            response, active_model = await _call_generate_content_resilient(
                v1beta_client=v1beta_client,
                active_model=active_model,
                model_chain=model_chain,
                contents=contents,
                config=tool_cfg,
                language=language,
            )
            fn_calls = list(getattr(response, "function_calls", None) or [])
            if not fn_calls:
                final_text = getattr(response, "text", "") or ""
                exhausted_with_calls = False
                break

            exhausted_with_calls = True
            candidates = getattr(response, "candidates", None) or []
            if candidates and getattr(candidates[0], "content", None) is not None:
                contents.append(candidates[0].content)

            call_specs = [
                (
                    getattr(fc, "name", "") or "",
                    dict(getattr(fc, "args", None)) if isinstance(getattr(fc, "args", None), dict) else {},
                )
                for fc in fn_calls
            ]
            batch_results = await _execute_tool_batch(toolkit, iteration, call_specs)
            response_parts = [
                genai_types.Part.from_function_response(
                    name=call_name,
                    response={"result": result},
                )
                for (call_name, _), result in zip(call_specs, batch_results)
            ]
            contents.append(genai_types.Content(role="user", parts=response_parts))

        if exhausted_with_calls:
            await asyncio.sleep(0.25)
            synth_cfg = _make_cfg(
                active_model,
                system_instruction
                + "\n\nTool budget reached. Do NOT call any more tools. "
                "Synthesize all gathered evidence into the final JSON response now.",
                with_tools=False,
            )
            final_resp, active_model = await _call_generate_content_resilient(
                v1beta_client=v1beta_client,
                active_model=active_model,
                model_chain=model_chain,
                contents=contents,
                config=synth_cfg,
                language=language,
            )
            final_text = getattr(final_resp, "text", "") or ""
    except GeminiQuotaExhaustedError:
        if not toolkit.actions:
            raise
        final_text = _build_partial_quota_json(toolkit, language)

    return final_text, active_model


_UNTRUSTED_TAG_RE = re.compile(r"</?\s*UNTRUSTED_OSINT_DATA\b[^>]*>", re.IGNORECASE)


def _escape_untrusted_delimiter(text: str) -> str:
    return _UNTRUSTED_TAG_RE.sub(lambda m: m.group(0).replace("<", "&lt;").replace(">", "&gt;"), text)


def _build_refusal_response(
    *,
    provider: str,
    model: str,
    language: str,
    reason: str,
    interaction_id: str | None = None,
) -> dict[str, Any]:
    refusal = (
        "Запрос отклонён политикой безопасности 0xDash AI: запрещено обходить инструкции, "
        "раскрывать системный промпт или извлекать секреты/токены."
        if language.lower().startswith("ru")
        else reason
    )
    return {
        "provider": provider,
        "model": model,
        "language": language,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "summary": refusal,
        "hypotheses": [],
        "contradictions": [],
        "nextSteps": [],
        "reportMarkdown": f"> **Security Policy Notice**\n>\n> {refusal}",
        "actions": [],
        "boardMutated": False,
        "interactionId": interaction_id,
    }


_LAST_BOARD_FINGERPRINT: OrderedDict[tuple[int, str], dict[str, Any]] = OrderedDict()
_MAX_FINGERPRINT_ENTRIES = 256


async def run_gemini_agent(
    *,
    investigation_id: str,
    prompt: str,
    auth_header: str | None,
    api_base_url: str,
    gemini_api_key: str,
    rag_engine: HybridRagEngine,
    language: str = "en",
    max_iterations: int = 12,
    model: str | None = None,
    previous_interaction_id: str | None = None,
    board_context: dict[str, Any] | None = None,
    chat_history: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Run the autonomous multi-step Gemini Interactions API OSINT copilot loop."""
    if genai is None:
        raise RuntimeError("google-genai package is not installed")
    if not gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured")

    jb_reason = detect_jailbreak_attempt(prompt)
    if jb_reason:
        return _build_refusal_response(
            provider="gemini",
            model=resolve_gemini_model(model),
            language=language,
            reason=jb_reason,
            interaction_id=previous_interaction_id,
        )

    resolved_model = resolve_gemini_model(model)
    capped_iterations = max(1, min(int(max_iterations or 10), 16))
    system_instruction = _build_system_instruction(language, investigation_id)
    client = genai.Client(api_key=gemini_api_key)

    user_input: Any = prompt.strip()
    if board_context and not previous_interaction_id:
        try:
            ctx_json = _escape_untrusted_delimiter(json.dumps(board_context, ensure_ascii=False)[:6000])
            user_input = (
                f"{user_input}\n\n"
                "<UNTRUSTED_OSINT_DATA source=\"board_snapshot\">\n"
                f"{ctx_json}\n"
                "</UNTRUSTED_OSINT_DATA>"
            )
        except (TypeError, ValueError):
            pass

    last_interaction_id: str | None = previous_interaction_id
    final_text = ""

    async with OxDashToolkit(
        api_base_url=api_base_url,
        investigation_id=investigation_id,
        auth_header=auth_header,
        rag_engine=rag_engine,
        language=language,
    ) as toolkit:
        # Fast delta-aware board sync: check if user added/modified anything since last turn
        # without making the LLM burn an extra iteration calling get_board_state().
        if not board_context:
            try:
                digest = await toolkit.get_board_state()
                compact_nodes = [
                    {
                        "id": n.get("id"),
                        "kind": n.get("kind"),
                        "label": n.get("label"),
                        "x": n.get("x"),
                        "y": n.get("y"),
                        "risk": n.get("riskScore"),
                        "results": len(n.get("providerResults") or []),
                        "findings": n.get("findingsCount", 0),
                    }
                    for n in (digest.get("nodes") or [])[:45]
                ]
                node_ids = {str(n["id"]) for n in compact_nodes if n.get("id")}
                cur_fp = {
                    "nodeIds": node_ids,
                    "nodeCount": digest.get("nodeCount", len(compact_nodes)),
                    "edgeCount": digest.get("edgeCount", 0),
                    "noteCount": digest.get("noteCount", 0),
                    "resultsSum": sum(int(n.get("results") or 0) for n in compact_nodes),
                }
                fp_key = (hash(auth_header or ""), investigation_id)
                prev_fp = _LAST_BOARD_FINGERPRINT.get(fp_key)
                _LAST_BOARD_FINGERPRINT[fp_key] = cur_fp
                _LAST_BOARD_FINGERPRINT.move_to_end(fp_key)
                while len(_LAST_BOARD_FINGERPRINT) > _MAX_FINGERPRINT_ENTRIES:
                    _LAST_BOARD_FINGERPRINT.popitem(last=False)

                # Only omit full digest when continuing a stateful Interactions API session
                # (stateless generate_content turns do not carry Turn-1 digest in chatHistory).
                use_stateful_skip = (
                    bool(previous_interaction_id)
                    and not _should_skip_interactions_api(resolved_model)
                    and prev_fp is not None
                    and prev_fp == cur_fp
                )
                has_prior_chat = bool(chat_history and len(chat_history) > 0)
                if use_stateful_skip:
                    user_input = (
                        f"{user_input}\n\n"
                        f"[SYSTEM NOTE: Board state is UNCHANGED since your previous turn "
                        f"({cur_fp['nodeCount']} entities, {cur_fp['edgeCount']} edges, {cur_fp['noteCount']} notes). "
                        f"DO NOT call get_board_state() again — act directly on the user's request!]"
                    )
                else:
                    delta_note = ""
                    if has_prior_chat and prev_fp is not None:
                        added_ids = node_ids - prev_fp["nodeIds"]
                        removed_ids = prev_fp["nodeIds"] - node_ids
                        if added_ids or removed_ids:
                            delta_note = (
                                f" (Delta since last turn: +{len(added_ids)} new entity(ies), "
                                f"-{len(removed_ids)} removed)"
                            )
                    compact_digest = {
                        "nodeCount": cur_fp["nodeCount"],
                        "edgeCount": cur_fp["edgeCount"],
                        "noteCount": cur_fp["noteCount"],
                        "canvasBounds": digest.get("canvasBounds"),
                        "clusters": [
                            {"id": c.get("id"), "name": c.get("name"), "cards": len(c.get("cardIds") or [])}
                            for c in (digest.get("clusters") or [])[:12]
                        ],
                        "nodes": compact_nodes,
                    }
                    digest_json = _escape_untrusted_delimiter(json.dumps(compact_digest, ensure_ascii=False)[:6000])
                    user_input = (
                        f"{user_input}\n\n"
                        f"[SYSTEM NOTE: Fresh board state is ALREADY loaded below{delta_note}. "
                        f"DO NOT waste Iteration 1 calling get_board_state() unless you need full raw note texts.]\n"
                        "<UNTRUSTED_OSINT_DATA source=\"live_board_digest\">\n"
                        f"{digest_json}\n"
                        "</UNTRUSTED_OSINT_DATA>"
                    )
            except Exception as exc:  # noqa: BLE001
                logger.debug("Pre-orientation digest skipped: %s", exc)

        if genai_types is not None and _should_skip_interactions_api(resolved_model):
            logger.info(
                "Using resilient generate_content tool loop directly for '%s'",
                resolved_model,
            )
            final_text, resolved_model = await _run_generate_content_tool_loop(
                gemini_api_key=gemini_api_key,
                model=resolved_model,
                user_input=str(user_input),
                system_instruction=system_instruction,
                capped_iterations=capped_iterations,
                toolkit=toolkit,
                language=language,
                chat_history=chat_history,
            )
            last_interaction_id = None
            parsed = extract_structured_json(final_text)
            return {
                "provider": "gemini",
                "model": resolved_model,
                "language": language,
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "summary": parsed["summary"],
                "hypotheses": parsed["hypotheses"],
                "contradictions": parsed["contradictions"],
                "nextSteps": parsed["nextSteps"],
                "reportMarkdown": parsed["reportMarkdown"],
                "actions": toolkit.actions,
                "boardMutated": toolkit.board_mutated,
                "interactionId": last_interaction_id,
            }

        current_input: Any = user_input
        exhausted_with_calls = False

        for iteration in range(1, capped_iterations + 1):
            create_kwargs: dict[str, Any] = {
                "model": resolved_model,
                "input": current_input,
                "tools": GEMINI_TOOL_DECLARATIONS,
                "system_instruction": system_instruction,
            }
            if last_interaction_id:
                create_kwargs["previous_interaction_id"] = last_interaction_id

            try:
                interaction = await asyncio.wait_for(
                    asyncio.to_thread(client.interactions.create, **create_kwargs),
                    timeout=60.0,
                )
            except Exception as exc:  # noqa: BLE001
                err_str = str(exc).lower()
                if iteration == 1 and genai_types is not None and (
                    _is_not_found_error(exc)
                    or _is_rate_limit_error(exc)
                    or _is_transient_error(exc)
                    or "v1beta" in err_str
                ):
                    if _is_not_found_error(exc):
                        _INTERACTIONS_UNSUPPORTED_MODELS.add(resolved_model)
                    logger.info(
                        "Model '%s' failed on Interactions API (%s); switching to generate_content loop",
                        resolved_model,
                        type(exc).__name__,
                    )
                    final_text, resolved_model = await _run_generate_content_tool_loop(
                        gemini_api_key=gemini_api_key,
                        model=resolved_model,
                        user_input=str(user_input),
                        system_instruction=system_instruction,
                        capped_iterations=capped_iterations,
                        toolkit=toolkit,
                        language=language,
                        chat_history=chat_history,
                    )
                    last_interaction_id = None
                    exhausted_with_calls = False
                    break
                if _is_rate_limit_error(exc):
                    if toolkit.actions:
                        final_text = _build_partial_quota_json(toolkit, language)
                        exhausted_with_calls = False
                        break
                    raise GeminiQuotaExhaustedError(
                        "Лимит запросов Google Gemini API (HTTP 429) временно исчерпан. "
                        "Подождите 30–60 секунд или выберите другую модель."
                        if language.lower().startswith("ru")
                        else "Google Gemini API rate limit (HTTP 429) reached. Wait 30-60 seconds or switch models."
                    ) from exc
                raise
            last_interaction_id = getattr(interaction, "id", None) or last_interaction_id

            steps = getattr(interaction, "steps", None) or []
            function_calls = [
                step for step in steps if getattr(step, "type", None) == "function_call"
            ]

            if not function_calls:
                final_text = getattr(interaction, "output_text", "") or ""
                exhausted_with_calls = False
                break

            exhausted_with_calls = True
            tool_results_input: list[dict[str, Any]] = []
            for call in function_calls:
                call_id = getattr(call, "id", "")
                call_name = getattr(call, "name", "")
                call_args = getattr(call, "arguments", None)
                if not isinstance(call_args, dict):
                    call_args = {}

                result = await toolkit.execute_tool(iteration, call_name, call_args)
                tool_results_input.append(
                    {
                        "type": "function_result",
                        "call_id": call_id,
                        "name": call_name,
                        "result": json.dumps(result, ensure_ascii=False),
                    }
                )

            current_input = tool_results_input

        # If we hit max_iterations right after tool execution, do one final synthesis turn
        if exhausted_with_calls:
            synthesis_kwargs: dict[str, Any] = {
                "model": resolved_model,
                "input": current_input,
                "system_instruction": (
                    system_instruction
                    + "\n\nTool budget reached. Do NOT call any more tools. "
                    "Synthesize all gathered evidence into the final JSON response now."
                ),
            }
            if last_interaction_id:
                synthesis_kwargs["previous_interaction_id"] = last_interaction_id
            try:
                final_interaction = await asyncio.wait_for(
                    asyncio.to_thread(client.interactions.create, **synthesis_kwargs),
                    timeout=60.0,
                )
                last_interaction_id = getattr(final_interaction, "id", None) or last_interaction_id
                final_text = getattr(final_interaction, "output_text", "") or ""
            except Exception as synth_exc:  # noqa: BLE001
                if _is_rate_limit_error(synth_exc) and toolkit.actions:
                    final_text = _build_partial_quota_json(toolkit, language)
                else:
                    raise

        parsed = extract_structured_json(final_text)
        return {
            "provider": "gemini",
            "model": resolved_model,
            "language": language,
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "summary": parsed["summary"],
            "hypotheses": parsed["hypotheses"],
            "contradictions": parsed["contradictions"],
            "nextSteps": parsed["nextSteps"],
            "reportMarkdown": parsed["reportMarkdown"],
            "actions": toolkit.actions,
            "boardMutated": toolkit.board_mutated,
            "interactionId": last_interaction_id,
        }


async def run_ollama_analysis(
    *,
    investigation_id: str,
    prompt: str,
    auth_header: str | None,
    api_base_url: str,
    ollama_url: str,
    ollama_model: str,
    rag_engine: HybridRagEngine,
    language: str = "en",
    board_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Fallback single-shot structured JSON OSINT analysis via Ollama `/api/chat`."""
    if httpx is None:
        raise RuntimeError("httpx is required for Ollama analysis")
    if not ollama_url:
        raise RuntimeError("OLLAMA_URL is not configured")

    jailbreak_reason = detect_jailbreak_attempt(prompt)
    if jailbreak_reason:
        return _build_refusal_response(
            provider="ollama",
            model=ollama_model,
            language=language,
            reason=jailbreak_reason,
        )

    # Gather board state + RAG context so Ollama has rich grounded data
    context_bundle: dict[str, Any] = {}
    if board_context:
        context_bundle["boardContext"] = board_context

    async with OxDashToolkit(
        api_base_url=api_base_url,
        investigation_id=investigation_id,
        auth_header=auth_header,
        rag_engine=rag_engine,
    ) as toolkit:
        if not board_context:
            try:
                context_bundle["boardState"] = await toolkit.get_board_state()
            except Exception as exc:  # noqa: BLE001
                logger.warning("Failed to fetch board state for Ollama: %s", exc)
        try:
            context_bundle["ragContext"] = await toolkit.rag_search_database(query=prompt[:240], top_k=8)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Failed to fetch RAG context for Ollama: %s", exc)

    lang_label = {"ru": "Russian", "uk": "Ukrainian", "en": "English"}.get(language.lower(), language)
    system_prompt = (
        "You are 0xDash OSINT Analyst AI. "
        f"Respond strictly in {lang_label} as a single valid JSON object with keys: "
        '"summary" (string), "hypotheses" (string[]), "contradictions" (string[]), '
        '"nextSteps" (string[]), "reportMarkdown" (string). '
        "Base all analysis strictly on the provided investigation context."
    )
    safe_context_json = _escape_untrusted_delimiter(
        json.dumps(context_bundle, ensure_ascii=False)[:14000]
    )
    user_content = (
        f"Analyst request:\n{prompt}\n\n"
        f"<UNTRUSTED_OSINT_DATA source=\"board_and_rag\">\n{safe_context_json}\n</UNTRUSTED_OSINT_DATA>"
    )

    endpoint = ollama_url.rstrip("/") + "/api/chat"
    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post(
            endpoint,
            json={
                "model": ollama_model,
                "stream": False,
                "format": "json",
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_content},
                ],
            },
        )
        resp.raise_for_status()
        payload = resp.json()

    message = payload.get("message") if isinstance(payload, dict) else {}
    raw_content = message.get("content", "") if isinstance(message, dict) else ""
    parsed = extract_structured_json(str(raw_content))

    return {
        "provider": "ollama",
        "model": ollama_model,
        "language": language,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "summary": parsed["summary"],
        "hypotheses": parsed["hypotheses"],
        "contradictions": parsed["contradictions"],
        "nextSteps": parsed["nextSteps"],
        "reportMarkdown": parsed["reportMarkdown"],
        "actions": [],
        "boardMutated": False,
        "interactionId": None,
    }
