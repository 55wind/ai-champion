// 요소별 겹침 작업판의 배치 상태와 순수 연산. 화면·드래그는 BlockWorkspace.tsx.
//
// - 줄(row)은 축마다 하나. '아이디어' 머리 블록 아래 stack에 붙은 줄의 조각만 계산에 들어간다.
// - 떼어 놓은 줄은 floating 묶음으로 작업판 위에 자유롭게 놓인다(계산 제외).
// - tray(꾸러미)의 조각도 계산 제외.

import type { IdeaAxisKey, SandboxBlock, SandboxBlockState } from "../../api/types";

export const AXIS_ORDER: IdeaAxisKey[] = ["problem", "users", "mechanism", "technology", "claims"];

export const AXIS_LABEL: Record<IdeaAxisKey, string> = {
  problem: "이 문제를",
  users: "누구를 위해",
  mechanism: "어떻게",
  technology: "무엇으로",
  claims: "무엇이 다른가",
};

export const AXIS_COLOR: Record<IdeaAxisKey, string> = {
  problem: "var(--seed-color-palette-gray-700)",
  users: "var(--seed-color-palette-purple-600)",
  mechanism: "var(--seed-color-palette-blue-600)",
  technology: "var(--seed-color-palette-carrot-600)",
  claims: "var(--seed-color-palette-green-600)",
};

export interface ChipData {
  id: string;
  text: string;
  original: string; // 사용자가 추가한 조각은 ""
  home: IdeaAxisKey | null; // 처음 속한 줄. 추가한 조각은 null
  added: boolean;
}

export interface FloatingGroup {
  id: string;
  rows: IdeaAxisKey[];
  x: number;
  y: number;
}

export interface Layout {
  rows: Record<IdeaAxisKey, string[]>;
  tray: string[];
  stack: IdeaAxisKey[];
  floating: FloatingGroup[];
}

export type ChipTarget = { where: "row"; axis: IdeaAxisKey; index: number } | { where: "tray" };
export type RowsTarget =
  | { kind: "stack"; index: number }
  | { kind: "group"; id: string }
  | { kind: "float"; x: number; y: number };

export function initialState(blocks: SandboxBlock[]): { chips: Record<string, ChipData>; layout: Layout } {
  const chips: Record<string, ChipData> = {};
  const rows = Object.fromEntries(AXIS_ORDER.map((a) => [a, [] as string[]])) as Record<IdeaAxisKey, string[]>;
  for (const b of blocks) {
    chips[b.id] = { id: b.id, text: b.original_text, original: b.original_text, home: b.axis, added: false };
    rows[b.axis].push(b.id);
  }
  return { chips, layout: { rows, tray: [], stack: [...AXIS_ORDER], floating: [] } };
}

export function rowOf(layout: Layout, chipId: string): IdeaAxisKey | null {
  for (const a of AXIS_ORDER) if (layout.rows[a].includes(chipId)) return a;
  return null;
}

export function attachedChips(layout: Layout): Set<string> {
  return new Set(layout.stack.flatMap((a) => layout.rows[a]));
}

/** 서버에 보낼 구성. 처음 구성과 같으면 initialKey와 같은 문자열이 된다. */
export function toRequest(chips: Record<string, ChipData>, layout: Layout): SandboxBlockState[] {
  const on = attachedChips(layout);
  return Object.values(chips).map((c) => {
    const axis = rowOf(layout, c.id);
    return {
      id: c.id,
      enabled: on.has(c.id),
      ...(c.added || c.text !== c.original ? { text: c.text } : {}),
      ...(c.added ? { axis: axis ?? "technology" } : axis && axis !== c.home ? { axis } : {}),
    };
  });
}

function without(layout: Layout, chipId: string): Layout {
  const rows = { ...layout.rows };
  for (const a of AXIS_ORDER) rows[a] = rows[a].filter((id) => id !== chipId);
  return { ...layout, rows, tray: layout.tray.filter((id) => id !== chipId) };
}

export function moveChip(layout: Layout, chipId: string, target: ChipTarget): Layout {
  const next = without(layout, chipId);
  if (target.where === "tray") return { ...next, tray: [...next.tray, chipId] };
  const row = [...next.rows[target.axis]];
  row.splice(Math.min(target.index, row.length), 0, chipId);
  return { ...next, rows: { ...next.rows, [target.axis]: row } };
}

export function deleteChip(layout: Layout, chipId: string): Layout {
  return without(layout, chipId);
}

/** axis 줄과 그 아래 줄들을 떼어 낸다(엔트리처럼 아래 블록이 따라온다). */
export function takeRows(layout: Layout, axis: IdeaAxisKey): { layout: Layout; rows: IdeaAxisKey[] } {
  const i = layout.stack.indexOf(axis);
  if (i >= 0) {
    return { layout: { ...layout, stack: layout.stack.slice(0, i) }, rows: layout.stack.slice(i) };
  }
  const floating: FloatingGroup[] = [];
  let rows: IdeaAxisKey[] = [];
  for (const g of layout.floating) {
    const j = g.rows.indexOf(axis);
    if (j < 0) {
      floating.push(g);
      continue;
    }
    rows = g.rows.slice(j);
    if (j > 0) floating.push({ ...g, rows: g.rows.slice(0, j) });
  }
  return { layout: { ...layout, floating }, rows };
}

let groupSeq = 0;

export function placeRows(layout: Layout, rows: IdeaAxisKey[], target: RowsTarget): Layout {
  if (target.kind === "stack") {
    const stack = [...layout.stack];
    stack.splice(Math.min(target.index, stack.length), 0, ...rows);
    return { ...layout, stack };
  }
  if (target.kind === "group") {
    return {
      ...layout,
      floating: layout.floating.map((g) => (g.id === target.id ? { ...g, rows: [...g.rows, ...rows] } : g)),
    };
  }
  groupSeq += 1;
  return { ...layout, floating: [...layout.floating, { id: `g${groupSeq}`, rows, x: target.x, y: target.y }] };
}
