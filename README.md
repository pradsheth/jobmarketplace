# Job marketplace

Shiftly is a local-first starting point for organizing an hourly job search.

## Run

With Node.js 18 or newer, run `npm start` and open <http://localhost:3000>. Run the tests with `npm test`. No npm packages are required.

To get live nearby restaurant results, also install [uv](https://docs.astral.sh/uv/). The server starts the [nearby-restaurants MCP server](https://github.com/pradsheth/mcp-servers/tree/main/nearby-restaurants) with `uvx` on startup (the first start downloads it, which can take a minute). Without uv, or with no network, everything else still works and the restaurant search shows a fallback list.

`npm run start:static` serves the files with Python only, as before. The restaurant search then always shows the fallback list.

### Server settings

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `NEARBY_RESTAURANTS_MCP_COMMAND` | `uvx --from git+https://github.com/pradsheth/mcp-servers#subdirectory=nearby-restaurants nearby-restaurants-mcp` | Command that starts the MCP server. Set to `off` to always use the fallback. |
| `NEARBY_RESTAURANTS_TIMEOUT_MS` | `8000` | How long a search waits for the MCP server before falling back. |
| `GOOGLE_PLACES_API_KEY` | (unset) | Passed through to the MCP server, which then uses Google Places. Google results are never cached. |
| `GEOCODER_URL` | `https://nominatim.openstreetmap.org/search` | Nominatim-compatible search endpoint for the distance search. Set to `off` to turn distance search off (it then matches location text only). |
| `GEOCODER_TIMEOUT_MS` | `8000` | How long a location lookup waits before giving up. |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Where the app is served. |

## How it works

- Find a position on the original employer's site, confirm it directly, and add its URL, location, date checked, and a way to contact the employer. Search saved listings by location and distance: enter a city, address, or ZIP code and pick a radius (1 to 50 miles, or any distance) to see listings within that distance, nearest first. Locations are looked up with OpenStreetMap Nominatim through the server, and each listing's coordinates are saved with it after the first search. A listing whose location can't be found is still shown if its location text mentions what you searched. Without the server or a network connection, the search falls back to matching the location text. A date checked is not proof that the listing is still open; check the employer's site again before applying.
- Prepare an application draft, copy it for use on the employer's site, and manually update its status after applying. Set a follow-up or interview date to see an in-app reminder when you return to My activity.
- Search a location to see restaurants and franchises within the chosen distance (capped at 6 miles, the MCP server's limit), from the nearby-restaurants MCP server (OpenStreetMap data). Use **Add listing** on one to start a listing with its name and address filled in. If the MCP server fails, times out, or finds nothing, the search still returns results: the last good results for the same search from this server session (marked as saved and possibly out of date), or a built-in list of well-known franchises that is clearly marked as not specific to the location.
- Mark an application hired to remove the listing from the job board, and rate your experience. Changing the status back reopens the listing. The leaderboard aggregates only your locally saved ratings.

## Prototype limitations

This prototype does **not** discover live jobs, independently verify listings, submit applications on your behalf, contact employers, or send background/email/push notifications. A saved listing and date are user-reported, not a verification claim. Reminders appear only while using the app. A real application agent would require employer integrations, consent, and appropriate security controls.

Listings, application drafts (including contact information), statuses, and ratings are stored in browser local storage on this device. The distance search sends the location you search and your saved listings' locations (not their other details) to OpenStreetMap Nominatim to look up coordinates. They are not shared across devices and can be lost when browser data is cleared. Do not enter sensitive information or use a shared device for private drafts.
