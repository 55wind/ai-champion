import { useRef, type ReactNode } from "react";

// 앱 화면 공통 틀: 흰 머리 영역(영문 큰 제목 + 한글 부제) → 연회색 본문 띠 → 가운데 940px 칼럼.

export function PageHero({ en, ko, lead, children }: { en: string; ko: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return (
    <section className="bp-hero">
      <p className="bp-hero-en" aria-hidden>
        {en}
      </p>
      <h1 className="bp-hero-ko">{ko}</h1>
      {lead && <p className="bp-hero-lead">{lead}</p>}
      {children}
    </section>
  );
}

export function GrayBand({ children }: { children: ReactNode }) {
  return (
    <div className="bp-band">
      <div className="bp-col">{children}</div>
    </div>
  );
}

export interface PillTab<T extends string> {
  value: T;
  label: ReactNode;
}

/**
 * 흰 알약 틀 안의 알약 탭. 선택된 탭은 주황.
 * role="tablist" 일 때는 탭 목록 규칙을 따른다 — 목록 전체가 탭 정지 한 번이고,
 * 안에서는 방향키로 옮겨 다닌다(roving tabindex).
 */
export function PillTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  role = "tablist",
  panelId,
  tabId,
}: {
  items: PillTab<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  role?: "tablist" | "navigation";
  /** 이 탭들이 여닫는 패널의 id */
  panelId?: string;
  /** 각 탭에 붙일 id. 패널이 aria-labelledby 로 가리킨다. */
  tabId?: (value: T) => string;
}) {
  const isTabs = role === "tablist";
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (from: number, delta: number) => {
    const next = (from + delta + items.length) % items.length;
    onChange(items[next].value);
    refs.current[next]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (!isTabs) return;
    const keys: Record<string, () => void> = {
      ArrowRight: () => move(i, 1),
      ArrowLeft: () => move(i, -1),
      Home: () => move(0, 0),
      End: () => move(items.length - 1, 0),
    };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  return (
    <div className="bp-pilltabs-wrap">
      <div className="bp-pilltabs" role={isTabs ? "tablist" : undefined} aria-label={label}>
        {items.map((t, i) => (
          <button
            key={t.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            className="bp-pilltab"
            role={isTabs ? "tab" : undefined}
            id={isTabs ? tabId?.(t.value) : undefined}
            aria-controls={isTabs ? panelId : undefined}
            aria-selected={isTabs ? value === t.value : undefined}
            aria-current={!isTabs && value === t.value ? "true" : undefined}
            tabIndex={isTabs ? (value === t.value ? 0 : -1) : undefined}
            data-active={value === t.value || undefined}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 흰 카드 구간. 작은 주황 분류 + 제목 + 설명 */
export function Sheet({
  id,
  cate,
  title,
  desc,
  children,
}: {
  id?: string;
  cate?: string;
  title?: ReactNode;
  desc?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="bp-sheet">
      {(cate || title) && (
        <header className="bp-sheet-head">
          {cate && <p className="bp-cate">{cate}</p>}
          {title && <h2 className="bp-sheet-title">{title}</h2>}
          {desc && <p className="bp-sheet-desc">{desc}</p>}
        </header>
      )}
      {children}
    </section>
  );
}
