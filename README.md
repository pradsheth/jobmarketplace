# Job marketplace

NextHour is a local-first starting point for organizing an hourly job search.

**NextHour — your next shift starts here.** Most job boards hand hourly workers an endless list and leave them to work out what is close, what is still open, and who will reply. NextHour starts with where you are: see nearby roles first, and keep every application and follow-up in one place.

## Run

With Node.js 18 or newer, run `npm start` and open <http://localhost:3000>. Run the tests with `npm test`. No npm packages are required.

To get live nearby restaurant results, also install [uv](https://docs.astral.sh/uv/). The server starts the [nearby-restaurants MCP server](https://github.com/pradsheth/mcp-servers/tree/main/nearby-restaurants) with `uvx` on startup (the first start downloads it, which can take a minute). Without uv, or with no network, everything else still works and the restaurant search shows a fallback list.

`npm run start:static` serves the files with Python only, as before. The restaurant search then always shows the fallback list.

## Accounts and sign-in

The app now needs an account. Open <http://localhost:3000> and you are sent to **Sign in** or **Create an account**. There are two kinds of account:

- **Hiring** (employers and businesses): business name, contact name, location, and optional phone, industry and website. After sign-in they land on their **Business dashboard**.
- **Looking for work** (hourly workers): full name, location, and optional phone, availability and experience. After sign-in they land on **Discover jobs**, and their details fill in application drafts.

Anyone can create an account with a **username, email and password**, or with **Sign in with Google** once Google is set up (below). Either way they pick Hiring or Looking for work and fill in their profile. Profiles can be edited later from the dashboard or **My profile**.

How it is stored: accounts and sessions are kept on the server in `data/auth.json` (set `DATA_DIR` to move it; `data/` is git-ignored). Passwords are hashed with scrypt and a per-user salt. The browser gets an HttpOnly session cookie that lasts 14 days; only a hash of it is stored. A Google sign-in does not take over a password account that already uses the same email. Ten failed sign-ins from one address lock it out for 15 minutes. The JSON file is meant for one server process; move to a real database before running several.

Job listings, application drafts and ratings still live in the browser, now kept separately for each account. The first account to sign in on a browser takes over anything saved there before accounts existed.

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

### Nearby restaurants settings

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `NEARBY_RESTAURANTS_MCP_COMMAND` | `uvx --from git+https://github.com/pradsheth/mcp-servers#subdirectory=nearby-restaurants nearby-restaurants-mcp` | Command that starts the MCP server. Set to `off` to always use the fallback. |
| `NEARBY_RESTAURANTS_TIMEOUT_MS` | `8000` | How long a search waits for the MCP server before falling back. |
| `GOOGLE_PLACES_API_KEY` | (unset) | Passed through to the MCP server, which then uses Google Places. Google results are never cached. |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Where the app is served. |

## How it works

- Find a position on the original employer's site, confirm it directly, and add its URL, location, date checked, and a way to contact the employer. Search saved listings by location and franchise. A date checked is not proof that the listing is still open; check the employer's site again before applying.
- Prepare an application draft, copy it for use on the employer's site, and manually update its status after applying. Set a follow-up or interview date to see an in-app reminder when you return to My activity.
- Search a location to see restaurants and franchises near it, from the nearby-restaurants MCP server (OpenStreetMap data). Use **Add listing** on one to start a listing with its name and address filled in. If the MCP server fails, times out, or finds nothing, the search still returns results: the last good results for the same search from this server session (marked as saved and possibly out of date), or a built-in list of well-known franchises that is clearly marked as not specific to the location.
- Mark an application hired to remove the listing from the job board, and rate your experience. Changing the status back reopens the listing. The leaderboard aggregates only your locally saved ratings.

## Prototype limitations

This prototype does **not** discover live jobs, independently verify listings, submit applications on your behalf, contact employers, or send background/email/push notifications. A saved listing and date are user-reported, not a verification claim. Reminders appear only while using the app. A real application agent would require employer integrations, consent, and appropriate security controls.

Account details are stored on the server that runs `npm start`. Listings, application drafts (including contact information), statuses, and ratings are stored in browser local storage on this device. They are not shared across devices and can be lost when browser data is cleared. Do not enter sensitive information or use a shared device for private drafts.
