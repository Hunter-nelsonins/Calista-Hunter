-- Rollback for migration 009: removes ONLY the five columns it added. The original devotional text,
-- answers, photos and weeks are not touched. Anything stored in these five columns is discarded, so
-- export it first. Refuses to run if an archived week or a week that exists only in the new format
-- would silently come back or render empty.
begin;
do $$
begin
  if exists (select 1 from public.devotional_days where discussion_questions is not null and coalesce(simple_explanation,'') = '') then
    raise exception 'Refusing: some days exist only in the new format (newer weeks). Decide what to do with them first.';
  end if;
end $$;
alter table public.devotional_days
  drop column understanding_brief,
  drop column meaning_brief,
  drop column discussion_questions,
  drop column discussion_updated_at;
alter table public.devotionals drop column archived_at;
notify pgrst, 'reload schema';
commit;
