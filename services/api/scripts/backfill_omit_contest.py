"""기존 검증 결과에 '수상 기록이 없으면 수상작 영역 제외' 규칙을 소급 적용한다.

사용: python scripts/backfill_omit_contest.py <gcp_project> [--apply]
--apply 없이 실행하면 바꿀 대상만 출력한다(드라이런).
"""

from __future__ import annotations

import json
import re
import sys

from google.cloud import firestore

from brainpartner.models import Assessment, AssessmentStatus, AuditEntry
from brainpartner.pipeline import HIGH_STAKE_AXES

project, apply = sys.argv[1], "--apply" in sys.argv
db = firestore.Client(project=project)
CONTEST_TEXT = re.compile(r"공모전 중복성|수상작|contest_overlap")

changed = 0
for snap in db.collection("assessments").stream():
    a = Assessment.model_validate(snap.to_dict())
    if a.status.value not in ("completed", "withheld") or "contest_archive" in a.omitted_sections:
        continue
    if any(e.source_type == "contest" and e.verification_status != "failed" for e in a.evidence):
        continue
    had_axis = [j for j in a.judgments if j.axis == "contest_overlap"]
    dropped_ev = [e for e in a.evidence if e.source_type == "contest"]
    dropped_cov = [c for c in a.coverage if c.source_type == "contest"]
    if not (had_axis or dropped_ev or dropped_cov):
        continue

    a.judgments = [j for j in a.judgments if j.axis != "contest_overlap"]
    a.evidence = [e for e in a.evidence if e.source_type != "contest"]
    a.coverage = [c for c in a.coverage if c.source_type != "contest"]
    a.uncertainty_notes = [n for n in a.uncertainty_notes if not CONTEST_TEXT.search(n)]
    a.improvements = [i for i in a.improvements if not CONTEST_TEXT.search(f"{i.target} {i.gap}")]
    for i, item in enumerate(a.improvements, 1):
        item.priority = i
    if had_axis and had_axis[0].label == "conflicting":
        a.disagreement.label_conflicts = max(0, a.disagreement.label_conflicts - 1)
    before = a.status.value
    if a.status == AssessmentStatus.withheld and not any(j.label == "conflicting" and j.axis in HIGH_STAKE_AXES for j in a.judgments):
        a.status = AssessmentStatus.completed
    a.omitted_sections.append("contest_archive")
    a.audit.append(AuditEntry(
        stage="backfill", event="contest_archive_omitted",
        detail=f"소급 적용: 축 {len(had_axis)}, 근거 {len(dropped_ev)}, 커버리지 {len(dropped_cov)}건 제외, 상태 {before}→{a.status.value}",
    ))
    changed += 1
    print(f"{a.assessment_id[:8]} v{a.version} {a.request.idea.title[:24]} | 축 {[j.label for j in had_axis]} "
          f"근거 {len(dropped_ev)} 커버리지 {len(dropped_cov)} 상태 {before}→{a.status.value}")
    if apply:
        snap.reference.set(json.loads(a.model_dump_json()))

print(("적용" if apply else "드라이런") + f": {changed}건")
