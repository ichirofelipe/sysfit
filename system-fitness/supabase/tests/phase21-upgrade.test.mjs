// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { createLocalDatabase } from '../local/database.mjs'
import { buildUpgrade } from '../local/phase21-upgrade.mjs'

test('phase 21 bundle stops on conflicts, rolls back failures and upgrades an existing hunter once', async()=>{
  const sql=await buildUpgrade()
  const check=await readFile(new URL('../check_rollout.sql',import.meta.url),'utf8')
  const db=await createLocalDatabase({through:'20260511_phase21_clan_authority_rpc.sql'})
  const hunter='00000000-0000-4000-8000-000000000021'
  const first=async query=>(await db.query(query)).rows[0]
  const reject=async (script,match)=>{
    await expect(db.exec(script)).rejects.toThrow(match)
    await db.exec('rollback')
  }
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[hunter])
    await db.query("insert into auth.users(id,email) values($1,'prior@example.test')",[hunter])
    await db.exec(`
      update profiles set onboarding_completed_at=now(),name='Existing Hunter' where id=auth.uid();
      update progression_state set rank='C', level=8, coins=640 where user_id=auth.uid();
      insert into equipment_ownership(user_id,equipment_item_id) values(auth.uid(),'dumbbells');
      insert into feed_posts(user_id,hunter_name,rank_key,content) values(auth.uid(),'Existing Hunter','C','First workout');
      insert into session_runs(user_id,mission_id,mission_title,workout_type,tier,blocks_done,total_blocks)
        values(auth.uid(),'general-training','Original session','full-body','builder',3,3);
    `)
    expect(await first(check)).toMatchObject({phases_unconfirmed:28,files_unconfirmed:23})
    await db.exec('create table public.clan_wars(legacy_id int)')
    await reject(sql,/existing objects.*clan_wars/)
    await db.exec('drop table public.clan_wars')
    await reject(sql.replace('do $verify$',"select 1/0; do $verify$"),/division by zero/)
    expect(await first(check)).toMatchObject({phases_unconfirmed:28,files_unconfirmed:23})
    expect((await first('select coins from progression_state')).coins).toBe(640)
    const results=await db.exec(sql)
    expect(results.at(-1).rows[0].result).toBe('SYSFIT phase 49 verified')
    expect(await first(check)).toMatchObject({phases_unconfirmed:0,files_unconfirmed:0})
    await reject(sql,/Later migration markers/)
    expect(await first('select rank,level,coins from progression_state')).toEqual({rank:'C',level:8,coins:820})
    expect((await first('select name from profiles')).name).toBe('Existing Hunter')
    expect((await first('select mission_title from session_runs')).mission_title).toBe('Original session')
    expect((await first('select content from feed_posts')).content).toBe('First workout')
    expect((await first('select balance from wallet_events')).balance).toBe(820)
    await db.exec('set role authenticated')
    expect((await first("select forge_hub('{}') as f")).f.gold).toBe(820)
    expect((await first("select rune_recall(jsonb_build_object('owner',auth.uid())) as game")).game.earned).toBe(0)
  }finally{await db.close()}
},30000)

test('only the known empty legacy war schema is archived and the archive rolls back with the upgrade',async()=>{
  const sql=await buildUpgrade()
  const db=await createLocalDatabase({through:'20260511_phase21_clan_authority_rpc.sql'})
  const row=async query=>(await db.query(query)).rows[0]
  try{
    await db.exec(`
      create table public.clan_wars(
        id uuid primary key default gen_random_uuid(), clan_a_id text references clans(id),
        clan_b_id text references clans(id),status text,war_type text,duration_days integer,
        clan_a_score numeric,clan_b_score numeric,winner_clan_id text references clans(id),
        started_at timestamptz,ends_at timestamptz,created_at timestamptz
      );
      create table public.clan_war_contributions(
        id uuid primary key default gen_random_uuid(),war_id uuid references clan_wars(id) on delete cascade,
        user_id uuid,clan_id text,contribution_value numeric,session_count integer,updated_at timestamptz
      );
      alter table public.clan_wars enable row level security;
      create policy clan_wars_insert_leaders on public.clan_wars for insert to authenticated with check(true);
      create function public.initiate_clan_war(text,text,text) returns public.clan_wars
        language sql as $$select * from public.clan_wars limit 1$$;
      create function public.contribute_to_clan_war(uuid,numeric,numeric) returns void
        language sql as $$update public.clan_wars set clan_a_score=$2 where id=$1$$;
      create function public.promote_clan_rank(text) returns text language sql as $$select 'Clan war queue'$$;
      insert into public.clan_wars default values;
    `)
    const legacy=await row("select 'public.clan_wars'::regclass::oid as id")
    await expect(db.exec(sql)).rejects.toThrow(/existing clan wars or contributions/)
    await db.exec('rollback')
    expect((await row('select count(*) as n from public.clan_wars')).n).toBe(1)
    await db.exec('delete from public.clan_wars; insert into public.clan_war_contributions default values')
    await expect(db.exec(sql)).rejects.toThrow(/existing clan wars or contributions/)
    await db.exec('rollback; delete from public.clan_war_contributions; alter table public.clan_wars add column custom text')
    await expect(db.exec(sql)).rejects.toThrow(/layout or dependencies/)
    await db.exec('rollback; alter table public.clan_wars drop column custom')
    await expect(db.exec(sql.replace('do $verify$', 'select 1/0; do $verify$'))).rejects.toThrow(/division by zero/)
    await db.exec('rollback')
    expect(await row("select 'public.clan_wars'::regclass::oid as id")).toEqual(legacy)
    expect((await row("select to_regnamespace('sysfit_legacy_wars') as archive")).archive).toBeNull()
    await db.exec(sql)
    expect(await row("select 'sysfit_legacy_wars.clan_wars'::regclass::oid as id")).toEqual(legacy)
    expect((await row("select to_regprocedure('public.initiate_clan_war(text,text,text)') as rpc")).rpc).toBeNull()
    expect((await row("select has_schema_privilege('authenticated','sysfit_legacy_wars','usage') as access")).access).toBe(false)
    expect((await row("select has_function_privilege('authenticated','sysfit_legacy_wars.contribute_to_clan_war(uuid,numeric,numeric)','execute') as access")).access).toBe(false)
    expect((await row("select count(*) as n from pg_constraint where contype='f' and conrelid='public.war_training_days'::regclass and confrelid='public.clan_wars'::regclass")).n).toBe(1)
    await db.exec(`set request.jwt.claim.sub='00000000-0000-4000-8000-000000000021';
      set role authenticated; select home_id,away_id,home_score,away_score,starts_at,ends_at from public.clan_wars`)
    await expect(db.exec('update public.clan_wars set home_score=9')).rejects.toThrow(/permission denied/)
  }finally{await db.close()}
},30000)
