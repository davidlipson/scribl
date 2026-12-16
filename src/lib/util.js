import { plainText } from './rich.js'
import { useEffect, useState } from 'react'

// ---- days are 'YYYY-MM-DD' strings everywhere

const pad = (n) => String(n).padStart(2, '0')
export const toDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const localDay = () => toDay(new Date())
const parse = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (day, n) => { const d = parse(day); d.setDate(d.getDate() + n); return toDay(d) }

export function formatDay(day, today, style = 'short') {
  if (today && day === today) return 'Today'
  if (today && day === addDays(today, -1)) return 'Yesterday'
  const opts = style === 'long'
    ? { weekday: 'long', month: 'long', day: 'numeric' }
    : { month: 'short', day: 'numeric' }
  return parse(day).toLocaleDateString('en', opts)
}
export const formatMonth = (month) => { const [y, m] = month.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' }) }
export const longDate = (day) => parse(day).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })

export function monthGrid(year, month) {
  const first = new Date(year, month, 1)
  const days = new Date(year, month + 1, 0).getDate()
  const cells = Array(first.getDay()).fill(null)
  for (let d = 1; d <= days; d++) cells.push(`${year}-${pad(month + 1)}-${pad(d)}`)
  return cells
}

// ---- words

export const MIN_WORDS = 100
export const MAX_WORDS = 500
export const countWords = (text) => { const t = text.trim(); return t ? t.split(/\s+/).length : 0 }

// Cards show a different amount of each post so the grid has uneven heights.
export function excerpt(post) {
  const body = plainText(post.body)
  const words = body.replace(/\s+/g, ' ').trim().split(' ')
  let h = 0
  for (const c of post.id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const n = 28 + (h % 5) * 17
  return words.length <= n ? body : words.slice(0, n).join(' ').replace(/[,;:.]$/, '') + '…'
}

// ---- routing on plain #names: #home, #u-maya, #u-maya-followers (or -following,
// -requests), #post-maya-<id>

export function parseRoute(hash) {
  const h = (hash || '').replace(/^#/, '')
  // A link to one post: #post-<author handle>-<post id>
  const post = h.match(/^post-([a-z0-9]+)-([A-Za-z0-9-]+)$/)
  if (post) return { name: 'post', username: post[1], postId: post[2] }
  // The Unsubscribe link in a daily email.
  const unsub = h.match(/^unsubscribe-([0-9a-f-]{36})$/i)
  if (unsub) return { name: 'unsubscribe', token: unsub[1] }
  // An invite link (#invite-<handle>) shows the inviter's profile once you are in.
  const invite = h.match(/^invite-([a-z0-9]+)$/)
  if (invite) return { name: 'profile', username: invite[1] }
  // Send in a photo; admins choose the photo for each day here too.
  if (h === 'photos') return { name: 'photos' }
  const m = h.match(/^u-([a-z0-9]+?)(?:-(followers|following|requests))?$/)
  if (m) return m[2] ? { name: 'people', username: m[1], kind: m[2] } : { name: 'profile', username: m[1] }
  return { name: 'home' }
}
export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  useEffect(() => {
    const on = () => { setRoute(parseRoute(location.hash)); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export const store = {
  get(key) { try { return localStorage.getItem(key) } catch { return null } },
  set(key, value) { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value) } catch { /* storage unavailable */ } },
}

// Invite links: #invite-<handle>. Whoever opens one is remembered as invited
// by that person until they have an account, including across the trip to
// their inbox to confirm their email, so it is kept in storage as well.
const INVITE_KEY = 'scribl-invite'
let invite = null
export function captureInvite() {
  const m = /^#invite-([a-z0-9]+)$/.exec(location.hash)
  if (m) { invite = m[1]; store.set(INVITE_KEY, m[1]) }
}
export const invitedBy = () => invite || store.get(INVITE_KEY)
export const clearInvite = () => { invite = null; store.set(INVITE_KEY, null) }

// True on phone-width screens, and kept up to date if the window is resized.
export function usePhone() {
  const query = '(max-width: 560px)'
  const [phone, setPhone] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const on = () => setPhone(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return phone
}

// Touch handlers for a sideways swipe: `onSwipe(1)` for a swipe to the left
// (onwards), `onSwipe(-1)` for a swipe to the right (back). Mostly-vertical
// movement is ignored so scrolling still works.
export function swipeHandlers(onSwipe) {
  let from = null
  return {
    onTouchStart: (e) => { const t = e.touches[0]; from = { x: t.clientX, y: t.clientY } },
    onTouchEnd: (e) => {
      if (!from) return
      const t = e.changedTouches[0]
      const dx = t.clientX - from.x, dy = t.clientY - from.y
      from = null
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1)
    },
  }
}
