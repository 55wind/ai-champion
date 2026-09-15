import { Box, HStack, Text, VStack } from "@seed-design/react";
import type { ImprovementItem } from "../../api/types";
import { Card, EmptyState, SectionHeader, Tag } from "../common";
import { Callout } from "../seed/callout";
import { IconInfoCircleFill } from "../seed/icons";

export function ImprovementsSection({ improvements }: { improvements: ImprovementItem[] }) {
  const sorted = [...improvements].sort((a, b) => a.priority - b.priority);
  return (
    <VStack gap="x4">
      <SectionHeader
        title="보완 우선순위"
        description="점수를 올릴 가능성이 큰 부족 자료와 확인할 항목이에요."
      />
      <Callout
        tone="neutral"
        prefixIcon={<IconInfoCircleFill />}
        description="브레인파트너는 새 해결책이나 대체 아이디어를 제안하지 않아요. 판단 근거에서 비어 있는 부분만 알려드려요."
      />
      {sorted.length === 0 ? (
        <Card>
          <EmptyState title="보완할 항목이 없어요" />
        </Card>
      ) : (
        <VStack as="ol" gap="x3" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {sorted.map((item) => (
            <li key={`${item.priority}-${item.target}`}>
              <Card>
                <HStack gap="x4" align="flex-start">
                  <Box
                    bg={item.priority === 1 ? "bg.brandSolid" : "bg.neutralWeak"}
                    color={item.priority === 1 ? "palette.staticWhite" : "fg.neutralMuted"}
                    borderRadius="full"
                    width="32px"
                    height="32px"
                    display="flex"
                    alignItems="center"
                    justifyContent="center"
                    flexShrink={0}
                  >
                    <Text textStyle="t4Bold" color="inherit" aria-label={`우선순위 ${item.priority}`}>
                      {item.priority}
                    </Text>
                  </Box>
                  <VStack gap="x3" minWidth="0" flexGrow={1}>
                    <Box>
                      <Tag tone="brand">{item.target}</Tag>
                    </Box>
                    <VStack gap="x1">
                      <Text textStyle="t3Bold" color="fg.neutralMuted">
                        부족한 근거
                      </Text>
                      <Text as="p" textStyle="t4Regular" color="fg.neutral">
                        {item.gap}
                      </Text>
                    </VStack>
                    <VStack gap="x1">
                      <Text textStyle="t3Bold" color="fg.neutralMuted">
                        확인할 항목
                      </Text>
                      <Text as="p" textStyle="t4Regular" color="fg.neutral">
                        {item.verification}
                      </Text>
                    </VStack>
                  </VStack>
                </HStack>
              </Card>
            </li>
          ))}
        </VStack>
      )}
    </VStack>
  );
}
