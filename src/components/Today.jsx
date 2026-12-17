import { formatDay, longDate, store } from '../lib/util.js'
import { openSubmitPhoto } from './Photos.jsx'

// The big square at the top left of each day's posts on the home page: that
// day's photo. Today's also carries the way in to writing and to sending in a
// photo; earlier days just show the photo, its date and its credit.
export function DayTile({ day, today, photo, isToday, hasPosted }) {
  const write = () => window.dispatchEvent(new Event('scribl:write'))
  return (
    <section className={`day-tile${photo ? '' : ' is-empty'}${isToday ? ' is-today' : ''}`} aria-label={isToday ? 'Today’s photo' : `The photo for ${longDate(day)}`}>
      {photo && <img className="day-tile-photo" src={photo.url} alt={isToday ? 'Today’s photo' : `The photo for ${longDate(day)}`} width={photo.width} height={photo.height} loading={isToday ? 'eager' : 'lazy'} />}
      <div className="day-tile-words">
        <p className="day-tile-date">{isToday ? longDate(day) : formatDay(day, today, 'long')}</p>
        {isToday && <h2 className="day-tile-title">{photo ? 'Today’s photo' : 'No photo has been chosen for today yet'}</h2>}
        {isToday && !photo && <p className="day-tile-note">You can still write today.</p>}
        {photo?.credit && <p className="day-tile-credit">Photo by {photo.credit}</p>}
        {isToday && (
          <div className="day-tile-actions">
            <button className="btn btn-primary" onClick={write}>{hasPosted ? 'You wrote today' : photo ? 'Write to it' : 'Write today’s post'}</button>
            <button className="btn btn-quiet" onClick={openSubmitPhoto}>Submit a photo</button>
          </div>
        )}
      </div>
    </section>
  )
}

const KEY = 'scribl-feed'
export const savedFeed = () => (store.get(KEY) === 'everyone' ? 'everyone' : 'following')

// Following | Everyone. It sits in the top bar, joined to the search. On a
// phone there is only room for the one in use: tapping it switches to the other.
export function FeedSwitch({ value, onChange }) {
  const choose = (v) => { store.set(KEY, v); onChange(v) }
  return (
    <div className="feed-switch" role="tablist" aria-label="Whose posts to show">
      {[['following', 'Following'], ['everyone', 'Everyone']].map(([v, label]) => (
        <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'is-on' : ''} onClick={() => choose(value === v ? (v === 'following' ? 'everyone' : 'following') : v)}>{label}</button>
      ))}
    </div>
  )
}
