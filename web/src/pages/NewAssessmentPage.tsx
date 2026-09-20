import { ActionButton, Box, HStack, Icon, Skeleton, Text, VStack } from "@seed-design/react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { createAssessment, getAssessment } from "../api/client";
import type { AnalysisScope, AssessmentCreate } from "../api/types";
import { FileUploadField, type UploadState } from "../components/FileUploadField";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { Callout } from "../components/seed/callout";
import { GrayBand, PageHero, PillTabs, Sheet } from "../components/SubPage";
import {
  IconDocumentLine,
  IconExclamationmarkCircleFill,
  IconInfoCircleFill,
  IconXmarkLine,
} from "../components/seed/icons";
import { TextField, TextFieldInput, TextFieldTextarea } from "../components/seed/text-field";
import { isSafeHttpUrl } from "../lib/format";
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  CONTEST_UPLOAD_EXTENSIONS,
  SCOPE_LABEL,
  SCOPE_ORDER,
} from "../lib/labels";

const DESCRIPTION_MIN = 20;
const DESCRIPTION_MAX = 20000;
const TITLE_MAX = 200;
const TEAM_MAX = 4000;

type SectionId = "sec-idea" | "sec-contest" | "sec-scope";

const EMPTY_UPLOAD: UploadState = { objectUri: null, uploading: false, fileName: null };

interface FormState {
  title: string;
  description: string;
  referenceDate: string; // YYYY-MM-DD
  teamContext: string;
  contestUrl: string;
  scope: AnalysisScope[];
  /** 이전 버전에서 이어받은 파일 (새로 올리지 않으면 유지) */
  inheritedIdeaFile: string | null;
  inheritedIdeaFileName: string | null;
  inheritedContestFile: string | null;
  inheritedContestFileName: string | null;
}

const INITIAL: FormState = {
  title: "",
  description: "",
  referenceDate: "",
  teamContext: "",
  contestUrl: "",
  scope: [...SCOPE_ORDER],
  inheritedIdeaFile: null,
  inheritedIdeaFileName: null,
  inheritedContestFile: null,
  inheritedContestFileName: null,
};

/** 원래 이름이 없는 과거 기록은 저장 경로의 내부 ID 대신 확장자만 보여준다. */
function fileLabel(uri: string): string {
  const ext = uri.includes(".") ? uri.split(".").pop()?.toUpperCase() : "";
  return ext ? `이전 버전 파일 (${ext})` : "이전 버전 파일";
}

export function NewAssessmentPage() {
  useDocumentTitle("새 검증");
  const formRef = useRef<HTMLFormElement>(null);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const parentId = params.get("parent");
  // 요소별 겹침 탭에서 넘어온 설명
  const location = useLocation();
  const sandboxDraft =
    parentId && typeof (location.state as { sandboxDraft?: unknown } | null)?.sandboxDraft === "string"
      ? ((location.state as { sandboxDraft: string }).sandboxDraft)
      : null;

  const [form, setForm] = useState<FormState>(INITIAL);
  const [ideaUpload, setIdeaUpload] = useState<UploadState>(EMPTY_UPLOAD);
  const [contestUpload, setContestUpload] = useState<UploadState>(EMPTY_UPLOAD);
  const [parentTitle, setParentTitle] = useState<string | null>(null);
  const [parentVersion, setParentVersion] = useState<number | null>(null);
  const [loadingParent, setLoadingParent] = useState(!!parentId);
  const [parentError, setParentError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeSec, setActiveSec] = useState<SectionId>("sec-idea");
  const [focusErrorRequest, setFocusErrorRequest] = useState(0);

  // 스크롤 위치에 맞춰 단계 탭을 켠다.
  useEffect(() => {
    const els = (["sec-idea", "sec-contest", "sec-scope"] as const)
      .map((id) => document.getElementById(id))
      .filter((e): e is HTMLElement => !!e);
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((x, y) => x.boundingClientRect.top - y.boundingClientRect.top)[0];
        if (hit) setActiveSec(hit.target.id as SectionId);
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [loadingParent]);

  useEffect(() => {
    if (!parentId) return;
    let cancelled = false;
    getAssessment(parentId)
      .then((a) => {
        if (cancelled) return;
        const req = a.request;
        setParentTitle(req.idea.title);
        setParentVersion(a.version);
        setForm({
          title: req.idea.title,
          description: sandboxDraft ?? req.idea.description,
          referenceDate: req.idea.reference_date ? req.idea.reference_date.slice(0, 10) : "",
          teamContext: req.idea.team_context ?? "",
          contestUrl: req.contest?.url ?? "",
          scope: req.analysis_scope?.length ? [...req.analysis_scope] : [...SCOPE_ORDER],
          // 기획서 파일에는 끄기 전 구성이 들어 있으므로 넘기지 않는다.
          inheritedIdeaFile: sandboxDraft ? null : (req.idea.optional_file ?? null),
          inheritedIdeaFileName: sandboxDraft ? null : (req.idea.optional_file_name ?? null),
          inheritedContestFile: req.contest?.file ?? null,
          inheritedContestFileName: req.contest?.file_name ?? null,
        });
      })
      .catch((e: unknown) => {
        if (!cancelled) setParentError(e instanceof Error ? e.message : "이전 버전을 불러오지 못했습니다.");
      })
      .finally(() => {
        if (!cancelled) setLoadingParent(false);
      });
    return () => {
      cancelled = true;
    };
  }, [parentId, sandboxDraft]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const onIdeaUpload = useCallback((s: UploadState) => setIdeaUpload(s), []);
  const onContestUpload = useCallback((s: UploadState) => setContestUpload(s), []);

  // ---------- 검증 ----------
  const descLen = form.description.trim().length;
  const errors = {
    title: !form.title.trim() ? "아이디어 제목을 입력해 주세요." : null,
    description:
      descLen < DESCRIPTION_MIN
        ? `아이디어 설명을 ${DESCRIPTION_MIN}자 이상 입력해 주세요. (현재 ${descLen}자)`
        : null,
    contestUrl:
      form.contestUrl.trim() && !isSafeHttpUrl(form.contestUrl.trim())
        ? "http:// 또는 https:// 로 시작하는 주소를 입력해 주세요."
        : null,
    scope: form.scope.length === 0 ? "분석 범위를 하나 이상 선택해 주세요." : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const uploading = ideaUpload.uploading || contestUpload.uploading;
  const show = (key: keyof typeof errors) => (submitted ? errors[key] : null);

  const hasContest = !!(form.contestUrl.trim() || contestUpload.objectUri || form.inheritedContestFile);

  const goSection = (id: SectionId) => {
    setActiveSec(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // 제출이 막히면 첫 번째로 잘못된 입력칸에 포커스를 옮긴다.
  // 오류 안내는 aria-live 로 읽히지만, 포커스가 그대로면 어느 칸인지 찾아가야 한다.
  // aria-invalid 는 이 렌더가 끝나야 붙으므로 렌더 뒤에 실행한다.
  useEffect(() => {
    if (focusErrorRequest === 0) return;
    const root = formRef.current;
    if (!root) return;
    const target =
      root.querySelector<HTMLElement>('[aria-invalid="true"]') ?? root.querySelector<HTMLElement>(".bp-toggle input");
    target?.focus({ preventScroll: true });
  }, [focusErrorRequest]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setSubmitError(null);
    if (hasErrors) {
      // 첫 번째로 잘못된 구간으로 이동하고, 그 구간의 첫 입력칸으로 포커스를 옮긴다.
      const first: SectionId =
        errors.title || errors.description ? "sec-idea" : errors.contestUrl ? "sec-contest" : "sec-scope";
      goSection(first);
      setFocusErrorRequest((request) => request + 1);
      return;
    }
    if (uploading) return;

    const body: AssessmentCreate = {
      idea: {
        title: form.title.trim(),
        description: form.description.trim(),
        optional_file: ideaUpload.objectUri ?? form.inheritedIdeaFile ?? null,
        optional_file_name: ideaUpload.objectUri ? ideaUpload.fileName : form.inheritedIdeaFile ? form.inheritedIdeaFileName : null,
        reference_date: form.referenceDate ? `${form.referenceDate}T00:00:00Z` : null,
        team_context: form.teamContext.trim() || null,
      },
      contest: {
        url: form.contestUrl.trim() || null,
        file: contestUpload.objectUri ?? form.inheritedContestFile ?? null,
        file_name: contestUpload.objectUri ? contestUpload.fileName : form.inheritedContestFile ? form.inheritedContestFileName : null,
      },
      analysis_scope: SCOPE_ORDER.filter((s) => form.scope.includes(s)),
      parent_assessment_id: parentId ?? null,
    };

    setSubmitting(true);
    try {
      const created = await createAssessment(body);
      navigate(`/assessments/${created.assessment_id}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "검증 요청에 실패했습니다.");
      setSubmitting(false);
    }
  };

  const sections: { value: SectionId; label: string }[] = [
    { value: "sec-idea", label: "01 아이디어" },
    { value: "sec-contest", label: "02 공모전 요강" },
    { value: "sec-scope", label: "03 분석 범위" },
  ];

  const hero = (
    <PageHero
      en="New Check"
      ko={parentId ? "보완 후 다시 검증" : "새 검증"}
      lead={
        parentId && parentTitle
          ? `“${parentTitle}” v${parentVersion}의 입력을 불러왔어요. 보완한 내용을 반영해 새 버전으로 검증합니다.`
          : "이미 가진 아이디어를 그대로 적어 주세요. 브레인파트너는 아이디어를 새로 만들거나 고쳐 쓰지 않아요."
      }
    />
  );

  if (loadingParent) {
    return (
      <>
        {hero}
        <GrayBand>
          <VStack gap="x4">
            <Skeleton radius="full" height="69px" width="full" />
            <Skeleton radius="16" height="420px" width="full" />
          </VStack>
        </GrayBand>
      </>
    );
  }

  return (
    <>
      {hero}
      <GrayBand>
        <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} noValidate className="bp-form">
          <PillTabs label="입력 단계" role="navigation" items={sections} value={activeSec} onChange={goSection} />

          {sandboxDraft && !parentError && (
            <Callout
              tone="informative"
              prefixIcon={<IconInfoCircleFill />}
              description="요소별 겹침에서 켜 둔 항목으로 설명을 채웠어요. 이전 기획서 파일은 빠져 있어요."
            />
          )}
          {parentError && (
            <Callout tone="critical" prefixIcon={<IconExclamationmarkCircleFill />} description={parentError} />
          )}

          <Sheet
            id="sec-idea"
            cate="STEP 01"
            title="아이디어"
            desc="문제, 해결 방식, 대상 사용자, 차별점이 드러나게 적을수록 판단이 정확해져요."
          >
            <div className="bp-fields">
              <TextField
                label="아이디어 제목"
                showRequiredIndicator
                required
                value={form.title}
                onValueChange={({ slicedValue }) => set("title", slicedValue)}
                maxGraphemeCount={TITLE_MAX}
                invalid={!!show("title")}
                errorMessage={show("title")}
              >
                <TextFieldInput placeholder="예: 캠퍼스 분실물 AI 매칭 플랫폼" />
              </TextField>
              <TextField
                label="아이디어 설명"
                showRequiredIndicator
                required
                value={form.description}
                onValueChange={({ slicedValue }) => set("description", slicedValue)}
                maxGraphemeCount={DESCRIPTION_MAX}
                description={`최소 ${DESCRIPTION_MIN}자`}
                invalid={!!show("description")}
                errorMessage={show("description")}
              >
                <TextFieldTextarea
                  placeholder="어떤 문제를, 누구를 위해, 어떤 방식으로 해결하는지, 기존과 무엇이 다른지 적어 주세요."
                  style={{ minHeight: 180 }}
                />
              </TextField>

              {form.inheritedIdeaFile && !ideaUpload.objectUri ? (
                <InheritedFile
                  label="아이디어 기획서 파일"
                  uri={form.inheritedIdeaFile}
                  name={form.inheritedIdeaFileName}
                  onRemove={() => set("inheritedIdeaFile", null)}
                />
              ) : (
                <FileUploadField
                  label="아이디어 기획서 파일"
                  purpose="idea"
                  extensions={ALLOWED_UPLOAD_EXTENSIONS}
                  onChange={onIdeaUpload}
                />
              )}

              <div className="bp-fields-2">
                <TextField
                  label="아이디어 기준 시점"
                  indicator="선택"
                  value={form.referenceDate}
                  onValueChange={({ value }) => set("referenceDate", value)}
                  description="이 날짜보다 먼저 공개된 문헌과 비교해요. 비우면 요청 시점 기준이에요."
                >
                  <TextFieldInput type="date" max={new Date().toISOString().slice(0, 10)} />
                </TextField>
                <TextField
                  label="팀 상황 (일정·예산·역량)"
                  indicator="선택"
                  value={form.teamContext}
                  onValueChange={({ slicedValue }) => set("teamContext", slicedValue)}
                  maxGraphemeCount={TEAM_MAX}
                  description="실현가능성 판단에만 사용해요."
                >
                  <TextFieldInput placeholder="예: 4인 팀, 8주, 예산 50만 원" />
                </TextField>
              </div>
            </div>
          </Sheet>

          <Sheet
            id="sec-contest"
            cate="STEP 02"
            title="공모전 요강"
            desc="URL이나 요강 파일을 넣으면 공식 심사 기준으로 모의 평가해요. 둘 다 비우면 유사 사례 판단만 제공해요."
          >
            <div className="bp-fields">
              <TextField
                label="공모전 공고 URL"
                indicator="선택"
                value={form.contestUrl}
                onValueChange={({ value }) => set("contestUrl", value)}
                invalid={!!show("contestUrl")}
                errorMessage={show("contestUrl")}
              >
                <TextFieldInput type="url" inputMode="url" placeholder="https://" autoComplete="off" />
              </TextField>
              {form.inheritedContestFile && !contestUpload.objectUri ? (
                <InheritedFile
                  label="공모전 요강 파일"
                  uri={form.inheritedContestFile}
                  name={form.inheritedContestFileName}
                  onRemove={() => set("inheritedContestFile", null)}
                />
              ) : (
                <FileUploadField
                  label="공모전 요강 파일"
                  purpose="contest"
                  extensions={CONTEST_UPLOAD_EXTENSIONS}
                  onChange={onContestUpload}
                />
              )}
              {!hasContest && (
                <Text as="p" textStyle="t3Regular" color="fg.neutralSubtle">
                  공모전 정보가 없으면 ‘공모전 모의 평가’ 결과는 비어 있어요.
                </Text>
              )}
            </div>
          </Sheet>

          <Sheet
            id="sec-scope"
            cate="STEP 03"
            title="분석 범위"
            desc="선택한 출처에서만 유사 사례를 찾아요. 출처별 판단은 하나의 점수로 합치지 않아요."
          >
            <fieldset className="bp-toggles" aria-describedby={show("scope") ? "scope-error" : undefined}>
              <legend className="bp-sr">분석 범위 (하나 이상 필수)</legend>
              {SCOPE_ORDER.map((sc) => (
                <label key={sc} className="bp-toggle">
                  <input
                    type="checkbox"
                    checked={form.scope.includes(sc)}
                    onChange={(e) =>
                      set("scope", e.target.checked ? [...form.scope, sc] : form.scope.filter((x) => x !== sc))
                    }
                  />
                  <span>{SCOPE_LABEL[sc]}</span>
                </label>
              ))}
            </fieldset>
            {show("scope") && (
              <p id="scope-error" className="bp-error" role="alert">
                {show("scope")}
              </p>
            )}
          </Sheet>

          {submitError && (
            <Callout
              tone="critical"
              prefixIcon={<IconExclamationmarkCircleFill />}
              title="검증을 시작하지 못했어요"
              description={submitError}
            />
          )}
          {submitted && hasErrors && (
            <Callout tone="warning" prefixIcon={<IconExclamationmarkCircleFill />} description="입력 내용을 다시 확인해 주세요." />
          )}

          <div className="bp-submitbar">
            <button type="button" className="bp-pill bp-pill-line bp-pill-lg" onClick={() => navigate(-1)}>
              취소
            </button>
            <button type="submit" className="bp-pill bp-pill-point bp-pill-lg bp-grow" disabled={submitting || uploading}>
              {submitting ? "요청 중…" : uploading ? "파일 업로드 중…" : parentId ? "새 버전으로 검증 시작" : "검증 시작"}
            </button>
          </div>
        </form>
      </GrayBand>
    </>
  );
}

function InheritedFile({
  label,
  uri,
  name,
  onRemove,
}: {
  label: string;
  uri: string;
  name: string | null;
  onRemove: () => void;
}) {
  return (
    <VStack gap="x2">
      <Text textStyle="t4Medium" color="fg.neutral">
        {label}
      </Text>
      <HStack
        gap="x3"
        align="center"
        bg="bg.neutralWeak"
        borderRadius="r3"
        paddingX="x3"
        paddingY="x2_5"
        justify="space-between"
      >
        <HStack gap="x2" align="center" minWidth="0">
          <Box color="fg.neutralMuted" display="flex">
            <IconDocumentLine width={20} height={20} />
          </Box>
          <VStack minWidth="0">
            <Text textStyle="t3Medium" color="fg.neutral" maxLines={1}>
              {name || fileLabel(uri)}
            </Text>
            <Text textStyle="t2Regular" color="fg.neutralSubtle">
              이전 버전 파일을 그대로 사용해요
            </Text>
          </VStack>
        </HStack>
        <ActionButton type="button" variant="ghost" size="small" layout="iconOnly" aria-label="이전 파일 제거" onClick={onRemove}>
          <Icon svg={<IconXmarkLine />} />
        </ActionButton>
      </HStack>
    </VStack>
  );
}
