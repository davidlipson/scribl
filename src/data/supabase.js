// The real backend. Tables, views and functions are in supabase/migrations.
import { createClient } from '@supabase/supabase-js'

const toProfile = (r, meId) => r && ({
  id: r.id, username: r.username, displayName: r.display_name, bio: r.bio || '', avatarUrl: r.avatar_url, colorMode: r.color_mode,
  followerCount: r.follower_count ?? 0, followingCount: r.following_count ?? 0, postCount: r.post_count ?? 0,
  followedByMe: !!r.followed_by_me, isMe: r.id === meId,
})
const toPost = (r, meId) => ({
  id: r.id, day: r.day, body: r.body, createdAt: r.created_at,
  author: { id: r.author_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url, isMe: r.author_id === meId,
    followedByMe: r.author_id !== meId }, // you can only see other people's posts if you follow them
  heartCount: r.heart_count, commentCount: r.comment_count, heartedByMe: r.hearted_by_me,
})
const check = ({ data, error, count }) => {
  if (error) {
    if (error.code === '23505' && /posts_author_id_day/.test(error.message)) throw new Error('You already posted today. Come back tomorrow.')
    if (error.code === '23514' && /body/.test(error.message)) throw new Error('Posts are 100 to 500 words.')
    throw new Error(error.message)
  }
  return count == null ? data : { data, count }
}

export function createSupabaseApi(url, key) {
  const sb = createClient(url, key)
  let meId = null

  const loadMe = async (session) => {
    meId = session?.user?.id || null
    if (!meId) return null
    return toProfile(check(await sb.from('profile_stats').select('*').eq('id', meId).maybeSingle()), meId)
  }
  // Row level security only returns your own posts and posts by people you follow.
  const feed = ({ scope, username, author, day, month, query }) => {
    let q = sb.from('feed_posts')
    return (select, opts) => {
      let s = q.select(select, opts)
      if (scope === 'user') s = s.eq('username', username)
      if (author) s = s.eq('username', author)
      if (day) s = s.eq('day', day)
      if (month) {
        const [y, m] = month.split('-').map(Number)
        const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
        s = s.gte('day', `${month}-01`).lt('day', next)
      }
      if (query) {
        // Strip characters that have meaning in a PostgREST filter.
        const q = query.replace(/[,()%*\\"]/g, ' ').trim()
        // On a profile everything is by one person, so only the text is searched.
        if (q) s = scope === 'user' ? s.ilike('body', `%${q}%`) : s.or(`body.ilike.%${q}%,display_name.ilike.%${q}%,username.ilike.%${q}%`)
      }
      return s
    }
  }

  return {
    providers: ['google', 'apple'],

    async getUser() { return loadMe((await sb.auth.getSession()).data.session) },
    onAuthChange(cb) {
      // Defer: calling Supabase from inside this callback can deadlock.
      const { data } = sb.auth.onAuthStateChange((_event, session) => setTimeout(() => loadMe(session).then(cb).catch(() => cb(null)), 0))
      return () => data.subscription.unsubscribe()
    },
    async signIn(provider) {
      check(await sb.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } }))
    },
    async signOut() { await sb.auth.signOut() },

    async today() {
      const s = check(await sb.rpc('today_status'))
      return { day: s.day, hasPosted: s.has_posted }
    },

    async listPosts({ scope, username, author, day, month, query, page = 1, pageSize = 9 }) {
      const { data, count } = check(await feed({ scope, username, author, day, month, query })('*', { count: 'exact' })
        .order('day', { ascending: false }).order('created_at', { ascending: false })
        .range((page - 1) * pageSize, page * pageSize - 1))
      return { posts: data.map((r) => toPost(r, meId)), total: count }
    },
    async postDays({ scope, username, from, to }) {
      const rows = check(await feed({ scope, username })('day').gte('day', from).lte('day', to))
      return [...new Set(rows.map((r) => r.day))]
    },
    async createPost({ body }) {
      const row = check(await sb.from('posts').insert({ author_id: meId, body: body.trim() }).select('id').single())
      return toPost(check(await sb.from('feed_posts').select('*').eq('id', row.id).single()), meId)
    },

    // Row level security only lets these remove your own rows. Deleting a
    // post takes its hearts and comments with it.
    async deletePost(postId) { check(await sb.from('posts').delete().eq('id', postId)) },
    async deleteComment(commentId) { check(await sb.from('comments').delete().eq('id', commentId)) },
    async setHeart(postId, on) {
      check(on
        ? await sb.from('hearts').upsert({ post_id: postId, user_id: meId })
        : await sb.from('hearts').delete().eq('post_id', postId).eq('user_id', meId))
    },
    async listComments(postId) {
      const rows = check(await sb.from('comments')
        .select('id, body, created_at, author:profiles(id, username, display_name, avatar_url)')
        .eq('post_id', postId).order('created_at'))
      return rows.map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, author: toProfile(r.author, meId) }))
    },
    async addComment(postId, body) {
      const r = check(await sb.from('comments').insert({ post_id: postId, author_id: meId, body: body.trim() })
        .select('id, body, created_at, author:profiles(id, username, display_name, avatar_url)').single())
      return { id: r.id, body: r.body, createdAt: r.created_at, author: toProfile(r.author, meId) }
    },

    // Anyone can be found by name or handle, whether or not you follow them.
    async searchPeople(query) {
      const q = query.replace(/[,()%*\\"]/g, ' ').trim()
      if (!q) return []
      const rows = check(await sb.from('profile_stats').select('*').or(`display_name.ilike.%${q}%,username.ilike.%${q}%`).order('display_name').limit(6))
      return rows.map((r) => toProfile(r, meId))
    },
    async getProfile(username) {
      return toProfile(check(await sb.from('profile_stats').select('*').eq('username', username).maybeSingle()), meId)
    },
    async listPeople(username, kind) {
      const target = check(await sb.from('profiles').select('id').eq('username', username).maybeSingle())
      if (!target) return []
      const [mine, theirs] = kind === 'followers' ? ['following_id', 'follower_id'] : ['follower_id', 'following_id']
      const links = check(await sb.from('follows').select(theirs).eq(mine, target.id))
      if (!links.length) return []
      const rows = check(await sb.from('profile_stats').select('*').in('id', links.map((l) => l[theirs])).order('display_name'))
      return rows.map((r) => toProfile(r, meId))
    },
    async updateProfile({ displayName, username, bio }) {
      const { error } = await sb.from('profiles').update({ display_name: displayName.trim(), username, bio: bio.trim() }).eq('id', meId)
      if (error?.code === '23505') throw new Error(`@${username} is taken.`)
      if (error?.code === '23514') throw new Error('Handles are 2 to 20 lowercase letters or numbers, names up to 60 characters, bios up to 200.')
      if (error) throw new Error(error.message)
      return toProfile(check(await sb.from('profile_stats').select('*').eq('id', meId).single()), meId)
    },
    // Drafts: one row per person, saved as they type. The database removes it on publish.
    async getDraft() {
      const row = check(await sb.from('drafts').select('body').eq('author_id', meId).maybeSingle())
      return row?.body || ''
    },
    async saveDraft(body) {
      check(body.trim()
        ? await sb.from('drafts').upsert({ author_id: meId, body, updated_at: new Date().toISOString() })
        : await sb.from('drafts').delete().eq('author_id', meId))
    },
    // The colour mode is part of the account, so it follows the person to any device.
    async setColorMode(mode) { check(await sb.from('profiles').update({ color_mode: mode }).eq('id', meId)) },
    async setFollow(userId, on) {
      check(on
        ? await sb.from('follows').upsert({ follower_id: meId, following_id: userId })
        : await sb.from('follows').delete().eq('follower_id', meId).eq('following_id', userId))
    },
  }
}
