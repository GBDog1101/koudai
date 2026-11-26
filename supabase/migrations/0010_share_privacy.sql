-- 口袋: share links respect 「只有你自己看得到」.
-- Paste into Supabase → SQL Editor (new tab) → Run (once). One transaction; nothing is deleted.
--
-- Before: a 排名 share link showed every place in that list, even private ones.
-- Now: a link shows only places set to 朋友可見, unless the owner turns on
-- 「也包括只有我看得到的地方」 for that one link (include_private = true).
-- Existing links start with the switch off, so they stop showing private places.

begin;

alter table public.shared_lists
  add column if not exists include_private boolean not null default false;

-- Owners can flip the switch on their own links (until now links could only be made or deleted).
create policy "users update own shared lists" on public.shared_lists
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.get_shared_list(p_id uuid)
returns table (
  owner_name text, category_name text, subcategory_name text, color_ring text, color_text text,
  place_name text, area text, score numeric, rank_position int, note text
)
language sql stable security definer set search_path = public as $$
  select
    pr.display_name, c.name, s.name, c.color_ring, c.color_text, p.name, p.area, r.score,
    (rank() over (partition by r.subcategory_id order by r.score desc))::int,
    (select v.public_note from visits v
      where v.ranking_id = r.id and v.public_note is not null
      order by v.visited_on desc, v.created_at desc limit 1)
  from shared_lists sl
  join profiles pr on pr.id = sl.user_id
  join rankings r on r.user_id = sl.user_id
  join subcategories s on s.id = r.subcategory_id
  join categories c on c.id = s.category_id
  join places p on p.id = r.place_id
  where sl.id = p_id
    and (sl.include_private or r.visibility = 'friends')
    and (sl.category_id is null or c.id = sl.category_id)
    and (sl.subcategory_id is null or s.id = sl.subcategory_id)
  order by r.score desc;
$$;

-- For the shared page: tells "this link exists but has nothing public yet" apart from
-- "no such link". Returns only the owner's display name, or nothing.
create or replace function public.shared_list_owner(p_id uuid)
returns text
language sql stable security definer set search_path = public as $$
  select pr.display_name from shared_lists sl join profiles pr on pr.id = sl.user_id where sl.id = p_id;
$$;
grant execute on function public.shared_list_owner(uuid) to anon, authenticated;

commit;

-- ───────────── Check ─────────────
-- Expect: has_switch = 1, update_policy = 1, owner_fn = 1, links_with_private_on = 0.
select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'shared_lists' and column_name = 'include_private') as has_switch,
  (select count(*) from pg_policies
     where tablename = 'shared_lists' and policyname = 'users update own shared lists') as update_policy,
  (select count(*) from pg_proc where proname = 'shared_list_owner') as owner_fn,
  (select count(*) from public.shared_lists) as links,
  (select count(*) from public.shared_lists where include_private) as links_with_private_on;
