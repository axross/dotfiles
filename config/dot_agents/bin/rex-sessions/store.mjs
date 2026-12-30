// private state: one JSON file per launch, changed under a lock and replaced atomically.
import { createHash, randomBytes } from 'node:crypto';
import { chmod, link, lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { INBOX, LAUNCH_ID, MOVES, PRESENCE } from './contract.mjs';
import { Refusal, reportFailure } from './errors.mjs';
import { isAlive, processStartedAt } from './platform.mjs';

// the folder of the state directory that holds the message texts.
export const MESSAGES = 'messages';
const RECORD_BYTES = 1024 * 1024;
const LOCK_WAIT_MS = 15_000;
const LOCK_RETRY_MS = 25;
const RENAME_ATTEMPTS = 20;

export const digest = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const partyDigest = ({ host, conversation }) => digest(host, conversation);
const isDigest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
export const newLaunchId = () => `launch-${randomBytes(8).toString('hex')}`;
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export const namesIn = async folder => {
  try { return await readdir(folder); }
  catch (error) {
    if (error.code !== 'ENOENT') reportFailure('a state folder cannot be listed');
    return [];
  }
};

export async function atomicWrite(file, value) {
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    for (let attempt = 1; ; attempt++) {
      try { await rename(temporary, file); break; }
      catch (error) {
        // Windows refuses to replace a file that another process has open.
        if (!['EPERM', 'EACCES'].includes(error.code) || attempt === RENAME_ATTEMPTS) throw error;
        await sleep(LOCK_RETRY_MS);
      }
    }
  } finally { await rm(temporary, { force: true }); }
}

export async function readOptional(file) {
  try { return await readFile(file, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function createStore({ root, platform = process.platform, env = process.env }) {
  const records = join(root, 'records');
  const locks = join(root, 'locks');
  const emptyHooks = join(root, 'empty-hooks');
  // what is left of a released launch: its id and digests of who it was for, so that its request key is not
  // taken for a new one.
  const released = join(root, 'released');
  const messaging = [MESSAGES, PRESENCE, INBOX, MOVES].map(name => join(root, name));
  let ownStartedAt;

  async function init() {
    for (const directory of [root, records, locks, released, emptyHooks, ...messaging]) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const info = await lstat(directory);
      if (!info.isDirectory()) throw new Refusal('the state directory is not a plain directory');
      if (platform !== 'win32') await chmod(directory, 0o700);
    }
    if ((await readdir(emptyHooks)).length) throw new Refusal('the empty hooks directory holds a file');
  }

  const recordPath = id => {
    if (!LAUNCH_ID.test(id)) throw new Refusal('the launch id has an unexpected form');
    return join(records, `${id}.json`);
  };

  const unreadableRecord = id => new Refusal(`the record ${recordPath(id)} is unreadable; it is left in place`);

  async function read(id) {
    let record;
    try {
      const content = await readOptional(recordPath(id));
      if (content === null) return null;
      if (Buffer.byteLength(content) <= RECORD_BYTES) record = JSON.parse(content);
    } catch (error) {
      if (error instanceof Refusal) throw error;
    }
    if (record?.version !== 1 || record.launch_id !== id || !record.parent) throw unreadableRecord(id);
    return record;
  }

  const write = record => atomicWrite(recordPath(record.launch_id), record);

  // one unreadable record does not hide the others. its file is named, and never touched.
  async function scan() {
    const result = { records: [], unreadable: [] };
    for (const name of await readdir(records)) {
      const id = name.replace(/\.json$/, '');
      if (!name.endsWith('.json') || !LAUNCH_ID.test(id)) continue;
      try {
        const record = await read(id);
        if (record) result.records.push(record);
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        result.unreadable.push(recordPath(id));
        reportFailure('a launch record is unreadable');
      }
    }
    result.records.sort((a, b) => a.created_at - b.created_at);
    return result;
  }

  const list = async () => (await scan()).records;

  async function isHeld(content) {
    let owner;
    try { owner = JSON.parse(content); }
    catch {
      reportFailure('a lock file is unreadable');
      return false;
    }
    if (owner.released || !Number.isSafeInteger(owner.pid) || !isAlive(owner.pid)) return false;
    const startedAt = await processStartedAt(owner.pid, platform, env);
    // an unreadable start time cannot prove that the process id was reused.
    return !owner.started || !startedAt || startedAt === owner.started;
  }

  // a lock is the highest numbered file of its folder. numbers are never reused while the highest is kept,
  // and creating the next one by hard link lets exactly one contender win.
  const folderOf = name => join(locks, digest(name).slice(0, 32));
  const numbersIn = async folder => (await readdir(folder)).filter(entry => /^\d+$/.test(entry)).map(Number);

  async function holderOf(folder) {
    for (;;) {
      const highest = Math.max(0, ...await numbersIn(folder));
      if (!highest) return { highest, isTaken: false };
      const content = await readOptional(join(folder, String(highest)));
      if (content !== null) return { highest, isTaken: await isHeld(content) };
    }
  }

  async function contend(name) {
    const folder = folderOf(name);
    await mkdir(folder, { recursive: true, mode: 0o700 });
    ownStartedAt ??= await processStartedAt(process.pid, platform, env);
    for (;;) {
      const { highest, isTaken } = await holderOf(folder);
      if (isTaken) return null;
      const mine = highest + 1;
      const file = join(folder, String(mine));
      const temporary = join(folder, `${randomBytes(6).toString('hex')}.tmp`);
      await writeFile(temporary, JSON.stringify({ pid: process.pid, started: ownStartedAt }), { mode: 0o600, flag: 'wx' });
      try { await link(temporary, file); }
      catch (error) {
        if (error.code === 'EEXIST') continue;
        throw error;
      } finally { await rm(temporary, { force: true }); }
      // a slow contender can recreate a number that a later holder has already removed.
      const current = await numbersIn(folder);
      if (current.some(number => number > mine)) {
        await rm(file, { force: true });
        continue;
      }
      await Promise.all(current.filter(number => number < mine).map(number => rm(join(folder, String(number)), { force: true })));
      return () => atomicWrite(file, { released: true });
    }
  }

  async function tryLock(name) {
    try { return await contend(name); }
    catch (error) {
      // the folder was retired meanwhile, so the next try makes it again.
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  // removes what a lock guards, and with it the lock's folder. only for a subject that is gone for good once
  // `remove` ran and that no name is given to again: a contender that comes late, or that the numbering starting
  // over lets in beside another, then finds nothing to change. every other lock is kept.
  async function retire(name, remove) {
    const release = await tryLock(name);
    if (!release) return;
    try { await remove(); }
    catch (error) {
      await release();
      throw error;
    }
    await rm(folderOf(name), { recursive: true, force: true, maxRetries: 3 });
  }

  async function isLocked(name) {
    try { return (await holderOf(folderOf(name))).isTaken; }
    catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }

  async function withLock(name, action) {
    const expiredAt = Date.now() + LOCK_WAIT_MS;
    let release;
    while (!(release = await tryLock(name))) {
      if (Date.now() > expiredAt) throw new Refusal('another call holds the lock; try again');
      await sleep(LOCK_RETRY_MS);
    }
    try { return await action(); }
    finally { await release(); }
  }

  // reads, changes and writes one record under its lock. `change` returns false to write nothing.
  const update = (id, change) => withLock(`record:${id}`, async () => {
    const record = await read(id);
    if (!record) throw new Refusal(`no record of ${id}`);
    const result = await change(record);
    if (result !== false) await write(record);
    return record;
  });

  const keyDigest = (party, key) => digest(party.host, party.conversation, key);
  const releasedPath = name => join(released, `${name}.json`);
  const moveMarker = party => releasedPath(`move-${partyDigest(party)}`);

  // removes a launch of which nothing is left, and keeps what a repeated request key is told by.
  async function forget(record) {
    const entry = {
      launch_id: record.launch_id, parties: [record.parent, record.child].filter(Boolean).map(partyDigest),
    };
    // finish all lookups before removing the original. a retry can repeat any interrupted write.
    await atomicWrite(releasedPath(keyDigest(record.parent, record.request_key)), entry);
    await atomicWrite(releasedPath(record.launch_id), entry);
    if (record.child) await atomicWrite(releasedPath(`session-${entry.parties[1]}`), entry);
    for (const party of [record.parent, record.child]) {
      if (party?.host === 'claude') await atomicWrite(moveMarker(party), {});
    }
    await withLock(`record:${record.launch_id}`, () => rm(recordPath(record.launch_id), { force: true }));
    await retire(`record:${record.launch_id}`, async () => {});
  }

  async function readReleased(name, parent) {
    const content = await readOptional(releasedPath(name));
    if (content === null) return null;
    const unreadable = new Refusal('a released launch record is unreadable');
    let entry;
    try { entry = JSON.parse(content); }
    catch { throw unreadable; }
    if (typeof entry?.launch_id !== 'string' || !LAUNCH_ID.test(entry.launch_id) ||
        !Array.isArray(entry.parties) || ![1, 2].includes(entry.parties.length) || !entry.parties.every(isDigest) ||
        (parent && entry.parties[0] !== partyDigest(parent))) {
      throw unreadable;
    }
    return entry;
  }

  async function releasedKey({ host, conversations }, key) {
    for (const conversation of conversations) {
      const parent = { host, conversation };
      const entry = await readReleased(keyDigest(parent, key), parent);
      if (entry) return entry.launch_id;
    }
    return null;
  }

  async function isReleasedLaunch(id, { host, conversations }) {
    if (!LAUNCH_ID.test(id)) return false;
    const entry = await readReleased(id);
    return entry?.launch_id === id && conversations.some(conversation => entry.parties.includes(partyDigest({ host, conversation })));
  }

  async function releasedSession({ host, conversations }) {
    for (const conversation of conversations) {
      const party = partyDigest({ host, conversation });
      const entry = await readReleased(`session-${party}`);
      if (entry?.parties[1] === party) return entry.launch_id;
    }
    return null;
  }

  async function hasReleasedMove(conversation) {
    try {
      await lstat(moveMarker({ host: 'claude', conversation }));
      return true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return false;
    }
  }

  return { root, emptyHooks, init, read, write, scan, list, update, tryLock, isLocked, withLock, retire,
    forget, releasedKey, isReleasedLaunch, releasedSession, hasReleasedMove };
}
