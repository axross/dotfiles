// message texts, kept apart from the launch records: one file each, changed under one lock per message.
import { randomBytes } from 'node:crypto';
import { readFile, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { INBOX, LAUNCH_ID, MESSAGE_ID, PRESENCE } from './contract.mjs';
import { Refusal, reportFailure } from './errors.mjs';
import { pruneMoves } from './presence.mjs';
import { MESSAGES, atomicWrite, digest, namesIn } from './store.mjs';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const TEXT_TTL_MS = 7 * DAY_MS;
// what is left of a message without its text: who it was for, so that the answer can say what became of it.
const TOMBSTONE_MS = 30 * DAY_MS;
const PRESENCE_KEPT_MS = DAY_MS;
const HOUR_MS = 60 * 60 * 1000;
export const HOURLY_LIMIT = 20;

export const newMessageId = () => `msg-${randomBytes(8).toString('hex')}`;
export const isExpired = createdAt => Date.now() - createdAt >= TEXT_TTL_MS;
const party = ({ host, conversation }) => `${host}:${conversation}`;
export const pairOf = (a, b) => digest(...[party(a), party(b)].sort()).slice(0, 32);

const withoutText = (message, gone) => {
  const { text, ...rest } = message;
  return { ...rest, gone };
};

const isOlderThan = async (file, ageMs) => {
  try { return Date.now() - (await stat(file)).mtimeMs >= ageMs; }
  catch { return false; }
};

export function createMessages({ store }) {
  const folder = join(store.root, MESSAGES);
  const fileOf = id => join(folder, `${id}.json`);

  async function stored(id, { isStrict = false, file = fileOf(id) } = {}) {
    if (!MESSAGE_ID.test(id)) return null;
    try {
      const message = JSON.parse(await readFile(file, 'utf8'));
      if (message?.version === 1 && message.message_id === id && message.from && message.to &&
          (!isStrict || message.launch_id === undefined || LAUNCH_ID.test(message.launch_id))) return message;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
    }
    if (isStrict) throw new Refusal('a message file is unreadable, so the launch cannot be released');
    reportFailure('a message file is unreadable');
    return null;
  }

  // a text past its age reads as expired, whether or not it was removed yet.
  async function read(id) {
    const message = await stored(id);
    return message && !message.gone && isExpired(message.created_at) ? withoutText(message, 'expired') : message;
  }

  const write = message => atomicWrite(fileOf(message.message_id), message);

  async function list() {
    const ids = (await namesIn(folder)).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5));
    return (await Promise.all(ids.map(read))).filter(Boolean);
  }

  // reading and withdrawing take this lock, so exactly one of them wins. an id with no message gets no lock: there
  // is nothing that it could guard.
  const locked = async (id, action) => await stored(id) ? store.withLock(`message:${id}`, async () => action(await read(id))) : action(null);

  // takes the text back unless it was read. true when the recipient can never read it.
  const withdraw = id => locked(id, async message => {
    if (!message) throw new Refusal('the message could not be checked before withdrawal');
    if (message.read_at) return false;
    if (!message.gone) await write(withoutText(message, 'withdrawn'));
    return true;
  });

  const recentSends = async pair => (await list())
    .filter(message => pairOf(message.from, message.to) === pair)
    .flatMap(message => message.sends)
    .filter(sentAt => Date.now() - sentAt < HOUR_MS).length;

  async function sweep() {
    for (const name of await namesIn(folder)) {
      const id = name.replace(/\.json$/, '');
      const file = join(folder, name);
      if (!MESSAGE_ID.test(id)) {
        if (await isOlderThan(file, TEXT_TTL_MS)) await rm(file, { force: true });
        continue;
      }
      const message = await stored(id);
      // ids are random and never given again, so the lock of a removed message goes with it.
      const remove = () => store.retire(`message:${id}`, () => rm(file, { force: true }));
      if (!message) {
        if (await isOlderThan(file, TEXT_TTL_MS)) await remove();
      } else if (Date.now() - message.created_at >= TOMBSTONE_MS) await remove();
      else if (message.text !== undefined && isExpired(message.created_at)) {
        await locked(id, current => current && write(current));
      }
    }
    for (const conversation of await namesIn(join(store.root, INBOX))) {
      const inbox = join(store.root, INBOX, conversation);
      for (const name of await namesIn(inbox)) {
        if (await isOlderThan(join(inbox, name), TEXT_TTL_MS)) await rm(join(inbox, name), { force: true });
      }
    }
    for (const name of await namesIn(join(store.root, PRESENCE))) {
      const file = join(store.root, PRESENCE, name);
      if (await isOlderThan(file, PRESENCE_KEPT_MS)) await rm(file, { force: true });
    }
    // a report's summary is text too. the outcome stays.
    const { records, unreadable } = await store.scan();
    for (const record of records) {
      if (record.summary === undefined || !isExpired(record.reported_at)) continue;
      await store.update(record.launch_id, current => {
        delete current.summary;
        current.summary_expired = true;
      });
    }
    // what an unreadable record names is unknown, so every move stays then.
    if (unreadable.length) return;
    const parties = [...records.flatMap(record => [record.parent, record.child]), ...(await list()).flatMap(message => [message.from, message.to])];
    await pruneMoves(store.root, parties.filter(Boolean).map(party => party.conversation), store.hasReleasedMove, TEXT_TTL_MS);
  }

  // unlike the periodic sweep, release must wait for readers before discarding a launch's texts.
  async function removeLaunch(launchId) {
    const names = await readdir(folder).catch(() => { throw new Refusal('the message folder cannot be listed'); });
    for (const name of names) {
      // a writer can die after writing the text and before renaming its temporary file.
      const match = /^(.+?)\.json(?:\.[^.]+\.tmp)?$/.exec(name);
      if (!match) continue;
      const id = match[1];
      if (!MESSAGE_ID.test(id)) throw new Refusal('a message file has an unexpected name');
      const file = join(folder, name);
      const isRemoved = await store.withLock(`message:${id}`, async () => {
        if ((await stored(id, { isStrict: true, file }))?.launch_id !== launchId) return false;
        await rm(file, { force: true });
        return true;
      });
      if (isRemoved && name.endsWith('.json')) await store.retire(`message:${id}`, async () => {});
    }
  }

  return { read, write, list, locked, withdraw, recentSends, removeLaunch, sweep };
}
