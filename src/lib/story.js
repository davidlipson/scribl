import { plainText } from './rich.js'
// Draws one post as a 1080x1920 picture for an Instagram story.
import { QUESTION } from '../data/index.js'
import { longDate } from './util.js'

const W = 1080
const H = 1920
const CARD = { x: 72, w: W - 144, pad: 76, radius: 60 }
// Stories cover the top and bottom of the picture with their own controls.
const SAFE = { top: 210, bottom: 1540 }
const FONT = "'Hanken Grotesk', 'Avenir Next', 'Segoe UI', system-ui, sans-serif"
const SIZE = 44 // the post's type: about 16px when the story fills a phone screen
const LEADING = 62

// Canvas cannot read the CSS gradients, so the pools of light behind the page
// are repeated here: [x, y, radius, colour], placed for a tall picture.
const POOLS = {
  default: [[0.1, 0.2, 720, 'rgba(206, 211, 224, 0.5)'], [0.95, 0.52, 760, 'rgba(210, 214, 226, 0.42)'], [0.25, 0.95, 780, 'rgba(216, 219, 230, 0.48)']],
  dark: [[0.1, 0.18, 760, 'rgba(120, 128, 160, 0.3)'], [0.95, 0.5, 760, 'rgba(130, 136, 165, 0.22)'], [0.3, 0.98, 820, 'rgba(96, 102, 130, 0.3)']],
}
// Vibrant: the violet, pink and orange of that mode's own posts and buttons.
const VIBRANT = ['#6f55ff', '#c247ff', '#ff4d8d', '#ff8a3d']

const font = (weight, size) => `${weight} ${size}px ${FONT}`

function colours() {
  const css = getComputedStyle(document.documentElement)
  const token = (name) => css.getPropertyValue(name).trim()
  const mode = document.documentElement.dataset.mode
  if (mode === 'vibrant') return { mode, ink: token('--mine-ink'), muted: token('--mine-muted'), card: token('--mine-ink'), cardAlpha: 0.16, edge: token('--mine-edge'), shadow: 0.16 }
  return { mode: mode === 'dark' ? 'dark' : 'default', page: token('--page'), ink: token('--ink'), muted: token('--muted'), card: token('--surface'), cardAlpha: mode === 'dark' ? 0.72 : 0.78, edge: token('--line'), shadow: mode === 'dark' ? 0.5 : 0.12 }
}

function background(ctx, c) {
  if (c.mode === 'vibrant') {
    const g = ctx.createLinearGradient(0, 0, W, H)
    VIBRANT.forEach((colour, i) => g.addColorStop(i / (VIBRANT.length - 1), colour))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    return
  }
  ctx.fillStyle = c.page
  ctx.fillRect(0, 0, W, H)
  for (const [x, y, r, colour] of POOLS[c.mode]) {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r)
    g.addColorStop(0, colour)
    g.addColorStop(1, 'rgba(128, 128, 140, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Break the post into lines that fit `width`, at most `maxLines` of them.
// A blank entry is the gap between two paragraphs. If the post does not fit,
// the last line ends with an ellipsis.
function wrap(ctx, text, width, maxLines) {
  const lines = []
  let cut = false
  const paragraphs = plainText(text).split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean)
  // A paragraph gap is half a line tall, so two of them use up one line.
  const used = () => lines.reduce((n, l) => n + (l === '' ? 0.5 : 1), 0)
  outer: for (const [i, para] of paragraphs.entries()) {
    if (i > 0) lines.push('')
    let line = ''
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (!line || ctx.measureText(next).width <= width) { line = next; continue }
      lines.push(line)
      line = word
      if (used() + 1 > maxLines) { cut = true; break outer }
    }
    if (used() + 1 > maxLines) { cut = true; break }
    lines.push(line)
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  if (cut) {
    let last = lines.pop().replace(/[\s,;:.!?]+$/, '')
    while (last.includes(' ') && ctx.measureText(`${last}…`).width > width) last = last.slice(0, last.lastIndexOf(' ')).replace(/[\s,;:.!?]+$/, '')
    lines.push(`${last}…`)
  }
  return { lines, cut, height: used() }
}

// Shorten one line of text to fit, for long names.
function fit(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

export async function drawStory(post) {
  // The picture uses the page's typeface, so wait until it has arrived.
  if (document.fonts) {
    await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(font(w, 48)).catch(() => {})))
    await document.fonts.ready
  }
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const c = colours()
  background(ctx, c)

  const inner = CARD.w - CARD.pad * 2
  const left = CARD.x + CARD.pad
  const right = left + inner
  const head = 124 // the question and the space under it
  const foot = 196 // the rule, the name and the date
  const room = SAFE.bottom - SAFE.top - CARD.pad * 2 - head - foot

  // As much of the post as the card holds. A short post gets a shorter card.
  ctx.font = font(400, SIZE)
  const body = wrap(ctx, post.body, inner, Math.floor(room / LEADING))
  const bodyHeight = Math.ceil(body.height * LEADING)
  const cardH = CARD.pad * 2 + head + bodyHeight + foot
  const top = SAFE.top + Math.round((SAFE.bottom - SAFE.top - cardH) / 2)

  // The card: a pane of glass, like the cards in the feed.
  ctx.save()
  ctx.shadowColor = `rgba(20, 22, 30, ${c.shadow})`
  ctx.shadowBlur = 90
  ctx.shadowOffsetY = 44
  ctx.globalAlpha = c.cardAlpha
  ctx.fillStyle = c.card
  roundRect(ctx, CARD.x, top, CARD.w, cardH, CARD.radius)
  ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.strokeStyle = c.edge
  ctx.lineWidth = 2
  roundRect(ctx, CARD.x, top, CARD.w, cardH, CARD.radius)
  ctx.stroke()
  ctx.restore()

  ctx.textBaseline = 'alphabetic'
  let y = top + CARD.pad

  ctx.fillStyle = c.muted
  ctx.font = font(500, 34)
  ctx.fillText(QUESTION, left, y + 32)
  y += head

  ctx.fillStyle = c.ink
  ctx.font = font(400, SIZE)
  y += SIZE * 0.92 // first baseline
  for (const line of body.lines) {
    if (line === '') { y += LEADING / 2; continue }
    ctx.fillText(line, left, y)
    y += LEADING
  }

  // Name and handle on the left, the date on the right, under a thin rule.
  const footTop = top + cardH - CARD.pad - foot
  ctx.fillStyle = c.edge
  ctx.fillRect(left, footTop + 64, inner, 2)
  ctx.font = font(400, 32)
  const date = longDate(post.day)
  const dateWidth = ctx.measureText(date).width
  ctx.fillStyle = c.muted
  ctx.textAlign = 'right'
  ctx.fillText(date, right, footTop + 188)
  ctx.textAlign = 'left'
  ctx.fillText(fit(ctx, `@${post.author.username}`, inner - dateWidth - 40), left, footTop + 188)
  ctx.fillStyle = c.ink
  ctx.font = font(600, 42)
  ctx.fillText(fit(ctx, post.author.displayName, inner), left, footTop + 136)

  // The wordmark, small, under the card.
  ctx.font = font(700, 58)
  if ('letterSpacing' in ctx) ctx.letterSpacing = '-2.3px'
  ctx.textAlign = 'center'
  ctx.fillStyle = c.ink
  ctx.fillText('scribl', W / 2, 1668)

  return canvas
}
