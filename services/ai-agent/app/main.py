"""FastAPI entrypoint for the 0xDash Autonomous Gemini OSINT Copilot & RAG microservice."""

from __future__ import annotations

import logging
import os
from typing import Any, Literal

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from app import __version__
from app.agent import resolve_gemini_model, run_gemini_agent, run_ollama_analysis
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

# Shared in-memory embedding cache across requests
_EMBEDDING_CACHE = EmbeddingCache(max_entries=2048, ttl_seconds=3600.0)


def _get_rag_engine() -> HybridRagEngine:
    return HybridRagEngine(
        api_base_url=OXDASH_API_URL,
        gemini_api_key=os.getenv("GEMINI_API_KEY", GEMINI_API_KEY).strip() or None,
        embedding_model=EMBEDDING_MODEL,
        cache=_EMBEDDING_CACHE,
    )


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

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    investigationId: str = Field(..., min_length=1)
    prompt: str | None = None
    provider: Literal["gemini", "ollama", "auto"] = "auto"
    model: str | None = None
    language: str = "en"
    maxIterations: int = Field(default=6, ge=1, le=10)
    boardState: dict[str, Any] | None = None


class AgentRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    investigationId: str = Field(..., min_length=1)
    prompt: str = Field(..., min_length=1, max_length=12000)
    provider: Literal["gemini", "ollama", "auto"] = "auto"
    model: str | None = None
    language: str = "en"
    maxIterations: int = Field(default=6, ge=1, le=10)
    previousInteractionId: str | None = None
    boardState: dict[str, Any] | None = None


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


@app.post("/analyze")
async def analyze(
    req: AnalyzeRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    cfg = _runtime_config()
    provider = _select_provider(req.provider, cfg)
    rag_engine = _get_rag_engine()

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
                auth_header=authorization,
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
            auth_header=authorization,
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
    except Exception as exc:  # noqa: BLE001
        logger.exception("Analysis failed for investigation %s", req.investigationId)
        raise HTTPException(status_code=502, detail=f"AI analysis failed: {exc}") from exc


@app.post("/agent")
async def agent_run(
    req: AgentRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    cfg = _runtime_config()
    provider = _select_provider(req.provider, cfg)
    rag_engine = _get_rag_engine()

    try:
        if provider == "ollama":
            return await run_ollama_analysis(
                investigation_id=req.investigationId,
                prompt=req.prompt,
                auth_header=authorization,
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
            auth_header=authorization,
            api_base_url=OXDASH_API_URL,
            gemini_api_key=cfg["geminiKey"],
            rag_engine=rag_engine,
            language=req.language,
            max_iterations=req.maxIterations,
            model=req.model or cfg["geminiModel"],
            previous_interaction_id=req.previousInteractionId,
            board_context=req.boardState,
        )
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        logger.exception("Autonomous agent failed for investigation %s", req.investigationId)
        raise HTTPException(status_code=502, detail=f"AI agent execution failed: {exc}") from exc
