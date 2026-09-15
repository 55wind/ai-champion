"""복수 평가자 불일치 측정 (§7.3). 아이디어 한 건 단위 지표만 계산한다."""

from __future__ import annotations

from statistics import median

from .analyst import AxisJudgmentOut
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


def score_conflict_points(weights: dict[str, float | None], total_ratio: float) -> float | None:
    """심사위원 간 점수 차가 이 값(점) 이상이면 충돌. 총 배점 대비 비율로 정해 배점이 큰 항목의 차이를 더 민감하게 잡는다."""
    total = sum(w for w in weights.values() if w)
    return max(1.0, total * total_ratio) if total else None


def measure(
    judge: list[AxisJudgmentOut], critic: list[AxisJudgmentOut],
    reviews: list[dict], weights: dict[str, float | None], total_ratio: float,
) -> tuple[DisagreementMetrics, list[dict]]:
    """reviews: 심사위원별 심사 결과(criterion, seat, label, score, deductions)."""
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

    threshold = score_conflict_points(weights, total_ratio)
    by_criterion: dict[str, list[dict]] = {}
    for r in reviews:
        by_criterion.setdefault(r["criterion"], []).append(r)
    normalized_diffs = []
    for name, group in by_criterion.items():
        if len(group) < 2:
            continue
        w = weights.get(name)
        scores = [r["score"] for r in group if r.get("score") is not None]
        labels = [r["label"] for r in group]
        detail = {
            "kind": "criterion", "axis": name, "weight": w,
            "by_seat": {r["seat"]: {"label": r["label"], "score": r.get("score"), "deductions": r.get("deductions", [])} for r in group},
        }
        label_clash = any(label_conflict(x, y) for i, x in enumerate(labels) for y in labels[i + 1:])
        if w and len(scores) >= 2:
            spread = max(scores) - min(scores)
            normalized_diffs.append(spread / w)
            if (threshold is not None and spread >= threshold) or label_clash:
                conflicts.append({**detail, "score_spread": spread, "threshold_points": threshold})
        elif label_clash:
            conflicts.append(detail)
    # 재심사는 배점이 큰 항목부터(§ 배점 비중 반영)
    conflicts.sort(key=lambda c: -(c.get("weight") or 0) if c["kind"] == "criterion" else 1)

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
