import { getAuthHeaders } from "../auth/headers";
import { env } from "../lib/env";
import { isMockApiActive } from "../lib/demoSession";
import { ApiError } from "./errors";
import type {
  ApiErrorBody,
  Assessment,
  AssessmentCreate,
  AssessmentSummary,
  HealthResponse,
  ListResponse,
  SandboxRequest,
  SandboxResult,
  UploadPurpose,
  UploadSignRequest,
  UploadSignResponse,
} from "./types";

// 공개 체험 세션이나 로컬 목 개발 환경에서만 목 API를 동적으로 불러온다.
const loadMock = () => import("./mock");

function detailToMessage(detail: unknown, status: number): string {
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail)) {
    // FastAPI 422: [{loc, msg, type}]
    const msgs = detail
      .map((d) => (d && typeof d === "object" && "msg" in d ? String(d.msg) : null))
      .filter(Boolean);
    if (msgs.length) return msgs.join("\n");
  }
  if (detail && typeof detail === "object") {
    const d = detail as Record<string, unknown>;
    if (typeof d.message === "string") return d.message;
    return JSON.stringify(detail);
  }
  if (status === 401) return "로그인이 필요합니다.";
  if (status === 403) return "접근 권한이 없습니다.";
  if (status === 404) return "요청한 항목을 찾을 수 없습니다.";
  if (status >= 500) return "서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.";
  return `요청에 실패했습니다. (HTTP ${status})`;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const auth = await getAuthHeaders();
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(auth)) headers.set(k, v);
  if (init.body && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  try {
    return await fetch(`${env.apiBaseUrl}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "서버에 연결할 수 없습니다. 네트워크 상태나 API 주소를 확인해 주세요.");
  }
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  let res = await send(path, init);

  // 이메일 인증을 막 마친 경우, 브라우저가 들고 있는 토큰에는 아직 인증 사실이 없다.
  // 토큰을 새로 받아 한 번만 다시 시도한다(사용자가 따로 누를 필요 없이 넘어가도록).
  if (res.status === 403) {
    const { refreshIdToken } = await import("../auth/firebase");
    if (await refreshIdToken()) res = await send(path, init);
  }

  if (!res.ok) {
    let detail: ApiErrorBody["detail"] | null = null;
    try {
      const body = (await res.json()) as ApiErrorBody;
      detail = body?.detail ?? null;
    } catch {
      // 본문이 JSON 이 아닐 수 있다.
    }
    throw new ApiError(res.status, detailToMessage(detail, res.status), detail);
  }
  return res;
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await request(path, init);
  return (await res.json()) as T;
}

export { ApiError };

// ---------- 엔드포인트 ----------

export async function getHealth(): Promise<HealthResponse> {
  if (isMockApiActive()) return (await loadMock()).getHealth();
  return json("/v1/health");
}

export async function listAssessments(): Promise<AssessmentSummary[]> {
  if (isMockApiActive()) return (await loadMock()).listAssessments();
  return json<ListResponse<AssessmentSummary>>("/v1/assessments").then((r) => r.items);
}

export async function getAssessment(id: string): Promise<Assessment> {
  if (isMockApiActive()) return (await loadMock()).getAssessment(id);
  return json(`/v1/assessments/${encodeURIComponent(id)}`);
}

export async function createAssessment(body: AssessmentCreate): Promise<Assessment> {
  if (isMockApiActive()) return (await loadMock()).createAssessment(body);
  return json("/v1/assessments", { method: "POST", body: JSON.stringify(body) });
}

export async function deleteAssessment(id: string): Promise<void> {
  if (isMockApiActive()) return (await loadMock()).deleteAssessment(id);
  await request(`/v1/assessments/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function listVersions(id: string): Promise<AssessmentSummary[]> {
  if (isMockApiActive()) return (await loadMock()).listVersions(id);
  return json<ListResponse<AssessmentSummary>>(
    `/v1/assessments/${encodeURIComponent(id)}/versions`,
  ).then((r) => r.items);
}

export async function getReportMarkdown(id: string): Promise<string> {
  if (isMockApiActive()) return (await loadMock()).getReportMarkdown(id);
  const res = await request(`/v1/assessments/${encodeURIComponent(id)}/report.md`);
  return res.text();
}

/** 요소별 겹침: 처음 구성 */
export async function getBlockSandbox(id: string): Promise<SandboxResult> {
  if (isMockApiActive()) return (await loadMock()).getBlockSandbox(id);
  return json(`/v1/assessments/${encodeURIComponent(id)}/block-sandbox`);
}

/** 요소별 겹침: 바꾼 구성으로 다시 계산 */
export async function runBlockSandbox(id: string, body: SandboxRequest): Promise<SandboxResult> {
  if (isMockApiActive()) return (await loadMock()).runBlockSandbox(id, body);
  return json(`/v1/assessments/${encodeURIComponent(id)}/block-sandbox`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function signUpload(body: UploadSignRequest): Promise<UploadSignResponse> {
  if (isMockApiActive()) return (await loadMock()).signUpload(body);
  return json("/v1/uploads:sign", { method: "POST", body: JSON.stringify(body) });
}

/** 서명 URL 발급 → PUT 업로드 → object_uri 반환 */
export async function uploadFile(file: File, purpose: UploadPurpose): Promise<string> {
  const signed = await signUpload({
    filename: file.name,
    content_type: file.type || "application/octet-stream",
    size: file.size,
    purpose,
  });
  if (isMockApiActive()) return signed.object_uri;

  const headers: Record<string, string> = { ...signed.headers };
  // 로컬 저장소 모드처럼 API 서버 자체로 올리는 경우에만 인증 헤더를 붙인다.
  if (signed.upload_url.startsWith(env.apiBaseUrl)) {
    Object.assign(headers, await getAuthHeaders());
  }
  let res: Response;
  try {
    res = await fetch(signed.upload_url, {
      method: signed.method || "PUT",
      headers,
      body: file,
    });
  } catch {
    throw new ApiError(0, "파일 업로드 중 네트워크 오류가 발생했습니다.");
  }
  if (!res.ok) {
    throw new ApiError(res.status, `파일 업로드에 실패했습니다. (HTTP ${res.status})`);
  }
  return signed.object_uri;
}
