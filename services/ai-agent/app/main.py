"""FastAPI entrypoint for the 0xDash Autonomous Gemini OSINT Copilot & RAG microservice."""

from __future__ import annotations

import hmac
import logging
import os
import urllib.parse
from typing import Any, Literal

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from app import __version__
from app.agent import (
    GeminiQuotaExhaustedError,
    resolve_gemini_model,
    run_gemini_agent,
    run_ollama_analysis,
)
from app.rag import EMBEDDING_MODEL, EmbeddingCache, HybridRagEngine

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("oxdash.ai_agent")

OXDASH_API_URL = os.getenv("OXDASH_API_URL", "http://api:4000/api/v1").rstrip("/")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = resolve_gemini_model(os.getenv("GEMINI_MODEL"))
OLLAMA_URL = os.getenv("OLLAMA_URL", "").strip()
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.1:8b").strip() or "llama3.1:8b"

# Shared embedding cache across requests (with optional disk persistence)
_EMBEDDING_CACHE = EmbeddingCache(
    max_entries=4096,
    ttl_seconds=3600.0,
    persist_path=os.getenv("RAG_CACHE_PATH", "/tmp/oxdash_rag_cache.json").strip() or None,
)


def _get_rag_engine(gemini_key_override: str | None = None) -> HybridRagEngine:
    effective_key = (gemini_key_override or os.getenv("GEMINI_API_KEY", GEMINI_API_KEY)).strip() or None
    return HybridRagEngine(
        api_base_url=OXDASH_API_URL,
        gemini_api_key=effective_key,
        embedding_model=EMBEDDING_MODEL,
        cache=_EMBEDDING_CACHE,
    )


def _require_auth_and_internal_secret(
    authorization: str | None,
    internal_secret_header: str | None,
) -> str:
    expected_secret = os.getenv("AI_AGENT_INTERNAL_SECRET", "").strip()
    if expected_secret and not hmac.compare_digest(internal_secret_header or "", expected_secret):
        raise HTTPException(status_code=403, detail="Forbidden: invalid internal service secret")
    if not authorization or not authorization.lower().startswith("bearer ") or len(authorization) < 16:
        raise HTTPException(status_code=401, detail="Unauthorized: Bearer token required")
    return authorization


def _validate_ollama_override(raw_url: str | None) -> str | None:
    if not raw_url or not raw_url.strip():
        return None
    candidate = raw_url.strip().rstrip("/")
    parsed = urllib.parse.urlparse(candidate)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Invalid X-Ollama-Url header")
    if parsed.username or parsed.password:
        raise HTTPException(status_code=400, detail="X-Ollama-Url must not include credentials")
    host = parsed.hostname.lower().strip("[]")
    # Always block cloud metadata & link-local addresses regardless of AI_AGENT_INTERNAL_SECRET
    blocked_hosts = {"metadata.google.internal", "metadata.goog", "instance-data", "100.100.100.200", "fd00:ec2::254"}
    if host in blocked_hosts or host.startswith(("169.254.", "fe80:", "::ffff:169.254.", "64:ff9b::", "2002:a9fe:")) or host.isdigit():
        raise HTTPException(status_code=400, detail="X-Ollama-Url cannot target cloud metadata or link-local endpoints")
    # Only allow arbitrary Ollama host/port overrides when internal service secret is configured (trusted API proxy)
    # or when targeting local Ollama on its standard port (11434) to prevent arbitrary port probing.
    expected_secret = os.getenv("AI_AGENT_INTERNAL_SECRET", "").strip()
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    if not expected_secret and (host not in {"localhost", "127.0.0.1", "host.docker.internal", "ollama"} or port != 11434):
        raise HTTPException(status_code=403, detail="X-Ollama-Url override requires AI_AGENT_INTERNAL_SECRET")
    return candidate


def _runtime_config() -> dict[str, Any]:
    gemini_key = os.getenv("GEMINI_API_KEY", GEMINI_API_KEY).strip()
    ollama_url = os.getenv("OLLAMA_URL", OLLAMA_URL).strip()
    gemini_model = resolve_gemini_model(os.getenv("GEMINI_MODEL", GEMINI_MODEL))
    ollama_model = os.getenv("OLLAMA_MODEL", OLLAMA_MODEL).strip() or "llama3.1:8b"
    gemini_configured = bool(gemini_key)
    ollama_configured = bool(ollama_url)
    if gemini_configured:
        default_provider = "gemini"
    elif ollama_configured:
        default_provider = "ollama"
    else:
        default_provider = "none"
    return {
        "geminiKey": gemini_key,
        "ollamaUrl": ollama_url,
        "geminiConfigured": gemini_configured,
        "ollamaConfigured": ollama_configured,
        "defaultProvider": default_provider,
        "geminiModel": gemini_model,
        "ollamaModel": ollama_model,
    }


app = FastAPI(
    title="0xDash AI OSINT Copilot",
    version=__version__,
    description="Autonomous Gemini Interactions API OSINT Copilot + Hybrid Vector/DB RAG microservice",
)

_CORS_ORIGINS = [
    o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip() and o.strip() != "*"
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_CORS_ORIGINS or ["http://localhost:3000"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)


_SAFE_ID_PATTERN = r"^[a-zA-Z0-9_-]{1,64}$"
_SAFE_MODEL_PATTERN = r"^[a-zA-Z0-9._:/-]{1,80}$"


class AnalyzeRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    investigationId: str = Field(..., min_length=1, max_length=64, pattern=_SAFE_ID_PATTERN)
    prompt: str | None = Field(default=None, max_length=24000)
    provider: Literal["gemini", "ollama", "auto"] = "auto"
    model: str | None = Field(default=None, max_length=80, pattern=_SAFE_MODEL_PATTERN)
    language: Literal["ru", "uk", "en"] = "ru"
    maxIterations: int = Field(default=10, ge=1, le=16)
    boardState: dict[str, Any] | None = None


class AgentRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    investigationId: str = Field(..., min_length=1, max_length=64, pattern=_SAFE_ID_PATTERN)
    prompt: str = Field(..., min_length=1, max_length=24000)
    provider: Literal["gemini", "ollama", "auto"] = "auto"
    model: str | None = Field(default=None, max_length=80, pattern=_SAFE_MODEL_PATTERN)
    language: Literal["ru", "uk", "en"] = "ru"
    maxIterations: int = Field(default=12, ge=1, le=16)
    previousInteractionId: str | None = Field(default=None, max_length=200)
    boardState: dict[str, Any] | None = None
    chatHistory: list[dict[str, Any]] | None = None


class RagQueryRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    query: str = Field(..., min_length=1, max_length=500)
    investigationId: str | None = Field(default=None, max_length=64, pattern=_SAFE_ID_PATTERN)
    searchType: str | None = Field(default=None, max_length=40)
    topK: int = Field(default=8, ge=1, le=30)


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "0xdash-ai-agent",
        "version": __version__,
    }


@app.get("/status")
async def status() -> dict[str, Any]:
    cfg = _runtime_config()
    return {
        "geminiConfigured": cfg["geminiConfigured"],
        "ollamaConfigured": cfg["ollamaConfigured"],
        "defaultProvider": cfg["defaultProvider"],
        "geminiModel": cfg["geminiModel"],
        "ollamaModel": cfg["ollamaModel"],
        "agentMode": True,
        "embeddingModel": EMBEDDING_MODEL,
    }


def _select_provider(requested: str, cfg: dict[str, Any]) -> Literal["gemini", "ollama"]:
    if requested == "gemini":
        if not cfg["geminiConfigured"]:
            raise HTTPException(status_code=503, detail="Gemini provider requested but GEMINI_API_KEY is not configured")
        return "gemini"
    if requested == "ollama":
        if not cfg["ollamaConfigured"]:
            raise HTTPException(status_code=503, detail="Ollama provider requested but OLLAMA_URL is not configured")
        return "ollama"
    # auto
    if cfg["geminiConfigured"]:
        return "gemini"
    if cfg["ollamaConfigured"]:
        return "ollama"
    raise HTTPException(
        status_code=503,
        detail="No AI provider is configured. Set GEMINI_API_KEY or OLLAMA_URL.",
    )


@app.post("/rag/query")
async def rag_query(
    req: RagQueryRequest,
    authorization: str | None = Header(default=None),
    x_internal_secret: str | None = Header(default=None),
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _require_auth_and_internal_secret(authorization, x_internal_secret)
    rag_engine = _get_rag_engine(gemini_key_override=x_gemini_api_key)
    try:
        return await rag_engine.retrieve(
            query=req.query,
            auth_header=auth,
            investigation_id=req.investigationId,
            search_type=req.searchType,
            top_k=req.topK,
        )
    except Exception:  # noqa: BLE001
        logger.exception("RAG query failed")
        raise HTTPException(status_code=502, detail="RAG retrieval failed")


@app.post("/analyze")
async def analyze(
    req: AnalyzeRequest,
    authorization: str | None = Header(default=None),
    x_internal_secret: str | None = Header(default=None),
    x_gemini_api_key: str | None = Header(default=None),
    x_ollama_url: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _require_auth_and_internal_secret(authorization, x_internal_secret)
    cfg = _runtime_config()
    if x_gemini_api_key and x_gemini_api_key.strip():
        cfg["geminiKey"] = x_gemini_api_key.strip()
        cfg["geminiConfigured"] = True
    ollama_override = _validate_ollama_override(x_ollama_url)
    if ollama_override:
        cfg["ollamaUrl"] = ollama_override
        cfg["ollamaConfigured"] = True
    provider = _select_provider(req.provider, cfg)
    rag_engine = _get_rag_engine(gemini_key_override=cfg["geminiKey"])

    default_prompt = (
        "Perform a comprehensive one-click OSINT analysis of this investigation board. "
        "Inspect the current board state, run a hybrid RAG database search for cross-case correlations, "
        "identify key threat hypotheses, contradictions or evidence gaps, and prioritize concrete next steps."
    )
    effective_prompt = (req.prompt or "").strip() or default_prompt

    try:
        if provider == "ollama":
            return await run_ollama_analysis(
                investigation_id=req.investigationId,
                prompt=effective_prompt,
                auth_header=auth,
                api_base_url=OXDASH_API_URL,
                ollama_url=cfg["ollamaUrl"],
                ollama_model=req.model or cfg["ollamaModel"],
                rag_engine=rag_engine,
                language=req.language,
                board_context=req.boardState,
            )

        return await run_gemini_agent(
            investigation_id=req.investigationId,
            prompt=effective_prompt,
            auth_header=auth,
            api_base_url=OXDASH_API_URL,
            gemini_api_key=cfg["geminiKey"],
            rag_engine=rag_engine,
            language=req.language,
            max_iterations=req.maxIterations,
            model=req.model or cfg["geminiModel"],
            previous_interaction_id=None,
            board_context=req.boardState,
        )
    except HTTPException:
        raise
    except GeminiQuotaExhaustedError as exc:
        logger.warning("Gemini quota exhausted during analyze for %s: %s", req.investigationId, exc)
        raise HTTPException(status_code=429, detail=str(exc))
    except Exception:  # noqa: BLE001
        logger.exception("Analysis failed for investigation %s", req.investigationId)
        raise HTTPException(status_code=502, detail="AI analysis failed due to upstream provider error")


@app.post("/agent")
async def agent_run(
    req: AgentRequest,
    authorization: str | None = Header(default=None),
    x_internal_secret: str | None = Header(default=None),
    x_gemini_api_key: str | None = Header(default=None),
    x_ollama_url: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _require_auth_and_internal_secret(authorization, x_internal_secret)
    cfg = _runtime_config()
    if x_gemini_api_key and x_gemini_api_key.strip():
        cfg["geminiKey"] = x_gemini_api_key.strip()
        cfg["geminiConfigured"] = True
    ollama_override = _validate_ollama_override(x_ollama_url)
    if ollama_override:
        cfg["ollamaUrl"] = ollama_override
        cfg["ollamaConfigured"] = True
    provider = _select_provider(req.provider, cfg)
    rag_engine = _get_rag_engine(gemini_key_override=cfg["geminiKey"])

    try:
        if provider == "ollama":
            return await run_ollama_analysis(
                investigation_id=req.investigationId,
                prompt=req.prompt,
                auth_header=auth,
                api_base_url=OXDASH_API_URL,
                ollama_url=cfg["ollamaUrl"],
                ollama_model=req.model or cfg["ollamaModel"],
                rag_engine=rag_engine,
                language=req.language,
                board_context=req.boardState,
            )

        return await run_gemini_agent(
            investigation_id=req.investigationId,
            prompt=req.prompt,
            auth_header=auth,
            api_base_url=OXDASH_API_URL,
            gemini_api_key=cfg["geminiKey"],
            rag_engine=rag_engine,
            language=req.language,
            max_iterations=req.maxIterations,
            model=req.model or cfg["geminiModel"],
            previous_interaction_id=req.previousInteractionId,
            board_context=req.boardState,
            chat_history=req.chatHistory,
        )
    except HTTPException:
        raise
    except GeminiQuotaExhaustedError as exc:
        logger.warning("Gemini quota exhausted during agent_run for %s: %s", req.investigationId, exc)
        raise HTTPException(status_code=429, detail=str(exc))
    except Exception:  # noqa: BLE001
        logger.exception("Autonomous agent failed for investigation %s", req.investigationId)
        raise HTTPException(status_code=502, detail="AI agent execution failed due to upstream provider error")
