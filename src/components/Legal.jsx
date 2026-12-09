const CONTACT = 'hello@up2.example'
const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>

const PAGES = {
  privacy: {
    title: 'Privacy',
    lede: 'What up2 keeps about you, who can see it, and how to remove it.',
    sections: [
      ['What we store', <>
        <p>When you sign in with Google or Apple, we receive your name and email address from them. We never see your password.</p>
        <p>We also store what you add here:</p>
        <ul>
          <li>your name, handle and bio</li>
          <li>your posts, and the draft you are writing</li>
          <li>your comments and hearts</li>
          <li>who you follow, who follows you, and follow requests</li>
          <li>your time zone, so that your day starts and ends at the right moment</li>
          <li>your colour mode, and your notifications</li>
        </ul>
        <p>We store the name of your time zone only. We do not store or show your city or location.</p>
      </>],
      ['Who can see what', <>
        <p>Your name, handle, bio and follower counts are visible to anyone signed in to up2.</p>
        <p>Your posts, and the hearts and comments on them, are visible only to you and to the people who follow you. If your account is private, nobody can follow you until you approve them.</p>
        <p>Each post shows the day it was written and the short name of the time zone it was written in, such as EST.</p>
        <p>Your email address and your drafts are visible only to you.</p>
      </>],
      ['What we do with it', <>
        <p>We use what we store to run up2: to show your posts to your followers, to tell you when someone follows you or responds to a post, and to keep your account secure.</p>
        <p>We do not sell your information and we do not show advertising.</p>
      </>],
      ['Deleting your account', <>
        <p>You can delete any of your posts or comments at any time.</p>
        <p>You can delete your account from the bottom of the profile editor. This removes your profile, posts, drafts, comments, hearts, follows and notifications for good. It cannot be undone.</p>
      </>],
      ['Contact', <p>Questions about your information? Write to <Mail />.</p>],
    ],
  },
  terms: {
    title: 'Terms',
    lede: 'The rules for using up2, kept short.',
    sections: [
      ['Using up2', <>
        <p>up2 is a place to share one short piece of writing a day with the people who follow you. You need a Google or Apple account to sign in, and you are responsible for what happens under your account.</p>
      </>],
      ['Your writing', <>
        <p>What you write stays yours. By posting, you allow us to store it and show it to the people who follow you.</p>
        <p>A post cannot be edited once it is published. You can delete it at any time, and that frees the day so you can write again.</p>
      </>],
      ['What is not allowed', <>
        <ul>
          <li>harassing or threatening other people</li>
          <li>posting things that are illegal, or that belong to someone else</li>
          <li>pretending to be someone you are not</li>
          <li>trying to read posts you have not been given access to, or disrupting the service</li>
        </ul>
        <p>We may remove posts or close accounts that break these rules.</p>
      </>],
      ['Following and privacy', <>
        <p>People can only read your posts if they follow you. With a private account you approve each follower first. You can remove a follower at any time.</p>
        <p>The <a href="#privacy">privacy page</a> explains what we store and who can see it.</p>
      </>],
      ['Leaving', <>
        <p>You can delete your account whenever you like, from the bottom of the profile editor. Everything of yours is removed for good.</p>
      </>],
      ['The service', <>
        <p>up2 is provided as it is. We work to keep it running and your writing safe, but we cannot promise it will always be available or free of mistakes. Keep your own copy of anything you could not bear to lose.</p>
        <p>We may change these terms. If the change matters, we will tell you before it takes effect.</p>
      </>],
      ['Contact', <p>Questions about these terms? Write to <Mail />.</p>],
    ],
  },
}

// The privacy and terms pages. `standalone` is for the signed-out view, which
// has no top bar of its own.
export function Legal({ page, standalone }) {
  const { title, lede, sections } = PAGES[page] || PAGES.privacy
  return (
    <div className={`page legal${standalone ? ' is-standalone' : ''}`}>
      {standalone && <p className="legal-top"><a className="wordmark" href="#home" aria-label="up2 sign in">up2</a></p>}
      <article>
        <p className="legal-draft">Draft. Have this reviewed before launch.</p>
        <h1>{title}</h1>
        <p className="legal-lede">{lede}</p>
        {sections.map(([heading, body]) => (
          <section key={heading}>
            <h2>{heading}</h2>
            {body}
          </section>
        ))}
        <p className="legal-foot">
          <a href={page === 'terms' ? '#privacy' : '#terms'}>{page === 'terms' ? 'Privacy' : 'Terms'}</a>
          <a href="#home">{standalone ? 'Back to sign in' : 'Back to the feed'}</a>
        </p>
      </article>
    </div>
  )
}
