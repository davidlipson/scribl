// Runs the migration and seed in an in-process Postgres (PGlite) with a
// stand-in for Supabase's auth schema, then exercises the rules.
// It checks the SQL, the constraints and the main row level security rules.
// It does not check real sign-in: test that against a Supabase project.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const db = new PGlite()

await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz, confirmation_token text, recovery_token text,
    email_change text, email_change_token_new text);
  create table auth.identities (
    id uuid primary key, user_id uuid references auth.users(id), provider_id text, identity_data jsonb,
    provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
`)
await db.exec(read('../supabase/migrations/0001_init.sql'))
await db.exec(read('../supabase/seed.sql'))

let failed = 0
const ok = (name, pass, extra = '') => { if (!pass) failed++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`) }
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const fails = async (sql, params) => { try { await db.query(sql, params); return false } catch { return true } }

const counts = await one(`select (select count(*) from profiles)::int users, (select count(*) from posts)::int posts,
  (select min(word_count(body)) from posts)::int minw, (select max(word_count(body)) from posts)::int maxw`)
ok('seed loaded', counts.users === 7 && counts.posts > 15, JSON.stringify(counts))

const noor = '00000000-0000-4000-8000-000000000001'
await db.exec(`set request.jwt.claim.sub = '${noor}'`)

const status = (await one('select today_status() s')).s
ok('today: not posted yet', status.has_posted === false)

const words = (n) => Array.from({ length: n }, (_, i) => 'word' + i).join(' ')
ok('99 words rejected', await fails('insert into posts (author_id, body) values ($1, $2)', [noor, words(99)]))
ok('501 words rejected', await fails('insert into posts (author_id, body) values ($1, $2)', [noor, words(501)]))
await db.query(`insert into drafts (author_id, body) values ($1, 'half a thought') on conflict (author_id) do update set body = excluded.body`, [noor])
ok('draft saved', (await one('select count(*)::int n from drafts where author_id = $1', [noor])).n === 1)
await db.query(`insert into posts (author_id, body, day) values ($1, $2, '2020-01-01')`, [noor, words(120)])
ok('publishing clears the draft', (await one('select count(*)::int n from drafts where author_id = $1', [noor])).n === 0)
const mine = await one('select day = up2_today() as today from posts where author_id = $1 order by created_at desc limit 1', [noor])
ok('post is forced onto today', mine.today)
ok('second post the same day rejected', await fails('insert into posts (author_id, body) values ($1, $2)', [noor, words(120)]))

const prof = await one(`select follower_count, following_count, post_count from profile_stats where username = 'noor'`)
ok('profile stats', prof.following_count === 5 && prof.post_count === 5, JSON.stringify(prof))

await db.query(`update profiles set color_mode = 'vibrant' where id = $1`, [noor])
ok('colour mode saved on the profile', (await one(`select color_mode from profile_stats where username = 'noor'`)).color_mode === 'vibrant')
ok('unknown colour mode rejected', await fails(`update profiles set color_mode = 'neon' where id = $1`, [noor]))

// Row level security, as the signed-in role. Noor does not follow Jude.
const jude = '00000000-0000-4000-8000-000000000007'
await db.exec(`grant usage on schema public, auth to authenticated;
  grant all on all tables in schema public to authenticated;
  set role authenticated`)
const seen = await one(`select count(*)::int n, count(*) filter (where username = 'jude')::int jude from feed_posts`)
ok('feed shows only you and people you follow', seen.n === counts.posts + 1 - 2 && seen.jude === 0, JSON.stringify(seen))
const judePost = '10000000-0000-4000-8000-000000000006'
ok('cannot read comments or hearts on an unfollowed post', (await one(`select (select count(*) from comments where post_id = $1)::int + (select count(*) from hearts where post_id = $1)::int n`, [judePost])).n === 0)
ok('cannot heart an unfollowed post', await fails('insert into hearts (post_id, user_id) values ($1, $2)', [judePost, noor]))
await db.query(`insert into drafts (author_id, body) values ($1, 'private')`, [noor])
await db.exec(`set request.jwt.claim.sub = '${jude}'`)
ok('cannot read someone else\'s draft', (await one('select count(*)::int n from drafts')).n === 0)
await db.exec(`set request.jwt.claim.sub = '${noor}'`)
await db.query('delete from drafts where author_id = $1', [noor])
ok('cannot follow as someone else', await fails('insert into follows (follower_id, following_id) values ($1, $2)', [jude, noor]))
await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [noor, jude])
ok('following unlocks their posts', (await one(`select count(*)::int n from feed_posts where username = 'jude'`)).n === 2)
await db.exec('reset role')

await db.query(`insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'Noor@gmail.com', '{"full_name":"Other Noor"}')`)
ok('new signup gets a unique username', (await one(`select count(*)::int n from profiles where username = 'noor1'`)).n === 1)

console.log(failed ? `\n${failed} check(s) failed` : '\nAll database checks passed')
process.exit(failed ? 1 : 0)
