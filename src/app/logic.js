// The logic page: it runs the board's service (multica/service/service.js) for the pages and for the two chat tools, and says
// how the linked Cindy tasks are doing while a page is on show.
import { MulticaRouter, MULTICA_TOOL } from '../multica/shared/channel.js';
import { BOARD_READ, BOARD_WRITE, runBoardTool } from '../multica/service/agent.js';
import { MulticaService } from '../multica/service/service.js';
import { isObj } from '../shared/util.js';
import { HELLO_MS, PAGE_CHANNEL, PAGE_TOOL } from './names.js';

const MAX_VIEWS = 16;
const TASKS_MS = 5000; // the linked tasks are looked at this often while a page is on show
const TASKS_REST_MS = 60000; // and this long not after Cindy could not say
const STATES = ['running', 'awaiting', 'error', 'done', 'idle'];
const isId = (v) => typeof v === 'string' && /^[\w-]{1,80}$/.test(v);

export class WorkbenchLogic {
  // `wait` is kept on this object, and a browser's own setTimeout refuses to be called as another object's method.
  constructor(host, channel, { now = Date.now, wait = (fn, ms) => setTimeout(fn, ms), multicaChannel } = {}) {
    Object.assign(this, { host, channel, now, wait });
    this.views = new Map(); // a page's id → { visible, at }
    // What the pages hear: `rev` with another connection or other links, by the page `source`; `boardRevision` when a chat changed the
    // board; `links` when links or choices came from another plugin.
    Object.assign(this, { rev: 0, boardRevision: 0, links: 0, source: '', tasks: {}, restUntil: 0, timer: null });
    this.board = new MulticaService({ host, now, share: { self: 'multica-workbench', heard: () => {
      this.links++;
      this.tell();
    } } });
    this.router = new MulticaRouter(this.board, (id) => this.present(id), multicaChannel, (id) => {
      this.source = id;
      this.rev++;
      this.tell();
    });
  }

  // ── The pages ──

  /** Whether a page is still there: one that closed without a goodbye is silent. */
  present(id) {
    const view = this.views.get(id);
    return Boolean(view) && this.now() - view.at < (view.visible ? HELLO_MS.visible * 6 : HELLO_MS.hidden * 2.5);
  }

  hello(id, visible) {
    if (!this.views.has(id)) {
      for (const old of [...this.views.keys()]) if (!this.present(old)) this.bye(old);
      if (this.views.size >= MAX_VIEWS) return;
    }
    this.views.set(id, { visible: visible !== false, at: this.now() });
    this.watch();
  }

  bye(id) {
    this.router.leave(id);
    this.views.delete(id);
  }

  get news() {
    return { rev: this.rev, boardRevision: this.boardRevision, links: this.links, source: this.source, tasks: this.tasks };
  }

  tell() { this.channel.postMessage({ type: 'news', news: this.news }); }

  /** A message of a page in the full view. */
  async onMessage(m) {
    if (!isObj(m) || !isId(m.viewId)) return;
    if (m.type === 'hello') {
      const known = this.views.has(m.viewId);
      this.hello(m.viewId, m.visible);
      if (!known) this.tell();
    } else if (m.type === 'bye') this.bye(m.viewId);
    else if (typeof m.reqId === 'string' && m.reqId.length <= 200) {
      const result = m.type === 'mc-begin' ? await this.router.handle({ op: 'begin', viewId: m.viewId, nonce: m.nonce }, 'channel') :
        m.type === 'open' ? await this.open(m.id) : { ok: false, error: 'UNSUPPORTED' };
      this.channel.postMessage({ type: 'result', reqId: m.reqId, result });
    }
  }

  /** What the page in the sidebar asks with PAGE_TOOL. */
  async onPage({ op, viewId, visible, id }) {
    if (!isId(viewId)) return { ok: false, error: 'INVALID_PARAMS' };
    if (op === 'hello') {
      this.hello(viewId, visible);
      return { ok: true, news: this.news };
    }
    if (op === 'bye') {
      this.bye(viewId);
      return { ok: true };
    }
    return op === 'open' ? this.open(id) : { ok: false, error: 'INVALID_PARAMS' };
  }

  // ── The linked tasks ──

  get linked() {
    if (!this.board.enabled) return [];
    const { bindings, active } = this.board.data;
    return bindings.filter((b) => !b.connectionId || b.connectionId === active).map((b) => this.board.receivedTask(b)).filter(Boolean);
  }

  /** Looks at them now and again while a page is on show, and tells the pages when one is doing something else. */
  watch() {
    if (this.timer) return;
    this.timer = this.wait(async () => {
      this.timer = null;
      const shown = [...this.views].some(([id, view]) => view.visible && this.present(id));
      if (!shown) return; // the next hello starts it again
      await this.board.meet();
      await this.look();
      this.watch();
    }, TASKS_MS);
  }

  async look() {
    const ids = this.linked.slice(0, 200), ask = this.host.observe?.sessionStatus;
    if (this.now() < this.restUntil) return;
    let tasks = {};
    if (ids.length && typeof ask === 'function') {
      try {
        const { sessions } = await ask({ sessionIds: ids });
        tasks = Object.fromEntries(sessions.filter((x) => ids.includes(x.id) && STATES.includes(x.status)).map((x) => [x.id, x.status]));
      } catch {
        this.restUntil = this.now() + TASKS_REST_MS;
      }
    }
    if (JSON.stringify(tasks) === JSON.stringify(this.tasks)) return;
    this.tasks = tasks;
    this.tell();
  }

  /** Opens a linked task in Cindy, and nothing else: one the plugin started by its own right, another as the conversation it is. */
  async open(id) {
    if (!this.linked.includes(id)) return { ok: false, error: 'STALE' };
    const { tasks, observe } = this.host;
    try {
      if (this.board.ownsProjectTask(id) && typeof tasks?.open === 'function') {
        try {
          if ((await tasks.open({ taskId: id }))?.opened === true) return { ok: true };
        } catch { /* not one of the plugin's own any more: as a conversation */ }
      }
      if (typeof observe?.openSession !== 'function') return { ok: false, error: 'UNSUPPORTED' };
      const result = await observe.openSession({ sessionId: id });
      return result?.ok === false || result?.opened === false ? { ok: false, error: 'TARGET_UNAVAILABLE' } : { ok: true };
    } catch (e) {
      return { ok: false, error: e?.code || 'TARGET_UNAVAILABLE' };
    }
  }

  // ── The tools ──

  async onToolCall({ tool, args, callId }) {
    if (tool === BOARD_READ || tool === BOARD_WRITE) {
      return runBoardTool(this.board, tool, args, callId, (revoked) => {
        // The account is another one: what the pages show is over. A change of the board only tells them to look again.
        if (revoked) {
          this.source = '';
          this.rev++;
        } else this.boardRevision++;
        this.tell();
      });
    }
    const data = tool === MULTICA_TOOL ? await this.router.handle(args, 'app', callId) : tool === PAGE_TOOL && isObj(args) ? await this.onPage(args) : null;
    if (!data) return { ok: false, errorCode: 'UNKNOWN_TOOL', message: `Unknown tool ${String(tool).slice(0, 40)}` };
    return { ok: true, result: { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] } };
  }

  /** A message of Cindy's. A tool call is always answered. */
  async onHostMessage(m) {
    if (m?.type !== 'tool-call') return;
    let out;
    try {
      out = await this.onToolCall(m);
    } catch {
      out = { ok: false, errorCode: 'TOOL_FAILED', message: 'Something went wrong in Multica Workbench. Please try again.' };
    }
    const { callId } = m;
    try {
      await this.host.send(out.ok ? { type: 'tool-result', callId, ok: true, result: out.result } :
        { type: 'tool-result', callId, ok: false, errorCode: out.errorCode, message: out.message });
    } catch { /* the call is gone */ }
  }
}

export function startWorkbench() {
  const channel = new BroadcastChannel(PAGE_CHANNEL);
  const logic = new WorkbenchLogic(cindy, channel);
  channel.onmessage = ({ data }) => logic.onMessage(data);
  cindy.onHostMessage((m) => logic.onHostMessage(m));
  return logic;
}
