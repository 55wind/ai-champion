import { Skeleton, VStack } from "@seed-design/react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listAssessments } from "../api/client";
import type { AssessmentStatus, AssessmentSummary } from "../api/types";
import { GrayBand, PageHero, PillTabs } from "../components/SubPage";
import { Callout } from "../components/seed/callout";
import { IconExclamationmarkCircleFill } from "../components/seed/icons";
import { formatDateTime } from "../lib/format";
import { STATUS_LABEL } from "../lib/labels";
import { useDocumentTitle } from "../lib/useDocumentTitle";

type Filter = "all" | "progress" | "completed" | "withheld" | "failed";

// 상태 탭과 아래 목록을 aria 로 잇는다
const LIST_PANEL_ID = "bp-check-list";
const filterTabId = (v: Filter) => `bp-check-tab-${v}`;

const FILTERS: { value: Filter; label: string; match: (s: AssessmentStatus) => boolean }[] = [
  { value: "all", label: "전체", match: () => true },
  { value: "progress", label: "분석 중", match: (s) => s === "queued" || s === "running" },
  { value: "completed", label: "완료", match: (s) => s === "completed" },
  { value: "withheld", label: "판단 유보", match: (s) => s === "withheld" },
  { value: "failed", label: "실패", match: (s) => s === "failed" },
];

export function HomePage() {
  useDocumentTitle("내 검증");
  const [items, setItems] = useState<AssessmentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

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

  const match = FILTERS.find((f) => f.value === filter)!.match;
  const shown = (items ?? []).filter((i) => match(i.status));
  const count = (f: (typeof FILTERS)[number]) => (items ?? []).filter((i) => f.match(i.status)).length;

  return (
    <>
      <PageHero
        en="My Checks"
        ko="내 검증"
        lead="같은 아이디어를 보완해 다시 검증하면 버전으로 쌓여요."
      />
      <GrayBand>
        <PillTabs
          label="검증 상태"
          items={FILTERS.map((f) => ({
            value: f.value,
            label: (
              <>
                {f.label}
                {items && <span className="bp-pilltab-n">{count(f)}</span>}
              </>
            ),
          }))}
          value={filter}
          onChange={setFilter}
          panelId={LIST_PANEL_ID}
          tabId={filterTabId}
        />

        <Link to="/new" className="bp-cta-row">
          <span>
            <strong>새 아이디어를 검증해 볼까요?</strong>
            <em>특허·논문·제품·수상작 근거와 공모전 심사 기준으로 판단해요.</em>
          </span>
          <span className="bp-pill bp-pill-point">새 검증 시작 →</span>
        </Link>

        {error && (
          <Callout
            tone="critical"
            prefixIcon={<IconExclamationmarkCircleFill />}
            title="목록을 불러오지 못했어요"
            description={error}
            linkProps={{ children: "다시 시도", onClick: () => void load() }}
          />
        )}

        <div id={LIST_PANEL_ID} role="tabpanel" aria-labelledby={filterTabId(filter)}>
        {items === null ? (
          <VStack gap="x3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} radius="16" height="99px" width="full" />
            ))}
          </VStack>
        ) : shown.length === 0 && !error ? (
          <div className="bp-empty">
            <strong>{filter === "all" ? "아직 검증한 아이디어가 없어요" : "이 상태의 검증이 없어요"}</strong>
            <span>아이디어 설명과 공모전 요강을 넣으면 유사 사례와 모의 평가 결과를 받아볼 수 있어요.</span>
          </div>
        ) : (
          <ul className="bp-list">
            {shown.map((item) => (
              <li key={item.assessment_id}>
                <Link to={`/assessments/${item.assessment_id}`} className="bp-item" data-status={item.status}>
                  <span className="bp-item-txt">
                    <span className="bp-cate">{STATUS_LABEL[item.status]}</span>
                    <span className="bp-item-tit">
                      {item.title}
                      <span className="bp-ver">v{item.version}</span>
                    </span>
                  </span>
                  <time className="bp-item-date" dateTime={item.created_at}>
                    {formatDateTime(item.created_at)}
                  </time>
                </Link>
              </li>
            ))}
          </ul>
        )}
        </div>
      </GrayBand>
    </>
  );
}
