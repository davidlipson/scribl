import { useEffect, useRef, useState } from 'react'
import { motion, useAnimationControls } from 'motion/react'
import { api } from '../data/index.js'
import { formatDay, usePhone } from '../lib/util.js'
import { Avatar, ConfirmButton, FollowButton, HeartButton } from './ui.jsx'
import { PostShare } from './Share.jsx'

// The opened post. It shares a layoutId with its card, so it grows out of
// the card's place in the grid and shrinks back into it. `standalone` is for a
// post opened from a link: it has no card to grow from, so it fades in.
// On a phone the heart and the comment box sit in a second card pinned under
// the post, so they stay in reach however long the post and its comments are.
// Also on a phone, swiping the post left or right slides it away and brings in
// the next or previous one from the feed (`onStep`, `hasPrev`, `hasNext`).
export function PostModal({ post, today, focusComment, mine, standalone, hasPrev, hasNext, onStep, onClose, onHeart, onCommented, onDeleted, onFollowChange }) {
  const [comments, setComments] = useState(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const panel = useRef(null)
  const input = useRef(null)
  const phone = usePhone()
  const slide = useAnimationControls()
  const sliding = useRef(false)
  // Once you have swiped to another post, this is no longer "the card you
  // opened", so it stops being tied to a card and simply fades out on close.
  const [swiped, setSwiped] = useState(false)
  const tied = !standalone && !swiped
  const canSwipe = phone && !!onStep

  const step = async (dir) => {
    if (sliding.current) return
    if (dir > 0 ? !hasNext : !hasPrev) { slide.start({ x: 0, transition: { type: 'spring', stiffness: 400, damping: 30 } }); return }
    sliding.current = true
    await slide.start({ x: dir > 0 ? '-112%' : '112%', opacity: 0, transition: { duration: 0.18, ease: 'easeIn' } })
    setSwiped(true)
    onStep(dir)
    panel.current?.querySelector('.modal-scroll')?.scrollTo(0, 0)
    slide.set({ x: dir > 0 ? '112%' : '-112%' })
    // Not awaited: a new drag may interrupt the way in, and must not leave swiping locked.
    slide.start({ x: 0, opacity: 1, transition: { duration: 0.26, ease: [0.2, 0.8, 0.2, 1] } })
    sliding.current = false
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

  const heart = <HeartButton on={post.heartedByMe} count={post.heartCount} onToggle={() => onHeart(post)} />
  const commentForm = (
    <form className="comment-form" onSubmit={send}>
      <label htmlFor="comment-input" className="sr-only">Add a comment</label>
      <input id="comment-input" ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a comment" maxLength={1000} autoComplete="off" />
      <button className="btn btn-primary" disabled={!draft.trim() || sending}>Comment</button>
    </form>
  )

  return (
    <div className={`modal-layer${phone ? ' is-phone' : ''}`}>
      <motion.div className="modal-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      {/* On a phone this wrapper is what you drag sideways; elsewhere it has no box of its own. */}
      <motion.div className="modal-swipe" animate={slide}
        drag={canSwipe ? 'x' : false} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.55}
        onDragEnd={(e, info) => {
          const far = Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 450
          if (far) step(info.offset.x < 0 ? 1 : -1)
        }}>
      <motion.article
        {...(tied ? { layoutId: `post-${post.id}` } : { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.96 } })}
        className="modal panel"
        role="dialog" aria-modal="true" aria-label={`Post by ${post.author.displayName}`}
        tabIndex={-1} ref={panel}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      >
        <motion.div className="modal-scroll" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12 } }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
          <header className="modal-head">
            <div className="byline modal-byline">
              <a className="comment-avatar" href={`#u-${post.author.username}`} onClick={onClose} aria-hidden="true" tabIndex={-1}>
                <Avatar user={post.author} size={40} />
              </a>
              <span>
                <a href={`#u-${post.author.username}`} onClick={onClose}>
                  <strong>{mine ? 'You' : post.author.displayName} <i className="handle">@{post.author.username}</i></strong>
                </a>
                <small>{formatDay(post.day, today, 'long')}{post.postedFrom ? `, ${post.postedFrom}` : ''}</small>
              </span>
              {!post.author.isMe && <FollowButton small person={post.author} onChange={onFollowChange} />}
            </div>
            <button className="icon-btn modal-close" onClick={onClose} aria-label="Close post">✕</button>
          </header>

          <div className="post-body">
            {post.body.split(/\n\s*\n/).map((para, i) => <p key={i}>{para}</p>)}
          </div>

          <div className="modal-actions">
            {!phone && heart}
            <PostShare post={post} />
            {post.author.isMe && <ConfirmButton className="delete-btn" label="Delete post" confirmLabel="Delete for good?" onConfirm={removePost} />}
          </div>

          <section className="comments" aria-label="Comments">
            <h2>{post.commentCount === 0 ? 'No comments yet' : post.commentCount === 1 ? '1 comment' : `${post.commentCount} comments`}</h2>
            {comments?.map((c) => (
              <div className="comment" key={c.id}>
                <a className="comment-avatar" href={`#u-${c.author.username}`} onClick={onClose} aria-label={`${c.author.displayName}'s profile`} tabIndex={-1}>
                  <Avatar user={c.author} size={28} />
                </a>
                <p><a href={`#u-${c.author.username}`} onClick={onClose}>{c.author.displayName}</a> {c.body}</p>
                {c.author.isMe && <ConfirmButton className="delete-btn comment-delete" label="Delete" confirmLabel="Delete?" onConfirm={() => removeComment(c.id)} />}
              </div>
            ))}
            {!phone && commentForm}
          </section>
        </motion.div>
      </motion.article>
      </motion.div>
      {phone && (
        <motion.div className="modal-bar panel" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.18 } }} exit={{ opacity: 0, y: 24, transition: { duration: 0.12 } }}>
          {heart}
          {commentForm}
        </motion.div>
      )}
    </div>
  )
}
