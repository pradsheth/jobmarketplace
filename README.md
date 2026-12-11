# Job marketplace

NextHour is a local-first starting point for organizing an hourly job search.

**NextHour — your next shift starts here.** Most job boards hand hourly workers an endless list and leave them to work out what is close, what is still open, and who will reply. NextHour starts with where you are: see nearby roles first, and keep every application and follow-up in one place.

## Run

With Node.js 18 or newer, run `npm start` and open <http://localhost:3000>. Run the tests with `npm test`. No npm packages are required.

To get live nearby restaurant results, also install [uv](https://docs.astral.sh/uv/). The server starts the [nearby-restaurants MCP server](https://github.com/pradsheth/mcp-servers/tree/main/nearby-restaurants) with `uvx` on startup (the first start downloads it, which can take a minute). Without uv, or with no network, everything else still works and the restaurant search shows a fallback list.

`npm run start:static` serves the files with Python only, as before. The restaurant search then always shows the fallback list.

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

Listings, application drafts (including contact information), statuses, and ratings are stored in browser local storage on this device. They are not shared across devices and can be lost when browser data is cleared. Do not enter sensitive information or use a shared device for private drafts.
