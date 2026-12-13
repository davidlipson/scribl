-- The daily email: once a day, each person who has not switched it off gets a
-- summary of the last 24 hours: likes and comments on their posts, and new
-- posts from people they follow. No email goes out when there is nothing new.
--
-- Sending (send_due_digests, at the bottom) needs two things that only exist on
-- Supabase, not in the local checks: the pg_net extension, and a Vault secret
-- named resend_api_key. Without the secret it does nothing. The hourly schedule
-- is in 0006_digest_schedule.sql.

create or replace function public.site_url() returns text language sql immutable as $$ select 'https://scribl.ca' $$;

-- ------------------------------------------------------------- preferences
-- Kept apart from profiles, which every signed-in person can read: the
-- unsubscribe token here must stay private.
create table public.email_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  daily_digest boolean not null default true,
  token uuid not null unique default gen_random_uuid(),   -- for the unsubscribe link in each email
  last_day date                                             -- the last local day a digest was handled for them
);
alter table public.email_prefs enable row level security;
create policy "email prefs: read your own" on public.email_prefs for select to authenticated using (user_id = auth.uid());
create policy "email prefs: change your own" on public.email_prefs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Only the on/off switch can be changed through the app.
revoke insert, update, delete on public.email_prefs from anon, authenticated;
grant select on public.email_prefs to authenticated;
grant update (daily_digest) on public.email_prefs to authenticated;

-- Belt and braces: whatever the grants say, someone using the app can change
-- only the switch.
create or replace function public.email_prefs_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    new.user_id := old.user_id; new.token := old.token; new.last_day := old.last_day;
  end if;
  return new;
end
$$;
revoke execute on function public.email_prefs_guard() from public, anon, authenticated;
create trigger email_prefs_guard before update on public.email_prefs
  for each row execute function public.email_prefs_guard();

insert into public.email_prefs (user_id) select id from public.profiles on conflict do nothing;

create or replace function public.profiles_email_prefs() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into email_prefs (user_id) values (new.id) on conflict do nothing;
  return new;
end
$$;
revoke execute on function public.profiles_email_prefs() from public, anon, authenticated;
create trigger profiles_email_prefs after insert on public.profiles
  for each row execute function public.profiles_email_prefs();

-- The link in every email: switches the daily email off without signing in.
create or replace function public.unsubscribe_digest(t uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  update email_prefs set daily_digest = false where token = t;
  get diagnostics n = row_count;
  return n > 0;
end
$$;
revoke execute on function public.unsubscribe_digest(uuid) from public;
grant execute on function public.unsubscribe_digest(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- content
create or replace function public.html_escape(t text) returns text language sql immutable set search_path = public as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;
-- The opening of a post as plain text: formatting marks and line breaks removed.
create or replace function public.post_excerpt(body text, max_chars int default 180) returns text language sql immutable set search_path = public as $$
  select case when char_length(t) <= max_chars then t
    else regexp_replace(left(t, max_chars), '\s+\S*$', '') || '…' end
  from (select btrim(regexp_replace(regexp_replace(coalesce(body, ''), '\*\*\*|\*\*|__|\*', '', 'g'), '\s+', ' ', 'g')) as t) s
$$;

-- What happened for one person since a moment in time.
create or replace function public.digest_for(uid uuid, since timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'likes', (select count(*) from hearts h join posts p on p.id = h.post_id
        where p.author_id = uid and h.user_id <> uid and h.created_at > since),
    'likers', coalesce((select jsonb_agg(name order by at desc) from (
        select pr.display_name as name, max(h.created_at) as at
        from hearts h join posts p on p.id = h.post_id join profiles pr on pr.id = h.user_id
        where p.author_id = uid and h.user_id <> uid and h.created_at > since
        group by pr.id, pr.display_name) x), '[]'::jsonb),
    'comment_count', (select count(*) from comments c join posts p on p.id = c.post_id
        where p.author_id = uid and c.author_id <> uid and c.created_at > since),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'body', body, 'post_id', post_id) order by at desc) from (
        select pr.display_name as name, post_excerpt(c.body, 140) as body, c.post_id, c.created_at as at
        from comments c join posts p on p.id = c.post_id join profiles pr on pr.id = c.author_id
        where p.author_id = uid and c.author_id <> uid and c.created_at > since
        order by c.created_at desc limit 5) x), '[]'::jsonb),
    'post_count', (select count(*) from posts p join follows f on f.following_id = p.author_id
        where f.follower_id = uid and f.status = 'accepted' and p.created_at > since),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'username', username, 'excerpt', excerpt, 'id', id) order by at desc) from (
        select pr.display_name as name, pr.username, post_excerpt(p.body) as excerpt, p.id, p.created_at as at
        from posts p join follows f on f.following_id = p.author_id join profiles pr on pr.id = p.author_id
        where f.follower_id = uid and f.status = 'accepted' and p.created_at > since
        order by p.created_at desc limit 6) x), '[]'::jsonb)
  )
$$;
revoke execute on function public.digest_for(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.site_url() from public, anon;
revoke execute on function public.html_escape(text) from public, anon;
revoke execute on function public.post_excerpt(text, int) from public, anon;
alter function public.site_url() set search_path = public;

-- The email itself: { subject, html, text }, or null when there is nothing to say.
create or replace function public.digest_email(uid uuid, since timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  d jsonb := digest_for(uid, since);
  likes int := (d ->> 'likes')::int;
  ncomments int := (d ->> 'comment_count')::int;
  nposts int := (d ->> 'post_count')::int;
  me text := (select username from profiles where id = uid);
  tok uuid := (select token from email_prefs where user_id = uid);
  site text := site_url();
  unsub text;
  parts text[] := '{}';
  subject text;
  html text := '';
  txt text := '';
  names text;
  n int;
  r jsonb;
  muted constant text := 'color:#6b7280;';
  h2 constant text := 'margin:28px 0 10px;font-size:13px;font-weight:600;letter-spacing:0.02em;color:#6b7280;';
begin
  if likes + ncomments + nposts = 0 or tok is null then return null; end if;
  unsub := site || '/#unsubscribe-' || tok;

  if likes > 0 then parts := parts || (likes || case when likes = 1 then ' like' else ' likes' end); end if;
  if ncomments > 0 then parts := parts || (ncomments || case when ncomments = 1 then ' comment' else ' comments' end); end if;
  if nposts > 0 then parts := parts || (nposts || case when nposts = 1 then ' new post' else ' new posts' end); end if;
  subject := 'Your day on scribl: ' || array_to_string(parts, ', ');

  if likes + ncomments > 0 then
    html := html || '<h2 style="' || h2 || '">On your writing</h2>';
    txt := txt || E'ON YOUR WRITING\n';
    if likes > 0 then
      n := jsonb_array_length(d -> 'likers');
      names := case
        when n = 1 then d -> 'likers' ->> 0
        when n = 2 then (d -> 'likers' ->> 0) || ' and ' || (d -> 'likers' ->> 1)
        else (d -> 'likers' ->> 0) || ', ' || (d -> 'likers' ->> 1) || ' and ' || (n - 2) || case when n - 2 = 1 then ' other' else ' others' end end;
      html := html || '<p style="margin:0 0 12px;"><strong>' || likes || case when likes = 1 then ' like' else ' likes' end || '</strong> <span style="' || muted || '">from ' || html_escape(names) || '</span></p>';
      txt := txt || likes || case when likes = 1 then ' like' else ' likes' end || ' from ' || names || E'\n';
    end if;
    for r in select * from jsonb_array_elements(d -> 'comments') loop
      html := html || '<p style="margin:0 0 10px;"><strong>' || html_escape(r ->> 'name') || '</strong> commented: “' || html_escape(r ->> 'body') || '” <a href="' || site || '/#post-' || me || '-' || (r ->> 'post_id') || '" style="color:#111827;">Reply</a></p>';
      txt := txt || (r ->> 'name') || ' commented: "' || (r ->> 'body') || E'"\n';
    end loop;
    if ncomments > 5 then
      html := html || '<p style="margin:0 0 10px;' || muted || '">and ' || (ncomments - 5) || ' more</p>';
    end if;
    txt := txt || E'\n';
  end if;

  if nposts > 0 then
    html := html || '<h2 style="' || h2 || '">New from people you follow</h2>';
    txt := txt || E'NEW FROM PEOPLE YOU FOLLOW\n';
    for r in select * from jsonb_array_elements(d -> 'posts') loop
      html := html || '<div style="margin:0 0 12px;padding:16px 18px;border:1px solid #e5e7eb;border-radius:16px;">'
        || '<div style="font-weight:600;margin-bottom:6px;">' || html_escape(r ->> 'name') || '</div>'
        || '<div style="color:#374151;margin-bottom:8px;">' || html_escape(r ->> 'excerpt') || '</div>'
        || '<a href="' || site || '/#post-' || (r ->> 'username') || '-' || (r ->> 'id') || '" style="color:#111827;font-weight:500;">Read the post</a></div>';
      txt := txt || (r ->> 'name') || ': ' || (r ->> 'excerpt') || E'\n' || site || '/#post-' || (r ->> 'username') || '-' || (r ->> 'id') || E'\n\n';
    end loop;
    if nposts > 6 then
      html := html || '<p style="margin:0 0 10px;' || muted || '">and ' || (nposts - 6) || ' more on <a href="' || site || '" style="color:#111827;">scribl</a></p>';
    end if;
  end if;

  html := '<!doctype html><html><body style="margin:0;padding:0;background:#ffffff;">'
    || '<div style="max-width:520px;margin:0 auto;padding:32px 22px 40px;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#111827;">'
    || '<a href="' || site || '" style="font-size:26px;font-weight:700;letter-spacing:-0.04em;color:#111827;text-decoration:none;">scribl</a>'
    || '<p style="margin:6px 0 0;' || muted || '">The last day, in short.</p>'
    || html
    || '<p style="margin:26px 0 0;"><a href="' || site || '" style="display:inline-block;padding:11px 20px;border-radius:999px;background:#111827;color:#ffffff;text-decoration:none;font-weight:500;">Open scribl</a></p>'
    || '<p style="margin:34px 0 0;font-size:13px;' || muted || '">You get this once a day, only when there is something new. '
    || '<a href="' || unsub || '" style="' || muted || '">Unsubscribe</a>, or switch it off in your profile.</p>'
    || '</div></body></html>';
  txt := E'scribl: the last day, in short.\n\n' || txt || 'Open scribl: ' || site || E'\n\nUnsubscribe from this daily email: ' || unsub || E'\n';

  return jsonb_build_object('subject', subject, 'html', html, 'text', txt, 'unsubscribe', unsub);
end
$$;
revoke execute on function public.digest_email(uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------- sending
-- Run every hour. Picks everyone for whom it is now `at_hour` o'clock (8 in the
-- morning) on their own clock and who has not been handled today, builds their
-- emails and hands them to Resend, up to 100 per request. Returns how many
-- emails were handed over.
create or replace function public.send_due_digests(at_hour int default 8) returns int
language plpgsql security definer set search_path = public as $$
declare
  api_key text;
  batch jsonb := '[]'::jsonb;
  sent int := 0;
  u record;
  mail jsonb;
begin
  begin
    execute $q$ select decrypted_secret from vault.decrypted_secrets where name = 'resend_api_key' $q$ into api_key;
  exception when others then
    api_key := null;
  end;
  if coalesce(api_key, '') = '' then return 0; end if;   -- not set up yet: do nothing, and try again next hour

  for u in
    select p.id, a.email, (now() at time zone p.timezone)::date as local_day
    from profiles p
    join email_prefs e on e.user_id = p.id
    join auth.users a on a.id = p.id
    where e.daily_digest and p.onboarded_at is not null and a.email is not null and a.email_confirmed_at is not null
      and extract(hour from now() at time zone p.timezone) = at_hour
      and (e.last_day is null or e.last_day < (now() at time zone p.timezone)::date)
  loop
    update email_prefs set last_day = u.local_day where user_id = u.id;
    mail := digest_email(u.id, now() - interval '24 hours');
    if mail is null then continue; end if;
    batch := batch || jsonb_build_object(
      'from', 'scribl <hello@scribl.ca>', 'to', jsonb_build_array(u.email),
      'subject', mail ->> 'subject', 'html', mail ->> 'html', 'text', mail ->> 'text',
      'headers', jsonb_build_object('List-Unsubscribe', '<' || (mail ->> 'unsubscribe') || '>'));
    sent := sent + 1;
    if jsonb_array_length(batch) = 100 then
      execute $q$ select net.http_post(url := 'https://api.resend.com/emails/batch', body := $1,
        headers := jsonb_build_object('Authorization', 'Bearer ' || $2, 'Content-Type', 'application/json')) $q$ using batch, api_key;
      batch := '[]'::jsonb;
    end if;
  end loop;
  if jsonb_array_length(batch) > 0 then
    execute $q$ select net.http_post(url := 'https://api.resend.com/emails/batch', body := $1,
      headers := jsonb_build_object('Authorization', 'Bearer ' || $2, 'Content-Type', 'application/json')) $q$ using batch, api_key;
  end if;
  return sent;
end
$$;
revoke execute on function public.send_due_digests(int) from public, anon, authenticated;
