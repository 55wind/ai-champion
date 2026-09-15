import { Grid, Text, VStack } from "@seed-design/react";
import type { Assessment } from "../../api/types";
import { formatNumber, formatPercent } from "../../lib/format";
import { BulletList, Card, SectionHeader } from "../common";
import { Callout } from "../seed/callout";
import { IconExclamationmarkCircleFill } from "../seed/icons";
import { CoverageList } from "./CoverageList";

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <VStack gap="x1" bg="bg.neutralWeak" borderRadius="r3" padding="x4">
      <Text textStyle="t3Medium" color="fg.neutralMuted">
        {label}
      </Text>
      <Text textStyle="t7Bold" color="fg.neutral">
        {value}
      </Text>
      <Text textStyle="t2Regular" color="fg.neutralSubtle">
        {hint}
      </Text>
    </VStack>
  );
}

export function UncertaintySection({ assessment }: { assessment: Assessment }) {
  const { coverage, uncertainty_notes, disagreement } = assessment;
  const failedSources = coverage.filter((c) => c.status !== "ok");
  const patentInScope = (assessment.request.analysis_scope ?? []).includes("patent");

  return (
    <VStack gap="x4">
      <SectionHeader
        title="불확실성"
        description="검색 결과가 없다는 이유로 새롭다고 단정하지 않도록, 검색 범위와 실패, 평가자 불일치를 함께 보여드려요."
      />

      {patentInScope && (
        <Callout
          tone="warning"
          prefixIcon={<IconExclamationmarkCircleFill />}
          title="특허 미공개 기간"
          description="특허 출원은 보통 출원일로부터 1년 6개월이 지나야 공개돼요. 최근 출원된 관련 특허는 검색되지 않을 수 있으니, 검색 결과 없음을 신규성으로 해석하지 마세요."
        />
      )}

      {failedSources.length > 0 && (
        <Callout
          tone="critical"
          prefixIcon={<IconExclamationmarkCircleFill />}
          title={`검색이 완료되지 않은 소스 ${failedSources.length}곳`}
          description={failedSources.map((c) => `${c.source_name}${c.error ? ` — ${c.error}` : ""}`).join(" / ")}
        />
      )}

      <Card>
        <VStack gap="x4">
          <Text as="h3" textStyle="t5Bold" color="fg.neutral">
            출처별 검색 커버리지
          </Text>
          <CoverageList coverage={coverage} />
        </VStack>
      </Card>

      <Card>
        <VStack gap="x4">
          <Text as="h3" textStyle="t5Bold" color="fg.neutral">
            불확실성 메모
          </Text>
          <BulletList items={uncertainty_notes} empty="기록된 불확실성 메모가 없어요." />
        </VStack>
      </Card>

      <Card>
        <VStack gap="x4">
          <VStack gap="x1">
            <Text as="h3" textStyle="t5Bold" color="fg.neutral">
              평가자 불일치 지표
            </Text>
            <Text as="p" textStyle="t3Regular" color="fg.neutralMuted">
              평가자들은 서로의 결과를 보지 않고 같은 근거로 판단했어요. 합의를 강제하지 않고 차이를 그대로 보여드려요.
            </Text>
          </VStack>
          <Grid columns={{ base: 2, md: 5 }} gap="x3">
            <Metric label="라벨 충돌" value={`${disagreement.label_conflicts}건`} hint="판단 축별 라벨 불일치" />
            <Metric label="점수 범위" value={formatNumber(disagreement.score_range)} hint="평가자 점수 최대-최소" />
            <Metric label="중앙절대편차" value={formatNumber(disagreement.median_absolute_deviation, 2)} hint="MAD" />
            <Metric label="근거 겹침률" value={formatPercent(disagreement.evidence_overlap)} hint="인용 근거 ID 일치" />
            <Metric label="재평가 횟수" value={`${disagreement.rounds}회`} hint="최대 2회" />
          </Grid>
        </VStack>
      </Card>
    </VStack>
  );
}
