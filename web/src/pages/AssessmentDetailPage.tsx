import { ActionButton, Skeleton, useSnackbarAdapter, VStack } from "@seed-design/react";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { deleteAssessment, getReportMarkdown } from "../api/client";
import { ApiError } from "../api/errors";
import type { Assessment } from "../api/types";
import { BlockSandboxSection } from "../components/assessment/BlockSandboxSection";
import { EvidenceSection } from "../components/assessment/EvidenceSection";
import { IdeaSpecSection } from "../components/assessment/IdeaSpecSection";
import { ImprovementsSection } from "../components/assessment/ImprovementsSection";
import { JudgmentsSection } from "../components/assessment/JudgmentsSection";
import { PipelineProgress } from "../components/assessment/PipelineProgress";
import { RubricSection } from "../components/assessment/RubricSection";
import { UncertaintySection } from "../components/assessment/UncertaintySection";
import { VersionsSection } from "../components/assessment/VersionsSection";
import { EmptyState } from "../components/common";
import { GrayBand } from "../components/SubPage";
import { TabRing } from "../components/assessment/TabRing";
import {
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogRoot,
  AlertDialogTitle,
} from "../components/seed/alert-dialog";
import { Callout } from "../components/seed/callout";
import { IconExclamationmarkCircleFill } from "../components/seed/icons";
import { Snackbar } from "../components/seed/snackbar";
import { formatDateTime } from "../lib/format";
import { STATUS_LABEL } from "../lib/labels";
import { isInProgress, useAssessment } from "../lib/useAssessment";
import { useDocumentTitle } from "../lib/useDocumentTitle";

import { RESULT_SECTIONS as TABS } from "../lib/resultSections";

// 링 항목(탭)과 결과 패널을 aria 로 잇기 위한 id
const RESULT_PANEL_ID = "bp-result-panel";
const resultTabId = (v: string) => `bp-result-tab-${v}`;

type TabValue = (typeof TABS)[number]["value"];

// 링 항목 옆에 붙는 건수
const TAB_COUNT: Partial<Record<TabValue, (a: Assessment) => number>> = {
  evidence: (a) => a.evidence.length,
  judgments: (a) => a.judgments.length,
  rubric: (a) => a.rubric_evaluation.length,
  uncertainty: (a) => a.uncertainty_notes.length,
  improvements: (a) => a.improvements.length,
};

export function AssessmentDetailRoute() {
  const { id = "" } = useParams();
  return <AssessmentDetailPage key={id} id={id} />;
}

function AssessmentDetailPage({ id }: { id: string }) {
  const navigate = useNavigate();
  const { data, error, reload } = useAssessment(id);
  useDocumentTitle(data?.request.idea.title);

  if (!data) {
    if (error) {
      const notFound = error instanceof ApiError && (error.status === 404 || error.status === 403);
      return (
        <GrayBand>
          {notFound ? (
        <EmptyState
          title="검증을 찾을 수 없어요"
          description="삭제되었거나 접근 권한이 없는 검증입니다."
          action={
            <ActionButton variant="neutralWeak" onClick={() => navigate("/checks")}>
              목록으로
            </ActionButton>
          }
        />
      ) : (
        <Callout
          tone="critical"
          prefixIcon={<IconExclamationmarkCircleFill />}
          title="검증 결과를 불러오지 못했어요"
          description={error.message}
          linkProps={{ children: "다시 시도", onClick: reload }}
        />
          )}
        </GrayBand>
      );
    }
    return (
      <GrayBand>
        <VStack gap="x4">
          <Skeleton radius="8" height="28px" width="50%" />
          <Skeleton radius="8" height="20px" width="30%" />
          <Skeleton radius="16" height="360px" width="full" />
        </VStack>
      </GrayBand>
    );
  }

  return <Loaded assessment={data} pollError={error} />;
}

function Loaded({ assessment: a, pollError }: { assessment: Assessment; pollError: Error | null }) {
  const navigate = useNavigate();
  const snackbar = useSnackbarAdapter();
  const [params, setParams] = useSearchParams();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const tabParam = params.get("tab");
  const tab: TabValue = TABS.some((t) => t.value === tabParam) ? (tabParam as TabValue) : "judgments";
  const running = isInProgress(a);
  const hasResults = a.status === "completed" || a.status === "withheld";

  const toast = (message: string, variant: "default" | "positive" | "critical" = "default") =>
    snackbar.create({ render: () => <Snackbar message={message} variant={variant} /> });

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const md = await getReportMarkdown(a.assessment_id);
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `brainpartner-${a.request.idea.title.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60)}-v${a.version}.md`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast("리포트를 내려받았어요.", "positive");
    } catch (e) {
      toast(e instanceof Error ? e.message : "리포트를 내려받지 못했어요.", "critical");
    } finally {
      setDownloading(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteAssessment(a.assessment_id);
      setDeleteOpen(false);
      toast("검증을 삭제했어요.");
      navigate("/checks", { replace: true });
    } catch (e) {
      setDeleting(false);
      setDeleteOpen(false);
      toast(e instanceof Error ? e.message : "삭제하지 못했어요.", "critical");
    }
  };

  return (
    <>
      <section className="bp-view-head">
        <p className="bp-cate">
          {STATUS_LABEL[a.status]} · v{a.version}
        </p>
        <h1 className="bp-view-title">{a.request.idea.title}</h1>
        <p className="bp-view-date">
          요청 {formatDateTime(a.created_at)} · 갱신 {formatDateTime(a.updated_at)}
        </p>
        <div className="bp-view-actions">
          <button type="button" className="bp-pill bp-pill-line" onClick={() => navigate("/checks")}>
            ← 목록
          </button>
          <button
            type="button"
            className="bp-pill bp-pill-line"
            onClick={() => void handleDownload()}
            disabled={!hasResults || downloading}
          >
            {downloading ? "내려받는 중…" : "리포트 내려받기"}
          </button>
          {!running && (
            <button type="button" className="bp-pill bp-pill-point" onClick={() => navigate(`/new?parent=${a.assessment_id}`)}>
              보완 후 다시 검증
            </button>
          )}
          <button type="button" className="bp-pill bp-pill-danger" onClick={() => setDeleteOpen(true)}>
            삭제
          </button>
        </div>
      </section>

      <GrayBand>
        <VStack gap="x5">
          {pollError && (
            <Callout
              tone="warning"
              prefixIcon={<IconExclamationmarkCircleFill />}
              description={`최신 상태를 불러오지 못했어요: ${pollError.message}`}
            />
          )}

          {a.status === "withheld" && (
            <Callout
              tone="warning"
              prefixIcon={<IconExclamationmarkCircleFill />}
              title="판단 유보"
              description={
                `두 차례 재검색·재평가 후에도 평가자 간 판단 또는 근거가 충돌해, 단일 결론 대신 판단을 유보했어요. ` +
                `‘출처별 판단’에서 쟁점과 평가자별 라벨을, ‘불확실성’에서 불일치 지표를 확인하세요.` +
                (a.disagreement.label_conflicts ? ` (라벨 충돌 ${a.disagreement.label_conflicts}건, 재평가 ${a.disagreement.rounds}회)` : "")
              }
            />
          )}
          {a.status === "failed" && (
            <Callout
              tone="critical"
              prefixIcon={<IconExclamationmarkCircleFill />}
              title="검증에 실패했어요"
              description={a.error || "처리 중 오류가 발생했습니다. 입력 파일을 확인한 뒤 다시 시도해 주세요."}
            />
          )}

          {running && <PipelineProgress assessment={a} />}
          {a.status === "failed" && <PipelineProgress assessment={a} showCoverage={a.coverage.length > 0} />}

          {hasResults && (
            <>
              <TabRing
                label="검증 결과 섹션"
                panelId={RESULT_PANEL_ID}
                tabId={resultTabId}
                items={TABS.map((t) => ({ ...t, count: TAB_COUNT[t.value]?.(a) ?? null }))}
                value={tab}
                onChange={(v) => {
                  const next = new URLSearchParams(params);
                  next.set("tab", v);
                  setParams(next, { replace: true });
                }}
              />
              <div
                id={RESULT_PANEL_ID}
                role="tabpanel"
                aria-labelledby={resultTabId(tab)}
                tabIndex={0}
                className="bp-result-panel"
              >
                {tab === "structure" && <IdeaSpecSection assessment={a} />}
                {tab === "evidence" && <EvidenceSection evidence={a.evidence} />}
                {tab === "sandbox" && <BlockSandboxSection assessment={a} />}
                {tab === "judgments" && <JudgmentsSection judgments={a.judgments} evidence={a.evidence} />}
                {tab === "rubric" && (
                  <RubricSection rubricSpec={a.rubric_spec} evaluation={a.rubric_evaluation} judgePanel={a.judge_panel} />
                )}
                {tab === "uncertainty" && <UncertaintySection assessment={a} />}
                {tab === "improvements" && <ImprovementsSection improvements={a.improvements} />}
                {tab === "versions" && <VersionsSection assessment={a} />}
              </div>
            </>
          )}
        </VStack>
      </GrayBand>

      <AlertDialogRoot open={deleteOpen} onOpenChange={(open) => !deleting && setDeleteOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>이 검증을 삭제할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              입력한 아이디어, 업로드한 파일, 검증 결과와 리포트가 모두 삭제되며 되돌릴 수 없어요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction variant="neutralWeak" disabled={deleting}>
              취소
            </AlertDialogAction>
            <ActionButton variant="criticalSolid" loading={deleting} onClick={() => void handleDelete()}>
              삭제
            </ActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialogRoot>
    </>
  );
}
