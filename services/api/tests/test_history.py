"""pgvector 이력 저장소 테스트. BP_TEST_DATABASE_URL이 있을 때만 실행한다.

docker run -d --name bp-pg -e POSTGRES_PASSWORD=pw -e POSTGRES_USER=app -p 55432:5432 pgvector/pgvector:pg16
BP_TEST_DATABASE_URL=postgresql://app:pw@localhost:55432/app pytest tests/test_history.py
"""

from __future__ import annotations

import os

import pytest

from brainpartner.models import Assessment, AssessmentCreate, Evidence, Judgment

URL = os.environ.get("BP_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="BP_TEST_DATABASE_URL not set")

IDEA = {"title": "t", "description": "시각장애인용 AI 카메라 지팡이로 장애물을 알려준다."}


def _assessment(tenant: str) -> Assessment:
    a = Assessment(tenant_id=tenant, request=AssessmentCreate.model_validate({"idea": IDEA}))
    a.evidence = [Evidence(source_type="patent", source_name="kipris", source_identifier="1", url="https://doi.org/x", verification_status="verified")]
    a.judgments = [Judgment(axis="patent_paper_similarity", label="possible", evidence_ids=[a.evidence[0].evidence_id])]
    return a


def test_record_search_and_tenant_isolation():
    import psycopg

    from brainpartner.history import HistoryRepository

    with psycopg.connect(URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
    HistoryRepository(URL).migrate()
    # superuser는 RLS를 우회하므로, 운영과 같은 일반 역할로 접속해 쿼리 조건과 RLS를 함께 검사한다.
    with psycopg.connect(URL, autocommit=True) as conn:
        conn.execute("DROP ROLE IF EXISTS bp_app")
        conn.execute("CREATE ROLE bp_app LOGIN PASSWORD 'pw'")
        conn.execute("GRANT USAGE ON SCHEMA public TO bp_app")
        conn.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO bp_app")
    repo = HistoryRepository(URL.replace("app:pw@", "bp_app:pw@", 1))

    # RLS 단독 검사: tenant 조건 없는 조회도 다른 테넌트 행을 보지 못한다.
    b0 = _assessment("bob")
    repo.record(b0, {b0.evidence[0].evidence_id: [0.5] * 768})
    with repo._connect("alice") as conn:
        assert conn.execute("SELECT count(*) FROM evidence").fetchone()[0] == 0
    repo.delete_assessment("bob", b0.assessment_id)

    a, b = _assessment("alice"), _assessment("bob")
    vec_a = [1.0] + [0.0] * 767
    repo.record(a, {a.evidence[0].evidence_id: vec_a})
    repo.record(b, {b.evidence[0].evidence_id: [0.0, 1.0] + [0.0] * 766})

    hits = repo.similar_evidence("alice", vec_a)
    assert [h["evidence_id"] for h in hits] == [a.evidence[0].evidence_id]
    assert hits[0]["distance"] < 1e-6
    assert all(h["evidence_id"] != b.evidence[0].evidence_id for h in hits)

    # 재기록은 멱등(중복 행 없음)
    repo.record(a, {a.evidence[0].evidence_id: vec_a})
    assert len(repo.similar_evidence("alice", vec_a)) == 1

    repo.delete_assessment("alice", a.assessment_id)
    assert repo.similar_evidence("alice", vec_a) == []
    assert len(repo.similar_evidence("bob", vec_a)) == 1
