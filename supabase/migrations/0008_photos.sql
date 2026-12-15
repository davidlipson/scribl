-- Photos: one optional photo on a post, and profile pictures.
-- The files live in Supabase Storage (see 0009_photo_storage.sql); the
-- database keeps where each one is.

-- A post's photo: its path in the post-photos bucket, always inside the
-- author's own folder, and its size in pixels so the page can leave the
-- right space before it loads.
alter table public.posts
  add column photo_path text,
  add column photo_w int,
  add column photo_h int,
  add constraint posts_photo_in_own_folder check (photo_path is null or photo_path like author_id::text || '/%'),
  add constraint posts_photo_sized check (
    (photo_path is null and photo_w is null and photo_h is null)
    or (photo_path is not null and photo_w is not null and photo_h is not null
        and photo_w between 1 and 4000 and photo_h between 1 and 4000));
create unique index posts_photo_path_idx on public.posts (photo_path) where photo_path is not null;

-- A profile picture can only be a file in that person's own folder of the
-- avatars bucket, never a link to somewhere else.
alter table public.profiles
  add constraint profiles_avatar_in_own_folder
  check (avatar_url is null or avatar_url like '%/storage/v1/object/public/avatars/' || id::text || '/%');

-- The feed carries the photo (three new last columns).
create or replace view public.feed_posts with (security_invoker = true) as
select
  p.id, p.author_id, p.day, p.body, p.created_at,
  a.username, a.display_name, a.avatar_url,
  (select count(*) from public.hearts h where h.post_id = p.id)::int as heart_count,
  (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
  exists (select 1 from public.hearts h where h.post_id = p.id and h.user_id = auth.uid()) as hearted_by_me,
  p.tz, a.is_private,
  p.photo_path, p.photo_w, p.photo_h
from public.posts p
join public.profiles a on a.id = p.author_id;
