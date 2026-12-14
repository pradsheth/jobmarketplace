> **Snapshot, 2026-12-12.** The living copy of this document is the page at <https://claude.ai/artifact/MxbLEYwKWVdwLZEWvCTTjT>. Update that page first; this file may be out of date.

# NextHour (JobMarketplace) product requirements

Last updated 2026-12-11 · Pradnya

This is the Product Requirements Document (PRD) for NextHour, requested as a "Product Review Document". It is a living document: new requirements are added to the requirements tables as they are decided, and each row carries a status.

Status key: **Shipped** = merged to main. **In review** = open pull request. **Planned** = decided, not built yet.

## Project description

NextHour (repository: JobMarketplace, earlier named Shiftly) is a marketplace for hourly jobs. It connects hourly workers with nearby businesses that are hiring now, starting with restaurants and cafes.

> **Direction change (December 2026).** NextHour is now a one-stop marketplace: employers manage all their listings here, and workers can search only listings employers posted on NextHour. Live search of outside sites, the nearby-restaurants and other MCP servers, the web search fallback, workers' own saved outside listings and the browser-only employer ratings were removed. Requirements below that describe them (R3 to R5 and related goals) are historical.

It has two kinds of users:

- **Workers** (looking for work) search open positions near them by location and distance. Results combine openings read live from business websites, openings posted on NextHour by employers, and listings the worker saved. Workers prepare application drafts, track status and follow-ups, and rate employers after being hired.
- **Employers** (hiring) sign in to a business account, post and manage listings that every worker can see, and confirm that listings are still open.

The app is a zero-dependency Node server with a plain HTML, CSS and JavaScript front end. Live openings come from our own nearby-restaurants MCP server, with web search as the fallback. Accounts, sessions and employer listings are stored on the server; a worker's saved listings and drafts are stored in their browser.

## Goals

1. **Fresh openings only.** A worker sees positions that are open now: live postings from the last 3 days, employer listings confirmed recently, and no saved listing older than 30 days.
2. **Real-time, local search.** A worker enters a location and distance and gets results from nearby businesses within seconds, with saved and posted results shown first and live results streaming in.
3. **Always return something useful.** If our MCP server fails, the search falls back to web search instead of showing an error.
4. **One shared board for employers.** Listings an employer posts are stored on the server and visible to every worker, and employers keep them current.
5. **Separate, secure experiences per role.** Workers and employers each get their own app, and the server enforces which role can use which page and API.
6. **Start narrow, then expand.** Launch with restaurants and cafes only; add other business types in later iterations.

**Rollout goal:** pitch NextHour to 10 employers, make it work for them, then scale to 20 employers, then beyond.

Not a goal for now: submitting applications on a worker's behalf. Workers apply on the employer's site or through the listing's contact details.

## Product requirements

Of 29 requirements, 20 are shipped, 5 are in review and 4 are planned. New requirements get the next R number in the matching table.

### Scope

| ID | Requirement | Status | Source |
| --- | --- | --- | --- |
| R1 | Launch with restaurants and cafes only. | Shipped | [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7) |
| R2 | Add other business types (retail, hotels and so on) in later iterations. | Planned | User decision |

### Worker job search

| ID | Requirement | Status | Source |
| --- | --- | --- | --- |
| R3 | Search by location and distance. Businesses are searched within 6 miles at most, the MCP server's limit. | Shipped | [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7) |
| R4 | Read open positions in real time from nearby business websites with our own MCP server (find_job_postings), keeping postings from the last 3 days. | Shipped | [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7); needs [mcp-servers PR 1](https://github.com/pradsheth/mcp-servers/pull/1) |
| R5 | If the MCP server fails, can't read any site or finds nothing recent, fall back to web search (Brave Search API, last 3 days). | Shipped | [PR 3](https://github.com/pradsheth/jobmarketplace/pull/3), [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7) |
| R6 | Show live, employer-posted and saved listings in one list, each labeled with its source and age. | Shipped | [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7), [PR 8](https://github.com/pradsheth/jobmarketplace/pull/8) |
| R7 | Never show a saved listing last checked more than 30 days ago; say how many were hidden. | Shipped | [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7) |
| R8 | Show a posting once when it appears in more than one source (same employer, title and place); the live posting wins. | Shipped | [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7), [PR 8](https://github.com/pradsheth/jobmarketplace/pull/8) |
| R9 | Saved and posted results show at once; live results stream in. At most 15 businesses, 4 at a time, 20 s limit, results reused for 1 hour. | Shipped | [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7) |
| R10 | Save a live result to the worker's board with the form prefilled. | Shipped | [PR 7](https://github.com/pradsheth/jobmarketplace/pull/7) |

### Worker universal profile

One structured profile that answers the questions most hourly employers ask (availability, distance, age, work eligibility, roles, experience, start date), so applying is fast and employers can later filter on it.

| ID | Requirement | Status | Source |
| --- | --- | --- | --- |
| R23 | Workers build one profile from fixed choices (no free text): a weekly availability grid, hours a week, everyday distance, age band, U.S. work eligibility, roles, experience level, start date, pay floor, certifications, transport and a reference. It is saved to their account. | In review | This PR |
| R24 | SSN, ID documents, date of birth and criminal history are never collected in the profile; employers ask after an offer. | In review | This PR |
| R25 | A progress meter (score out of 100, four levels, story-style section bar, perks that unlock) shows what each section does for the worker. The "time saved" claims stay hypotheses until measured; only measured numbers may be shown. | In review | This PR |
| R26 | Flexible travel: an everyday distance (1 to 25 miles) plus an optional "open to going farther" with a maximum (25 to 100 miles or any distance) and conditions (higher pay, 30+ hours, transit, carpool, housing or shuttle). Jobs past the everyday distance but within the maximum show as "Stretch" in search. | In review | This PR |
| R27 | The profile pre-fills the search distance and the availability and experience in application drafts. | In review | This PR |
| R28 | Employers filter applicants on profile fields (availability, distance including willingness to travel, age eligibility, experience, role, start date, certification) and see a match score. Employers see distance, never a home address. | Planned | Needs an applicant flow; not built yet |
| R29 | Measure the effect: time to apply, share of started profiles that reach the required sections, and employer feedback on poor-fit applicants. | Planned | Survey and pilot |

### Employer listings

| ID | Requirement | Status | Source |
| --- | --- | --- | --- |
| R11 | Employers post, edit, close, reopen and delete listings. Listings are stored on the server so every signed-in worker sees them. | Shipped | [PR 8](https://github.com/pradsheth/jobmarketplace/pull/8) |
| R12 | Only hiring accounts can post, and an employer can change only their own listings. | Shipped | [PR 8](https://github.com/pradsheth/jobmarketplace/pull/8) |
| R13 | Employers confirm a listing is still open at least once a week. A listing not confirmed within 7 days is hidden from workers. (Code today uses 30 days.) | Planned | User decision |

### Worker applications and ratings

| ID | Requirement | Status | Source |
| --- | --- | --- | --- |
| R14 | Prepare a reusable application draft, track status (Draft, Applied, Interview, Hired, Closed) and see follow-up reminders. | Shipped | [PR 1](https://github.com/pradsheth/jobmarketplace/pull/1) |
| R15 | Rate an employer 1 to 5 after being hired, and see employers ranked by rating. | Shipped | [PR 1](https://github.com/pradsheth/jobmarketplace/pull/1) |

### Accounts and sign-in

| ID | Requirement | Status | Source |
| --- | --- | --- | --- |
| R16 | Employers and workers sign up and sign in with username and password or with Google, choosing a role and filling a role-specific profile. | Shipped | [PR 5](https://github.com/pradsheth/jobmarketplace/pull/5) |
| R17 | Passwords need at least 10 characters (at most 200, and must not contain the username). | Shipped | [PR 5](https://github.com/pradsheth/jobmarketplace/pull/5) |
| R18 | Passwords hashed with scrypt; 14-day HttpOnly session cookie; 10 failed sign-ins lock an address out for 15 minutes; a Google sign-in never takes over an existing password account. | Shipped | [PR 5](https://github.com/pradsheth/jobmarketplace/pull/5) |

### Role isolation

| ID | Requirement | Status | Source |
| --- | --- | --- | --- |
| R19 | Worker app at /worker: Dashboard, Find jobs, My applications, Employer ratings, My profile. | Shipped | [PR 9](https://github.com/pradsheth/jobmarketplace/pull/9) |
| R20 | Employer app at /employer: Dashboard, Job listings, Business profile, Post a listing. | Shipped | [PR 9](https://github.com/pradsheth/jobmarketplace/pull/9) |
| R21 | After sign-in, send each role to its own app. Guard pages and APIs on the server so neither role can use the other's. | Shipped | [PR 9](https://github.com/pradsheth/jobmarketplace/pull/9) |

### Brand

| ID | Requirement | Status | Source |
| --- | --- | --- | --- |
| R22 | NextHour brand: sunrise logo, coral (#FF6B4A) and deep teal (#0E3B43) palette, Inter headings, tagline "Your next shift starts here". | Shipped | [PR 6](https://github.com/pradsheth/jobmarketplace/pull/6) |

## Rollout plan

NextHour rolls out in three stages: a pilot with 10 employers, then 20, then wider. Each stage starts only when the one before meets its exit gate. The items marked proposed below are suggestions for review, not decided requirements; once agreed they move into the requirements tables with R numbers.

### Stage 1: Pilot with 10 employers

Pitch 10 restaurants and cafes in one area, so workers searching there see enough openings.

The product needs:

- Role-separated apps (R19 to R21, shipped) live in production.
- The 7-day confirmation rule (R13), with a reminder before a listing is hidden (proposed).
- A production deployment: hosting with HTTPS, a Google OAuth client, a Brave Search API key, and the find_job_postings MCP tool released.
- Workers can apply to an employer-posted listing on NextHour, and the employer sees the applicant on their dashboard (proposed). Today applications are drafts kept in the worker's browser, so employers see nothing.
- An employer can sign up and post a first listing in under 10 minutes (proposed onboarding target).
- Basic usage counts for us: listings posted and confirmed, worker searches, applications, hires (proposed).

Exit gate (proposed): at least 8 of the 10 employers keep listings confirmed every week for 4 weeks, and at least one hire comes through NextHour.

### Stage 2: Scale to 20 employers

The product needs (all proposed):

- A database in place of the JSON files, which support only one server process.
- Email notifications: confirmation reminders and new applicants for employers, application updates for workers.
- An employer dashboard summary: views, applicants and hires per listing.
- A way for employers and workers to send feedback or get help.

Exit gate (proposed): 20 active employers, with the Stage 1 confirmation rate held.

### Stage 3: Beyond 20

- Add other business types (R2) and more areas.
- Self-serve employer onboarding with no pitch needed (proposed).
- Decide pricing for employers (open question).

## Open questions

- [ ] Is [mcp-servers PR 1](https://github.com/pradsheth/mcp-servers/pull/1) (find_job_postings) merged and released? Live search depends on it.
- [ ] Who provides the Brave Search API key and the Google OAuth client for production?
- [ ] Should the 7-day confirmation rule send employers a reminder before a listing is hidden?
- [ ] When do we move from JSON files to a database? The current store supports one server process.
- [ ] No trademark check has been done on the NextHour name.

## Change log

| Date | Change |
| --- | --- |
| 2026-12-14 | Added the worker universal profile (R23 to R29): structured profile, progress meter and flexible travel. |
| 2026-12-11 | PR 9 merged: R19 to R21 (separate Worker and Employer apps, server-side role guards) moved from In review to Shipped. |
| 2026-12-11 | Added the rollout goal and plan: 10 employers, then 20, then more. |
| 2026-12-11 | First version: description, goals and 22 requirements from PRs 1 to 9 and the user's decisions. |
