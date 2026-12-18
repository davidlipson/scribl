// Demo mode: the same API as supabase.js, backed by sample data in memory.
// Nothing is saved; a reload starts over. It enforces the rules the database
// does (who can read what, follow requests, notifications, time zones).
import * as seed from './seed.js'
import { addDays, countWords, MIN_WORDS, MAX_WORDS } from '../lib/util.js'
import { plainText, mentionedHandles } from '../lib/rich.js'

// The date right now in a time zone, as 'YYYY-MM-DD'.
const dayIn = (timeZone, date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
const knownZone = (tz) => { try { dayIn(tz); return typeof tz === 'string' && !!tz } catch { return false } }
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Toronto'
// When a post was written, on the clock of the place it was written: '9:19 AM EST'.
const zoneName = (tz, createdAt) => {
  if (!tz || !createdAt) return null
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(createdAt))
  } catch { return null }
}
const HOUR = 3600000

export const DEMO_LOGIN = { email: 'noor@scribl.example', password: 'writing-daily' }

export function createMockApi() {
  const users = seed.users.map((u) => ({ ...u, avatarUrl: null, colorMode: u.colorMode || 'default', onboarded: true }))
  const byName = Object.fromEntries(users.map((u) => [u.username, u]))
  const byId = Object.fromEntries(users.map((u) => [u.id, u]))
  const noorId = users[0].id

  const posts = seed.posts.map((p, i) => ({
    id: `p${i + 1}`, authorId: byName[p.author].id, body: p.body, tz: byName[p.author].timezone, offset: p.offset, time: p.time,
  }))
  // Sample posts are dated back from Noor's today, so her feed starts at "Today".
  const placeSamplePosts = (today) => {
    for (const p of posts) if (p.offset != null) { p.day = addDays(today, -p.offset); p.createdAt = `${p.day}T${p.time}:00` }
  }
  placeSamplePosts(dayIn(users[0].timezone))

  // 'follower>followed' -> { status: 'pending' | 'accepted', createdAt }
  const follows = new Map()
  const startedAt = Date.now()
  Object.entries(seed.follows).forEach(([a, list]) => list.forEach((b) => {
    follows.set(`${byName[a].id}>${byName[b].id}`, { status: 'accepted', createdAt: startedAt - (30 * 24 - follows.size) * HOUR })
  }))
  seed.requests.forEach(([a, b], n) => {
    follows.set(`${byName[a].id}>${byName[b].id}`, { status: 'pending', createdAt: startedAt - (2 + n) * HOUR })
  })
  const hearts = new Set()
  seed.posts.forEach((p, i) => users.forEach((u, j) => {
    if (u.username !== p.author && seed.seedHearted(i, j)) hearts.add(`p${i + 1}|${u.id}`)
  }))
  const comments = seed.comments.map(([i, who, body], n) => ({
    id: `c${n + 1}`, postId: `p${i + 1}`, authorId: byName[who].id, body,
    createdAt: new Date(startedAt - (seed.comments.length - n) * 7 * 60000).toISOString(),
  }))
  const notifications = []

  const drafts = {}
  // email -> { id, password }. Noor is the one seeded person you can sign in as.
  const logins = new Map([[DEMO_LOGIN.email, { id: noorId, password: DEMO_LOGIN.password }]])
  const recoveryListeners = new Set()
  let dailyEmail = true
  let nextId = 1000 // ids for things made in this session (deleting must not free up an id)
  let meId = noorId
  let wroteHere = false
  const listeners = new Set()
  const wait = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 90))
  const announce = (user) => listeners.forEach((cb) => cb(user))
  const drop = (list, test) => { for (let n = list.length - 1; n >= 0; n--) if (test(list[n])) list.splice(n, 1) }

  // ---- who follows whom, and who can read what

  const accepted = (a, b) => follows.get(`${a}>${b}`)?.status === 'accepted'
  const followState = (id) => {
    const link = meId && follows.get(`${meId}>${id}`)
    return !link ? 'none' : link.status === 'pending' ? 'requested' : 'following'
  }
  // You can read your own posts, posts by people you follow, and posts by anyone whose account is public.
  const readable = (authorId) => !!meId && (authorId === meId || accepted(meId, authorId) || !byId[authorId]?.isPrivate)
  const countLinks = (test) => { let n = 0; for (const [k, v] of follows) if (v.status === 'accepted' && test(k)) n++; return n }
  const streakOf = (u) => {
    const days = new Set(posts.filter((p) => p.authorId === u.id).map((p) => p.day))
    let day = dayIn(u.timezone)
    if (!days.has(day)) day = addDays(day, -1) // today's post may still be to come
    let n = 0
    while (days.has(day)) { n++; day = addDays(day, -1) }
    return n
  }

  // Every person the API returns is built here.
  const profile = (u) => {
    if (!u) return null
    const isMe = u.id === meId
    const state = followState(u.id)
    const canRead = isMe || state === 'following' || !u.isPrivate
    return {
      id: u.id, username: u.username, displayName: u.displayName, bio: u.bio, avatarUrl: u.avatarUrl, colorMode: u.colorMode,
      followerCount: countLinks((k) => k.endsWith('>' + u.id)),
      followingCount: countLinks((k) => k.startsWith(u.id + '>')),
      // Like the database: what you cannot read you cannot count either.
      postCount: canRead ? posts.filter((p) => p.authorId === u.id).length : 0,
      isMe, isPrivate: u.isPrivate, timezone: u.timezone, onboarded: u.onboarded,
      streak: canRead ? streakOf(u) : 0,
      followState: state, followedByMe: state === 'following', followsMe: !!meId && accepted(u.id, meId), canRead,
      isAdmin: isMe && !!u.isAdmin,
    }
  }
  // So the demo has a full day to leaf through: everyone who has not written
  // today has their latest post moved to today.
  { let k = 0
    for (const u of users) {
      if (u.id === noorId || posts.some((p) => p.authorId === u.id && p.day === dayIn(byId[noorId].timezone))) continue
      const latest = posts.filter((p) => p.authorId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
      if (latest) { latest.offset = 0; latest.time = `0${8 - (k % 3)}:${10 + 7 * (k++ % 6)}`; latest.day = dayIn(byId[noorId].timezone); latest.createdAt = `${latest.day}T${latest.time}:00` }
    } }
  // ---- the daily photo
  // Sample pictures: every past day has one, the next two days are lined up,
  // and three are waiting to be chosen. In the demo Noor is the admin.
  byId[noorId].isAdmin = true
  const demoToday = dayIn(byId[noorId].timezone)
  const pic = (name, w, h, by) => ({ url: `./demo/${name}.webp`, width: w, height: h, credit: byName[by]?.displayName || '', submitterId: byName[by]?.id || null })
  const used = [pic('dusk', 1600, 1067, 'ines'), pic('shore', 1400, 933, 'maya'), pic('pines', 1200, 1600, 'theo'), pic('field', 1400, 933, 'priya'), pic('canyon', 1400, 933, 'sam')]
  const submissions = [] // { id, submitterId, url, width, height, credit, status: 'pending' | 'declined', createdAt }
  const schedule = new Map() // day -> submission id
  const addSubmission = (p, status = 'pending') => { const s = { id: `s${++nextId}`, status, createdAt: new Date(startedAt - submissions.length * HOUR * 7).toISOString(), ...p }; submissions.push(s); return s }
  for (let back = 0; back <= 45; back++) schedule.set(addDays(demoToday, -back), addSubmission(used[back % used.length]).id)
  schedule.set(addDays(demoToday, 1), addSubmission(pic('dunes', 1400, 933, 'maya')).id)
  schedule.set(addDays(demoToday, 2), addSubmission(pic('night', 1400, 933, 'ines')).id)
  addSubmission(pic('snow', 1400, 933, 'theo')); addSubmission(pic('field', 1400, 933, 'omar')); addSubmission(pic('shore', 1400, 933, 'priya'))
  const dayOfSubmission = (id) => { for (const [day, sid] of schedule) if (sid === id) return day; return null }
  const dailyPhoto = (day) => { const s = submissions.find((x) => x.id === schedule.get(day)); return s ? { url: s.url, width: s.width, height: s.height, credit: s.credit } : null }
  const shapeSubmission = (s) => {
    const day = dayOfSubmission(s.id)
    return { id: s.id, url: s.url, width: s.width, height: s.height, credit: s.credit, createdAt: s.createdAt, by: profile(byId[s.submitterId]), day,
      state: s.status === 'declined' ? 'declined' : !day ? 'waiting' : day <= dayIn(byId[meId].timezone) ? 'used' : 'scheduled' }
  }
  const adminOnly = () => { if (!byId[meId]?.isAdmin) throw new Error('Only an admin can do that.') }
  const shape = (p) => ({
    id: p.id, day: p.day, body: p.body, createdAt: p.createdAt, postedFrom: zoneName(p.tz, p.createdAt),
    photo: dailyPhoto(p.day), // the photo of the day it was written to
    author: profile(byId[p.authorId]),
    heartCount: [...hearts].filter((k) => k.startsWith(p.id + '|')).length,
    commentCount: comments.filter((c) => c.postId === p.id).length,
    heartedByMe: hearts.has(`${p.id}|${meId}`),
  })
  const shapeComment = (c) => ({ id: c.id, body: c.body, createdAt: c.createdAt, author: profile(byId[c.authorId]) })
  const readablePost = (postId) => {
    const p = posts.find((x) => x.id === postId)
    return p && readable(p.authorId) ? p : null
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
      if (!readable(p.authorId)) return false
      // 'following' is you and the people you follow; 'everyone' adds every public account.
      if (scope === 'following') return p.authorId === meId || accepted(meId, p.authorId)
      return scope === 'user' ? byId[p.authorId].username === username : true
    })
    .sort((a, b) => (a.day === b.day ? b.createdAt.localeCompare(a.createdAt) : b.day.localeCompare(a.day)))

  // ---- notifications: never for something you did to yourself

  // Tagging: everyone named as @handle in `body` who can read the post is told, once per post.
  const notifyMentions = (body, post, skip, actorId = meId, at) => {
    for (const handle of mentionedHandles(body).slice(0, 10)) {
      const u = byName[handle]
      if (!u || u.id === actorId || u.id === skip) continue
      if (u.id !== post.authorId && !accepted(u.id, post.authorId)) continue
      if (notifications.some((n) => n.kind === 'mention' && n.recipientId === u.id && n.actorId === actorId && n.postId === post.id)) continue
      notify(u.id, 'mention', post.id, actorId, at)
    }
  }
  const notify = (recipientId, kind, postId = null, actorId = meId, at = Date.now()) => {
    if (recipientId === actorId) return
    notifications.push({ id: `n${++nextId}`, recipientId, actorId, kind, postId, createdAt: new Date(at).toISOString(), read: false })
  }
  const dropRequestNote = (followerId, followedId) =>
    drop(notifications, (n) => n.kind === 'follow_request' && n.actorId === followerId && n.recipientId === followedId)
  const accept = (followerId, followedId) => {
    follows.get(`${followerId}>${followedId}`).status = 'accepted'
    dropRequestNote(followerId, followedId)
    notify(followerId, 'request_accepted', null, followedId)
  }
  const unlink = (followerId, followedId) => {
    follows.delete(`${followerId}>${followedId}`)
    dropRequestNote(followerId, followedId)
  }
  const removePost = (postId) => {
    drop(posts, (p) => p.id === postId)
    for (const k of [...hearts]) if (k.startsWith(postId + '|')) hearts.delete(k)
    drop(comments, (c) => c.postId === postId)
    drop(notifications, (n) => n.postId === postId)
  }

  // Noor's sample notifications, newest first: what others did on her posts,
  // Omar's request, then the people who follow her. The first three are unread.
  const seedNotifications = () => {
    const onPosts = posts.filter((p) => p.authorId === noorId).sort((a, b) => a.offset - b.offset).flatMap((p) => [
      ...[...hearts].map((k) => k.split('|')).filter(([id, who]) => id === p.id && accepted(who, noorId)).slice(0, 2).map(([, who]) => ['heart', who, p.id]),
      ...comments.filter((c) => c.postId === p.id).map((c) => ['comment', c.authorId, p.id]),
    ])
    const asked = [...follows].filter(([k, v]) => v.status === 'pending' && k.endsWith('>' + noorId)).map(([k]) => ['follow_request', k.split('>')[0], null])
    const followers = [...follows].filter(([k, v]) => v.status === 'accepted' && k.endsWith('>' + noorId)).map(([k]) => ['follow', k.split('>')[0], null])
    const recent = [0.4, 2, 5]
    ;[...onPosts.slice(0, 1), ...asked, ...onPosts.slice(1), ...followers].forEach(([kind, actorId, postId], i) => {
      notify(noorId, kind, postId, actorId, startedAt - (recent[i] ?? 9 + (i - 3) * 5) * HOUR)
      notifications[notifications.length - 1].read = i >= 3
    })
  }
  seedNotifications()
  // One sample tag: Theo names Noor under Inês's post.
  { const c = comments.find((x) => x.body.includes('@noor')); const p = c && posts.find((x) => x.id === c.postId); if (p) { notifyMentions(c.body, p, p.authorId, c.authorId, startedAt - 1.2 * HOUR) } }

  // ---- accounts

  const newAccount = (email) => {
    let username = (email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '').replace(/scribl/g, '').slice(0, 16)) || 'writer'
    if (username.length < 2) username = 'writer'
    const base = username
    for (let n = 1; byName[username]; n++) username = `${base}${n}`
    const u = { id: `u${++nextId}`, username, displayName: username, bio: '', avatarUrl: null, colorMode: 'default',
      timezone: browserZone(), isPrivate: false, onboarded: false }
    users.push(u); byName[username] = u; byId[u.id] = u
    return u
  }
  const validEmail = (email) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
  const saveProfile = ({ displayName, username, bio, isPrivate }, extra) => {
    const me = byId[meId]
    if (!/^[a-z0-9]{2,20}$/.test(username)) throw new Error('Handles are 2 to 20 lowercase letters or numbers.')
    if (username !== me.username && username.includes('scribl')) throw new Error('Handles cannot include "scribl". Choose another.')
    if (username !== me.username && byName[username]) throw new Error(`@${username} is taken.`)
    if (!displayName.trim()) throw new Error('Add a name.')
    delete byName[me.username]
    Object.assign(me, { displayName: displayName.trim(), username }, extra)
    if (bio != null) me.bio = bio.trim()
    byName[username] = me
    if (isPrivate != null) {
      const opened = me.isPrivate && !isPrivate
      me.isPrivate = !!isPrivate
      // Going public lets in everyone who was waiting.
      if (opened) for (const [k, v] of [...follows]) if (v.status === 'pending' && k.endsWith('>' + me.id)) accept(k.split('>')[0], me.id)
    }
    const updated = profile(me)
    announce(updated)
    return updated
  }

  return {
    getUser: () => wait(meId ? profile(byId[meId]) : null),
    onAuthChange(cb) { listeners.add(cb); return () => listeners.delete(cb) },
    async signIn({ email, password }) {
      await wait()
      const login = logins.get(email.toLowerCase())
      if (!login || login.password !== password || !byId[login.id]) throw new Error('Wrong email or password.')
      meId = login.id
      announce(profile(byId[meId]))
    },
    async signUp({ email, password }) {
      await wait()
      const key = email.toLowerCase()
      if (!validEmail(key)) throw new Error('That does not look like an email address.')
      if (password.length < 8) throw new Error('Use at least 8 characters for your password.')
      if (logins.has(key) && byId[logins.get(key).id]) throw new Error('That email already has an account. Sign in instead.')
      const u = newAccount(key)
      logins.set(key, { id: u.id, password })
      meId = u.id
      announce(profile(u))
      return { needsConfirmation: false } // the demo has no email to confirm
    },
    async resendConfirmation() { await wait() },
    async requestPasswordReset(email) { await wait(); if (!validEmail(email.toLowerCase())) throw new Error('That does not look like an email address.') },
    onPasswordRecovery(cb) { recoveryListeners.add(cb); return () => recoveryListeners.delete(cb) },
    // Demo only: stands in for clicking the link in the reset email.
    async demoOpenResetLink(email) {
      const login = logins.get(email.toLowerCase())
      if (!login || !byId[login.id]) throw new Error('No account uses that email.')
      meId = login.id
      announce(profile(byId[meId]))
      recoveryListeners.forEach((cb) => cb())
    },
    async updatePassword(password) {
      await wait()
      if (password.length < 8) throw new Error('Use at least 8 characters.')
      for (const login of logins.values()) if (login.id === meId) login.password = password
    },
    async signOut() { meId = null; announce(null) },
    // The daily email summary. The demo sends no email; it only remembers the switch.
    getDailyEmail: () => wait(dailyEmail),
    setDailyEmail: (on) => wait(void (dailyEmail = on)),
    unsubscribeDailyEmail: () => wait(true),
    async deleteAccount() {
      const id = meId
      for (const p of posts.filter((x) => x.authorId === id)) removePost(p.id)
      for (const k of [...follows.keys()]) if (k.split('>').includes(id)) follows.delete(k)
      for (const k of [...hearts]) if (k.endsWith('|' + id)) hearts.delete(k)
      drop(comments, (c) => c.authorId === id)
      drop(notifications, (n) => n.recipientId === id || n.actorId === id)
      delete drafts[id]
      delete byName[byId[id].username]
      delete byId[id]
      drop(users, (u) => u.id === id)
      meId = null
      announce(null)
    },

    today() {
      const me = byId[meId]
      const day = dayIn(me.timezone)
      return wait({ day, hasPosted: posts.some((p) => p.authorId === meId && p.day === day), timezone: me.timezone, streak: streakOf(me), photo: dailyPhoto(day) })
    },

    // ---- photos for the days
    dayPhoto: (day) => wait(dailyPhoto(day)), // the photo of one day, or null
    async submitPhoto({ photo, credit }) {
      if (submissions.filter((s) => s.submitterId === meId && s.status === 'pending' && !dayOfSubmission(s.id)).length >= 5) throw new Error('You have five photos waiting already. Once one is chosen you can send another.')
      const s = { id: `s${++nextId}`, submitterId: meId, url: URL.createObjectURL(photo.blob), width: photo.width, height: photo.height, credit: (credit || '').trim().slice(0, 60), status: 'pending', createdAt: new Date().toISOString() }
      submissions.push(s)
      return wait() // nothing comes back: only an admin sees what was sent
    },
    // Admin: the photos waiting to be chosen (oldest first), and the days from `from` on.
    async listPhotoPool() { adminOnly(); return wait(submissions.filter((s) => s.status === 'pending' && !dayOfSubmission(s.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(shapeSubmission)) },
    async listPhotoSchedule({ from, days = 14 }) {
      adminOnly()
      return wait(Array.from({ length: days }, (_, n) => { const day = addDays(from, n); const s = submissions.find((x) => x.id === schedule.get(day)); return { day, photo: s ? shapeSubmission(s) : null } }))
    },
    async schedulePhoto(id, day) {
      adminOnly()
      if (schedule.has(day)) throw new Error('That day already has a photo.')
      if (dayOfSubmission(id)) throw new Error('That photo already has a day.')
      schedule.set(day, id)
      return wait()
    },
    async unschedulePhoto(day) { adminOnly(); schedule.delete(day); return wait() },
    async declinePhoto(id) { adminOnly(); const s = submissions.find((x) => x.id === id); if (s && !dayOfSubmission(id)) s.status = 'declined'; return wait() },
    async setTimezone(tz) {
      const me = byId[meId]
      if (!me) return
      if (!knownZone(tz)) throw new Error('That time zone is not one we know.')
      me.timezone = tz
      // Keep the sample feed starting at Noor's "Today" wherever the demo is opened.
      if (meId === noorId && !wroteHere) placeSamplePosts(dayIn(tz))
    },

    listPosts({ scope, username, author, day, month, query, page = 1, pageSize = 9 }) {
      const all = select({ scope, username, author, day, month, query })
      return wait({ posts: all.slice((page - 1) * pageSize, page * pageSize).map(shape), total: all.length })
    },
    postDays({ scope, username, from, to }) {
      return wait([...new Set(select({ scope, username }).filter((p) => p.day >= from && p.day <= to).map((p) => p.day))])
    },
    getPost(postId) {
      const p = readablePost(postId)
      return wait(p ? shape(p) : null)
    },
    // The demo keeps a photo in memory only, for as long as the page is open.
    async createPost({ body, photo }) {
      const me = byId[meId]
      const day = dayIn(me.timezone)
      const n = countWords(plainText(body))
      if (n < MIN_WORDS || n > MAX_WORDS) throw new Error(`Posts are ${MIN_WORDS} to ${MAX_WORDS} words. This one is ${n}.`)
      if (posts.some((p) => p.authorId === meId && p.day === day)) throw new Error('You already posted today. Come back tomorrow.')
      const post = { id: `p${++nextId}`, authorId: meId, day, tz: me.timezone, createdAt: new Date().toISOString(), body: body.replace(/^(\s*\n)+/, '').trimEnd() }
      posts.push(post)
      notifyMentions(post.body, post, null)
      wroteHere = true
      delete drafts[meId]
      return wait(shape(post))
    },

    async deletePost(postId) {
      if (!posts.some((p) => p.id === postId && p.authorId === meId)) throw new Error('You can only delete your own posts.')
      removePost(postId)
    },
    async deleteComment(commentId) {
      const i = comments.findIndex((c) => c.id === commentId && c.authorId === meId)
      if (i < 0) throw new Error('You can only delete your own comments.')
      comments.splice(i, 1)
    },
    async setHeart(postId, on) {
      const p = readablePost(postId)
      if (!p) throw new Error('Follow this person to heart their posts.')
      const k = `${postId}|${meId}`
      if (on && !hearts.has(k)) notify(p.authorId, 'heart', postId)
      on ? hearts.add(k) : hearts.delete(k)
    },
    // Everyone who hearted a post you can read, for the list on your own posts.
    listHearts: (postId) => wait(readablePost(postId)
      ? [...hearts].map((k) => k.split('|')).filter(([id, who]) => id === postId && byId[who]).map(([, who]) => profile(byId[who])).reverse() : []),
    listComments: (postId) => wait(readablePost(postId) ? comments.filter((c) => c.postId === postId).map(shapeComment) : []),
    async addComment(postId, body) {
      const p = readablePost(postId)
      if (!p) throw new Error('Follow this person to comment on their posts.')
      const c = { id: `c${++nextId}`, postId, authorId: meId, body: body.trim(), createdAt: new Date().toISOString() }
      comments.push(c)
      notify(p.authorId, 'comment', postId)
      notifyMentions(c.body, p, p.authorId)
      return shapeComment(c)
    },

    // Anyone can be found by name or handle, whether or not you follow them.
    searchPeople(query) {
      const q = query.trim().toLowerCase()
      if (!q) return wait([])
      return wait(users.filter((u) => u.displayName.toLowerCase().includes(q) || u.username.includes(q)).slice(0, 6).map(profile))
    },
    getProfile: (username) => wait(profile(byName[username])),
    listPeople(username, kind) {
      const u = byName[username]
      if (!u) return wait([])
      const ids = [...follows].filter(([, v]) => v.status === 'accepted').map(([k]) => k.split('>'))
        .filter(([a, b]) => (kind === 'followers' ? b === u.id : a === u.id)).map(([a, b]) => (kind === 'followers' ? a : b))
      return wait(ids.map((id) => profile(byId[id])))
    },
    async updateProfile({ displayName, username, bio, isPrivate, avatar }) {
      const extra = avatar === undefined ? undefined : { avatarUrl: avatar ? URL.createObjectURL(avatar.blob) : null }
      return saveProfile({ displayName, username, bio: bio ?? '', isPrivate }, extra)
    },
    async completeOnboarding({ displayName, username, isPrivate }) {
      return saveProfile({ displayName, username, isPrivate: !!isPrivate }, { onboarded: true })
    },
    // Drafts: one per person, saved as they type, gone once they publish.
    getDraft: () => wait(drafts[meId] || ''),
    async saveDraft(body) { if (body.trim()) drafts[meId] = body; else delete drafts[meId] },
    async setColorMode(mode) { byId[meId].colorMode = mode },

    // Following a private account asks first; it counts once they approve.
    async setFollow(userId, on) {
      const them = byId[userId]
      if (!on || !them) { unlink(meId, userId); return 'none' }
      if (userId === meId) throw new Error('You cannot follow yourself.')
      if (!follows.has(`${meId}>${userId}`)) {
        follows.set(`${meId}>${userId}`, { status: them.isPrivate ? 'pending' : 'accepted', createdAt: Date.now() })
        notify(userId, them.isPrivate ? 'follow_request' : 'follow')
      }
      return followState(userId)
    },
    listRequests() {
      return wait([...follows].filter(([k, v]) => v.status === 'pending' && k.endsWith('>' + meId))
        .sort((a, b) => b[1].createdAt - a[1].createdAt).map(([k]) => profile(byId[k.split('>')[0]])))
    },
    async answerRequest(userId, yes) {
      if (follows.get(`${userId}>${meId}`)?.status !== 'pending') return
      yes ? accept(userId, meId) : unlink(userId, meId)
    },
    async removeFollower(userId) { unlink(userId, meId) },

    listNotifications() {
      return wait(notifications.filter((n) => n.recipientId === meId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30).map((n) => {
          const body = n.postId && plainText(posts.find((p) => p.id === n.postId)?.body).replace(/\s+/g, ' ')
          return { id: n.id, kind: n.kind, createdAt: n.createdAt, read: n.read, actor: profile(byId[n.actorId]), postId: n.postId, postAuthor: byId[posts.find((p) => p.id === n.postId)?.authorId]?.username || null,
            postExcerpt: body ? (body.length > 60 ? body.slice(0, 60).trimEnd() + '…' : body) : null }
        }))
    },
    unreadCount: () => wait(notifications.filter((n) => n.recipientId === meId && !n.read).length),
    async markNotificationsRead() { for (const n of notifications) if (n.recipientId === meId) n.read = true },
  }
}
