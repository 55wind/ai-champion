// 개발 전용 목(mock) API. VITE_USE_MOCK=true 일 때만 client.ts 가 동적으로 불러온다.
// 식별자·URL 은 모두 예시 값이며 실제 문헌이 아니다.

import { ApiError } from "./errors";
import {
  axisText,
  COVERAGE_STATUS_LABEL,
  JUDGMENT_DESCRIPTION,
  JUDGMENT_LABEL,
  judgmentLabelText,
  RUBRIC_LABEL,
  SCORE_POLICY_TEXT,
  SOURCE_TYPE_LONG_LABEL,
  STATUS_LABEL,
  VERIFICATION_LABEL,
} from "../lib/labels";
import type {
  Assessment,
  AssessmentCreate,
  AssessmentSummary,
  CriterionEvaluation,
  Evidence,
  HealthResponse,
  IdeaAxisKey,
  Judgment,
  SandboxBlock,
  SandboxItem,
  SandboxRequest,
  SandboxResult,
  StageProgress,
  UploadSignRequest,
  UploadSignResponse,
} from "./types";

const STAGES: [string, string][] = [
  ["validate", "입력 검증 및 문서 격리"],
  ["structure", "아이디어·요강 구조화"],
  ["expand", "검색 질의 확장"],
  ["search", "출처별 병렬 검색"],
  ["rerank", "후보 정규화와 재정렬"],
  ["verify", "근거 정합성 검사"],
  ["evaluate", "독립 평가"],
  ["reconcile", "불일치 처리"],
  ["report", "리포트 생성"],
];

const STAGE_MS = 1500;
const TENANT = "dev-user";

const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const iso = (d: Date) => d.toISOString();
const daysAgo = (n: number, h = 0) => new Date(Date.now() - n * 86400000 - h * 3600000);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function stagesDone(start: Date): StageProgress[] {
  return STAGES.map(([key, label], i) => ({
    key,
    label,
    status: "done",
    started_at: iso(new Date(start.getTime() + i * 20000)),
    finished_at: iso(new Date(start.getTime() + (i + 1) * 20000)),
  }));
}

const IDEA_DESC =
  "캠퍼스에서 잃어버린 물건을 사진과 짧은 설명으로 등록하면, 습득물 게시글과 이미지·텍스트 임베딩을 비교해 " +
  "유사 후보를 자동으로 알려주는 서비스입니다. 학생증 인증으로 교내 사용자만 이용하며, 습득 위치를 건물 단위로 기록해 " +
  "거리 가중치를 둡니다. 기존 게시판형 분실물 센터보다 매칭 시간을 줄이는 것이 목표입니다.";

function baseRequest(title = "캠퍼스 분실물 AI 매칭 플랫폼", parent: string | null = null): AssessmentCreate {
  return {
    idea: {
      title,
      description: IDEA_DESC,
      optional_file: null,
      reference_date: "2026-08-01T00:00:00Z",
      team_context: "4인 팀(백엔드 1, 프론트 1, ML 1, 기획 1), 개발 기간 8주, 예산 50만 원(클라우드 크레딧)",
    },
    contest: { url: "https://example.com/contests/2026-campus-ai", file: null },
    analysis_scope: ["patent", "paper", "market", "contest_archive"],
    parent_assessment_id: parent,
  };
}

function evidenceSet(retrieved: Date): Evidence[] {
  const r = iso(retrieved);
  return [
    {
      evidence_id: "ev-patent-1",
      source_type: "patent",
      source_name: "kipris",
      source_identifier: "KR 10-2021-0000001 (예시)",
      title: "이미지 특징 벡터를 이용한 분실물 매칭 방법 및 시스템",
      url: "https://example.com/patent/kr-10-2021-0000001",
      published_at: "2022-03-15",
      snippet:
        "분실 신고 이미지와 습득물 이미지에서 특징 벡터를 추출하고, 코사인 유사도가 임계값 이상인 경우 신고자에게 알림을 전송한다.",
      supporting_span: "특징 벡터를 추출하고, 코사인 유사도가 임계값 이상인 경우 신고자에게 알림을 전송",
      retrieved_at: r,
      access_status: "ok",
      relevance: 0.91,
      overlapping_axes: ["mechanism", "technology"],
      differing_axes: ["users", "claims"],
      verification_status: "verified",
      verification_failures: [],
    },
    {
      evidence_id: "ev-patent-2",
      source_type: "patent",
      source_name: "kipris",
      source_identifier: "KR 10-2019-0000002 (예시)",
      title: "위치 정보 기반 유실물 관리 서버",
      url: "https://example.com/patent/kr-10-2019-0000002",
      published_at: "2020-11-02",
      snippet: "습득 장소의 좌표를 기록하고 분실 예상 경로와의 거리를 산출하여 후보 목록의 우선순위를 조정한다.",
      supporting_span: "분실 예상 경로와의 거리를 산출하여 후보 목록의 우선순위를 조정",
      retrieved_at: r,
      access_status: "ok",
      relevance: 0.74,
      overlapping_axes: ["mechanism"],
      differing_axes: ["technology", "users"],
      verification_status: "verified",
      verification_failures: [],
    },
    {
      evidence_id: "ev-paper-1",
      source_type: "paper",
      source_name: "openalex",
      source_identifier: "doi:10.0000/example.2023.001",
      title: "Multimodal Retrieval for Lost-and-Found Item Matching",
      url: "https://example.com/paper/lost-found-multimodal",
      published_at: "2023",
      snippet:
        "We combine CLIP image embeddings with short text descriptions and show a 23% improvement in top-5 matching accuracy over text-only baselines.",
      supporting_span: "combine CLIP image embeddings with short text descriptions",
      retrieved_at: r,
      access_status: "ok",
      relevance: 0.88,
      overlapping_axes: ["technology", "mechanism"],
      differing_axes: ["users"],
      verification_status: "verified",
      verification_failures: [],
    },
    {
      evidence_id: "ev-paper-2",
      source_type: "paper",
      source_name: "openalex",
      source_identifier: "doi:10.0000/example.2021.042",
      title: "캠퍼스 커뮤니티 기반 분실물 회수율 분석",
      url: "https://example.com/paper/campus-lost-items",
      published_at: "2021-06",
      snippet: "게시판형 분실물 센터의 평균 회수 소요 시간은 5.2일로 나타났다.",
      supporting_span: "평균 회수 소요 시간은 3.1일",
      retrieved_at: r,
      access_status: "ok",
      relevance: 0.52,
      overlapping_axes: ["problem", "users"],
      differing_axes: ["mechanism"],
      verification_status: "failed",
      verification_failures: ["인용 구간이 원문 스니펫에 존재하지 않음 (3.1일 ≠ 5.2일)"],
    },
    {
      evidence_id: "ev-market-1",
      source_type: "market",
      source_name: "google_search",
      source_identifier: "example.com/lost112",
      title: "유실물 통합 포털 (예시)",
      url: "https://example.com/market/lost-portal",
      published_at: null,
      snippet: "경찰서·지하철 등에서 접수된 습득물을 검색할 수 있습니다. 물품 분류와 습득 일자로 조회합니다.",
      supporting_span: "물품 분류와 습득 일자로 조회",
      retrieved_at: r,
      access_status: "ok",
      relevance: 0.63,
      overlapping_axes: ["problem"],
      differing_axes: ["mechanism", "technology", "users"],
      verification_status: "verified",
      verification_failures: [],
    },
    {
      evidence_id: "ev-market-2",
      source_type: "market",
      source_name: "google_search",
      source_identifier: "example.com/findit-app",
      title: "FindIt – AI 분실물 찾기 앱 (예시)",
      url: "https://example.com/market/findit",
      published_at: "2025-02-10",
      snippet: "사진 한 장으로 주변 습득물과 자동 매칭. 대학·기업 캠퍼스용 B2B 요금제 제공.",
      supporting_span: "사진 한 장으로 주변 습득물과 자동 매칭. 대학·기업 캠퍼스용 B2B 요금제",
      retrieved_at: r,
      access_status: "unreachable",
      relevance: 0.86,
      overlapping_axes: ["problem", "mechanism", "users"],
      differing_axes: ["claims"],
      verification_status: "unavailable",
      verification_failures: ["원문 페이지 접근 실패(HTTP 503) — 검색 스니펫만 확인"],
    },
    {
      evidence_id: "ev-contest-1",
      source_type: "contest",
      source_name: "contest_archive",
      source_identifier: "2024 대학생 SW 공모전 우수상 (예시)",
      title: "찾아줘 캠퍼스: 딥러닝 기반 교내 분실물 알림",
      url: "https://example.com/contest/2024-sw-award",
      published_at: "2024-12-05",
      snippet: "교내 분실물 게시판을 크롤링해 이미지 분류 모델로 카테고리를 자동 지정하고 푸시 알림을 발송.",
      supporting_span: "이미지 분류 모델로 카테고리를 자동 지정하고 푸시 알림을 발송",
      retrieved_at: r,
      access_status: "ok",
      relevance: 0.79,
      overlapping_axes: ["problem", "users", "technology"],
      differing_axes: ["mechanism"],
      verification_status: "verified",
      verification_failures: [],
    },
  ];
}

const JUDGMENTS_V1: Judgment[] = [
  {
    axis: "특허·논문 유사성",
    label: "confirmed",
    score: null,
    evidence_ids: ["ev-patent-1", "ev-paper-1"],
    counterevidence_ids: ["ev-patent-2"],
    rationale:
      "이미지 임베딩 유사도 기반 매칭이라는 핵심 메커니즘이 공개 특허(2022)와 논문(2023)에서 확인됩니다. 건물 단위 거리 가중치는 유사 특허가 있으나 좌표 기반이라는 차이가 있습니다.",
    evaluator_labels: { "evaluator-a": "confirmed", "evaluator-b": "confirmed" },
  },
  {
    axis: "시장 중복성",
    label: "conflicting",
    score: null,
    evidence_ids: ["ev-market-2"],
    counterevidence_ids: ["ev-market-1"],
    rationale:
      "캠퍼스용 AI 매칭 앱이 존재한다는 검색 스니펫이 있으나 원문 접근이 실패해 기능 범위를 확정하지 못했습니다. 평가자 간 판단이 갈립니다.",
    evaluator_labels: { "evaluator-a": "confirmed", "evaluator-b": "possible" },
  },
  {
    axis: "공모전 중복성",
    label: "possible",
    score: null,
    evidence_ids: ["ev-contest-1"],
    counterevidence_ids: [],
    rationale:
      "2024년 수상작이 같은 문제·사용자를 다루지만, 분류 후 알림 방식이며 분실-습득 간 직접 매칭은 확인되지 않았습니다.",
    evaluator_labels: { "evaluator-a": "possible", "evaluator-b": "possible" },
  },
  {
    axis: "공고 적합도",
    label: "confirmed",
    score: null,
    evidence_ids: [],
    counterevidence_ids: [],
    rationale: "공고의 'AI 기술을 활용한 캠퍼스 문제 해결' 주제와 제출 조건(시연 영상, 기획서 10쪽 이내)에 부합합니다.",
    evaluator_labels: { "evaluator-a": "confirmed", "evaluator-b": "confirmed" },
  },
  {
    axis: "실현가능성",
    label: "insufficient_evidence",
    score: null,
    evidence_ids: [],
    counterevidence_ids: [],
    rationale: "팀 구성과 기간은 제시되었으나 학생증 인증 연동 방식과 초기 데이터 확보 계획이 없어 판단 근거가 부족합니다.",
    evaluator_labels: { "evaluator-a": "insufficient_evidence", "evaluator-b": "possible" },
  },
  {
    axis: "수요 근거",
    label: "search_incomplete",
    score: null,
    evidence_ids: ["ev-paper-2"],
    counterevidence_ids: [],
    rationale: "통계 검색 소스가 호출 제한으로 실패했고, 확보된 논문 인용은 근거 검증에 실패했습니다.",
    evaluator_labels: { "evaluator-a": "search_incomplete", "evaluator-b": "search_incomplete" },
  },
];

const RUBRIC_V1: CriterionEvaluation[] = [
  {
    criterion: "창의성 및 차별성",
    weight: 30,
    score: 16,
    label: "possible",
    deductions: ["핵심 매칭 메커니즘이 공개 특허·논문과 겹침", "기존 수상작과 문제 정의가 동일"],
    missing_evidence: ["기존 캠퍼스 앱 대비 기능 비교표"],
    quoted_text: "기존 서비스와 구별되는 독창적인 아이디어인가 (30점)",
    evaluator_scores: { "evaluator-a": 15, "evaluator-b": 17 },
  },
  {
    criterion: "기술 구현 가능성",
    weight: 25,
    score: 17,
    label: "possible",
    deductions: ["학생증 인증 연동 방식 미기재"],
    missing_evidence: ["프로토타입 또는 모델 성능 측정 결과"],
    quoted_text: "제시된 기간 내 구현이 가능한 구체적 계획을 갖추었는가 (25점)",
    evaluator_scores: { "evaluator-a": 18, "evaluator-b": 16 },
  },
  {
    criterion: "사회적 파급효과",
    weight: 25,
    score: 14,
    label: "insufficient_evidence",
    deductions: [],
    missing_evidence: ["교내 분실물 발생 건수·회수율 통계", "사용자 인터뷰 결과"],
    quoted_text: "캠퍼스 구성원에게 실질적인 도움이 되는가 (25점)",
    evaluator_scores: { "evaluator-a": 13, "evaluator-b": 15 },
  },
  {
    criterion: "발표 및 완성도",
    weight: 20,
    score: null,
    label: "insufficient_evidence",
    deductions: [],
    missing_evidence: ["시연 영상 또는 발표 자료가 입력에 포함되지 않음"],
    quoted_text: "기획서와 시연의 완성도 (20점)",
    evaluator_scores: { "evaluator-a": null, "evaluator-b": null },
  },
];

function completedAssessment(opts: {
  id: string;
  group: string;
  version: number;
  parent: string | null;
  created: Date;
  title?: string;
}): Assessment {
  const { id, group, version, parent, created } = opts;
  return {
    assessment_id: id,
    tenant_id: TENANT,
    idea_group_id: group,
    version,
    parent_assessment_id: parent,
    status: "completed",
    created_at: iso(created),
    updated_at: iso(new Date(created.getTime() + 190000)),
    request: baseRequest(opts.title, parent),
    stages: stagesDone(created),
    idea_spec: {
      problem: "교내 분실물 회수에 오랜 시간이 걸리고 게시판을 일일이 확인해야 함",
      mechanism: "분실 신고와 습득물 게시글의 이미지·텍스트 임베딩 유사도 계산 후 건물 단위 거리 가중치로 후보 정렬",
      technology: ["이미지 임베딩(CLIP 계열)", "텍스트 임베딩", "벡터 검색", "푸시 알림"],
      users: ["대학 재학생", "교직원", "학생지원팀 분실물 담당자"],
      claims: ["게시판형 대비 매칭 시간 단축", "학생증 인증 기반 교내 전용", "건물 단위 위치 가중치"],
      missing_or_ambiguous: [
        "매칭 시간 단축 목표치(정량)가 제시되지 않음",
        "습득물 등록 주체(학생 vs 담당 부서)가 모호함",
        "개인정보(학생증) 처리 방식 미기재",
      ],
    },
    rubric_spec: {
      source_id: "https://example.com/contests/2026-campus-ai",
      contest_title: "2026 캠퍼스 AI 아이디어 경진대회 (예시)",
      has_official_weights: true,
      criteria: RUBRIC_V1.map((c) => ({ name: c.criterion, weight: c.weight, quoted_text: c.quoted_text })),
      submission_requirements: ["기획서 10쪽 이내(PDF)", "3분 이내 시연 영상"],
      eligibility: ["국내 대학 재학생 2~5인 팀"],
    },
    query_plan: {
      ko_terms: ["분실물 매칭", "유실물 이미지 검색", "습득물 알림"],
      en_terms: ["lost and found matching", "image retrieval lost items"],
      broader_terms: ["물품 재식별", "멀티모달 검색"],
      ipc_cpc_candidates: ["G06F 16/583", "G06Q 50/26"],
      queries: {
        patent: ["분실물 AND 이미지 AND 유사도", "유실물 AND 위치 AND 우선순위"],
        paper: ["lost and found multimodal retrieval"],
        market: ["AI 분실물 찾기 앱 캠퍼스"],
        contest: ["분실물 공모전 수상작"],
      },
    },
    coverage: [
      {
        source_name: "kipris",
        source_type: "patent",
        status: "ok",
        queries: ["분실물 AND 이미지 AND 유사도", "유실물 AND 위치 AND 우선순위"],
        result_count: 38,
        searched_at: iso(new Date(created.getTime() + 70000)),
        error: null,
      },
      {
        source_name: "openalex",
        source_type: "paper",
        status: "ok",
        queries: ["lost and found multimodal retrieval"],
        result_count: 21,
        searched_at: iso(new Date(created.getTime() + 71000)),
        error: null,
      },
      {
        source_name: "google_search",
        source_type: "market",
        status: "ok",
        queries: ["AI 분실물 찾기 앱 캠퍼스"],
        result_count: 10,
        searched_at: iso(new Date(created.getTime() + 72000)),
        error: null,
      },
      {
        source_name: "kosis",
        source_type: "market",
        status: "rate_limited",
        queries: ["대학 분실물 발생 통계"],
        result_count: 0,
        searched_at: iso(new Date(created.getTime() + 72500)),
        error: "429 Too Many Requests — 재시도 2회 후 중단",
      },
      {
        source_name: "contest_archive",
        source_type: "contest",
        status: "ok",
        queries: ["분실물 공모전 수상작"],
        result_count: 4,
        searched_at: iso(new Date(created.getTime() + 73000)),
        error: null,
      },
    ],
    evidence: evidenceSet(new Date(created.getTime() + 80000)),
    judgments: clone(JUDGMENTS_V1),
    rubric_evaluation: clone(RUBRIC_V1),
    improvements: [
      {
        priority: 1,
        target: "창의성 및 차별성",
        gap: "공개 특허(KR 10-2021-0000001)와 겹치는 매칭 메커니즘 외에, 주장한 차별점을 뒷받침하는 비교 자료가 없음",
        verification: "기존 특허·앱과 기능 단위 비교표를 작성해 겹치지 않는 구성을 명시했는지 확인",
      },
      {
        priority: 2,
        target: "수요 근거",
        gap: "교내 분실물 발생 건수와 회수 소요 시간에 대한 검증된 통계가 없음",
        verification: "학생지원팀 공개 자료 또는 설문 결과의 출처·조사 시점을 확보했는지 확인",
      },
      {
        priority: 3,
        target: "실현가능성",
        gap: "학생증 인증 연동과 초기 습득물 데이터 확보 계획이 기재되지 않음",
        verification: "학교 인증 API 사용 가능 여부와 데이터 제공 협조 여부를 확인",
      },
      {
        priority: 4,
        target: "발표 및 완성도",
        gap: "제출 필수물인 시연 영상이 입력에 없어 평가할 수 없음",
        verification: "공고의 제출 조건(3분 이내 영상)을 충족하는 자료가 준비되었는지 확인",
      },
    ],
    disagreement: {
      label_conflicts: 2,
      score_range: 2,
      median_absolute_deviation: 1,
      evidence_overlap: 0.71,
      rounds: 1,
    },
    uncertainty_notes: [
      "통계 소스(kosis)가 호출 제한으로 실패해 수요 근거 검색이 불완전합니다.",
      "시장 사례 1건은 원문 접근 실패로 검색 스니펫만 확인되었습니다.",
      "검색 결과가 없다는 것은 신규성을 의미하지 않습니다.",
    ],
    audit: [
      { at: iso(created), stage: "validate", event: "input_accepted", detail: "" },
      { at: iso(new Date(created.getTime() + 90000)), stage: "verify", event: "evidence_failed", detail: "ev-paper-2" },
    ],
    error: null,
    models_used: { structure: "gemini-flash (예시)", evaluate: "gemini-pro (예시)" },
  };
}

function makeV2(v1: Assessment): Assessment {
  const a = completedAssessment({
    id: "mock-a2",
    group: v1.idea_group_id,
    version: 2,
    parent: v1.assessment_id,
    created: daysAgo(1, 3),
  });
  a.request.idea.description =
    IDEA_DESC + " 교내 학생지원팀 분실물 대장(2025년 1,240건)을 근거로 수요를 제시하고, 기존 특허와의 기능 비교표를 첨부했습니다.";
  a.judgments = a.judgments.map((j) => {
    if (j.axis === "수요 근거")
      return {
        ...j,
        label: "possible",
        rationale: "학생지원팀 분실물 대장 통계가 추가되었으나 외부 공개 자료로는 아직 교차 확인되지 않았습니다.",
        evaluator_labels: { "evaluator-a": "possible", "evaluator-b": "possible" },
      };
    if (j.axis === "실현가능성")
      return {
        ...j,
        label: "possible",
        evaluator_labels: { "evaluator-a": "possible", "evaluator-b": "possible" },
      };
    return j;
  });
  a.rubric_evaluation = a.rubric_evaluation.map((c) => {
    if (c.criterion === "사회적 파급효과") return { ...c, score: 19, label: "possible", missing_evidence: ["사용자 인터뷰 결과"] };
    if (c.criterion === "창의성 및 차별성") return { ...c, score: 18 };
    return c;
  });
  a.improvements = a.improvements.filter((i) => i.target !== "수요 근거").map((i, idx) => ({ ...i, priority: idx + 1 }));
  a.disagreement = { ...a.disagreement, label_conflicts: 1 };
  return a;
}

function withheldAssessment(): Assessment {
  const a = completedAssessment({
    id: "mock-a3",
    group: "mock-g2",
    version: 1,
    parent: null,
    created: daysAgo(4),
    title: "전동킥보드 헬멧 착용 자동 인증 거치대",
  });
  a.status = "withheld";
  a.request.idea.description =
    "공유 전동킥보드 거치대에 카메라와 압력 센서를 달아 헬멧 착용 여부를 확인한 뒤에만 잠금을 해제하는 장치입니다. 착용 이력은 할인 포인트로 보상합니다.";
  a.request.contest = { url: null, file: null };
  a.rubric_spec = null;
  a.rubric_evaluation = [];
  a.idea_spec = {
    problem: "공유 킥보드 이용자의 헬멧 미착용",
    mechanism: "거치대 카메라·압력 센서로 착용 확인 후 잠금 해제",
    technology: ["컴퓨터 비전", "압력 센서", "IoT 잠금장치"],
    users: ["공유 킥보드 이용자", "운영사"],
    claims: ["착용 확인 전 잠금 해제 불가", "착용 이력 보상"],
    missing_or_ambiguous: ["야간·우천 시 인식 방식", "개인 영상 처리·보관 정책"],
  };
  a.judgments = [
    {
      axis: "특허·논문 유사성",
      label: "conflicting",
      score: null,
      evidence_ids: ["ev-patent-1"],
      counterevidence_ids: ["ev-patent-2"],
      rationale: "헬멧 인식 후 잠금 해제 특허의 청구 범위 해석이 평가자 간에 갈리며, 2회 재검색 후에도 해소되지 않았습니다.",
      evaluator_labels: { "evaluator-a": "confirmed", "evaluator-b": "insufficient_evidence" },
    },
    {
      axis: "시장 중복성",
      label: "conflicting",
      score: null,
      evidence_ids: ["ev-market-2"],
      counterevidence_ids: [],
      rationale: "해외 운영사의 셀카 인증 방식이 동일 문제 해결로 볼 수 있는지 판단이 갈립니다.",
      evaluator_labels: { "evaluator-a": "possible", "evaluator-b": "confirmed" },
    },
  ];
  a.improvements = [
    {
      priority: 1,
      target: "특허·논문 유사성",
      gap: "상충하는 두 특허 문헌의 청구항 대비 구성 비교가 없음",
      verification: "각 문헌의 독립 청구항 구성요소와 아이디어 구성요소를 1:1로 대응시켰는지 확인",
    },
  ];
  a.disagreement = { label_conflicts: 2, score_range: null, median_absolute_deviation: null, evidence_overlap: 0.33, rounds: 2 };
  a.uncertainty_notes = ["두 차례 재검색·재평가 후에도 특허·시장 판단이 충돌해 판단을 유보했습니다."];
  return a;
}

function failedAssessment(): Assessment {
  const a = completedAssessment({
    id: "mock-a4",
    group: "mock-g3",
    version: 1,
    parent: null,
    created: daysAgo(6),
    title: "HWP 요강 파싱 테스트",
  });
  a.status = "failed";
  a.error = "공모전 요강 파일(HWP)이 암호화되어 있어 파싱하지 못했습니다. 비암호화 파일이나 PDF로 다시 업로드해 주세요.";
  a.stages = a.stages.map((s, i) =>
    i === 0 ? s : i === 1 ? { ...s, status: "failed" } : { ...s, status: "pending", started_at: null, finished_at: null },
  );
  a.idea_spec = null;
  a.rubric_spec = null;
  a.coverage = [];
  a.evidence = [];
  a.judgments = [];
  a.rubric_evaluation = [];
  a.improvements = [];
  a.uncertainty_notes = [];
  return a;
}

// ---------- 인메모리 저장소 ----------

interface Pending {
  startedAt: number;
  template: Assessment;
}

const store = new Map<string, Assessment>();
const pending = new Map<string, Pending>();

(function seed() {
  const v1 = completedAssessment({ id: "mock-a1", group: "mock-g1", version: 1, parent: null, created: daysAgo(3) });
  store.set(v1.assessment_id, v1);
  const v2 = makeV2(v1);
  store.set(v2.assessment_id, v2);
  const w = withheldAssessment();
  store.set(w.assessment_id, w);
  const f = failedAssessment();
  store.set(f.assessment_id, f);
})();

function advance(a: Assessment): Assessment {
  const p = pending.get(a.assessment_id);
  if (!p) return a;
  const elapsed = Date.now() - p.startedAt;
  const idx = Math.floor(elapsed / STAGE_MS);
  if (idx >= STAGES.length) {
    pending.delete(a.assessment_id);
    const done = { ...p.template, updated_at: iso(new Date()) };
    store.set(a.assessment_id, done);
    return done;
  }
  const next: Assessment = {
    ...a,
    status: idx === 0 && elapsed < 600 ? "queued" : "running",
    updated_at: iso(new Date()),
    stages: a.stages.map((s, i) => ({
      ...s,
      status: i < idx ? "done" : i === idx ? "running" : "pending",
      started_at: i <= idx ? iso(new Date(p.startedAt + i * STAGE_MS)) : null,
      finished_at: i < idx ? iso(new Date(p.startedAt + (i + 1) * STAGE_MS)) : null,
    })),
    // 검색 단계(4) 이후부터 커버리지를 점진적으로 노출한다.
    coverage: idx >= 3 ? p.template.coverage.slice(0, Math.min(p.template.coverage.length, idx - 2)) : [],
    idea_spec: idx >= 2 ? p.template.idea_spec : null,
  };
  store.set(a.assessment_id, next);
  return next;
}

function summary(a: Assessment): AssessmentSummary {
  return {
    assessment_id: a.assessment_id,
    idea_group_id: a.idea_group_id,
    version: a.version,
    title: a.request.idea.title,
    status: a.status,
    created_at: a.created_at,
    updated_at: a.updated_at,
  };
}

function notFound(): never {
  throw new ApiError(404, "요청한 검증을 찾을 수 없습니다.");
}

export async function getHealth(): Promise<HealthResponse> {
  await delay(50);
  return { status: "ok", mode: "mock" };
}

export async function listAssessments(): Promise<AssessmentSummary[]> {
  await delay();
  return [...store.values()]
    .map(advance)
    .map(summary)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getAssessment(id: string): Promise<Assessment> {
  await delay();
  const a = store.get(id);
  if (!a) notFound();
  return clone(advance(a));
}

export async function createAssessment(body: AssessmentCreate): Promise<Assessment> {
  await delay(400);
  const id = `mock-${Math.random().toString(36).slice(2, 10)}`;
  const parent = body.parent_assessment_id ? store.get(body.parent_assessment_id) : undefined;
  const groupVersions = parent
    ? [...store.values()].filter((x) => x.idea_group_id === parent.idea_group_id).map((x) => x.version)
    : [];
  const version = parent ? Math.max(...groupVersions) + 1 : 1;
  const group = parent ? parent.idea_group_id : `mock-g-${id}`;
  const now = new Date();

  const template = completedAssessment({
    id,
    group,
    version,
    parent: parent?.assessment_id ?? null,
    created: now,
    title: body.idea.title,
  });
  template.request = {
    idea: body.idea,
    contest: body.contest ?? { url: null, file: null },
    analysis_scope: body.analysis_scope ?? ["patent", "paper", "market", "contest_archive"],
    parent_assessment_id: body.parent_assessment_id ?? null,
  };

  const initial: Assessment = {
    ...template,
    status: "queued",
    stages: STAGES.map(([key, label]) => ({ key, label, status: "pending", started_at: null, finished_at: null })),
    idea_spec: null,
    rubric_spec: null,
    query_plan: null,
    coverage: [],
    evidence: [],
    judgments: [],
    rubric_evaluation: [],
    improvements: [],
    uncertainty_notes: [],
    audit: [],
  };
  store.set(id, initial);
  pending.set(id, { startedAt: Date.now(), template });
  return clone(initial);
}

export async function deleteAssessment(id: string): Promise<void> {
  await delay();
  if (!store.delete(id)) notFound();
  pending.delete(id);
}

export async function listVersions(id: string): Promise<AssessmentSummary[]> {
  await delay();
  const a = store.get(id);
  if (!a) notFound();
  return [...store.values()]
    .filter((x) => x.idea_group_id === a.idea_group_id)
    .map(advance)
    .map(summary)
    .sort((x, y) => x.version - y.version);
}

export async function signUpload(body: UploadSignRequest): Promise<UploadSignResponse> {
  await delay(300);
  const name = `${TENANT}/${body.purpose}/${Date.now()}-${body.filename}`;
  return {
    upload_url: `mock://upload/${encodeURIComponent(name)}`,
    method: "PUT",
    headers: { "Content-Type": body.content_type },
    object_uri: `local://${name}`,
  };
}

export async function getReportMarkdown(id: string): Promise<string> {
  await delay();
  const a = store.get(id);
  if (!a) notFound();
  return renderReportMarkdown(a);
}

/**
 * 체험 모드 리포트. services/api/brainpartner/report.py 의 render_markdown 과 같은 구성·같은 한글 용어를 쓴다.
 * 화면에는 한글 라벨을 보여 주면서 리포트에만 내부 영문 값을 내보내지 않도록, 라벨은 모두 lib/labels.ts 를 거친다.
 */
function renderReportMarkdown(a: Assessment): string {
  const esc = (t: string | null | undefined) => (t ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const dt = (iso: string) => new Date(iso).toLocaleString("ko-KR");
  const L: string[] = [];
  const idea = a.request.idea;

  L.push(`# 브레인파트너 검증 리포트 — ${idea.title}`, "");
  L.push(
    `- 검증 ID: \`${a.assessment_id}\` (버전 ${a.version})`,
    `- 상태: **${STATUS_LABEL[a.status]}**`,
    `- 생성: ${dt(a.created_at)} / 갱신: ${dt(a.updated_at)}`,
    "",
    "> 이 리포트는 로그인 없이 둘러보는 **체험 모드**에서 만들어졌습니다. 문헌·링크와 분석 결과는 예시 데이터입니다.",
    "> 실제 검증에서도 이 리포트는 아이디어 단계의 유사 사례 탐색과 중복 위험 스크리닝 결과이며, 특허의 신규성·진보성·침해 여부에 관한 법률 의견이나 실제 공모전 결과를 보장하지 않습니다.",
    "",
  );

  const s = a.idea_spec;
  L.push("## 1. 아이디어 구조표", "");
  if (s) {
    L.push(
      "| 축 | 내용 |",
      "|---|---|",
      `| 해결하려는 문제 | ${esc(s.problem)} |`,
      `| 해결 방식과 핵심 메커니즘 | ${esc(s.mechanism)} |`,
      `| 기술 요소 | ${esc(s.technology.join(", "))} |`,
      `| 대상 사용자 | ${esc(s.users.join(", "))} |`,
      `| 주장하는 차별점 | ${esc(s.claims.join("; "))} |`,
      "",
    );
    if (s.user_evidence?.length) {
      L.push("**사용자 제공 근거** (외부에서 검증되지 않음)", "", ...s.user_evidence.map((u) => `- ${u}`), "");
    }
    if (s.missing_or_ambiguous.length) {
      L.push("**모호하거나 빠진 정보**", "", ...s.missing_or_ambiguous.map((m) => `- ${m}`), "");
    }
  } else {
    L.push("구조화 결과가 아직 없습니다.", "");
  }

  const evIndex = new Map(a.evidence.map((e, i) => [e.evidence_id, i + 1]));
  L.push("## 2. 출처별 판단", "");
  L.push(
    "특허·시장·수상작 판단을 하나의 점수로 합치지 않고 축마다 따로 제시합니다.",
    "",
    "| 판단 축 | 상태 | 근거 | 평가자 판단 |",
    "|---|---|---|---|",
  );
  for (const j of a.judgments) {
    const refs = j.evidence_ids.map((i) => evIndex.get(i)).filter(Boolean).map((n) => `[${n}]`).join(", ") || "-";
    const evals =
      Object.entries(j.evaluator_labels)
        .map(([k, v]) => `${k}:${judgmentLabelText(v)}`)
        .join(", ") || "-";
    L.push(`| ${axisText(j.axis)} | ${JUDGMENT_LABEL[j.label]} | ${refs} | ${evals} |`);
  }
  L.push("");
  for (const j of a.judgments) {
    L.push(`**${axisText(j.axis)}** — ${JUDGMENT_LABEL[j.label]} (${JUDGMENT_DESCRIPTION[j.label]})`, "", j.rationale, "");
    const counter = j.counterevidence_ids.map((i) => evIndex.get(i)).filter(Boolean).map((n) => `[${n}]`);
    if (counter.length) L.push(`- 반대 근거: ${counter.join(", ")}`, "");
  }

  L.push("## 3. 유사 사례", "");
  if (a.evidence.length === 0) {
    L.push("관련성이 기준 이상인 유사 사례를 찾지 못했습니다. 이는 신규성을 의미하지 않습니다.", "");
  }
  a.evidence.forEach((e, i) => {
    L.push(
      `**[${i + 1}] ${e.title || e.source_identifier}** (${SOURCE_TYPE_LONG_LABEL[e.source_type]} · ${VERIFICATION_LABEL[e.verification_status]})`,
      `- 식별자: \`${e.source_identifier}\` / 공개일: ${e.published_at ?? "미상"} / 수집: ${dt(e.retrieved_at)}`,
      `- 원문: ${e.url}`,
      `- 겹치는 축: ${e.overlapping_axes.map(axisText).join(", ") || "-"} / 다른 축: ${e.differing_axes.map(axisText).join(", ") || "-"}`,
    );
    if (e.classification_note) L.push(`- 유형 분류: ${e.classification_note} (수집 채널 ${e.source_name})`);
    if (e.supporting_span) L.push(`- 인용: “${e.supporting_span}”`);
    if (e.verification_failures.length) L.push(`- 검증 메모: ${e.verification_failures.join("; ")}`);
    L.push("");
  });

  if (a.rubric_evaluation.length) {
    const weighted = !!a.rubric_spec?.has_official_weights;
    L.push("## 4. 공모전 모의 평가", "");
    if (a.rubric_spec?.contest_title) L.push(`- 대상 공고: ${a.rubric_spec.contest_title}`, "");
    L.push(weighted ? `${SCORE_POLICY_TEXT} 실제 심사 결과를 보장하지 않으며, 수상 가능성은 예측하지 않습니다.` : "공식 배점이 확인되지 않아 점수 없이 체크리스트로만 제시합니다.", "");
    const withheld = a.rubric_evaluation.filter((r) => r.score === null).length;
    if (withheld > 0) L.push(`근거 부족으로 채점을 보류한 항목이 ${withheld}개 있어 합계를 표시하지 않습니다.`, "");
    L.push("| 심사항목 | 배점 | 점수 | 근거 충실도 |", "|---|---|---|---|");
    for (const r of a.rubric_evaluation) {
      L.push(
        `| ${esc(r.criterion)} | ${r.weight ?? "-"} | ${r.score ?? "채점 보류"} | ${RUBRIC_LABEL[r.label]} |`,
      );
    }
    L.push("");
    const judges = new Map((a.judge_panel ?? []).map((j) => [j.judge_id, j]));
    for (const r of a.rubric_evaluation) {
      L.push(`**${r.criterion}**`);
      if (r.quoted_text) L.push(`> ${r.quoted_text}`);
      for (const rv of r.reviews ?? []) {
        const j = judges.get(rv.judge_id);
        const sc = rv.score !== null && r.weight ? `${rv.score}/${r.weight}` : RUBRIC_LABEL[rv.label];
        L.push(`- ${j?.name ?? rv.judge_id}${j?.expertise ? ` (${j.expertise})` : ""} — ${sc}: ${rv.rationale}`);
      }
      L.push(...r.deductions.map((d) => `- 감점 근거: ${d}`), ...r.missing_evidence.map((m) => `- 부족한 증거: ${m}`), "");
    }
    if (a.rubric_spec?.submission_requirements.length) {
      L.push("제출 요건: " + a.rubric_spec.submission_requirements.join("; "), "");
    }
  }

  L.push("## 5. 보완 우선순위", "");
  L.push("새 해결책이나 대체 아이디어를 제안하지 않고, 판단 근거에서 비어 있는 부분만 짚습니다.", "");
  if (a.improvements.length === 0) L.push("보완이 필요한 항목이 없습니다.", "");
  for (const it of a.improvements) {
    L.push(`${it.priority}. **${it.target}** — ${it.gap} (확인 방법: ${it.verification})`);
  }
  L.push("");

  L.push("## 6. 불확실성과 검색 범위", "");
  L.push("| 소스 | 유형 | 상태 | 결과 수 | 검색 일시 | 질의 |", "|---|---|---|---|---|---|");
  for (const c of a.coverage) {
    const st = `${COVERAGE_STATUS_LABEL[c.status]}${c.error ? ` — ${esc(c.error)}` : ""}`;
    L.push(
      `| ${esc(c.source_name)} | ${SOURCE_TYPE_LONG_LABEL[c.source_type]} | ${st} | ${c.result_count} | ${dt(c.searched_at)} | ${esc(c.queries.join(" / "))} |`,
    );
  }
  const d = a.disagreement;
  L.push(
    "",
    `- 평가자 충돌 수: ${d.label_conflicts} / 재평가 라운드: ${d.rounds} / 근거 겹침률: ${d.evidence_overlap === null ? "-" : d.evidence_overlap.toFixed(2)}`,
    "",
    ...a.uncertainty_notes.map((n) => `- ${n}`),
  );

  return L.join("\n") + "\n";
}

// ---------- 요소별 겹침 (sandbox.py와 같은 계산, 임베딩은 문자 bi-gram 해시) ----------

const SANDBOX_AXES: IdeaAxisKey[] = ["problem", "users", "mechanism", "technology", "claims"];

function bigramVec(text: string): number[] {
  const v = new Array<number>(256).fill(0);
  const t = text.toLowerCase().replace(/\s+/g, "");
  for (let i = 0; i < t.length - 1; i++) {
    let h = 0;
    for (const ch of t.slice(i, i + 2)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    v[h % 256] += 1;
  }
  return v;
}

function cos(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function shares(w: Record<string, number>, ids: string[]) {
  const total = ids.reduce((acc, i) => acc + w[i], 0);
  if (total <= 0) return [];
  return ids
    .filter((i) => w[i] > 0)
    .map((i) => ({ block_id: i, share: Math.round((w[i] / total) * 1000) / 1000 }))
    .sort((x, y) => y.share - x.share);
}

function sandbox(id: string, body: SandboxRequest): SandboxResult {
  const a = store.get(id);
  if (!a) notFound();
  if (!a.idea_spec || (a.status !== "completed" && a.status !== "withheld")) {
    throw new ApiError(409, "검증이 끝난 뒤에 볼 수 있습니다.");
  }
  const spec = a.idea_spec;
  const states = new Map(body.blocks.map((b) => [b.id, b]));
  const blocks: SandboxBlock[] = [];
  for (const axis of SANDBOX_AXES) {
    const value = spec[axis];
    const list = Array.isArray(value) ? value : [value];
    list.forEach((raw, i) => {
      const text = (raw ?? "").trim();
      if (!text) return;
      const bid = `${axis}:${i}`;
      const st = states.get(bid);
      const edited = st?.text?.trim() && st.text.trim() !== text ? st.text.trim() : null;
      blocks.push({ id: bid, axis, original_text: text, text: edited ?? text, enabled: st?.enabled ?? true, edited: !!edited });
    });
  }
  const baseVec = Object.fromEntries(blocks.map((b) => [b.id, bigramVec(b.original_text)]));
  const curVec = Object.fromEntries(blocks.map((b) => [b.id, b.edited ? bigramVec(b.text) : baseVec[b.id]]));
  const allIds = blocks.map((b) => b.id);
  for (const st of body.blocks) {
    const text = st.text?.trim();
    if (!st.id.startsWith("user:") || !text) continue;
    blocks.push({ id: st.id, axis: st.axis ?? "technology", original_text: "", text, enabled: st.enabled, edited: false, added: true });
    curVec[st.id] = bigramVec(text);
  }
  for (const b of blocks) {
    const ax = states.get(b.id)?.axis;
    if (ax) b.axis = ax;
  }
  const curIds = blocks.map((b) => b.id);
  const enabledIds = blocks.filter((b) => b.enabled).map((b) => b.id);

  const evs = a.evidence.map((e) => ({ e, v: bigramVec(`${e.title} ${e.supporting_span || e.snippet}`) }));
  const sims0 = evs.map(({ v }) => Object.fromEntries(allIds.map((bid) => [bid, cos(baseVec[bid], v)])));
  const flat = sims0.flatMap((row) => Object.values(row)).sort((x, y) => x - y);
  const mid = flat.length ? (flat[(flat.length - 1) >> 1] + flat[flat.length >> 1]) / 2 : 0;

  const items: SandboxItem[] = evs.map(({ e, v }, k) => {
    const s0 = sims0[k];
    const tauE = Math.min(mid, Math.max(...Object.values(s0), 0) - 0.02);
    const w0 = Object.fromEntries(allIds.map((b) => [b, Math.max(0, s0[b] - tauE)]));
    const w = Object.fromEntries(
      curIds.map((b) => [b, Math.max(0, (curVec[b] === baseVec[b] ? s0[b] : cos(curVec[b], v)) - tauE)]),
    );
    const baseTotal = allIds.reduce((acc, b) => acc + w0[b], 0);
    const retention = baseTotal > 0 ? enabledIds.reduce((acc, b) => acc + w[b], 0) / baseTotal : 0;
    return {
      evidence_id: e.evidence_id,
      source_type: e.source_type,
      title: e.title || e.source_identifier,
      source_identifier: e.source_identifier,
      url: e.url,
      verification_status: e.verification_status,
      retention: Math.round(retention * 1000) / 1000,
      overlapping: retention >= 0.5,
      contributions: shares(w, enabledIds),
      baseline_contributions: shares(w0, allIds),
    };
  });
  items.sort((x, y) => Number(y.overlapping) - Number(x.overlapping) || y.retention - x.retention);
  const counts: SandboxResult["counts_by_type"] = {};
  for (const it of items) {
    const c = (counts[it.source_type] ??= [0, 0]);
    c[0] += Number(it.overlapping);
    c[1] += 1;
  }
  return {
    assessment_id: id,
    blocks,
    items,
    baseline_count: items.length,
    count: items.filter((i) => i.overlapping).length,
    counts_by_type: counts,
    retain_ratio: 0.5,
    embedded_texts: blocks.filter((b) => b.edited || b.added).length,
    prepared_at: a.updated_at,
    disclaimer:
      "이미 찾은 사례만 임베딩 유사도로 다시 비교한 추정치예요. 새로 검색하거나 근거를 다시 검증하지 않으므로, 바뀐 구성과 새로 겹치는 사례는 나오지 않아요.",
  };
}

export async function getBlockSandbox(id: string): Promise<SandboxResult> {
  await delay(300);
  return sandbox(id, { blocks: [] });
}

export async function runBlockSandbox(id: string, body: SandboxRequest): Promise<SandboxResult> {
  await delay(120);
  return sandbox(id, body);
}
