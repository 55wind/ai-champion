"""외부 URL 수집. SSRF 방지(사설 IP 차단), 크기·시간 제한, HTML→텍스트 변환."""

from __future__ import annotations

import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

MAX_BYTES = 3 * 1024 * 1024
USER_AGENT = "BrainPartnerBot/0.1 (+evidence verification)"


class BlockedURL(ValueError):
    pass


def _check_host(url: str) -> None:
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise BlockedURL("http(s) URL만 허용됩니다.")
    try:
        infos = socket.getaddrinfo(p.hostname, None)
    except socket.gaierror as e:
        raise BlockedURL(f"호스트를 찾을 수 없습니다: {p.hostname}") from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise BlockedURL("내부 네트워크 주소는 허용되지 않습니다.")


@dataclass
class FetchResult:
    final_url: str
    status: int
    content_type: str
    content: bytes
    text: str = ""
    title: str = ""
    description: str = ""
    published_at: str | None = None


def normalize_date(value: str | None) -> str | None:
    """다양한 날짜 표기를 YYYY-MM-DD(또는 YYYY-MM, YYYY)로 정규화한다. 해석할 수 없으면 None."""
    import re

    if not value:
        return None
    s = value.strip()
    m = re.match(r"^(\d{4})[-./](\d{1,2})[-./](\d{1,2})", s)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return f"{y:04d}-{mo:02d}-{d:02d}" if 1900 <= y <= 2100 and 1 <= mo <= 12 and 1 <= d <= 31 else None
    m = re.match(r"^(\d{4})(\d{2})(\d{2})$", s)
    if m and 1 <= int(m.group(2)) <= 12:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.match(r"^(\d{4})[-./](\d{1,2})$", s)
    if m and 1 <= int(m.group(2)) <= 12:
        return f"{m.group(1)}-{int(m.group(2)):02d}"
    if re.fullmatch(r"(19|20)\d{2}", s):
        return s
    try:
        from email.utils import parsedate_to_datetime

        return parsedate_to_datetime(s).date().isoformat()
    except Exception:
        return None


def html_to_text(html: bytes | str) -> tuple[str, str, str, str | None]:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript", "svg", "iframe"]):
        tag.decompose()
    title = (soup.title.string or "").strip() if soup.title and soup.title.string else ""
    desc = ""
    published = None
    for m in soup.find_all("meta"):
        name = (m.get("name") or m.get("property") or "").lower()
        if name in ("description", "og:description") and not desc:
            desc = (m.get("content") or "").strip()
        if name in ("article:published_time", "citation_publication_date", "date", "dc.date") and not published:
            published = normalize_date(m.get("content"))
        if name == "og:title" and not title:
            title = (m.get("content") or "").strip()
    text = " ".join(soup.get_text(" ").split())
    return text, title, desc, published


def fetch(url: str, timeout: float = 15.0, max_redirects: int = 5) -> FetchResult:
    """리다이렉트를 수동으로 따라가며 매 hop마다 호스트를 검사한다."""
    from . import usage

    usage.track("page_fetches")
    current = url
    with httpx.Client(timeout=timeout, headers={"User-Agent": USER_AGENT}, follow_redirects=False) as c:
        for _ in range(max_redirects + 1):
            _check_host(current)
            with c.stream("GET", current) as r:
                if r.status_code in (301, 302, 303, 307, 308) and "location" in r.headers:
                    current = urljoin(current, r.headers["location"])
                    continue
                buf = bytearray()
                for chunk in r.iter_bytes():
                    buf.extend(chunk)
                    if len(buf) > MAX_BYTES:
                        break
                ctype = r.headers.get("content-type", "")
                res = FetchResult(final_url=str(r.url), status=r.status_code, content_type=ctype, content=bytes(buf))
                if "html" in ctype or (not ctype and buf[:100].lstrip().startswith(b"<")):
                    res.text, res.title, res.description, res.published_at = html_to_text(bytes(buf))
                elif ctype.startswith("text/"):
                    res.text = bytes(buf).decode(r.encoding or "utf-8", errors="replace")
                return res
    raise BlockedURL("리다이렉트가 너무 많습니다.")
