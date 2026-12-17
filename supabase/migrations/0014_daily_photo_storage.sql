-- Supabase only: where submitted photos are kept. Public, because the day's
-- photo is shown to everyone. 700 KB at most (the app shrinks to about 400 KB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('prompt-photos', 'prompt-photos', true, 700000, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "prompt photos: add your own" on storage.objects for insert to authenticated
  with check (bucket_id = 'prompt-photos' and (storage.foldername(name))[1] = auth.uid()::text);
-- People can add a file and nothing else: no listing, no removing. (The
-- bucket is public, so a file can be shown to anyone who is given its address,
-- which the app only does once an admin has chosen it.)
