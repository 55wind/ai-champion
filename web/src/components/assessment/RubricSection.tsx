import { Box, HStack, Text, VStack } from "@seed-design/react";
import type { ContestSource, CriterionEvaluation, JudgeProfile, JudgeReview, RubricSpec } from "../../api/types";
import { formatNumber } from "../../lib/format";
import { SCORE_POLICY_TEXT } from "../../lib/labels";
import { BulletList, Card, EmptyState, Quote, RubricBadge, SectionHeader, Tag } from "../common";
import { Callout } from "../seed/callout";
import { IconExclamationmarkCircleFill, IconInfoCircleFill } from "../seed/icons";
import { ExternalLink } from "./EvidenceSection";

const SOURCE_KIND_LABEL: Record<ContestSource["kind"], string> = {
  upload: "업로드한 요강",
  page: "공고 페이지 본문",
  attachment: "첨부 공고문",
  url_context: "모델이 읽은 페이지",
};

const SEAT_BG = { A: "bg.brandSolid", B: "bg.neutralInverted", C: "bg.informativeSolid" } as const;

function SeatMark({ seat }: { seat: "A" | "B" | "C" }) {
  return (
    <Box
      as="span"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      width="28px"
      height="28px"
      flexShrink={0}
      borderRadius="full"
      bg={SEAT_BG[seat]}
      aria-hidden
    >
      <Text textStyle="t3Bold" color="palette.staticWhite">
        {seat}
      </Text>
    </Box>
  );
}

function JudgeReviewItem({
  review,
  judge,
  weight,
}: {
  review: JudgeReview;
  judge: JudgeProfile | undefined;
  weight: number | null;
}) {
  return (
    <Box bg="bg.neutralWeak" borderRadius="r3" padding="x3">
      <VStack gap="x2">
        <HStack gap="x2_5" align="flex-start" justify="space-between">
          <HStack gap="x2_5" align="flex-start" minWidth="0">
            <SeatMark seat={review.seat} />
            <VStack gap="x0_5" minWidth="0">
              {/* 가상 경력을 붙이지 않는다. 좌석 + 분야명까지만 보여준다. */}
              <Text textStyle="t4Bold" color="fg.neutral">
                {`심사위원 ${review.seat}`}
                {judge?.expertise ? ` · ${judge.expertise}` : ""}
              </Text>
              {judge?.perspective && (
                <Text textStyle="t2Regular" color="fg.neutralMuted">
                  {judge.perspective}
                </Text>
              )}
            </VStack>
          </HStack>
          <HStack gap="x1_5" align="center" flexShrink={0}>
            {weight !== null && review.score !== null && (
              <Text textStyle="t4Bold" color="fg.neutral">
                {formatNumber(review.score)}
              </Text>
            )}
            <RubricBadge label={review.label} />
          </HStack>
        </HStack>
        {review.rationale && (
          <Text as="p" textStyle="t3Regular" color="fg.neutral">
            {review.rationale}
          </Text>
        )}
        {judge && judge.focus_points.length > 0 && (
          <HStack gap="x1_5" wrap>
            {judge.focus_points.map((f, i) => (
              <Tag key={i}>{f}</Tag>
            ))}
          </HStack>
        )}
      </VStack>
    </Box>
  );
}

const STORAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/i;

/** 업로드 파일은 원래 이름만 보여준다. 과거 기록에 남은 저장 경로의 내부 ID는 숨긴다. */
function sourceTitle(s: ContestSource): string {
  return s.kind === "upload" && STORAGE_ID.test(s.title ?? "") ? "" : (s.title ?? "");
}

function ContestSources({ spec }: { spec: RubricSpec }) {
  const sources = spec.sources ?? [];
  if (sources.length === 0) return null;
  return (
    <Card>
      <VStack gap="x2">
        <Text textStyle="t4Bold" color="fg.neutral">
          요강을 찾은 곳
        </Text>
        {sources.map((s, i) => (
          <HStack key={i} gap="x2" align="center" justify="space-between" wrap>
            <VStack gap="x0_5" minWidth="0" flexGrow={1}>
              <Text textStyle="t3Medium" color={s.status === "used" ? "fg.neutral" : "fg.neutralSubtle"}>
                {SOURCE_KIND_LABEL[s.kind]} {sourceTitle(s) ? `· ${sourceTitle(s)}` : ""}
              </Text>
              {s.note && (
                <Text textStyle="t2Regular" color="fg.neutralSubtle">
                  {s.note}
                </Text>
              )}
            </VStack>
            <HStack gap="x2" align="center">
              <Tag tone={s.status === "used" ? "brand" : "neutral"}>{s.status === "used" ? "사용" : s.status === "failed" ? "읽기 실패" : "제외"}</Tag>
              {s.kind !== "upload" && <ExternalLink href={s.url}>원문</ExternalLink>}
            </HStack>
          </HStack>
        ))}
      </VStack>
    </Card>
  );
}

function ScoreBar({ score, weight }: { score: number; weight: number }) {
  const pct = Math.max(0, Math.min(100, (score / weight) * 100));
  return (
    <Box
      height="6px"
      width="full"
      bg="bg.neutralWeak"
      borderRadius="full"
      overflowX="hidden"
      role="img"
      aria-label={`${score} / ${weight}점`}
    >
      <Box height="full" bg="bg.brandSolid" borderRadius="full" style={{ width: `${pct}%` }} />
    </Box>
  );
}

function CriterionCard({
  c,
  weighted,
  panel,
}: {
  c: CriterionEvaluation;
  weighted: boolean;
  panel: Map<string, JudgeProfile>;
}) {
  const hasWeight = weighted && c.weight !== null;
  const evaluatorEntries = Object.entries(c.evaluator_scores);
  const reviews = c.reviews ?? [];
  return (
    <Card>
      <VStack gap="x3">
        <HStack justify="space-between" align="flex-start" gap="x3" wrap>
          <VStack gap="x1" minWidth="0" flexGrow={1}>
            <Text as="h3" textStyle="t5Bold" color="fg.neutral">
              {c.criterion}
            </Text>
            {(hasWeight || reviews.length > 0) && (
              <Text textStyle="t3Regular" color="fg.neutralSubtle">
                {[
                  hasWeight ? `공식 배점 ${formatNumber(c.weight)}점` : null,
                  hasWeight && c.weight_share != null ? `비중 ${Math.round(c.weight_share * 100)}%` : null,
                  reviews.length > 0 ? `심사위원 ${c.panel_size || reviews.length}명` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            )}
          </VStack>
          <HStack gap="x2" align="center">
            {hasWeight && (
              <Text textStyle="t6Bold" color={c.score === null ? "fg.neutralSubtle" : "fg.neutral"}>
                {c.score === null ? "채점 보류" : `${formatNumber(c.score)} / ${formatNumber(c.weight)}`}
              </Text>
            )}
            <RubricBadge label={c.label} />
          </HStack>
        </HStack>
        {hasWeight && c.score !== null && c.weight ? <ScoreBar score={c.score} weight={c.weight} /> : null}

        {c.quoted_text && (
          <VStack gap="x1">
            <Text textStyle="t2Medium" color="fg.neutralSubtle">
              요강 원문
            </Text>
            <Quote>“{c.quoted_text}”</Quote>
          </VStack>
        )}

        {c.deductions.length > 0 && (
          <VStack gap="x1">
            <Text textStyle="t3Bold" color="fg.critical">
              감점 근거
            </Text>
            <BulletList items={c.deductions} />
          </VStack>
        )}
        {c.missing_evidence.length > 0 && (
          <VStack gap="x1">
            <Text textStyle="t3Bold" color="fg.warning">
              부족한 증거
            </Text>
            <BulletList items={c.missing_evidence} />
          </VStack>
        )}

        {reviews.length > 0 && (
          <VStack gap="x2">
            <Text textStyle="t3Bold" color="fg.neutral">
              심사위원별 독립 심사
            </Text>
            {reviews.map((r) => (
              <JudgeReviewItem
                key={r.judge_id}
                review={r}
                judge={panel.get(r.judge_id)}
                weight={hasWeight ? c.weight : null}
              />
            ))}
          </VStack>
        )}

        {hasWeight && reviews.length === 0 && evaluatorEntries.length > 0 && (
          <HStack gap="x2" align="center" wrap>
            <Text textStyle="t2Medium" color="fg.neutralSubtle">
              평가자별 점수
            </Text>
            {evaluatorEntries.map(([k, v]) => (
              <Tag key={k}>
                {k}: {v === null ? "-" : formatNumber(v)}
              </Tag>
            ))}
          </HStack>
        )}
      </VStack>
    </Card>
  );
}

export function RubricSection({
  rubricSpec,
  evaluation,
  judgePanel = [],
}: {
  rubricSpec: RubricSpec | null;
  evaluation: CriterionEvaluation[];
  judgePanel?: JudgeProfile[];
}) {
  const panel = new Map(judgePanel.map((j) => [j.judge_id, j]));
  if (!rubricSpec && evaluation.length === 0) {
    return (
      <VStack gap="x4">
        <SectionHeader title="공모전 모의 평가" />
        <Card>
          <EmptyState
            title="공모전 정보가 입력되지 않았어요"
            description="공모전 공고 URL이나 요강 파일을 넣고 다시 검증하면 공식 심사 기준으로 모의 평가해요."
          />
        </Card>
      </VStack>
    );
  }

  const weighted = !!rubricSpec?.has_official_weights;
  const scored = evaluation.filter((c) => c.weight !== null && c.score !== null);
  const allScored = weighted && evaluation.length > 0 && scored.length === evaluation.length;
  const total = scored.reduce((s, c) => s + (c.score ?? 0), 0);
  const totalWeight = evaluation.reduce((s, c) => s + (c.weight ?? 0), 0);

  return (
    <VStack gap="x4">
      <SectionHeader
        title="공모전 모의 평가"
        description={rubricSpec?.contest_title || "공모전 공식 심사 기준에 따른 항목별 평가"}
      />

      {weighted ? (
        <Callout
          tone="informative"
          prefixIcon={<IconInfoCircleFill />}
          title="공식 배점 기준"
          description={`요강에 명시된 심사항목과 배점만 사용했어요. ${SCORE_POLICY_TEXT} 실제 심사 결과를 보장하지 않으며, 수상 가능성은 예측하지 않아요.`}
        />
      ) : (
        <Callout
          tone="warning"
          prefixIcon={<IconExclamationmarkCircleFill />}
          title="비가중 체크리스트"
          description="요강에서 공식 배점을 찾지 못했어요. 유사 공모전의 배점을 추정하지 않고, 항목별 충족 여부만 보여드려요."
        />
      )}

      {judgePanel.length > 0 && (
        <Text as="p" textStyle="t3Regular" color="fg.neutralMuted">
          요강의 심사항목마다 원문 문구에 맞춰 관점이 다른 심사위원을 구성했어요. 배점 비중이 상대적으로 큰 항목은 3명, 나머지는
          2명이 서로의 결과를 보지 않고 자기 항목만 심사해요. 심사위원 간 점수 차가 총 배점의 5% 이상이면 배점이 큰 항목부터
          다시 심사하고, 그래도 남는 차이는 &lsquo;평가 상충&rsquo;으로 표시해요. 심사위원은 AI가 맡는 평가 관점이라 경력이나 소속이
          없어요. 어느 분야를 보는 자리인지까지만 표시해요.
        </Text>
      )}

      {rubricSpec && rubricSpec.quotes_verified_against_original === false && (
        <Callout
          tone="warning"
          prefixIcon={<IconExclamationmarkCircleFill />}
          title="요강 원문 대조 제한"
          description="공모전 페이지를 직접 수집하지 못해 모델이 읽은 텍스트로 심사기준을 구성했어요. 공식 요강 파일을 업로드하면 더 정확해요."
        />
      )}
      {rubricSpec && <ContestSources spec={rubricSpec} />}

      {allScored && (
        <Card>
          <VStack gap="x2">
            <HStack justify="space-between" align="center">
              <Text textStyle="t4Medium" color="fg.neutralMuted">
                공식 배점 기준 모의 합계
              </Text>
              <Text textStyle="t7Bold" color="fg.neutral">
                {formatNumber(total)} / {formatNumber(totalWeight)}점
              </Text>
            </HStack>
            <ScoreBar score={total} weight={totalWeight || 1} />
            <Text textStyle="t2Regular" color="fg.neutralSubtle">
              반올림된 항목별 모의 점수의 단순 합이며, 아이디어의 유일성이나 수상 확률을 뜻하지 않아요. 배지는 점수와 별개로
              판단 근거가 얼마나 충분한지를 뜻해요.
            </Text>
          </VStack>
        </Card>
      )}
      {weighted && !allScored && evaluation.length > 0 && (
        <Text as="p" textStyle="t3Regular" color="fg.neutralSubtle">
          근거 부족으로 채점을 보류한 항목이 {evaluation.length - scored.length}개 있어 합계를 표시하지 않아요.
        </Text>
      )}

      {evaluation.length === 0 ? (
        <Card>
          <EmptyState title="평가 결과가 없어요" description="요강에서 심사항목을 추출하지 못했습니다." />
        </Card>
      ) : (
        evaluation.map((c, i) => (
          <CriterionCard key={`${c.criterion}-${i}`} c={c} weighted={weighted} panel={panel} />
        ))
      )}

      {rubricSpec && (rubricSpec.submission_requirements.length > 0 || rubricSpec.eligibility.length > 0) && (
        <Card>
          <VStack gap="x4">
            {rubricSpec.submission_requirements.length > 0 && (
              <VStack gap="x1_5">
                <Text textStyle="t4Bold" color="fg.neutral">
                  제출 요건
                </Text>
                <BulletList items={rubricSpec.submission_requirements} />
              </VStack>
            )}
            {rubricSpec.eligibility.length > 0 && (
              <VStack gap="x1_5">
                <Text textStyle="t4Bold" color="fg.neutral">
                  참가 자격
                </Text>
                <BulletList items={rubricSpec.eligibility} />
              </VStack>
            )}
          </VStack>
        </Card>
      )}
    </VStack>
  );
}
