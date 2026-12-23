// Extensions on the logic page: which files the owner approved, what their commands are filled with, and running them. The
// page names an extension, a card, a button or an offer it was shown, never a command, an argument, an address or a folder.
// Every command is the stored, approved one, filled with values found in the issue on screen or typed by the owner. Programs
// run in the worker, in a sandbox of their own; their answers stay here and the page gets rows of text.
import { extensionArgs, extensionChanges, extensionLeaf, extensionLine, extensionRows, extensionText, extensionValue,
  readExtension } from './format.js';
import { ExtensionStore, EXT_LIMITS } from './store.js';
import { multicaData } from '../service/store.js';
import { windowsPath } from '../shared/folders.js';

const { record, plain, directory, fingerprint } = multicaData;
// How long an answer is given again without a new run, and how long a shown command may still be run.
const TTL = 5 * 60 * 1000;
const ANSWERS = { count: 64, size: 4 * 1024 * 1024 }; // UTF-16 code units across all of them
const RECENT = 8;
const PLANS = 20;
const OFFERS = 120;
// Folders picked in one visit. With those of the approved files the worker takes 16.
const FOLDERS = 16 - EXT_LIMITS.items;
// The worker looks here whether it is asked to or not, so a tool's own installer can leave a file.
const EXTENSIONS_FOLDER = /\/\.multica\/extensions$/;
const BUTTON_MS = 60000;
// Ends of a button's command that leave open whether it did its work.
const UNCLEAR = ['UNKNOWN', 'TIMEOUT', 'SCHEMA_UNKNOWN', 'CANCELLED', 'STALE', 'EXT_LARGE', 'RUN_UNCERTAIN'];
const NOTHING = { programs: [], settings: [], values: [], cards: [], buttons: [] };
// The names each operation needs besides its connection.
const NAMED = {
  extensionAdd: ['offer'], extensionLater: ['offer'], extensionSwitch: ['key'], extensionRemove: ['key'], extensionSettings: ['key'],
  extensionIssue: ['issueId'], extensionKeep: ['issueId', 'key', 'name'], extensionQuery: ['issueId', 'key', 'card'],
  extensionBoard: ['issueId', 'key', 'card'], extensionPlan: ['issueId', 'key', 'button'], extensionRun: ['plan'],
};

// `about` is what the page may show along with the code: `{message, login, help, missing, program, refused}`.
function fail(code, about) {
  throw Object.assign(new Error(code), { code, about });
}

function requireValue(ok, code = 'INVALID_PARAMS') {
  if (!ok) fail(code);
}

function newId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, v => v.toString(16).padStart(2, '0')).join('');
}

const copy = v => JSON.parse(JSON.stringify(v));
const own = (o, k) => Object.hasOwn(o, k) ? o[k] : '';
const folderOf = path => path.slice(0, path.lastIndexOf('/')) || '/';
const scopeOf = (connectionId, issueId) => connectionId + ':' + issueId;
// A path as the owner reads it, without the name of the home folder.
const shortPath = path => path.replace(/^\/Users\/(?!Shared\/)[^/]+/, '~');
// Text that would read as an option is no value, and a lone dash stands for none.
const usable = text => text.startsWith('-') ? '' : text;

function findValue(value, issue) {
  for (const place of value.find) {
    const text = usable(extensionValue({ find: [place] }, issue));
    if (text) return text;
  }
  return '';
}

// The names a command cannot run without, one that would turn into an option included.
const lacking = ({ missing, refused }) => missing || (refused ? [refused] : []);

/** Room for one more answer in a map of them, `{data, …}` by key: the oldest go first. False when it is too long by itself. */
export function makeRoom(answers, data, { count, size }, drop) {
  if (data.length > size) return false;
  let sum = data.length;
  for (const x of answers.values()) sum += x.data.length;
  for (const [key, x] of answers) {
    if (answers.size < count && sum <= size) break;
    sum -= x.data.length;
    drop(key);
  }
  return true;
}

// Text from a field of the page, '' for an empty one.
function typed(value) {
  requireValue(typeof value === 'string');
  const text = extensionText(value);
  requireValue(text || !value.trim());
  return text;
}

// A program's own words, its last line: no name of the home folder and nothing that looks like a key.
function said(text) {
  const lines = typeof text === 'string' ? text.split('\n') : [];
  let line = '';
  while (!line && lines.length) {
    line = lines.pop().replace(/[\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]+/gu, ' ').replace(/\s+/g, ' ').trim();
  }
  const clean = line.replace(/\/Users\/(?!Shared\b)[^/\s"'`:]+/g, '~')
    .replace(/\b(bearer\s+|(?:token|secret|password|api[-_]?key)\s*[:=]\s*)\S+/gi, '$1…');
  return clean.length > 300 ? clean.slice(0, 299).replace(/[\ud800-\udbff]$/, '') + '…' : clean;
}

// A command that answers in JSON says nothing to a person with its last line.
const spoken = text => /^[[\]{}"]/.test(text) ? '' : text;

// The file as the worker read it, and as it is read here.
function fileOf({ path, directory: folder, text, digest, problem }) {
  const file = { id: newId(), path, folder, digest: '' };
  if (typeof text !== 'string' || !fingerprint(digest)) {
    return { ...file, problem: { code: problem === 'TOO_LONG' ? 'TOO_LONG' : 'UNREADABLE', at: '' } };
  }
  const read = readExtension(text);
  return { ...file, text, digest, ...(read.ok ? { ext: read.ext } : { problem: { code: read.code, at: read.at } }) };
}

export class ExtensionService {
  /** `board` is the MulticaService this belongs to: its connection, its views and its worker. */
  constructor({ board, errorCode }) {
    this.board = board;
    this.errorCode = errorCode;
    this.store = new ExtensionStore(board.host);
    this.texts = new Map();
    // Answers of commands for the issues on screen, by command and issue. Runs are counted as they begin.
    this.answers = new Map();
    this.runs = 0;
    this.changedAt = 0;
    this.line = Promise.resolve();
  }

  async perform(op, p, ctx) {
    const c = this.board.active(p.connectionId);
    requireValue((NAMED[op] || []).every(name => typeof p[name] === 'string' && !!p[name]) &&
      ['check', 'fresh'].every(name => p[name] === undefined || typeof p[name] === 'boolean'));
    // Windows has no sandbox to shut their programs in. No file is read there, and an issue has none of them.
    if (windowsPath(c.directory)) {
      requireValue(['extensions', 'extensionIssue'].includes(op), 'UNSUPPORTED');
      return op === 'extensions' ? { ok: true, items: [], offers: [], absent: true } : { ok: true, sections: [] };
    }
    await this.load();
    ctx.check();
    switch (op) {
      case 'extensions':
        if (p.check) await this.look(ctx);
        return this.list(ctx, c);
      case 'extensionPick': return this.pick(ctx, c);
      case 'extensionAdd': return this.add(p, ctx, c);
      case 'extensionLater': return this.later(p, ctx, c);
      case 'extensionSwitch': return this.setOn(p, ctx, c);
      case 'extensionRemove': return this.remove(p, ctx, c);
      case 'extensionSettings': return this.setSettings(p, ctx, c);
      case 'extensionIssue': return this.sections(p, ctx, c);
      case 'extensionKeep': return this.keep(p, ctx, c);
      case 'extensionQuery': return this.query(p, ctx, c);
      case 'extensionBoard': return this.queryBoard(p, ctx, c);
      case 'extensionPlan': return this.plan(p, ctx, c);
      case 'extensionRun': return this.run(p, ctx, c);
      default: requireValue(false, 'UNSUPPORTED');
    }
  }

  async load() {
    if (this.store.data) return;
    await this.store.load();
    await this.settle();
  }

  // Saves `edit(data)`. Every change also drops what belongs to a connection that was removed.
  change(edit, ctx) {
    return this.store.update(data => {
      const next = edit(data), known = new Set(this.board.data.connections.map(c => c.id));
      return { ...next, items: next.items.map(x => ({ ...x, on: x.on.filter(id => known.has(id)) })),
        kept: next.kept.filter(x => known.has(x.connectionId)) };
    }, ctx?.check);
  }

  // After a connection was removed, or with the first request when the file was not read before that.
  async settle() {
    if (!this.store.data) return;
    const known = new Set(this.board.data.connections.map(c => c.id));
    const { items, kept } = this.store.data;
    if (items.every(x => x.on.every(id => known.has(id))) && kept.every(x => known.has(x.connectionId))) return;
    try { await this.change(data => data); } catch { /* Nothing uses it any more. The next change drops it. */ }
  }

  // An approved text as this version reads it: `{ok: true, ext}` or why it is refused.
  parsed(text) {
    let read = this.texts.get(text);
    if (!read) {
      read = readExtension(text);
      if (this.texts.size >= 4 * EXT_LIMITS.items) this.texts.clear();
      this.texts.set(text, read);
    }
    return read;
  }

  // What this visit was shown: files, the offers made of them, and commands it may still run.
  state(ctx) {
    return ctx.view.extensions ||= { folders: [], files: [], offers: new Map(), again: new Set(), programs: new Map(), plans: new Map() };
  }

  // ---- The list ----

  // Reads the files again and looks for every program they name. A file that is different by then becomes another offer; the
  // earlier one keeps the text it was made from.
  async look(ctx, picked = '') {
    const state = this.state(ctx), { items } = this.store.data;
    const added = items.map(x => folderOf(x.path));
    const folders = [...new Set([picked, ...state.folders])].filter(Boolean).slice(0, FOLDERS);
    const r = await this.board.worker(ctx, 'files', { directories: [...new Set([...folders, ...added])] }, 'extension');
    requireValue(Array.isArray(r.files), 'SCHEMA_UNKNOWN');
    const files = [];
    for (const raw of r.files) {
      // A path that cannot be shown as it is cannot be approved either.
      if (!record(raw) || !directory(raw.path) || !directory(raw.directory) || files.some(x => x.path === raw.path)) continue;
      const before = [...state.offers.values()].find(x => x.path === raw.path && !!x.digest && x.digest === raw.digest);
      files.push(before || fileOf(raw));
    }
    // The worker may name a folder by its real path: what is neither known nor its own comes from a picked one.
    const known = x => added.includes(x.folder) || EXTENSIONS_FOLDER.test(x.folder);
    const fromPick = x => folders.includes(x.folder) || !known(x);
    if (picked) requireValue(files.some(x => x.folder === picked || (!folders.includes(x.folder) && !known(x))), 'EXT_NONE');
    // Of two files with one key the first is used: from a picked folder, then where one was approved.
    const rank = x => fromPick(x) ? Math.max(0, folders.indexOf(x.folder)) : items.some(i => i.path === x.path) ? FOLDERS : FOLDERS + 1;
    files.sort((a, b) => rank(a) - rank(b));
    for (const file of files) {
      // Next to an approved file, others are not offered unless their folder is one the owner picked.
      file.open = fromPick(file) || EXTENSIONS_FOLDER.test(file.folder);
      if (picked && rank(file) === 0) state.again.add(file.digest);
      state.offers.delete(file.id);
      state.offers.set(file.id, file);
    }
    for (const id of state.offers.keys()) {
      if (state.offers.size <= OFFERS) break;
      state.offers.delete(id);
    }
    const programs = new Map();
    const names = [...new Set([...items.map(x => this.parsed(x.text).ext), ...files.map(x => x.ext)].filter(Boolean)
      .flatMap(ext => ext.programs.map(x => x.command)))];
    for (let i = 0; i < names.length; i += 16) {
      const commands = names.slice(i, i + 16);
      const found = await this.board.worker(ctx, 'programs', { commands }, 'extension');
      requireValue(record(found.programs), 'SCHEMA_UNKNOWN');
      for (const name of commands) {
        const x = own(found.programs, name);
        if (!['ok', 'missing', 'unsupported'].includes(x?.state)) continue;
        programs.set(name, { state: x.state, ...(plain(x.location, 300) && { location: shortPath(x.location) }) });
      }
    }
    Object.assign(state, { folders, files, programs });
  }

  // The list as the page gets it. An offer may be accepted once it was in one, as the text that was shown, compared with the
  // version that was approved then.
  list(ctx, c) {
    const state = this.state(ctx), { items, declined } = this.store.data;
    const offers = [], newer = new Map(), taken = new Set();
    const programs = ext => ext.programs.every(x => state.programs.has(x.command)) ?
      Object.fromEntries(ext.programs.map(x => [x.command, state.programs.get(x.command)])) : null;
    for (const file of state.files) {
      const { id, path, digest, ext } = file;
      if (!file.open && !items.some(x => x.path === path)) continue;
      const item = ext && items.find(x => x.key === ext.key);
      if (item && item.digest === digest) {
        // The approved text. In its own place it also keeps other files from the key.
        if (item.path === path) taken.add(ext.key);
        continue;
      }
      const second = !!ext && taken.has(ext.key);
      if (ext) taken.add(ext.key);
      delete file.against;
      if (declined.includes(digest) && !state.again.has(digest)) continue;
      const source = shortPath(path);
      if (!ext || second) {
        offers.push({ id, source, problem: second ? { code: 'DUPLICATE', at: 'key' } : file.problem });
        continue;
      }
      file.against = item ? item.digest : '';
      if (item) newer.set(ext.key, file);
      else offers.push({ id, source, ext, programs: programs(ext) });
    }
    return copy({
      ok: true,
      items: items.map(item => {
        const read = this.parsed(item.text), file = newer.get(item.key);
        // A text this version refuses is listed under its key, off and empty, so that it can be removed.
        const ext = read.ext || { key: item.key, name: item.key, version: '', author: '', about: '', ...NOTHING };
        return {
          key: item.key, on: read.ok && item.on.includes(c.id), ext, source: shortPath(item.path), settings: item.settings, programs: programs(ext),
          ...(!read.ok && { problem: { code: read.code, at: read.at } }),
          ...(file && { offer: { id: file.id, version: file.ext.version, changes: extensionChanges(read.ext || NOTHING, file.ext), ext: file.ext } }),
        };
      }),
      offers,
    });
  }

  async pick(ctx, c) {
    const path = await this.board.pickFolder(ctx, ctx.en ? 'Choose the folder with the *.multica.json file' : '选择放着 *.multica.json 文件的文件夹');
    requireValue(directory(path));
    await this.look(ctx, path.replace(/(.)\/+$/, '$1'));
    return this.list(ctx, c);
  }

  async add(p, ctx, c) {
    const file = this.state(ctx).offers.get(p.offer);
    requireValue(file?.ext, 'STALE');
    const { path, text, digest, ext, against } = file;
    await this.change(data => {
      const old = data.items.find(x => x.key === ext.key);
      // The owner read this text as a new one, or how it differs from one version: nothing else may be there now.
      requireValue((old?.digest || '') === against, 'STALE');
      requireValue(old || data.items.length < EXT_LIMITS.items, 'EXT_FULL');
      const settings = Object.fromEntries(ext.settings.map(x => [x.id, own(old?.settings || {}, x.id)]).filter(([, value]) => value));
      const item = { key: ext.key, text, digest, path, on: old ? old.on : [c.id], settings, added: old ? old.added : this.board.now() };
      return {
        ...data, items: old ? data.items.map(x => x === old ? item : x) : [...data.items, item],
        kept: data.kept.filter(x => !x.name.startsWith(ext.key + '/') || ext.values.some(v => x.name === ext.key + '/' + v.id)),
        declined: data.declined.filter(x => x !== digest),
      };
    }, ctx);
    return this.list(ctx, c);
  }

  async later(p, ctx, c) {
    const state = this.state(ctx), file = state.offers.get(p.offer);
    requireValue(file?.digest, 'STALE');
    await this.change(data => ({ ...data, declined: [...data.declined.filter(x => x !== file.digest), file.digest] }), ctx);
    state.again.delete(file.digest);
    return this.list(ctx, c);
  }

  // One approved extension changed by `edit(item, ext)`. `ext` is missing for a text this version refuses.
  async editItem(key, ctx, edit) {
    await this.change(data => {
      const item = data.items.find(x => x.key === key);
      requireValue(item, 'STALE');
      const next = edit(item, this.parsed(item.text).ext);
      return { ...data, items: data.items.map(x => x === item ? next : x) };
    }, ctx);
  }

  async setOn(p, ctx, c) {
    requireValue(typeof p.on === 'boolean');
    await this.editItem(p.key, ctx, (item, ext) => {
      requireValue(ext || !p.on, 'EXT_FILE');
      return { ...item, on: [...item.on.filter(id => id !== c.id), ...(p.on ? [c.id] : [])] };
    });
    return this.list(ctx, c);
  }

  async remove(p, ctx, c) {
    await this.change(data => {
      requireValue(data.items.some(x => x.key === p.key), 'STALE');
      return { ...data, items: data.items.filter(x => x.key !== p.key), kept: data.kept.filter(x => !x.name.startsWith(p.key + '/')) };
    }, ctx);
    this.reset();
    return this.list(ctx, c);
  }

  async setSettings(p, ctx, c) {
    requireValue(record(p.values));
    const values = Object.entries(p.values);
    await this.editItem(p.key, ctx, (item, ext) => {
      requireValue(ext, 'EXT_FILE');
      const settings = { ...item.settings };
      for (const [id, value] of values) {
        requireValue(ext.settings.some(x => x.id === id));
        const text = typed(value);
        requireValue(usable(text) === text);
        if (text) settings[id] = text;
        else delete settings[id];
      }
      return { ...item, settings };
    });
    return this.list(ctx, c);
  }

  // ---- The issue on screen ----

  onScreen(p, ctx) {
    return this.board.displayed(p, ctx, ctx.view.onScreen || null);
  }

  // An extension that is on for this connection, as it was approved.
  approved(key, c) {
    const item = this.store.data.items.find(x => x.key === key);
    const ext = item && this.parsed(item.text).ext;
    requireValue(ext && item.on.includes(c.id), 'STALE');
    return { item, ext };
  }

  // What every name of a command stands for now, '' where nothing is known: the issue's own fields, the settings, and each value
  // from the first place that has one, else as it was typed for this issue.
  fill(c, seen, item, ext) {
    const source = seen.source || {};
    const task = this.board.data.bindings.find(b => b.connectionId === c.id && b.issueId === seen.id && b.worktreeBranch && !b.preparing);
    const issue = { ...source, branch: task?.worktreeBranch };
    const data = Object.create(null), kept = new Map();
    for (const [name, value] of Object.entries({ id: seen.id, key: seen.key, title: source.title, url: source.url, project: source.project })) {
      data['issue.' + name] = extensionText(value);
    }
    for (const { id } of ext.settings) data[id] = own(item.settings, id);
    for (const value of ext.values) {
      const found = findValue(value, issue);
      const before = found ? null : this.store.data.kept.find(x => x.connectionId === c.id && x.issueId === seen.id && x.name === ext.key + '/' + value.id);
      if (before) kept.set(value.id, before.value);
      data[value.id] = found || before?.value || '';
    }
    return { data, kept };
  }

  // The same value as it was typed for other issues of this connection, the latest first.
  recent(c, seen, name) {
    const before = this.store.data.kept.filter(x => x.connectionId === c.id && x.issueId !== seen.id && x.name === name);
    return [...new Set(before.reverse().sort((a, b) => b.at - a.at).map(x => x.value))].slice(0, RECENT);
  }

  sections(p, ctx, c) {
    const seen = this.onScreen(p, ctx), sections = [];
    for (const item of this.store.data.items) {
      const { ext } = this.parsed(item.text);
      if (!ext || !item.on.includes(c.id)) continue;
      const { data, kept } = this.fill(c, seen, item, ext);
      const missing = (part, asked = []) => lacking(extensionArgs(part, data)).filter(name => !asked.some(x => x.id === name));
      const command = part => ext.programs.find(x => x.id === part.program)?.command || 'multica';
      const ask = value => ({ name: value.id, label: value.label, hint: value.ask, recent: this.recent(c, seen, ext.key + '/' + value.id) });
      sections.push({
        key: ext.key, name: ext.name,
        asks: ext.values.filter(x => x.ask && !data[x.id]).map(ask),
        // Typed before for this issue, so that a wrong one can be typed again or forgotten.
        kept: ext.values.filter(x => x.ask && kept.has(x.id)).map(x => ({ ...ask(x), value: kept.get(x.id) })),
        // `program` is what runs it: when that is missing or not signed in, the page asks once and not for each card.
        cards: ext.cards.map(x => ({ key: x.key, name: x.name, rows: x.rows, lane: x.program === 'multica' ? 'board' : 'program', program: command(x), missing: missing(x) })),
        buttons: ext.buttons.map(x => ({ key: x.key, name: x.name, program: command(x), ask: x.ask, missing: missing(x, x.ask) })),
        settings: ext.settings.filter(x => !x.optional && !data[x.id]).map(({ id, label }) => ({ id, label })),
      });
    }
    return copy({ ok: true, sections });
  }

  async keep(p, ctx, c) {
    const seen = this.onScreen(p, ctx);
    const { ext } = this.approved(p.key, c);
    requireValue(ext.values.some(x => x.id === p.name && x.ask));
    const value = typed(p.value), name = ext.key + '/' + p.name;
    requireValue(usable(value) === value);
    await this.change(data => {
      requireValue(data.items.some(x => x.key === ext.key), 'STALE');
      const kept = data.kept.filter(x => x.connectionId !== c.id || x.issueId !== seen.id || x.name !== name);
      if (value) kept.push({ connectionId: c.id, issueId: seen.id, name, value, at: this.board.now() });
      return { ...data, kept };
    }, ctx);
    return this.sections(p, ctx, c);
  }

  // One card or button with its command filled in, or EXT_NEEDS with the names it lacks. `answers` are the
  // texts for the button's own fields.
  compose(kind, name, p, ctx, c, answers) {
    const seen = this.onScreen(p, ctx);
    const { item, ext } = this.approved(p.key, c);
    const part = ext[kind].find(x => x.key === name);
    requireValue(part, 'STALE');
    const { data } = this.fill(c, seen, item, ext);
    const empty = [];
    if (kind === 'buttons') {
      requireValue(record(answers) && Object.keys(answers).every(id => part.ask.some(x => x.id === id)));
      for (const { id, options, optional } of part.ask) {
        const text = typed(own(answers, id));
        requireValue(!text || !options.length || options.includes(text));
        if (!text && !optional) empty.push(id);
        data[id] = text;
      }
    }
    const filled = extensionArgs(part, data);
    // An answer that would read as an option is one to type again.
    requireValue(!filled.refused || !part.ask?.some(x => x.id === filled.refused));
    const missing = [...new Set([...empty, ...lacking(filled)])];
    if (missing.length) fail('EXT_NEEDS', { missing });
    const program = part.program === 'multica' ? null : ext.programs.find(x => x.id === part.program);
    const { args } = filled;
    const scope = scopeOf(c.id, seen.id);
    return { seen, item, ext, part, program, args, scope,
      id: JSON.stringify([scope, program && [program.command, program.hosts, program.folder], args]) };
  }

  // ---- Answers ----

  drop(id) {
    clearTimeout(this.answers.get(id)?.timer);
    this.answers.delete(id);
  }

  reset() {
    for (const id of this.answers.keys()) this.drop(id);
  }

  // The board's records changed or are read anew: so are the answers of its own CLI.
  boardChanged() {
    for (const [id, x] of this.answers) if (x.board) this.drop(id);
  }

  // Another issue came on screen. Answers for one that no view shows any more are dropped.
  opened() {
    const shown = new Set([...this.board.views.values()].map(view => view.onScreen && scopeOf(view.onScreen.connectionId, view.onScreen.id)));
    for (const [id, x] of this.answers) if (!shown.has(x.scope)) this.drop(id);
  }

  remember({ id, scope, program }, answer, at, run) {
    this.drop(id);
    const data = JSON.stringify(answer);
    if (!makeRoom(this.answers, data, ANSWERS, old => this.drop(old))) return;
    const timer = setTimeout(() => this.answers.delete(id), TTL);
    timer?.unref?.();
    this.answers.set(id, { data, at, run, scope, board: !program, timer });
  }

  // `after` asks for an answer of a run that began later than that one.
  recall(id, after = -1) {
    const x = this.answers.get(id);
    if (!x) return;
    const age = this.board.now() - x.at;
    if (age < 0 || age >= TTL) return this.drop(id);
    if (x.run > after) return { answer: JSON.parse(x.data), at: x.at };
  }

  rows({ part, program }, { answer, at }, ctx, cached = false) {
    const r = extensionRows(part, answer, { lang: ctx.en ? 'en' : 'zh' });
    if (!r) fail('EXT_ANSWER', { program: program ? program.command : 'multica' });
    return { ok: true, rows: r.rows, total: r.total, at, ...(cached && { cached: true }) };
  }

  // An answer that fits its card is kept for the next time it is asked for, unless its visit has ended or
  // a button has run since the command began: it may tell of the time before.
  answered(made, answer, run, ctx) {
    ctx.check();
    const at = this.board.now();
    const out = this.rows(made, { answer, at }, ctx);
    if (run > this.changedAt) this.remember(made, answer, at, run);
    return out;
  }

  // A card with a program of its own. One runs at a time, and whatever waited is composed again when its
  // turn comes: by then the issue may have left the screen, or the extension may be off or another version.
  async query(p, ctx, c) {
    const known = (after) => {
      const made = this.compose('cards', p.card, p, ctx, c);
      requireValue(made.program);
      const x = this.recall(made.id, after);
      return { made, out: x && this.rows(made, x, ctx, true) };
    };
    const asked = p.fresh ? ++this.runs : undefined;
    const { out } = known(p.fresh ? Infinity : undefined);
    if (out) return out;
    const turn = this.line.then(async () => {
      const { made, out } = known(asked);
      if (out) return out;
      const run = ++this.runs;
      const r = await this.runProgram(ctx, made);
      this.onScreen(p, ctx);
      if (r.answer === undefined) fail('EXT_ANSWER', { program: made.program.command });
      return this.answered(made, r.answer, run, ctx);
    });
    this.line = turn.catch(() => {});
    return turn;
  }

  // A card on the connected CLI, in the board's slot like every other command of it.
  async queryBoard(p, ctx, c) {
    const made = this.compose('cards', p.card, p, ctx, c);
    requireValue(!made.program);
    const known = p.fresh ? undefined : this.recall(made.id);
    if (known) return this.rows(made, known, ctx, true);
    const run = ++this.runs;
    const r = await this.runMultica(ctx, c, made);
    if (r.truncated) fail('EXT_LARGE', { program: 'multica' });
    let answer = r.json;
    if (answer === undefined) {
      try { answer = JSON.parse(r.stdout); } catch { fail('EXT_ANSWER', { program: 'multica' }); }
    }
    return this.answered(made, answer, run, ctx);
  }

  // ---- Commands ----

  async runProgram(ctx, { program, args }, button = false) {
    const { command, hosts, folder, help } = program;
    let r;
    try {
      r = await this.board.worker(ctx, 'run', { command, hosts, folder, args, ...(button && { timeoutMs: BUTTON_MS }) }, 'extension');
    } catch (e) {
      const code = { PROGRAM_MISSING: 'EXT_MISSING', PROGRAM_UNSUPPORTED: 'EXT_UNSUPPORTED', TOO_LARGE: 'EXT_LARGE' }[e?.code];
      if (code) fail(code, { program: command, ...(help && code !== 'EXT_LARGE' && { help }) });
      throw e;
    }
    const message = said(r.message);
    if (r.code === 0) return { answer: r.answer, message };
    // Without an exit code it was stopped in the middle.
    requireValue(!button || (Number.isInteger(r.code) && r.code > 0), 'RUN_UNCERTAIN');
    // Only a command of this very program is offered to be copied.
    const login = typeof r.login === 'string' && r.login.startsWith(command + ' ') && /^[A-Za-z0-9 ._-]{1,120}$/.test(r.login) ? r.login : '';
    const refused = Array.isArray(r.refused) ? r.refused.filter(x => plain(x, 260)).slice(0, 5) : [];
    fail('EXT_FAILED', { program: command, ...(message && { message }), ...(login && { login }), ...(refused.length && { refused }) });
  }

  // The arguments of a `multica` command as the board's worker takes them: `{path, args, flags}`. Only words
  // the file wrote itself name the command, so no value ever picks another one. Without a whole scan of this
  // CLI every reading is a try, the longest command first: the worker reads its help before it runs any.
  async leaves(c, { part, args }) {
    requireValue(c.capabilities.cliRun, 'CLI_UNSUPPORTED');
    const variable = part.run.findIndex(word => Array.isArray(word) || word.includes('{'));
    const words = Math.min(variable < 0 ? part.run.length : variable, 8);
    const split = isLeaf => {
      const leaf = extensionLeaf(args, path => path.split(' ').length <= words && isLeaf(path));
      // The worker asks for JSON by itself wherever a command offers it and takes this flag from nobody.
      if (leaf?.flags.output === 'json') delete leaf.flags.output;
      return leaf;
    };
    const scan = await this.board.storedScan(c.fingerprint);
    const node = path => scan?.nodes.find(x => x.path === path && x.leaf);
    const leaf = split(path => !!node(path));
    if (leaf) {
      const { kind } = node(leaf.path);
      requireValue(kind !== 'blocked', 'UNSUPPORTED');
      return { kind, tries: [leaf] };
    }
    requireValue(!scan || scan.partial, 'CLI_UNSUPPORTED');
    const tries = [];
    for (let n = words; n > 0; n--) {
      const one = split(path => path.split(' ').length === n);
      if (one) tries.push(one);
    }
    requireValue(tries.length, 'CLI_UNSUPPORTED');
    return { kind: '', tries };
  }

  // A command of the connected CLI. A card only reads; a button's command was confirmed as a whole line.
  async runMultica(ctx, c, made, button = false) {
    const { kind, tries } = await this.leaves(c, made);
    requireValue(button || kind !== 'change', 'UNSUPPORTED');
    let r, refused;
    for (const leaf of tries) {
      try {
        r = await this.board.runLeaf(c, leaf, ctx, button ? { kind: kind || 'change', confirmed: true } : { kind: 'read' });
        break;
      } catch (e) {
        const code = this.errorCode(e);
        requireValue(code !== 'CONFIRM_REQUIRED', 'UNSUPPORTED');
        if (kind || !['CLI_UNSUPPORTED', 'UNSUPPORTED'].includes(code)) throw e;
        refused ||= e;
      }
    }
    if (!r) throw refused;
    if (r.code === 0 && !button) return r;
    const message = said(r.stderr) || said(r.stdout);
    if (r.code === 0) return { message };
    requireValue(!button || r.code > 0, 'RUN_UNCERTAIN');
    fail('EXT_FAILED', { program: 'multica', ...(message && { message }) });
  }

  // The exact line a button would run. Its arguments stay here until the page confirms them by the plan's name.
  async plan(p, ctx, c) {
    const { seen, item, ext, part, program, args } = this.compose('buttons', p.button, p, ctx, c, p.values === undefined ? {} : p.values);
    if (!program) await this.leaves(c, { part, args });
    ctx.check();
    const { plans } = this.state(ctx), at = this.board.now(), id = newId();
    for (const [old, x] of plans) if (plans.size >= PLANS || at < x.at || at - x.at >= TTL) plans.delete(old);
    plans.set(id, { at, connectionId: c.id, issueId: seen.id, key: ext.key, digest: item.digest, part, program, args });
    return { ok: true, plan: id, line: extensionLine([program ? program.command : 'multica', ...args]) };
  }

  async run(p, ctx, c) {
    const { plans } = this.state(ctx);
    const plan = plans.get(p.plan);
    // Once, whatever comes of it.
    plans.delete(p.plan);
    const age = plan ? this.board.now() - plan.at : -1;
    requireValue(age >= 0 && age < TTL && plan.connectionId === c.id, 'STALE');
    this.board.displayed({ connectionId: c.id, issueId: plan.issueId }, ctx);
    requireValue(this.approved(plan.key, c).item.digest === plan.digest, 'STALE');
    // Only a command of the connected CLI may have changed the board, which other windows then read again.
    const board = !plan.program && { board: true };
    try {
      const r = plan.program ? await this.runProgram(ctx, plan, true) : await this.runMultica(ctx, c, plan, true);
      return { ok: true, message: spoken(r.message), after: [...plan.part.after], ...board };
    } catch (e) {
      if (UNCLEAR.includes(this.errorCode(e))) fail('RUN_UNCERTAIN', { ...board });
      throw e;
    } finally {
      // Whatever a card shows may be different now.
      this.changedAt = this.runs;
      this.reset();
    }
  }
}
