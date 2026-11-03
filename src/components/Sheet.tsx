"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

// Bottom sheet over the map (SPEC v2 §2): 26px top corners, grab handle, soft upward shadow.
// - slides up when it opens, slides down when it closes
// - drag the handle down (or the content, when it's scrolled to the top) to dismiss
// - let go early and it springs back

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)"; // iOS-like
const DURATION = 320;
const DISMISS_DISTANCE = 110; // px dragged down before it closes
const DISMISS_SPEED = 0.55; // px/ms — a quick flick also closes

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Move the sheet panel to `y` px below its open position. */
function placeAt(el: HTMLElement | null, y: number, animate: boolean) {
  if (!el) return;
  el.style.transition = animate && !reduceMotion() ? `transform ${DURATION}ms ${EASE}` : "none";
  el.style.transform = `translateY(${y}px)`;
}

/** Ask whatever sheet is open to slide away (e.g. when the map behind it is tapped). */
export function dismissSheet() {
  window.dispatchEvent(new Event("koudai:dismiss-sheet"));
}

export default function Sheet({
  children,
  onClose,
  label,
  dim = false,
}: {
  children: ReactNode;
  onClose?: () => void;
  label: string;
  /** Darken the map behind (for sheets that need full attention). */
  dim?: boolean;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const closing = useRef(false);
  const drag = useRef<{ startY: number; startT: number; dy: number } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const setY = (y: number, animate: boolean) => placeAt(panelRef.current, y, animate);

  // Slide in: start just below the screen, make the browser register that spot, then animate up.
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    placeAt(el, el.offsetHeight, false);
    void el.getBoundingClientRect(); // forces the start position to apply before animating
    placeAt(el, 0, true);
    setShown(true);
  }, []);

  const dismiss = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const el = panelRef.current;
    setShown(false);
    placeAt(el, el?.offsetHeight ?? 600, true);
    setTimeout(() => onCloseRef.current?.(), reduceMotion() ? 0 : DURATION - 40);
  }, []);

  useEffect(() => {
    window.addEventListener("koudai:dismiss-sheet", dismiss);
    return () => window.removeEventListener("koudai:dismiss-sheet", dismiss);
  }, [dismiss]);

  // ── dragging ──
  const start = (y: number) => {
    drag.current = { startY: y, startT: performance.now(), dy: 0 };
  };
  const move = (y: number) => {
    const d = drag.current;
    if (!d) return;
    const raw = y - d.startY;
    // Down follows the finger; up resists (it's already fully open).
    d.dy = raw > 0 ? raw : raw / 6;
    setY(d.dy, false);
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const speed = d.dy / Math.max(1, performance.now() - d.startT);
    if (d.dy > DISMISS_DISTANCE || (speed > DISMISS_SPEED && d.dy > 24)) dismiss();
    else setY(0, true);
  };

  // The content area can also pull the sheet down, but only when it's scrolled to the top.
  // (Native listeners, because React's touch handlers can't stop the page from scrolling.)
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    let startX = 0;
    let startY = 0;
    let pulling = false;
    const onStart = (e: TouchEvent) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      pulling = false;
    };
    const onMove = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0];
      const down = y - startY;
      // Only a downward pull at the very top — not a sideways swipe (e.g. through photos).
      if (!pulling && body.scrollTop <= 0 && down > 6 && down > Math.abs(x - startX)) {
        pulling = true;
        start(y); // follow the finger from here, so the sheet doesn't jump
      }
      if (pulling) {
        e.preventDefault();
        move(y);
      }
    };
    const onEnd = () => {
      if (pulling) end();
      pulling = false;
    };
    body.addEventListener("touchstart", onStart, { passive: true });
    body.addEventListener("touchmove", onMove, { passive: false });
    body.addEventListener("touchend", onEnd);
    body.addEventListener("touchcancel", onEnd);
    return () => {
      body.removeEventListener("touchstart", onStart);
      body.removeEventListener("touchmove", onMove);
      body.removeEventListener("touchend", onEnd);
      body.removeEventListener("touchcancel", onEnd);
    };
    // start/move/end only touch refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end">
      {dim && (
        <div
          className="pointer-events-auto absolute inset-0 bg-ink/25 transition-opacity duration-300"
          style={{ opacity: shown ? 1 : 0 }}
          onClick={dismiss}
          aria-hidden
        />
      )}
      <section
        ref={panelRef}
        role="dialog"
        aria-label={label}
        className="pointer-events-auto relative flex max-h-[78%] flex-col rounded-t-[26px] bg-surface shadow-[0_-10px_30px_rgba(30,36,51,0.14)] will-change-transform"
        style={{ transform: "translateY(100%)" }}
      >
        {/* Grab handle: drag down to close, or tap it */}
        <div
          className="flex shrink-0 cursor-grab touch-none justify-center pb-2 pt-2.5 active:cursor-grabbing"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            start(e.clientY);
          }}
          onPointerMove={(e) => drag.current && move(e.clientY)}
          onPointerUp={(e) => {
            const d = drag.current;
            // A tap (barely moved) closes too.
            if (d && Math.abs(d.dy) < 4 && performance.now() - d.startT < 300) {
              drag.current = null;
              dismiss();
            } else end();
            e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          onPointerCancel={end}
        >
          <button
            aria-label="關閉"
            onClick={(e) => {
              // Keyboard users: Enter/Space on the handle closes the sheet.
              if (e.detail === 0) dismiss();
            }}
            className="flex h-6 w-20 items-center justify-center"
          >
            <span className="h-1 w-10 rounded-full bg-hairline" />
          </button>
        </div>
        <div ref={bodyRef} className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-6">
          {children}
        </div>
      </section>
    </div>
  );
}
