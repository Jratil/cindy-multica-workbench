// What one person's plugins with the same board have in common: the links to conversations of Cindy's and the owner's choices.
// Each plugin keeps all of it in its own folder. Cindy hands a copy from one to the other (its tool storage_request), and
// whoever knows something newer says so. What stays with each: whether the board is on, its connections and with them which
// program may run, and links whose conversation is not confirmed yet.
//
// A copy does not say who handed it over, and any plugin may hand one over. So each side gives the other a secret. It only
// reaches the one Cindy is told to hand it to, and a copy without it is not believed (hear).
import { multicaData } from './store.js';

/** The plugins that have this board, by the id in their ghost.json. */
const PLUGINS = [{ id: 'multica-workbench', zh: 'Multica 工作台', en: 'Multica Workbench' }, { id: 'office-buddies', zh: '伙伴办公室', en: 'Office Buddies' }];
const FILE = 'multica-common.json';
const LINKS = 500, GONE = 500, LEFT = 2000;
const TARGETS_MS = 60_000; // how long a list of the plugins there are is good for
const ANSWER_MS = 10_000; // a copy that is not believed is answered at most this often
const DAY_MS = 24 * 60 * 60_000; // a plugin that was not heard of for so long is asked
const UNHEARD = 20; // so many copies wait for a plugin that never reads them
const OFF_MS = 10 * 60_000; // how long not to ask again a Cindy that does not hand copies over
const MAIL = 30, SIZE = 2_000_000;

const { record, commonLink: linkOf, commonGone: goneOf, commonTask: taskOf, CHAT_ASKS } = multicaData;
const secret = (v) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v);
const time = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0);
const byId = (a, b) => (a.id < b.id ? -1 : 1);
const newSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');

// ── What two sides make of what each of them knows ──

/** Whether `a` replaces `b`, two records of one link. The same answer on both sides, also when both were made in one moment. */
function newer(a, b) {
  if (a.at !== b.at) return a.at > b.at;
  if (!a.gone !== !b.gone) return Boolean(a.gone);
  const [x, y] = [a, b].map((v) => JSON.stringify(v));
  return x.length === y.length ? x > y : x.length > y.length;
}

const boardOf = ({ api, actorId, workspaceId }) => `${api} ${actorId} ${workspaceId}`;
/** An issue has one conversation, and a conversation belongs to one issue. */
const placesOf = (link) => ['task ' + link.taskId, ...(link.issueId ? [`issue ${boardOf(link.board)} ${link.issueId}`] : [])];

/**
 * What `own` becomes when it hears of `other`. Of two links for one issue the later one stays. Two from before the plugins
 * knew of each other have no time: then each side keeps its own, until one of them is taken away.
 */
export function join(own, other) {
  const known = new Map(), mine = new Set(own.links.map((x) => x.id));
  for (const side of [own, other]) for (const x of [...side.links, ...side.gone]) if (!known.has(x.id) || newer(x, known.get(x.id))) known.set(x.id, x);
  const links = [], gone = [...known.values()].filter((x) => x.gone), taken = new Map();
  const first = (a, b) => b.at - a.at || (a.at ? 0 : mine.has(b.id) - mine.has(a.id)) || byId(a, b);
  for (const x of [...known.values()].filter((v) => !v.gone).sort(first)) {
    const places = placesOf(x), later = places.map((p) => taken.get(p)).find(Boolean);
    if (!later) {
      links.push(x);
      for (const p of places) taken.set(p, x);
    } else if (later.at) gone.push({ id: x.id, at: later.at, gone: true });
  }
  const choice = (a, b) => (b.at > a.at || (b.at && b.at === a.at && JSON.stringify(b.value) > JSON.stringify(a.value)) ? b : a);
  return {
    links: links.sort(byId).slice(0, LINKS), gone: gone.sort((a, b) => b.at - a.at || byId(a, b)).slice(0, GONE).sort(byId),
    task: choice(own.task, other.task), chat: choice(own.chat, other.chat), left: [...new Set([...own.left, ...other.left])].sort().slice(-LEFT),
  };
}

export const NOTHING = Object.freeze({ links: [], gone: [], task: { at: 0 }, chat: { at: 0 }, left: [] });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** What another plugin says, as far as it can be read; null when that is nothing at all. */
export function readCommon(v) {
  if (!record(v)) return null;
  const each = (list, max, f) => (Array.isArray(list) ? list.slice(0, max).map(f).filter(Boolean) : []);
  const at = { task: time(v.task?.at), chat: time(v.chat?.at) }, task = at.task && taskOf(v.task.value), chat = CHAT_ASKS.includes(v.chat?.value);
  return join({
    links: each(v.links, LINKS, linkOf), gone: each(v.gone, GONE, goneOf), left: each(v.left, LEFT, (id) => multicaData.taskId(id) && id),
    task: task ? { at: at.task, value: task } : { at: 0 }, chat: at.chat && chat ? { at: at.chat, value: v.chat.value } : { at: 0 },
  }, NOTHING);
}

// ── Between that and the data of this plugin ──

/** All this plugin knows, for the others. */
export function commonOf({ bindings, connections, protectedIds, task, chat, common }) {
  const links = bindings.filter((b) => !b.pending).map((b) => {
    const c = b.connectionId && connections.find((x) => x.id === b.connectionId);
    return linkOf({ ...b, at: b.at || 0, started: b.kind === 'task', board: c || undefined });
  });
  return join({
    links: [...links, ...common.apart], gone: common.gone, left: [...protectedIds],
    task: common.at.task ? { at: common.at.task, value: task } : { at: 0 }, chat: common.at.chat ? { at: common.at.chat, value: chat } : { at: 0 },
  }, NOTHING);
}

/** The data of this plugin once it is what `state` says. A link of a board that has no connection here waits for one, apart. */
export function withCommon(data, state) {
  const { bindings, connections, common } = data, told = commonOf(data).links, now = new Map(state.links.map((x) => [x.id, x])), apart = [];
  const kept = bindings.flatMap((b) => {
    if (b.pending) return [b];
    const link = now.get(b.id);
    now.delete(b.id);
    return !link ? [] : same(link, told.find((x) => x.id === b.id)) ? [b] : bindingOf(link, b);
  });
  // Whether this plugin started the conversation, and what it checked of it, is its own.
  function bindingOf({ board, started, ...link }, had = { elsewhere: true }) {
    const c = link.issueId ? connections.find((x) => boardOf(x) === boardOf(board)) : null;
    if (link.issueId && !c) {
      apart.push({ ...link, board, ...(started && { started }) });
      return [];
    }
    return [{ ...link, ...(c && { connectionId: c.id }), ...(started && { kind: 'task', elsewhere: had.elsewhere, placement: had.placement }) }];
  }
  const come = [...now.values()].sort((a, b) => a.at - b.at || byId(a, b)).flatMap((x) => bindingOf(x));
  return { ...data, bindings: [...kept, ...come], task: state.task.at ? state.task.value : data.task, chat: state.chat.at ? state.chat.value : data.chat,
    common: { ...common, apart, gone: state.gone, at: { task: state.task.at, chat: state.chat.at } } };
}

/** `after` with the time of what the owner changed in it just now: later than all that is known of it. */
export function dated(before, after, now) {
  const settled = (d) => new Map(d.bindings.filter((b) => !b.pending).map((b) => [b.id, b]));
  const was = settled(before), is = settled(after), { common } = after;
  const later = (at) => Math.max(now, (at || 0) + 1);
  const gone = [...was.values()].filter((b) => !is.has(b.id)).map((b) => ({ id: b.id, at: later(b.at), gone: true }));
  return { ...after, bindings: after.bindings.map((b) => (b.pending || was.has(b.id) ? b : { ...b, at: later(0) })),
    common: { ...common, gone: [...common.gone, ...gone], at: {
      task: same(before.task, after.task) ? common.at.task : later(common.at.task), chat: before.chat === after.chat ? common.at.chat : later(common.at.chat) } } };
}

// ── The copies ──

export class Common {
  /** `board`: the service. `self`: the id of this plugin, one of PLUGINS, or nothing is shared. `heard()`: something came from another one. */
  constructor({ board, self, heard = () => {} }) {
    Object.assign(this, { board, self, heard, peers: PLUGINS.some(({ id }) => id === self) ? PLUGINS.filter(({ id }) => id !== self) : [], meeting: null, due: false, offUntil: 0, targets: [], targetsAt: 0, answers: new Map(), told: new Map() });
  }

  get on() {
    const { board } = this;
    return this.peers.length > 0 && board.enabled && typeof board.host.host?.call === 'function' && board.now() >= this.offUntil;
  }

  /** The names of the plugins that were heard of. */
  get names() {
    const met = Object.entries(this.board.data?.common.peers || {}).filter(([, p]) => p.heard).map(([id]) => this.plugin(id));
    return this.peers.filter((p) => met.includes(p)).map(({ zh, en }) => ({ zh, en }));
  }

  plugin(target) { return this.peers.find(({ id }) => target === id || target.endsWith('__' + id)); }

  /** Takes what was handed over and tells the others what they lack. Never two at once; one asked for meanwhile follows. */
  meet() {
    if (!this.on) return Promise.resolve();
    this.due = true;
    this.meeting ||= (async () => {
      try {
        while (this.due && this.on) {
          this.due = false;
          await this.round();
        }
      } catch { /* the next one tries again */ } finally { this.meeting = null; }
    })();
    return this.meeting;
  }

  // `vital`: without it nothing works, so a Cindy that does not have it, or does not let the plugin use it, is left alone for a while.
  async ask(args, vital = false) {
    let value;
    try {
      const r = await this.board.host.host.call('cindy_helper', 'storage_request', args);
      value = JSON.parse(r.content.find((x) => x.type === 'text').text);
      if (r.isError && value.ok !== false) value = { ok: false };
    } catch { value = null; }
    if (value?.ok === true) return value;
    if (vital) this.offUntil = this.board.now() + OFF_MS;
    throw new Error('NOT_HANDED');
  }

  async round() {
    const { board } = this;
    const own = (request, vital) => this.ask({ op: 'call', provider: 'handoff', request }, vital);
    const { files } = await own({ op: 'list' }, true);
    const mail = files.filter((f) => f.name === FILE).sort((a, b) => a.createdAt - b.createdAt);
    const said = [];
    for (const file of mail.slice(0, MAIL)) {
      try { if (file.size <= SIZE) said.push(await this.read(own, file)); } catch { /* it is of no use to anybody */ }
      await own({ op: 'delete', ref: file.ref });
    }
    await this.hear(said);
    // A connection made since then may be what a link has waited for.
    if (board.data.common.apart.some((x) => board.data.connections.some((c) => boardOf(c) === boardOf(x.board)))) await this.become((state) => state);
    await this.tell();
    if (mail.length > MAIL) this.due = true;
  }

  async read(own, { ref }) {
    const parts = [];
    for (let offset = 0; offset !== null;) {
      const { base64, nextOffset } = await own({ op: 'read', ref, offset });
      parts.push(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
      if (nextOffset !== null && !(nextOffset > offset && nextOffset <= SIZE)) throw new Error('TOO_LARGE');
      offset = nextOffset;
    }
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return JSON.parse(new TextDecoder().decode(all));
  }

  /** What is known here becomes `next(state)`, and `peers` what `also(peers)` makes of them. */
  async become(next, also = (peers) => peers) {
    const { board } = this;
    let came = false;
    await board.update((data) => {
      const state = commonOf(data), then = next(state), changed = !same(state, then) || then === state;
      const out = changed ? withCommon(data, then) : data;
      came = !same([out.bindings, out.task, out.chat], [data.bindings, data.task, data.chat]);
      for (const id of then.left) board.protectedIds.add(id);
      return { ...out, common: { ...out.common, peers: also(out.common.peers) } };
    }, undefined, { common: true });
    if (!came) return;
    board.changed();
    this.heard();
  }

  /** Copies that were handed over. One is believed when it carries the secret this side gave to the plugin it is from. */
  async hear(said) {
    const now = this.board.now();
    const { peers } = this.board.data.common, believed = [];
    for (const m of said) {
      if (!record(m) || m.v !== 1 || !secret(m.key)) continue;
      const from = secret(m.echo) && Object.keys(peers).find((id) => peers[id].key === m.echo), common = from && readCommon(m.common);
      if (common) believed.push({ from, m, common });
      // Whoever that is, the plugin it claims to be learns the secret, and only that one.
      else if (typeof m.from === 'string') for (const id of await this.find()) if (this.plugin(id).id === m.from) this.answers.set(id, m.key);
    }
    if (!believed.length) return;
    const enough = [];
    await this.become((state) => believed.reduce((own, { common }) => join(own, common), state), (all) => {
      const out = { ...all }, state = commonOf(this.board.data);
      for (const { from, m, common } of believed) {
        const mine = believed.reduce((own, x) => join(own, x.common), state);
        out[from] = { ...out[from], echo: m.key, heard: now, unheard: 0 };
        if (this.answers.get(from) === m.key) this.answers.delete(from);
        // Told anew when it lacks something, asks, or has not heard yet that its own secret arrived.
        if (same(join(common, mine), common) && m.sure === true && m.ask !== true) enough.push(from);
        else this.told.delete(from);
      }
      return out;
    });
    const known = mark(commonOf(this.board.data));
    for (const from of enough) this.told.set(from, known);
  }

  /** The plugins to share with that are there now. */
  async find() {
    const now = this.board.now();
    if (!this.targetsAt || now - this.targetsAt >= TARGETS_MS) {
      const { targets } = await this.ask({ op: 'targets' });
      this.targets = targets.map((x) => x.id).filter((id) => typeof id === 'string' && id.length <= 256 && this.plugin(id));
      this.targetsAt = now;
    }
    return this.targets;
  }

  async tell() {
    const now = this.board.now();
    for (const id of await this.find()) {
      const p = this.board.data.common.peers[id], claimed = this.answers.get(id);
      // The first time, and when nothing was said for long. Then somebody who has lost what was handed over gets it again.
      const silent = !p || now - Math.max(p.sent, p.heard) >= DAY_MS;
      const news = p?.echo && this.told.get(id) !== mark(commonOf(this.board.data));
      const answer = claimed && !news && (!p?.echo || now - p.sent >= ANSWER_MS);
      if (!silent && !(p.unheard < UNHEARD && (news || answer))) continue;
      if (answer) this.answers.delete(id);
      try { await this.hand(id, { claimed: answer && claimed, ask: silent && Boolean(p) }); } catch { this.targetsAt = 0; } // it may be gone
    }
  }

  /** Hands one of them a copy. `claimed`: what it is told as its own secret, when that did not come with ours. */
  async hand(id, { claimed, ask }) {
    const { board } = this;
    const p = board.data.common.peers[id] || { key: newSecret(), echo: '', sent: 0, heard: 0, unheard: 0 };
    // Kept before it is handed over: the answer is only believed when the secret is still known.
    await board.update((data) => ({ ...data, common: { ...data.common, peers: { ...data.common.peers, [id]: { ...p, sent: board.now(), unheard: p.unheard + 1 } } } }), undefined, { common: true });
    const echo = claimed || p.echo, common = commonOf(board.data);
    const content = JSON.stringify({ v: 1, from: this.self, key: p.key, ...(echo && { echo }), ...(p.heard && !claimed && { sure: true }), ...(ask && { ask }), common });
    const file = (op, more) => board.host.fs({ op, root: 'data', path: FILE, ...more });
    try {
      if ((await file('write', { content }))?.ok !== true) return;
      await this.ask({ op: 'share', targetPluginId: id, source: { provider: 'data', path: FILE } });
      this.told.set(id, mark(common));
    } finally { await Promise.resolve(file('delete')).catch(() => {}); }
  }
}

/** A short name for all that is known, to tell whether it is what was told last. */
function mark(state) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const c of JSON.stringify(state)) {
    const n = c.codePointAt(0);
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  return (a >>> 0).toString(16) + (b >>> 0).toString(16);
}
