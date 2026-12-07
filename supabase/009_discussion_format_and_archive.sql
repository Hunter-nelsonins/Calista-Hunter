-- =====================================================================================
-- Walk Together · Migration 009 · shorter daily format + week archiving · ADDITIVE ONLY
-- Needs 005 and 007. Adds nullable columns only: no existing value is changed or removed; no
-- policy, permission, account, storage or insurance object is touched.
--   devotional_days.understanding_brief    shortened "Understanding the Bible" (original kept)
--   devotional_days.meaning_brief          shortened "What This Means for Us"  (original kept)
--   devotional_days.discussion_questions   "Discussion Together", one question per line.
--                                          A day uses the new page layout once this is filled in.
--   devotional_days.discussion_updated_at  when those questions began; older answers are shown with
--                                          the original question they were written for
--   devotionals.archived_at                a week removed from the active curriculum (rows are kept)
-- =====================================================================================
begin;
do $$
begin
  if to_regclass('public.app_members') is null then raise exception 'Preflight failed: migration 005 is not applied'; end if;
  if (select count(*) from information_schema.columns where table_schema='public' and table_name='devotional_days'
        and column_name in ('main_reading_ref','prayer_prompts')) <> 2 then
    raise exception 'Preflight failed: migration 007 is not applied';
  end if;
  if (select count(*) from information_schema.columns where table_schema='public'
        and ((table_name='devotional_days' and column_name in ('understanding_brief','meaning_brief','discussion_questions','discussion_updated_at'))
          or (table_name='devotionals' and column_name='archived_at'))) <> 0 then
    raise exception 'Preflight failed: one of the new column names already exists';
  end if;
end $$;

alter table public.devotional_days
  add column understanding_brief   text,
  add column meaning_brief         text,
  add column discussion_questions  text,
  add column discussion_updated_at timestamptz;

alter table public.devotionals
  add column archived_at timestamptz;

notify pgrst, 'reload schema';
commit;
