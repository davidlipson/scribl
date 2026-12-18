import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../data/index.js'
import { formatDay, formatMonth, monthGrid, swipeHandlers } from '../lib/util.js'

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

// Month calendar. Days with posts carry a dot; future days are disabled.
// On a touch screen, swiping sideways moves a month back or on.
export function Calendar({ scope, username, today, day, onPick, version, single }) {
  const [view, setView] = useState(() => { const [y, m] = (day || today).split('-').map(Number); return { y, m: m - 1 } })
  const [marked, setMarked] = useState(new Set())
  const cells = monthGrid(view.y, view.m)
  const first = cells.find(Boolean)
  const last = cells[cells.length - 1]

  useEffect(() => {
    let live = true
    api.postDays({ scope, username, from: first, to: last }).then((days) => live && setMarked(new Set(days))).catch(() => {})
    return () => { live = false }
  }, [scope, username, first, last, version])

  const [from, setFrom] = useState(0) // which side the month now showing came in from
  const step = (n) => { setFrom(n); setView(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } }) }
  const title = new Date(view.y, view.m, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' })
  const atCurrentMonth = last >= today
  const stepRef = useRef(); stepRef.current = (n) => { if (n < 0 || !atCurrentMonth) step(n) }
  const swipe = useMemo(() => swipeHandlers((n) => stepRef.current(n)), [])

  return (
    <div className="calendar" {...swipe}>
      <div className="calendar-head">
        <strong>{title}</strong>
        <span>
          <button className="icon-btn" onClick={() => step(-1)} aria-label="Previous month">‹</button>
          <button className="icon-btn" onClick={() => step(1)} disabled={atCurrentMonth} aria-label="Next month">›</button>
        </span>
      </div>
      <div className={`calendar-grid${from ? (from > 0 ? ' from-next' : ' from-prev') : ''}`} key={title} role="grid" aria-label={title}>
        {WEEKDAYS.map((w, i) => <span key={i} className="calendar-weekday" aria-hidden="true">{w}</span>)}
        {cells.map((d, i) => d ? (
          <button
            key={d}
            className={`calendar-day${d === day ? ' is-picked' : ''}${d === today ? ' is-today' : ''}${marked.has(d) ? ' has-posts' : ''}`}
            disabled={d > today}
            aria-pressed={d === day}
            aria-label={`${formatDay(d, null, 'long')}${marked.has(d) ? ', has posts' : ''}`}
            onClick={() => onPick(d === day && !single ? null : d)}
          >{Number(d.slice(8))}</button>
        ) : <span key={`blank${i}`} />)}
      </div>
      {/* `single`: one day is always chosen, so the way out is back to today, not "all days". */}
      {single
        ? <button className="link calendar-clear" onClick={() => onPick(today)} disabled={day === today}>Back to today</button>
        : <button className="link calendar-clear" onClick={() => onPick(null)} disabled={!day}>Show all days</button>}
    </div>
  )
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Year view for profiles: pick a whole month ('YYYY-MM'). Months with posts
// carry a dot; months that have not happened yet are disabled.
export function MonthPicker({ scope, username, today, month, onPick, version }) {
  const [year, setYear] = useState(() => Number((month || today).slice(0, 4)))
  const [from, setFrom] = useState(0)
  const lastYear = Number(today.slice(0, 4))
  const stepRef = useRef(); stepRef.current = (n) => { if (n < 0 || year < lastYear) { setFrom(n); setYear((y) => y + n) } }
  const step = (n) => stepRef.current(n)
  const swipe = useMemo(() => swipeHandlers((n) => stepRef.current(n)), [])
  const [marked, setMarked] = useState(new Set())
  const thisMonth = today.slice(0, 7)

  useEffect(() => {
    let live = true
    api.postDays({ scope, username, from: `${year}-01-01`, to: `${year}-12-31` })
      .then((days) => live && setMarked(new Set(days.map((d) => d.slice(0, 7))))).catch(() => {})
    return () => { live = false }
  }, [scope, username, year, version])

  return (
    <div className="calendar" {...swipe}>
      <div className="calendar-head">
        <strong>{year}</strong>
        <span>
          <button className="icon-btn" onClick={() => step(-1)} aria-label="Previous year">‹</button>
          <button className="icon-btn" onClick={() => step(1)} disabled={year >= Number(thisMonth.slice(0, 4))} aria-label="Next year">›</button>
        </span>
      </div>
      <div className={`month-grid${from ? (from > 0 ? ' from-next' : ' from-prev') : ''}`} key={year}>
        {MONTHS.map((name, i) => {
          const m = `${year}-${String(i + 1).padStart(2, '0')}`
          return (
            <button
              key={m}
              className={`month-btn${m === month ? ' is-picked' : ''}${m === thisMonth ? ' is-today' : ''}${marked.has(m) ? ' has-posts' : ''}`}
              disabled={m > thisMonth}
              aria-pressed={m === month}
              aria-label={`${formatMonth(m)}${marked.has(m) ? ', has posts' : ''}`}
              onClick={() => onPick(m === month ? null : m)}
            >{name}</button>
          )
        })}
      </div>
      <button className="link calendar-clear" onClick={() => onPick(null)} disabled={!month}>Show all months</button>
    </div>
  )
}
