# scribl

One post a day, 100 to 500 words, answering "What are you thinking about today?".
Follow people, read theirs, heart and comment.

Vite + React, Supabase for auth and data.

## Run it

    npm install
    npm run dev

With no `.env.local` the app runs in **demo mode** on in-memory sample data
(`src/data/seed.js`). Nothing is saved.

## Connect Supabase

1. Create a Supabase project.
2. Run `supabase/migrations/0001_init.sql` (SQL editor, or `supabase db push`).
3. For test data, run `supabase/seed.sql`. It creates 7 fake users
   (`noor@scribl.test` ...) and 21 posts. Do not run it in production. The fake users
   have no password, so you cannot sign in as them: create your own account
   and follow them to see their posts.
4. Copy `.env.example` to `.env.local` and fill in the project URL and publishable key.
5. Sign-in is email and password only. In Authentication > Providers keep Email on
   (with "Confirm email" on) and every other provider off. Add your site URL (and
   `http://localhost:5173`) under Authentication > URL Configuration: the links in
   confirmation and password reset emails come back to it.
6. Before real people sign up, connect an email-sending service under
   Authentication > Emails > SMTP Settings. Supabase's built-in sender is for
   testing only: a couple of emails an hour, and only to your own project team.

## The daily email

Each morning at 8, on their own clock, people get "Yesterday, in short": likes
and comments on their posts and new posts from people they follow, for the day
before (midnight to midnight, their time). It shows at most 2 comments and 3
posts, with a count of the rest. Nothing is sent when there is nothing new. Everyone can switch it off
in the profile editor ("Daily email") or with the Unsubscribe link in the email
(`#unsubscribe-<token>`, no sign-in needed).

It runs inside the database (`0005_digest.sql` and `0007_digest_yesterday.sql`, scheduled hourly by
`0006_digest_schedule.sql`) and sends through Resend. To turn sending on, add
a Vault secret in Supabase named `resend_api_key` holding a Resend API key.
Until that exists the hourly job does nothing. To see what someone would get:
`select public.digest_email('<user id>', now() - interval '24 hours', now());`

## Formatting in posts

Posts are stored as plain text with three Markdown-style marks: `**bold**`,
`*italic*`, `__underline__` (`***both***` for bold italic). The writing box
(`src/components/Editor.jsx`) shows the formatted result and applies marks with
Cmd/Ctrl + B, I, U or its three buttons; `src/lib/rich.js` converts both ways.
Line breaks and leading spaces are kept as typed. Pasting brings in words only.

## Invite links

Everyone has an invite link, `https://your-site/#invite-<handle>`: "Invite friends"
in the avatar menu copies it, and so does the share button on your own profile.
Someone who creates an account from it follows you when their first run ends
(or asks to, if you are private). Someone who already has an account just
sees your profile. The handle is kept in the browser until then, so it
survives the trip to their inbox to confirm their email (same browser only).

## Sign-in flows

Sign in, create an account, confirm your email (with "send it again"), forgot
password, choose a new password from the emailed link, and change password from
the profile editor. All of it is in `src/components/Auth.jsx`. In demo mode no
email is sent: the reset screen has an "Open the reset link" stand-in.

## Accounts, people and sharing

- **Public or private**: only followers can read your posts either way. A public account is followed at once; a private one gets a request to approve. Requests, approvals and removing a follower are on your own followers pages.
- **First run**: new accounts confirm a name and handle, choose public or private, and find people (search or suggestions) before reaching the feed.
- **Notifications**: follows, follow requests, approvals, hearts and comments, written by database triggers.
- **Time zones**: your day follows the time zone your device is in. Each post keeps the zone it was written in and shows its short name (for example EST). No city or location is stored.
- **Streaks**: days in a row with a post, shown on profiles you can read and after you post.
- **Sharing**: copy a link to a post or profile; make a story image of your own post. Links only open for people allowed to read the post.
- **Deleting**: you can delete a post, a comment or your whole account. Posts cannot be edited.
- **Privacy and Terms** pages are not included yet. Add them before launch.

`SPEC.md` is the working spec these features were built to.

## Colour modes

Default, Dark and Vibrant, picked from the button beside the avatar. The choice is
saved on the person's profile (`profiles.color_mode`) so it follows them between
devices, with a copy in the browser so the page paints in the right colours straight
away. It is applied as `data-mode` on `<html>`; every colour is a token
at the top of `src/styles.css`, one block per mode.

## How the rules are enforced

All in the database (`supabase/migrations/0001_init.sql`), so a mobile app gets them for free:

- **One post a day**: `unique (author_id, day)` on `posts`.
- **100 to 500 words**: check constraint using `word_count(body)`.
- **Drafts**: saved to the `drafts` table as you type (one per person, private to them) and removed by a trigger when you publish.
- **Today only, as yourself**: an insert trigger sets `author_id`, `day` and `created_at`.
- **What counts as "today"**: `scribl_today()`, set to America/Toronto. Change it there.
- **Following only**: row level security lets you read your own posts and posts by people you follow, nothing else. There is no public feed.
- **Writes**: you can only write your own rows. Posts cannot be edited, but you can delete your own posts and comments at any time. Deleting today's post frees the day up, so you can post again.

## Layout

    src/data/index.js      picks the backend: supabase.js or mock.js (same API)
    src/data/seed.js       sample users and posts, and the question
    src/components/        Feed (search for posts or people with a calendar, in the top bar on the home page; grid that loads more as you scroll), Calendar, PostModal, Composer (pencil button that slides up the writing box), Profile, Auth
    supabase/              migration and generated seed
    scripts/gen-seed-sql.mjs   rebuild supabase/seed.sql from seed.js  (npm run seed:sql)
    scripts/check-db.mjs       run migration + seed + rule checks in an in-process Postgres  (npm run db:check)

## The daily photo version (branch `daily-photo`)

A variant of scribl on its own branch. Each day has one photo and everyone
writes to it. Anyone can send in a photo from the "Submit a photo" dialog, and
that is all they can do: they never see what they or others sent. Only an
admin sees the submissions and gives them days (`#photos`). The home page shows today's photo, then a feed that
switches between Following and Everyone (every public account).

It needs its own Supabase project: migrations `0013_daily_photo.sql` and
`0014_daily_photo_storage.sql` change who can read posts, so do not run
them on the main scribl database. To make yourself the admin, run in the SQL
editor: `update profiles set is_admin = true where username = 'your-handle';`
