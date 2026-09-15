// Seed 스니펫은 @karrotmarket/react-monochrome-icon 을 쓰지만 여기서는 의존성을 늘리지 않고
// 같은 24px monochrome 규격(currentColor)의 최소 아이콘만 인라인으로 둔다.
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

const base = (props: P) => ({
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  xmlns: "http://www.w3.org/2000/svg",
  "aria-hidden": true,
  ...props,
});

export const IconCheckmarkFatFill = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 12.5l5 5L20 6.5" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconMinusFatFill = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 12h14" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" />
  </svg>
);

export const IconExclamationmarkCircleFill = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="10" fill="currentColor" />
    <path d="M12 7v6" stroke="var(--seed-color-bg-layer-default)" strokeWidth={2.2} strokeLinecap="round" />
    <circle cx="12" cy="16.6" r="1.3" fill="var(--seed-color-bg-layer-default)" />
  </svg>
);

export const IconCheckmarkCircleFill = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="10" fill="currentColor" />
    <path d="M7.5 12.3l3 3 6-6.3" stroke="var(--seed-color-bg-layer-default)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconInfoCircleFill = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="10" fill="currentColor" />
    <path d="M12 11v6" stroke="var(--seed-color-bg-layer-default)" strokeWidth={2.2} strokeLinecap="round" />
    <circle cx="12" cy="7.6" r="1.3" fill="var(--seed-color-bg-layer-default)" />
  </svg>
);

export const IconPaperclipLine = (p: P) => (
  <svg {...base(p)}>
    <path
      d="M20 11.5l-7.8 7.8a5 5 0 01-7.1-7.1l8.5-8.5a3.3 3.3 0 014.7 4.7l-8.5 8.5a1.7 1.7 0 01-2.4-2.4l7.8-7.8"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const IconArrowUpLine = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconArrowDownLine = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 4v13M5.5 11L12 17.5 18.5 11M5 20.5h14" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconXmarkLine = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
  </svg>
);

export const IconChevronDownSmallLine = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 10l5 5 5-5" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconChevronLeftLine = (p: P) => (
  <svg {...base(p)}>
    <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconArrowUpRightLine = (p: P) => (
  <svg {...base(p)}>
    <path d="M8 16L17 7M9 7h8v8" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconArrowClockwiseLine = (p: P) => (
  <svg {...base(p)}>
    <path d="M19.5 12a7.5 7.5 0 11-2.2-5.3M19.5 4v4.5H15" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const IconPlusLine = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
  </svg>
);

export const IconTrashcanLine = (p: P) => (
  <svg {...base(p)}>
    <path
      d="M4 6.5h16M9.5 6.5V4.5h5v2M6.5 6.5l.8 13a1.5 1.5 0 001.5 1.4h6.4a1.5 1.5 0 001.5-1.4l.8-13M10 11v6M14 11v6"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const IconDocumentLine = (p: P) => (
  <svg {...base(p)}>
    <path
      d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5zM14 3v5h5M9 13h6M9 17h6"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
