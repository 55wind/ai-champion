import {
  ActionButton,
  Badge,
  Box,
  ChipTabs,
  HStack,
  PrefixIcon,
  Skeleton,
  Text,
  useSnackbarAdapter,
  VStack,
} from "@seed-design/react";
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
import { EmptyState, StatusBadge } from "../components/common";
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
import {
  IconArrowClockwiseLine,
  IconArrowDownLine,
  IconChevronLeftLine,
  IconExclamationmarkCircleFill,
  IconTrashcanLine,
} from "../components/seed/icons";
import { Snackbar } from "../components/seed/snackbar";
import { formatDateTime } from "../lib/format";
import { isInProgress, useAssessment } from "../lib/useAssessment";

const TABS = [
  { value: "structure", label: "아이디어 구조표" },
  { value: "evidence", label: "유사 사례" },
  { value: "sandbox", label: "요소별 겹침" },
  { value: "judgments", label: "출처별 판단" },
  { value: "rubric", label: "공모전 모의 평가" },
  { value: "uncertainty", label: "불확실성" },
  { value: "improvements", label: "보완 우선순위" },
  { value: "versions", label: "버전 비교" },
] as const;

type TabValue = (typeof TABS)[number]["value"];

export function AssessmentDetailRoute() {
  const { id = "" } = useParams();
  return <AssessmentDetailPage key={id} id={id} />;
}

function AssessmentDetailPage({ id }: { id: string }) {
  const navigate = useNavigate();
  const { data, error, reload } = useAssessment(id);

  if (!data) {
    if (error) {
      const notFound = error instanceof ApiError && (error.status === 404 || error.status === 403);
      return notFound ? (
        <EmptyState
          title="검증을 찾을 수 없어요"
          description="삭제되었거나 접근 권한이 없는 검증입니다."
          action={
            <ActionButton variant="neutralWeak" onClick={() => navigate("/")}>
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
      );
    }
    return (
      <VStack gap="x4">
        <Skeleton radius="8" height="28px" width="50%" />
        <Skeleton radius="8" height="20px" width="30%" />
        <Skeleton radius="16" height="360px" width="full" />
      </VStack>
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
      navigate("/", { replace: true });
    } catch (e) {
      setDeleting(false);
      setDeleteOpen(false);
      toast(e instanceof Error ? e.message : "삭제하지 못했어요.", "critical");
    }
  };

  return (
    <VStack gap="x6">
      {/* 헤더 */}
      <VStack gap="x3">
        <Box>
          <ActionButton variant="ghost" size="small" bleedX="asPadding" onClick={() => navigate("/")}>
            <PrefixIcon svg={<IconChevronLeftLine />} />
            내 검증
          </ActionButton>
        </Box>
        <VStack gap="x2">
          <HStack gap="x2" align="center" wrap>
            <Badge tone="neutral" variant="outline" size="large">
              v{a.version}
            </Badge>
            <StatusBadge status={a.status} size="large" />
          </HStack>
          <Text as="h1" textStyle="t8Bold" color="fg.neutral">
            {a.request.idea.title}
          </Text>
          <Text textStyle="t3Regular" color="fg.neutralSubtle">
            요청 {formatDateTime(a.created_at)} · 갱신 {formatDateTime(a.updated_at)}
          </Text>
        </VStack>
        <HStack gap="x2" wrap>
          <ActionButton
            variant="neutralWeak"
            size="small"
            onClick={() => void handleDownload()}
            disabled={!hasResults}
            loading={downloading}
          >
            <PrefixIcon svg={<IconArrowDownLine />} />
            리포트 내려받기
          </ActionButton>
          {!running && (
            <ActionButton
              variant="neutralWeak"
              size="small"
              onClick={() => navigate(`/new?parent=${a.assessment_id}`)}
            >
              <PrefixIcon svg={<IconArrowClockwiseLine />} />
              보완 후 다시 검증
            </ActionButton>
          )}
          <ActionButton variant="ghost" size="small" color="fg.critical" onClick={() => setDeleteOpen(true)}>
            <PrefixIcon svg={<IconTrashcanLine />} />
            삭제
          </ActionButton>
        </HStack>
      </VStack>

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
        <ChipTabs.Root
          variant="neutralSolid"
          size="large"
          value={tab}
          onValueChange={(v) => {
            const next = new URLSearchParams(params);
            next.set("tab", v);
            setParams(next, { replace: true });
          }}
        >
          <VStack gap="x5">
            <div className="bp-chip-scroll">
              <ChipTabs.List aria-label="검증 결과 섹션">
                {TABS.map((t) => (
                  <ChipTabs.Trigger key={t.value} value={t.value}>
                    {t.label}
                  </ChipTabs.Trigger>
                ))}
              </ChipTabs.List>
            </div>
            <ChipTabs.Content value="structure">
              <IdeaSpecSection assessment={a} />
            </ChipTabs.Content>
            <ChipTabs.Content value="evidence">
              <EvidenceSection evidence={a.evidence} />
            </ChipTabs.Content>
            <ChipTabs.Content value="sandbox">
              {tab === "sandbox" && <BlockSandboxSection assessment={a} />}
            </ChipTabs.Content>
            <ChipTabs.Content value="judgments">
              <JudgmentsSection judgments={a.judgments} evidence={a.evidence} />
            </ChipTabs.Content>
            <ChipTabs.Content value="rubric">
              <RubricSection
                rubricSpec={a.rubric_spec}
                evaluation={a.rubric_evaluation}
                judgePanel={a.judge_panel}
              />
            </ChipTabs.Content>
            <ChipTabs.Content value="uncertainty">
              <UncertaintySection assessment={a} />
            </ChipTabs.Content>
            <ChipTabs.Content value="improvements">
              <ImprovementsSection improvements={a.improvements} />
            </ChipTabs.Content>
            <ChipTabs.Content value="versions">
              <VersionsSection assessment={a} />
            </ChipTabs.Content>
          </VStack>
        </ChipTabs.Root>
      )}

      <Text as="p" textStyle="t2Regular" color="fg.neutralSubtle">
        본 결과는 아이디어 단계의 유사 사례 탐색과 중복 위험 스크리닝이며, 특허의 신규성·진보성·침해 여부에 관한 법률
        의견이나 실제 공모전 결과를 보장하지 않습니다.
      </Text>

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
    </VStack>
  );
}
