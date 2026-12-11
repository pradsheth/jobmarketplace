# Job marketplace

Shiftly is a local-first starting point for organizing an hourly job search.

## Run

With Node.js 18 or newer, run `npm start` and open <http://localhost:3000>. Run the tests with `npm test`. No npm packages are required.

To get live nearby restaurants and their recent job postings, also install [uv](https://docs.astral.sh/uv/). The server starts the [nearby-restaurants MCP server](https://github.com/pradsheth/mcp-servers/tree/main/nearby-restaurants) with `uvx` on startup (the first start downloads it, which can take a minute). Live job postings need version 0.5.0 or later of that server (with `find_job_postings`). Without uv, or with no network, everything else still works: saved listings still show, and the restaurant list falls back to well-known franchises.

`npm run start:static` serves the files with Python only, as before. The restaurant search then always shows the fallback list.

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

## How it works

- **Search by location and distance.** Enter a city, address, or ZIP code and pick a distance (1 to 50 miles, or any distance). Results appear in one list, nearest first, each labeled with where it came from and how old it is:
  - **Live from employer site**: openings that nearby restaurants and cafes posted on their own websites in the last 3 days. The server finds up to 15 nearby businesses with the nearby-restaurants MCP server, then reads each website's job postings with its `find_job_postings` tool, 4 at a time. It stops starting new lookups after 20 seconds, and reuses a business's results for an hour. Results appear as they arrive. Businesses are searched within 6 miles at most, the MCP server's limit.
  - **Web search result**: if the MCP server isn't working, can't read any business's website, or finds no recent postings, the server searches the web with the Brave Search API for pages from the last 3 days. This needs `BRAVE_SEARCH_API_KEY`. These are web pages, not confirmed openings.
  - **Saved by you**: listings you added from an employer's site. They show right away and are matched by distance once their locations are looked up (with OpenStreetMap Nominatim, through the server). Listings last checked more than 30 days ago are hidden. A listing whose location can't be found is still shown if its location text mentions what you searched. A saved listing that matches a live posting (same employer, title, and place) is shown once, as the live posting.

  Use **Save to my board** on a live result to save it as a listing and prepare an application. A date posted or checked is not proof that a job is still open; check the employer's site again before applying.
- Prepare an application draft, copy it for use on the employer's site, and manually update its status after applying. Set a follow-up or interview date to see an in-app reminder when you return to My activity.
- The search also lists the restaurants and cafes it found, within the chosen distance (capped at 6 miles, the MCP server's limit), from the nearby-restaurants MCP server (OpenStreetMap data). Use **Add listing** on one to start a listing with its name and address filled in. If the MCP server fails, times out, or finds nothing, the search still returns results: the last good results for the same search from this server session (marked as saved and possibly out of date), or a built-in list of well-known franchises that is clearly marked as not specific to the location.
- Mark an application hired to remove the listing from the job board, and rate your experience. Changing the status back reopens the listing. The leaderboard aggregates only your locally saved ratings.

## Prototype limitations

This prototype does **not** discover live jobs, independently verify listings, submit applications on your behalf, contact employers, or send background/email/push notifications. A saved listing and date are user-reported, not a verification claim. Reminders appear only while using the app. A real application agent would require employer integrations, consent, and appropriate security controls.

Listings, application drafts (including contact information), statuses, and ratings are stored in browser local storage on this device. The search sends the location you search and your saved listings' locations (not their other details) to OpenStreetMap Nominatim to look up coordinates, and the searched location to the Brave Search API when the web search fallback runs. Reading employer websites honors their robots.txt. They are not shared across devices and can be lost when browser data is cleared. Do not enter sensitive information or use a shared device for private drafts.
