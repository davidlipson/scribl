-- up2: one post a day, 100 to 500 words.

-- ---------------------------------------------------------------- helpers

-- The site's "today". Everyone shares one day boundary for the
-- one-post-a-day rule. Change the timezone here.
create or replace function public.up2_today() returns date
language sql stable as $$
  select (now() at time zone 'America/Toronto')::date
$$;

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
  created_at timestamptz not null default now()
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default public.up2_today(),
  body text not null check (public.word_count(body) between 100 and 500),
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
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index follows_following_idx on public.follows (following_id);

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

-- Signed-in users can only post as themselves, for today. (Seeds and the
-- service role have no auth.uid(), so they may backfill other days.)
create or replace function public.posts_before_insert() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null then
    new.author_id := auth.uid();
    new.day := public.up2_today();
    new.created_at := now();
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

-- ---------------------------------------------------------------- functions

create or replace function public.today_status() returns json
language sql stable as $$
  select json_build_object(
    'day', public.up2_today(),
    'has_posted', exists (
      select 1 from public.posts where author_id = auth.uid() and day = public.up2_today()
    )
  )
$$;

-- ---------------------------------------------------------------- views

create view public.feed_posts with (security_invoker = true) as
select
  p.id, p.author_id, p.day, p.body, p.created_at,
  a.username, a.display_name, a.avatar_url,
  (select count(*) from public.hearts h where h.post_id = p.id)::int as heart_count,
  (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
  exists (select 1 from public.hearts h where h.post_id = p.id and h.user_id = auth.uid()) as hearted_by_me
from public.posts p
join public.profiles a on a.id = p.author_id;

create view public.profile_stats with (security_invoker = true) as
select
  pr.id, pr.username, pr.display_name, pr.bio, pr.avatar_url, pr.color_mode, pr.created_at,
  (select count(*) from public.follows f where f.following_id = pr.id)::int as follower_count,
  (select count(*) from public.follows f where f.follower_id = pr.id)::int as following_count,
  (select count(*) from public.posts p where p.author_id = pr.id)::int as post_count,
  exists (select 1 from public.follows f where f.following_id = pr.id and f.follower_id = auth.uid()) as followed_by_me
from public.profiles pr;

-- ---------------------------------------------------------------- row level security
-- You must be signed in. You can read your own posts and posts by people you
-- follow, and nothing else; hearts and comments follow the post they belong to.
-- Writing is limited to your own rows.

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.drafts enable row level security;
alter table public.follows enable row level security;
alter table public.hearts enable row level security;
alter table public.comments enable row level security;

create policy "profiles: signed-in users read" on public.profiles for select to authenticated using (true);
create policy "profiles: edit your own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "posts: read your own and people you follow" on public.posts for select to authenticated using (
  author_id = auth.uid()
  or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = posts.author_id)
);
create policy "posts: write your own" on public.posts for insert to authenticated with check (author_id = auth.uid());
create policy "posts: delete your own" on public.posts for delete to authenticated using (author_id = auth.uid());
-- No update policy: a post cannot be edited after it is published.

-- A draft is private: only its author can see or change it.
create policy "drafts: read your own" on public.drafts for select to authenticated using (author_id = auth.uid());
create policy "drafts: save your own" on public.drafts for insert to authenticated with check (author_id = auth.uid());
create policy "drafts: update your own" on public.drafts for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "drafts: discard your own" on public.drafts for delete to authenticated using (author_id = auth.uid());

create policy "follows: signed-in users read" on public.follows for select to authenticated using (true);
create policy "follows: follow as yourself" on public.follows for insert to authenticated with check (follower_id = auth.uid());
create policy "follows: unfollow as yourself" on public.follows for delete to authenticated using (follower_id = auth.uid());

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
