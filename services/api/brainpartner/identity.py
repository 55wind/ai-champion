"""문서 동일성 판정과 출처 유형 분류 (QA H1).

- 동일성 키는 출처 유형과 무관하게 URL·DOI·특허번호에서 만든다.
  (이전에는 유형에 따라 키 형식이 달라, 같은 Google Patents URL이 '특허'와 '수상작'으로 수집되면 중복으로 잡히지 않았다.)
- 같은 기사가 여러 매체 URL로 올라온 경우를 잡기 위해 본문 n-gram 유사도로 내용 중복을 판정한다.
- 출처 유형은 검색 채널이 아니라 문서의 실제 성격(도메인 규칙 + 모델 판단 + 수상 키워드 확인)으로 정한다.
"""

from __future__ import annotations

import re
import unicodedata
from urllib.parse import parse_qsl, unquote, urlencode, urlparse

from .models import SourceType
from .search.base import Candidate

TRACKING_PARAMS = re.compile(r"^(utm_|fbclid$|gclid$|ref$|from$|source$|sns$|share)", re.I)
PATENT_HOSTS = ("patents.google.com", "kipris.or.kr", "patentscope.wipo.int", "worldwide.espacenet.com")
SCHOLARLY_HOSTS = (
    "doi.org", "arxiv.org", "ieeexplore.ieee.org", "dl.acm.org", "sciencedirect.com", "link.springer.com",
    "mdpi.com", "dbpia.co.kr", "kci.go.kr", "scienceon.kisti.re.kr", "riss.kr", "semanticscholar.org",
    "researchgate.net", "openalex.org", "nature.com", "wiley.com", "tandfonline.com", "frontiersin.org",
)
MARKET_HOSTS = ("play.google.com", "apps.apple.com", "smartstore.naver.com", "coupang.com")
AWARD_WORDS = re.compile(r"수상|대상|최우수|우수상|장려상|입상|금상|은상|동상|특별상|본상|award|winner|prize", re.I)
CONTEST_WORDS = re.compile(r"공모전|경진대회|경연|대회|챌린지|해커톤|아이디어톤|contest|competition|hackathon|challenge", re.I)


def _host(url: str) -> str:
    return (urlparse(url).hostname or "").lower().removeprefix("www.").removeprefix("m.")


def _host_in(host: str, domains: tuple[str, ...]) -> bool:
    return any(host == d or host.endswith("." + d) for d in domains)


def normalized_url(url: str) -> str:
    p = urlparse(url)
    query = sorted((k, v) for k, v in parse_qsl(p.query, keep_blank_values=False) if not TRACKING_PARAMS.match(k))
    # 기사 번호(idxno 등)는 쿼리에 있으므로 쿼리를 유지해야 서로 다른 기사가 한 문서로 합쳐지지 않는다.
    return f"{_host(url)}{unquote(p.path).rstrip('/')}" + (f"?{urlencode(query)}" if query else "")


def _kr_patent_key(number: str | None) -> str | None:
    digits = re.sub(r"\D", "", number or "")
    # KIPRIS 공개·등록번호 13자리(10YYYYNNNNNNN) → KR + YYYYNNNNNNN (Google Patents 형식)
    if len(digits) == 13 and digits.startswith("10"):
        return f"patent:KR{digits[2:]}"
    return None


def identity_keys(c: Candidate) -> set[str]:
    keys: set[str] = {"url:" + normalized_url(c.url)}
    raw = c.raw or {}
    doi = raw.get("doi") or ""
    m = re.search(r"(?:doi\.org/|doi:)(10\.\d{4,9}/\S+)", f"{doi} {c.url} {c.identifier}", re.I)
    if m and not m.group(1).startswith("10.8080/"):
        keys.add("doi:" + m.group(1).lower().rstrip("/"))
    if c.source_name == "kipris" or "doi.or.kr/10.8080/" in c.url:
        keys.add("kr-app:" + re.sub(r"\D", "", c.identifier))
        for field in ("openNumber", "publicationNumber", "registerNumber"):
            k = _kr_patent_key(raw.get(field))
            if k:
                keys.add(k)
    gm = re.search(r"patents\.google\.com/patent/([A-Z]{2})(\d+)", c.url)
    if gm:
        keys.add(f"patent:{gm.group(1)}{gm.group(2)}")
    return keys


def _shingles(text: str, n: int = 5) -> set[str]:
    s = re.sub(r"[\s\W_]+", "", unicodedata.normalize("NFKC", text or "").lower())
    return {s[i : i + n] for i in range(max(0, len(s) - n + 1))}


def content_similarity(a: str, b: str) -> float:
    sa, sb = _shingles(a[:1500]), _shingles(b[:1500])
    if len(sa) < 20 or len(sb) < 20:
        return 0.0
    return len(sa & sb) / len(sa | sb)


class DuplicateIndex:
    """검색 회차·채널을 가로질러 같은 문서(식별자 또는 내용)를 판정한다."""

    CONTENT_THRESHOLD = 0.6

    def __init__(self) -> None:
        self._by_key: dict[str, str] = {}
        self._texts: list[tuple[str, str]] = []  # (doc_id, text)

    def find(self, c: Candidate) -> str | None:
        for k in identity_keys(c):
            if k in self._by_key:
                return self._by_key[k]
        text = f"{c.title} {c.text}"
        for doc_id, other in self._texts:
            if content_similarity(text, other) >= self.CONTENT_THRESHOLD:
                return doc_id
        return None

    def add(self, c: Candidate, doc_id: str) -> None:
        for k in identity_keys(c):
            self._by_key.setdefault(k, doc_id)
        self._texts.append((doc_id, f"{c.title} {c.text}"))


def dedupe_candidates(cands: list[Candidate]) -> list[Candidate]:
    index = DuplicateIndex()
    kept: dict[str, Candidate] = {}
    for c in sorted(cands, key=lambda x: len(x.text), reverse=True):  # 원문이 긴 쪽을 대표로
        dup = index.find(c)
        if dup is None:
            doc_id = f"d{len(kept)}"
            kept[doc_id] = c
            index.add(c, doc_id)
    return list(kept.values())


def classify_source_type(c: Candidate, model_doc_type: str | None) -> tuple[SourceType, str]:
    """(최종 출처 유형, 분류 사유)"""
    host = _host(c.url)
    text = f"{c.title} {c.text[:3000]}"
    if c.source_name == "kipris" or _host_in(host, PATENT_HOSTS) or "doi.or.kr/10.8080/" in c.url:
        return "patent", "특허 문헌 주소"
    if c.source_name == "openalex" or _host_in(host, SCHOLARLY_HOSTS):
        return "paper", "학술 문헌 주소"
    if _host_in(host, MARKET_HOSTS):
        return "market", "앱·상품 판매 페이지"
    has_award = bool(AWARD_WORDS.search(text)) and bool(CONTEST_WORDS.search(text))
    if model_doc_type == "contest_award" and has_award:
        return "contest", "공모전 수상 기록"
    if model_doc_type == "patent":
        return "patent", "특허 문서로 판단"
    if model_doc_type == "paper":
        return "paper", "학술 문서로 판단"
    if c.source_type == "contest" or model_doc_type == "contest_award":
        # 수상작 채널로 수집됐지만 수상 기록이 확인되지 않으면 수상작으로 집계하지 않는다.
        return "market", "수상 기록이 확인되지 않아 공개 자료로 분류"
    return "market", "제품·서비스·기사 등 공개 자료"
