"""공모전 사이트 분석 — 요강·심사기준이 담긴 본문과 첨부 파일을 찾는다.

1. 공모전 URL을 안전하게 수집한다(SSRF 차단).
2. 페이지 본문과 첨부 링크 후보를 번호로 모델에 제시하고, 모델은 요강이 있는 위치를 번호로만 고른다.
   → URL은 항상 페이지 HTML에서 가져오며 모델이 만들지 않는다(§6, §10.3).
3. 선택된 첨부(PDF·HWP·HWPX·DOCX)를 파서로 읽는다.
4. 페이지가 JS로 렌더링되어 본문을 얻지 못하면 Gemini URL Context 도구로 읽는다.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup

from . import net
from .analyst import Analyst
from .documents import DocumentParser, ParseFailed
from .llm import LLM
from .models import ContestSource

log = logging.getLogger(__name__)

FILE_EXT = re.compile(r"\.(pdf|hwp|hwpx|hwpml|docx)(?:$|[?#])", re.I)
HINT = re.compile(r"요강|공고|공모|안내|첨부|심사|평가|기준|계획서|양식|download|attach|file", re.I)
MIN_PAGE_TEXT = 400
MAX_ATTACHMENTS = 3


@dataclass
class LinkCandidate:
    index: int
    text: str
    url: str

    @property
    def filename_hint(self) -> str:
        m = FILE_EXT.search(self.url)
        return m.group(1).lower() if m else ""


@dataclass
class ContestDocument:
    markdown: str
    sources: list[ContestSource] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    model_extracted: bool = False  # url_context 경로: 원문 대조가 제한됨


def extract_links(html: bytes | str, base_url: str, limit: int = 40) -> list[LinkCandidate]:
    soup = BeautifulSoup(html, "html.parser")
    seen: set[str] = set()
    out: list[LinkCandidate] = []
    for a in soup.find_all("a"):
        href = (a.get("href") or "").strip()
        if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
            continue
        url = urljoin(base_url, href)
        if urlparse(url).scheme not in ("http", "https") or url in seen:
            continue
        text = " ".join((a.get_text(" ") or a.get("title") or "").split())[:120]
        if not (FILE_EXT.search(url) or HINT.search(text) or HINT.search(href)):
            continue
        seen.add(url)
        out.append(LinkCandidate(index=len(out), text=text, url=url))
        if len(out) >= limit:
            break
    return out


class ContestAnalyzer:
    def __init__(self, parser: DocumentParser, llm: LLM, analyst: Analyst):
        self.parser = parser
        self.llm = llm
        self.analyst = analyst

    def analyze_url(self, url: str) -> ContestDocument:
        try:
            page = net.fetch(url, timeout=30)
        except Exception as e:
            log.info("contest page fetch failed: %s", type(e).__name__)
            return self._via_url_context(url, reason=f"페이지 수집 실패({type(e).__name__})")
        if page.status >= 400:
            return self._via_url_context(url, reason=f"HTTP {page.status}")

        # URL 자체가 요강 파일인 경우
        ctype = page.content_type.lower()
        path = page.final_url.lower().split("?")[0]
        ext = next((e for e in ("pdf", "hwpx", "hwp", "docx") if path.endswith("." + e)), "pdf" if "pdf" in ctype else "")
        if ext:
            spec = self.parser.parse_bytes(page.content, f"contest.{ext}")
            return ContestDocument(
                markdown=spec.markdown, warnings=spec.warnings,
                sources=[ContestSource(url=page.final_url, kind="attachment", title=path.rsplit("/", 1)[-1], parser=spec.parser)],
            )

        page_text = page.text or ""
        links = extract_links(page.content, page.final_url)
        if len(page_text) < MIN_PAGE_TEXT and not links:
            return self._via_url_context(url, reason="본문이 거의 없음(JS 렌더링 페이지로 추정)")

        choice = self.analyst.choose_contest_documents(page.title, page_text, [
            {"index": l.index, "text": l.text, "file_type": l.filename_hint} for l in links
        ])
        doc = ContestDocument(markdown="")
        parts: list[str] = []
        if choice.page_has_rubric or not choice.attachment_indices:
            parts.append(f"# {page.title}\n\n{page_text}")
            doc.sources.append(ContestSource(url=page.final_url, kind="page", title=page.title, parser="html"))

        by_index = {l.index: l for l in links}
        for idx in list(dict.fromkeys(choice.attachment_indices))[:MAX_ATTACHMENTS]:
            link = by_index.get(idx)
            if link is None:  # 모델이 없는 번호를 고른 경우 폐기
                continue
            src = ContestSource(url=link.url, kind="attachment", title=link.text)
            try:
                res = net.fetch(link.url, timeout=60)
                if res.status >= 400:
                    raise ParseFailed(f"HTTP {res.status}")
                name = self._filename(link, res)
                spec = self.parser.parse_bytes(res.content, name)
                parts.append(f"# 첨부: {link.text or name}\n\n{spec.markdown}")
                doc.warnings += spec.warnings
                src.parser = spec.parser
            except Exception as e:
                src.status = "failed"
                src.note = str(e)[:200]
            doc.sources.append(src)

        doc.markdown = "\n\n---\n\n".join(p for p in parts if p.strip())
        attachment_used = any(s.kind == "attachment" and s.status == "used" for s in doc.sources)
        # 첨부를 읽었으면 짧아도 그대로 쓰고, 본문만 있는데 너무 짧을 때만 모델 읽기로 넘어간다.
        if (not attachment_used and len(doc.markdown) < MIN_PAGE_TEXT) or len(doc.markdown.strip()) < 30:
            fallback = self._via_url_context(url, reason="요강 본문·첨부에서 텍스트를 충분히 얻지 못함")
            fallback.sources = doc.sources + fallback.sources
            return fallback
        return doc

    @staticmethod
    def _filename(link: LinkCandidate, res: net.FetchResult) -> str:
        m = FILE_EXT.search(res.final_url) or FILE_EXT.search(link.url)
        if m:
            return f"contest.{m.group(1).lower()}"
        ctype = res.content_type.lower()
        if "pdf" in ctype:
            return "contest.pdf"
        if "hwp" in ctype or res.content[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
            return "contest.hwp"
        if res.content[:2] == b"PK":
            # HWPX와 DOCX는 모두 ZIP. mimetype 항목으로 구분한다.
            return "contest.hwpx" if b"hwp+zip" in res.content[:200] else "contest.docx"
        raise ParseFailed("첨부 형식을 알 수 없습니다")

    def _via_url_context(self, url: str, reason: str) -> ContestDocument:
        text, fetched = self.llm.read_url(
            url,
            "이 공모전 페이지(와 페이지에서 연결된 공고문)에서 공모전명, 심사 기준·심사항목과 배점, 제출물, 참가 자격에 해당하는 "
            "부분을 찾아 원문 문장 그대로 옮겨라. 요강에 없는 내용을 추측해 쓰지 마라. 찾지 못하면 '찾지 못함'이라고만 써라.",
        )
        src = ContestSource(url=url, kind="url_context", parser="gemini-url-context", note=reason)
        if not fetched or not text.strip() or text.strip().startswith("찾지 못함"):
            src.status = "failed"
            raise ParseFailed(f"공모전 페이지에서 요강을 찾지 못했습니다({reason}). 요강 파일을 직접 업로드해 주세요.")
        return ContestDocument(
            markdown=text, sources=[src], model_extracted=True,
            warnings=["공모전 페이지를 직접 수집하지 못해 모델이 읽은 텍스트로 요강을 구성했습니다. 인용 문구를 원문과 대조하지 못했을 수 있습니다."],
        )
