// Only the initial handshake goes over the plugin's own broadcast channel. A main view
// gets a short-lived return channel; the title-bar view uses the app-only tool.
// Neither transport grants authority: the service checks each operation again.
export const MULTICA_TOOL = 'multica_page';
export const MULTICA_OPS = Object.freeze(['begin', 'end', 'state', 'toggle', 'detect', 'pick', 'probe', 'test', 'save', 'select', 'remove', 'list', 'search', 'detail', 'section', 'edit', 'comment', 'targets', 'project', 'verifyProject', 'bind', 'start', 'taskModel', 'taskPermission', 'chatAsk', 'unbind', 'links', 'glance',
  'directory', 'commentState', 'labels', 'create', 'cliScan', 'cliHelp', 'cliRun', 'cliSeen',
  'subscribe', 'blocker', 'property', 'runs', 'runMessages', 'rerun', 'cancelRun', 'usage',
  'extensions', 'extensionPick', 'extensionAdd', 'extensionLater', 'extensionSwitch', 'extensionRemove', 'extensionSettings',
  'extensionIssue', 'extensionKeep', 'extensionQuery', 'extensionBoard', 'extensionPlan', 'extensionRun',
  'areaInfo', 'areaRead', 'areaAct']);
// These run next to the board's own operations. They take no turn from them and end no read of them.
export const MULTICA_FREE = Object.freeze(['links', 'glance', 'extensions', 'extensionAdd', 'extensionLater', 'extensionSwitch', 'extensionRemove',
  'extensionSettings', 'extensionIssue', 'extensionKeep', 'extensionQuery', 'extensionPlan', 'cliSeen']);

export function multicaChannel(nonce) {
  return 'multica-page-' + nonce;
}

const refused = (error) => ({ ok: false, error });
const valid = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(s);
export const multicaAccessLost = code => ['CLI_CHANGED', 'ACTOR_CHANGED', 'SCOPE_MISMATCH',
  'AUTH_REQUIRED', 'PERMISSION_DENIED', 'ROUTE_UNVERIFIED'].includes(code);

export class MulticaRouter {
  constructor(service, present, channel = (name) => new BroadcastChannel(name), changed = () => {}) {
    this.service = service;
    this.changed = changed;
    this.present = present;
    this.channel = channel;
    this.pages = new Map();
  }

  leave(id) {
    this.service.forget?.(id);
    const page = this.pages.get(id);
    this.pages.delete(id);
    if (page?.ch) page.ch.close();
  }

  async handle(args, source, callId) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) return refused('INVALID_PARAMS');
    const { op, viewId, nonce, seq, payload = {} } = args;
    if (!valid(viewId) || !valid(nonce) || nonce.length < 16 || !MULTICA_OPS.includes(op)) return refused('INVALID_PARAMS');
    if (!this.present(viewId)) return refused('STALE');
    if (op === 'begin') {
      this.leave(viewId);
      const page = { nonce, source, seq: 0, turn: 0 };
      if (source === 'channel') {
        const ch = this.channel(multicaChannel(nonce));
        page.ch = ch;
        ch.onmessage = async ({ data }) => {
          if (!data || data.viewId !== viewId || data.nonce !== nonce || data.op === 'begin') return;
          const result = await this.handle(data, 'channel');
          if (this.pages.get(viewId) === page) ch.postMessage({ seq: data.seq, result });
        };
      }
      this.pages.set(viewId, page);
      return { ok: true };
    }
    const page = this.pages.get(viewId);
    if (!page || page.nonce !== nonce || page.source !== source) return refused('STALE');
    if (op === 'end') {
      this.leave(viewId);
      return { ok: true };
    }
    if (!Number.isSafeInteger(seq) || seq <= page.seq || !payload || typeof payload !== 'object' || Array.isArray(payload)) return refused('INVALID_PARAMS');
    page.seq = seq;
    // A new request from this visit supersedes a scan or abandoned board read.
    // It must never cancel or retry a task delivery.
    if (!MULTICA_FREE.includes(op)) page.turn = seq;
    const live = () => this.pages.get(viewId) === page && this.present(viewId) &&
      (!['detect', 'list', 'search', 'detail', 'section', 'directory', 'cliScan', 'cliHelp', 'runs', 'runMessages', 'usage', 'extensionBoard',
        'areaInfo', 'areaRead'].includes(op) || page.turn === seq);
    try {
      // Both transports belong to the plugin's page, so the service treats the
      // request as the person's own click rather than a chat tool's call.
      const result = await this.service.run(op, payload, { viewId, callId, live, page: true });
      const changed = ['toggle', 'select', 'remove', 'save', 'edit', 'comment', 'start', 'bind', 'unbind', 'verifyProject',
        'commentState', 'labels', 'create', 'cliRun', 'subscribe', 'blocker', 'property', 'rerun', 'cancelRun', 'areaAct'].includes(op) ||
        (op === 'extensionRun' && result?.board === true);
      const revoked = ['list', 'search', 'detail', 'section', 'edit', 'comment', 'start', 'bind',
        'directory', 'commentState', 'labels', 'create', 'cliRun', 'subscribe', 'blocker', 'property', 'runs', 'runMessages',
        'rerun', 'cancelRun', 'usage', 'extensionBoard', 'extensionRun', 'areaRead', 'areaAct'].includes(op) &&
        multicaAccessLost(result?.boardError || result?.error);
      const refresh = result?.ok || ['STALE', 'COMMENT_UNCERTAIN', 'DELIVERY_UNCERTAIN', 'EDIT_UNCERTAIN',
        'WORKTREE_SETUP', 'PROJECT_UNVERIFIED', 'CREATE_UNCERTAIN', 'RUN_UNCERTAIN'].includes(result?.error);
      // Other windows only need the revision, never a private response or identity.
      if (revoked || (changed && refresh)) this.changed(viewId);
      // An unclear end of a write is passed on even when the visit no longer counts as present, as after the
      // computer slept: STALE would tell it that nothing was done.
      return live() || String(result?.error).endsWith('_UNCERTAIN') ? result : refused('STALE');
    } catch {
      return refused('UNKNOWN');
    }
  }
}
