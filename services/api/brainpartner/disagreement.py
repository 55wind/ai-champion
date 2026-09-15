"""복수 평가자 불일치 측정 (§7.3). 아이디어 한 건 단위 지표만 계산한다."""

from __future__ import annotations

from statistics import median

from .analyst import AxisJudgmentOut, CriterionOut
from .models import DisagreementMetrics

# 라벨 간 거리: confirmed/possible은 인접, insufficient/search_incomplete는 '판단 불가' 계열
_GROUP = {
    "confirmed": "positive",
    "possible": "positive",
    "insufficient_evidence": "unknown",
    "search_incomplete": "unknown",
    "conflicting": "conflict",
}


def label_conflict(a: str, b: str) -> bool:
    if a == b:
        return False
    if {a, b} == {"confirmed", "possible"}:
        return False  # 강도 차이는 충돌로 보지 않고 보수적 라벨을 채택
    return _GROUP.get(a) != _GROUP.get(b) or "conflicting" in (a, b)


def jaccard(a: list[str], b: list[str]) -> float | None:
    sa, sb = set(a), set(b)
    if not sa and not sb:
        return None
    return len(sa & sb) / len(sa | sb)


def measure(
    judge: list[AxisJudgmentOut], critic: list[AxisJudgmentOut],
    rubric_judge: list[CriterionOut], rubric_critic: list[CriterionOut],
    weights: dict[str, float | None], score_threshold: float,
) -> tuple[DisagreementMetrics, list[dict]]:
    conflicts: list[dict] = []
    jb = {j.axis: j for j in judge}
    cb = {j.axis: j for j in critic}
    overlaps = []
    for axis in sorted(set(jb) | set(cb)):
        a, b = jb.get(axis), cb.get(axis)
        if not a or not b:
            continue
        ov = jaccard(a.evidence_keys, b.evidence_keys)
        if ov is not None:
            overlaps.append(ov)
        if label_conflict(a.label, b.label):
            conflicts.append({
                "kind": "axis", "axis": axis, "judge_label": a.label, "critic_label": b.label,
                "judge_rationale": a.rationale, "critic_rationale": b.rationale,
                "judge_evidence": a.evidence_keys, "critic_evidence": b.evidence_keys,
            })

    rj = {r.criterion: r for r in rubric_judge}
    rc = {r.criterion: r for r in rubric_critic}
    normalized_diffs = []
    for name in sorted(set(rj) & set(rc)):
        a, b = rj[name], rc[name]
        w = weights.get(name)
        if w and a.score is not None and b.score is not None:
            d = abs(a.score - b.score) / w
            normalized_diffs.append(d)
            if d > score_threshold:
                conflicts.append({"kind": "criterion", "axis": name, "judge_score": a.score, "critic_score": b.score,
                                  "judge_deductions": a.deductions, "critic_deductions": b.deductions})
        elif label_conflict(a.label, b.label):
            conflicts.append({"kind": "criterion", "axis": name, "judge_label": a.label, "critic_label": b.label})

    mad = None
    if normalized_diffs:
        m = median(normalized_diffs)
        mad = median(abs(d - m) for d in normalized_diffs)
    metrics = DisagreementMetrics(
        label_conflicts=len(conflicts),
        score_range=max(normalized_diffs) if normalized_diffs else None,
        median_absolute_deviation=mad,
        evidence_overlap=(sum(overlaps) / len(overlaps)) if overlaps else None,
    )
    return metrics, conflicts
