# 口袋 — Phase 1 setup (things you do yourself)

The code is ready. These steps need **your** accounts, so Claude can't do them for you.
Do them in order. Everything here is free.

---

## Step 1 — Create a Supabase project (database + login) · ~5 min

1. Go to **https://supabase.com** → **Start your project** → sign up (GitHub or email).
2. Click **New project**.
   - Name: `koudai`
   - Database password: click **Generate**, then save it in your password manager (you rarely need it).
   - Region: **Northeast Asia (Tokyo)** or **Southeast Asia (Singapore)** — closest to Taiwan.
   - Plan: **Free**.
3. Wait ~1 minute for it to finish setting up.

## Step 2 — Create the tables

1. In your Supabase project, open **SQL Editor** (left sidebar) → **New query**.
2. Open the file `supabase/migrations/0001_init.sql` in this folder, copy **everything**, paste it in.
3. Click **Run**. You should see "Success. No rows returned".
4. Check: **Table Editor** → `categories` should show 美食, 咖啡廳, 商店, 景點.

Only run this file once. Running it again will give "already exists" errors (harmless, but nothing new happens).

## Step 3 — Give the app your Supabase keys

1. In Supabase: **Project Settings** (gear icon) → **API** (may be called **API Keys** / **Data API**).
2. Copy the **Project URL** and the **anon public** key (newer projects call it the **publishable** key, starting `sb_publishable_`).
   Never copy the `service_role` / `secret` key into this app.
3. In this project folder, make a copy of `.env.example` named `.env.local` and fill in the two values:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...   (or sb_publishable_...)
   ```

`.env.local` is already ignored by git, so your keys won't be uploaded anywhere.

## Step 4 — Tell Supabase where the app lives

Supabase → **Authentication** → **URL Configuration**:
- **Site URL**: `http://localhost:3000`
- **Redirect URLs** → **Add URL**: `http://localhost:3000/auth/callback`

(When we put the app online in Phase 4, we'll add the real address here too.)

## Step 5 — Google login · ~15 min

口袋 only uses Google login (no email links), so this step is required.

1. Go to **https://console.cloud.google.com** → create a project called `koudai`.
2. **Google Auth Platform** (older name: **APIs & Services → OAuth consent screen**): choose **External**, fill in the app name `口袋` and the support email. While the app is in **Testing**, only people you add under **Audience → Test users** can log in. Press **Publish app** to let anyone with a Google account in.
3. **Clients → Create client** (older: **Credentials → Create credentials → OAuth client ID**) → type **Web application**.
   - **Authorized redirect URIs** → add: `https://YOUR-PROJECT-ID.supabase.co/auth/v1/callback`
     (Copy the exact address from Supabase → Authentication → Sign In / Providers → Google, which shows it.)
4. Copy the **Client ID** and **Client secret**.
5. Supabase → **Authentication → Sign In / Providers → Google** → turn on, paste both, **Save**.

For publishing, Google also asks for a home page, privacy policy and terms link:
`https://koudai-zeta.vercel.app`, `/privacy` and `/terms`, with `koudai-zeta.vercel.app` as an authorized domain.

## Step 6 — Start the app and log in

In the terminal, inside this folder:

```bash
npm run dev
```

Open **http://localhost:3000** and press **使用 Google 登入**.

Note: inside LINE, Instagram, Facebook or Threads, Google refuses to log in. The login page notices this
and asks people to open the page in Safari or Chrome instead.

---

## Optional now: MapTiler place search · ~3 min

Without this, you type place names in by hand (「自己新增」), which is fine for testing.
With it, the search box suggests real places in Taiwan with their location. You'll need this key in Phase 2 anyway.

1. Sign up at **https://cloud.maptiler.com** (Free plan — no card needed).
2. **Account → API keys** → copy the default key.
3. Add it to `.env.local`:  `NEXT_PUBLIC_MAPTILER_KEY=your_key`
4. Stop `npm run dev` (Ctrl + C) and start it again.

⚠️ Before launching publicly: MapTiler's free plan is for non-commercial use, and its terms limit
how long you may store search results. Read their terms and confirm we're allowed to save place
names + coordinates (SPEC.md asks for this check).

---

## Phase 1 test checklist

- [ ] Log in with Google
- [ ] 我的檔案 (top right of 動態): change your display name and handle
- [ ] Log **10 places** — try a few in the same subcategory (e.g. 4 ramen shops) so you get asked to compare
- [ ] Use 喜歡 / 還可以 / 不太行 on different places
- [ ] Try 「很難比,跳過」 once — the two places should get the same score
- [ ] Log a place you already logged — it should say 你已經記錄過 and re-rank it
- [ ] 排名: tabs and chips show the right places, best first, scores make sense

Running the ranking tests yourself: `npm test`

---

# Phase 2 — Map

## Step 1 — One small database update · ~1 min

This lets you set the location of places you typed in by hand (「自己新增」).

1. Supabase → **SQL Editor** → **New query**.
2. Copy everything in `supabase/migrations/0002_place_locations.sql`, paste, **Run**.
   You should see "Success. No rows returned".

## Step 2 — Restart the app

In the terminal running `npm run dev`: press **Ctrl + C**, then run `npm run dev` again.
(Starting the app now also copies a map helper file into `public/` — that's expected.)

The map uses your MapTiler key from Phase 1. The free plan has a monthly limit on map views,
which is plenty for testing. It won't charge you; it just stops loading the map if the limit is hit.

## Phase 2 test checklist

- [ ] 地圖 shows a calm green map with all your places (pins when zoomed in, numbered circles when zoomed out)
- [ ] Tap a numbered circle → the map zooms in
- [ ] Tap a pin → card with name, 「你的拉麵第 N 名」, score, note, 導航 and 看拉麵排名
- [ ] 導航 opens Google Maps (or Apple Maps on iPhone) with directions
- [ ] Filter button → pick 類別, 細項, 我的分數 → 顯示 N 個地方 → only those show; 清除 resets
- [ ] Search box finds your places by name
- [ ] Locate button (⌖) asks permission, then shows a blue dot where you are
- [ ] "N 個地方還沒有位置 · 設定" → pick a place → move the map so the cross is on it → 確定位置 → it appears as a pin
- [ ] Log a new place → 完成 screen → 在地圖上看 jumps right to it

Note: locate-me only works on `http://localhost:3000` or an `https://` address — not on your
phone via the `192.168…` network address. We'll get a real https address in Phase 4.
