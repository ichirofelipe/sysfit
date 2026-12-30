begin;

-- Page by author before the limit. Public posts have a separate audience
-- from game stats. Caller permissions still apply to posts and discussions.
create index feed_author_order on public.feed_posts(user_id,created_at desc,id desc);

create or replace function public.feed_page(payload jsonb) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  with page as (
    select p.* from feed_posts p where
      (payload->>'id' is null or (p.created_at,p.id)<((payload->>'created_at')::timestamptz,(payload->>'id')::uuid))
      and case payload->>'filter'
        when 'following' then exists(select from social_follows where follower_user_id=auth.uid() and following_user_id=p.user_id)
        when 'author' then p.user_id=(payload->>'author_id')::uuid and not p.is_clan
        when 'mine' then p.user_id=auth.uid()
        when 'clan' then p.is_clan
        when 'public' then not p.is_clan and p.user_id<>auth.uid()
        when 'all' then true else false end
    order by p.created_at desc,p.id desc limit 13
  )
  select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object(
    'comments_count',(select count(*) from feed_comments where parent_post=p.id),
    'liked',exists(select from feed_reactions where post_id=p.id and user_id=auth.uid())
  ) order by p.created_at desc,p.id desc),'[]') from page p
$$;

revoke execute on function public.feed_page(jsonb) from public,anon;
grant execute on function public.feed_page(jsonb) to authenticated;

commit;
