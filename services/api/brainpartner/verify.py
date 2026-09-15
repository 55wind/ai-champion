"""근거 게이트 (§7.4) — 규칙 엔진.

1. 식별자·URL이 검색 결과 원본에 존재
2. 원문 접근 상태와 수집 시각 기록 (일시 장애는 재시도, 특허는 대체 주소 확인)
3. 인용 구간이 원문에 실제로 존재(모델이 만든 문장 차단). 줄임표로 생략된 인용은 구간별로 순서대로 대조
4. 공개일과 아이디어 기준 시점 비교
5. 동일 문서 중복 근거 제거 — 식별자 키와 내용 유사도, 검색 채널·회차와 무관

실패한 주장은 삭제하지 않고 verification_status=failed와 사유를 남긴다.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime

from . import net
from .identity import DuplicateIndex
from .models import Evidence, utcnow
from .search.base import Candidate
from .usage import ContextThreadPool

ELLIPSIS = re.compile(r"\.{3,}|…|⋯|\(중략\)|\[중략\]|\[\.\.\.\]|\(\.\.\.\)")
MIN_SPAN_CHARS = 8
MIN_SEGMENT_CHARS = 3


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", s or "").lower()
    return re.sub(r"[\s\W_]+", "", s)


def span_in_source(span: str, source_text: str) -> bool:
    """공백·문장부호·줄바꿈을 정규화한 뒤, 줄임표로 나뉜 구간이 원문에 순서대로 모두 있으면 참."""
    segments = [_norm(s) for s in ELLIPSIS.split(span or "")]
    segments = [s for s in segments if s]
    if sum(len(s) for s in segments) < MIN_SPAN_CHARS or any(len(s) < MIN_SEGMENT_CHARS for s in segments):
        return False
    source = _norm(source_text)
    pos = 0
    for seg in segments:
        idx = source.find(seg, pos)
        if idx < 0:
            return False
        pos = idx + len(seg)
    return True


def check_access(url: str, attempts: int = 2) -> str:
    for _ in range(attempts):
        try:
            r = net.fetch(url, timeout=12)
            if r.status < 400:
                return "ok"
            if r.status < 500 and r.status != 429:
                return "unreachable"  # 4xx는 재시도해도 같다
        except Exception:
            pass
    return "unreachable"


def _access(ev: Evidence, orig: Candidate | None, check_http: bool) -> tuple[str, str | None]:
    """(접근 상태, 사용한 대체 주소)"""
    if not check_http:
        return "not_checked", None
    if check_access(ev.url) == "ok":
        return "ok", None
    alt = (orig.raw or {}).get("alt_url") if orig else None
    if alt and check_access(alt) == "ok":
        return "ok", alt
    return "unreachable", None


def run_gate(
    evidence: list[Evidence],
    originals: dict[str, Candidate],
    reference_date: datetime | None,
    check_http: bool,
) -> list[Evidence]:
    """originals: evidence.source_name:source_identifier → 검색 원본"""

    def orig_of(ev: Evidence) -> Candidate | None:
        return originals.get(f"{ev.source_name}:{ev.source_identifier}")

    with ContextThreadPool(max_workers=8) as ex:
        statuses = list(ex.map(lambda ev: _access(ev, orig_of(ev), check_http), evidence))

    # 관련도가 높은 근거를 대표로 남기고 뒤따르는 같은 문서를 중복 처리한다.
    order = sorted(range(len(evidence)), key=lambda i: -(evidence[i].relevance or 0))
    index = DuplicateIndex()
    duplicate_of: dict[int, str] = {}
    for i in order:
        orig = orig_of(evidence[i])
        if orig is None:
            continue
        dup = index.find(orig)
        if dup is not None:
            duplicate_of[i] = dup
        else:
            index.add(orig, evidence[i].evidence_id)

    ref = (reference_date or utcnow()).date().isoformat()
    for i, (ev, (status, alt_used)) in enumerate(zip(evidence, statuses)):
        failures: list[str] = []
        orig = orig_of(ev)
        if orig is None:
            failures.append("식별자가 검색 결과 원본에 없음")
        else:
            allowed_urls = {orig.url, (orig.raw or {}).get("alt_url")}
            if ev.url not in allowed_urls:
                failures.append("URL이 검색 결과 원본과 다름")
            if i in duplicate_of:
                failures.append(f"동일 문서 중복 근거({duplicate_of[i][:8]})")
        if alt_used:
            ev.url = alt_used  # 원본 검색 결과가 제공한 대체 주소(모델이 만든 주소 아님)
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
