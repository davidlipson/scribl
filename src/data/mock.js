// Demo mode: the same API as supabase.js, backed by sample data in memory.
// Nothing is saved; a reload starts over.
import * as seed from './seed.js'
import { localDay, addDays, countWords, MIN_WORDS, MAX_WORDS } from '../lib/util.js'

export function createMockApi() {
  const today = localDay()
  const users = seed.users.map((u) => ({ ...u, avatarUrl: null }))
  const byName = Object.fromEntries(users.map((u) => [u.username, u]))
  const byId = Object.fromEntries(users.map((u) => [u.id, u]))

  const posts = seed.posts.map((p, i) => {
    const day = addDays(today, -p.offset)
    return { id: `p${i + 1}`, authorId: byName[p.author].id, day, createdAt: `${day}T${p.time}:00`, body: p.body }
  })
  const follows = new Set(Object.entries(seed.follows).flatMap(([a, list]) => list.map((b) => `${byName[a].id}>${byName[b].id}`)))
  const hearts = new Set()
  seed.posts.forEach((p, i) => users.forEach((u, j) => {
    if (u.username !== p.author && seed.seedHearted(i, j)) hearts.add(`p${i + 1}|${u.id}`)
  }))
  const comments = seed.comments.map(([i, who, body], n) => ({
    id: `c${n + 1}`, postId: `p${i + 1}`, authorId: byName[who].id, body,
    createdAt: new Date(Date.now() - (seed.comments.length - n) * 7 * 60000).toISOString(),
  }))

  const drafts = {}
  let nextId = 1000 // ids for things made in this session (deleting must not free up an id)
  let meId = users[0].id
  const listeners = new Set()
  const wait = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 90))

  const count = (set, test) => { let n = 0; for (const k of set) if (test(k)) n++; return n }
  const profile = (u) => u && ({
    id: u.id, username: u.username, displayName: u.displayName, bio: u.bio, avatarUrl: u.avatarUrl, colorMode: u.colorMode,
    followerCount: count(follows, (k) => k.endsWith('>' + u.id)),
    followingCount: count(follows, (k) => k.startsWith(u.id + '>')),
    postCount: posts.filter((p) => p.authorId === u.id).length,
    followedByMe: follows.has(`${meId}>${u.id}`),
    isMe: u.id === meId,
  })
  const shape = (p) => {
    return {
      id: p.id, day: p.day, body: p.body, createdAt: p.createdAt,
      author: profile(byId[p.authorId]),
      heartCount: count(hearts, (k) => k.startsWith(p.id + '|')),
      commentCount: comments.filter((c) => c.postId === p.id).length,
      heartedByMe: hearts.has(`${p.id}|${meId}`),
    }
  }
  const select = ({ scope, username, author, day, month, query }) => posts
    .filter((p) => {
      if (author && byId[p.authorId].username !== author) return false
      if (month && !p.day.startsWith(month)) return false
      if (query) {
        const a = byId[p.authorId]
        // On a profile everything is by one person, so only the text is searched.
        const fields = scope === 'user' ? [p.body] : [p.body, a.displayName, a.username]
        if (!fields.some((s) => s.toLowerCase().includes(query.toLowerCase()))) return false
      }
      if (day && p.day !== day) return false
      // You only ever see your own posts and posts by people you follow.
      if (p.authorId !== meId && !follows.has(`${meId}>${p.authorId}`)) return false
      return scope === 'user' ? byId[p.authorId].username === username : true
    })
    .sort((a, b) => (a.day === b.day ? b.createdAt.localeCompare(a.createdAt) : b.day.localeCompare(a.day)))

  return {
    providers: ['google', 'apple'],

    getUser: () => wait(meId ? profile(byId[meId]) : null),
    onAuthChange(cb) { listeners.add(cb); return () => listeners.delete(cb) },
    async signIn() { meId = users[0].id; listeners.forEach((cb) => cb(profile(byId[meId]))) },
    async signOut() { meId = null; listeners.forEach((cb) => cb(null)) },

    today: () => wait({ day: today, hasPosted: posts.some((p) => p.authorId === meId && p.day === today) }),

    listPosts({ scope, username, author, day, month, query, page = 1, pageSize = 9 }) {
      const all = select({ scope, username, author, day, month, query })
      return wait({ posts: all.slice((page - 1) * pageSize, page * pageSize).map(shape), total: all.length })
    },
    postDays({ scope, username, from, to }) {
      return wait([...new Set(select({ scope, username }).filter((p) => p.day >= from && p.day <= to).map((p) => p.day))])
    },
    async createPost({ body }) {
      const n = countWords(body)
      if (n < MIN_WORDS || n > MAX_WORDS) throw new Error(`Posts are ${MIN_WORDS} to ${MAX_WORDS} words. This one is ${n}.`)
      if (posts.some((p) => p.authorId === meId && p.day === today)) throw new Error('You already posted today. Come back tomorrow.')
      const post = { id: `p${++nextId}`, authorId: meId, day: today, createdAt: new Date().toISOString(), body: body.trim() }
      posts.push(post)
      delete drafts[meId]
      return wait(shape(post))
    },

    async deletePost(postId) {
      const i = posts.findIndex((p) => p.id === postId && p.authorId === meId)
      if (i < 0) throw new Error('You can only delete your own posts.')
      posts.splice(i, 1)
      for (const k of [...hearts]) if (k.startsWith(postId + '|')) hearts.delete(k)
      for (let n = comments.length - 1; n >= 0; n--) if (comments[n].postId === postId) comments.splice(n, 1)
    },
    async deleteComment(commentId) {
      const i = comments.findIndex((c) => c.id === commentId && c.authorId === meId)
      if (i < 0) throw new Error('You can only delete your own comments.')
      comments.splice(i, 1)
    },
    async setHeart(postId, on) { const k = `${postId}|${meId}`; on ? hearts.add(k) : hearts.delete(k) },
    listComments: (postId) => wait(comments.filter((c) => c.postId === postId).map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt, author: profile(byId[c.authorId]) }))),
    async addComment(postId, body) {
      const c = { id: `c${++nextId}`, postId, authorId: meId, body: body.trim(), createdAt: new Date().toISOString() }
      comments.push(c)
      return { id: c.id, body: c.body, createdAt: c.createdAt, author: profile(byId[meId]) }
    },

    // Anyone can be found by name or handle, whether or not you follow them.
    searchPeople(query) {
      const q = query.trim().toLowerCase()
      if (!q) return wait([])
      return wait(users.filter((u) => u.displayName.toLowerCase().includes(q) || u.username.includes(q)).slice(0, 6).map(profile))
    },
    getProfile: (username) => wait(profile(byName[username]) || null),
    listPeople(username, kind) {
      const u = byName[username]
      if (!u) return wait([])
      const ids = [...follows].map((k) => k.split('>')).filter(([a, b]) => (kind === 'followers' ? b === u.id : a === u.id)).map(([a, b]) => (kind === 'followers' ? a : b))
      return wait(ids.map((id) => profile(byId[id])))
    },
    async updateProfile({ displayName, username, bio }) {
      const me = byId[meId]
      if (!/^[a-z0-9]{2,20}$/.test(username)) throw new Error('Handles are 2 to 20 lowercase letters or numbers.')
      if (username !== me.username && byName[username]) throw new Error(`@${username} is taken.`)
      if (!displayName.trim()) throw new Error('Add a name.')
      delete byName[me.username]
      Object.assign(me, { displayName: displayName.trim(), username, bio: bio.trim() })
      byName[username] = me
      const updated = profile(me)
      listeners.forEach((cb) => cb(updated))
      return updated
    },
    // Drafts: one per person, saved as they type, gone once they publish.
    getDraft: () => wait(drafts[meId] || ''),
    async saveDraft(body) { if (body.trim()) drafts[meId] = body; else delete drafts[meId] },
    async setColorMode(mode) { byId[meId].colorMode = mode },
    async setFollow(userId, on) { const k = `${meId}>${userId}`; on ? follows.add(k) : follows.delete(k) },
  }
}
