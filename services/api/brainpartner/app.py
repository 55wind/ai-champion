"""Cloud Run API + Worker 엔트리포인트.

같은 이미지로 배포하고 BP_ROLE로 역할을 나눈다.
- api: 사용자 요청 접수·조회 (공개, Firebase 인증)
- worker: Pub/Sub push 수신 (비공개, Pub/Sub 서비스 계정 OIDC 인증은 Cloud Run IAM이 검사)
- all: 로컬 개발용 (API + 스레드 Worker)
"""

from __future__ import annotations

import base64
import json
import logging
import os
from functools import lru_cache

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from .auth import Principal, get_principal, require_verified
from .config import Settings, get_settings
from .history import make_history
from .llm import make_llm
from .models import Assessment, AssessmentCreate
from .pipeline import Pipeline
from .queue import JobQueue, make_queue
from .report import render_markdown
from . import sandbox
from .storage import LocalStorage, UploadRejected, make_storage, validate_upload
from .store import make_store, summarize


class _RedactingFormatter(logging.Formatter):
    """운영 로그에 아이디어 원문·토큰이 섞이지 않도록 메시지 길이를 제한한다(§10.2)."""

    def format(self, record: logging.LogRecord) -> str:
        msg = super().format(record)
        return msg if len(msg) < 2000 else msg[:2000] + "…(truncated)"


def _setup_logging() -> None:
    h = logging.StreamHandler()
    h.setFormatter(_RedactingFormatter("%(levelname)s %(name)s %(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[h], force=True)


class Services:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.store = make_store(settings)
        self.storage = make_storage(settings)
        self.llm = make_llm(settings)
        self.history = make_history(settings.database_url)
        if self.history is not None:
            try:
                self.history.migrate()  # 멱등 스키마·RLS 정책 적용
            except Exception as e:
                logging.getLogger(__name__).error("history migrate failed: %s", type(e).__name__)
                self.history = None
        self.pipeline = Pipeline(settings, self.store, self.storage, self.llm, history=self.history)
        self.queue: JobQueue = make_queue(settings, self.pipeline.run)


@lru_cache
def get_services() -> Services:
    return Services(get_settings())


class SignUploadRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str = ""
    size: int
    purpose: str = Field(pattern="^(idea|contest)$")


def _owned(svc: Services, assessment_id: str, p: Principal) -> Assessment:
    a = svc.store.get(assessment_id)
    # 존재 여부를 노출하지 않도록 타 테넌트 요청도 404로 응답한다.
    if a is None or a.tenant_id != p.tenant_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "검증 결과를 찾을 수 없습니다.")
    return a


def create_app(role: str | None = None) -> FastAPI:
    _setup_logging()
    role = role or os.environ.get("BP_ROLE", "all")
    settings = get_settings()
    app = FastAPI(title="BrainPartner API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Dev-User"],
    )

    @app.get("/v1/health")
    def health(s: Settings = Depends(get_settings)):
        return {"status": "ok", "mode": f"{s.runtime}/{s.llm_provider}/{role}"}

    if role in ("api", "all"):
        _mount_api(app)
    if role in ("worker", "all"):
        _mount_worker(app)
    return app


def _mount_api(app: FastAPI) -> None:
    @app.post("/v1/uploads:sign")
    def sign_upload(body: SignUploadRequest, p: Principal = Depends(require_verified), svc: Services = Depends(get_services)):
        try:
            ext = validate_upload(svc.settings, body.filename, body.size, body.purpose, body.content_type)
        except UploadRejected as e:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e))
        return svc.storage.sign_upload(p.tenant_id, body.purpose, body.filename, ext)

    @app.put("/v1/uploads/local")
    async def local_upload(
        request: Request, object: str = Query(...), expires: int = Query(...), sig: str = Query(...),
        svc: Services = Depends(get_services),
    ):
        if not isinstance(svc.storage, LocalStorage):
            raise HTTPException(status.HTTP_404_NOT_FOUND)
        body = await request.body()
        try:
            svc.storage.accept_local_put(object, expires, sig, body)
        except PermissionError as e:
            raise HTTPException(status.HTTP_403_FORBIDDEN, str(e))
        except UploadRejected as e:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e))
        return Response(status_code=200)

    @app.post("/v1/assessments", status_code=202, response_model=Assessment)
    def create_assessment(body: AssessmentCreate, p: Principal = Depends(require_verified), svc: Services = Depends(get_services)):
        for uri in (body.idea.optional_file, body.contest.file):
            if uri and f"tenants/{p.tenant_id}/" not in uri:
                raise HTTPException(status.HTTP_403_FORBIDDEN, "업로드한 파일만 사용할 수 있습니다.")
        a = Assessment(tenant_id=p.tenant_id, request=body)
        if body.parent_assessment_id:
            parent = _owned(svc, body.parent_assessment_id, p)
            group = svc.store.list_group(p.tenant_id, parent.idea_group_id)
            a.idea_group_id = parent.idea_group_id
            a.parent_assessment_id = parent.assessment_id
            a.version = max((g.version for g in group), default=parent.version) + 1
        svc.store.create(a)
        svc.queue.enqueue(a.assessment_id)
        return a

    @app.get("/v1/assessments")
    def list_assessments(p: Principal = Depends(get_principal), svc: Services = Depends(get_services)):
        return {"items": [summarize(a) for a in svc.store.list_by_tenant(p.tenant_id)]}

    @app.get("/v1/assessments/{assessment_id}", response_model=Assessment)
    def get_assessment(assessment_id: str, p: Principal = Depends(get_principal), svc: Services = Depends(get_services)):
        a = _owned(svc, assessment_id, p)
        a.lease_expires_at = None
        return a

    @app.get("/v1/assessments/{assessment_id}/versions")
    def versions(assessment_id: str, p: Principal = Depends(get_principal), svc: Services = Depends(get_services)):
        a = _owned(svc, assessment_id, p)
        return {"items": [summarize(x) for x in svc.store.list_group(p.tenant_id, a.idea_group_id)]}

    @app.get("/v1/assessments/{assessment_id}/report.md", response_class=PlainTextResponse)
    def report(assessment_id: str, p: Principal = Depends(get_principal), svc: Services = Depends(get_services)):
        a = _owned(svc, assessment_id, p)
        return PlainTextResponse(render_markdown(a), media_type="text/markdown; charset=utf-8")

    def _sandbox(svc: Services, a: Assessment, body: sandbox.SandboxRequest) -> sandbox.SandboxResult:
        if a.status.value not in ("completed", "withheld"):
            raise HTTPException(status.HTTP_409_CONFLICT, "검증이 끝난 뒤에 볼 수 있습니다.")
        model = sandbox.embedding_model_id(svc.settings)
        try:
            art = sandbox.load_or_prepare(a, svc.store, svc.llm, model)
            return sandbox.evaluate(a, art, body, svc.llm, model)
        except sandbox.SandboxUnavailable as e:
            raise HTTPException(status.HTTP_409_CONFLICT, str(e))
        except ValueError as e:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e))

    # 요소별 겹침. GET은 기준 구성, POST는 사용자가 바꾼 구성.
    @app.get("/v1/assessments/{assessment_id}/block-sandbox", response_model=sandbox.SandboxResult)
    def block_sandbox_baseline(assessment_id: str, p: Principal = Depends(get_principal), svc: Services = Depends(get_services)):
        return _sandbox(svc, _owned(svc, assessment_id, p), sandbox.SandboxRequest())

    @app.post("/v1/assessments/{assessment_id}/block-sandbox", response_model=sandbox.SandboxResult)
    def block_sandbox(assessment_id: str, body: sandbox.SandboxRequest, p: Principal = Depends(get_principal), svc: Services = Depends(get_services)):
        return _sandbox(svc, _owned(svc, assessment_id, p), body)

    @app.delete("/v1/assessments/{assessment_id}", status_code=204)
    def delete(assessment_id: str, p: Principal = Depends(get_principal), svc: Services = Depends(get_services)):
        a = _owned(svc, assessment_id, p)
        svc.storage.delete_prefix(p.tenant_id, a.assessment_id)
        if svc.history is not None:
            svc.history.delete_assessment(p.tenant_id, a.assessment_id)
        svc.store.delete(a.assessment_id)
        return Response(status_code=204)


def _mount_worker(app: FastAPI) -> None:
    @app.post("/pubsub/assessments")
    async def pubsub_push(request: Request, svc: Services = Depends(get_services)):
        envelope = await request.json()
        msg = (envelope or {}).get("message") or {}
        try:
            data = json.loads(base64.b64decode(msg.get("data", "")).decode() or "{}")
            assessment_id = data["assessment_id"]
        except Exception:
            # 잘못된 메시지는 재시도해도 성공하지 않으므로 ack 처리한다.
            return Response(status_code=204)
        import anyio

        from .pipeline import LeaseHeld

        try:
            await anyio.to_thread.run_sync(svc.pipeline.run, assessment_id)
        except LeaseHeld:
            # 실행 중인 작업이 죽으면 임대 만료 후 재전달로 이어서 실행된다.
            return Response(status_code=409)
        return Response(status_code=204)


app = create_app()
