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
//                   postedFrom (short name of the time zone it was posted in, 'EST', 'GMT+1', or null),
//                   heartCount, commentCount, heartedByMe }
//   comment:      { id, body, createdAt, author (a profile) }
//   notification: { id, kind ('follow' | 'follow_request' | 'request_accepted' | 'heart' | 'comment'),
//                   createdAt, read, actor (a profile), postId or null, postExcerpt or null }
//   today():      { day, hasPosted, timezone, streak }   day is in my time zone
import { createMockApi } from './mock.js'
import { createSupabaseApi } from './supabase.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isDemo = !(url && key)
export const api = isDemo ? createMockApi() : createSupabaseApi(url, key)
export { QUESTION } from './seed.js'
