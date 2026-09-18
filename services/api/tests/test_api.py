from __future__ import annotations

import time

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("BP_LOCAL_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("BP_VERIFY_HTTP", "false")
    for k, v in {"BP_RUNTIME": "local", "BP_AUTH_MODE": "dev", "BP_LLM_PROVIDER": "fake", "BP_PARSER_URL": ""}.items():
        monkeypatch.setenv(k, v)
    from brainpartner import app as app_module
    from brainpartner.config import get_settings

    get_settings.cache_clear()
    app_module.get_services.cache_clear()
    svc = app_module.get_services()
    # 외부 네트워크 없이 테스트: 검색 소스를 비운다
    svc.pipeline.providers_factory = lambda scope: []
    return TestClient(app_module.create_app("all"))


def _wait(client, aid, headers):
    for _ in range(100):
        r = client.get(f"/v1/assessments/{aid}", headers=headers)
        if r.json()["status"] not in ("queued", "running"):
            return r.json()
        time.sleep(0.05)
    raise AssertionError("timeout")


IDEA = {"title": "캠퍼스 분실물 매칭", "description": "학생들이 잃어버린 물건을 사진으로 등록하면 AI가 습득물과 매칭해 알려주는 서비스입니다."}


def test_create_poll_version_and_isolation(client):
    h = {"X-Dev-User": "alice"}
    r = client.post("/v1/assessments", json={"idea": IDEA, "analysis_scope": ["patent"]}, headers=h)
    assert r.status_code == 202
    aid = r.json()["assessment_id"]
    done = _wait(client, aid, h)
    assert done["status"] in ("completed", "withheld"), done.get("error")
    # 소스가 하나도 없으면 특허 판단은 근거 부족 계열이어야 한다
    j = {x["axis"]: x["label"] for x in done["judgments"]}
    assert j["patent_paper_similarity"] in ("insufficient_evidence", "search_incomplete")

    # 다른 사용자는 볼 수 없다
    assert client.get(f"/v1/assessments/{aid}", headers={"X-Dev-User": "bob"}).status_code == 404
    assert client.get("/v1/assessments", headers={"X-Dev-User": "bob"}).json()["items"] == []

    # 새 버전
    r2 = client.post("/v1/assessments", json={"idea": IDEA, "analysis_scope": ["patent"], "parent_assessment_id": aid}, headers=h)
    v2 = r2.json()
    assert v2["version"] == 2 and v2["idea_group_id"] == done["idea_group_id"]
    _wait(client, v2["assessment_id"], h)
    vs = client.get(f"/v1/assessments/{aid}/versions", headers=h).json()["items"]
    assert [v["version"] for v in vs] == [1, 2]

    rep = client.get(f"/v1/assessments/{aid}/report.md", headers=h)
    assert rep.status_code == 200 and "브레인파트너 검증 리포트" in rep.text

    assert client.delete(f"/v1/assessments/{aid}", headers=h).status_code == 204
    assert client.get(f"/v1/assessments/{aid}", headers=h).status_code == 404


def test_upload_sign_and_put(client):
    h = {"X-Dev-User": "alice"}
    bad = client.post("/v1/uploads:sign", json={"filename": "x.exe", "size": 10, "purpose": "idea"}, headers=h)
    assert bad.status_code == 400
    big = client.post("/v1/uploads:sign", json={"filename": "x.pdf", "size": 999_999_999, "purpose": "idea"}, headers=h)
    assert big.status_code == 400
    ok = client.post("/v1/uploads:sign", json={"filename": "idea.txt", "size": 20, "purpose": "idea"}, headers=h).json()
    path = ok["upload_url"].split("8080", 1)[1]
    assert client.put(path, content=b"hello idea file text").status_code == 200
    tampered = path.replace("sig=", "sig=0")
    assert client.put(tampered, content=b"x").status_code == 403


def test_cannot_reference_other_tenant_file(client):
    r = client.post(
        "/v1/assessments",
        json={"idea": {**IDEA, "optional_file": "local://tenants/bob/uploads/idea/x.txt"}},
        headers={"X-Dev-User": "alice"},
    )
    assert r.status_code == 403


def test_validation_rejects_short_description(client):
    r = client.post("/v1/assessments", json={"idea": {"title": "x", "description": "짧음"}}, headers={"X-Dev-User": "a"})
    assert r.status_code == 422


def test_block_sandbox_endpoint(client):
    h = {"X-Dev-User": "alice"}
    aid = client.post("/v1/assessments", json={"idea": IDEA, "analysis_scope": ["patent"]}, headers=h).json()["assessment_id"]
    _wait(client, aid, h)
    base = client.get(f"/v1/assessments/{aid}/block-sandbox", headers=h)
    assert base.status_code == 200, base.text
    body = base.json()
    assert body["blocks"] and body["count"] == body["baseline_count"]
    assert "추정치" in body["disclaimer"]
    first = body["blocks"][0]["id"]
    r = client.post(f"/v1/assessments/{aid}/block-sandbox", json={"blocks": [{"id": first, "enabled": False}]}, headers=h)
    assert r.status_code == 200
    assert next(b for b in r.json()["blocks"] if b["id"] == first)["enabled"] is False
    # 다른 사용자는 존재 여부도 알 수 없다
    assert client.get(f"/v1/assessments/{aid}/block-sandbox", headers={"X-Dev-User": "bob"}).status_code == 404
    too_long = client.post(f"/v1/assessments/{aid}/block-sandbox", json={"blocks": [{"id": first, "text": "가" * 301}]}, headers=h)
    assert too_long.status_code == 422
