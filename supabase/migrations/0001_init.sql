-- scribl: one post a day, 100 to 500 words.

-- ---------------------------------------------------------------- helpers

create or replace function public.word_count(t text) returns int
language sql immutable as $$
  select case when btrim(coalesce(t, '')) = '' then 0
    else array_length(regexp_split_to_array(btrim(t), '\s+'), 1) end
$$;

-- ---------------------------------------------------------------- tables

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9]{2,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 60),
  bio text not null default '' check (char_length(bio) <= 200),
  avatar_url text,
  color_mode text not null default 'default' check (color_mode in ('default', 'dark', 'vibrant')),
  -- Private: people ask to follow, and see nothing until approved.
  is_private boolean not null default false,
  timezone text not null default 'America/Toronto', -- IANA name, checked by a trigger
  onboarded_at timestamptz, -- null until the first-run flow is finished
  created_at timestamptz not null default now()
);

-- A person's "today": the current date in their profile's time zone. The
-- one-post-a-day rule and streaks run on it.
create or replace function public.scribl_today(uid uuid default auth.uid()) returns date
language sql stable as $$
  select (now() at time zone coalesce((select timezone from public.profiles where id = uid), 'America/Toronto'))::date
$$;

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default public.scribl_today(),
  body text not null check (public.word_count(body) between 100 and 500),
  tz text, -- the author's time zone when it was posted
  created_at timestamptz not null default now(),
  unique (author_id, day) -- one post a day
);
create index posts_day_idx on public.posts (day desc, created_at desc);

-- What you have written but not published yet. One per person; it is saved
-- as you type and removed when you publish.
create table public.drafts (
  author_id uuid primary key references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) <= 20000),
  updated_at timestamptz not null default now()
);

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  -- 'pending' is a request to a private account, waiting for approval.
  -- Only accepted follows count for visibility and for follower counts.
  status text not null default 'accepted' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index follows_following_idx on public.follows (following_id, status);

create table public.hearts (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post_idx on public.comments (post_id, created_at);

-- Written only by the triggers below, never for your own actions.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('follow', 'follow_request', 'request_accepted', 'heart', 'comment')),
  post_id uuid references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

-- ---------------------------------------------------------------- triggers

-- Create a profile when someone signs up (Google, Apple, GitHub, email link).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text;
  candidate text;
  n int := 0;
begin
  base := lower(regexp_replace(split_part(coalesce(new.email, 'writer'), '@', 1), '[^a-zA-Z0-9]', '', 'g'));
  base := left(base, 16);
  if char_length(base) < 2 then base := 'writer'; end if;
  candidate := base;
  while exists (select 1 from profiles where username = candidate) loop
    n := n + 1;
    candidate := base || n::text;
  end loop;

  insert into profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    candidate,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), nullif(new.raw_user_meta_data ->> 'name', ''), candidate), 60),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Time zone names are checked by trying them, then against the names
-- Postgres knows, so offsets like 'FOO+5' are refused as well.
create or replace function public.check_timezone(tz text) returns text
language plpgsql stable as $$
begin
  begin
    perform now() at time zone tz;
  exception when others then
    raise exception 'Unknown time zone "%". Use a name like Europe/London.', tz using errcode = '22023';
  end;
  if tz is null or not exists (select 1 from pg_timezone_names where name = tz) then
    raise exception 'Unknown time zone "%". Use a name like Europe/London.', coalesce(tz, '') using errcode = '22023';
  end if;
  return tz;
end
$$;

create or replace function public.profiles_check_timezone() returns trigger
language plpgsql as $$
begin
  perform public.check_timezone(new.timezone);
  return new;
end
$$;

create trigger profiles_check_timezone
  before insert or update of timezone on public.profiles
  for each row execute function public.profiles_check_timezone();

-- Going from private to public lets in everyone who was waiting.
create or replace function public.profiles_after_public() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update follows set status = 'accepted' where following_id = new.id and status = 'pending';
  return new;
end
$$;

create trigger profiles_after_public
  after update of is_private on public.profiles
  for each row when (old.is_private and not new.is_private)
  execute function public.profiles_after_public();

-- Signed-in users can only post as themselves, for their own today, stamped
-- with the time zone they are in. (Seeds and the service role have no
-- auth.uid(), so they may backfill other days.)
create or replace function public.posts_before_insert() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null then
    new.author_id := auth.uid();
    new.day := public.scribl_today();
    new.created_at := now();
    new.tz := null;
  end if;
  if new.tz is null then
    new.tz := (select timezone from public.profiles where id = new.author_id);
  end if;
  return new;
end
$$;

create trigger posts_before_insert
  before insert on public.posts
  for each row execute function public.posts_before_insert();

-- Publishing uses up the draft.
create or replace function public.posts_after_insert() returns trigger
language plpgsql as $$
begin
  delete from public.drafts where author_id = new.author_id;
  return new;
end
$$;

create trigger posts_after_insert
  after insert on public.posts
  for each row execute function public.posts_after_insert();

-- A signed-in user follows as themselves. Whether that is a follow or a
-- request depends on the other account, never on what the client sent.
create or replace function public.follows_before_insert() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null then
    new.status := case
      when (select is_private from public.profiles where id = new.following_id) then 'pending'
      else 'accepted' end;
    new.created_at := now();
  end if;
  return new;
end
$$;

create trigger follows_before_insert
  before insert on public.follows
  for each row execute function public.follows_before_insert();

-- The only change a follow can go through is pending -> accepted. Without
-- this, the person approving could rewrite who the follower is.
create or replace function public.follows_before_update() returns trigger
language plpgsql as $$
begin
  if new.follower_id <> old.follower_id or new.following_id <> old.following_id then
    raise exception 'A follow cannot be moved to another person.' using errcode = '42501';
  end if;
  if auth.uid() is not null and not (old.status = 'pending' and new.status = 'accepted') then
    raise exception 'A follow request can only be approved.' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  return new;
end
$$;

create trigger follows_before_update
  before update on public.follows
  for each row execute function public.follows_before_update();

-- Notifications. These functions are security definer because the person
-- acting is never the recipient, and only recipients can touch their rows.
create or replace function public.notify_follow_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'pending' then
    insert into notifications (recipient_id, actor_id, kind) values (new.following_id, new.follower_id, 'follow_request');
  -- Unfollowing and following again does not notify twice.
  elsif not exists (select 1 from notifications
      where recipient_id = new.following_id and actor_id = new.follower_id and kind = 'follow') then
    insert into notifications (recipient_id, actor_id, kind) values (new.following_id, new.follower_id, 'follow');
  end if;
  return new;
end
$$;

create trigger follows_notify_insert
  after insert on public.follows
  for each row execute function public.notify_follow_insert();

create or replace function public.notify_follow_accepted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications
    where recipient_id = new.following_id and actor_id = new.follower_id and kind = 'follow_request';
  insert into notifications (recipient_id, actor_id, kind) values (new.follower_id, new.following_id, 'request_accepted');
  return new;
end
$$;

create trigger follows_notify_accepted
  after update of status on public.follows
  for each row when (old.status = 'pending' and new.status = 'accepted')
  execute function public.notify_follow_accepted();

create or replace function public.notify_follow_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications
    where recipient_id = old.following_id and actor_id = old.follower_id and kind = 'follow_request';
  return old;
end
$$;

create trigger follows_notify_delete
  after delete on public.follows
  for each row execute function public.notify_follow_delete();

create or replace function public.notify_heart() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  author uuid := (select author_id from posts where id = new.post_id);
begin
  -- Taking a heart back and giving it again does not notify twice.
  if author <> new.user_id and not exists (select 1 from notifications
      where recipient_id = author and actor_id = new.user_id and kind = 'heart' and post_id = new.post_id) then
    insert into notifications (recipient_id, actor_id, kind, post_id) values (author, new.user_id, 'heart', new.post_id);
  end if;
  return new;
end
$$;

create trigger hearts_notify
  after insert on public.hearts
  for each row execute function public.notify_heart();

create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  author uuid := (select author_id from posts where id = new.post_id);
begin
  if author <> new.author_id then
    insert into notifications (recipient_id, actor_id, kind, post_id) values (author, new.author_id, 'comment', new.post_id);
  end if;
  return new;
end
$$;

create trigger comments_notify
  after insert on public.comments
  for each row execute function public.notify_comment();

-- ---------------------------------------------------------------- functions

-- Days in a row with a post, counting back from that person's today, or
-- from their yesterday if they have not posted yet today. It reads posts as
-- the caller, so it is 0 for people whose posts you cannot read.
create or replace function public.post_streak(uid uuid) returns int
language sql stable as $$
  with t as (select public.scribl_today(uid) as today),
  d as (
    select p.day, (row_number() over (order by p.day desc))::int as rn
    from public.posts p, t
    where p.author_id = uid and p.day <= t.today
  )
  select count(*)::int
  from d, t
  where d.day = (select max(day) from d) - (d.rn - 1)
    and (select max(day) from d) >= t.today - 1
$$;

create or replace function public.today_status() returns json
language sql stable as $$
  select json_build_object(
    'day', public.scribl_today(),
    'has_posted', exists (
      select 1 from public.posts where author_id = auth.uid() and day = public.scribl_today()
    ),
    'timezone', coalesce((select timezone from public.profiles where id = auth.uid()), 'America/Toronto'),
    'streak', public.post_streak(auth.uid())
  )
$$;

-- The app calls this on load with the browser's time zone.
create or replace function public.set_my_timezone(tz text) returns void
language plpgsql as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  update public.profiles set timezone = public.check_timezone(tz)
    where id = auth.uid() and timezone is distinct from tz;
end
$$;

-- Deletes the caller for good. Profile, posts, drafts, follows, hearts,
-- comments and notifications all go with the auth.users row.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  delete from auth.users where id = auth.uid();
end
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------- views

create view public.feed_posts with (security_invoker = true) as
select
  p.id, p.author_id, p.day, p.body, p.created_at,
  a.username, a.display_name, a.avatar_url,
  (select count(*) from public.hearts h where h.post_id = p.id)::int as heart_count,
  (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
  exists (select 1 from public.hearts h where h.post_id = p.id and h.user_id = auth.uid()) as hearted_by_me,
  p.tz, a.is_private
from public.posts p
join public.profiles a on a.id = p.author_id;

create view public.profile_stats with (security_invoker = true) as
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
    where f.follower_id = pr.id and f.following_id = auth.uid() and f.status = 'accepted') as follows_me
from public.profiles pr
left join public.follows me on me.follower_id = auth.uid() and me.following_id = pr.id;

-- People to follow when you are new: not you, nobody you already follow or
-- have asked, most followed first.
create or replace function public.suggested_people() returns setof public.profile_stats
language sql stable as $$
  select * from public.profile_stats
  where id is distinct from auth.uid() and follow_state = 'none'
  order by follower_count desc, created_at, username
  limit 6
$$;

-- ---------------------------------------------------------------- row level security
-- You must be signed in. You can read your own posts and posts by people you
-- follow (once they have accepted, if they are private), and nothing else;
-- hearts and comments follow the post they belong to. Writing is limited to
-- your own rows.

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.drafts enable row level security;
alter table public.follows enable row level security;
alter table public.hearts enable row level security;
alter table public.comments enable row level security;
alter table public.notifications enable row level security;

create policy "profiles: signed-in users read" on public.profiles for select to authenticated using (true);
create policy "profiles: edit your own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "posts: read your own and people you follow" on public.posts for select to authenticated using (
  author_id = auth.uid()
  or exists (select 1 from public.follows f
    where f.follower_id = auth.uid() and f.following_id = posts.author_id and f.status = 'accepted')
);
create policy "posts: write your own" on public.posts for insert to authenticated with check (author_id = auth.uid());
create policy "posts: delete your own" on public.posts for delete to authenticated using (author_id = auth.uid());
-- No update policy: a post cannot be edited after it is published.

-- A draft is private: only its author can see or change it.
create policy "drafts: read your own" on public.drafts for select to authenticated using (author_id = auth.uid());
create policy "drafts: save your own" on public.drafts for insert to authenticated with check (author_id = auth.uid());
create policy "drafts: update your own" on public.drafts for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "drafts: discard your own" on public.drafts for delete to authenticated using (author_id = auth.uid());

-- Accepted follows are visible to everyone signed in. A request is only
-- visible to the two people involved.
create policy "follows: read accepted, and your own requests" on public.follows for select to authenticated
  using (status = 'accepted' or follower_id = auth.uid() or following_id = auth.uid());
create policy "follows: follow as yourself" on public.follows for insert to authenticated with check (follower_id = auth.uid());
create policy "follows: approve a request to you" on public.follows for update to authenticated
  using (following_id = auth.uid() and status = 'pending')
  with check (following_id = auth.uid() and status = 'accepted');
-- Unfollow, cancel a request, decline a request, remove a follower.
create policy "follows: either side can end it" on public.follows for delete to authenticated
  using (follower_id = auth.uid() or following_id = auth.uid());

create policy "hearts: read on posts you can read" on public.hearts for select to authenticated
  using (exists (select 1 from public.posts p where p.id = hearts.post_id));
create policy "hearts: heart as yourself" on public.hearts for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = hearts.post_id));
create policy "hearts: remove your own" on public.hearts for delete to authenticated using (user_id = auth.uid());

create policy "comments: read on posts you can read" on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = comments.post_id));
create policy "comments: comment as yourself" on public.comments for insert to authenticated
  with check (author_id = auth.uid() and exists (select 1 from public.posts p where p.id = comments.post_id));
create policy "comments: delete your own" on public.comments for delete to authenticated using (author_id = auth.uid());

-- No insert policy: notifications are written by triggers only.
create policy "notifications: read your own" on public.notifications for select to authenticated using (recipient_id = auth.uid());
create policy "notifications: mark your own read" on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy "notifications: clear your own" on public.notifications for delete to authenticated using (recipient_id = auth.uid());
