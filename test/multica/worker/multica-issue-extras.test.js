// Subscribers, dependencies, custom properties, descriptions and agent runs of an issue, against a made-up CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../../plugin/node/multica/handler.cjs';
import isolation from '../../../plugin/node/shared/isolation.cjs';

const directory = '/trusted/sample cli', fingerprint = '4'.repeat(64);
const binary = { directory, fingerprint };
const login = { ...binary, api: 'https://api.example.org', profile: 'sample-C' };
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const actorId = id(1), workspaceId = id(2), issueId = id(3), other = id(4), elsewhere = id(5);
const agentId = id(10), oldAgent = id(11);
const waitA = id(40), waitB = id(41), waiter = id(42), foreign = id(43), missing = id(44);
const stage = id(60), platforms = id(61), owner = id(62), shipDate = id(63), points = id(64), notes = id(65), archived = id(66),
  formula = id(67), secret = id(68), checked = id(69), helpers = id(59);
const staging = id(70), prod = id(71), ios = id(72), web = id(73);
const runA = id(80), runB = id(81), runC = id(82), runForeign = id(83);
const scope = { ...login, actorId, workspaceId };
const target = { ...scope, issueId, key: 'LAB-237' };
const updated = '2026-03-01T00:00:00Z';
const ok = (stdout = '', stderr = '') => ({ code: 0, stdout, stderr });
const json = data => ok(JSON.stringify(data));
const out = 'output string  Format (json or table)';
const ticket = () => ({ id: issueId, workspace_id: workspaceId, identifier: 'LAB-237', number: 237, title: '首页改版', status: 'todo',
  priority: 'high', assignee_id: agentId, assignee_type: 'agent', updated_at: updated, revision: 3, description: '旧的描述' });

function docs() {
  const d = {};
  const add = (name, args, commands, options = []) => {
    const lines = ['USAGE', '  ' + ['multica', name, args, '[flags]'].filter(Boolean).join(' ')];
    if (commands) lines.push('COMMANDS', ...commands.split(' ').map(c => '  ' + c + ':  Help here'));
    if (options.length) lines.push('FLAGS', ...options.map(o => '      --' + o + '    Help here'));
    d[name] = lines.join('\n');
  };
  add('', '<command>', 'auth user workspace issue project agent squad label property', ['profile string', 'workspace-id string']);
  add('auth', '[command]', 'status');
  add('auth status');
  add('user', '[command]', 'profile');
  add('user profile', '[command]', 'get');
  add('user profile get', '', '', [out]);
  add('workspace', '[command]', 'list member');
  add('workspace list', '', '', [out]);
  add('workspace member', '[command]', 'list');
  add('workspace member list', '[workspace-id|slug|prefix]', '', [out]);
  add('issue', '[command]', 'list get comment update subscriber property runs run-messages rerun cancel-task usage');
  add('issue list', '', '', [out, 'assignee-id string', 'limit int', 'offset int']);
  add('issue get', '<id>', '', [out]);
  add('issue comment', '[command]', 'list add');
  add('issue comment list', '<issue-id>', '', [out]);
  add('issue comment add', '<issue-id>', '', [out, 'content-stdin']);
  add('issue update', '<id>', '', ['title string', 'status string', 'priority string', 'no-start', 'description-stdin',
    'blocked-by stringArray', 'remove-blocked-by stringArray', out]);
  add('issue subscriber', '[command]', 'add list remove');
  add('issue subscriber list', '<issue-id>', '', [out]);
  add('issue subscriber add', '<issue-id>', '', [out, 'user string', 'user-id string']);
  add('issue subscriber remove', '<issue-id>', '', [out, 'user string', 'user-id string']);
  add('issue property', '[command]', 'list set unset');
  add('issue property list', '<issue-id>', '', [out]);
  add('issue property set', '<issue-id>', '', ['name string  Property name or UUID (required)', out,
    'value string  Property value (required; see --help for per-type forms)']);
  add('issue property unset', '<issue-id>', '', ['name string  Property name or UUID (required)', out]);
  add('issue runs', '<issue-id>', '', ['full-id', out]);
  add('issue run-messages', '<task-id>', '', ['issue string', out, 'since int']);
  add('issue rerun', '<id>', '', [out]);
  add('issue cancel-task', '<task-id>', '', ['issue string', out]);
  add('issue usage', '<issue-id>', '', [out]);
  add('project', '[command]', 'list');
  add('project list', '', '', [out]);
  add('agent', '[command]', 'list');
  add('agent list', '', '', [out]);
  add('squad', '[command]', 'list');
  add('squad list', '', '', [out]);
  add('label', '[command]', 'list');
  add('label list', '', '', [out]);
  add('property', '[command]', 'get list');
  add('property list', '', '', ['include-archived', out]);
  return d;
}

const members = [
  { user_id: actorId, name: '阿杏', workspace_id: workspaceId },
  { user_id: other, name: '夏天', workspace_id: workspaceId },
  { user_id: elsewhere, name: '陈默', workspace_id: workspaceId, status: 'disabled' },
];
const definitions = () => [
  { id: stage, name: '环境', type: 'select', options: [{ id: staging, name: '预发' }, { id: prod, name: '线上' }] },
  { id: platforms, name: '平台', type: 'multi_select', options: [{ id: ios, name: 'iOS' }, { id: web, name: 'Web' }] },
  { id: owner, name: '验收人', type: 'actor' }, { id: helpers, name: '协作者', type: 'multi_actor' },
  { id: shipDate, name: '上线日', type: 'date' }, { id: points, name: '点数', type: 'number' },
  { id: notes, name: '备注', type: 'text' }, { id: checked, name: '已评审', type: 'checkbox' },
  { id: archived, name: '旧字段', type: 'text', archived_at: '2026-01-01T00:00:00Z' },
  { id: formula, name: '公式', type: 'formula' }, { id: secret, name: 'API key', type: 'text' },
];
const brief = (n, key, title, status = 'todo', extra = {}) => ({ id: n, identifier: key, title, status, workspace_id: workspaceId, ...extra });

function fixture() {
  const help = docs(), calls = [];
  const state = {
    subscribers: [{ issue_id: issueId, user_type: 'member', user_id: other, reason: 'creator' },
      { issue_id: issueId, user_type: 'agent', user_id: agentId, reason: 'assignee' }],
    blockedBy: [brief(waitA, 'LAB-230', '登录页')],
    blocking: [brief(waiter, 'LAB-240', '支付页', 'blocked')],
    values: [{ property_id: stage, name: '环境', type: 'select', value: staging },
      { property_id: owner, name: '验收人', type: 'actor', value: other },
      { property_id: notes, name: '备注', type: 'text', value: '见 /Users/sample/notes.txt 第二节' },
      { property_id: secret, name: 'API key', type: 'text', value: 'abc' }],
    issue: ticket(),
    runs: [{ id: runA, issue_id: issueId, agent_id: agentId, status: 'completed', started_at: '2026-03-01T01:00:00Z',
      completed_at: '2026-03-01T01:02:30Z' },
    { id: runB, issue_id: issueId, agent_id: agentId, status: 'running', started_at: '2026-03-01T02:00:00Z' }],
  };
  const value = (args, name) => args.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3);
  const responses = {
    'auth status': ok('Server: https://api.example.org\nUser: 阿杏\nToken: sample'),
    'user profile get': json({ id: actorId, name: '阿杏' }),
    'workspace list': json([{ id: workspaceId, name: '小岛工作室' }]),
    'workspace member list': json(members),
    'issue get': call => {
      const asked = call.args[call.args.indexOf('get') + 1];
      if (asked === issueId) return json({ ...state.issue, blocked_by: state.blockedBy, blocking: state.blocking });
      if (asked === waitB) return json(brief(waitB, 'LAB-231', '注册页'));
      if (asked === waitA) return json(brief(waitA, 'LAB-230', '登录页'));
      if (asked === foreign) return json(brief(foreign, 'OPS-12', '别处', 'todo', { workspace_id: other }));
      return { code: 1, stdout: '', stderr: '404 issue not found' };
    },
    'issue comment list': json([{ id: id(90), issue_id: issueId, author_id: other, author_type: 'member', content: '看看', created_at: updated }]),
    'agent list': json([{ id: agentId, name: '小岛助手' }, { id: oldAgent, name: '旧助手', archived_at: '2026-01-01T00:00:00Z' }]),
    'squad list': json([]), 'label list': json([]), 'project list': json([]),
    'issue subscriber list': () => json(state.subscribers),
    'issue subscriber add': call => {
      const who = value(call.args, 'user-id') || actorId;
      state.subscribers.push({ issue_id: issueId, user_type: who === agentId ? 'agent' : 'member', user_id: who });
      return json({ ok: true });
    },
    'issue subscriber remove': call => {
      const who = value(call.args, 'user-id') || actorId;
      state.subscribers = state.subscribers.filter(s => s.user_id !== who);
      return json({ ok: true });
    },
    'issue property list': () => json({ properties: state.values }),
    'issue property set': call => {
      const name = value(call.args, 'name'), raw = value(call.args, 'value');
      const def = definitions().find(x => x.id === name);
      const parsed = def.type.startsWith('multi_') ? raw.split(',') : def.type === 'number' ? Number(raw) :
        def.type === 'checkbox' ? raw === 'true' : raw;
      state.values = [...state.values.filter(v => v.property_id !== name), { property_id: name, name: def.name, type: def.type, value: parsed }];
      return ok('Set');
    },
    'issue property unset': call => {
      state.values = state.values.filter(v => v.property_id !== value(call.args, 'name'));
      return ok('Unset');
    },
    'property list': json(definitions()),
    'issue update': call => {
      if (call.stdin !== undefined) state.issue = { ...state.issue, description: call.stdin, updated_at: '2026-03-02T00:00:00Z' };
      const waits = value(call.args, 'blocked-by'), over = value(call.args, 'remove-blocked-by');
      if (waits) state.blockedBy.push(brief(waits, 'LAB-231', '注册页'));
      if (over) state.blockedBy = state.blockedBy.filter(b => b.id !== over);
      return json({});
    },
    'issue runs': () => json(state.runs),
    'issue rerun': () => {
      state.runs = [{ id: runC, issue_id: issueId, agent_id: agentId, status: 'queued', created_at: '2026-03-02T00:00:00Z' }, ...state.runs];
      return json({ task_id: runC });
    },
    'issue cancel-task': call => {
      state.runs = state.runs.map(r => r.id === call.args[call.args.indexOf('cancel-task') + 1] ? { ...r, status: 'cancelled' } : r);
      return json({});
    },
  };
  const handler = createHandler({
    inspectProgram: async () => ({ executable: directory + '/multica', fingerprint, verify: async () => {} }),
    runProgram: async call => {
      calls.push(call);
      const { args, api } = call;
      if (!api) {
        const doc = help[args.slice(0, -1).join(' ')];
        return doc === undefined ? { code: 1, stdout: '', stderr: 'unknown command' } : ok(doc);
      }
      const start = (call.profile === null ? 0 : 2) + (args.includes('--workspace-id') ? 2 : 0);
      const rest = args.slice(start).join(' ');
      const name = Object.keys(responses).sort((a, b) => b.length - a.length).find(n => rest === n || rest.startsWith(n + ' '));
      const reply = typeof responses[name] === 'function' ? responses[name](call) : responses[name];
      if (reply instanceof Error) throw reply;
      return reply ?? ok('');
    },
  });
  const run = (method, params) => handler('multica/' + method, params);
  const online = () => calls.filter(c => c.api);
  const tail = c => c.args.slice(c.args.indexOf('--workspace-id') + 2);
  const WRITE = /^issue (?:subscriber (?:add|remove)|property (?:set|unset)|rerun|cancel-task|update)\b/;
  const writes = () => online().map(tail).filter(a => WRITE.test(a.join(' ')));
  const helpOf = path => calls.some(c => !c.api && c.args.join(' ') === (path ? path + ' --help' : '--help'));
  return { help, calls, state, responses, run, online, tail, writes, helpOf };
}
const reject = (response, code) => assert.deepEqual(response, { ok: false, error: code });
const lost = () => Object.assign(new Error(), { code: 'TIMEOUT' });

test('the probe and the directory report the new capabilities from the same feature rows', async () => {
  const f = fixture();
  const names = ['subscribe', 'blockers', 'properties', 'description', 'runs', 'rerun', 'cancelRun', 'usage'];
  const probe = await f.run('probe', binary);
  for (const name of names) assert.equal(probe.capabilities[name], true, name);
  const listed = await f.run('directory', scope);
  for (const name of names) assert.equal(listed.capabilities[name], true, name);
  f.help['issue run-messages'] = f.help['issue run-messages'].replace('--issue string', '--task string');
  f.help['issue subscriber add'] = f.help['issue subscriber add'].replace('--user-id string', '--member string');
  f.help.issue = f.help.issue.replace('  cancel-task:  Help here\n', '');
  f.help['issue update'] = f.help['issue update'].replace('--description-stdin', '--description-file string');
  const less = (await f.run('probe', binary)).capabilities;
  assert.deepEqual(names.map(n => less[n]), [false, true, true, false, false, true, false, true]);
  f.help[''] = f.help[''].replace('  property:  Help here', '  other:  Help here');
  assert.equal((await f.run('probe', binary)).capabilities.properties, false);
  // Account checks, then agents, squads, labels, projects and property definitions.
  assert.equal(f.online().length, 4 + 5, 'only the directory read went online');
});

test('subscribers, dependencies and custom property values arrive with the discussion, never before the body', async () => {
  const f = fixture();
  const handle = 'ab'.repeat(16);
  const first = await f.run('detail', { ...scope, issueId, split: handle });
  assert.equal(first.deferred, true);
  assert.equal(first.subscribers, undefined);
  for (const path of ['issue subscriber', 'property']) assert.equal(f.helpOf(path), false, path);
  assert.ok(!f.online().some(c => /subscriber|property/.test(f.tail(c).join(' '))));
  const before = f.online().length;
  const second = await f.run('detail', { ...scope, issueId, resume: handle });
  assert.equal(second.ok, true);
  assert.equal(f.helpOf('issue subscriber list'), true);
  assert.deepEqual(second.subscribers, [{ id: other, kind: 'member', name: '夏天' }, { id: agentId, kind: 'agent', name: '小岛助手' }]);
  assert.deepEqual(second.dependencies, { blockedBy: [{ id: waitA, key: 'LAB-230', title: '登录页', status: 'todo' }],
    blocking: [{ id: waiter, key: 'LAB-240', title: '支付页', status: 'blocked' }] });
  // Names for people and options, a text value without its path, and no private field.
  assert.deepEqual(second.properties, [
    { id: stage, name: '环境', type: 'select', value: staging, display: '预发' },
    { id: owner, name: '验收人', type: 'actor', value: other, display: '夏天' },
    { id: notes, name: '备注', type: 'text', value: '见 /Users/sample/notes.txt 第二节', display: '见 … 第二节' },
  ]);
  assert.equal(second.comments.length, 1);
  const reads = f.online().slice(before).map(c => f.tail(c).slice(0, 3).join(' '));
  assert.deepEqual(reads, ['issue comment list', 'issue subscriber list', 'issue property list', 'property list --output', 'agent list --output']);
  assert.equal(f.writes().length, 0);
});

test('each extra is optional: a missing command, a refused or malformed read leaves the issue as it is', async () => {
  const handle = 'cd'.repeat(16);
  const split = async f => {
    assert.equal((await f.run('detail', { ...scope, issueId, split: handle })).deferred, true);
    return f.run('detail', { ...scope, issueId, resume: handle });
  };
  const f = fixture();
  f.help.issue = f.help.issue.replace('  subscriber:  Help here\n', '');
  Object.assign(f.state, { blockedBy: 'not a list', blocking: undefined });
  f.responses['issue property list'] = json({ properties: 'not a list' });
  const result = await split(f);
  assert.equal(result.ok, true);
  assert.equal(result.comments.length, 1);
  for (const key of ['subscribers', 'dependencies', 'properties']) assert.equal(result[key], undefined, key);
  assert.ok(!f.online().some(c => f.tail(c).join(' ').startsWith('issue subscriber')));
  // A list that names another issue is left out as a whole, and one the server did not send is none.
  const g = fixture();
  g.responses['issue subscriber list'] = json({ issue_id: other, subscribers: [] });
  Object.assign(g.state, { blockedBy: undefined, blocking: undefined });
  g.responses['issue property list'] = json({ workspace_id: other, properties: [] });
  const scoped = await split(g);
  for (const key of ['subscribers', 'dependencies', 'properties']) assert.equal(scoped[key], undefined, key);
  // Rows of another workspace or issue, the issue itself and unnamed rows are dropped one by one.
  const h = fixture();
  h.state.subscribers.push({ issue_id: other, user_type: 'member', user_id: actorId }, { user_type: 'robot', user_id: id(99) },
    { user_type: 'agent', user_id: oldAgent }, { user_type: 'member', user_id: id(98) });
  h.state.blockedBy.push(brief(foreign, 'OPS-12', '别处', 'todo', { workspace_id: other }), brief(issueId, 'LAB-237', '自己'),
    { id: id(97), identifier: 'not a key', title: 'x' });
  const rows = await split(h);
  assert.deepEqual(rows.subscribers.map(s => s.id), [other, agentId, oldAgent]);
  assert.deepEqual(rows.dependencies.blockedBy.map(b => b.key), ['LAB-230']);
});

test('the extras stay within their count and size limits, keeping the signed-in person among the subscribers', async () => {
  const f = fixture();
  f.responses['workspace member list'] = json([...members, ...Array.from({ length: 80 }, (_, i) => ({ user_id: id(1000 + i), name: '成员' + i }))]);
  f.state.subscribers = [...Array.from({ length: 80 }, (_, i) => ({ user_type: 'member', user_id: id(1000 + i) })),
    { user_type: 'member', user_id: actorId }];
  f.state.blockedBy = Array.from({ length: 45 }, (_, i) => brief(id(2000 + i), 'LAB-' + (500 + i), '长'.repeat(400)));
  f.state.values = Array.from({ length: 60 }, (_, i) => ({ property_id: id(3000 + i), name: '字段' + i, type: 'text', value: '值'.repeat(400) }));
  const handle = 'ef'.repeat(16);
  await f.run('detail', { ...scope, issueId, split: handle });
  const result = await f.run('detail', { ...scope, issueId, resume: handle });
  assert.equal(result.ok, true);
  assert.equal(result.subscribers.length, 50);
  assert.deepEqual(result.subscribers[0], { id: actorId, kind: 'member', name: '阿杏', me: true });
  assert.ok(result.dependencies.blockedBy.length <= 30 && result.dependencies.blockedBy.every(b => b.title.length <= 200));
  assert.ok(result.properties.length <= 40);
  assert.ok(Buffer.byteLength(JSON.stringify(result.properties)) <= 24 * 1024);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 192 * 1024);
  assert.equal(result.comments.length, 1, 'comments keep their room');
});

test('the directory lists active custom property definitions with their options', async () => {
  const f = fixture();
  const result = await f.run('directory', scope);
  assert.deepEqual(result.properties, [
    { id: stage, name: '环境', type: 'select', options: [{ id: staging, name: '预发' }, { id: prod, name: '线上' }] },
    { id: platforms, name: '平台', type: 'multi_select', options: [{ id: ios, name: 'iOS' }, { id: web, name: 'Web' }] },
    { id: owner, name: '验收人', type: 'actor' }, { id: helpers, name: '协作者', type: 'multi_actor' },
    { id: shipDate, name: '上线日', type: 'date' }, { id: points, name: '点数', type: 'number' },
    { id: notes, name: '备注', type: 'text' }, { id: checked, name: '已评审', type: 'checkbox' },
    { id: formula, name: '公式', type: 'other' },
  ]);
  assert.equal(result.partial, false);
  assert.ok(f.online().some(c => f.tail(c).join(' ') === 'property list --output json'), 'archived definitions stay out by default');
  f.responses['property list'] = json([{ id: stage, name: '环境', type: 'select', workspace_id: other }]);
  reject(await f.run('directory', scope), 'SCOPE_MISMATCH');
  f.responses['property list'] = { code: 1, stdout: '', stderr: '403 forbidden' };
  assert.deepEqual([(await f.run('directory', scope)).properties, (await f.run('directory', scope)).partial], [[], true]);
  const g = fixture();
  g.help[''] = g.help[''].replace('  property:  Help here', '  other:  Help here');
  const none = await g.run('directory', scope);
  assert.deepEqual([none.properties, none.partial], [[], false]);
});

test('following an issue: the caller by default, a member or an agent from fresh lists, read back once', async () => {
  const f = fixture();
  const follow = params => f.run('subscribe', { ...target, ...params });
  const me = await follow({ action: 'add' });
  assert.equal(me.changed, true);
  assert.deepEqual(me.subscribers.at(-1), { id: actorId, kind: 'member', name: '阿杏', me: true });
  assert.deepEqual(f.writes().at(-1), ['issue', 'subscriber', 'add', issueId]);
  assert.equal((await follow({ action: 'add' })).changed, false, 'already following: nothing is sent');
  assert.equal(f.writes().length, 1);
  assert.equal((await follow({ action: 'remove', userId: other.toUpperCase() })).changed, true);
  assert.deepEqual(f.writes().at(-1), ['issue', 'subscriber', 'remove', issueId, '--user-id=' + other]);
  f.state.subscribers = [];
  assert.equal((await follow({ action: 'add', userId: agentId, kind: 'agent' })).subscribers[0].kind, 'agent');
  for (const [params, code] of [[{ action: 'add', userId: oldAgent }, 'STALE'], [{ action: 'add', userId: elsewhere }, 'STALE'],
    [{ action: 'add', userId: other, kind: 'agent' }, 'STALE'], [{ action: 'watch' }, 'INVALID_PARAMS'],
    [{ action: 'add', kind: 'member' }, 'INVALID_PARAMS'], [{ action: 'add', userId: '夏天' }, 'INVALID_PARAMS']]) {
    reject(await follow(params), code);
  }
  reject(await f.run('subscribe', { ...target, key: 'LAB-999', action: 'add' }), 'SCOPE_MISMATCH');
  assert.equal(f.writes().length, 3);
  f.responses['issue subscriber add'] = lost();
  reject(await follow({ action: 'add', userId: other }), 'EDIT_UNCERTAIN');
  assert.equal(f.writes().length, 4);
  assert.deepEqual(f.tail(f.online().at(-1)).slice(0, 3), ['issue', 'subscriber', 'list']);
});

test('an issue waits only for another issue of this workspace, and the change is read back', async () => {
  const f = fixture();
  const wait = (action, blockerId) => f.run('blocker', { ...target, action, blockerId });
  const added = await wait('add', waitB);
  assert.equal(added.changed, true);
  assert.deepEqual(added.dependencies.blockedBy.map(b => b.key), ['LAB-230', 'LAB-231']);
  assert.deepEqual(f.writes().at(-1), ['issue', 'update', issueId, '--blocked-by=' + waitB, '--no-start']);
  assert.equal((await wait('add', waitB)).changed, false);
  reject(await wait('add', issueId), 'INVALID_PARAMS');
  reject(await wait('add', waiter), 'INVALID_PARAMS');
  reject(await wait('add', missing), 'STALE');
  reject(await wait('add', 'LAB-231'), 'INVALID_PARAMS');
  reject(await wait('add', foreign), 'SCOPE_MISMATCH');
  assert.equal(f.writes().length, 1);
  assert.deepEqual((await wait('remove', waitA)).dependencies.blockedBy.map(b => b.key), ['LAB-231']);
  assert.deepEqual(f.writes().at(-1), ['issue', 'update', issueId, '--remove-blocked-by=' + waitA, '--no-start']);
  assert.equal((await wait('remove', waitA)).changed, false);
  f.responses['issue update'] = ok('');
  reject(await wait('remove', waitB), 'EDIT_UNCERTAIN');
  assert.equal(f.writes().length, 3);
});

test('a custom property is set by its type with option and member IDs, and cleared with unset', async () => {
  const f = fixture();
  const set = (propertyId, value) => f.run('property', { ...target, propertyId, value });
  const shown = result => Object.fromEntries(result.properties.map(p => [p.name, [p.value, p.display]]));
  assert.deepEqual(shown(await set(stage, '线上'))['环境'], [prod, '线上']);
  assert.deepEqual(f.writes().at(-1), ['issue', 'property', 'set', issueId, '--name=' + stage, '--value=' + prod]);
  assert.deepEqual(shown(await set(platforms, [web, 'iOS']))['平台'], [[ios, web], 'iOS, Web']);
  assert.deepEqual(f.writes().at(-1).at(-1), '--value=' + [ios, web].sort().join(','));
  assert.equal((await set(owner, actorId.toUpperCase())).changed, true);
  assert.deepEqual(f.writes().at(-1).at(-1), '--value=' + actorId);
  for (const [property, value, arg] of [[points, 3.5, '3.5'], [shipDate, '2026-07-13', '2026-07-13'], [checked, true, 'true'],
    [notes, '- 先看预发', '- 先看预发'], [helpers, [other], other]]) {
    assert.equal((await set(property, value)).changed, true);
    assert.equal(f.writes().at(-1).at(-1), '--value=' + arg);
  }
  const cleared = await set(notes, null);
  assert.equal(cleared.properties.some(p => p.id === notes), false);
  assert.deepEqual(f.writes().at(-1), ['issue', 'property', 'unset', issueId, '--name=' + notes]);
  assert.equal((await set(checked, false)).changed, true);
  assert.equal((await set(stage, prod)).changed, false, 'the same value is not sent again');
  const sent = f.writes().length;
  for (const [property, value, code] of [[stage, '暂存', 'STALE'], [stage, ios, 'STALE'], [points, '3', 'INVALID_PARAMS'],
    [points, 1e21, 'INVALID_PARAMS'], [shipDate, '2026-02-30', 'INVALID_PARAMS'], [owner, elsewhere, 'STALE'],
    [owner, '夏天', 'INVALID_PARAMS'], [notes, ' 前后空格 ', 'INVALID_PARAMS'], [notes, 'a\nb', 'INVALID_PARAMS'],
    [platforms, [ios, ios], 'INVALID_PARAMS'], [formula, '1', 'INVALID_PARAMS'], [archived, 'x', 'STALE'], [secret, 'x', 'STALE'],
    [checked, 'yes', 'INVALID_PARAMS'], [id(99), 'x', 'STALE']]) {
    reject(await set(property, value), code);
  }
  reject(await f.run('property', { ...target, propertyId: stage }), 'INVALID_PARAMS');
  assert.equal(f.writes().length, sent);
  f.responses['issue property set'] = ok('');
  reject(await set(stage, staging), 'EDIT_UNCERTAIN');
  assert.equal(f.writes().length, sent + 1);
});

test('a new description goes on stdin with the version check and suppression, and is read back as stored', async () => {
  const f = fixture();
  const text = '## 目标\n\n首页滚动更顺，[@夏天](mention://member/' + other + ') 帮忙看。\n';
  const edit = extra => f.run('edit', { ...target, updated, revision: 3, field: 'description', value: text, ...extra });
  const result = await edit();
  assert.equal(result.ok, true);
  assert.equal(result.issue.body, text.trim());
  const sent = f.online().find(c => c.stdin !== undefined);
  assert.equal(sent.stdin, text);
  assert.deepEqual(f.tail(sent), ['issue', 'update', issueId, '--description-stdin', '--no-start']);
  assert.equal(f.writes().length, 1);
  reject(await edit({ value: '再改一次' }), 'STALE');
  reject(await f.run('edit', { ...target, updated: '2026-03-02T00:00:00Z', revision: 4, field: 'description', value: text }), 'STALE');
  for (const bad of [{ value: '' }, { value: '[@x](mention://robot/' + other + ')' }, { value: 'x'.repeat(24001) },
    { changes: [{ field: 'description', value: 'a' }, { field: 'title', value: 'b' }], field: undefined, value: undefined }]) {
    const { field, value, ...rest } = { ...target, updated, field: 'description', value: text, ...bad };
    reject(await f.run('edit', { ...rest, ...(field !== undefined ? { field, value } : {}) }), 'INVALID_PARAMS');
  }
  assert.equal(f.writes().length, 1);
  const g = fixture();
  g.responses['issue update'] = () => json({});
  reject(await g.run('edit', { ...target, updated, field: 'description', value: '新的描述' }), 'EDIT_UNCERTAIN');
  assert.equal(g.writes().length, 1);
  g.help['issue update'] = g.help['issue update'].replace('--description-stdin', '--description-file string');
  assert.equal((await g.run('probe', binary)).capabilities.description, false);
  reject(await g.run('edit', { ...target, updated, field: 'description', value: '新的描述' }), 'CLI_UNSUPPORTED');
  assert.equal(g.writes().length, 1);
});

test('of the commands of an issue only three writes may take standard input', () => {
  const { stdinCommand } = isolation;
  const head = ['--profile', 'sample-C', '--workspace-id', workspaceId];
  assert.equal(stdinCommand([...head, 'issue', 'update', issueId, '--description-stdin', '--no-start'], 'sample-C'), true);
  assert.equal(stdinCommand(['--workspace-id', workspaceId, 'issue', 'update', issueId, '--description-stdin'], null), true);
  assert.equal(stdinCommand([...head, 'issue', 'create', '--title=x', '--description-stdin'], 'sample-C'), true);
  assert.equal(stdinCommand([...head, 'issue', 'comment', 'add', issueId, '--content-stdin'], 'sample-C'), true);
  for (const args of [[...head, 'issue', 'update', issueId, '--title=x'], [...head, 'issue', 'property', 'set', issueId, '--description-stdin'],
    [...head, 'issue', 'comment', 'add', issueId], [...head, 'agent', 'update', '--description-stdin']]) {
    assert.equal(stdinCommand(args, 'sample-C'), false, args.join(' '));
  }
});

test('runs come newest first with states, agent names, durations and scrubbed errors', async () => {
  const f = fixture();
  f.state.runs = [...f.state.runs, { id: runC, issue_id: issueId, agent_id: oldAgent, status: 'failed', started_at: '2026-02-28T00:00:00Z',
    completed_at: '2026-02-28T00:00:05Z', error: 'token=s3cr3t-value rejected\u001b[31m' },
  ...Array.from({ length: 30 }, (_, i) => ({ id: id(4000 + i), status: ['pending', 'canceled', 'paused'][i % 3], created_at: '2026-01-01T00:00:00Z' }))];
  const result = await f.run('runs', target);
  assert.equal(result.runs.length, 20);
  assert.deepEqual(result.runs.slice(0, 3), [
    { id: runB, agent: '小岛助手', status: 'running', agentId, started: '2026-03-01T02:00:00.000Z' },
    { id: runA, agent: '小岛助手', status: 'done', agentId, started: '2026-03-01T01:00:00.000Z', finished: '2026-03-01T01:02:30.000Z', ms: 150000 },
    { id: runC, agent: '旧助手', status: 'failed', agentId: oldAgent, started: '2026-02-28T00:00:00.000Z', finished: '2026-02-28T00:00:05.000Z',
      ms: 5000, error: '… rejected' },
  ]);
  assert.deepEqual([...new Set(result.runs.slice(3).map(r => r.status))].sort(), ['cancelled', 'other', 'queued']);
  assert.equal(f.writes().length, 0);
  f.state.runs.push({ id: runForeign, issue_id: other, status: 'running' });
  reject(await f.run('runs', target), 'SCOPE_MISMATCH');
});

test('run messages: oldest first after `since`, tool inputs without paths or secrets, within count and size limits', async () => {
  const f = fixture();
  const messages = [
    { seq: 3, type: 'tool_use', tool: 'Bash', input: { command: 'npm test', description: 'run tests', file_path: '/Users/sample/x', token: 'abc' },
      task_id: runB, created_at: '2026-03-01T02:00:03Z' },
    { seq: 1, type: 'text', content: '先读一下代码', task_id: runB, created_at: '2026-03-01T02:00:01Z' },
    { seq: 2, type: 'thinking', content: [{ type: 'text', text: '想一想' }] },
    { seq: 4, type: 'tool_result', output: { stdout: 'ok 12 tests\nAuthorization: bearer abc.def' } },
    { seq: 5, type: 'error', content: 'exit 1 \u202e' },
    { seq: 6, type: 'tool_use', tool: 'Read', input: { path: '~/secret.txt', limit: 20, query: 'see https://example.org/x' } },
    { seq: 7, type: 'text', content: '' },
  ];
  f.responses['issue run-messages'] = call => json(messages.filter(m => !call.args.includes('--since=4') || m.seq > 4));
  const read = extra => f.run('runMessages', { ...target, runId: runB, ...extra });
  const result = await read();
  assert.deepEqual(result.messages, [
    { seq: 1, kind: 'text', text: '先读一下代码', at: '2026-03-01T02:00:01.000Z' },
    { seq: 2, kind: 'other', text: '想一想' },
    { seq: 3, kind: 'tool', text: 'Bash · command=npm test, description=run tests', at: '2026-03-01T02:00:03.000Z' },
    { seq: 4, kind: 'result', text: 'ok 12 tests\nAuthorization: …' },
    { seq: 5, kind: 'error', text: 'exit 1' },
    { seq: 6, kind: 'tool', text: 'Read · limit=20' },
  ]);
  assert.equal(result.more, undefined);
  const call = f.online().at(-1);
  assert.deepEqual(f.tail(call), ['issue', 'run-messages', runB, '--issue=LAB-237', '--output', 'json']);
  assert.equal(call.maxBytes, 16 * 1024 * 1024);
  const later = await read({ since: 4 });
  assert.deepEqual(later.messages.map(m => m.seq), [5, 6]);
  assert.ok(f.tail(f.online().at(-1)).includes('--since=4'));
  // At most 200 messages and about 118 KiB per reply; `more` says where to continue.
  f.responses['issue run-messages'] = json(Array.from({ length: 260 }, (_, i) => ({ seq: i + 1, type: 'text', content: 'x'.repeat(100) })));
  const many = await read();
  assert.deepEqual([many.messages.length, many.messages.at(-1).seq, many.more], [200, 200, true]);
  f.responses['issue run-messages'] = json(Array.from({ length: 100 }, (_, i) => ({ seq: i + 1, type: 'text', content: '长'.repeat(5000) })));
  const big = await read();
  assert.equal(big.more, true);
  assert.ok(big.messages.every(m => m.text.length <= 4000) && Buffer.byteLength(JSON.stringify(big.messages)) <= 118 * 1024);
  reject(await read({ runId: runForeign }), 'STALE');
  f.responses['issue run-messages'] = json([{ seq: 1, type: 'text', content: 'x', task_id: runA }]);
  reject(await read(), 'SCOPE_MISMATCH');
  const g = fixture();
  g.help['issue run-messages'] = g.help['issue run-messages'].replace('--since int', '--after int');
  reject(await g.run('runMessages', { ...target, runId: runB, since: 2 }), 'CLI_UNSUPPORTED');
  reject(await g.run('runMessages', { ...target, runId: runB, since: -1 }), 'INVALID_PARAMS');
  assert.equal(f.writes().length + g.writes().length, 0);
});

test('a rerun is verified by a new run and an unknown outcome is never sent again', async () => {
  const f = fixture();
  const result = await f.run('rerun', target);
  assert.equal(result.changed, true);
  assert.equal(result.runs[0].id, runC);
  assert.deepEqual(f.writes(), [['issue', 'rerun', issueId]]);
  f.state.issue = { ...ticket(), assignee_id: other, assignee_type: 'member' };
  reject(await f.run('rerun', target), 'STALE');
  assert.equal(f.writes().length, 1);
  const g = fixture();
  g.responses['issue rerun'] = lost();
  reject(await g.run('rerun', target), 'RUN_UNCERTAIN');
  assert.equal(g.writes().length, 1);
  // A lost reply after the run was queued still counts once the new run is read back.
  const h = fixture();
  h.responses['issue rerun'] = () => {
    h.state.runs = [{ id: runC, issue_id: issueId, agent_id: agentId, status: 'queued' }, ...h.state.runs];
    return { code: 1, stdout: '', stderr: 'connection reset' };
  };
  assert.equal((await h.run('rerun', target)).changed, true);
  const k = fixture();
  k.responses['issue rerun'] = Object.assign(new Error(), { code: 'ROUTE_UNVERIFIED' });
  reject(await k.run('rerun', target), 'RUN_UNCERTAIN');
});

test('cancelling: only a run of this issue, a finished run is left alone, and the state is read back', async () => {
  const f = fixture();
  const cancel = runId => f.run('cancelRun', { ...target, runId });
  const result = await cancel(runB);
  assert.equal(result.changed, true);
  assert.equal(result.runs.find(r => r.id === runB).status, 'cancelled');
  assert.deepEqual(f.writes(), [['issue', 'cancel-task', runB, '--issue=LAB-237']]);
  assert.equal((await cancel(runA)).changed, false);
  reject(await cancel(runForeign), 'STALE');
  assert.equal(f.writes().length, 1);
  const g = fixture();
  g.responses['issue cancel-task'] = { code: 1, stdout: '', stderr: 'server error' };
  reject(await g.run('cancelRun', { ...target, runId: runB }), 'RUN_UNCERTAIN');
  assert.equal(g.writes().length, 1);
});

test('a change the board turns down keeps its reason, once the read-back shows nothing changed', async () => {
  const refuse = words => ({ code: 1, stdout: '', stderr: 'Error: Invalid request: ' + words + '\n' });
  const f = fixture();
  f.responses['issue update'] = refuse('这两个任务不能互相等待');
  assert.deepEqual(await f.run('blocker', { ...target, action: 'add', blockerId: waitB }),
    { ok: false, error: 'REFUSED', reason: '这两个任务不能互相等待' });
  assert.equal(f.writes().length, 1);
  f.responses['issue update'] = refuse('issue ' + waitB + ' at https://board.example.org/x by ops@example.org in /Users/sample/a.txt\u0007 is locked ' + '很长'.repeat(200));
  const long = await f.run('blocker', { ...target, action: 'add', blockerId: waitB });
  assert.equal(long.error, 'REFUSED');
  assert.match(long.reason, /^issue … at … by … in … is locked 很长/);
  assert.ok(!/[0-9a-f]{8}-|https?:|@|\/Users|\u0007/.test(long.reason), long.reason);
  assert.equal(Array.from(long.reason).length, 160);
  for (const lead of ['Request conflict: ', 'Request too large: ']) {
    f.responses['issue update'] = { code: 1, stdout: '', stderr: 'Error: ' + lead + 'set the parent first\n' };
    assert.deepEqual(await f.run('blocker', { ...target, action: 'add', blockerId: waitB }), { ok: false, error: 'REFUSED', reason: 'set the parent first' });
  }
  // The read-back wins when the change took after all.
  f.responses['issue update'] = () => { f.state.blockedBy.push(brief(waitB, 'LAB-231', '注册页')); return refuse('slow'); };
  assert.equal((await f.run('blocker', { ...target, action: 'add', blockerId: waitB })).changed, true);
  // Without the board's words, or when the read-back fails, the outcome stays unknown.
  const g = fixture();
  g.responses['issue subscriber add'] = { code: 1, stdout: '', stderr: 'boom' };
  reject(await g.run('subscribe', { ...target, action: 'add' }), 'EDIT_UNCERTAIN');
  let reads = 0;
  g.responses['issue subscriber add'] = refuse('关注已关闭');
  g.responses['issue subscriber list'] = () => ++reads > 1 ? { code: 1, stdout: '', stderr: 'timeout' } : json(g.state.subscribers);
  reject(await g.run('subscribe', { ...target, action: 'add' }), 'EDIT_UNCERTAIN');
  // Properties, descriptions and runs carry the reason the same way.
  const h = fixture();
  h.responses['issue property set'] = refuse('这个字段已锁定');
  assert.equal((await h.run('property', { ...target, propertyId: stage, value: prod })).reason, '这个字段已锁定');
  h.responses['issue update'] = refuse('描述太长');
  assert.deepEqual(await h.run('edit', { ...target, updated, field: 'description', value: '新的描述' }),
    { ok: false, error: 'REFUSED', reason: '描述太长' });
  h.responses['issue rerun'] = refuse('智能体已离线');
  assert.equal((await h.run('rerun', target)).reason, '智能体已离线');
  h.responses['issue cancel-task'] = refuse('运行已结束');
  assert.equal((await h.run('cancelRun', { ...target, runId: runB })).reason, '运行已结束');
  // A read the board turns down is no refused change: an optional part is still left out quietly.
  const k = fixture();
  k.responses['issue property list'] = refuse('properties are off');
  const handle = 'ef'.repeat(16);
  assert.equal((await k.run('detail', { ...scope, issueId, split: handle })).deferred, true);
  const read = await k.run('detail', { ...scope, issueId, resume: handle });
  assert.equal(read.ok, true);
  assert.equal(read.properties, undefined);
});

test('a description shown with a credential or a cut tail is flagged and never replaced from here', async () => {
  const f = fixture();
  f.state.issue = { ...ticket(), description: '部署说明：token: abc123 见附件' };
  const first = await f.run('detail', { ...scope, issueId, split: '12'.repeat(16) });
  assert.equal(first.issue.body, '部署说明：… 见附件');
  assert.equal(first.issue.bodyHidden, true);
  reject(await f.run('edit', { ...target, updated, field: 'description', value: '部署说明：… 见附件' }), 'HIDDEN_TEXT');
  f.state.issue = { ...ticket(), description: 'x'.repeat(24001) };
  reject(await f.run('edit', { ...target, updated, field: 'description', value: '短一点' }), 'HIDDEN_TEXT');
  assert.equal(f.writes().length, 0);
  // Line endings and outer spaces alone are no hidden part.
  const g = fixture();
  g.state.issue = { ...ticket(), description: '  第一行\r\n第二行  ' };
  const plain = await g.run('detail', { ...scope, issueId, split: '34'.repeat(16) });
  assert.equal(plain.issue.body, '第一行\n第二行');
  assert.equal(plain.issue.bodyHidden, undefined);
  assert.equal((await g.run('edit', { ...target, updated, field: 'description', value: '第三行' })).ok, true);
});

test('token usage is read as one total or summed from rows per model', async () => {
  const f = fixture();
  const usage = () => f.run('usage', target);
  f.responses['issue usage'] = json({ issue_id: issueId, input_tokens: 1200, output_tokens: 300, cache_read_tokens: 5000, cost_usd: 0.0421 });
  assert.deepEqual((await usage()).usage, { input: 1200, output: 300, cacheRead: 5000, total: 1500, cost: 0.0421 });
  f.responses['issue usage'] = json({ by_model: [{ model: 'a', input_tokens: 10, output_tokens: 5, total_tokens: 15 },
    { model: 'b', input_tokens: 20, output_tokens: 1, total_tokens: 21 }] });
  assert.deepEqual((await usage()).usage, { input: 30, output: 6, total: 36 });
  f.responses['issue usage'] = json({ task_count: 0 });
  reject(await usage(), 'SCHEMA_UNKNOWN');
  f.responses['issue usage'] = json({ issue_id: other, input_tokens: 1 });
  reject(await usage(), 'SCOPE_MISMATCH');
  assert.equal(f.writes().length, 0);
});

test('every new operation names one issue by ID and key, and refuses extra or malformed fields before any command', async () => {
  const f = fixture();
  for (const [op, params] of [['runs', { ...scope, issueId }], ['usage', { ...target, key: 'not a key' }], ['rerun', { ...target, extra: 1 }],
    ['cancelRun', { ...target, runId: 'run-1' }], ['runMessages', { ...target }], ['subscribe', { ...target, action: 'add', userId: actorId, kind: 'squad' }],
    ['blocker', { ...target, action: 'add' }], ['property', { ...target, propertyId: stage, value: { id: staging } }],
    ['property', { ...target, propertyId: stage, value: Array(51).fill('x') }], ['property', { ...target, propertyId: stage, value: 'x'.repeat(501) }]]) {
    reject(await f.run(op, params), 'INVALID_PARAMS');
  }
  assert.equal(f.calls.length, 0);
});
