-- 口袋: 必點 / 避雷 on visits.
-- Paste into Supabase → SQL Editor (new tab) → Run (once). One transaction; nothing is deleted.
--
-- visit_dishes gets a kind: 'must' (必點) or 'skip' (避雷). Every dish saved so far was a
-- 最愛餐點, so it becomes 必點. Who can read them doesn't change (same as the visit).
-- The place card summary now has 大家必點 and 避雷. 避雷 follows the same rule as labels:
-- shown once ≥ 2 people said it, or ≥ 1 if only one person has logged the place.

begin;

alter table public.visit_dishes
  add column if not exists kind text not null default 'must' check (kind in ('must', 'skip'));

create or replace function public.place_summary(p_place uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with loggers as (select count(distinct user_id) as n from rankings where place_id = p_place),
  need as (select case when n <= 1 then 1 else 2 end as k from loggers),
  attrs as (
    select a.id, a.name, count(distinct v.user_id) as users
    from visit_attributes va join visits v on v.id = va.visit_id join attributes a on a.id = va.attribute_id
    where v.place_id = p_place group by a.id, a.name
  ),
  labs as (
    select l.id, l.name, count(distinct v.user_id) as users
    from visit_labels vl join visits v on v.id = vl.visit_id join labels l on l.id = vl.label_id
    where v.place_id = p_place group by l.id, l.name
  ),
  dishes as (
    select vd.dish_name, count(distinct v.user_id) as users
    from visit_dishes vd join visits v on v.id = vd.visit_id
    where v.place_id = p_place and vd.kind = 'must'
    group by vd.dish_name order by users desc, vd.dish_name limit 5
  ),
  skips as (
    select vd.dish_name, count(distinct v.user_id) as users
    from visit_dishes vd join visits v on v.id = vd.visit_id
    where v.place_id = p_place and vd.kind = 'skip'
    group by vd.dish_name
    having count(distinct v.user_id) >= (select k from need)
    order by users desc, vd.dish_name limit 3
  ),
  price as (
    select price_band from visits where place_id = p_place and price_band is not null
    group by price_band order by count(*) desc limit 1
  )
  select jsonb_build_object(
    'attributes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'users', users) order by users desc)
                            from attrs where users >= (select k from need)), '[]'::jsonb),
    'labels', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'users', users) order by users desc)
                        from labs where users >= (select k from need)), '[]'::jsonb),
    'dishes', coalesce((select jsonb_agg(jsonb_build_object('name', dish_name, 'users', users)) from dishes), '[]'::jsonb),
    'skips', coalesce((select jsonb_agg(jsonb_build_object('name', dish_name, 'users', users)) from skips), '[]'::jsonb),
    'price_band', (select price_band from price)
  );
$$;

commit;

-- ───────────── Check ─────────────
-- Expect: has_kind = 1, must = every dish saved so far (all users), skip = 0, summary_has_skips = true.
select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'visit_dishes' and column_name = 'kind') as has_kind,
  (select count(*) from public.visit_dishes where kind = 'must') as must,
  (select count(*) from public.visit_dishes where kind = 'skip') as skip,
  public.place_summary(gen_random_uuid()) ? 'skips' as summary_has_skips;
