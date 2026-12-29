-- Casual memory game. Each sequence length pays once per Manila day.
begin;
create table public.recall_state(
  hunter uuid primary key references public.profiles(id) on delete cascade,
  played_on date not null, earned int not null default 0 check(earned between 0 and 30),
  best int not null default 0 check(best between 0 and 8),
  ticket uuid, pattern jsonb
);
alter table public.recall_state enable row level security;
revoke all on public.recall_state from public,anon,authenticated;

create function public.rune_recall(payload jsonb) returns jsonb language plpgsql security definer
set search_path=public,pg_temp as $$
declare
  player uuid:=auth.uid(); command text:=coalesce(payload->>'action','view');
  today date:=timezone('Asia/Manila',now())::date;
  game recall_state%rowtype; size int; success boolean; prize int:=0;
begin
  if player is null or payload->>'owner' is distinct from player::text then raise exception 'Account changed'; end if;
  perform 1 from progression_state where user_id=player for update;
  if not found then raise exception 'Finish onboarding to play'; end if;
  insert into recall_state(hunter,played_on) values(player,today) on conflict do nothing;
  select * into strict game from recall_state where hunter=player;
  if game.played_on<>today then
    game.played_on:=today; game.earned:=0; game.ticket:=null; game.pattern:=null;
  end if;
  if command='start' then
    size:=3;
  elsif command='check' then
    if game.ticket is null or game.ticket::text is distinct from payload->>'ticket'
      then raise exception 'Round expired. Refresh to play again.'; end if;
    size:=jsonb_array_length(game.pattern);
    success:=coalesce(game.pattern=payload->'answer',false);
    game.ticket:=null; game.pattern:=null;
    if success then
      game.best:=greatest(game.best,size);
      if game.earned<(size-2)*5 then
        prize:=5; game.earned:=game.earned+prize;
        perform set_config('sysfit.reason','Rune Recall',true);
        update progression_state set coins=coins+prize where user_id=player;
      end if;
      if size<8 then size:=size+1; else size:=null; end if;
    else size:=null;
    end if;
  elsif command<>'view' then raise exception 'Unknown game action';
  end if;
  if size is not null then
    game.ticket:=gen_random_uuid();
    select jsonb_agg(floor(random()*4)::int order by n) into game.pattern from generate_series(1,size) n;
  end if;
  update recall_state set played_on=today,earned=game.earned,best=game.best,ticket=game.ticket,pattern=game.pattern
    where hunter=player;
  return jsonb_build_object('earned',game.earned,'best',game.best,'ticket',game.ticket,
    'pattern',game.pattern,'success',success,'prize',prize);
end $$;
revoke execute on function public.rune_recall(jsonb) from public,anon;
grant execute on function public.rune_recall(jsonb) to authenticated;
commit;
