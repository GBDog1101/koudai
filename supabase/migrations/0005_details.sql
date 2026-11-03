-- 口袋 v2 Phase 3: visit details (labels, attributes, dishes, companions, photos) + place summaries.
-- Paste into Supabase → SQL Editor → Run (once). One transaction: if anything fails, nothing changes.

begin;

-- ───────────── Category tint (photo placeholders) ─────────────
alter table public.categories add column if not exists color_tint text;
update public.categories set color_tint = case name
  when '美食' then '#F6E3DA' when '咖啡廳' then '#F2E0E7' when '商店' then '#E4E4F4' when '景點' then '#DEEEE5' end;

-- ───────────── Reference tables ─────────────
create table public.labels (
  id int generated always as identity primary key,
  name text not null unique,
  sort_order int not null default 0
);
insert into public.labels (name, sort_order) values
  ('約會', 1), ('聚餐', 2), ('一個人', 3), ('慶生', 4), ('適合讀書', 5), ('寵物友善', 6), ('要排隊', 7), ('送禮', 8);

create table public.attributes (
  id int generated always as identity primary key,
  category_id int not null references public.categories (id),
  name text not null,
  sort_order int not null default 0,
  unique (category_id, name)
);
insert into public.attributes (category_id, name, sort_order) values
  (1, '排隊 30 分以上', 1), (1, '只收現金', 2), (1, '可行動支付', 3), (1, '份量大', 4),
  (2, '有插座', 1), (2, 'Wi-Fi', 2), (2, '不限時', 3), (2, '很安靜', 4),
  (3, '可刷卡', 1), (3, '可客製', 2), (3, '有展覽', 3),
  (4, '適合傍晚', 1), (4, '需預約', 2), (4, '免門票', 3);

alter table public.labels enable row level security;
alter table public.attributes enable row level security;
create policy "signed-in users read labels" on public.labels for select to authenticated using (true);
create policy "signed-in users read attributes" on public.attributes for select to authenticated using (true);

-- ───────────── Visit details ─────────────
create table public.visit_labels (
  visit_id uuid not null references public.visits (id) on delete cascade,
  label_id int not null references public.labels (id),
  primary key (visit_id, label_id)
);
create table public.visit_attributes (
  visit_id uuid not null references public.visits (id) on delete cascade,
  attribute_id int not null references public.attributes (id),
  primary key (visit_id, attribute_id)
);
create table public.visit_dishes (
  visit_id uuid not null references public.visits (id) on delete cascade,
  dish_name text not null check (char_length(dish_name) between 1 and 40),
  primary key (visit_id, dish_name)
);
create table public.visit_companions (
  visit_id uuid not null references public.visits (id) on delete cascade,
  companion_user_id uuid not null references auth.users (id) on delete cascade,
  confirmed boolean not null default false,
  primary key (visit_id, companion_user_id)
);
create table public.visit_photos (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits (id) on delete cascade,
  storage_path text not null unique,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index visit_photos_visit_idx on public.visit_photos (visit_id, sort_order);

-- Rule for all of these: you can READ a detail if you can read its visit
-- (the visits table's own rules decide that), and only the visit's owner can change it.
create function public.owns_visit(p_visit uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from visits where id = p_visit and user_id = auth.uid());
$$;

do $$
declare t text;
begin
  foreach t in array array['visit_labels', 'visit_attributes', 'visit_dishes', 'visit_companions', 'visit_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "read if you can read the visit" on public.%I for select to authenticated
         using (exists (select 1 from public.visits v where v.id = %I.visit_id))', t, t);
    execute format(
      'create policy "owner adds" on public.%I for insert to authenticated with check (public.owns_visit(visit_id))', t);
    execute format(
      'create policy "owner removes" on public.%I for delete to authenticated using (public.owns_visit(visit_id))', t);
  end loop;
end $$;

-- People tagged in a visit can always see that they were tagged, and confirm it.
create policy "companions see their tags" on public.visit_companions
  for select to authenticated using (companion_user_id = auth.uid());
create policy "companions confirm" on public.visit_companions
  for update to authenticated using (companion_user_id = auth.uid()) with check (companion_user_id = auth.uid());
-- Owners may only tag mutual friends.
drop policy "owner adds" on public.visit_companions;
create policy "owner tags mutual friends" on public.visit_companions
  for insert to authenticated with check (public.owns_visit(visit_id) and public.is_mutual_friend(companion_user_id));

-- ───────────── Photo storage ─────────────
-- Private bucket; files live at <user id>/<visit id>/<random>.jpg, max 5 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visit-photos', 'visit-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "upload into own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = auth.uid()::text);
-- View a photo if you can see its visit_photos row (which follows the visit's rules).
create policy "view photos of visits you can see" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'visit-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text
         or exists (select 1 from public.visit_photos p where p.storage_path = name))
  );

-- ───────────── Place summaries (counts only — no names, notes or who) ─────────────
-- An attribute/label shows once ≥ 2 people tagged it, or ≥ 1 if only one person has logged the place.
create function public.place_summary(p_place uuid) returns jsonb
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
    where v.place_id = p_place group by vd.dish_name order by users desc, vd.dish_name limit 5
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
    'price_band', (select price_band from price)
  );
$$;
grant execute on function public.place_summary(uuid) to authenticated;

-- Same facts for many places at once, for the map filters.
create function public.place_facts(p_places uuid[])
returns table (place_id uuid, attribute_ids int[], label_ids int[], price_band text)
language sql stable security definer set search_path = public as $$
  with need as (
    select r.place_id, case when count(distinct r.user_id) <= 1 then 1 else 2 end as k
    from rankings r where r.place_id = any (p_places) group by r.place_id
  ),
  a as (
    select v.place_id, va.attribute_id, count(distinct v.user_id) as users
    from visit_attributes va join visits v on v.id = va.visit_id
    where v.place_id = any (p_places) group by v.place_id, va.attribute_id
  ),
  l as (
    select v.place_id, vl.label_id, count(distinct v.user_id) as users
    from visit_labels vl join visits v on v.id = vl.visit_id
    where v.place_id = any (p_places) group by v.place_id, vl.label_id
  ),
  pb as (
    select distinct on (place_id) place_id, price_band
    from (select place_id, price_band, count(*) c from visits
          where place_id = any (p_places) and price_band is not null group by 1, 2) x
    order by place_id, c desc
  )
  select n.place_id,
    coalesce((select array_agg(a.attribute_id) from a where a.place_id = n.place_id and a.users >= n.k), '{}'),
    coalesce((select array_agg(l.label_id) from l where l.place_id = n.place_id and l.users >= n.k), '{}'),
    (select pb.price_band from pb where pb.place_id = n.place_id)
  from need n;
$$;
grant execute on function public.place_facts(uuid[]) to authenticated;

commit;

-- ───────────── Check ─────────────
select
  (select count(*) from public.labels) as labels,          -- 8
  (select count(*) from public.attributes) as attributes,  -- 14
  (select count(*) from storage.buckets where id = 'visit-photos') as photo_bucket,  -- 1
  (select count(*) from public.categories where color_tint is not null) as tinted_categories;  -- 4
