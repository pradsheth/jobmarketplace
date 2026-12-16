// Employer job listings in a JSON file (DATA_DIR/listings.json). No dependencies.
// Writes are serialized and atomic, like the account store. Fine for a single server
// process; swap this module for a database before running several.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { suggestMinAge } from '../../shared/age-rules.js';

export class ListingStore {
  constructor(dataDir, { now = () => new Date() } = {}) {
    this.file = join(dataDir, 'listings.json');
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
      this.data = { listings: [] };
    }
    // Listings posted before minimum ages existed get the usual age for their role, so they are safe from day one.
    for (const listing of this.data.listings) if (listing.hiring && listing.hiring.minAge === undefined) listing.hiring.minAge = suggestMinAge(listing.title);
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
    return (await this.#load()).listings.filter(predicate);
  }

  create(employerId, fields) {
    return this.#write(data => {
      const now = this.now().toISOString();
      const listing = { id: randomUUID(), employerId, ...fields, closed: false, postedAt: now, updatedAt: now };
      data.listings.push(listing);
      return listing;
    });
  }

  /** Change a listing the employer owns. Returns null if it doesn't exist or isn't theirs. */
  update(id, employerId, change) {
    return this.#write(data => {
      const listing = data.listings.find(item => item.id === id && item.employerId === employerId);
      if (!listing) return null;
      Object.assign(listing, change, { updatedAt: this.now().toISOString() });
      return listing;
    });
  }

  remove(id, employerId) {
    return this.#write(data => {
      const index = data.listings.findIndex(item => item.id === id && item.employerId === employerId);
      if (index < 0) return false;
      data.listings.splice(index, 1);
      return true;
    });
  }
}
