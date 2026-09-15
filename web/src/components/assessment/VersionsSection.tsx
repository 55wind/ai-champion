import { ActionButton, Badge, ChipTabs, HStack, PrefixIcon, Skeleton, Text, VStack } from "@seed-design/react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getAssessment, listVersions } from "../../api/client";
import type { Assessment, AssessmentSummary, JudgmentLabel } from "../../api/types";
import { formatDateTime, formatNumber } from "../../lib/format";
import { axisText } from "../../lib/labels";
import { Card, EmptyState, JudgmentBadge, RubricBadge, SectionHeader, StatusBadge } from "../common";
import { Callout } from "../seed/callout";
import { IconArrowClockwiseLine, IconExclamationmarkCircleFill } from "../seed/icons";

type Loadable<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ok"; value: T };

function LabelCell({ label }: { label: JudgmentLabel | undefined }) {
  return label ? <JudgmentBadge label={label} /> : <Text textStyle="t3Regular" color="fg.neutralSubtle">없음</Text>;
}

function scoreText(score: number | null | undefined, weight: number | null | undefined): string {
  if (score === undefined) return "없음";
  if (weight === null || weight === undefined) return "비가중";
  if (score === null) return "채점 보류";
  return `${formatNumber(score)} / ${formatNumber(weight)}`;
}

function CompareTables({ current, other }: { current: Assessment; other: Assessment }) {
  // 왼쪽: 비교 대상(보통 이전 버전), 오른쪽: 현재 버전 — 버전 번호 순으로 정렬
  const [left, right] = other.version <= current.version ? [other, current] : [current, other];

  const axes = useMemo(() => {
    const names: string[] = [];
    for (const j of [...left.judgments, ...right.judgments]) if (!names.includes(j.axis)) names.push(j.axis);
    return names;
  }, [left, right]);

  const criteria = useMemo(() => {
    const names: string[] = [];
    for (const c of [...left.rubric_evaluation, ...right.rubric_evaluation])
      if (!names.includes(c.criterion)) names.push(c.criterion);
    return names;
  }, [left, right]);

  const judgmentChanges = axes.filter(
    (a) => left.judgments.find((j) => j.axis === a)?.label !== right.judgments.find((j) => j.axis === a)?.label,
  ).length;

  return (
    <VStack gap="x5">
      <HStack gap="x2" wrap>
        <Badge tone="neutral" variant="weak">
          판단 라벨 변경 {judgmentChanges}건
        </Badge>
        <Badge tone="neutral" variant="weak">
          유사 사례 {left.evidence.length} → {right.evidence.length}건
        </Badge>
        <Badge tone="neutral" variant="weak">
          보완 항목 {left.improvements.length} → {right.improvements.length}건
        </Badge>
      </HStack>

      <VStack gap="x2">
        <Text as="h4" textStyle="t4Bold" color="fg.neutral">
          출처별 판단 라벨
        </Text>
        {axes.length === 0 ? (
          <Text textStyle="t3Regular" color="fg.neutralSubtle">
            비교할 판단이 없어요.
          </Text>
        ) : (
          <div className="bp-table-wrap">
            <table className="bp-table">
              <thead>
                <tr>
                  <th scope="col">판단 축</th>
                  <th scope="col">v{left.version}</th>
                  <th scope="col">v{right.version}</th>
                </tr>
              </thead>
              <tbody>
                {axes.map((axis) => {
                  const l = left.judgments.find((j) => j.axis === axis)?.label;
                  const r = right.judgments.find((j) => j.axis === axis)?.label;
                  return (
                    <tr key={axis} className={l !== r ? "bp-changed" : undefined}>
                      <td>{axisText(axis)}</td>
                      <td>
                        <LabelCell label={l} />
                      </td>
                      <td>
                        <LabelCell label={r} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </VStack>

      <VStack gap="x2">
        <Text as="h4" textStyle="t4Bold" color="fg.neutral">
          공모전 심사항목
        </Text>
        {criteria.length === 0 ? (
          <Text textStyle="t3Regular" color="fg.neutralSubtle">
            비교할 모의 평가가 없어요.
          </Text>
        ) : (
          <div className="bp-table-wrap">
            <table className="bp-table">
              <thead>
                <tr>
                  <th scope="col">심사항목</th>
                  <th scope="col">v{left.version}</th>
                  <th scope="col">v{right.version}</th>
                </tr>
              </thead>
              <tbody>
                {criteria.map((name) => {
                  const l = left.rubric_evaluation.find((c) => c.criterion === name);
                  const r = right.rubric_evaluation.find((c) => c.criterion === name);
                  const changed = l?.score !== r?.score || l?.label !== r?.label;
                  const weightedL = !!left.rubric_spec?.has_official_weights;
                  const weightedR = !!right.rubric_spec?.has_official_weights;
                  return (
                    <tr key={name} className={changed ? "bp-changed" : undefined}>
                      <td>{name}</td>
                      {[
                        { c: l, weighted: weightedL },
                        { c: r, weighted: weightedR },
                      ].map(({ c, weighted }, idx) => (
                        <td key={idx}>
                          <VStack gap="x1" align="flex-start">
                            <Text textStyle="t3Medium" color="fg.neutral" whiteSpace="nowrap">
                              {c ? scoreText(c.score, weighted ? c.weight : null) : "없음"}
                            </Text>
                            {c && <RubricBadge label={c.label} />}
                          </VStack>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </VStack>
    </VStack>
  );
}

export function VersionsSection({ assessment }: { assessment: Assessment }) {
  const navigate = useNavigate();
  const [versions, setVersions] = useState<Loadable<AssessmentSummary[]>>({ state: "loading" });
  const [targetId, setTargetId] = useState<string | null>(null);
  const [fetched, setFetched] = useState<{ id: string; result: Loadable<Assessment> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    listVersions(assessment.assessment_id)
      .then((items) => {
        if (cancelled) return;
        setVersions({ state: "ok", value: items });
        const others = items.filter((v) => v.assessment_id !== assessment.assessment_id);
        const parent = others.find((v) => v.assessment_id === assessment.parent_assessment_id);
        const prev = [...others].reverse().find((v) => v.version < assessment.version);
        const pick = parent ?? prev ?? others[0];
        if (pick) setTargetId(pick.assessment_id);
      })
      .catch((e: unknown) => {
        if (!cancelled) setVersions({ state: "error", message: e instanceof Error ? e.message : "버전 목록을 불러오지 못했어요." });
      });
    return () => {
      cancelled = true;
    };
  }, [assessment.assessment_id, assessment.parent_assessment_id, assessment.version]);

  useEffect(() => {
    if (!targetId) return;
    let cancelled = false;
    getAssessment(targetId)
      .then((a) => {
        if (!cancelled) setFetched({ id: targetId, result: { state: "ok", value: a } });
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setFetched({
            id: targetId,
            result: { state: "error", message: e instanceof Error ? e.message : "비교 대상을 불러오지 못했어요." },
          });
      });
    return () => {
      cancelled = true;
    };
  }, [targetId]);

  const other: Loadable<Assessment> | null = !targetId
    ? null
    : fetched?.id === targetId
      ? fetched.result
      : { state: "loading" };

  const reassess = (
    <ActionButton variant="brandSolid" size="small" onClick={() => navigate(`/new?parent=${assessment.assessment_id}`)}>
      <PrefixIcon svg={<IconArrowClockwiseLine />} />
      보완 후 다시 검증
    </ActionButton>
  );

  return (
    <VStack gap="x4">
      <SectionHeader
        title="버전 비교"
        description="같은 아이디어를 보완해 다시 검증한 기록이에요. 판단 라벨과 심사항목 점수 변화를 나란히 비교해요."
        suffix={reassess}
      />

      {versions.state === "loading" && <Skeleton radius="16" height="120px" width="full" />}
      {versions.state === "error" && (
        <Callout tone="critical" prefixIcon={<IconExclamationmarkCircleFill />} description={versions.message} />
      )}
      {versions.state === "ok" && (
        <>
          <Card padding="x0" overflowX="hidden">
            <VStack as="ul" gap="x0" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {versions.value.map((v, i) => {
                const isCurrent = v.assessment_id === assessment.assessment_id;
                return (
                  <li
                    key={v.assessment_id}
                    style={{ borderTop: i > 0 ? "1px solid var(--seed-color-stroke-neutral-muted)" : undefined }}
                  >
                    <HStack justify="space-between" align="center" gap="x3" paddingX="x4" paddingY="x3" bg={isCurrent ? "bg.brandWeak" : undefined}>
                      <HStack gap="x2" align="center" minWidth="0" flexGrow={1}>
                        <Badge tone={isCurrent ? "brand" : "neutral"} variant={isCurrent ? "solid" : "outline"}>
                          v{v.version}
                        </Badge>
                        <VStack gap="x0_5" minWidth="0" flexGrow={1}>
                          {isCurrent ? (
                            <Text textStyle="t4Bold" color="fg.neutral" maxLines={1}>
                              {v.title} (현재)
                            </Text>
                          ) : (
                            <Link className="bp-link" to={`/assessments/${v.assessment_id}`} style={{ minWidth: 0 }}>
                              <Text textStyle="t4Medium" color="fg.brand" maxLines={1}>
                                {v.title}
                              </Text>
                            </Link>
                          )}
                          <Text textStyle="t2Regular" color="fg.neutralSubtle">
                            {formatDateTime(v.created_at)}
                          </Text>
                        </VStack>
                      </HStack>
                      <StatusBadge status={v.status} />
                    </HStack>
                  </li>
                );
              })}
            </VStack>
          </Card>

          {versions.value.length < 2 ? (
            <Card>
              <EmptyState
                title="비교할 다른 버전이 없어요"
                description="보완 우선순위를 반영해 다시 검증하면 이전 버전과 비교할 수 있어요."
                action={reassess}
              />
            </Card>
          ) : (
            <Card>
              <VStack gap="x4">
                <VStack gap="x2">
                  <Text textStyle="t4Bold" color="fg.neutral">
                    v{assessment.version}과 비교할 버전
                  </Text>
                  <div className="bp-chip-scroll">
                    <ChipTabs.Root
                      variant="neutralOutline"
                      size="medium"
                      value={targetId ?? undefined}
                      onValueChange={setTargetId}
                    >
                      <ChipTabs.List aria-label="비교할 버전">
                        {versions.value
                          .filter((v) => v.assessment_id !== assessment.assessment_id)
                          .map((v) => (
                            <ChipTabs.Trigger key={v.assessment_id} value={v.assessment_id}>
                              v{v.version}
                            </ChipTabs.Trigger>
                          ))}
                      </ChipTabs.List>
                    </ChipTabs.Root>
                  </div>
                </VStack>
                {other?.state === "loading" && <Skeleton radius="16" height="200px" width="full" />}
                {other?.state === "error" && (
                  <Callout tone="critical" prefixIcon={<IconExclamationmarkCircleFill />} description={other.message} />
                )}
                {other?.state === "ok" && <CompareTables current={assessment} other={other.value} />}
              </VStack>
            </Card>
          )}
        </>
      )}
    </VStack>
  );
}
