"""업로드·리포트 파일 저장 (§9.2 Cloud Storage, §10.2 signed URL·크기·확장자 제한)."""

from __future__ import annotations

import hashlib
import hmac
import time
import uuid
from datetime import timedelta
from pathlib import Path
from typing import Protocol

from .config import Settings

CONTENT_TYPES = {
    "pdf": "application/pdf",
    "hwp": "application/x-hwp",
    "hwpx": "application/hwp+zip",
    "hwpml": "application/xml",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "txt": "text/plain",
    "md": "text/markdown",
}


class UploadRejected(ValueError):
    pass


# 용도별 허용 확장자 — 웹 화면의 허용 목록과 같게 유지한다(QA L3).
PURPOSE_EXTENSIONS = {
    "idea": {"pdf", "hwp", "hwpx", "docx", "pptx", "txt", "md"},
    "contest": {"pdf", "hwp", "hwpx", "docx"},
}
# 확장자별로 브라우저가 선언할 수 있는 형식. 빈 값과 octet-stream은 형식을 모르는 브라우저를 위해 허용한다(QA L2).
DECLARED_TYPES = {
    "pdf": {"application/pdf"},
    "hwp": {"application/x-hwp", "application/haansofthwp", "application/vnd.hancom.hwp"},
    "hwpx": {"application/hwp+zip", "application/haansofthwpx", "application/vnd.hancom.hwpx", "application/zip"},
    "docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
    "pptx": {"application/vnd.openxmlformats-officedocument.presentationml.presentation"},
    "txt": {"text/plain"},
    "md": {"text/markdown", "text/x-markdown", "text/plain"},
}
UNKNOWN_TYPES = {"", "application/octet-stream"}


def validate_upload(settings: Settings, filename: str, size: int, purpose: str = "idea", content_type: str = "") -> str:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    allowed = PURPOSE_EXTENSIONS.get(purpose, set()) & settings.allowed_ext_set
    if ext not in allowed:
        label = "공모전 요강" if purpose == "contest" else "아이디어 파일"
        raise UploadRejected(
            f"{label}에 허용되지 않는 파일 형식입니다: .{ext or '(없음)'} (허용: {', '.join(sorted(allowed))})"
        )
    declared = (content_type or "").split(";", 1)[0].strip().lower()
    if declared not in UNKNOWN_TYPES and declared not in DECLARED_TYPES.get(ext, set()):
        raise UploadRejected(f"파일 확장자(.{ext})와 파일 형식({declared})이 일치하지 않습니다.")
    if size <= 0:
        raise UploadRejected("파일이 비어 있거나 파일 크기 정보가 올바르지 않습니다.")
    if size > settings.max_upload_bytes:
        raise UploadRejected(f"파일 크기는 {settings.max_upload_bytes // (1024 * 1024)}MB 이하여야 합니다.")
    return ext


class BlobStorage(Protocol):
    def sign_upload(self, tenant_id: str, purpose: str, filename: str, ext: str) -> dict: ...
    def read(self, object_uri: str, tenant_id: str) -> bytes: ...
    def write_report(self, tenant_id: str, assessment_id: str, markdown: str) -> str: ...
    def delete_prefix(self, tenant_id: str, assessment_id: str) -> None: ...


def _object_name(tenant_id: str, purpose: str, ext: str) -> str:
    return f"tenants/{tenant_id}/uploads/{purpose}/{uuid.uuid4()}.{ext}"


def _check_tenant(object_name: str, tenant_id: str) -> None:
    if not object_name.startswith(f"tenants/{tenant_id}/"):
        raise PermissionError("다른 사용자의 파일에는 접근할 수 없습니다.")


class LocalStorage:
    """로컬 개발용. signed URL을 HMAC 토큰으로 흉내 낸다."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.root = Path(settings.local_data_dir) / "blobs"
        self.root.mkdir(parents=True, exist_ok=True)
        self._secret = b"local-dev-only"

    def token(self, object_name: str, expires: int) -> str:
        msg = f"{object_name}|{expires}".encode()
        return hmac.new(self._secret, msg, hashlib.sha256).hexdigest()

    def sign_upload(self, tenant_id: str, purpose: str, filename: str, ext: str) -> dict:
        name = _object_name(tenant_id, purpose, ext)
        expires = int(time.time()) + 900
        sig = self.token(name, expires)
        return {
            "upload_url": f"{self.settings.public_api_base_url}/v1/uploads/local?object={name}&expires={expires}&sig={sig}",
            "method": "PUT",
            "headers": {"Content-Type": CONTENT_TYPES.get(ext, "application/octet-stream")},
            "object_uri": f"local://{name}",
        }

    def accept_local_put(self, object_name: str, expires: int, sig: str, body: bytes) -> None:
        if expires < time.time() or not hmac.compare_digest(sig, self.token(object_name, expires)):
            raise PermissionError("업로드 URL이 만료되었거나 유효하지 않습니다.")
        if len(body) > self.settings.max_upload_bytes:
            raise UploadRejected("파일이 너무 큽니다.")
        path = self.root / object_name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)

    def read(self, object_uri: str, tenant_id: str) -> bytes:
        if not object_uri.startswith("local://"):
            raise ValueError("지원하지 않는 object_uri")
        name = object_uri[len("local://") :]
        _check_tenant(name, tenant_id)
        if ".." in name:
            raise PermissionError("잘못된 경로")
        return (self.root / name).read_bytes()

    def write_report(self, tenant_id: str, assessment_id: str, markdown: str) -> str:
        name = f"tenants/{tenant_id}/reports/{assessment_id}.md"
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(markdown, encoding="utf-8")
        return f"local://{name}"

    def delete_prefix(self, tenant_id: str, assessment_id: str) -> None:
        (self.root / f"tenants/{tenant_id}/reports/{assessment_id}.md").unlink(missing_ok=True)


class GcsStorage:
    def __init__(self, settings: Settings):
        import google.auth
        from google.auth.transport import requests as ga_requests
        from google.cloud import storage

        self.settings = settings
        self.client = storage.Client(project=settings.gcp_project)
        self._credentials, _ = google.auth.default()
        self._auth_request = ga_requests.Request()

    def sign_upload(self, tenant_id: str, purpose: str, filename: str, ext: str) -> dict:
        name = _object_name(tenant_id, purpose, ext)
        blob = self.client.bucket(self.settings.upload_bucket).blob(name)
        content_type = CONTENT_TYPES.get(ext, "application/octet-stream")
        # Cloud Run에는 private key가 없으므로 IAM signBlob 방식으로 서명한다.
        self._credentials.refresh(self._auth_request)
        url = blob.generate_signed_url(
            version="v4",
            expiration=timedelta(minutes=15),
            method="PUT",
            content_type=content_type,
            headers={"x-goog-content-length-range": f"0,{self.settings.max_upload_bytes}"},
            service_account_email=getattr(self._credentials, "service_account_email", None),
            access_token=self._credentials.token,
        )
        return {
            "upload_url": url,
            "method": "PUT",
            "headers": {
                "Content-Type": content_type,
                "x-goog-content-length-range": f"0,{self.settings.max_upload_bytes}",
            },
            "object_uri": f"gs://{self.settings.upload_bucket}/{name}",
        }

    def _split(self, uri: str) -> tuple[str, str]:
        if not uri.startswith("gs://"):
            raise ValueError("지원하지 않는 object_uri")
        bucket, _, name = uri[5:].partition("/")
        return bucket, name

    def read(self, object_uri: str, tenant_id: str) -> bytes:
        bucket, name = self._split(object_uri)
        if bucket != self.settings.upload_bucket:
            raise PermissionError("허용되지 않은 버킷")
        _check_tenant(name, tenant_id)
        blob = self.client.bucket(bucket).blob(name)
        blob.reload()
        if (blob.size or 0) > self.settings.max_upload_bytes:
            raise UploadRejected("파일이 너무 큽니다.")
        return blob.download_as_bytes()

    def write_report(self, tenant_id: str, assessment_id: str, markdown: str) -> str:
        name = f"tenants/{tenant_id}/reports/{assessment_id}.md"
        blob = self.client.bucket(self.settings.report_bucket).blob(name)
        blob.upload_from_string(markdown, content_type="text/markdown; charset=utf-8")
        return f"gs://{self.settings.report_bucket}/{name}"

    def delete_prefix(self, tenant_id: str, assessment_id: str) -> None:
        name = f"tenants/{tenant_id}/reports/{assessment_id}.md"
        blob = self.client.bucket(self.settings.report_bucket).blob(name)
        if blob.exists():
            blob.delete()


def make_storage(settings: Settings) -> BlobStorage:
    return GcsStorage(settings) if settings.runtime == "gcp" else LocalStorage(settings)
