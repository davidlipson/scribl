// Sample data for demo mode and for supabase/seed.sql (npm run seed:sql).
// Everyone here is made up.

// The one question everyone answers, every day.
// The line above the writing box. The day's photo is the real prompt.
export const QUESTION = 'What does today’s photo bring up?'

export const users = [
  { id: '00000000-0000-4000-8000-000000000001', username: 'noor', timezone: 'America/Toronto', isPrivate: true, displayName: 'Noor Haddad', bio: 'Product designer. Writing before coffee, mostly about small things.' },
  { id: '00000000-0000-4000-8000-000000000002', username: 'maya', timezone: 'Europe/London', isPrivate: false, displayName: 'Maya Okafor', bio: 'Night-shift nurse. I write on the bus home.' },
  { id: '00000000-0000-4000-8000-000000000003', username: 'theo', timezone: 'Europe/Stockholm', isPrivate: false, displayName: 'Theo Lindqvist', bio: 'Carpenter and slow reader. Trying to finish sentences as well as I finish tables.' },
  { id: '00000000-0000-4000-8000-000000000004', username: 'priya', timezone: 'Asia/Kolkata', isPrivate: false, displayName: 'Priya Raman', bio: 'Grad student in soil science. Yes, really. Ask me about worms.' },
  { id: '00000000-0000-4000-8000-000000000005', username: 'sam', timezone: 'America/Chicago', isPrivate: false, displayName: 'Sam Whitlock', bio: 'Line cook, new dad, tired optimist.' },
  { id: '00000000-0000-4000-8000-000000000006', username: 'ines', timezone: 'Europe/Lisbon', isPrivate: false, displayName: 'Inês Carvalho', bio: 'Translator. I collect words that do not cross borders well.' },
  { id: '00000000-0000-4000-8000-000000000007', username: 'jude', timezone: 'Asia/Seoul', isPrivate: true, displayName: 'Jude Park', bio: 'Retired bus driver. Forty years of looking out the same window.' },
  { id: '00000000-0000-4000-8000-000000000008', username: 'omar', timezone: 'Africa/Cairo', isPrivate: false, displayName: 'Omar Farouk', bio: 'Night baker. First loaves out at four.' },
]

// follower -> people they follow (accepted follows)
export const follows = {
  noor: ['maya', 'theo', 'priya', 'sam', 'ines'],
  maya: ['noor', 'sam', 'jude'],
  theo: ['noor', 'ines', 'priya'],
  priya: ['noor', 'maya', 'theo'],
  sam: ['noor', 'maya'],
  ines: ['noor', 'theo', 'jude'],
  jude: ['noor', 'maya', 'ines'],
}

// offset = days before today.
export const posts = [
  {
    author: 'maya', offset: 0, time: '07:42', body:
`The ward was quiet last night in the way that makes everyone nervous. Nobody says the word quiet out loud, it is the one superstition every nurse I know shares, so we just looked at each other over the desk and kept charting.

Around four a man in bed nine asked me whether it was snowing. It was not, but his window faces a white wall lit by a security lamp and I understood why he thought so. I told him it was only the light. He said, "That's a shame, I was enjoying it." So I left the blind open.

I keep thinking about that on the bus. How much of what comforts us is a wall with a lamp on it, and how little that matters. He was enjoying it. I am trying to decide whether I corrected him for his sake or for mine.`,
  },
  {
    author: 'theo', offset: 0, time: '06:15', body:
`Glue-up day. I have a walnut tabletop in clamps in the shop and there is nothing to do now but leave it alone, which is the part of the job I am worst at.

When I started out I would check a joint every twenty minutes, nudging, wiping squeeze-out, tightening a clamp that was already tight. An older carpenter I worked under watched me do this for a week and finally said that the wood knows what it is doing and I should go and eat my lunch.

He was right, of course. Most of what I ruined in those years I ruined by fussing with it. So this morning I am sitting on an upturned bucket with a coffee, writing this on my phone, keeping my hands busy somewhere they cannot do any harm. The clamps come off at two.`,
  },
  {
    author: 'noor', offset: 1, time: '08:05', body:
`I changed my mind about mornings. For most of my adult life I described myself as a night person with the confidence of someone reading out their blood type. It was a fact about me and I organised a lot around it, including a few jobs.

Then in October the heating in my flat broke and the only warm place before nine was the cafe downstairs, so I started going there at seven with a notebook because I had nothing else to do. I expected to hate it. Instead I found a version of my own head that I had not met before, slower and less defended, one that had not yet read anything.

The heating has been fixed for three weeks and I am still going. I think what I actually changed my mind about is how much of my personality was a decision I made once at nineteen and never checked again.`,
  },
  {
    author: 'priya', offset: 1, time: '21:30', body:
`Spent nine hours today sieving soil. I want to record that it was a good day, because when I describe my research to relatives they assume the sieving is the bad part that I endure in order to reach the science.

The sieving is the science. You take a core from a field that looks like every other field, and you pass it through finer and finer mesh, and what was mud becomes a set of separate facts. Root hairs. A beetle wing. Charcoal from a fire nobody alive remembers. Grains that were last in the open air before the hedges were planted.

By the afternoon my shoulders ached and my nails were ruined and I was completely happy. I think I like any work where patience is the whole method. I would like to get better at being that patient with people.`,
  },
  {
    author: 'sam', offset: 1, time: '15:20', body:
`I used to think that a baby crying was a problem with a solution. Hungry, wet, tired, too hot. You run the checklist like you would on a station before service, you find the fault, you fix it.

Five weeks in, I have changed my mind. Sometimes she cries and there is no fault. She is just very new and the world is loud and bright and she has opinions about it. My partner worked this out in about four days. It took me a month and a 3 a.m. kitchen floor.

What changed is that I stopped trying to end the crying and started trying to keep her company in it. It turns out this is also more or less what my best head chef did for me on my worst nights on the line. He never fixed anything. He just stood at the pass and stayed.`,
  },
  {
    author: 'jude', offset: 1, time: '10:10', body:
`I took the 14 into town this morning as a passenger, which I still find strange. I drove that route for eleven years. The young woman driving it now takes the corner at Fennel Street better than I ever did, and I wanted to tell her so, but there is a sign that says do not speak to the driver and I spent four decades wishing people would read it.

So I sat on the top deck instead, front seat, like a boy. You see different things from up there. The roofs of the bus shelters are filthy. There is a garden behind the bakery that I never knew existed, with a blue chair in it.

Eleven years on that road and I only ever knew it from one height. I got off two stops late on purpose and walked back.`,
  },
  {
    author: 'maya', offset: 2, time: '08:01', body:
`The sound is my mother's sewing machine through a wall. She took in alterations after her shifts, so it ran at night, in bursts. A long run was a hem. Short stutters meant a zip or a collar, something fiddly, and you learned not to interrupt those.

I fell asleep to it for fifteen years and never once thought of it as work. It was just the noise the house made, the way some houses have pipes that knock. It meant she was home and awake and that nothing was wrong.

I heard the same model in a repair shop last spring and had to stand outside for a minute. What I understand now and did not then is the arithmetic of it: a full shift, then dinner, then four more hours with her foot on that pedal. The sound I found so restful was her being tired on our behalf.`,
  },
  {
    author: 'ines', offset: 2, time: '13:45', body:
`A client asked me today to translate "saudade" in a contract for a music festival, of all places, and wanted one English word because the layout only had room for one.

I gave him "longing" and felt like a thief. Longing points forward, towards the thing you want. Saudade faces backwards and is fond of the distance. You can have it for a person who is sitting beside you, for the afternoon you are still in. English does not have a word for missing something you have not lost yet.

I wrote him a short note explaining this, which he will not read, and then I billed him for one word. That is the job. Most days translation is the craft of choosing which part of the meaning to leave behind at the border, and then being polite about it.`,
  },
  {
    author: 'noor', offset: 2, time: '07:50', body:
`There is a man at the cafe who orders the same thing as me and has started nodding when I come in. We have never spoken. I know he reads paperbacks with the covers folded right back, which I was raised to consider a crime, and that he leaves at exactly ten to eight.

I have been thinking about how many relationships like this a city gives you. People whose whole role in your life is to be there at the usual time. The woman at the dry cleaner. The dog on the second-floor balcony. I could not tell you a single one of their names and I would notice within a day if any of them disappeared.

I used to think this was a sad fact about cities. Today it seems closer to the opposite. I am held in place by about forty strangers and I am almost certainly one of somebody else's.`,
  },
  {
    author: 'theo', offset: 3, time: '19:05', body:
`Sharpening. For twenty years I sharpened chisels well enough to get by, which is to say badly, and made up the difference with force. This autumn I finally sat down with a proper set of stones and a video made by a man with a very calm voice.

The thing nobody told me is that a sharp edge is quiet. A dull chisel tears and you hear it. A sharp one makes a sound like a page turning, and the shaving comes off in one piece and you can read a newspaper through it.

I am still slow. It takes me fifteen minutes to do what he does in two. But last week I pared a tenon shoulder and did not need sandpaper afterwards, and I stood there grinning at a piece of oak like an idiot. Getting better at something small in your forties is a particular pleasure. Nobody is watching and it still counts.`,
  },
  {
    author: 'priya', offset: 3, time: '22:12', body:
`I am getting better at saying "I do not know" in seminars. This sounds like nothing. For the first two years of this degree I treated every question as a small trial, and I would build an answer out of whatever was nearby rather than admit the gap.

My supervisor does the opposite. Someone asks her a thing and she says, cheerfully, "No idea. How would we find out?" and then the room gets more interesting instead of less. I have watched her do it to visiting professors.

So I have been practising. Last Thursday a first-year asked me why one of my plots had more fungal biomass than the others and I said I did not know, out loud, with my actual mouth. Nothing collapsed. We spent ten minutes guessing and one of the guesses is now a small experiment. It is a tiny skill and it has changed how tired I am at the end of a day.`,
  },
  {
    author: 'sam', offset: 4, time: '14:30', body:
`Staff meal today was rice, a fried egg and the ends of a brisket that did not make it to service. Eleven of us standing up around a steel counter at four in the afternoon, eating out of deli tubs.

I have eaten in some very good restaurants and I mean it when I say this is my favourite meal anywhere. Nobody plated it. Nobody will review it. The dishwasher put chilli crisp on his and passed the jar down the line without being asked.

I have been off for five weeks with the baby and I did not understand how much I missed this until I was back in it. Twenty minutes where everyone who makes the food gets fed. Then somebody says "right" and wipes the counter and it is over. I do not have anything clever to say about it. I just wanted it written down somewhere.`,
  },
  {
    author: 'ines', offset: 4, time: '09:40', body:
`I thought of my first English teacher, Senhora Lurdes, because I used the word "nevertheless" in an email and heard her pronounce it.

She taught forty children in a room built for twenty-five, and she had been to England exactly once, for nine days, in 1974. Everything she knew about the language she had taken from novels and the radio. So we learned an English that nobody has ever spoken: formal, slightly Victorian, very fond of the semicolon. I arrived in London at twenty-two sounding like a solicitor's letter.

People laughed, kindly. But I have made my living for thirty years from exactly that ear, the one that hears English as a made thing rather than as water. She gave me the outsider's advantage without knowing it had a name. I never wrote to tell her. That is the why, I suppose. I thought of her because I am in her debt and the debt has no address now.`,
  },
  {
    author: 'jude', offset: 4, time: '11:25', body:
`I thought of a passenger. I never knew his name. He got on at the hospital stop every weekday at 6:52 for about three years, always with exact change, always said "morning, driver" and sat behind the stairs.

One Monday he was not there, and then he was not there again. You do not get told. A bus is not that kind of place. For a few weeks I caught myself slowing down at the stop as if that would help.

I thought of him today because I saw a man with the same flat cap in the supermarket and my foot actually moved, looking for the brake. It was not him. Much too young.

Forty years of driving and I must have carried a million people. He is one of about six I think of. I could not tell you why him. He was simply regular, and then he was not, and nobody else on earth noticed the difference except the driver.`,
  },
  {
    author: 'noor', offset: 4, time: '08:20', body:
`We shipped the new onboarding flow yesterday and today I feel the particular flatness that comes after. Six weeks of arguing about the order of four screens. I can recite the copy on each of them. By next month I will not remember which version won.

What stays with me is one research call. A woman in her sixties, setting up the app for her husband's medication, who paused at the second screen and said, "Am I allowed to skip this?" Not "can I". Allowed. As though the software were a waiting room with a receptionist.

I have been designing for people who are in a hurry. She was not in a hurry. She was being careful, and polite, to a form. I rewrote the button that afternoon and it is the only change in the whole project I am sure about. Everything else was taste.`,
  },
  {
    author: 'maya', offset: 5, time: '07:55', body:
`A student nurse cried in the supply room this morning and I handled it badly. I said the thing everyone says, that it gets easier. She looked at me as if I had answered a different question.

It does not get easier. That is not what happens. What happens is you get wider. The same amount of grief arrives and there is more of you for it to land on. I did not have that sentence at six a.m., I only have it now on the bus, which is the usual arrangement between me and good sentences.

I am going to find her tomorrow and try again. I think the reason I reached for the easy line is that the true one sounds like bad news. You will always feel this. You will just be able to carry it and still do the next job properly. At twenty-two I would not have wanted to hear that either. I would have wanted someone to say it anyway.`,
  },
  {
    author: 'theo', offset: 6, time: '18:40', body:
`Delivered the bookcase to the couple on Aldous Road. Eight weeks of work, carried up three flights, and it took them about ninety seconds to start putting books on it. This is how it should be and it still stings a little every time.

There is a moment with every piece where it stops being mine. Usually it is when the first object goes on it that I did not choose. Today it was a ceramic frog, placed dead centre on the middle shelf by a small child with great seriousness.

I do not sign my work where anyone can see. There is a pencil mark on the back of the top rail with the date and the weather, and that is all. Cold, bright, wind from the north. Somebody will find it in sixty years when they move house and wonder who cared what the weather was. I did. It was a good day for carrying furniture.`,
  },
  {
    author: 'priya', offset: 6, time: '20:05', body:
`My mother called to ask, again, what exactly I do. I have tried the accurate answer and the impressive answer. Tonight I tried the true one. I said that I look after a field that nobody else is watching.

There was a pause and then she said, "Like your grandfather with the goats." I started to explain that it was not like that, there are mass spectrometers involved, and then I stopped, because it is exactly like that. He walked the same hillside every day for fifty years and knew when something was off before he could say what.

That is most of what a long-term plot gives you. Not the data, the knowing. I have three years on my field and I am only now starting to feel when it is wrong. She said he would have liked me to have a hat for it. I am going to buy a hat.`,
  },
  {
    author: 'noor', offset: 8, time: '07:35', body:
`An extra hour tomorrow. My first answer was sleep and my second was the inbox, and I am a little ashamed of how quickly both arrived.

If I am honest about it, I would walk to the canal without my phone. I used to do this on Sundays and stopped at some point without deciding to. There is a bench past the second lock where the towpath widens, and a heron that stands on the far bank as though it has been hired.

The reason I do not go is that an hour by a canal produces nothing I can point to afterwards. Which is, now that I write it down, the entire case for going. Every other hour of my day has to account for itself.

So I am not going to wait for an extra one. I have moved a meeting. Thursday, eight o'clock, bench. I will report back on the heron.`,
  },
  {
    author: 'sam', offset: 8, time: '16:00', body:
`My daughter is three weeks old today and I have just realised I have been narrating everything to her like a cooking show. "Now we are going to warm the bottle. We want it about body temperature, so we test it on the wrist." She has no idea what a wrist is.

I think I do it because silence with a newborn feels like a mistake, like dead air on the radio. And also because talking through the steps is how I learned every single thing I know. Somebody stood next to me at a stove and said what they were doing while they did it.

She will not remember any of this. But I like the idea that the first voice she got used to was one explaining, calmly, how to do something with care. If that is all I manage to hand over, it would be enough. That and how to hold a knife.`,
  },
  {
    author: 'ines', offset: 10, time: '12:15', body:
`I finished the novel this morning. Four hundred pages, eleven months, and the last sentence took me three days on its own. In Portuguese it ends on a verb, and the verb is "to stay", and it means that she stays. In English a sentence that ends on "stays" sounds like an instruction to a dog.

So I moved things around. I tried "remained", which is a word for statues. I tried ending on her name. In the end I gave the weight to the house instead of the woman, and let the staying be implied, and I do not know if that is a solution or a small betrayal.

The author will never be able to tell. She does not read English. She trusts me, which is the heaviest thing a writer can do to a translator. I have sent the file. I am going to go and stand in the garden for a while.`,
  },
  {
    author: 'omar', offset: 3, time: '04:40', body:
`The first batch came out at ten to four and the street was still completely dark. I like this hour more than I admit to people, because admitting it sounds like bragging about suffering, and it is not suffering. It is the only time of day when nobody wants anything from me except the dough.

Bread is honest work in a narrow sense. If I rush the proof, it tells on me by seven. If the oven runs cold, there is no talking my way around it. My father ran this bakery for thirty years and never once blamed the flour.

A taxi driver stops most mornings and buys one loaf through the side door. He tears the end off before he is back in the car. I have never seen anyone eat the rest. I assume there is a rest.`,
  },
]

// Pending follow requests to private accounts: [who is asking, who they asked].
// Noor's account is private, so Omar is waiting for her to approve him.
export const requests = [['omar', 'noor']]

// [post index, author, text]
export const comments = [
  [0, 'noor', 'I think leaving the blind open was the answer to your own question.'],
  [0, 'sam', 'Reading this on my break. Bed nine has the right idea.'],
  [1, 'ines', 'Hands busy somewhere they cannot do harm. I am going to borrow that for editing.'],
  [2, 'maya', 'A decision made once at nineteen and never checked again. Ouch. Same.'],
  [2, 'theo', 'Seven o\'clock people welcome you.'],
  [3, 'theo', 'Patience as the whole method. That is carpentry too.'],
  [4, 'maya', 'He just stood at the pass and stayed. This is most of nursing as well.'],
  [6, 'noor', 'The arithmetic of it. I had to put my phone down for a second.'],
  [7, 'theo', 'Is there a word for billing one word and writing a paragraph? @noor will know.'],
  [8, 'priya', 'You are definitely one of somebody else\'s forty.'],
  [9, 'noor', 'A sound like a page turning. I will never use a blunt kitchen knife in peace again.'],
  [12, 'jude', 'She sounds like a fine teacher. Write the letter anyway.'],
  [14, 'ines', '"Am I allowed" is a whole essay about software.'],
  [15, 'noor', 'You get wider. Thank you for this one.'],
  [18, 'maya', 'Reporting back on the heron is mandatory.'],
  [18, 'theo', 'Hired heron. Yes.'],
]

// Deterministic sample hearts: does user j heart post i?
export function seedHearted(postIndex, userIndex) {
  return (postIndex * 5 + userIndex * 3) % 4 < 2
}
