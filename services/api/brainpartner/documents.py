"""문서 파싱 (§9.3).

- HWP·HWPX·HWPML → Cloud Run Document Parser(KORDOC) 내부 호출
- PDF·DOCX·PPTX → Document AI (gcp) / 로컬 라이브러리 폴백
- TXT·MD → 직접 디코딩
- 공모전 URL → 안전한 수집 후 HTML 텍스트, 첨부 PDF 등은 형식별 파서

파싱 실패(암호화·DRM·손상)는 성공으로 간주하지 않고 재업로드를 요청한다.
"""

from __future__ import annotations

import io
import logging
from dataclasses import dataclass, field

import httpx

from . import net
from .config import Settings

log = logging.getLogger(__name__)


class ParseFailed(RuntimeError):
    """사용자에게 비암호화 파일·PDF 재업로드를 요청해야 하는 실패."""


@dataclass
class DocumentSpec:
    source: str
    format: str
    markdown: str
    warnings: list[str] = field(default_factory=list)
    parser: str = ""


def _ext(name: str) -> str:
    return name.rsplit(".", 1)[-1].lower() if "." in name else ""


def _parse_pdf_local(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted:
        raise ParseFailed("암호화된 PDF입니다. 암호를 해제한 파일을 다시 업로드해 주세요.")
    return "\n\n".join((p.extract_text() or "") for p in reader.pages)


def _parse_docx_local(data: bytes) -> str:
    import docx

    d = docx.Document(io.BytesIO(data))
    parts = [p.text for p in d.paragraphs]
    for table in d.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text.strip() for cell in row.cells))
    return "\n".join(parts)


def _parse_pptx_local(data: bytes) -> str:
    from pptx import Presentation

    prs = Presentation(io.BytesIO(data))
    parts = []
    for i, slide in enumerate(prs.slides, 1):
        parts.append(f"## 슬라이드 {i}")
        for shape in slide.shapes:
            if getattr(shape, "has_text_frame", False) and shape.text_frame.text:
                parts.append(shape.text_frame.text)
    return "\n".join(parts)


class DocumentParser:
    def __init__(self, settings: Settings):
        self.settings = settings

    def _id_token(self, audience: str) -> str | None:
        try:
            import google.auth.transport.requests
            import google.oauth2.id_token

            return google.oauth2.id_token.fetch_id_token(google.auth.transport.requests.Request(), audience)
        except Exception:
            return None

    def _kordoc(self, data: bytes, filename: str) -> DocumentSpec:
        if not self.settings.parser_url:
            raise ParseFailed("한글 문서 파서가 구성되지 않았습니다. PDF로 변환해 다시 업로드해 주세요.")
        from urllib.parse import quote

        headers = {"Content-Type": "application/octet-stream", "X-Filename": quote(filename)}
        token = self._id_token(self.settings.parser_url)
        if token:
            headers["Authorization"] = f"Bearer {token}"
        r = httpx.post(f"{self.settings.parser_url.rstrip('/')}/parse", content=data, headers=headers, timeout=120)
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        if r.status_code != 200 or not body.get("success"):
            reason = body.get("error") or f"HTTP {r.status_code}"
            raise ParseFailed(
                f"한글 문서를 해석하지 못했습니다({reason}). 암호화되지 않은 파일이나 PDF로 다시 업로드해 주세요."
            )
        return DocumentSpec(
            source=filename,
            format=_ext(filename),
            markdown=body.get("markdown", ""),
            warnings=[str(w) for w in body.get("warnings", [])],
            parser=f"kordoc@{body.get('version', '?')}",
        )

    def _documentai(self, data: bytes, mime: str) -> str:
        from google.api_core.client_options import ClientOptions
        from google.cloud import documentai

        client = documentai.DocumentProcessorServiceClient(
            client_options=ClientOptions(api_endpoint=f"{self.settings.documentai_location}-documentai.googleapis.com")
        )
        result = client.process_document(
            request=documentai.ProcessRequest(
                name=self.settings.documentai_processor,
                raw_document=documentai.RawDocument(content=data, mime_type=mime),
            )
        )
        return result.document.text

    def parse_bytes(self, data: bytes, filename: str) -> DocumentSpec:
        ext = _ext(filename)
        if ext in ("hwp", "hwpx", "hwpml"):
            return self._kordoc(data, filename)
        if ext in ("txt", "md"):
            return DocumentSpec(filename, ext, data.decode("utf-8", errors="replace"), parser="text")
        mimes = {
            "pdf": "application/pdf",
            "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        }
        if ext not in mimes:
            raise ParseFailed(f"지원하지 않는 형식입니다: .{ext}")
        warnings: list[str] = []
        if self.settings.runtime == "gcp" and self.settings.documentai_processor:
            try:
                text = self._documentai(data, mimes[ext])
                return DocumentSpec(filename, ext, text, parser="documentai")
            except Exception as e:
                warnings.append(f"Document AI 처리 실패로 기본 파서를 사용했습니다({type(e).__name__}).")
        try:
            text = {"pdf": _parse_pdf_local, "docx": _parse_docx_local, "pptx": _parse_pptx_local}[ext](data)
        except ParseFailed:
            raise
        except Exception as e:
            raise ParseFailed(f"문서를 해석하지 못했습니다({type(e).__name__}). 손상되지 않은 파일로 다시 업로드해 주세요.") from e
        if len(text.strip()) < 30:
            raise ParseFailed("문서에서 텍스트를 추출하지 못했습니다. 스캔 문서라면 텍스트가 포함된 PDF로 다시 업로드해 주세요.")
        return DocumentSpec(filename, ext, text, warnings=warnings, parser=f"local-{ext}")

    def parse_url(self, url: str) -> DocumentSpec:
        try:
            page = net.fetch(url, timeout=30)
        except Exception as e:
            raise ParseFailed(f"공모전 URL을 불러오지 못했습니다: {e}") from e
        if page.status >= 400:
            raise ParseFailed(f"공모전 URL 응답 오류(HTTP {page.status})")
        path = page.final_url.lower().split("?")[0]
        ctype = page.content_type.lower()
        if "pdf" in ctype or path.endswith(".pdf"):
            return self.parse_bytes(page.content, "contest.pdf")
        for ext in ("hwpx", "hwp", "docx"):
            if path.endswith("." + ext):
                return self.parse_bytes(page.content, f"contest.{ext}")
        if not page.text:
            raise ParseFailed("공모전 페이지에서 텍스트를 찾지 못했습니다. 요강 파일을 업로드해 주세요.")
        md = f"# {page.title}\n\n{page.text}"
        return DocumentSpec(page.final_url, "html", md, parser="html")
