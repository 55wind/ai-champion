import { Badge, Box, HStack, Text, VStack, type BoxProps } from "@seed-design/react";
import type { ReactNode } from "react";
import type { AssessmentStatus, JudgmentLabel } from "../api/types";
import {
  JUDGMENT_DESCRIPTION,
  JUDGMENT_LABEL,
  JUDGMENT_TONE,
  RUBRIC_DESCRIPTION,
  RUBRIC_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
} from "../lib/labels";

/** 둥근 카드 컨테이너 (Seed Box + 토큰) */
export function Card({ children, ...props }: BoxProps & { children?: ReactNode }) {
  return (
    <Box
      bg="bg.layerDefault"
      borderColor="stroke.neutralMuted"
      borderWidth={1}
      borderRadius="r4"
      padding={{ base: "x4", md: "x5" }}
      {...props}
    >
      {children}
    </Box>
  );
}

export function SectionHeader({
  title,
  description,
  suffix,
}: {
  title: ReactNode;
  description?: ReactNode;
  suffix?: ReactNode;
}) {
  return (
    <HStack justify="space-between" align="flex-start" gap="x3" wrap>
      <VStack gap="x1" flexGrow={1} minWidth="0">
        <Text as="h2" textStyle="t6Bold" color="fg.neutral">
          {title}
        </Text>
        {description && (
          <Text as="p" textStyle="t4Regular" color="fg.neutralMuted">
            {description}
          </Text>
        )}
      </VStack>
      {suffix}
    </HStack>
  );
}

export function StatusBadge({ status, size = "medium" }: { status: AssessmentStatus; size?: "medium" | "large" }) {
  return (
    <Badge tone={STATUS_TONE[status]} variant="weak" size={size}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/** 공모전 심사항목의 근거 충실도 배지(QA L9) */
export function RubricBadge({ label }: { label: JudgmentLabel }) {
  const tone = label === "conflicting" ? "warning" : label === "confirmed" ? "positive" : label === "possible" ? "informative" : "neutral";
  return (
    <Badge tone={tone} variant="weak" size="medium" title={RUBRIC_DESCRIPTION[label]}>
      {RUBRIC_LABEL[label] ?? label}
    </Badge>
  );
}

export function JudgmentBadge({ label, size = "medium" }: { label: JudgmentLabel; size?: "medium" | "large" }) {
  const tone = JUDGMENT_TONE[label] ?? "neutral";
  return (
    <Badge
      tone={tone}
      variant={label === "confirmed" || label === "search_incomplete" ? "solid" : "weak"}
      size={size}
      title={JUDGMENT_DESCRIPTION[label]}
    >
      {JUDGMENT_LABEL[label] ?? label}
    </Badge>
  );
}

/** 라벨 + 값 한 줄 */
export function KeyValue({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <HStack gap="x2" align="flex-start" wrap>
      <Text textStyle="t3Medium" color="fg.neutralSubtle" style={{ minWidth: "5.5em" }}>
        {label}
      </Text>
      <Text textStyle="t3Regular" color="fg.neutralMuted" style={{ flex: 1, minWidth: 0, wordBreak: "break-word" }}>
        {children}
      </Text>
    </HStack>
  );
}

export function BulletList({ items, empty }: { items: ReactNode[]; empty?: ReactNode }) {
  if (items.length === 0) {
    return empty ? (
      <Text as="p" textStyle="t4Regular" color="fg.neutralSubtle">
        {empty}
      </Text>
    ) : null;
  }
  return (
    <ul className="bp-list">
      {items.map((item, i) => (
        <li key={i}>
          <Text textStyle="t4Regular" color="fg.neutral">
            {item}
          </Text>
        </li>
      ))}
    </ul>
  );
}

/** 인용 구간 표시 */
export function Quote({ children }: { children: ReactNode }) {
  return (
    <Box
      as="blockquote"
      bg="bg.neutralWeak"
      borderRadius="r2"
      paddingX="x3"
      paddingY="x2"
      margin={0}
      className="bp-quote"
    >
      <Text textStyle="t3Regular" color="fg.neutralMuted" whiteSpace="pre-wrap">
        {children}
      </Text>
    </Box>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <VStack align="center" gap="x2" paddingY="x10" paddingX="x4">
      <Text textStyle="t5Bold" color="fg.neutral" align="center">
        {title}
      </Text>
      {description && (
        <Text as="p" textStyle="t4Regular" color="fg.neutralMuted" align="center">
          {description}
        </Text>
      )}
      {action && <Box pt="x3">{action}</Box>}
    </VStack>
  );
}

/** 긴 텍스트용 태그 (Seed Badge 는 최대 폭이 7.5rem 이라 말줄임됨) */
export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "brand" | "informative" }) {
  const color = tone === "brand" ? "fg.brand" : tone === "informative" ? "fg.informative" : "fg.neutralMuted";
  const border = tone === "brand" ? "stroke.brandWeak" : tone === "informative" ? "stroke.informativeWeak" : "stroke.neutralWeak";
  return (
    <Box as="span" display="inline-flex" borderWidth={1} borderColor={border} borderRadius="r1_5" paddingX="x2" paddingY="x0_5">
      <Text textStyle="t2Medium" color={color}>
        {children}
      </Text>
    </Box>
  );
}

export function ChipList({ items, tone = "neutral" }: { items: string[]; tone?: "neutral" | "brand" | "informative" }) {
  if (items.length === 0) return <Text textStyle="t3Regular" color="fg.neutralSubtle">-</Text>;
  return (
    <HStack gap="x1_5" wrap>
      {items.map((t) => (
        <Tag key={t} tone={tone}>
          {t}
        </Tag>
      ))}
    </HStack>
  );
}
