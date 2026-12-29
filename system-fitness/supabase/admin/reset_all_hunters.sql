-- SYSFIT 1.0.22 | Manual operation only. Never add this to migrations or startup.
-- Back up the project and pause gameplay. Run this entire file once to PREVIEW.
-- To proceed, replace only 'PREVIEW' in the INSERT below with the exact returned
-- confirmation text. Run the whole file again. The reset commits as one transaction.
-- This erases all hunters' game history and rewards. It keeps Auth, profile details,
-- social history, membership, moderation, subscriptions, cosmetics and health imports.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public, pg_temp;
create temporary table sysfit_reset_request (
  confirmation text not null, result text, accounts bigint, level_13_rank_c bigint,
  training_runs bigint, arena_attempts bigint, duels bigint, clan_memberships bigint,
  follows bigint, posts bigint, messages bigint, gold bigint,
  next_confirmation text, verified_fresh bigint, championship_attempts bigint, backup_schema text
) on commit drop;
insert into pg_temp.sysfit_reset_request(confirmation) values ('PREVIEW');

do $reset$
declare
  request text;
  expected text;
  relation_name text;
  protected_counts bigint[];
  cleared text[] := array[
    'rival_queue','duel_credits','arena_duels','retired_season_scores','retired_team_weeks','season_scores',
    'trophy_display','hunter_milestones','forge_victories','forge_inventory','recall_state','movement_checks',
    'stage_traces','arena_runs','training_plans','training_credit','training_cycles','recovery_entries',
    'weight_logs','session_feedback','session_blocks','session_runs','mission_progress','achievement_unlocks',
    'focus_memory','skill_equips','clan_training_days','war_training_days','wallet_events'
  ];
  remaining boolean;
  report pg_temp.sysfit_reset_request%rowtype;
begin
  if to_regclass('public.duel_credits') is null or to_regprocedure('public.clan_training_total(text)') is null then
    raise exception 'Install the SYSFIT 1.0.6 integrity migration before resetting hunters.';
  end if;
  foreach relation_name in array array['dungeon_state','hunter_assessments','training_days_69',
    'pvp_seats','pvp_rooms',
    'championship_activity','championship_attempts','championship_entries'] loop
    if to_regclass('public.'||relation_name) is not null then cleared:=array_append(cleared,relation_name); end if;
  end loop;
  select confirmation into strict request from pg_temp.sysfit_reset_request;
  if request <> 'PREVIEW' then
    -- Hold the roster and gameplay writes stable through verification.
    lock table public.profiles, public.progression_state, public.clans, public.clan_members,
      public.training_plans, public.session_runs, public.arena_duels, public.arena_runs,
      public.movement_checks, public.hunter_milestones, public.recall_state, public.rival_queue,
      public.forge_inventory, public.skill_equips, public.training_preferences,
      public.social_follows, public.feed_posts, public.chat_messages,
      public.premium_item_ownership, public.premium_subscriptions
      in share row exclusive mode;
  end if;
  if exists(select from auth.users u full join public.profiles p on u.id=p.id
            full join public.progression_state s on s.user_id=p.id
            where u.id is null or p.id is null or s.user_id is null) then
    raise exception 'Auth, profiles and progression do not match. Nothing reset.';
  end if;
  protected_counts:=array[(select count(*) from public.premium_item_ownership),(select count(*) from public.premium_subscriptions)];
  if to_regclass('public.championship_attempts') is not null then
    select count(*) into report.championship_attempts from public.championship_attempts;
  end if;
  select count(*), count(*) filter(where level=13 and rank='C'), coalesce(sum(coins),0),
    'RESET ALL '||count(*)||' HUNTERS '||
    left(md5(string_agg(user_id::text||':'||extract(epoch from updated_at)::text||':'||level||':'||rank||':'||xp,',' order by user_id)
      ||':'||coalesce(report.championship_attempts,-1)::text),16)
    into report.accounts,report.level_13_rank_c,report.gold,expected from public.progression_state;
  if report.accounts=0 then raise exception 'No SYSFIT accounts in this project.'; end if;
  select count(*) into report.training_runs from public.session_runs;
  select count(*) into report.arena_attempts from public.arena_runs;
  select count(*) into report.duels from public.arena_duels;
  select count(*) into report.clan_memberships from public.clan_members;
  select count(*) into report.follows from public.social_follows;
  select count(*) into report.posts from public.feed_posts;
  select count(*) into report.messages from public.chat_messages;

  if request = 'PREVIEW' then
    report.result := 'Preview only. No game data changed.';
    report.next_confirmation := expected;
  elsif request is distinct from expected then
    raise exception 'Incorrect confirmation or changed roster/progression. Preview again. Nothing reset.';
  else
    -- Keep an admin-only recovery snapshot on this database. No auth secrets or social content.
    report.backup_schema:='sysfit_reset_'||to_char(clock_timestamp() at time zone 'UTC','YYYYMMDD_HH24MISS_US');
    execute format('create schema %I',report.backup_schema);
    execute format('revoke all on schema %I from public,anon,authenticated',report.backup_schema);
    foreach relation_name in array cleared||array['clan_wars','clan_members','clans','progression_state',
      'fatigue_state','adaptation_profile','training_preferences'] loop
      execute format('lock table public.%I in share row exclusive mode',relation_name);
      execute format('create table %I.%I as table public.%I',report.backup_schema,relation_name,relation_name);
    end loop;
    execute format('create table %I.sharing as select id,share_game_stats from public.profiles',report.backup_schema);
    lock table public.notifications in share row exclusive mode;
    execute format('create table %I.notifications as select * from public.notifications where type in
      (''mission'',''fatigue'',''streak'',''achievement'',''skill'',''rank'',''badge'')',report.backup_schema);
    execute format('revoke all on all tables in schema %I from public,anon,authenticated',report.backup_schema);

    if to_regclass('public.championship_activity') is not null then delete from public.championship_activity where true; end if;
    if to_regclass('public.championship_attempts') is not null then delete from public.championship_attempts where true; end if;
    if to_regclass('public.championship_entries') is not null then delete from public.championship_entries where true; end if;
    -- Retiring the entire competition also clears the anonymous aggregates from 1.0.6.
    delete from public.rival_queue where true;
    delete from public.duel_credits where true;
    delete from public.arena_duels where true;
    delete from public.retired_season_scores where true;
    delete from public.retired_team_weeks where true;
    delete from public.season_scores where true;
    delete from public.trophy_display where true;
    delete from public.hunter_milestones where true;
    delete from public.forge_victories where true;
    delete from public.forge_inventory where true;
    delete from public.recall_state where true;
    if to_regclass('public.pvp_rooms') is not null then delete from public.pvp_rooms where true; end if;
    if to_regclass('public.dungeon_state') is not null then
      delete from public.dungeon_state where true;
    end if;
    delete from public.movement_checks where true;
    delete from public.stage_traces where true;
    delete from public.arena_runs where true;
    -- Keep anti-replay fingerprints, which have no reward or score value.

    delete from public.training_plans where true;
    delete from public.training_credit where true;
    delete from public.training_cycles where true;
    delete from public.recovery_entries where true;
    delete from public.weight_logs where true;
    delete from public.session_feedback where true;
    delete from public.session_blocks where true;
    if to_regclass('public.hunter_assessments') is not null then delete from public.hunter_assessments where true; end if;
    if to_regclass('public.training_days_69') is not null then delete from public.training_days_69 where true; end if;
    delete from public.session_runs where true;
    delete from public.mission_progress where true;
    delete from public.achievement_unlocks where true;
    delete from public.focus_memory where true;
    delete from public.notifications where type in ('mission','fatigue','streak','achievement','skill','rank','badge');
    -- Removing Stealth must not make a previously hidden profile public.
    update public.profiles set share_game_stats=false where id in
      (select user_id from public.skill_equips where skill_id='stealth');
    update public.training_preferences set show_results=false,showcase=false where user_id in
      (select user_id from public.skill_equips where skill_id='stealth');
    delete from public.skill_equips where true;

    delete from public.clan_training_days where true;
    delete from public.war_training_days where true;
    delete from public.clan_wars where ends_at<=now();
    update public.clan_wars set home_score=0,away_score=0 where ends_at>now();
    update public.clan_members set sessions=0,contribution_week=null,hunter_rank='E' where user_id is not null;
    update public.clans set week_rank=0,weekly_goal_current=0,hall_style=0,
      leader_rank=case when leader_user_id is null then leader_rank else 'E' end,
      clan_rank_tier='Patrol', clan_rank_xp=0, clan_rank_xp_to_next=500,
      clan_rank_perks=jsonb_build_array('Clan chat room','Weekly clan goal tracker') where true;

    -- New player defaults without deleting any profile or firing the retirement trigger.
    -- The streak guard applies on updates of total_sessions_completed. Reset it separately.
    update public.progression_state set total_sessions_completed=0 where total_sessions_completed<>0;
    update public.progression_state set
      level=1,rank='E',xp=0,coins=0,hunter_tokens=0,iron_fragments=0,
      strength=default,speed=default,stamina=default,discipline=default,
      streak_days=0,last_session_date=null,high_sqs_session_count=0,just_right_streak=0,
      night_session_count=0,recent_session_sqs=default,sessions_by_type=default,
      stat_history=default,sqs_history=default,claimed_reward_ids=default,
      unlocked_title_modifiers=default,equipped_title_modifier=null,
      has_interacted_with_clan=false,has_seen_focus_unlock_notification=false,
      last_calibration_date=null,pending_calibration=false,
      recent_heart_rate=null,session_locations=default where true;
    -- Includes the wallet entry emitted by the balance reset itself.
    delete from public.wallet_events where true;
    update public.fatigue_state set fatigue_value=default,fatigue_state=default,recovery_speed=default,
      last_session_at=null,last_sleep_hours=null,last_sleep_quality=null where true;
    update public.adaptation_profile set recent_too_easy_count=default,recent_too_hard_count=default,
      recent_just_right_count=default,recent_completion_ratios=default,
      last_prescribed_workout_types=default,next_session_tuning=default where true;
    insert into public.fatigue_state(user_id) select id from public.profiles on conflict do nothing;
    insert into public.adaptation_profile(user_id) select id from public.profiles on conflict do nothing;

    foreach relation_name in array cleared loop
      execute format('select exists(select from public.%I)',relation_name) into remaining;
      if remaining then raise exception 'Reset incomplete for %. Rolling back.',relation_name; end if;
    end loop;
    select count(*) into report.verified_fresh from public.progression_state
      where rank='E' and level=1 and xp=0 and streak_days=0 and total_sessions_completed=0
        and coins=0 and hunter_tokens=0 and iron_fragments=0 and last_session_date is null;
    if report.verified_fresh<>report.accounts or (select count(*) from public.profiles)<>report.accounts
       or (select count(*) from auth.users)<>report.accounts
       or (select count(*) from public.clan_members)<>report.clan_memberships
       or (select count(*) from public.social_follows)<>report.follows
       or (select count(*) from public.feed_posts)<>report.posts
       or (select count(*) from public.chat_messages)<>report.messages
       or protected_counts<>array[(select count(*) from public.premium_item_ownership),(select count(*) from public.premium_subscriptions)]
       or exists(select from public.clan_members where user_id is not null and (hunter_rank<>'E' or sessions<>0)) then
      raise exception 'Post-reset verification failed. Rolling back all changes.';
    end if;
    report.result := 'Reset verified. Sign out and back in to refresh devices.';
  end if;
  delete from pg_temp.sysfit_reset_request where true;
  report.confirmation:=request;
  insert into pg_temp.sysfit_reset_request select report.*;
end $reset$;

select result,accounts,verified_fresh,next_confirmation,backup_schema,level_13_rank_c as previous_level_13_rank_c,
       training_runs as previous_workouts,arena_attempts as previous_arena_attempts,
       duels as previous_duels,gold as previous_gold,clan_memberships,follows,posts,messages,
       championship_attempts as previous_championship_attempts
from pg_temp.sysfit_reset_request;
commit;
