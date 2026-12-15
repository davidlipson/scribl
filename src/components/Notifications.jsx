import { useEffect, useRef, useState } from 'react'
import { api } from '../data/index.js'
import { Avatar } from './ui.jsx'

const TEXT = {
  heart: 'hearted your post',
  comment: 'commented on your post',
  mention: 'tagged you',
  follow: 'started following you',
  follow_request: 'asked to follow you',
  request_accepted: 'approved your follow request',
}

// "now", "12m", "2h", "3d", "5w"
function ago(iso) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`
  if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / (60 * 24))}d`
  return `${Math.floor(minutes / (60 * 24 * 7))}w`
}

// The bell in the top bar. A dot means something is unread; opening the list
// marks everything read, though rows that were new stay marked until it closes.
export function Notifications({ user, onChange }) {
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const [items, setItems] = useState(null)
  const [answered, setAnswered] = useState({}) // notification id -> 'approved' | 'declined'
  const [error, setError] = useState(false)
  const wrap = useRef(null)

  useEffect(() => {
    let live = true
    const check = () => api.unreadCount().then((n) => live && setUnread(n)).catch(() => {})
    check()
    const t = setInterval(check, 60000)
    return () => { live = false; clearInterval(t) }
  }, [user.id])

  useEffect(() => {
    if (!open) return
    let live = true
    setError(false)
    api.listNotifications()
      .then((list) => { if (live) { setItems(list); setUnread(0) } return api.markNotificationsRead() })
      .catch(() => live && setError(true))
    const outside = (e) => !wrap.current?.contains(e.target) && setOpen(false)
    const escape = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { live = false; document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  const answer = async (n, accept) => {
    setAnswered((a) => ({ ...a, [n.id]: accept ? 'approved' : 'declined' }))
    try { await api.answerRequest(n.actor.id, accept); onChange?.() } catch { setAnswered((a) => ({ ...a, [n.id]: undefined })) }
  }

  return (
    <div className="mode" ref={wrap}>
      <button className="icon-btn mode-btn bell-btn" aria-expanded={open} aria-haspopup="true"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M6.500 16.500v-5.500a5.500 5.500 0 0 1 11 0v5.500l1.500 2H5zM10 20.500a2.200 2.200 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {unread > 0 && <span className="bell-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div className="mode-pop panel notes-pop" role="dialog" aria-label="Notifications">
          <h2 className="notes-title">Notifications</h2>
          {error && <p className="notes-empty">Could not load notifications. Close this and try again.</p>}
          {!error && items && !items.length && <p className="notes-empty">Nothing new yet.</p>}
          {!error && items && items.length > 0 && (
            <ul className="notes">
              {items.map((n) => {
                const href = n.postId ? `#post-${n.postAuthor || user.username}-${n.postId}` : `#u-${n.actor.username}`
                const state = answered[n.id]
                return (
                  <li key={n.id} className={`note${n.read ? '' : ' is-unread'}`}>
                    <a className="note-link" href={href} onClick={() => setOpen(false)}>
                      <Avatar user={n.actor} size={36} />
                      <span className="note-text">
                        <span><strong>{n.actor.displayName}</strong> {TEXT[n.kind]}</span>
                        {n.postExcerpt && <small>{n.postExcerpt}</small>}
                      </span>
                      <time dateTime={n.createdAt}>{ago(n.createdAt)}</time>
                    </a>
                    {n.kind === 'follow_request' && (
                      <div className="note-actions">
                        {state
                          ? <span className="muted">{state === 'approved' ? 'Approved' : 'Declined'}</span>
                          : <>
                              <button className="note-answer is-yes" onClick={() => answer(n, true)} aria-label={`Approve ${n.actor.displayName}`} title="Approve">
                                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M5.500 12.500l4.500 4.500 8.500-9.500" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                              </button>
                              <button className="note-answer" onClick={() => answer(n, false)} aria-label={`Decline ${n.actor.displayName}`} title="Decline">
                                <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
                              </button>
                            </>}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
