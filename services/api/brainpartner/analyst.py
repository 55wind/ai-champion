"""LLM 판단 작업의 프롬프트와 출력 스키마.

원칙
- 아이디어를 새로 만들거나 대체 해결책을 제안하지 않는다(§4.2).
- 후보는 `candidate_key`로만 참조한다. URL·특허번호·논문 ID를 출력하게 하지 않는다(§6).
- 배점표가 없으면 점수를 만들지 않는다(§7.2).
"""

from __future__ import annotations

import json
from typing import Literal

from pydantic import BaseModel, Field

from .llm import LLM, untrusted
from .models import IdeaSpec, RubricSpec

Label = Literal["confirmed", "possible", "insufficient_evidence", "conflicting", "search_incomplete"]

BASE_SYSTEM = (
    "너는 브레인파트너의 근거 기반 판단 보조자다. 사용자의 기존 아이디어를 판단할 뿐, "
    "새로운 아이디어·대체 해결책·기획서 문장을 만들지 않는다. 확신이 없으면 insufficient_evidence로 답한다. "
    "특허 신규성·침해에 관한 법률 의견을 내지 않는다. 모든 서술은 한국어로 한다."
)


# ---------- 출력 스키마 (LLM 전용, dict 필드 없음) ----------


class QueryPlanOut(BaseModel):
    ko_terms: list[str] = Field(default_factory=list, max_length=15)
    en_terms: list[str] = Field(default_factory=list, max_length=15)
    broader_terms: list[str] = Field(default_factory=list, max_length=10)
    ipc_cpc_candidates: list[str] = Field(default_factory=list, max_length=8)
    patent_queries_ko: list[str] = Field(default_factory=list, max_length=4)
    patent_queries_en: list[str] = Field(default_factory=list, max_length=3)
    paper_queries: list[str] = Field(default_factory=list, max_length=4)
    market_queries: list[str] = Field(default_factory=list, max_length=4)
    contest_queries: list[str] = Field(default_factory=list, max_length=3)


class CandidateAssessment(BaseModel):
    candidate_key: str
    relevance: float = Field(ge=0, le=1)
    overlapping_axes: list[Literal["problem", "mechanism", "technology", "users", "claims"]] = []
    differing_axes: list[Literal["problem", "mechanism", "technology", "users", "claims"]] = []
    supporting_span: str = Field(default="", description="후보 원문에서 그대로 복사한 인용 구간(최대 300자)")


class RelevanceOut(BaseModel):
    items: list[CandidateAssessment] = []


class AxisJudgmentOut(BaseModel):
    axis: Literal["patent_paper_similarity", "market_overlap", "contest_overlap", "contest_fit", "feasibility", "demand_evidence"]
    label: Label
    evidence_keys: list[str] = []
    counterevidence_keys: list[str] = []
    rationale: str


class JudgmentsOut(BaseModel):
    judgments: list[AxisJudgmentOut] = []


class CriterionOut(BaseModel):
    criterion: str
    label: Label
    score: float | None = Field(default=None, description="공식 배점이 있을 때만 0~배점")
    deductions: list[str] = []
    missing_evidence: list[str] = []


class RubricEvalOut(BaseModel):
    items: list[CriterionOut] = []


class ImprovementOut(BaseModel):
    priority: int
    target: str
    gap: str
    verification: str


class ImprovementsOut(BaseModel):
    items: list[ImprovementOut] = []


class DisputeIssue(BaseModel):
    axis: str
    cause: Literal["search_gap", "interpretation"]
    focused_queries: list[str] = Field(default_factory=list, max_length=3)
    note: str = ""


class DisputeOut(BaseModel):
    issues: list[DisputeIssue] = []


# ---------- 작업 ----------


class Analyst:
    def __init__(self, llm: LLM):
        self.llm = llm

    def structure_idea(self, title: str, description: str, file_text: str, team_context: str) -> IdeaSpec:
        prompt = (
            "사용자 아이디어를 5축(problem, mechanism, technology, users, claims)으로 구조화하라. "
            "원문에 없는 내용을 보태지 말고, 빠졌거나 모호한 정보는 missing_or_ambiguous에 적어라.\n\n"
            f"제목: {title}\n\n"
            + untrusted("idea_description", description)
            + ("\n\n" + untrusted("idea_file", file_text) if file_text else "")
            + ("\n\n" + untrusted("team_context", team_context) if team_context else "")
        )
        return self.llm.generate(
            "structure", BASE_SYSTEM, prompt, IdeaSpec,
            {"title": title, "description": description, "file_text": file_text},
        )

    def structure_rubric(self, source_id: str, contest_text: str) -> RubricSpec:
        prompt = (
            "공모전 요강에서 공모전명, 심사항목, 공식 배점, 제출물, 참가 자격을 추출하라. "
            "각 심사항목의 quoted_text는 요강 원문 문구를 그대로 옮겨라. "
            "요강에 배점이 명시되지 않았다면 weight를 null로 두고 has_official_weights=false로 하라. "
            "유사 공모전 배점을 추정하지 마라.\n\n" + untrusted("contest_document", contest_text, 60000)
        )
        spec = self.llm.generate("structure", BASE_SYSTEM, prompt, RubricSpec, {"contest_text": contest_text})
        spec.source_id = source_id
        return spec

    def expand_queries(self, idea: IdeaSpec, title: str) -> QueryPlanOut:
        prompt = (
            "아래 아이디어 구조로 유사 사례 검색 질의를 만들어라. 국문·영문 동의어, 상위개념, 특허·논문 기술 용어, "
            "IPC/CPC 분류 후보를 포함하라. 질의는 짧은 키워드 조합으로 쓰고, 새로운 기능을 덧붙이지 마라.\n\n"
            f"제목: {title}\n아이디어 구조(JSON): {idea.model_dump_json()}"
        )
        return self.llm.generate("expand", BASE_SYSTEM, prompt, QueryPlanOut, {"idea": idea.model_dump(), "title": title})

    def assess_candidates(self, idea: IdeaSpec, candidates: list[dict]) -> RelevanceOut:
        blocks = "\n\n".join(
            f"[candidate_key={c['key']}] 유형={c['source_type']} 제목={c['title']}\n" + untrusted(c["key"], c["text"], 2500)
            for c in candidates
        )
        prompt = (
            "각 후보가 아이디어와 얼마나 유사한지 판단하라. relevance는 0~1, 겹치는 축과 다른 축을 고르고, "
            "supporting_span에는 후보 원문에서 유사성을 보여주는 문장을 **글자 그대로** 복사하라(없으면 빈 문자열). "
            "candidate_key는 주어진 값만 사용하라.\n\n"
            f"아이디어 구조(JSON): {idea.model_dump_json()}\n\n{blocks}"
        )
        return self.llm.generate("judge", BASE_SYSTEM, prompt, RelevanceOut, {"idea": idea.model_dump(), "candidates": candidates})

    def judge_axes(
        self, evaluator: Literal["judge", "critic"], idea: IdeaSpec, evidence: list[dict],
        coverage: list[dict], team_context: str, rubric: RubricSpec | None, dispute_notes: str = "",
    ) -> JudgmentsOut:
        stance = (
            "너는 독립 평가자다." if evaluator == "judge"
            else "너는 비판 평가자다. 유사성 과대평가와 근거 없는 확신을 특히 경계하고, 반대 근거를 적극적으로 찾는다."
        )
        prompt = (
            f"{stance} 다음 6개 축을 각각 판단하라: patent_paper_similarity(특허·논문 유사성), market_overlap(시장 중복성), "
            "contest_overlap(공모전 수상작 중복성), contest_fit(공고 적합도), feasibility(실현가능성), demand_evidence(수요 근거).\n"
            "- 검증된 근거(verification_status=verified)만 confirmed의 근거가 될 수 있다.\n"
            "- 해당 소스 검색이 failed/skipped/rate_limited이면 search_incomplete를 고려하라.\n"
            "- 검색 결과가 없다는 이유로 새롭다고 단정하지 마라.\n"
            "- feasibility는 사용자가 제공한 일정·예산·역량 정보가 없으면 insufficient_evidence.\n"
            "- evidence_keys/counterevidence_keys에는 주어진 evidence_key만 넣어라.\n"
            "- 축들을 하나의 종합 점수로 합치지 마라.\n\n"
            f"아이디어 구조: {idea.model_dump_json()}\n"
            f"검색 커버리지: {json.dumps(coverage, ensure_ascii=False)}\n"
            f"근거 목록: {json.dumps(evidence, ensure_ascii=False)}\n"
            f"공모전 요강 구조: {rubric.model_dump_json() if rubric else '없음'}\n"
            + (untrusted("team_context", team_context) if team_context else "팀 정보: 제공되지 않음")
            + (f"\n\n이전 평가 쟁점: {dispute_notes}" if dispute_notes else "")
        )
        return self.llm.generate(
            evaluator, BASE_SYSTEM, prompt, JudgmentsOut,
            {"idea": idea.model_dump(), "evidence": evidence, "coverage": coverage, "team_context": team_context,
             "rubric": rubric.model_dump() if rubric else None, "evaluator": evaluator},
        )

    def evaluate_rubric(
        self, evaluator: Literal["judge", "critic"], idea: IdeaSpec, rubric: RubricSpec,
        evidence: list[dict], team_context: str, description: str,
    ) -> RubricEvalOut:
        prompt = (
            ("너는 공모전 심사위원이다. " if evaluator == "judge" else "너는 엄격한 비판적 심사위원이다. ")
            + "공식 심사항목마다 아이디어를 평가하라. 공식 배점(weight)이 있는 항목만 0~weight 점수를 매기고, "
            "배점이 없으면 score=null로 충족 여부 라벨만 판단하라. deductions에는 감점 근거를, missing_evidence에는 "
            "평가에 필요한데 제출 자료에 없는 증빙을 적어라. 수상 확률을 말하지 마라. 해결책을 새로 제안하지 마라.\n\n"
            f"요강 구조: {rubric.model_dump_json()}\n아이디어 구조: {idea.model_dump_json()}\n"
            f"유사 사례 근거: {json.dumps(evidence, ensure_ascii=False)}\n\n"
            + untrusted("idea_description", description)
            + ("\n\n" + untrusted("team_context", team_context) if team_context else "")
        )
        return self.llm.generate(
            evaluator, BASE_SYSTEM, prompt, RubricEvalOut,
            {"idea": idea.model_dump(), "rubric": rubric.model_dump(), "evidence": evidence,
             "team_context": team_context, "evaluator": evaluator},
        )

    def analyze_disputes(self, idea: IdeaSpec, conflicts: list[dict]) -> DisputeOut:
        prompt = (
            "두 평가자의 판단이 충돌한 항목이다. 각 충돌이 검색 누락(search_gap) 때문인지 근거 해석 차이(interpretation) 때문인지 "
            "분류하고, 검색 누락이면 누락을 메울 짧은 검색 질의를 최대 3개 제시하라.\n\n"
            f"아이디어 구조: {idea.model_dump_json()}\n충돌: {json.dumps(conflicts, ensure_ascii=False)}"
        )
        return self.llm.generate("critic", BASE_SYSTEM, prompt, DisputeOut, {"idea": idea.model_dump(), "conflicts": conflicts})

    def prioritize_gaps(self, idea: IdeaSpec, judgments: list[dict], rubric_eval: list[dict]) -> ImprovementsOut:
        prompt = (
            "판단 결과에서 점수나 판단 확실성을 높일 가능성이 큰 '부족한 근거·자료'를 우선순위로 정리하라. "
            "gap에는 무엇이 부족한지(예: 시장 수요 통계 없음, 핵심 메커니즘이 선행사례와 겹치는 부분의 차이 설명 없음, 팀 역량 증빙 없음), "
            "verification에는 사용자가 확인해야 할 항목을 적어라. 새로운 기능·해결책·대체 아이디어는 절대 제안하지 마라. 최대 7개.\n\n"
            f"아이디어 구조: {idea.model_dump_json()}\n판단: {json.dumps(judgments, ensure_ascii=False)}\n"
            f"모의 평가: {json.dumps(rubric_eval, ensure_ascii=False)}"
        )
        return self.llm.generate(
            "judge", BASE_SYSTEM, prompt, ImprovementsOut,
            {"idea": idea.model_dump(), "judgments": judgments, "rubric_eval": rubric_eval},
        )
