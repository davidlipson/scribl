import { useEffect, useRef, useState } from 'react'
import { drawStory } from '../lib/story.js'

const here = () => `${location.origin}${location.pathname}`
const postLink = (post) => `${here()}#post-${post.author.username}-${post.id}`
const profileLink = (username) => `${here()}#u-${username}`

const icon = (d, size = 18) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
const ShareIcon = ({ size }) => icon('M12 15V4 M8 7.500l4-4 4 4 M5.500 12v6a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-6', size)
const LinkIcon = () => icon('M10.500 13.500a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1 M13.500 10.500a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1', 16)
const TickIcon = () => icon('M5.500 12.500l4.500 4.500 8.500-9.500', 16)

// Copying can be refused (older browsers, sandboxed frames). Try the
// clipboard, then the old way; report whether either worked.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch { /* try the old way */ }
  const box = document.createElement('textarea')
  box.value = text
  box.setAttribute('readonly', '')
  box.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
  document.body.appendChild(box)
  box.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { /* refused */ }
  box.remove()
  return ok
}

// 'idle' -> 'copied' for a moment, or 'manual' when copying was refused and
// the link has to be shown for copying by hand.
function useCopy(text) {
  const [state, setState] = useState('idle')
  useEffect(() => {
    if (state !== 'copied') return
    const t = setTimeout(() => setState('idle'), 2400)
    return () => clearTimeout(t)
  }, [state])
  const copy = async () => setState((await copyText(text)) ? 'copied' : 'manual')
  return [state, copy, () => setState('idle')]
}

// The link itself, selected and ready to copy by hand.
function LinkField({ url }) {
  const field = useRef(null)
  useEffect(() => { field.current?.focus(); field.current?.select() }, [])
  return (
    <p className="share-manual">
      <label htmlFor="share-link">Could not copy here. Select the link and copy it.</label>
      <input id="share-link" ref={field} readOnly value={url} onFocus={(e) => e.target.select()} />
    </p>
  )
}

const DownloadIcon = () => icon('M12 4.500v10 M7.500 10.500l4.500 4.500 4.500-4.500 M5 19.500h14', 16)

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))

// Make the picture of a post (sized for a story) and hand it over at once:
// the phone's share sheet where it takes files (that is how you save to
// Photos or post to a story), otherwise a normal download.
async function downloadPicture(post) {
  const canvas = await drawStory(post)
  const name = `up2-${post.author.username}-${post.day}.png`
  const blob = await toBlob(canvas)
  const file = blob && typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null
  const touch = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches
  if (touch && file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return } catch (e) {
      if (e?.name === 'AbortError') return // they closed the sheet
    }
  }
  const a = document.createElement('a')
  a.href = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png')
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  if (blob) setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

// On an opened post: a share icon. Pointing at it (or tapping it on a touch
// screen, or tabbing to it) unfolds one pill beside it holding Copy link and,
// for your own posts and posts by public accounts, Download (a picture of the
// post). Nothing opens underneath.
export function PostShare({ post }) {
  const [open, setOpen] = useState(false)
  const [picture, setPicture] = useState('idle') // 'idle' | 'working' | 'failed'
  const url = postLink(post)
  const [copyState, copy] = useCopy(url)
  const wrap = useRef(null)
  const byMouse = useRef(false)

  const download = async () => {
    if (picture === 'working') return
    setPicture('working')
    try { await downloadPicture(post); setPicture('idle') } catch { setPicture('failed') }
  }

  // Touch has no hover: a tap opens it, and a tap anywhere else closes it.
  useEffect(() => {
    if (!open) return
    const outside = (e) => { if (e.pointerType !== 'mouse' && !wrap.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  return (
    <>
      <span className="share" ref={wrap}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') { byMouse.current = true; setOpen(true) } }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') { byMouse.current = false; setOpen(false) } }}
        onFocus={() => setOpen(true)}
        onBlur={(e) => { if (!byMouse.current && !e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
        <button className={`share-btn${open ? ' is-on' : ''}`} aria-label="Share this post" aria-expanded={open}
          onClick={() => { if (!byMouse.current) setOpen(true) }}>
          <ShareIcon />
        </button>
        {open && (
          <span className="share-options" role="group" aria-label="Share this post">
            <button className="share-option" onClick={copy}>
              {copyState === 'copied' ? <TickIcon /> : <LinkIcon />}
              <span role="status">{copyState === 'copied' ? 'Link copied' : 'Copy link'}</span>
            </button>
            {/* Your own posts, and posts by public accounts. A private account's writing never becomes a shareable image. */}
            {(post.author.isMe || !post.author.isPrivate) && (
              <button className="share-option" onClick={download} disabled={picture === 'working'}>
                <DownloadIcon />
                <span role="status">{picture === 'working' ? 'Preparing' : picture === 'failed' ? 'Try again' : 'Download'}</span>
              </button>
            )}
          </span>
        )}
      </span>
      {/* Only when copying was refused: the link, to copy by hand. */}
      {copyState === 'manual' && <div className="share-fallback"><LinkField url={url} /></div>}
    </>
  )
}

// On a profile: a small button that copies the link to it.
export function ProfileShare({ username }) {
  const url = profileLink(username)
  const [state, copy, reset] = useCopy(url)
  const wrap = useRef(null)
  useEffect(() => {
    if (state !== 'manual') return
    const outside = (e) => !wrap.current?.contains(e.target) && reset()
    const escape = (e) => e.key === 'Escape' && reset()
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [state])
  return (
    <span className="share-wrap" ref={wrap}>
      <button className="icon-btn profile-share" onClick={copy} aria-label="Copy link to this profile" title="Copy link to this profile">
        {state === 'copied' ? <TickIcon /> : <ShareIcon size={18} />}
      </button>
      {state === 'copied' && <span className="share-pop panel" role="status">Link copied</span>}
      {state === 'manual' && <div className="share-pop panel is-manual"><LinkField url={url} /></div>}
    </span>
  )
}
