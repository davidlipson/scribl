-- Tightening after Supabase's security advisor.

-- Pin the schema lookup path on every function that did not already set one.
alter function public.word_count(text) set search_path = public;
alter function public.scribl_today(uuid) set search_path = public;
alter function public.check_timezone(text) set search_path = public;
alter function public.profiles_check_timezone() set search_path = public;
alter function public.posts_before_insert() set search_path = public;
alter function public.posts_after_insert() set search_path = public;
alter function public.follows_before_insert() set search_path = public;
alter function public.follows_before_update() set search_path = public;
alter function public.post_streak(uuid) set search_path = public;
alter function public.today_status() set search_path = public;
alter function public.set_my_timezone(text) set search_path = public;
alter function public.suggested_people() set search_path = public;

-- Trigger functions are run by their triggers, never called directly, so
-- nobody needs permission to call them through the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.profiles_after_public() from public, anon, authenticated;
revoke execute on function public.notify_follow_insert() from public, anon, authenticated;
revoke execute on function public.notify_follow_accepted() from public, anon, authenticated;
revoke execute on function public.notify_follow_delete() from public, anon, authenticated;
revoke execute on function public.notify_heart() from public, anon, authenticated;
revoke execute on function public.notify_comment() from public, anon, authenticated;

-- The functions the app calls are for signed-in people only.
revoke execute on function public.today_status() from public, anon;
revoke execute on function public.set_my_timezone(text) from public, anon;
revoke execute on function public.suggested_people() from public, anon;
grant execute on function public.today_status() to authenticated;
grant execute on function public.set_my_timezone(text) to authenticated;
grant execute on function public.suggested_people() to authenticated;
