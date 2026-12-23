// The directory, threaded comments, labels, assignment and creation, against a made-up CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../../../plugin/node/multica/handler.cjs';

const directory = '/trusted/sample cli', fingerprint = '2'.repeat(64);
const binary = { directory, fingerprint };
const login = { ...binary, api: 'https://api.example.org', profile: 'sample-B' };
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const actorId = id(1), workspaceId = id(2), issueId = id(3), other = id(4);
const agentId = id(10), archivedAgent = id(11), squadId = id(12), labelA = id(20), labelB = id(21), projectId = id(30);
const parentIssue = id(40), newIssue = id(41), rootComment = id(50), reply = id(51), foreign = id(52);
const scope = { ...login, actorId, workspaceId };
const updated = '2026-03-01T00:00:00Z';
const ticket = { id: issueId, workspace_id: workspaceId, identifier: 'LAB-237', number: 237, title: '首页改版', status: 'todo',
  priority: 'high', assignee_id: actorId, assignee_type: 'member', updated_at: updated, revision: 3 };
const ok = (stdout = '', stderr = '') => ({ code: 0, stdout, stderr });
const json = data => ok(JSON.stringify(data));
const out = 'output string  Format (json or table)';

function docs() {
  const d = {};
  const add = (name, args, commands, options = []) => {
    const lines = ['USAGE', '  ' + ['multica', name, args, '[flags]'].filter(Boolean).join(' ')];
    if (commands) lines.push('COMMANDS', ...commands.split(' ').map(c => '  ' + c + ':  Help here'));
    if (options.length) lines.push('FLAGS', ...options.map(o => '      --' + o + '    Help here'));
    d[name] = lines.join('\n');
  };
  add('', '<command>', 'auth user workspace issue project agent squad label', ['profile string', 'workspace-id string']);
  add('auth', '[command]', 'status');
  add('auth status');
  add('user', '[command]', 'profile');
  add('user profile', '[command]', 'get');
  add('user profile get', '', '', [out]);
  add('workspace', '[command]', 'list member');
  add('workspace list', '', '', [out]);
  add('workspace member', '[command]', 'list');
  add('workspace member list', '[workspace-id|slug|prefix]', '', [out]);
  add('issue', '[command]', 'list get comment assign update create label');
  add('issue list', '', '', [out, 'assignee-id string', 'limit int', 'offset int']);
  add('issue get', '<id>', '', [out]);
  add('issue comment', '[command]', 'list add delete resolve unresolve');
  add('issue comment list', '<issue-id>', '', [out, 'full']);
  add('issue comment add', '<issue-id>', '', [out, 'content-stdin', 'parent string']);
  add('issue comment delete', '<comment-id>');
  add('issue comment resolve', '<comment-id>', '', [out]);
  add('issue comment unresolve', '<comment-id>', '', [out]);
  add('issue assign', '<id>', '', [out, 'no-start', 'to-id string', 'unassign']);
  add('issue update', '<id>', '', ['title string', 'status string', 'priority string', 'no-start', 'assignee-id string',
    'project string', 'start-date string  Start (YYYY-MM-DD)', 'due-date string  Due (YYYY-MM-DD)']);
  add('issue create', '', '', ['title string  Issue title (required)', 'description-stdin', out, 'status string', 'priority string',
    'assignee-id string', 'project string', 'parent string', 'due-date string  Due (YYYY-MM-DD)']);
  add('issue label', '[command]', 'add list remove');
  add('issue label add', '<issue-id> <label-id>', '', [out]);
  add('issue label remove', '<issue-id> <label-id>', '', [out]);
  add('issue label list', '<issue-id>', '', [out]);
  add('project', '[command]', 'list');
  add('project list', '', '', [out]);
  add('agent', '[command]', 'list');
  add('agent list', '', '', [out]);
  add('squad', '[command]', 'list');
  add('squad list', '', '', [out]);
  add('label', '[command]', 'list');
  add('label list', '', '', [out]);
  return d;
}

const members = [
  { user_id: actorId, name: '阿杏', workspace_id: workspaceId, role: 'admin' },
  { user_id: other, name: '夏天', workspace_id: workspaceId },
  { user_id: id(5), name: 'mail@example.org', workspace_id: workspaceId },
  { user_id: id(6), name: '陈默', workspace_id: workspaceId, status: 'disabled' },
];
const comments = () => [
  { id: rootComment, issue_id: issueId, author_id: actorId, author_type: 'member', content: '先看首页', created_at: '2026-03-01T01:00:00Z' },
  { id: reply, issue_id: issueId, parent_id: rootComment, author_id: other, author_type: 'member', content: '好', created_at: '2026-03-01T02:00:00Z' },
  { id: foreign, issue_id: issueId, author_id: other, author_type: 'member', content: '另一个讨论', created_at: '2026-03-01T03:00:00Z' },
];

function fixture() {
  const help = docs(), calls = [];
  const responses = {
    'auth status': ok('Server: https://api.example.org\nUser: 阿杏\nToken: sample'),
    'user profile get': json({ id: actorId, name: '阿杏' }),
    'workspace list': json([{ id: workspaceId, name: '小岛工作室' }]),
    'workspace member list': json(members),
    'issue get': call => json(call.args.includes(parentIssue) ? { ...ticket, id: parentIssue, identifier: 'LAB-230', number: 230 } :
      call.args.includes(newIssue) ? { ...ticket, id: newIssue, identifier: 'LAB-238', number: 238, title: '支付页', assignee_id: null, assignee_type: null } : ticket),
    'issue comment list': json(comments()),
    'agent list': json([{ id: agentId, name: '小岛助手', workspace_id: workspaceId }, { id: archivedAgent, name: '旧助手', archived_at: '2026-01-01T00:00:00Z' }]),
    'squad list': json({ squads: [{ id: squadId, name: '体验小队', member_count: 4 }] }),
    'label list': json([{ id: labelA, name: '体验', color: '#5B7FD6' }, { id: labelB, name: 'Web', color: 'blue' }]),
    'project list': json([{ id: projectId, title: '应用体验' }, { id: id(31), title: '旧项目', archived_at: '2026-01-01T00:00:00Z' }]),
    'issue label list': json([{ id: labelA, name: '体验', color: '#5b7fd6' }]),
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
      const value = typeof responses[name] === 'function' ? responses[name](call) : responses[name];
      if (value instanceof Error) throw value;
      return value ?? ok('');
    },
  });
  const run = (method, params) => handler('multica/' + method, params);
  const online = () => calls.filter(c => c.api);
  const tail = c => c.args.slice(c.args.indexOf('--workspace-id') + 2);
  const writes = () => online().map(tail).filter(a => /^(?:add|delete|resolve|unresolve|remove|assign|update|create)$/.test(a[2] ?? '') ||
    a[1] === 'create' || a[1] === 'assign' || a[1] === 'update');
  return { help, calls, responses, run, online, tail, writes };
}
const reject = (response, code) => assert.deepEqual(response, { ok: false, error: code });

test('the probe reports every new capability from the same feature rows', async () => {
  const f = fixture();
  const probe = await f.run('probe', binary);
  for (const name of ['directory', 'reply', 'resolve', 'deleteComment', 'labels', 'assign', 'create', 'cliScan', 'cliRun']) {
    assert.equal(probe.capabilities[name], true, name);
  }
  f.help['issue comment'] = f.help['issue comment'].replace(' resolve:  Help here', '');
  f.help['issue comment add'] = f.help['issue comment add'].replace('--parent string', '--parent bool');
  f.help.issue = f.help.issue.replace('  label:  Help here', '');
  const less = (await f.run('probe', binary)).capabilities;
  assert.deepEqual([less.resolve, less.reply, less.labels, less.deleteComment, less.directory, less.create], [false, false, false, true, true, true]);
  assert.equal(f.online().length, 0);
});

test('a CLI without agent or squad lists can still mention members', async () => {
  const f = fixture();
  f.help[''] = f.help[''].replace('  agent:  Help here\n', '').replace('  squad:  Help here\n', '');
  delete f.help.agent; delete f.help['agent list']; delete f.help.squad; delete f.help['squad list'];
  const probe = await f.run('probe', binary);
  assert.equal(probe.capabilities.directory, true);
  const result = await f.run('directory', scope);
  assert.equal(result.ok, true);
  assert.ok(result.members.length > 0);
  assert.deepEqual([result.agents, result.squads], [[], []]);
  assert.equal(result.partial, true);
  assert.ok(!f.online().some(c => ['agent', 'squad'].includes(f.tail(c)[0])), 'nothing asked of commands the CLI lacks');
});

test('the directory lists active people, agents, squads, labels and projects of the workspace only', async () => {
  const f = fixture();
  const result = await f.run('directory', scope);
  assert.equal(result.ok, true);
  assert.deepEqual(result.members, [{ id: actorId, name: '阿杏', me: true }, { id: other, name: '夏天' }]);
  assert.deepEqual(result.agents, [{ id: agentId, name: '小岛助手' }]);
  assert.deepEqual(result.squads, [{ id: squadId, name: '体验小队', count: 4 }]);
  assert.deepEqual(result.labels, [{ id: labelA, name: '体验', color: '#5b7fd6' }, { id: labelB, name: 'Web', color: '' }]);
  assert.deepEqual(result.projects, [{ id: projectId, name: '应用体验' }]);
  assert.equal(result.partial, false);
  assert.equal(result.capabilities.directory, true);
  assert.deepEqual(f.online().map(f.tail).slice(-4).map(a => a.slice(0, 2)), [['agent', 'list'], ['squad', 'list'], ['label', 'list'], ['project', 'list']]);
  assert.ok(f.online().slice(-4).every(c => c.args.includes('--output') && c.args.includes(workspaceId)));
  assert.equal(f.writes().length, 0);
  assert.doesNotMatch(JSON.stringify(result), /mail@|陈默|旧助手|旧项目|admin/);
  f.responses['squad list'] = json([{ id: squadId, name: '外部小队', workspace_id: other }]);
  reject(await f.run('directory', scope), 'SCOPE_MISMATCH');
  f.responses['squad list'] = { code: 1, stdout: '', stderr: '403 forbidden' };
  const partial = await f.run('directory', scope);
  assert.deepEqual([partial.squads, partial.partial], [[], true]);
  f.help.squad = f.help.squad.replace('list:  Help here', 'other:  Help here');
  assert.equal((await f.run('probe', binary)).capabilities.directory, true, 'squads are optional');
  const noSquads = await f.run('directory', scope);
  assert.deepEqual([noSquads.ok, noSquads.squads, noSquads.partial], [true, [], true]);
  f.help['workspace member list'] = f.help['workspace member list'].replace('output string', 'output bool');
  assert.equal((await f.run('probe', binary)).capabilities.directory, false, 'members are required');
  assert.equal((await f.run('directory', scope)).ok, false);
});

const post = { ...scope, issueId, key: 'LAB-237', requestKey: 'cd'.repeat(16) };
test('a reply goes under a comment of the same issue read just before, and its receipt must carry that parent', async () => {
  const f = fixture();
  const body = '[@夏天](mention://member/' + other + ') 好的，[@小岛助手](mention://agent/' + agentId + ') 来补';
  const saved = { id: id(60), issue_id: issueId, parent_id: rootComment, author_id: actorId, author_type: 'member', content: body };
  f.responses['issue comment add'] = json(saved);
  let listed = 0;
  f.responses['issue comment list'] = () => json(listed++ ? [...comments(), saved] : comments());
  const result = await f.run('comment', { ...post, body, parentId: rootComment.toUpperCase() });
  assert.equal(result.ok, true);
  assert.deepEqual(result.comment, { id: id(60), parentId: rootComment, resolved: false, mine: true, author: '阿杏', kind: 'member', body });
  const add = f.online().find(c => c.stdin !== undefined);
  assert.equal(add.stdin, body);
  assert.deepEqual(f.tail(add), ['issue', 'comment', 'add', issueId, '--content-stdin', '--output', 'json', '--parent', rootComment]);
  assert.ok(f.online().filter(c => f.tail(c)[1] === 'comment' && f.tail(c)[2] === 'list').every(c => c.args.includes('--full')));
  // A parent from another thread list, a different parent in the receipt, or no parent support never sends twice.
  const g = fixture();
  reject(await g.run('comment', { ...post, body: '回复', parentId: id(99) }), 'STALE');
  assert.equal(g.online().filter(c => c.stdin !== undefined).length, 0);
  g.responses['issue comment add'] = json({ ...saved, parent_id: foreign, content: '回复' });
  g.responses['issue comment list'] = json([...comments(), { ...saved, parent_id: foreign, content: '回复' }]);
  reject(await g.run('comment', { ...post, body: '回复', parentId: rootComment }), 'COMMENT_UNCERTAIN');
  assert.equal(g.online().filter(c => c.stdin !== undefined).length, 1);
  g.help['issue comment add'] = g.help['issue comment add'].replace('--parent string', '--thread string');
  assert.equal((await g.run('probe', binary)).capabilities.reply, false);
  reject(await g.run('comment', { ...post, body: '回复', parentId: rootComment }), 'CLI_UNSUPPORTED');
  assert.equal(g.online().filter(c => c.stdin !== undefined).length, 1);
});

test('resolve and reopen use the root comment and check the stored state; delete is only for the author', async () => {
  const f = fixture();
  const state = (commentId, action) => f.run('commentState', { ...scope, issueId, key: 'LAB-237', commentId, action });
  let resolved = false, removed = false;
  f.responses['issue comment list'] = () => json(comments().filter(c => !(removed && c.id === rootComment))
    .map(c => c.id === rootComment && resolved ? { ...c, resolved_at: '2026-03-02T00:00:00Z' } : c));
  f.responses['issue comment resolve'] = () => { resolved = true; return json({ id: rootComment }); };
  f.responses['issue comment unresolve'] = () => { resolved = false; return json({ id: rootComment }); };
  f.responses['issue comment delete'] = () => { removed = true; return ok('Deleted'); };
  assert.deepEqual(await state(rootComment, 'resolve'), { ok: true, issueId, key: 'LAB-237', commentId: rootComment, changed: true });
  assert.deepEqual(f.writes().at(-1), ['issue', 'comment', 'resolve', rootComment, '--output', 'json']);
  assert.equal((await state(rootComment, 'resolve')).changed, false);
  assert.equal(f.writes().length, 1);
  assert.equal((await state(rootComment, 'unresolve')).changed, true);
  reject(await state(reply, 'resolve'), 'INVALID_PARAMS');
  reject(await state(foreign, 'delete'), 'NOT_AUTHOR');
  reject(await state(id(98), 'resolve'), 'STALE');
  reject(await f.run('commentState', { ...scope, issueId, key: 'LAB-999', commentId: rootComment, action: 'delete' }), 'SCOPE_MISMATCH');
  assert.equal(f.writes().length, 2);
  assert.equal((await state(rootComment, 'delete')).changed, true);
  assert.deepEqual(f.writes().at(-1), ['issue', 'comment', 'delete', rootComment]);
  reject(await f.run('commentState', { ...scope, issueId, key: 'LAB-237', commentId: rootComment, action: 'archive' }), 'INVALID_PARAMS');
});

test('a lost resolve is read back once and never repeated', async () => {
  const f = fixture();
  f.responses['issue comment resolve'] = Object.assign(new Error(), { code: 'TIMEOUT' });
  reject(await f.run('commentState', { ...scope, issueId, key: 'LAB-237', commentId: rootComment, action: 'resolve' }), 'EDIT_UNCERTAIN');
  assert.equal(f.writes().length, 1);
  assert.deepEqual(f.tail(f.online().at(-1)).slice(0, 3), ['issue', 'comment', 'list']);
});

test('labels change one command at a time, only with known label IDs, and are read back', async () => {
  const f = fixture();
  let current = [{ id: labelA, name: '体验', color: '#5b7fd6' }];
  f.responses['issue label list'] = () => json(current);
  f.responses['issue label add'] = call => { current = [...current, { id: labelB, name: 'Web' }]; return json({ ok: call.args.length }); };
  f.responses['issue label remove'] = () => { current = current.filter(x => x.id !== labelA); return json({}); };
  const labels = params => f.run('labels', { ...scope, issueId, key: 'LAB-237', add: [], remove: [], ...params });
  const result = await labels({ add: [labelA, labelB], remove: [] });
  assert.deepEqual(result.labels, [{ id: labelA, name: '体验', color: '#5b7fd6' }, { id: labelB, name: 'Web', color: '' }]);
  assert.deepEqual(f.writes(), [['issue', 'label', 'add', issueId, labelB]]);
  assert.deepEqual((await labels({ remove: [labelA] })).labels.map(x => x.id), [labelB]);
  assert.deepEqual(f.writes().at(-1), ['issue', 'label', 'remove', issueId, labelA]);
  reject(await labels({ add: [id(29)] }), 'STALE');
  for (const bad of [{ add: [labelA], remove: [labelA] }, { add: [] }, { add: ['体验'] }, { add: Array(21).fill(labelA) }]) {
    reject(await labels(bad), 'INVALID_PARAMS');
  }
  f.responses['issue label add'] = () => json({});
  reject(await labels({ add: [labelA] }), 'EDIT_UNCERTAIN');
  assert.equal(f.writes().length, 3);
});

test('a new issue or sub-issue is created once with checked references, its description on stdin', async () => {
  const f = fixture();
  let labelled = [];
  f.responses['issue create'] = call => json({ issue: { ...ticket, id: newIssue, identifier: 'LAB-238', number: 238, title: '支付页',
    assignee_id: null, assignee_type: null, stdin: call.stdin } });
  f.responses['issue label add'] = call => { labelled.push(call.args.at(-1)); return json({}); };
  const create = params => f.run('create', { ...scope, title: '支付页', ...params });
  const description = '见 [LAB-237](mention://issue/' + issueId + ')\n第二行';
  const result = await create({ description, status: 'todo', priority: 'high', project: projectId, parentId: parentIssue,
    due: '2026-09-20', labels: [labelA], assignee: { kind: 'member', id: other } });
  assert.equal(result.ok, true);
  assert.deepEqual(result.issue, { id: newIssue, key: 'LAB-238', title: '支付页', status: 'todo', priority: 'high', project: '', mine: false, updated });
  const sent = f.writes().find(a => a[1] === 'create');
  assert.deepEqual(sent, ['issue', 'create', '--title=支付页', '--output', 'json', '--description-stdin', '--status=todo',
    '--priority=high', '--assignee-id=' + other, '--project=' + projectId, '--parent=' + parentIssue, '--due-date=2026-09-20']);
  assert.equal(f.online().find(c => c.stdin !== undefined).stdin, description);
  assert.deepEqual(labelled, [labelA]);
  const g = fixture();
  g.responses['issue create'] = f.responses['issue create'];
  const later = await g.run('create', { ...scope, title: '支付页', assignee: { kind: 'agent', id: agentId }, start: false });
  assert.equal(later.ok, true);
  assert.ok(!g.writes().find(a => a[1] === 'create').some(a => a.startsWith('--assignee-id')));
  assert.deepEqual(g.writes().at(-1), ['issue', 'assign', newIssue, '--to-id=' + agentId, '--no-start']);
  assert.equal(later.partial, true);
});

test('creation refuses unknown references before writing and reports a lost or refused creation without retrying', async () => {
  const f = fixture();
  const create = params => f.run('create', { ...scope, title: '支付页', ...params });
  for (const [params, code] of [[{ project: id(31) }, 'STALE'], [{ assignee: { kind: 'agent', id: archivedAgent } }, 'STALE'],
    [{ labels: [id(29)] }, 'STALE'], [{ title: 'x'.repeat(201) }, 'INVALID_PARAMS'], [{ title: 'a\nb' }, 'INVALID_PARAMS'],
    [{ title: ' 空格 ' }, 'INVALID_PARAMS'], [{ due: '2026-02-30' }, 'INVALID_PARAMS'], [{ start: true }, 'INVALID_PARAMS'],
    [{ assignee: { kind: 'bot', id: agentId } }, 'INVALID_PARAMS'], [{ description: 'see mention://agent/' + agentId }, 'INVALID_PARAMS']]) {
    reject(await create(params), code);
  }
  f.responses['issue get'] = { code: 1, stdout: '', stderr: '404 issue not found' };
  reject(await create({ parentId: parentIssue }), 'STALE');
  assert.equal(f.writes().length, 0);
  const g = fixture();
  g.responses['issue create'] = { code: 1, stdout: '', stderr: 'an active duplicate issue exists: LAB-12' };
  reject(await g.run('create', { ...scope, title: '支付页' }), 'DUPLICATE');
  g.responses['issue create'] = Object.assign(new Error(), { code: 'TIMEOUT' });
  reject(await g.run('create', { ...scope, title: '支付页' }), 'CREATE_UNCERTAIN');
  assert.equal(g.writes().length, 2);
});

test('an assignee from the directory is checked by kind, may start work alone, and can be removed', async () => {
  const f = fixture();
  let row = ticket;
  f.responses['issue get'] = () => json(row);
  f.responses['issue update'] = call => { row = { ...row, assignee_id: agentId, assignee_type: 'agent', updated_at: '2026-03-02T00:00:00Z' }; return ok(String(call.args.length)); };
  f.responses['issue assign'] = call => {
    row = call.args.includes('--unassign') ? { ...row, assignee_id: null, assignee_type: null } : { ...row, assignee_id: squadId, assignee_type: 'squad' };
    return json({});
  };
  const edit = (changes, extra = {}) => f.run('edit', { ...scope, issueId, key: 'LAB-237', updated: row.updated_at, revision: row.revision, changes, ...extra });
  const quiet = await edit([{ field: 'assignee', value: agentId, kind: 'agent', start: false }]);
  assert.equal(quiet.issue.assignee, '小岛助手');
  assert.deepEqual(f.writes().at(-1), ['issue', 'update', issueId, '--no-start', '--assignee-id=' + agentId]);
  const started = await edit([{ field: 'assignee', value: squadId, kind: 'squad', start: true }]);
  assert.equal(started.issue.assignee, '体验小队');
  assert.deepEqual(f.writes().at(-1), ['issue', 'assign', issueId, '--to-id=' + squadId]);
  assert.equal((await edit([{ field: 'assignee', value: null }])).ok, true);
  assert.deepEqual(f.writes().at(-1), ['issue', 'assign', issueId, '--unassign']);
  assert.equal(f.writes().length, 3);
  for (const changes of [[{ field: 'assignee', value: agentId, kind: 'agent', start: true }, { field: 'status', value: 'done' }],
    [{ field: 'assignee', value: null }, { field: 'priority', value: 'low' }], [{ field: 'assignee', value: agentId, kind: 'robot', start: false }],
    [{ field: 'assignee', value: agentId, kind: 'agent' }], [{ field: 'assignee', value: null, kind: 'member' }],
    [{ field: 'project', value: null }], [{ field: 'project', value: projectId, kind: 'member' }]]) {
    reject(await edit(changes), 'INVALID_PARAMS');
  }
  reject(await edit([{ field: 'assignee', value: archivedAgent, kind: 'agent', start: false }]), 'STALE');
  reject(await edit([{ field: 'assignee', value: agentId, kind: 'squad', start: false }]), 'STALE');
  reject(await edit([{ field: 'project', value: id(31) }]), 'STALE');
  assert.equal(f.writes().length, 3);
  f.help['issue assign'] = f.help['issue assign'].replace('--unassign', '--clear');
  assert.equal((await f.run('probe', binary)).capabilities.assign, false);
  reject(await edit([{ field: 'assignee', value: agentId, kind: 'agent', start: true }]), 'CLI_UNSUPPORTED');
});

test('a project from the directory is verified by ID and updated without starting a run', async () => {
  const f = fixture();
  let row = { ...ticket, project_id: null };
  f.responses['issue get'] = () => json(row);
  f.responses['issue update'] = () => { row = { ...row, project_id: projectId }; return ok(''); };
  const result = await f.run('edit', { ...scope, issueId, key: 'LAB-237', updated, revision: 3, field: 'project', value: projectId });
  assert.equal(result.ok, true);
  assert.deepEqual(f.writes().at(-1), ['issue', 'update', issueId, '--no-start', '--project=' + projectId]);
});

test('detail returns label records and thread fields when the CLI provides them', async () => {
  const f = fixture();
  f.responses['issue get'] = json({ ...ticket, labels: [{ id: labelA, name: '体验', color: '#5b7fd6' }] });
  f.responses['issue comment list'] = json({ comments: [{ ...comments()[0], resolved_at: '2026-03-02T00:00:00Z', folded_reply_count: 3 }] });
  const detail = await f.run('detail', { ...scope, issueId });
  assert.deepEqual(detail.issue.labels, [{ id: labelA, name: '体验', color: '#5b7fd6' }]);
  assert.deepEqual(detail.comments[0], { id: rootComment, parentId: null, resolved: true, mine: true, folded: 3, author: '阿杏',
    kind: 'member', body: '先看首页', created: '2026-03-01T01:00:00.000Z' });
  f.responses['issue get'] = json({ ...ticket, labels: [{ id: labelA, name: '体验', workspace_id: other }] });
  reject(await f.run('detail', { ...scope, issueId }), 'SCOPE_MISMATCH');
});
