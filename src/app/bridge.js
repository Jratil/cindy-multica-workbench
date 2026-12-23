// How a page reaches the logic page (logic.js). The full view shares an origin with it and talks over a BroadcastChannel. The
// page in Cindy's sidebar has an origin of its own and calls the app-only tool PAGE_TOOL instead. Both have the same face:
// `ready` settles once the logic page answered, `onNews(news)` hears what changed, request() asks, stop() says goodbye.
import { viewToolData } from '../multica/shared/toolresult.js';
import { HELLO_MS, PAGE_CHANNEL, PAGE_TOOL } from './names.js';

const newId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const onShow = () => document.visibilityState !== 'hidden';

export class ChannelBridge {
  constructor(onNews) {
    this.viewId = newId();
    this.pending = new Map();
    this.ready = new Promise((resolve) => { this.answered = resolve; });
    this.ch = new BroadcastChannel(PAGE_CHANNEL);
    this.ch.onmessage = ({ data }) => {
      if (!data || typeof data !== 'object') return;
      if (data.type === 'news') {
        this.answered();
        onNews(data.news);
      } else if (data.type === 'result') this.pending.get(data.reqId)?.(data.result);
    };
  }

  /** Wakes the logic page and says hello until it answers: it may still be starting. */
  start() {
    const wake = () => fetch('/wake').catch(() => {});
    let tries = 0, up = false;
    this.ready.then(() => { up = true; });
    const again = () => {
      if (up || this.stopped) return;
      if (tries++ % 8 === 0) wake();
      this.hello();
      setTimeout(again, tries < 40 ? 400 : 5000);
    };
    again();
  }

  hello() {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hello(), onShow() ? HELLO_MS.visible : HELLO_MS.hidden);
    this.ch.postMessage({ type: 'hello', viewId: this.viewId, visible: onShow() });
  }

  request(type, payload = {}, timeout = 15000) {
    const reqId = `${this.viewId}:${newId()}`;
    return new Promise((resolve) => {
      const done = (result) => {
        clearTimeout(timer);
        this.pending.delete(reqId);
        resolve(result);
      };
      const timer = setTimeout(() => done({ ok: false, error: 'TIMEOUT' }), timeout);
      this.pending.set(reqId, done);
      this.ch.postMessage({ type, reqId, viewId: this.viewId, ...payload });
    });
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.ch.postMessage({ type: 'bye', viewId: this.viewId });
    this.ch.close();
  }
}

export class ToolBridge {
  /** `app`: the connected App of the MCP Apps SDK. */
  constructor(app, onNews) {
    this.app = app;
    this.onNews = onNews;
    this.viewId = newId();
    this.ready = new Promise((resolve) => { this.answered = resolve; });
  }

  start() { this.hello(); }

  async call(op, payload = {}, timeout = 15000) {
    return viewToolData(await this.app.callServerTool({ name: PAGE_TOOL, arguments: { op, viewId: this.viewId, ...payload } }, { timeout }));
  }

  async hello() {
    if (this.stopped || this.asking) return;
    clearTimeout(this.timer);
    this.asking = true;
    try {
      const { news } = await this.call('hello', { visible: onShow() });
      if (this.stopped) return;
      this.answered();
      this.onNews(news);
    } catch { /* the logic page may still be starting: asked again below */ }
    this.asking = false;
    if (!this.stopped) this.timer = setTimeout(() => this.hello(), onShow() ? HELLO_MS.visible : HELLO_MS.hidden);
  }

  async request(type, payload, timeout) {
    try {
      return await this.call(type, payload, timeout);
    } catch (e) {
      return { ok: false, error: e?.code || 'TOOL_FAILED' };
    }
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.call('bye', {}, 5000).catch(() => {});
  }
}
