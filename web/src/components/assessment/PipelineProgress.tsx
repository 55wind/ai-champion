import { HStack, Text, VStack } from "@seed-design/react";
import type { Assessment } from "../../api/types";
import { formatDateTime } from "../../lib/format";
import { STAGE_STATUS_LABEL } from "../../lib/labels";
import { Card, SectionHeader } from "../common";
import { IconCheckmarkFatFill, IconXmarkLine } from "../seed/icons";
import { ProgressCircle } from "../seed/progress-circle";
import { CoverageList } from "./CoverageList";

export function PipelineProgress({ assessment, showCoverage = true }: { assessment: Assessment; showCoverage?: boolean }) {
  const { stages } = assessment;
  const done = stages.filter((s) => s.status === "done" || s.status === "skipped").length;
  const pct = stages.length ? Math.round((done / stages.length) * 100) : 0;
  const inProgress = assessment.status === "queued" || assessment.status === "running";

  return (
    <VStack gap="x4">
      <Card>
        <VStack gap="x5">
          <SectionHeader
            title={inProgress ? "검증 진행 상황" : "처리 단계"}
            description={
              assessment.status === "queued"
                ? "작업이 대기열에 있어요. 곧 시작합니다."
                : inProgress
                  ? "검색과 근거 검증에 수 분이 걸릴 수 있어요. 이 화면을 닫아도 계속 진행돼요."
                  : undefined
            }
            suffix={
              <HStack gap="x2" align="center">
                {inProgress && <ProgressCircle size="24" tone="brand" value={pct} minValue={0} maxValue={100} aria-label="전체 진행률" />}
                <Text textStyle="t4Bold" color={inProgress ? "fg.brand" : "fg.neutralMuted"}>
                  {done}/{stages.length} 단계
                </Text>
              </HStack>
            }
          />
          <VStack as="ol" gap="x0" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {stages.map((s, i) => (
              <li key={s.key}>
                <HStack gap="x3" align="flex-start">
                  <VStack align="center" gap="x0" style={{ alignSelf: "stretch" }}>
                    {s.status === "running" ? (
                      <ProgressCircle size="24" tone="brand" aria-label={`${s.label} 진행 중`} />
                    ) : (
                      <span className="bp-stage-dot" data-status={s.status}>
                        {s.status === "done" ? <IconCheckmarkFatFill /> : s.status === "failed" ? <IconXmarkLine /> : i + 1}
                      </span>
                    )}
                    {i < stages.length - 1 && (
                      <span
                        style={{
                          flex: 1,
                          width: 2,
                          minHeight: 12,
                          background:
                            s.status === "done"
                              ? "var(--seed-color-bg-brand-solid)"
                              : "var(--seed-color-stroke-neutral-muted)",
                        }}
                      />
                    )}
                  </VStack>
                  <VStack gap="x0_5" pb="x4" flexGrow={1} minWidth="0">
                    <HStack gap="x2" align="center" justify="space-between" wrap>
                      <Text
                        textStyle={s.status === "running" ? "t4Bold" : "t4Medium"}
                        color={s.status === "pending" ? "fg.neutralSubtle" : s.status === "failed" ? "fg.critical" : "fg.neutral"}
                      >
                        {s.label}
                      </Text>
                      <Text textStyle="t2Regular" color="fg.neutralSubtle">
                        {s.status === "done" && s.finished_at
                          ? formatDateTime(s.finished_at)
                          : STAGE_STATUS_LABEL[s.status]}
                      </Text>
                    </HStack>
                  </VStack>
                </HStack>
              </li>
            ))}
          </VStack>
        </VStack>
      </Card>
      {showCoverage && (
        <Card>
          <VStack gap="x4">
            <SectionHeader title="지금까지의 검색 커버리지" description="출처별 검색 성공 여부와 질의가 실시간으로 채워져요." />
            <CoverageList
              coverage={assessment.coverage.filter(
                // 수상작 검색은 수상 기록이 근거로 채택된 경우에만 보여준다.
                (c) => c.source_type !== "contest" || assessment.evidence.some((e) => e.source_type === "contest"),
              )}
            />
          </VStack>
        </Card>
      )}
    </VStack>
  );
}
