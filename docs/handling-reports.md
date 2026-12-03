# Handling 檢舉 (reports)

People can report a friend's visit, a comment, a 問朋友 question or answer, or a person.
Reports land in the private `reports` table. Nothing alerts you, so **check about once a week**.
Public share pages (`/share/…`, `/l/…`) send reports by email to pokodai1102@gmail.com instead.

## 1. See open reports

Supabase → **SQL Editor** → new tab → paste and Run:

```sql
select r.created_at, r.kind, r.reason, r.details, r.snapshot,
       reporter.display_name as reporter, reported.display_name as reported_person,
       r.target_id, r.id as report_id
from reports r
left join profiles reporter on reporter.id = r.reporter_id
left join profiles reported on reported.id = r.target_user_id
where r.status = 'open'
order by r.created_at;
```

- `kind`: visit / comment / question / answer / profile
- `reason`: fake (不實評價), harassment (騷擾), privacy (個資或照片), copyright (侵權), sexual_violent (色情暴力), other
- `snapshot`: a copy of what was reported, taken at the moment of the report (photos are listed by their storage path)

## 2. Decide

Ask: does it break the 服務條款 section 4 rules? If you're unsure, it's fine to message the person first.

## 3. Remove the content (only if needed)

Replace `TARGET` with the report's `target_id`. Run **one** of these:

```sql
delete from comments where id = 'TARGET';           -- a comment
delete from question_answers where id = 'TARGET';   -- an answer
delete from questions where id = 'TARGET';          -- a question (and its answers)
update visits set public_note = null where id = 'TARGET';   -- a visit's note only
delete from visit_dishes where visit_id = 'TARGET';         -- its 必點/避雷
```

A photo: Supabase → **Storage** → `visit-photos` → open the folder in the snapshot's path → delete the file. Then:

```sql
delete from visit_photos where storage_path = 'PATH-FROM-SNAPSHOT';
```

A bad name or @handle (`kind = profile`): Supabase → **Table Editor** → `profiles` → find the row → edit `display_name`
or `handle` to something neutral, then tell the person.

A serious or repeated problem: Supabase → **Authentication** → **Users** → find the person → **Ban user**
(or Delete user, which removes everything of theirs, like 刪除帳號).

## 4. Mark the report done

```sql
update reports set status = 'done', resolved_at = now(), resolution_note = 'what you did'
where id = 'REPORT_ID';
```

## 5. Once a year: clean up

The privacy policy promises reports are deleted within a year after they're handled:

```sql
delete from reports where status = 'done' and resolved_at < now() - interval '1 year';
```
