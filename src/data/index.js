// The app talks to `api` only. With Supabase keys in .env it uses Supabase;
// without them it runs on in-memory sample data (demo mode).
//
// Shapes
//   user/profile: { id, username, displayName, bio, avatarUrl, colorMode,
//                   followerCount, followingCount, postCount, followedByMe, isMe }
//   post:         { id, day, body, createdAt, author,
//                   heartCount, commentCount, heartedByMe }
//   comment:      { id, body, createdAt, author }
import { createMockApi } from './mock.js'
import { createSupabaseApi } from './supabase.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isDemo = !(url && key)
export const api = isDemo ? createMockApi() : createSupabaseApi(url, key)
export { QUESTION } from './seed.js'
