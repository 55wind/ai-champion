import { Badge, Box, HStack, Text, VStack } from "@seed-design/react";
import type { Evidence, Judgment, JudgmentLabel } from "../../api/types";
import { formatNumber } from "../../lib/format";
import {
  axisText,
  JUDGMENT_DESCRIPTION,
  JUDGMENT_LABEL_ORDER,
  judgmentLabelText,
} from "../../lib/labels";
import { Card, EmptyState, JudgmentBadge, SectionHeader, Tag } from "../common";
import { Callout } from "../seed/callout";
import { IconInfoCircleFill } from "../seed/icons";
import { ExternalLink, VerificationBadge } from "./EvidenceSection";

function EvidenceRefs({
  title,
  ids,
  byId,
}: {
  title: string;
  ids: string[];
  byId: Map<string, Evidence>;
}) {
  if (ids.length === 0) return null;
  return (
    <VStack gap="x1_5">
      <Text textStyle="t2Medium" color="fg.neutralSubtle">
        {title}
      </Text>
      <VStack gap="x1_5">
        {ids.map((id) => {
          const ev = byId.get(id);
          if (!ev) {
            return (
              <Text key={id} textStyle="t3Regular" color="fg.neutralSubtle">
                {id} (목록에 없는 근거)
              </Text>
            );
          }
          return (
            <HStack
              key={id}
              gap="x2"
              align="center"
              justify="space-between"
              bg="bg.neutralWeak"
              borderRadius="r2"
              paddingX="x3"
              paddingY="x2"
              wrap
            >
              <VStack gap="x0_5" minWidth="0" flexGrow={1} style={{ flexBasis: 200 }}>
                <Text textStyle="t3Medium" color="fg.neutral" maxLines={2}>
                  {ev.title || ev.source_identifier}
                </Text>
                <Text textStyle="t2Regular" color="fg.neutralSubtle">
                  {ev.source_identifier}
                </Text>
              </VStack>
              <HStack gap="x2" align="center">
                <VerificationBadge status={ev.verification_status} />
                <ExternalLink href={ev.url}>원문</ExternalLink>
              </HStack>
            </HStack>
          );
        })}
      </VStack>
    </VStack>
  );
}

export function EvaluatorLabels({ labels }: { labels: Record<string, string> }) {
  const entries = Object.entries(labels);
  if (entries.length === 0) return null;
  const distinct = new Set(entries.map(([, v]) => v)).size;
  return (
    <HStack gap="x2" align="center" wrap>
      <Text textStyle="t2Medium" color="fg.neutralSubtle">
        평가자별 판단
      </Text>
      {distinct > 1 && (
        <Badge tone="warning" variant="solid">
          평가자 불일치
        </Badge>
      )}
      {entries.map(([evaluator, label]) => (
        <Tag key={evaluator}>
          {evaluator}: {judgmentLabelText(label)}
        </Tag>
      ))}
    </HStack>
  );
}

export function JudgmentsSection({ judgments, evidence }: { judgments: Judgment[]; evidence: Evidence[] }) {
  const byId = new Map(evidence.map((e) => [e.evidence_id, e]));

  return (
    <VStack gap="x4">
      <SectionHeader
        title="출처별 판단"
        description="특허 문헌의 존재는 제품 출시를, 제품의 존재는 특허법상 신규성을 뜻하지 않아요. 그래서 판단을 하나의 점수로 합치지 않아요."
      />
      <Callout
        tone="neutral"
        prefixIcon={<IconInfoCircleFill />}
        description={
          <HStack as="span" gap="x1_5" wrap align="center">
            {JUDGMENT_LABEL_ORDER.map((l: JudgmentLabel) => (
              <span key={l} title={JUDGMENT_DESCRIPTION[l]}>
                <JudgmentBadge label={l} />
              </span>
            ))}
          </HStack>
        }
      />
      {judgments.length === 0 ? (
        <Card>
          <EmptyState title="판단 결과가 없어요" />
        </Card>
      ) : (
        judgments.map((j, i) => (
          <Card key={`${j.axis}-${i}`}>
            <VStack gap="x3">
              <HStack justify="space-between" align="center" gap="x3" wrap>
                <Text as="h3" textStyle="t5Bold" color="fg.neutral">
                  {axisText(j.axis)}
                </Text>
                <HStack gap="x2" align="center">
                  {j.score !== null && (
                    <Text textStyle="t4Bold" color="fg.neutral">
                      {formatNumber(j.score)}점
                    </Text>
                  )}
                  <JudgmentBadge label={j.label} size="large" />
                </HStack>
              </HStack>
              <Text as="p" textStyle="t2Regular" color="fg.neutralSubtle">
                {JUDGMENT_DESCRIPTION[j.label]}
              </Text>
              {j.rationale && (
                <Text as="p" textStyle="t4Regular" color="fg.neutral" whiteSpace="pre-wrap">
                  {j.rationale}
                </Text>
              )}
              <EvidenceRefs title="뒷받침 근거" ids={j.evidence_ids} byId={byId} />
              <EvidenceRefs title="반대 근거" ids={j.counterevidence_ids} byId={byId} />
              <Box>
                <EvaluatorLabels labels={j.evaluator_labels} />
              </Box>
            </VStack>
          </Card>
        ))
      )}
    </VStack>
  );
}
