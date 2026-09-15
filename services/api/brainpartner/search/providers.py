"""출처별 검색 소스 (§6-[4]).

- KIPRIS Plus: 한국 특허·실용신안 공개·등록공보 (API 키 필요)
- OpenAlex: 논문 (키 불필요)
- Google 검색 그라운딩: 제품·서비스, 해외 특허(patents.google.com), 과거 수상작
  그라운딩은 모델 답변이 아닌 grounding chunk URI만 쓰고, 실제 페이지를 수집해 원문을 확보한다.
"""

from __future__ import annotations

import logging
import re
import xml.etree.ElementTree as ET
from urllib.parse import urlparse

import httpx

from .. import net, usage
from ..config import Settings
from ..llm import LLM, RateLimited
from ..models import SourceCoverage, SourceType
from .base import Candidate
from ..usage import ContextThreadPool

log = logging.getLogger(__name__)


def _fmt_date(s: str | None) -> str | None:
    if not s:
        return None
    digits = re.sub(r"\D", "", s)
    if len(digits) >= 8:
        return f"{digits[:4]}-{digits[4:6]}-{digits[6:8]}"
    return s[:10]


class KiprisProvider:
    name = "kipris"
    source_type: SourceType = "patent"
    ENDPOINT = "http://plus.kipris.or.kr/kipo-api/kipi/patUtiModInfoSearchSevice/getWordSearch"

    def __init__(self, settings: Settings):
        self.settings = settings

    def search(self, queries: list[str]) -> tuple[list[Candidate], SourceCoverage]:
        cov = SourceCoverage(source_name=self.name, source_type=self.source_type, status="ok", queries=queries)
        if not self.settings.kipris_api_key:
            cov.status = "skipped"
            cov.error = "KIPRIS API 키가 설정되지 않아 국내 특허 검색을 수행하지 않았습니다."
            return [], cov
        out: dict[str, Candidate] = {}
        try:
            with httpx.Client(timeout=self.settings.search_timeout_s) as c:
                for q in queries:
                    usage.track("kipris_requests")
                    r = c.get(
                        self.ENDPOINT,
                        params={
                            "word": q,
                            "patent": "true",
                            "utility": "true",
                            "numOfRows": self.settings.max_results_per_query,
                            "pageNo": 1,
                            "ServiceKey": self.settings.kipris_api_key,
                        },
                    )
                    if r.status_code == 429:
                        cov.status = "rate_limited"
                        break
                    r.raise_for_status()
                    root = ET.fromstring(r.content)
                    code = root.findtext(".//resultCode")
                    if code and code not in ("00", "0"):
                        raise RuntimeError(f"KIPRIS 오류 코드 {code}: {root.findtext('.//resultMsg')}")
                    for item in root.iter("item"):
                        app_no = (item.findtext("applicationNumber") or "").strip()
                        if not app_no:
                            continue
                        raw = {child.tag: (child.text or "") for child in item}
                        # doi.or.kr가 간헐적으로 응답하지 않을 때 쓰는 KIPRIS 상세 페이지(QA M4)
                        raw["alt_url"] = f"https://www.kipris.or.kr/khome/detail/newWindow.do?tab=biblio&applno={app_no}"
                        out.setdefault(
                            app_no,
                            Candidate(
                                source_type="patent",
                                source_name=self.name,
                                identifier=app_no,
                                title=raw.get("inventionTitle", "").strip(),
                                # doi.org는 응답하지 않는 http://doi.or.kr로 넘기므로 KR DOI 해석기를 직접 쓴다.
                                url=f"https://doi.or.kr/10.8080/{app_no}",
                                text=raw.get("astrtCont", "").strip(),
                                published_at=_fmt_date(raw.get("openDate") or raw.get("publicationDate") or raw.get("registerDate")),
                                raw=raw,
                                query=q,
                            ),
                        )
        except Exception as e:  # 소스 장애는 search_incomplete로 노출한다(§7.2)
            log.warning("kipris search failed: %s", type(e).__name__)
            cov.status = "failed"
            cov.error = f"{type(e).__name__}: {str(e)[:200]}"
        cands = list(out.values())[: self.settings.max_candidates_per_source]
        cov.result_count = len(cands)
        return cands, cov


def _openalex_abstract(inv: dict | None) -> str:
    if not inv:
        return ""
    pos: list[tuple[int, str]] = []
    for word, idxs in inv.items():
        pos.extend((i, word) for i in idxs)
    return " ".join(w for _, w in sorted(pos))


class OpenAlexProvider:
    name = "openalex"
    source_type: SourceType = "paper"
    ENDPOINT = "https://api.openalex.org/works"

    def __init__(self, settings: Settings):
        self.settings = settings

    def search(self, queries: list[str]) -> tuple[list[Candidate], SourceCoverage]:
        cov = SourceCoverage(source_name=self.name, source_type=self.source_type, status="ok", queries=queries)
        out: dict[str, Candidate] = {}
        try:
            with httpx.Client(timeout=self.settings.search_timeout_s) as c:
                for q in queries:
                    params = {"search": q, "per-page": self.settings.max_results_per_query}
                    if self.settings.openalex_mailto:
                        params["mailto"] = self.settings.openalex_mailto
                    usage.track("openalex_requests")
                    r = c.get(self.ENDPOINT, params=params)
                    if r.status_code == 429:
                        cov.status = "rate_limited"
                        break
                    r.raise_for_status()
                    for w in r.json().get("results", []):
                        wid = (w.get("id") or "").rsplit("/", 1)[-1]
                        if not wid:
                            continue
                        loc = w.get("primary_location") or {}
                        url = w.get("doi") or loc.get("landing_page_url") or w.get("id")
                        out.setdefault(
                            wid,
                            Candidate(
                                source_type="paper",
                                source_name=self.name,
                                identifier=(w.get("doi") or wid).replace("https://doi.org/", "doi:"),
                                title=w.get("display_name") or w.get("title") or "",
                                url=url,
                                text=_openalex_abstract(w.get("abstract_inverted_index")),
                                published_at=net.normalize_date(w.get("publication_date")),
                                raw={"openalex_id": w.get("id"), "doi": w.get("doi"), "cited_by_count": w.get("cited_by_count")},
                                query=q,
                            ),
                        )
        except Exception as e:
            log.warning("openalex search failed: %s", type(e).__name__)
            cov.status = "failed"
            cov.error = f"{type(e).__name__}: {str(e)[:200]}"
        cands = list(out.values())[: self.settings.max_candidates_per_source]
        cov.result_count = len(cands)
        return cands, cov


class GroundedWebProvider:
    """Google 검색 그라운딩 기반 웹 소스."""

    def __init__(
        self, settings: Settings, llm: LLM, name: str, source_type: SourceType,
        site_hint: str = "", allowed_domains: tuple[str, ...] = (),
    ):
        self.settings = settings
        self.llm = llm
        self.name = name
        self.source_type = source_type
        self.site_hint = site_hint
        # 도메인 허용 목록이 있으면 그 밖의 결과는 이 출처 유형으로 분류하지 않는다(§10.3).
        self.allowed_domains = allowed_domains

    def _materialize(self, uri: str, title: str, query: str) -> Candidate | None:
        try:
            page = net.fetch(uri, timeout=self.settings.search_timeout_s)
        except Exception:
            return None
        if page.status >= 400 or not (page.text or page.description):
            return None
        final = page.final_url
        p = urlparse(final)
        host = p.netloc.lower()
        if self.allowed_domains and not any(host == d or host.endswith("." + d) for d in self.allowed_domains):
            return None
        ident = f"{p.netloc}{p.path}".rstrip("/")
        return Candidate(
            source_type=self.source_type,
            source_name=self.name,
            identifier=ident,
            title=page.title or title,
            url=final,
            text=(page.description + " " + page.text[:4000]).strip(),
            published_at=net.normalize_date(page.published_at),
            raw={"grounding_title": title, "http_status": page.status},
            query=query,
        )

    def search(self, queries: list[str]) -> tuple[list[Candidate], SourceCoverage]:
        cov = SourceCoverage(source_name=self.name, source_type=self.source_type, status="ok", queries=queries)
        out: dict[str, Candidate] = {}
        try:
            hits: list[tuple[str, str, str]] = []
            errors: list[str] = []
            for q in queries:
                full = f"{q} {self.site_hint}".strip()
                try:
                    for g in self.llm.grounded_search(full):
                        hits.append((g.uri, g.title, q))
                except RateLimited as e:
                    cov.status = "rate_limited"
                    errors.append(str(e))
                except Exception as e:
                    errors.append(f"{type(e).__name__}: {str(e)[:120]}")
            if errors:
                cov.error = f"{len(errors)}/{len(queries)}개 질의 실패 — {errors[0]}"
                if not hits and cov.status == "ok":
                    cov.status = "failed"
            seen: set[str] = set()
            uniq = [h for h in hits if not (h[0] in seen or seen.add(h[0]))]
            with ContextThreadPool(max_workers=6) as ex:
                for cand in ex.map(lambda h: self._materialize(*h), uniq[: self.settings.max_candidates_per_source * 2]):
                    if cand:
                        out.setdefault(cand.identifier, cand)
        except Exception as e:
            log.warning("%s search failed: %s", self.name, type(e).__name__)
            cov.status = "failed"
            cov.error = f"{type(e).__name__}: {str(e)[:200]}"
        cands = list(out.values())[: self.settings.max_candidates_per_source]
        cov.result_count = len(cands)
        return cands, cov


def build_providers(settings: Settings, llm: LLM, scope: list[str]) -> list:
    providers: list = []
    if "patent" in scope:
        providers.append(KiprisProvider(settings))
        providers.append(GroundedWebProvider(
            settings, llm, "google_patents", "patent", "site:patents.google.com",
            allowed_domains=("patents.google.com",),
        ))
    if "paper" in scope:
        providers.append(OpenAlexProvider(settings))
    if "market" in scope:
        providers.append(GroundedWebProvider(settings, llm, "web_market", "market", "제품 서비스 앱"))
    if "contest_archive" in scope:
        providers.append(GroundedWebProvider(settings, llm, "web_contest", "contest", "공모전 수상작"))
    return providers
