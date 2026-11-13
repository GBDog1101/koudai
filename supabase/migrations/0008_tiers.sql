-- 口袋: ranking changes from 喜歡/還可以/不太行 + a 0–10 score to tiers S/A/B/C/D.
-- Paste into Supabase → SQL Editor → Run (once). One transaction: if anything fails, nothing changes.
--
-- How existing rankings convert (by their current score):
--   S = 9.0–10   A = 7.5–8.9   B = 5.0–7.4   C = 3.0–4.9   D = 0–2.9
-- The score stays in the database as a hidden number inside the tier's range, so sorting
-- and friends' comparisons keep working. The app only shows the tier.
-- The old 喜歡/還可以/不太行 column is kept (renamed feeling_v2) as a backup.

begin;

alter table public.rankings add column tier text;

update public.rankings set tier = case
  when score >= 9.0 then 'S'
  when score >= 7.5 then 'A'
  when score >= 5.0 then 'B'
  when score >= 3.0 then 'C'
  else 'D' end;

alter table public.rankings
  alter column tier set not null,
  add constraint rankings_tier_check check (tier in ('S', 'A', 'B', 'C', 'D'));

-- rank_position is now counted inside each tier (per person + 細項), ties kept: 1, 2, 2, 4.
with ordered as (
  select id, rank() over (partition by user_id, subcategory_id, tier order by score desc) as pos
  from public.rankings
)
update public.rankings r set rank_position = o.pos from ordered o where o.id = r.id;

alter table public.rankings rename column feeling to feeling_v2;
alter table public.rankings alter column feeling_v2 drop not null;

drop index if exists public.rankings_user_sub_idx;
create index rankings_user_sub_tier_idx on public.rankings (user_id, subcategory_id, tier, rank_position);

-- Save a ranking: same as before, but with tier instead of feeling.
-- p_ranking: {id, place_id, subcategory_id, tier, visibility}
-- p_ranks:   [{id, rank_position, score}, ...] every ranking whose position/score changed
-- p_visit:   {visited_on?, public_note?} or null (null = only re-rank, no new visit)
create or replace function public.save_ranking(p_ranking jsonb, p_ranks jsonb, p_visit jsonb default null)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_ranking_id uuid;
  v_visit_id uuid;
begin
  insert into rankings (id, user_id, place_id, subcategory_id, tier, visibility)
  values (
    (p_ranking ->> 'id')::uuid,
    auth.uid(),
    (p_ranking ->> 'place_id')::uuid,
    (p_ranking ->> 'subcategory_id')::int,
    p_ranking ->> 'tier',
    coalesce(p_ranking ->> 'visibility', 'private')
  )
  on conflict (user_id, place_id) do update set
    subcategory_id = excluded.subcategory_id,
    tier = excluded.tier,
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

-- Shared lists: place within the whole 細項 now simply follows the hidden score (S above A above B …).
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
    and (sl.category_id is null or c.id = sl.category_id)
    and (sl.subcategory_id is null or s.id = sl.subcategory_id)
  order by r.score desc;
$$;

commit;

-- ───────────── Check ─────────────
-- Expect: total = your number of rankings, no_tier = 0, out_of_range = 0.
select
  count(*) as total,
  count(*) filter (where tier = 'S') as s,
  count(*) filter (where tier = 'A') as a,
  count(*) filter (where tier = 'B') as b,
  count(*) filter (where tier = 'C') as c,
  count(*) filter (where tier = 'D') as d,
  count(*) filter (where tier is null) as no_tier,
  count(*) filter (where not (
    (tier = 'S' and score >= 9.0) or (tier = 'A' and score >= 7.5 and score < 9.0) or
    (tier = 'B' and score >= 5.0 and score < 7.5) or (tier = 'C' and score >= 3.0 and score < 5.0) or
    (tier = 'D' and score < 3.0))) as out_of_range
from public.rankings;
