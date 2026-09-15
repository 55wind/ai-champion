"""작업 상태 저장소.

- local: JSON 파일 (개발·테스트)
- gcp: Firestore (§9.2 진행 상태). 테넌트 격리는 서버 측에서 tenant_id를 항상 검사한다.
"""

from __future__ import annotations

import json
import threading
from datetime import timedelta
from pathlib import Path
from typing import Protocol

from .config import Settings
from .models import Assessment, AssessmentSummary, utcnow


def summarize(a: Assessment) -> AssessmentSummary:
    return AssessmentSummary(
        assessment_id=a.assessment_id,
        idea_group_id=a.idea_group_id,
        version=a.version,
        title=a.request.idea.title,
        status=a.status,
        created_at=a.created_at,
        updated_at=a.updated_at,
    )


class AssessmentStore(Protocol):
    def create(self, a: Assessment) -> None: ...
    def get(self, assessment_id: str) -> Assessment | None: ...
    def save(self, a: Assessment) -> None: ...
    def delete(self, assessment_id: str) -> None: ...
    def list_by_tenant(self, tenant_id: str) -> list[Assessment]: ...
    def list_group(self, tenant_id: str, idea_group_id: str) -> list[Assessment]: ...
    def claim_step(self, assessment_id: str, step_key: str) -> bool:
        """멱등 실행 키. 처음 획득하면 True, 이미 실행됐으면 False."""
        ...

    def acquire_lease(self, assessment_id: str, seconds: int) -> Assessment | None:
        """실행 임대. 다른 Worker가 유효한 임대를 가졌거나 종료 상태면 None."""
        ...

    def put_artifact(self, assessment_id: str, name: str, data: dict) -> None: ...
    def get_artifact(self, assessment_id: str, name: str) -> dict | None: ...


TERMINAL = {"completed", "withheld", "failed"}


def _lease_ok(a: Assessment) -> bool:
    return a.status.value not in TERMINAL and (a.lease_expires_at is None or a.lease_expires_at < utcnow())


class FileStore:
    def __init__(self, root: str):
        self.root = Path(root) / "assessments"
        self.root.mkdir(parents=True, exist_ok=True)
        self.keys = Path(root) / "step_keys"
        self.keys.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()

    def _path(self, assessment_id: str) -> Path:
        safe = "".join(c for c in assessment_id if c.isalnum() or c == "-")
        return self.root / f"{safe}.json"

    def create(self, a: Assessment) -> None:
        self.save(a)

    def get(self, assessment_id: str) -> Assessment | None:
        p = self._path(assessment_id)
        with self._lock:
            if not p.exists():
                return None
            return Assessment.model_validate_json(p.read_text(encoding="utf-8"))

    def save(self, a: Assessment) -> None:
        a.updated_at = utcnow()
        with self._lock:
            self._write(a)

    def _write(self, a: Assessment) -> None:
        import time

        tmp = self._path(a.assessment_id).with_suffix(".tmp")
        tmp.write_text(a.model_dump_json(), encoding="utf-8")
        for i in range(20):  # Windows에서 다른 프로세스가 읽는 중이면 교체가 거부될 수 있다
            try:
                tmp.replace(self._path(a.assessment_id))
                return
            except PermissionError:
                time.sleep(0.05 * (i + 1))
        raise PermissionError(f"cannot write {a.assessment_id}")

    def delete(self, assessment_id: str) -> None:
        import shutil

        self._path(assessment_id).unlink(missing_ok=True)
        shutil.rmtree(self.keys.parent / "artifacts" / assessment_id, ignore_errors=True)
        for p in self.keys.glob(f"{assessment_id}__*"):
            p.unlink(missing_ok=True)

    def _all(self) -> list[Assessment]:
        out = []
        for p in self.root.glob("*.json"):
            try:
                out.append(Assessment.model_validate_json(p.read_text(encoding="utf-8")))
            except Exception:
                continue
        return out

    def list_by_tenant(self, tenant_id: str) -> list[Assessment]:
        items = [a for a in self._all() if a.tenant_id == tenant_id]
        return sorted(items, key=lambda a: a.created_at, reverse=True)

    def list_group(self, tenant_id: str, idea_group_id: str) -> list[Assessment]:
        items = [
            a for a in self._all() if a.tenant_id == tenant_id and a.idea_group_id == idea_group_id
        ]
        return sorted(items, key=lambda a: a.version)

    def claim_step(self, assessment_id: str, step_key: str) -> bool:
        p = self.keys / f"{assessment_id}__{step_key}"
        with self._lock:
            if p.exists():
                return False
            p.write_text(json.dumps({"at": utcnow().isoformat()}))
            return True

    def acquire_lease(self, assessment_id: str, seconds: int) -> Assessment | None:
        with self._lock:
            a = self.get(assessment_id)
            if a is None or not _lease_ok(a):
                return None
            a.lease_expires_at = utcnow() + timedelta(seconds=seconds)
            a.attempts += 1
            a.updated_at = utcnow()
            self._write(a)
            return a

    def _artifact_path(self, assessment_id: str, name: str) -> Path:
        d = self.keys.parent / "artifacts" / assessment_id
        d.mkdir(parents=True, exist_ok=True)
        return d / f"{name}.json"

    def put_artifact(self, assessment_id: str, name: str, data: dict) -> None:
        self._artifact_path(assessment_id, name).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

    def get_artifact(self, assessment_id: str, name: str) -> dict | None:
        p = self._artifact_path(assessment_id, name)
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


class FirestoreStore:
    COLLECTION = "assessments"

    def __init__(self, settings: Settings):
        from google.cloud import firestore

        self._fs = firestore
        self.db = firestore.Client(project=settings.gcp_project, database=settings.firestore_database)

    def _doc(self, assessment_id: str):
        return self.db.collection(self.COLLECTION).document(assessment_id)

    def create(self, a: Assessment) -> None:
        self._doc(a.assessment_id).create(json.loads(a.model_dump_json()))

    def get(self, assessment_id: str) -> Assessment | None:
        snap = self._doc(assessment_id).get()
        if not snap.exists:
            return None
        return Assessment.model_validate(snap.to_dict())

    def save(self, a: Assessment) -> None:
        a.updated_at = utcnow()
        self._doc(a.assessment_id).set(json.loads(a.model_dump_json()))

    def delete(self, assessment_id: str) -> None:
        for sub in ("step_keys", "artifacts"):
            for k in self._doc(assessment_id).collection(sub).list_documents():
                k.delete()
        self._doc(assessment_id).delete()

    def list_by_tenant(self, tenant_id: str) -> list[Assessment]:
        q = self.db.collection(self.COLLECTION).where(
            filter=self._fs.FieldFilter("tenant_id", "==", tenant_id)
        )
        items = [Assessment.model_validate(s.to_dict()) for s in q.stream()]
        return sorted(items, key=lambda a: a.created_at, reverse=True)

    def list_group(self, tenant_id: str, idea_group_id: str) -> list[Assessment]:
        q = (
            self.db.collection(self.COLLECTION)
            .where(filter=self._fs.FieldFilter("tenant_id", "==", tenant_id))
            .where(filter=self._fs.FieldFilter("idea_group_id", "==", idea_group_id))
        )
        items = [Assessment.model_validate(s.to_dict()) for s in q.stream()]
        return sorted(items, key=lambda a: a.version)

    def claim_step(self, assessment_id: str, step_key: str) -> bool:
        from google.api_core.exceptions import AlreadyExists

        try:
            self._doc(assessment_id).collection("step_keys").document(step_key).create(
                {"at": utcnow().isoformat()}
            )
            return True
        except AlreadyExists:
            return False

    def acquire_lease(self, assessment_id: str, seconds: int) -> Assessment | None:
        ref = self._doc(assessment_id)
        fs = self._fs

        @fs.transactional
        def txn(transaction) -> Assessment | None:
            snap = ref.get(transaction=transaction)
            if not snap.exists:
                return None
            a = Assessment.model_validate(snap.to_dict())
            if not _lease_ok(a):
                return None
            a.lease_expires_at = utcnow() + timedelta(seconds=seconds)
            a.attempts += 1
            a.updated_at = utcnow()
            transaction.set(ref, json.loads(a.model_dump_json()))
            return a

        return txn(self.db.transaction())

    def put_artifact(self, assessment_id: str, name: str, data: dict) -> None:
        # 문서 1MB 제한을 피하기 위해 JSON 문자열로 저장한다.
        self._doc(assessment_id).collection("artifacts").document(name).set(
            {"json": json.dumps(data, ensure_ascii=False)}
        )

    def get_artifact(self, assessment_id: str, name: str) -> dict | None:
        snap = self._doc(assessment_id).collection("artifacts").document(name).get()
        return json.loads(snap.to_dict()["json"]) if snap.exists else None


def make_store(settings: Settings) -> AssessmentStore:
    if settings.runtime == "gcp":
        return FirestoreStore(settings)
    return FileStore(settings.local_data_dir)
