// Regenerate with node supabase/local/phase21-upgrade.mjs from system-fitness.
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export async function buildUpgrade() {
  const check = (await readFile(new URL('../check_rollout.sql', import.meta.url), 'utf8')).replaceAll('\r\n','\n')
  const archive = await readFile(new URL('./archive-empty-clan-wars.sql', import.meta.url), 'utf8')
  const markers = check.slice(check.indexOf('with markers('), check.indexOf('\nselect\n'))
  const files = [...markers.matchAll(/'(\d{8}_phase\w+\.sql)'/g)].map(m => m[1]).slice(1)
  if (files.length !== 23 || !files[0].includes('phase22_') || !files.at(-1).includes('phase49_'))
    throw new Error('Review the phase 21 to 49 migration list')
  const scripts = []
  for (const file of files) {
    const sql = (await readFile(new URL('../migrations/'+file, import.meta.url), 'utf8')).replaceAll('\r\n','\n')
    if (sql.match(/^(?:begin|commit|rollback);[ \t]*$/gmi)?.join() !== 'begin;,commit;')
      throw new Error('Unexpected transaction boundaries in '+file)
    scripts.push('-- '+file+'\n'+sql.replace(/^(?:begin|commit);$/gm,'').trim())
  }
  const body = scripts.join('\n\n')
  const relations = [...body.matchAll(/^create (?:table|view) public\.(\w+)/gmi)].map(m=>m[1])
  return `-- SYSFIT 1.0.3 | Phase 21 to 49 | One-time upgrade
-- Back up first and test on a staging copy. Run the entire file in one SQL Editor query.
-- Use this instead of the individual phase 22-49 migrations or the phase 43 upgrade.
-- Revision 2 archives the recognized EMPTY legacy clan war tables and two retired RPCs.
-- On a conflict, stop and inspect the named objects. Keep all existing player data.
begin;
set local lock_timeout = '5s';

do $preflight$
declare
  baseline boolean;
  detected_later text;
  conflicts text;
  missing text;
begin
  ${markers}
  select bool_or(detected) filter (where first_phase=21),
         string_agg(filename, ', ' order by first_phase) filter (where first_phase>21 and detected)
    into baseline,detected_later from markers;
  if baseline is not true then raise exception 'SYSFIT phase 21 clan RPC is missing. Check your starting schema.'; end if;
  if detected_later is not null then
    raise exception 'SYSFIT upgrade stopped. Later migration markers already present: %',detected_later;
  end if;
  select string_agg(name, ', ' order by name) into missing
    from unnest(array['profiles','progression_state','session_runs','session_blocks','session_feedback',
      'mission_progress','equipment_ownership','equipment_loadouts','skill_equips','adaptation_profile',
      'trust_badge_state','movement_restrictions','clans','clan_members','chat_messages','feed_posts',
      'feed_comments','premium_subscriptions','premium_item_ownership']) name
    where to_regclass('public.'||name) is null;
  if missing is not null then raise exception 'SYSFIT missing prerequisite tables: %',missing; end if;
  select string_agg(name, ', ' order by name) into conflicts from (
    select name from unnest(array['${relations.filter(r=>r!=='clan_wars').join("','")}']) name
      where to_regclass('public.'||name) is not null
    union all
    select table_name||'.'||column_name from information_schema.columns where table_schema='public'
      and (table_name,column_name) in (('session_runs','client_run_id'),('session_runs','receipt'),
        ('mission_progress','session_units'),('profiles','share_game_stats'),('clan_members','contribution_week'),
        ('progression_state','hunter_tokens'),('progression_state','iron_fragments'))
  ) overlaps_found;
  if conflicts is not null then raise exception 'SYSFIT existing objects require review before upgrade: %',conflicts; end if;
end $preflight$;

${archive.trim()}

${body}

do $verify$
declare missing text;
begin
  ${markers}
  select string_agg(filename, ', ' order by first_phase) into missing from markers where detected is not true;
  if missing is not null then raise exception 'SYSFIT incomplete upgrade, rolling back: %',missing; end if;
end $verify$;
notify pgrst, 'reload schema';
commit;
select 'SYSFIT phase 49 verified' as result, 23 as migration_files, 0 as phases_unconfirmed;
`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await writeFile(new URL('../SYSFIT-1.0.3-from-phase21.sql', import.meta.url), await buildUpgrade())
