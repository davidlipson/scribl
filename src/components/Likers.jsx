import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../data/index.js'
import { Avatar } from './ui.jsx'

// Wraps the heart button on an opened post. On your own posts, pointing at
// the heart (or, on a touch screen, simply opening the post) fans out up to
// three small avatars of people who liked it, popping up one after another.
// Pressing the fan opens the full list. On anyone else's post this adds nothing.
export function Likers({ post, onNavigate, children }) {
  const mine = post.author.isMe && post.heartCount > 0
  const [people, setPeople] = useState(null)
  const [show, setShow] = useState(false)
  const [open, setOpen] = useState(false)
  const touch = useRef(typeof matchMedia === 'function' && matchMedia('(hover: none)').matches).current

  // Who liked it: fetched the first time it is needed, and again when the count changes.
  const wanted = mine && (show || touch || open)
  useEffect(() => { setPeople(null) }, [post.id, post.heartCount])
  useEffect(() => {
    if (!wanted || people) return
    let live = true
    api.listHearts(post.id).then((list) => live && setPeople(list)).catch(() => live && setPeople([]))
    return () => { live = false }
  }, [wanted, people, post.id])
  useEffect(() => { setOpen(false); setShow(false) }, [post.id])

  if (!mine) return children
  const faces = (people || []).slice(0, 3)
  const fanned = (show || touch) && faces.length > 0

  return (
    <span className="likers"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setShow(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setShow(false)}>
      {children}
      {fanned && (
        <button type="button" className="likers-fan" style={{ '--n': faces.length }} onClick={() => setOpen(true)}
          aria-label={`See who liked this post (${post.heartCount})`}>
          {faces.map((p, i) => (
            <span key={p.id} className="likers-face" style={{ '--i': i, '--turn': `${(i - (faces.length - 1) / 2) * 13}deg`, '--drop': `${Math.abs(i - (faces.length - 1) / 2) * 5}px` }}><Avatar user={p} size={30} /></span>
          ))}
        </button>
      )}
      {open && <LikersDialog post={post} people={people} onClose={() => setOpen(false)} onNavigate={onNavigate} />}
    </span>
  )
}

function LikersDialog({ post, people, onClose, onNavigate }) {
  const box = useRef(null)
  useEffect(() => {
    box.current?.focus()
    // Escape closes this list only, not the post underneath.
    const key = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose() } }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])
  return createPortal(
    <div className="likers-layer" onClick={onClose}>
      <div className="likers-dialog panel" role="dialog" aria-modal="true" aria-label="People who liked this post" tabIndex={-1} ref={box} onClick={(e) => e.stopPropagation()}>
        <header className="likers-head">
          <h2>{post.heartCount} {post.heartCount === 1 ? 'like' : 'likes'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </header>
        {!people ? <p className="muted" aria-busy="true">Loading</p> : (
          <ul className="likers-list">
            {people.map((p) => (
              <li key={p.id}>
                <a className="people-row" href={`#u-${p.username}`} onClick={() => { onClose(); onNavigate?.() }}>
                  <Avatar user={p} size={36} />
                  <span><strong>{p.isMe ? 'You' : p.displayName}</strong><small>@{p.username}</small></span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>,
    document.body,
  )
}
