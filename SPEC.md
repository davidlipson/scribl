# up2: launch features spec

This is the contract for a batch of features being built by several agents at once.
Read all of it before writing code. Where it names a field, method, route or class,
use exactly that name, because another agent is relying on it.

up2 is a small social site: one post a day, 100 to 500 words, answering "What are you
thinking about today?". You only ever see your own posts and posts by people you
follow. Vite + React (plain JSX, no TypeScript), Supabase for auth and data.

## How the project is laid out

    src/data/index.js      picks the backend: supabase.js (real) or mock.js (demo, in memory). Same API.
    src/data/seed.js       sample users/posts used by mock.js and by scripts/gen-seed-sql.mjs  (ALREADY UPDATED, do not edit)
    src/lib/util.js        dates, word counts, hash routing (parseRoute ALREADY knows the new routes, see below)
    src/components/        App shell pieces: Feed, PostModal, Composer, Profile, Auth, AccountMenu, ModeSwitch, Calendar, ui
    src/styles.css         all current styles; every colour is a token defined per colour mode at the top
    supabase/migrations/0001_init.sql   the whole schema (nothing is deployed yet, so edit it in place)
    scripts/gen-seed-sql.mjs            writes supabase/seed.sql from seed.js
    scripts/check-db.mjs                runs migration + seed in PGlite and asserts the rules (npm run db:check)

House rules for code:
- Match the existing style: small components, a comment only where the reason is not obvious, no dead code.
- The site runs inside a sandboxed preview: never use alert/confirm/prompt, window.open or window.print.
  Clipboard writes and downloads may be refused: call them from a click handler, catch the refusal, and fall back
  to showing the text or image so the person can copy or save it by hand.
- Routing is on plain `#names` (letters, digits, hyphens only). No `#/paths`, no query strings.
- localStorage may be missing: always go through `store` in util.js.
- No emoji in the interface. Icons are small inline SVGs with `stroke="currentColor"`, like the existing ones.
- Copy is plain and short, sentence case, from the user's side. Errors say what went wrong and how to fix it.
  No em-dash asides, no "X, not Y" constructions.
- Three colour modes (default, dark, vibrant) come from CSS tokens (`--ink`, `--muted`, `--line`, `--surface`,
  `--solid`, `--on-solid`, `--quiet`, `--warn`, `--heart`, `--glass-strong`, `--glass-edge`, `--shadow-1`, `--shadow-2`...).
  Never hard-code a colour except pure white on a `--solid`/`--warn` fill. Reuse existing classes
  (`.btn`, `.btn-primary`, `.btn-quiet`, `.panel`, `.mode-pop`, `.mode-item`, `.chip`, `.icon-btn`, `.empty`, `.avatar`,
  `.byline`, `.delete-btn` + `ConfirmButton`) before inventing new ones.
- Do not start `vite preview`/`vite dev` on port 4174. If you build, use `npx vite build --outDir /tmp/<your-name>-dist`.

## What is being added

1. Public and private accounts. Public: anyone can follow you at once. Private: people ask, and see nothing until you approve.
2. A first-run flow for new accounts.
3. Account deletion, plus Privacy and Terms pages.
4. Notifications (new follower, follow request, request approved, heart, comment).
5. Per-person time zones. Your "today" follows the zone you are in; each post remembers the time zone it was posted in (shown as a zone name like EST, never a city).
6. Posts are never editable. Delete is the only change allowed (already true: keep it that way, add no edit UI).
7. Streaks: how many days in a row you have posted.
8. Sharing: a link to a post or a profile, and an Instagram-story image of your own post.

## Data model (database agent)

`profiles` gains:
- `is_private boolean not null default false`
- `timezone text not null default 'America/Toronto'`  (IANA name; reject unknown names: `now() at time zone tz` must not raise)
- `onboarded_at timestamptz` (null until the first-run flow is finished)

`follows` gains `status text not null default 'accepted' check (status in ('pending','accepted'))`.
- Insert: a signed-in user can only insert as themselves; a trigger sets status to `pending` when the person being
  followed is private, else `accepted` (seeds, which have no auth.uid(), keep whatever status they pass).
- Update: only the person being followed may change a row, and only pending -> accepted.
- Delete: either side may delete the row (unfollow, cancel a request, decline a request, remove a follower).
- When a profile goes from private to public, its pending requests become accepted.
- Everywhere "follows" is used for visibility or counts, it means `status = 'accepted'`:
  posts/hearts/comments RLS, `feed_posts`, `profile_stats` follower/following counts.

`posts` gains `tz text` (the author's time zone at the moment of posting, set by the insert trigger).
- `up2_today()` becomes per person: the current date in the caller's profile time zone (fallback 'America/Toronto').
  The insert trigger sets `day` from it. `unique (author_id, day)` stays. `today_status()` also returns `timezone`.
- Posts stay non-editable: no update policy. Deleting is allowed (own rows), and frees that day.

`notifications`: `id uuid pk`, `recipient_id`, `actor_id` (both -> profiles, cascade), `kind text` in
('follow','follow_request','request_accepted','heart','comment'), `post_id uuid null` (-> posts, cascade),
`created_at`, `read_at timestamptz null`. Written only by triggers (security definer), never for your own actions:
- accepted follow inserted -> 'follow' to the person followed
- pending follow inserted -> 'follow_request' to the person asked
- follow updated pending -> accepted -> 'request_accepted' to the follower, and the 'follow_request' row is removed
- follow deleted -> remove that pair's 'follow_request' notification
- heart inserted -> 'heart' to the post's author; comment inserted -> 'comment' to the post's author
RLS: you can select, update (mark read) and delete only rows where you are the recipient.

`profile_stats` view gains: `is_private`, `timezone`, `onboarded_at`, `streak int`, `follow_state text`
('none' | 'requested' | 'following', me -> them), `follows_me boolean` (accepted, them -> me),
keeps `followed_by_me` (= follow_state 'following').
- `streak`: consecutive days with a post, counting back from that person's today, or from their yesterday if they
  have not posted yet today. The view is security_invoker, so it is naturally 0 for people whose posts you cannot read.

`feed_posts` view gains `tz` and the author's `is_private`.

Functions:
- `delete_my_account()` security definer: deletes the caller's auth.users row (everything cascades). authenticated only.
- `suggested_people()` returns up to 6 `profile_stats` rows: not me, not already followed or requested, most followers first.
- `set_my_timezone(tz text)`: updates the caller's profile time zone (validates the name).

Seed (`scripts/gen-seed-sql.mjs`, from the already-updated `seed.js`): users now carry `timezone` and `isPrivate`;
there is an 8th user (omar); `requests` lists pending follows as `[follower, followed]`; set `onboarded_at = now()` for
all seed users; each seeded post's `tz` is its author's time zone. Seed inserts will fire the notification triggers;
that is fine (it gives sample notifications).

`scripts/check-db.mjs` must cover: a public follow is accepted at once and a private one is pending; a pending follower
cannot read posts and can after approval; only the followed person can approve; either side can delete;
going public accepts pending requests; each notification kind is created and only its recipient can read it;
`up2_today()` differs for two users in far-apart zones; streak counts correctly including the "not yet today" case;
`delete_my_account()` removes the profile and its posts; posts cannot be updated.

## Data API (data-layer agent): `api` in src/data, identical in mock.js and supabase.js

Profile shape (everything that returns a person), additions in CAPS comments:

    { id, username, displayName, bio, avatarUrl, colorMode,
      followerCount, followingCount, postCount, isMe,
      isPrivate,            // boolean
      timezone,             // IANA name
      onboarded,            // boolean (only meaningful for me)
      streak,               // number, 0 when you cannot read their posts
      followState,          // 'none' | 'requested' | 'following'   (me -> them)
      followedByMe,         // === (followState === 'following'), kept for older code
      followsMe,            // boolean, they follow me (accepted)
      canRead }             // isMe || followState === 'following'

Post shape additions: `postedFrom` (string or null: the SHORT NAME of the post's time zone at the moment it was posted, e.g. 'EST', 'GMT', 'GMT+1', from `Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })`. Never a city or place name)
and `author.isPrivate`. Notification shape:

    { id, kind, createdAt, read, actor: <profile>, postId: string|null, postExcerpt: string|null }   // excerpt: first ~60 chars of the post

Methods (new or changed; everything else stays as it is):

    getUser()                       -> my profile (with onboarded, isPrivate, timezone, streak) or null
    today()                         -> { day, hasPosted, timezone, streak }       // day is in MY time zone
    setTimezone(tz)                 -> void. Sets my time zone. The app calls it on load with the browser's zone.
    completeOnboarding({ displayName, username, isPrivate }) -> my profile, onboarded: true   (same validation as updateProfile)
    updateProfile({ displayName, username, bio, isPrivate }) -> my profile       // isPrivate optional
    suggestedPeople()               -> [profile] up to 6, not me, not followed/requested, most followers first
    setFollow(userId, on)           -> the new followState: 'none' | 'requested' | 'following'
    listRequests()                  -> [profile] people waiting for me to approve them, newest first
    answerRequest(userId, accept)   -> void   (accept: true approves, false declines)
    removeFollower(userId)          -> void
    listPeople(username, kind)      -> kind 'followers' | 'following', accepted only (unchanged signature)
    listNotifications()             -> [notification] newest first, at most 30
    unreadCount()                   -> number of unread notifications
    markNotificationsRead()         -> void (marks all mine as read)
    getPost(postId)                 -> post, or null if it does not exist or I cannot read it
    deleteAccount()                 -> void. Deletes me and everything of mine, then signs out (onAuthChange fires with null).
    searchPeople(query)             -> unchanged, but rows now carry followState / isPrivate

Rules the mock must enforce just like the database: visibility uses accepted follows only; following a private
account creates a request; approving/declining; notifications are created for the same five events; `today()` and
post days use the person's time zone; streak as defined above; deleting an account removes their posts, follows,
hearts, comments, notifications.

Demo mode specifics (mock.js):
- "Continue with Google" (`signIn('google')`) signs in as Noor, an existing, onboarded, PRIVATE account with one pending
  request (from Omar) and a handful of notifications, some unread.
- "Continue with Apple" (`signIn('apple')`) signs in as a brand-new account that has NOT been onboarded
  (displayName 'New Writer', username 'newwriter', follows nobody), so the first-run flow can be seen.
- Jude is private and Noor does not follow him: asking to follow him gives 'requested'. Omar is public and Noor does
  not follow him: following him is instant.
- Seed sample notifications for Noor from the seed data (hearts and comments on her posts by others, followers,
  Omar's request). Make the three most recent unread.
- Sample post days are built from each author's time zone so that "today" lines up for Noor.

## Routes (already parsed by `parseRoute` in src/lib/util.js)

    #home                         { name: 'home' }
    #u-<handle>                   { name: 'profile', username }
    #u-<handle>-followers|following|requests   { name: 'people', username, kind }
    #post-<handle>-<postId>       { name: 'post', username, postId }
    #privacy, #terms              { name: 'legal', page: 'privacy' | 'terms' }

## UI (two UI agents; see your own brief for which parts are yours)

Follow button (`FollowButton` in ui.jsx): three states from `person.followState`: "Follow" (or "Ask to follow" when
`person.isPrivate`), "Requested" (pressing it cancels the request), "Following" (pressing it unfollows).
It calls `api.setFollow` and uses the returned state. `onChange(newState)` is called with the new state string.
(Existing callers treat the argument as truthy/falsy "changed"; keep them working.)

Private accounts:
- A small lock icon after the name wherever a private person's name is the heading (profile page, people lists).
- Profile editor gains a "Private account" switch with one line of help: "Only people you approve can follow you and read your posts."
- A profile you cannot read shows, instead of posts: public -> "Follow <first name> to read their posts.";
  private -> "This account is private. Ask to follow <first name> to read their posts."; requested -> "Request sent. You will see <first name>'s posts once they approve."
- Your own followers list: each row has a quiet "Remove" (two-step, `ConfirmButton`).
- Your own people pages get a third tab, "Requests <n>" (only for you, only if your account is private or there are
  requests): rows with "Approve" (primary) and "Decline" (quiet).

Notifications: a bell `icon-btn` in the top bar, left of the colour-mode button, with a small dot when `unreadCount() > 0`.
It opens a `.mode-pop.panel`-style dropdown (wider, ~340px, scrolls past ~8 rows). Rows: avatar, one line of text
("<Name> hearted your post", "<Name> commented on your post", "<Name> started following you",
"<Name> asked to follow you" with Approve / Decline buttons inline, "<Name> approved your follow request"),
relative time ("2h", "3d"), unread rows slightly emphasised. Heart/comment rows link to `#post-<my handle>-<postId>`;
follow rows link to that person's profile. Opening the dropdown marks everything read. Empty state: "Nothing new yet."

First run: when `user.onboarded` is false the app shows the first-run flow INSTEAD of the normal shell. Three steps
with a small progress indicator and Back/Continue:
1. "Welcome to up2" - confirm name and handle (same rules and errors as the profile editor).
2. "Who can read you?" - two large selectable cards, Public / Private, one sentence each. Public is preselected.
3. "Find your people" - `suggestedPeople()` as rows with follow buttons, and a note that they can search later.
   "Finish" calls `completeOnboarding` and lands on the feed. Skipping follows is allowed.

Account deletion: at the bottom of the profile editor, a quiet "Delete account" that expands into a short warning
("This deletes your profile, posts, comments and followers for good.") and asks the person to type their handle
before a red "Delete my account" button enables. On success they land on the sign-in screen.

Legal pages: `#privacy` and `#terms`, readable single-column pages (max ~65 characters wide) written in plain
language for THIS product (what is stored: name, handle, email from Google/Apple, posts, drafts, comments, follows,
time zone; who can see what; deletion; contact placeholder `hello@up2.example`). Start each with a one-line note:
"Draft. Have this reviewed before launch." Link both from the sign-in screen (small footer line) and the avatar menu.

Time zones and place: on load the app calls `api.setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone)`.
An opened post shows the time zone it was written in after the date: "Monday, December 7, EST" (`post.postedFrom`).
No city or place name is shown anywhere. Cards do not show it.
The profile editor shows one read-only line: "Your day runs on <long zone name>. It follows where you are."
(long name from `Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'long' })`, e.g. "Eastern Standard Time").

No editing: there is no edit control anywhere. The writing panel says, in small muted text under the box:
"You can delete a post later, but not edit it."

Streak: on a profile you can read, the stats line gains "<n>-day streak" (hidden when 0) with a small flame-shaped
SVG icon. In the writing panel, once you have posted today: "You posted today. That is <n> days in a row." (n >= 2),
else the existing line.

Sharing:
- Opened post: a "Share" button in the actions row (beside the heart). It opens a small panel with:
  "Copy link" (copies `<origin><pathname>#post-<handle>-<postId>`, shows "Link copied", falls back to a selectable field), and,
  ONLY on your own posts, "Story image": renders a 1080x1920 PNG on a canvas (background from the current colour
  mode, the question in small type, as much of the post as fits in large readable type ending with an ellipsis, your
  name and handle, the date, the up2 wordmark), shows it as a preview, with "Save image" (download; if refused, tell them
  to press and hold the image to save it) and, where `navigator.canShare` allows files, "Share".
- Profile header: a small share `icon-btn` that copies `<origin><pathname>#u-<handle>` with the same feedback.
- `#post-<handle>-<postId>`: if `api.getPost` returns the post, show the feed with that post opened; if not, show
  that person's profile (which explains how to follow or ask) with a one-line note "Follow <first name> to read this post."
