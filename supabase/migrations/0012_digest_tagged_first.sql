-- The daily email no longer has a section for tags. Instead, posts you were
-- tagged in lead the post cards (still three at most), each marked with who
-- tagged you. A post you were tagged in is shown even if it is an older one.

create or replace function public.digest_for(uid uuid, since timestamptz, until timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'likes', (select count(*) from hearts h join posts p on p.id = h.post_id
        where p.author_id = uid and h.user_id <> uid and h.created_at >= since and h.created_at < until),
    'likers', coalesce((select jsonb_agg(name order by at desc) from (
        select pr.display_name as name, max(h.created_at) as at
        from hearts h join posts p on p.id = h.post_id join profiles pr on pr.id = h.user_id
        where p.author_id = uid and h.user_id <> uid and h.created_at >= since and h.created_at < until
        group by pr.id, pr.display_name) x), '[]'::jsonb),
    'comment_count', (select count(*) from comments c join posts p on p.id = c.post_id
        where p.author_id = uid and c.author_id <> uid and c.created_at >= since and c.created_at < until),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'body', body, 'post_id', post_id) order by at desc) from (
        select pr.display_name as name, post_excerpt(c.body, 140) as body, c.post_id, c.created_at as at
        from comments c join posts p on p.id = c.post_id join profiles pr on pr.id = c.author_id
        where p.author_id = uid and c.author_id <> uid and c.created_at >= since and c.created_at < until
        order by c.created_at desc limit 2) x), '[]'::jsonb),
    'post_count', (select count(*) from posts p join follows f on f.following_id = p.author_id
        where f.follower_id = uid and f.status = 'accepted' and p.created_at >= since and p.created_at < until),
    -- The post cards: new posts from people you follow, and any post you were
    -- tagged in during the window (in the post itself or in a comment under it).
    -- Posts you were tagged in come first, then the newest. Three are shown.
    'feed_count', (select count(*) from posts p
        where (p.created_at >= since and p.created_at < until and exists (select 1 from follows f
            where f.follower_id = uid and f.following_id = p.author_id and f.status = 'accepted'))
          or exists (select 1 from notifications n where n.recipient_id = uid and n.kind = 'mention' and n.post_id = p.id
            and n.created_at >= since and n.created_at < until)),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'username', username, 'excerpt', excerpt, 'id', id, 'tagger', tagger, 'own', own)
        order by (tagger is not null) desc, at desc) from (
        select pr.display_name as name, pr.username, post_excerpt(p.body) as excerpt, p.id, p.created_at as at,
          ac.display_name as tagger, (t.actor_id = p.author_id) as own
        from posts p
        join profiles pr on pr.id = p.author_id
        left join lateral (select n.actor_id from notifications n
          where n.recipient_id = uid and n.kind = 'mention' and n.post_id = p.id and n.created_at >= since and n.created_at < until
          order by n.created_at desc limit 1) t on true
        left join profiles ac on ac.id = t.actor_id
        where (p.created_at >= since and p.created_at < until and exists (select 1 from follows f
            where f.follower_id = uid and f.following_id = p.author_id and f.status = 'accepted'))
          or t.actor_id is not null
        order by (t.actor_id is not null) desc, p.created_at desc limit 3) x), '[]'::jsonb),
    'tag_count', (select count(*) from notifications n
        where n.recipient_id = uid and n.kind = 'mention' and n.created_at >= since and n.created_at < until)
  )
$$;
revoke execute on function public.digest_for(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- The email itself: { subject, html, text }, or null when there is nothing to say.
create or replace function public.digest_email(uid uuid, since timestamptz, until timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  d jsonb := digest_for(uid, since, until);
  likes int := (d ->> 'likes')::int;
  ncomments int := (d ->> 'comment_count')::int;
  nposts int := (d ->> 'post_count')::int;
  ntags int := (d ->> 'tag_count')::int;
  nfeed int := (d ->> 'feed_count')::int;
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
  if likes + ncomments + nposts + ntags = 0 or tok is null then return null; end if;
  unsub := site || '/#unsubscribe-' || tok;

  if likes > 0 then parts := parts || (likes || case when likes = 1 then ' like' else ' likes' end); end if;
  if ncomments > 0 then parts := parts || (ncomments || case when ncomments = 1 then ' comment' else ' comments' end); end if;
  if ntags > 0 then parts := parts || (ntags || case when ntags = 1 then ' tag' else ' tags' end); end if;
  if nposts > 0 then parts := parts || (nposts || case when nposts = 1 then ' new post' else ' new posts' end); end if;
  subject := 'Yesterday on scribl: ' || array_to_string(parts, ', ');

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
    if ncomments > 2 then
      html := html || '<p style="margin:0 0 10px;' || muted || '">and ' || (ncomments - 2) || case when ncomments - 2 = 1 then ' more comment</p>' else ' more comments</p>' end;
    end if;
    txt := txt || E'\n';
  end if;

  if nfeed > 0 then
    html := html || '<h2 style="' || h2 || '">New from people you follow</h2>';
    txt := txt || E'NEW FROM PEOPLE YOU FOLLOW\n';
    for r in select * from jsonb_array_elements(d -> 'posts') loop
      html := html || '<div style="margin:0 0 12px;padding:16px 18px;border:1px solid #e5e7eb;border-radius:16px;">'
        || '<div style="font-weight:600;margin-bottom:6px;">' || html_escape(r ->> 'name') || '</div>'
        || case when r ->> 'tagger' is null then ''
             else '<div style="margin:-2px 0 8px;font-size:13px;font-weight:600;color:#111827;">'
               || case when (r ->> 'own')::boolean then 'Tagged you in this post' else html_escape(r ->> 'tagger') || ' tagged you here' end || '</div>' end
        || '<div style="color:#374151;margin-bottom:8px;">' || html_escape(r ->> 'excerpt') || '</div>'
        || '<a href="' || site || '/#post-' || (r ->> 'username') || '-' || (r ->> 'id') || '" style="color:#111827;font-weight:500;">Read the post</a></div>';
      txt := txt || case when r ->> 'tagger' is null then '' when (r ->> 'own')::boolean then E'Tagged you in this post\n' else (r ->> 'tagger') || E' tagged you here\n' end
        || (r ->> 'name') || ': ' || (r ->> 'excerpt') || E'\n' || site || '/#post-' || (r ->> 'username') || '-' || (r ->> 'id') || E'\n\n';
    end loop;
    if nfeed > 3 then
      html := html || '<p style="margin:0 0 10px;' || muted || '">and ' || (nfeed - 3) || ' more on <a href="' || site || '" style="color:#111827;">scribl</a></p>';
    end if;
  end if;

  html := '<!doctype html><html><body style="margin:0;padding:0;background:#ffffff;">'
    || '<div style="max-width:520px;margin:0 auto;padding:32px 22px 40px;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#111827;">'
    || '<a href="' || site || '" style="font-size:26px;font-weight:700;letter-spacing:-0.04em;color:#111827;text-decoration:none;">scribl</a>'
    || '<p style="margin:6px 0 0;' || muted || '">Yesterday, in short.</p>'
    || html
    || '<p style="margin:26px 0 0;"><a href="' || site || '" style="display:inline-block;padding:11px 20px;border-radius:999px;background:#111827;color:#ffffff;text-decoration:none;font-weight:500;">Open scribl</a></p>'
    || '<p style="margin:34px 0 0;font-size:13px;' || muted || '">You get this in the morning, only when something happened the day before. '
    || '<a href="' || unsub || '" style="' || muted || '">Unsubscribe</a>, or switch it off in your profile.</p>'
    || '</div></body></html>';
  txt := E'scribl: yesterday, in short.\n\n' || txt || 'Open scribl: ' || site || E'\n\nUnsubscribe from this daily email: ' || unsub || E'\n';

  return jsonb_build_object('subject', subject, 'html', html, 'text', txt, 'unsubscribe', unsub);
end
$$;
revoke execute on function public.digest_email(uuid, timestamptz, timestamptz) from public, anon, authenticated;

