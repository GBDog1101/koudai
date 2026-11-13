-- 口袋: PREVIEW ONLY — shows how your current rankings would become S/A/B/C/D.
-- Safe to run: it only reads, it changes nothing.
-- Paste into Supabase → SQL Editor → Run. Scroll the results; at the bottom are totals per tier.

select
  pr.display_name as person,
  c.name as category,
  s.name as subcategory,
  p.name as place,
  case r.feeling when 'like' then '喜歡' when 'ok' then '還可以' else '不太行' end as feeling_now,
  r.score as score_now,
  case when r.score >= 9.0 then 'S'
       when r.score >= 7.5 then 'A'
       when r.score >= 5.0 then 'B'
       when r.score >= 3.0 then 'C'
       else 'D' end as new_tier
from public.rankings r
join public.profiles pr on pr.id = r.user_id
join public.places p on p.id = r.place_id
join public.subcategories s on s.id = r.subcategory_id
join public.categories c on c.id = s.category_id
order by pr.display_name, r.score desc;
