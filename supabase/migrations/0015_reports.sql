-- L4: 檢舉. People can report a friend's visit (note, photos, 必點/避雷), a comment, a 問朋友 question or
-- answer, or a person. Reports go into a private table that only the team reads (Supabase → Table Editor).
--
-- Reports are only created through report_content(): it looks the content up itself, so the copy
-- ("snapshot") and the author are always real, even if the author later deletes it.
-- Reporters can see that they reported something (for 已檢舉), never the copy or anyone else's reports.

begin;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('visit', 'comment', 'question', 'answer', 'profile')),
  target_id uuid not null,
  target_user_id uuid references auth.users (id) on delete set null,
  reason text not null check (reason in ('fake', 'harassment', 'privacy', 'copyright', 'sexual_violent', 'other')),
  details text check (char_length(details) <= 300),
  snapshot text,
  status text not null default 'open' check (status in ('open', 'done')),
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
-- One report per person per thing.
create unique index reports_once on public.reports (reporter_id, kind, target_id);
create index reports_open_idx on public.reports (status, created_at);

alter table public.reports enable row level security;
create policy "see your own reports" on public.reports
  for select to authenticated using (reporter_id = auth.uid());
-- No insert/update/delete rules: the app can't write here directly, only through report_content().
revoke all on public.reports from anon, authenticated;
grant select (id, kind, target_id, reason, details, created_at) on public.reports to authenticated;

create function public.report_content(p_kind text, p_target uuid, p_reason text, p_details text default null)
returns text -- 'ok', or 'already' if you reported this before
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_snap text;
begin
  if auth.uid() is null then raise exception 'not logged in'; end if;
  if p_reason not in ('fake', 'harassment', 'privacy', 'copyright', 'sexual_violent', 'other') then
    raise exception 'bad reason';
  end if;
  -- Stop floods: at most 20 reports a day per person.
  if (select count(*) from reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports today';
  end if;

  if p_kind = 'visit' then
    select v.user_id,
           concat_ws(' | ', '地點:' || p.name, '日期:' || v.visited_on, '筆記:' || v.public_note,
             '必點/避雷:' || (select string_agg(d.kind || ' ' || d.dish_name, ', ') from visit_dishes d where d.visit_id = v.id),
             '照片:' || (select string_agg(ph.storage_path, ', ') from visit_photos ph where ph.visit_id = v.id))
      into v_owner, v_snap
      from visits v join places p on p.id = v.place_id
     where v.id = p_target;
  elsif p_kind = 'comment' then
    select c.user_id, '留言:' || c.body || ' | 在造訪 ' || c.visit_id into v_owner, v_snap
      from comments c where c.id = p_target;
  elsif p_kind = 'question' then
    select q.user_id, '問題:' || q.body into v_owner, v_snap from questions q where q.id = p_target;
  elsif p_kind = 'answer' then
    select a.user_id, concat_ws(' | ', '推薦:' || p.name, '說明:' || a.note) into v_owner, v_snap
      from question_answers a join places p on p.id = a.place_id where a.id = p_target;
  elsif p_kind = 'profile' then
    select pr.id, '名稱:' || pr.display_name || ' | 帳號:@' || pr.handle into v_owner, v_snap
      from profiles pr where pr.id = p_target;
  else
    raise exception 'bad kind';
  end if;

  if v_owner is null then raise exception 'not found'; end if;
  if v_owner = auth.uid() then raise exception 'cannot report yourself'; end if;

  insert into reports (reporter_id, kind, target_id, target_user_id, reason, details, snapshot)
  values (auth.uid(), p_kind, p_target, v_owner, p_reason, nullif(left(trim(coalesce(p_details, '')), 300), ''), left(v_snap, 2000))
  on conflict (reporter_id, kind, target_id) do nothing;

  if not found then return 'already'; end if;
  return 'ok';
end $$;

revoke all on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;

commit;

-- ───────────── Check ─────────────
-- Expect: reports_table = 1, report_function = 1, read_rule = 1, readable_columns = 6.
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'reports') as reports_table,
  (select count(*) from pg_proc where proname = 'report_content') as report_function,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reports') as read_rule,
  (select count(*) from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'reports' and grantee = 'authenticated' and privilege_type = 'SELECT') as readable_columns;
