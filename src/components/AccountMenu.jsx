import { useEffect, useRef, useState } from 'react'
import { api } from '../data/index.js'
import { Avatar } from './ui.jsx'

// Your avatar in the top bar. It opens a small menu: your profile, the
// privacy and terms pages, sign out.
export function AccountMenu({ user }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)

  useEffect(() => {
    if (!open) return
    const outside = (e) => !wrap.current?.contains(e.target) && setOpen(false)
    const escape = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  return (
    <div className="mode" ref={wrap}>
      <button className="topbar-me" aria-expanded={open} aria-haspopup="menu" aria-label="Your account" onClick={() => setOpen((o) => !o)}>
        <Avatar user={user} size={34} />
      </button>
      {open && (
        <div className="mode-pop panel" role="menu" aria-label="Your account">
          <a className="mode-item" role="menuitem" href={`#u-${user.username}`} onClick={() => setOpen(false)}>
            <span className="menu-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="8.500" r="3.500" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M5 19.500c.800-3.300 3.600-5 7-5s6.200 1.700 7 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </span>
            Your profile
          </a>
          <a className="mode-item" role="menuitem" href="#privacy" onClick={() => setOpen(false)}>
            <span className="menu-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 3.500l6.500 2.500v5.500c0 4-2.700 7.200-6.500 9-3.800-1.800-6.500-5-6.500-9V6z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
            </span>
            Privacy
          </a>
          <a className="mode-item" role="menuitem" href="#terms" onClick={() => setOpen(false)}>
            <span className="menu-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16"><path d="M7.500 3.500h6.500l4 4v11.500a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 6 19V5a1.500 1.500 0 0 1 1.500-1.500zM9.500 12h5M9.500 15.500h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
            Terms
          </a>
          <button className="mode-item" role="menuitem" onClick={() => { setOpen(false); api.signOut() }}>
            <span className="menu-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16"><path d="M10 5H6.500A1.500 1.500 0 0 0 5 6.500v11A1.500 1.500 0 0 0 6.500 19H10M14 8l4 4-4 4M18 12H9.500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
