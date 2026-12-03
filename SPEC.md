# Pokodai 口袋 (Koudai) — Build Spec v2

A social place-ranking app for Taiwan. Users find places on the map, log and rank them by comparing them with similar places they've already ranked, add optional details (photos, who they went with, labels, dishes), and see friends' rankings. Pitch: 「不看陌生人的星星,看朋友的排名」 (skip strangers' stars, see your friends' rankings).

The owner is a beginner programmer. **Build one phase at a time**, explain each step in plain language, and tell the owner exactly what to do whenever an account, key or manual step is needed. The approved interactive prototype (口袋 design canvas) is the visual reference.

**What changed from v1:** Apple MapKit JS replaces MapTiler; logging happens from the map (no separate logging tab); 4-tab navigation; visits, companions, labels, dishes, photos and category attributes; want-to-go list; custom lists; stamp book; map themes; share to LINE.

> **Owner decisions after v2 (Nov 2026)**
> - **No Apple MapKit JS.** The map, place search and map points of interest stay on **MapTiler + MapLibre** (free plan; check MapTiler's terms before launch, including storing search results). Everything below that says MapKit means "our map provider". Keep the `lib/map` provider layer so the provider could still change later.
> - Open/closed status and hours come only from MapTiler search results when available.

---

## 1. Tech stack

- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS**
- **Supabase**: Postgres, Auth (Google only — no email links), Storage (photos), Row Level Security
- **Apple MapKit JS** for the map, place search and place details
  - Requires the Apple Developer Program (US$99/year). The owner must enroll, then create a Maps ID and a MapKit JS private key; walk them through it.
  - Free usage (as published): 250,000 map views and 25,000 service calls per day per membership. Track usage in the MapKit JS Dashboard. Cache searches on the client where allowed.
  - Generate MapKit JS tokens (JWT) on the server in a Next.js route; never ship the private key to the browser.
  - Before storing any Apple place data (names, addresses, coordinates, place IDs), read the Apple Developer Program License Agreement, Schedule 6 (Apple Maps Services), with the owner and store only what it permits. Prefer storing Apple's place identifier plus the user's own data. If storing coordinates is not permitted, design the places table accordingly.
- **Hosting**: Vercel
- Phase 5: installable PWA

Rules:
- Secrets go in `.env.local` only. Never commit keys. Add `.env.local` to `.gitignore`.
- Ask the owner before adding any paid service or anything that could incur charges.
- Mobile-first: design for 390px wide phones; desktop centers the phone-width layout.

---

## 2. Design system (from the approved prototype)

**Feel:** calm, editorial, curated; bright map but grown-up. No thick outlines, no cartoon shadows, no emoji in the UI.

**Colors**

| Token | Hex | Use |
|---|---|---|
| bg | `#F5F6F2` | app background |
| surface | `#FFFFFF` | cards, sheets, nav |
| ink | `#1E2433` | primary text, primary buttons, selected chips |
| muted | `#5C6270` | secondary text |
| muted-2 | `#6B7080` | inactive nav |
| hairline | `#DCDED6` | borders, unselected chips |
| divider | `#ECEDE8` / `#F0F1EC` | separators |
| accent | `#D9643F` | active nav dot, highlights, badges |
| location | `#2B4C7E` | user location dot |

**Category colors**

| Category | ring | text | tint (photo placeholders) |
|---|---|---|---|
| 美食 | `#D9643F` | `#AF4A22` | `#F6E3DA` |
| 咖啡廳 | `#A84B6C` | `#8E3757` | `#F2E0E7` |
| 商店 | `#5D5FB0` | `#4A4C9C` | `#E4E4F4` |
| 景點 | `#3C8A63` | `#2E6E4E` | `#DEEEE5` |

**Map**: MapKit JS "muted standard" style, light color scheme, with a point-of-interest filter that hides chain stores, transit clutter and categories irrelevant to the app where possible. The app's personality comes from its own overlays: score badges, neighborhood clusters, labels and sheets. (MapKit JS can't fully recolor the base map; don't try to imitate the prototype's illustrated ground exactly.)

**Typography**
- Headings, place names, scores: **Noto Serif TC** 700
- Body and UI: **Noto Sans TC** 400/500/700
- Section labels: 12px, bold, letter-spacing 2px, muted

**Shape and depth**
- Cards: radius 22px, shadow `0 6px 20px rgba(30,36,51,0.07)`, no border
- Bottom sheets: radius 26px top corners, grab handle, shadow `0 -10px 30px rgba(30,36,51,0.14)`
- Buttons/chips: fully rounded; primary = ink fill + white text; secondary = white + hairline border
- Touch targets ≥ 44px; text contrast ≥ 4.5:1

**Map markers**
- Logged place: 42px white circle, 2.5px ring in category color, thin line icon (bowl / cup / bag / mountain) in category text color, small tier stamp below in the tier's color. Selected: filled with category color, white icon, scale 1.15.
- Not-yet-logged place: 16px white dot with grey (`#8A8F99`) ring and a small name label; selected = ink-filled 20px dot.
- Cluster (zoomed out): neighborhood-colored circle with white border and white serif count, plus a white name pill below. Count = logged places in that area.

**Map themes** (user-selectable in 我的): at least 森林 (default), 海霧, 杏桃. With MapKit JS, a theme changes the app's overlay colors, cluster colors and sheet tints rather than the base map. Themes can later be unlockable or premium.

---

## 3. Categories and attributes

Stored in tables so they can grow.

Built-in 細項 (expanded Nov 2026, migration 0009):
- **美食**: 小吃, 拉麵, 火鍋, 韓式, 甜點, 牛肉麵, 日式, 早午餐, 早餐店, 便當, 燒肉, 壽司, 丼飯, 居酒屋, 熱炒, 台菜, 滷肉飯, 麵食, 鍋貼水餃, 小籠包, 港式, 泰式, 越南, 義式, 美式, 漢堡, 披薩, 牛排, 咖哩, 印度, 中式, 川菜, 海鮮, 燒烤, 吃到飽, 素食, 鹹酥雞, 麵包, 冰品, 豆花, 手搖飲, 酒吧, 其他
- **咖啡廳**: 手沖, 甜點咖啡, 讀書友善, 精品咖啡, 老宅, 景觀, 茶館, 酒咖, 早午餐, 其他
- **商店**: 書店, 選物, 古著, 文具, 唱片, 植物, 生活雜貨, 服飾, 香氛, 玩具公仔, 市集, 其他
- **景點**: 自然, 老街, 展覽, 夜市, 公園, 步道, 海邊, 寺廟, 博物館, 觀景台, 溫泉, 市場, 其他

**Picking a 細項** (記錄 sheet): up to 8 likely chips (the app's guess from the place's name and map tags, the 細項 you use most, then popular built-in ones) plus a search box over all 細項 in the category. If nothing matches, 「＋ 新增『…』」 adds it (1–12 characters, shared with everyone, `created_by` = who added it). 口袋 › 排名 shows only the 細項 you've ranked something in.

**Labels** (any category): 約會, 聚餐, 慶生, 寵物友善, 送禮 (一個人, 適合讀書, 要排隊 are hidden since 0013 — covered by the tags below)

**Category attributes** (Taiwan micro-tags, FR-06: yes/no facts users tap — in the 記錄 sheet as 「這家…」 for a new visit, and in 補充細節; aggregated per place and usable as map filters):
- 美食: 巷弄隱藏, 一人友善, 只收現金, 可訂位, 排隊值得, 份量大
- 咖啡廳: 不限時, 有插座, 安靜好讀, 低消一杯飲品, 甜點必點, 好拍採光
- Hidden tags (`active = false`) leave the pickers but still show on visits that used them.
- 商店: 可刷卡, 可客製, 有展覽
- 景點: 適合傍晚, 需預約, 免門票

**Price per person (人均)**: NT$200 內 / 200–500 / 500–1000 / 1000 以上

A place shows an attribute once enough users tag it (start with ≥ 2 users, or ≥ 1 if only one person has logged it).

Rankings are always within one subcategory (ramen vs ramen).

---

## 4. Data model (Supabase / Postgres)

- `profiles`: id (= auth user id), display_name, handle (unique), avatar_url, home_city, dietary_restrictions (text[]), disliked_foods (text[]), theme, privacy_default (`private` | `friends`), yearly_goal (int), created_at
- `categories`: id, name, color_ring, color_text, color_tint, sort_order
- `subcategories`: id, category_id, name, sort_order
- `labels`: id, name, sort_order
- `attributes`: id, category_id, name, sort_order, active (labels has active too)
- `places`: id, apple_place_id, name, area (neighborhood), city, lat, lng, created_at — subject to Apple's storage rules; see §1
- `rankings`: one row per user + place. id, user_id, place_id, subcategory_id, tier (`S` | `A` | `B` | `C` | `D`), rank_position (int, within user + subcategory + tier), score (numeric, 1 decimal, hidden; inside the tier's range), visibility (`private` | `friends`), created_at, updated_at. Unique (user_id, place_id).
- `visits`: one row per visit. id, user_id, place_id, ranking_id, visited_on (date), price_band, public_note (≤ 140 chars), private_note (only the owner can ever read it), created_at
- `visit_companions`: visit_id, companion_user_id (friends tagged; they get a notification and may confirm)
- `visit_labels`: visit_id, label_id
- `visit_attributes`: visit_id, attribute_id
- `visit_dishes`: visit_id, dish_name (text), kind (`must` = 必點, `skip` = 避雷)
- `visit_photos`: id, visit_id, storage_path, sort_order (Supabase Storage bucket; resize to max 1600px; strip location metadata from photos before upload)
- `want_to_go`: user_id, place_id, created_at. Primary key (user_id, place_id).
- `lists`: id, owner_id, title, visibility, created_at; `list_items`: list_id, place_id, sort_order; `list_editors`: list_id, user_id (co-editing)
- `follows`: follower_id, following_id, created_at
- `reactions`: user_id, visit_id, created_at; `comments`: id, user_id, visit_id, body, created_at
- `questions` ("問朋友:今天吃什麼?"): id, user_id, body, created_at; `question_answers`: id, question_id, user_id, place_id, note
- `stamps`: user_id, area, collected_at (derived: collected when the user has ≥ 5 ranked places in that area)

**Row Level Security**
- Users read/write their own rows.
- Another user's rankings, visits and photos are readable only if visibility = `friends` and the two follow each other (mutual).
- `private_note` is never readable by anyone but its owner. Put it in a separate table or use column-level protection if needed.
- Reference tables (categories, labels, attributes, places) are readable by any signed-in user.

---

## 5. Ranking algorithm — tiers S / A / B / C / D (owner decision, Nov 2026)

Replaces 喜歡 / 還可以 / 不太行 + a visible 0–10 score. Applied to `rankings` (migration 0008).

1. The user puts the place in a tier: **S** 一定要去 · **A** 很推 · **B** 不錯 · **C** 普通 · **D** 不推. One tap; this is the whole ranking for most logs.
2. Optional: 「和同一層的 N 個地方比一比」 sorts it among the user's places in the same 細項 + tier with binary insertion (你比較喜歡哪一個?, about log₂(n) questions; 「很難比,差不多」 = tie). Without sorting, a new place goes to the bottom of its tier; re-ranking without changing 細項 or tier keeps its place.
3. Each tier owns a hidden score range: S 9.0–10, A 7.5–8.9, B 5.0–7.4, C 3.0–4.9, D 0–2.9. Places are spread evenly across their tier's range by position, so sorting by score always gives S > A > B > C > D and friends' places stay comparable. The app never shows the number.
4. Show the result: the tier stamp + 「S 級 · 在你的『拉麵』裡排第 N 名」.
5. Label packs (我的 → 評級標籤, saved per device): S/A/B/C/D (default) or 夯 / 頂級 / 人上人 / NPC / 拉完了. Only the words change; the database always stores S–D.

`rank_position` is counted inside each tier (per user + 細項), ties share a number. Logging a place again (又去了一次) adds a visit; it does not re-rank unless the user chooses 「重新排名」.

Pure, unit-tested functions in `lib/ranking.ts`; colors and label packs in `lib/tiers.ts`.

---

## 6. Navigation and screens

**Bottom nav (4 tabs):** 動態 · 地圖 · 口袋 · 我的. Active = ink with an accent dot below; inactive = muted-2. The app opens on 地圖. There is no separate logging tab: logging always starts from a place.

### 地圖 (Map) — the home of logging
- Full-screen MapKit JS map.
- Top: floating search bar ("搜尋地點、標籤") with an ink filter button (count badge in accent), and a horizontal row of category chips (全部 / 美食 / 咖啡廳 / 商店 / 景點, each with a color dot).
- Right: zoom +/−, locate-me.
- Zoomed out: neighborhood clusters of logged places; tap to zoom in.
- Zoomed in: logged places as score badges, plus nearby not-yet-logged places as small dots with names (from MapKit point-of-interest data).
- Floating 「＋ 記錄這裡」 button (bottom right): opens the 你在這裡嗎? sheet: nearest not-yet-logged places by distance, a search field, and the hint 「找不到?在地圖上長按,就能新增一個地點」.
- Long-press the map → create a custom place at that point (name + category), then log it.
- **Place card** (bottom sheet, opened by tapping any place):
  - Category line, serif name, open/closed status and hours
  - Info chips: 人均, top attributes, labels
  - Buttons: 導航 (Apple Maps / Google Maps / copy address), 電話, 訂位 (if a booking link exists)
  - Not logged yet: friends' average score + one friend quote; primary 「我去過,記錄」, secondary 「想去」 (bookmark toggle)
  - Logged: my score + rank text, friends' average, my note; buttons 「又去了一次」 and 「看{細項}排名」
  - Further down (scroll): 大家必點 and 避雷 first (避雷 only once ≥ 2 people said it, or one person has logged the place), then my visits timeline, friends' notes with their 必點/避雷, photos
- **Filter sheet**: 條件 (營業中, 有插座, 不限時, 寵物友善, 人均 500 內, 朋友去過), 我的分數 (不限 / 8.0 以上 / 8.5 以上), 顯示 (還沒記錄的地方 on/off); 清除 / 顯示 N 個地方.

### Logging flow (sheets over the map; the map stays visible behind)
- **記錄 sheet**: place name + area; 類別 chips (pre-filled from the place); 細項 chips (+其他); 評級 (S / A / B / C / D with short hints); button 「完成記錄」, plus 「和同一層的 N 個地方比一比」 when the tier already has places. Note under the button: details can be added after ranking.
- **Compare sheet**: 「拉麵 · 2 / 3」, question 你比較喜歡哪一個?, the new place (ink border) vs an existing place (with its tier stamp), 「很難比,差不多」.
- **Done + 補充細節 sheet**: tier stamp (lands with a small stamp animation), 「{名稱} 已收進口袋」, rank sentence, then an optional details card:
  - 照片 (up to 10), 和誰去 (friend chips), 造訪日期 (今天 / 昨天 / 選擇日期), 標籤, category attributes, 人均消費, 必點 (up to 5) and 避雷 (up to 3) as short tags, 筆記(朋友看得到), 私人筆記(只有你看得到)
  - Buttons: 稍後再補 / 完成
- On completion: return to the map with the place card open, the new score badge on the map, and a toast showing stamp progress (「公館 集章 4 / 5」 or 「收集到『公館』章!」).

Logging can also start from: the 動態 feed (「我也去過」 on a friend's post), a 想去 item, or search results. All of these open the map with the place selected and the 記錄 sheet open.

### 動態 (Feed)
- Serif 口袋 title + notifications; search field (places, friends, labels)
- Chips: 朋友推薦 · 附近 · 本週熱門
- 「問朋友:今天吃什麼?」 composer → question post; friends answer with places
- Visit cards: friend + companions (「和 小安、Yuki」) + time; category line; serif place name; score ring; photos; labels; note in 「」; 必點 / 避雷 lines (green / orange); reactions and comment count; buttons 想去/已存 and 我也去過 / 我的紀錄
- 「分享到 LINE」 on cards and lists (LINE share URL scheme; no in-app chat)

### 口袋 (My lists)
Segmented tabs with counts: **去過** (all ranked places, newest first, with date and score) · **想去** · **排名** (category tabs → subcategory chips → ranked list) · **清單** (custom lists such as 「台南兩天一夜」, shareable, optional co-editing; 「+ 建立新清單」).

### 我的 (Profile)
- Avatar, name, handle, followers/following
- Stats: 去過 · 想去 · 連續探索 (weekly streak)
- Yearly goal with progress bar (default 50; editable)
- 集章冊 (stamp book): one stamp per neighborhood (collected at 5 ranked places), later cities (台南, 台中, 東京…) shown locked; collected stamps are filled in the area color and slightly rotated like a real stamp
- 口味分析: top subcategories by count with bars
- 地圖主題 picker
- Settings: 家鄉城市, 飲食限制, 不吃的食物, 匯入 Google 地圖清單, 隱私設定, sign out

---

## 7. Phases (build in order; stop after each for the owner to test)

**Phase 1 — Foundations + map**
- Project setup, Tailwind tokens, fonts, 4-tab nav
- Supabase project, tables, RLS, seed categories/labels/attributes
- Login + simple profile
- Apple Developer setup with the owner, server-side MapKit JS token route, map with locate-me
- Place search and not-yet-logged place dots; place card (read-only)
- Done when: the owner can open the map, find a real place near NTU, and open its place card.

**Phase 2 — Log and rank from the map**
- 記錄 → compare → done sheets, ranking algorithm + unit tests
- Score badges, clustering, 「＋ 記錄這裡」 nearby sheet, long-press custom places
- 想去 toggle; 口袋 tab (去過 / 想去 / 排名)
- Done when: the owner can log 10 places entirely from the map and see correct rankings.

**Phase 3 — Details**
- 補充細節: photos (Supabase Storage), companions, date, labels, attributes, price, dishes, public + private notes
- Visits timeline and aggregated attributes/dishes on the place card
- Map filter sheet using attributes
- Done when: details save correctly, private notes are invisible to other accounts, and filters work.

**Phase 4 — Friends**
- Follow by handle or invite link; mutual visibility
- 動態 feed, reactions, comments, 問朋友 questions
- Companion tagging notifications; share to LINE; custom 清單 with sharing
- Done when: two test accounts can follow each other, see each other's visits, and answer a question.

**Phase 5 — Delight + polish**
- 集章冊, yearly goal, streak, 口味分析, themes, stamp toast
- PWA (installable, icon), loading/empty/error states, basic feature analytics (no personal data)
  - PWA done early (2026-12-03): app name "Pokodai 口袋" (home-screen label "Pokodai"), pin icon from the logo, manifest opens on /map full screen, 我的 → 加到主畫面 card (iPhone steps, Android 安裝 button, hidden once installed). No offline mode.
  - L2 done 2026-12-03 (0014): a tagged person can remove their own tag from 通知, the feed card or the place's 朋友怎麼說 (RemoveTagSheet). The tagger is not notified and may tag them again.
  - L4 done 2026-12-03 (0015): 檢舉 sheet (6 reasons + note) on friends' visits (feed ⋯, 朋友怎麼說 ⋯), comments, 問朋友 questions/answers, people (朋友 page); report_content() records a server-side snapshot into the private reports table; public /share and /l pages have an email 檢舉 link. Review steps: docs/handling-reports.md.
  - Link previews done 2026-12-03 (FR-21): every page has og/twitter tags; logo picture for all links (src/app/opengraph-image.tsx); /share/[id] and /l/[id] draw title + top 3 with tier stamps (src/lib/og.tsx, Chinese font subset from Google Fonts, falls back to the logo picture). Shows only what the public page shows.
- Deploy to Vercel; invite about 20 test users

---

## 8. Out of scope for now

In-app chat (use share to LINE), business accounts and paid features, booking/affiliate integrations, recommendation algorithms, cities outside Taiwan (keep the data model ready for them).
