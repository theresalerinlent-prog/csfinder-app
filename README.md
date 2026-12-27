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
- Compares two or three saved schools side by side, with the best number in each row marked
- Filters to 100% online schools and sorts by best match, cheapest, highest earnings, or highest graduation rate
- Says which kind of price each card shows (net price, in-state tuition, or out-of-state tuition)
- Saves schools with a star: hollow means not saved, filled means on your shortlist
- Shows when the data was last loaded, and has an [About the data](public/about.html) page that explains where the numbers come from and what they can't tell you

## Built with

- **Python and Flask** for the server and API
- **PostgreSQL** (hosted on Supabase) with **Flask-SQLAlchemy** and **Flask-Migrate** for the database
- **JWT (PyJWT) and bcrypt** for logins
- **Flask-Limiter, Flask-Talisman and Flask-CORS** for login limits, security headers and CORS
- Plain **HTML, CSS and JavaScript** for the frontend, with no framework
- **pytest** for tests
- **gunicorn** on **Render** for hosting

## How the ranking works

Every school gets two scores from 0 to 100.

- **Cost** compares a school's yearly price to the other schools in your results. Cheaper scores higher. It uses the net price (what students actually pay after aid) when one is reported.
- **Reputation** is a blend of graduation rate, how many students return for year two, earnings ten years after starting, and ABET accreditation (only for the schools where I've confirmed it by hand).

The slider decides how much each one counts. A school that doesn't report a number gets zero for that part, so it can't climb the list by hiding its data.

One honest limit: no free, trustworthy "reputation" ranking exists, so this score is a stand-in built from outcomes. It's a place to start, not a final answer. Always check a school's own website before applying.

## API

| Method | Path | What it does | Login? |
|---|---|---|---|
| POST | `/api/auth/register` | Create an account | No |
| POST | `/api/auth/login` | Log in, get a token | No |
| GET | `/api/schools` | Search and rank schools. Extra options: `onlineOnly=true`, `sort=cheapest`, `earnings`, or `graduation` | No |
| GET | `/api/schools/compare?ids=1,2,3` | Two or three schools side by side | No |
| GET | `/api/schools/:id` | One school's details | No |
| GET | `/api/meta` | When the data was loaded, and how many schools | No |
| GET | `/api/saved` | Your shortlist | Yes |
| POST | `/api/saved` | Save a school, or update its note | Yes |
| DELETE | `/api/saved/:schoolId` | Remove a school | Yes |
| GET | `/health` | Is the server alive? | No |

Example: `/api/schools?online=true&state=FL&maxPrice=15000&costWeight=70&reputationWeight=30&sort=cheapest`

## Run it yourself

You'll need Python 3.10 or newer and a free PostgreSQL database (I used Supabase).

```bash
git clone https://github.com/theresalerinlent-prog/csfinder-app.git
cd csfinder-app
python3 -m venv .venv
source .venv/bin/activate        # on Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env             # then fill in the three values
flask --app app db upgrade       # builds the tables in a brand-new database
python scripts/import_scorecard.py   # loads the school data
flask --app app run              # http://localhost:5000
```

For the `.env` file:

- `DATABASE_URL`: your Postgres connection string
- `JWT_SECRET`: any long random string
- `SCORECARD_API_KEY`: a free key from [api.data.gov/signup](https://api.data.gov/signup)

Run the tests with `pytest`. They use a throwaway in-memory database, so they're fast and never touch real data. GitHub also runs them for me on every push (see `.github/workflows/tests.yml`), so a green check on a commit means they passed.

**If your database already has the tables** (mine does, because the first version of this project built them with Prisma), skip `db upgrade` and run `flask --app app db stamp head` once instead. That tells Flask-Migrate the tables are already there. On Supabase, it also adds an `alembic_version` table, so turn on Row Level Security for that one too (`ALTER TABLE alembic_version ENABLE ROW LEVEL SECURITY;`).

## Choices I made on purpose

- **Safe by default.** Passwords are hashed and never stored. A wrong email and a wrong password get the same error message. Every shortlist query is tied to the logged-in user, and there's a test that proves one person can't see another's list.
- **Login attempts are limited**, and the server sends standard security headers.
- **Nothing from the server is ever inserted as HTML**, so a strange school name or note can't run as code.
- **The app takes its settings as an input** (`create_app`). That's what lets the tests hand it a throwaway database.
- **One gunicorn worker.** The login limiter counts attempts in memory, so a second worker would keep its own count and let people try twice as many passwords.
- **The import is safe to re-run.** It updates schools that exist instead of making duplicates, and it won't overwrite the notes and accreditation I fill in by hand.

## What I'd do next

- Check ABET accreditation by hand for more schools. I've verified nine so far, and the page only shows an ABET line for those. The rest are unchecked, which isn't the same as not accredited.
- Add program-level data (cost and earnings for CS specifically, not the whole school).
- Let people say which state they live in, so the price shown fits them. Right now the card shows the lowest price a school reports and labels the kind.
- An ABET filter. I left it out on purpose, because with only nine schools verified it would hide good schools I just haven't checked.
- Move the login token from browser storage into a cookie.

## Data

All school numbers come from the [College Scorecard](https://collegescorecard.ed.gov/data/) from the U.S. Department of Education. Some schools don't report every number, and those show as "not reported." The [About the data](public/about.html#quirks) page explains the odd-looking numbers I ran into, like 0% or 100% rates and schools that share earnings. The date of the last import is saved in `data/import-info.json`, and the import script updates it each time it runs.

## Why Flask

I built the first version of CSFinder with Node and Express. My course teaches Python and Flask, so I rebuilt the backend in Flask. The idea, the data, the ranking formula and the website stayed the same, and the old Node version is still in this repo's Git history. Doing it twice taught me which parts are about the language and which parts are about the problem, and made the Flask version much quicker to build. Passwords, tokens, rate limits, validation and tests were all the same ideas with different tools.
