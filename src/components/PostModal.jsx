import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { api } from '../data/index.js'
import { formatDay, usePhone } from '../lib/util.js'
import { Avatar, ConfirmButton, FollowButton, HeartButton } from './ui.jsx'
import { PostShare } from './Share.jsx'
import { Rich } from './Editor.jsx'
import { useMentions } from './Mentions.jsx'
import { mentionBeingTyped, splitMentions } from '../lib/rich.js'
import { Likers } from './Likers.jsx'

// The opened post. It shares a layoutId with its card, so it grows out of
// the card's place in the grid and shrinks back into it. `standalone` is for a
// post opened from a link: it has no card to grow from, so it fades in.
// The heart and the comment box sit in a second card pinned under
// the post, so they stay in reach however long the post and its comments are.
// Also on a phone, swiping the post left or right swings it away and brings in
// the next or previous one from the feed (`onStep`, `hasPrev`, `hasNext`).

// How a post looks while it is `x` pixels off centre. It turns about a point
// well below it, so it travels in an arc like a card flicked from a hand, and
// it blurs and fades the further out it is. Both the post under your thumb and
// the one leaving use this, so the two always match.
const offstage = () => window.innerWidth * 1.1
// How far apart neighbouring posts sit: the next one waits this far to the side
// and follows your thumb, so it comes into view as soon as you start to drag.
const spacing = () => window.innerWidth
function useSwing(x) {
  const far = (v) => Math.min(1, Math.abs(v) / offstage())
  return {
    x,
    rotate: useTransform(x, (v) => (v / offstage()) * 10),
    scale: useTransform(x, (v) => 1 - far(v) * 0.08),
    opacity: useTransform(x, (v) => 1 - Math.max(0, far(v) - 0.5) / 0.5),
    filter: useTransform(x, (v) => (far(v) < 0.15 ? 'none' : `blur(${((far(v) - 0.15) * 12).toFixed(1)}px)`)),
    transformOrigin: '50% 220%',
  }
}

// The spring a swiped post settles with.
const LAND = { type: 'spring', stiffness: 230, damping: 30 }

// The post before or after the open one (`side` -1 or 1). It rides alongside
// the open post as you drag, so you see it arriving before you let go.
function Neighbour({ x, side, children }) {
  const beside = useTransform(x, (v) => v + side * spacing())
  const swing = useSwing(beside)
  // out of sight entirely until the open post actually moves
  const visibility = useTransform(x, (v) => (Math.abs(v) < 2 ? 'hidden' : 'visible'))
  return (
    <motion.div className="modal-ghost modal-neighbour" aria-hidden="true" inert="" style={{ ...swing, y: '-50%', visibility }}>
      <article className="modal panel"><div className="modal-scroll">{children}</div></article>
    </motion.div>
  )
}

// The post you just swiped away, carrying on out of view from where you let go
// while the next one comes in. A picture of it only: nothing in it can be used.
function Leaving({ ghost, onDone, children }) {
  const x = useMotionValue(ghost.fromX)
  const swing = useSwing(x)
  const scroller = useRef(null)
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = ghost.scrollTop }, [])
  useEffect(() => {
    // same spring, same starting speed as the post coming in, so the pair move as one
    const run = animate(x, ghost.fromX - ghost.dir * spacing(), { ...LAND, velocity: ghost.velocity })
    run.then(() => onDone(ghost.key))
    return () => run.stop()
  }, [])
  return (
    <motion.div className="modal-ghost" aria-hidden="true" inert="" style={{ ...swing, height: ghost.height, marginTop: -ghost.height / 2 }}>
      <article className="modal panel"><div className="modal-scroll" ref={scroller}>{children}</div></article>
    </motion.div>
  )
}
export function PostModal({ post, today, focusComment, mine, standalone, prevPost, nextPost, onStep, onClose, onHeart, onCommented, onDeleted, onFollowChange }) {
  const [comments, setComments] = useState(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const panel = useRef(null)
  const input = useRef(null)
  const phone = usePhone()
  const x = useMotionValue(0)
  const swing = useSwing(x)
  const [ghost, setGhost] = useState(null)
  // Once you have swiped to another post, this is no longer "the card you
  // opened", so it stops being tied to a card and simply fades out on close.
  const [swiped, setSwiped] = useState(false)
  const tied = !standalone && !swiped
  const canSwipe = phone && !!onStep

  const step = (dir, velocity = 0) => {
    x.stop()
    if (dir > 0 ? !nextPost : !prevPost) { animate(x, 0, { type: 'spring', stiffness: 400, damping: 30 }); return }
    const scroller = panel.current?.querySelector('.modal-scroll')
    // The post you let go of keeps going from exactly where it was...
    setGhost({ key: post.id, post, comments, dir, velocity, fromX: x.get(), height: panel.current?.offsetHeight || 0, scrollTop: scroller?.scrollTop || 0 })
    setSwiped(true)
    onStep(dir)
    scroller?.scrollTo(0, 0)
    // ...while the next one swings in from the other side at the same time.
    // It carries on from where it was riding alongside, so nothing jumps.
    x.set(x.get() + dir * spacing())
    // Keep the speed your thumb had, so it does not stall and start again.
    animate(x, 0, { ...LAND, velocity })
  }

  useEffect(() => {
    let live = true
    setComments(null); setDraft('')
    api.listComments(post.id).then((c) => live && setComments(c)).catch(() => live && setComments([]))
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.documentElement.classList.add('modal-open')
    panel.current?.focus()
    // Opened from a card's comment button: go straight to the comment box
    // once the card has finished growing into place.
    const t = focusComment && setTimeout(() => { input.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); input.current?.focus({ preventScroll: true }) }, 380)
    return () => { live = false; clearTimeout(t); window.removeEventListener('keydown', onKey); document.documentElement.classList.remove('modal-open') }
  }, [post.id])

  // Tagging in a comment: while "@na…" is being typed before the cursor, offer people.
  const mentions = useMentions((person) => {
    const el = input.current
    const end = el.selectionStart ?? draft.length
    const partial = mentionBeingTyped(draft.slice(0, end))
    if (partial == null) return
    const start = end - partial.length - 1
    const tag = `@${person.username} `
    setDraft(draft.slice(0, start) + tag + draft.slice(end))
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + tag.length, start + tag.length) })
  })
  const watch = (el) => mentions.setQuery(mentionBeingTyped(el.value.slice(0, el.selectionStart ?? el.value.length)))

  const send = async (e) => {
    e.preventDefault()
    if (!draft.trim() || sending) return
    setSending(true)
    try {
      const c = await api.addComment(post.id, draft)
      setComments((list) => [...(list || []), c])
      setDraft('')
      onCommented(post.id, 1)
    } finally { setSending(false) }
  }

  const removeComment = async (id) => {
    await api.deleteComment(id)
    setComments((list) => list.filter((c) => c.id !== id))
    onCommented(post.id, -1)
  }
  const removePost = async () => { await api.deletePost(post.id); onDeleted(post.id) }

  // On your own post the heart also shows who liked it (see Likers).
  const heart = <Likers post={post} onNavigate={onClose}><HeartButton on={post.heartedByMe} count={post.heartCount} onToggle={() => onHeart(post)} /></Likers>
  const commentForm = (
    <form className="comment-form" onSubmit={send}>
      <label htmlFor="comment-input" className="sr-only">Add a comment</label>
      <input id="comment-input" ref={input} value={draft} onChange={(e) => { setDraft(e.target.value); watch(e.target) }} onKeyDown={(e) => { mentions.onKey(e) }} onKeyUp={(e) => { if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) watch(e.target) }}
        onClick={(e) => watch(e.target)} onBlur={() => mentions.setQuery(null)} placeholder="Add a comment" maxLength={1000} autoComplete="off" />
      {mentions.list}
      <button className="btn btn-primary" disabled={!draft.trim() || sending}>Comment</button>
    </form>
  )

  // Everything inside a post's card. Drawn once for the open post and, during
  // a swipe, a second time (not `live`) for the post on its way out.
  const card = (p, list, live) => (
    <>
          <header className="modal-head">
            <div className="byline modal-byline">
              <a className="comment-avatar" href={`#u-${p.author.username}`} onClick={onClose} aria-hidden="true" tabIndex={-1}>
                <Avatar user={p.author} size={40} />
              </a>
              <span>
                <a href={`#u-${p.author.username}`} onClick={onClose}>
                  <strong>{p.author.isMe ? 'You' : p.author.displayName} <i className="handle">@{p.author.username}</i></strong>
                </a>
                <small>{formatDay(p.day, today, 'long')}{p.postedFrom ? `, ${p.postedFrom}` : ''}</small>
              </span>
              {!p.author.isMe && <FollowButton small person={p.author} onChange={onFollowChange} />}
            </div>
            <button className="icon-btn modal-close" onClick={onClose} aria-label="Close post">✕</button>
          </header>

          {/* The photo of the day this was written to. Only shown here, never on the closed card. */}
          {p.photo && (
            <figure className="post-photo" style={{ '--ratio': p.photo.width / p.photo.height }}>
              <img src={p.photo.url} alt="The photo this was written to" width={p.photo.width} height={p.photo.height} decoding="async" />
              {p.photo.credit && <figcaption>Photo by {p.photo.credit}</figcaption>}
            </figure>
          )}
          <div className="post-body">
            {p.body.split(/\n\s*\n/).map((para, i) => <p key={i}><Rich text={para} onGo={onClose} /></p>)}
          </div>

          <div className="modal-actions">
            <PostShare post={post} />
            {p.author.isMe && <ConfirmButton className="delete-btn" label="Delete post" confirmLabel="Delete for good?" onConfirm={removePost} />}
          </div>

          <section className="comments" aria-label="Comments">
            <h2>{p.commentCount === 0 ? 'No comments yet' : p.commentCount === 1 ? '1 comment' : `${p.commentCount} comments`}</h2>
            {list?.map((c) => (
              <div className="comment" key={c.id}>
                <a className="comment-avatar" href={`#u-${c.author.username}`} onClick={onClose} aria-label={`${c.author.displayName}'s profile`} tabIndex={-1}>
                  <Avatar user={c.author} size={28} />
                </a>
                <p><a href={`#u-${c.author.username}`} onClick={onClose}>{c.author.displayName}</a> {splitMentions(c.body).map((piece, k) => (typeof piece === 'string' ? piece
                  : <a key={k} className="mention" href={`#u-${piece.handle}`} onClick={onClose}>{piece.text}</a>))}</p>
                {c.author.isMe && <ConfirmButton className="delete-btn comment-delete" label="Delete" confirmLabel="Delete?" onConfirm={() => removeComment(c.id)} />}
              </div>
            ))}
          </section>
    </>
  )

  return (
    <div className={`modal-layer${phone ? ' is-phone' : ''}`}>
      <motion.div className="modal-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      {/* On a phone this wrapper is what you drag sideways. */}
      <div className="modal-deck">
      {ghost && <Leaving key={ghost.key} ghost={ghost} onDone={(k) => setGhost((g) => (g && g.key === k ? null : g))}>{card(ghost.post, ghost.comments, false)}</Leaving>}
      {canSwipe && prevPost && !(ghost && ghost.dir > 0) && <Neighbour key={`n${prevPost.id}`} x={x} side={-1}>{card(prevPost, null, false)}</Neighbour>}
      {canSwipe && nextPost && !(ghost && ghost.dir < 0) && <Neighbour key={`n${nextPost.id}`} x={x} side={1}>{card(nextPost, null, false)}</Neighbour>}
      <motion.div className="modal-swipe" style={canSwipe ? swing : undefined}
        drag={canSwipe ? 'x' : false} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={1}
        onDragEnd={(e, info) => {
          const far = Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 450
          if (far) step(info.offset.x < 0 ? 1 : -1, info.velocity.x)
        }}>
      <motion.article
        {...(tied ? { layoutId: `post-${post.id}` } : { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.96 } })}
        className="modal panel"
        role="dialog" aria-modal="true" aria-label={`Post by ${post.author.displayName}`}
        tabIndex={-1} ref={panel}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      >
        <motion.div className="modal-scroll" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12 } }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
          {card(post, comments, true)}
        </motion.div>
      </motion.article>
      </motion.div>
      </div>
      {(
        <motion.div className="modal-bar panel" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.18 } }} exit={{ opacity: 0, y: 24, transition: { duration: 0.12 } }}>
          {heart}
          {commentForm}
        </motion.div>
      )}
    </div>
  )
}
