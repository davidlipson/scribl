import { useEffect, useRef, useState } from 'react'
import { api } from '../data/index.js'
import { store } from '../lib/util.js'

// The three colour modes, applied as data-mode on <html>; styles.css defines
// the colours for each. The choice is saved on the person's profile, so it
// follows them to any device. A copy in this browser lets the page paint in
// the right colours before the profile has loaded.
const MODES = [
  { key: 'default', label: 'Default' },
  { key: 'dark', label: 'Dark' },
  { key: 'vibrant', label: 'Vibrant' },
]
const KEY = 'scribl-mode'

export function applyMode(mode) {
  if (mode === 'default') delete document.documentElement.dataset.mode
  else document.documentElement.dataset.mode = mode
}
export function savedMode() {
  const saved = store.get(KEY)
  return MODES.some((m) => m.key === saved) ? saved : 'default'
}

// The current mode and a way to change it. Called once, in App, so the
// top-bar button and the avatar menu (which takes over on phones) agree.
export function useColorMode(user) {
  const [mode, setMode] = useState(() => user?.colorMode || savedMode())
  // The account's setting wins over whatever this browser remembered.
  useEffect(() => { if (user?.colorMode) setMode(user.colorMode) }, [user?.id, user?.colorMode])
  useEffect(() => { applyMode(mode); store.set(KEY, mode === 'default' ? null : mode) }, [mode])
  const choose = (next) => { setMode(next); api.setColorMode(next).catch(() => {}) }
  return [mode, choose]
}

// The three choices as menu rows, used by both menus.
export function ModeItems({ mode, onChoose }) {
  return MODES.map((m) => (
    <button key={m.key} className="mode-item" role="menuitemradio" aria-checked={mode === m.key} onClick={() => onChoose(m.key)}>
      <span className={`swatch swatch-${m.key}`} aria-hidden="true" />
      {m.label}
      <span className="tick" aria-hidden="true">{mode === m.key ? '✓' : ''}</span>
    </button>
  ))
}

export function ModeSwitch({ mode, onChoose }) {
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
      <button className="icon-btn mode-btn" aria-expanded={open} aria-haspopup="menu" aria-label="Colour mode" onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="mode-pop panel" role="menu" aria-label="Colour mode">
          <ModeItems mode={mode} onChoose={(next) => { onChoose(next); setOpen(false) }} />
        </div>
      )}
    </div>
  )
}
