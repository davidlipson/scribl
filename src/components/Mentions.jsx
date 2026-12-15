import { useEffect, useState } from 'react'
import { api } from '../data/index.js'
import { Avatar } from './ui.jsx'

// The list of people that appears while you type "@na…" in a post or a
// comment. The box that owns the text tells it what is being typed with
// setQuery (null closes it), passes its key presses to onKey first, and
// draws `list` near the text. `pick(person)` is called with the choice.
export function useMentions(pick) {
  const [query, setQuery] = useState(null)
  const [people, setPeople] = useState([])
  const [at, setAt] = useState(0)

  useEffect(() => {
    if (!query) { setPeople([]); return }
    let live = true
    const t = setTimeout(() => {
      api.searchPeople(query).then((found) => { if (live) { setPeople(found.filter((p) => !p.isMe).slice(0, 5)); setAt(0) } }).catch(() => {})
    }, 120)
    return () => { live = false; clearTimeout(t) }
  }, [query])

  const open = query != null && people.length > 0
  const choose = (person) => { setQuery(null); setPeople([]); pick(person) }
  // Returns true when the key was used here and the box should ignore it.
  const onKey = (e) => {
    if (!open) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : people.length - 1)) % people.length); return true }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(people[at]); return true }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQuery(null); return true }
    return false
  }
  const list = open && (
    <ul className="mention-pop panel" role="listbox" aria-label="People to tag">
      {people.map((p, i) => (
        // mousedown, not click, so the text keeps its cursor
        <li key={p.id} role="option" aria-selected={i === at} className={i === at ? 'is-on' : ''}
          onMouseDown={(e) => { e.preventDefault(); choose(p) }} onMouseEnter={() => setAt(i)}>
          <Avatar user={p} size={28} />
          <span><strong>{p.displayName}</strong> <small>@{p.username}</small></span>
        </li>
      ))}
    </ul>
  )
  return { setQuery, onKey, list, open }
}
