import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { IdeaAxisKey } from "../../api/types";
import {
  AXIS_COLOR,
  AXIS_LABEL,
  type ChipData,
  type ChipTarget,
  deleteChip,
  type Layout,
  moveChip,
  placeRows,
  rowOf,
  type RowsTarget,
  takeRows,
} from "./blockLayout";

// 엔트리식 작업판: 조각·줄을 끌어서 옮기고, '아이디어' 머리 블록에 붙은 줄만 계산에 넣는다.

const MAX_TEXT = 300;
const MAX_ADDED = 10;
const DRAG_THRESHOLD = 5;
const SNAP_DISTANCE = 44;

type Payload = { kind: "chip"; id: string } | { kind: "rows"; axis: IdeaAxisKey; rows: IdeaAxisKey[] };

interface DragState {
  payload: Payload;
  x: number;
  y: number;
  offX: number;
  offY: number;
}

type Hover =
  | { kind: "chip"; target: ChipTarget }
  | { kind: "rows"; target: Exclude<RowsTarget, { kind: "float" }> }
  | null;

const axisStyle = (axis: IdeaAxisKey | null) =>
  ({ "--axis": axis ? AXIS_COLOR[axis] : "var(--seed-color-stroke-neutral-muted)" }) as React.CSSProperties;

/** 드래그가 끝난 직후 따라오는 click 한 번을 무시한다. */
function swallowNextClick() {
  const stop = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0);
}

export function BlockWorkspace({
  chips,
  layout,
  onChange,
}: {
  chips: Record<string, ChipData>;
  layout: Layout;
  onChange: (chips: Record<string, ChipData>, layout: Layout) => void;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hover, setHover] = useState<Hover>(null);
  const [overTray, setOverTray] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [canvasH, setCanvasH] = useState(0);

  // 떠 있는 묶음이 아래로 벗어나지 않게 작업판 높이를 맞춘다.
  useLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    let bottom = 0;
    for (const child of el.children) bottom = Math.max(bottom, child.getBoundingClientRect().bottom - top);
    const h = Math.ceil(bottom + 24);
    if (h !== canvasH) setCanvasH(h);
  }, [layout, chips, drag, hover, editing, adding, canvasH]);

  // 떠 있는 묶음이 머리 블록 묶음이나 다른 묶음과 겹치면 아래로 밀어 낸다.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || drag || !layout.floating.length) return;
    const c = canvas.getBoundingClientRect();
    const rel = (r: DOMRect) => ({ left: r.left - c.left, right: r.right - c.left, top: r.top - c.top, bottom: r.bottom - c.top });
    const stack = canvas.querySelector("[data-stack]");
    const taken = stack ? [rel(stack.getBoundingClientRect())] : [];
    let moved = false;
    const floating = [...layout.floating]
      .sort((a, b) => a.y - b.y)
      .map((g) => {
        const el = canvas.querySelector(`[data-group="${g.id}"]`);
        if (!el) return g;
        const r = rel(el.getBoundingClientRect());
        let y = g.y;
        for (let guard = 0; guard < 10; guard++) {
          const hit = taken.find((t) => r.left < t.right && r.right > t.left && y < t.bottom + 8 && y + (r.bottom - r.top) > t.top);
          if (!hit) break;
          y = Math.ceil(hit.bottom + 16);
        }
        taken.push({ ...r, top: y, bottom: y + (r.bottom - r.top) });
        if (y !== g.y) moved = true;
        return y === g.y ? g : { ...g, y };
      });
    if (moved) onChange(chips, { ...layout, floating });
  }, [layout, chips, drag, onChange]);

  // 드래그 중에는 들어 올린 조각·줄을 원래 자리에서 뺀 상태로 그린다.
  const view: Layout = !drag
    ? layout
    : drag.payload.kind === "chip"
      ? deleteChip(layout, drag.payload.id)
      : takeRows(layout, drag.payload.axis).layout;

  const chipTarget = (x: number, y: number): ChipTarget | null => {
    const els = document.elementsFromPoint(x, y) as HTMLElement[];
    const row = els.find((e) => e.dataset?.row);
    if (row) {
      const items = [...row.querySelectorAll<HTMLElement>("[data-chip]")];
      let index = items.length;
      for (let i = 0; i < items.length; i++) {
        const r = items[i].getBoundingClientRect();
        if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) {
          index = i;
          break;
        }
      }
      return { where: "row", axis: row.dataset.row as IdeaAxisKey, index };
    }
    if (els.some((e) => e.dataset?.tray !== undefined || e.dataset?.canvas !== undefined)) return { where: "tray" };
    return null;
  };

  const rowsTarget = (d: DragState): RowsTarget | null => {
    const left = d.x - d.offX;
    const top = d.y - d.offY;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    let best: { t: Exclude<RowsTarget, { kind: "float" }>; dist: number } | null = null;
    const consider = (el: Element | null | undefined, t: Exclude<RowsTarget, { kind: "float" }>) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dist = Math.hypot(left - r.left, top - r.bottom);
      if (dist < SNAP_DISTANCE && (!best || dist < best.dist)) best = { t, dist };
    };
    consider(canvas.querySelector("[data-hat]"), { kind: "stack", index: 0 });
    canvas.querySelectorAll("[data-stack] [data-row]").forEach((el, i) => consider(el, { kind: "stack", index: i + 1 }));
    canvas.querySelectorAll<HTMLElement>("[data-group]").forEach((g) => {
      const rows = g.querySelectorAll("[data-row]");
      consider(rows[rows.length - 1], { kind: "group", id: g.dataset.group! });
    });
    if (best) return (best as { t: Exclude<RowsTarget, { kind: "float" }> }).t;
    const c = canvas.getBoundingClientRect();
    if (d.x < c.left || d.x > c.right || d.y < c.top || d.y > c.bottom + 40) return null;
    const x = Math.max(0, Math.min(left - c.left, c.width - 120));
    let y = Math.max(0, top - c.top);
    // 머리 블록 묶음 위에 겹쳐 놓이면 바로 아래로 내린다.
    const stack = canvas.querySelector("[data-stack]")?.getBoundingClientRect();
    const ghost = document.querySelector(".bp-ghost")?.getBoundingClientRect();
    if (stack && ghost) {
      const gx = c.left + x;
      const gy = c.top + y;
      if (gx < stack.right && gx + ghost.width > stack.left && gy < stack.bottom && gy + ghost.height > stack.top) {
        y = stack.bottom - c.top + 16;
      }
    }
    return { kind: "float", x: Math.round(x), y: Math.round(y) };
  };

  const startDrag = (e: React.PointerEvent, payload: Payload) => {
    if (e.button !== 0 || editing) return;
    const root = (e.currentTarget as HTMLElement).closest("[data-drag-root]") as HTMLElement;
    const rect = root.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    let current: DragState | null = null;
    let raf = 0;

    const track = () => {
      if (!current) return;
      setDrag(current);
      if (payload.kind === "chip") {
        const t = chipTarget(current.x, current.y);
        setHover(t?.where === "row" ? { kind: "chip", target: t } : null);
        setOverTray(t?.where === "tray");
      } else {
        const t = rowsTarget(current);
        setHover(t && t.kind !== "float" ? { kind: "rows", target: t } : null);
      }
    };
    // 화면 위·아래 가장자리에 가까우면 페이지를 스크롤한다.
    const autoScroll = () => {
      raf = 0;
      if (!current) return;
      const edge = 56;
      const dy =
        current.y > window.innerHeight - edge ? 14 : current.y < edge ? -14 : 0;
      if (!dy) return;
      window.scrollBy(0, dy);
      track();
      raf = requestAnimationFrame(autoScroll);
    };
    const move = (ev: PointerEvent) => {
      if (!current) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_THRESHOLD) return;
        current = { payload, x: ev.clientX, y: ev.clientY, offX: sx - rect.left, offY: sy - rect.top };
      }
      current = { ...current, x: ev.clientX, y: ev.clientY };
      track();
      if (!raf) raf = requestAnimationFrame(autoScroll);
    };
    const up = (ev: PointerEvent) => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setHover(null);
      setOverTray(false);
      setDrag(null);
      if (!current || ev.type === "pointercancel") return;
      swallowNextClick();
      const d = { ...current, x: ev.clientX, y: ev.clientY };
      if (payload.kind === "chip") {
        const t = chipTarget(d.x, d.y);
        if (t) onChange(chips, moveChip(layout, payload.id, t));
      } else {
        const t = rowsTarget(d);
        if (!t) return;
        const taken = takeRows(layout, payload.axis);
        onChange(chips, placeRows(taken.layout, taken.rows, t));
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // 키보드·탭 조작: 조각을 누르면 빼거나 제자리로, 줄 이름을 누르면 떼거나 붙인다.
  const toggleChip = (id: string) => {
    const inStack = layout.stack.some((a) => layout.rows[a].includes(id));
    if (inStack) return onChange(chips, moveChip(layout, id, { where: "tray" }));
    const home = chips[id].home ?? rowOf(layout, id) ?? "technology";
    onChange(chips, moveChip(layout, id, { where: "row", axis: home, index: layout.rows[home].length }));
  };
  const toggleRow = (axis: IdeaAxisKey) => {
    if (layout.stack.includes(axis)) {
      const stack = layout.stack.filter((a) => a !== axis);
      onChange(chips, placeRows({ ...layout, stack }, [axis], { kind: "float", x: 16, y: Math.max(canvasH - 24, 0) }));
    } else {
      const taken = takeRows(layout, axis);
      onChange(chips, placeRows(taken.layout, taken.rows, { kind: "stack", index: layout.stack.length }));
    }
  };

  const setChip = (id: string, patch: Partial<ChipData>) => onChange({ ...chips, [id]: { ...chips[id], ...patch } }, layout);
  const addChip = (text: string) => {
    const n = Object.values(chips).filter((c) => c.added).length;
    if (n >= MAX_ADDED) return;
    let i = 1;
    while (chips[`user:${i}`]) i++;
    const id = `user:${i}`;
    onChange({ ...chips, [id]: { id, text, original: "", home: null, added: true } }, { ...layout, tray: [...layout.tray, id] });
  };
  const removeChip = (id: string) => {
    const next = { ...chips };
    delete next[id];
    onChange(next, deleteChip(layout, id));
  };

  const addedCount = Object.values(chips).filter((c) => c.added).length;

  const chipView = (id: string, axis: IdeaAxisKey | null, ghost = false) => {
    const c = chips[id];
    if (!c) return null;
    if (!ghost && editing === id) {
      return (
        <ChipEditor
          key={id}
          chip={c}
          axis={axis}
          onCancel={() => setEditing(null)}
          onApply={(t) => {
            setEditing(null);
            if (t) setChip(id, { text: t });
          }}
        />
      );
    }
    const edited = !c.added && c.text !== c.original;
    return (
      <span
        key={id}
        className="bp-chip"
        data-chip={ghost ? undefined : id}
        data-drag-root
        data-edited={edited || undefined}
        data-added={c.added || undefined}
        style={axisStyle(axis ?? c.home)}
        onPointerDown={ghost ? undefined : (e) => startDrag(e, { kind: "chip", id })}
      >
        <span
          role="button"
          tabIndex={ghost ? -1 : 0}
          className="bp-chip-main"
          onClick={() => toggleChip(id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggleChip(id);
            }
          }}
          title={edited ? `${c.text} (원래: ${c.original})` : c.text}
        >
          {c.text}
        </span>
        {!ghost && (
          <span className="bp-chip-tools" onPointerDown={(e) => e.stopPropagation()}>
            {edited ? (
              <button type="button" className="bp-chip-icon" onClick={() => setChip(id, { text: c.original })} aria-label={`${c.text} 원래 문구로`} title={`원래: ${c.original}`}>
                ↺
              </button>
            ) : (
              <button type="button" className="bp-chip-icon" onClick={() => setEditing(id)} aria-label={`${c.text} 문구 수정`}>
                ✎
              </button>
            )}
            {c.added && (
              <button type="button" className="bp-chip-icon" onClick={() => removeChip(id)} aria-label={`${c.text} 지우기`}>
                ✕
              </button>
            )}
          </span>
        )}
      </span>
    );
  };

  const rowView = (axis: IdeaAxisKey, ids: string[], opts: { ghost?: boolean; floating?: boolean } = {}) => {
    const caret = hover?.kind === "chip" && hover.target.where === "row" && hover.target.axis === axis ? hover.target.index : -1;
    const items = ids.map((id) => chipView(id, axis, opts.ghost));
    if (caret >= 0) items.splice(caret, 0, <span key="caret" className="bp-caret" aria-hidden />);
    return (
      <div
        key={axis}
        className="bp-stack-row"
        data-row={opts.ghost ? undefined : axis}
        data-drag-root
        data-floating={opts.floating || undefined}
        style={axisStyle(axis)}
      >
        <span
          role="button"
          tabIndex={opts.ghost ? -1 : 0}
          className="bp-stack-label"
          aria-label={`${AXIS_LABEL[axis]} 줄 ${opts.floating ? "붙이기" : "떼어 놓기"}`}
          onPointerDown={opts.ghost ? undefined : (e) => startDrag(e, { kind: "rows", axis, rows: takeRows(layout, axis).rows })}
          onClick={() => toggleRow(axis)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggleRow(axis);
            }
          }}
        >
          {AXIS_LABEL[axis]}
        </span>
        {items.length ? items : <span className="bp-slot-empty">비어 있음</span>}
      </div>
    );
  };

  const snap = (key: string) => <div key={key} className="bp-snap" aria-hidden />;
  const stackSnap = (i: number) => hover?.kind === "rows" && hover.target.kind === "stack" && hover.target.index === i;

  return (
    <div className="bp-workspace">
      <div className="bp-tray" data-tray data-drop={overTray || undefined}>
        <span className="bp-tray-title">꾸러미</span>
        {view.tray.map((id) => chipView(id, null))}
        {adding ? (
          <NewChipInput
            onCancel={() => setAdding(false)}
            onApply={(t) => {
              setAdding(false);
              if (t) addChip(t);
            }}
          />
        ) : (
          addedCount < MAX_ADDED && (
            <button type="button" className="bp-chip bp-chip-new" onClick={() => setAdding(true)}>
              + 새 조각
            </button>
          )
        )}
      </div>

      <div className="bp-canvas" data-canvas ref={canvasRef} style={{ minHeight: Math.max(canvasH, 260) }}>
        <div className="bp-stack" data-stack>
          <div className="bp-stack-hat" data-hat>
            아이디어
          </div>
          {view.stack.flatMap((a, i) => [stackSnap(i) ? snap(`s${i}`) : null, rowView(a, view.rows[a])])}
          {stackSnap(view.stack.length) && snap("s-end")}
        </div>
        {view.floating.map((g) => (
          <div
            key={g.id}
            className="bp-group"
            data-group={g.id}
            style={{ left: g.x, top: g.y, maxWidth: `calc(100% - ${g.x + 12}px)` }}
          >
            {g.rows.map((a) => rowView(a, view.rows[a], { floating: true }))}
            {hover?.kind === "rows" && hover.target.kind === "group" && hover.target.id === g.id && snap("g")}
          </div>
        ))}
      </div>

      {/* 변형(transform)된 조상 안에서는 fixed 위치가 어긋나므로 body에 그린다 */}
      {drag &&
        createPortal(
          <div className="bp-ghost" style={{ left: drag.x - drag.offX, top: drag.y - drag.offY }} aria-hidden>
            {drag.payload.kind === "chip"
              ? chipView(drag.payload.id, rowOf(layout, drag.payload.id), true)
              : drag.payload.rows.map((a) => rowView(a, layout.rows[a], { ghost: true }))}
          </div>,
          document.body,
        )}
    </div>
  );
}

function ChipEditor({
  chip,
  axis,
  onCancel,
  onApply,
}: {
  chip: ChipData;
  axis: IdeaAxisKey | null;
  onCancel: () => void;
  onApply: (t: string) => void;
}) {
  const [draft, setDraft] = useState(chip.text);
  return (
    <form
      className="bp-chip bp-chip-editing"
      style={axisStyle(axis ?? chip.home)}
      onSubmit={(e) => {
        e.preventDefault();
        onApply(draft.trim());
      }}
    >
      <input
        autoFocus
        aria-label="조각 문구"
        value={draft}
        maxLength={MAX_TEXT}
        size={Math.min(Math.max(draft.length, 6), 28)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      />
      <button type="submit" className="bp-chip-icon" aria-label="적용" disabled={!draft.trim()}>
        ✓
      </button>
      <button type="button" className="bp-chip-icon" aria-label="취소" onClick={onCancel}>
        ✕
      </button>
    </form>
  );
}

function NewChipInput({ onCancel, onApply }: { onCancel: () => void; onApply: (t: string) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <form
      className="bp-chip bp-chip-editing"
      style={axisStyle(null)}
      onSubmit={(e) => {
        e.preventDefault();
        onApply(draft.trim());
      }}
    >
      <input
        autoFocus
        aria-label="새 조각 문구"
        placeholder="새 조각"
        value={draft}
        maxLength={MAX_TEXT}
        size={Math.min(Math.max(draft.length, 8), 28)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      />
      <button type="submit" className="bp-chip-icon" aria-label="추가" disabled={!draft.trim()}>
        ✓
      </button>
      <button type="button" className="bp-chip-icon" aria-label="취소" onClick={onCancel}>
        ✕
      </button>
    </form>
  );
}

