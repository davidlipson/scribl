-- Supabase only: where submitted photos are kept. Public, because the day's
-- photo is shown to everyone. 700 KB at most (the app shrinks to about 400 KB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('prompt-photos', 'prompt-photos', true, 700000, array['image/webp', 'image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "prompt photos: list your own" on storage.objects for select to authenticated
  using (bucket_id = 'prompt-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "prompt photos: add your own" on storage.objects for insert to authenticated
  with check (bucket_id = 'prompt-photos' and (storage.foldername(name))[1] = auth.uid()::text);
-- You can remove a file of yours only while no day uses it.
create policy "prompt photos: remove your own unused" on storage.objects for delete to authenticated
  using (bucket_id = 'prompt-photos' and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.daily_photos d join public.photo_submissions s on s.id = d.submission_id where s.photo_path = storage.objects.name));
