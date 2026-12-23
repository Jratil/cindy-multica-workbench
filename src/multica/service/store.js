// Private data of the logic page. Only the store knows this file. Never persist a request,
// its text, a CLI response, a list of targets or a page of issues.
import { worktreeName, projectCheckout } from '../shared/branch.js';
import { windowsPath } from '../shared/folders.js';

const FILE = 'multica.json';
// The help scans of a CLI, by binary fingerprint, and the commands the owner has seen of
// each program. It holds names and summaries of commands and names of options only, never a
// request, a board record or a connection. A scan keeps what was read of the commands, with the
// features and the places it was made with: a new version makes all of them again
// (docs/multica-updates.md). What the owner has seen stays.
const SCAN_FILE = 'multica-cli.json';
const SCAN_VERSION = 3;
const FLAGS = ['list', 'browse', 'fields', 'search', 'get', 'comments', 'resources', 'children', 'commentStdin',
  'idempotency', 'noStart', 'assignNoStart', 'descriptionRevision', 'activeRuns', 'workflow',
  'directory', 'reply', 'resolve', 'deleteComment', 'labels', 'assign', 'create', 'cliScan', 'cliRun',
  'subscribe', 'blockers', 'properties', 'description', 'runs', 'rerun', 'cancelRun', 'usage'];

const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const matches = (v, re) => typeof v === 'string' && re.test(v);
const ref = (v) => matches(v, /^[a-f0-9]{32}$/);
const uuid = (v) => matches(v, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
const taskId = (v) => matches(v, /^[a-z0-9][a-z0-9_.:-]{0,199}$/i);
const key = (v) => matches(v, /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}-[0-9]+$/) && v.length <= 80;
const fingerprint = (v) => matches(v, /^[a-f0-9]{64}$/);
// Only an explicit null selects the CLI default. Missing or blank profiles are invalid.
const profile = (v) => v === null || (matches(v, /^[a-z0-9][a-z0-9._-]{0,127}$/i) && !v.includes('..'));
const plain = (v, max) => typeof v === 'string' && !!v.trim() && v.length <= max &&
  !/[\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u.test(v);
const directory = (v) => plain(v, 4096) && /^(?:\/|[A-Za-z]:[\\/])/.test(v) &&
  !/(?:^|[\\/])\.{1,2}(?:[\\/]|$)/.test(v);
const time = (v) => Number.isSafeInteger(v) && v > 0;
const label = (v, max) => plain(v, max) && !/(?:[a-z]:[\\/]|[~\/\\]\/|(?:^|\s)\/\S|(?:api[-_]?key|password|token|secret)\s*[:=]|bearer\s+\S)/i.test(v);

function origin(v) {
  if (!plain(v, 280) || !/^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(v)) return '';
  try {
    const u = new URL(v);
    if (u.port === '0' || u.hostname.endsWith('.') || u.hostname.includes('..')) return '';
    return u.origin;
  } catch (_) {
    return '';
  }
}

const capabilities = (flags) => Object.fromEntries(FLAGS.map((name) => [name, flags?.[name] === true]));

function check(ok) {
  if (!ok) throw Object.assign(new Error('STORE_FAILED'), { code: 'STORE_FAILED' });
}

// Rebuild each record from known fields on both boundaries. No private paths on the page.
function connection(c, internal) {
  const { id, name, web, api, profile: p, user, workspace, directory: dir, fingerprint: hash, actorId, workspaceId } = c;
  check(ref(id) && label(name, 48) && origin(web) === web && web && origin(api) === api && api &&
    profile(p) && label(user, 96) && label(workspace, 96) && record(c.capabilities) &&
    directory(dir) && fingerprint(hash) && uuid(actorId) && uuid(workspaceId));
  const out = { id, name, web, api, profile: p, user, workspace, capabilities: capabilities(c.capabilities) };
  if (internal) Object.assign(out, { directory: dir, fingerprint: hash, actorId, workspaceId });
  // The page never gets the folder. What it says and copies depends on the system, though.
  else if (windowsPath(dir)) out.windows = true;
  return out;
}

// Keep only the result of each check. The host's task object and observed
// directories never enter the view or a completed record.
const checkStates = ['unknown', 'unsupported', 'denied', 'unavailable', 'mismatch'];
function placement(value) {
  check(record(value) && [...checkStates, 'verified', 'waiting', 'inactive'].includes(value.project) &&
    [...checkStates, 'root'].includes(value.cwd));
  return { project: value.project, cwd: value.cwd };
}

function binding(b, internal) {
  const out = { id: b.id, alias: b.alias, taskId: b.taskId };
  check(ref(b.id) && label(b.alias, 60));
  if (internal && time(b.at)) out.at = b.at;
  if (b.project !== undefined) {
    check(label(b.project, 120));
    out.project = b.project;
  }
  if (b.connectionId !== undefined || b.issueId !== undefined || b.key !== undefined) {
    check(ref(b.connectionId) && uuid(b.issueId) && key(b.key));
    Object.assign(out, { connectionId: b.connectionId, issueId: b.issueId, key: b.key });
    // Only compact display identifiers, never a provider URL or issue text.
    if (Array.isArray(b.references)) out.references = b.references.slice(0, 6).filter(v =>
      typeof v?.source === 'string' && /^[a-z0-9][a-z0-9_.-]{0,63}$/i.test(v.source) &&
      typeof v.id === 'string' && /^\d{0,20}$/.test(v.id) && typeof v.key === 'string' &&
      (!v.key || /^(?:[a-z0-9][a-z0-9_-]{0,38}[-_])?\d{1,20}$/i.test(v.key)) && (v.key || v.id)
    ).map(({ source, key, id }) => ({ source, key, id }));
  }
  // One that the board started: in the project's folder, or on the branch of a checkout. A checkout made for it has a key,
  // of which the page only gets the folder.
  if (b.kind === undefined) check(b.pending === undefined && [b.worktreeBranch, b.checkoutKey, b.worktreeMode].every((v) => v === undefined));
  else {
    check(b.kind === 'task' && b.project !== undefined);
    out.kind = b.kind;
    if (internal && b.elsewhere === true) out.elsewhere = true;
    if (b.worktreeBranch === undefined) check(b.checkoutKey === undefined && b.worktreeMode === undefined && b.preparing !== true);
    else {
      check(worktreeName(b.worktreeBranch) && [undefined, 'attach', 'reuse'].includes(b.worktreeMode));
      out.worktreeBranch = b.worktreeBranch;
      if (b.worktreeMode) out.worktreeMode = b.worktreeMode;
      if (b.worktreeMode === 'reuse') check(b.checkoutKey === undefined);
      else {
        const worktreeDir = projectCheckout(b.checkoutKey, b.worktreeBranch, b.worktreeMode === 'attach');
        check(worktreeDir);
        if (internal) out.checkoutKey = b.checkoutKey;
        else out.worktreeDir = worktreeDir;
      }
    }
  }
  if (b.pending === true) {
    check((b.taskId === '' || taskId(b.taskId)) && directory(b.projectPath) && ref(b.requestKey) &&
      typeof b.preparing === 'boolean' && !(b.preparing && b.taskId));
    Object.assign(out, { pending: true, preparing: b.preparing });
    if (internal) Object.assign(out, { projectPath: b.projectPath, requestKey: b.requestKey });
  } else check(taskId(b.taskId) && b.pending === undefined && b.preparing === undefined);
  if (b.placement !== undefined) {
    check(out.kind === 'task' && taskId(out.taskId) && !out.preparing);
    out.placement = placement(b.placement);
    const confirmed = out.placement.project === 'verified' && out.placement.cwd === 'root';
    check(confirmed === !out.pending);
  }
  return out;
}

// What the owner chose for the tasks started here: the model with the name Cindy has for it, and how much a task may do without
// asking. `chat`: when a chat asks before it changes one of the owner's own issues: 'all' always, 'text' before words go out
// under the owner's name, 'none' never. Nothing here is worth losing the links for: what does not fit is left out and chosen again.
const PERMISSIONS = ['ask', 'auto', 'bypassPermissions'];
const CHAT_ASKS = ['all', 'text', 'none'];

/** One model on this computer, as Cindy's picker gives it; null for anything else. */
function route(r) {
  if (!record(r) || r.agentDeviceId !== undefined || r.modelGroup !== undefined || !['cc', 'codex', 'pi', 'acp'].includes(r.agentKind) ||
    !plain(r.providerId, 256) || !plain(r.model, 256) || typeof r.effort !== 'string' || r.effort.length > 32 ||
    (typeof r.fastMode !== 'boolean' && r.fastMode !== 'ultrafast')) return null;
  const { agentKind, providerId, model, effort, fastMode } = r;
  return { agentKind, providerId, model, effort, fastMode };
}

function choices({ task, chat }) {
  const model = route(task?.route);
  return {
    task: { permission: PERMISSIONS.includes(task?.permission) ? task.permission : 'ask',
      ...(model && { route: model, name: plain(task.name, 120) ? task.name : model.model }) },
    chat: CHAT_ASKS.includes(chat) ? chat : 'text',
  };
}

// ── What plugins with the same board tell each other (common.js) ──

/** One link. `board` stands for the connection, whose id means nothing elsewhere, `started`: that a board started the conversation. */
function commonLink(v) {
  try {
    const { board, started, issueId } = v, issue = issueId !== undefined;
    const { id, alias, taskId: task, project, key: name, references, worktreeBranch, worktreeMode, checkoutKey } = binding({ ...v, pending: undefined, preparing: undefined, placement: undefined,
      connectionId: issue ? '0'.repeat(32) : undefined, key: issue ? v.key : undefined, kind: started === true ? 'task' : undefined }, true);
    const { api, actorId, workspaceId } = issue ? board : {};
    check(!issue || (api && origin(api) === api && uuid(actorId) && uuid(workspaceId)));
    return JSON.parse(JSON.stringify({ id, at: time(v.at) ? v.at : 0, alias, taskId: task, project, ...(issue && { issueId, key: name, references, board: { api, actorId, workspaceId } }),
      ...(started === true && { started, worktreeBranch, worktreeMode, checkoutKey }) }));
  } catch { return null; }
}

/** One that was taken away. */
const commonGone = (v) => (ref(v?.id) && time(v.at) ? { id: v.id, at: v.at, gone: true } : null);
const commonTask = (v) => (PERMISSIONS.includes(v?.permission) ? choices({ task: v }).task : null);

/** What else is kept for that: when the owner chose, what was taken away, links without a connection here, and the plugins that are told. */
function commonData(v) {
  const list = (x, f) => (Array.isArray(x) ? x.map(f).filter(Boolean) : []), number = (n) => (time(n) ? n : 0);
  const peers = Object.entries(record(v?.peers) ? v.peers : {}).filter(([id, p]) => /^[\w.-]{1,256}$/.test(id) && id !== '__proto__' && ref(p?.key))
    .map(([id, p]) => [id, { key: p.key, echo: ref(p.echo) ? p.echo : '', sent: number(p.sent), heard: number(p.heard), unheard: number(p.unheard) }]);
  return { at: { task: number(v?.at?.task), chat: number(v?.at?.chat) }, gone: list(v?.gone, commonGone), apart: list(v?.apart, commonLink), peers: Object.fromEntries(peers) };
}

function normalized(data) {
  check(data.version === 1 && typeof data.enabled === 'boolean' && Array.isArray(data.connections) &&
    Array.isArray(data.bindings) && Array.isArray(data.protectedIds) && data.protectedIds.every(taskId));
  const connections = data.connections.map((c) => connection(c, true));
  const ids = new Set(connections.map((c) => c.id));
  check(ids.size === connections.length && (data.active === '' || ids.has(data.active)));
  const bindings = data.bindings.map((b) => binding(b, true));
  check(new Set(bindings.map((b) => b.id)).size === bindings.length);
  check(bindings.every((b) => !b.connectionId || ids.has(b.connectionId)));
  const protectedIds = [...new Set([...data.protectedIds, ...bindings.map((b) => b.taskId).filter(Boolean)])];
  return { version: 1, enabled: data.enabled, active: data.active, connections, bindings, protectedIds, ...choices(data), common: commonData(data.common) };
}

function view(data) {
  const { enabled, connections, bindings, active, task, chat } = data;
  return {
    ok: true, enabled, active: enabled ? active : '',
    connections: enabled ? connections.map((c) => ({
      ...connection(c, false), hasBindings: bindings.some((b) => b.connectionId === c.id),
    })) : [],
    bindings: enabled ? bindings.filter((b) => !b.connectionId || b.connectionId === active).map((b) => binding(b, false)) : [],
    task, chat,
  };
}

// Only a missing file is an empty store. An unreadable store may contain an uncertain delivery.
async function read(host) {
  try {
    const reply = await host.fs({ op: 'read', root: 'data', path: FILE });
    if (reply?.ok === false && reply.errorCode === 'NOT_FOUND') {
      return { version: 1, enabled: false, active: '', connections: [], bindings: [], protectedIds: [], ...choices({}), common: commonData() };
    }
    check(reply?.ok === true && typeof reply.content === 'string' && reply.content.length <= 2_000_000);
    return normalized(JSON.parse(reply.content));
  } catch (_) {
    check(false);
  }
}

async function write(host, data) {
  try {
    const next = normalized(data);
    const content = JSON.stringify(next);
    check(content.length <= 2_000_000);
    const reply = await host.fs({ op: 'write', root: 'data', path: FILE, content });
    check(reply?.ok === true);
    return next;
  } catch (_) {
    check(false);
  }
}

// A missing or unreadable scan file is an empty cache. The caller validates every entry.
async function readScans(host) {
  try {
    const reply = await host.fs({ op: 'read', root: 'data', path: SCAN_FILE });
    const data = reply?.ok === true && typeof reply.content === 'string' && reply.content.length <= 3_000_000 ? JSON.parse(reply.content) : null;
    const list = (v, max) => Array.isArray(v) ? v.slice(0, max) : [];
    return { scans: data?.version === SCAN_VERSION ? list(data.scans, 3) : [], seen: list(data?.seen, 6) };
  } catch (_) {
    return { scans: [], seen: [] };
  }
}

async function writeScans(host, { scans, seen }) {
  try {
    const content = JSON.stringify({ version: SCAN_VERSION, scans: scans.slice(0, 3), seen: seen.slice(0, 6) });
    if (content.length > 3_000_000) return false;
    return (await host.fs({ op: 'write', root: 'data', path: SCAN_FILE, content }))?.ok === true;
  } catch (_) {
    return false;
  }
}

export const multicaData = Object.freeze({
  read, write, view, record, plain, label, origin, profile, capabilities, fingerprint, directory, taskId, uuid, key,
  readScans, writeScans, route, PERMISSIONS, CHAT_ASKS, commonLink, commonGone, commonTask,
});
