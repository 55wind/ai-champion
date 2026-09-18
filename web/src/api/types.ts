// services/api/brainpartner/models.py 와 1:1로 대응하는 타입.
// datetime 은 ISO 8601 문자열, Enum/Literal 은 문자열 유니온으로 표현한다.

export type SourceType = "patent" | "paper" | "market" | "contest";
export type AnalysisScope = "patent" | "paper" | "market" | "contest_archive";
export type JudgmentLabel =
  | "confirmed"
  | "possible"
  | "insufficient_evidence"
  | "conflicting"
  | "search_incomplete";
export type VerificationStatus = "verified" | "failed" | "unavailable";

export type AssessmentStatus = "queued" | "running" | "completed" | "withheld" | "failed";

export type IsoDateTime = string;

// ---------- 입력 ----------

export interface IdeaInput {
  title: string; // 1..200
  description: string; // 20..20000
  optional_file?: string | null; // object_uri
  optional_file_name?: string | null; // 원래 파일 이름(표시용)
  reference_date?: IsoDateTime | null;
  team_context?: string | null; // <= 4000
}

export interface ContestInput {
  url?: string | null;
  file?: string | null;
  file_name?: string | null; // 원래 파일 이름(표시용)
}

export interface AssessmentCreate {
  idea: IdeaInput;
  contest?: ContestInput;
  analysis_scope?: AnalysisScope[]; // min 1
  parent_assessment_id?: string | null;
}

// ---------- 구조화 ----------

export interface IdeaSpec {
  problem: string;
  mechanism: string;
  technology: string[];
  users: string[];
  claims: string[];
  missing_or_ambiguous: string[];
  /** 사용자가 원문에 제시한 수요·실증 자료. 외부 검증 안 됨 (이전 결과에는 없음) */
  user_evidence?: string[];
}

export interface RubricCriterion {
  name: string;
  weight: number | null;
  quoted_text: string;
}

export interface ContestSource {
  url: string;
  kind: "upload" | "page" | "attachment" | "url_context";
  title: string;
  parser: string;
  status: "used" | "skipped" | "failed";
  note: string;
}

export interface RubricSpec {
  source_id: string;
  /** 공모전 사이트 분석으로 요강을 찾은 경로 (이전 결과에는 없음) */
  sources?: ContestSource[];
  quotes_verified_against_original?: boolean;
  contest_title: string;
  has_official_weights: boolean;
  criteria: RubricCriterion[];
  submission_requirements: string[];
  eligibility: string[];
}

export interface JudgeProfile {
  judge_id: string;
  criterion: string;
  seat: "A" | "B" | "C";
  name: string;
  expertise: string;
  perspective: string;
  focus_points: string[];
  model: string;
}

export interface JudgeReview {
  judge_id: string;
  seat: "A" | "B" | "C";
  label: JudgmentLabel;
  score: number | null;
  rationale: string;
  deductions: string[];
  missing_evidence: string[];
  evidence_ids: string[];
}

export interface QueryPlan {
  ko_terms: string[];
  en_terms: string[];
  broader_terms: string[];
  ipc_cpc_candidates: string[];
  queries: Record<string, string[]>;
}

// ---------- 근거·판단 ----------

export interface Evidence {
  evidence_id: string;
  source_type: SourceType;
  source_name: string;
  source_identifier: string;
  title: string;
  url: string;
  published_at: string | null;
  snippet: string;
  supporting_span: string;
  retrieved_at: IsoDateTime;
  access_status: "ok" | "unreachable" | "not_checked";
  relevance: number | null;
  overlapping_axes: string[];
  differing_axes: string[];
  verification_status: VerificationStatus;
  verification_failures: string[];
  /** 출처 유형을 정한 근거. 수집 채널과 다를 수 있음 (이전 결과에는 없음) */
  classification_note?: string;
}

export interface Judgment {
  axis: string;
  label: JudgmentLabel;
  score: number | null;
  evidence_ids: string[];
  counterevidence_ids: string[];
  rationale: string;
  evaluator_labels: Record<string, string>;
}

export interface CriterionEvaluation {
  criterion: string;
  weight: number | null;
  score: number | null;
  label: JudgmentLabel;
  deductions: string[];
  missing_evidence: string[];
  quoted_text: string;
  evaluator_scores: Record<string, number | null>;
  /** 심사위원별 독립 심사 결과 (이전 결과에는 없음) */
  reviews?: JudgeReview[];
  /** 전체 배점 대비 비중 0~1 */
  weight_share?: number | null;
  panel_size?: number;
}

export interface ImprovementItem {
  priority: number;
  target: string;
  gap: string;
  verification: string;
}

export interface SourceCoverage {
  source_name: string;
  source_type: SourceType;
  status: "ok" | "failed" | "skipped" | "rate_limited";
  queries: string[];
  result_count: number;
  searched_at: IsoDateTime;
  error: string | null;
}

export interface DisagreementMetrics {
  label_conflicts: number;
  score_range: number | null;
  median_absolute_deviation: number | null;
  evidence_overlap: number | null;
  rounds: number;
}

export interface AuditEntry {
  at: IsoDateTime;
  stage: string;
  event: string;
  detail: string;
}

export type StageKey =
  | "validate"
  | "structure"
  | "expand"
  | "search"
  | "rerank"
  | "verify"
  | "evaluate"
  | "reconcile"
  | "report";

export interface StageProgress {
  key: StageKey | (string & {});
  label: string;
  status: "pending" | "running" | "done" | "failed" | "skipped";
  started_at: IsoDateTime | null;
  finished_at: IsoDateTime | null;
}

export interface Assessment {
  assessment_id: string;
  tenant_id: string;
  idea_group_id: string;
  version: number;
  parent_assessment_id: string | null;
  status: AssessmentStatus;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
  request: AssessmentCreate;
  stages: StageProgress[];
  idea_spec: IdeaSpec | null;
  rubric_spec: RubricSpec | null;
  query_plan: QueryPlan | null;
  coverage: SourceCoverage[];
  evidence: Evidence[];
  judgments: Judgment[];
  rubric_evaluation: CriterionEvaluation[];
  judge_panel?: JudgeProfile[];
  /** 결과에서 뺀 영역. "contest_archive": 수상 기록을 찾지 못해 수상작 관련 판단·목록을 표시하지 않음 */
  omitted_sections?: string[];
  improvements: ImprovementItem[];
  disagreement: DisagreementMetrics;
  uncertainty_notes: string[];
  audit: AuditEntry[];
  error: string | null;
  models_used: Record<string, string>;
}

export interface AssessmentSummary {
  assessment_id: string;
  idea_group_id: string;
  version: number;
  title: string;
  status: AssessmentStatus;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

// ---------- API 봉투 ----------

export interface HealthResponse {
  status: "ok";
  mode: string;
}

export type UploadPurpose = "idea" | "contest";

export interface UploadSignRequest {
  filename: string;
  content_type: string;
  size: number;
  purpose: UploadPurpose;
}

export interface UploadSignResponse {
  upload_url: string;
  method: "PUT";
  headers: Record<string, string>;
  object_uri: string;
}

export interface ListResponse<T> {
  items: T[];
}

export interface ApiErrorBody {
  detail: string | Record<string, unknown> | unknown[];
}

// ---------- 요소별 겹침 (services/api/brainpartner/sandbox.py) ----------

export type IdeaAxisKey = "problem" | "mechanism" | "technology" | "users" | "claims";

export interface SandboxBlockState {
  id: string;
  enabled: boolean;
  /** 바꾼 문구, 또는 사용자가 추가한 조각(id "user:N")의 문구 (<= 300자) */
  text?: string | null;
  /** 다른 줄로 옮긴 경우. 계산에는 영향 없음 */
  axis?: IdeaAxisKey | null;
}

export interface SandboxRequest {
  blocks: SandboxBlockState[];
}

export interface SandboxBlock {
  id: string;
  axis: IdeaAxisKey;
  original_text: string;
  text: string;
  enabled: boolean;
  edited: boolean;
  added?: boolean;
}

export interface BlockContribution {
  block_id: string;
  /** 0~1 */
  share: number;
}

export interface SandboxItem {
  evidence_id: string;
  source_type: SourceType;
  title: string;
  source_identifier: string;
  url: string;
  verification_status: VerificationStatus;
  /** 처음 구성 대비 겹침 정도 */
  retention: number;
  overlapping: boolean;
  contributions: BlockContribution[];
  baseline_contributions: BlockContribution[];
}

export interface SandboxResult {
  assessment_id: string;
  blocks: SandboxBlock[];
  items: SandboxItem[];
  baseline_count: number;
  count: number;
  /** source_type -> [현재, 기준] */
  counts_by_type: Partial<Record<SourceType, [number, number]>>;
  retain_ratio: number;
  embedded_texts: number;
  prepared_at: string;
  disclaimer: string;
}
