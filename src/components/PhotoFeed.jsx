import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../data/index.js'
import { addDays, formatDay, longDate, swipeHandlers } from '../lib/util.js'
import { PostCard } from './Feed.jsx'
import { PostModal } from './PostModal.jsx'
import { openSubmitPhoto } from './Photos.jsx'
import { FeedSwitch } from './Today.jsx'

const PAGE = 20

// Where a card sits in the stack, and how it comes and goes. `dir` is 1 when
// moving on to the next post and -1 when going back.
const AWAY = { x: 460, y: -30, rotate: 14, opacity: 0, scale: 1 } // dealt off the top, to the right
const SUNK = { x: 0, y: 40, rotate: 0, opacity: 0, scale: 0.86 } // out of the bottom of the stack
const STACK = {
  depth0: { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1, zIndex: 3 },
  depth1: { x: 0, y: 14, rotate: 0, scale: 0.95, opacity: 0.75, zIndex: 2 },
  depth2: { x: 0, y: 28, rotate: 0, scale: 0.9, opacity: 0.5, zIndex: 1 },
  enter: (dir) => (dir < 0 ? { ...AWAY, zIndex: 4 } : SUNK),
  leave: (dir) => (dir > 0 ? { ...AWAY, zIndex: 4, transition: { duration: 0.34, ease: [0.4, 0, 0.9, 0.6] } } : { ...SUNK, transition: { duration: 0.2 } }),
}

// The home page. The day's photo fills the whole window. Its title and the
// way in to writing sit at the top left, and the day's posts are shown one
// at a time in the middle: the left and right arrow keys (or the two key
// buttons, or a swipe on a phone) move between them. Above the post, on the
// left, is the choice of whose posts to show. The button at the bottom right
// goes back a day. While you are searching, the posts are every match from
// any day, and the photo follows the post you are on.
export function PhotoFeed({ scope, author, day, setDay, query, today, version, onPostDeleted, todayInfo, onFeed }) {
  const searching = !!(query || author)
  const viewDay = day || todayInfo.day
  const [posts, setPosts] = useState(null)
  const [total, setTotal] = useState(0)
  const [at, setAt] = useState(0)
  const [dir, setDir] = useState(1) // which way the last step went, for the slide
  const [error, setError] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [toComment, setToComment] = useState(false)
  const [dayPhoto, setDayPhoto] = useState(undefined) // an earlier day's photo, looked up when it has no posts to carry it
  const pages = useRef(0)
  const request = useRef(0)
  const busy = useRef(false)
  const stale = useRef(false)
  const deleted = useRef(null)

  const load = useCallback(async (page) => {
    const mine = request.current
    busy.current = true
    try {
      const r = await api.listPosts({ scope, author, query, day: searching ? null : viewDay, page, pageSize: PAGE })
      if (mine !== request.current) return
      pages.current = page
      setTotal(r.total)
      setPosts((prev) => (page === 1 || !prev ? r.posts : [...prev, ...r.posts.filter((p) => !prev.some((q) => q.id === p.id))]))
      setError(null)
    } catch (e) {
      if (mine === request.current) setError(e.message)
    } finally {
      if (mine === request.current) busy.current = false
    }
  }, [scope, author, query, searching, viewDay])

  useEffect(() => { request.current++; setPosts(null); setAt(0); load(1) }, [load, version])
  useEffect(() => {
    if (searching || viewDay === todayInfo.day) { setDayPhoto(undefined); return }
    let live = true
    setDayPhoto(undefined)
    api.dayPhoto(viewDay).then((p) => live && setDayPhoto(p)).catch(() => live && setDayPhoto(null))
    return () => { live = false }
  }, [searching, viewDay, todayInfo.day])

  const post = posts?.[Math.min(at, (posts?.length || 1) - 1)]
  const step = useCallback((d) => {
    if (!posts?.length) return
    const next = at + d
    if (next < 0 || next >= posts.length) return
    setDir(d); setAt(next)
    if (d > 0 && next >= posts.length - 3 && pages.current * PAGE < total && !busy.current) load(pages.current + 1)
  }, [posts, at, total, load])

  // Arrow keys move between posts, unless you are typing or a post is open.
  useEffect(() => {
    const key = (e) => {
      if (openId || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const el = document.activeElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (document.documentElement.classList.contains('writing-open') || document.querySelector('.likers-layer')) return
      e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [step, openId])

  const patch = (id, change) => setPosts((list) => list.map((p) => (p.id === id ? { ...p, ...change(p) } : p)))
  const heart = (p) => {
    const on = !p.heartedByMe
    patch(p.id, (x) => ({ heartedByMe: on, heartCount: x.heartCount + (on ? 1 : -1) }))
    api.setHeart(p.id, on).catch(() => patch(p.id, (x) => ({ heartedByMe: !on, heartCount: x.heartCount + (on ? -1 : 1) })))
  }

  // Which day and photo are on screen.
  const shownDay = searching ? post?.day || viewDay : viewDay
  const isToday = shownDay === todayInfo.day
  const photo = searching ? post?.photo || null : isToday ? todayInfo.photo : posts?.[0]?.photo || dayPhoto || null
  const label = formatDay(shownDay, today)
  const title = label === 'Today' || label === 'Yesterday' ? `${label}’s photo` : longDate(shownDay)
  const openIndex = posts ? posts.findIndex((p) => p.id === openId) : -1
  const open = openIndex >= 0 ? posts[openIndex] : null
  const prevDay = addDays(viewDay, -1)
  const nextDay = viewDay < todayInfo.day ? addDays(viewDay, 1) : null

  return (
    <div className="photo-home">
      <div className="photo-bg" aria-hidden="true">
        <AnimatePresence>
          {photo && <motion.img key={photo.url} src={photo.url} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} />}
        </AnimatePresence>
        <span className="photo-scrim" />
      </div>

      <section className="photo-title" aria-label="The day's photo">
        {(label === 'Today' || label === 'Yesterday') && <p className="photo-day">{longDate(shownDay)}</p>}
        <h2>{photo || !isToday ? title : 'No photo has been chosen for today yet'}</h2>
        {photo?.credit && <p className="photo-credit">Photo by {photo.credit}</p>}
        {!photo && !isToday && dayPhoto === null && <p className="photo-credit">There was no photo that day.</p>}
        {isToday && !searching && (
          <div className="photo-actions">
            <button className="btn on-photo-solid" onClick={() => window.dispatchEvent(new Event('scribl:write'))}>{todayInfo.hasPosted ? 'You wrote today' : photo ? 'Write to it' : 'Write today’s post'}</button>
            <button className="btn on-photo-quiet" onClick={openSubmitPhoto}>Submit a photo</button>
          </div>
        )}
      </section>

      <section className="photo-posts" aria-label="Posts" {...swipeHandlers(step)}>
        <div className="photo-posts-bar">
          {onFeed && <FeedSwitch value={scope} onChange={onFeed} />}
          <span className="photo-keys">
            <button className="key" onClick={() => step(-1)} disabled={!posts || at <= 0} aria-label="Previous post"><span aria-hidden="true">←</span></button>
            <button className="key" onClick={() => step(1)} disabled={!posts || at >= posts.length - 1} aria-label="Next post"><span aria-hidden="true">→</span></button>
          </span>
        </div>
        {error && !posts ? <p className="photo-empty">Could not load posts. {error}</p>
          : !posts ? <div className="photo-empty is-loading" aria-busy="true" />
          : !post ? (
            <p className="photo-empty">
              {searching ? 'No posts match that search.'
                : scope === 'everyone' ? (isToday ? 'Nobody has written to this photo yet. You could be the first.' : 'Nobody wrote that day.')
                : isToday ? 'Nobody you follow has written to this photo yet. Everyone may have more.' : 'Nobody you follow wrote that day. Everyone may have more.'}
            </p>
          ) : (
            // A stack of cards: the post you are on, with the next two tucked behind it.
            // Going on, the top card is dealt off to the side and the one behind comes
            // forward; going back, the card is dealt back onto the top.
            <div className="photo-stack">
              <AnimatePresence initial={false} custom={dir} mode="popLayout">
                {posts.slice(at, at + 3).map((p, depth) => (
                  <motion.div key={p.id} className={`photo-post${depth ? ' is-under' : ''}`} custom={dir} aria-hidden={depth ? true : undefined} inert={depth ? '' : undefined}
                    variants={STACK} initial="enter" animate={`depth${depth}`} exit="leave"
                    transition={{ type: 'spring', stiffness: 260, damping: 28 }}>
                    <PostCard post={p} today={today} mine={p.author.isMe}
                      onOpen={() => { setToComment(false); setOpenId(p.id) }}
                      onComment={() => { setToComment(true); setOpenId(p.id) }} onHeart={() => heart(p)} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
      </section>

      {!searching && (
        <nav className="photo-daynav" aria-label="Other days">
          <button className="btn on-photo-quiet" onClick={() => setDay(prevDay)}><span aria-hidden="true">‹</span> {formatDay(prevDay, today)}</button>
          {nextDay && <button className="btn on-photo-quiet" onClick={() => setDay(nextDay === todayInfo.day ? null : nextDay)}>{formatDay(nextDay, today)} <span aria-hidden="true">›</span></button>}
        </nav>
      )}

      <AnimatePresence onExitComplete={() => {
        if (deleted.current) { const id = deleted.current; deleted.current = null; setPosts((l) => l.filter((p) => p.id !== id)); setTotal((n) => n - 1); setAt((i) => Math.max(0, i - 1)); onPostDeleted?.() }
        if (stale.current) { stale.current = false; request.current++; load(1) }
      }}>
        {open && (
          <PostModal key="open-post" post={open} today={today} focusComment={toComment} mine={open.author.isMe}
            prevPost={posts[openIndex - 1]} nextPost={posts[openIndex + 1]}
            onStep={(d) => { const next = posts[openIndex + d]; if (!next) return; setToComment(false); setOpenId(next.id); setAt(openIndex + d) }}
            onClose={() => setOpenId(null)}
            onFollowChange={() => { stale.current = true }} onHeart={heart}
            onCommented={(id, delta) => patch(id, (p) => ({ commentCount: p.commentCount + delta }))}
            onDeleted={(id) => { deleted.current = id; setOpenId(null) }} />
        )}
      </AnimatePresence>
    </div>
  )
}
