-- Read-only SYSFIT 1.0.3 rollout check. Run as a single query in the Supabase SQL Editor.
-- Probes one distinctive schema marker per file. No player records are read.
-- Markers are evidence, not proof of complete migrations. Review any gaps before upgrading.
-- Phase 34 already defines finalize_session_v33, so phase 42 checks its updated body.
with markers(first_phase,last_phase,filename,detected) as (
  values
    (21,21,'20260511_phase21_clan_authority_rpc.sql', to_regprocedure('public.create_clan_with_cost(text,text,text,text)') is not null),
    (22,22,'20261221_phase22_gameplay.sql', to_regprocedure('public.complete_hunter_onboarding(jsonb)') is not null),
    (23,23,'20261222_phase23_social.sql', to_regclass('public.hunter_directory') is not null),
    (24,24,'20261223_phase24_arena.sql', to_regclass('public.arena_runs') is not null),
    (25,25,'20261224_phase25_rivals.sql', to_regclass('public.arena_duels') is not null),
    (26,26,'20261225_phase26_hunter_art.sql', to_regprocedure('public.set_hunter_art(text)') is not null),
    (27,27,'20261226_phase27_showcase.sql', to_regprocedure('public.set_showcase(boolean)') is not null),
    (28,28,'20261227_phase28_integrity.sql', to_regclass('public.community_reports') is not null),
    (29,29,'20261228_phase29_arena.sql', to_regprocedure('public.arena_journal()') is not null),
    (30,30,'20261229_phase30_training_history.sql', to_regprocedure('public.training_month(date)') is not null),
    (31,31,'20261230_phase31_recovery.sql', to_regclass('public.recovery_entries') is not null),
    (32,32,'20261231_phase32_gameplay.sql', to_regclass('public.training_plans') is not null),
    (33,33,'20270101_phase33_arena.sql', to_regclass('public.season_scores') is not null),
    (34,34,'20270102_phase34_gameplay.sql', to_regprocedure('public.raid_steps(integer[])') is not null),
    (35,35,'20270103_phase35_training.sql', to_regclass('public.clan_training_days') is not null),
    (36,36,'20270104_phase36_preparation.sql', to_regclass('public.movement_checks') is not null),
    (37,37,'20270105_phase37_training.sql', to_regclass('public.training_cycles') is not null),
    (38,39,'20270106_phase38_39_arena.sql', to_regclass('public.rival_queue') is not null),
    (40,41,'20270107_phase40_41_rewards.sql', to_regclass('public.trophy_display') is not null),
    (42,42,'20270108_phase42_training.sql', exists (select 1 from pg_proc where oid=to_regprocedure('public.finalize_session_v33(jsonb)') and prosrc like '%Invalid rest measurements%')),
    (43,43,'20270109_phase43_progression.sql', to_regprocedure('public.level_modifiers(integer)') is not null),
    (44,44,'20270110_phase44_economy.sql', to_regclass('public.wallet_events') is not null),
    (45,48,'20270111_phase45_48_forge.sql', to_regprocedure('public.forge_hub(jsonb)') is not null),
    (49,49,'20270112_phase49_rune_recall.sql', to_regprocedure('public.rune_recall(jsonb)') is not null)
)
select
  coalesce(sum(last_phase-first_phase+1) filter (where not detected) over (),0) as phases_unconfirmed,
  count(*) filter (where not detected) over () as files_unconfirmed,
  case when detected then 'Detected'
       when bool_or(detected) over (order by first_phase desc) then 'Gap - review before applying'
       else 'Not detected' end as status,
  filename
from markers order by first_phase;
