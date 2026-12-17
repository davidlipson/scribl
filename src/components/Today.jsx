import { longDate, store } from '../lib/util.js'
import { openSubmitPhoto } from './Photos.jsx'

// The top of the home page: today's photo, which is what everyone writes to,
// and the choice between posts from people you follow and posts from everyone.
export function TodayPhoto({ today }) {
  if (!today) return <div className="today panel is-loading" aria-busy="true" />
  const { photo, hasPosted } = today
  const write = () => window.dispatchEvent(new Event('scribl:write'))
  return (
    <section className={`today panel${photo ? '' : ' is-empty'}`} aria-label="Today's photo">
      {photo && (
        <figure className="today-photo" style={{ '--ratio': photo.width / photo.height }}>
          <img src={photo.url} alt="Today's photo" width={photo.width} height={photo.height} />
        </figure>
      )}
      <div className="today-words">
        <p className="question-date">{longDate(today.day)}</p>
        <h2 className="question">{photo ? 'Today’s photo' : 'No photo has been chosen for today yet'}</h2>
        <p className="today-note">
          {photo
            ? <>Everyone writes to the same photo. 100 to 500 words on whatever it brings up.{photo.credit && <> Photo by {photo.credit}.</>}</>
            : 'You can still write today. Got a photo that would make a good one? Send it in.'}
        </p>
        <div className="today-actions">
          <button className="btn btn-primary" onClick={write}>{hasPosted ? 'You wrote today' : photo ? 'Write to it' : 'Write today’s post'}</button>
          <button className="btn btn-quiet" onClick={openSubmitPhoto}>Submit a photo</button>
        </div>
      </div>
    </section>
  )
}

const KEY = 'scribl-feed'
export const savedFeed = () => (store.get(KEY) === 'everyone' ? 'everyone' : 'following')

export function FeedSwitch({ value, onChange }) {
  const choose = (v) => { store.set(KEY, v); onChange(v) }
  return (
    <div className="feed-switch" role="tablist" aria-label="Whose posts to show">
      {[['following', 'Following'], ['everyone', 'Everyone']].map(([v, label]) => (
        <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'is-on' : ''} onClick={() => choose(v)}>{label}</button>
      ))}
    </div>
  )
}
