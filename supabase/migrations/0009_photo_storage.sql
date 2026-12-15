-- Supabase only (not run by the local checks): the two storage buckets and
-- who may do what in them. Files are named <user id>/<random>.webp, so each
-- person has a folder of their own. The size limits are a backstop: the app
-- shrinks every photo well below them before uploading.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 150000, array['image/webp', 'image/jpeg']),       -- profile pictures: anyone with the link
  ('post-photos', 'post-photos', false, 700000, array['image/webp', 'image/jpeg'])  -- post photos: only who can read the post
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Profile pictures: you manage the files in your own folder.
create policy "avatars: list your own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: add your own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: remove your own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Post photos: you manage your own folder, and you can see a photo exactly
-- when you can read the post it belongs to (the posts table's own rules
-- decide that: your posts, and posts by people you follow).
create policy "post photos: see with the post" on storage.objects for select to authenticated
  using (bucket_id = 'post-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.posts p where p.photo_path = storage.objects.name)));
create policy "post photos: add your own" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "post photos: remove your own" on storage.objects for delete to authenticated
  using (bucket_id = 'post-photos' and (storage.foldername(name))[1] = auth.uid()::text);
