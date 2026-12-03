-- 口袋: Taiwan micro-tags (FR-06) for 美食 and 咖啡廳.
-- Paste into Supabase → SQL Editor (new tab) → Run (once). One transaction; nothing is deleted.
--
-- Tags can now be hidden (active = false): hidden tags disappear from the pickers,
-- but visits that already used them still show them.

begin;

alter table public.labels add column if not exists active boolean not null default true;
alter table public.attributes add column if not exists active boolean not null default true;

-- 咖啡廳: 很安靜 → 安靜好讀 (same tag, so old visits move with it).
update public.attributes set name = '安靜好讀' where category_id = 2 and name = '很安靜';

-- The new sets, in this order. Existing ones get their new position.
insert into public.attributes (category_id, name, sort_order) values
  (1, '巷弄隱藏', 1), (1, '一人友善', 2), (1, '只收現金', 3), (1, '可訂位', 4), (1, '排隊值得', 5), (1, '份量大', 6),
  (2, '不限時', 1), (2, '有插座', 2), (2, '安靜好讀', 3), (2, '低消一杯飲品', 4), (2, '甜點必點', 5), (2, '好拍採光', 6)
on conflict (category_id, name) do update set sort_order = excluded.sort_order, active = true;

-- Hidden from now on.
update public.attributes set active = false
  where (category_id = 1 and name in ('排隊 30 分以上', '可行動支付'))
     or (category_id = 2 and name = 'Wi-Fi');
-- These 標籤 now overlap with 一人友善 / 安靜好讀 / 排隊值得.
update public.labels set active = false where name in ('一個人', '適合讀書', '要排隊');

commit;

-- ───────────── Check ─────────────
-- Expect: food_tags = 6, cafe_tags = 6, labels = 5, hidden = 6.
select
  (select count(*) from public.attributes where category_id = 1 and active) as food_tags,
  (select count(*) from public.attributes where category_id = 2 and active) as cafe_tags,
  (select count(*) from public.labels where active) as labels,
  (select count(*) from public.attributes where not active) + (select count(*) from public.labels where not active) as hidden;
