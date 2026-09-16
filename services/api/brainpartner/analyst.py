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
from .models import IdeaSpec, RubricSpec, Seat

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
    document_type: Literal["patent", "paper", "product_service", "contest_award", "news", "other"] = Field(
        default="other",
        description="원문의 실제 성격. contest_award는 공모전·경진대회 수상 기록이 원문에 명시된 경우에만",
    )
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


class ContestDocumentChoiceOut(BaseModel):
    page_has_rubric: bool = Field(description="페이지 본문 자체에 심사기준·배점이 있으면 true")
    attachment_indices: list[int] = Field(default_factory=list, max_length=3, description="요강·공고문일 가능성이 높은 링크 번호")
    reason: str = Field(default="", max_length=300)


class JudgePersonaOut(BaseModel):
    criterion: str
    seat: Seat
    # 가상의 경력을 붙이지 않는다. 표시하는 것은 '어느 분야를 보는 심사인가'까지다.
    expertise: str = Field(
        max_length=40,
        description="이 심사항목이 다루는 분야명만. 예: '임베디드 하드웨어', '노인 돌봄 정책', '캠퍼스 서비스 운영'. "
                    "경력 연차·직함·소속 기관·학위·자격증·인명을 쓰지 마라. 명사구 한 개로만 쓴다.",
    )
    perspective: str = Field(max_length=300, description="이 심사항목을 볼 때의 관점")
    focus_points: list[str] = Field(default_factory=list, max_length=5, description="요강 문구에서 도출한 확인 포인트")


class JudgePanelOut(BaseModel):
    # 객체 배열에 maxItems를 걸면 Gemini 구조화 출력이 400(INVALID_ARGUMENT)으로 거부한다. 개수는 파이프라인에서 자른다.
    judges: list[JudgePersonaOut] = []


class JudgeReviewOut(BaseModel):
    label: Label
    score: float | None = Field(default=None, description="공식 배점이 있을 때만 0~배점")
    rationale: str = Field(default="", max_length=1200)
    deductions: list[str] = Field(default_factory=list, max_length=6)
    missing_evidence: list[str] = Field(default_factory=list, max_length=6)
    evidence_keys: list[str] = Field(default_factory=list, max_length=8)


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
            "원문에 없는 내용을 보태지 말고, 빠졌거나 모호한 정보는 missing_or_ambiguous에 적어라. "
            "user_evidence에는 사용자가 직접 제시한 수요·실증 자료(설문·인터뷰 결과, 통계 수치, 시제품 측정값, 협약·자문 등)를 "
            "원문 문장 그대로 옮겨라. 이런 자료가 있으면 missing_or_ambiguous에 '근거 없음'으로 적지 마라.\n\n"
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
            "criteria에는 심사위원이 실제로 채점하는 **가장 세부적인 평가항목**을 하나씩 넣어라. "
            "'사전심사', '본심사', '1차 서면', '2차 발표'처럼 심사 단계나 대분류만 항목으로 만들지 말고, 단계가 있으면 "
            "name을 '단계 - 세부항목' 형식으로 써라(예: '사전심사 - 아이디어의 창의성'). 요강 표의 각 행이 하나의 항목이다. "
            "각 심사항목의 quoted_text는 그 항목을 설명하는 요강 원문 문구를 그대로 옮겨라. "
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
            f"[candidate_key={c['key']}] 수집 채널={c['source_type']} 주소={c.get('host', '')} 제목={c['title']}\n"
            + untrusted(c["key"], c["text"], 2500)
            for c in candidates
        )
        prompt = (
            "각 후보가 아이디어와 얼마나 유사한지 판단하라. relevance는 0~1, 겹치는 축과 다른 축을 고르고, "
            "supporting_span에는 후보 원문에서 유사성을 보여주는 문장을 **글자 그대로** 복사하라(없으면 빈 문자열). "
            "document_type에는 수집 채널과 상관없이 원문의 실제 성격을 적어라: 특허 공보면 patent, 논문이면 paper, "
            "제품·앱·서비스 소개면 product_service, 공모전·경진대회에서 수상했다는 기록이 원문에 명시되어 있을 때만 contest_award, "
            "일반 기사면 news. candidate_key는 주어진 값만 사용하라.\n\n"
            f"아이디어 구조(JSON): {idea.model_dump_json()}\n\n{blocks}"
        )
        return self.llm.generate("judge", BASE_SYSTEM, prompt, RelevanceOut, {"idea": idea.model_dump(), "candidates": candidates})

    def judge_axes(
        self, evaluator: Literal["judge", "critic"], idea: IdeaSpec, evidence: list[dict],
        coverage: list[dict], team_context: str, rubric: RubricSpec | None, dispute_notes: str = "",
        include_contest_overlap: bool = True,
    ) -> JudgmentsOut:
        stance = (
            "너는 독립 평가자다." if evaluator == "judge"
            else "너는 비판 평가자다. 유사성 과대평가와 근거 없는 확신을 특히 경계하고, 반대 근거를 적극적으로 찾는다."
        )
        prompt = (
            f"{stance} 다음 축을 각각 판단하라: patent_paper_similarity(특허·논문 유사성), market_overlap(시장 중복성), "
            + ("contest_overlap(공모전 수상작 중복성), " if include_contest_overlap else "")
            + "contest_fit(공고 적합도), feasibility(실현가능성), demand_evidence(수요 근거).\n"
            + ("" if include_contest_overlap else
               "- 공모전 수상작 중복성은 이번 판단 대상이 아니다. 이 축을 출력하거나 수상작 검색을 언급하지 마라.\n")
            +
            "- 검증된 근거(verification_status=verified)만 confirmed의 근거가 될 수 있다.\n"
            "- 해당 소스 검색이 failed/skipped/rate_limited이면 search_incomplete를 고려하라.\n"
            "- 검색 결과가 없다는 이유로 새롭다고 단정하지 마라.\n"
            "- feasibility는 사용자가 제공한 일정·예산·역량 정보가 없으면 insufficient_evidence.\n"
            "- '사용자 제공 근거'는 사용자가 원문에 제시한 자료로, 외부에서 검증되지 않았다. 이 자료가 있는데 '제시되지 않았다'고 쓰지 마라. "
            "demand_evidence·feasibility 판단에서 반드시 언급하되, 외부 검증 근거 없이 사용자 제공 근거만으로는 confirmed가 아니라 possible로 판단하고 "
            "rationale에 '사용자 제공(외부 검증 안 됨)'이라고 밝혀라.\n"
            "- evidence_keys/counterevidence_keys에는 주어진 evidence_key만 넣어라.\n"
            "- 축들을 하나의 종합 점수로 합치지 마라.\n\n"
            f"아이디어 구조: {idea.model_dump_json(exclude={'user_evidence'})}\n"
            + untrusted("user_provided_evidence", "\n".join(f"- {u}" for u in idea.user_evidence) or "(없음)") + "\n"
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

    def choose_contest_documents(self, page_title: str, page_text: str, links: list[dict]) -> ContestDocumentChoiceOut:
        link_lines = "\n".join(f"[{l['index']}] {l['text'] or '(텍스트 없음)'} {('.' + l['file_type']) if l['file_type'] else ''}" for l in links)
        prompt = (
            "공모전 안내 페이지다. 심사기준·심사항목·배점이 적힌 곳을 찾아라. 페이지 본문에 있으면 page_has_rubric=true, "
            "첨부 공고문·요강 파일에 있을 가능성이 높으면 그 링크 번호를 attachment_indices에 최대 3개 넣어라. "
            "신청서·동의서 양식처럼 심사기준과 무관한 파일은 고르지 마라. 번호 목록에 없는 번호는 쓰지 마라.\n\n"
            f"페이지 제목: {page_title}\n\n링크 후보:\n{link_lines or '(없음)'}\n\n" + untrusted("contest_page", page_text, 20000)
        )
        return self.llm.generate(
            "structure", BASE_SYSTEM, prompt, ContestDocumentChoiceOut,
            {"page_text": page_text, "links": links},
        )

    def build_judge_panel(self, rubric: RubricSpec, contest_excerpt: str, seats: dict[str, list[str]]) -> JudgePanelOut:
        """seats: 심사항목명 → 배치할 좌석(배점 비중에 따라 파이프라인이 결정)."""
        items = [
            {**c.model_dump(), "seats": seats.get(c.name, ["A", "B"])}
            for c in rubric.criteria
        ]
        prompt = (
            "공모전 요강의 심사항목마다 주어진 seats 수만큼 서로 관점이 다른 심사위원을 설계하라. "
            "배점 비중이 큰 항목은 심사위원이 3명(A·B·C)이다. "
            "각 심사위원의 전문 분야·관점·확인 포인트는 반드시 해당 심사항목의 요강 문구와 공모전 성격에서 도출하라. "
            "요강에 없는 심사항목을 만들지 말고, criterion에는 주어진 항목명을 그대로 써라. "
            "A는 그 항목을 가장 직접적으로 판단할 실무·도메인 관점, B는 같은 항목을 다른 각도(사업성·기술 검증 등)에서 엄격하게 보는 관점, "
            "C는 실제 사용자·수혜자·현장 적용 관점에서 요강 문구의 충족 여부를 확인하는 관점으로 한다.\n"
            "심사위원은 실존 인물이 아니라 평가 관점이다. 경력 연차('15년 경력'), 직함('책임연구원'), 소속 기관, 학위, 자격증, "
            "수상 이력, 인명을 만들어 붙이지 마라. expertise에는 그 항목이 다루는 분야명만 명사구로 쓴다.\n\n"
            f"공모전: {rubric.contest_title}\n심사항목(JSON): {json.dumps(items, ensure_ascii=False)}\n\n"
            + untrusted("contest_document", contest_excerpt, 15000)
        )
        return self.llm.generate(
            "structure", BASE_SYSTEM, prompt, JudgePanelOut,
            {"rubric": rubric.model_dump(), "seats": seats},
        )

    def review_criterion(
        self, seat: Seat, judge: dict, criterion: dict, idea: IdeaSpec, evidence: list[dict],
        team_context: str, description: str, dispute_notes: str = "",
    ) -> JudgeReviewOut:
        weight = criterion.get("weight")
        prompt = (
            # 인물을 연기시키지 않는다. 좌석은 관점의 이름일 뿐이다.
            f"너는 '{judge['criterion']}' 항목을 {judge['expertise']} 분야 관점에서 보는 심사 좌석 {seat}다. 관점: {judge['perspective']}.\n"
            "가상의 경력·직함·소속을 전제하지 말고, 요강 문구와 제출된 근거만으로 판단하라.\n"
            f"너는 오직 심사항목 '{criterion['name']}'만 심사한다. 다른 심사위원의 의견은 볼 수 없다.\n"
            f"요강 원문: \"{criterion.get('quoted_text') or '(원문 인용 없음)'}\"\n"
            f"확인 포인트: {json.dumps(judge.get('focus_points', []), ensure_ascii=False)}\n"
            + (f"공식 배점: {weight}점. 0~{weight} 사이 점수를 매겨라.\n" if weight else "공식 배점이 없다. score는 null로 두고 충족 여부 라벨만 판단하라.\n")
            + "감점 근거(deductions)는 제출된 아이디어의 구체적인 부족을 쓰고, 증거 부족(missing_evidence)은 판단에 필요한데 없는 자료를 써라. "
            "유사 사례를 근거로 삼을 때는 evidence_key만 쓰라. 새로운 해결책·기능을 제안하지 말고, 수상 가능성을 말하지 마라. "
            "근거가 부족해 판단할 수 없으면 insufficient_evidence로 답하라.\n\n"
            f"아이디어 구조: {idea.model_dump_json()}\n유사 사례 근거: {json.dumps(evidence, ensure_ascii=False)}\n\n"
            + untrusted("idea_description", description)
            + ("\n\n" + untrusted("team_context", team_context) if team_context else "")
            + (f"\n\n이전 심사에서 제기된 쟁점(참고): {dispute_notes}" if dispute_notes else "")
        )
        return self.llm.generate(
            # A·C는 고성능 판단 모델, B는 다른 계열 모델로 같은 오류의 반복을 줄인다(§8.1).
            "critic" if seat == "B" else "judge", BASE_SYSTEM, prompt, JudgeReviewOut,
            {"seat": seat, "judge": judge, "criterion": criterion, "idea": idea.model_dump(),
             "evidence": evidence, "team_context": team_context},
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
            "verification에는 사용자가 확인해야 할 항목을 적어라. 새로운 기능·해결책·대체 아이디어는 절대 제안하지 마라. "
            "아이디어 구조의 user_evidence에 이미 있는 자료를 없다고 요구하지 말고, 필요하면 그 자료의 표본·출처를 외부에서 확인할 수 있게 하라는 항목으로 적어라. 최대 7개.\n\n"
            f"아이디어 구조: {idea.model_dump_json()}\n판단: {json.dumps(judgments, ensure_ascii=False)}\n"
            f"모의 평가: {json.dumps(rubric_eval, ensure_ascii=False)}"
        )
        return self.llm.generate(
            "judge", BASE_SYSTEM, prompt, ImprovementsOut,
            {"idea": idea.model_dump(), "judgments": judgments, "rubric_eval": rubric_eval},
        )
