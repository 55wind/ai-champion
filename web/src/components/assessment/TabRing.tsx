import { useEffect, useRef, useState } from "react";
import { Mascot } from "../../landing/Mascot";
import { Sticker, type StickerKind } from "../../landing/Stickers";

// 결과 섹션을 고르는 링. 항목을 누르거나 링을 돌리면 고른 항목이 맨 위로 온다.
// 가운데 간판은 지금 고른 섹션의 이름과 설명을 보여 준다.

export interface RingItem<T extends string> {
  value: T;
  label: string;
  en: string;
  desc: string;
  icon: StickerKind;
  count?: number | null;
}

const DRAG_THRESHOLD = 6;

export function TabRing<T extends string>({
  items,
  value,
  onChange,
  label,
  panelId,
  tabId,
}: {
  items: RingItem<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /** 이 링이 여닫는 패널의 id. 스크린리더가 탭과 내용을 이어 읽는다. */
  panelId: string;
  /** 선택된 탭에 붙일 id. 패널이 aria-labelledby 로 가리킨다. */
  tabId: (value: T) => string;
}) {
  const n = items.length;
  const step = 360 / n;
  const index = Math.max(0, items.findIndex((i) => i.value === value));
  // 링 회전각은 누적값으로 들고 있어야 7→0처럼 넘어갈 때 한 바퀴 돌지 않는다.
  const [rot, setRot] = useState(-index * step);
  const rotRef = useRef(rot);
  const [dragging, setDragging] = useState(false);
  const ringRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const suppressClick = useRef(false);
  const initialFocusSet = useRef(false);

  const updateRot = (next: number) => {
    rotRef.current = next;
    setRot(next);
  };

  // URL의 탭 값이 바뀐 뒤, 실제 레이아웃이 반영되는 시점에 가장 가까운 방향으로 회전한다.
  useEffect(() => {
    const currentRot = rotRef.current;
    const current = ((Math.round(-currentRot / step) % n) + n) % n;
    let delta = index - current;
    if (delta > n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    const nextRot = Math.round(currentRot / step) * step - delta * step;
    if (nextRot !== currentRot) updateRot(nextRot);
  }, [index, n, step]);

  // 결과가 비동기로 나타난 직후에는 포커스가 body에 남는다.
  // 사용자가 다른 컨트롤을 먼저 고르지 않았다면 활성 탭을 초기 키보드 대상으로 삼는다.
  useEffect(() => {
    if (initialFocusSet.current) return;
    initialFocusSet.current = true;
    const activeElement = document.activeElement;
    if (activeElement === document.body || activeElement === document.documentElement) {
      tabRefs.current[index]?.focus({ preventScroll: true });
    }
  }, [index]);

  const select = (i: number, focus = false) => {
    const nextIndex = ((i % n) + n) % n;
    const next = items[nextIndex];
    onChange(next.value);
    if (focus) requestAnimationFrame(() => tabRefs.current[nextIndex]?.focus());
  };

  // 링을 잡고 돌리기
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !ringRef.current) return;
    // 트랙이나 중앙 영역을 잡아 돌린 뒤에도 방향키를 바로 사용할 수 있게 한다.
    if (!(e.target as Element).closest("button")) ringRef.current.focus({ preventScroll: true });
    const box = ringRef.current.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const angle = (x: number, y: number) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
    const start = angle(e.clientX, e.clientY);
    const startRot = rot;
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    let last = startRot;

    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_THRESHOLD) return;
      if (!moved) {
        moved = true;
        setDragging(true);
      }
      let d = angle(ev.clientX, ev.clientY) - start;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      last = startRot + d;
      updateRot(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (!moved) return;
      setDragging(false);
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const snapped = Math.round(last / step) * step;
      updateRot(snapped);
      const i = ((Math.round(-snapped / step) % n) + n) % n;
      if (items[i].value !== value) onChange(items[i].value);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const focusedIndex = Number((e.target as HTMLElement).closest<HTMLButtonElement>(".bp-ring-item")?.dataset.index);
    const keyboardIndex = Number.isInteger(focusedIndex) ? focusedIndex : index;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      select(keyboardIndex + 1, true);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      select(keyboardIndex - 1, true);
    } else if (e.key === "Home") {
      e.preventDefault();
      select(0, true);
    } else if (e.key === "End") {
      e.preventDefault();
      select(n - 1, true);
    }
  };

  const active = items[index];

  return (
    <div className="bp-ring-wrap">
      <div
        ref={ringRef}
        className="bp-ring"
        tabIndex={-1}
        data-dragging={dragging || undefined}
        style={{ "--rot": `${rot}deg`, "--step": `${step}deg` } as React.CSSProperties}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
      >
        <div className="bp-ring-track" aria-hidden />
        <div className="bp-ring-spin" role="tablist" aria-label={label}>
          {items.map((it, i) => (
            <button
              key={it.value}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={tabId(it.value)}
              aria-controls={panelId}
              aria-selected={i === index}
              tabIndex={i === index ? 0 : -1}
              data-index={i}
              className="bp-ring-item"
              data-active={i === index || undefined}
              style={{ "--a": `${i * step}deg` } as React.CSSProperties}
              onClick={() => {
                if (!suppressClick.current) select(i);
              }}
            >
              <span className="bp-ring-item-in">
                <Sticker kind={it.icon} />
                <span className="bp-ring-label">
                  {it.label}
                  {it.count != null && <em>{it.count}</em>}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className="bp-ring-center">
          <Mascot className="bp-ring-mascot" hold={index % 2 ? "stamp" : "magnifier"} />
          <div className="bp-ring-sign" aria-live="polite">
            {/* aria-live 상자는 그대로 두고 안쪽만 갈아 끼운다. 상자째 다시 만들면 낭독이 끊긴다. */}
            <span className="bp-ring-sign-in" key={active.value}>
              <strong>{active.en}</strong>
              <span className="bp-ring-desc">{active.desc}</span>
            </span>
          </div>
        </div>
      </div>
      <p className="bp-ring-hint" aria-hidden>
        항목을 누르거나 링을 돌려 보세요 · ← → 키로도 이동해요
      </p>
    </div>
  );
}
