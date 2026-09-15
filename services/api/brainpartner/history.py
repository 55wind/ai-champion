"""Cloud SQL for PostgreSQL + pgvector 평가 이력 (§9.2, §11).

- 근거 메타데이터·임베딩, 판단, 모의 평가 결과를 assessment 단위로 기록한다.
- 모든 행에 tenant_id를 두고 Row Level Security로 테넌트 격리한다(§10.2).
- 사용자 아이디어 원문은 저장하지 않는다. 공개 근거와 판단 결과만 남긴다.
- BP_DATABASE_URL이 없으면 비활성화된다.
"""

from __future__ import annotations

import json
import logging

from .models import Assessment

log = logging.getLogger(__name__)

SCHEMA = """
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS assessment_runs (
  assessment_id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  idea_group_id uuid NOT NULL,
  version int NOT NULL,
  status text NOT NULL,
  models_used jsonb NOT NULL DEFAULT '{}',
  disagreement jsonb NOT NULL DEFAULT '{}',
  coverage jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evidence (
  evidence_id uuid PRIMARY KEY,
  assessment_id uuid NOT NULL REFERENCES assessment_runs(assessment_id) ON DELETE CASCADE,
  tenant_id text NOT NULL,
  source_type text NOT NULL,
  source_name text NOT NULL,
  source_identifier text NOT NULL,
  title text,
  url text NOT NULL,
  published_at text,
  supporting_span text,
  retrieved_at timestamptz NOT NULL,
  verification_status text NOT NULL,
  verification_failures jsonb NOT NULL DEFAULT '[]',
  relevance real,
  embedding vector(768)
);
CREATE INDEX IF NOT EXISTS evidence_tenant_idx ON evidence (tenant_id, source_type);
CREATE INDEX IF NOT EXISTS evidence_embedding_hnsw ON evidence USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS judgments (
  assessment_id uuid NOT NULL REFERENCES assessment_runs(assessment_id) ON DELETE CASCADE,
  tenant_id text NOT NULL,
  axis text NOT NULL,
  label text NOT NULL,
  score real,
  evidence_ids uuid[] NOT NULL DEFAULT '{}',
  counterevidence_ids uuid[] NOT NULL DEFAULT '{}',
  evaluator_labels jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (assessment_id, axis)
);

CREATE TABLE IF NOT EXISTS rubric_evaluations (
  assessment_id uuid NOT NULL REFERENCES assessment_runs(assessment_id) ON DELETE CASCADE,
  tenant_id text NOT NULL,
  criterion text NOT NULL,
  weight real,
  score real,
  label text NOT NULL,
  evaluator_scores jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (assessment_id, criterion)
);

ALTER TABLE assessment_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE judgments ENABLE ROW LEVEL SECURITY;
ALTER TABLE rubric_evaluations ENABLE ROW LEVEL SECURITY;
"""

POLICIES = ["assessment_runs", "evidence", "judgments", "rubric_evaluations"]


class HistoryRepository:
    def __init__(self, database_url: str):
        import psycopg
        from pgvector.psycopg import register_vector

        self._psycopg = psycopg
        self._register_vector = register_vector
        self.url = database_url

    def _connect(self, tenant_id: str | None = None):
        conn = self._psycopg.connect(self.url, autocommit=False)
        self._register_vector(conn)
        if tenant_id is not None:
            # RLS 정책이 참조하는 세션 변수. 트랜잭션 범위로만 설정한다.
            conn.execute("SELECT set_config('app.tenant_id', %s, true)", (tenant_id,))
        return conn

    def migrate(self) -> None:
        with self._psycopg.connect(self.url, autocommit=True) as conn:
            conn.execute(SCHEMA)
            for table in POLICIES:
                conn.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {table}")
                conn.execute(
                    f"CREATE POLICY tenant_isolation ON {table} "
                    "USING (tenant_id = current_setting('app.tenant_id', true)) "
                    "WITH CHECK (tenant_id = current_setting('app.tenant_id', true))"
                )
                conn.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")

    def record(self, a: Assessment, embeddings: dict[str, list[float]] | None = None) -> None:
        import numpy as np

        embeddings = embeddings or {}
        with self._connect(a.tenant_id) as conn:
            conn.execute("DELETE FROM assessment_runs WHERE assessment_id = %s AND tenant_id = %s", (a.assessment_id, a.tenant_id))
            conn.execute(
                "INSERT INTO assessment_runs (assessment_id, tenant_id, idea_group_id, version, status, models_used, "
                "disagreement, coverage, created_at) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (
                    a.assessment_id, a.tenant_id, a.idea_group_id, a.version, a.status.value,
                    json.dumps(a.models_used), a.disagreement.model_dump_json(),
                    json.dumps([json.loads(c.model_dump_json()) for c in a.coverage], ensure_ascii=False),
                    a.created_at,
                ),
            )
            for e in a.evidence:
                vec = embeddings.get(e.evidence_id)
                conn.execute(
                    "INSERT INTO evidence (evidence_id, assessment_id, tenant_id, source_type, source_name, source_identifier, "
                    "title, url, published_at, supporting_span, retrieved_at, verification_status, verification_failures, "
                    "relevance, embedding) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                    (
                        e.evidence_id, a.assessment_id, a.tenant_id, e.source_type, e.source_name, e.source_identifier,
                        e.title, e.url, e.published_at, e.supporting_span, e.retrieved_at, e.verification_status,
                        json.dumps(e.verification_failures, ensure_ascii=False), e.relevance,
                        np.array(vec, dtype=np.float32) if vec and len(vec) == 768 else None,
                    ),
                )
            for j in a.judgments:
                conn.execute(
                    "INSERT INTO judgments (assessment_id, tenant_id, axis, label, score, evidence_ids, counterevidence_ids, "
                    "evaluator_labels) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                    (a.assessment_id, a.tenant_id, j.axis, j.label, j.score, j.evidence_ids, j.counterevidence_ids,
                     json.dumps(j.evaluator_labels)),
                )
            for r in a.rubric_evaluation:
                conn.execute(
                    "INSERT INTO rubric_evaluations (assessment_id, tenant_id, criterion, weight, score, label, evaluator_scores) "
                    "VALUES (%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                    (a.assessment_id, a.tenant_id, r.criterion, r.weight, r.score, r.label, json.dumps(r.evaluator_scores)),
                )
            conn.commit()

    def similar_evidence(self, tenant_id: str, embedding: list[float], limit: int = 10) -> list[dict]:
        """같은 테넌트의 과거 근거 중 가까운 사례. 다른 사용자의 코퍼스와 섞지 않는다(§10.2)."""
        import numpy as np

        with self._connect(tenant_id) as conn:
            rows = conn.execute(
                "SELECT evidence_id, source_type, source_identifier, title, url, embedding <=> %s AS distance "
                "FROM evidence WHERE tenant_id = %s AND embedding IS NOT NULL ORDER BY embedding <=> %s LIMIT %s",
                (np.array(embedding, dtype=np.float32), tenant_id, np.array(embedding, dtype=np.float32), limit),
            ).fetchall()
        return [
            {"evidence_id": str(r[0]), "source_type": r[1], "source_identifier": r[2], "title": r[3], "url": r[4], "distance": float(r[5])}
            for r in rows
        ]

    def delete_assessment(self, tenant_id: str, assessment_id: str) -> None:
        with self._connect(tenant_id) as conn:
            conn.execute("DELETE FROM assessment_runs WHERE assessment_id = %s AND tenant_id = %s", (assessment_id, tenant_id))
            conn.commit()


def make_history(database_url: str) -> HistoryRepository | None:
    return HistoryRepository(database_url) if database_url else None
