# Job marketplace

NextHour is a local-first starting point for organizing an hourly job search.

**NextHour — your next shift starts here.** Most job boards hand hourly workers an endless list and leave them to work out what is close, what is still open, and who will reply. NextHour starts with where you are: see nearby roles first, and keep every application and follow-up in one place.

## Run

With Node.js 18 or newer, run `npm start` and open <http://localhost:3000>. Run the tests with `npm test`. No npm packages are required.

To get live nearby restaurants and their recent job postings, also install [uv](https://docs.astral.sh/uv/). The server starts the [nearby-restaurants MCP server](https://github.com/pradsheth/mcp-servers/tree/main/nearby-restaurants) with `uvx` on startup (the first start downloads it, which can take a minute). Live job postings need version 0.5.0 or later of that server (with `find_job_postings`). Without uv, or with no network, everything else still works: saved listings still show, and the restaurant list falls back to well-known franchises.

`npm run start:static` serves the files with Python only, as before. The restaurant search then always shows the fallback list.

## Accounts and sign-in

The app now needs an account. Open <http://localhost:3000> and you are sent to **Sign in** or **Create an account**. There are two kinds of account:

- **Hiring** (employers and businesses): business name, contact name, location, and optional phone, industry and website. After sign-in they land on their **Business dashboard**.
- **Looking for work** (hourly workers): full name, location, and optional phone, availability and experience. After sign-in they land on **Discover jobs**, and their details fill in application drafts.

Anyone can create an account with a **username, email and password**, or with **Sign in with Google** once Google is set up (below). Either way they pick Hiring or Looking for work and fill in their profile. Profiles can be edited later from the dashboard or **My profile**.

How it is stored: accounts and sessions are kept on the server in `data/auth.json` (set `DATA_DIR` to move it; `data/` is git-ignored). Passwords are hashed with scrypt and a per-user salt. The browser gets an HttpOnly session cookie that lasts 14 days; only a hash of it is stored. A Google sign-in does not take over a password account that already uses the same email. Ten failed sign-ins from one address lock it out for 15 minutes. The JSON file is meant for one server process; move to a real database before running several.

Listings that employers post are stored on the server (see below). Listings workers save, application drafts and ratings still live in the browser, kept separately for each account. The first account to sign in on a browser takes over anything saved there before accounts existed.

### Set up

1. `cp .env.example .env`
2. Set `SESSION_SECRET` to a random value of at least 32 characters, for example the output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Without it the server picks a random one each start (fine locally; required when `APP_URL` is https).
3. Optional, for Sign in with Google:
   1. In the [Google Cloud console](https://console.cloud.google.com/), create or pick a project.
   2. Under **Google Auth Platform → Branding** (the OAuth consent screen), fill in the app name and support email. Under **Audience**, choose **External**, and while it is in testing add the Google accounts that may sign in as test users. The scopes used are `openid`, `email` and `profile`, which need no Google review.
   3. Under **Clients**, create an **OAuth client ID** of type **Web application**. Add `http://localhost:3000/auth/google/callback` as an **Authorized redirect URI** (and `https://<your domain>/auth/google/callback` for a deployed site, with `APP_URL` set to match).
   4. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and restart `npm start`. The Google button appears only when both are set.

`.env` is read automatically on Node.js 20.12 or newer. On older versions, export the variables in your shell instead.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `SESSION_SECRET` | random per start | Signs the short-lived Google sign-in cookie. At least 32 characters. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | (unset) | Turns on Sign in with Google. |
| `APP_URL` | `http://localhost:$PORT` | Public address, used for the Google redirect URI. With `https://`, cookies are marked Secure. |
| `DATA_DIR` | `./data` | Where `auth.json` (accounts and sessions) is kept. |

`npm run start:static` has no server, so it skips sign-in and works as before.

### Server settings

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `NEARBY_RESTAURANTS_MCP_COMMAND` | `uvx --from git+https://github.com/pradsheth/mcp-servers#subdirectory=nearby-restaurants nearby-restaurants-mcp` | Command that starts the MCP server. Set to `off` to always use the fallback. |
| `NEARBY_RESTAURANTS_TIMEOUT_MS` | `8000` | How long a search waits for the MCP server before falling back. |
| `GOOGLE_PLACES_API_KEY` | (unset) | Passed through to the MCP server, which then uses Google Places. Google results are never cached. |
| `BRAVE_SEARCH_API_KEY` | (unset) | [Brave Search API](https://brave.com/search/api/) key for the web search fallback. Without it, the fallback is skipped. |
| `GEOCODER_URL` | `https://nominatim.openstreetmap.org/search` | Nominatim-compatible search endpoint for the distance search. Set to `off` to turn distance search off (it then matches location text only). |
| `GEOCODER_TIMEOUT_MS` | `8000` | How long a location lookup waits before giving up. |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Where the app is served. |

## Two apps: workers and employers

Each account has one role, and each role gets its own app with its own side navigation. Signing in sends you to your own dashboard.

- **Workers** (`/worker`): **Dashboard** (applications in progress, interviews, upcoming follow-ups, latest applications), **Find jobs**, **My applications**, **Employer ratings**, and **My profile**.
- **Employers** (`/employer`): **Dashboard** (open listings, listings to confirm before they stop showing, hidden and closed listings), **Job listings** (post, edit, confirm, close, reopen, delete), and **Business profile**.

The server enforces the split: it serves each app page only to its own role and redirects anyone else to their own dashboard (or to sign-in). The job board (`GET /api/listings`) and the job search endpoints (`/api/jobs/live`, `/api/restaurants`, `/api/geocode`) answer workers only; managing listings (`/api/listings/mine`, `POST`/`PUT`/`DELETE /api/listings`) is for employers only. The rules live in `server/pages.js`.

## Worker profile

Under **My profile**, workers fill in one structured profile that most hourly employers' questions can be answered from: weekly availability, hours a week, how far they will go, age band, U.S. work eligibility, roles, experience, start date and pay floor, plus optional certifications, transport and a reference. It is saved to the account on the server (`PUT /api/auth/job-profile`, workers only) a moment after each change.

- A progress meter shows a score out of 100, a level, a story-style bar with one segment per section, and perks that unlock (one-tap apply, instant interview booking, stretch jobs, a badge, top of the list). The sections and weights are in `job-profile.js`.
- **Flexible travel.** Besides an everyday distance (1 to 25 miles), a worker can turn on "Open to going farther" and set a maximum (25 to 100 miles, or any distance) and conditions such as higher pay or 30+ hours. Search starts from their distance, and jobs past the everyday distance but within the maximum are marked as stretch jobs.
- The profile pre-fills application drafts. It never asks for an SSN, ID documents or date of birth.
- Employers cannot see profiles yet; filtering applicants by profile needs an applicant flow that does not exist.

The profile page is light at every screen size (one column on phones, a sticky score card beside the form on desktop). It has no dark theme; the rest of the app has none either.

## Hiring: listing, matching and closing the loop

Employers get one place to post and manage openings, and workers apply on the site.

- **Post in about a minute.** Start from a built-in template (crew member, cashier, barista, stocker, warehouse picker, delivery driver), a past listing, a pasted or uploaded plain-text job description, or a position read from the employer's careers page. Everything is prefilled, so posting is one tap; four sections (role and pay, shifts, who you want, questions) open only to change something. The timer shows how long it took.
- **Who you want.** Experienced only, fresher welcome or either; whether high school and college students are welcome; how far, and whether to include workers who said they will travel farther. Listings that welcome under-18s show a reminder about state hour limits (the app does not enforce hours).
- **Questions.** Yes/no only. Questions marked *From profile* are answered from the worker's saved profile at no cost to them; the rest are asked with one tap when they apply. Each is **Must have** (a no moves the worker out of the ranked list) or **Nice to have** (a no only lowers the rank).
- **Pipeline.** Each listing shows how many workers are interested, applied and ready to start now (earliest start within 3 days), plus interviews and hires, with a ranked list. Workers only say they are interested or apply; employers can invite interested workers. Employers see first name and last initial and the profile answers that matter for hiring, never email, phone or address.
- **Ranking** (`hiring.js`, `WEIGHTS`): shifts 35, distance 20, your questions 25, experience 10, profile readiness 10. A worker who misses a must-have is shown apart from the ranked list. Change the numbers, `READY_WITHIN_DAYS` or `SHIFTS_FOR_FULL_FIT` at the top of that file.
- **Messages and interviews.** Messages stay in the app (no SMS yet). Employers add interview times; a worker picks one, or the employer schedules it. Hiring or declining sends a message the employer can edit first.
- **Closing.** Hiring the last opening closes the listing automatically. Employers can also pause (hidden from workers, pipeline kept) or close (with an optional thank-you to everyone still waiting) and reopen later. Only **live** listings show on the worker job board; paused, closed and draft listings stay on the employer dashboard.
- **Careers page import.** The employer pastes their careers page link, picks positions and imports them as drafts. The server reads schema.org `JobPosting` data (or job-like links) from an https page only, refusing private and internal addresses; nothing is stored except what the employer imports.

API: see the comments at the top of `server/listings/index.js` and `server/applications/index.js`. Applications and conversations live in `data/applications.json`.

## How it works

- **Search by location and distance.** Enter a city, address, or ZIP code and pick a distance (1 to 50 miles, or any distance). Results appear in one list, nearest first, each labeled with where it came from and how old it is:
  - **Live from employer site**: openings that nearby restaurants and cafes posted on their own websites in the last 3 days. The server finds up to 15 nearby businesses with the nearby-restaurants MCP server, then reads each website's job postings with its `find_job_postings` tool, 4 at a time. It stops starting new lookups after 20 seconds, and reuses a business's results for an hour. Results appear as they arrive. Businesses are searched within 6 miles at most, the MCP server's limit.
  - **Web search result**: if the MCP server isn't working, can't read any business's website, or finds no recent postings, the server searches the web with the Brave Search API for pages from the last 3 days. This needs `BRAVE_SEARCH_API_KEY`. These are web pages, not confirmed openings.
  - **Posted by employer**: listings that hiring accounts post on NextHour from the **Job listings** page of the employer app. They are stored on the server in `data/listings.json` (next to `auth.json`), so every signed-in worker sees them. A listing shows for 30 days after it was posted or last confirmed; employers press **Still open** to keep it showing, and can edit, close, reopen, or delete it. Its location is looked up when it is saved, so it can be matched by distance. Workers use **Prepare to apply** on it like any other listing. If the employer's website also shows the same opening, only the live posting is shown.
  - **Saved by you**: listings you added from an employer's site. They show right away and are matched by distance once their locations are looked up (with OpenStreetMap Nominatim, through the server). Listings last checked more than 30 days ago are hidden. A listing whose location can't be found is still shown if its location text mentions what you searched. A saved listing that matches a live posting (same employer, title, and place) is shown once, as the live posting.

  Use **Save to my board** on a live result to save it as a listing and prepare an application. A date posted or checked is not proof that a job is still open; check the employer's site again before applying.
- Prepare an application draft, copy it for use on the employer's site, and manually update its status after applying. Set a follow-up or interview date to see an in-app reminder on your dashboard and in My applications.
- The search also lists the restaurants and cafes it found, within the chosen distance (capped at 6 miles, the MCP server's limit), from the nearby-restaurants MCP server (OpenStreetMap data). Use **Add listing** on one to start a listing with its name and address filled in. If the MCP server fails, times out, or finds nothing, the search still returns results: the last good results for the same search from this server session (marked as saved and possibly out of date), or a built-in list of well-known franchises that is clearly marked as not specific to the location.
- Mark an application hired to remove the listing from the job board, and rate your experience. Changing the status back reopens the listing. The leaderboard aggregates only your locally saved ratings.

## Prototype limitations

This prototype does **not** discover live jobs, independently verify listings, submit applications on your behalf, contact employers, or send background/email/push notifications. A saved listing and date are user-reported, not a verification claim. Reminders appear only while using the app. A real application agent would require employer integrations, consent, and appropriate security controls.

Account details are stored on the server that runs `npm start`. Listings, application drafts (including contact information), statuses, and ratings are stored in browser local storage on this device. They are not shared across devices and can be lost when browser data is cleared. Do not enter sensitive information or use a shared device for private drafts.

The job search sends the location you search and your saved listings' locations (not their other details) to OpenStreetMap Nominatim to look up coordinates, and the searched location to the Brave Search API when the web search fallback runs. Reading employer websites honors their robots.txt.
