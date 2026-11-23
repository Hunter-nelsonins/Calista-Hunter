-- =====================================================================================
-- Walk Together · Migration 008 · shared photo album per devotional day · ADDITIVE ONLY
-- Needs 005/006 first. Adds ONE new table for extra photos. The existing single "main photo" columns on
-- devotional_days, every existing photo file, and every existing policy are untouched.
--   * Either of you (the two members) can add any number of photos to any day.
--   * Photos are never deleted: "removing" one only hides it (removed_at is set); the file stays in storage and the
--     row stays in the table, and can be restored with SQL. Users have no DELETE privilege on this table.
--   * You can add photos only as yourself; who uploaded and when is set by the database and cannot be rewritten.
-- Plain CREATE (no "if not exists"): if the name is taken the script fails and changes nothing.
-- =====================================================================================
begin;
do $$
begin
  if to_regprocedure('public.wt_is_member()') is null then raise exception 'Preflight failed: migrations 005/006 are not applied'; end if;
end $$;

create table public.devotional_day_photos (
  id           uuid primary key default gen_random_uuid(),
  day_id       uuid not null references public.devotional_days(id) on delete restrict,
  storage_path text not null unique,
  uploaded_by  uuid not null references public.profiles(id) on delete restrict,
  caption      text,
  created_at   timestamptz not null default now(),
  removed_at   timestamptz,
  removed_by   uuid references public.profiles(id) on delete restrict,
  constraint day_photos_path_in_day_folder check (storage_path like day_id::text || '/%'),
  constraint day_photos_caption_length     check (caption is null or length(caption) <= 500)
);
create index devotional_day_photos_day_idx on public.devotional_day_photos (day_id, created_at);

-- Integrity: uploader and timestamps come from the server and can't be rewritten; "removed_by" is always the person who hid it.
create function public.wt_day_photos_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.uploaded_by := (select auth.uid());
    new.created_at  := now();
    new.removed_at  := null;
    new.removed_by  := null;
    return new;
  end if;
  if new.id <> old.id or new.day_id <> old.day_id or new.storage_path <> old.storage_path
     or new.uploaded_by <> old.uploaded_by or new.created_at <> old.created_at then
    raise exception 'A photo''s day, file, uploader and upload time cannot be changed';
  end if;
  if new.removed_at is distinct from old.removed_at then
    new.removed_by := case when new.removed_at is null then null else (select auth.uid()) end;
    if new.removed_at is not null then new.removed_at := now(); end if;
  else
    new.removed_by := old.removed_by;
  end if;
  return new;
end $$;
revoke all on function public.wt_day_photos_guard() from public, anon, authenticated;
create trigger wt_day_photos_guard before insert or update on public.devotional_day_photos
  for each row execute function public.wt_day_photos_guard();

alter table public.devotional_day_photos enable row level security;
revoke all on public.devotional_day_photos from anon, authenticated;
grant select, insert, update on public.devotional_day_photos to authenticated;   -- note: NO delete

create policy "members read day photos album" on public.devotional_day_photos
  for select to authenticated using (public.wt_is_member());
create policy "members add to day photo album" on public.devotional_day_photos
  for insert to authenticated with check (public.wt_is_member() and uploaded_by = (select auth.uid()));
create policy "members edit caption or hide in day photo album" on public.devotional_day_photos
  for update to authenticated using (public.wt_is_member()) with check (public.wt_is_member());

notify pgrst, 'reload schema';
commit;
