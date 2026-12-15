-- Tagging: writing @handle in a post or a comment tells that person.
-- The text itself is all that is stored; this only adds the notification.

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('follow', 'follow_request', 'request_accepted', 'heart', 'comment', 'mention'));

-- Tell everyone tagged in `body`, written by `actor` on post `post`.
-- Only people who can read the post are told (its author, and the author's
-- accepted followers), so a tag never reveals a post to someone who could
-- not open it. Nobody is told twice about the same post by the same person,
-- and at most ten people per piece of writing. `skip` is someone who is
-- already being told another way.
create or replace function public.notify_mentions(body text, actor uuid, post uuid, skip uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  author uuid := (select author_id from posts where id = post);
begin
  insert into notifications (recipient_id, actor_id, kind, post_id)
  select pr.id, actor, 'mention', post
  from (
    select distinct lower(m[2]) as handle
    from regexp_matches(body, '(^|[^A-Za-z0-9_@.])@([A-Za-z0-9]{2,20})(?![A-Za-z0-9])', 'g') m
    limit 10
  ) h
  join profiles pr on pr.username = h.handle
  where pr.id <> actor
    and pr.id is distinct from skip
    and (pr.id = author or exists (select 1 from follows f
      where f.follower_id = pr.id and f.following_id = author and f.status = 'accepted'))
    and not exists (select 1 from notifications n
      where n.recipient_id = pr.id and n.actor_id = actor and n.kind = 'mention' and n.post_id = post);
end
$$;

create or replace function public.notify_post_mentions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_mentions(new.body, new.author_id, new.id, null);
  return new;
end
$$;
create trigger posts_notify_mentions
  after insert on public.posts
  for each row execute function public.notify_post_mentions();

-- In a comment, the post's author already hears about the comment itself.
create or replace function public.notify_comment_mentions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_mentions(new.body, new.author_id, new.post_id, (select author_id from posts where id = new.post_id));
  return new;
end
$$;
create trigger comments_notify_mentions
  after insert on public.comments
  for each row execute function public.notify_comment_mentions();

revoke execute on function public.notify_mentions(text, uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.notify_post_mentions() from public, anon, authenticated;
revoke execute on function public.notify_comment_mentions() from public, anon, authenticated;
