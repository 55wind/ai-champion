"""요소별 겹침: IdeaSpec 항목을 끄거나 문구를 바꿨을 때 기존 근거와의 겹침을 다시 계산한다.

검색은 하지 않는다. 리포트 단계에서 저장한 임베딩(block_vectors)을 쓰고, 문구가 바뀐 항목만 새로 임베딩한다.
대안을 제안하지 않는다(§4.2). 조작은 사용자가 한다.

s(b,e): 항목 b와 근거 e의 코사인 유사도
τ_e = min(기준 행렬의 중앙값, max_b s(b,e) − ε)   근거마다 가장 가까운 항목은 기여가 0이 되지 않게 한다
w(b,e) = max(0, s(b,e) − τ_e)
유지율 = Σ_켜진 b w / Σ_기준 b w, RETAIN_RATIO 미만이면 겹침 해제
사용자가 추가한 조각(id "user:N")은 분자에만 들어간다. 기존 사례와의 겹침을 키울 수는 있지만 새 사례를 찾지는 않는다.
"""

from __future__ import annotations

import base64
import hashlib
import logging
import statistics
import struct
import threading
from collections import OrderedDict
from typing import Literal

from pydantic import BaseModel, Field

from .llm import LLM, cosine
from .models import Assessment, IdeaSpec, SourceType, utcnow

log = logging.getLogger(__name__)

ARTIFACT = "block_vectors"
ARTIFACT_VERSION = 1
RETAIN_RATIO = 0.5
EPS = 0.02
MAX_EDITED_BLOCKS = 12  # 새로 임베딩할 문구(수정 + 추가) 상한
MAX_ADDED_BLOCKS = 10
ADDED_PREFIX = "user:"
MAX_BLOCK_CHARS = 300

Axis = Literal["problem", "mechanism", "technology", "users", "claims"]
AXIS_ORDER: list[Axis] = ["problem", "users", "mechanism", "technology", "claims"]

DISCLAIMER = (
    "이미 찾은 사례만 임베딩 유사도로 다시 비교한 추정치예요. 새로 검색하거나 근거를 다시 검증하지 않으므로, 바뀐 구성과 새로 겹치는 사례는 나오지 않아요."
)


# ---------- 입출력 스키마 ----------


class BlockState(BaseModel):
    id: str = Field(max_length=40)
    enabled: bool = True
    text: str | None = Field(default=None, max_length=MAX_BLOCK_CHARS)  # 바꾼 경우, 또는 사용자가 추가한 조각
    axis: Axis | None = None  # 사용자가 다른 줄로 옮긴 경우. 계산에는 영향 없음


class SandboxRequest(BaseModel):
    blocks: list[BlockState] = Field(default_factory=list, max_length=60)


class SandboxBlock(BaseModel):
    id: str
    axis: Axis
    original_text: str
    text: str
    enabled: bool
    edited: bool
    added: bool = False


class BlockContribution(BaseModel):
    block_id: str
    share: float  # 0~1


class SandboxItem(BaseModel):
    evidence_id: str
    source_type: SourceType
    title: str
    source_identifier: str
    url: str
    verification_status: str
    retention: float
    overlapping: bool
    contributions: list[BlockContribution]
    baseline_contributions: list[BlockContribution]


class SandboxResult(BaseModel):
    assessment_id: str
    blocks: list[SandboxBlock]
    items: list[SandboxItem]
    baseline_count: int
    count: int
    counts_by_type: dict[str, list[int]]  # source_type -> [현재, 기준]
    retain_ratio: float = RETAIN_RATIO
    embedded_texts: int = 0  # 이번 요청에서 새로 임베딩한 문구 수
    prepared_at: str = ""
    disclaimer: str = DISCLAIMER


class SandboxUnavailable(RuntimeError):
    pass


# ---------- 블록·벡터 ----------


def idea_blocks(spec: IdeaSpec) -> list[tuple[str, Axis, str]]:
    out: list[tuple[str, Axis, str]] = []
    for axis in AXIS_ORDER:
        value = getattr(spec, axis)
        items = [value] if isinstance(value, str) else list(value)
        for i, text in enumerate(items):
            text = (text or "").strip()
            if text:
                out.append((f"{axis}:{i}", axis, text))
    return out


def evidence_text(title: str, supporting_span: str, snippet: str) -> str:
    """이력 저장(pgvector)과 같은 문구. 한 번 임베딩해 두 곳에서 쓴다."""
    return f"{title} {supporting_span or snippet}"[:2000]


def pack(vec: list[float]) -> str:
    # float16: Firestore 문서 1MB 제한
    return base64.b64encode(struct.pack(f"<{len(vec)}e", *vec)).decode()


def unpack(s: str) -> list[float]:
    raw = base64.b64decode(s)
    return list(struct.unpack(f"<{len(raw) // 2}e", raw))


def build_artifact(a: Assessment, llm: LLM, model: str) -> tuple[dict, dict[str, list[float]]]:
    """(저장용 산출물, 근거별 벡터). 근거 벡터는 이력 저장에 재사용한다."""
    if a.idea_spec is None:
        raise SandboxUnavailable("아이디어 구조화 결과가 없습니다.")
    blocks = idea_blocks(a.idea_spec)
    ev_texts = [evidence_text(e.title, e.supporting_span, e.snippet) for e in a.evidence]
    texts = [t for _, _, t in blocks] + ev_texts
    vecs = llm.embed(texts) if texts else []
    if len(vecs) != len(texts):
        raise SandboxUnavailable("임베딩 개수가 입력과 다릅니다.")
    block_vecs, ev_vecs = vecs[: len(blocks)], vecs[len(blocks):]
    evidence = {e.evidence_id: v for e, v in zip(a.evidence, ev_vecs) if v}
    art = {
        "version": ARTIFACT_VERSION,
        "model": model,
        "prepared_at": utcnow().isoformat(),
        "blocks": [
            {"id": bid, "axis": axis, "text": text, "vec": pack(v)}
            for (bid, axis, text), v in zip(blocks, block_vecs) if v
        ],
        "evidence": {eid: pack(v) for eid, v in evidence.items()},
        "evidence_ids": [e.evidence_id for e in a.evidence],
    }
    return art, evidence


# ---------- 문구 변경 임베딩 캐시 ----------


class _LRU:
    def __init__(self, size: int = 512):
        self.size, self.data, self.lock = size, OrderedDict(), threading.Lock()

    def get(self, key: str) -> list[float] | None:
        with self.lock:
            v = self.data.get(key)
            if v is not None:
                self.data.move_to_end(key)
            return v

    def put(self, key: str, v: list[float]) -> None:
        with self.lock:
            self.data[key] = v
            self.data.move_to_end(key)
            while len(self.data) > self.size:
                self.data.popitem(last=False)


_edit_cache = _LRU()


def _embed_edits(llm: LLM, model: str, texts: list[str]) -> tuple[dict[str, list[float]], int]:
    out: dict[str, list[float]] = {}
    missing: list[str] = []
    for t in dict.fromkeys(texts):
        key = hashlib.sha256(f"{model}\x00{t}".encode()).hexdigest()
        v = _edit_cache.get(key)
        if v is None:
            missing.append(t)
        else:
            out[t] = v
    if missing:
        vecs = llm.embed(missing)
        for t, v in zip(missing, vecs):
            if v:
                _edit_cache.put(hashlib.sha256(f"{model}\x00{t}".encode()).hexdigest(), v)
                out[t] = v
    return out, len(missing)


# ---------- 재계산 ----------


def _weights(sims: dict[str, float], tau_e: float) -> dict[str, float]:
    return {bid: max(0.0, s - tau_e) for bid, s in sims.items()}


def _shares(w: dict[str, float], ids: list[str]) -> list[BlockContribution]:
    total = sum(w[i] for i in ids)
    if total <= 0:
        return []
    out = [BlockContribution(block_id=i, share=round(w[i] / total, 3)) for i in ids if w[i] > 0]
    return sorted(out, key=lambda c: c.share, reverse=True)


def evaluate(a: Assessment, art: dict, req: SandboxRequest, llm: LLM, model: str) -> SandboxResult:
    base_blocks = [(b["id"], b["axis"], b["text"], unpack(b["vec"])) for b in art.get("blocks", [])]
    ev_vecs = {eid: unpack(v) for eid, v in (art.get("evidence") or {}).items()}
    states = {s.id: s for s in req.blocks}

    base_ids = {b[0] for b in base_blocks}
    added = [
        st for st in req.blocks
        if st.id not in base_ids and st.id.startswith(ADDED_PREFIX) and (st.text or "").strip()
    ]
    if len(added) > MAX_ADDED_BLOCKS:
        raise ValueError(f"조각은 {MAX_ADDED_BLOCKS}개까지 추가할 수 있습니다.")
    edits: dict[str, str] = {}
    for bid, _, text, _ in base_blocks:
        st = states.get(bid)
        if st and st.text is not None and st.text.strip() and st.text.strip() != text:
            edits[bid] = st.text.strip()
    for st in added:
        edits[st.id] = st.text.strip()
    if len(edits) > MAX_EDITED_BLOCKS:
        raise ValueError(f"문구는 한 번에 {MAX_EDITED_BLOCKS}개까지 바꿀 수 있습니다.")
    edit_vecs, embedded = _embed_edits(llm, model, list(edits.values())) if edits else ({}, 0)

    blocks: list[SandboxBlock] = []
    current_vec: dict[str, list[float]] = {}
    enabled_ids: list[str] = []
    for bid, axis, text, vec in base_blocks:
        st = states.get(bid)
        enabled = st.enabled if st else True
        new_text = edits.get(bid)
        cur = edit_vecs.get(new_text, vec) if new_text else vec
        current_vec[bid] = cur
        if enabled:
            enabled_ids.append(bid)
        blocks.append(SandboxBlock(id=bid, axis=(st.axis if st and st.axis else axis), original_text=text,
                                   text=new_text or text, enabled=enabled, edited=bool(new_text)))
    for st in added:
        if st.text.strip() not in edit_vecs:
            continue
        current_vec[st.id] = edit_vecs[st.text.strip()]
        if st.enabled:
            enabled_ids.append(st.id)
        blocks.append(SandboxBlock(id=st.id, axis=st.axis or "technology", original_text="", text=st.text.strip(),
                                   enabled=st.enabled, edited=False, added=True))

    evidence = [e for e in a.evidence if e.evidence_id in ev_vecs]
    all_ids = [b[0] for b in base_blocks]
    base_sims = {e.evidence_id: {bid: cosine(vec, ev_vecs[e.evidence_id]) for bid, _, _, vec in base_blocks} for e in evidence}
    flat = [s for row in base_sims.values() for s in row.values()]
    tau = statistics.median(flat) if flat else 0.0

    items: list[SandboxItem] = []
    for e in evidence:
        sims0 = base_sims[e.evidence_id]
        tau_e = min(tau, max(sims0.values(), default=0.0) - EPS)
        w0 = _weights(sims0, tau_e)
        base_total = sum(w0.values())
        cur_sims = {
            bid: (cosine(current_vec[bid], ev_vecs[e.evidence_id]) if bid in edits else sims0[bid])
            for bid in all_ids + [st.id for st in added if st.id in current_vec]
        }
        w = _weights(cur_sims, tau_e)
        cur_total = sum(w[i] for i in enabled_ids)
        retention = cur_total / base_total if base_total > 0 else 0.0
        items.append(SandboxItem(
            evidence_id=e.evidence_id, source_type=e.source_type, title=e.title or e.source_identifier,
            source_identifier=e.source_identifier, url=e.url, verification_status=e.verification_status,
            retention=round(retention, 3), overlapping=retention >= RETAIN_RATIO,
            contributions=_shares(w, enabled_ids), baseline_contributions=_shares(w0, all_ids),
        ))
    items.sort(key=lambda it: (not it.overlapping, -it.retention))

    counts: dict[str, list[int]] = {}
    for it in items:
        c = counts.setdefault(it.source_type, [0, 0])
        c[0] += int(it.overlapping)
        c[1] += 1
    return SandboxResult(
        assessment_id=a.assessment_id, blocks=blocks, items=items, baseline_count=len(items),
        count=sum(it.overlapping for it in items), counts_by_type=counts, embedded_texts=embedded,
        prepared_at=art.get("prepared_at", ""),
    )


def embedding_model_id(settings) -> str:
    return settings.model_embedding if settings.llm_provider == "gemini" else "fake-embedding"


def load_or_prepare(a: Assessment, store, llm: LLM, model: str) -> dict:
    """저장된 벡터가 없거나 오래됐으면 계산해 저장한다."""
    art = store.get_artifact(a.assessment_id, ARTIFACT)
    ok = (
        art is not None and art.get("version") == ARTIFACT_VERSION and art.get("model") == model
        and set(art.get("evidence_ids", [])) == {e.evidence_id for e in a.evidence}
    )
    if not ok:
        art, _ = build_artifact(a, llm, model)
        store.put_artifact(a.assessment_id, ARTIFACT, art)
    return art
