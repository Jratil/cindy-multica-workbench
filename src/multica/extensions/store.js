// What the owner approved of extensions, in a file of its own next to the connections: the whole text of each approved file, the
// connections it is on for, its settings, the values typed for single issues, and the digests of files put off. Never an
// answer of a command. A text is judged again whenever it is used, so one that this version refuses stays until one knows it.
import { multicaData } from '../service/store.js';
import { EXT_FILE_LIMIT, extensionText } from './format.js';

const FILE = 'multica-extensions.json';
// Twelve texts and all typed values of the largest size stay below it, escaped for JSON.
const LIMIT = 5_000_000;
// Of the typed values and the files put off, the oldest make room for a new one.
export const EXT_LIMITS = Object.freeze({ items: 12, kept: 2000, declined: 100 });

const { record, directory, fingerprint, uuid } = multicaData;
const matches = (v, re) => typeof v === 'string' && re.test(v);
const ref = v => matches(v, /^[a-f0-9]{32}$/);
const line = v => typeof v === 'string' && !!v && extensionText(v) === v;

function check(ok) {
  if (!ok) throw Object.assign(new Error('STORE_FAILED'), { code: 'STORE_FAILED' });
}

function itemOf(x) {
  check(record(x) && matches(x.key, /^[a-z][a-z0-9-]{0,39}$/) && typeof x.text === 'string' && x.text.length <= EXT_FILE_LIMIT &&
    fingerprint(x.digest) && directory(x.path) && Array.isArray(x.on) && x.on.every(ref) && record(x.settings) &&
    Number.isSafeInteger(x.added) && x.added >= 0);
  const settings = Object.entries(x.settings);
  check(settings.length <= 8 && settings.every(([id, text]) => matches(id, /^[a-z][a-zA-Z0-9]{0,23}$/) && line(text)));
  const { key, text, digest, path, added } = x;
  return { key, text, digest, path, on: [...new Set(x.on)], settings: Object.fromEntries(settings), added };
}

function keptOf(x) {
  check(record(x) && ref(x.connectionId) && uuid(x.issueId) && matches(x.name, /^[a-z][a-z0-9-]{0,39}\/[a-z][a-zA-Z0-9]{0,23}$/) &&
    line(x.value) && Number.isSafeInteger(x.at) && x.at >= 0);
  const { connectionId, issueId, name, value, at } = x;
  return { connectionId, issueId, name, value, at };
}

// Rebuilt from known fields on both boundaries.
function normalized(data) {
  check(record(data) && data.version === 1 && [data.items, data.kept, data.declined].every(Array.isArray) &&
    data.items.length <= EXT_LIMITS.items && data.declined.every(fingerprint));
  const items = data.items.map(itemOf);
  check(new Set(items.map(x => x.key)).size === items.length);
  return { version: 1, items, kept: data.kept.slice(-EXT_LIMITS.kept).map(keptOf), declined: data.declined.slice(-EXT_LIMITS.declined) };
}

// Only a missing file is an empty store.
async function read(host) {
  try {
    const reply = await host.fs({ op: 'read', root: 'data', path: FILE });
    if (reply?.ok === false && reply.errorCode === 'NOT_FOUND') return { version: 1, items: [], kept: [], declined: [] };
    check(reply?.ok === true && typeof reply.content === 'string' && reply.content.length <= LIMIT);
    return normalized(JSON.parse(reply.content));
  } catch (_) {
    check(false);
  }
}

async function write(host, data) {
  try {
    const next = normalized(data);
    const content = JSON.stringify(next);
    check(content.length <= LIMIT);
    const reply = await host.fs({ op: 'write', root: 'data', path: FILE, content });
    check(reply?.ok === true);
    return next;
  } catch (_) {
    check(false);
  }
}

export class ExtensionStore {
  constructor(host) {
    this.host = host;
    this.writes = Promise.resolve();
  }

  /** Reads the file once; `data` is what it holds. A failed read is tried again with the next request. */
  async load() {
    if (this.data) return;
    this.loading ||= read(this.host).then(data => { this.data ||= data; }).finally(() => { this.loading = null; });
    await this.loading;
  }

  /**
   * One change after the other, each one made to what the file holds by then: `change(data)` returns the
   * new data or throws. `before()` may still call it off. A file that cannot be read is never overwritten.
   */
  update(change, before) {
    const result = this.writes.then(async () => {
      const data = await read(this.host);
      before?.();
      this.data = await write(this.host, change(data));
    });
    this.writes = result.catch(() => {});
    return result;
  }
}
