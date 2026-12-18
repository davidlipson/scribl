// The app talks to `api` only. With Supabase keys in .env it uses Supabase;
// without them it runs on in-memory sample data (demo mode).
//
// Shapes
//   user/profile: { id, username, displayName, bio, avatarUrl, colorMode,
//                   followerCount, followingCount, postCount, isMe,
//                   isPrivate, timezone (IANA name), onboarded,
//                   streak (0 when you cannot read their posts),
//                   followState ('none' | 'requested' | 'following', me -> them),
//                   followedByMe (followState === 'following'), followsMe,
//                   canRead (isMe || followState === 'following') }
//                 Counts cover accepted follows only. postCount is 0 when canRead is false.
//   post:         { id, day, body, createdAt, author (a profile),
//                   postedFrom (the time it was posted, on the clock of the place it was posted from: '9:19 AM EST', or null),
//                   heartCount, commentCount, heartedByMe }
//   comment:      { id, body, createdAt, author (a profile) }
//   notification: { id, kind ('follow' | 'follow_request' | 'request_accepted' | 'heart' | 'comment'),
//                   createdAt, read, actor (a profile), postId or null, postExcerpt or null }
//   today():      { day, hasPosted, timezone, streak, photo }   day is in my time zone; photo is the day's photo or null
//
//   THE DAILY PHOTO (this branch). Each day has one photo and everyone writes to it.
//   post.photo is the photo of the day the post was written to: { url, width, height, credit } or null.
//   listPosts scope: 'following' (you and people you follow), 'everyone' (plus every public account), 'user'.
//   A submitted photo: { id, url, width, height, credit, createdAt, by (a profile or null), day or null,
//                        state: 'waiting' | 'scheduled' | 'used' | 'declined' }
//   dayPhoto(day) -> that day's photo or null.
//   submitPhoto({ photo, credit }) is all a person can do with photos; nothing is returned and they cannot see what they sent.
//   Admins (user.isAdmin): listPhotoPool(), listPhotoSchedule({ from, days }) -> [{ day, photo or null }],
//                          schedulePhoto(id, day), unschedulePhoto(day), declinePhoto(id)
//
//   listHearts(postId)   -> [profile]   who hearted a post, newest first
//
//   Photos: post.photo is { url, width, height } or null. createPost({ body, photo }) and
//   updateProfile({ ..., avatar }) take a picture already shrunk by lib/photo.js (avatar: null removes it).
//   Tagging: @handle in a post or comment is plain text; the data layer tells the person (notification kind 'mention',
//   with postAuthor = the handle of whoever wrote the post).
//   getDailyEmail() -> boolean, setDailyEmail(on), unsubscribeDailyEmail(token) -> boolean   the daily email summary
//
// Signing in is by email and password:
//   signIn({ email, password })          throws 'Wrong email or password.', or an error with code 'unconfirmed'
//   signUp({ email, password })          -> { needsConfirmation }  true when a confirmation email was sent instead of signing in
//   resendConfirmation(email)
//   requestPasswordReset(email)          sends the reset email (never says whether the address has an account)
//   onPasswordRecovery(cb)               cb() when someone arrives from the link in that email; returns an unsubscribe
//   updatePassword(password)             for the signed-in person (including just after the reset link)
import { createMockApi } from './mock.js'
import { createSupabaseApi } from './supabase.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isDemo = !(url && key)
export const api = isDemo ? createMockApi() : createSupabaseApi(url, key)
export { QUESTION } from './seed.js'
// What the sign-in form is filled with in demo mode (Noor's made-up account).
export { DEMO_LOGIN } from './mock.js'
