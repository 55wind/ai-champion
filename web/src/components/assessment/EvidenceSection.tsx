import { Badge, Box, HStack, SuffixIcon, Text, VStack } from "@seed-design/react";
import type { Evidence, SourceType } from "../../api/types";
import { isMockApiActive } from "../../lib/demoSession";
import { formatDate, formatDateTime, isSafeHttpUrl } from "../../lib/format";
import {
  ACCESS_STATUS_LABEL,
  axisText,
  SOURCE_TYPE_LONG_LABEL,
  SOURCE_TYPE_ORDER,
  VERIFICATION_LABEL,
  VERIFICATION_TONE,
} from "../../lib/labels";
import { Card, EmptyState, Quote, SectionHeader } from "../common";
import { Callout } from "../seed/callout";
import { IconArrowUpRightLine, IconExclamationmarkCircleFill } from "../seed/icons";

export function VerificationBadge({ status }: { status: Evidence["verification_status"] }) {
  return (
    <Badge tone={VERIFICATION_TONE[status]} variant={status === "failed" ? "solid" : "weak"}>
      {VERIFICATION_LABEL[status] ?? status}
    </Badge>
  );
}

export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  // 체험 모드의 근거 주소는 example.com 예시값이라 열면 빈 페이지가 뜬다.
  // 링크처럼 보이지 않게 두고, 왜 못 여는지 함께 알린다.
  if (isMockApiActive()) {
    return (
      <Text as="span" textStyle="t3Regular" color="fg.neutralSubtle">
        {children}
        <span aria-hidden> (예시)</span>
        <span className="bp-sr">체험 모드의 예시 주소라 실제 문서로 이어지지 않아요.</span>
      </Text>
    );
  }
  if (!isSafeHttpUrl(href)) {
    return (
      <Text textStyle="t3Regular" color="fg.neutralSubtle">
        {children}
      </Text>
    );
  }
  return (
    <a className="bp-link" href={href} target="_blank" rel="noopener noreferrer">
      <HStack as="span" gap="x0_5" align="center" style={{ display: "inline-flex" }}>
        <Text textStyle="t3Medium" color="fg.brand">
          {children}
        </Text>
        <SuffixIcon svg={<IconArrowUpRightLine width={14} height={14} />} />
      </HStack>
    </a>
  );
}

function AxisRow({ label, axes, tone }: { label: string; axes: string[]; tone: "warning" | "positive" }) {
  if (axes.length === 0) return null;
  return (
    <HStack gap="x2" align="center" wrap>
      <Text textStyle="t2Medium" color="fg.neutralSubtle" style={{ minWidth: "3.5em" }}>
        {label}
      </Text>
      {axes.map((a) => (
        <Badge key={a} tone={tone} variant="outline">
          {axisText(a)}
        </Badge>
      ))}
    </HStack>
  );
}

export function EvidenceCard({ ev }: { ev: Evidence }) {
  const quote = ev.supporting_span || ev.snippet;
  return (
    <Card id={`evidence-${ev.evidence_id}`} className="bp-sr-anchor">
      <VStack gap="x3">
        <HStack justify="space-between" align="flex-start" gap="x3">
          <VStack gap="x1" minWidth="0" flexGrow={1}>
            <Text as="h4" textStyle="t5Bold" color="fg.neutral">
              {ev.title || ev.source_identifier}
            </Text>
            <HStack gap="x2" wrap align="center">
              <Text textStyle="t3Regular" color="fg.neutralMuted">
                {ev.source_identifier}
              </Text>
              <Text textStyle="t3Regular" color="fg.neutralSubtle">
                · 공개 {formatDate(ev.published_at)}
              </Text>
              <Text textStyle="t3Regular" color="fg.neutralSubtle">
                · {ev.source_name}
              </Text>
            </HStack>
            {ev.classification_note && (
              <Text textStyle="t2Regular" color="fg.neutralSubtle">
                유형 분류: {ev.classification_note}
              </Text>
            )}
          </VStack>
          <VerificationBadge status={ev.verification_status} />
        </HStack>

        {quote && (
          <VStack gap="x1">
            <Text textStyle="t2Medium" color="fg.neutralSubtle">
              {ev.supporting_span ? "인용 구간" : "검색 스니펫"}
            </Text>
            <Quote>“{quote}”</Quote>
          </VStack>
        )}
        {ev.supporting_span && ev.snippet && ev.snippet !== ev.supporting_span && (
          <Text as="p" textStyle="t3Regular" color="fg.neutralSubtle">
            원문 스니펫: {ev.snippet}
          </Text>
        )}

        <VStack gap="x1_5">
          <AxisRow label="겹치는 축" axes={ev.overlapping_axes} tone="warning" />
          <AxisRow label="다른 축" axes={ev.differing_axes} tone="positive" />
        </VStack>

        {ev.verification_failures.length > 0 && (
          <Callout
            tone={ev.verification_status === "failed" ? "critical" : "neutral"}
            prefixIcon={<IconExclamationmarkCircleFill />}
            title={ev.verification_status === "failed" ? "근거 검증 실패 사유" : "검증 참고"}
            description={ev.verification_failures.join(" / ")}
          />
        )}

        <HStack justify="space-between" align="center" gap="x2" wrap>
          <Text textStyle="t2Regular" color="fg.neutralSubtle">
            {ACCESS_STATUS_LABEL[ev.access_status]} · 수집 {formatDateTime(ev.retrieved_at)}
          </Text>
          <ExternalLink href={ev.url}>원문 보기</ExternalLink>
        </HStack>
      </VStack>
    </Card>
  );
}

export function EvidenceSection({ evidence }: { evidence: Evidence[] }) {
  const groups = SOURCE_TYPE_ORDER.map((t) => ({
    type: t,
    items: evidence.filter((e) => e.source_type === t),
  })).filter(
    // 수상작은 실제 수상 기록을 찾았을 때만 보여준다. 없으면 묶음 자체를 표시하지 않는다.
    (g) => g.type !== "contest" || g.items.length > 0,
  );
  const failed = evidence.filter((e) => e.verification_status === "failed").length;

  return (
    <VStack gap="x5">
      <SectionHeader
        title="유사 사례"
        description="검색 결과 원본에서만 식별자와 링크를 인용해요. 겹치는 축과 다른 축을 함께 확인하세요."
        suffix={
          <HStack gap="x1_5" wrap>
            <Badge tone="neutral" variant="weak">
              총 {evidence.length}건
            </Badge>
            {failed > 0 && (
              <Badge tone="critical" variant="weak">
                검증 실패 {failed}건
              </Badge>
            )}
          </HStack>
        }
      />
      {evidence.length === 0 ? (
        <Card>
          <EmptyState
            title="찾은 유사 사례가 없어요"
            description="검색 결과가 없다는 것이 새롭다는 뜻은 아니에요. ‘불확실성’에서 검색 범위를 확인하세요."
          />
        </Card>
      ) : (
        groups.map(({ type, items }) => (
          <VStack key={type} gap="x3" as="section">
            <HStack gap="x2" align="center">
              <Text as="h3" textStyle="t5Bold" color="fg.neutral">
                {SOURCE_TYPE_LONG_LABEL[type as SourceType]}
              </Text>
              <Text textStyle="t4Regular" color="fg.neutralSubtle">
                {items.length}건
              </Text>
            </HStack>
            {items.length === 0 ? (
              <Box bg="bg.neutralWeak" borderRadius="r3" padding="x4">
                <Text textStyle="t3Regular" color="fg.neutralMuted">
                  이 출처에서 채택된 유사 사례가 없어요.
                </Text>
              </Box>
            ) : (
              items.map((ev) => <EvidenceCard key={ev.evidence_id} ev={ev} />)
            )}
          </VStack>
        ))
      )}
    </VStack>
  );
}
