// Several plugins with the board on one computer, and what Cindy does between them: each has a folder of its own, and a copy
// can be handed from one to another (storage_request). A clock for all.
import assert from 'node:assert/strict';
import { MulticaService } from '../../src/multica/service/service.js';

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
/** The connection of the plugin number `n` to the board `at`: the same account under another id. */
export const connection = (n, at = 1) => ({ id: String(n) + String(at).repeat(31), name: 'Board ' + at, workspace: 'Lab', user: 'Sam', profile: null, web: 'https://board.example',
  api: 'https://api.example', directory: '/sample/bin', fingerprint: 'b'.repeat(64), actorId: id(1), workspaceId: id(100 + at), capabilities: { list: true, get: true } });

export class Computer {
  constructor() {
    this.time = 1_000_000;
    this.plugins = new Map(); // the name Cindy has for an installed copy → { service, files, handed, … }
    this.shares = [];
    this.denied = new Set();
    this.lost = false;
  }

  /** Installs a plugin. `self`: the id in its ghost.json, `name`: that of this copy, `data`: what its multica.json has. */
  install(self, { name = '_ns__local__' + self, data = {}, connections = [], enabled = true, old = false } = {}) {
    const files = new Map([['multica.json', JSON.stringify({ version: 1, enabled, active: connections[0]?.id || '', connections, bindings: [], protectedIds: [], ...data })]]);
    const p = { name, self, files, handed: [], calls: [], heard: 0, protected: [], old };
    this.plugins.set(name, p);
    const fs = async ({ op, root, path, content }) => {
      assert.equal(root, 'data');
      if (op === 'read') return files.has(path) ? { ok: true, content: files.get(path) } : { ok: false, errorCode: 'NOT_FOUND' };
      if (op === 'delete') files.delete(path);
      else files.set(path, content);
      return { ok: true };
    };
    const host = { fs, confirm: async () => ({ ok: true, confirmed: true }), host: this.tools(p) };
    const start = () => {
      p.service = new MulticaService({ host, now: () => this.time, protect: (x) => p.protected.push(x), share: { self, heard: () => { p.heard++; } }, models: async () => ({ models: [] }) });
      return p.service.load();
    };
    p.start = start;
    p.data = () => JSON.parse(files.get('multica.json'));
    p.links = () => p.data().bindings.map((b) => b.key + ' ' + b.taskId).sort();
    p.run = (op, payload = {}) => p.service.run(op, payload, { viewId: 'page', page: true, live: () => true });
    /** Links an issue to a conversation, or takes the link away, as the owner does in this plugin. */
    p.link = (n, taskId, at = 1) => p.service.update((d) => ({ ...d, bindings: [...d.bindings, { id: (name.length + taskId + n).split('').map((c) => c.charCodeAt(0).toString(16)).join('').padEnd(32, '0').slice(0, 32),
      alias: 'Work ' + n, taskId, connectionId: d.connections.find((c) => c.workspaceId === id(100 + at)).id, issueId: id(1000 + n), key: 'LAB-' + n }] }));
    p.unlink = (taskId) => p.service.update((d) => ({ ...d, bindings: d.bindings.filter((b) => b.taskId !== taskId) }));
    return p;
  }

  /** A plugin that a test has running already takes part: `host` is its Cindy, which keeps the copies it hands over here. */
  attach(self, host, service) {
    const p = { name: self, self, service, files: new Map(), handed: [], calls: [], old: false }, { fs } = host;
    this.plugins.set(p.name, p);
    host.fs = async (a) => {
      if (a.path !== 'multica-common.json') return fs(a);
      if (a.op === 'write') p.files.set(a.path, a.content);
      else p.files.delete(a.path);
      return { ok: true };
    };
    host.host = this.tools(p);
    return p;
  }

  /** Cindy's tools as the plugin calls them. */
  tools(p) {
    const answer = (value) => ({ isError: value.ok === false, content: [{ type: 'text', text: JSON.stringify(value) }] });
    return { call: async (server, tool, args) => {
      assert.deepEqual([server, tool], ['cindy_helper', 'storage_request']);
      if (p.old) throw new Error('unknown tool');
      p.calls.push(args.request?.op || args.op);
      return answer(this.denied.has(p.name) ? { ok: false, errorCode: 'PERMISSION_DENIED' } : this.storage(p, args));
    } };
  }

  storage(p, args) {
    const { op, provider, request, targetPluginId, source } = args;
    if (op === 'targets') return { ok: true, targets: [...this.plugins.values()].filter((x) => x !== p && !x.old).map((x) => ({ id: x.name, name: x.self })) };
    if (op === 'share') {
      const target = this.plugins.get(targetPluginId), content = p.files.get(source.path);
      if (!target || source.provider !== 'data' || content === undefined) return { ok: false, errorCode: 'PERMISSION_DENIED' };
      this.shares.push([p.name, target.name]);
      if (!this.lost) this.hand(target, source.path, content);
      return { ok: true, op, targetPluginId, files: [] };
    }
    assert.equal(provider, 'handoff');
    const file = p.handed.find((f) => f.ref === request.ref);
    if (request.op === 'list') return { ok: true, files: p.handed.map(({ bytes, ...f }) => ({ ...f, size: bytes.length })).reverse() };
    if (!file) return { ok: false, errorCode: 'HANDOFF_UNAVAILABLE' };
    if (request.op === 'delete') p.handed = p.handed.filter((f) => f !== file);
    if (request.op !== 'read') return { ok: true };
    const part = file.bytes.subarray(request.offset, request.offset + 65536), end = request.offset + part.length;
    return { ok: true, base64: Buffer.from(part).toString('base64'), nextOffset: end < file.bytes.length ? end : null };
  }

  hand(target, name, content) {
    this.refs = (this.refs || 0) + 1;
    target.handed.push({ ref: 'handoff:' + id(this.refs), name, createdAt: this.time + this.refs / 1000, bytes: Buffer.from(content) });
  }

  /** Every plugin looks once, one after another, a few seconds later. */
  async round(...plugins) {
    this.time += 5000;
    for (const p of plugins.length ? plugins : this.plugins.values()) await p.service.common.meet();
  }

  /** Rounds until nobody has anything to say; how many it took. */
  async settle(most = 12) {
    for (let i = 1; i <= most; i++) {
      const before = this.shares.length;
      await this.round();
      if (this.shares.length === before && ![...this.plugins.values()].some((p) => p.handed.length && !p.old && p.service.enabled)) return i;
    }
    assert.fail('they never stop: ' + this.shares.length + ' copies');
  }
}
