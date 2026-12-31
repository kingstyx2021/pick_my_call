# Pick My Call

Voice and video calls in the browser. Give your name, pick an umbrella, and you get an eight-digit number and a link that anyone can call you on. No email, no password, nothing to install.

It's named after what Nigerians say when you're not answering your phone, and it looks like the umbrella stands people used to make calls from.

Built with React, TypeScript, Vite, Tailwind CSS, [Supabase](https://supabase.com) and [Agora](https://www.agora.io).

## Set it up

You need Node 22.22 or newer, a free Supabase account and a free Agora account.

**In Supabase:**

1. Create a project, or use one you already have.
2. Open the SQL Editor, paste in everything from `supabase/setup.sql`, and press Run.
3. Open Authentication, then Sign In / Providers, and turn on anonymous sign-ins.

**In the Agora Console:**

1. Create a project and choose the option that uses an App ID with a token.
2. Copy the App ID and the App Certificate.

**On your computer:**

```bash
npm install
cp .env.example .env
```

Fill in the four values in `.env`, then:

```bash
npm run dev
```

Open http://localhost:5173. To try a call by yourself, open the app in a second browser or a private window, give another name, and call the first number.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app, with the token function included |
| `npm test` | Runs the tests, including the database rules |
| `npm run build` | Type-checks, then builds into `dist` |
| `npm run preview` | Serves the built app |

Phones only allow the microphone on `https` addresses, so test on a phone after you've put it online.

## Put it online

1. Push this folder to a GitHub repo.
2. In Vercel, choose Add New, then Project, and import the repo.
3. Add the same four environment variables that are in your `.env`, then deploy.

### Before you share it widely

- **It only rings while the app is open.** Browsers can't ring a closed page without push notifications, which this doesn't have. Missed calls are waiting when the person comes back.
- **Free minutes:** Agora gives each account [10,000 free minutes a month](https://docs.agora.io/en/video-calling/overview/pricing). Each person on a call counts separately, and HD video counts as four minutes for every one. So two people on a ten-minute video call use 80. Calls end after an hour to protect them.
- **Free Supabase projects pause** after a week with too little activity. Open the dashboard to wake one up.
- **Sharing a project with Wait & Get** is fine, as long as you've run the version of its `setup.sql` that only cleans up its own guests.

## What's in it

- Voice and video calls, with the camera on or off at any point
- A link for each person, so a first call takes a name and one tap
- Flash: one ring and it stops, so they know to call you back
- Contacts with your own names for people, and a call log with missed calls
- Blocking, where the blocked person hears it ring and isn't told
- A keypad with the real tones, and a ringtone made in code
- A warning when the network is weak
- Rings in every open tab, and stops when one picks

## How it works

**The database decides, not the browser.** Every table is closed. The app can only use a dozen functions in `setup.sql`, and each one checks who's asking. That's how a stranger can't answer, end or listen to someone else's call.

**Knowing a call's id isn't enough to listen in.** `api/token.ts` asks the database, as the person who's asking, whether they're on that call and whether it's live. Only then does it make a key for Agora. The App Certificate that signs the keys never leaves the server.

**Ringing carries no details.** When something changes, the database sends an empty message to the two people involved, and their apps look up what happened. If those messages stop arriving, the app checks every few seconds instead, so calls still get through.

**A dead battery doesn't leave a line engaged.** Both phones report in every 20 seconds. If neither does for a minute, the call is closed.

**Two people calling each other at the same moment** get connected. `start_call` locks both lines first, notices the other call, and answers it.

```
api/token.ts   Hands out keys to calls
dev/           Runs that function inside Vite
supabase/      The whole database in one file
src/
  call/        Everything that touches Agora
  components/  Call screen, umbrella, lists
  lib/         Supabase calls, sounds, errors, formatting
  pages/       One file per screen
  store/       The phone itself: what state it's in and what happens next
tests/         Database rules, tokens, helpers
```

## Testing the database

`tests/database.test.ts` runs `setup.sql` on a real Postgres engine in memory, using [PGlite](https://pglite.dev). It makes calls as three different people, then tries what shouldn't work: answering someone else's call, reading other people's logs, listening to another line, and calling again and again.

## The design

Everyone has an umbrella, drawn from above. It turns while a phone rings and opens wider as the other person speaks. The lettering is [Saira Stencil One](https://fonts.google.com/specimen/Saira+Stencil+One), like the numbers stencilled on a wooden kiosk, and it has the dots and tone marks Yoruba and Igbo names need.
