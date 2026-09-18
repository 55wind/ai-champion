// 인트로·결과 섹션에 흩어 붙이는 스티커. 흰 테두리와 그림자는 CSS(.lp-sticker)로 준다.

const ink = "#1A1A1C";

export type StickerKind =
  | "patent"
  | "paper"
  | "market"
  | "award"
  | "evidence"
  | "bulb"
  | "check"
  | "tape"
  | "burst"
  | "face"
  | "magnifier";

export function Sticker({ kind, className, style }: { kind: StickerKind; className?: string; style?: React.CSSProperties }) {
  return (
    <span className={`lp-sticker lp-sticker-${kind} ${className ?? ""}`} style={style} aria-hidden>
      {SHAPES[kind]}
    </span>
  );
}

const pill = (text: string, bg: string, fg = "#fff", w = 170) => (
  <svg viewBox={`0 0 ${w} 64`}>
    <rect x="2" y="2" width={w - 4} height="60" rx="30" fill={bg} stroke={ink} strokeWidth="3" />
    <text x={w / 2} y="42" textAnchor="middle" fontFamily="Geist Variable, sans-serif" fontWeight="800" fontSize="26" fill={fg}>
      {text}
    </text>
  </svg>
);

const SHAPES: Record<StickerKind, React.ReactNode> = {
  patent: pill("PATENT", "#7C5CFF"),
  paper: (
    <svg viewBox="0 0 110 130">
      <path d="M8 8 H74 L102 36 V122 H8 Z" fill="#fff" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <path d="M74 8 V36 H102" fill="#E0E7FF" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <g stroke="#7C5CFF" strokeWidth="6" strokeLinecap="round">
        <path d="M24 56 H86" />
        <path d="M24 76 H86" />
        <path d="M24 96 H62" />
      </g>
    </svg>
  ),
  market: pill("MARKET", "#FDE047", ink, 180),
  award: (
    <svg viewBox="0 0 120 130">
      <path d="M36 70 L22 124 L46 110 L58 128 L66 76 Z" fill="#7C5CFF" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <path d="M84 70 L98 124 L74 110 L62 128 L54 76 Z" fill="#F97316" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <circle cx="60" cy="50" r="42" fill="#FDE047" stroke={ink} strokeWidth="4" />
      <path d="M60 24 L67 42 L86 43 L71 55 L76 74 L60 63 L44 74 L49 55 L34 43 L53 42 Z" fill="#F97316" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
    </svg>
  ),
  evidence: (
    <svg viewBox="0 0 140 140" className="lp-spin-slow">
      <defs>
        <path id="lp-ring" d="M70 70 m-48 0 a48 48 0 1 1 96 0 a48 48 0 1 1 -96 0" />
      </defs>
      <circle cx="70" cy="70" r="66" fill="#fff" stroke={ink} strokeWidth="3" />
      <text fontFamily="Geist Variable, sans-serif" fontWeight="700" fontSize="13" letterSpacing="2.2" fill="#7C5CFF">
        <textPath href="#lp-ring">EVIDENCE FIRST · PROOF OVER OPINION ·</textPath>
      </text>
      <path d="M70 44 L76 64 L96 70 L76 76 L70 96 L64 76 L44 70 L64 64 Z" fill="#7C5CFF" />
      <path d="M92 40 L95 49 L104 52 L95 55 L92 64 L89 55 L80 52 L89 49 Z" fill="#F97316" />
    </svg>
  ),
  bulb: (
    <svg viewBox="0 0 100 130">
      <path d="M50 8 C24 8 10 28 10 48 C10 66 24 76 30 90 H70 C76 76 90 66 90 48 C90 28 76 8 50 8 Z" fill="#FDE047" stroke={ink} strokeWidth="4" />
      <rect x="30" y="92" width="40" height="24" rx="6" fill="#CBD2D9" stroke={ink} strokeWidth="4" />
      <path d="M38 50 L50 64 L62 50" fill="none" stroke="#F97316" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 130 130">
      <circle cx="65" cy="65" r="58" fill="#22C55E" stroke={ink} strokeWidth="4" />
      <circle cx="65" cy="65" r="46" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="6 6" />
      <path d="M40 66 L58 84 L92 48" fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  tape: (
    <svg viewBox="0 0 250 64">
      <path d="M6 6 H244 L238 32 L244 58 H6 L12 32 Z" fill={ink} />
      <text x="125" y="42" textAnchor="middle" fontFamily="Geist Variable, sans-serif" fontWeight="700" fontSize="26" fill="#fff">
        Idea Check-in
      </text>
    </svg>
  ),
  burst: (
    <svg viewBox="0 0 120 120">
      <g transform="translate(60 60)" fill="#F97316" stroke={ink} strokeWidth="3">
        {Array.from({ length: 10 }, (_, i) => (
          <rect key={i} x="-7" y="-54" width="14" height="44" rx="7" transform={`rotate(${i * 36})`} />
        ))}
        <circle r="14" fill="#fff" />
      </g>
    </svg>
  ),
  face: (
    <svg viewBox="0 0 120 110">
      <path d="M60 14 C48 2 26 6 24 22 C8 22 2 40 10 52 C0 64 6 84 22 88 C24 102 44 108 60 98 Z" fill="#FFF7ED" stroke={ink} strokeWidth="4" />
      <path d="M60 14 C72 2 94 6 96 22 C112 22 118 40 110 52 C120 64 114 84 98 88 C96 102 76 108 60 98 Z" fill="#FED7AA" stroke={ink} strokeWidth="4" />
      <ellipse cx="46" cy="56" rx="6" ry="8" fill={ink} />
      <ellipse cx="74" cy="56" rx="6" ry="8" fill={ink} />
      <path d="M52 72 Q60 80 68 72" fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" />
    </svg>
  ),
  magnifier: (
    <svg viewBox="0 0 120 120">
      <path d="M72 72 L108 108" stroke={ink} strokeWidth="16" strokeLinecap="round" />
      <path d="M72 72 L108 108" stroke="#7C5CFF" strokeWidth="8" strokeLinecap="round" />
      <circle cx="48" cy="48" r="38" fill="#E0F2FE" stroke={ink} strokeWidth="6" />
      <path d="M28 40 Q34 26 48 24" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    </svg>
  ),
};
