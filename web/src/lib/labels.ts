import type {
  AnalysisScope,
  AssessmentStatus,
  JudgmentLabel,
  SourceCoverage,
  SourceType,
  StageProgress,
  VerificationStatus,
} from "../api/types";

export type BadgeTone = "neutral" | "brand" | "informative" | "positive" | "warning" | "critical";

export const STATUS_LABEL: Record<AssessmentStatus, string> = {
  queued: "대기 중",
  running: "분석 중",
  completed: "완료",
  withheld: "판단 유보",
  failed: "실패",
};

export const STATUS_TONE: Record<AssessmentStatus, BadgeTone> = {
  queued: "neutral",
  running: "informative",
  completed: "positive",
  withheld: "warning",
  failed: "critical",
};

/** 기획서 §7.2 상태 중심 출력 */
export const JUDGMENT_LABEL: Record<JudgmentLabel, string> = {
  confirmed: "확인됨",
  possible: "가능성 있음",
  insufficient_evidence: "근거 부족",
  conflicting: "평가 상충",
  search_incomplete: "검색 불완전",
};

export const JUDGMENT_TONE: Record<JudgmentLabel, BadgeTone> = {
  confirmed: "brand",
  possible: "informative",
  insufficient_evidence: "neutral",
  conflicting: "warning",
  search_incomplete: "critical",
};

export const JUDGMENT_DESCRIPTION: Record<JudgmentLabel, string> = {
  confirmed: "근거와 함께 유사 또는 충족이 확인됨",
  possible: "관련 가능성이 있으나 핵심 구성 확인이 더 필요함",
  insufficient_evidence: "판단에 필요한 근거가 부족함",
  conflicting: "평가 또는 근거가 상충함",
  search_incomplete: "검색 소스 장애나 호출 제한이 발생함",
};

/**
 * 공모전 심사항목용 용어(QA L9). 점수와 별개로 '판단 근거가 얼마나 충분한지'를 뜻한다.
 * 출처별 판단의 '확인됨/가능성 있음'과 섞이지 않게 분리한다.
 */
export const RUBRIC_LABEL: Record<JudgmentLabel, string> = {
  confirmed: "근거 충분",
  possible: "근거 일부",
  insufficient_evidence: "근거 부족",
  conflicting: "심사위원 상충",
  search_incomplete: "검색 불완전",
};

export const RUBRIC_DESCRIPTION: Record<JudgmentLabel, string> = {
  confirmed: "심사위원이 요강 문구 충족을 판단할 근거가 충분하다고 봤어요. 점수의 높고 낮음과는 별개예요.",
  possible: "일부 근거는 있지만 판단에 필요한 자료가 더 있으면 좋아요.",
  insufficient_evidence: "판단에 필요한 자료가 부족해 점수를 매기지 않았어요.",
  conflicting: "심사위원 판단이 재검토 후에도 크게 달라 점수를 표시하지 않아요.",
  search_incomplete: "검색이 완전하지 않아 판단이 제한됐어요.",
};

// '소수 첫째 자리에서 반올림'은 첫째 자리를 없애 정수로 만든다는 뜻이라 15가 된다.
// 실제 구현(pipeline.py _aggregate_score)은 소수 둘째 자리에서 올림 반올림(ROUND_HALF_UP)해 첫째 자리까지 남긴다.
export const SCORE_POLICY_TEXT =
  "항목 점수는 심사위원 점수의 산술 평균을 소수 둘째 자리에서 반올림해 첫째 자리까지 보여 줘요(예: 15와 15.5의 평균 15.25 → 15.3).";

export const JUDGMENT_LABEL_ORDER: JudgmentLabel[] = [
  "confirmed",
  "possible",
  "insufficient_evidence",
  "conflicting",
  "search_incomplete",
];

export function judgmentLabelText(label: string): string {
  return (JUDGMENT_LABEL as Record<string, string>)[label] ?? label;
}

export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  verified: "확인됨",
  failed: "근거 검증 실패",
  unavailable: "검증 불가",
};

export const VERIFICATION_TONE: Record<VerificationStatus, BadgeTone> = {
  verified: "positive",
  failed: "critical",
  unavailable: "neutral",
};

export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  patent: "특허",
  paper: "논문",
  market: "시장",
  contest: "수상작",
};

export const SOURCE_TYPE_LONG_LABEL: Record<SourceType, string> = {
  patent: "특허",
  paper: "논문",
  market: "제품·서비스(시장)",
  contest: "과거 수상작",
};

export const SOURCE_TYPE_ORDER: SourceType[] = ["patent", "paper", "market", "contest"];

export const SCOPE_LABEL: Record<AnalysisScope, string> = {
  patent: "특허",
  paper: "논문",
  market: "제품·서비스",
  contest_archive: "과거 수상작",
};

export const SCOPE_ORDER: AnalysisScope[] = ["patent", "paper", "market", "contest_archive"];

export const COVERAGE_STATUS_LABEL: Record<SourceCoverage["status"], string> = {
  ok: "검색 완료",
  failed: "검색 실패",
  skipped: "건너뜀",
  rate_limited: "호출 제한",
};

export const COVERAGE_STATUS_TONE: Record<SourceCoverage["status"], BadgeTone> = {
  ok: "positive",
  failed: "critical",
  skipped: "neutral",
  rate_limited: "warning",
};

export const STAGE_STATUS_LABEL: Record<StageProgress["status"], string> = {
  pending: "대기",
  running: "진행 중",
  done: "완료",
  failed: "실패",
  skipped: "건너뜀",
};

export const ACCESS_STATUS_LABEL: Record<"ok" | "unreachable" | "not_checked", string> = {
  ok: "원문 접근 가능",
  unreachable: "원문 접근 불가",
  not_checked: "접근 미확인",
};

/** 아이디어 5축 (§5.1) */
export const IDEA_AXES = [
  { key: "problem", label: "해결하려는 문제", en: "Problem" },
  { key: "mechanism", label: "해결 방식과 핵심 메커니즘", en: "Mechanism" },
  { key: "technology", label: "기술 요소", en: "Technology" },
  { key: "users", label: "대상 사용자", en: "User" },
  { key: "claims", label: "주장하는 차별점", en: "Claim" },
] as const;

const AXIS_KEY_LABEL: Record<string, string> = {
  problem: "문제",
  mechanism: "메커니즘",
  technology: "기술 요소",
  users: "사용자",
  user: "사용자",
  claims: "차별점",
  claim: "차별점",
  // 판단 축 (services/api/brainpartner/pipeline.py, 기획서 §7.1)
  patent_paper_similarity: "특허·논문 유사성",
  market_overlap: "시장 중복성",
  contest_overlap: "공모전 중복성",
  contest_fit: "공고 적합도",
  feasibility: "실현가능성",
  demand_evidence: "수요 근거",
};

/** evidence.overlapping_axes 등에 영문 키가 오면 한글로 바꾼다. */
export function axisText(axis: string): string {
  return AXIS_KEY_LABEL[axis.toLowerCase()] ?? axis;
}

export const ALLOWED_UPLOAD_EXTENSIONS = ["pdf", "hwp", "hwpx", "docx", "pptx", "txt", "md"];
export const CONTEST_UPLOAD_EXTENSIONS = ["pdf", "hwp", "hwpx", "docx"];
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
