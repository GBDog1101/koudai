-- 口袋 Phase 2: let people set the location of places they typed in by hand.
-- Paste into Supabase → SQL Editor → Run (once).

create policy "users locate their own hand-added places" on public.places
  for update to authenticated
  using (created_by = auth.uid() and source = 'manual')
  with check (created_by = auth.uid() and source = 'manual');
