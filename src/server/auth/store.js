// Account and session storage in a JSON file (DATA_DIR/auth.json). No dependencies.
// Writes are serialized and atomic (write to a temp file, then rename). Fine for a
// single server process; swap this module for a database before running several.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';

const SESSION_DAYS = 14;
const tokenHash = token => createHash('sha256').update(token).digest('hex');

export class AuthStore {
  constructor(dataDir) {
    this.file = join(dataDir, 'auth.json');
    this.dataDir = dataDir;
    this.data = null;
    this.queue = Promise.resolve();
  }

  async #load() {
    if (this.data) return this.data;
    try {
      this.data = JSON.parse(await readFile(this.file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      this.data = { users: [], sessions: [] };
    }
    return this.data;
  }

  // Run a change against the data and save it, one change at a time.
  #write(change) {
    const run = this.queue.then(async () => {
      const data = await this.#load();
      const result = await change(data);
      await mkdir(this.dataDir, { recursive: true, mode: 0o700 });
      const temp = `${this.file}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
      await rename(temp, this.file);
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async findUser(predicate) {
    await this.queue;
    return (await this.#load()).users.find(predicate) || null;
  }

  findById(id) { return this.findUser(user => user.id === id); }
  async listUsers(predicate = () => true) {
    await this.queue;
    return (await this.#load()).users.filter(predicate);
  }
  findByLogin(login) { return this.findUser(user => user.username === login || user.email === login); }
  findByGoogleSub(sub) { return this.findUser(user => user.googleSub === sub); }
  findByEmail(email) { return this.findUser(user => user.email === email); }

  createUser({ username = null, email, passwordHash = null, googleSub = null, role, profile }) {
    return this.#write(data => {
      if (username && data.users.some(user => user.username === username)) throw new StoreConflict('That username is taken.');
      if (data.users.some(user => user.email === email)) throw new StoreConflict('An account with that email already exists. Sign in instead.');
      if (googleSub && data.users.some(user => user.googleSub === googleSub)) throw new StoreConflict('That Google account already has an account. Sign in instead.');
      const now = new Date().toISOString();
      const user = { id: randomUUID(), username, email, passwordHash, googleSub, role, profile, createdAt: now, updatedAt: now };
      data.users.push(user);
      return user;
    });
  }

  updateProfile(id, profile) {
    return this.#write(data => {
      const user = data.users.find(item => item.id === id);
      if (!user) return null;
      user.profile = profile;
      user.updatedAt = new Date().toISOString();
      return user;
    });
  }

  updateJobProfile(id, jobProfile) {
    return this.#write(data => {
      const user = data.users.find(item => item.id === id);
      if (!user) return null;
      user.jobProfile = jobProfile;
      user.updatedAt = new Date().toISOString();
      return user;
    });
  }

  updateStory(id, story) {
    return this.#write(data => {
      const user = data.users.find(item => item.id === id);
      if (!user) return null;
      user.story = story;
      user.updatedAt = new Date().toISOString();
      return user;
    });
  }

  // Sessions: the browser holds a random token; only its SHA-256 hash is stored.
  createSession(userId) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
    return this.#write(data => {
      data.sessions = data.sessions.filter(session => session.expiresAt > Date.now());
      data.sessions.push({ hash: tokenHash(token), userId, expiresAt });
      return { token, expiresAt };
    });
  }

  async userForSession(token) {
    if (!token) return null;
    await this.queue;
    const data = await this.#load();
    const session = data.sessions.find(item => item.hash === tokenHash(token));
    if (!session || session.expiresAt <= Date.now()) return null;
    return data.users.find(user => user.id === session.userId) || null;
  }

  deleteSession(token) {
    if (!token) return Promise.resolve();
    return this.#write(data => { data.sessions = data.sessions.filter(item => item.hash !== tokenHash(token)); });
  }
}

export class StoreConflict extends Error {}
