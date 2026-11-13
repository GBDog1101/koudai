// Builds the HTML for map pins and clusters (SPEC.md section 2, "Map markers").
// These are plain DOM elements because MapLibre places them on the map itself.
import type { PinBadge } from "../types";

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const ICONS: Record<string, string> = {
  // bowl
  美食: '<path d="M4 11h16a8 8 0 0 1-16 0Z"/><path d="M9 4.5v3M12 3.5v4M15 4.5v3"/>',
  // cup
  咖啡廳:
    '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5Z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M9 3.5v3M12 3.5v3"/>',
  // bag
  商店: '<path d="M5.5 8.5h13l-1 11.5h-11Z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
  // mountain
  景點: '<path d="M3 19.5 9.5 9l4 6 2.5-3.5 5 8Z"/>',
};

/** The icon's SVG path data (24×24 box), for drawing it onto a canvas. */
export function iconPaths(categoryName: string): string[] {
  const svg = ICONS[categoryName] ?? "";
  return [...svg.matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
}

export function iconSvg(categoryName: string, color: string, size = 20): string {
  const paths = ICONS[categoryName] ?? '<circle cx="12" cy="12" r="5"/>';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

export interface PinInfo {
  name: string;
  badge: PinBadge;
  categoryName: string;
  ring: string;
  text: string;
}

/** 42px white circle with a category ring + icon, and a small tier stamp underneath. */
export function createPinElement(info: PinInfo, onClick: () => void): HTMLElement {
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", `${info.name} ${info.badge.text}`);
  el.style.cssText = "background:none;border:0;padding:0;cursor:pointer;";
  el.innerHTML = `
    <div data-inner style="display:flex;flex-direction:column;align-items:center;transition:transform .15s ease;">
      <div data-circle style="width:42px;height:42px;border-radius:50%;background:#fff;border:2.5px solid ${info.ring};display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(30,36,51,.12);box-sizing:border-box;"></div>
      <div style="margin-top:-6px;min-width:20px;text-align:center;background:${info.badge.bg};color:${info.badge.fg};border:1px solid ${info.badge.border};border-radius:6px;padding:0 5px;font:700 11px/1.5 var(--font-serif);white-space:nowrap;">${escapeHtml(info.badge.text)}</div>
    </div>`;
  setPinSelected(el, info, false);
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return el;
}

export function setPinSelected(el: HTMLElement, info: PinInfo, selected: boolean) {
  const inner = el.querySelector<HTMLElement>("[data-inner]")!;
  const circle = el.querySelector<HTMLElement>("[data-circle]")!;
  inner.style.transform = selected ? "scale(1.15)" : "scale(1)";
  circle.style.background = selected ? info.ring : "#fff";
  circle.innerHTML = iconSvg(info.categoryName, selected ? "#fff" : info.text);
  el.style.zIndex = selected ? "2" : "1";
}

/** Colored circle with the count, and a white pill with the neighborhood name. */
export function createClusterElement(count: number, onClick: () => void): HTMLElement {
  const size = count < 5 ? 40 : count < 20 ? 48 : 56;
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", `${count} 個地方,點一下放大`);
  el.style.cssText = "background:none;border:0;padding:0;cursor:pointer;";
  el.innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;">
      <div data-circle style="width:${size}px;height:${size}px;border-radius:50%;background:#5C6270;border:3px solid #fff;box-shadow:0 6px 16px rgba(30,36,51,.18);display:flex;align-items:center;justify-content:center;color:#fff;font:700 ${size * 0.38}px/1 var(--font-serif);box-sizing:border-box;">${count}</div>
      <div data-label style="margin-top:4px;background:#fff;color:#1E2433;border-radius:999px;padding:2px 9px;font:500 11px/1.5 var(--font-sans);box-shadow:0 2px 8px rgba(30,36,51,.1);white-space:nowrap;display:none;"></div>
    </div>`;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return el;
}

export function fillCluster(el: HTMLElement, color: string, area: string | null) {
  el.querySelector<HTMLElement>("[data-circle]")!.style.background = color;
  const label = el.querySelector<HTMLElement>("[data-label]")!;
  if (area) {
    label.textContent = area;
    label.style.display = "block";
  }
}

/** Most common value in a list (used to name and color a cluster). */
export function mostCommon<T>(values: T[]): T | null {
  const counts = new Map<T, number>();
  let best: T | null = null;
  let bestCount = 0;
  for (const v of values) {
    if (v === null || v === undefined || v === "") continue;
    const n = (counts.get(v) ?? 0) + 1;
    counts.set(v, n);
    if (n > bestCount) {
      best = v;
      bestCount = n;
    }
  }
  return best;
}
