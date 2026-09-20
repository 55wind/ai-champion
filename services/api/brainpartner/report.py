"""사용자용 리포트 (§6-[9]). 구조화 결과를 바꾸지 않고 표현만 한다."""

from __future__ import annotations

from .models import Assessment

LABELS = {
    "confirmed": "확인됨",
    "possible": "가능성 있음",
    "insufficient_evidence": "근거 부족",
    "conflicting": "평가 상충",
    "search_incomplete": "검색 불완전",
}
AXES = {
    "patent_paper_similarity": "특허·논문 유사성",
    "market_overlap": "시장 중복성",
    "contest_overlap": "공모전 중복성",
    "contest_fit": "공고 적합도",
    "feasibility": "실현가능성",
    "demand_evidence": "수요 근거",
}
SOURCE_TYPES = {"patent": "특허", "paper": "논문", "market": "제품·서비스", "contest": "수상작"}
VERIFY = {"verified": "검증됨", "failed": "근거 검증 실패", "unavailable": "미검증"}
# 심사항목에는 출처 판단 용어 대신 '근거 충실도' 용어를 쓴다(QA L9). 점수와 별개로 판단 근거가 얼마나 충분한지를 뜻한다.
RUBRIC_LABELS = {
    "confirmed": "근거 충분",
    "possible": "근거 일부",
    "insufficient_evidence": "근거 부족",
    "conflicting": "심사위원 상충",
    "search_incomplete": "검색 불완전",
}
STATUS = {"completed": "완료", "withheld": "판단 유보", "failed": "실패", "queued": "대기", "running": "진행 중"}


def _esc(s: str | None) -> str:
    return (s or "").replace("|", "\\|").replace("\n", " ")


def render_markdown(a: Assessment) -> str:
    idea = a.request.idea
    s = a.idea_spec
    lines: list[str] = [
        f"# 브레인파트너 검증 리포트 — {idea.title}",
        "",
        f"- 검증 ID: `{a.assessment_id}` (버전 {a.version})",
        f"- 상태: **{STATUS.get(a.status.value, a.status.value)}**",
        f"- 생성: {a.created_at.isoformat(timespec='seconds')} / 갱신: {a.updated_at.isoformat(timespec='seconds')}",
        f"- 사용 모델: {', '.join(f'{k}={v}' for k, v in a.models_used.items())}",
        "",
        "> 본 리포트는 아이디어 단계의 유사 사례 탐색과 중복 위험 스크리닝 결과입니다. 특허의 신규성·진보성·침해 여부에 관한 "
        "법률 의견이나 실제 공모전 결과를 보장하지 않습니다.",
        "",
        "## 1. 아이디어 구조표",
        "",
    ]
    if s:
        lines += [
            "| 축 | 내용 |", "|---|---|",
            f"| 문제 | {_esc(s.problem)} |",
            f"| 메커니즘 | {_esc(s.mechanism)} |",
            f"| 기술 요소 | {_esc(', '.join(s.technology))} |",
            f"| 대상 사용자 | {_esc(', '.join(s.users))} |",
            f"| 주장 차별점 | {_esc('; '.join(s.claims))} |",
            "",
        ]
        if s.user_evidence:
            lines += ["**사용자 제공 근거** (외부 검증 안 됨)", ""] + [f"- {u}" for u in s.user_evidence] + [""]
        if s.missing_or_ambiguous:
            lines += ["**모호하거나 빠진 정보**", ""] + [f"- {m}" for m in s.missing_or_ambiguous] + [""]

    ev_index = {e.evidence_id: i + 1 for i, e in enumerate(a.evidence)}
    lines += ["## 2. 출처별 판단", "", "| 판단 축 | 상태 | 근거 | 평가자 라벨 |", "|---|---|---|---|"]
    for j in a.judgments:
        refs = ", ".join(f"[{ev_index[i]}]" for i in j.evidence_ids if i in ev_index) or "-"
        evals = ", ".join(f"{k}:{LABELS.get(v, v)}" for k, v in j.evaluator_labels.items())
        lines.append(f"| {AXES.get(j.axis, j.axis)} | {LABELS[j.label]} | {refs} | {evals} |")
    lines.append("")
    for j in a.judgments:
        lines += [f"**{AXES.get(j.axis, j.axis)}** — {LABELS[j.label]}", "", j.rationale, ""]

    lines += ["## 3. 유사 사례", ""]
    for i, e in enumerate(a.evidence, 1):
        lines += [
            f"**[{i}] {e.title or e.source_identifier}** ({SOURCE_TYPES.get(e.source_type, e.source_type)} · {VERIFY[e.verification_status]})",
            f"- 식별자: `{e.source_identifier}` / 공개일: {e.published_at or '미상'} / 수집: {e.retrieved_at.isoformat(timespec='seconds')}",
            f"- 원문: {e.url}",
            f"- 겹치는 축: {', '.join(e.overlapping_axes) or '-'} / 다른 축: {', '.join(e.differing_axes) or '-'}",
        ]
        if e.classification_note:
            lines.append(f"- 유형 분류: {e.classification_note} (수집 채널 {e.source_name})")
        if e.supporting_span:
            lines.append(f"- 인용: “{e.supporting_span}”")
        if e.verification_failures:
            lines.append(f"- 검증 메모: {'; '.join(e.verification_failures)}")
        lines.append("")
    if not a.evidence:
        lines += ["관련성이 기준 이상인 유사 사례를 찾지 못했습니다. 이는 신규성을 의미하지 않습니다.", ""]

    if a.rubric_evaluation:
        weighted = bool(a.rubric_spec and a.rubric_spec.has_official_weights)
        lines += ["## 4. 공모전 모의 평가", ""]
        if not weighted:
            lines += ["공식 배점이 확인되지 않아 비가중 체크리스트로 제시합니다.", ""]
        if weighted:
            lines += ["점수는 심사위원 점수의 산술 평균을 소수 둘째 자리에서 반올림해 첫째 자리까지 표시했습니다(0.05 이상 올림).", ""]
        lines += ["| 심사항목 | 배점 | 점수 | 근거 충실도 |", "|---|---|---|---|"]
        for r in a.rubric_evaluation:
            w = f"{r.weight:g}" if r.weight else "-"
            sc = f"{r.score:g}" if r.score is not None else "-"
            lines.append(f"| {_esc(r.criterion)} | {w} | {sc} | {RUBRIC_LABELS[r.label]} |")
        lines.append("")
        judges = {j.judge_id: j for j in a.judge_panel}
        for r in a.rubric_evaluation:
            lines.append(f"**{r.criterion}**")
            if r.quoted_text:
                lines.append(f"> {r.quoted_text}")
            for rv in r.reviews:
                j = judges.get(rv.judge_id)
                sc = f"{rv.score:g}/{r.weight:g}" if (rv.score is not None and r.weight) else RUBRIC_LABELS[rv.label]
                lines.append(f"- {j.name if j else rv.judge_id} ({j.expertise if j else ''}) — {sc}: {rv.rationale}")
            lines += [f"- 감점 근거: {d}" for d in r.deductions] + [f"- 증거 부족: {m}" for m in r.missing_evidence] + [""]
        if a.rubric_spec and a.rubric_spec.sources:
            lines.append("요강 출처: " + "; ".join(f"{s.kind}({s.status}) {s.title or s.url}" for s in a.rubric_spec.sources))
            lines.append("")

    lines += ["## 5. 보완 우선순위", ""]
    for it in a.improvements:
        lines.append(f"{it.priority}. **{it.target}** — {it.gap} (확인: {it.verification})")
    lines += ["", "## 6. 불확실성 정보", "", "| 소스 | 유형 | 상태 | 결과 수 | 검색 일시 | 질의 |", "|---|---|---|---|---|---|"]
    for c in a.coverage:
        lines.append(
            f"| {c.source_name} | {SOURCE_TYPES.get(c.source_type, c.source_type)} | {c.status}{(' — ' + _esc(c.error)) if c.error else ''} "
            f"| {c.result_count} | {c.searched_at.isoformat(timespec='seconds')} | {_esc(' / '.join(c.queries))} |"
        )
    d = a.disagreement
    lines += [
        "",
        f"- 평가자 충돌 수: {d.label_conflicts} / 재평가 라운드: {d.rounds} / 근거 겹침률: "
        f"{'-' if d.evidence_overlap is None else f'{d.evidence_overlap:.2f}'}",
        "",
    ] + [f"- {n}" for n in a.uncertainty_notes]
    return "\n".join(lines) + "\n"
