-- 口袋 v2 Phase 4: reactions, comments, 問朋友 questions, companion tags, custom 清單.
-- Paste into Supabase → SQL Editor → Run (once). Only adds things; one transaction.

begin;

-- ───────────── Reactions + comments on visits ─────────────
-- You can react/comment on a visit only if you can already see it (the visits table's rules decide).
create function public.can_see_visit(p_visit uuid) returns boolean
language sql stable security invoker set search_path = public as $$
  select exists (select 1 from visits where id = p_visit);
$$;

create table public.reactions (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  visit_id uuid not null references public.visits (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, visit_id)
);
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  visit_id uuid not null references public.visits (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index comments_visit_idx on public.comments (visit_id, created_at);

alter table public.reactions enable row level security;
alter table public.comments enable row level security;

create policy "see reactions on visits you can see" on public.reactions
  for select to authenticated using (public.can_see_visit(visit_id));
create policy "react to visits you can see" on public.reactions
  for insert to authenticated with check (user_id = auth.uid() and public.can_see_visit(visit_id));
create policy "remove own reaction" on public.reactions
  for delete to authenticated using (user_id = auth.uid());

create policy "see comments on visits you can see" on public.comments
  for select to authenticated using (public.can_see_visit(visit_id));
create policy "comment on visits you can see" on public.comments
  for insert to authenticated with check (user_id = auth.uid() and public.can_see_visit(visit_id));
-- Delete your own comment, or any comment on your own visit.
create policy "delete own comment or on own visit" on public.comments
  for delete to authenticated using (user_id = auth.uid() or public.owns_visit(visit_id));

-- ───────────── 問朋友:今天吃什麼? ─────────────
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  body text not null check (char_length(body) between 1 and 140),
  created_at timestamptz not null default now()
);
create table public.question_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  place_id uuid not null references public.places (id),
  note text check (char_length(note) <= 140),
  created_at timestamptz not null default now()
);
create index questions_user_idx on public.questions (user_id, created_at desc);
create index answers_question_idx on public.question_answers (question_id, created_at);

alter table public.questions enable row level security;
alter table public.question_answers enable row level security;

-- Questions are seen by you and your mutual friends.
create policy "see own and friends questions" on public.questions
  for select to authenticated using (user_id = auth.uid() or public.is_mutual_friend(user_id));
create policy "ask questions" on public.questions
  for insert to authenticated with check (user_id = auth.uid());
create policy "delete own questions" on public.questions
  for delete to authenticated using (user_id = auth.uid());

create policy "see answers to questions you can see" on public.question_answers
  for select to authenticated using (exists (select 1 from public.questions q where q.id = question_id));
create policy "answer questions you can see" on public.question_answers
  for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.questions q where q.id = question_id));
create policy "delete own answers" on public.question_answers
  for delete to authenticated using (user_id = auth.uid());

-- ───────────── Companion tags you received (for notifications) ─────────────
-- Shows who tagged you and where, even if their ranking itself is private (you were there too).
create function public.my_companion_tags()
returns table (visit_id uuid, tagger_id uuid, tagger_name text, place_id uuid, place_name text,
               visited_on date, confirmed boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select vc.visit_id, v.user_id, pr.display_name, p.id, p.name, v.visited_on, vc.confirmed, v.created_at
  from visit_companions vc
  join visits v on v.id = vc.visit_id
  join profiles pr on pr.id = v.user_id
  join places p on p.id = v.place_id
  where vc.companion_user_id = auth.uid()
  order by v.created_at desc
  limit 50;
$$;
grant execute on function public.my_companion_tags() to authenticated;

-- ───────────── 清單: custom lists, optional co-editing ─────────────
create table public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 40),
  visibility text not null default 'private' check (visibility in ('private', 'friends')),
  share_id uuid unique,   -- set = anyone with the link can view (read-only)
  created_at timestamptz not null default now()
);
create table public.list_items (
  list_id uuid not null references public.lists (id) on delete cascade,
  place_id uuid not null references public.places (id),
  sort_order int not null default 0,
  added_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (list_id, place_id)
);
create table public.list_editors (
  list_id uuid not null references public.lists (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (list_id, user_id)
);

-- Helpers (security definer so the rules below don't loop into each other).
create function public.can_edit_list(p_list uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lists where id = p_list and owner_id = auth.uid())
      or exists (select 1 from list_editors where list_id = p_list and user_id = auth.uid());
$$;
create function public.can_read_list(p_list uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_edit_list(p_list)
      or exists (select 1 from lists where id = p_list and visibility = 'friends'
                 and public.is_mutual_friend(owner_id));
$$;

alter table public.lists enable row level security;
alter table public.list_items enable row level security;
alter table public.list_editors enable row level security;

create policy "read lists you own, edit or that friends shared" on public.lists
  for select to authenticated using (public.can_read_list(id));
create policy "create own lists" on public.lists
  for insert to authenticated with check (owner_id = auth.uid());
create policy "owner updates list" on public.lists
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "owner deletes list" on public.lists
  for delete to authenticated using (owner_id = auth.uid());

create policy "read items of lists you can read" on public.list_items
  for select to authenticated using (public.can_read_list(list_id));
create policy "editors add items" on public.list_items
  for insert to authenticated with check (public.can_edit_list(list_id));
create policy "editors reorder items" on public.list_items
  for update to authenticated using (public.can_edit_list(list_id)) with check (public.can_edit_list(list_id));
create policy "editors remove items" on public.list_items
  for delete to authenticated using (public.can_edit_list(list_id));

create policy "read editors of lists you can read" on public.list_editors
  for select to authenticated using (public.can_read_list(list_id));
-- Only the owner adds/removes co-editors, and only mutual friends. Editors may leave.
create policy "owner adds friend editors" on public.list_editors
  for insert to authenticated
  with check (exists (select 1 from public.lists l where l.id = list_id and l.owner_id = auth.uid())
              and public.is_mutual_friend(user_id));
create policy "owner removes editors, or editor leaves" on public.list_editors
  for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.lists l where l.id = list_id and l.owner_id = auth.uid()));

-- Read-only public view of a list by its share link (anyone, even signed out).
create function public.get_public_list(p_share uuid)
returns table (title text, owner_name text, place_name text, area text, category_name text,
               color_ring text, owner_score numeric, sort_order int)
language sql stable security definer set search_path = public as $$
  select l.title, pr.display_name, p.name, p.area, c.name, c.color_ring, r.score, li.sort_order
  from lists l
  join profiles pr on pr.id = l.owner_id
  left join list_items li on li.list_id = l.id   -- left join: an empty list still shows its title
  left join places p on p.id = li.place_id
  left join rankings r on r.place_id = p.id and r.user_id = l.owner_id
  left join subcategories s on s.id = r.subcategory_id
  left join categories c on c.id = s.category_id
  where l.share_id = p_share
  order by li.sort_order, li.created_at;
$$;
grant execute on function public.get_public_list(uuid) to anon, authenticated;

commit;

-- ───────────── Check ─────────────
select
  (select count(*) from information_schema.tables where table_schema = 'public'
     and table_name in ('reactions', 'comments', 'questions', 'question_answers', 'lists', 'list_items', 'list_editors')) as new_tables, -- 7
  (select count(*) from pg_proc where proname in
     ('can_see_visit', 'my_companion_tags', 'can_edit_list', 'can_read_list', 'get_public_list')) as new_functions; -- 5
