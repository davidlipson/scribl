import { plainText } from '../lib/rich.js'
// The real backend. Tables, views and functions are in supabase/migrations.
import { createClient } from '@supabase/supabase-js'

// Every person the API returns is built here, from a profile_stats row.
const toProfile = (r, meId) => {
  if (!r) return null
  const isMe = r.id === meId
  const followState = ['requested', 'following'].includes(r.follow_state) ? r.follow_state : 'none'
  return {
    id: r.id, username: r.username, displayName: r.display_name, bio: r.bio || '', avatarUrl: r.avatar_url, colorMode: r.color_mode,
    followerCount: r.follower_count ?? 0, followingCount: r.following_count ?? 0, postCount: r.post_count ?? 0, isMe,
    isPrivate: !!r.is_private, timezone: r.timezone, onboarded: !!r.onboarded_at, streak: r.streak ?? 0,
    followState, followedByMe: followState === 'following', followsMe: !!r.follows_me,
    canRead: isMe || followState === 'following' || !r.is_private,
    isAdmin: !!r.is_admin,
  }
}
// When a post was written, on the clock of the place it was written: '9:19 AM EST'.
const zoneName = (tz, createdAt) => {
  if (!tz || !createdAt) return null
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(createdAt))
  } catch { return null }
}
const isUuid = (s) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s || '')
const check = ({ data, error, count }) => {
  if (error) {
    if (error.code === '23505' && /posts_author_id_day/.test(error.message)) throw new Error('You already posted today. Come back tomorrow.')
    if (error.code === '23514' && /body/.test(error.message)) throw new Error('Posts are 100 to 500 words.')
    throw new Error(error.message)
  }
  return count == null ? data : { data, count }
}

// Sign-in errors, in plain words.
const authError = (error) => {
  if (error.code === 'over_email_send_rate_limit' || /rate limit/i.test(error.message)) return new Error('Too many emails sent just now. Wait a few minutes and try again.')
  if (error.code === 'weak_password') return new Error('Choose a stronger password: at least 8 characters.')
  if (error.code === 'same_password') return new Error('That is already your password. Choose a different one.')
  if (error.code === 'validation_failed' || /invalid.*email|email.*invalid/i.test(error.message)) return new Error('That does not look like an email address.')
  return new Error(error.message)
}

export function createSupabaseApi(url, key) {
  const sb = createClient(url, key)
  let meId = null

  const stats = () => sb.from('profile_stats').select('*')
  const myProfile = async () => toProfile(check(await stats().eq('id', meId).maybeSingle()), meId)
  const loadMe = async (session) => {
    meId = session?.user?.id || null
    return meId ? myProfile() : null
  }
  // The full profiles for a set of ids, as a function from id to profile.
  const people = async (ids) => {
    const unique = [...new Set(ids)]
    const rows = unique.length ? check(await stats().in('id', unique)) : []
    const byId = new Map(rows.map((r) => [r.id, toProfile(r, meId)]))
    return (id) => byId.get(id) || null
  }
  // Post photos are private files: each one is shown through a short-lived
  // signed link, which Supabase only hands out for posts you can read. Links
  // are remembered for most of their hour so a photo is not fetched twice.
  const photoLinks = new Map() // path -> { url, until }
  const photoUrls = async (paths) => {
    const out = new Map(), need = [], now = Date.now()
    for (const p of new Set(paths)) {
      const hit = photoLinks.get(p)
      if (hit && hit.until > now) out.set(p, hit.url); else need.push(p)
    }
    if (need.length) {
      const { data } = await sb.storage.from('post-photos').createSignedUrls(need, 3600)
      for (const d of data || []) {
        if (!d.signedUrl) continue
        photoLinks.set(d.path, { url: d.signedUrl, until: now + 50 * 60 * 1000 })
        out.set(d.path, d.signedUrl)
      }
    }
    return out
  }
  // Every file in my folder of a bucket, except `keep`. Used when a profile
  // picture is replaced and when the account is deleted.
  const emptyMyFolder = async (bucket, keep) => {
    for (let round = 0; round < 20; round++) {
      const { data } = await sb.storage.from(bucket).list(meId, { limit: 100 })
      const names = (data || []).map((f) => `${meId}/${f.name}`).filter((n) => n !== keep)
      if (!names.length) return
      const { error } = await sb.storage.from(bucket).remove(names)
      if (error) return
    }
  }
  const upload = async (bucket, photo) => {
    const path = `${meId}/${crypto.randomUUID()}.${photo.ext}`
    // The name is never reused, so browsers and the CDN may keep the file for a year.
    const { error } = await sb.storage.from(bucket).upload(path, photo.blob, { contentType: photo.type, cacheControl: '31536000', upsert: false })
    if (error) throw new Error('The photo could not be uploaded. Try again.')
    return path
  }

  // ---- the daily photo. Submitted photos live in a public bucket.
  const promptUrl = (path) => sb.storage.from('prompt-photos').getPublicUrl(path).data.publicUrl
  const one = (x) => (Array.isArray(x) ? x[0] : x) || null
  const toSubmissions = async (rows, today) => {
    const person = await people(rows.map((r) => r.submitter_id).filter(Boolean))
    return rows.map((r) => {
      const day = one(r.daily_photos)?.day || null
      return { id: r.id, url: promptUrl(r.photo_path), width: r.photo_w, height: r.photo_h, credit: r.credit || '', createdAt: r.created_at,
        by: r.submitter_id ? person(r.submitter_id) : null, day, path: r.photo_path,
        state: r.status === 'declined' ? 'declined' : !day ? 'waiting' : day <= today ? 'used' : 'scheduled' }
    })
  }
  const myDay = async () => check(await sb.rpc('today_status')).day
  // You and the people you follow: what the "Following" feed is made of.
  const followingIds = async () => [meId, ...check(await sb.from('follows').select('following_id').eq('follower_id', meId).eq('status', 'accepted')).map((r) => r.following_id)]

  const toPosts = async (rows) => {
    const person = await people(rows.map((r) => r.author_id))
    return rows.map((r) => ({
      // The photo of the day the post was written to.
      photo: r.prompt_path ? { url: promptUrl(r.prompt_path), width: r.prompt_w, height: r.prompt_h, credit: r.prompt_credit || '' } : null,
      id: r.id, day: r.day, body: r.body, createdAt: r.created_at, postedFrom: zoneName(r.tz, r.created_at),
      author: person(r.author_id),
      heartCount: r.heart_count, commentCount: r.comment_count, heartedByMe: r.hearted_by_me,
    }))
  }
  const toComments = async (rows) => {
    const person = await people(rows.map((r) => r.author_id))
    return rows.map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, author: person(r.author_id) }))
  }
  // Row level security returns your own posts, posts by people you follow and posts by public
  // accounts. `ids` narrows that to a set of authors (the Following feed).
  const feed = ({ scope, username, author, day, month, query, ids }) => {
    let q = sb.from('feed_posts')
    return (select, opts) => {
      let s = q.select(select, opts)
      if (scope === 'user') s = s.eq('username', username)
      if (ids) s = s.in('author_id', ids)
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
  const saveProfile = async (fields, username) => {
    const { error } = await sb.from('profiles').update(fields).eq('id', meId)
    if (error?.code === '23505') throw new Error(`@${username} is taken.`)
    if (error?.code === 'SCRBL') throw new Error('Handles cannot include "scribl". Choose another.')
    if (error?.code === '23514') throw new Error('Handles are 2 to 20 lowercase letters or numbers, names up to 60 characters, bios up to 200.')
    if (error) throw new Error(error.message)
    return myProfile()
  }

  return {
    async getUser() { return loadMe((await sb.auth.getSession()).data.session) },
    onAuthChange(cb) {
      // Defer: calling Supabase from inside this callback can deadlock.
      const { data } = sb.auth.onAuthStateChange((_event, session) => setTimeout(() => loadMe(session).then(cb).catch(() => cb(null)), 0))
      return () => data.subscription.unsubscribe()
    },
    async signIn({ email, password }) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (!error) return
      if (error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message)) {
        throw Object.assign(new Error('Confirm your email first. Open the link we sent when you signed up.'), { code: 'unconfirmed' })
      }
      if (error.code === 'invalid_credentials' || /invalid login/i.test(error.message)) throw new Error('Wrong email or password.')
      throw authError(error)
    },
    // With "Confirm email" on (the default) there is no session until the link
    // in the email is opened, so this reports needsConfirmation.
    async signUp({ email, password }) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
      if (error) {
        if (error.code === 'user_already_exists' || /already registered/i.test(error.message)) throw new Error('That email already has an account. Sign in instead.')
        throw authError(error)
      }
      // Supabase answers an already-used address with a user that has no identities.
      if (data.user && data.user.identities && data.user.identities.length === 0) throw new Error('That email already has an account. Sign in instead.')
      return { needsConfirmation: !data.session }
    },
    async resendConfirmation(email) {
      const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: window.location.origin } })
      if (error) throw authError(error)
    },
    async requestPasswordReset(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
      if (error) throw authError(error)
    },
    // Fires when someone lands here from the link in a reset email. They are
    // signed in by that link; the app then asks for the new password.
    onPasswordRecovery(cb) {
      const { data } = sb.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') setTimeout(cb, 0) })
      return () => data.subscription.unsubscribe()
    },
    async updatePassword(password) {
      const { error } = await sb.auth.updateUser({ password })
      if (error) throw authError(error)
    },
    async signOut() { await sb.auth.signOut() },
    // Everything of mine goes with the account. The session is only dropped on
    // this device, because the server no longer knows it.
    // The daily email summary: on unless switched off.
    async getDailyEmail() {
      const row = check(await sb.from('email_prefs').select('daily_digest').eq('user_id', meId).maybeSingle())
      return row ? row.daily_digest : true
    },
    async setDailyEmail(on) { check(await sb.from('email_prefs').update({ daily_digest: on }).eq('user_id', meId)) },
    // From the link in an email: works without signing in. True if the link was good.
    async unsubscribeDailyEmail(token) { return !!check(await sb.rpc('unsubscribe_digest', { t: token })) },
    // Stored photos are not removed by the database, so they go first.
    async deleteAccount() {
      await emptyMyFolder('post-photos').catch(() => {})
      // Photos of mine that were never given a day go too; ones that were used stay, with their credit.
      const mine = await sb.from('photo_submissions').select('id, photo_path, daily_photos(day)').eq('submitter_id', meId)
      const unused = (mine.data || []).filter((r) => !one(r.daily_photos))
      if (unused.length) {
        await sb.from('photo_submissions').delete().in('id', unused.map((r) => r.id))
        await sb.storage.from('prompt-photos').remove(unused.map((r) => r.photo_path)).catch(() => {})
      }
      await emptyMyFolder('avatars').catch(() => {})
      check(await sb.rpc('delete_my_account'))
      await sb.auth.signOut({ scope: 'local' })
    },

    async today() {
      const [status, me] = await Promise.all([sb.rpc('today_status'), sb.from('profile_stats').select('streak').eq('id', meId).maybeSingle()])
      const s = check(status)
      const row = check(await sb.from('daily_photos').select('day, photo_submissions(photo_path, photo_w, photo_h, credit)').eq('day', s.day).maybeSingle())
      const p = one(row?.photo_submissions)
      return { day: s.day, hasPosted: s.has_posted, timezone: s.timezone, streak: check(me)?.streak ?? 0,
        photo: p ? { url: promptUrl(p.photo_path), width: p.photo_w, height: p.photo_h, credit: p.credit || '' } : null }
    },

    // ---- photos for the days
    async submitPhoto({ photo, credit }) {
      const path = await upload('prompt-photos', photo)
      try {
        const row = check(await sb.from('photo_submissions').insert({ submitter_id: meId, photo_path: path, photo_w: photo.width, photo_h: photo.height, credit: (credit || '').trim().slice(0, 60) }).select('*, daily_photos(day)').single())
        return (await toSubmissions([row], await myDay()))[0]
      } catch (e) {
        await sb.storage.from('prompt-photos').remove([path]).catch(() => {})
        throw e
      }
    },
    async listMyPhotos() {
      return toSubmissions(check(await sb.from('photo_submissions').select('*, daily_photos(day)').eq('submitter_id', meId).order('created_at', { ascending: false })), await myDay())
    },
    // Only a photo with no day can be removed; its file goes with it.
    async withdrawPhoto(id) {
      const row = check(await sb.from('photo_submissions').select('photo_path, submitter_id, daily_photos(day)').eq('id', id).maybeSingle())
      if (!row) return
      if (one(row.daily_photos)) throw new Error('A photo that has been given a day cannot be removed.')
      check(await sb.from('photo_submissions').delete().eq('id', id))
      if (row.submitter_id === meId) await sb.storage.from('prompt-photos').remove([row.photo_path]).catch(() => {})
    },
    // Admin: the photos waiting to be chosen (oldest first), and the days from `from` on.
    async listPhotoPool() {
      const rows = check(await sb.from('photo_submissions').select('*, daily_photos(day)').eq('status', 'pending').order('created_at').limit(200))
      return toSubmissions(rows.filter((r) => !one(r.daily_photos)), await myDay())
    },
    async listPhotoSchedule({ from, days = 14 }) {
      const to = new Date(`${from}T12:00:00Z`); to.setUTCDate(to.getUTCDate() + days - 1)
      const rows = check(await sb.from('daily_photos').select('day, photo_submissions(*)').gte('day', from).lte('day', to.toISOString().slice(0, 10)))
      const shaped = await toSubmissions(rows.map((r) => ({ ...one(r.photo_submissions), daily_photos: { day: r.day } })), await myDay())
      const byDay = new Map(shaped.map((s) => [s.day, s]))
      return Array.from({ length: days }, (_, n) => { const d = new Date(`${from}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); const day = d.toISOString().slice(0, 10); return { day, photo: byDay.get(day) || null } })
    },
    async schedulePhoto(id, day) {
      const r = await sb.from('daily_photos').insert({ day, submission_id: id, chosen_by: meId })
      if (r.error?.code === '23505') throw new Error('That day already has a photo, or that photo already has a day.')
      check(r)
    },
    async unschedulePhoto(day) { check(await sb.from('daily_photos').delete().eq('day', day)) },
    async declinePhoto(id) { check(await sb.from('photo_submissions').update({ status: 'declined' }).eq('id', id)) },
    async setTimezone(tz) { if (meId) check(await sb.rpc('set_my_timezone', { tz })) },

    async listPosts({ scope, username, author, day, month, query, page = 1, pageSize = 9 }) {
      const ids = scope === 'following' ? await followingIds() : null
      const { data, count } = check(await feed({ scope, username, author, day, month, query, ids })('*', { count: 'exact' })
        .order('day', { ascending: false }).order('created_at', { ascending: false })
        .range((page - 1) * pageSize, page * pageSize - 1))
      return { posts: await toPosts(data), total: count }
    },
    async postDays({ scope, username, from, to }) {
      const ids = scope === 'following' ? await followingIds() : null
      const rows = check(await feed({ scope, username, ids })('day').gte('day', from).lte('day', to))
      return [...new Set(rows.map((r) => r.day))]
    },
    // Null when there is no such post or it is by someone I do not follow.
    async getPost(postId) {
      if (!isUuid(postId)) return null
      const row = check(await sb.from('feed_posts').select('*').eq('id', postId).maybeSingle())
      return row ? (await toPosts([row]))[0] : null
    },
    // The database sets the day and the time zone from my profile.
    // `photo` (optional) is one already-shrunk picture from lib/photo.js.
    async createPost({ body, photo }) {
      const path = photo ? await upload('post-photos', photo) : null
      let row
      try {
        row = check(await sb.from('posts').insert({
          author_id: meId, body: body.replace(/^(\s*\n)+/, '').trimEnd(),
          ...(path ? { photo_path: path, photo_w: photo.width, photo_h: photo.height } : {}),
        }).select('id').single())
      } catch (e) {
        if (path) await sb.storage.from('post-photos').remove([path]).catch(() => {}) // no post, so no photo left behind
        throw e
      }
      return (await toPosts([check(await sb.from('feed_posts').select('*').eq('id', row.id).single())]))[0]
    },

    // Row level security only lets these remove your own rows. Deleting a
    // post takes its hearts and comments with it, and its photo file.
    async deletePost(postId) {
      const row = check(await sb.from('posts').select('photo_path').eq('id', postId).maybeSingle())
      check(await sb.from('posts').delete().eq('id', postId))
      if (row?.photo_path) { photoLinks.delete(row.photo_path); await sb.storage.from('post-photos').remove([row.photo_path]).catch(() => {}) }
    },
    async deleteComment(commentId) { check(await sb.from('comments').delete().eq('id', commentId)) },
    async setHeart(postId, on) {
      check(on
        ? await sb.from('hearts').upsert({ post_id: postId, user_id: meId }, { ignoreDuplicates: true })
        : await sb.from('hearts').delete().eq('post_id', postId).eq('user_id', meId))
    },
    // Everyone who hearted a post you can read, newest first.
    async listHearts(postId) {
      const hearts = check(await sb.from('hearts').select('user_id, created_at').eq('post_id', postId).order('created_at', { ascending: false }))
      if (!hearts.length) return []
      const rows = check(await stats().in('id', hearts.map((h) => h.user_id)))
      const byId = new Map(rows.map((r) => [r.id, toProfile(r, meId)]))
      return hearts.map((h) => byId.get(h.user_id)).filter(Boolean)
    },
    async listComments(postId) {
      return toComments(check(await sb.from('comments').select('id, body, created_at, author_id').eq('post_id', postId).order('created_at')))
    },
    async addComment(postId, body) {
      const row = check(await sb.from('comments').insert({ post_id: postId, author_id: meId, body: body.trim() })
        .select('id, body, created_at, author_id').single())
      return (await toComments([row]))[0]
    },

    // Anyone can be found by name or handle, whether or not you follow them.
    async searchPeople(query) {
      const q = query.replace(/[,()%*\\"]/g, ' ').trim()
      if (!q) return []
      const rows = check(await stats().or(`display_name.ilike.%${q}%,username.ilike.%${q}%`).order('display_name').limit(6))
      return rows.map((r) => toProfile(r, meId))
    },
    async getProfile(username) {
      return toProfile(check(await stats().eq('username', username).maybeSingle()), meId)
    },
    async listPeople(username, kind) {
      const target = check(await sb.from('profiles').select('id').eq('username', username).maybeSingle())
      if (!target) return []
      const [mine, theirs] = kind === 'followers' ? ['following_id', 'follower_id'] : ['follower_id', 'following_id']
      const links = check(await sb.from('follows').select(theirs).eq(mine, target.id).eq('status', 'accepted'))
      if (!links.length) return []
      const rows = check(await stats().in('id', links.map((l) => l[theirs])).order('display_name'))
      return rows.map((r) => toProfile(r, meId))
    },
    // `avatar`: leave out to keep the picture, null to remove it, or one
    // already-shrunk picture from lib/photo.js to replace it.
    async updateProfile({ displayName, username, bio, isPrivate, avatar }) {
      const fields = { display_name: displayName.trim(), username, bio: (bio ?? '').trim() }
      if (isPrivate != null) fields.is_private = !!isPrivate
      let path = null
      if (avatar) {
        path = await upload('avatars', avatar)
        fields.avatar_url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl
      } else if (avatar === null) fields.avatar_url = null
      let saved
      try { saved = await saveProfile(fields, username) } catch (e) {
        if (path) await sb.storage.from('avatars').remove([path]).catch(() => {})
        throw e
      }
      if (avatar !== undefined) await emptyMyFolder('avatars', path).catch(() => {}) // the old picture
      return saved
    },
    async completeOnboarding({ displayName, username, isPrivate }) {
      return saveProfile({ display_name: displayName.trim(), username, is_private: !!isPrivate, onboarded_at: new Date().toISOString() }, username)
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

    // The database decides whether a new follow is accepted at once or has to
    // wait (private accounts), so the state is read back after writing.
    async setFollow(userId, on) {
      const mine = () => sb.from('follows')
      if (!on) {
        check(await mine().delete().eq('follower_id', meId).eq('following_id', userId))
        return 'none'
      }
      const { error } = await mine().insert({ follower_id: meId, following_id: userId })
      if (error && error.code !== '23505') throw new Error(error.message) // 23505: already following or already asked
      const row = check(await mine().select('status').eq('follower_id', meId).eq('following_id', userId).maybeSingle())
      return !row ? 'none' : row.status === 'pending' ? 'requested' : 'following'
    },
    async listRequests() {
      const links = check(await sb.from('follows').select('follower_id').eq('following_id', meId).eq('status', 'pending')
        .order('created_at', { ascending: false }))
      const person = await people(links.map((l) => l.follower_id))
      return links.map((l) => person(l.follower_id)).filter(Boolean)
    },
    async answerRequest(userId, accept) {
      const mine = (q) => q.eq('follower_id', userId).eq('following_id', meId).eq('status', 'pending')
      check(accept
        ? await mine(sb.from('follows').update({ status: 'accepted' }))
        : await mine(sb.from('follows').delete()))
    },
    async removeFollower(userId) {
      check(await sb.from('follows').delete().eq('follower_id', userId).eq('following_id', meId))
    },

    // Notifications are written by the database when something happens.
    async listNotifications() {
      const rows = check(await sb.from('notifications').select('id, kind, created_at, read_at, actor_id, post_id')
        .eq('recipient_id', meId).order('created_at', { ascending: false }).limit(30))
      const postIds = [...new Set(rows.map((r) => r.post_id).filter(Boolean))]
      const [person, posts] = await Promise.all([
        people(rows.map((r) => r.actor_id)),
        postIds.length ? sb.from('posts').select('id, body, author_id').in('id', postIds).then(check) : [],
      ])
      // A post you were tagged in belongs to someone else: the link needs their handle.
      const author = await people(posts.map((p) => p.author_id))
      const handles = new Map(posts.map((p) => [p.id, author(p.author_id)?.username]))
      const bodies = new Map(posts.map((p) => [p.id, plainText(p.body).replace(/\s+/g, ' ').trim()]))
      return rows.map((r) => {
        const body = bodies.get(r.post_id)
        return { id: r.id, kind: r.kind, createdAt: r.created_at, read: !!r.read_at, actor: person(r.actor_id), postId: r.post_id, postAuthor: handles.get(r.post_id) || null,
          postExcerpt: body ? (body.length > 60 ? body.slice(0, 60).trimEnd() + '…' : body) : null }
      })
    },
    async unreadCount() {
      const { count } = check(await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', meId).is('read_at', null))
      return count
    },
    async markNotificationsRead() {
      check(await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('recipient_id', meId).is('read_at', null))
    },
  }
}
