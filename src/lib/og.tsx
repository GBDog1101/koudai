// Link-preview pictures (the image LINE, Instagram, iMessage… show under a pasted link).
// Drawn on the server with next/og. Chinese needs a real font, so we fetch just the
// characters each picture uses from Google Fonts (free, a few KB).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { TIER_COLORS, tierOf } from "@/lib/tiers";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_ALT = "Pokodai 口袋";
export const TAGLINE = "不看陌生人的星星,看朋友的排名";

const INK = "#1E2433";
const MUTED = "#5C6270";
const BG = "#F5F6F2";
const LOGO_BG = "#F0F5F3";

async function asset(name: "logo.png" | "pin.png") {
  const data = await readFile(join(process.cwd(), "src/lib/og", name));
  return `data:image/png;base64,${data.toString("base64")}`;
}

async function googleFont(family: string, weight: number, text: string): Promise<ArrayBuffer> {
  const chars = [...new Set(text)].join("");
  const url = `https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(chars)}`;
  const css = await (await fetch(url)).text();
  const src = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/);
  if (!src) throw new Error("font not found");
  const res = await fetch(src[1]);
  if (!res.ok) throw new Error("font download failed");
  return res.arrayBuffer();
}

async function fonts(text: string) {
  const all = text + "0123456789·…";
  const [serif, sans] = await Promise.all([googleFont("Noto+Serif+TC", 700, all), googleFont("Noto+Sans+TC", 500, all)]);
  return [
    { name: "Serif", data: serif, weight: 700 as const, style: "normal" as const },
    { name: "Sans", data: sans, weight: 500 as const, style: "normal" as const },
  ];
}

const clip = (s: string, n: number) => ([...s].length > n ? [...s].slice(0, n - 1).join("") + "…" : s);

/** The plain logo picture: used for every link without its own picture, and as the fallback. */
export async function brandImage() {
  const logo = await asset("logo.png");
  const text = "Pokodai 口袋" + TAGLINE + "和朋友一起記錄、排名吃過的地方";
  let f: Awaited<ReturnType<typeof fonts>> | null = null;
  try {
    f = await fonts(text);
  } catch {
    // No font (Google Fonts unreachable): show the logo alone rather than broken text.
  }
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: LOGO_BG, alignItems: "center", justifyContent: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} width={460} height={460} alt="" />
        {f && (
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 48, maxWidth: 560 }}>
            <div style={{ fontFamily: "Serif", fontSize: 68, color: INK }}>Pokodai 口袋</div>
            <div style={{ fontFamily: "Sans", fontSize: 36, color: INK, marginTop: 20 }}>{TAGLINE}</div>
            <div style={{ fontFamily: "Sans", fontSize: 30, color: MUTED, marginTop: 14 }}>和朋友一起記錄、排名吃過的地方</div>
          </div>
        )}
      </div>
    ),
    { ...OG_SIZE, fonts: f ?? undefined },
  );
}

export interface OgRow {
  name: string;
  detail: string | null;
  rank: number;
  score: number | null;
}

/** A list picture: title, who made it, the first 3 places with their tier stamps. */
export async function listImage({ title, subtitle, rows, total }: { title: string; subtitle: string; rows: OgRow[]; total: number }) {
  const shown = rows.slice(0, 3).map((r) => ({ ...r, name: clip(r.name, 16), detail: r.detail ? clip(r.detail, 10) : null }));
  const more = total - shown.length;
  const footer = more > 0 ? `還有 ${more} 個地方 · 打開看完整排名` : "打開看完整排名";
  const cleanTitle = clip(title, 18);
  const text = "Pokodai 口袋SABCD" + cleanTitle + subtitle + footer + shown.map((r) => r.name + (r.detail ?? "")).join("");

  let f: Awaited<ReturnType<typeof fonts>>;
  try {
    f = await fonts(text);
  } catch {
    return brandImage();
  }
  const pin = await asset("pin.png");

  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: BG, padding: "52px 72px" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pin} width={48} height={48} alt="" />
          <div style={{ fontFamily: "Serif", fontSize: 30, color: MUTED, marginLeft: 14 }}>Pokodai 口袋</div>
        </div>
        <div style={{ fontFamily: "Serif", fontSize: 60, color: INK, marginTop: 22 }}>{cleanTitle}</div>
        <div style={{ fontFamily: "Sans", fontSize: 28, color: MUTED, marginTop: 6 }}>{subtitle}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 22 }}>
          {shown.map((r, i) => {
            const tier = r.score === null ? null : tierOf(r.score);
            const c = tier ? TIER_COLORS[tier] : null;
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", height: 84 }}>
                <div style={{ fontFamily: "Serif", fontSize: 36, color: MUTED, width: 52 }}>{String(r.rank)}</div>
                <div style={{ display: "flex", alignItems: "baseline", flex: 1 }}>
                  <div style={{ fontFamily: "Serif", fontSize: 40, color: INK }}>{r.name}</div>
                  {r.detail && <div style={{ fontFamily: "Sans", fontSize: 26, color: MUTED, marginLeft: 16 }}>{r.detail}</div>}
                </div>
                {tier && c && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: 64,
                      height: 64,
                      borderRadius: 16,
                      background: c.bg,
                      border: `2px solid ${c.border}`,
                      color: c.fg,
                      fontFamily: "Serif",
                      fontSize: 34,
                    }}
                  >
                    {tier}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div style={{ fontFamily: "Sans", fontSize: 26, color: MUTED, marginTop: "auto" }}>{footer}</div>
      </div>
    ),
    { ...OG_SIZE, fonts: f },
  );
}
