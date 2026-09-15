"""근거 게이트 (§7.4) — 규칙 엔진.

1. 식별자·URL이 검색 결과 원본에 존재
2. 원문 접근 상태와 수집 시각 기록
3. 인용 구간이 원문에 실제로 존재(모델이 만든 문장 차단)
4. 공개일과 아이디어 기준 시점 비교
5. 동일 문서 중복 근거 제거

실패한 주장은 삭제하지 않고 verification_status=failed와 사유를 남긴다.
"""

from __future__ import annotations

import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from . import net
from .models import Evidence, utcnow
from .rerank import canonical_key
from .search.base import Candidate


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", s or "").lower()
    return re.sub(r"[\s\W_]+", "", s)


def span_in_source(span: str, source_text: str) -> bool:
    n_span = _norm(span)
    if len(n_span) < 8:
        return False
    return n_span in _norm(source_text)


def check_access(url: str) -> str:
    try:
        r = net.fetch(url, timeout=12)
        return "ok" if r.status < 400 else "unreachable"
    except Exception:
        return "unreachable"


def run_gate(
    evidence: list[Evidence],
    originals: dict[str, Candidate],
    reference_date: datetime | None,
    check_http: bool,
) -> list[Evidence]:
    """originals: evidence.source_name:source_identifier → 검색 원본"""

    def access(ev: Evidence) -> str:
        return check_access(ev.url) if check_http else "not_checked"

    with ThreadPoolExecutor(max_workers=8) as ex:
        statuses = list(ex.map(access, evidence))

    seen_docs: dict[str, str] = {}
    ref = (reference_date or utcnow()).date().isoformat()
    for ev, status in zip(evidence, statuses):
        failures: list[str] = []
        orig = originals.get(f"{ev.source_name}:{ev.source_identifier}")
        if orig is None:
            failures.append("식별자가 검색 결과 원본에 없음")
        else:
            if orig.url != ev.url:
                failures.append("URL이 검색 결과 원본과 다름")
            key = canonical_key(orig)
            if key in seen_docs:
                failures.append(f"동일 문서 중복 근거({seen_docs[key][:8]})")
            else:
                seen_docs[key] = ev.evidence_id
        ev.access_status = status  # type: ignore[assignment]
        ev.retrieved_at = ev.retrieved_at or utcnow()
        if status == "unreachable":
            failures.append("원문 접근 실패")
        if not ev.supporting_span:
            failures.append("인용 구간 없음")
        elif orig is not None and not span_in_source(ev.supporting_span, f"{orig.title} {orig.text}"):
            failures.append("인용 구간이 원문에서 확인되지 않음")
        if ev.published_at:
            if ev.published_at[:10] > ref:
                failures.append(f"공개일({ev.published_at[:10]})이 아이디어 기준 시점({ref}) 이후")
        else:
            failures.append("공개일 미상")

        hard = [f for f in failures if f != "공개일 미상" and not f.startswith("공개일(")]
        ev.verification_failures = failures
        if hard:
            ev.verification_status = "failed"
        elif status == "not_checked":
            ev.verification_status = "unavailable"
        else:
            ev.verification_status = "verified"
    return evidence
