// The logic page's newer board operations against an in-memory host and worker:
// who must confirm, what is checked against the directory, and what is cached.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MulticaService } from '../../../src/multica/service/service.js';

const id = n => '0a0a0a0a-0000-4000-8000-' + String(n).padStart(12, '0');
const ACTOR = id(1), WORKSPACE = id(2), ISSUE = id(3), OTHER = id(4), AGENT = id(10), SQUAD = id(12);
const LABEL = id(20), PROJECT = id(30), NEW = id(41), ROOT = id(50), REPLY = id(51), THEIRS = id(52), POSTED = id(60);
const FINGERPRINT = 'b'.repeat(64);
const ALL = { directory: true, reply: true, resolve: true, deleteComment: true, labels: true, assign: true, create: true, cliScan: true, cliRun: true };
const updated = '2026-03-01T00:00:00Z';
const ITEM = { id: ISSUE, key: 'LAB-237', title: '首页改版', status: 'todo', priority: 'high', project: '应用体验', mine: true, updated };
const fail = error => ({ ok: false, error });

function setup(caps = ALL) {
  const connection = { id: 'a'.repeat(32), name: 'Board', web: 'https://board.example', api: 'https://api.example', profile: null,
    user: '阿杏 · 00000001', workspace: '小岛工作室', directory: '/sample/bin', fingerprint: FINGERPRINT, actorId: ACTOR,
    workspaceId: WORKSPACE, capabilities: { list: true, get: true, search: true, comments: true, commentStdin: true, ...caps } };
  const second = { ...connection, id: 'e'.repeat(32), workspace: '体验小队', workspaceId: id(5) };
  const v = { now: 1000, log: [], dialogs: [], requests: [], files: {}, accept: true };
  v.files['multica.json'] = JSON.stringify({ version: 1, enabled: true, chat: 'all', active: connection.id, connections: [connection, second], bindings: [], protectedIds: [] });
  v.replies = {
    list: { items: [ITEM], hasMore: false, nextOffset: 1 },
    detail: { issue: { ...ITEM, facts: {} }, editable: ['status', 'priority', 'assignee', 'project'], available: [], revision: 3,
      comments: [
        { id: ROOT, parentId: null, resolved: false, mine: true, author: '阿杏', kind: 'member', body: '先看首页的滚动' },
        { id: REPLY, parentId: ROOT, resolved: false, mine: false, author: '夏天', kind: 'member', body: '好' },
        { id: THEIRS, parentId: null, resolved: false, mine: false, author: '夏天', kind: 'member', body: '另一个讨论' },
      ] },
    directory: { members: [{ id: ACTOR, name: '阿杏', me: true }, { id: OTHER, name: '夏天' }], agents: [{ id: AGENT, name: '小岛助手' }],
      squads: [{ id: SQUAD, name: '体验小队', count: 4 }], labels: [{ id: LABEL, name: '体验', color: '#5b7fd6' }],
      projects: [{ id: PROJECT, name: '应用体验' }], partial: false, capabilities: ALL },
    comment: p => ({ issueId: p.issueId, key: 'LAB-237', commentId: POSTED, comment: { id: POSTED, parentId: p.parentId ?? null,
      resolved: false, mine: true, author: '阿杏', kind: 'member', body: p.body } }),
    commentState: p => ({ issueId: p.issueId, key: 'LAB-237', commentId: p.commentId, changed: true }),
    labels: p => ({ issueId: p.issueId, key: 'LAB-237', labels: [{ id: LABEL, name: '体验', color: '#5b7fd6' }] }),
    create: p => ({ issue: { ...ITEM, id: NEW, key: 'LAB-238', title: p.title, mine: false } }),
    edit: p => ({ issue: { ...ITEM, updated: '2026-03-02T00:00:00Z', status: p.changes?.find(c => c.field === 'status')?.value ?? p.value ?? ITEM.status,
      facts: {}, assignee: '小岛助手' }, revision: 4 }),
    cliScan: { fingerprint: FINGERPRINT, version: '2.4.0', built: '2026-12-01', partial: false, capabilities: { cliScan: true, cliRun: true },
      location: '~/.multica/bin/multica',
      nodes: [{ path: 'issue', summary: 'Work with issues', group: 'core', leaf: false, kind: 'blocked' },
        { path: 'issue list', summary: 'List issues', leaf: true, kind: 'read', bare: true, uses: ['mine'] },
        { path: 'issue status', summary: 'Change an issue status', leaf: true, kind: 'change' },
        { path: 'daemon start', summary: 'Start the daemon', leaf: true, kind: 'blocked' }],
      features: [{ key: 'mine', group: 'read', ok: true, uses: ['issue list --assignee-id'], missing: [] },
        { key: 'inbox', group: 'read', ok: false, uses: ['inbox'], missing: ['inbox'] }] },
    cliHelp: p => ({ path: p.path, summary: 'List issues', usage: 'multica issue list [flags]', leaf: true, kind: 'read',
      flags: [{ name: 'limit', type: 'int', desc: 'Maximum' }, { name: 'output', type: 'string', desc: 'Format', blocked: true }], args: [] }),
    cliRun: { code: 0, stdout: '[]\n', stderr: '', ms: 12, json: [] },
  };
  const host = {
    fs: async ({ op, root, path, content }) => {
      assert.equal(root, 'data');
      if (op === 'read') return v.files[path] === undefined ? { ok: false, errorCode: 'NOT_FOUND' } : { ok: true, content: v.files[path] };
      v.files[path] = content;
      return { ok: true };
    },
    confirm: async args => {
      v.log.push('confirm');
      v.dialogs.push(args);
      assert.ok(args.body.length <= 300);
      return { ok: true, confirmed: v.accept };
    },
    node: { request: async req => {
      const op = req.method.split('/')[1];
      v.log.push(op);
      v.requests.push(req);
      const reply = typeof v.replies[op] === 'function' ? v.replies[op](req.params) : v.replies[op];
      return { ok: true, result: reply?.ok === false ? reply : { ok: true, ...reply } };
    } },
  };
  v.restart = () => { v.service = new MulticaService({ host, now: () => v.now }); };
  v.restart();
  v.connection = connection;
  v.second = second;
  v.page = (op, p = {}) => v.service.run(op, { connectionId: connection.id, ...p }, { viewId: 'page', live: () => true, page: true });
  v.tool = (op, p = {}) => v.service.run(op, { connectionId: connection.id, ...p }, { viewId: '@board:' + 'c'.repeat(32), live: () => true, callId: 'call-1', readOnly: true });
  v.open = async call => {
    assert.equal((await call('list', { offset: 0 })).ok, true);
    assert.equal((await call('detail', { issueId: ISSUE })).ok, true);
    v.log = [];
  };
  v.last = op => v.requests.filter(r => r.method === 'multica/' + op).at(-1)?.params;
  return v;
}
const mentionOf = (kind, who, name) => `[@${name}](mention://${kind}/${who})`;

test('the page posts comments and replies on its own click; a chat tool still confirms and names who is notified or woken', async () => {
  const v = setup();
  await v.open(v.page);
  const body = mentionOf('member', OTHER, '夏天') + ' 看一下，' + mentionOf('agent', AGENT, '小岛助手') + ' 来补 [LAB-230](mention://issue/' + id(40) + ')';
  const posted = await v.page('comment', { issueId: ISSUE, body, parentId: ROOT.toUpperCase() });
  assert.deepEqual(posted, { ok: true, issueId: ISSUE, key: 'LAB-237', commentId: POSTED,
    comment: { id: POSTED, parentId: ROOT, resolved: false, mine: true, author: '阿杏', kind: 'member', body } });
  assert.deepEqual(v.log, ['directory', 'detail', 'comment']);
  assert.equal(v.last('comment').parentId, ROOT);
  assert.equal(v.last('comment').body, body);
  // The same comment from a chat tool waits for the native dialog, which names the people it reaches.
  await v.open(v.tool);
  assert.equal((await v.tool('comment', { issueId: ISSUE, body: body + ' ' + mentionOf('squad', SQUAD, '体验小队') })).ok, true);
  assert.deepEqual(v.log, ['detail', 'confirm', 'comment']);
  const dialog = v.dialogs[0].body;
  assert.match(dialog, /会叫醒 @小岛助手 · 会通知 @夏天、@体验小队/);
  assert.match(dialog, /LAB-237/);
  v.accept = false;
  assert.deepEqual(await v.tool('comment', { issueId: ISSUE, body: '不发' }), fail('CANCELLED'));
  assert.equal(v.requests.filter(r => r.method === 'multica/comment').length, 2);
});

test('every mention must be a directory entry under its own name, checked against a five-minute directory cache', async () => {
  const v = setup();
  await v.open(v.page);
  for (const body of [mentionOf('member', id(99), '路人'), mentionOf('member', OTHER, '冒名'), mentionOf('squad', AGENT, '小岛助手'),
    '[@x](mention://member/' + OTHER + ' )', 'mention://all/all', '[@所有人](mention://everyone/all)']) {
    assert.deepEqual(await v.page('comment', { issueId: ISSUE, body }), fail('INVALID_PARAMS'), body);
  }
  assert.deepEqual(v.log, ['directory']);
  v.log = [];
  assert.equal((await v.page('comment', { issueId: ISSUE, body: '[@所有人](mention://all/all) [LAB-1](mention://issue/' + id(41) + ')' })).ok, true);
  assert.deepEqual(v.log, ['detail', 'comment']);
  await v.open(v.page);
  assert.equal((await v.page('comment', { issueId: ISSUE, body: mentionOf('member', OTHER, '夏天') })).ok, true);
  assert.deepEqual(v.log, ['detail', 'comment']);
  v.now += 5 * 60 * 1000;
  await v.open(v.page);
  assert.equal((await v.page('comment', { issueId: ISSUE, body: mentionOf('member', OTHER, '夏天') })).ok, true);
  assert.deepEqual(v.log, ['directory', 'detail', 'comment']);
});

test('the directory returns pickers and refreshes a saved connection that predates the new capabilities', async () => {
  const v = setup({});
  const first = await v.page('directory');
  assert.equal(first.ok, true);
  assert.deepEqual(first.members, [{ id: ACTOR, name: '阿杏', me: true }, { id: OTHER, name: '夏天' }]);
  assert.deepEqual(first.squads, [{ id: SQUAD, name: '体验小队', count: 4 }]);
  assert.deepEqual(first.labels, [{ id: LABEL, name: '体验', color: '#5b7fd6' }]);
  assert.deepEqual(first.capabilities, ALL);
  assert.equal(first.cachedAt, 1000);
  assert.deepEqual(v.last('directory'), { directory: '/sample/bin', fingerprint: FINGERPRINT, api: 'https://api.example', profile: null,
    actorId: ACTOR, workspaceId: WORKSPACE });
  const saved = JSON.parse(v.files['multica.json']).connections[0].capabilities;
  assert.equal(saved.reply, true);
  assert.equal(saved.cliRun, true);
  const state = await v.service.run('state', {}, { viewId: 'page', live: () => true, page: true });
  assert.equal(state.connections[0].capabilities.labels, true);
  v.now += 1000;
  assert.equal((await v.page('directory')).cachedAt, 1000);
  assert.equal((await v.page('directory', { refresh: true })).cachedAt, 2000);
  assert.equal(v.log.filter(x => x === 'directory').length, 2);
  // A different account or workspace never sees the previous directory.
  assert.equal((await v.service.run('select', { id: v.second.id }, { viewId: 'page', live: () => true, page: true })).ok, true);
  assert.equal((await v.service.run('select', { id: v.connection.id }, { viewId: 'page', live: () => true, page: true })).ok, true);
  await v.page('directory');
  assert.equal(v.log.filter(x => x === 'directory').length, 3);
  v.replies.directory = { ...v.replies.directory, members: [{ id: OTHER, name: 'mail@example.org' }] };
  assert.deepEqual(await v.page('directory', { refresh: true }), fail('SCHEMA_UNKNOWN'));
  assert.deepEqual(await v.page('directory', { refresh: 'yes' }), fail('INVALID_PARAMS'));
});

test('replies need the reply capability; a lost reply locks posting until the thread is read again', async () => {
  const v = setup({ ...ALL, reply: false });
  await v.open(v.page);
  assert.deepEqual(await v.page('comment', { issueId: ISSUE, body: '回复', parentId: ROOT }), fail('CLI_UNSUPPORTED'));
  assert.deepEqual(await v.page('comment', { issueId: ISSUE, body: '回复', parentId: 'LAB-1' }), fail('INVALID_PARAMS'));
  assert.equal(v.log.length, 0);
  const w = setup();
  await w.open(w.page);
  w.replies.comment = fail('TIMEOUT');
  assert.deepEqual(await w.page('comment', { issueId: ISSUE, body: '回复', parentId: ROOT }), fail('COMMENT_UNCERTAIN'));
  assert.deepEqual(await w.page('comment', { issueId: ISSUE, body: '回复', parentId: ROOT }), fail('COMMENT_UNCERTAIN'));
  assert.equal(w.requests.filter(r => r.method === 'multica/comment').length, 1);
});

test('resolving and deleting act on the page click; a chat tool confirms with the comment; only own comments can go', async () => {
  const v = setup();
  await v.open(v.page);
  assert.deepEqual(await v.page('commentState', { issueId: ISSUE, commentId: ROOT, action: 'resolve' }), { ok: true, changed: true });
  assert.deepEqual(v.log, ['commentState']);
  assert.deepEqual(v.last('commentState'), { directory: '/sample/bin', fingerprint: FINGERPRINT, api: 'https://api.example', profile: null,
    actorId: ACTOR, workspaceId: WORKSPACE, issueId: ISSUE, key: 'LAB-237', commentId: ROOT, action: 'resolve' });
  assert.deepEqual(await v.page('commentState', { issueId: ISSUE, commentId: THEIRS, action: 'delete' }), fail('NOT_AUTHOR'));
  assert.deepEqual(await v.page('commentState', { issueId: ISSUE, commentId: REPLY, action: 'resolve' }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.page('commentState', { issueId: ISSUE, commentId: ROOT, action: 'pin' }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.page('commentState', { issueId: id(77), commentId: ROOT, action: 'resolve' }), fail('STALE'));
  assert.deepEqual(v.log, ['commentState']);
  await v.open(v.tool);
  assert.equal((await v.tool('commentState', { issueId: ISSUE, commentId: ROOT, action: 'delete' })).ok, true);
  assert.deepEqual(v.log, ['confirm', 'commentState']);
  assert.equal(v.dialogs[0].danger, true);
  assert.match(v.dialogs[0].body, /删除评论 · LAB-237[^]*阿杏：“先看首页的滚动”/);
  v.replies.commentState = fail('TIMEOUT');
  assert.deepEqual(await v.page('commentState', { issueId: ISSUE, commentId: ROOT, action: 'unresolve' }), fail('EDIT_UNCERTAIN'));
  const w = setup({ ...ALL, deleteComment: false });
  await w.open(w.page);
  assert.deepEqual(await w.page('commentState', { issueId: ISSUE, commentId: ROOT, action: 'delete' }), fail('CLI_UNSUPPORTED'));
});

test('labels must be directory labels; the page changes them directly and a chat tool confirms the names', async () => {
  const v = setup();
  await v.open(v.page);
  assert.deepEqual(await v.page('labels', { issueId: ISSUE, add: [LABEL.toUpperCase()] }), { ok: true, labels: [{ id: LABEL, name: '体验', color: '#5b7fd6' }] });
  assert.deepEqual(v.log, ['directory', 'labels']);
  assert.deepEqual([v.last('labels').add, v.last('labels').remove], [[LABEL], []]);
  for (const p of [{ add: [id(29)] }, { add: [LABEL], remove: [LABEL] }, {}, { add: ['体验'] }, { add: [LABEL, LABEL] }]) {
    assert.deepEqual(await v.page('labels', { issueId: ISSUE, ...p }), fail('INVALID_PARAMS'));
  }
  await v.open(v.tool);
  assert.equal((await v.tool('labels', { issueId: ISSUE, remove: [LABEL] })).ok, true);
  assert.match(v.dialogs[0].body, /修改标签 · LAB-237[^]*− 体验/);
  v.replies.labels = fail('UNKNOWN');
  assert.deepEqual(await v.page('labels', { issueId: ISSUE, add: [LABEL] }), fail('EDIT_UNCERTAIN'));
});

test('a new issue uses directory references, a sub-issue only a parent from this view, and an unknown outcome blocks a repeat', async () => {
  const v = setup();
  await v.open(v.page);
  const made = await v.page('create', { title: ' 支付页 ', description: '见 ' + mentionOf('member', OTHER, '夏天'), status: 'todo',
    priority: 'high', assignee: { kind: 'agent', id: AGENT }, start: false, project: PROJECT, parentId: ISSUE, due: '2026-09-20', labels: [LABEL] });
  assert.deepEqual(made, { ok: true, issue: { ...ITEM, id: NEW, key: 'LAB-238', title: '支付页', mine: false } });
  assert.deepEqual(v.log, ['directory', 'create']);
  const sent = v.last('create');
  assert.deepEqual({ ...sent, directory: undefined, fingerprint: undefined, api: undefined, profile: undefined, actorId: undefined, workspaceId: undefined }, {
    directory: undefined, fingerprint: undefined, api: undefined, profile: undefined, actorId: undefined, workspaceId: undefined,
    title: '支付页', description: '见 ' + mentionOf('member', OTHER, '夏天'), status: 'todo', priority: 'high', due: '2026-09-20',
    assignee: { kind: 'agent', id: AGENT }, start: false, project: PROJECT, labels: [LABEL], parentId: ISSUE });
  assert.ok(v.service.views.get('page').rows.has(NEW));
  for (const [p, code] of [[{ parentId: id(77) }, 'STALE'], [{ project: id(31) }, 'INVALID_PARAMS'], [{ assignee: { kind: 'squad', id: AGENT } }, 'INVALID_PARAMS'],
    [{ title: 'x'.repeat(201) }, 'INVALID_PARAMS'], [{ start: true }, 'INVALID_PARAMS'], [{ status: 'later' }, 'INVALID_PARAMS'], [{ due: '2026-9-1' }, 'INVALID_PARAMS']]) {
    assert.deepEqual(await v.page('create', { title: '支付页', ...p }), fail(code));
  }
  assert.equal(v.requests.filter(r => r.method === 'multica/create').length, 1);
  // A chat tool's creation names the agent that starts working.
  await v.open(v.tool);
  assert.equal((await v.tool('create', { title: '巡检', assignee: { kind: 'agent', id: AGENT }, start: true })).ok, true);
  assert.match(v.dialogs.at(-1).body, /新建任务[^]*巡检[^]*负责人：小岛助手[^]*会叫醒 @小岛助手/);
  v.replies.create = fail('TIMEOUT');
  assert.deepEqual(await v.page('create', { title: '重复' }), fail('CREATE_UNCERTAIN'));
  assert.deepEqual(await v.page('create', { title: '重复' }), fail('CREATE_UNCERTAIN'));
  assert.equal(v.requests.filter(r => r.method === 'multica/create').length, 3);
  await v.page('list', { offset: 0 });
  v.replies.create = fail('DUPLICATE');
  assert.deepEqual(await v.page('create', { title: '重复' }), fail('DUPLICATE'));
  assert.equal(v.requests.filter(r => r.method === 'multica/create').length, 4);
  const w = setup({ ...ALL, create: false });
  assert.deepEqual(await w.page('create', { title: '支付页' }), fail('CLI_UNSUPPORTED'));
});

test('page edits skip the dialog but keep the version recheck, and a verified change can be followed or undone at once', async () => {
  const v = setup();
  await v.open(v.page);
  const first = await v.page('edit', { issueId: ISSUE, updated, field: 'status', value: 'in_progress' });
  assert.equal(first.ok, true);
  assert.deepEqual(v.log, ['detail', 'edit']);
  assert.equal(v.dialogs.length, 0);
  // The verified readback is selected again, with its new version, for an undo.
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'status', value: 'todo' }), fail('STALE'));
  v.replies.detail = { ...v.replies.detail, issue: { ...ITEM, status: 'in_progress', updated: first.issue.updated }, revision: 4 };
  assert.equal((await v.page('edit', { issueId: ISSUE, updated: first.issue.updated, field: 'status', value: 'todo' })).ok, true);
  assert.deepEqual(v.log, ['detail', 'edit', 'detail', 'edit']);
  assert.equal(v.last('edit').revision, 4);
  // A drifted version is still caught before the write.
  await v.open(v.page);
  v.replies.detail = { ...v.replies.detail, revision: 9 };
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated: '2026-03-02T00:00:00Z', field: 'priority', value: 'low' }), fail('STALE'));
  assert.ok(!v.log.includes('edit'));
});

test('an assignee or project from the directory: start work alone, unassign with the assign command, and a chat tool says who starts', async () => {
  const v = setup();
  await v.open(v.page);
  const assign = await v.page('edit', { issueId: ISSUE, updated, changes: [{ field: 'assignee', value: AGENT, kind: 'agent', start: true }] });
  assert.equal(assign.ok, true);
  assert.deepEqual(v.last('edit').changes, [{ field: 'assignee', value: AGENT, kind: 'agent', start: true }]);
  await v.open(v.page);
  assert.equal((await v.page('edit', { issueId: ISSUE, updated, field: 'project', value: PROJECT })).ok, true);
  assert.deepEqual(v.last('edit').changes, [{ field: 'project', value: PROJECT }]);
  await v.open(v.page);
  for (const changes of [[{ field: 'assignee', value: AGENT, kind: 'agent', start: true }, { field: 'status', value: 'done' }],
    [{ field: 'assignee', value: id(99), kind: 'agent', start: false }], [{ field: 'assignee', value: AGENT, kind: 'member', start: false }],
    [{ field: 'assignee', value: null, kind: 'agent' }], [{ field: 'project', value: id(31) }], [{ field: 'assignee', value: AGENT, kind: 'agent' }],
    [{ field: 'assignee', value: PROJECT, kind: 'project', start: false }], [{ field: 'project', value: PROJECT, kind: 'member' }]]) {
    assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, changes }), fail('INVALID_PARAMS'), JSON.stringify(changes));
  }
  await v.open(v.tool);
  assert.equal((await v.tool('edit', { issueId: ISSUE, updated, changes: [{ field: 'assignee', value: AGENT, kind: 'agent', start: true }] })).ok, true);
  assert.match(v.dialogs.at(-1).body, /负责人[^]*→ 小岛助手[^]*会叫醒 @小岛助手 开始干活/);
  await v.open(v.tool);
  assert.equal((await v.tool('edit', { issueId: ISSUE, updated, changes: [{ field: 'assignee', value: OTHER, kind: 'member', start: false }] })).ok, true);
  assert.match(v.dialogs.at(-1).body, /本次请求禁止启动新运行/);
  const w = setup({ ...ALL, assign: false });
  await w.open(w.page);
  assert.deepEqual(await w.page('edit', { issueId: ISSUE, updated, changes: [{ field: 'assignee', value: null }] }), fail('CLI_UNSUPPORTED'));
});

test('the help scan is cached by binary fingerprint in memory and in the data folder, so a restart does not scan again', async () => {
  const v = setup({});
  const scan = await v.page('cliScan');
  assert.equal(scan.ok, true);
  assert.deepEqual([scan.version, scan.fingerprint, scan.scannedAt, scan.partial, scan.nodes.length], ['2.4.0', FINGERPRINT, 1000, false, 4]);
  assert.deepEqual(scan.nodes.map(n => n.bare), [undefined, true, undefined, undefined], 'which of them the page can run from its list');
  assert.equal(scan.location, '~/.multica/bin/multica');
  assert.deepEqual(v.last('cliScan'), { directory: '/sample/bin', fingerprint: FINGERPRINT });
  assert.equal(JSON.parse(v.files['multica.json']).connections[0].capabilities.cliRun, true);
  assert.equal((await v.page('cliScan')).scannedAt, 1000);
  const stored = JSON.parse(v.files['multica-cli.json']);
  assert.deepEqual(stored.scans.map(s => s.fingerprint), [FINGERPRINT]);
  assert.doesNotMatch(v.files['multica-cli.json'], /sample\/bin|api\.example|阿杏|小岛工作室/);
  v.restart();
  v.now = 5000;
  assert.equal((await v.page('cliScan')).scannedAt, 1000);
  assert.equal(v.log.filter(x => x === 'cliScan').length, 1);
  assert.equal((await v.page('cliScan', { refresh: true })).scannedAt, 5000);
  assert.equal(v.log.filter(x => x === 'cliScan').length, 2);
  // An entry for another binary, or a malformed one, is never used.
  v.files['multica-cli.json'] = JSON.stringify({ ...stored, scans: [{ ...stored.scans[0], fingerprint: 'f'.repeat(64) }, { fingerprint: FINGERPRINT, nodes: 'x' }] });
  v.restart();
  await v.page('cliScan');
  assert.equal(v.log.filter(x => x === 'cliScan').length, 3);
  // Nor is a scan of an earlier version of the plugin, which does not say all of the commands that this one asks for.
  v.files['multica-cli.json'] = JSON.stringify({ version: stored.version - 1, scans: stored.scans });
  v.restart();
  await v.page('cliScan');
  assert.equal(v.log.filter(x => x === 'cliScan').length, 4);
  v.replies.cliScan = { ...v.replies.cliScan, fingerprint: 'f'.repeat(64) };
  assert.deepEqual(await v.page('cliScan', { refresh: true }), fail('SCHEMA_UNKNOWN'));
  v.replies.cliScan = { ...v.replies.cliScan, fingerprint: FINGERPRINT, nodes: [{ path: 'issue --help', summary: '', leaf: true, kind: 'read' }] };
  assert.deepEqual(await v.page('cliScan', { refresh: true }), fail('SCHEMA_UNKNOWN'));
});

test('help needs a scanned path, and only the page runs commands: changes after its confirmation, blocked ones never', async () => {
  const v = setup();
  assert.deepEqual(await v.page('cliHelp', { path: 'issue list' }), fail('STALE'));
  assert.deepEqual(await v.page('cliRun', { path: 'issue list' }), fail('STALE'));
  await v.page('cliScan');
  v.log = [];
  const help = await v.page('cliHelp', { path: 'issue list' });
  assert.deepEqual(help.flags, [{ name: 'limit', type: 'int', desc: 'Maximum' }, { name: 'output', type: 'string', desc: 'Format', blocked: true }]);
  assert.deepEqual(await v.page('cliHelp', { path: 'issue unknown' }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.tool('cliRun', { path: 'issue list' }), fail('UNSUPPORTED'));
  assert.deepEqual(await v.page('cliRun', { path: 'issue status', args: ['LAB-237', 'done'] }), fail('CONFIRM_REQUIRED'));
  assert.deepEqual(await v.page('cliRun', { path: 'daemon start', confirmed: true }), fail('UNSUPPORTED'));
  assert.deepEqual(await v.page('cliRun', { path: 'issue', confirmed: true }), fail('STALE'));
  assert.deepEqual(await v.page('cliRun', { path: 'issue list', flags: { limit: 5 } }), fail('INVALID_PARAMS'));
  assert.deepEqual(v.log, ['cliHelp']);
  const listed = await v.page('cliRun', { path: 'issue list', args: [], flags: { limit: '5' } });
  assert.deepEqual(listed, { ok: true, code: 0, stdout: '[]\n', stderr: '', ms: 12, json: [] });
  assert.deepEqual(v.last('cliRun'), { directory: '/sample/bin', fingerprint: FINGERPRINT, api: 'https://api.example', profile: null,
    actorId: ACTOR, workspaceId: WORKSPACE, path: 'issue list', args: [], flags: { limit: '5' } });
  assert.equal((await v.page('cliRun', { path: 'issue status', args: ['LAB-237', 'done'], confirmed: true })).ok, true);
  assert.equal(v.last('cliRun').confirmed, true);
  v.replies.cliRun = fail('TIMEOUT');
  assert.deepEqual(await v.page('cliRun', { path: 'issue status', args: ['LAB-237', 'done'], confirmed: true }), fail('RUN_UNCERTAIN'));
  assert.deepEqual(await v.page('cliRun', { path: 'issue list' }), fail('TIMEOUT'));
  v.replies.cliRun = { code: 0, stdout: 'x\u202e', stderr: '', ms: 1 };
  assert.deepEqual(await v.page('cliRun', { path: 'issue list' }), fail('SCHEMA_UNKNOWN'));
  const w = setup({ ...ALL, cliRun: false });
  w.replies.cliScan = { ...w.replies.cliScan, capabilities: { cliScan: true, cliRun: false } };
  await w.page('cliScan');
  assert.deepEqual(await w.page('cliRun', { path: 'issue list' }), fail('CLI_UNSUPPORTED'));
  assert.ok(!w.log.includes('cliRun'));
});

test('a chat tool\'s confirmation keeps long names, many labels and long titles within the dialog limit', async () => {
  const v = setup();
  const long = n => n + '名'.repeat(90);
  const many = Array.from({ length: 20 }, (_, i) => ({ id: id(200 + i), name: long('标签' + i), color: '' }));
  v.replies.directory = { ...v.replies.directory, members: [{ id: ACTOR, name: '阿杏', me: true }, { id: OTHER, name: long('夏天') }],
    agents: [{ id: AGENT, name: long('小岛助手') }], squads: [{ id: SQUAD, name: long('体验小队'), count: 4 }], labels: many };
  await v.open(v.tool);
  const body = [mentionOf('member', OTHER, long('夏天')), mentionOf('agent', AGENT, long('小岛助手')), mentionOf('squad', SQUAD, long('体验小队')),
    '[@所有人](mention://all/all)', 'x'.repeat(9000)].join(' ');
  assert.equal((await v.tool('comment', { issueId: ISSUE, body })).ok, true);
  // Each name is shortened, so every woken agent and notified group stays visible.
  assert.match(v.dialogs.at(-1).body, /会叫醒 @小岛助手名{11}… · 会通知 @所有人、@夏天名{13}…、@体验小队名{11}…\n/);
  await v.open(v.tool);
  assert.equal((await v.tool('labels', { issueId: ISSUE, add: many.slice(0, 10).map(x => x.id), remove: many.slice(10).map(x => x.id) })).ok, true);
  await v.open(v.tool);
  assert.equal((await v.tool('create', { title: '长'.repeat(200), description: mentionOf('member', OTHER, long('夏天')),
    assignee: { kind: 'agent', id: AGENT }, start: true, parentId: ISSUE })).ok, true);
  assert.match(v.dialogs.at(-1).body, /新建子任务 · LAB-237/);
  assert.ok(v.dialogs.every(d => d.body.length <= 300));
});

test('list rows keep who holds them, and sub-issues reach the page in a checked shape', async () => {
  const v = setup();
  const KID = id(41);
  v.replies.list = { items: [{ ...ITEM, assignee: '小岛助手', assigneeKind: 'agent' }], hasMore: false, nextOffset: 1 };
  v.replies.detail = { ...v.replies.detail, children: [{ id: KID, key: 'LAB-238', title: '记录滚动位置', status: 'done', assignee: '阿杏', assigneeKind: 'member', extra: 'dropped' }] };
  const list = await v.page('list', { offset: 0 });
  assert.deepEqual([list.items[0].assignee, list.items[0].assigneeKind], ['小岛助手', 'agent']);
  const detail = await v.page('detail', { issueId: ISSUE });
  assert.deepEqual(detail.children, [{ id: KID, key: 'LAB-238', title: '记录滚动位置', status: 'done', assignee: '阿杏', assigneeKind: 'member' }]);
  v.replies.detail = { ...v.replies.detail, children: [{ id: 'not-an-id', key: 'LAB-239', title: 'x', status: 'todo' }] };
  assert.equal((await v.page('detail', { issueId: ISSUE, refresh: true })).ok, false, 'a malformed sub-issue is refused, not shown');
});

test('sub-issues and the issues it waits for open from the shown issue, which stays the one being edited', async () => {
  const v = setup();
  const KID = id(81), WAIT = id(82);
  const base = v.replies.detail;
  v.replies.detail = p => p.issueId === ISSUE ? { ...base, children: [{ id: KID, key: 'LAB-238', title: '子任务', status: 'todo' }],
    dependencies: { blockedBy: [{ id: WAIT, key: 'LAB-230', title: '等待的单', status: 'blocked' }], blocking: [] } } :
    { ...base, issue: { ...base.issue, id: p.issueId, key: p.issueId === KID ? 'LAB-238' : 'LAB-230' } };
  await v.page('list', { offset: 0 });
  const shown = await v.page('detail', { issueId: ISSUE });
  assert.equal(shown.ok, true);
  assert.equal((await v.page('edit', { issueId: ISSUE, updated: shown.issue.updated, changes: [{ field: 'status', value: 'in_progress' }] })).ok, true,
    'naming related rows leaves the shown issue editable');
  for (const [target, key] of [[KID, 'LAB-238'], [WAIT, 'LAB-230']]) {
    const r = await v.page('detail', { issueId: target });
    assert.equal(r.ok, true, key);
    assert.equal(r.issue.key, key);
  }
  assert.equal((await v.page('detail', { issueId: id(83) })).ok, false, 'an issue it never named stays closed');
});
