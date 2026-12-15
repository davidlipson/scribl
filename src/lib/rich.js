// Formatting inside a post. Posts are stored as plain text with three marks,
// the same ones Markdown uses, so any app can read them:
//   **bold**   *italic*   __underline__
// A mark only counts when it hugs the words it wraps ("2 * 3 * 4" stays as typed).

const MARKS = [
  // three stars is both at once; it has to be tried first or the stars pair up wrongly
  { tag: 'bi', re: /\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/ },
  { tag: 'b', re: /\*\*(?=\S)([\s\S]*?\S)\*\*/ },
  { tag: 'u', re: /__(?=\S)([\s\S]*?\S)__/ },
  { tag: 'i', re: /\*(?=\S)([\s\S]*?\S)\*/ },
]

// Text -> a tree: strings, and { tag: 'b' | 'i' | 'u', children }.
export function parseRich(text) {
  const out = []
  let rest = text
  while (rest) {
    let best = null
    for (const mark of MARKS) {
      const m = mark.re.exec(rest)
      if (m && (!best || m.index < best.m.index)) best = { mark, m } // ties go to the earlier mark in the list
    }
    if (!best) { out.push(rest); break }
    if (best.m.index) out.push(rest.slice(0, best.m.index))
    const inner = parseRich(best.m[1])
    out.push(best.mark.tag === 'bi' ? { tag: 'b', children: [{ tag: 'i', children: inner }] } : { tag: best.mark.tag, children: inner })
    rest = rest.slice(best.m.index + best.m[0].length)
  }
  return out
}

// The words alone, marks removed: for previews, word counts and pictures.
const flat = (nodes) => nodes.map((n) => (typeof n === 'string' ? n : flat(n.children))).join('')
export const plainText = (text) => (text ? flat(parseRich(text)) : '')

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const html = (nodes) => nodes.map((n) => (typeof n === 'string' ? escape(n).replace(/\n/g, '<br>') : `<${n.tag}>${html(n.children)}</${n.tag}>`)).join('')
// Text -> what the writing box shows. A final line break needs a second <br> to be visible.
export const richToHtml = (text) => (text ? html(parseRich(text)) + (text.endsWith('\n') ? '<br>' : '') : '')

// The writing box's contents -> text with marks.
export function htmlToRich(root) {
  const runs = [] // { t, b, i, u } pieces of text, and '\n'
  const BLOCK = { DIV: 1, P: 1, LI: 1 }
  const walk = (node, marks) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        if (n.data) runs.push({ t: n.data.replace(/ /g, ' '), ...marks })
      } else if (n.nodeType === 1) {
        if (n.tagName === 'BR') { runs.push('\n'); continue }
        if (BLOCK[n.tagName] && runs.length && runs[runs.length - 1] !== '\n') runs.push('\n')
        const s = n.style
        walk(n, {
          b: marks.b || n.tagName === 'B' || n.tagName === 'STRONG' || s.fontWeight === 'bold' || Number(s.fontWeight) >= 600,
          i: marks.i || n.tagName === 'I' || n.tagName === 'EM' || s.fontStyle === 'italic',
          u: marks.u || n.tagName === 'U' || (s.textDecorationLine || s.textDecoration || '').includes('underline'),
        })
      }
    }
  }
  walk(root, { b: false, i: false, u: false })
  // Browsers keep a spare <br> at the very end so the last empty line can hold the cursor.
  let last = root
  while (last.lastChild) last = last.lastChild
  if (last.tagName === 'BR' && runs[runs.length - 1] === '\n') runs.pop()

  // Break text at line ends, so no mark ever runs across lines.
  const pieces = []
  for (const r of runs) {
    if (r === '\n') { pieces.push(r); continue }
    r.t.split('\n').forEach((t, k) => { if (k) pieces.push('\n'); if (t) pieces.push({ ...r, t }) })
  }
  // Join neighbours with the same marks, then wrap each stretch once.
  const merged = []
  for (const p of pieces) {
    const prev = merged[merged.length - 1]
    if (p !== '\n' && prev && prev !== '\n' && prev.b === p.b && prev.i === p.i && prev.u === p.u) prev.t += p.t
    else merged.push(p === '\n' ? p : { ...p })
  }
  return merged.map((p) => {
    if (p === '\n') return p
    const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(p.t)
    if (!core || !(p.b || p.i || p.u)) return p.t
    const open = (p.b ? '**' : '') + (p.u ? '__' : '') + (p.i ? '*' : '')
    const close = (p.i ? '*' : '') + (p.u ? '__' : '') + (p.b ? '**' : '')
    return lead + open + core + close + trail
  }).join('')
}

// Tagging: @handle anywhere in a post or a comment. A handle is 2 to 20
// letters or digits; the @ must not follow a letter, digit or dot, so email
// addresses are left alone. The database uses the same rule to decide who to tell.
const MENTION = /(^|[^A-Za-z0-9_@.])@([A-Za-z0-9]{2,20})(?![A-Za-z0-9])/g
// A string -> strings and { handle, text } pieces.
export function splitMentions(text) {
  const out = []
  let from = 0
  for (const m of text.matchAll(MENTION)) {
    const at = m.index + m[1].length
    if (at > from) out.push(text.slice(from, at))
    out.push({ handle: m[2].toLowerCase(), text: '@' + m[2] })
    from = at + 1 + m[2].length
  }
  if (from < text.length) out.push(text.slice(from))
  return out
}
export const mentionedHandles = (text) => [...new Set(splitMentions(text || '').filter((p) => typeof p !== 'string').map((p) => p.handle))]
// The tag being typed just before the cursor, if any: "…hello @ma" -> "ma".
export const mentionBeingTyped = (before) => { const m = /(^|[^A-Za-z0-9_@.])@([A-Za-z0-9]{0,20})$/.exec(before); return m ? m[2] : null }
