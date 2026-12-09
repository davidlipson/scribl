import { useEffect, useState } from 'react'
import { api } from '../data/index.js'

export function Avatar({ user, size = 28 }) {
  const initials = user.displayName.split(/\s+/).map((w) => w[0]).slice(0, 2).join('')
  return user.avatarUrl
    ? <img className="avatar" src={user.avatarUrl} alt="" width={size} height={size} referrerPolicy="no-referrer" />
    : <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">{initials}</span>
}

export const HeartIcon = ({ filled }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"
      fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
)
const HEART = 'M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z'
const SPARKS = 7

// Heart with its count. Turning it on throws out a small ring of hearts.
export function HeartButton({ on, count, onToggle }) {
  const [burst, setBurst] = useState(0)
  const press = () => { if (!on) setBurst((n) => n + 1); onToggle() }
  return (
    <button className={`heart-btn${on ? ' is-on' : ''}`} onClick={press} aria-pressed={on} aria-label={`${on ? 'Remove heart' : 'Heart'}, ${count} so far`}>
      <span className="heart-icon">
        <HeartIcon filled={on} />
        {burst > 0 && (
          <span className="burst" key={burst} aria-hidden="true">
            {Array.from({ length: SPARKS }, (_, i) => (
              <i key={i} style={{ '--a': `${(360 / SPARKS) * i + burst * 24}deg`, '--d': `${18 + (i % 3) * 5}px` }}>
                <svg viewBox="0 0 24 24"><path d={HEART} fill="currentColor" /></svg>
              </i>
            ))}
          </span>
        )}
      </span>
      {count}
    </button>
  )
}

export const CommentIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.5 3.5v-3.500a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
)

// For things that cannot be undone. The first press asks; the second does it.
// It stands down by itself after a few seconds or when you move away.
export function ConfirmButton({ label, confirmLabel, onConfirm, className = '' }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button type="button" className={`${className}${armed ? ' is-armed' : ''}`} onBlur={() => setArmed(false)}
      onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? confirmLabel : label}
    </button>
  )
}

// A small padlock shown after a private person's name.
export const LockIcon = () => (
  <svg className="lock" viewBox="0 0 24 24" width="14" height="14" role="img" aria-label="Private account">
    <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M8.5 10.500V8a3.500 3.500 0 0 1 7 0v2.500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
)

// Follow, Requested or Following. Following a private account asks first, so
// the state shown is always the one the server answers with.
// `small` is the compact version used under the name in an opened post.
export function FollowButton({ person, onChange, small }) {
  const [state, setState] = useState(person.followState ?? (person.followedByMe ? 'following' : 'none'))
  useEffect(() => { if (person.followState) setState(person.followState) }, [person.followState])
  if (person.isMe) return null
  const toggle = async () => {
    const before = state
    const on = state === 'none'
    setState(on ? (person.isPrivate ? 'requested' : 'following') : 'none')
    try { const next = await api.setFollow(person.id, on); setState(next); onChange?.(next) } catch { setState(before) }
  }
  const label = state === 'following' ? 'Following' : state === 'requested' ? 'Requested' : person.isPrivate ? 'Ask to follow' : 'Follow'
  return (
    <button type="button" className={`btn ${small ? 'follow-mini' : 'follow-btn'} ${state === 'none' ? 'btn-primary' : 'btn-quiet'}${state === 'requested' ? ' is-requested' : ''}`}
      onClick={toggle} aria-pressed={state !== 'none'} title={state === 'requested' ? 'Cancel request' : undefined}>
      {label}
    </button>
  )
}
