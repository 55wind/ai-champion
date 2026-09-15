import { ActionButton, Badge, Box, Grid, HStack, PrefixIcon, Skeleton, Text, VStack } from "@seed-design/react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { listAssessments } from "../api/client";
import type { AssessmentSummary } from "../api/types";
import { Card, EmptyState, SectionHeader, StatusBadge } from "../components/common";
import { Callout } from "../components/seed/callout";
import { IconExclamationmarkCircleFill, IconPlusLine } from "../components/seed/icons";
import { formatDateTime } from "../lib/format";

const VALUES = [
  { title: "근거 기반 판단", body: "특허·논문·제품·과거 수상작 원문에서 찾은 근거만 인용하고, 검증 실패도 숨기지 않아요." },
  { title: "출처별로 따로", body: "특허 유사성과 시장 중복을 하나의 '유일성 점수'로 합치지 않아요." },
  { title: "공식 기준으로 모의 평가", body: "공모전 요강의 실제 심사항목·배점으로만 평가하고, 수상 확률은 예측하지 않아요." },
];

export function HomePage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<AssessmentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await listAssessments();
      setItems(next);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "목록을 불러오지 못했습니다.");
      setItems((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    listAssessments()
      .then((next) => {
        if (!cancelled) setItems(next);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "목록을 불러오지 못했습니다.");
        setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const hasRunning = items?.some((i) => i.status === "queued" || i.status === "running");
  useEffect(() => {
    if (!hasRunning) return;
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [hasRunning, load]);

  return (
    <VStack gap={{ base: "x6", md: "x8" }}>
      <Card padding={{ base: "x5", md: "x8" }}>
        <VStack gap="x5">
          <VStack gap="x2">
            <Text textStyle="t3Bold" color="fg.brand">
              근거 기반 아이디어 판단 · 공모전 사전평가
            </Text>
            <Text as="h1" textStyle="t8Bold" color="fg.neutral">
              이미 가진 아이디어를
              <br />
              근거로 냉정하게 판단해 드려요
            </Text>
            <Text as="p" textStyle="t4Regular" color="fg.neutralMuted">
              브레인파트너는 아이디어를 대신 만들지 않습니다. 유사 사례와 공모전 심사 기준에 비춰 겹치는 부분,
              부족한 근거, 보완 우선순위를 알려드려요.
            </Text>
          </VStack>
          <HStack gap="x3" wrap>
            <ActionButton variant="brandSolid" size="large" onClick={() => navigate("/new")}>
              <PrefixIcon svg={<IconPlusLine />} />새 검증 시작
            </ActionButton>
          </HStack>
          <Grid columns={{ base: 1, md: 3 }} gap="x3">
            {VALUES.map((v) => (
              <Box key={v.title} bg="bg.neutralWeak" borderRadius="r3" padding="x4">
                <VStack gap="x1">
                  <Text textStyle="t4Bold" color="fg.neutral">
                    {v.title}
                  </Text>
                  <Text textStyle="t3Regular" color="fg.neutralMuted">
                    {v.body}
                  </Text>
                </VStack>
              </Box>
            ))}
          </Grid>
        </VStack>
      </Card>

      <VStack gap="x4">
        <SectionHeader
          title="내 검증"
          description="같은 아이디어를 보완해 다시 검증하면 버전으로 쌓여요."
        />
        {error && (
          <Callout
            tone="critical"
            prefixIcon={<IconExclamationmarkCircleFill />}
            title="목록을 불러오지 못했어요"
            description={error}
            linkProps={{ children: "다시 시도", onClick: () => void load() }}
          />
        )}
        {items === null ? (
          <VStack gap="x3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} radius="16" height="84px" width="full" />
            ))}
          </VStack>
        ) : items.length === 0 && !error ? (
          <Card>
            <EmptyState
              title="아직 검증한 아이디어가 없어요"
              description="아이디어 설명과 공모전 요강을 입력하면 유사 사례와 모의 평가 결과를 받아볼 수 있어요."
              action={
                <ActionButton variant="brandSolid" onClick={() => navigate("/new")}>
                  첫 검증 시작하기
                </ActionButton>
              }
            />
          </Card>
        ) : (
          <VStack as="ul" gap="x3" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {items.map((item) => (
              <li key={item.assessment_id}>
                <Link to={`/assessments/${item.assessment_id}`} className="bp-card-link">
                  <Card>
                    <HStack justify="space-between" align="center" gap="x3">
                      <VStack gap="x1" minWidth="0" flexGrow={1}>
                        <HStack gap="x2" align="center" minWidth="0">
                          <Text textStyle="t5Bold" color="fg.neutral" maxLines={1}>
                            {item.title}
                          </Text>
                          <Badge tone="neutral" variant="outline">
                            v{item.version}
                          </Badge>
                        </HStack>
                        <Text textStyle="t3Regular" color="fg.neutralSubtle">
                          {formatDateTime(item.created_at)}
                        </Text>
                      </VStack>
                      <StatusBadge status={item.status} />
                    </HStack>
                  </Card>
                </Link>
              </li>
            ))}
          </VStack>
        )}
      </VStack>
    </VStack>
  );
}
