"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Full-screen photo viewer: swipe between photos, pinch or double-tap to zoom, drag to look around.
// Close with ✕, a tap outside the photo, swiping down, Esc, or the phone's back gesture.

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

type Point = { x: number; y: number };
type Gesture =
  | { kind: "pinch"; dist: number; mid: Point; scale: number; pan: Point }
  | { kind: "one"; start: Point; pan: Point; time: number; moved: boolean; axis: "x" | "y" | null };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function PhotoViewer({ urls, start, onClose }: { urls: string[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(Math.min(start, urls.length - 1));
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [drag, setDrag] = useState<Point>({ x: 0, y: 0 }); // swipe offset while not zoomed
  const [settling, setSettling] = useState(false); // animate back into place after a gesture

  const box = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ time: number; at: Point } | null>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ scale, pan });
  live.current = { scale, pan };

  // Close through history, so the phone's back gesture and ✕ behave the same way.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const close = useCallback(() => history.back(), []);

  useEffect(() => {
    // Keep Next.js's own history data in the new entry, so going back doesn't reload the page.
    history.pushState({ ...history.state, koudaiPhoto: true }, "");
    const onPop = () => onCloseRef.current();
    window.addEventListener("popstate", onPop);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", onPop);
      document.body.style.overflow = overflow;
      if (tapTimer.current) clearTimeout(tapTimer.current);
    };
  }, []);

  const resetZoom = useCallback(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= urls.length) return;
      setSettling(true);
      setIndex(to);
      resetZoom();
    },
    [urls.length, resetZoom],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, go, index]);

  /** Keep a zoomed photo from being dragged off-screen. */
  function clampPan(p: Point, s: number): Point {
    const w = box.current?.clientWidth ?? 0;
    const h = box.current?.clientHeight ?? 0;
    const maxX = (w * (s - 1)) / 2;
    const maxY = (h * (s - 1)) / 2;
    return { x: Math.max(-maxX, Math.min(maxX, p.x)), y: Math.max(-maxY, Math.min(maxY, p.y)) };
  }

  /** A point on screen, measured from the middle of the viewer. */
  function fromCenter(p: Point): Point {
    const r = box.current!.getBoundingClientRect();
    return { x: p.x - (r.left + r.width / 2), y: p.y - (r.top + r.height / 2) };
  }

  function onPointerDown(e: React.PointerEvent) {
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // some browsers refuse capture for synthetic pointers; the gesture still works
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setSettling(false);
    const pts = [...pointers.current.values()];
    const { scale: s, pan: p } = live.current;
    if (pts.length === 2) {
      gesture.current = { kind: "pinch", dist: dist(pts[0], pts[1]), mid: midpoint(pts[0], pts[1]), scale: s, pan: p };
    } else if (pts.length === 1) {
      gesture.current = { kind: "one", start: pts[0], pan: p, time: Date.now(), moved: false, axis: null };
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];

    if (g.kind === "pinch" && pts.length >= 2) {
      const s = Math.max(1, Math.min(MAX_SCALE, (g.scale * dist(pts[0], pts[1])) / g.dist));
      // Zoom around the fingers: keep the point under them still, and follow them as they move.
      const anchor = fromCenter(g.mid);
      const ratio = s / g.scale;
      const m = midpoint(pts[0], pts[1]);
      const next = {
        x: anchor.x - (anchor.x - g.pan.x) * ratio + (m.x - g.mid.x),
        y: anchor.y - (anchor.y - g.pan.y) * ratio + (m.y - g.mid.y),
      };
      setScale(s);
      setPan(clampPan(next, s));
      return;
    }

    if (g.kind === "one") {
      const dx = e.clientX - g.start.x;
      const dy = e.clientY - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) > 8) g.moved = true;
      if (!g.moved) return;
      if (live.current.scale > 1) {
        setPan(clampPan({ x: g.pan.x + dx, y: g.pan.y + dy }, live.current.scale));
      } else {
        g.axis ??= Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        // Resist at the first/last photo; only allow dragging down to close.
        const atEdge = (index === 0 && dx > 0) || (index === urls.length - 1 && dx < 0);
        setDrag(g.axis === "x" ? { x: atEdge ? dx / 3 : dx, y: 0 } : { x: 0, y: Math.max(0, dy) });
      }
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;

    if (g.kind === "pinch") {
      // One finger still down: carry on as a drag from here.
      const rest = [...pointers.current.values()];
      gesture.current = rest.length
        ? { kind: "one", start: rest[0], pan: live.current.pan, time: Date.now(), moved: true, axis: null }
        : null;
      if (live.current.scale < 1.05) {
        setSettling(true);
        resetZoom();
      }
      return;
    }

    if (pointers.current.size > 0) return;
    gesture.current = null;
    setSettling(true);

    if (g.moved) {
      const width = box.current?.clientWidth ?? 1;
      if (drag.y > 120) close();
      else if (drag.x < -width * 0.18) go(index + 1);
      else if (drag.x > width * 0.18) go(index - 1);
      setDrag({ x: 0, y: 0 });
      return;
    }

    // A tap: double-tap zooms in/out; a single tap outside the photo closes.
    const at = { x: e.clientX, y: e.clientY };
    const prev = lastTap.current;
    if (prev && Date.now() - prev.time < 300 && dist(prev.at, at) < 30) {
      lastTap.current = null;
      if (tapTimer.current) clearTimeout(tapTimer.current);
      if (live.current.scale > 1) resetZoom();
      else {
        const p = fromCenter(at);
        setScale(DOUBLE_TAP_SCALE);
        setPan(clampPan({ x: p.x * (1 - DOUBLE_TAP_SCALE), y: p.y * (1 - DOUBLE_TAP_SCALE) }, DOUBLE_TAP_SCALE));
      }
      return;
    }
    lastTap.current = { time: Date.now(), at };
    const onPhoto = (e.target as HTMLElement).tagName === "IMG";
    if (!onPhoto && live.current.scale === 1) {
      tapTimer.current = setTimeout(() => {
        if (lastTap.current?.time && Date.now() - lastTap.current.time >= 290) close();
      }, 300);
    }
  }

  const ease = settling ? "transform 0.25s ease-out" : "none";
  const fade = 1 - Math.min(0.6, drag.y / 400);

  // Rendered on <body> so sliding sheets (which use transforms) can't shrink it, and touches
  // stop here so they don't also drag or close the sheet underneath.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div
      className="fixed inset-0 z-50 select-none"
      style={{ background: `rgba(0,0,0,${fade})` }}
      role="dialog"
      aria-modal="true"
      aria-label="照片"
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onTouchEnd={stop}
      onClick={stop}
    >
      <div
        ref={box}
        className="absolute inset-0 overflow-hidden"
        style={{ touchAction: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="flex h-full w-full"
          style={{
            transform: `translate(calc(${-index * 100}% + ${drag.x}px), ${drag.y}px)`,
            transition: ease,
          }}
        >
          {urls.map((url, i) => (
            <div key={url} className="flex h-full w-full shrink-0 items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt=""
                draggable={false}
                className="max-h-full max-w-full object-contain"
                style={
                  i === index
                    ? { transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transition: ease }
                    : undefined
                }
              />
            </div>
          ))}
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[calc(12px+env(safe-area-inset-top))]">
        <span className="min-w-11" />
        {urls.length > 1 && (
          <span className="rounded-full bg-black/50 px-3 py-1 text-sm text-white">
            {index + 1} / {urls.length}
          </span>
        )}
        <button
          onClick={close}
          aria-label="關閉"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-lg text-white"
        >
          ✕
        </button>
      </div>
    </div>,
    document.body,
  );
}
