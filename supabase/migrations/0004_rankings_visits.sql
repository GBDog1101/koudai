-- 口袋 v2 step 1: split `logs` into `rankings` (one per place) + `visits` (one per time you went).
-- Also renames `saves` → `want_to_go`. Nothing is deleted: the old table is kept as `logs_v1_backup`.
-- Paste into Supabase → SQL Editor → Run (once). It all happens in one transaction:
-- if anything fails, nothing changes.

begin;

-- ───────────── Helper: are we mutual friends with this user? ─────────────
create or replace function public.is_mutual_friend(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from follows where follower_id = auth.uid() and following_id = other)
     and exists (select 1 from follows where follower_id = other and following_id = auth.uid());
$$;

-- ───────────── rankings: one row per user + place ─────────────
create table public.rankings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  place_id uuid not null references public.places (id),
  subcategory_id int not null references public.subcategories (id),
  feeling text not null check (feeling in ('like', 'ok', 'dislike')),
  rank_position int not null default 1,   -- within user + subcategory + feeling group; ties share a number
  score numeric(3, 1) not null default 0 check (score between 0 and 10),
  visibility text not null default 'private' check (visibility in ('private', 'friends')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, place_id)
);
create index rankings_user_sub_idx on public.rankings (user_id, subcategory_id, feeling, rank_position);

-- ───────────── visits: one row per visit ─────────────
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  place_id uuid not null references public.places (id),
  ranking_id uuid not null references public.rankings (id) on delete cascade,
  visited_on date not null default (now() at time zone 'Asia/Taipei')::date,
  price_band text check (price_band in ('under_200', '200_500', '500_1000', 'over_1000')),
  public_note text check (char_length(public_note) <= 140),
  created_at timestamptz not null default now()
);
create index visits_ranking_idx on public.visits (ranking_id, visited_on desc);
create index visits_user_idx on public.visits (user_id, created_at desc);

-- Private notes live in their own table so no rule can ever leak them to friends.
create table public.visit_private_notes (
  visit_id uuid primary key references public.visits (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  body text not null check (char_length(body) <= 1000)
);

-- ───────────── Copy the data ─────────────
-- Same ids as the old logs, so existing links keep working.
-- rank_position is renumbered inside each feeling group (v2), ties kept: 1, 2, 2, 4.
insert into public.rankings (id, user_id, place_id, subcategory_id, feeling, rank_position, score, visibility, created_at, updated_at)
select id, user_id, place_id, subcategory_id, feeling,
       rank() over (partition by user_id, subcategory_id, feeling order by rank_position),
       score, visibility, created_at, updated_at
from public.logs;

-- Each old log becomes the first visit, dated the day it was logged (Taiwan time). Notes move here.
insert into public.visits (user_id, place_id, ranking_id, visited_on, public_note, created_at)
select user_id, place_id, id, (created_at at time zone 'Asia/Taipei')::date, note, created_at
from public.logs;

-- ───────────── Security rules ─────────────
alter table public.rankings enable row level security;
alter table public.visits enable row level security;
alter table public.visit_private_notes enable row level security;

create policy "users read own rankings" on public.rankings
  for select to authenticated using (user_id = auth.uid());
create policy "mutual friends read shared rankings" on public.rankings
  for select to authenticated using (visibility = 'friends' and public.is_mutual_friend(user_id));
create policy "users insert own rankings" on public.rankings
  for insert to authenticated with check (user_id = auth.uid());
create policy "users update own rankings" on public.rankings
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own rankings" on public.rankings
  for delete to authenticated using (user_id = auth.uid());

create policy "users read own visits" on public.visits
  for select to authenticated using (user_id = auth.uid());
create policy "mutual friends read visits of shared rankings" on public.visits
  for select to authenticated using (
    exists (select 1 from public.rankings r
            where r.id = visits.ranking_id and r.visibility = 'friends')
    and public.is_mutual_friend(user_id)
  );
create policy "users insert own visits" on public.visits
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.rankings r where r.id = ranking_id and r.user_id = auth.uid())
  );
create policy "users update own visits" on public.visits
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own visits" on public.visits
  for delete to authenticated using (user_id = auth.uid());

-- Only the owner, ever.
create policy "owner only: private notes" on public.visit_private_notes
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────── 想去: saves → want_to_go (same rows, same rules) ─────────────
alter table public.saves rename to want_to_go;

-- ───────────── Save a ranking (and optionally a new visit) in one step ─────────────
-- p_ranking: {id, place_id, subcategory_id, feeling, visibility}
-- p_ranks:   [{id, rank_position, score}, ...] every ranking whose position/score changed
-- p_visit:   {visited_on?, public_note?} or null (null = only re-rank, no new visit)
-- Returns the new visit's id (or null).
create function public.save_ranking(p_ranking jsonb, p_ranks jsonb, p_visit jsonb default null)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_ranking_id uuid;
  v_visit_id uuid;
begin
  insert into rankings (id, user_id, place_id, subcategory_id, feeling, visibility)
  values (
    (p_ranking ->> 'id')::uuid,
    auth.uid(),
    (p_ranking ->> 'place_id')::uuid,
    (p_ranking ->> 'subcategory_id')::int,
    p_ranking ->> 'feeling',
    coalesce(p_ranking ->> 'visibility', 'private')
  )
  on conflict (user_id, place_id) do update set
    subcategory_id = excluded.subcategory_id,
    feeling = excluded.feeling,
    visibility = excluded.visibility,
    updated_at = now()
  returning id into v_ranking_id;

  update rankings r set
    rank_position = (x ->> 'rank_position')::int,
    score = (x ->> 'score')::numeric,
    updated_at = now()
  from jsonb_array_elements(p_ranks) x
  where r.id = (x ->> 'id')::uuid and r.user_id = auth.uid();

  if p_visit is not null then
    insert into visits (user_id, place_id, ranking_id, visited_on, public_note)
    values (
      auth.uid(),
      (p_ranking ->> 'place_id')::uuid,
      v_ranking_id,
      coalesce((p_visit ->> 'visited_on')::date, (now() at time zone 'Asia/Taipei')::date),
      nullif(p_visit ->> 'public_note', '')
    )
    returning id into v_visit_id;
  end if;

  return v_visit_id;
end $$;

-- ───────────── Shared lists now read rankings + latest visit note ─────────────
-- Display rank = place within the whole subcategory (喜歡 group first, then 還可以, then 不太行).
create or replace function public.get_shared_list(p_id uuid)
returns table (
  owner_name text, category_name text, subcategory_name text, color_ring text, color_text text,
  place_name text, area text, score numeric, rank_position int, note text
)
language sql stable security definer set search_path = public as $$
  select
    pr.display_name, c.name, s.name, c.color_ring, c.color_text, p.name, p.area, r.score,
    (rank() over (
      partition by r.subcategory_id
      order by case r.feeling when 'like' then 0 when 'ok' then 1 else 2 end, r.rank_position
    ))::int,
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
    and (sl.category_id is null or c.id = sl.category_id)
    and (sl.subcategory_id is null or s.id = sl.subcategory_id)
  order by r.score desc, r.rank_position;
$$;

-- ───────────── Retire the old table (kept as a backup for now) ─────────────
drop function public.save_log(jsonb, jsonb);
alter table public.logs rename to logs_v1_backup;

commit;

-- ───────────── Check: these numbers should match ─────────────
select
  (select count(*) from public.logs_v1_backup)                            as old_logs,
  (select count(*) from public.rankings)                                  as new_rankings,
  (select count(*) from public.visits)                                    as new_visits,
  (select count(*) from public.logs_v1_backup where note is not null)     as old_notes,
  (select count(*) from public.visits where public_note is not null)      as moved_notes,
  (select count(*) from public.want_to_go)                                as want_to_go;
