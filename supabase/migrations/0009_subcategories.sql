-- 口袋: many more 細項, and anyone signed in can add a new one from the 記錄 sheet's search.
-- Paste into Supabase → SQL Editor → Run (once). Only adds things; one transaction.
--
-- Built-in 細項 have created_by = null. Ones people add get created_by = that person and
-- sort_order 500 (after the built-in ones). Names: 1–12 characters, no spaces at the ends.
-- Everyone signed in can see every 細項, so friends can pick ones you added.

begin;

alter table public.subcategories
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

alter table public.subcategories
  add constraint subcategories_name_check check (char_length(name) between 1 and 12 and name = btrim(name));

create policy "signed-in users add subcategories" on public.subcategories
  for insert to authenticated
  with check (created_by = auth.uid() and sort_order = 500 and name <> '其他');

-- Category ids: 1 美食, 2 咖啡廳, 3 商店, 4 景點 (from 0001). Existing 細項 keep their ids.
insert into public.subcategories (category_id, name, sort_order) values
  (1, '牛肉麵', 6), (1, '日式', 7), (1, '早午餐', 8), (1, '早餐店', 9), (1, '便當', 10),
  (1, '燒肉', 11), (1, '壽司', 12), (1, '丼飯', 13), (1, '居酒屋', 14), (1, '熱炒', 15),
  (1, '台菜', 16), (1, '滷肉飯', 17), (1, '麵食', 18), (1, '鍋貼水餃', 19), (1, '小籠包', 20),
  (1, '港式', 21), (1, '泰式', 22), (1, '越南', 23), (1, '義式', 24), (1, '美式', 25),
  (1, '漢堡', 26), (1, '披薩', 27), (1, '牛排', 28), (1, '咖哩', 29), (1, '印度', 30),
  (1, '中式', 31), (1, '川菜', 32), (1, '海鮮', 33), (1, '燒烤', 34), (1, '吃到飽', 35),
  (1, '素食', 36), (1, '鹹酥雞', 37), (1, '麵包', 38), (1, '冰品', 39), (1, '豆花', 40),
  (1, '手搖飲', 41), (1, '酒吧', 42),
  (2, '精品咖啡', 4), (2, '老宅', 5), (2, '景觀', 6), (2, '茶館', 7), (2, '酒咖', 8), (2, '早午餐', 9),
  (3, '文具', 4), (3, '唱片', 5), (3, '植物', 6), (3, '生活雜貨', 7), (3, '服飾', 8),
  (3, '香氛', 9), (3, '玩具公仔', 10), (3, '市集', 11),
  (4, '夜市', 4), (4, '公園', 5), (4, '步道', 6), (4, '海邊', 7), (4, '寺廟', 8),
  (4, '博物館', 9), (4, '觀景台', 10), (4, '溫泉', 11), (4, '市場', 12)
on conflict (category_id, name) do nothing;

commit;

-- ───────────── Check ─────────────
-- Expect: 美食 43, 咖啡廳 10, 商店 12, 景點 13 (each includes 其他).
select c.name as category, count(s.id) as subcategories
from public.categories c
left join public.subcategories s on s.category_id = c.id
group by c.name, c.sort_order
order by c.sort_order;
