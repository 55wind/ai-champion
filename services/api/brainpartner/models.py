"""기획서 §5·§7·§11의 핵심 데이터 구조.

API 응답과 Worker 저장 형식이 모두 이 모델을 따른다. 웹 클라이언트 타입은
web/src/api/types.ts 에 같은 구조로 유지한다.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, model_validator


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


class Strict(BaseModel):
    # §10.3: 구조화 출력에서 예상하지 못한 필드는 폐기한다.
    model_config = ConfigDict(extra="ignore")


SourceType = Literal["patent", "paper", "market", "contest"]
AnalysisScope = Literal["patent", "paper", "market", "contest_archive"]
JudgmentLabel = Literal[
    "confirmed", "possible", "insufficient_evidence", "conflicting", "search_incomplete"
]
VerificationStatus = Literal["verified", "failed", "unavailable"]
Seat = Literal["A", "B", "C"]  # 배점 비중이 큰 심사항목은 C석까지 배치


class AssessmentStatus(str, Enum):
    queued = "queued"
    running = "running"
    completed = "completed"
    withheld = "withheld"  # 판단 유보: 재평가 후에도 충돌이 남음
    failed = "failed"


STAGES: list[tuple[str, str]] = [
    ("validate", "입력 검증 및 문서 격리"),
    ("structure", "아이디어·요강 구조화"),
    ("expand", "검색 질의 확장"),
    ("search", "출처별 병렬 검색"),
    ("rerank", "후보 정규화와 재정렬"),
    ("verify", "근거 정합성 검사"),
    ("evaluate", "독립 평가"),
    ("reconcile", "불일치 처리"),
    ("report", "리포트 생성"),
]


# ---------- 입력 ----------


class IdeaInput(Strict):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=20, max_length=20000)
    optional_file: str | None = None  # object_uri (gs://... 또는 local://...)
    optional_file_name: str | None = Field(default=None, max_length=255)  # 사용자가 올린 원래 파일 이름(표시용)
    reference_date: datetime | None = None  # 아이디어 기준 시점 (§7.4-4)
    team_context: str | None = Field(default=None, max_length=4000)  # 일정·예산·역량


class ContestInput(Strict):
    url: HttpUrl | None = None
    file: str | None = None
    file_name: str | None = Field(default=None, max_length=255)  # 원래 파일 이름(표시용). 저장 경로의 내부 ID를 보여주지 않는다.


class AssessmentCreate(Strict):
    idea: IdeaInput
    contest: ContestInput = ContestInput()
    analysis_scope: list[AnalysisScope] = Field(
        default_factory=lambda: ["patent", "paper", "market", "contest_archive"], min_length=1
    )
    parent_assessment_id: str | None = None  # 버전 비교용


# ---------- 구조화 ----------


class IdeaSpec(Strict):
    # 길이 제약은 LLM 구조화 출력 스키마에도 그대로 전달되어 반복 생성을 억제한다.
    problem: str = Field(default="", max_length=2000)
    mechanism: str = Field(default="", max_length=2000)
    technology: list[str] = Field(default_factory=list, max_length=15)
    users: list[str] = Field(default_factory=list, max_length=10)
    claims: list[str] = Field(default_factory=list, max_length=10)
    missing_or_ambiguous: list[str] = Field(default_factory=list, max_length=10)
    # 사용자가 원문에 직접 제시한 수요·실증 자료(설문, 통계, 시제품 측정값 등). 외부에서 검증되지 않은 사용자 제공 근거(QA H2)
    user_evidence: list[str] = Field(default_factory=list, max_length=8)


class RubricCriterion(Strict):
    name: str
    weight: float | None = None  # 공식 배점이 없으면 None
    quoted_text: str = ""


class ContestSource(Strict):
    """공모전 사이트 분석에서 요강을 찾은 경로."""

    url: str
    kind: Literal["upload", "page", "attachment", "url_context"]
    title: str = ""
    parser: str = ""
    status: Literal["used", "skipped", "failed"] = "used"
    note: str = ""


class RubricSpec(Strict):
    source_id: str = ""
    sources: list[ContestSource] = []
    # url_context로 읽은 경우 모델이 추출한 텍스트라 원문 대조가 제한된다.
    quotes_verified_against_original: bool = True
    contest_title: str = ""
    has_official_weights: bool = False
    criteria: list[RubricCriterion] = Field(default_factory=list, max_length=20)
    submission_requirements: list[str] = Field(default_factory=list, max_length=20)
    eligibility: list[str] = Field(default_factory=list, max_length=20)


class QueryPlan(Strict):
    ko_terms: list[str] = []
    en_terms: list[str] = []
    broader_terms: list[str] = []
    ipc_cpc_candidates: list[str] = []
    queries: dict[str, list[str]] = {}  # source_type -> queries


# ---------- 근거·판단 ----------


class Evidence(Strict):
    evidence_id: str = Field(default_factory=new_id)
    source_type: SourceType
    source_name: str  # 검색 소스 (kipris, openalex, google_search ...)
    source_identifier: str
    title: str = ""
    url: str
    published_at: str | None = None
    snippet: str = ""  # 검색 결과 원본 텍스트
    supporting_span: str = ""
    retrieved_at: datetime = Field(default_factory=utcnow)
    access_status: Literal["ok", "unreachable", "not_checked"] = "not_checked"
    relevance: float | None = None
    overlapping_axes: list[str] = []
    differing_axes: list[str] = []
    verification_status: VerificationStatus = "unavailable"
    verification_failures: list[str] = []
    classification_note: str = ""  # 출처 유형을 정한 근거(수집 채널과 다를 수 있음)


class Judgment(Strict):
    axis: str
    label: JudgmentLabel
    score: float | None = None
    evidence_ids: list[str] = []
    counterevidence_ids: list[str] = []
    rationale: str = ""
    evaluator_labels: dict[str, str] = {}  # 평가자별 라벨 (불일치 표시)


# 가상의 경력·직함·소속·학위를 심사위원에 붙이지 않는다. 표시하는 것은 '어느 분야를 보는 심사인가'까지다.
_CREDENTIAL_RE = re.compile(
    r"\d+\s*년\s*(?:이상\s*)?(?:경력|경험|근무|재직|종사)\S*"
    r"|(?:경력|경험|근무|재직|종사)\s*\d+\s*년(?:\s*이상)?\S*"
    r"|\d+\s*년\s*차"
    r"|(?:전|前|현|現)\s*\S{1,12}(?:대학교|대학|연구원|연구소|협회|재단|공사|공단|센터|본부|학회)"
    r"|\S{1,12}(?:대학교|대학|연구원|연구소|협회|재단|공사|공단|학회)\s*(?:출신|소속|재직|근무)?"
    r"|박사|석사|학사|교수|강사|변호사|변리사|회계사|감정평가사|기술사|기사 자격"
    r"|심사위원장|위원장|책임연구원|선임연구원|수석연구원|연구위원|자문위원"
    r"|대표이사|대표|사장|부사장|상무|이사|본부장|부장|팀장|실장|국장"
    r"|CTO|CEO|COO|CFO|CIO"
    r"|㈜|\(주\)|주식회사"
)


def strip_credentials(text: str, limit: int = 40) -> str:
    """경력·직함·소속·학위 표현을 지운다. 분야명은 limit=40, 관점 문장은 limit을 늘려 쓴다."""
    s = _CREDENTIAL_RE.sub(" ", text or "")
    s = re.sub(r"[()\[\]<>]", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" ·,./-—|")
    if len(s) > limit:
        # 단어 중간에서 자르지 않는다("확산 사업 전" 방지).
        cut = s[:limit]
        s = cut[: cut.rfind(" ")] if " " in cut else cut
        s = re.sub(r"\s*(?:및|또는|과|와|,|·)$", "", s).strip()
    return s if len(s) >= 2 else ""


class JudgeProfile(Strict):
    """심사항목별로 요강 원문에 근거해 만든 평가 관점.

    실존 인물도, 경력을 가진 인물 설정도 아니다. 사용자에게는 좌석(A·B·C)과 분야명까지만 보인다.
    과거에 저장된 기록에 가상 경력이 들어 있어도 아래 검증기가 읽는 시점에 지운다.
    """

    judge_id: str
    criterion: str
    seat: Seat
    name: str = ""          # 표시 라벨. 항상 '심사위원 {seat}'로 맞춘다.
    expertise: str = ""     # 분야명만. 경력·직함·소속을 넣지 않는다.
    perspective: str = ""
    focus_points: list[str] = []
    model: str = ""

    @model_validator(mode="after")
    def _plain_identity(self) -> JudgeProfile:
        self.name = f"심사위원 {self.seat}"
        self.expertise = strip_credentials(self.expertise) or self.criterion
        self.perspective = strip_credentials(self.perspective, 300)
        return self


class JudgeReview(Strict):
    judge_id: str
    seat: Seat
    label: JudgmentLabel
    score: float | None = None
    rationale: str = ""
    deductions: list[str] = []
    missing_evidence: list[str] = []
    evidence_ids: list[str] = []


class CriterionEvaluation(Strict):
    criterion: str
    weight: float | None = None
    score: float | None = None  # 공식 배점이 있을 때만
    label: JudgmentLabel
    deductions: list[str] = []
    missing_evidence: list[str] = []
    quoted_text: str = ""
    evaluator_scores: dict[str, float | None] = {}
    reviews: list[JudgeReview] = []
    weight_share: float | None = None  # 전체 배점 대비 비중(0~1)
    panel_size: int = 0


class ImprovementItem(Strict):
    priority: int
    target: str  # 관련 판단 축 또는 심사항목
    gap: str  # 부족한 근거·자료 (새 해결책 제안 금지)
    verification: str  # 확인해야 할 항목


class SourceCoverage(Strict):
    source_name: str
    source_type: SourceType
    status: Literal["ok", "failed", "skipped", "rate_limited"]
    queries: list[str] = []
    result_count: int = 0
    searched_at: datetime = Field(default_factory=utcnow)
    error: str | None = None


class DisagreementMetrics(Strict):
    label_conflicts: int = 0
    score_range: float | None = None
    median_absolute_deviation: float | None = None
    evidence_overlap: float | None = None
    rounds: int = 0


class AuditEntry(Strict):
    at: datetime = Field(default_factory=utcnow)
    stage: str
    event: str
    detail: str = ""


class ModelUsage(Strict):
    calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0


class UsageStats(Strict):
    """검증 1건의 외부 호출량. 비용 산정(docs/cost-estimate.md)의 실측 근거."""

    models: dict[str, ModelUsage] = {}
    grounding_queries: int = 0  # Google 검색 그라운딩 요청 수
    grounding_search_queries: int = 0  # 모델이 실행한 검색어 수(Gemini 3 과금 단위)
    url_context_calls: int = 0
    embedding_calls: int = 0
    embedding_chars: int = 0
    kipris_requests: int = 0
    openalex_requests: int = 0
    page_fetches: int = 0
    parser_calls: int = 0


class StageProgress(Strict):
    key: str
    label: str
    status: Literal["pending", "running", "done", "failed", "skipped"] = "pending"
    started_at: datetime | None = None
    finished_at: datetime | None = None


class Assessment(Strict):
    assessment_id: str = Field(default_factory=new_id)
    tenant_id: str
    idea_group_id: str = Field(default_factory=new_id)
    version: int = 1
    parent_assessment_id: str | None = None
    status: AssessmentStatus = AssessmentStatus.queued
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    request: AssessmentCreate
    stages: list[StageProgress] = Field(
        default_factory=lambda: [StageProgress(key=k, label=l) for k, l in STAGES]
    )
    idea_spec: IdeaSpec | None = None
    rubric_spec: RubricSpec | None = None
    query_plan: QueryPlan | None = None
    coverage: list[SourceCoverage] = []
    evidence: list[Evidence] = []
    judgments: list[Judgment] = []
    rubric_evaluation: list[CriterionEvaluation] = []
    judge_panel: list[JudgeProfile] = []
    improvements: list[ImprovementItem] = []
    disagreement: DisagreementMetrics = DisagreementMetrics()
    uncertainty_notes: list[str] = []
    audit: list[AuditEntry] = []
    error: str | None = None
    models_used: dict[str, str] = {}
    report_uri: str | None = None
    usage: UsageStats = UsageStats()
    # 결과에서 뺀 영역. "contest_archive": 수상작 검색을 했지만 실제 수상 기록을 찾지 못해 수상작 관련 판단·목록·검색 기록을 표시하지 않음
    omitted_sections: list[str] = []
    lease_expires_at: datetime | None = None
    attempts: int = 0


class AssessmentSummary(Strict):
    assessment_id: str
    idea_group_id: str
    version: int
    title: str
    status: AssessmentStatus
    created_at: datetime
    updated_at: datetime
