// 브레인파트너 마스코트 '브니'. 로고의 두 뇌 반쪽(크림·피치)을 몸통으로 쓴다.
// 부위마다 클래스를 달아 CSS·GSAP로 따로 움직인다(눈 깜빡임, 팔 흔들기, 돋보기).

type Hold = "magnifier" | "stamp" | "none";

export function Mascot({
  hold = "magnifier",
  mood = "happy",
  className,
  title,
}: {
  hold?: Hold;
  mood?: "happy" | "wow";
  className?: string;
  title?: string;
}) {
  const ink = "#3A2416";
  return (
    <svg
      viewBox="0 0 240 230"
      className={`lp-mascot ${className ?? ""}`}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id="bn-seam" x1="0" x2="1">
          <stop offset="0" stopColor="#FFF7ED" />
          <stop offset="1" stopColor="#FED7AA" />
        </linearGradient>
        <radialGradient id="bn-lens" cx="0.35" cy="0.35" r="0.8">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="1" stopColor="#BAE6FD" stopOpacity="0.55" />
        </radialGradient>
      </defs>

      <ellipse className="lp-m-shadow" cx="120" cy="214" rx="58" ry="8" fill="#000" opacity="0.12" />

      {/* 다리 */}
      <g className="lp-m-legs" fill="#F97316" stroke={ink} strokeWidth="4">
        <rect x="92" y="170" width="18" height="30" rx="9" />
        <rect x="130" y="170" width="18" height="30" rx="9" />
        <ellipse cx="98" cy="202" rx="15" ry="8" />
        <ellipse cx="142" cy="202" rx="15" ry="8" />
      </g>

      {/* 왼팔 */}
      <g className="lp-m-arm-l">
        <path d="M52 128 Q28 136 26 158" fill="none" stroke={ink} strokeWidth="14" strokeLinecap="round" />
        <path d="M52 128 Q28 136 26 158" fill="none" stroke="#F97316" strokeWidth="7" strokeLinecap="round" />
        <circle cx="26" cy="160" r="9" fill="#FFF7ED" stroke={ink} strokeWidth="4" />
      </g>

      {/* 몸통: 두 뇌 반쪽 */}
      <g className="lp-m-body" stroke={ink} strokeWidth="4.5" strokeLinejoin="round">
        <path
          d="M120 42 C100 20 70 24 64 46 C42 42 28 62 36 82 C18 94 20 124 40 132 C36 154 56 172 78 166 C88 184 112 184 120 170 Z"
          fill="#FFF7ED"
        />
        <path
          d="M120 42 C140 20 170 24 176 46 C198 42 212 62 204 82 C222 94 220 124 200 132 C204 154 184 172 162 166 C152 184 128 184 120 170 Z"
          fill="#FED7AA"
        />
        <path d="M120 44 L120 170" stroke="url(#bn-seam)" strokeWidth="3" />
      </g>
      {/* 얼굴 */}
      <g className="lp-m-face">
        <ellipse cx="86" cy="128" rx="11" ry="7" fill="#FB7185" opacity="0.45" />
        <ellipse cx="154" cy="128" rx="11" ry="7" fill="#FB7185" opacity="0.45" />
        <g className="lp-m-eyes" fill={ink}>
          <ellipse cx="100" cy="106" rx="8" ry="11" />
          <ellipse cx="140" cy="106" rx="8" ry="11" />
          <circle cx="103" cy="101" r="3" fill="#fff" />
          <circle cx="143" cy="101" r="3" fill="#fff" />
        </g>
        {mood === "wow" ? (
          <ellipse cx="120" cy="130" rx="7" ry="8" fill={ink} />
        ) : (
          <path d="M110 126 Q120 138 130 126" fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
        )}
      </g>

      {/* 오른팔 + 들고 있는 것 */}
      <g className="lp-m-arm-r">
        <path d="M188 126 Q210 116 212 94" fill="none" stroke={ink} strokeWidth="14" strokeLinecap="round" />
        <path d="M188 126 Q210 116 212 94" fill="none" stroke="#F97316" strokeWidth="7" strokeLinecap="round" />
        {hold === "magnifier" && (
          <g className="lp-m-tool">
            <path d="M212 90 L206 70" stroke={ink} strokeWidth="9" strokeLinecap="round" />
            <circle cx="200" cy="50" r="22" fill="url(#bn-lens)" stroke={ink} strokeWidth="6" />
            <path d="M190 42 Q194 36 202 36" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
          </g>
        )}
        {hold === "stamp" && (
          <g className="lp-m-tool">
            <rect x="198" y="58" width="28" height="30" rx="6" fill="#7C5CFF" stroke={ink} strokeWidth="4" />
            <rect x="192" y="84" width="40" height="12" rx="4" fill="#F97316" stroke={ink} strokeWidth="4" />
          </g>
        )}
        <circle cx="212" cy="94" r="9" fill="#FED7AA" stroke={ink} strokeWidth="4" />
      </g>
    </svg>
  );
}
