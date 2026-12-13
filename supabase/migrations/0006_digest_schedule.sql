-- Supabase only (not run by the local checks): the extensions the daily email
-- needs, and the hourly job that sends it. Five past each hour.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('scribl-daily-digest', '5 * * * *', $$ select public.send_due_digests() $$);
