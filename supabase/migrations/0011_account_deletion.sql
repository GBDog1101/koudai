-- 口袋: people can delete their own account from 我的 → 刪除帳號.
-- Paste into Supabase → SQL Editor (new tab) → Run (once). Adds one function; deletes nothing by itself.
--
-- delete_my_account() deletes ONLY the account of whoever calls it (auth.uid()).
-- Every table already follows the account: rankings, visits, notes, comments, reactions,
-- questions, lists you own, follows, saves and share links are deleted with it;
-- places / 細項 you created and places you added to friends' lists stay, with your name blanked.
-- The app removes your photo files first (Supabase doesn't let SQL delete storage files).

begin;

create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = v_user;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

commit;

-- ───────────── Check ─────────────
-- Expect: fn_exists = 1, signed_in_can_call = true, signed_out_can_call = false.
select
  (select count(*) from pg_proc where proname = 'delete_my_account') as fn_exists,
  has_function_privilege('authenticated', 'public.delete_my_account()', 'execute') as signed_in_can_call,
  has_function_privilege('anon', 'public.delete_my_account()', 'execute') as signed_out_can_call;
