import { Badge, Box, Divider, Grid, HStack, Text, VStack } from "@seed-design/react";
import type { Assessment } from "../../api/types";
import { formatDate } from "../../lib/format";
import { IDEA_AXES, SCOPE_LABEL } from "../../lib/labels";
import { BulletList, Card, ChipList, EmptyState, KeyValue, SectionHeader } from "../common";
import { Callout } from "../seed/callout";
import { IconExclamationmarkCircleFill, IconInfoCircleFill } from "../seed/icons";

export function IdeaSpecSection({ assessment }: { assessment: Assessment }) {
  const spec = assessment.idea_spec;
  const req = assessment.request;

  return (
    <VStack gap="x4">
      <Card>
        <VStack gap="x5">
          <SectionHeader
            title="아이디어 구조표"
            description="입력한 아이디어를 5축으로 정리했어요. 내용을 새로 만들지 않고, 모호하거나 빠진 정보는 따로 표시해요."
          />
          {!spec ? (
            <EmptyState title="구조화 결과가 없어요" description="구조화 단계가 완료되지 않았습니다." />
          ) : (
            <VStack gap="x0">
              {IDEA_AXES.map((axis, i) => {
                const value = spec[axis.key];
                return (
                  <Box key={axis.key}>
                    {i > 0 && <Divider />}
                    <Grid columns={{ base: 1, md: "200px 1fr" }} gap={{ base: "x1_5", md: "x4" }} paddingY="x4">
                      <VStack gap="x0_5">
                        <Text textStyle="t4Bold" color="fg.neutral">
                          {axis.label}
                        </Text>
                        <Text textStyle="t2Regular" color="fg.neutralSubtle">
                          {axis.en}
                        </Text>
                      </VStack>
                      <Box minWidth="0">
                        {Array.isArray(value) ? (
                          axis.key === "claims" ? (
                            <BulletList items={value} empty="기재된 차별점이 없어요." />
                          ) : (
                            <ChipList items={value} />
                          )
                        ) : (
                          <Text as="p" textStyle="t4Regular" color={value ? "fg.neutral" : "fg.neutralSubtle"}>
                            {value || "파악되지 않음"}
                          </Text>
                        )}
                      </Box>
                    </Grid>
                  </Box>
                );
              })}
            </VStack>
          )}
          {spec && (spec.user_evidence?.length ?? 0) > 0 && (
            <Callout
              tone="informative"
              prefixIcon={<IconInfoCircleFill />}
              title="사용자 제공 근거 · 외부 검증 안 됨"
              description={
                <VStack gap="x1">
                  <BulletList items={spec.user_evidence ?? []} />
                  <span>
                    입력하신 자료는 판단에 반영하지만, 외부에서 확인되지 않아 이것만으로는 &lsquo;확인됨&rsquo;으로 판단하지 않아요.
                  </span>
                </VStack>
              }
            />
          )}
          {spec && spec.missing_or_ambiguous.length > 0 && (
            <Callout
              tone="warning"
              prefixIcon={<IconExclamationmarkCircleFill />}
              title="모호하거나 빠진 정보"
              description={<BulletList items={spec.missing_or_ambiguous} />}
            />
          )}
        </VStack>
      </Card>

      <Card>
        <VStack gap="x4">
          <SectionHeader title="입력 내용" />
          <VStack gap="x2_5">
            <KeyValue label="설명">
              <span style={{ whiteSpace: "pre-wrap" }}>{req.idea.description}</span>
            </KeyValue>
            <KeyValue label="기준 시점">{formatDate(req.idea.reference_date)}</KeyValue>
            <KeyValue label="팀 상황">{req.idea.team_context || "-"}</KeyValue>
            <KeyValue label="기획서 파일">{req.idea.optional_file ? req.idea.optional_file_name || "첨부됨" : "-"}</KeyValue>
            <KeyValue label="공모전 URL">
              {req.contest?.url ? (
                <a className="bp-link" href={req.contest.url} target="_blank" rel="noopener noreferrer">
                  {req.contest.url}
                </a>
              ) : (
                "-"
              )}
            </KeyValue>
            <KeyValue label="요강 파일">{req.contest?.file ? req.contest.file_name || "첨부됨" : "-"}</KeyValue>
            <KeyValue label="분석 범위">
              <HStack as="span" gap="x1" wrap>
                {(req.analysis_scope ?? []).map((s) => (
                  <Badge key={s} tone="neutral" variant="weak">
                    {SCOPE_LABEL[s] ?? s}
                  </Badge>
                ))}
              </HStack>
            </KeyValue>
          </VStack>
        </VStack>
      </Card>
    </VStack>
  );
}
