// Seeds local demo accounts, listings and applications so you can log in as each role.
//
//   npm run seed                 writes into ./data (or DATA_DIR)
//   DATA_DIR=/tmp/demo npm run seed
//
// Stop `npm start` first and start it again afterwards: the server keeps the data files in memory.
// Running it again resets the test accounts (anything with an @example.test email) and leaves other accounts alone.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuthStore } from '../../src/server/auth/store.js';
import { hashPassword } from '../../src/server/auth/passwords.js';
import { validateProfile } from '../../src/server/auth/validate.js';
import { ListingStore } from '../../src/server/listings/store.js';
import { validateListing } from '../../src/server/listings/index.js';
import { ApplicationStore } from '../../src/server/applications/store.js';
import { validateJobProfile, score } from '../../src/shared/job-profile.js';
import { TEST_DOMAIN, TEST_PASSWORD, buildDemo } from './demo-data.js';

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
async function writeJson(file, data) {
  const temp = `${file}.seed.tmp`;
  await writeFile(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await rename(temp, file);
}

/** Removes earlier test accounts and everything that belongs to them. */
async function reset(dataDir) {
  const authFile = join(dataDir, 'auth.json'), listingFile = join(dataDir, 'listings.json'), appFile = join(dataDir, 'applications.json');
  const auth = await readJson(authFile, null);
  if (!auth) return;
  const ids = new Set(auth.users.filter(user => user.email?.endsWith(TEST_DOMAIN)).map(user => user.id));
  if (!ids.size) return;
  auth.users = auth.users.filter(user => !ids.has(user.id));
  auth.sessions = auth.sessions.filter(session => !ids.has(session.userId));
  await writeJson(authFile, auth);
  const listings = await readJson(listingFile, { listings: [] });
  const gone = new Set(listings.listings.filter(item => ids.has(item.employerId)).map(item => item.id));
  listings.listings = listings.listings.filter(item => !gone.has(item.id));
  await writeJson(listingFile, listings);
  const apps = await readJson(appFile, { applications: [] });
  apps.applications = apps.applications.filter(item => !ids.has(item.workerId) && !ids.has(item.employerId) && !gone.has(item.listingId));
  await writeJson(appFile, apps);
}

export async function seedDemo({ dataDir, now = new Date() }) {
  await reset(dataDir);
  const demo = buildDemo(now);
  let clock = now;
  const auth = new AuthStore(dataDir);
  const listings = new ListingStore(dataDir, { now: () => clock });
  const applications = new ApplicationStore(dataDir, { now: () => clock });
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const users = {}, listingIds = {};
  const summary = { employers: [], workers: [], listings: 0, applications: 0 };

  for (const employer of demo.employers) {
    const { profile, error } = validateProfile('employer', employer.profile);
    if (error) throw new Error(`${employer.key}: ${error}`);
    const user = await auth.createUser({ username: employer.username, email: employer.email, passwordHash, role: 'employer', profile });
    users[employer.key] = user;
    let n = 0;
    for (const item of employer.listings) {
      const { fields, error: problem } = validateListing({ title: item.title, location: item.place.text, details: item.pay, contact: employer.email, openings: item.openings, hiring: item.hiring, slots: item.slots || [] });
      if (problem) throw new Error(`${item.key}: ${problem}`);
      clock = new Date(now.getTime() - (20 - n * 2) * 3600000); // staggered so the list has an order
      const created = await listings.create(user.id, { ...fields, status: item.status, closed: item.status === 'closed', employer: profile.businessName, geo: { lat: item.place.lat, lon: item.place.lon } });
      listingIds[item.key] = { id: created.id, employerKey: employer.key };
      n++; summary.listings++;
    }
    summary.employers.push({ username: employer.username, email: employer.email, business: profile.businessName, listings: employer.listings.length });
  }

  for (const worker of demo.workers) {
    const { profile, error } = validateProfile('worker', worker.profile);
    if (error) throw new Error(`${worker.key}: ${error}`);
    const { jobProfile, error: problem } = validateJobProfile(worker.jobProfile);
    if (problem) throw new Error(`${worker.key}: ${problem}`);
    const user = await auth.createUser({ username: worker.username, email: worker.email, passwordHash, role: 'worker', profile });
    await auth.updateJobProfile(user.id, jobProfile);
    users[worker.key] = user;
    summary.workers.push({ username: worker.username, email: worker.email, name: profile.fullName, label: worker.label, score: score(jobProfile, profile), place: worker.place });
  }

  for (const item of demo.applications) {
    const target = listingIds[item.listing], worker = demo.workers.find(entry => entry.key === item.worker);
    clock = new Date(now.getTime() - item.ago * 3600000);
    const created = await applications.create({ listingId: target.id, employerId: users[target.employerKey].id, workerId: users[item.worker].id, stage: item.stage, answers: item.answers || {}, geo: { lat: worker.place.lat, lon: worker.place.lon } });
    clock = now;
    await applications.update(created.id, application => {
      application.messages = item.messages || [];
      application.interview = item.interview || null;
      const total = application.messages.length;
      application.seen = { employer: item.unread === 'employer' ? total - 1 : total, worker: item.unread === 'worker' ? total - 1 : total };
    });
    summary.applications++;
  }
  return summary;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dataDir = process.env.DATA_DIR || fileURLToPath(new URL('../../data', import.meta.url));
  const summary = await seedDemo({ dataDir });
  console.log(`Seeded ${summary.employers.length} employers, ${summary.workers.length} job seekers, ${summary.listings} listings and ${summary.applications} applications into ${dataDir}.`);
  console.log(`Password for every test account: ${TEST_PASSWORD}`);
  for (const e of summary.employers) console.log(`  employer    ${e.username.padEnd(18)} ${e.email}   ${e.business}`);
  for (const w of summary.workers) console.log(`  job seeker  ${w.username.padEnd(18)} ${w.email}   ${w.label}`);
  console.log('Restart `npm start` to load the new data, then sign in at http://localhost:3000/login');
}
