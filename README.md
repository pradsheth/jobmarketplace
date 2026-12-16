# Job marketplace

NextHour is a one-stop marketplace for hourly work. Employers post and manage all their listings here, and workers search and apply to those listings here.

**NextHour — your next shift starts here.** Most job boards hand hourly workers an endless list and leave them to work out what is close, what is still open, and who will reply. NextHour starts with where you are: see nearby roles first, apply once with your profile, and hear back in the same place.

## Project structure

The layout follows the conventions of Meta's open-source web projects (Docusaurus, Lexical, React): source under `src/`, one folder per work area, tests in a `__tests__/` folder beside the code they cover, and tooling and docs outside `src/`. Put new files in the group they belong to, and add a new group rather than a new top-level file.

```
src/
  client/            Browser code, served to the browser as /client/...
    worker/          Job seeker app: page, scripts, profile page (profile-page.js, profile-fields.js, profile.css), applications inbox, first sign-in onboarding (worker-onboarding.js, onboarding.css). quick-match.js (card stack with swipe, save, skip and one-tap apply; choice between Quick match and See all matches is remembered) and an activity feed. job-views.js and jobs.css draw the Jobs page: sticky filter bar, Top matches row, and a split list and detail view with a match score per job. Left menu, same on desktop, tablet and phone: Jobs, Saved, Applications, My profile (one place per thing; see below); floating nav from shared/app-nav.css
    employer/        Employer app: Our story editor (employer-story.js), nav extras (employer-nav.css), attention dashboard, Job listings lifecycle views (drafts, live, closed, hired), create listing, candidate pipeline, matching candidates
    landing/         Public home page for job seekers: a plain-language hero and four real steps (profile, matches, one-tap apply, in-app interview booking, in-app messages and status tracking) (landing.html, landing.css) with real WebP photos of smiling hourly workers in `images/` (credits in docs/photo-credits.md); its CTAs go to /signup and /login
    auth/            Sign-in and sign-up pages
    shared/          Used by more than one app: app-header.js and app-header.css (the one header on every page: logo, audience links and Sign in when signed out; page name, Post a listing for employers and the account menu with role and Sign out when signed in; site-header.js fills it on the landing, sign in and sign up pages), story-view.js and story.css (how a story looks), voice.js (tap and talk), ui, account, styles, app-nav.css (floating nav under the header), hiring.css (also the getting-started checklist), dark.css, logo
  shared/            Logic used by both browser and server (minimum-wage: the pay floor by state and city, one table to update each year; core, story, job-profile, profile-suggestions, profile-summary, hiring, job-match, activity, onboarding), served as /shared/...
  server/            Node server
    main.js          Entry point (npm start)
    pages.js         Role routing for the app pages
    geocode.js, careers-import.js
    story/           Employer story API and the optional AI writer (ai.js)
    auth/ listings/ applications/   One folder per API feature, each with store.js and index.js
    matching/        Finds job seekers who fit a listing (used by applications/)
scripts/             Developer tooling outside src/
  seed/              Demo data for local testing (npm run seed)
docs/                Product requirements, design notes and photo credits
```

Each folder's tests live in its `__tests__/` folder and run with `npm test`. Page URLs stay `/worker`, `/employer`, `/login` and `/signup`. `/` is the public landing page for signed-out visitors; signed-in people go straight to their dashboard.

## Job seeker first sign-in

A new job seeker sees a three-step welcome once (how instant matching works, why a complete profile matters, how long it takes), then a **Get started** card on Jobs with a profile-completeness meter and five steps. Employers only see job seekers whose required profile sections are done, so the card stays until that is true or the job seeker hides it. The welcome never shows for a job seeker whose profile is already complete. What "complete" means lives in `src/shared/job-profile.js`; `src/shared/onboarding.js` groups it into the checklist. Hiding and the one-time welcome are remembered per account in the browser (`nexthour.onboarding.<id>` in localStorage). To see it again, sign up a new job seeker or clear that key.

## Quick answers on the job seeker profile

Every profile question is meant to be finished in a tap or two, so nobody leaves it for later. Each card offers ready-made choices, and where the list may miss someone there is a **Not listed? Add your own** box (type and press Enter, or tap a dashed suggestion). Own answers are short (40 characters, up to 8 per list) and are shown to employers as written but never decide a match.

- **Experience**: roles plus your own role, and "Other experience" (volunteering, family business, a bake sale).
- **Skills and badges**: certifications and skills suggested from the roles picked, your own, and **None yet** as an answer.
- **Preferences**: one-tap start dates (right away, next week...), ready-made pay or your own dollar amount.
- **Availability, eligibility, reference**: Flexible hours, a note box, "Not sure" for work eligibility, and "I don't have one yet" for a reference.
- **Save and next** saves a card and opens the next unfinished one; saving tells you the points you just earned.

The choices and the rules for own answers live in `src/shared/job-profile.js`, suggestions in `src/shared/profile-suggestions.js`, and the chip builders in `src/client/worker/profile-fields.js`.

## Job seeker menu

Four items, in the order a job seeker works: **Jobs** (find and match), **Saved** (jobs kept for later and jobs an employer invited you to, `#saved`), **Applications** (everything you applied to: status, messages, interviews, even after the listing closes, `#inbox`), **My profile**. A job lives in exactly one of Saved or Applications, so nothing appears twice, and there are no sub-menus, so phones and tablets show the same four. Old links still work: `#discover/saved` goes to `#saved` and `#discover/applied` goes to `#inbox`.

## Job seeker Jobs page extras

- **Quick match**: a stack of the best-fitting jobs. Save, skip or apply with one tap, or drag the card right to save and left to skip (arrow keys work too). **See all matches** switches to the list; the choice is kept in the browser (`nexthour.jobsMode`). Skipped jobs are kept per account (`nexthour.skipped.<id>`) and can be shown again.
- **I'm free this week** (`open-week.js`, `shared/open-week.js`): a one-tap banner under the greeting. It sets `openUntil` (a week from today) on the job profile and employers see an **Open this week** tag in Matching candidates (`openNow`, worked out on the server). It lapses by itself, and only job seekers with a complete profile can switch it on, since employers only see complete profiles. Others see a **Finish my profile** link instead.
- **Latest for you**: interview reminders, new messages, invitations, new matches since yesterday and hires, built from the job seeker's applications and match scores (`src/shared/activity.js`). Items that would need backend support, such as "an employer viewed your profile", are not shown.

## Employer story ("Our story")

Small places win people with a personal touch, so every employer can tell job seekers who they are. It is its own page in the employer menu (**Our story**) and the dashboard nudges until it is written.

- **Employers** build the story one section at a time (headline and about us, a note from you, working here, reply promise, photos). Start from a few typed or spoken lines, four quick questions (one at a time, type or talk), or their website to get a draft, or skip and add sections by hand. Each section is a card with one plain question. Empty: **Add**. Filled in: a read-only summary with a pencil (**Edit**). **Save changes** and **Cancel** show only while editing a section; saving closes it back to its summary with a "Saved" tag, and Escape cancels. The top of the page always says where things stand and the one next step ("Your story is live. 2 of 5 sections added. Next: ..." or "complete and live"). A written draft is **not live** until the owner presses **Save my story** (they can edit sections of it first, or discard it). The reply promise is "How fast will you reply to applicants?" (within 1 day, 2 days or a week), shown to job seekers as "We reply to every applicant within 1 day"; it is a commitment the owner chooses, not yet enforced. Up to 3 photos are shrunk in the browser. The page is one centered column at every width. An **Edit / Preview** switch at the top shows what job seekers see, on a job and on the employer page (including unsaved edits, marked "not saved yet"), with a **Back to editing** button; there is no side pane, so only the page scrolls.
- **Job seekers** see an **About the employer** card on each job (headline, a few lines, the owner's note, perks, first photo) and a full page at `#employer/<key>` with photos, the story and the employer's open jobs. Quick match cards show the headline. Employers are referred to by a public key, never the account id; contact name, phone and email are never shown.
- **The writer** (`draftStory` in `src/shared/story.js`) only restates what the owner said and leaves a field empty when there is nothing to say. It uses plain rules and needs no key. Set `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`, default `claude-haiku-5-5`) and the server asks Claude to write the story instead (`src/server/story/ai.js`), with the same "only these facts" rule; if the call fails it falls back to the plain draft. Website drafts read the home page over the same locked-down fetch as the careers import.
- The editor never redraws the whole page: typing updates only the working copy and the preview, and each section card or option group is redrawn on its own, keeping focus and scroll. `npm test` drives it in a real browser (`employer/__tests__/story-editor.browser.test.js`, needs Playwright and Chrome; skipped without them, set `PLAYWRIGHT_PATH` and `CHROME_PATH` if they are not found).
- API: see the top of `src/server/story/index.js`. The story lives on the employer's account in `data/auth.json`.

## Employer: creating a listing

Post a listing opens with the quickest ways first: **bring in positions from your careers page** (drafts to review) and **create a listing by talking** (tap and talk in Chrome, Edge or Safari, or type or paste; `parseSpoken` in `src/shared/hiring.js` reads role, openings, pay, shifts, experience and requirements by plain rules, no AI service or key). Templates, a blank listing and past listings follow. Everything lands on one review page with four sections.

- Experience choices are ordered Fresher, Experienced, Either.
- Questions the shifts already answer (evenings, weekends) are not asked: templates leave them out, picking such shifts removes them, and they are not suggested (`dedupeQuestions`).
- **Minimum age** (Who you want): Any age, 16+ or 18+, preset from the role (18+ for driving, alcohol, warehouse and security work, otherwise 16+; based on California youth work rules) and read from pasted or spoken text like "must be 18". Job seekers store an age band, so those are the only edges a listing can ask for. Job seekers below it are not matched, see a kind explanation instead of Save and Apply, and the server refuses both. Listings posted before this existed get the role default. Rules live in `src/shared/age-rules.js`.
- The Questions section keeps to what can rule someone out: a small set per template (two to four), plus tap-to-add questions grouped as Physical, Skills and certificates, Schedule and travel, and Work environment, with the ones that fit the role suggested first. Profile-based questions (hours a week, POS, coffee experience, CPR) are free for job seekers; the others are one tap on apply. Qualities everyone answers yes to (communication, enthusiasm) are deliberately not questions. A question is not offered when the listing already says it: evenings and weekends (shifts), coffee experience (freshers welcome), lifting 25 lb once 50 lb is asked. Past five questions the page says so. The question bank lives in `src/shared/hiring.js`.
- `scripts/e2e/create-listing.mjs` clicks through this flow in a real browser (desktop or phone) and fails on scroll jumps, lost focus or lost typing; it needs `playwright-core` and Chrome, so it is not part of `npm test`.
- Shift group chips show when they are on. Missing title, location or contact is shown next to its field.

## Edit pattern (every page)

Saved information is shown read-only with a **✎ Edit** button. Fields open, with **Cancel** and **Save changes**, only after Edit is pressed; Save changes stays off until something changed, Cancel (or Escape) with unsaved changes asks "Discard your changes?", and saving returns to the read-only view. The Business profile (`src/client/shared/account.js`, `account.css`) and the job seeker profile cards follow it; new forms should too.

## Run

With Node.js 18 or newer, run `npm start` and open <http://localhost:3000>. Run the tests with `npm test`. No npm packages are required.

`npm run start:static` serves the files with Python only, with no server. Sign-in, listings and applications need `npm start`.

## Test accounts

`npm run seed` creates two employers (10 listings each), five workers and a spread of applications in your local `data/` folder, with one shared test password. See [docs/TEST_ACCOUNTS.md](docs/TEST_ACCOUNTS.md) for the logins and what to look for.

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
| `ANTHROPIC_API_KEY` | (unset) | Optional. Lets Claude write employer stories; without it a plain-rules writer is used. |
| `DATA_DIR` | `./data` | Where `auth.json` (accounts and sessions) is kept. |

`npm run start:static` has no server, so it skips sign-in and works as before.

### Server settings

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `GEOCODER_URL` | `https://nominatim.openstreetmap.org/search` | Nominatim-compatible search endpoint for the distance search. Set to `off` to turn distance search off (it then matches location text only). |
| `GEOCODER_TIMEOUT_MS` | `8000` | How long a location lookup waits before giving up. |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Where the app is served. |

## Two apps: workers and employers

Each account has one role, and each role gets its own app with its own side navigation. Signing in sends you to your own dashboard.

- **Workers** (`/worker`): **Dashboard** (applications, interviews and new messages), **Find jobs**, **Applications**, and **My profile**.
- **Employers** (`/employer`): **Dashboard** (open listings, listings to confirm before they stop showing, hidden and closed listings), **Job listings** (post, edit, confirm, close, reopen, delete), and **Business profile**.

The server enforces the split: it serves each app page only to its own role and redirects anyone else to their own dashboard (or to sign-in). The job board (`GET /api/listings`) and the distance search (`/api/geocode`) answer workers only; managing listings (`/api/listings/mine`, `POST`/`PUT`/`DELETE /api/listings`) is for employers only. The rules live in `src/server/pages.js`.

## Worker profile

Under **My profile**, workers fill in one structured profile that most hourly employers' questions can be answered from: weekly availability, hours a week, how far they will go, age band, U.S. work eligibility, roles, experience, start date and pay floor, plus optional certifications, transport and a reference. It is saved to the account on the server (`PUT /api/auth/job-profile`, workers only) a moment after each change.

- A progress meter shows a score out of 100, a level, a story-style bar with one segment per section, and perks that unlock (one-tap apply, instant interview booking, stretch jobs, a badge, top of the list). The sections and weights are in `src/shared/job-profile.js`.
- **Flexible travel.** Besides an everyday distance (1 to 25 miles), a worker can turn on "Open to going farther" and set a maximum (25 to 100 miles, or any distance) and conditions such as higher pay or 30+ hours. Search starts from their distance, and jobs past the everyday distance but within the maximum are marked as stretch jobs.
- The profile pre-fills application drafts. It never asks for an SSN, ID documents or date of birth.
- Employers cannot see profiles yet; filtering applicants by profile needs an applicant flow that does not exist.

The profile page is one column on phones, with a sticky score card beside the form on desktop. The whole app is light by default and switches to a dark theme only when the device asks for it (`prefers-color-scheme: dark`). The colors, type scale and spacing are design tokens in `src/client/shared/tokens.css` (see `docs/DESIGN.md`). `dark.css` is loaded only for dark devices and only re-declares the color tokens; there is no toggle. Use tokens, not hex colors, in new CSS.

## Hiring: listing, matching and closing the loop

Employers get one place to post and manage openings, and workers apply on the site.

- **Post in about a minute.** Start from a built-in template (crew member, cashier, barista, stocker, warehouse picker, delivery driver), a past listing, a pasted or uploaded plain-text job description, or a position read from the employer's careers page. Everything is prefilled, so posting is one tap; four sections (role and pay, shifts, who you want, questions) open only to change something. The timer shows how long it took.
- **Who you want.** Experienced only, fresher welcome or either; whether high school and college students are welcome; how far, and whether to include workers who said they will travel farther. Listings that welcome under-18s show a reminder about state hour limits (the app does not enforce hours).
- **Questions.** Yes/no only. Questions marked *From profile* are answered from the worker's saved profile at no cost to them; the rest are asked with one tap when they apply. Each is **Must have** (a no moves the worker out of the ranked list) or **Nice to have** (a no only lowers the rank).
- **Pipeline.** Each listing shows how many workers are interested, applied and ready to start now (earliest start within 3 days), plus interviews and hires, with a ranked list. Workers only say they are interested or apply; employers can invite interested workers. Employers see first name and last initial and the profile answers that matter for hiring, never email, phone or address.
- **Matching candidates.** Each live listing has a **Matches** page (`#matches/<listing id>`, or the banner on its pipeline) listing job seekers whose profiles fit it, ranked by match %, with the reasons, whether or not they have applied. Only workers with a finished profile who meet every must-have (experience, high school or college, shifts, questions they have already answered, distance including people open to travel) and score above 50% are shown; those at 50% or less sit behind a **Lower matches** toggle. **Invite to apply** is a button the employer presses (nothing is ever sent automatically): it sends a prefilled invite through the app's messaging, **Edit message** lets them change it first, and the worker can apply in one tap. The dashboard shows the best matches and a count per listing. Employers see first name, last initial and distance in miles, never an address (`GET /api/listings/:id/matches`, `POST /api/listings/:id/invite`).
- **Ranking** (`src/shared/hiring.js`, `WEIGHTS`): shifts 35, distance 20, your questions 25, experience 10, profile readiness 10. A worker who misses a must-have is shown apart from the ranked list. Change the numbers, `READY_WITHIN_DAYS` or `SHIFTS_FOR_FULL_FIT` at the top of that file.
- **Messages and interviews.** Messages stay in the app (no SMS yet). Employers add interview times; a worker picks one, or the employer schedules it. Hiring or declining sends a message the employer can edit first.
- **Closing.** Hiring the last opening closes the listing automatically. Employers can also close (with an optional thank-you to everyone still waiting) and reopen later. Only **live** listings show on the worker job board; closed and draft listings stay on the employer dashboard.
- **Careers page import.** The employer pastes their careers page link, picks positions and imports them as drafts. The server reads schema.org `JobPosting` data (or job-like links) from an https page only, refusing private and internal addresses; nothing is stored except what the employer imports.

API: see the comments at the top of `src/server/listings/index.js` and `src/server/applications/index.js`. Applications and conversations live in `data/applications.json`.

## How job search works

- Workers see only listings that employers posted on NextHour. There is no search of outside sites.
- Enter a city, address, or ZIP code and pick a distance (1 to 50 miles, or any distance). Results appear in one list, nearest first, with jobs past the worker's everyday distance but within their maximum marked as stretch jobs. A listing's location is looked up when the employer saves it, so it can be matched by distance; one whose location cannot be found still shows when its location text mentions the search.
- A listing shows for 30 days after it was posted or last confirmed. Employers confirm it is still open to keep it showing, or close or delete it. Hiring the last opening closes it automatically.

## Prototype limitations

This prototype does not verify employers or listings, or send email, SMS or push notifications. Messages and reminders appear only while using the app.

Accounts, listings, applications and messages are stored on the server that runs `npm start`, in JSON files under `data/`. Do not enter sensitive information. The distance search sends the location you search, and the location of each listing an employer saves, to OpenStreetMap Nominatim to look up coordinates.
