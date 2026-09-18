export const RESULT_SECTIONS = [
  { value: "structure", label: "아이디어 구조표", en: "STRUCTURE", icon: "bulb", desc: "아이디어를 5축으로 나누고 빠진 정보를 짚어요." },
  { value: "evidence", label: "유사 사례", en: "EVIDENCE", icon: "paper", desc: "검색 원본에서만 가져온 유사 사례와 인용 구간이에요." },
  { value: "sandbox", label: "요소별 겹침", en: "BLOCKS", icon: "burst", desc: "조각을 빼고 옮기며 어떤 요소 때문에 겹치는지 봐요." },
  { value: "judgments", label: "출처별 판단", en: "JUDGMENT", icon: "check", desc: "특허·시장·수상작 판단을 합치지 않고 따로 보여 줘요." },
  { value: "rubric", label: "공모전 모의 평가", en: "RUBRIC", icon: "award", desc: "요강의 심사 기준과 배점으로 매긴 모의 평가예요." },
  { value: "uncertainty", label: "불확실성", en: "DOUBT", icon: "magnifier", desc: "검색 실패·근거 부족·평가자 불일치를 모았어요." },
  { value: "improvements", label: "보완 우선순위", en: "PRIORITY", icon: "evidence", desc: "점수를 올릴 가능성이 큰 부족한 자료부터 알려 줘요." },
  { value: "versions", label: "버전 비교", en: "VERSIONS", icon: "face", desc: "같은 아이디어의 버전별 판단 변화를 비교해요." },
] as const;
