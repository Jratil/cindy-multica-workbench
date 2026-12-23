// The logic page's subscribers, dependencies, custom properties, description edits
// and agent runs against an in-memory host and worker: who confirms, what is
// checked against the directory and which shapes reach the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MulticaService } from '../../../src/multica/service/service.js';

const id = n => '0b0b0b0b-0000-4000-8000-' + String(n).padStart(12, '0');
const ACTOR = id(1), WORKSPACE = id(2), ISSUE = id(3), OTHER = id(4), AGENT = id(10);
const WAIT = id(40), NEW_WAIT = id(41), STAGE = id(60), PLATFORMS = id(61), OWNER = id(62), DAY = id(63), POINTS = id(64), NOTES = id(65),
  DONE = id(66), FORMULA = id(67), STAGING = id(70), PROD = id(71), IOS = id(72), WEB = id(73), RUN_A = id(80), RUN_B = id(81);
const FINGERPRINT = 'c'.repeat(64);
const NEW = { subscribe: true, blockers: true, properties: true, description: true, runs: true, rerun: true, cancelRun: true, usage: true };
const ALL = { directory: true, reply: true, resolve: true, deleteComment: true, labels: true, assign: true, create: true, cliScan: true, cliRun: true, ...NEW };
const updated = '2026-03-01T00:00:00Z';
const ITEM = { id: ISSUE, key: 'LAB-237', title: '首页改版', status: 'todo', priority: 'high', project: '应用体验', mine: true, updated };
const fail = error => ({ ok: false, error });
const RUNS = [{ id: RUN_B, agent: '小岛助手', agentId: AGENT, status: 'running', started: '2026-03-01T02:00:00.000Z' },
  { id: RUN_A, agent: '小岛助手', agentId: AGENT, status: 'done', started: '2026-03-01T01:00:00.000Z', finished: '2026-03-01T01:02:30.000Z', ms: 150000 }];

function setup(caps = ALL) {
  const connection = { id: 'a'.repeat(32), name: 'Board', web: 'https://board.example', api: 'https://api.example', profile: null,
    user: '阿杏 · 00000001', workspace: '小岛工作室', directory: '/sample/bin', fingerprint: FINGERPRINT, actorId: ACTOR,
    workspaceId: WORKSPACE, capabilities: { list: true, get: true, search: true, comments: true, commentStdin: true, ...caps } };
  const v = { now: 1000, log: [], dialogs: [], requests: [], files: {}, accept: true };
  v.files['multica.json'] = JSON.stringify({ version: 1, enabled: true, chat: 'all', active: connection.id, connections: [connection], bindings: [], protectedIds: [] });
  v.replies = {
    list: { items: [ITEM], hasMore: false, nextOffset: 1 },
    detail: { issue: { ...ITEM, assignee: '小岛助手', facts: { assigneeKind: 'agent' } }, editable: ['status', 'priority'], available: [], revision: 3,
      comments: [],
      subscribers: [{ id: OTHER.toUpperCase(), kind: 'member', name: '夏天' }, { id: AGENT, kind: 'agent', name: '小岛助手' }],
      dependencies: { blockedBy: [{ id: WAIT, key: 'LAB-230', title: '登录页', status: 'todo' }], blocking: [] },
      properties: [{ id: STAGE, name: '环境', type: 'select', value: STAGING, display: '预发' },
        { id: NOTES, name: '备注', type: 'text', value: '先看预发', display: '先看预发' }] },
    directory: { members: [{ id: ACTOR, name: '阿杏', me: true }, { id: OTHER, name: '夏天' }], agents: [{ id: AGENT, name: '小岛助手' }],
      squads: [], labels: [], projects: [], partial: false, capabilities: ALL,
      properties: [{ id: STAGE, name: '环境', type: 'select', options: [{ id: STAGING, name: '预发' }, { id: PROD, name: '线上' }] },
        { id: PLATFORMS, name: '平台', type: 'multi_select', options: [{ id: IOS, name: 'iOS' }, { id: WEB, name: 'Web' }] },
        { id: OWNER, name: '验收人', type: 'actor' }, { id: DAY, name: '上线日', type: 'date' }, { id: POINTS, name: '点数', type: 'number' },
        { id: NOTES, name: '备注', type: 'text' }, { id: DONE, name: '已评审', type: 'checkbox' }, { id: FORMULA, name: '公式', type: 'other' }] },
    subscribe: p => ({ issueId: p.issueId, key: 'LAB-237', changed: true, subscribers: [{ id: p.userId || ACTOR, kind: p.kind || 'member',
      name: p.userId === AGENT ? '小岛助手' : '阿杏', ...(p.userId ? {} : { me: true }) }] }),
    blocker: p => ({ issueId: p.issueId, key: 'LAB-237', changed: true,
      dependencies: { blockedBy: p.action === 'add' ? [{ id: p.blockerId, key: 'LAB-231', title: '注册页', status: 'todo' }] : [], blocking: [] } }),
    property: p => ({ issueId: p.issueId, key: 'LAB-237', changed: true, properties: [{ id: STAGE, name: '环境', type: 'select', value: PROD, display: '线上' }] }),
    edit: p => ({ issue: { ...ITEM, updated: '2026-03-02T00:00:00Z', facts: {}, body: p.value ?? '' }, revision: 4 }),
    runs: p => ({ issueId: p.issueId, key: 'LAB-237', runs: RUNS }),
    runMessages: p => ({ issueId: p.issueId, key: 'LAB-237', runId: p.runId,
      messages: [{ seq: 1, kind: 'text', text: '先读代码', at: '2026-03-01T02:00:01Z' }, { seq: 2, kind: 'tool', text: 'Bash · command=npm test' }] }),
    rerun: p => ({ issueId: p.issueId, key: 'LAB-237', changed: true, runs: [{ id: id(82), agent: '小岛助手', agentId: AGENT, status: 'queued' }, ...RUNS] }),
    cancelRun: p => ({ issueId: p.issueId, key: 'LAB-237', changed: true, runs: RUNS.map(r => r.id === p.runId ? { ...r, status: 'cancelled' } : r) }),
    usage: p => ({ issueId: p.issueId, key: 'LAB-237', usage: { input: 1200, output: 300, cacheRead: 5000, total: 1500, cost: 0.0421 } }),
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
  v.service = new MulticaService({ host, now: () => v.now });
  v.connection = connection;
  v.page = (op, p = {}) => v.service.run(op, { connectionId: connection.id, ...p }, { viewId: 'page', live: () => true, page: true });
  v.tool = (op, p = {}) => v.service.run(op, { connectionId: connection.id, ...p }, { viewId: '@board:' + 'd'.repeat(32), live: () => true, callId: 'call-1', readOnly: true });
  v.open = async call => {
    assert.equal((await call('list', { offset: 0 })).ok, true);
    assert.equal((await call('detail', { issueId: ISSUE })).ok, true);
    v.log = [];
  };
  v.last = op => v.requests.filter(r => r.method === 'multica/' + op).at(-1)?.params;
  v.count = op => v.requests.filter(r => r.method === 'multica/' + op).length;
  return v;
}
const scopeOf = () => ({ directory: '/sample/bin', fingerprint: FINGERPRINT, api: 'https://api.example', profile: null, actorId: ACTOR,
  workspaceId: WORKSPACE, issueId: ISSUE, key: 'LAB-237' });

test('the discussion extras reach the page in checked shapes; a malformed one is refused', async () => {
  const v = setup();
  await v.page('list', { offset: 0 });
  const detail = await v.page('detail', { issueId: ISSUE });
  assert.deepEqual(detail.subscribers, [{ id: OTHER, kind: 'member', name: '夏天' }, { id: AGENT, kind: 'agent', name: '小岛助手' }]);
  assert.deepEqual(detail.dependencies, { blockedBy: [{ id: WAIT, key: 'LAB-230', title: '登录页', status: 'todo' }], blocking: [] });
  assert.deepEqual(detail.properties.map(x => [x.name, x.value, x.display]), [['环境', STAGING, '预发'], ['备注', '先看预发', '先看预发']]);
  const good = v.replies.detail;
  for (const extra of [{ subscribers: [{ id: OTHER, kind: 'member', name: 'mail@example.org' }] },
    { subscribers: [{ id: OTHER, kind: 'squad', name: '体验小队' }] }, { dependencies: { blockedBy: [{ id: WAIT, key: 'not a key', title: 'x' }], blocking: [] } },
    { dependencies: { blockedBy: [] } }, { properties: [{ id: STAGE, name: '环境', type: 'formula', value: null, display: '' }] },
    { properties: [{ id: NOTES, name: '备注', type: 'text', value: 'a\u202eb', display: '' }] },
    { properties: [{ id: POINTS, name: '点数', type: 'number', value: '3', display: '3' }] }]) {
    v.replies.detail = { ...good, ...extra };
    assert.deepEqual(await v.page('detail', { issueId: ISSUE }), fail('SCHEMA_UNKNOWN'), JSON.stringify(extra));
    await v.page('list', { offset: 0 });
  }
});

test('the page follows, waits and changes on its own click; a chat tool confirms and names who or what', async () => {
  const v = setup();
  await v.open(v.page);
  const mine = await v.page('subscribe', { issueId: ISSUE, action: 'add' });
  assert.deepEqual(mine, { ok: true, changed: true, subscribers: [{ id: ACTOR, kind: 'member', name: '阿杏', me: true }] });
  assert.deepEqual(v.log, ['subscribe']);
  assert.deepEqual(v.last('subscribe'), { ...scopeOf(), action: 'add' });
  assert.equal((await v.page('subscribe', { issueId: ISSUE, action: 'remove', userId: OTHER.toUpperCase() })).ok, true);
  assert.deepEqual(v.last('subscribe'), { ...scopeOf(), action: 'remove', userId: OTHER, kind: 'member' });
  for (const p of [{ action: 'add', userId: id(99) }, { action: 'add', userId: OTHER, kind: 'agent' }, { action: 'watch' },
    { action: 'add', kind: 'member' }, { action: 'add', userId: '夏天' }]) {
    assert.deepEqual(await v.page('subscribe', { issueId: ISSUE, ...p }), fail('INVALID_PARAMS'), JSON.stringify(p));
  }
  assert.deepEqual(await v.page('blocker', { issueId: ISSUE, action: 'add', blockerId: NEW_WAIT }),
    { ok: true, changed: true, dependencies: { blockedBy: [{ id: NEW_WAIT, key: 'LAB-231', title: '注册页', status: 'todo' }], blocking: [] } });
  assert.deepEqual(v.last('blocker'), { ...scopeOf(), action: 'add', blockerId: NEW_WAIT });
  assert.deepEqual(await v.page('blocker', { issueId: ISSUE, action: 'add', blockerId: ISSUE }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.page('blocker', { issueId: ISSUE, action: 'pause', blockerId: NEW_WAIT }), fail('INVALID_PARAMS'));
  assert.equal(v.dialogs.length, 0);
  // A chat tool: the native dialog names the person or the issue it waits for.
  await v.open(v.tool);
  assert.equal((await v.tool('subscribe', { issueId: ISSUE, action: 'add', userId: AGENT })).ok, true);
  assert.deepEqual(v.log, ['confirm', 'subscribe']);
  assert.match(v.dialogs.at(-1).body, /^关注 · LAB-237\n[^]*@小岛助手$/);
  await v.open(v.tool);
  assert.equal((await v.tool('blocker', { issueId: ISSUE, action: 'remove', blockerId: WAIT })).ok, true);
  assert.deepEqual(v.log, ['confirm', 'blocker']);
  assert.match(v.dialogs.at(-1).body, /^移除依赖 · LAB-237\n[^]*等待 LAB-230 · 登录页\n可在 Multica 窗口的「设置」里改成不问。$/);
  await v.open(v.tool);
  const shown = v.replies.detail;
  v.replies.detail = p => p.issueId === NEW_WAIT ? { issue: { ...ITEM, id: NEW_WAIT, key: 'LAB-231', title: '注册页', facts: {} } } : shown;
  assert.equal((await v.tool('blocker', { issueId: ISSUE, action: 'add', blockerId: NEW_WAIT })).ok, true);
  assert.deepEqual(v.log, ['detail', 'confirm', 'blocker']);
  assert.equal(v.last('detail').issueId, NEW_WAIT);
  assert.match(v.dialogs.at(-1).body, /^添加依赖 · LAB-237\n[^]*等待 LAB-231 · 注册页\n可在 Multica 窗口的「设置」里改成不问。$/);
  v.accept = false;
  await v.open(v.tool);
  assert.deepEqual(await v.tool('subscribe', { issueId: ISSUE, action: 'remove' }), fail('CANCELLED'));
  assert.equal(v.count('subscribe'), 3);
});

test('a property value follows its directory definition: options and people by ID, refused before the worker otherwise', async () => {
  const v = setup();
  await v.open(v.page);
  const set = (propertyId, value) => v.page('property', { issueId: ISSUE, propertyId, value });
  const result = await set(STAGE, '线上');
  assert.deepEqual(result, { ok: true, changed: true, properties: [{ id: STAGE, name: '环境', type: 'select', value: PROD, display: '线上' }] });
  assert.deepEqual(v.log, ['directory', 'property']);
  assert.deepEqual(v.last('property'), { ...scopeOf(), propertyId: STAGE, value: PROD });
  for (const [property, value, sent] of [[PLATFORMS, ['Web', IOS.toUpperCase()], [WEB, IOS]], [PLATFORMS, [], null], [OWNER, OTHER, OTHER],
    [DONE, false, false], [POINTS, -2.5, -2.5], [DAY, '2026-07-13', '2026-07-13'], [NOTES, '先看线上', '先看线上'], [STAGE, null, null]]) {
    assert.equal((await set(property, value)).ok, true);
    assert.deepEqual(v.last('property').value, sent, JSON.stringify(value));
  }
  const calls = v.count('property');
  for (const [property, value] of [[STAGE, '暂存'], [STAGE, IOS], [PLATFORMS, ['Web', 'Web']], [OWNER, AGENT], [OWNER, '夏天'],
    [DONE, 'true'], [POINTS, '3'], [POINTS, Infinity], [DAY, '2026-7-13'], [NOTES, 'a\nb'], [NOTES, ' 空格 '], [NOTES, ''],
    [FORMULA, '1'], [id(99), 'x'], ['环境', '线上']]) {
    assert.deepEqual(await set(property, value), fail('INVALID_PARAMS'), JSON.stringify([property, value]));
  }
  assert.deepEqual(await v.page('property', { issueId: ISSUE, propertyId: STAGE }), fail('INVALID_PARAMS'));
  assert.equal(v.count('property'), calls);
  await v.open(v.tool);
  assert.equal((await v.tool('property', { issueId: ISSUE, propertyId: PLATFORMS, value: ['iOS', 'Web'] })).ok, true);
  assert.match(v.dialogs.at(-1).body, /^修改属性 · LAB-237\n[^]*平台 → iOS、Web\n可在 Multica 窗口的「设置」里改成不问。$/);
  v.replies.property = fail('TIMEOUT');
  assert.deepEqual(await v.page('property', { issueId: ISSUE, propertyId: STAGE, value: '预发' }), fail('EDIT_UNCERTAIN'));
});

test('a description edit keeps the version recheck and the mention check; a chat tool sees who is notified', async () => {
  const v = setup();
  await v.open(v.page);
  const text = '## 目标\r\n首页更顺，[@夏天](mention://member/' + OTHER + ') 和 [@小岛助手](mention://agent/' + AGENT + ') 看看';
  const result = await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: text });
  assert.equal(result.ok, true);
  assert.equal(result.issue.body, text.replace('\r\n', '\n'));
  assert.deepEqual(v.log, ['directory', 'detail', 'edit']);
  assert.deepEqual(v.last('edit'), { ...scopeOf(), updated, revision: 3, field: 'description', value: text.replace('\r\n', '\n') });
  assert.equal(v.dialogs.length, 0);
  await v.open(v.page);
  for (const p of [{ value: '  ' }, { value: '[@冒名](mention://member/' + OTHER + ')' }, { value: 'x'.repeat(24001) },
    { value: 'a\u202eb' }, { value: 7 }]) {
    assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'description', ...p }), fail('INVALID_PARAMS'), JSON.stringify(p));
  }
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, changes: [{ field: 'description', value: '新' }, { field: 'status', value: 'done' }] }),
    fail('INVALID_PARAMS'));
  assert.equal(v.count('edit'), 1);
  // The page's version is checked before anything is sent.
  v.replies.detail = { ...v.replies.detail, revision: 9 };
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: '新的描述' }), fail('STALE'));
  assert.equal(v.count('edit'), 1);
  v.replies.detail = { ...v.replies.detail, revision: 3 };
  await v.open(v.tool);
  assert.equal((await v.tool('edit', { issueId: ISSUE, updated, field: 'description', value: text })).ok, true);
  const dialog = v.dialogs.at(-1).body;
  assert.match(dialog, /^确认修改 Multica 任务？\n[^]*LAB-237\n描述 → \d+ 字\n会通知 @夏天、@小岛助手\n本次请求禁止启动新运行。\n## 目标 首页更顺/);
  assert.doesNotMatch(dialog, /会叫醒/);
  await v.open(v.page);
  v.replies.edit = fail('TIMEOUT');
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: '新的描述' }), fail('EDIT_UNCERTAIN'));
  const w = setup({ ...ALL, description: false });
  await w.open(w.page);
  assert.deepEqual(await w.page('edit', { issueId: ISSUE, updated, field: 'description', value: '新的描述' }), fail('CLI_UNSUPPORTED'));
  assert.equal(w.count('edit'), 0);
});

test('runs, a run\'s messages and usage are read for the displayed issue only, in checked shapes', async () => {
  const v = setup();
  assert.deepEqual(await v.page('runs', { issueId: ISSUE }), fail('STALE'));
  await v.open(v.page);
  assert.deepEqual(await v.page('runs', { issueId: ISSUE }), { ok: true, runs: RUNS });
  assert.deepEqual(v.last('runs'), scopeOf());
  const messages = await v.page('runMessages', { issueId: ISSUE, runId: RUN_B.toUpperCase(), since: 0 });
  assert.deepEqual(messages, { ok: true, messages: [{ seq: 1, kind: 'text', text: '先读代码', at: '2026-03-01T02:00:01.000Z' },
    { seq: 2, kind: 'tool', text: 'Bash · command=npm test' }] });
  assert.deepEqual(v.last('runMessages'), { ...scopeOf(), runId: RUN_B, since: 0 });
  assert.deepEqual(await v.page('usage', { issueId: ISSUE }), { ok: true, usage: { input: 1200, output: 300, cacheRead: 5000, total: 1500, cost: 0.0421 } });
  for (const p of [{ runId: 'run-1' }, { runId: RUN_B, since: -1 }, { runId: RUN_B, since: 1.5 }, {}]) {
    assert.deepEqual(await v.page('runMessages', { issueId: ISSUE, ...p }), fail('INVALID_PARAMS'), JSON.stringify(p));
  }
  for (const [op, reply] of [['runs', { runs: [{ ...RUNS[0], status: 'paused' }] }], ['runs', { runs: Array(21).fill(RUNS[1]) }],
    ['runs', { runs: [{ ...RUNS[0], agent: 'x@example.org' }] }], ['runMessages', { runId: RUN_B, messages: [{ seq: 1, kind: 'text', text: 'a\u0007' }] }],
    ['runMessages', { runId: RUN_B, messages: Array.from({ length: 201 }, (_, i) => ({ seq: i, kind: 'text', text: 'x' })) }],
    ['runMessages', { runId: RUN_B, messages: [{ seq: 1, kind: 'shell', text: 'x' }] }], ['usage', { usage: { input: -1 } }],
    ['usage', { usage: { cost: '1' } }]]) {
    const saved = v.replies[op];
    v.replies[op] = { issueId: ISSUE, key: 'LAB-237', ...reply };
    assert.deepEqual(await v.page(op, { issueId: ISSUE, ...(op === 'runMessages' ? { runId: RUN_B } : {}) }), fail('SCHEMA_UNKNOWN'), op);
    v.replies[op] = saved;
  }
  const w = setup({ ...ALL, runs: false, usage: false });
  await w.open(w.page);
  for (const [op, p] of [['runs', {}], ['runMessages', { runId: RUN_B }], ['usage', {}]]) {
    assert.deepEqual(await w.page(op, { issueId: ISSUE, ...p }), fail('CLI_UNSUPPORTED'));
  }
  assert.equal(w.requests.filter(r => /runs|runMessages|usage/.test(r.method)).length, 0);
});

test('an uncertain rerun blocks another until the runs are read again; a chat tool confirms who starts working', async () => {
  const v = setup();
  await v.open(v.page);
  const rerun = await v.page('rerun', { issueId: ISSUE });
  assert.equal(rerun.ok, true);
  assert.equal(rerun.runs[0].status, 'queued');
  assert.deepEqual(v.log, ['rerun']);
  v.replies.rerun = fail('TIMEOUT');
  assert.deepEqual(await v.page('rerun', { issueId: ISSUE }), fail('RUN_UNCERTAIN'));
  assert.deepEqual(await v.page('rerun', { issueId: ISSUE }), fail('RUN_UNCERTAIN'));
  assert.equal(v.count('rerun'), 2, 'the second attempt never reached the worker');
  assert.equal((await v.page('runs', { issueId: ISSUE })).ok, true);
  v.replies.rerun = fail('STALE');
  assert.deepEqual(await v.page('rerun', { issueId: ISSUE }), fail('STALE'));
  assert.equal(v.count('rerun'), 3);
  await v.open(v.page);
  v.replies.rerun = p => ({ issueId: p.issueId, key: 'LAB-237', changed: true });
  assert.deepEqual(await v.page('rerun', { issueId: ISSUE }), { ok: true, changed: true }, 'a definite refusal does not lock reruns');
  // A chat tool's dialog says which agent starts working again; cancelling names the run.
  await v.open(v.tool);
  assert.equal((await v.tool('rerun', { issueId: ISSUE })).ok, true);
  assert.match(v.dialogs.at(-1).body, /^重跑 · LAB-237\n[^]*会叫醒 @小岛助手 重新开始干活。$/);
  assert.equal(v.dialogs.at(-1).danger, true);
  await v.open(v.tool);
  assert.equal((await v.tool('runs', { issueId: ISSUE })).ok, true);
  assert.deepEqual(await v.tool('cancelRun', { issueId: ISSUE, runId: RUN_B }),
    { ok: true, changed: true, runs: RUNS.map(r => r.id === RUN_B ? { ...r, status: 'cancelled' } : r) });
  assert.match(v.dialogs.at(-1).body, /^取消运行 · LAB-237\n[^]*小岛助手 · …00000081$/);
  await v.open(v.page);
  assert.equal((await v.page('cancelRun', { issueId: ISSUE, runId: RUN_A })).ok, true);
  assert.deepEqual(v.log, ['cancelRun']);
  v.replies.cancelRun = fail('UNKNOWN');
  assert.deepEqual(await v.page('cancelRun', { issueId: ISSUE, runId: RUN_B }), fail('RUN_UNCERTAIN'));
  assert.deepEqual(await v.page('cancelRun', { issueId: ISSUE, runId: 'x' }), fail('INVALID_PARAMS'));
});

test('a write that ends after its visit did is unclear, not outdated: a rerun stays locked until the runs are read', async () => {
  const writes = [['rerun', {}, 'RUN_UNCERTAIN'], ['cancelRun', { runId: RUN_B }, 'RUN_UNCERTAIN'], ['subscribe', { action: 'add' }, 'EDIT_UNCERTAIN'],
    ['blocker', { action: 'add', blockerId: NEW_WAIT }, 'EDIT_UNCERTAIN'], ['property', { propertyId: STAGE, value: PROD }, 'EDIT_UNCERTAIN']];
  for (const [op, params, error] of writes) {
    const v = setup();
    await v.open(v.page);
    // The directory is what a property is checked against.
    if (op === 'property') assert.equal((await v.page('directory')).ok, true);
    let there = true;
    const reply = v.replies[op];
    v.replies[op] = p => { there = false; return reply(p); };
    const send = () => v.service.run(op, { connectionId: v.connection.id, issueId: ISSUE, ...params }, { viewId: 'page', live: () => there, page: true });
    assert.deepEqual(await send(), fail(error), op);
    assert.equal(v.count(op), 1);
    // Gone before it was sent: nothing happened, and nothing is locked.
    assert.deepEqual(await send(), fail('STALE'), op);
    assert.equal(v.count(op), 1);
    there = true;
    v.replies[op] = reply;
    await v.open(v.page);
    if (op !== 'rerun') continue;
    assert.deepEqual(await send(), fail('RUN_UNCERTAIN'), 'the same click again starts no second run');
    assert.equal(v.count('rerun'), 1);
    assert.equal((await v.page('runs', { issueId: ISSUE })).ok, true);
    assert.equal((await send()).ok, true);
    assert.equal(v.count('rerun'), 2);
  }
});

test('a wait that follows from the stage is passed on as such and refused before the worker or a dialog', async () => {
  const v = setup();
  const staged = { id: NEW_WAIT, key: 'LAB-229', title: '接口定稿', status: 'todo', derived: true };
  const manual = v.replies.detail.dependencies.blockedBy[0];
  v.replies.detail = { ...v.replies.detail, dependencies: { blockedBy: [{ ...manual, derived: 'yes' }, staged], blocking: [] } };
  await v.page('list', { offset: 0 });
  assert.deepEqual((await v.page('detail', { issueId: ISSUE })).dependencies, { blockedBy: [manual, staged], blocking: [] }, 'only `true` marks one');
  for (const call of [v.page, v.tool]) {
    await v.open(call);
    assert.deepEqual(await call('blocker', { issueId: ISSUE, action: 'remove', blockerId: NEW_WAIT }), fail('DERIVED_WAIT'));
    assert.deepEqual(v.log, [], 'nobody is asked and nothing is sent');
  }
  // A change brings the list again, and with it which waits can go.
  await v.open(v.page);
  v.replies.blocker = p => ({ issueId: p.issueId, key: 'LAB-237', changed: true, dependencies: { blockedBy: [{ ...manual, derived: true }], blocking: [] } });
  assert.deepEqual((await v.page('blocker', { issueId: ISSUE, action: 'add', blockerId: id(42) })).dependencies.blockedBy, [{ ...manual, derived: true }]);
  assert.deepEqual(await v.page('blocker', { issueId: ISSUE, action: 'remove', blockerId: WAIT }), fail('DERIVED_WAIT'));
  assert.equal(v.count('blocker'), 1);
  // The worker reads the issue again: what it finds out reaches the page as itself, never as an uncertain change.
  await v.open(v.page);
  for (const error of ['DERIVED_WAIT', 'UNSUPPORTED']) {
    v.replies.blocker = fail(error);
    assert.deepEqual(await v.page('blocker', { issueId: ISSUE, action: 'remove', blockerId: WAIT }), fail(error));
  }
});

test('a rerun without a run to repeat is a definite answer and does not lock the next one', async () => {
  const v = setup();
  await v.open(v.page);
  const good = v.replies.rerun;
  v.replies.rerun = fail('NO_RUN');
  assert.deepEqual(await v.page('rerun', { issueId: ISSUE }), fail('NO_RUN'));
  v.replies.rerun = good;
  assert.equal((await v.page('rerun', { issueId: ISSUE })).ok, true);
  assert.deepEqual(v.log, ['rerun', 'rerun']);
});

test('every new operation needs its capability, and a saved connection learns the new ones from the directory', async () => {
  for (const [cap, op, p] of [['subscribe', 'subscribe', { action: 'add' }], ['blockers', 'blocker', { action: 'add', blockerId: NEW_WAIT }],
    ['properties', 'property', { propertyId: STAGE, value: '线上' }], ['rerun', 'rerun', {}], ['cancelRun', 'cancelRun', { runId: RUN_B }]]) {
    const v = setup({ ...ALL, [cap]: false });
    await v.open(v.page);
    assert.deepEqual(await v.page(op, { issueId: ISSUE, ...p }), fail('CLI_UNSUPPORTED'), op);
    assert.deepEqual(v.log, [], op);
  }
  const old = setup({});
  const directory = await old.page('directory');
  assert.deepEqual(directory.capabilities, ALL);
  assert.deepEqual(directory.properties.map(x => x.type), ['select', 'multi_select', 'actor', 'date', 'number', 'text', 'checkbox', 'other']);
  const saved = JSON.parse(old.files['multica.json']).connections[0].capabilities;
  for (const name of Object.keys(NEW)) assert.equal(saved[name], true, name);
  old.replies.directory = { ...old.replies.directory, properties: [{ id: STAGE, name: '环境', type: 'select', options: [{ id: 'staging', name: '预发' }] }] };
  assert.deepEqual(await old.page('directory', { refresh: true }), fail('SCHEMA_UNKNOWN'));
});

test('a chat tool\'s confirmations for the new writes stay within the dialog limit', async () => {
  const v = setup();
  const long = n => n + '名'.repeat(90);
  v.replies.directory = { ...v.replies.directory, members: [{ id: ACTOR, name: '阿杏', me: true }, { id: OTHER, name: long('夏天') }],
    agents: [{ id: AGENT, name: long('小岛助手') }],
    properties: [{ id: NOTES, name: long('备注'), type: 'text' }] };
  v.replies.detail = { ...v.replies.detail, issue: { ...v.replies.detail.issue, assignee: long('小岛助手') } };
  await v.open(v.tool);
  assert.equal((await v.tool('subscribe', { issueId: ISSUE, action: 'add', userId: AGENT })).ok, true);
  await v.open(v.tool);
  assert.equal((await v.tool('property', { issueId: ISSUE, propertyId: NOTES, value: '长'.repeat(500) })).ok, true);
  await v.open(v.tool);
  assert.equal((await v.tool('rerun', { issueId: ISSUE })).ok, true);
  await v.open(v.tool);
  const body = ['[@' + long('夏天') + '](mention://member/' + OTHER + ')', '[@' + long('小岛助手') + '](mention://agent/' + AGENT + ')',
    'x'.repeat(20000)].join(' ');
  assert.equal((await v.tool('edit', { issueId: ISSUE, updated, field: 'description', value: body })).ok, true);
  assert.equal(v.dialogs.length, 4);
  assert.ok(v.dialogs.every(d => d.body.length <= 300));
});

test('a follow or dependency change whose reply is lost is reported as uncertain, and a definite refusal as itself', async () => {
  const v = setup();
  await v.open(v.page);
  for (const [op, p] of [['subscribe', { action: 'add' }], ['blocker', { action: 'add', blockerId: NEW_WAIT }]]) {
    for (const error of ['TIMEOUT', 'UNKNOWN', 'SCHEMA_UNKNOWN', 'EDIT_UNCERTAIN']) {
      v.replies[op] = fail(error);
      assert.deepEqual(await v.page(op, { issueId: ISSUE, ...p }), fail('EDIT_UNCERTAIN'), op + ' ' + error);
    }
    v.replies[op] = fail('STALE');
    assert.deepEqual(await v.page(op, { issueId: ISSUE, ...p }), fail('STALE'), op);
    await v.open(v.page);
    v.replies[op] = p2 => ({ issueId: p2.issueId, key: 'LAB-237', changed: true, subscribers: [{ id: 'x', kind: 'member', name: 'y' }],
      dependencies: { blockedBy: 'none', blocking: [] } });
    assert.deepEqual(await v.page(op, { issueId: ISSUE, ...p }), fail('EDIT_UNCERTAIN'), op + ' with a malformed readback');
  }
});

test('a change the board declines comes back with its reason, and a declined page edit can be tried again', async () => {
  const v = setup();
  await v.open(v.page);
  const declined = reason => ({ ok: false, error: 'REFUSED', reason });
  v.replies.blocker = declined('这两个任务不能互相等待');
  assert.deepEqual(await v.page('blocker', { issueId: ISSUE, action: 'add', blockerId: NEW_WAIT }), declined('这两个任务不能互相等待'));
  // Words that are not one plain short line are dropped; the refusal itself stands.
  for (const reason of ['a\u202eb', 'x'.repeat(161), '', 7]) {
    v.replies.subscribe = declined(reason);
    assert.deepEqual(await v.page('subscribe', { issueId: ISSUE, action: 'add' }), fail('REFUSED'), JSON.stringify(reason));
  }
  // Only a refusal carries words.
  v.replies.property = { ok: false, error: 'STALE', reason: '别的' };
  assert.deepEqual(await v.page('property', { issueId: ISSUE, propertyId: STAGE, value: PROD }), fail('STALE'));
  // The issue was read back unchanged, so the page's next change is rechecked and sent.
  await v.open(v.page);
  const good = v.replies.edit;
  v.replies.edit = declined('描述太长');
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: '新的描述' }), declined('描述太长'));
  v.replies.edit = good;
  assert.equal((await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: '短一点' })).ok, true);
  assert.equal(v.count('edit'), 2);
  // An unconfirmed edit still needs the issue read again first.
  await v.open(v.page);
  v.replies.edit = fail('TIMEOUT');
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: '新的描述' }), fail('EDIT_UNCERTAIN'));
  v.replies.edit = good;
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: '新的描述' }), fail('STALE'));
  assert.equal(v.count('edit'), 3);
});

test('a description shown with parts left out is changed on the web only; the rest of the issue still changes here', async () => {
  const v = setup();
  const shown = { ...v.replies.detail.issue, body: '部署说明：… 见附件', bodyHidden: true };
  v.replies.detail = { ...v.replies.detail, issue: shown };
  await v.page('list', { offset: 0 });
  assert.equal((await v.page('detail', { issueId: ISSUE })).issue.bodyHidden, true);
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: '新的描述' }), fail('HIDDEN_TEXT'));
  assert.equal(v.count('edit'), 0, 'refused before the worker');
  await v.page('detail', { issueId: ISSUE });
  v.replies.edit = p => ({ issue: { ...ITEM, status: p.value, updated: '2026-03-02T00:00:00Z', facts: {} }, revision: 4 });
  assert.equal((await v.page('edit', { issueId: ISSUE, updated, field: 'status', value: 'done' })).ok, true);
  // The worker's own check reaches the page as itself, and only `true` counts as the flag.
  v.replies.detail = { ...v.replies.detail, issue: { ...shown, bodyHidden: 'yes' } };
  await v.open(v.page);
  assert.equal((await v.page('detail', { issueId: ISSUE })).issue.bodyHidden, undefined);
  v.replies.edit = fail('HIDDEN_TEXT');
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'description', value: '新的描述' }), fail('HIDDEN_TEXT'));
});
