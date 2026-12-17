// Runs the migration and seed in an in-process Postgres (PGlite) with a
// stand-in for Supabase's auth schema, then exercises the rules.
// It checks the SQL, the constraints, the triggers and the row level security rules.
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
    id uuid primary key, user_id uuid references auth.users(id) on delete cascade, provider_id text, identity_data jsonb,
    provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
`)
await db.exec(read('../supabase/migrations/0001_init.sql'))
await db.exec(read('../supabase/migrations/0002_harden.sql'))
await db.exec(read('../supabase/migrations/0003_reserved_handles.sql'))
await db.exec(read('../supabase/migrations/0005_digest.sql'))
await db.exec(read('../supabase/migrations/0007_digest_yesterday.sql'))
await db.exec(read('../supabase/migrations/0008_photos.sql'))
await db.exec(read('../supabase/migrations/0010_mentions.sql'))
await db.exec(read('../supabase/migrations/0011_digest_tags.sql'))
await db.exec(read('../supabase/migrations/0012_digest_tagged_first.sql'))
await db.exec(read('../supabase/migrations/0013_daily_photo.sql'))
await db.exec(read('../supabase/seed.sql'))

let failed = 0
const ok = (name, pass, extra = '') => { if (!pass) failed++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} ${extra}`) }
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const fails = async (sql, params) => { try { await db.query(sql, params); return false } catch { return true } }

const counts = await one(`select (select count(*) from profiles)::int users, (select count(*) from posts)::int posts,
  (select min(word_count(body)) from posts)::int minw, (select max(word_count(body)) from posts)::int maxw`)
ok('seed loaded', counts.users === 8 && counts.posts > 15, JSON.stringify(counts))
const seeded = await one(`select
  (select count(*) from follows where status = 'pending')::int pending,
  (select count(*) from posts p join profiles a on a.id = p.author_id where p.tz is distinct from a.timezone)::int wrong_tz,
  (select count(*) from profiles where onboarded_at is null)::int not_onboarded,
  (select count(*) from profiles where is_private)::int private,
  (select string_agg(distinct kind, ',' order by kind) from notifications) kinds`)
ok('seed: one pending request, two private accounts, everyone onboarded, posts carry the author\'s zone',
  seeded.pending === 1 && seeded.private === 2 && seeded.not_onboarded === 0 && seeded.wrong_tz === 0, JSON.stringify(seeded))
ok('seed: sample notifications', seeded.kinds === 'comment,follow,follow_request,heart', seeded.kinds)

const noor = '00000000-0000-4000-8000-000000000001'
await db.exec(`set request.jwt.claim.sub = '${noor}'`)

const status = (await one('select today_status() s')).s
ok('today: not posted yet', status.has_posted === false)
ok('today: carries the time zone and the streak so far', status.timezone === 'America/Toronto' && status.streak === 2, JSON.stringify(status))

const words = (n) => Array.from({ length: n }, (_, i) => 'word' + i).join(' ')
ok('99 words rejected', await fails('insert into posts (author_id, body) values ($1, $2)', [noor, words(99)]))
ok('501 words rejected', await fails('insert into posts (author_id, body) values ($1, $2)', [noor, words(501)]))
await db.query(`insert into drafts (author_id, body) values ($1, 'half a thought') on conflict (author_id) do update set body = excluded.body`, [noor])
ok('draft saved', (await one('select count(*)::int n from drafts where author_id = $1', [noor])).n === 1)
await db.query(`insert into posts (author_id, body, day) values ($1, $2, '2020-01-01')`, [noor, words(120)])
ok('publishing clears the draft', (await one('select count(*)::int n from drafts where author_id = $1', [noor])).n === 0)
const mine = await one('select day = scribl_today() as today from posts where author_id = $1 order by created_at desc limit 1', [noor])
ok('post is forced onto today', mine.today)
ok('second post the same day rejected', await fails('insert into posts (author_id, body) values ($1, $2)', [noor, words(120)]))
ok('posting today extends the streak', (await one('select today_status() s')).s.streak === 3)

const prof = await one(`select follower_count, following_count, post_count from profile_stats where username = 'noor'`)
ok('profile stats', prof.following_count === 5 && prof.post_count === 5, JSON.stringify(prof))

await db.query(`update profiles set color_mode = 'vibrant' where id = $1`, [noor])
ok('colour mode saved on the profile', (await one(`select color_mode from profile_stats where username = 'noor'`)).color_mode === 'vibrant')
ok('handles containing "scribl" are refused', await fails(`update profiles set username = 'scribl' where id = $1`, [noor])
  && await fails(`update profiles set username = 'thescriblteam' where id = $1`, [noor]))
await db.query(`update profiles set username = 'noor2' where id = $1`, [noor])
await db.query(`update profiles set username = 'noor', bio = bio where id = $1`, [noor])
ok('other handle changes still work', (await one('select username from profiles where id = $1', [noor])).username === 'noor')
ok('unknown colour mode rejected', await fails(`update profiles set color_mode = 'neon' where id = $1`, [noor]))

// Row level security, as the signed-in role. Noor does not follow Jude
// (private) or Omar (public).
const maya = '00000000-0000-4000-8000-000000000002'
const jude = '00000000-0000-4000-8000-000000000007'
const omar = '00000000-0000-4000-8000-000000000008'
let me = noor
const as = (uid) => db.exec(`set request.jwt.claim.sub = '${me = uid}'`)
// Seeds and the service role: no signed-in user, no row level security.
const admin = async (sql, params) => {
  await db.exec(`reset role; set request.jwt.claim.sub = ''`)
  try { return (await db.query(sql, params)).rows[0] } finally { await db.exec(`set role authenticated; set request.jwt.claim.sub = '${me}'`) }
}
const follow = (a, b) => one('select status from follows where follower_id = $1 and following_id = $2', [a, b])
const notes = async (recipient, actor, kind) =>
  (await admin('select count(*)::int n from notifications where recipient_id = $1 and actor_id = $2 and kind = $3', [recipient, actor, kind])).n
const signUp = async (name, tz = 'America/Toronto', isPrivate = false) => {
  const { id } = await admin(`insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), $1, '{}') returning id`, [`${name}@scribl.test`])
  await admin('update profiles set timezone = $2, is_private = $3 where id = $1', [id, tz, isPrivate])
  return id
}
await db.exec(`grant usage on schema public, auth to authenticated;
  grant all on all tables in schema public to authenticated;
  set role authenticated`)
const seen = await one(`select count(*)::int n, count(*) filter (where username = 'jude')::int jude from feed_posts`)
// Daily photo version: public accounts can be read by everyone; a private account you do not follow (Jude) cannot.
ok('feed shows everyone public, and nobody private you do not follow', seen.n > counts.posts + 1 - 3 && seen.jude === 0, JSON.stringify(seen))
const judePost = '10000000-0000-4000-8000-000000000006'
ok('cannot read comments or hearts on an unfollowed post', (await one(`select (select count(*) from comments where post_id = $1)::int + (select count(*) from hearts where post_id = $1)::int n`, [judePost])).n === 0)
ok('cannot heart an unfollowed post', await fails('insert into hearts (post_id, user_id) values ($1, $2)', [judePost, noor]))
await db.query(`insert into drafts (author_id, body) values ($1, 'private')`, [noor])
await db.exec(`set request.jwt.claim.sub = '${jude}'`)
ok('cannot read someone else\'s draft', (await one('select count(*)::int n from drafts')).n === 0)
await db.exec(`set request.jwt.claim.sub = '${noor}'`)
await db.query('delete from drafts where author_id = $1', [noor])
ok('cannot follow as someone else', await fails('insert into follows (follower_id, following_id) values ($1, $2)', [jude, noor]))

// Posts are never editable.
const edit = await db.query(`update posts set body = $2 where author_id = $1`, [noor, words(150)])
ok('posts cannot be updated', edit.affectedRows === 0
  && (await admin('select count(*)::int n from posts where author_id = $1 and body = $2', [noor, words(150)])).n === 0)

// Following a public account.
await as(noor)
await db.query(`insert into follows (follower_id, following_id, status) values ($1, $2, 'pending')`, [noor, omar])
ok('a public follow is accepted at once', (await follow(noor, omar)).status === 'accepted')
ok('and unlocks their posts', (await one(`select count(*)::int n from feed_posts where username = 'omar'`)).n === 1)
ok('notification: follow', await notes(omar, noor, 'follow') === 1)

// Asking to follow a private account.
await db.query(`insert into follows (follower_id, following_id, status) values ($1, $2, 'accepted')`, [noor, jude])
ok('a private follow is pending', (await follow(noor, jude)).status === 'pending')
const asked = await one(`select follow_state, followed_by_me, is_private, streak, follower_count from profile_stats where username = 'jude'`)
ok('profile shows the request, and it does not count as a follower yet',
  asked.follow_state === 'requested' && !asked.followed_by_me && asked.is_private && asked.follower_count === 2, JSON.stringify(asked))
ok('a pending follower cannot read posts', (await one(`select count(*)::int n from feed_posts where username = 'jude'`)).n === 0 && asked.streak === 0)
ok('a pending follower cannot heart or comment', await fails('insert into hearts (post_id, user_id) values ($1, $2)', [judePost, noor])
  && await fails(`insert into comments (post_id, author_id, body) values ($1, $2, 'hello')`, [judePost, noor]))
ok('notification: follow_request', await notes(jude, noor, 'follow_request') === 1)
await db.query(`update follows set status = 'accepted' where follower_id = $1 and following_id = $2`, [noor, jude])
ok('the person asking cannot approve their own request', (await follow(noor, jude)).status === 'pending')
await as(maya)
ok('a request is hidden from everyone else', (await follow(noor, jude)) === undefined)
await db.query(`update follows set status = 'accepted' where follower_id = $1 and following_id = $2`, [noor, jude])
await db.query('delete from follows where follower_id = $1 and following_id = $2', [noor, jude])
ok('a third person can neither approve nor delete it', (await admin('select status from follows where follower_id = $1 and following_id = $2', [noor, jude])).status === 'pending')
await as(jude)
ok('approving cannot swap in a different follower', await fails(`update follows set status = 'accepted', follower_id = $3 where follower_id = $1 and following_id = $2`, [noor, jude, omar]))
await db.query(`update follows set status = 'accepted' where follower_id = $1 and following_id = $2`, [noor, jude])
ok('only the followed person can approve', (await follow(noor, jude)).status === 'accepted')
ok('an accepted follow cannot be put back to pending',
  (await db.query(`update follows set status = 'pending' where follower_id = $1 and following_id = $2`, [noor, jude]).then((r) => r.affectedRows === 0, () => true))
  && (await follow(noor, jude)).status === 'accepted')
ok('notification: request_accepted, and the request notice is gone',
  await notes(noor, jude, 'request_accepted') === 1 && await notes(jude, noor, 'follow_request') === 0)
await as(noor)
const approved = await one(`select follow_state, followed_by_me, follows_me, streak, follower_count from profile_stats where username = 'jude'`)
ok('after approval the posts can be read', (await one(`select count(*)::int n from feed_posts where username = 'jude'`)).n === 2
  && approved.follow_state === 'following' && approved.followed_by_me && approved.follows_me && approved.follower_count === 3, JSON.stringify(approved))
const fp = await one(`select tz, is_private from feed_posts where id = $1`, [judePost])
ok('feed rows carry tz and is_private', fp.tz === 'Asia/Seoul' && fp.is_private === true, JSON.stringify(fp))

// Either side can end a follow.
await db.query('delete from follows where follower_id = $1 and following_id = $2', [noor, omar])
ok('the follower can unfollow', (await follow(noor, omar)) === undefined)
ok('omar is waiting on noor (seed)', (await follow(omar, noor)).status === 'pending' && await notes(noor, omar, 'follow_request') === 1)
await db.query('delete from follows where follower_id = $1 and following_id = $2', [omar, noor])
ok('the followed person can decline, which clears the notification', (await follow(omar, noor)) === undefined && await notes(noor, omar, 'follow_request') === 0)
await as(omar)
await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [omar, noor])
await db.query('delete from follows where follower_id = $1 and following_id = $2', [omar, noor])
ok('the person asking can cancel, which clears the notification', (await follow(omar, noor)) === undefined && await notes(noor, omar, 'follow_request') === 0)
await as(jude)
await db.query('delete from follows where follower_id = $1 and following_id = $2', [noor, jude])
await as(noor)
ok('the followed person can remove a follower, who loses access', (await follow(noor, jude)) === undefined
  && (await one(`select count(*)::int n from feed_posts where username = 'jude'`)).n === 0)

// Going public lets in everyone who was waiting.
const ada = await signUp('ada', 'America/Toronto', true)
const bo = await signUp('bo')
const cy = await signUp('cy')
for (const who of [bo, cy]) {
  await as(who)
  await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [who, ada])
}
await as(ada)
const waiting = await one(`select count(*)::int n from follows where following_id = $1 and status = 'pending'`, [ada])
await db.query('update profiles set is_private = false where id = $1', [ada])
const let_in = await one(`select count(*)::int n from follows where following_id = $1 and status = 'accepted'`, [ada])
ok('going public accepts pending requests', waiting.n === 2 && let_in.n === 2
  && await notes(bo, ada, 'request_accepted') === 1 && await notes(cy, ada, 'request_accepted') === 1 && await notes(ada, bo, 'follow_request') === 0)

// Hearts and comments notify the author, and nobody else can see them.
await as(maya)
await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [maya, omar])
const omarPost = (await one('select id from posts where author_id = $1', [omar])).id
await admin('delete from hearts where post_id = $1 and user_id = $2', [omarPost, maya])
await admin(`delete from notifications where recipient_id = $1 and actor_id = $2 and kind in ('heart', 'comment')`, [omar, maya])
await db.query('insert into hearts (post_id, user_id) values ($1, $2)', [omarPost, maya])
await db.query('delete from hearts where post_id = $1 and user_id = $2', [omarPost, maya])
await db.query('insert into hearts (post_id, user_id) values ($1, $2)', [omarPost, maya])
ok('notification: heart (once, however often it is toggled)', await notes(omar, maya, 'heart') === 1)
await db.query(`insert into comments (post_id, author_id, body) values ($1, $2, 'Save me a loaf.')`, [omarPost, maya])
ok('notification: comment', await notes(omar, maya, 'comment') === 1
  && (await admin(`select count(*)::int n from notifications where recipient_id = $1 and post_id = $2 and kind = 'comment'`, [omar, omarPost])).n === 1)
ok('only the recipient can read a notification', (await one('select count(*)::int n from notifications where recipient_id = $1', [omar])).n === 0)
const untouched = await admin('select count(*)::int n, count(*) filter (where read_at is null)::int unread from notifications where recipient_id = $1', [omar])
await db.query('update notifications set read_at = now() where recipient_id = $1', [omar])
await db.query('delete from notifications where recipient_id = $1', [omar])
ok('nobody can write a notification by hand', await fails(`insert into notifications (recipient_id, actor_id, kind) values ($1, $2, 'follow')`, [omar, maya]))
await as(omar)
const inbox = await one(`select count(*)::int n, count(*) filter (where read_at is null)::int unread,
  count(*) filter (where kind in ('heart', 'comment') and actor_id = $1)::int from_maya from notifications`, [maya])
ok('the recipient reads theirs, untouched by others', inbox.n === untouched.n && inbox.unread === untouched.unread && inbox.unread > 0 && inbox.from_maya === 2, JSON.stringify(inbox))
await db.query('update notifications set read_at = now() where read_at is null')
ok('the recipient can mark them read', (await one('select count(*)::int n from notifications where read_at is null')).n === 0)
const before = (await admin('select count(*)::int n from notifications where recipient_id = $1', [omar])).n
await db.query('insert into hearts (post_id, user_id) values ($1, $2) on conflict do nothing', [omarPost, omar])
await db.query(`insert into comments (post_id, author_id, body) values ($1, $2, 'Thank you.')`, [omarPost, omar])
ok('your own heart and comment do not notify you', (await admin('select count(*)::int n from notifications where recipient_id = $1', [omar])).n === before)

// Time zones: these two are 25 hours apart, so their dates always differ.
const kiri = await signUp('kiri', 'Pacific/Kiritimati')
const pago = await signUp('pago', 'Pacific/Pago_Pago')
await as(kiri)
const kToday = await one(`select scribl_today()::text d, (now() at time zone 'Pacific/Kiritimati')::date::text expected, today_status() s`)
await db.query('insert into posts (author_id, body) values ($1, $2)', [kiri, words(110)])
const kPost = await one('select day::text, tz from posts where author_id = $1', [kiri])
await as(pago)
const pToday = await one(`select scribl_today()::text d, (now() at time zone 'Pacific/Pago_Pago')::date::text expected, today_status() s`)
ok('scribl_today() differs for two people in far-apart zones', kToday.d !== pToday.d && kToday.d === kToday.expected && pToday.d === pToday.expected, `${kToday.d} / ${pToday.d}`)
ok('today_status() reports your own zone and day', kToday.s.timezone === 'Pacific/Kiritimati' && kToday.s.day === kToday.d && pToday.s.timezone === 'Pacific/Pago_Pago')
ok('a post lands on its author\'s day and remembers the zone', kPost.day === kToday.d && kPost.tz === 'Pacific/Kiritimati', JSON.stringify(kPost))
await db.query(`select set_my_timezone('Asia/Tokyo')`)
ok('set_my_timezone() moves your day', (await one('select today_status() s')).s.timezone === 'Asia/Tokyo'
  && (await one(`select scribl_today() = (now() at time zone 'Asia/Tokyo')::date as same`)).same)
ok('unknown time zones are rejected', await fails(`select set_my_timezone('Mars/Olympus')`) && await fails(`select set_my_timezone('FOO+5')`)
  && await fails(`select set_my_timezone('')`) && await fails(`update profiles set timezone = 'Mars/Olympus' where id = $1`, [pago])
  && (await one('select timezone from profiles where id = $1', [pago])).timezone === 'Asia/Tokyo')
await db.query(`update profiles set timezone = 'Europe/London' where id = $1`, [kiri])
ok('you cannot move someone else\'s time zone', (await admin('select timezone from profiles where id = $1', [kiri])).timezone === 'Pacific/Kiritimati')

// Streaks, counted in the person's own zone.
const sol = await signUp('sol', 'Asia/Tokyo')
const backfill = (offset) => admin(`insert into posts (author_id, body, day) values ($1, $2, scribl_today($1) - $3::int)`, [sol, words(110), offset])
const streak = async () => (await one('select streak from profile_stats where id = $1', [sol])).streak
await as(sol)
ok('streak: 0 with no posts', await streak() === 0)
for (const offset of [2, 3, 5]) await backfill(offset)
ok('streak: 0 when the last post was two days ago', await streak() === 0)
await backfill(1)
ok('streak: not posted yet today, counts back from yesterday', await streak() === 3)
await db.query('insert into posts (author_id, body) values ($1, $2)', [sol, words(110)])
const solStatus = (await one('select today_status() s')).s
ok('streak: posting today adds a day', await streak() === 4 && solStatus.streak === 4 && solStatus.has_posted)
await backfill(4)
ok('streak: filling the gap joins the runs', await streak() === 6)
await db.query('delete from posts where author_id = $1 and day = scribl_today()', [sol])
ok('deleting your post frees the day', (await one('select today_status() s')).s.has_posted === false && await streak() === 5)
await db.query('insert into posts (author_id, body) values ($1, $2)', [sol, words(110)])
ok('and you can post again that day', await streak() === 6)
await as(noor)
ok('streak: visible for a public account you do not follow', await streak() === 6)
ok('streak: 0 for someone whose posts you cannot read', (await one('select streak from profile_stats where id = $1', [jude])).streak === 0)

// Suggestions for someone new.
await as(bo)
const picks = (await db.query('select id, username, follower_count, follow_state from suggested_people()')).rows
const sorted = picks.every((r, i) => i === 0 || picks[i - 1].follower_count >= r.follower_count)
ok('suggested_people(): up to 6, most followed first, nobody you follow or asked, and never you',
  picks.length === 6 && sorted && picks[0].username === 'noor' && picks.every((r) => r.id !== bo && r.id !== ada && r.follow_state === 'none'),
  picks.map((r) => `${r.username}:${r.follower_count}`).join(' '))
await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [bo, noor])
ok('someone you have asked drops out of the suggestions', (await follow(bo, noor)).status === 'pending'
  && (await db.query('select id from suggested_people()')).rows.every((r) => r.id !== noor))

// Deleting an account takes everything with it.
// ---- photos
const snapper = await signUp('snapper')
await as(snapper)
const body120 = Array.from({ length: 120 }, () => 'word').join(' ')
ok('a photo must sit in the author\'s own folder', await fails('insert into posts (author_id, body, photo_path, photo_w, photo_h) values ($1, $2, $3, 800, 600)', [snapper, body120, `${noor}/x.webp`]))
ok('and must come with its size', await fails('insert into posts (author_id, body, photo_path) values ($1, $2, $3)', [snapper, body120, `${snapper}/x.webp`]))
await db.query('insert into posts (author_id, body, photo_path, photo_w, photo_h) values ($1, $2, $3, 1600, 1067)', [snapper, body120, `${snapper}/a.webp`])
const withPhoto = await one('select photo_path, photo_w, photo_h from feed_posts where author_id = $1', [snapper])
ok('the feed carries the photo', withPhoto.photo_path === `${snapper}/a.webp` && withPhoto.photo_w === 1600 && withPhoto.photo_h === 1067)
ok('a profile picture cannot be a link to somewhere else', await fails(`update profiles set avatar_url = 'https://example.com/me.jpg' where id = $1`, [snapper]))
ok('nor a file in another person\'s folder', await fails(`update profiles set avatar_url = $2 where id = $1`, [snapper, `https://x.supabase.co/storage/v1/object/public/avatars/${noor}/a.webp`]))
await db.query(`update profiles set avatar_url = $2 where id = $1`, [snapper, `https://x.supabase.co/storage/v1/object/public/avatars/${snapper}/a.webp`])
ok('but one in your own folder is fine', !!(await one('select avatar_url from profiles where id = $1', [snapper])).avatar_url)
await admin('delete from auth.users where id = $1', [snapper])

// ---- the daily photo
const shooter = await signUp('shooter'), chooser = await signUp('chooser'), shy = await signUp('shyone', 'America/Toronto', true)
await admin('update profiles set is_admin = true where id = $1', [chooser])
await as(shooter)
ok('nobody can make themselves an admin', await fails('update profiles set is_admin = true where id = $1', [shooter]))
ok('a photo must be sent from your own folder', await fails('insert into photo_submissions (submitter_id, photo_path, photo_w, photo_h) values ($1, $2, 1600, 1067)', [shooter, `${noor}/a.webp`]))
await db.query(`insert into photo_submissions (submitter_id, photo_path, photo_w, photo_h, credit) values ($1, $2, 1600, 1067, 'Shooter')`, [shooter, `${shooter}/a.webp`])
const sub = (await admin('select id from photo_submissions where submitter_id = $1', [shooter])).id
const theDay = (await one('select scribl_today() as d')).d
ok('only an admin can give a photo a day', await fails('insert into daily_photos (day, submission_id, chosen_by) values ($1, $2, $3)', [theDay, sub, shooter]))
for (let k = 0; k < 4; k++) await db.query('insert into photo_submissions (submitter_id, photo_path, photo_w, photo_h) values ($1, $2, 800, 600)', [shooter, `${shooter}/more${k}.webp`])
ok('five photos can wait at once, not six', await fails('insert into photo_submissions (submitter_id, photo_path, photo_w, photo_h) values ($1, $2, 800, 600)', [shooter, `${shooter}/six.webp`]))
await as(noor)
ok('other people cannot see a photo that is still waiting', (await one('select count(*)::int n from photo_submissions where submitter_id = $1', [shooter])).n === 0)
await as(chooser)
ok('an admin sees every waiting photo', (await one('select count(*)::int n from photo_submissions where submitter_id = $1', [shooter])).n === 5)
await db.query('insert into daily_photos (day, submission_id, chosen_by) values ($1, $2, $3)', [theDay, sub, chooser])
await db.query(`insert into daily_photos (day, submission_id, chosen_by) values (latest_day_on_earth() + 3, (select id from photo_submissions where photo_path = $1), $2)`, [`${shooter}/more0.webp`, chooser])
ok('one photo per day, and a photo is used once', await fails('insert into daily_photos (day, submission_id, chosen_by) values ($1, $2, $3)', [theDay, sub, chooser])
  && await fails(`insert into daily_photos (day, submission_id, chosen_by) values (latest_day_on_earth() + 9, $1, $2)`, [sub, chooser]))
await as(shooter)
ok('you cannot see the photos you sent, only one whose day has begun', (await one('select count(*)::int n from photo_submissions')).n === 1)
await db.query('delete from photo_submissions where submitter_id = $1', [shooter])
await db.query(`update photo_submissions set credit = 'changed' where submitter_id = $1`, [shooter])
const kept = await admin(`select count(*)::int n, count(*) filter (where credit = 'changed')::int changed from photo_submissions where submitter_id = $1`, [shooter])
ok('nor remove or change them', kept.n === 5 && kept.changed === 0, JSON.stringify(kept))
await db.query('insert into posts (author_id, body) values ($1, $2)', [shooter, `Written to the photo ${body120}`])
await as(shy)
await db.query('insert into posts (author_id, body) values ($1, $2)', [shy, `Private writing ${body120}`])
await as(noor)
const seenPhoto = await one('select prompt_path, prompt_w, prompt_credit from feed_posts where author_id = $1', [shooter])
ok('everyone can read a public account\'s post, with the day\'s photo', seenPhoto?.prompt_path === `${shooter}/a.webp` && seenPhoto.prompt_w === 1600 && seenPhoto.prompt_credit === 'Shooter')
ok('but not a private account\'s', (await one('select count(*)::int n from feed_posts where author_id = $1', [shy])).n === 0)
ok('today\'s photo can be read, a future one cannot', (await one('select count(*)::int n from daily_photos where day = $1', [theDay])).n === 1 && (await one('select count(*)::int n from daily_photos where day > latest_day_on_earth()')).n === 0)
ok('only you are told that you are an admin', (await one('select is_admin from profile_stats where id = $1', [chooser])).is_admin === false)
await as(chooser)
ok('and you are', (await one('select is_admin from profile_stats where id = $1', [chooser])).is_admin === true)
await admin('delete from auth.users where id = $1', [shooter])
ok('a used photo outlives its sender\'s account', (await admin('select submitter_id, credit from photo_submissions where id = $1', [sub]))?.credit === 'Shooter')
await admin('delete from daily_photos'); await admin('delete from photo_submissions')
for (const id of [chooser, shy]) await admin('delete from auth.users where id = $1', [id])

// ---- tagging
const tagger = await signUp('tagger'), tagfan = await signUp('tagfan'), tagstranger = await signUp('tagstranger')
await as(tagfan)
await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [tagfan, tagger])
await as(tagger)
await db.query('insert into posts (author_id, body) values ($1, $2)', [tagger, `Walked with @TagFan today, and @tagstranger was mentioned, and me@tagfan.com is an email. @tagger ${body120}`])
const taggerPost = (await one('select id from posts where author_id = $1', [tagger])).id
ok('tagging in a post tells a follower once, whatever the capitals', await notes(tagfan, tagger, 'mention') === 1)
ok('but not someone who cannot read the post, nor yourself', await notes(tagstranger, tagger, 'mention') === 0 && await notes(tagger, tagger, 'mention') === 0)
await db.query(`insert into comments (post_id, author_id, body) values ($1, $2, '@tagfan again')`, [taggerPost, tagger])
ok('a second tag on the same post does not tell them twice', await notes(tagfan, tagger, 'mention') === 1)
await as(tagfan)
await db.query(`insert into comments (post_id, author_id, body) values ($1, $2, 'Thanks @tagger, and hello @maya')`, [taggerPost, tagfan])
ok('tagging the author in a comment is just the comment notice', await notes(tagger, tagfan, 'comment') === 1 && await notes(tagger, tagfan, 'mention') === 0 && await notes(maya, tagfan, 'mention') === 0)
ok('the tagged person can read the notice and the post', (await one(`select count(*)::int n from notifications n join posts p on p.id = n.post_id where n.kind = 'mention'`)).n === 1)
const tagMail = (await admin(`select digest_email($1, now() - interval '1 day', now() + interval '1 minute') as m`, [tagfan])).m
ok('the daily email marks a post you were tagged in', /^Yesterday on scribl: 1 tag, 1 new post$/.test(tagMail?.subject) && !tagMail.html.includes('You were tagged') && tagMail.html.includes('Tagged you in this post') && tagMail.text.includes('Tagged you in this post'), tagMail?.subject)
// Three people tagfan follows post afterwards, and one of them tags tagfan under the older post:
// the tagged post still comes first, three cards are shown, and the rest is a count.
for (let k = 0; k < 3; k++) {
  const extra = await signUp(`tagextra${k}`)
  await as(extra)
  await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [extra, tagger])
  await db.query('insert into posts (author_id, body) values ($1, $2)', [extra, `Newer post number ${k} ${body120}`])
  if (k === 2) await db.query(`insert into comments (post_id, author_id, body) values ($1, $2, 'hello @tagfan')`, [taggerPost, extra])
  await as(tagfan)
  await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [tagfan, extra])
}
const manyTags = (await admin(`select digest_email($1, now() - interval '1 day', now() + interval '1 minute') as m`, [tagfan])).m
const cards = manyTags.html.split('border-radius:16px').slice(1)
ok('tagged posts lead the cards, three at most, then a count', manyTags.subject === 'Yesterday on scribl: 2 tags, 4 new posts' && cards.length === 3 && cards[0].includes('tagextra2 tagged you here') && cards[0].includes('Walked with')
  && !cards[1].includes('tagged you') && manyTags.html.includes('and 1 more on'), manyTags.subject + ' / ' + cards.length)
// Tagged under a post from before the window: it is still shown.
await admin(`update posts set created_at = now() - interval '3 days', day = day - 3 where id = $1`, [taggerPost])
const oldTag = (await admin(`select digest_email($1, now() - interval '1 day', now() + interval '1 minute') as m`, [tagfan])).m
ok('an older post you were tagged in is still shown first', oldTag.subject === 'Yesterday on scribl: 2 tags, 3 new posts' && oldTag.html.split('border-radius:16px')[1].includes('Walked with'), oldTag.subject)
;(await import('node:fs')).writeFileSync('/tmp/digest-tags.html', manyTags.html)
for (const id of [tagger, tagfan, tagstranger]) await admin('delete from auth.users where id = $1', [id])
await admin(`delete from auth.users where email like 'tagextra%'`)
await as(noor)

// ---- the daily email
await as(noor)
await admin('insert into email_prefs (user_id) select id from profiles on conflict do nothing') // the seed is loaded with triggers off
const prefs = await one('select daily_digest, token from email_prefs where user_id = $1', [noor])
ok('everyone has email preferences, on by default', prefs?.daily_digest === true && !!prefs.token)
ok('you see only your own', (await one('select count(*)::int n from email_prefs')).n === 1)
await db.query('update email_prefs set token = gen_random_uuid(), last_day = current_date where user_id = $1', [noor]).catch(() => {})
const after = await one('select token, last_day from email_prefs where user_id = $1', [noor])
ok('you cannot change your token or the sent marker', after.token === prefs.token && after.last_day === null)
ok('nor read the email content function directly', await fails(`select digest_email($1, now() - interval '1 day')`, [noor]))
const fan = await signUp('digestfan'), writer = await signUp('digestwriter')
await admin(`update profiles set display_name = 'Maya Okafor' where id = $1`, [fan]); await admin(`update profiles set display_name = 'Theo Lindqvist' where id = $1`, [writer])
await as(fan); await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [fan, writer])
await as(writer)
const dpost = (await one('insert into posts (author_id, body) values ($1, $2) returning id', [writer, '**Bold opening** and then ' + Array.from({ length: 120 }, () => 'word').join(' ')])).id
await as(fan)
await db.query('insert into hearts (post_id, user_id) values ($1, $2)', [dpost, fan])
await db.query('insert into comments (post_id, author_id, body) values ($1, $2, $3)', [dpost, fan, 'Lovely <b>one</b> & more'])
await as(writer); await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [writer, fan])
await as(fan); await db.query('insert into posts (author_id, body) values ($1, $2)', [fan, 'The ward was quiet at four, which is its own kind of loud. ' + Array.from({ length: 110 }, () => 'word').join(' ')])
const forFan = await admin(`select digest_email($1, now() - interval '1 day') as m`, [fan])
ok('a follower\'s email lists the new post, without formatting marks', forFan.m?.subject === 'Yesterday on scribl: 1 new post' && forFan.m.html.includes('Bold opening and then') && !forFan.m.html.includes('**') && forFan.m.html.includes('/#post-digestwriter-' + dpost), forFan.m?.subject)
const forWriter = await admin(`select digest_email($1, now() - interval '1 day') as m`, [writer])
ok('the writer\'s email has the like and the comment, safely escaped', forWriter.m?.subject === 'Yesterday on scribl: 1 like, 1 comment, 1 new post' && forWriter.m.html.includes('Lovely &lt;b&gt;one&lt;/b&gt; &amp; more') && forWriter.m.html.includes('from Maya Okafor'), forWriter.m?.subject)
ok('every email carries an unsubscribe link', /#unsubscribe-[0-9a-f-]{36}/.test(forWriter.m.html) && /#unsubscribe-[0-9a-f-]{36}/.test(forWriter.m.text))
ok('nothing in the window means no email', (await admin(`select digest_email($1, now() + interval '1 hour') as m`, [writer])).m === null)
for (let i = 0; i < 4; i++) await db.query('insert into comments (post_id, author_id, body) values ($1, $2, $3)', [dpost, fan, 'Another thought ' + i])
const many = (await admin(`select digest_email($1, now() - interval '1 day') as m`, [writer])).m
ok('only two comments are shown, with a count of the rest', (many.html.match(/commented:/g) || []).length === 2 && many.html.includes('and 3 more comments'), many.subject)
ok('the window has an end as well as a start', (await admin(`select digest_email($1, now() - interval '2 days', now() - interval '1 day') as m`, [writer])).m === null)
ok('with no sending key, the hourly job does nothing', (await admin('select send_due_digests(extract(hour from now() at time zone \'America/Toronto\')::int) as n')).n === 0)
const wtoken = (await admin('select token from email_prefs where user_id = $1', [writer])).token
await db.exec(`set role anon; set request.jwt.claim.sub = ''`)
ok('the unsubscribe link works without signing in', (await one('select unsubscribe_digest($1) as done', [wtoken])).done === true && (await one('select unsubscribe_digest(gen_random_uuid()) as done')).done === false)
await db.exec(`set role authenticated`); await as(writer)
ok('and switches the email off', (await one('select daily_digest from email_prefs where user_id = $1', [writer])).daily_digest === false)
await db.query('update email_prefs set daily_digest = true where user_id = $1', [writer])
ok('you can switch it back on yourself', (await one('select daily_digest from email_prefs where user_id = $1', [writer])).daily_digest === true)
await admin(`select digest_email($1, now() - interval '1 day') as m`, [writer]).then(async (r) => { const fs = await import('node:fs'); fs.writeFileSync('/tmp/digest-sample.html', r.m.html.replace('Lovely &lt;b&gt;one&lt;/b&gt; &amp; more', 'This is the part of the job I am worst at too.').replace(/(word ){20,}word/, 'The night shift has a rhythm you only hear after a few years of it')) })
await admin('delete from auth.users where id in ($1, $2)', [fan, writer])
await as(noor)

await db.exec(`set role anon`)
ok('delete_my_account() is for signed-in users only', await fails('select delete_my_account()'))
await db.exec('set role authenticated')
await as(sol)
await db.query('insert into follows (follower_id, following_id) values ($1, $2)', [sol, omar])
await db.query('select delete_my_account()')
const gone = await admin(`select (select count(*) from auth.users where id = $1)::int users, (select count(*) from profiles where id = $1)::int profiles,
  (select count(*) from posts where author_id = $1)::int posts, (select count(*) from follows where follower_id = $1 or following_id = $1)::int follows,
  (select count(*) from notifications where actor_id = $1 or recipient_id = $1)::int notifications`, [sol])
ok('delete_my_account() removes the profile and its posts', Object.values(gone).every((n) => n === 0), JSON.stringify(gone))
ok('and leaves everyone else alone', (await admin('select count(*)::int n from profiles')).n === 8 + 5 && (await admin('select count(*)::int n from posts where author_id = $1', [noor])).n === 5)
await db.exec(`reset role; set request.jwt.claim.sub = ''`)

await db.query(`insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'Noor@gmail.com', '{"full_name":"Other Noor"}')`)
ok('new signup gets a unique username', (await one(`select count(*)::int n from profiles where username = 'noor1'`)).n === 1)
const fresh = await one(`select is_private, timezone, onboarded_at from profiles where username = 'noor1'`)
ok('new signup starts public, on the default zone, not onboarded', fresh.is_private === false && fresh.timezone === 'America/Toronto' && fresh.onboarded_at === null)

console.log(failed ? `\n${failed} check(s) failed` : '\nAll database checks passed')
process.exit(failed ? 1 : 0)
