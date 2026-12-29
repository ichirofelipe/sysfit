-- The earlier clan extension uses clan_a/clan_b and accepts client contributions.
-- Keep its empty objects together, outside the API. The original SQL bodies are
-- for reference only, since they explicitly name the old public tables.
do $legacy_wars$
declare
  wars regclass := to_regclass('public.clan_wars');
  contributions regclass := to_regclass('public.clan_war_contributions');
  opener regprocedure := to_regprocedure('public.initiate_clan_war(text,text,text)');
  scorer regprocedure := to_regprocedure('public.contribute_to_clan_war(uuid,numeric,numeric)');
begin
  if wars is null and contributions is null and opener is null and scorer is null then return; end if;
  if wars is null or contributions is null or opener is null or scorer is null
    or to_regnamespace('sysfit_legacy_wars') is not null
    or (select count(*) from pg_class where oid in (wars,contributions)
          and relkind='r' and not relispartition)<>2 then
    raise exception 'SYSFIT existing objects require review before upgrade: clan_wars (unrecognized legacy setup)';
  end if;

  -- Check both tables under lock, with no RLS-filtered empty result.
  lock table public.clan_wars, public.clan_war_contributions in access exclusive mode;
  if to_regclass('public.clan_wars') is distinct from wars
    or to_regclass('public.clan_war_contributions') is distinct from contributions
    or row_security_active(wars) or row_security_active(contributions) then
    raise exception 'SYSFIT cannot confirm all clan_wars rows are visible. No changes applied.';
  end if;
  if exists(select from public.clan_wars) or exists(select from public.clan_war_contributions) then
    raise exception 'SYSFIT found existing clan wars or contributions. Stop for a data migration.';
  end if;

  if (select jsonb_object_agg(attname,atttypid::regtype::text) from pg_attribute
      where attrelid=wars and attnum>0 and not attisdropped) is distinct from
    '{"id":"uuid","clan_a_id":"text","clan_b_id":"text","status":"text","war_type":"text",
      "duration_days":"integer","clan_a_score":"numeric","clan_b_score":"numeric","winner_clan_id":"text",
      "started_at":"timestamp with time zone","ends_at":"timestamp with time zone","created_at":"timestamp with time zone"}'::jsonb
    or (select jsonb_object_agg(attname,atttypid::regtype::text) from pg_attribute
      where attrelid=contributions and attnum>0 and not attisdropped) is distinct from
    '{"id":"uuid","war_id":"uuid","user_id":"uuid","clan_id":"text","contribution_value":"numeric",
      "session_count":"integer","updated_at":"timestamp with time zone"}'::jsonb
    or not exists(select from pg_constraint where contype='f' and conrelid=contributions and confrelid=wars
      and conkey=array[(select attnum from pg_attribute where attrelid=contributions and attname='war_id')])
    or exists(select from pg_constraint where contype='f' and confrelid in (wars,contributions)
      and conrelid not in (wars,contributions))
    or exists(select from pg_proc where pronamespace='public'::regnamespace and oid not in (opener,scorer)
      and (proname in ('initiate_clan_war','contribute_to_clan_war') or prosrc ~* '\mclan_war(s|_contributions)\M'))
    then raise exception 'SYSFIT clan_wars layout or dependencies differ. Review before upgrading.';
  end if;

  create schema sysfit_legacy_wars;
  revoke all on schema sysfit_legacy_wars from public,anon,authenticated;
  revoke all on public.clan_wars,public.clan_war_contributions from public,anon,authenticated;
  revoke execute on function public.initiate_clan_war(text,text,text),
    public.contribute_to_clan_war(uuid,numeric,numeric) from public,anon,authenticated;
  alter function public.initiate_clan_war(text,text,text) set schema sysfit_legacy_wars;
  alter function public.contribute_to_clan_war(uuid,numeric,numeric) set schema sysfit_legacy_wars;
  alter table public.clan_wars set schema sysfit_legacy_wars;
  alter table public.clan_war_contributions set schema sysfit_legacy_wars;
end $legacy_wars$;
