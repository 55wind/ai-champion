"""후보 정규화와 재정렬 (§6-[5]).

식별자 중복 제거 → BM25 + 임베딩 유사도를 RRF로 결합 → (선택) Vertex AI Ranking API 재정렬.
"""

from __future__ import annotations

import logging
import re
from urllib.parse import urlparse

from rank_bm25 import BM25Okapi

from .config import Settings
from .llm import LLM, cosine
from .search.base import Candidate

log = logging.getLogger(__name__)

_TOKEN = re.compile(r"[0-9A-Za-z]+|[가-힣]+")


def tokenize(text: str) -> list[str]:
    toks = []
    for t in _TOKEN.findall((text or "").lower()):
        if re.fullmatch(r"[가-힣]+", t) and len(t) > 2:
            # 한국어는 형태소 분석기 없이 bi-gram으로 근사한다.
            toks.extend(t[i : i + 2] for i in range(len(t) - 1))
        else:
            toks.append(t)
    return toks


def canonical_key(c: Candidate) -> str:
    doi = (c.raw or {}).get("doi")
    if doi:
        return "doi:" + doi.lower().replace("https://doi.org/", "")
    if c.source_type == "patent":
        return "patent:" + re.sub(r"[^0-9A-Za-z]", "", c.identifier).upper()
    p = urlparse(c.url)
    return f"url:{p.netloc.lower().removeprefix('www.')}{p.path.rstrip('/')}"


def dedupe(cands: list[Candidate]) -> list[Candidate]:
    seen: dict[str, Candidate] = {}
    for c in cands:
        k = canonical_key(c)
        if k not in seen or len(c.text) > len(seen[k].text):
            seen[k] = c
    return list(seen.values())


def rerank(settings: Settings, llm: LLM, query_text: str, cands: list[Candidate], top_k: int) -> list[tuple[Candidate, float]]:
    if not cands:
        return []
    docs = [f"{c.title} {c.text}" for c in cands]
    bm25 = BM25Okapi([tokenize(d) or ["_"] for d in docs])
    bm_scores = bm25.get_scores(tokenize(query_text))
    try:
        vecs = llm.embed([query_text] + [d[:2000] for d in docs])
        if len(vecs) != len(docs) + 1:
            raise ValueError("embedding count mismatch")
        emb_scores = [cosine(vecs[0], v) for v in vecs[1:]]
    except Exception as e:
        log.warning("embedding failed, BM25 only: %s", type(e).__name__)
        emb_scores = [0.0] * len(cands)

    def ranks(scores) -> list[int]:
        order = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)
        r = [0] * len(scores)
        for pos, i in enumerate(order):
            r[i] = pos
        return r

    rb, re_ = ranks(list(bm_scores)), ranks(emb_scores)
    fused = [1 / (60 + rb[i]) + 1 / (60 + re_[i]) for i in range(len(cands))]

    if settings.ranking_config and settings.runtime == "gcp":
        try:
            fused = _vertex_rank(settings, query_text, cands, fused)
        except Exception as e:
            log.warning("ranking api failed, using RRF: %s", type(e).__name__)

    order = sorted(range(len(cands)), key=lambda i: fused[i], reverse=True)[:top_k]
    return [(cands[i], fused[i]) for i in order]


def _vertex_rank(settings: Settings, query: str, cands: list[Candidate], fallback: list[float]) -> list[float]:
    """cross-encoder 계열 관리형 재정렬(Vertex AI Ranking API)."""
    from google.cloud import discoveryengine_v1 as de

    client = de.RankServiceClient()
    records = [
        de.RankingRecord(id=str(i), title=c.title[:200], content=c.text[:1500])
        for i, c in enumerate(cands)
    ]
    resp = client.rank(
        request=de.RankRequest(ranking_config=settings.ranking_config, query=query[:1000], records=records, top_n=len(records))
    )
    scores = list(fallback)
    for rec in resp.records:
        scores[int(rec.id)] = 1.0 + rec.score  # 랭킹 API 점수를 RRF보다 우선
    return scores
