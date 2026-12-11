import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../data/index.js'
import { Avatar } from './ui.jsx'

// Wraps the heart button on an opened post. On your own posts, pointing at
// the heart with a mouse, or pressing and holding it (the only way on a touch
// screen, where a plain tap still just likes), fans out up to
// three small circles, popping up one after another: the people who liked it,
// or with more than three likes, two of them and a "+N" for the rest. Pointing
// at (or pressing) one makes it grow a little and nudges the others aside;
// pressing any of them opens the full list. On anyone else's post this adds nothing.
export function Likers({ post, onNavigate, children }) {
  const mine = post.author.isMe && post.heartCount > 0
  const [people, setPeople] = useState(null)
  const [show, setShow] = useState(false)
  const [open, setOpen] = useState(false)
  const [hot, setHot] = useState(null) // which circle is pointed at
  const wrap = useRef(null)
  const timer = useRef(null)
  const held = useRef(false) // the press just released was a hold, so it must not also like

  // Press and hold the heart: after a moment the circles appear instead of a like.
  const HOLD_MS = 420
  const press = (e) => {
    if (e.target.closest('.likers-fan')) return
    held.current = false
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { held.current = true; setShow(true); navigator.vibrate?.(8) }, HOLD_MS)
  }
  const release = () => clearTimeout(timer.current)
  useEffect(() => () => clearTimeout(timer.current), [])
  // Opened by holding on a touch screen, they stay until you tap somewhere else.
  useEffect(() => {
    if (!show) return
    const outside = (e) => { if (e.pointerType !== 'mouse' && !wrap.current?.contains(e.target)) setShow(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [show])

  // Who liked it: fetched the first time it is needed, and again when the count changes.
  const wanted = mine && (show || open)
  useEffect(() => { setPeople(null) }, [post.id, post.heartCount])
  useEffect(() => {
    if (!wanted || people) return
    let live = true
    api.listHearts(post.id).then((list) => live && setPeople(list)).catch(() => live && setPeople([]))
    return () => { live = false }
  }, [wanted, people, post.id])
  useEffect(() => { setOpen(false); setShow(false) }, [post.id])

  if (!mine) return children
  const all = people || []
  // Always at most three circles: three people, or two people and the count of the rest.
  const faces = all.length > 3 ? [...all.slice(0, 2), { id: 'more', more: all.length - 2 }] : all
  const fanned = show && faces.length > 0

  return (
    <span className="likers" ref={wrap}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setShow(true)}
      onPointerLeave={(e) => { release(); if (e.pointerType === 'mouse') setShow(false) }}
      onPointerDown={press} onPointerUp={release} onPointerCancel={release}
      onClickCapture={(e) => { if (held.current && !e.target.closest('.likers-fan')) { held.current = false; e.preventDefault(); e.stopPropagation() } }}
      onContextMenu={(e) => e.preventDefault()}>
      {children}
      {fanned && (
        <button type="button" className="likers-fan" onClick={() => setOpen(true)} onPointerLeave={() => setHot(null)}
          aria-label={`See who liked this post (${post.heartCount})`}>
          {faces.map((p, i) => {
            const mid = (faces.length - 1) / 2
            const style = {
              '--i': i, '--turn': `${(i - mid) * 13}deg`, '--drop': `${Math.abs(i - mid) * 5}px`,
              '--shift': hot === null || hot === i ? '0px' : `${i < hot ? -7 : 7}px`, '--grow': hot === i ? 1.22 : 1,
            }
            return (
              <span key={p.id} className={`likers-face${hot === i ? ' is-hot' : ''}`} style={style} onPointerEnter={() => setHot(i)} onPointerDown={() => setHot(i)}>
                {p.more ? <span className="avatar likers-more" style={{ width: 30, height: 30 }}>+{p.more}</span> : <Avatar user={p} size={30} />}
              </span>
            )
          })}
        </button>
      )}
      {open && <LikersDialog post={post} people={people} onClose={() => { setOpen(false); setShow(false); setHot(null) }} onNavigate={onNavigate} />}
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
