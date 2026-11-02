-- 口袋 Phase 1 database setup.
-- Paste this whole file into Supabase → SQL Editor → Run. Safe to run once on a new project.

-- ───────────── Tables ─────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);

create table public.categories (
  id int primary key,
  name text not null unique,
  color_ring text not null,
  color_text text not null,
  sort_order int not null default 0
);

create table public.subcategories (
  id int generated always as identity primary key,
  category_id int not null references public.categories (id),
  name text not null,
  sort_order int not null default 0,
  unique (category_id, name)
);

create table public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  lat double precision,          -- empty for places typed in by hand
  lng double precision,
  address text,
  area text,                     -- neighborhood label, e.g. 公館
  city text,
  source text not null default 'manual',  -- 'maptiler' or 'manual'
  source_id text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (source, source_id)
);

create table public.logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  place_id uuid not null references public.places (id),
  subcategory_id int not null references public.subcategories (id),
  feeling text not null check (feeling in ('like', 'ok', 'dislike')),
  note text check (char_length(note) <= 140),
  rank_position int not null default 1,
  score numeric(3, 1) not null default 0 check (score between 0 and 10),
  visibility text not null default 'private' check (visibility in ('private', 'friends')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, place_id)
);
create index logs_user_sub_idx on public.logs (user_id, subcategory_id, rank_position);

create table public.follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

-- ───────────── Row Level Security ─────────────
-- RLS means: the database itself checks who is allowed to see/change each row.

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.subcategories enable row level security;
alter table public.places enable row level security;
alter table public.logs enable row level security;
alter table public.follows enable row level security;

create policy "signed-in users read profiles" on public.profiles
  for select to authenticated using (true);
create policy "users update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "signed-in users read categories" on public.categories
  for select to authenticated using (true);
create policy "signed-in users read subcategories" on public.subcategories
  for select to authenticated using (true);

create policy "signed-in users read places" on public.places
  for select to authenticated using (true);
create policy "signed-in users add places" on public.places
  for insert to authenticated with check (created_by = auth.uid());

create policy "users read own logs" on public.logs
  for select to authenticated using (user_id = auth.uid());
create policy "mutual followers read friends logs" on public.logs
  for select to authenticated using (
    visibility = 'friends'
    and exists (select 1 from public.follows f
                where f.follower_id = auth.uid() and f.following_id = logs.user_id)
    and exists (select 1 from public.follows f
                where f.follower_id = logs.user_id and f.following_id = auth.uid())
  );
create policy "users insert own logs" on public.logs
  for insert to authenticated with check (user_id = auth.uid());
create policy "users update own logs" on public.logs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own logs" on public.logs
  for delete to authenticated using (user_id = auth.uid());

create policy "users see follows involving them" on public.follows
  for select to authenticated using (follower_id = auth.uid() or following_id = auth.uid());
create policy "users follow others" on public.follows
  for insert to authenticated with check (follower_id = auth.uid());
create policy "users unfollow" on public.follows
  for delete to authenticated using (follower_id = auth.uid());

-- ───────────── Auto-create a profile on sign-up ─────────────

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url, handle)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name',
             new.raw_user_meta_data ->> 'name',
             split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url',
    'user_' || substr(replace(new.id::text, '-', ''), 1, 10)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────── Save a log + new rankings in one step ─────────────
-- p_log:   {id, place_id, subcategory_id, feeling, note}
-- p_ranks: [{id, rank_position, score}, ...] for every log whose rank/score changed
-- Runs as the signed-in user, so the RLS rules above still apply.

create function public.save_log(p_log jsonb, p_ranks jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  insert into logs (id, user_id, place_id, subcategory_id, feeling, note)
  values (
    (p_log ->> 'id')::uuid,
    auth.uid(),
    (p_log ->> 'place_id')::uuid,
    (p_log ->> 'subcategory_id')::int,
    p_log ->> 'feeling',
    nullif(p_log ->> 'note', '')
  )
  on conflict (user_id, place_id) do update set
    subcategory_id = excluded.subcategory_id,
    feeling = excluded.feeling,
    note = excluded.note,
    updated_at = now();

  update logs l set
    rank_position = (r ->> 'rank_position')::int,
    score = (r ->> 'score')::numeric,
    updated_at = now()
  from jsonb_array_elements(p_ranks) r
  where l.id = (r ->> 'id')::uuid and l.user_id = auth.uid();
end $$;

-- ───────────── Starting categories ─────────────

insert into public.categories (id, name, color_ring, color_text, sort_order) values
  (1, '美食',   '#D9643F', '#AF4A22', 1),
  (2, '咖啡廳', '#A84B6C', '#8E3757', 2),
  (3, '商店',   '#5D5FB0', '#4A4C9C', 3),
  (4, '景點',   '#3C8A63', '#2E6E4E', 4);

insert into public.subcategories (category_id, name, sort_order) values
  (1, '拉麵', 1), (1, '韓式', 2), (1, '火鍋', 3), (1, '小吃', 4), (1, '甜點', 5), (1, '其他', 99),
  (2, '手沖', 1), (2, '甜點咖啡', 2), (2, '讀書友善', 3), (2, '其他', 99),
  (3, '書店', 1), (3, '選物', 2), (3, '古著', 3), (3, '其他', 99),
  (4, '自然', 1), (4, '老街', 2), (4, '展覽', 3), (4, '其他', 99);
