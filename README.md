# Job marketplace

Shiftly is a local-first starting point for organizing an hourly job search.

## Run

With Python 3 installed, run `npm start` and open <http://localhost:3000>. No packages or external services are required. Run the focused logic tests with `npm test` (Node.js 18 or newer).

## How it works

- Find a position on the original employer's site, confirm it directly, and add its URL, location, date checked, and a way to contact the employer. Search saved listings by location and franchise. A date checked is not proof that the listing is still open; check the employer's site again before applying.
- Prepare an application draft, copy it for use on the employer's site, and manually update its status after applying. Set a follow-up or interview date to see an in-app reminder when you return to My activity.
- Mark an application hired to remove the listing from the job board, and rate your experience. Changing the status back reopens the listing. The leaderboard aggregates only your locally saved ratings.

## Prototype limitations

This prototype does **not** discover live jobs, independently verify listings, submit applications on your behalf, contact employers, or send background/email/push notifications. A saved listing and date are user-reported, not a verification claim. Reminders appear only while using the app. A real application agent would require employer integrations, consent, and appropriate security controls.

Listings, application drafts (including contact information), statuses, and ratings are stored in browser local storage on this device. They are not shared across devices and can be lost when browser data is cleared. Do not enter sensitive information or use a shared device for private drafts.

## Nearby restaurants for Claude (MCP server)

The [`mcp-server/`](mcp-server/README.md) folder has an optional MCP server that lets Claude list restaurants and franchise locations near a job seeker, using free OpenStreetMap data. See its README for setup.
