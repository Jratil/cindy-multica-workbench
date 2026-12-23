// The page on its real markup and, behind it, the real logic page with the board's service on a made-up host. No browser, no
// Cindy, no program: `v.board` answers for the worker, by method.
import { WorkbenchLogic } from '../../src/app/logic.js';
import { WorkbenchPage } from '../../src/app/page.js';
import { MulticaLink } from '../../src/multica/panel/link.js';
import { openPage } from './minidom.js';
import { native } from './native.js';

/** Lets everything that is on its way come to an end. */
export const settle = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve)); };

export const connection = { id: '1'.repeat(32), name: 'Sample', user: 'Alex', workspace: 'Lab', web: 'https://board.example', api: 'https://api.example',
  profile: null, directory: '/demo/bin', fingerprint: 'b'.repeat(64), actorId: '01010101-1111-4111-8111-111111111111',
  workspaceId: '02020202-2222-4222-8222-222222222222', capabilities: { list: true, get: true, directory: false } };
export const other = { ...connection, id: '2'.repeat(32), name: 'Other', workspace: 'Garden', workspaceId: '02020202-2222-4222-8222-222222222223' };
export const issue = { id: '03030303-3333-4333-8333-333333333333', key: 'LAB-7', title: 'Sort the sample list', mine: true, status: 'in_review',
  priority: 'medium', project: 'Calendar', updated: '2026-12-01' };
export const binding = { id: '3'.repeat(32), taskId: 'desk-abcd', alias: 'Local calendar', issueId: issue.id, key: issue.key, connectionId: connection.id };

/** Channels that reach each other by name, as BroadcastChannel does within one origin. */
export function channels() {
  const open = new Set();
  return class {
    constructor(name) { this.name = name; open.add(this); }
    postMessage(data) { for (const c of [...open]) if (c !== this && c.name === this.name) queueMicrotask(() => { if (open.has(c)) c.onmessage?.({ data: structuredClone(data) }); }); }
    close() { open.delete(this); }
  };
}

/**
 * `kept`: what the plugin remembers of the board, null on the first use. `sidebar: false`: the full view, which talks over channels.
 * `start()` opens the page and resolves once it is drawn.
 */
export function workbench(t, { kept = { version: 1, enabled: true, active: connection.id, connections: [connection], bindings: [binding], protectedIds: [] }, sidebar = true, width = 1200, locale = 'zh-CN' } = {}) {
  const files = new Map(kept ? [['multica.json', JSON.stringify(kept)]] : []);
  const v = { calls: [], states: {}, opened: [], links: [], waits: [], now: 1e6, alive: true, board: {
    areaInfo: ({ area }) => (area ? { area, reads: ['list'], acts: {}, more: [] } : { areas: [] }),
    list: () => ({ items: [issue], hasMore: false, nextOffset: 1 }),
    detail: () => ({ issue: { ...issue, body: 'Sort by date.' } }),
    locate: () => ({ sources: [] }),
  } };
  const answers = new Map();
  const host = v.host = {
    fs: async ({ op, path, content }) => {
      if (op === 'write') return files.set(path, content) && { ok: true };
      return files.has(path) ? { ok: true, content: files.get(path) } : { ok: false, errorCode: 'NOT_FOUND' };
    },
    node: { request: async ({ method, params }) => {
      const op = method.split('/')[1];
      v.calls.push(op);
      const reply = await v.board[op]?.(params);
      return reply ? { ok: true, result: { ok: true, ...reply } } : { ok: true, result: { ok: false, error: 'UNSUPPORTED' } };
    } },
    confirm: async () => ({ ok: true, confirmed: true }),
    observe: {
      sessionStatus: async ({ sessionIds }) => ({ sessions: sessionIds.filter((id) => v.states[id]).map((id) => ({ id, status: v.states[id] })) }),
      openSession: async ({ sessionId }) => { v.opened.push(sessionId); return { opened: true }; },
    },
    send: async (m) => { answers.get(m.callId)?.(m); },
  };
  const Channel = channels();
  const main = new Channel('multica-workbench');
  const logic = v.logic = new WorkbenchLogic(host, main, { now: () => v.now, wait: (fn) => v.waits.push(fn), multicaChannel: (name) => new Channel(name) });
  main.onmessage = ({ data }) => { if (v.alive) logic.onMessage(data); };
  /** Runs what waits for its time, such as the look at the linked tasks. */
  v.later = async () => { for (const fn of v.waits.splice(0)) await fn(); await settle(); };

  const callServerTool = async ({ name, arguments: args }) => {
    if (!v.alive) throw new Error('TOOL_FAILED: not there');
    await v.gate; // a test may hold the answers back
    const callId = String(answers.size + 1);
    const said = new Promise((resolve) => { answers.set(callId, resolve); });
    logic.onHostMessage({ type: 'tool-call', tool: name, callId, args });
    const m = await said;
    return m.ok ? m.result : { isError: true, content: [{ type: 'text', text: `${m.errorCode}: ${m.message}` }] };
  };
  /** Another page of the plugin, as far as the logic page can tell: only its line to the service. */
  v.second = () => {
    logic.hello('second', true);
    return new MulticaLink({ viewId: 'second', app: { callServerTool } });
  };

  v.start = async () => {
    const ui = openPage();
    Object.assign(ui.win, { innerWidth: width, scheme: 'light' }); // Cindy's colours: light, until a test says otherwise
    globalThis.getComputedStyle = native(() => ({ colorScheme: ui.win.scheme }));
    const context = { theme: 'light', locale, styles: { variables: {} } };
    const app = sidebar ? {
      getHostContext: () => context,
      callServerTool,
      openLink: async ({ url }) => { v.links.push(url); return {}; },
    } : null;
    if (!sidebar) {
      globalThis.BroadcastChannel = Channel;
      globalThis.fetch = native(async (path) => { v.calls.push(path); return { json: async () => ({ context: { uiLocale: locale } }) }; });
    }
    const page = new WorkbenchPage(app);
    const started = page.start();
    const { $ } = ui;
    Object.assign(ui, { page, context, started,
      button: (key, i) => [$('board'), $('bar')].map((at) => at.querySelector(`[data-mc="${key}"]${i === undefined ? '' : `[data-i="${i}"]`}`)).find(Boolean) || null,
      /** The entries of the list of pages beside the board, or of its menu, by their names. */
      rail: () => [...$('rail').querySelectorAll('[data-place]')].map((b) => b.querySelector('span').textContent),
      place: (key) => ($('rail').hidden ? ui.doc.querySelector(`#pages [data-place="${key}"]`) : $('rail').querySelector(`[data-place="${key}"]`)),
      tap: async (el) => { if (!el) throw new Error('nothing to press'); ui.click(el); await settle(); },
      size: (w) => { ui.win.innerWidth = w; ui.fire(ui.win, 'resize'); } });
    t.after(() => { page.leave(); page.bridge?.stop(); });
    await settle();
    return ui;
  };
  return v;
}
