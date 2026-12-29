begin;
alter table public.training_preferences add column hunter_art text check(hunter_art in ('male','female'));
create function public.set_hunter_art(art text) returns void language plpgsql security definer
set search_path=public,pg_temp as $$
begin
  if art is null or art not in ('male','female') then raise exception 'Unknown hunter artwork'; end if;
  insert into training_preferences(user_id,hunter_art) values(auth.uid(),art)
    on conflict(user_id) do update set hunter_art=excluded.hunter_art;
end $$;
revoke execute on function public.set_hunter_art(text) from public,anon;
grant execute on function public.set_hunter_art(text) to authenticated;
commit;
