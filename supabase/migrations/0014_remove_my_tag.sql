-- L2: a friend tagged you in a visit (和誰去) and you'd rather not be on it.
-- You may delete your own tag — never anyone else's. The friend's visit stays as it is,
-- and they can tag you on it again later (you'd see it in 通知 and could remove it again).

begin;

create policy "companions remove themselves" on public.visit_companions
  for delete to authenticated using (companion_user_id = auth.uid());

commit;

-- ───────────── Check ─────────────
-- Expect: new_rule = 1, delete_rules = 2 (the owner's rule + this one).
select
  (select count(*) from pg_policies
     where schemaname = 'public' and tablename = 'visit_companions' and policyname = 'companions remove themselves') as new_rule,
  (select count(*) from pg_policies
     where schemaname = 'public' and tablename = 'visit_companions' and cmd = 'DELETE') as delete_rules;
