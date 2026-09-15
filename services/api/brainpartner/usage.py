"""검증 1건당 호출량 계측 (§13.2 요청당 원가).

파이프라인은 여러 스레드에서 모델·검색을 호출하므로, contextvars로 현재 검증의 계측기를 전달하고
스레드 풀은 ContextThreadPool로 컨텍스트를 복사한다. 아이디어 원문은 기록하지 않는다.
"""

from __future__ import annotations

import contextvars
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager

from .models import ModelUsage, UsageStats

_current: contextvars.ContextVar["UsageMeter | None"] = contextvars.ContextVar("bp_usage", default=None)


class UsageMeter:
    def __init__(self, base: UsageStats | None = None):
        self.stats = base.model_copy(deep=True) if base else UsageStats()
        self._lock = threading.Lock()

    def llm(self, model: str, prompt: int, output: int, thinking: int, tool_prompt: int = 0) -> None:
        with self._lock:
            m = self.stats.models.setdefault(model, ModelUsage())
            m.calls += 1
            m.input_tokens += prompt + tool_prompt
            m.output_tokens += output
            m.thinking_tokens += thinking

    def add(self, field: str, n: int = 1) -> None:
        with self._lock:
            setattr(self.stats, field, getattr(self.stats, field) + n)


def current() -> UsageMeter | None:
    return _current.get()


def track(field: str, n: int = 1) -> None:
    meter = _current.get()
    if meter is not None:
        meter.add(field, n)


def track_llm_response(model: str, resp) -> None:
    meter = _current.get()
    meta = getattr(resp, "usage_metadata", None)
    if meter is None or meta is None:
        return
    meter.llm(
        model,
        prompt=getattr(meta, "prompt_token_count", 0) or 0,
        output=getattr(meta, "candidates_token_count", 0) or 0,
        thinking=getattr(meta, "thoughts_token_count", 0) or 0,
        tool_prompt=getattr(meta, "tool_use_prompt_token_count", 0) or 0,
    )


@contextmanager
def metering(meter: UsageMeter):
    token = _current.set(meter)
    try:
        yield meter
    finally:
        _current.reset(token)


class ContextThreadPool(ThreadPoolExecutor):
    """submit 시점의 contextvars를 작업 스레드로 복사한다."""

    def submit(self, fn, /, *args, **kwargs):
        ctx = contextvars.copy_context()
        return super().submit(ctx.run, fn, *args, **kwargs)
