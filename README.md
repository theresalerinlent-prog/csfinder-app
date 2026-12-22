# CSFinder

Picking an online computer science degree is a big decision, and the information is scattered everywhere. CSFinder pulls real U.S. Department of Education data into one place, ranks online CS bachelor's programs by what matters to *you*, and lets you save a shortlist with notes.

**Live site:** https://csfinder.onrender.com (free hosting, so the first visit after a quiet spell can take about a minute to wake up)

**Code:** https://github.com/theresalerinlent-prog/csfinder-app

I built it because I'm about to choose a school for my own bachelor's in computer science. Cost and reputation matter most to me, so those are the two dials.

## What it does

- Searches 200+ schools that offer an online CS bachelor's, using College Scorecard data
- Ranks them with one slider, from "lowest cost" to "strongest reputation"
- Filters by state, name, and maximum yearly price
- Lets you create an account, save schools, and keep private notes on each one

## Built with

- **Node.js and Express** for the server and API
- **PostgreSQL** (hosted on Supabase) with **Prisma** for the database
- **JWT and bcrypt** for logins
- Plain **HTML, CSS and JavaScript** for the frontend, with no framework
- **Node's built-in test runner** for tests
- **Render** for hosting

## How the ranking works

Every school gets two scores from 0 to 100.

- **Cost** compares a school's yearly price to the other schools in your results. Cheaper scores higher. It uses the net price (what students actually pay after aid) when one is reported.
- **Reputation** is a blend of graduation rate, how many students return for year two, earnings ten years after starting, and ABET accreditation.

The slider decides how much each one counts. A school that doesn't report a number gets zero for that part, so it can't climb the list by hiding its data.

One honest limit: no free, trustworthy "reputation" ranking exists, so this score is a stand-in built from outcomes. It's a place to start, not a final answer. Always check a school's own website before applying.

## API

| Method | Path | What it does | Login? |
|---|---|---|---|
| POST | `/api/auth/register` | Create an account | No |
| POST | `/api/auth/login` | Log in, get a token | No |
| GET | `/api/schools` | Search and rank schools | No |
| GET | `/api/schools/:id` | One school's details | No |
| GET | `/api/saved` | Your shortlist | Yes |
| POST | `/api/saved` | Save a school, or update its note | Yes |
| DELETE | `/api/saved/:schoolId` | Remove a school | Yes |
| GET | `/health` | Is the server alive? | No |

Example: `/api/schools?online=true&state=FL&maxPrice=15000&costWeight=70&reputationWeight=30`

## Run it yourself

You'll need Node 20 or newer and a free PostgreSQL database (I used Supabase).

```bash
git clone https://github.com/theresalerinlent-prog/csfinder-app.git
cd csfinder-app
npm install
cp .env.example .env     # then fill in the three values
npx prisma generate
npx prisma migrate deploy
npm run import           # loads the school data
npm start                # http://localhost:3000
```

For the `.env` file:

- `DATABASE_URL`: your Postgres connection string
- `JWT_SECRET`: any long random string
- `SCORECARD_API_KEY`: a free key from [api.data.gov/signup](https://api.data.gov/signup)

Run the tests with `npm test`. They use a fake in-memory database, so they're fast and never touch real data.

## Choices I made on purpose

- **Safe by default.** Passwords are hashed and never stored. A wrong email and a wrong password get the same error message. Every shortlist query is tied to the logged-in user, and there's a test that proves one person can't see another's list.
- **Login attempts are limited**, and the server sends standard security headers.
- **Nothing from the server is ever inserted as HTML**, so a strange school name or note can't run as code.
- **The app takes its database as an input.** That's what lets the tests swap in a fake one.
- **The import is safe to re-run.** It updates schools that exist instead of making duplicates, and it won't overwrite the notes and accreditation I fill in by hand.

## What I'd do next

- Check ABET accreditation by hand for each school and fill it in. Right now most show "unverified."
- Add program-level data (cost and earnings for CS specifically, not the whole school).
- Add a compare view with two or three schools side by side.
- Move the login token from browser storage into a cookie.

## Data

All school numbers come from the [College Scorecard](https://collegescorecard.ed.gov/data/) from the U.S. Department of Education. Some schools don't report every number, and those show as "not reported."
