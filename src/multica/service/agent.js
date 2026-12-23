// Public chat tools have their own short-lived views. They cannot call page
// setup, change accounts, start tasks, run CLI commands, or supply executable
// paths or CLI flags.
import { multicaData } from './store.js';
import { multicaAccessLost } from '../shared/channel.js';
import { issueFields } from '../shared/fields.js';
import { boardHref } from '../shared/markdown.js';

export const BOARD_READ = 'multica_read';
export const BOARD_WRITE = 'multica_update';

const PREFIX = '@board:';
const ref = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const only = (obj, keys) => Object.keys(obj).every(k => keys.includes(k));
const fail = error => ({ ok: false, error });
const invalid = () => fail('INVALID_PARAMS');
const content = text => typeof text === 'string' ? text
  .replace(/<!--[^]*?(?:-->|$)/g, '')
  .replace(/https?:\/\/[^\s<>"']+/gi, url => boardHref(url) ? url : '…') : text;
// Writes a chat tool may make. The service asks the owner natively where that is due.
const CHANGES = ['comment', 'commentAction', 'labels', 'create', 'fields', 'description', 'subscribe', 'blocker', 'property', 'rerun', 'cancelRun'];
const WRITES = ['edit', 'comment', 'commentState', 'labels', 'create', 'subscribe', 'blocker', 'property', 'rerun', 'cancelRun'];
const PICKS = ['assigneeId', 'assigneeKind', 'startRun', 'unassign'];
const CREATE = ['title', 'description', 'status', 'priority', 'assigneeId', 'assigneeKind', 'startRun', 'projectId', 'due', 'labels'];
const PROPERTY = ['propertyId', 'propertyValue', 'propertyValues', 'unsetProperty'];
// Reads of a reviewed issue's agent runs, one run's messages and token usage.
const RUN_READS = ['runs', 'runMessages', 'usage'];
// At most this many run messages, each this long, go to the chat per read; `since` continues.
const MESSAGES = 80, MESSAGE_TEXT = 1600;
function summary(issue) {
  const { key, title, status, priority, project, mine, updated } = issue;
  return { key, title: content(title), status, priority, project, mine, updated };
}

// Extras of an issue for the chat: IDs a change needs, text as data.
const dependencyView = deps => deps && {
  blockedBy: deps.blockedBy.map(({ key, title, status, derived }) => ({ key, title: content(title), status, ...(derived && { derived }) })),
  blocking: deps.blocking.map(({ key, title, status }) => ({ key, title: content(title), status })),
};
const propertyView = ({ id, name, type, value, display }) => ({ id, name, type,
  value: typeof value === 'string' ? content(value) : value, display: content(display) });
const runView = ({ id, agent, status, started, finished, ms, error }) => ({ id, agent, status, ...(started ? { started } : {}),
  ...(finished ? { finished } : {}), ...(ms !== undefined ? { ms } : {}), ...(error ? { error: content(error) } : {}) });

function report(result) {
  const data = result.ok ? { ...result, untrustedBoardData: true } : result;
  return { ok: true, result: { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] } };
}

function newRef() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

// Keep a handful of reviewed issues. A token is a selection, never authority:
// writes reuse the same version, identity and native confirmation checks as the UI.
export async function runBoardTool(service, tool, args, callId, changed) {
  if (!callId || !multicaData.record(args) || ![BOARD_READ, BOARD_WRITE].includes(tool) ||
      (args.lang !== undefined && !['zh', 'en'].includes(args.lang))) return report(invalid());
  const writing = tool === BOARD_WRITE;
  if (writing) await service.meet(); // whether to ask may have been decided in another plugin
  if (writing && !ref(args.review)) return report(invalid());
  const token = writing ? args.review : newRef();
  const viewId = PREFIX + token;
  const source = { viewId, live: () => true, callId, readOnly: true };
  let keep = false;
  const request = async (op, data) => {
    const result = await service.run(op, { ...data, lang: args.lang || 'zh' }, source);
    if (multicaAccessLost(result.error)) changed?.(true);
    else if (WRITES.includes(op) &&
        (result.ok || ['STALE', 'EDIT_UNCERTAIN', 'COMMENT_UNCERTAIN', 'CREATE_UNCERTAIN', 'RUN_UNCERTAIN'].includes(result.error))) changed?.(false);
    return result;
  };
  // An issue found by key in a view of its own, so the reviewed issue stays selected.
  const find = async key => {
    const lookup = PREFIX + newRef();
    const ask = (op, data) => service.run(op, { ...data, lang: args.lang || 'zh' }, { ...source, viewId: lookup });
    try { return await findIssue(ask, key); }
    finally { service.forget(lookup); }
  };
  if (writing) {
    // A new top-level issue needs a directory review instead of an issue review.
    if (args.key === undefined && Object.hasOwn(args, 'create')) {
      const directory = service.consumeDirectoryReview(viewId);
      if (!directory) return report(fail('STALE'));
      try { return report(await createIssue(directory.connectionId, null, args, request)); }
      finally { service.forget(viewId); }
    }
    const seen = service.consumeReview(viewId, args.key);
    if (!seen) return report(fail('STALE'));
    try { return report(await updateIssue(seen, args, request, find)); }
    finally { service.forget(viewId); }
  }
  try {
    const state = await request('state', {});
    if (!state.ok) return report(state);
    if (!state.enabled) return report(fail('DISABLED'));
    const connection = state.connections.find(c => c.id === state.active);
    if (!connection) return report(fail('NO_CONNECTION'));
    const { action, query, offset = 0 } = args;
    const connectionId = connection.id;
    const context = { workspace: connection.workspace, account: connection.user };
    if (['mine', 'workspace', 'search'].includes(action)) {
      const search = action === 'search';
      if (!only(args, ['action', 'lang', search ? 'query' : 'offset'])) return report(invalid());
      const page = search ? await request('search', { connectionId, query, closed: true }) :
        await request('list', { connectionId, offset, ...(action === 'workspace' ? { scope: 'workspace' } : {}) });
      if (!page.ok) return report(page);
      return report({ ok: true, ...context, items: page.items.map(summary), truncated: page.truncated,
        nextOffset: page.hasMore ? page.nextOffset : undefined });
    }
    if (action === 'directory') {
      if (!only(args, ['action', 'lang'])) return report(invalid());
      const lists = await request('directory', { connectionId });
      if (!lists.ok) return report(lists);
      const view = service.views.get(viewId);
      if (!view) return report(fail('STALE'));
      const older = [...service.views].filter(([id, v]) => id.startsWith(PREFIX) && v.review);
      while (older.length >= 8) service.forget(older.shift()[0]);
      view.review = '@directory';
      view.directory = { connectionId, at: service.now() };
      keep = true;
      const { members, agents, squads, labels, projects, properties, partial } = lists;
      return report({ ok: true, ...context, members, agents, squads, labels, projects, properties: properties || [], partial: partial === true,
        canCreate: !!connection.capabilities.create, review: token });
    }
    if (action === 'cliScan') {
      if (!only(args, ['action', 'lang', 'query']) || (query !== undefined && typeof query !== 'string')) return report(invalid());
      const scan = await request('cliScan', { connectionId });
      if (!scan.ok) return report(scan);
      const words = (query || '').trim().toLowerCase();
      const matches = words ? scan.nodes.filter(n => n.path.includes(words) || n.summary.toLowerCase().includes(words))
        .slice(0, 40).map(({ path, summary, leaf, kind, uses }) => ({ path, summary, leaf, kind, ...(uses ? { uses } : {}) })) : undefined;
      return report({ ok: true, version: scan.version, built: scan.built, partial: scan.partial,
        commands: scan.nodes.filter(n => n.leaf).length, features: scan.features, matches });
    }
    if (action === 'cliHelp') {
      if (!only(args, ['action', 'lang', 'path']) || typeof args.path !== 'string') return report(invalid());
      let help = await request('cliHelp', { connectionId, path: args.path });
      // Help is offered for scanned commands. Scan once, then ask again.
      if (help.error === 'STALE') {
        const scan = await request('cliScan', { connectionId });
        if (!scan.ok) return report(scan);
        help = await request('cliHelp', { connectionId, path: args.path });
      }
      return report(help);
    }
    const allowed = ['action', 'lang', 'key', 'link', ...(action === 'runMessages' ? ['runId', 'since'] : [])];
    if (!['issue', 'activity', 'members', 'projects', ...RUN_READS].includes(action) ||
        !only(args, allowed) || Object.hasOwn(args, 'link') === Object.hasOwn(args, 'key')) return report(invalid());
    if (action === 'runMessages' && (typeof args.runId !== 'string' ||
        (args.since !== undefined && (!Number.isSafeInteger(args.since) || args.since < 0)))) return report(invalid());
    let target;
    if (Object.hasOwn(args, 'link')) {
      if (!ref(args.link)) return report(invalid());
      target = state.bindings.find(b => b.id === args.link && b.connectionId === connectionId && !b.pending);
      if (!target) return report(fail('LINK_UNAVAILABLE'));
    } else {
      if (!multicaData.key(args.key)) return report(invalid());
      const match = b => b.key?.toLowerCase() === args.key.toLowerCase();
      target = state.bindings.find(b => !b.pending && b.connectionId === connectionId && match(b));
      if (!target) {
        const page = connection.capabilities.search ?
          await request('search', { connectionId, query: args.key, closed: true }) :
          await request('list', { connectionId, offset: 0, ...(connection.capabilities.browse ? { scope: 'workspace' } : {}) });
        if (!page.ok) return report(page);
        const matches = page.items.filter(match);
        if (matches.length !== 1) return report(fail(matches.length ? 'AMBIGUOUS_ISSUE' : 'ISSUE_NOT_FOUND'));
        target = { issueId: matches[0].id, key: matches[0].key };
      }
    }
    const ids = { connectionId, issueId: target.issueId };
    const detail = await request('detail', target.id ? { ...ids, bindingId: target.id } : ids);
    if (!detail.ok) return report(detail);
    if (detail.issue.key !== target.key) return report(fail('SCOPE_MISMATCH'));
    if (RUN_READS.includes(action)) {
      const result = await request(action, action === 'runMessages' ?
        { ...ids, runId: args.runId, ...(args.since !== undefined ? { since: args.since } : {}) } : ids);
      if (!result.ok) return report(result);
      if (action === 'runs') return report({ ok: true, ...context, key: target.key, runs: result.runs.map(runView) });
      if (action === 'usage') return report({ ok: true, ...context, key: target.key, usage: result.usage });
      const messages = result.messages.slice(0, MESSAGES).map(m => ({ seq: m.seq, kind: m.kind, at: m.at,
        text: content(m.text).slice(0, MESSAGE_TEXT), truncated: m.text.length > MESSAGE_TEXT || undefined }));
      return report({ ok: true, ...context, key: target.key, runId: args.runId.toLowerCase(), messages,
        more: result.more === true || result.messages.length > messages.length });
    }
    if (action !== 'issue') {
      const result = await request('section', { ...ids, section: action });
      if (!result.ok) return report(result);
      return report({ ...result, ...context, key: target.key });
    }
    const thread = detail.deferred ? await request('detail', { ...ids, discussion: true }) : detail;
    if (!thread.ok && !['TIMEOUT', 'BUSY', 'UNKNOWN'].includes(thread.error)) return report(thread);
    const issue = { ...detail.issue, ...thread.issue };
    const comments = (thread.comments || []).slice(-12).map(c => ({
      ...(c.id ? { id: c.id } : {}), ...(c.parentId ? { parentId: c.parentId } : {}), ...(c.resolved ? { resolved: true } : {}),
      ...(c.mine ? { mine: true } : {}), author: c.author, created: c.created, body: content(c.body)?.slice(0, 1600),
      truncated: c.truncated || c.body?.length > 1600,
    }));
    const view = service.views.get(viewId);
    if (!view?.issue || view.issue.id !== ids.issueId) return report(fail('STALE'));
    const older = [...service.views].filter(([id, v]) => id.startsWith(PREFIX) && v.review);
    while (older.length >= 8) service.forget(older.shift()[0]);
    view.review = issue.key;
    keep = true;
    const caps = connection.capabilities;
    return report({ ok: true, ...context, issue: { ...summary(issue), body: content(issue.body), facts: issue.facts,
      creator: issue.creator, assignee: issue.assignee, references: issue.references, labels: issue.labels,
      subscribers: thread.subscribers, dependencies: dependencyView(thread.dependencies), properties: thread.properties?.map(propertyView) },
      comments, partial: Boolean(detail.partial || !thread.ok || thread.partial || thread.moreComments ||
        thread.comments?.length > comments.length), editable: detail.editable, canComment: !!(caps.comments && caps.commentStdin),
      can: { reply: !!caps.reply, resolve: !!caps.resolve, deleteComment: !!caps.deleteComment, labels: !!caps.labels,
        assign: !!caps.assign, create: !!caps.create, description: !!caps.description, subscribe: !!caps.subscribe,
        blockers: !!caps.blockers, properties: !!caps.properties, runs: !!caps.runs, rerun: !!caps.rerun,
        cancelRun: !!caps.cancelRun, usage: !!caps.usage },
      review: token });
  } finally {
    if (!keep) service.forget(viewId);
  }
}

// Exactly one kind of change per call. Field edits may be combined.
function changeOf(args) {
  const kinds = [];
  const has = (...keys) => keys.some(k => Object.hasOwn(args, k));
  if (has('comment')) kinds.push('comment');
  if (has('commentAction', 'commentId')) kinds.push('commentAction');
  if (has('addLabels', 'removeLabels')) kinds.push('labels');
  if (has('create')) kinds.push('create');
  if (has(...Object.keys(issueFields), ...PICKS)) kinds.push('fields');
  if (has('description')) kinds.push('description');
  if (has('subscribe', 'subscriberId', 'subscriberKind')) kinds.push('subscribe');
  if (has('addBlocker', 'removeBlocker')) kinds.push('blocker');
  if (has(...PROPERTY)) kinds.push('property');
  if (has('rerun')) kinds.push('rerun');
  if (has('cancelRunId')) kinds.push('cancelRun');
  return kinds.length === 1 && CHANGES.includes(kinds[0]) ? kinds[0] : '';
}

// One issue of the active board by its exact key: a search, or the first page
// of the workspace where the CLI cannot search.
async function findIssue(ask, key) {
  const state = await ask('state', {});
  if (!state.ok) return state;
  const connection = state.connections.find(c => c.id === state.active);
  if (!connection) return fail('NO_CONNECTION');
  const connectionId = connection.id;
  const page = connection.capabilities.search ? await ask('search', { connectionId, query: key, closed: true }) :
    await ask('list', { connectionId, offset: 0, ...(connection.capabilities.browse ? { scope: 'workspace' } : {}) });
  if (!page.ok) return page;
  const matches = page.items.filter(item => item.key.toLowerCase() === key.toLowerCase());
  return matches.length === 1 ? { ok: true, id: matches[0].id, key: matches[0].key } :
    fail(matches.length ? 'AMBIGUOUS_ISSUE' : 'ISSUE_NOT_FOUND');
}

// A property value from the chat in its definition's form: a number, true or
// false, or a list for a multi-value property. The service checks it again.
function propertyValueOf(definition, args) {
  if (args.unsetProperty !== undefined) return args.unsetProperty === true ? { value: null } : null;
  const multi = ['multi_select', 'multi_actor'].includes(definition.type);
  if (Object.hasOwn(args, 'propertyValues')) {
    const list = args.propertyValues;
    return multi && Array.isArray(list) && list.every(v => typeof v === 'string') ? { value: list } : null;
  }
  const text = args.propertyValue;
  if (typeof text !== 'string') return null;
  if (multi) return { value: [text] };
  if (definition.type === 'checkbox') return text === 'true' || text === 'false' ? { value: text === 'true' } : null;
  if (definition.type === 'number') return /^-?\d{1,15}(?:\.\d{1,15})?$/.test(text.trim()) ? { value: Number(text.trim()) } : null;
  return { value: text };
}

async function createIssue(connectionId, parent, args, request) {
  const spec = args.create;
  if (!multicaData.record(spec) || !only(spec, CREATE) || typeof spec.title !== 'string') return invalid();
  const payload = { connectionId, title: spec.title };
  for (const key of ['description', 'status', 'priority', 'due', 'labels']) if (spec[key] !== undefined) payload[key] = spec[key];
  if (spec.projectId !== undefined) payload.project = spec.projectId;
  if (spec.assigneeId !== undefined || spec.assigneeKind !== undefined) {
    payload.assignee = { kind: spec.assigneeKind, id: spec.assigneeId };
    payload.start = spec.startRun === true;
  } else if (spec.startRun !== undefined) return invalid();
  if (parent) payload.parentId = parent.id;
  const reply = await request('create', payload);
  return reply.ok ? { ok: true, issue: summary(reply.issue), ...(reply.partial ? { partial: true } : {}) } : reply;
}

async function updateIssue(seen, args, request, find) {
  if (!seen || seen.key !== args.key) return fail('STALE');
  const ids = { connectionId: seen.connectionId, issueId: seen.id };
  const common = ['key', 'review', 'lang'];
  const kind = changeOf(args);
  if (kind === 'description') {
    if (!only(args, [...common, 'description']) || typeof args.description !== 'string' || !args.description.trim()) return invalid();
    const reply = await request('edit', { ...ids, updated: seen.updated, field: 'description', value: args.description });
    return reply.ok ? { ok: true, issue: summary(reply.issue), changed: ['description'] } : reply;
  }
  if (kind === 'subscribe') {
    if (!only(args, [...common, 'subscribe', 'subscriberId', 'subscriberKind']) || !['add', 'remove'].includes(args.subscribe) ||
        (args.subscriberId !== undefined && typeof args.subscriberId !== 'string') ||
        (args.subscriberKind !== undefined && args.subscriberId === undefined)) return invalid();
    const reply = await request('subscribe', { ...ids, action: args.subscribe, ...(args.subscriberId !== undefined ? { userId: args.subscriberId } : {}),
      ...(args.subscriberKind !== undefined ? { kind: args.subscriberKind } : {}) });
    return reply.ok ? { ok: true, key: seen.key, changed: reply.changed, subscribers: reply.subscribers } : reply;
  }
  if (kind === 'blocker') {
    const adding = Object.hasOwn(args, 'addBlocker');
    const other = adding ? args.addBlocker : args.removeBlocker;
    if (!only(args, [...common, 'addBlocker', 'removeBlocker']) || adding === Object.hasOwn(args, 'removeBlocker') ||
        !multicaData.key(other) || other.toLowerCase() === seen.key.toLowerCase()) return invalid();
    // An issue it already waits for is known by key; any other is looked up on the board.
    const known = seen.waits?.find(x => x.key.toLowerCase() === other.toLowerCase());
    const found = known ? { ok: true, id: known.id } : await find(other);
    if (!found.ok) return found;
    const reply = await request('blocker', { ...ids, action: adding ? 'add' : 'remove', blockerId: found.id });
    return reply.ok ? { ok: true, key: seen.key, changed: reply.changed, dependencies: dependencyView(reply.dependencies) } : reply;
  }
  if (kind === 'property') {
    if (!only(args, [...common, ...PROPERTY]) || typeof args.propertyId !== 'string' ||
        PROPERTY.slice(1).filter(k => Object.hasOwn(args, k)).length !== 1) return invalid();
    const lists = await request('directory', { connectionId: seen.connectionId });
    if (!lists.ok) return lists;
    const definition = (lists.properties || []).find(d => d.id === args.propertyId.toLowerCase());
    const input = definition && propertyValueOf(definition, args);
    if (!input) return invalid();
    const reply = await request('property', { ...ids, propertyId: args.propertyId, value: input.value });
    return reply.ok ? { ok: true, key: seen.key, changed: reply.changed, properties: reply.properties.map(propertyView) } : reply;
  }
  if (kind === 'rerun' || kind === 'cancelRun') {
    const rerun = kind === 'rerun';
    if (!only(args, [...common, rerun ? 'rerun' : 'cancelRunId']) || (rerun ? args.rerun !== true : typeof args.cancelRunId !== 'string')) {
      return invalid();
    }
    const reply = await request(kind, rerun ? ids : { ...ids, runId: args.cancelRunId });
    return reply.ok ? { ok: true, key: seen.key, changed: reply.changed, runs: reply.runs?.map(runView) } : reply;
  }
  if (kind === 'comment') {
    if (!only(args, [...common, 'comment', 'parentId']) || typeof args.comment !== 'string' || !args.comment.trim() ||
        (args.parentId !== undefined && typeof args.parentId !== 'string')) return invalid();
    const reply = await request('comment', { ...ids, body: args.comment, ...(args.parentId !== undefined ? { parentId: args.parentId } : {}) });
    return reply.ok ? { ok: true, key: seen.key, commentId: reply.commentId } : reply;
  }
  if (kind === 'commentAction') {
    if (!only(args, [...common, 'commentId', 'commentAction']) || typeof args.commentId !== 'string') return invalid();
    const reply = await request('commentState', { ...ids, commentId: args.commentId, action: args.commentAction });
    return reply.ok ? { ok: true, key: seen.key, changed: reply.changed } : reply;
  }
  if (kind === 'labels') {
    if (!only(args, [...common, 'addLabels', 'removeLabels'])) return invalid();
    const reply = await request('labels', { ...ids, add: args.addLabels ?? [], remove: args.removeLabels ?? [] });
    return reply.ok ? { ok: true, key: seen.key, labels: reply.labels } : reply;
  }
  if (kind === 'create') {
    if (!only(args, [...common, 'create'])) return invalid();
    return createIssue(seen.connectionId, seen, args, request);
  }
  if (kind !== 'fields' || !only(args, [...common, ...Object.keys(issueFields), ...PICKS]) ||
      (Object.hasOwn(args, 'assignee') && PICKS.some(k => Object.hasOwn(args, k)))) return invalid();
  const changes = [];
  for (const field of Object.keys(issueFields)) {
    if (!Object.hasOwn(args, field)) continue;
    const value = args[field];
    if (typeof value !== 'string' || !seen.editable.includes(field)) return invalid();
    if (field === 'assignee' || field === 'project') {
      const result = await request('section', { ...ids, section: field === 'project' ? 'projects' : 'members' });
      if (!result.ok) return result;
      const index = result.choices.indexOf(value);
      if (index === -1) return fail('CHOICE_NOT_FOUND');
      changes.push({ field, value: String(index), choice: value });
    } else changes.push({ field, value });
  }
  // An assignee from the directory: a member, agent or squad, started or not, or none.
  if (PICKS.some(k => Object.hasOwn(args, k))) {
    if (args.unassign !== undefined) {
      if (args.unassign !== true || ['assigneeId', 'assigneeKind', 'startRun'].some(k => Object.hasOwn(args, k))) return invalid();
      changes.push({ field: 'assignee', value: null });
    } else {
      if (typeof args.assigneeId !== 'string' || typeof args.assigneeKind !== 'string' ||
          (args.startRun !== undefined && typeof args.startRun !== 'boolean')) return invalid();
      changes.push({ field: 'assignee', value: args.assigneeId, kind: args.assigneeKind, start: args.startRun === true });
    }
  }
  if (!changes.length) return invalid();
  const reply = await request('edit', { ...ids, updated: seen.updated, changes });
  return reply.ok ? { ok: true, issue: summary(reply.issue), changed: changes.map(c => c.field) } : reply;
}
