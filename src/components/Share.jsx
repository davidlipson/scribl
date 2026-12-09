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
const ImageIcon = () => icon('M8 3.500h8a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3z M5.500 16l3.500-3.500 3 3 2-2 4.500 4.500', 16)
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

// On an opened post: a Share button and, under the row it sits in, a small
// panel with the link and (for your own posts) a picture for a story.
export function PostShare({ post }) {
  const [open, setOpen] = useState(false)
  const [story, setStory] = useState(false)
  const url = postLink(post)
  const [copyState, copy] = useCopy(url)
  return (
    <>
      <button className={`share-btn${open ? ' is-on' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ShareIcon /> Share
      </button>
      {open && (
        <div className="share-panel" role="group" aria-label="Share this post">
          <div className="share-options">
            <button className="btn btn-quiet share-option" onClick={copy}>
              {copyState === 'copied' ? <TickIcon /> : <LinkIcon />}
              <span role="status">{copyState === 'copied' ? 'Link copied' : 'Copy link'}</span>
            </button>
            {post.author.isMe && (
              <button className="btn btn-quiet share-option" onClick={() => setStory((s) => !s)} aria-expanded={story}>
                <ImageIcon /> Story image
              </button>
            )}
          </div>
          {copyState === 'manual' && <LinkField url={url} />}
          {story && <StoryImage post={post} />}
        </div>
      )}
    </>
  )
}

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))

// The story picture: drawn once, shown as a preview you can save or share.
function StoryImage({ post }) {
  const [image, setImage] = useState(null) // { src, file } once drawn
  const [failed, setFailed] = useState(false)
  const [note, setNote] = useState(null)
  const name = `up2-${post.author.username}-${post.day}.png`

  useEffect(() => {
    let live = true
    drawStory(post).then(async (canvas) => {
      const src = canvas.toDataURL('image/png')
      const blob = await toBlob(canvas)
      if (live) setImage({ src, file: blob && typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null })
    }).catch(() => live && setFailed(true))
    return () => { live = false }
  }, [post.id])

  if (failed) return <p className="share-note" role="alert">Could not make the image. Close this and try again.</p>
  if (!image) return <div className="story-preview is-loading" aria-busy="true" />

  const canShare = !!image.file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [image.file] })
  // A refused download fails without telling the page, so say what to do if nothing arrives.
  const save = () => {
    try {
      const a = document.createElement('a')
      a.href = image.src
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setNote('If the image did not download, press and hold it to save it.')
    } catch { setNote('Could not download here. Press and hold the image to save it.') }
  }
  const share = async () => {
    try { await navigator.share({ files: [image.file] }); setNote(null) } catch (e) {
      if (e?.name !== 'AbortError') setNote('Could not open sharing here. Save the image, then add it to your story.')
    }
  }

  return (
    <div className="story">
      <img className="story-preview" src={image.src} width="1080" height="1920" alt={`Story image of your post from ${post.day}`} />
      <div className="story-side">
        <p className="share-note">Sized for an Instagram story, in your current colours.</p>
        <div className="story-actions">
          <button className="btn btn-primary" onClick={save}>Save image</button>
          {canShare && <button className="btn btn-quiet" onClick={share}>Share</button>}
        </div>
        {note && <p className="share-note" role="status">{note}</p>}
      </div>
    </div>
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
