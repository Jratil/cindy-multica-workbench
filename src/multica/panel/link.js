import { MULTICA_FREE, MULTICA_TOOL, multicaChannel } from '../shared/channel.js';
import { viewToolData } from '../shared/toolresult.js';

const CONFIRM_WAIT = 30 * 60 * 1000;
// No dialog holds these up, only the commands of other cards before them.
const FREE_WAIT = 5 * 60 * 1000;
const stale = () => ({ ok: false, error: 'STALE' });
// A lost reply to a write is not evidence that nothing was written.
const LOST = { start: 'DELIVERY_UNCERTAIN', edit: 'EDIT_UNCERTAIN', comment: 'COMMENT_UNCERTAIN', commentState: 'EDIT_UNCERTAIN',
  labels: 'EDIT_UNCERTAIN', subscribe: 'EDIT_UNCERTAIN', blocker: 'EDIT_UNCERTAIN', property: 'EDIT_UNCERTAIN',
  create: 'CREATE_UNCERTAIN', cliRun: 'RUN_UNCERTAIN', rerun: 'RUN_UNCERTAIN', cancelRun: 'RUN_UNCERTAIN', extensionRun: 'RUN_UNCERTAIN',
  areaAct: 'EDIT_UNCERTAIN' };

/** One per visit, even in a tab that the host reuses. No retries of user actions. */
export class MulticaLink {
  constructor(bridge, channel = (name) => new BroadcastChannel(name)) {
    this.bridge = bridge;
    this.nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
    this.seq = 0;
    this.closed = false;
    this.pending = new Map();
    if (!bridge.app) {
      this.ch = channel(multicaChannel(this.nonce));
      this.ch.onmessage = ({ data }) => {
        if (data && this.pending.has(data.seq)) this.pending.get(data.seq)(data.result);
      };
    }
    this.ready = this.begin();
  }

  begin() {
    return this.ch
      ? this.bridge.request('mc-begin', { nonce: this.nonce }, 15000)
      : this.sidebar('begin', {}, 15000);
  }

  envelope(op, payload) {
    return { viewId: this.bridge.viewId, nonce: this.nonce, seq: ++this.seq, op, payload };
  }

  async sidebar(op, payload, timeout) {
    try {
      const r = await this.bridge.app.callServerTool({ name: MULTICA_TOOL, arguments: this.envelope(op, payload) }, { timeout, maxTotalTimeout: timeout });
      return viewToolData(r);
    } catch {
      // A lost response is not evidence that a dispatch was rejected.
      return { ok: false, error: LOST[op] || 'UNSUPPORTED' };
    }
  }

  async request(op, payload = {}) {
    if (this.closed) return stale();
    if (!this.ready && op === 'state') this.ready = this.begin();
    const ready = await this.ready;
    if (this.closed) return stale();
    if (!ready?.ok) {
      this.ready = null;
      return ready || { ok: false, error: 'UNSUPPORTED' };
    }
    const wait = ['state', 'links', 'select', 'glance'].includes(op) ? 20000 : MULTICA_FREE.includes(op) ? FREE_WAIT : CONFIRM_WAIT;
    if (!this.ch) {
      const result = await this.sidebar(op, payload, wait);
      if (op === 'state' && !result?.ok) this.ready = null;
      return this.closed ? stale() : result;
    }
    const args = this.envelope(op, payload);
    return new Promise((resolve) => {
      const done = (r) => {
        clearTimeout(timer);
        this.pending.delete(args.seq);
        if (op === 'state' && !r?.ok) this.ready = null;
        resolve(r);
      };
      const timer = setTimeout(() => done({ ok: false, error: LOST[op] || 'TIMEOUT' }), wait);
      this.pending.set(args.seq, done);
      try { this.ch.postMessage(args); } catch { done(stale()); }
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const done of this.pending.values()) done(stale());
    if (this.ch) {
      try { this.ch.postMessage(this.envelope('end', {})); } catch { /* already gone */ }
      this.ch.close();
    } else {
      this.sidebar('end', {}, 5000);
    }
  }
}
