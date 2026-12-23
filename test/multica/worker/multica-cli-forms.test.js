// What an issue waits for, starting the agent again and linked pull requests, with the forms of the commands CLIs have for them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../../plugin/node/multica/handler.cjs';

const directory = '/trusted/sample cli', fingerprint = '6'.repeat(64);
const binary = { directory, fingerprint };
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const actorId = id(1), workspaceId = id(2), issueId = id(3), other = id(4);
const agentId = id(10), helper = id(11), squadId = id(12), otherSquad = id(13);
const waitA = id(40), waitB = id(41), staged = id(42), waiter = id(43), foreign = id(44), missing = id(45);
const run = n => id(80 + n);
const scope = { ...binary, api: 'https://api.example.org', profile: 'sample-F', actorId, workspaceId };
const target = { ...scope, issueId, key: 'LAB-237' };
const ok = (stdout = '', stderr = '') => ({ code: 0, stdout, stderr });
const json = data => ok(JSON.stringify(data));
const failed = stderr => ({ code: 1, stdout: '', stderr: stderr + '\n' });
const lost = () => Object.assign(new Error(), { code: 'TIMEOUT' });
const NOT_FOUND = 'The requested resource was not found. Check the ID, or run the matching `list` command to see what exists in this workspace.';

const out = 'output string   Output format: table or json (default "json")';
const WAITS = ['blocked-by stringArray          Add an issue to wait for', 'remove-blocked-by stringArray   Remove a manual blocker'];
const NO_START = 'no-start   Apply the update without starting an agent run';

function page(path, usages, commands, flags) {
  const lines = ['About this command', '', 'USAGE', ...usages.map(u => '  ' + ['multica', path, u, '[flags]'].filter(Boolean).join(' '))];
  if (commands) lines.push('', 'COMMANDS', ...commands.split(' ').map(c => '  ' + c + ':  About it'));
  return [...lines, '', 'FLAGS', '  -h, --help   help', ...flags.map(f => '      --' + f)].join('\n');
}

// The official CLI's forms by default. `rerun` adds the older command, and `update`, `rerunTask`, `pulls` and `comments`
// change or leave out the official ones.
function docs({ update = [...WAITS, NO_START, out], rerun = false, rerunTask = true, pulls = ['<id>', '<command>'], comments = true } = {}) {
  const d = {};
  const add = (path, usage, commands, ...flags) => { d[path] = page(path, [usage].flat(), commands, flags); };
  add('', '<command> <subcommand>', 'auth user workspace issue agent', 'profile string        Configuration profile', 'workspace-id string   Workspace ID');
  add('auth', '<command>', 'status');
  add('auth status', '');
  add('user', '<command>', 'profile');
  add('user profile', '<command>', 'get');
  add('user profile get', '', null, out);
  add('workspace', '<command>', 'list member');
  add('workspace list', '', null, out);
  add('workspace member', '<command>', 'list');
  add('workspace member list', '', null, out);
  add('issue', '<command>', ['get', comments && 'comment', 'update', pulls && 'pull-requests', 'runs', rerunTask && 'rerun-task',
    rerun && 'rerun'].filter(Boolean).join(' '));
  add('issue get', '<id>', null, out);
  add('issue comment', '<command>', 'list');
  add('issue comment list', '<issue-id>', null, out);
  add('issue update', '<id>', null, ...update);
  add('issue pull-requests', pulls || '', 'link unlink', out);
  add('issue runs', '<issue-id>', null, out);
  add('issue rerun-task', '<run-id>', null, 'fresh   Start with a new session', 'issue string   Issue to scope a short run ID', out);
  add('issue rerun', '<id>', null, out);
  add('agent', '<command>', 'list');
  add('agent list', '', null, out);
  return d;
}

const wait = (n, key, title, via = 'manual', extra = {}) => ({ id: n, identifier: key, title, status: 'todo', via, closed: false, ...extra });
const finished = (n, agent, day, extra = {}) => ({ id: run(n), issue_id: issueId, workspace_id: workspaceId, agent_id: agent, status: 'completed',
  created_at: `2026-03-0${day}T00:00:00Z`, started_at: `2026-03-0${day}T00:01:00Z`, completed_at: `2026-03-0${day}T00:09:00Z`, ...extra });

function fixture(forms) {
  const help = docs(forms), calls = [];
  const state = {
    issue: { id: issueId, workspace_id: workspaceId, identifier: 'LAB-237', number: 237, title: '首页改版', status: 'todo', priority: 'high',
      assignee_id: agentId, assignee_type: 'agent', updated_at: '2026-03-01T00:00:00Z', description: '正文',
      blocked_by: [wait(waitA, 'LAB-230', '登录页'), wait(staged, 'LAB-229', '接口定稿', 'stage')], blocked_count: 2,
      blocking: [wait(waiter, 'LAB-240', '支付页')] },
    runs: [finished(1, agentId, 1), finished(2, agentId, 2), finished(3, helper, 3)],
  };
  const others = { [waitA]: 'LAB-230', [waitB]: 'LAB-231', [staged]: 'LAB-229', [waiter]: 'LAB-240' };
  const value = (args, name) => args.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3);
  const add = n => { state.issue.blocked_by = [...state.issue.blocked_by, wait(n, others[n], '注册页')]; };
  const remove = n => { state.issue.blocked_by = state.issue.blocked_by.filter(row => row.id !== n); };
  const again = agent => { state.runs = [{ id: run(9), issue_id: issueId, agent_id: agent, status: 'queued', created_at: '2026-03-09T00:00:00Z' }, ...state.runs]; };
  const responses = {
    'auth status': ok('Server: https://api.example.org\nUser: 阿杏\nToken: sample'),
    'user profile get': json({ id: actorId, name: '阿杏' }),
    'workspace list': json([{ id: workspaceId, name: '小岛工作室' }]),
    'workspace member list': json([{ user_id: actorId, name: '阿杏', workspace_id: workspaceId }]),
    'issue get': ({ args }) => {
      const asked = args[args.indexOf('get') + 1];
      if (asked === issueId) return json(state.issue);
      if (asked === foreign) return json({ id: foreign, workspace_id: other, identifier: 'OPS-12', number: 12, title: '别处', status: 'todo' });
      return others[asked] ? json({ id: asked, workspace_id: workspaceId, identifier: others[asked], title: '另一张', status: 'todo' }) : failed(NOT_FOUND);
    },
    'issue comment list': json([]),
    'agent list': json([{ id: agentId, name: '小岛助手' }, { id: helper, name: '阿帆' }]),
    'issue update': ({ args }) => {
      if (value(args, 'blocked-by')) add(value(args, 'blocked-by'));
      if (value(args, 'remove-blocked-by')) remove(value(args, 'remove-blocked-by'));
      return json(state.issue);
    },
    'issue pull-requests': json({ pull_requests: [{ id: id(90), workspace_id: workspaceId, provider: 'github', number: 7, title: '首页滚动更顺', state: 'open',
      merged_at: null, pr_created_at: '2026-03-02T08:00:00Z' }], auto_complete: { enabled: true }, auto_link: null }),
    'issue runs': () => json(state.runs),
    'issue rerun-task': ({ args }) => {
      again(state.runs.find(r => r.id === args[args.indexOf('rerun-task') + 1]).agent_id);
      return json({ id: run(9) });
    },
    'issue rerun': () => { again(agentId); return json({ id: run(9) }); },
  };
  const handler = createHandler({
    inspectProgram: async () => ({ executable: directory + '/multica', fingerprint, verify: async () => {} }),
    runProgram: async call => {
      calls.push(call);
      const { args, api } = call;
      if (!api) return help[args.slice(0, -1).join(' ')] === undefined ? failed('unknown command') : ok(help[args.slice(0, -1).join(' ')]);
      const rest = tail(call).join(' ');
      const name = Object.keys(responses).sort((a, b) => b.length - a.length).find(n => rest === n || rest.startsWith(n + ' '));
      const reply = typeof responses[name] === 'function' ? responses[name](call) : responses[name];
      if (reply instanceof Error) throw reply;
      return reply ?? failed('unknown command');
    },
  });
  const tail = ({ args }) => args.slice(args.includes('--workspace-id') ? args.indexOf('--workspace-id') + 2 : 2);
  const online = () => calls.filter(c => c.api).map(c => tail(c).join(' '));
  const sent = () => online().filter(line => /^issue (?:update|rerun|rerun-task)\b/.test(line));
  const ask = (op, params) => handler('multica/' + op, params);
  return { help, state, responses, ask, online, sent, remove, again, split: async () => {
    const handle = 'ab'.repeat(16);
    const first = await ask('detail', { ...scope, issueId, split: handle }), before = online().length;
    return { first, second: await ask('detail', { ...scope, issueId, resume: handle }), extra: online().slice(before) };
  } };
}
const reject = (response, code) => assert.deepEqual(response, { ok: false, error: code });
const SHOWN = { blockedBy: [{ id: waitA, key: 'LAB-230', title: '登录页', status: 'todo' }, { id: staged, key: 'LAB-229', title: '接口定稿', status: 'todo', derived: true }],
  blocking: [{ id: waiter, key: 'LAB-240', title: '支付页', status: 'todo' }] };

test('what an issue waits for comes with the issue: the second half of a split read brings it without a command', async () => {
  const f = fixture(), { first: body, second: rest, extra } = await f.split();
  assert.deepEqual([body.deferred, body.dependencies], [true, undefined], 'the body comes first, on its own');
  assert.deepEqual(rest.dependencies, SHOWN);
  // The comments and the assignee's name; no command for the lists.
  assert.deepEqual(extra, ['issue comment list ' + issueId + ' --output json', 'agent list --output json']);
  assert.equal(f.online().filter(line => line.startsWith('issue get')).length, 1);
  // A CLI without a comment list reads the issue in one piece; the lists are in it already.
  const whole = fixture({ comments: false });
  const detail = await whole.ask('detail', { ...scope, issueId });
  assert.deepEqual([detail.ok, detail.deferred, detail.dependencies], [true, undefined, SHOWN]);
  // One that cannot change them only names them.
  const { first, second } = await fixture({ update: [NO_START, out] }).split();
  assert.deepEqual([second.dependencies, first.issue.facts.blockedBy], [undefined, ['LAB-230 · 登录页', 'LAB-229 · 接口定稿']]);
});

test('an issue that comes without the lists still opens; it shows no dependencies and nothing is sent for them', async () => {
  const f = fixture();
  delete f.state.issue.blocked_by;
  delete f.state.issue.blocking;
  const { first, second } = await f.split();
  assert.deepEqual([first.ok, second.ok, second.dependencies], [true, true, undefined]);
  reject(await f.ask('blocker', { ...target, action: 'add', blockerId: waitB }), 'UNSUPPORTED');
  assert.deepEqual(f.sent(), []);
  // The server leaves out what waits for the issue when it could not read that; the rest is shown.
  const g = fixture();
  delete g.state.issue.blocking;
  assert.deepEqual((await g.split()).second.dependencies, { ...SHOWN, blocking: [] });
  // A malformed list, or one that names another workspace, is left out as a whole or by row.
  const h = fixture();
  h.state.issue.blocked_by = [...h.state.issue.blocked_by, wait(foreign, 'OPS-12', '别处', 'manual', { workspace_id: other }), wait(issueId, 'LAB-237', '自己'), 'LAB-1'];
  assert.deepEqual((await h.split()).second.dependencies, SHOWN);
});

test('a wait is one update with suppression, sent by ID and read back from the issue', async () => {
  const f = fixture(), change = (action, blockerId) => f.ask('blocker', { ...target, action, blockerId });
  const added = await change('add', waitB.toUpperCase());
  assert.equal(added.changed, true);
  assert.deepEqual(added.dependencies.blockedBy.map(b => b.key), ['LAB-230', 'LAB-229', 'LAB-231']);
  assert.deepEqual(f.sent(), ['issue update ' + issueId + ' --blocked-by=' + waitB + ' --no-start']);
  assert.deepEqual(f.online().slice(4), ['issue get ' + issueId + ' --output json', 'issue get ' + waitB + ' --output json',
    'issue update ' + issueId + ' --blocked-by=' + waitB + ' --no-start', 'issue get ' + issueId + ' --output json']);
  assert.equal((await change('add', waitB)).changed, false, 'already waiting: nothing is sent');
  assert.equal((await change('add', staged)).changed, false, 'also when the stage says so');
  const removed = await change('remove', waitA);
  assert.deepEqual([removed.changed, removed.dependencies.blockedBy.map(b => b.key)], [true, ['LAB-229', 'LAB-231']]);
  assert.equal(f.sent().at(-1), 'issue update ' + issueId + ' --remove-blocked-by=' + waitA + ' --no-start');
  assert.equal((await change('remove', waitA)).changed, false);
  for (const [blockerId, code] of [[issueId, 'INVALID_PARAMS'], [waiter, 'INVALID_PARAMS'], ['LAB-231', 'INVALID_PARAMS'],
    [missing, 'STALE'], [foreign, 'SCOPE_MISMATCH']]) reject(await change('add', blockerId), code);
  assert.equal(f.sent().length, 2);
});

test('a wait that follows from the stage is marked and never removed by hand', async () => {
  const plain = fixture();
  reject(await plain.ask('blocker', { ...target, action: 'remove', blockerId: staged }), 'DERIVED_WAIT');
  assert.deepEqual(plain.sent(), []);
  assert.equal((await plain.ask('blocker', { ...target, action: 'remove', blockerId: waitA })).changed, true);
  // Also one past the rows shown.
  const f = fixture();
  f.state.issue.blocked_by = [...Array.from({ length: 40 }, (_, i) => wait(id(500 + i), 'LAB-' + (500 + i), '等待')), wait(staged, 'LAB-229', '接口定稿', 'stage')];
  reject(await f.ask('blocker', { ...target, action: 'remove', blockerId: staged }), 'DERIVED_WAIT');
});

test('a refused wait keeps the board\'s words, a lost reply is settled by the issue, and nothing is sent twice', async () => {
  const add = f => f.ask('blocker', { ...target, action: 'add', blockerId: waitB });
  const f = fixture();
  f.responses['issue update'] = failed('Invalid request: an issue cannot wait for its own parent');
  assert.deepEqual(await add(f), { ok: false, error: 'REFUSED', reason: 'an issue cannot wait for its own parent' });
  f.responses['issue update'] = lost();
  reject(await add(f), 'EDIT_UNCERTAIN');
  assert.equal(f.sent().length, 2);
  // The change took although its reply was lost: the issue read back says so.
  const g = fixture();
  g.responses['issue update'] = () => { g.state.issue.blocked_by.push(wait(waitB, 'LAB-231', '注册页')); return lost(); };
  assert.equal((await add(g)).changed, true);
  // An issue that comes back without its lists proves nothing.
  const h = fixture();
  h.responses['issue update'] = () => { delete h.state.issue.blocked_by; delete h.state.issue.blocking; return json({}); };
  reject(await add(h), 'EDIT_UNCERTAIN');
  assert.equal(h.sent().length, 1);
});

test('a wait is only changed by an update that has all its options, the one that starts no run included', async () => {
  for (const update of [[WAITS[0], NO_START, out], [WAITS[0].replace('stringArray', '           '), WAITS[1], NO_START, out], [...WAITS, out]]) {
    const g = fixture({ update });
    assert.equal((await g.ask('probe', binary)).capabilities.blockers, false);
    reject(await g.ask('blocker', { ...target, action: 'add', blockerId: waitB }), 'CLI_UNSUPPORTED');
    assert.deepEqual(g.online(), []);
  }
});

test('starting the assigned agent again repeats its own latest finished run, and a new run confirms it', async () => {
  const f = fixture();
  f.state.runs.push(finished(4, agentId, 4, { status: 'running', completed_at: null }));
  const result = await f.ask('rerun', target);
  assert.deepEqual([result.changed, result.runs[0].id, result.runs[0].agent], [true, run(9), '小岛助手']);
  // Not the newer run of another agent, and not the one still going.
  assert.deepEqual(f.sent(), ['issue rerun-task ' + run(2)]);
  // A failed or cancelled run is finished too, and one past the twenty shown still counts.
  const g = fixture();
  g.state.runs = [...Array.from({ length: 25 }, (_, i) => finished(20 + i, helper, 5)), finished(5, agentId, 2, { status: 'failed' }), finished(6, agentId, 1)];
  assert.equal((await g.ask('rerun', target)).changed, true);
  assert.deepEqual(g.sent(), ['issue rerun-task ' + run(5)]);
  const h = fixture({ rerunTask: false, rerun: true });
  assert.equal((await h.ask('rerun', target)).changed, true);
  assert.deepEqual(h.sent(), ['issue rerun ' + issueId]);
  const k = fixture({ rerun: true });
  assert.equal((await k.ask('rerun', target)).changed, true);
  assert.deepEqual(k.sent(), ['issue rerun-task ' + run(2)]);
});

test('a squad starts again with its latest finished run, told apart from other squads where the list names them', async () => {
  const held = (squad, runs) => {
    const f = fixture();
    Object.assign(f.state.issue, { assignee_type: 'squad', assignee_id: squad });
    if (runs) f.state.runs = runs;
    return f;
  };
  const plain = held(squadId);
  assert.equal((await plain.ask('rerun', target)).changed, true);
  assert.deepEqual(plain.sent(), ['issue rerun-task ' + run(3)], 'no run names a squad: the latest finished one');
  const mixed = [finished(1, agentId, 1, { squad_id: squadId }), finished(2, helper, 2, { squad_id: squadId.toUpperCase() }),
    finished(3, agentId, 3, { squad_id: otherSquad }), finished(4, agentId, 4)];
  const named = held(squadId, mixed);
  assert.equal((await named.ask('rerun', target)).changed, true);
  assert.deepEqual(named.sent(), ['issue rerun-task ' + run(2)]);
  const newcomer = held(id(14), mixed);
  reject(await newcomer.ask('rerun', target), 'NO_RUN');
  assert.deepEqual(newcomer.sent(), []);
});

test('without a finished run of its own the assigned agent is not started by a guess', async () => {
  for (const runs of [[], [finished(1, helper, 1)], [finished(1, agentId, 1, { status: 'running', completed_at: null })],
    [{ id: run(1), issue_id: issueId, status: 'completed' }]]) {
    const f = fixture();
    f.state.runs = runs;
    reject(await f.ask('rerun', target), 'NO_RUN');
    assert.deepEqual(f.sent(), []);
  }
  const f = fixture();
  Object.assign(f.state.issue, { assignee_type: 'member', assignee_id: actorId });
  reject(await f.ask('rerun', target), 'STALE');
  assert.deepEqual(f.sent(), []);
});

test('a repeated run keeps the rules of a rerun: a reason when refused, uncertain when unknown, never sent twice', async () => {
  const f = fixture();
  f.responses['issue rerun-task'] = failed('Invalid request: the source task is a triage run');
  assert.deepEqual(await f.ask('rerun', target), { ok: false, error: 'REFUSED', reason: 'the source task is a triage run' });
  f.responses['issue rerun-task'] = lost();
  reject(await f.ask('rerun', target), 'RUN_UNCERTAIN');
  assert.equal(f.sent().length, 2);
  // Queued although its reply was lost.
  f.responses['issue rerun-task'] = () => { f.again(agentId); return lost(); };
  assert.equal((await f.ask('rerun', target)).changed, true);
});

test('linked pull requests are read from a command that also groups subcommands, dated by their own creation', async () => {
  const f = fixture();
  const { first } = await f.split();
  assert.ok(first.available.includes('pulls'));
  const section = await f.ask('section', { ...scope, issueId, section: 'pulls' });
  assert.deepEqual(section.rows, [{ name: 'github #7', value: '首页滚动更顺', state: 'open', when: '2026-03-02T08:00:00Z' }]);
  assert.equal(f.online().at(-1), 'issue pull-requests ' + issueId + ' --output json');
  assert.equal((await f.ask('probe', binary)).partial, false);
  // Only next to the plain `<command>` line; anything else is never run with a guessed argument.
  for (const pulls of [['<command>'], ['<id>'], ['<id>', '<command> <subcommand>'], ['<id> <pr>', '<command>'], ['<id>', '<id>'], ['<id>', '<command>', '<command>']]) {
    const g = fixture({ pulls });
    const scan = await g.ask('cliScan', binary);
    const probe = await g.ask('probe', binary);
    assert.deepEqual([scan.features.find(row => row.key === 'pulls').ok, probe.partial], [false, true], JSON.stringify(pulls));
    reject(await g.ask('section', { ...scope, issueId, section: 'pulls' }), 'CLI_UNSUPPORTED');
  }
});

test('the connection check and the command tree follow the form in use', async () => {
  const both = fixture({ rerun: true });
  const scan = await both.ask('cliScan', binary);
  const uses = Object.fromEntries(scan.nodes.map(node => [node.path, node.uses]));
  assert.ok(uses['issue update'].includes('blockers') && uses['issue get'].includes('dependencies') && uses['issue rerun-task'].includes('rerun'));
  assert.equal(uses['issue rerun'], undefined);
  assert.deepEqual(scan.features.find(row => row.key === 'blockers').uses,
    ['issue update --blocked-by', 'issue update --remove-blocked-by', 'issue update --no-start']);
  // What a form that is not needed would use is not missing; without any form, the preferred one is.
  const lacks = async forms => (await fixture(forms).ask('probe', binary)).missing.filter(item => /block|rerun/.test(item));
  assert.deepEqual(await lacks({}), []);
  assert.deepEqual(await lacks({ rerunTask: false, rerun: true }), []);
  assert.deepEqual(await lacks({ update: [NO_START, out], rerunTask: false }), ['issue rerun-task']);
  const none = await fixture({ update: [NO_START, out], rerunTask: false }).ask('cliScan', binary);
  assert.deepEqual(none.features.find(row => row.key === 'rerun').missing, ['issue rerun-task']);
  assert.deepEqual(none.features.find(row => row.key === 'blockers').missing, ['issue update --blocked-by', 'issue update --remove-blocked-by']);
});
