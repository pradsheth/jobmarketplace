import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedDemo } from '../index.js';
import { TEST_PASSWORD } from '../demo-data.js';
import { verifyPassword } from '../../../src/server/auth/passwords.js';

const read = async (dir, name) => JSON.parse(await readFile(join(dir, name), 'utf8'));

test('seeds two employers with 10 listings each and five job seekers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'seed-'));
  const summary = await seedDemo({ dataDir: dir });
  const { users } = await read(dir, 'auth.json');
  const { listings } = await read(dir, 'listings.json');
  const { applications } = await read(dir, 'applications.json');
  assert.equal(users.filter(u => u.role === 'employer').length, 2);
  assert.equal(users.filter(u => u.role === 'worker').length, 5);
  for (const employer of users.filter(u => u.role === 'employer')) {
    const mine = listings.filter(l => l.employerId === employer.id);
    assert.equal(mine.length, 10);
    for (const status of ['live', 'paused', 'closed']) assert.ok(mine.some(l => l.status === status), status);
  }
  assert.ok(await verifyPassword(TEST_PASSWORD, users[0].passwordHash));
  assert.equal(summary.applications, applications.length);
  for (const stage of ['interested', 'invited', 'applied', 'interview', 'hired', 'declined']) assert.ok(applications.some(a => a.stage === stage), stage);
  assert.ok(users.some(u => u.jobProfile?.age === '16-17'), 'a minor');
  assert.ok(users.some(u => u.jobProfile?.farOn), 'a worker open to travel');
});

test('every hired application belongs to a closed listing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'seed-'));
  await seedDemo({ dataDir: dir });
  const { listings } = await read(dir, 'listings.json');
  const { applications } = await read(dir, 'applications.json');
  for (const hired of applications.filter(a => a.stage === 'hired')) assert.equal(listings.find(l => l.id === hired.listingId).status, 'closed');
});

test('running it twice resets instead of duplicating', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'seed-'));
  await seedDemo({ dataDir: dir });
  await seedDemo({ dataDir: dir });
  assert.equal((await read(dir, 'auth.json')).users.length, 7);
  assert.equal((await read(dir, 'listings.json')).listings.length, 20);
});
