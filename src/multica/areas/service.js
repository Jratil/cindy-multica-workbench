// The areas of the Multica window on the logic page: agents, squads and every other kind of record with a page of its own. The
// page names an area, a read or a change, and records it was shown, never a command. What the connected program offers
// comes from the worker (plugin/node/multica/areas/index.cjs), which checks every request again.
//
//   areaInfo {}      → {areas}: the areas the program may have.
//   areaInfo {area}  → {area, reads, acts: {name: {fields, extra, danger?}}, more, partial?}
//   areaRead {area, read, id?, sub?, query?, days?, fresh?} → {rows, total, cut?} or {record}, with at and cached?
//   areaAct {area, act, id?, sub?, values?} → {id?, note?}, and with `read` the answer of that read as it is now
//
// Answers are kept as text for a minute, so that going back and forth starts nothing. Nothing here runs on a timer: what has
// gone stale is dropped with the next request, and all of it when the last window with an area closes.
import { multicaData } from '../service/store.js';
import { makeRoom } from '../extensions/service.js';

const { record, plain, uuid } = multicaData;
const KEEP = { ms: 60 * 1000, count: 24, size: 3 * 1024 * 1024 }; // UTF-16 code units across all of them
const INFOS = 40;
const SHOWN = 8000;
const LOCKS = 100;
const NAME = /^[a-z][a-zA-Z]{0,31}$/;
const OPTION = /^--[a-z0-9][a-z0-9-]{0,63}$/;
const TEXT = 64_001; // the longest text of a record, with the mark of a cut one
const BAD = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/;
const TYPES = ['bool', 'string', 'strings', 'int', 'float', 'duration'];
const KINDS = ['read', 'change']; // of the commands a menu may list
const IDS = ['id', 'ids'], PEOPLE = ['person', 'people'];
// Areas whose records the pickers of the issue page list as well.
const PICKED = ['agents', 'squads', 'projects', 'labels', 'properties', 'people'];

function requireValue(ok, code = 'INVALID_PARAMS') {
  if (!ok) throw Object.assign(new Error(code), { code });
}

const known = (ok) => requireValue(ok, 'SCHEMA_UNKNOWN');
const scopeOf = ({ directory, fingerprint, api, profile, actorId, workspaceId }) => ({ directory, fingerprint, api, profile, actorId, workspaceId });
const same = id => uuid(id) ? id.toLowerCase() : id;
const flagged = (x, names) => Object.fromEntries(names.filter(name => x[name] === true).map(name => [name, true]));

// Plain data with clean text, built anew: nothing else of a reply reaches a page.
function plainData(v, depth = 0) {
  if (v === null || typeof v === 'boolean' || Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    known(v.length <= TEXT && !BAD.test(v));
    return v;
  }
  known(depth < 6);
  if (Array.isArray(v)) {
    known(v.length <= 2000);
    return v.map(x => plainData(x, depth + 1));
  }
  known(record(v));
  const entries = Object.entries(v);
  known(entries.length <= 60 && entries.every(([name]) => /^[a-z][a-zA-Z0-9]{0,31}$/.test(name)));
  return Object.fromEntries(entries.map(([name, x]) => [name, plainData(x, depth + 1)]));
}

// Rows or one record, as the worker made them.
function answerOf(r) {
  if (r.record !== undefined) {
    known(record(r.record));
    return { record: plainData(r.record) };
  }
  known(Array.isArray(r.rows) && r.rows.length <= 500 && r.rows.every(record) && Number.isSafeInteger(r.total) && r.total >= r.rows.length);
  return { rows: plainData(r.rows), total: r.total, ...flagged(r, ['cut']) };
}

function fieldOf(x) {
  known(record(x) && typeof x.name === 'string' && NAME.test(x.name) && typeof x.kind === 'string' && NAME.test(x.kind));
  const out = { name: x.name, kind: x.kind, ...flagged(x, ['required', 'clear']) };
  for (const list of ['values', 'of']) {
    if (x[list] === undefined) continue;
    known(Array.isArray(x[list]) && x[list].length <= 40 && x[list].every(v => plain(v, 60)));
    out[list] = [...x[list]];
  }
  for (const limit of ['min', 'max']) if (Number.isFinite(x[limit])) out[limit] = x[limit];
  return out;
}

function infoOf(r, area) {
  const list = (v, max) => known(Array.isArray(v) && v.length <= max) || v;
  known(r.area === area && record(r.acts) && Object.keys(r.acts).length <= 40);
  const words = (v, max) => { known(typeof v === 'string' && (v === '' || plain(v, max))); return v; };
  return {
    area, reads: list(r.reads, 20).map(name => { known(typeof name === 'string' && NAME.test(name)); return name; }),
    acts: Object.fromEntries(Object.entries(r.acts).map(([name, x]) => {
      known(NAME.test(name) && record(x));
      const extra = list(x.extra, 100).map(o => {
        known(record(o) && typeof o.flag === 'string' && OPTION.test(o.flag) && TYPES.includes(o.type));
        return { flag: o.flag, type: o.type, desc: words(o.desc, 300), ...flagged(o, ['required']) };
      });
      return [name, { fields: list(x.fields, 40).map(fieldOf), extra, ...flagged(x, ['danger']) }];
    })),
    more: list(r.more, 200).map(x => {
      known(record(x) && typeof x.path === 'string' && /^[a-z][a-z0-9_-]{0,47}(?: [a-z][a-z0-9_-]{0,47}){0,7}$/.test(x.path) && KINDS.includes(x.kind));
      return { path: x.path, summary: words(x.summary, 120) };
    }),
    ...flagged(r, ['partial']),
  };
}

function areasOf(r) {
  known(Array.isArray(r.areas) && r.areas.length <= 40 && r.areas.every(key => typeof key === 'string' && NAME.test(key)));
  return { areas: [...r.areas] };
}

export class AreaService {
  /** `board` is the MulticaService this belongs to: its connection, its views and its worker. */
  constructor({ board, errorCode }) {
    this.board = board;
    this.errorCode = errorCode;
    // Answers as text, by what was asked, the oldest first.
    this.answers = new Map();
    // What each program offers, by its fingerprint and the area. It changes only with the program.
    this.infos = new Map();
    // Changes with an unclear end. The same one waits until its record, or the list of all, was read again.
    this.unclear = new Set();
  }

  async perform(op, p, ctx) {
    const c = this.board.active(p.connectionId);
    requireValue((typeof p.area === 'string' && NAME.test(p.area)) || (op === 'areaInfo' && p.area === undefined));
    switch (op) {
      case 'areaInfo': return { ok: true, ...await this.info(p.area, c, ctx) };
      case 'areaRead': return this.read(p, ctx, c);
      case 'areaAct': return this.act(p, ctx, c);
      default: requireValue(false, 'UNSUPPORTED');
    }
  }

  // ---- What is kept ----

  // Another connection, or somebody changed the board: nothing that was read counts any more.
  reset() {
    this.answers.clear();
  }

  // A page was refreshed: its list and the records behind it are read anew.
  drop(area) {
    const start = JSON.stringify([area]).slice(0, -1) + ',';
    for (const key of this.answers.keys()) if (key.startsWith(start)) this.answers.delete(key);
  }

  // Drops what has gone stale. Called with every request of any page.
  sweep(now = this.board.now()) {
    for (const [key, x] of this.answers) if (now < x.at || now - x.at >= KEEP.ms) this.answers.delete(key);
  }

  // No window shows an area any more.
  left() {
    if (![...this.board.views.values()].some(view => view.areas)) this.answers.clear();
  }

  remember(key, answer, at) {
    this.answers.delete(key);
    const data = JSON.stringify(answer);
    if (makeRoom(this.answers, data, KEEP, old => this.answers.delete(old))) this.answers.set(key, { data, at });
  }

  recall(key) {
    this.sweep();
    const x = this.answers.get(key);
    return x && { ...JSON.parse(x.data), at: x.at };
  }

  // ---- What a view was shown ----

  // Every record in an answer: its page may name them from now on, and open the issues among them.
  show(ctx, c, answer) {
    const seen = ctx.view.areas ||= { ids: new Set(), hidden: new Map() }, issues = [];
    const visit = v => {
      if (Array.isArray(v)) return v.forEach(visit);
      if (!record(v)) return;
      if (typeof v.id === 'string' && v.id) {
        seen.ids.delete(v.id);
        seen.ids.add(v.id);
        if (v.key) issues.push(v);
      }
      Object.values(v).forEach(visit);
    };
    visit(answer.record || answer.rows);
    for (const id of seen.ids) {
      if (seen.ids.size <= SHOWN) break;
      seen.ids.delete(id);
    }
    this.board.rememberRelated(ctx, c, issues);
    // Which of its texts were shown with a part left out.
    const { id, hidden } = answer.record || {};
    if (id) seen.hidden.delete(id);
    if (id && Array.isArray(hidden)) seen.hidden.set(id, hidden);
    if (seen.hidden.size > 200) seen.hidden.delete(seen.hidden.keys().next().value);
  }

  // Whether this view was shown the record: in an answer above, or as a row of the issue list.
  seen(id, ctx, c) {
    const own = same(id);
    return !!ctx.view.areas?.ids.has(own) || ctx.view.rows?.get(own)?.connectionId === c.id;
  }

  // ---- Operations ----

  // A read by the worker. What it brings is kept even when its page has moved on meanwhile, unless Multica was switched off
  // or another connection took over.
  async ask(ctx, op, params, keep) {
    const { board } = this, { revision } = board;
    ctx.check();
    const out = keep(await board.worker({ ...ctx, check() {} }, op, params), () => board.enabled && board.revision === revision);
    if (ctx.view.closed) this.left();
    ctx.check();
    return out;
  }

  /** The areas a connection's program has, once it was asked in this session. */
  offered(c) {
    const kept = this.infos.get(JSON.stringify([c.fingerprint, undefined]));
    return kept ? JSON.parse(kept).areas : null;
  }

  // What the program offers for an area, or without one the areas it may have.
  async info(area, c, ctx) {
    const key = JSON.stringify([c.fingerprint, area]), kept = this.infos.get(key);
    if (kept) return JSON.parse(kept);
    return this.ask(ctx, 'areaInfo', { directory: c.directory, fingerprint: c.fingerprint, ...(area && { area }) }, r => {
      const info = area ? infoOf(r, area) : areasOf(r);
      if (info.partial) return info;
      if (this.infos.size >= INFOS) this.infos.delete(this.infos.keys().next().value);
      this.infos.set(key, JSON.stringify(info));
      return info;
    });
  }

  // The IDs of a request, each one shown before.
  places(p, ctx, c) {
    return Object.fromEntries(['id', 'sub'].filter(name => p[name] !== undefined).map(name => {
      requireValue(plain(p[name], 500));
      requireValue(this.seen(p[name], ctx, c), 'STALE');
      return [name, same(p[name])];
    }));
  }

  keyOf(c, area, read, { id = '', sub = '', query = '', days = 0 }) {
    return JSON.stringify([area, c.id, read, id, sub, query, days]);
  }

  async read(p, ctx, c) {
    requireValue(typeof p.read === 'string' && NAME.test(p.read) && (p.fresh === undefined || typeof p.fresh === 'boolean') &&
      (p.query === undefined || (plain(p.query, 200) && !p.query.trim().startsWith('-'))) &&
      (p.days === undefined || (Number.isSafeInteger(p.days) && p.days >= 1 && p.days <= 365)));
    const asked = { ...this.places(p, ctx, c), ...(p.query !== undefined && { query: p.query.trim() }), ...(p.days !== undefined && { days: p.days }) };
    const key = this.keyOf(c, p.area, p.read, asked);
    if (p.fresh) this.drop(p.area);
    const kept = this.recall(key);
    if (kept) {
      this.show(ctx, c, kept);
      return { ok: true, ...kept, cached: true };
    }
    const out = await this.ask(ctx, 'areaRead', { ...scopeOf(c), area: p.area, read: p.read, ...asked }, (r, lasting) => {
      const answer = answerOf(r), at = this.board.now();
      if (lasting()) this.remember(key, answer, at);
      return { ...answer, at };
    });
    this.show(ctx, c, out);
    // Whoever changed something here without an answer sees now what became of it: in that record, or in a list of all.
    for (const lock of this.unclear) {
      const [area, connection, , id] = JSON.parse(lock);
      if (area === p.area && connection === c.id && (!asked.id || asked.id === id)) this.unclear.delete(lock);
    }
    return { ok: true, ...out };
  }

  // Whoever or whatever the values name was shown to this view, or is in the directory its pickers use.
  async checkIds(fields, values, ctx, c) {
    const ids = new Set(), people = [];
    for (const { name, kind } of fields) {
      const value = values[name];
      if (value === undefined || value === null || value === '') continue;
      const all = Array.isArray(value) ? value : [value];
      if (IDS.includes(kind)) all.forEach(id => ids.add(id));
      if (PEOPLE.includes(kind)) people.push(...all);
    }
    requireValue([...ids].every(id => plain(id, 500)) &&
      people.every(x => record(x) && ['member', 'agent', 'squad'].includes(x.kind) && uuid(x.id)));
    const unseen = [...ids].filter(id => !this.seen(id, ctx, c)), strangers = people.filter(x => !this.seen(x.id, ctx, c));
    if (!unseen.length && !strangers.length) return;
    const { lists } = await this.board.loadDirectory(c, ctx), listed = new Set(Object.values(lists).flat().map(entry => entry.id));
    requireValue(unseen.every(id => listed.has(same(id))) &&
      strangers.every(x => lists[x.kind + 's'].some(entry => entry.id === same(x.id))), 'STALE');
  }

  async act(p, ctx, c) {
    requireValue(typeof p.act === 'string' && NAME.test(p.act) && (p.values === undefined || record(p.values)));
    const values = p.values ? JSON.parse(JSON.stringify(p.values)) : {}, places = this.places(p, ctx, c);
    const { acts } = await this.info(p.area, c, ctx);
    requireValue(Object.hasOwn(acts, p.act), 'CLI_UNSUPPORTED');
    await this.checkIds(acts[p.act].fields, values, ctx, c);
    // A text shown with parts left out would lose them: it is changed on the web only. A part of a record has its own.
    const hidden = ctx.view.areas?.hidden.get(places.sub || places.id) || [];
    requireValue(!hidden.some(name => Object.hasOwn(values, name)), 'HIDDEN_TEXT');
    const lock = JSON.stringify([p.area, c.id, p.act, places.id || '', places.sub || '']);
    requireValue(!this.unclear.has(lock), 'EDIT_UNCERTAIN');
    let r;
    try { r = await this.board.extraWrite(ctx, 'areaAct', { ...scopeOf(c), area: p.area, act: p.act, ...places, values }, 'EDIT_UNCERTAIN'); }
    catch (error) {
      const code = this.errorCode(error);
      // The board has something newer than what is kept here, or may have it.
      if (['CHANGED', 'EDIT_UNCERTAIN'].includes(code)) this.forget(p.area);
      if (code === 'EDIT_UNCERTAIN') {
        if (this.unclear.size >= LOCKS) this.unclear.delete(this.unclear.values().next().value);
        this.unclear.add(lock);
      }
      throw error;
    }
    this.forget(p.area);
    return this.changed(p.area, r, places, ctx, c);
  }

  // Records name each other, so after a change whatever was read before may be told differently, issues included. The
  // inbox is the one no other page shows: whoever opens one notification after the other keeps what was read elsewhere.
  forget(area) {
    if (area === 'inbox') return this.drop(area);
    this.answers.clear();
    this.board.clearReads();
    if (PICKED.includes(area)) this.board.directories.clear();
  }

  // What came back with a change: the ID of a new record, and the read that shows the new state. The change was made in any
  // case, so a reply that cannot be read only leaves the page to ask itself.
  changed(area, r, places, ctx, c) {
    const out = { ok: true };
    try {
      if (r.id !== undefined) {
        known(plain(r.id, 500));
        out.id = r.id;
        this.show(ctx, c, { rows: [{ id: r.id }] });
      }
      if (r.note !== undefined) {
        known(plain(r.note, 500));
        out.note = r.note;
      }
      if (r.read === undefined) return out;
      known(typeof r.read === 'string' && NAME.test(r.read));
      const answer = answerOf(r), at = this.board.now();
      // Under the IDs that read would be asked with.
      const { id, sub } = record(r.asked) ? r.asked : places;
      known([id, sub].every(x => x === undefined || plain(x, 500)));
      this.remember(this.keyOf(c, area, r.read, { id, sub }), answer, at);
      this.show(ctx, c, answer);
      return { ...out, read: r.read, ...answer, at };
    } catch { return out; }
  }
}
