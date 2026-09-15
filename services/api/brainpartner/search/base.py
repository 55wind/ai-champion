from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

from ..models import SourceCoverage, SourceType


@dataclass
class Candidate:
    """검색 결과 원본. Evidence의 식별자·URL은 반드시 여기서만 가져온다(§6, §7.4-1)."""

    source_type: SourceType
    source_name: str
    identifier: str
    title: str
    url: str
    text: str  # 초록·설명 등 원본 텍스트
    published_at: str | None = None
    raw: dict = field(default_factory=dict)
    query: str = ""

    @property
    def key(self) -> str:
        return f"{self.source_name}:{self.identifier}"


class SearchProvider(Protocol):
    name: str
    source_type: SourceType

    def search(self, queries: list[str]) -> tuple[list[Candidate], SourceCoverage]: ...
