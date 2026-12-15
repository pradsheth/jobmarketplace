# Test accounts

`npm run seed` fills the local app with made-up accounts, listings and applications so you can sign in as each role and see the two separate dashboards. Everything is stored in the local JSON files under `data/` (git-ignored); nothing is deployed and nothing is real. Emails use the reserved `@example.test` domain, which cannot receive mail.

```
npm run seed        # stop npm start first
npm start           # then open http://localhost:3000/login
```

Running the seed again resets only the test accounts (any email ending `@example.test`) and leaves other accounts alone. Set `DATA_DIR` to seed somewhere else. The data is set in the San Jose, CA area, centered on ZIP **95125** (Willow Glen). Search for jobs from `95125` or San Jose, CA. Interview times are set a few days ahead of the day you run the seed.

**Password for every account: `password123`.** Sign in with the username or the email.

## Employers (open `/employer` after sign-in)

Each has 10 listings: live and closed (one closed by hiring the last opening), plus a draft on Metro.

| Username | Email | Business | What to look for |
| --- | --- | --- | --- |
| `test-diner` | diner@example.test | Brightside Diner Group (San Jose) | Crew, barista, cashier, driver, line cook and host listings across shifts and pay. 6 live, 4 closed. "Morning barista (filled)" closed itself when Maya was hired. Crew member and Cashier have applicants waiting; Closing host has a booked interview. |
| `test-metro` | metro@example.test | Metro Fulfillment & Retail (Sunnyvale) | Warehouse, stock, driver, cafe and seasonal listings. Experienced-only and fresher-welcome mixes, and some that take high school students and some that do not. "Night picker (filled)" closed on hire, "Returns desk" is a draft, "Forklift operator" is closed. |

## Job seekers (open `/worker` after sign-in)

| Username | Email | Who | What to look for |
| --- | --- | --- | --- |
| `test-grad` | grad@example.test | Maya, college grad, lives in 95125, 1 year or less experience | Hired (barista), an interview booked for Closing host with an unread message, applied and interested jobs. |
| `test-highschool` | highschool@example.test | Jordan, high school, age 16-17, first job, lives in Berryessa | Minor-hours reminder on listings that welcome under-18s. Applied, invited (unread message), declined, and an interested listing that does not accept high school students. |
| `test-experienced` | experienced@example.test | Sam, 3+ years, forklift and driver license, lives in Santa Clara | Interview booked for the delivery job, hired as night picker, high ranking on experienced-only roles. |
| `test-fresher` | fresher@example.test | Priya, first job, profile about half done, lives in East San Jose | Low readiness score and the prompts to finish the profile; interested in roles that want experience, so "does not fit" shows on the employer side. |
| `test-traveler` | traveler@example.test | Luis, Gilroy, "open to going farther" up to 60 miles | Stretch-job tags on South Bay and Peninsula jobs (Santa Clara, Sunnyvale, Palo Alto, San Jose) that are past his 10 mile everyday distance, an invitation (unread), applications. |

**Matching candidates:** sign in as `test-diner` and open the live **Crew member** listing, then **Matches**. Maya, Sam and Luis fit it and have not applied, so each shows an Invite to apply button. **Delivery driver** shows Luis as a will-travel match about 28 miles away. The dashboard lists the best matches too.

Both dashboards show the same applications from each side: sign in as `test-grad`, then as `test-diner`, to follow one application through the pipeline.

**First sign-in onboarding:** create a new job seeker at `/signup` to see the welcome and the Get started card. `test-fresher` (profile about half done) shows them too; `test-grad`, `test-experienced` and the other complete profiles skip both. Clear the `nexthour.onboarding.*` localStorage keys to see them again.
