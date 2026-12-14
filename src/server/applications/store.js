// Worker interest, applications and their conversations in a JSON file (DATA_DIR/applications.json).
// Same approach as the listing store: serialized, atomic writes and no dependencies. Fine for a single
// server process; swap this module for a database before running several.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

export class ApplicationStore {
  constructor(dataDir, { now = () => new Date() } = {}) {
    this.file = join(dataDir, 'applications.json');
    this.dataDir = dataDir;
    this.now = now;
    this.data = null;
    this.queue = Promise.resolve();
  }

  async #load() {
    if (this.data) return this.data;
    try {
      this.data = JSON.parse(await readFile(this.file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      this.data = { applications: [] };
    }
    return this.data;
  }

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

  async list(predicate = () => true) {
    await this.queue;
    return (await this.#load()).applications.filter(predicate);
  }

  async find(id) {
    return (await this.list(item => item.id === id))[0] || null;
  }

  create(fields) {
    return this.#write(data => {
      const at = this.now().toISOString();
      const application = { id: randomUUID(), ...fields, messages: [], interview: null, seen: { employer: 0, worker: 0 }, createdAt: at, updatedAt: at };
      data.applications.push(application);
      return application;
    });
  }

  /** Runs `change(application, all)` on one application and saves. Returns what `change` returns, or null if missing. */
  update(id, change) {
    return this.#write(data => {
      const application = data.applications.find(item => item.id === id);
      if (!application) return null;
      const result = change(application, data.applications);
      application.updatedAt = this.now().toISOString();
      return result === undefined ? application : result;
    });
  }

  /** Deletes one application. Returns whether it existed. */
  remove(id) {
    return this.#write(data => {
      const index = data.applications.findIndex(item => item.id === id);
      if (index < 0) return false;
      data.applications.splice(index, 1);
      return true;
    });
  }

  /** Changes every application a test matches, in one save. Returns how many changed. */
  updateMany(predicate, change) {
    return this.#write(data => {
      const found = data.applications.filter(predicate);
      for (const application of found) { change(application); application.updatedAt = this.now().toISOString(); }
      return found.length;
    });
  }
}
