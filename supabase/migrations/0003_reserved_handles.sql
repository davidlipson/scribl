-- Nobody can take a handle that contains "scribl" (scribl, scriblteam,
-- officialscribl...), so no account can pass itself off as the site.
-- The rule applies to people using the app. The project owner can still give
-- an official account such a handle from the SQL editor.

create or replace function public.profiles_reserved_handle() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and new.username like '%scribl%'
     and (tg_op = 'INSERT' or new.username is distinct from old.username) then
    raise exception 'That handle is reserved.' using errcode = 'SCRBL';
  end if;
  return new;
end
$$;
revoke execute on function public.profiles_reserved_handle() from public, anon, authenticated;

create trigger profiles_reserved_handle
  before insert or update of username on public.profiles
  for each row execute function public.profiles_reserved_handle();

-- A new account's first handle comes from its email address: leave the word out
-- there too (scribl.fan@example.com starts as "fan", not "scriblfan").
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text;
  candidate text;
  n int := 0;
begin
  base := lower(regexp_replace(split_part(coalesce(new.email, 'writer'), '@', 1), '[^a-zA-Z0-9]', '', 'g'));
  base := replace(base, 'scribl', '');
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
