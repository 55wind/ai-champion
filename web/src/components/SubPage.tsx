import type { ReactNode } from "react";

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

/** 흰 알약 틀 안의 알약 탭. 선택된 탭은 주황. */
export function PillTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  role = "tablist",
}: {
  items: PillTab<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  role?: "tablist" | "navigation";
}) {
  const isTabs = role === "tablist";
  return (
    <div className="bp-pilltabs-wrap">
      <div className="bp-pilltabs" role={isTabs ? "tablist" : undefined} aria-label={label}>
        {items.map((t) => (
          <button
            key={t.value}
            type="button"
            className="bp-pilltab"
            role={isTabs ? "tab" : undefined}
            aria-selected={isTabs ? value === t.value : undefined}
            aria-current={!isTabs && value === t.value ? "true" : undefined}
            data-active={value === t.value || undefined}
            onClick={() => onChange(t.value)}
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
