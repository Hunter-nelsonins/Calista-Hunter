-- Rollback for 008: removes only the new album table. Refuses to run if any album photo has been added
-- (that would drop the list of which files belong to which day; the image files themselves would stay in storage).
begin;
do $$
declare n bigint;
begin
  select count(*) into n from public.devotional_day_photos;
  if n > 0 then raise exception 'STOP: % album photos are recorded; export the table before any rollback', n; end if;
end $$;
drop table public.devotional_day_photos;
drop function public.wt_day_photos_guard();
notify pgrst, 'reload schema';
commit;
