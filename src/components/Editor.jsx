import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { htmlToRich, mentionBeingTyped, parseRich, richToHtml, splitMentions } from '../lib/rich.js'
import { useMentions } from './Mentions.jsx'

// Formatted text for reading: **bold**, *italic*, __underline__ drawn as such,
// and each @handle as a link to that person. `onGo` runs when one is followed
// (an open post closes itself).
export function Rich({ text, onGo }) {
  const draw = (nodes) => nodes.map((n, i) => {
    if (typeof n === 'string') return splitMentions(n).map((piece, k) => (typeof piece === 'string' ? piece
      : <a key={`${i}-${k}`} className="mention" href={`#u-${piece.handle}`} onClick={onGo}>{piece.text}</a>))
    const Tag = n.tag === 'b' ? 'strong' : n.tag === 'i' ? 'em' : 'u'
    return <Tag key={i}>{draw(n.children)}</Tag>
  })
  return <>{draw(parseRich(text))}</>
}

const COMMANDS = { b: 'bold', i: 'italic', u: 'underline' }

// The writing box. `value` is text with marks (see lib/rich.js); what you see
// is the formatted result. Cmd/Ctrl + B, I and U, or the three buttons, format
// the selection or what you type next. Pasting brings in the words only.
// `extra` is anything more to show in the row of tools (the photo button).
export function Editor({ id, value, onChange, placeholder, label, extra }) {
  const box = useRef(null)
  const shown = useRef(null) // the value the box currently holds
  const [active, setActive] = useState({})

  // Text arriving from outside (a restored draft, or clearing after publishing).
  useLayoutEffect(() => {
    if (value === shown.current) return
    shown.current = value
    box.current.innerHTML = richToHtml(value)
  }, [value])

  const emit = () => {
    let text = htmlToRich(box.current)
    if (!text.trim()) { text = ''; if (box.current.innerHTML) box.current.innerHTML = '' } // lets the placeholder show again
    shown.current = text
    onChange(text)
  }
  // Which marks apply where the cursor is. State is only touched on a real
  // change: React restores the selection after every render, which reports a
  // selection change of its own, and answering each one with a state update
  // trips React's guard against endless updates during fast typing.
  const marks = useRef({})
  const sync = () => {
    const now = { b: document.queryCommandState('bold'), i: document.queryCommandState('italic'), u: document.queryCommandState('underline') }
    const was = marks.current
    if (was.b === now.b && was.i === now.i && was.u === now.u) return
    marks.current = now
    setActive(now)
  }
  useEffect(() => {
    const on = () => { if (box.current?.contains(document.getSelection()?.anchorNode)) sync() }
    document.addEventListener('selectionchange', on)
    return () => document.removeEventListener('selectionchange', on)
  }, [])

  // Tagging: while "@na…" is being typed just before the cursor, offer people.
  const typed = () => {
    const sel = document.getSelection()
    const node = sel?.anchorNode
    if (!sel?.isCollapsed || node?.nodeType !== 3 || !box.current?.contains(node)) return null
    const partial = mentionBeingTyped(node.data.slice(0, sel.anchorOffset))
    return partial == null ? null : { node, end: sel.anchorOffset, partial }
  }
  const mentions = useMentions((person) => {
    const now = typed()
    if (!now) return
    const range = document.createRange()
    range.setStart(now.node, now.end - now.partial.length - 1); range.setEnd(now.node, now.end)
    const sel = document.getSelection(); sel.removeAllRanges(); sel.addRange(range)
    document.execCommand('insertText', false, `@${person.username} `)
    emit()
  })
  const watch = () => mentions.setQuery(typed()?.partial ?? null)

  const format = (key) => { box.current.focus(); document.execCommand(COMMANDS[key]); sync(); emit() }
  const keyDown = (e) => {
    if (mentions.onKey(e)) return
    const key = e.key.toLowerCase()
    if ((e.metaKey || e.ctrlKey) && !e.altKey && COMMANDS[key]) { e.preventDefault(); format(key); return }
    // One kind of line break only, so what is stored matches what is typed.
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); document.execCommand('insertLineBreak'); emit() }
  }
  const paste = (e) => {
    e.preventDefault()
    const text = (e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n')
    const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')
    document.execCommand('insertHTML', false, safe)
    emit()
  }

  return (
    <div className="editor-wrap">
      <div id={id} ref={box} className="editor" role="textbox" aria-multiline="true" aria-label={label} data-placeholder={placeholder}
        contentEditable suppressContentEditableWarning spellCheck
        onInput={() => { emit(); watch() }} onKeyDown={keyDown} onKeyUp={watch} onClick={watch} onBlur={() => mentions.setQuery(null)} onPaste={paste} onDrop={(e) => e.preventDefault()} />
      {mentions.list}
      <div className="editor-tools" role="toolbar" aria-label="Formatting">
        {[['b', 'Bold', 'B'], ['i', 'Italic', 'I'], ['u', 'Underline', 'U']].map(([key, name, glyph]) => (
          // mousedown, not click, so the selection in the text is not lost
          <button key={key} type="button" className={`editor-tool is-${key}${active[key] ? ' is-on' : ''}`} aria-label={name} aria-pressed={!!active[key]} title={name}
            onMouseDown={(e) => { e.preventDefault(); format(key) }}>{glyph}</button>
        ))}
        {extra}
      </div>
    </div>
  )
}
