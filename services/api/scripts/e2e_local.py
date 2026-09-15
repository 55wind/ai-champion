"""실제 Gemini + 실제 검색 소스로 파이프라인 1건을 끝까지 실행한다.

사용: BP_LLM_PROVIDER=gemini BP_GCP_PROJECT=... python scripts/e2e_local.py [contest_file]
"""

from __future__ import annotations

import logging
import sys
import time
from pathlib import Path

from brainpartner.app import Services
from brainpartner.config import get_settings
from brainpartner.models import Assessment, AssessmentCreate

logging.basicConfig(level=logging.WARNING)

svc = Services(get_settings())
contest = {}
if len(sys.argv) > 1:
    p = Path(sys.argv[1])
    up = svc.storage.sign_upload("e2e", "contest", p.name, p.suffix.lstrip("."))
    name = up["object_uri"].removeprefix("local://")
    dst = svc.storage.root / name
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(p.read_bytes())
    contest = {"file": up["object_uri"]}

req = AssessmentCreate.model_validate({
    "idea": {
        "title": "시각장애인용 AI 카메라 스마트 지팡이",
        "description": "시각장애인은 흰지팡이만으로는 머리 높이의 장애물이나 움직이는 자전거를 인지하기 어렵다. "
        "지팡이 손잡이에 소형 카메라와 온디바이스 객체 인식 모델을 넣어 전방 장애물의 종류와 거리를 판단하고, "
        "방향별 진동 패턴으로 알려준다. 기존 초음파 지팡이는 거리만 알려주지만 우리는 사물 종류까지 구분한다.",
        "team_context": "학부생 4명(임베디드 2, AI 1, 디자인 1), 개발 기간 4개월, 예산 300만원",
    },
    "contest": contest,
    "analysis_scope": ["patent", "paper", "market", "contest_archive"],
})
a = Assessment(tenant_id="e2e", request=req)
svc.store.create(a)
t = time.time()
out = svc.pipeline.run(a.assessment_id)
print("status", out.status.value, "error", out.error, "sec", round(time.time() - t))
for s in out.stages:
    print("  stage", s.key, s.status)
for c in out.coverage:
    print("cov", c.source_name, c.status, c.result_count, (c.error or "")[:120])
print("evidence", len(out.evidence), {k: sum(1 for e in out.evidence if e.verification_status == k) for k in ("verified", "failed", "unavailable")})
for e in out.evidence:
    print("  ev", e.source_type, e.verification_status, e.relevance, e.published_at, e.title[:50], e.url[:80], e.verification_failures)
for j in out.judgments:
    print("J", j.axis, j.label, j.evaluator_labels, j.rationale[:120].replace("\n", " "))
for r in out.rubric_evaluation:
    print("R", r.criterion, r.weight, r.score, r.label, r.evaluator_scores)
print("disagreement", out.disagreement)
for i in out.improvements:
    print("I", i.priority, i.target, "|", i.gap[:100], "|", i.verification[:80])
for n in out.uncertainty_notes:
    print("N", n[:140])
print("id", out.assessment_id)
