import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

export async function createLocalDatabase({beforeMigration, through, betaSignups=true} = {}) {
  const db = new PGlite({extensions:{pgcrypto}})
  // Stand in for Supabase's managed schemas. The migrations and RPCs run in PostgreSQL.
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.role() returns text language sql stable as $$ select 'authenticated'::text $$;
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('request.jwt.claim.sub')::uuid $$;
    grant usage on schema auth to authenticated;
    create schema storage;
    create table storage.objects(bucket_id text, name text);
    create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1, '/') $$;
    create publication supabase_realtime;
    alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
  `)
  const migrations = new URL('../migrations/', import.meta.url)
  const files = (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()
  if (through && !files.includes(through)) throw new Error('Unknown migration '+through)
  for (const file of files) {
    await beforeMigration?.(db,file)
    const sql = await readFile(new URL(file, migrations), 'utf8')
    try { await db.exec(sql) }
    catch (error) { throw new Error(file + ' ' + error.message + ' ' + error.position) }
    // Standard progression tests still exercise the post-beta signup path.
    if (!betaSignups && file==='20270218_phase96_beta_starters.sql') {
      await db.exec('alter table public.progression_state disable trigger sysfit_beta_signup')
    }
    if (file === through) break
  }
  return db
}
