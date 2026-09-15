"""비동기 작업 전달 (§9.4).

- local: 백그라운드 스레드에서 Worker 파이프라인을 직접 실행
- gcp: Pub/Sub 토픽에 assessment_id를 게시하고, 인증된 push subscription이 Worker를 호출
"""

from __future__ import annotations

import json
import logging
import threading
from typing import Callable, Protocol

from .config import Settings

log = logging.getLogger(__name__)


class JobQueue(Protocol):
    def enqueue(self, assessment_id: str) -> None: ...


class ThreadQueue:
    def __init__(self, runner: Callable[[str], None]):
        self.runner = runner

    def enqueue(self, assessment_id: str) -> None:
        def run() -> None:
            try:
                self.runner(assessment_id)
            except RuntimeError as e:
                if type(e).__name__ != "LeaseHeld":
                    raise
            except Exception:
                log.exception("local job failed", extra={"assessment_id": assessment_id})

        threading.Thread(target=run, name=f"assessment-{assessment_id}", daemon=True).start()


class PubSubQueue:
    def __init__(self, settings: Settings):
        from google.cloud import pubsub_v1

        self.publisher = pubsub_v1.PublisherClient()
        self.topic = self.publisher.topic_path(settings.gcp_project, settings.pubsub_topic)

    def enqueue(self, assessment_id: str) -> None:
        # 메시지에는 아이디어 원문을 넣지 않는다. Worker가 저장소에서 읽는다.
        data = json.dumps({"assessment_id": assessment_id}).encode()
        self.publisher.publish(self.topic, data, assessment_id=assessment_id).result(timeout=30)


def make_queue(settings: Settings, runner: Callable[[str], None]) -> JobQueue:
    return PubSubQueue(settings) if settings.runtime == "gcp" else ThreadQueue(runner)
