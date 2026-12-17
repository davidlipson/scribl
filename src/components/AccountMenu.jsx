import { useEffect, useRef, useState } from 'react'
import { openSubmitPhoto } from './Photos.jsx'
import { api } from '../data/index.js'
import { Avatar } from './ui.jsx'
import { ModeItems } from './ModeSwitch.jsx'
import { copyText, inviteLink } from './Share.jsx'

// Your avatar in the top bar. It opens a small menu: your profile, invite
// friends (copies your invite link; `onInvited(copied, link)` reports back), sign out.
// On a phone it also holds the colour modes (`mode` is passed only then).
export function AccountMenu({ user, mode, onChooseMode, onInvited }) {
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
          <button className="mode-item" role="menuitem" onClick={() => { setOpen(false); openSubmitPhoto() }}>
            <span className="menu-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16"><rect x="3.500" y="5" width="17" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.800" /><circle cx="9" cy="10" r="1.600" fill="currentColor" /><path d="M5 17l4.500-4.500 3.500 3.500 2.500-2.500L20 17" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinejoin="round" strokeLinecap="round" /></svg>
            </span>
            Submit a photo
          </button>
          {user.isAdmin && (
            <a className="mode-item" role="menuitem" href="#photos" onClick={() => setOpen(false)}>
              <span className="menu-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16"><rect x="3.500" y="5" width="17" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.800" /><circle cx="9" cy="10" r="1.600" fill="currentColor" /><path d="M5 17l4.500-4.500 3.500 3.500 2.500-2.500L20 17" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinejoin="round" strokeLinecap="round" /></svg>
            </span>
              Choose photos
            </a>
          )}
          <button className="mode-item" role="menuitem" onClick={async () => { setOpen(false); const link = inviteLink(user.username); onInvited(await copyText(link), link) }}>
            <span className="menu-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16"><circle cx="10" cy="8.500" r="3.500" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M3.500 19.500c.700-3.300 3.300-5 6.500-5 1.300 0 2.500.300 3.500.800M18 14v6M15 17h6" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" /></svg>
            </span>
            Invite friends
          </button>
          {mode && (
            <>
              <hr />
              <ModeItems mode={mode} onChoose={(next) => { onChooseMode(next); setOpen(false) }} />
              <hr />
            </>
          )}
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
