import { ActionButton, Grid, HStack, PrefixIcon, Skeleton, Text, VStack } from "@seed-design/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getBlockSandbox, runBlockSandbox } from "../../api/client";
import type {
  Assessment,
  BlockContribution,
  IdeaAxisKey,
  SandboxBlockState,
  SandboxItem,
  SandboxResult,
  SourceType,
} from "../../api/types";
import { isSafeHttpUrl } from "../../lib/format";
import { SOURCE_TYPE_LABEL, SOURCE_TYPE_ORDER } from "../../lib/labels";
import { Card, EmptyState, SectionHeader } from "../common";
import { Callout } from "../seed/callout";
import { IconArrowClockwiseLine, IconExclamationmarkCircleFill, IconInfoCircleFill } from "../seed/icons";
import { attachedChips, AXIS_COLOR, type ChipData, initialState, type Layout, rowOf, toRequest } from "./blockLayout";
import { BlockWorkspace } from "./BlockWorkspace";

const AXIS_FULL: Record<IdeaAxisKey, string> = {
  problem: "해결하려는 문제",
  users: "대상 사용자",
  mechanism: "해결 방식",
  technology: "기술 요소",
  claims: "차별점",
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

interface ChipInfo {
  text: string;
  axis: IdeaAxisKey | null;
}

/** 머리 블록에 붙은 줄의 조각 문구만 모아 새 버전 설명으로 쓴다. */
function draftFrom(chips: Record<string, ChipData>, layout: Layout): string {
  return layout.stack
    .flatMap((a) => {
      const on = layout.rows[a].map((id) => chips[id]?.text).filter(Boolean);
      return on.length ? [`${AXIS_FULL[a]}: ${on.join(a === "problem" || a === "mechanism" ? " " : ", ")}`] : [];
    })
    .join("\n");
}

export function BlockSandboxSection({ assessment }: { assessment: Assessment }) {
  const navigate = useNavigate();
  const id = assessment.assessment_id;
  const [base, setBase] = useState<SandboxResult | null>(null);
  const [latest, setLatest] = useState<SandboxResult | null>(null);
  const [chips, setChips] = useState<Record<string, ChipData>>({});
  const [layout, setLayout] = useState<Layout | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [computing, setComputing] = useState(false);
  const [filter, setFilter] = useState<SourceType | "all">("all");
  const seq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    getBlockSandbox(id)
      .then((r) => {
        if (cancelled) return;
        setBase(r);
        const init = initialState(r.blocks);
        setChips(init.chips);
        setLayout(init.layout);
        if (r.counts_by_type.patent) setFilter("patent");
      })
      .catch((e: unknown) => !cancelled && setLoadError(e instanceof Error ? e.message : "불러오지 못했어요."));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const request = useMemo(() => (layout ? toRequest(chips, layout) : []), [chips, layout]);
  const requestKey = JSON.stringify(request);
  const initialKey = useMemo(() => {
    if (!base) return "";
    const init = initialState(base.blocks);
    return JSON.stringify(toRequest(init.chips, init.layout));
  }, [base]);
  const changed = !!base && requestKey !== initialKey;

  // 구성이 바뀌면 다시 계산한다(저장된 임베딩 사용, 검색 없음).
  useEffect(() => {
    if (!base) return;
    const mine = ++seq.current;
    if (!changed) return;
    const blocks = JSON.parse(requestKey) as SandboxBlockState[];
    const timer = setTimeout(() => {
      setComputing(true);
      runBlockSandbox(id, { blocks })
        .then((r) => {
          if (mine !== seq.current) return;
          setLatest(r);
          setRunError(null);
        })
        .catch((e: unknown) => {
          if (mine === seq.current) setRunError(e instanceof Error ? e.message : "다시 계산하지 못했어요.");
        })
        .finally(() => mine === seq.current && setComputing(false));
    }, 120);
    return () => clearTimeout(timer);
  }, [requestKey, changed, base, id]);

  const result = changed ? latest ?? base : base;
  const busy = changed && computing;

  if (loadError) {
    return (
      <Callout
        tone="critical"
        prefixIcon={<IconExclamationmarkCircleFill />}
        title="요소별 겹침을 불러오지 못했어요"
        description={loadError}
      />
    );
  }
  if (!base || !result || !layout) {
    return <Skeleton radius="16" height="360px" width="full" />;
  }

  const attached = attachedChips(layout);
  const blockById = new Map<string, ChipInfo>(
    Object.values(chips).map((c) => [c.id, { text: c.text, axis: rowOf(layout, c.id) ?? c.home }]),
  );
  const types = SOURCE_TYPE_ORDER.filter((t) => result.counts_by_type[t]);
  const shown = result.items.filter((it) => filter === "all" || it.source_type === filter);
  const [cur, total] =
    filter === "all" ? [result.count, result.baseline_count] : (result.counts_by_type[filter] ?? [0, 0]);

  const reset = () => {
    const init = initialState(base.blocks);
    setChips(init.chips);
    setLayout(init.layout);
  };

  return (
    <VStack gap="x4">
      <SectionHeader
        title="요소별 겹침"
        description="조각과 줄을 끌어 옮겨 보세요. ‘아이디어’ 블록에 붙은 조각만 계산에 들어가요."
      />
      <Callout tone="neutral" prefixIcon={<IconInfoCircleFill />} description={result.disclaimer} />

      <Grid columns={{ base: 1, lg: "minmax(0, 7fr) minmax(0, 5fr)" }} gap="x4" alignItems="flex-start">
        <Card>
          <VStack gap="x3">
            <HStack justify="space-between" align="center">
              <Text as="h3" textStyle="t5Bold" color="fg.neutral">
                내 아이디어{" "}
                <Text as="span" textStyle="t4Regular" color="fg.neutralSubtle">
                  {attached.size}/{Object.keys(chips).length}
                </Text>
              </Text>
              <ActionButton variant="ghost" size="small" onClick={reset}>
                <PrefixIcon svg={<IconArrowClockwiseLine />} />
                초기화
              </ActionButton>
            </HStack>

            <BlockWorkspace
              chips={chips}
              layout={layout}
              onChange={(c, l) => {
                setChips(c);
                setLayout(l);
              }}
            />

            <HStack justify="flex-end">
              <ActionButton
                variant="neutralSolid"
                size="small"
                onClick={() =>
                  navigate(`/new?parent=${encodeURIComponent(id)}`, {
                    state: { sandboxDraft: draftFrom(chips, layout) },
                  })
                }
                disabled={!changed || attached.size === 0}
              >
                이대로 다시 검증
              </ActionButton>
            </HStack>
          </VStack>
        </Card>

        <Card>
          <VStack gap="x3" aria-busy={busy}>
            <HStack gap="x2" align="flex-end" wrap aria-live="polite">
              <Text textStyle="t3Medium" color="fg.neutralMuted">
                겹치는 사례
              </Text>
              <Text textStyle="t7Bold" color="fg.neutral">
                {cur}건
              </Text>
              <Text textStyle="t3Regular" color="fg.neutralSubtle">
                / {total}건
              </Text>
            </HStack>

            {types.length > 1 && (
              <HStack gap="x1_5" wrap role="group" aria-label="출처 유형">
                <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
                  전체 {result.count}/{result.baseline_count}
                </FilterChip>
                {types.map((t) => {
                  const [c, n] = result.counts_by_type[t] ?? [0, 0];
                  return (
                    <FilterChip key={t} active={filter === t} onClick={() => setFilter(t)}>
                      {SOURCE_TYPE_LABEL[t]} {c}/{n}
                    </FilterChip>
                  );
                })}
              </HStack>
            )}

            {changed && runError && (
              <Callout tone="critical" prefixIcon={<IconExclamationmarkCircleFill />} description={runError} />
            )}

            {shown.length === 0 ? (
              <EmptyState title="유사 사례가 없어요" />
            ) : (
              <ul className="bp-hits" style={{ opacity: busy ? 0.6 : 1 }}>
                {shown.map((it) => (
                  <ItemRow key={it.evidence_id} item={it} blocks={blockById} />
                ))}
              </ul>
            )}
          </VStack>
        </Card>
      </Grid>
    </VStack>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="bp-filter-chip" aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

function ContributionBar({ parts, blocks }: { parts: BlockContribution[]; blocks: Map<string, ChipInfo> }) {
  return (
    <div className="bp-contrib" aria-hidden>
      {parts.map((p) => {
        const b = blocks.get(p.block_id);
        return (
          <span
            key={p.block_id}
            title={`${b?.text ?? p.block_id} ${pct(p.share)}`}
            style={{ width: `${p.share * 100}%`, background: b?.axis ? AXIS_COLOR[b.axis] : "var(--seed-color-palette-gray-500)" }}
          />
        );
      })}
    </div>
  );
}

function ItemRow({ item: it, blocks }: { item: SandboxItem; blocks: Map<string, ChipInfo> }) {
  const parts = it.overlapping ? it.contributions : it.baseline_contributions;
  const reasons = parts
    .slice(0, 2)
    .map((c) => `${blocks.get(c.block_id)?.text ?? c.block_id} ${pct(c.share)}`)
    .join(" · ");
  return (
    <li className="bp-hit" data-off={!it.overlapping || undefined}>
      <div className="bp-hit-head">
        {isSafeHttpUrl(it.url) ? (
          <a className="bp-hit-title" href={it.url} target="_blank" rel="noopener noreferrer">
            {it.title}
          </a>
        ) : (
          <span className="bp-hit-title">{it.title}</span>
        )}
        <span className="bp-hit-state" title="처음 대비 겹침 정도">
          {it.overlapping ? pct(it.retention) : "해제"}
        </span>
      </div>
      <ContributionBar parts={parts} blocks={blocks} />
      <div className="bp-hit-meta">
        {SOURCE_TYPE_LABEL[it.source_type]} · {it.source_identifier}
        {it.verification_status === "failed" && " · 검증 실패"}
        {reasons && (
          <>
            {" · "}
            {it.overlapping ? "" : "처음 "}
            {reasons}
          </>
        )}
      </div>
    </li>
  );
}
