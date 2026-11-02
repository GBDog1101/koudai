# 口袋 (Koudai) — Build Spec

A social place-ranking app for Taiwan. Users log places they visit, rank them by comparing them with similar places they have already ranked, see their rankings on a styled map, and follow friends' rankings. Pitch: 「不看陌生人的星星,看朋友的排名」 (skip strangers' stars, see your friends' rankings).

The owner is a beginner programmer. **Build one phase at a time**, explain each step in plain language, and tell the owner exactly what to do whenever an account, key or manual step is needed.

---

## 1. Tech stack

- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS**
- **Supabase**: Postgres database, Auth (Google login + email magic link), Row Level Security
- **MapLibre GL JS** for the map, with **MapTiler** vector tiles and a custom style matching section 2
- **Place search / geocoding**: MapTiler Geocoding API to start (check its usage terms, including whether results may be stored). Store our own copy of name + coordinates only where the terms allow.
- **Hosting**: Vercel
- Later: make it an installable PWA (Phase 4)

Rules:
- Secrets go in `.env.local` only. Never commit keys. Add `.env.local` to `.gitignore`.
- Ask the owner before adding any paid service or anything that could incur charges.
- Mobile-first: design for 390px wide phones; desktop just centers the phone-width layout.

---

## 2. Design system (from the approved prototype)

**Feel:** calm, editorial, curated; bright illustrated map but grown-up. No thick outlines, no cartoon shadows, no emoji.

**Colors**
| Token | Hex | Use |
|---|---|---|
| bg | `#F5F6F2` | app background |
| surface | `#FFFFFF` | cards, sheets, nav |
| ink | `#1E2433` | primary text, primary buttons, selected chips |
| muted | `#5C6270` | secondary text |
| muted-2 | `#6B7080` | inactive nav |
| hairline | `#DCDED6` | borders, unselected chips |
| divider | `#ECEDE8` | separators |
| accent | `#D9643F` | active nav dot, highlights, filter badge |
| location | `#2B4C7E` | user location dot |

**Category colors** (ring = borders/fills, text = colored text on white)
| Category | ring | text |
|---|---|---|
| 美食 | `#D9643F` | `#AF4A22` |
| 咖啡廳 | `#A84B6C` | `#8E3757` |
| 商店 | `#5D5FB0` | `#4A4C9C` |
| 景點 | `#3C8A63` | `#2E6E4E` |

**Map colors**: ground `#E8EFE3`, water `#CFE3EC`, parks `#D5E6CB`, major roads `#FFFFFF`, minor roads `#F6F8F3`, small labels muted green/blue. Hide clutter (chain-store POIs, most transit icons).

**Typography**
- Headings, place names, scores: **Noto Serif TC** 700
- Body and UI: **Noto Sans TC** 400/500/700
- Section labels: 12px, bold, letter-spacing 2px, muted color

**Shape and depth**
- Cards: radius 22px, shadow `0 6px 20px rgba(30,36,51,0.07)`, no border
- Buttons/chips: fully rounded; primary = ink fill + white text; secondary = white + hairline border
- Floating map controls: white, radius 16px, soft shadow
- Touch targets ≥ 44px; text contrast ≥ 4.5:1

**Map markers**
- Place: 42px white circle, 2.5px ring in category color, thin line icon in category text color (bowl / cup / bag / mountain), small ink pill below with the score in serif. Selected: filled with category color, white icon, scaled 1.15.
- Cluster (zoomed out): circle in neighborhood color, 3px white border, white serif count, soft shadow, with a white label pill of the area name below.

---

## 3. Categories

Fixed list to start (store in a table so it can grow):

- **美食**: 拉麵, 韓式, 火鍋, 小吃, 甜點, 其他
- **咖啡廳**: 手沖, 甜點咖啡, 讀書友善, 其他
- **商店**: 書店, 選物, 古著, 其他
- **景點**: 自然, 老街, 展覽, 其他

Rankings are always **within one subcategory** (ramen vs ramen). Category views show all subcategories mixed, sorted by score.

---

## 4. Data model (Supabase / Postgres)

- `profiles`: id (= auth user id), display_name, avatar_url, handle (unique), created_at
- `categories`: id, name, color_ring, color_text, sort_order
- `subcategories`: id, category_id, name, sort_order
- `places`: id, name, lat, lng, address, area (neighborhood label, e.g. 公館), city, source (e.g. "maptiler"), source_id, created_at
- `logs`: id, user_id, place_id, subcategory_id, feeling (`like` | `ok` | `dislike`), note (≤ 140 chars), rank_position (integer, within user + subcategory), score (numeric 0–10, 1 decimal), visibility (`private` | `friends`, default `private`), created_at, updated_at. Unique (user_id, place_id).
- `follows`: follower_id, following_id, created_at. Primary key (follower_id, following_id).

**Row Level Security**
- Users can read/write their own logs.
- Users can read another user's logs only if visibility = `friends` AND they follow each other (mutual), to start.
- `places`, `categories`, `subcategories`: readable by any signed-in user.

---

## 5. Ranking algorithm

Goal: place a new log correctly in the user's list for that subcategory with as few questions as possible.

1. The user picks a feeling: 喜歡 / 還可以 / 不太行. This chooses a **bucket**: like = 6.7–10.0, ok = 3.4–6.6, dislike = 0.0–3.3.
2. Take the user's existing logs **in the same subcategory and same bucket**, ordered best → worst.
3. **Binary insertion**: compare the new place with the middle item ("你比較喜歡哪一個?"). Narrow to the upper or lower half based on the answer; repeat until the position is found. That takes about log₂(n) questions (≈ 6 questions even for 50 places).
4. "很難比,跳過" = treat as equal: insert directly next to that item and stop.
5. After insertion, **recompute scores** for every item in that bucket: spread evenly from the bucket's top to bottom by position (one item → top of bucket; ties allowed to share).
6. Show the result: score + "在你的「拉麵」裡排第 N 名".

If the bucket is empty, insert with no questions.

Write this as a pure, unit-tested function (e.g. `lib/ranking.ts`) separate from the UI.

---

## 6. Screens

Bottom nav (white, hairline top border): 動態 · 地圖 · 記錄 · 排名. Active = ink text with a small accent dot below; inactive = muted-2.

**動態 (Feed)**: serif "口袋" title + tagline; cards of friends' recent logs: avatar initial, friend name + time, category line in category text color ("中山 · 美食 › 拉麵"), place name (serif), score ring in category color, note in 「」 quotes, buttons 存到口袋 / 在地圖上看.

**地圖 (Map)**: full-screen styled map.
- Top: floating search bar ("搜尋你的口袋名單") with an ink filter button; filter count badge in accent.
- Active filters show as a dark pill under the search bar with 清除.
- Right side: zoom +/−, locate-me.
- Zoomed out: clusters by neighborhood (MapLibre GeoJSON source with `cluster: true`), tap to zoom in.
- Zoomed in: place markers as in section 2; tapping one opens a bottom card: category line, serif name, "你的拉麵第 1 名", score ring, note, buttons 導航 (opens Google/Apple Maps directions) and 看拉麵排名.
- User location via the browser Geolocation API (ask permission; works on https only). Never store or share live location.
- Filter drawer (slides in from the right): 類別 chips (with color dots) → 細項 chips for the chosen category → 我的分數 (不限 / 8.0 以上 / 8.5 以上) → 清除 / 顯示 N 個地方.

**記錄 (Log)**: place search → selected place card; 類別 chips; 細項 chips (+其他); 整體感覺 (喜歡 / 還可以 / 不太行); optional one-line note; button 下一步:比較排名.

**比較 (Compare)**: label "拉麵 · 2 / 3"; serif question 你比較喜歡哪一個?; two cards (new place with ink border vs existing place with its score); divider with 還是; link 很難比,跳過.

**完成 (Done)**: serif score in a ring, "小島書店 已收進口袋", rank sentence, buttons 在地圖上看 / 看我的排名.

**排名 (Rankings)**: title 我的排名 + 分享清單; segmented category tabs with counts and color dots; subcategory chips (全部 + subs); ranked list card: rank number (first place in category text color), serif name, area · sub, score ring.

---

## 7. Phases (build in order; stop after each for the owner to test)

**Phase 1 — Foundations + log & rank**
- Project setup, Tailwind design tokens, fonts, bottom nav
- Supabase project, tables, RLS, seed categories
- Login (Google + email magic link) and a simple profile
- 記錄 → 比較 → 完成 flow with the ranking algorithm (+ unit tests)
- 排名 screen with category tabs and subcategory chips
- Done when: the owner can log 10 places, get sensible scores, and see them ranked correctly.

**Phase 2 — Map**
- MapTiler key, custom style matching section 2
- Markers, clustering, bottom card, locate-me, filter drawer
- Done when: all logged places appear correctly and filters work.

**Phase 3 — Friends**
- Follow by handle or invite link; mutual-follow visibility
- 動態 feed; share a list by link (read-only page)
- Done when: two test accounts can follow each other and see each other's shared logs.

**Phase 4 — Polish + test**
- PWA (installable, app icon), loading/empty/error states, basic analytics of feature use (no personal data)
- Deploy to Vercel; invite ~20 test users

---

## 8. Out of scope for now
Business accounts or paid features, comments/chat, recommendation algorithms, photos (maybe later), cities outside Taiwan (design data so they can be added).
