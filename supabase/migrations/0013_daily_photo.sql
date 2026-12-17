-- THE DAILY PHOTO VERSION OF SCRIBL (side branch; needs its own database).
--
-- Each day has one photo, and everyone writes to it. Anyone can submit a
-- photo, and that is all they can do: they cannot see what they or anyone
-- else sent. An admin sees the submissions and chooses which submission is used on which day. Posts by
-- people with a public account can be read by everyone ("Everyone" feed);
-- posts by private accounts are still for their approved followers only.

-- ---- who may choose the photos
alter table public.profiles add column is_admin boolean not null default false;

-- Only the database owner (SQL editor, service role) can make someone an admin:
--   update profiles set is_admin = true where username = 'david';
create or replace function public.profiles_admin_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_admin is distinct from old.is_admin and auth.uid() is not null then
    raise exception 'Only the site owner can change who is an admin.';
  end if;
  return new;
end
$$;
create trigger profiles_admin_guard before update on public.profiles
  for each row execute function public.profiles_admin_guard();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false)
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---- submitted photos
-- A file in the public "prompt-photos" bucket, in the submitter's own folder.
-- If the submitter later deletes their account, a photo that was used stays
-- (the row keeps its credit line and loses the link to the person).
create table public.photo_submissions (
  id uuid primary key default gen_random_uuid(),
  submitter_id uuid references public.profiles (id) on delete set null,
  photo_path text not null unique,
  photo_w int not null check (photo_w between 1 and 4000),
  photo_h int not null check (photo_h between 1 and 4000),
  credit text not null default '' check (char_length(credit) <= 60),
  status text not null default 'pending' check (status in ('pending', 'declined')),
  created_at timestamptz not null default now(),
  constraint photo_in_own_folder check (submitter_id is null or photo_path like submitter_id::text || '/%')
);
create index photo_submissions_submitter_idx on public.photo_submissions (submitter_id);

-- ---- the photo for each day
create table public.daily_photos (
  day date primary key,
  submission_id uuid not null unique references public.photo_submissions (id) on delete restrict,
  chosen_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- The latest date it is anywhere on Earth right now. A day's photo can be
-- seen from the moment that day has started somewhere, and not before.
create or replace function public.latest_day_on_earth() returns date
language sql stable as $$ select (now() at time zone 'Pacific/Kiritimati')::date $$;

-- At most five photos of yours can be waiting at once.
create or replace function public.photo_submissions_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from photo_submissions s
      where s.submitter_id = new.submitter_id and s.status = 'pending'
        and not exists (select 1 from daily_photos d where d.submission_id = s.id)) >= 5 then
    raise exception 'You have five photos waiting already. Once one is chosen you can send another.' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger photo_submissions_limit before insert on public.photo_submissions
  for each row execute function public.photo_submissions_limit();
revoke execute on function public.photo_submissions_limit() from public, anon, authenticated;
revoke execute on function public.profiles_admin_guard() from public, anon, authenticated;

alter table public.photo_submissions enable row level security;
alter table public.daily_photos enable row level security;
grant select, insert, update, delete on public.photo_submissions, public.daily_photos to authenticated;

create policy "daily photos: read once the day has begun" on public.daily_photos for select to authenticated
  using (day <= public.latest_day_on_earth() or public.is_admin());
create policy "daily photos: admins choose" on public.daily_photos for insert to authenticated
  with check (public.is_admin() and chosen_by = auth.uid());
create policy "daily photos: admins change" on public.daily_photos for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "daily photos: admins remove" on public.daily_photos for delete to authenticated
  using (public.is_admin());

-- Reading: admins see everything. Everyone else sees only photos whose day has
-- begun (the daily_photos rule above hides days still to come).
create policy "submissions: admins read all, everyone reads the chosen ones" on public.photo_submissions for select to authenticated
  using (public.is_admin()
    or exists (select 1 from public.daily_photos d where d.submission_id = photo_submissions.id));
create policy "submissions: send your own" on public.photo_submissions for insert to authenticated
  with check (submitter_id = auth.uid() and status = 'pending');
create policy "submissions: admins decide" on public.photo_submissions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- A photo that has been given a day cannot be deleted (the day points at it).
create policy "submissions: admins remove" on public.photo_submissions for delete to authenticated
  using (public.is_admin());

-- ---- everyone can read posts by public accounts
drop policy "posts: read your own and people you follow" on public.posts;
create policy "posts: read your own, people you follow, and public accounts" on public.posts for select to authenticated using (
  author_id = auth.uid()
  or exists (select 1 from public.follows f
    where f.follower_id = auth.uid() and f.following_id = posts.author_id and f.status = 'accepted')
  or exists (select 1 from public.profiles a where a.id = posts.author_id and not a.is_private)
);

-- ---- the feed carries the photo each post was written to
create or replace view public.feed_posts with (security_invoker = true) as
select
  p.id, p.author_id, p.day, p.body, p.created_at,
  a.username, a.display_name, a.avatar_url,
  (select count(*) from public.hearts h where h.post_id = p.id)::int as heart_count,
  (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
  exists (select 1 from public.hearts h where h.post_id = p.id and h.user_id = auth.uid()) as hearted_by_me,
  p.tz, a.is_private,
  p.photo_path, p.photo_w, p.photo_h,
  s.photo_path as prompt_path, s.photo_w as prompt_w, s.photo_h as prompt_h, s.credit as prompt_credit
from public.posts p
join public.profiles a on a.id = p.author_id
left join public.daily_photos d on d.day = p.day
left join public.photo_submissions s on s.id = d.submission_id;

-- People see whether someone is an admin only for themselves.
create or replace view public.profile_stats with (security_invoker = true) as
select
  pr.id, pr.username, pr.display_name, pr.bio, pr.avatar_url, pr.color_mode, pr.created_at,
  (select count(*) from public.follows f where f.following_id = pr.id and f.status = 'accepted')::int as follower_count,
  (select count(*) from public.follows f where f.follower_id = pr.id and f.status = 'accepted')::int as following_count,
  (select count(*) from public.posts p where p.author_id = pr.id)::int as post_count,
  coalesce(me.status = 'accepted', false) as followed_by_me,
  pr.is_private, pr.timezone, pr.onboarded_at,
  public.post_streak(pr.id) as streak,
  case me.status when 'accepted' then 'following' when 'pending' then 'requested' else 'none' end as follow_state,
  exists (select 1 from public.follows f
    where f.follower_id = pr.id and f.following_id = auth.uid() and f.status = 'accepted') as follows_me,
  (pr.id = auth.uid() and pr.is_admin) as is_admin
from public.profiles pr
left join public.follows me on me.follower_id = auth.uid() and me.following_id = pr.id;
