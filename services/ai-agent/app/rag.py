"""Hybrid Vector + Database/OpenSearch RAG engine for 0xDash.

Respects 0xDash ACL/RBAC by forwarding the caller's Authorization header to:
  - GET /search?q=...
  - GET /investigations/{investigationId}/graph

When GEMINI_API_KEY is configured, computes dense embeddings via `gemini-embedding-001`
(`client.models.embed_content`) with an in-memory SHA-256 LRU+TTL cache and ranks
candidates by cosine similarity + BM25/keyword boost. Gracefully falls back to
BM25/keyword ranking when embeddings are unavailable.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import math
import os
import re
import tempfile
import threading
import time
from collections import Counter, OrderedDict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Sequence

import numpy as np

try:
    import httpx
except ImportError:  # pragma: no cover - allows unit tests without httpx installed
    httpx = None  # type: ignore[assignment]

try:
    from google import genai
except ImportError:  # pragma: no cover - allows unit tests without google-genai
    genai = None  # type: ignore[assignment]

logger = logging.getLogger("oxdash.rag")

EMBEDDING_MODEL = "gemini-embedding-001"
_TOKEN_RE = re.compile(r"[\w._:/@-]{2,}", re.UNICODE)
_MAX_CHUNK_CHARS = 1800
_CHUNK_OVERLAP_CHARS = 200
_EMBED_BATCH_SIZE = 32


def split_with_overlap(text: str, chunk_size: int = _MAX_CHUNK_CHARS, overlap: int = _CHUNK_OVERLAP_CHARS) -> list[str]:
    """Split long OSINT payloads/notes into overlapping windows so details are never silently truncated."""
    cleaned = (text or "").strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]
    step = max(200, chunk_size - overlap)
    parts: list[str] = []
    for start in range(0, len(cleaned), step):
        piece = cleaned[start : start + chunk_size]
        if piece:
            parts.append(piece)
        if start + chunk_size >= len(cleaned) or len(parts) >= 8:
            break
    return parts


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", errors="ignore")).hexdigest()


def tokenize(text: str) -> list[str]:
    if not text:
        return []
    return [tok.lower() for tok in _TOKEN_RE.findall(text)]


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    """Compute cosine similarity between two numeric vectors using NumPy."""
    if not a or not b or len(a) != len(b):
        return 0.0
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    norm_a = float(np.linalg.norm(va))
    norm_b = float(np.linalg.norm(vb))
    if norm_a == 0.0 or norm_b == 0.0 or not math.isfinite(norm_a) or not math.isfinite(norm_b):
        return 0.0
    sim = float(np.dot(va, vb) / (norm_a * norm_b))
    if not math.isfinite(sim):
        return 0.0
    return max(-1.0, min(1.0, sim))


def _compact_json(value: Any, max_chars: int = 1000) -> str:
    if value is None:
        return ""
    try:
        rendered = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError):
        rendered = str(value)
    if len(rendered) > max_chars:
        return rendered[: max_chars - 3] + "..."
    return rendered


@dataclass
class RagChunk:
    id: str
    source_type: str  # search_hit | entity | finding | provider_result | note | edge
    title: str
    text: str
    metadata: dict[str, Any] = field(default_factory=dict)
    score: float = 0.0
    vector_score: float = 0.0
    keyword_score: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "sourceType": self.source_type,
            "title": self.title,
            "text": self.text,
            "metadata": self.metadata,
            "score": round(self.score, 4),
            "vectorScore": round(self.vector_score, 4),
            "keywordScore": round(self.keyword_score, 4),
        }


class EmbeddingCache:
    """Thread-safe LRU + TTL cache keyed by SHA-256 hash of chunk text, with optional disk persistence."""

    def __init__(
        self,
        max_entries: int = 4096,
        ttl_seconds: float = 3600.0,
        persist_path: str | None = None,
    ) -> None:
        self.max_entries = max(1, max_entries)
        self.ttl_seconds = max(1.0, ttl_seconds)
        self.persist_path = Path(persist_path) if persist_path else None
        self._store: OrderedDict[str, tuple[float, list[float]]] = OrderedDict()
        self._lock = threading.Lock()
        self._dirty = 0
        self._load_from_disk()

    def _load_from_disk(self) -> None:
        if not self.persist_path or not self.persist_path.is_file():
            return
        try:
            raw = json.loads(self.persist_path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                return
            now = time.time()
            mono_now = time.monotonic()
            for key, item in raw.items():
                if not isinstance(item, dict):
                    continue
                exp_epoch = float(item.get("exp", 0))
                vec = item.get("v")
                if exp_epoch > now and isinstance(vec, list) and vec:
                    rem = min(self.ttl_seconds, exp_epoch - now)
                    self._store[str(key)] = (mono_now + rem, [float(x) for x in vec])
                    if len(self._store) >= self.max_entries:
                        break
        except Exception as exc:  # noqa: BLE001
            logger.debug("Could not load persisted embedding cache: %s", exc)

    def _flush_to_disk(self) -> None:
        if not self.persist_path:
            return
        try:
            self.persist_path.parent.mkdir(parents=True, exist_ok=True)
            now = time.time()
            mono_now = time.monotonic()
            payload: dict[str, Any] = {}
            for key, (exp_mono, vec) in list(self._store.items()):
                rem = exp_mono - mono_now
                if rem > 5.0:
                    payload[key] = {"exp": round(now + rem, 1), "v": vec}
            tmp_fd, tmp_name = tempfile.mkstemp(
                prefix=".rag-cache-",
                suffix=".tmp",
                dir=str(self.persist_path.parent),
            )
            try:
                with os.fdopen(tmp_fd, "w", encoding="utf-8") as fh:
                    fh.write(json.dumps(payload, separators=(",", ":")))
                os.replace(tmp_name, self.persist_path)
            except Exception:
                try:
                    os.unlink(tmp_name)
                except OSError:
                    pass
                raise
        except Exception as exc:  # noqa: BLE001
            logger.debug("Could not persist embedding cache: %s", exc)

    def get(self, text: str) -> list[float] | None:
        key = sha256_text(text)
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, vector = entry
            if now >= expires_at:
                self._store.pop(key, None)
                return None
            self._store.move_to_end(key)
            return vector

    def set(self, text: str, vector: list[float]) -> None:
        key = sha256_text(text)
        expires_at = time.monotonic() + self.ttl_seconds
        with self._lock:
            self._store[key] = (expires_at, vector)
            self._store.move_to_end(key)
            while len(self._store) > self.max_entries:
                self._store.popitem(last=False)
            self._dirty += 1
            if self.persist_path and self._dirty >= 16:
                self._dirty = 0
                self._flush_to_disk()

    def flush(self) -> None:
        with self._lock:
            self._dirty = 0
            self._flush_to_disk()

    def __len__(self) -> int:
        with self._lock:
            return len(self._store)


class HybridRagEngine:
    """Hybrid dense-vector (gemini-embedding-001) + BM25/keyword RAG engine."""

    def __init__(
        self,
        api_base_url: str,
        gemini_api_key: str | None = None,
        embedding_model: str = EMBEDDING_MODEL,
        cache: EmbeddingCache | None = None,
    ) -> None:
        self.api_base_url = api_base_url.rstrip("/")
        self.gemini_api_key = (gemini_api_key or "").strip() or None
        self.embedding_model = embedding_model or EMBEDDING_MODEL
        self.cache = cache if cache is not None else EmbeddingCache()
        self._genai_client: Any = None

    def _get_genai_client(self) -> Any:
        if not self.gemini_api_key or genai is None:
            return None
        if self._genai_client is None:
            self._genai_client = genai.Client(api_key=self.gemini_api_key)
        return self._genai_client

    def embed_texts(self, texts: list[str]) -> list[list[float]] | None:
        """Return embedding vectors for texts using gemini-embedding-001 + LRU/TTL cache.

        Returns None if Gemini is not configured or embedding fails so caller can
        gracefully fall back to BM25/keyword ranking.
        """
        if not texts:
            return []
        client = self._get_genai_client()
        if client is None:
            return None

        results: list[list[float] | None] = [None] * len(texts)
        missing_indices: list[int] = []
        missing_texts: list[str] = []

        for idx, raw in enumerate(texts):
            normalized = raw.strip()[:_MAX_CHUNK_CHARS]
            cached = self.cache.get(normalized)
            if cached is not None:
                results[idx] = cached
            else:
                missing_indices.append(idx)
                missing_texts.append(normalized)

        if missing_texts:
            try:
                for start in range(0, len(missing_texts), _EMBED_BATCH_SIZE):
                    batch = missing_texts[start : start + _EMBED_BATCH_SIZE]
                    batch_indices = missing_indices[start : start + _EMBED_BATCH_SIZE]
                    response = client.models.embed_content(
                        model=self.embedding_model,
                        contents=batch,
                    )
                    embeddings = getattr(response, "embeddings", None)
                    if not embeddings or len(embeddings) != len(batch):
                        logger.warning("Unexpected embedding response length from %s", self.embedding_model)
                        return None
                    for offset, emb in enumerate(embeddings):
                        values = list(getattr(emb, "values", None) or [])
                        if not values:
                            return None
                        target_idx = batch_indices[offset]
                        results[target_idx] = values
                        self.cache.set(batch[offset], values)
            except Exception as exc:  # noqa: BLE001
                logger.warning("Embedding call failed, falling back to BM25/keyword ranking: %s", exc)
                return None

        if any(vec is None for vec in results):
            return None
        return [vec for vec in results if vec is not None]

    @staticmethod
    def build_chunks_from_search(search_response: dict[str, Any]) -> list[RagChunk]:
        items = search_response.get("items")
        if not isinstance(items, list):
            return []

        chunks: list[RagChunk] = []
        for idx, item in enumerate(items):
            if not isinstance(item, dict):
                continue
            item_type = str(item.get("type") or "search_hit")
            item_id = str(item.get("id") or f"hit-{idx}")
            title = str(item.get("title") or item_id)
            snippet = str(item.get("snippet") or "")
            kind = item.get("kind")
            severity = item.get("severity")
            parts = [f"[{item_type.upper()}] {title}"]
            if kind:
                parts.append(f"Kind: {kind}")
            if severity:
                parts.append(f"Severity: {severity}")
            if snippet:
                parts.append(snippet)
            text = " | ".join(parts)[:_MAX_CHUNK_CHARS]
            chunks.append(
                RagChunk(
                    id=item_id,
                    source_type="search_hit",
                    title=title,
                    text=text,
                    metadata={
                        "docType": item_type,
                        "investigationId": item.get("investigationId"),
                        "entityId": item.get("entityId"),
                        "kind": kind,
                        "severity": severity,
                        "searchScore": item.get("score"),
                        "createdAt": item.get("createdAt"),
                    },
                )
            )
        return chunks

    @staticmethod
    def build_chunks_from_graph(graph: dict[str, Any], investigation_id: str | None = None) -> list[RagChunk]:
        if not isinstance(graph, dict):
            return []

        chunks: list[RagChunk] = []
        nodes = graph.get("nodes") if isinstance(graph.get("nodes"), list) else []
        node_labels: dict[str, str] = {}

        for node in nodes:
            if not isinstance(node, dict):
                continue
            nid = str(node.get("id") or "")
            label = str(node.get("label") or node.get("value") or nid)
            kind = str(node.get("kind") or "UNKNOWN")
            risk = node.get("riskScore", 0)
            notes = str(node.get("notes") or "").strip()
            node_labels[nid] = label

            entity_parts = [f"[ENTITY {kind}] {label}", f"riskScore={risk}"]
            if notes:
                entity_parts.append(f"notes={notes}")
            chunks.append(
                RagChunk(
                    id=nid or f"entity-{len(chunks)}",
                    source_type="entity",
                    title=f"{kind}: {label}",
                    text=" | ".join(entity_parts)[:_MAX_CHUNK_CHARS],
                    metadata={
                        "investigationId": investigation_id,
                        "entityId": nid,
                        "kind": kind,
                        "riskScore": risk,
                    },
                )
            )

            findings = node.get("findings") if isinstance(node.get("findings"), list) else []
            for f_idx, finding in enumerate(findings):
                if not isinstance(finding, dict):
                    continue
                fid = str(finding.get("id") or f"{nid}-finding-{f_idx}")
                sev = str(finding.get("severity") or "INFO")
                src = str(finding.get("source") or "provider")
                ftitle = str(finding.get("title") or "Finding")
                fdesc = str(finding.get("description") or "")
                fscore = finding.get("score", 0)
                chunks.append(
                    RagChunk(
                        id=fid,
                        source_type="finding",
                        title=f"[{sev}] {ftitle} ({label})",
                        text=f"[FINDING {sev}] entity={label} ({kind}) source={src} score={fscore} | {ftitle}: {fdesc}"[:_MAX_CHUNK_CHARS],
                        metadata={
                            "investigationId": investigation_id,
                            "entityId": nid,
                            "severity": sev,
                            "source": src,
                            "score": fscore,
                        },
                    )
                )

            results = node.get("results") if isinstance(node.get("results"), list) else []
            for r_idx, res in enumerate(results):
                if not isinstance(res, dict):
                    continue
                rid = str(res.get("id") or f"{nid}-result-{r_idx}")
                provider = str(res.get("provider") or "unknown")
                status = str(res.get("status") or "UNKNOWN")
                if status in {"NOT_FOUND", "DISABLED"} and not res.get("data"):
                    continue
                data_preview = _compact_json(res.get("data"), max_chars=1100)
                err = str(res.get("error") or "").strip()
                body = data_preview or (f"error={err}" if err else "no data")
                chunks.append(
                    RagChunk(
                        id=rid,
                        source_type="provider_result",
                        title=f"{provider} -> {label} ({status})",
                        text=f"[PROVIDER {provider} {status}] entity={label} ({kind}) | {body}"[:_MAX_CHUNK_CHARS],
                        metadata={
                            "investigationId": investigation_id,
                            "entityId": nid,
                            "provider": provider,
                            "status": status,
                            "fetchedAt": res.get("fetchedAt"),
                        },
                    )
                )

        # Edges (computed + manual)
        all_edges: list[dict[str, Any]] = []
        for key in ("edges", "manualEdges"):
            raw_edges = graph.get(key)
            if isinstance(raw_edges, list):
                all_edges.extend(e for e in raw_edges if isinstance(e, dict))

        for e_idx, edge in enumerate(all_edges):
            src_id = str(edge.get("source") or "")
            tgt_id = str(edge.get("target") or "")
            rel = str(edge.get("relation") or "linked")
            src_label = node_labels.get(src_id, src_id)
            tgt_label = node_labels.get(tgt_id, tgt_id)
            eid = str(edge.get("id") or f"edge-{e_idx}")
            chunks.append(
                RagChunk(
                    id=eid,
                    source_type="edge",
                    title=f"{src_label} -[{rel}]-> {tgt_label}",
                    text=f"[RELATION] {src_label} ({src_id}) --[{rel}]--> {tgt_label} ({tgt_id}) source={edge.get('sourceName', 'graph')} confidence={edge.get('confidence', 1.0)}"[:_MAX_CHUNK_CHARS],
                    metadata={
                        "investigationId": investigation_id,
                        "source": src_id,
                        "target": tgt_id,
                        "relation": rel,
                    },
                )
            )

        # Board notes
        raw_notes = graph.get("notes")
        if isinstance(raw_notes, list):
            for n_idx, note in enumerate(raw_notes):
                if isinstance(note, str) and note.strip():
                    chunks.append(
                        RagChunk(
                            id=f"note-{n_idx}",
                            source_type="note",
                            title=note.strip()[:80],
                            text=f"[NOTE] {note.strip()}"[:_MAX_CHUNK_CHARS],
                            metadata={"investigationId": investigation_id},
                        )
                    )
                elif isinstance(note, dict):
                    nid = str(note.get("id") or f"note-{n_idx}")
                    title = str(note.get("title") or "Board Note").strip()
                    body = " ".join(
                        str(note.get(k)).strip()
                        for k in ("body", "text", "content")
                        if isinstance(note.get(k), str) and str(note.get(k)).strip()
                    )
                    if title or body:
                        kind_tag = str(note.get("kind") or "note").upper()
                        full_note = f"[{kind_tag}] {title}: {body}"
                        for part_idx, piece in enumerate(split_with_overlap(full_note)):
                            chunks.append(
                                RagChunk(
                                    id=f"{nid}#p{part_idx}" if part_idx else nid,
                                    source_type="note",
                                    title=title or body[:80],
                                    text=piece,
                                    metadata={
                                        "investigationId": investigation_id,
                                        "noteId": nid,
                                        "kind": note.get("kind") or "note",
                                    },
                                )
                            )

        # Geo maps & clusters on the board
        raw_maps = graph.get("maps")
        if isinstance(raw_maps, list):
            for m_idx, m in enumerate(raw_maps):
                if not isinstance(m, dict):
                    continue
                mid = str(m.get("id") or f"map-{m_idx}")
                label = str(m.get("label") or "Geo Point")
                lat = m.get("lat")
                lon = m.get("lon")
                chunks.append(
                    RagChunk(
                        id=mid,
                        source_type="geo_map",
                        title=f"Geo: {label}",
                        text=f"[GEO_MAP] {label} lat={lat} lon={lon} sourceNode={m.get('sourceNodeId', '')}"[:_MAX_CHUNK_CHARS],
                        metadata={"investigationId": investigation_id, "lat": lat, "lon": lon},
                    )
                )

        raw_clusters = graph.get("clusters")
        if isinstance(raw_clusters, list):
            for c_idx, cl in enumerate(raw_clusters):
                if not isinstance(cl, dict):
                    continue
                cid = str(cl.get("id") or f"cluster-{c_idx}")
                cname = str(cl.get("name") or "Cluster")
                cids = cl.get("cardIds") if isinstance(cl.get("cardIds"), list) else []
                members = [node_labels.get(str(x), str(x)) for x in cids[:20]]
                chunks.append(
                    RagChunk(
                        id=cid,
                        source_type="cluster",
                        title=f"Cluster: {cname}",
                        text=f"[CLUSTER] {cname} members={', '.join(members)}"[:_MAX_CHUNK_CHARS],
                        metadata={"investigationId": investigation_id, "memberCount": len(cids)},
                    )
                )

        return chunks

    @staticmethod
    def build_chunks_from_timeline(timeline: dict[str, Any], investigation_id: str | None = None) -> list[RagChunk]:
        items = timeline.get("items") if isinstance(timeline, dict) else None
        if not isinstance(items, list):
            return []
        chunks: list[RagChunk] = []
        for idx, ev in enumerate(items[:60]):
            if not isinstance(ev, dict):
                continue
            eid = str(ev.get("id") or f"tl-{idx}")
            title = str(ev.get("title") or ev.get("kind") or "Timeline Event")
            summary = str(ev.get("summary") or "")
            occurred = str(ev.get("occurredAt") or "")
            chunks.append(
                RagChunk(
                    id=eid,
                    source_type="timeline",
                    title=f"[{occurred[:10]}] {title}",
                    text=f"[TIMELINE {ev.get('kind', '')} {occurred}] {title} | {summary}"[:_MAX_CHUNK_CHARS],
                    metadata={"investigationId": investigation_id, "occurredAt": occurred, "severity": ev.get("severity")},
                )
            )
        return chunks

    @staticmethod
    def build_chunks_from_evidence(evidence: dict[str, Any], investigation_id: str | None = None) -> list[RagChunk]:
        items = evidence.get("items") if isinstance(evidence, dict) else None
        if not isinstance(items, list):
            return []
        chunks: list[RagChunk] = []
        for idx, ev in enumerate(items[:40]):
            if not isinstance(ev, dict):
                continue
            eid = str(ev.get("id") or f"ev-{idx}")
            title = str(ev.get("title") or "Evidence")
            analysis = ev.get("analysis") if isinstance(ev.get("analysis"), dict) else {}
            meta_str = _compact_json(analysis.get("metadata"), max_chars=2400)
            warnings = analysis.get("warnings") if isinstance(analysis.get("warnings"), list) else []
            full_text = (
                f"[EVIDENCE {ev.get('kind', 'file')}] {title} mime={ev.get('mimeType', '')} "
                f"sha256={ev.get('sha256') or analysis.get('sha256', '')} "
                f"md5={analysis.get('md5', '')} warnings={warnings} | metadata={meta_str}"
            )
            for part_idx, piece in enumerate(split_with_overlap(full_text)):
                chunks.append(
                    RagChunk(
                        id=f"{eid}#p{part_idx}" if part_idx else eid,
                        source_type="evidence",
                        title=f"Evidence: {title}",
                        text=piece,
                        metadata={"investigationId": investigation_id, "evidenceId": eid, "sha256": ev.get("sha256")},
                    )
                )
        return chunks

    @staticmethod
    def build_chunks_from_correlations(corr_data: dict[str, Any], investigation_id: str | None = None) -> list[RagChunk]:
        corr = corr_data.get("correlations") if isinstance(corr_data, dict) else None
        if not isinstance(corr, dict):
            return []
        chunks: list[RagChunk] = []
        for entity_id, cases in corr.items():
            if not isinstance(cases, list) or not cases:
                continue
            case_names = ", ".join(f"{c.get('title', c.get('id'))} ({c.get('id')})" for c in cases if isinstance(c, dict))
            chunks.append(
                RagChunk(
                    id=f"corr-{entity_id}",
                    source_type="correlation",
                    title=f"Cross-case correlation ({len(cases)} boards)",
                    text=f"[CROSS_CASE_CORRELATION] entityId={entity_id} also appears in: {case_names}"[:_MAX_CHUNK_CHARS],
                    metadata={"investigationId": investigation_id, "entityId": entity_id, "relatedCases": len(cases)},
                )
            )
        return chunks

    @staticmethod
    def build_chunks_from_alerts_and_watchlists(
        alerts_data: dict[str, Any] | None,
        watchlists_data: list[Any] | None,
    ) -> list[RagChunk]:
        chunks: list[RagChunk] = []
        items = alerts_data.get("items") if isinstance(alerts_data, dict) else None
        if isinstance(items, list):
            for idx, al in enumerate(items[:30]):
                if not isinstance(al, dict):
                    continue
                aid = str(al.get("id") or f"alert-{idx}")
                title = str(al.get("title") or "Alert")
                desc = str(al.get("description") or "")
                chunks.append(
                    RagChunk(
                        id=aid,
                        source_type="alert",
                        title=f"[{al.get('severity', 'MEDIUM')}] {title}",
                        text=f"[ALERT {al.get('severity', '')} {al.get('status', '')}] {title} | {desc}"[:_MAX_CHUNK_CHARS],
                        metadata={"alertId": aid, "investigationId": al.get("investigationId"), "severity": al.get("severity")},
                    )
                )
        if isinstance(watchlists_data, list):
            for idx, wl in enumerate(watchlists_data[:30]):
                if not isinstance(wl, dict):
                    continue
                wid = str(wl.get("id") or f"wl-{idx}")
                # Strip sensitive tokens before putting into RAG text
                raw_pat = wl.get("pattern") if isinstance(wl.get("pattern"), dict) else {}
                safe_pat = {k: v for k, v in raw_pat.items() if k not in {"telegramBotToken", "webhookUrl"}}
                chunks.append(
                    RagChunk(
                        id=wid,
                        source_type="watchlist",
                        title=f"Watchlist: {wl.get('name', wid)}",
                        text=f"[WATCHLIST {wl.get('trigger', '')} active={wl.get('isActive', True)}] {wl.get('name', '')} pattern={_compact_json(safe_pat, 400)}"[:_MAX_CHUNK_CHARS],
                        metadata={"watchlistId": wid, "trigger": wl.get("trigger")},
                    )
                )
        return chunks

    @staticmethod
    def build_chunks_from_activity(activity_data: dict[str, Any] | None) -> list[RagChunk]:
        items = activity_data.get("items") if isinstance(activity_data, dict) else None
        if not isinstance(items, list):
            return []
        chunks: list[RagChunk] = []
        for idx, act in enumerate(items[:25]):
            if not isinstance(act, dict):
                continue
            aid = str(act.get("id") or f"act-{idx}")
            action = str(act.get("action") or "activity")
            meta_str = _compact_json(act.get("metadata"), max_chars=400)
            chunks.append(
                RagChunk(
                    id=aid,
                    source_type="activity",
                    title=f"Audit: {action}",
                    text=f"[ACTIVITY {action} {act.get('createdAt', '')}] target={act.get('targetType', '')}:{act.get('targetId', '')} {meta_str}"[:_MAX_CHUNK_CHARS],
                    metadata={"action": action, "targetId": act.get("targetId")},
                )
            )
        return chunks

    @staticmethod
    def _compute_bm25_scores(query: str, chunks: list[RagChunk]) -> list[float]:
        """Compute BM25 + exact IOC phrase boost scores, normalized to [0, 1]."""
        if not chunks:
            return []

        q_tokens = tokenize(query)
        q_lower = query.strip().lower()
        doc_tokens_list = [tokenize(f"{c.title} {c.text}") for c in chunks]
        total_docs = len(chunks)
        avg_len = sum(len(dt) for dt in doc_tokens_list) / max(1, total_docs)

        df: Counter[str] = Counter()
        for dt in doc_tokens_list:
            for tok in set(dt):
                df[tok] += 1

        k1 = 1.5
        b = 0.75
        raw_scores: list[float] = []

        for chunk, dt in zip(chunks, doc_tokens_list):
            if not dt:
                raw_scores.append(0.0)
                continue
            tf = Counter(dt)
            dl = len(dt)
            bm25 = 0.0
            for qt in q_tokens:
                freq = tf.get(qt, 0)
                if freq == 0:
                    continue
                n_qi = df.get(qt, 0)
                idf = math.log(((total_docs - n_qi + 0.5) / (n_qi + 0.5)) + 1.0)
                denom = freq + k1 * (1.0 - b + b * (dl / max(1.0, avg_len)))
                bm25 += idf * ((freq * (k1 + 1.0)) / max(1e-6, denom))

            # Exact IOC / phrase match boost (critical for IPs, domains, hashes, emails)
            haystack = f"{chunk.title} {chunk.text}".lower()
            if q_lower and len(q_lower) >= 3 and q_lower in haystack:
                bm25 += 2.5

            raw_scores.append(bm25)

        max_score = max(raw_scores) if raw_scores else 0.0
        if max_score <= 0.0:
            return [0.0] * len(chunks)
        return [s / max_score for s in raw_scores]

    def rank_chunks(
        self,
        query: str,
        chunks: list[RagChunk],
        top_k: int = 8,
        use_embeddings: bool = True,
    ) -> tuple[list[RagChunk], bool]:
        """Rank chunks by hybrid vector cosine similarity + BM25/keyword score.

        Returns `(ranked_chunks, used_embeddings)`.
        """
        if not chunks:
            return [], False

        # Deduplicate by (source_type, id, sha256(text))
        seen: set[tuple[str, str, str]] = set()
        unique_chunks: list[RagChunk] = []
        for c in chunks:
            sig = (c.source_type, c.id, sha256_text(c.text))
            if sig not in seen:
                seen.add(sig)
                unique_chunks.append(c)

        keyword_scores = self._compute_bm25_scores(query, unique_chunks)

        used_embeddings = False
        vector_scores: list[float] = [0.0] * len(unique_chunks)
        if use_embeddings and query.strip():
            embeddings = self.embed_texts([query] + [c.text for c in unique_chunks])
            if embeddings is not None and len(embeddings) == len(unique_chunks) + 1:
                q_vec = embeddings[0]
                vector_scores = [max(0.0, cosine_similarity(q_vec, emb)) for emb in embeddings[1:]]
                used_embeddings = True

        for chunk, v_score, k_score in zip(unique_chunks, vector_scores, keyword_scores):
            chunk.vector_score = v_score
            chunk.keyword_score = k_score
            if used_embeddings:
                chunk.score = 0.72 * v_score + 0.28 * k_score
            else:
                chunk.score = k_score

        unique_chunks.sort(key=lambda c: (c.score, c.keyword_score, c.vector_score), reverse=True)
        k = max(1, min(int(top_k), 50))
        return unique_chunks[:k], used_embeddings

    async def retrieve(
        self,
        query: str,
        auth_header: str | None = None,
        investigation_id: str | None = None,
        search_type: str | None = None,
        top_k: int = 8,
        client: Any | None = None,
    ) -> dict[str, Any]:
        """Fetch accessible search hits + board graph from 0xDash API and hybrid-rank them."""
        if httpx is None and client is None:
            raise RuntimeError("httpx is required for HybridRagEngine.retrieve")

        headers: dict[str, str] = {"Accept": "application/json"}
        if auth_header:
            headers["Authorization"] = auth_header

        owns_client = client is None
        http_client = client if client is not None else httpx.AsyncClient(
            base_url=self.api_base_url,
            headers=headers,
            timeout=20.0,
        )

        search_engine = "none"
        chunks: list[RagChunk] = []
        errors: list[str] = []

        async def _safe_get(path: str, label: str, params: dict[str, Any] | None = None) -> Any:
            try:
                resp = await http_client.get(path, params=params, headers=headers)
                resp.raise_for_status()
                return resp.json()
            except Exception as exc:  # noqa: BLE001
                errors.append(f"{label}: {type(exc).__name__}")
                return None

        async def _fetch_search() -> dict[str, Any] | None:
            params: dict[str, Any] = {"q": query, "limit": 30}
            if search_type:
                params["type"] = search_type
            return await _safe_get("/search", "search", params)

        async def _fetch_graph() -> dict[str, Any] | None:
            if not investigation_id or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", investigation_id):
                return None
            return await _safe_get(f"/investigations/{investigation_id}/graph", "graph")

        async def _fetch_timeline() -> dict[str, Any] | None:
            if not investigation_id or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", investigation_id):
                return None
            return await _safe_get(f"/investigations/{investigation_id}/timeline", "timeline")

        async def _fetch_evidence() -> dict[str, Any] | None:
            if not investigation_id or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", investigation_id):
                return None
            return await _safe_get(f"/investigations/{investigation_id}/evidence", "evidence")

        async def _fetch_correlations() -> dict[str, Any] | None:
            if not investigation_id or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", investigation_id):
                return None
            return await _safe_get(f"/investigations/{investigation_id}/correlations", "correlations")

        async def _fetch_alerts() -> dict[str, Any] | None:
            return await _safe_get("/alerts", "alerts", {"limit": 25})

        async def _fetch_watchlists() -> list[Any] | None:
            return await _safe_get("/watchlists", "watchlists")

        async def _fetch_activity() -> dict[str, Any] | None:
            return await _safe_get("/activity", "activity", {"limit": 25})

        try:
            (
                search_data,
                graph_data,
                timeline_data,
                evidence_data,
                corr_data,
                alerts_data,
                watchlists_data,
                activity_data,
            ) = await asyncio.gather(
                _fetch_search(),
                _fetch_graph(),
                _fetch_timeline(),
                _fetch_evidence(),
                _fetch_correlations(),
                _fetch_alerts(),
                _fetch_watchlists(),
                _fetch_activity(),
            )
        finally:
            if owns_client:
                await http_client.aclose()

        if isinstance(search_data, dict):
            search_engine = str(search_data.get("engine") or "search")
            chunks.extend(self.build_chunks_from_search(search_data))

        if isinstance(graph_data, dict):
            chunks.extend(self.build_chunks_from_graph(graph_data, investigation_id=investigation_id))

        if isinstance(timeline_data, dict):
            chunks.extend(self.build_chunks_from_timeline(timeline_data, investigation_id=investigation_id))

        if isinstance(evidence_data, dict):
            chunks.extend(self.build_chunks_from_evidence(evidence_data, investigation_id=investigation_id))

        if isinstance(corr_data, dict):
            chunks.extend(self.build_chunks_from_correlations(corr_data, investigation_id=investigation_id))

        chunks.extend(self.build_chunks_from_alerts_and_watchlists(alerts_data, watchlists_data))
        chunks.extend(self.build_chunks_from_activity(activity_data))

        ranked, used_embeddings = await asyncio.to_thread(
            self.rank_chunks,
            query,
            chunks,
            top_k,
            True,
        )
        if used_embeddings:
            self.cache.flush()

        return {
            "query": query,
            "searchEngine": search_engine,
            "usedEmbeddings": used_embeddings,
            "embeddingModel": self.embedding_model if used_embeddings else None,
            "totalCandidates": len(chunks),
            "results": [c.to_dict() for c in ranked],
            "warnings": errors,
        }
