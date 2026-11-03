-- 口袋 Phase 3: friends, 存到口袋 (saves), shared lists.
-- Paste into Supabase → SQL Editor → Run (once).

-- ───────────── 存到口袋: places you want to try ─────────────

create table public.saves (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  place_id uuid not null references public.places (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, place_id)
);
alter table public.saves enable row level security;

create policy "users see own saves" on public.saves
  for select to authenticated using (user_id = auth.uid());
create policy "users add own saves" on public.saves
  for insert to authenticated with check (user_id = auth.uid());
create policy "users remove own saves" on public.saves
  for delete to authenticated using (user_id = auth.uid());

-- ───────────── Shared lists (read-only link anyone can open) ─────────────
-- One row = one link. category_id / subcategory_id say which list (both empty = everything).

create table public.shared_lists (
  id uuid primary key default gen_random_uuid(),   -- the secret part of the link
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  category_id int references public.categories (id),
  subcategory_id int references public.subcategories (id),
  created_at timestamptz not null default now()
);
alter table public.shared_lists enable row level security;

create policy "users see own shared lists" on public.shared_lists
  for select to authenticated using (user_id = auth.uid());
create policy "users create own shared lists" on public.shared_lists
  for insert to authenticated with check (user_id = auth.uid());
create policy "users stop sharing own lists" on public.shared_lists
  for delete to authenticated using (user_id = auth.uid());

-- Anyone with the link (even signed out) can read that one list — nothing else.
-- "security definer" lets this function read the owner's logs, but only the ones the link covers.
create function public.get_shared_list(p_id uuid)
returns table (
  owner_name text,
  category_name text,
  subcategory_name text,
  color_ring text,
  color_text text,
  place_name text,
  area text,
  score numeric,
  rank_position int,
  note text
)
language sql stable security definer set search_path = public as $$
  select
    pr.display_name,
    c.name,
    s.name,
    c.color_ring,
    c.color_text,
    p.name,
    p.area,
    l.score,
    l.rank_position,
    l.note
  from shared_lists sl
  join profiles pr on pr.id = sl.user_id
  join logs l on l.user_id = sl.user_id
  join subcategories s on s.id = l.subcategory_id
  join categories c on c.id = s.category_id
  join places p on p.id = l.place_id
  where sl.id = p_id
    and (sl.category_id is null or c.id = sl.category_id)
    and (sl.subcategory_id is null or s.id = sl.subcategory_id)
  order by l.score desc, l.rank_position;
$$;
grant execute on function public.get_shared_list(uuid) to anon, authenticated;

-- ───────────── save_log now also saves visibility (private / friends) ─────────────

create or replace function public.save_log(p_log jsonb, p_ranks jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  insert into logs (id, user_id, place_id, subcategory_id, feeling, note, visibility)
  values (
    (p_log ->> 'id')::uuid,
    auth.uid(),
    (p_log ->> 'place_id')::uuid,
    (p_log ->> 'subcategory_id')::int,
    p_log ->> 'feeling',
    nullif(p_log ->> 'note', ''),
    coalesce(p_log ->> 'visibility', 'private')
  )
  on conflict (user_id, place_id) do update set
    subcategory_id = excluded.subcategory_id,
    feeling = excluded.feeling,
    note = excluded.note,
    visibility = excluded.visibility,
    updated_at = now();

  update logs l set
    rank_position = (r ->> 'rank_position')::int,
    score = (r ->> 'score')::numeric,
    updated_at = now()
  from jsonb_array_elements(p_ranks) r
  where l.id = (r ->> 'id')::uuid and l.user_id = auth.uid();
end $$;
