// The chat tools' reads of agent runs and their changes to followers, dependencies,
// custom properties, the description and runs, through the actual agent entry point.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WorkbenchLogic } from '../../../src/app/logic.js';
import { BOARD_READ, BOARD_WRITE } from '../../../src/multica/service/agent.js';

const uuid = n => '0c0c0c0c-0000-4000-8000-' + String(n).padStart(12, '0');
const ACTOR = uuid(1), ISSUE = uuid(3), MEMBER = uuid(4), AGENT = uuid(10), WAIT = uuid(40), OTHER_WAIT = uuid(41);
const STAGE = uuid(60), POINTS = uuid(61), PLATFORMS = uuid(62), DONE = uuid(63), STAGING = uuid(70), PROD = uuid(71), IOS = uuid(72), WEB = uuid(73);
const RUN = uuid(80);
const caps = { search: true, list: true, get: true, comments: true, commentStdin: true, directory: true, subscribe: true, blockers: true,
  properties: true, description: true, runs: true, rerun: true, cancelRun: true, usage: true };
const connection = { id: 'a'.repeat(32), name: 'Sample', workspace: 'Lab', user: 'Sam', profile: null,
  api: 'https://api.example', web: 'https://web.example', directory: '/sample/bin', fingerprint: 'b'.repeat(64),
  actorId: ACTOR, workspaceId: '02020202-2222-4222-8222-222222222222', capabilities: caps };
const row = { id: ISSUE, key: 'LAB-12', title: 'Sample', mine: true, status: 'todo', priority: 'low', project: 'Home',
  updated: '2026-01-02T10:00:00Z', body: 'Review this.', assignee: '小岛助手', facts: { assigneeKind: 'agent' } };
const wait = { id: OTHER_WAIT, key: 'LAB-30', title: '登录页', mine: false, status: 'todo', priority: 'low', project: 'Home', updated: row.updated };
const RUNS = [{ id: RUN, agent: '小岛助手', agentId: AGENT, status: 'running', started: '2026-01-02T11:00:00.000Z' }];

function board() {
  const v = { calls: [], dialogs: [], params: {}, accepted: true, now: 1000 };
  v.replies = {
    list: { items: [row], nextOffset: 1, hasMore: false }, search: { items: [row, wait] },
    detail: p => p.issueId === OTHER_WAIT ? { issue: { ...wait, facts: {} } } : { issue: row, editable: ['status'], available: [], comments: [],
      subscribers: [{ id: MEMBER, kind: 'member', name: '夏天' }],
      dependencies: { blockedBy: [{ id: WAIT, key: 'LAB-20', title: '首页 <!-- 隐藏 -->', status: 'todo' }], blocking: [] },
      properties: [{ id: STAGE, name: '环境', type: 'select', value: STAGING, display: '预发' }] },
    directory: { members: [{ id: ACTOR, name: 'Sam', me: true }, { id: MEMBER, name: '夏天' }], agents: [{ id: AGENT, name: '小岛助手' }],
      squads: [], labels: [], projects: [], capabilities: caps,
      properties: [{ id: STAGE, name: '环境', type: 'select', options: [{ id: STAGING, name: '预发' }, { id: PROD, name: '线上' }] },
        { id: POINTS, name: '点数', type: 'number' }, { id: PLATFORMS, name: '平台', type: 'multi_select', options: [{ id: IOS, name: 'iOS' }, { id: WEB, name: 'Web' }] },
        { id: DONE, name: '已评审', type: 'checkbox' }] },
    runs: p => ({ issueId: p.issueId, key: row.key, runs: RUNS }),
    runMessages: p => ({ issueId: p.issueId, key: row.key, runId: p.runId, more: false,
      messages: Array.from({ length: 90 }, (_, i) => ({ seq: i + 1, kind: 'text', text: i ? '第 ' + i + ' 步' : '见 <!-- 隐藏 --> ' + 'x'.repeat(2000) })) }),
    usage: p => ({ issueId: p.issueId, key: row.key, usage: { input: 10, output: 5, total: 15 } }),
    subscribe: p => ({ issueId: p.issueId, key: row.key, changed: true, subscribers: [{ id: p.userId, kind: p.kind, name: '夏天' }] }),
    blocker: p => ({ issueId: p.issueId, key: row.key, changed: true,
      dependencies: { blockedBy: p.action === 'add' ? [{ id: p.blockerId, key: 'LAB-30', title: '登录页', status: 'todo' }] : [], blocking: [] } }),
    property: p => ({ issueId: p.issueId, key: row.key, changed: true, properties: [] }),
    edit: p => ({ issue: { ...row, updated: '2026-01-03T00:00:00Z', facts: {}, body: p.value }, revision: 2 }),
    rerun: p => ({ issueId: p.issueId, key: row.key, changed: true, runs: RUNS }),
    cancelRun: p => ({ issueId: p.issueId, key: row.key, changed: true, runs: [{ ...RUNS[0], status: 'cancelled' }] }),
  };
  const data = { version: 1, enabled: true, chat: 'all', active: connection.id, connections: [connection], bindings: [], protectedIds: [] };
  const host = {
    fs: async ({ op }) => { assert.equal(op, 'read'); return { ok: true, content: JSON.stringify(data) }; },
    node: { request: async req => {
      const op = req.method.split('/')[1];
      v.calls.push(op);
      v.params[op] = req.params;
      const reply = typeof v.replies[op] === 'function' ? v.replies[op](req.params) : v.replies[op];
      assert.ok(reply, op);
      return { ok: true, result: reply.ok === false ? reply : { ok: true, ...reply } };
    } },
    confirm: async args => { v.dialogs.push(args); return { ok: true, confirmed: v.accepted }; },
    send: async reply => { v.reply = reply; },
  };
  const logic = new WorkbenchLogic(host, { postMessage() {} }, { now: () => v.now, wait: () => 0 });
  v.call = async (args, tool = BOARD_READ) => {
    v.reply = null;
    await logic.onHostMessage({ tool, type: 'tool-call', args, callId: 'call-id' });
    assert.equal(v.reply.ok, true, JSON.stringify(v.reply));
    return v.reply.result.structuredContent;
  };
  v.review = async () => (await v.call({ action: 'issue', key: row.key })).review;
  v.write = async values => v.call({ key: row.key, review: await v.review(), ...values }, BOARD_WRITE);
  return v;
}

test('AI reads runs, one run\'s messages and usage of an issue as untrusted data, without the issue\'s own ID', async () => {
  const v = board();
  const runs = await v.call({ action: 'runs', key: row.key });
  assert.deepEqual(runs.runs, [{ id: RUN, agent: '小岛助手', status: 'running', started: '2026-01-02T11:00:00.000Z' }]);
  assert.equal(runs.untrustedBoardData, true);
  assert.equal(runs.review, undefined);
  assert.deepEqual(v.calls, ['search', 'detail', 'runs']);
  const messages = await v.call({ action: 'runMessages', key: row.key, runId: RUN.toUpperCase(), since: 0 });
  assert.equal(messages.messages.length, 80);
  assert.equal(messages.more, true);
  assert.equal(messages.messages[0].text.length, 1600);
  assert.equal(messages.messages[0].truncated, true);
  assert.doesNotMatch(messages.messages[0].text, /隐藏/);
  assert.deepEqual(v.params.runMessages.since, 0);
  assert.equal(messages.runId, RUN);
  const usage = await v.call({ action: 'usage', key: row.key });
  assert.deepEqual(usage.usage, { input: 10, output: 5, total: 15 });
  assert.doesNotMatch(JSON.stringify([runs, messages, usage]), new RegExp(ISSUE));
  for (const args of [{ action: 'runMessages', key: row.key }, { action: 'runs', key: row.key, runId: RUN },
    { action: 'runMessages', key: row.key, runId: RUN, since: -1 }, { action: 'usage' }]) {
    assert.equal((await v.call(args)).error, 'INVALID_PARAMS', JSON.stringify(args));
  }
  // The issue read lists who follows it, what it waits for and its properties, and what this CLI allows.
  const issue = await v.call({ action: 'issue', key: row.key });
  assert.deepEqual(issue.issue.subscribers, [{ id: MEMBER, kind: 'member', name: '夏天' }]);
  assert.deepEqual(issue.issue.dependencies, { blockedBy: [{ key: 'LAB-20', title: '首页 ', status: 'todo' }], blocking: [] });
  assert.deepEqual(issue.issue.properties, [{ id: STAGE, name: '环境', type: 'select', value: STAGING, display: '预发' }]);
  assert.deepEqual(Object.keys(issue.can).filter(k => issue.can[k]).sort(),
    ['blockers', 'cancelRun', 'description', 'properties', 'rerun', 'runs', 'subscribe', 'usage']);
  const directory = await v.call({ action: 'directory' });
  assert.deepEqual(directory.properties.map(p => p.name), ['环境', '点数', '平台', '已评审']);
  assert.equal(v.dialogs.length, 0);
});

test('AI follows, waits for an issue by key and stops waiting, each after a native confirmation', async () => {
  const v = board();
  const followed = await v.write({ subscribe: 'add', subscriberId: MEMBER, subscriberKind: 'member' });
  assert.deepEqual(followed.subscribers, [{ id: MEMBER, kind: 'member', name: '夏天' }]);
  assert.deepEqual([v.params.subscribe.action, v.params.subscribe.userId, v.params.subscribe.kind], ['add', MEMBER, 'member']);
  assert.match(v.dialogs.at(-1).body, /^关注 · LAB-12\n[^]*@夏天$/);
  // A new dependency is found by its key in a view of its own; the reviewed issue stays selected.
  v.calls = [];
  const waited = await v.write({ addBlocker: 'lab-30' });
  assert.equal(waited.ok, true, JSON.stringify(waited));
  assert.deepEqual(waited.dependencies, { blockedBy: [{ key: 'LAB-30', title: '登录页', status: 'todo' }], blocking: [] });
  assert.equal(v.params.blocker.blockerId, OTHER_WAIT);
  // The review's own search and detail, the key's search, the other issue's detail for the dialog, the change.
  assert.deepEqual(v.calls, ['search', 'detail', 'search', 'detail', 'blocker']);
  assert.match(v.dialogs.at(-1).body, /^添加依赖 · LAB-12\n[^]*等待 LAB-30 · 登录页\n可在 Multica 窗口的「设置」里改成不问。$/);
  // One it already waits for is known from the review.
  v.calls = [];
  assert.equal((await v.write({ removeBlocker: 'LAB-20' })).ok, true);
  assert.deepEqual(v.calls.slice(-1), ['blocker']);
  assert.equal(v.params.blocker.blockerId, WAIT);
  assert.equal(v.calls.filter(c => c === 'search').length, 1, 'only the review searched');
  assert.equal((await v.write({ addBlocker: 'LAB-99' })).error, 'ISSUE_NOT_FOUND');
  for (const bad of [{ addBlocker: 'LAB-12' }, { addBlocker: 'not a key' }, { addBlocker: 'LAB-30', removeBlocker: 'LAB-20' },
    { subscribe: 'watch' }, { subscriberId: MEMBER }, { subscribe: 'add', subscriberKind: 'agent' }, { subscribe: 'add', addBlocker: 'LAB-30' }]) {
    assert.equal((await v.write(bad)).error, 'INVALID_PARAMS', JSON.stringify(bad));
  }
  v.accepted = false;
  assert.equal((await v.write({ subscribe: 'remove' })).error, 'CANCELLED');
});

test('AI sees which waits follow from the stage and is told so, without a dialog, when it tries to remove one', async () => {
  const v = board();
  const detail = v.replies.detail;
  v.replies.detail = p => {
    const reply = detail(p);
    return reply.dependencies ? { ...reply, dependencies: { blockedBy: [...reply.dependencies.blockedBy,
      { id: OTHER_WAIT, key: 'LAB-30', title: '登录页', status: 'todo', derived: true }], blocking: [] } } : reply;
  };
  const { issue } = await v.call({ action: 'issue', key: row.key });
  assert.deepEqual(issue.dependencies.blockedBy, [{ key: 'LAB-20', title: '首页 ', status: 'todo' }, { key: 'LAB-30', title: '登录页', status: 'todo', derived: true }]);
  assert.equal((await v.write({ removeBlocker: 'LAB-30' })).error, 'DERIVED_WAIT');
  assert.equal(v.dialogs.length, 0);
  assert.equal(v.calls.includes('blocker'), false);
  assert.equal((await v.write({ removeBlocker: 'LAB-20' })).ok, true);
  // No run to repeat is an answer of its own, not an unknown outcome.
  v.replies.rerun = { ok: false, error: 'NO_RUN' };
  assert.equal((await v.write({ rerun: true })).error, 'NO_RUN');
});

test('AI sets custom properties in their type\'s form, replaces the description, reruns and cancels, each confirmed', async () => {
  const v = board();
  for (const [values, sent] of [[{ propertyId: POINTS, propertyValue: '3.5' }, 3.5], [{ propertyId: DONE, propertyValue: 'false' }, false],
    [{ propertyId: STAGE, propertyValue: '线上' }, PROD], [{ propertyId: PLATFORMS, propertyValues: ['iOS', 'Web'] }, [IOS, WEB]],
    [{ propertyId: PLATFORMS, propertyValue: 'Web' }, [WEB]], [{ propertyId: STAGE, unsetProperty: true }, null]]) {
    assert.equal((await v.write(values)).ok, true, JSON.stringify(values));
    assert.deepEqual(v.params.property.value, sent, JSON.stringify(values));
    assert.match(v.dialogs.at(-1).body, /^修改属性 · LAB-12\n/);
  }
  for (const bad of [{ propertyId: POINTS, propertyValue: 'three' }, { propertyId: DONE, propertyValue: 'yes' },
    { propertyId: STAGE, propertyValues: ['线上'] }, { propertyId: STAGE }, { propertyId: STAGE, propertyValue: '线上', unsetProperty: true },
    { propertyId: STAGE, unsetProperty: false }, { propertyId: uuid(99), propertyValue: 'x' }]) {
    assert.equal((await v.write(bad)).error, 'INVALID_PARAMS', JSON.stringify(bad));
  }
  const text = '新的描述，[@夏天](mention://member/' + MEMBER + ') 请看';
  const described = await v.write({ description: text });
  assert.deepEqual(described.changed, ['description']);
  assert.deepEqual([v.params.edit.field, v.params.edit.value], ['description', text]);
  assert.match(v.dialogs.at(-1).body, /描述 → \d+ 字\n会通知 @夏天\n本次请求禁止启动新运行。/);
  assert.equal((await v.write({ description: '  ' })).error, 'INVALID_PARAMS');
  assert.equal((await v.write({ description: 'x', title: 'y' })).error, 'INVALID_PARAMS');
  const rerun = await v.write({ rerun: true });
  assert.deepEqual(rerun.runs, [{ id: RUN, agent: '小岛助手', status: 'running', started: '2026-01-02T11:00:00.000Z' }]);
  assert.match(v.dialogs.at(-1).body, /^重跑 · LAB-12\n[^]*会叫醒 @小岛助手 重新开始干活。$/);
  const cancelled = await v.write({ cancelRunId: RUN });
  assert.equal(cancelled.runs[0].status, 'cancelled');
  assert.equal(v.params.cancelRun.runId, RUN);
  assert.match(v.dialogs.at(-1).body, /^取消运行 · LAB-12\n/);
  for (const bad of [{ rerun: false }, { rerun: true, cancelRunId: RUN }, { cancelRunId: 7 }]) {
    assert.equal((await v.write(bad)).error, 'INVALID_PARAMS', JSON.stringify(bad));
  }
  v.replies.rerun = { ok: false, error: 'TIMEOUT' };
  assert.equal((await v.write({ rerun: true })).error, 'RUN_UNCERTAIN');
  assert.equal((await v.write({ rerun: true })).error, 'RUN_UNCERTAIN', 'no second rerun before the runs are read again');
  assert.equal(v.calls.filter(c => c === 'rerun').length, 2);
});

test('the tool schemas offer the new reads and changes, each described in Chinese, and still no way to run a command', () => {
  const read = f => JSON.parse(readFileSync(new URL('../../../plugin/' + f, import.meta.url), 'utf8'));
  const manifest = read('ghost.json'), zh = read('locales/zh-CN.json').tools;
  const tools = Object.fromEntries(manifest.tools.map(t => [t.name, t]));
  const reads = tools[BOARD_READ].parameters.properties, writes = tools[BOARD_WRITE].parameters.properties;
  for (const action of ['runs', 'runMessages', 'usage']) assert.ok(reads.action.enum.includes(action), action);
  for (const name of ['runId', 'since']) assert.ok(reads[name] && zh[BOARD_READ].parameters['/properties/' + name], name);
  for (const name of ['description', 'subscribe', 'subscriberId', 'subscriberKind', 'addBlocker', 'removeBlocker', 'propertyId',
    'propertyValue', 'propertyValues', 'unsetProperty', 'rerun', 'cancelRunId']) {
    assert.ok(writes[name] && zh[BOARD_WRITE].parameters['/properties/' + name], name);
  }
  assert.equal(tools[BOARD_WRITE].approval, undefined);
  for (const op of ['taskModel', 'taskPermission', 'chatAsk', 'subscribe', 'blocker', 'property', 'runs', 'runMessages', 'rerun', 'cancelRun', 'usage']) {
    assert.ok(tools.multica_page.parameters.properties.op.enum.includes(op), op);
  }
  assert.ok(![BOARD_READ, BOARD_WRITE].some(name => /cliRun|"args"|"flags"/.test(JSON.stringify(tools[name].parameters))));
});
