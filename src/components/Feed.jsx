import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../data/index.js'
import { excerpt, formatDay, formatMonth } from '../lib/util.js'
import { Avatar, CommentIcon, FollowButton, HeartButton, LockIcon } from './ui.jsx'
import { Calendar, MonthPicker } from './Calendar.jsx'
import { PostModal } from './PostModal.jsx'

const PAGE_SIZE = 9

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="6.500" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M16 16l4.500 4.500" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
)
const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="4" y="5.500" width="16" height="14.500" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M4 10.500h16M8.500 3.500v4M15.500 3.500v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
)

const TOPBAR_HEIGHT = 66

// A round search icon that widens into the search box. A quiet date button
// sits at the far right inside the box and drops down a calendar. Typing a
// name also lists matching people underneath: pick one you follow to see only
// their posts, or follow someone new from the button on their row.
// On the home page the control lives in the top bar; on a profile it sits
// above the posts and moves up into the top bar once you scroll past it.
export function Browse({ scope, username, today, version, emptyHint, emptyDayHint, onPostDeleted }) {
  // The main feed filters by day ('YYYY-MM-DD'); a profile filters by month ('YYYY-MM').
  const onProfile = scope === 'user'
  const [day, setDay] = useState(null)
  const [text, setText] = useState('')
  const [query, setQuery] = useState('') // what was last searched for (Enter)
  const [person, setPerson] = useState(null) // home only: show just this person's posts
  const [people, setPeople] = useState([]) // people matching what is being typed
  const [open, setOpen] = useState(false)
  const [calendar, setCalendar] = useState(false)
  const [past, setPast] = useState(false) // scrolled past the in-page row
  const [followed, setFollowed] = useState(0) // bump to reload the feed after following someone
  const wrapRef = useRef(null)
  const inputRef = useRef(null)
  const sentinel = useRef(null)

  // Posts are only filtered when you press Enter; emptying the box clears the
  // filter straight away. The people list, though, follows what you type
  // (after a short pause) and steps aside once you press Enter.
  const [typed, setTyped] = useState('') // text, once typing pauses
  const [dismissed, setDismissed] = useState(false)
  const search = () => { setQuery(text.trim()); setCalendar(false); setDismissed(true) }
  useEffect(() => {
    setDismissed(false)
    if (!text.trim()) setQuery('')
    const t = setTimeout(() => setTyped(text.trim()), 250)
    return () => clearTimeout(t)
  }, [text])

  // Look people up by name or handle as you type (home page only).
  useEffect(() => {
    if (onProfile || typed.length < 2) { setPeople([]); return }
    let live = true
    api.searchPeople(typed).then((list) => live && setPeople(list)).catch(() => live && setPeople([]))
    return () => { live = false }
  }, [typed, onProfile])

  useEffect(() => {
    if (!calendar) return
    const outside = (e) => !wrapRef.current?.contains(e.target) && setCalendar(false)
    const escape = (e) => e.key === 'Escape' && setCalendar(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [calendar])

  // The sentinel is a zero-height marker under the in-page row: when it slides
  // under the top bar, the row has been scrolled past.
  useEffect(() => {
    if (!sentinel.current) return
    const io = new IntersectionObserver(
      ([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < TOPBAR_HEIGHT + 20),
      { rootMargin: `-${TOPBAR_HEIGHT + 1}px 0px 0px 0px` },
    )
    io.observe(sentinel.current)
    return () => io.disconnect()
  }, [])

  const toggle = () => { setOpen((o) => !o); setCalendar(false) }
  const pick = (p) => { setPerson(p); setText(''); setQuery(''); setPeople([]) }
  const dayLabel = day ? (onProfile ? formatMonth(day) : formatDay(day, today, 'long')) : null
  const slot = document.getElementById('topbar-slot')
  const inTopbar = !!slot && (!onProfile || past)
  const pending = !!text.trim() && text.trim() !== query // typed but not searched yet
  const showPeople = open && !calendar && !dismissed && people.length > 0 && text.trim().length >= 2

  const bar = (
    <div className={`filter-bar${inTopbar ? ' in-topbar' : ''}`}>
      {/* The wrap sets the width; the pill clips its own contents while it
          grows; the dropdowns hang off the wrap so the pill cannot clip them. */}
      <div className={`search-wrap${open ? ' is-open' : ''}`} ref={wrapRef}
        // Leaving the search (clicking or tabbing elsewhere) closes the people list.
        onBlur={(e) => { if (!wrapRef.current?.contains(e.relatedTarget)) setDismissed(true) }}>
        <div className="search">
          <button className="search-icon" aria-expanded={open} aria-label={open ? 'Close search' : 'Search'} onClick={toggle}><SearchIcon /></button>
          {open && (
            <>
              {person && (
                <button className="person-token" onClick={() => { setPerson(null); inputRef.current?.focus() }} aria-label={`Stop showing only ${person.displayName}`}>
                  {person.isMe ? 'You' : person.displayName.split(' ')[0]} <span aria-hidden="true">✕</span>
                </button>
              )}
              <label className="sr-only" htmlFor="filter-text">{onProfile ? 'Search posts' : 'Search posts or people'}</label>
              <input id="filter-text" ref={inputRef} type="text" inputMode="search" enterKeyHint="search" value={text} onChange={(e) => setText(e.target.value)}
                onFocus={() => { setCalendar(false); setDismissed(false) }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); search() }
                  if (e.key === 'Escape') text ? setText('') : setOpen(false)
                  if (e.key === 'Backspace' && !text && person) setPerson(null)
                }}
                placeholder={onProfile || person ? 'Search posts' : 'Search posts or people'} autoComplete="off" autoFocus />
              {pending && <button className="search-go" onClick={search} aria-label="Search">Enter ↵</button>}
              {text && !pending && <button className="search-clear" aria-label="Clear search" onClick={() => { setText(''); inputRef.current?.focus() }}>✕</button>}
              <button className={`date-ghost${day ? ' is-on' : ''}`} aria-expanded={calendar} aria-label={dayLabel ? `Date: ${dayLabel}` : (onProfile ? 'Any month' : 'Any day')} onClick={() => setCalendar((c) => !c)}>
                <CalendarIcon /> <span>{dayLabel || (onProfile ? 'Any month' : 'Any day')}</span>
              </button>
            </>
          )}
        </div>
        {open && calendar && (
          <div className="filter-pop panel" role="dialog" aria-label={onProfile ? 'Pick a month' : 'Pick a day'}>
            {onProfile
              ? <MonthPicker scope={scope} username={username} today={today} month={day} version={version}
                  onPick={(m) => { setDay(m); setCalendar(false) }} />
              : <Calendar scope={scope} username={username} today={today} day={day} version={version}
                  onPick={(d) => { setDay(d); setCalendar(false) }} />}
          </div>
        )}
        {showPeople && (
          // Pressing inside the list must not take focus from the box, or the list would close first.
          <ul className="people-pop panel" aria-label="People" onMouseDown={(e) => e.preventDefault()}>
            {people.map((p) => (p.isMe || p.followedByMe) ? (
              // Someone you follow: the whole row filters the feed to them.
              <li key={p.id}>
                <button className="people-row" onClick={() => pick(p)}>
                  <Avatar user={p} size={32} />
                  <span><strong>{p.isMe ? 'You' : p.displayName}{p.isPrivate && <LockIcon />}</strong><small>@{p.username}</small></span>
                  <em>Show their posts</em>
                </button>
              </li>
            ) : (
              // Someone new: their name opens their profile; the button follows them.
              <li key={p.id} className="people-row">
                <a className="byline" href={`#u-${p.username}`} onClick={() => setOpen(false)}>
                  <Avatar user={p} size={32} />
                  <span><strong>{p.displayName}{p.isPrivate && <LockIcon />}</strong><small>@{p.username}</small></span>
                </a>
                <FollowButton person={p} onChange={(state) => {
                  setPeople((list) => list.map((x) => (x.id === p.id ? { ...x, followState: state, followedByMe: state === 'following' } : x)))
                  setFollowed((n) => n + 1)
                }} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {!open && person && <button className="chip is-on" onClick={() => setPerson(null)} aria-label={`Stop showing only ${person.displayName}`}>{person.isMe ? 'You' : person.displayName} <span aria-hidden="true">✕</span></button>}
      {!open && day && <button className="chip is-on" onClick={() => setDay(null)} aria-label={`Clear date ${dayLabel}`}>{dayLabel} <span aria-hidden="true">✕</span></button>}
      {!open && query && <button className="chip is-on" onClick={() => setText('')} aria-label={`Clear search ${query}`}>“{query}” <span aria-hidden="true">✕</span></button>}
    </div>
  )

  return (
    <div className="browse">
      {inTopbar ? <>{onProfile && <div className="filter-ghost" />}{createPortal(bar, slot)}</> : bar}
      {onProfile && <div ref={sentinel} />}
      <PostGrid key={`${scope}|${username}|${day}|${query}|${person?.id}`} scope={scope} username={username} author={person?.username}
        day={onProfile ? null : day} month={onProfile ? day : null} query={query} today={today} version={version + followed}
        emptyHint={emptyHint} emptyDayHint={emptyDayHint} onPostDeleted={onPostDeleted} />
    </div>
  )
}

// Loads the first page, then the next one each time the bottom of the grid
// comes near the viewport.
function PostGrid({ scope, username, author, day, month, query, today, version, emptyHint, emptyDayHint, onPostDeleted }) {
  const [posts, setPosts] = useState(null)
  const [total, setTotal] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [toComment, setToComment] = useState(false) // opened via the comment button
  const loadedPages = useRef(0)
  const request = useRef(0) // ignore answers to requests we have moved on from
  const sentinel = useRef(null)
  const stale = useRef(false) // followed or unfollowed someone from an opened post
  const deleted = useRef(null) // id of a post deleted from its opened view, removed once that view has closed

  const load = useCallback(async (page) => {
    const mine = request.current
    setBusy(true)
    try {
      const r = await api.listPosts({ scope, username, author, day, month, query, page, pageSize: PAGE_SIZE })
      if (mine !== request.current) return
      loadedPages.current = page
      setTotal(r.total)
      setPosts((prev) => (page === 1 || !prev ? r.posts : [...prev, ...r.posts.filter((p) => !prev.some((q) => q.id === p.id))]))
      setError(null)
    } catch (e) {
      if (mine === request.current) setError(e.message)
    } finally {
      if (mine === request.current) setBusy(false)
    }
  }, [scope, username, author, day, month, query])

  // Start over when the filter changes or something new was published.
  useEffect(() => { request.current++; load(1) }, [load, version])

  const hasMore = !!posts && loadedPages.current * PAGE_SIZE < total
  useEffect(() => {
    if (!hasMore || busy || !sentinel.current) return
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && load(loadedPages.current + 1), { rootMargin: '500px' })
    io.observe(sentinel.current)
    return () => io.disconnect()
  }, [hasMore, busy, load])

  const patch = (id, change) => setPosts((list) => list.map((p) => (p.id === id ? { ...p, ...change(p) } : p)))
  const heart = (post) => {
    const on = !post.heartedByMe
    patch(post.id, (p) => ({ heartedByMe: on, heartCount: p.heartCount + (on ? 1 : -1) }))
    api.setHeart(post.id, on).catch(() => patch(post.id, (p) => ({ heartedByMe: !on, heartCount: p.heartCount + (on ? -1 : 1) })))
  }

  if (error && !posts) return <p className="empty">Could not load posts. {error}</p>
  if (!posts) return <div className="grid-loading" aria-busy="true" />
  if (!posts.length) return <p className="empty">{query || author ? 'No posts match that search.' : day || month ? emptyDayHint || 'Nobody you follow posted on this day.' : emptyHint || 'No posts yet.'}</p>

  const openIndex = posts.findIndex((p) => p.id === openId)
  const open = posts[openIndex]

  return (
    <>
      <Masonry items={posts} render={(post) => (
        <PostCard key={post.id} post={post} today={today} mine={scope !== 'user' && post.author.isMe}
          onOpen={() => { setToComment(false); setOpenId(post.id) }}
          onComment={() => { setToComment(true); setOpenId(post.id) }} onHeart={() => heart(post)} />
      )} />
      {hasMore && <div ref={sentinel} className="grid-more" aria-busy={busy}>{error ? <button className="link" onClick={() => load(loadedPages.current + 1)}>Could not load more. Try again</button> : <span className="dots" aria-label="Loading more posts"><i /><i /><i /></span>}</div>}
      {/* If you followed or unfollowed from the opened post, the feed is out of
          date. Reload only after the post has finished shrinking back into its
          card; reloading sooner removes the card it is shrinking into. */}
      <AnimatePresence onExitComplete={() => {
        // A deleted post leaves the grid only now, for the same reason.
        if (deleted.current) {
          const id = deleted.current
          deleted.current = null
          setPosts((list) => list.filter((p) => p.id !== id)); setTotal((n) => n - 1); onPostDeleted?.()
        }
        if (stale.current) { stale.current = false; request.current++; load(1) }
      }}>
        {open && (
          <PostModal
            // One modal for the whole time a post is open: swiping (on a phone) swaps the post inside it.
            key="open-post" post={open} today={today} focusComment={toComment} mine={scope !== 'user' && open.author.isMe}
            prevPost={posts[openIndex - 1]} nextPost={posts[openIndex + 1]} sayYou={scope !== 'user'}
            onStep={(dir) => {
              const next = posts[openIndex + dir]
              if (!next) return
              setToComment(false); setOpenId(next.id)
              // Nearly at the end of what is loaded: fetch the next page so swiping can carry on.
              if (dir > 0 && openIndex + dir >= posts.length - 2 && hasMore && !busy) load(loadedPages.current + 1)
            }}
            onClose={() => setOpenId(null)}
            onFollowChange={() => { stale.current = true }} onHeart={heart}
            onCommented={(id, delta) => patch(id, (p) => ({ commentCount: p.commentCount + delta }))}
            onDeleted={(id) => { deleted.current = id; setOpenId(null) }}
          />
        )}
      </AnimatePresence>
    </>
  )
}

// Pinterest-style columns: each card goes into whichever column is shortest
// so far, which keeps reading order roughly left to right, newest first.
function Masonry({ items, render }) {
  const ref = useRef(null)
  const [cols, setCols] = useState(3)
  useEffect(() => {
    const measure = () => { const w = ref.current?.clientWidth || 900; setCols(w < 520 ? 1 : w < 820 ? 2 : w < 1180 ? 3 : 4) }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  const columns = useMemo(() => {
    const out = Array.from({ length: cols }, () => ({ height: 0, items: [] }))
    for (const item of items) {
      const shortest = out.reduce((a, b) => (b.height < a.height ? b : a))
      shortest.items.push(item)
      shortest.height += 130 + excerpt(item).length * 0.62
    }
    return out
  }, [items, cols])
  return (
    <div className="masonry" ref={ref}>
      {columns.map((col, i) => <div className="masonry-col" key={i}>{col.items.map(render)}</div>)}
    </div>
  )
}

// Tell the card where the pointer is: the glare follows it, and the card
// leans a few degrees toward it (mouse only, and not with reduced motion).
const MAX_TILT = 3.25
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)')
function trackShine(e) {
  const el = e.currentTarget
  const r = el.getBoundingClientRect()
  const x = e.clientX - r.left
  const y = e.clientY - r.top
  el.style.setProperty('--mx', `${x}px`)
  el.style.setProperty('--my', `${y}px`)
  if (e.pointerType !== 'mouse' || calm?.matches) return
  const nx = (x / r.width) * 2 - 1 // -1 at the left edge, 1 at the right
  const ny = (y / r.height) * 2 - 1
  // One rotation about the axis (-ny, nx): the corner under the pointer dips away.
  el.style.setProperty('--tilt-x', (ny * -1).toFixed(3))
  el.style.setProperty('--tilt-y', nx.toFixed(3))
  el.style.setProperty('--tilt', `${(Math.min(1, Math.hypot(nx, ny)) * MAX_TILT).toFixed(2)}deg`)
}

// `mine` marks your own post in the main feed: darker card, signed "You".
function PostCard({ post, today, mine, onOpen, onComment, onHeart }) {
  // The slot gives each card its own 3D vanishing point, so the tilt looks
  // the same wherever the card sits on the page.
  return (
    <div className="card-slot">
      <motion.article
        layoutId={`post-${post.id}`}
        className={mine ? 'card is-mine' : 'card'}
        onPointerMove={trackShine}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      >
        <button className="card-open" onClick={onOpen} aria-label={`Open ${mine ? 'your' : `${post.author.displayName}'s`} post from ${formatDay(post.day, today, 'long')}`} />
        <p className="card-excerpt">{excerpt(post)}</p>
        <footer className="card-foot">
          <a className="byline" href={`#u-${post.author.username}`}>
            <Avatar user={post.author} size={30} />
            <span>
              <strong>{mine ? 'You' : post.author.displayName}</strong>
              <small>{formatDay(post.day, today)}</small>
            </span>
          </a>
          <span className="card-counts">
            <HeartButton on={post.heartedByMe} count={post.heartCount} onToggle={onHeart} />
            <button className="count-btn" onClick={onComment} aria-label={`Comment, ${post.commentCount} so far`}>
              <CommentIcon /> {post.commentCount}
            </button>
          </span>
        </footer>
      </motion.article>
    </div>
  )
}

// A post opened from a link (#post-<handle>-<id>), shown over the feed. It is
// not tied to a card in the feed, so it keeps its own copy of the post.
// Closing it leaves you on the feed.
export function LinkedPost({ post: linked, today, onChanged, onDeleted }) {
  const [post, setPost] = useState(linked)
  const [open, setOpen] = useState(true)
  const hash = useRef(location.hash)
  const changed = useRef(false) // hearted or commented: the card underneath is out of date
  const heart = () => {
    const flip = (on) => setPost((p) => ({ ...p, heartedByMe: on, heartCount: p.heartCount + (on ? 1 : -1) }))
    const on = !post.heartedByMe
    changed.current = true
    flip(on)
    api.setHeart(post.id, on).catch(() => flip(!on))
  }
  const closed = () => {
    // Unless a link inside the post has already taken you somewhere else.
    if (location.hash === hash.current) location.hash = 'home'
    if (changed.current) onChanged()
  }
  return (
    <AnimatePresence onExitComplete={closed}>
      {open && (
        <PostModal post={post} today={today} mine={post.author.isMe} standalone
          onClose={() => setOpen(false)} onHeart={heart}
          onCommented={(id, delta) => { changed.current = true; setPost((p) => ({ ...p, commentCount: p.commentCount + delta })) }}
          onFollowChange={() => { changed.current = true }}
          onDeleted={() => { changed.current = false; setOpen(false); onDeleted() }}
        />
      )}
    </AnimatePresence>
  )
}
