import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createHandler, serialize } from '../../../plugin/node/multica/handler.cjs';
import { limits, system } from '../../../plugin/node/system/index.cjs';
import { image, mac, temporary } from './fixtures/native.js';

const directory = '/trusted/example cli', fingerprint = '1'.repeat(64);
const binary = { directory, fingerprint };
const login = { ...binary, api: 'https://api.example.org', profile: 'sample-A' };
const actorId = '00000000-0000-4000-8000-aaaaaaaaaaaa';
const workspaceId = '00000000-0000-4000-8000-bbbbbbbbbbbb';
const issueId = '00000000-0000-4000-8000-cccccccccccc';
const other = '00000000-0000-4000-8000-dddddddddddd';
const scope = { ...login, actorId, workspaceId };
const ticket = {
  id: issueId, workspace_id: workspaceId, identifier: 'LAB-21', number: 21, title: 'A title',
  status: 'triage', priority: 'high', project_id: other, assignee_id: actorId, assignee_type: 'member',
  description: 'Not in the list', updated_at: '2026-01-01T00:00:00Z', private_notes: 'sensitive',
};
const ok = (stdout = '', stderr = '') => ({ code: 0, stdout, stderr });
const json = data => ok(JSON.stringify(data));

function help(simple) {
  const usage = simple ? 'USAGE' : 'Usage:';
  const children = simple ? 'COMMANDS' : 'Available Commands:';
  const flags = simple ? 'FLAGS' : 'Flags:';
  const docs = {};
  function add(name, args, commands, options = []) {
    const sections = [usage, '  ' + ['multica', name, args, '[flags]'].filter(Boolean).join(' ')];
    if (commands) {
      sections.push(!name && simple ? 'CORE COMMANDS' : children);
      for (const cmd of commands.split(' ')) sections.push('  ' + cmd + (simple ? ':' : '') + '  Help here');
    }
    if (options.length) sections.push(flags, ...options.map(v => '      --' + v + '    Help here'));
    docs[name] = sections.join('\n');
  }
  const out = 'output string  Format (json or text)';
  add('', '<command>', 'auth user workspace issue project other' + (simple ? '' : ' workflow'),
    ['profile string', 'workspace-id string', 'version']);
  add('auth', '[command]', 'status login');
  add('auth status');
  add('user', '[command]', 'profile');
  add('user profile', '[command]', 'get');
  add('user profile get', '', '', [out]);
  add('workspace', '[command]', 'list member');
  add('workspace list', '', '', [out]);
  add('workspace member', '[command]', 'list');
  add('workspace member list', '[workspace-id|slug|prefix]', '', [out]);
  add('issue', '[command]', 'list get search comment status assign update runs children');
  add('issue list', '', '', [out, 'assignee-id string', 'limit int', 'offset int', ...(simple ? [] : ['fields strings'])]);
  add('issue get', '<id>', '', [out]);
  add('issue search', '<query>', '', [out, 'limit int']);
  add('issue comment', '[command]', 'list add');
  add('issue comment list', '<issue-id>', '', [out, 'compact']);
  add('issue comment add', '<issue-id>', '', [out, 'content-stdin', ...(simple ? [] : ['idempotency-key string'])]);
  add('issue status', '<id> <status>', '', ['no-start']);
  add('issue assign', '<id>', '', ['no-start', 'to-id string']);
  add('issue update', '<id>', '', simple ? ['description-stdin'] : ['description-base-revision int64']);
  add('issue runs', '<issue-id>', '', [out, ...(simple ? [] : ['active'])]);
  add('issue children', '<issue-id>', '', [out]);
  add('project', '[command]', 'resource');
  add('project resource', '[command]', 'list');
  add('project resource list', '<project-id>', '', [out]);
  add('workflow', '[command]', 'list');
  add('workflow list', '', '', [out]);
  return docs;
}

function fixture(simple = false, now = Date.now, locations = null) {
  const docs = help(simple), calls = [], responses = {
    'auth status': ok('', 'Server: https://api.example.org (v1.2.3)\nUser: Alex (private@example.org)\nToken: sensitive'),
    'user profile get': json({ id: actorId, name: 'Alex', email: 'private@example.org' }),
    'workspace list': json([{ ID: workspaceId, Name: 'Lab', Slug: 'not-for-display' }]),
    'workspace member list': json([{ user_id: actorId, name: 'Alex', email: 'private@example.org', role: 'admin' }]),
    'issue list': json({ issues: [ticket], offset: 0, limit: 20, total: 1, has_more: false }),
    'issue search': json([ticket]),
    'issue get': json(ticket),
    'issue comment list': json({ comments: [{ issue_id: issueId, content: 'A comment', author_name: 'Pat', private: 'sensitive' }] }),
    'issue children': json({ stages: [], unstaged: [], total: 0 }),
  };
  const handler = createHandler({
    now,
    enumerateProfiles: async () => ({ names: [...locations.keys()], partial: false }),
    inspectProgram: async () => ({ executable: directory + '/multica', fingerprint, verify: async () => {} }),
    runProgram: async call => {
      calls.push(call);
      const { args, api } = call;
      if (call.localConfig) return locations.get(call.profile);
      const path = args.slice(0, -1).join(' ');
      if (!api) {
        if (args[0] === '--version') return ok('multica version v1.2.3 (build)');
        const doc = docs[path];
        if (typeof doc !== 'string') return doc;
        return simple ? ok('', doc) : ok(doc);
      }
      const start = call.profile === null ? 0 : 2;
      const rest = args.slice(start + (args[start] === '--workspace-id' ? 2 : 0)).join(' ');
      const command = Object.keys(responses).find(name => rest === name || rest.startsWith(name + ' '));
      const value = responses[command];
      if (value instanceof Error) throw value;
      return value;
    },
  });
  const run = (method, params) => handler('multica/' + method, params);
  const data = () => calls.filter(call => call.api);
  return { docs, calls, responses, data, run, probe: () => run('probe', binary), list: () => run('list', { ...scope, offset: 0 }) };
}
const reject = (response, code) => assert.deepEqual(response, { ok: false, error: code });

test('one explicit offline action may wait for a cancelled scan to drain, without replay', async () => {
  const log = [];
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const handler = serialize(async method => {
    log.push(method);
    if (method === 'multica/detect') await pending;
    return { ok: true };
  });
  const scan = handler('multica/detect');
  reject(await handler('multica/identity'), 'BUSY');
  const next = handler('multica/inspect');
  reject(await handler('multica/project'), 'BUSY');
  assert.deepEqual(log, ['multica/detect']);
  finish();
  await scan;
  assert.equal((await next).ok, true);
  assert.deepEqual(log, ['multica/detect', 'multica/inspect']);
});

test('automatic discovery follows config help and returns origins only, even for profiles sharing one API', async () => {
  const locations = new Map([
    [null, ok('Profile: default\nserver_url: https://api.example.org\napp_url:    https://board.example.org/\nToken: sensitive')],
    ['sample', json({ server_url: 'https://api.example.org', app_url: 'https://app.example.org', token: 'sensitive' })],
    ['incomplete', ok('app_url: (not set)\nserver_url: https://elsewhere.example.org/\n')],
  ]);
  const f = fixture(true, Date.now, locations);
  f.docs[''] += '\nADDITIONAL COMMANDS\n  config:  Configuration';
  f.docs.config = 'USAGE\n  multica config <command> [flags]\nCOMMANDS\n  set:  Change\n  show:  View';
  f.docs['config show'] = 'USAGE\n  multica config show [flags]';
  await f.probe();
  assert.ok(!f.calls.some(c => c.localConfig));
  const out = await f.run('detect', binary);
  assert.equal(out.ok, true);
  assert.equal(out.partial, true);
  assert.deepEqual(out.candidates, [
    { profile: null, api: 'https://api.example.org', web: 'https://board.example.org' },
    { profile: 'sample', api: 'https://api.example.org', web: 'https://app.example.org' },
    { profile: 'incomplete', api: 'https://elsewhere.example.org', web: '' },
  ]);
  assert.ok(!JSON.stringify(out).includes('sensitive'));
  assert.deepEqual(f.calls.filter(c => c.localConfig).map(c => c.args), [
    ['config', 'show'], ['--profile', 'sample', 'config', 'show'], ['--profile', 'incomplete', 'config', 'show'],
  ]);
  assert.equal(f.data().length, 0);
});

test('an old fork without config show never receives a guessed invocation', async () => {
  const f = fixture(true);
  const out = await f.run('detect', binary);
  assert.equal(out.partial, true);
  assert.deepEqual(out.candidates, []);
  assert.ok(f.calls.every(c => !c.localConfig && !c.api));
  reject(await f.run('detect', { ...binary, api: login.api }), 'INVALID_PARAMS');
  reject(await f.run('locate', { directory: '/custom' }), 'INVALID_PARAMS');
});

test('a selected CLI default keeps the workspace, checks the same actor and cannot be implied by an omitted profile', async () => {
  const f = fixture();
  const out = await f.run('list', { ...scope, profile: null, offset: 0 });
  assert.equal(out.items[0].mine, true);
  assert.ok(f.data().every(c => c.profile === null && !c.args.includes('--profile')));
  assert.deepEqual(f.data()[0].args, ['auth', 'status']);
  assert.deepEqual(f.data().at(-1).args.slice(0, 4), ['--workspace-id', workspaceId, 'issue', 'list']);
  const { profile, ...missing } = login;
  reject(await f.run('identity', missing), 'INVALID_PARAMS');
  f.responses['user profile get'] = json({ id: other });
  reject(await f.run('list', { ...scope, profile: null, offset: 0 }), 'ACTOR_CHANGED');
});

test('probe follows advertised paths, accepts either help stream, and reports syntax without executing an operation', async () => {
  for (const simple of [false, true]) {
    const f = fixture(simple);
    const result = await f.probe();
    assert.equal(result.ok, true);
    assert.equal(result.version, '1.2.3');
    assert.equal(result.partial, false);
    assert.equal(result.extraCommands, 2);
    assert.deepEqual(result.capabilities, {
      list: true, browse: true, fields: !simple, search: true, get: true, comments: true, resources: true, children: true,
      commentStdin: true, idempotency: !simple, noStart: true, assignNoStart: true,
      descriptionRevision: !simple, activeRuns: !simple, workflow: !simple,
      // The member list alone is enough to mention someone.
      directory: true, reply: false, resolve: false, deleteComment: false, labels: false, assign: false, create: false,
      cliScan: true, cliRun: true,
      // Subscribers, dependencies, properties and runs need commands this CLI lacks.
      subscribe: false, blockers: false, properties: false, description: false, runs: false, rerun: false, cancelRun: false, usage: false,
    });
    assert.equal(result.missing.includes('issue list --fields'), simple);
    assert.equal(f.calls.length, simple ? 26 : 28);
    assert.ok(f.calls.every(c => !c.api && !c.profile && !c.session && c.maxBytes <= 131072));
    assert.equal(Math.max(...f.calls.map(c => c.timeoutMs)), limits.page);
    assert.ok(f.calls.every(c => ['--version', '--help'].includes(c.args.at(-1)) && !c.args.includes('login')));
    assert.deepEqual(f.calls[0].args, ['--help']);
    assert.deepEqual(f.calls[1].args, ['--version']);
  }
});

test('a local and an inherited help entry may coexist without loosening business flag checks', async () => {
  const f = fixture(true);
  for (const path of Object.keys(f.docs)) {
    if (!path) continue;
    f.docs[path] += '\nFLAGS\n  -h, --help    Show help\nINHERITED FLAGS\n  --help   About the command';
  }
  const result = await f.probe();
  assert.equal(result.partial, false);
  assert.equal(result.capabilities.list, true);
  assert.equal(result.capabilities.fields, false);
  assert.equal(result.capabilities.noStart, true);
  assert.equal(f.data().length, 0);
  f.docs['issue list'] += '\n  --limit string    Wrong scope';
  assert.equal((await f.probe()).capabilities.list, false);
});

test('unknown branches, parent help, examples, wrong types, inherited flags and ambiguous syntax cannot grant capabilities', async () => {
  const f = fixture(true);
  f.docs[''] = f.docs[''].replace('  project:', '  extension:')
    .replace('      --version', '      --build') + '\nEXAMPLES\n  project:  Do not follow\n  --version';
  f.docs.issue = f.docs.issue.replace('  search:', '  lookup:').replace('  comment:', '  comments:');
  f.docs['issue get'] = f.docs.issue;
  f.docs['issue list'] = f.docs['issue list'].replace('--offset int', '--offset string');
  f.docs['issue status'] = f.docs['issue status'].replace('FLAGS', 'INHERITED FLAGS') + '\nEXAMPLES\n  --no-start';
  f.docs['issue update'] += '\n  --description-base-revision int64   First\n  --description-base-revision string   Second';
  const { capabilities: caps, partial } = await f.probe();
  assert.equal(partial, true);
  for (const cap of ['list', 'get', 'comments', 'search', 'resources', 'noStart', 'descriptionRevision']) assert.equal(caps[cap], false);
  assert.equal(caps.assignNoStart, true);
  assert.ok(!f.calls.some(c => c.args.some(s => ['--version', 'project', 'extension', 'comment', 'lookup', 'search'].includes(s))));
  reject(await f.list(), 'CLI_UNSUPPORTED');
  assert.equal(f.data().length, 0);
});

test('only boundary colors are stripped, malformed controls and false zero exits never count', async () => {
  const f = fixture();
  f.docs[''] = f.docs[''].replace('  auth ', '  \u001b[33mauth\u001b[0m ');
  f.docs['issue status'] = f.docs['issue status'].replace('--no-start', '--no\u001b[31m-start');
  f.docs['issue assign'] += '\rhidden';
  f.docs['issue search'] = { ...ok(f.docs['issue search']), code: 2 };
  f.docs['issue comment'] += '\u202e';
  const result = await f.probe();
  assert.equal(result.capabilities.list, true);
  for (const cap of ['noStart', 'assignNoStart', 'search', 'comments']) assert.equal(result.capabilities[cap], false);
  assert.ok(!f.calls.some(c => c.args.join(' ') === 'issue comment add --help'));
});

test('a partial discovery retains basic actions and never starts another command past its time budget', async () => {
  // Every command takes a fifteenth of the time there is.
  let ticks = 0;
  const f = fixture(false, () => Math.floor(ticks++ / 2) * limits.connection / 15);
  const probe = await f.probe();
  assert.equal(probe.partial, true);
  assert.equal(probe.capabilities.list, true);
  assert.equal(probe.capabilities.workflow, false);
  assert.ok(f.calls.length <= 16);
});

test('identity returns names and stable identifiers only, with one profile/session and no issue access', async () => {
  const f = fixture();
  assert.deepEqual(await f.run('identity', login), {
    ok: true, actorId, user: 'Alex · aaaaaaaa', workspaces: [{ id: workspaceId, name: 'Lab · bbbbbbbb' }],
  });
  const calls = f.data();
  assert.deepEqual(calls.map(c => c.args), [
    ['--profile', login.profile, 'auth', 'status'],
    ['--profile', login.profile, 'user', 'profile', 'get', '--output', 'json'],
    ['--profile', login.profile, 'workspace', 'list', '--output', 'json'],
  ]);
  assert.ok(calls.every(c => c.api === login.api && c.profile === login.profile && c.session === calls[0].session));
  f.responses['workspace list'] = json([{ id: workspaceId, name: 'Another Lab' }]);
  assert.equal((await f.run('identity', login)).workspaces[0].name, 'Another Lab · bbbbbbbb');
  assert.notEqual(f.data()[3].session, calls[0].session);
});

test('a projected list and the compatible basic list keep the same actor, workspace, offset and response shape', async () => {
  for (const simple of [true, false]) {
    const f = fixture(simple);
    await f.probe();
    const offline = f.calls.length;
    f.responses['issue list'] = json({ items: [ticket, ticket], has_more: true, offset: 20, next_offset: 22 });
    const page = await f.run('list', { ...scope, offset: 20 });
    assert.deepEqual(page, { ok: true, items: [{
      id: issueId, key: 'LAB-21', title: 'A title', status: 'triage', priority: 'high', project: 'dddddddd',
      mine: true, updated: ticket.updated_at, assignee: 'Alex', assigneeKind: 'member', projectId: other,
    }], hasMore: true, nextOffset: 22 });
    assert.equal(f.calls.length, offline + 5);
    const reads = f.data(), prefix = ['--profile', login.profile, '--workspace-id', workspaceId];
    assert.ok(reads.every(c => c.session === reads[0].session && c.api === login.api && c.profile === login.profile));
    assert.deepEqual(reads[3].args, [...prefix, 'workspace', 'member', 'list', workspaceId, '--output', 'json']);
    assert.deepEqual(reads[4].args, [...prefix, 'issue', 'list', '--assignee-id', actorId, '--limit', '20', '--offset', '20',
      ...(simple ? [] : ['--fields', 'id,workspace_id,number,identifier,title,status,priority,assignee_type,assignee_id,project_id,updated_at']),
      '--output', 'json']);
    f.responses['user profile get'] = json({ id: other, name: 'Alex' });
    reject(await f.list(), 'ACTOR_CHANGED');
    assert.equal(f.data().length, 7);
  }
});

test('unassigned issues remain visible in workspace results and details without counting as mine', async () => {
  const f = fixture();
  const open = { ...ticket, assignee_id: null, assignee_type: null };
  f.responses['issue search'] = json([open]);
  f.responses['issue get'] = json(open);
  const results = await f.run('search', { ...scope, query: ticket.identifier });
  assert.equal(results.items[0].mine, false);
  const detail = await f.run('detail', { ...scope, issueId, comments: false });
  assert.equal(detail.issue.id, issueId);
  assert.equal(detail.issue.mine, false);
});

test('workspace search passes one argument, keeps other assignees separate and matches a complete issue key', async () => {
  const f = fixture();
  f.responses['issue search'] = json({ issues: [
    { ...ticket, id: other, identifier: 'DEV-21' }, { ...ticket, assignee_type: 'agent' },
  ] });
  const res = await f.run('search', { ...scope, query: 'lab-21' });
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].mine, false);
  const query = 'build 41; echo "example"';
  const all = await f.run('search', { ...scope, query });
  assert.equal(all.items.length, 2);
  assert.deepEqual(f.data().at(-1).args.slice(4), ['issue', 'search', query, '--limit', '20', '--output', 'json']);
});

test('empty key searches can use get, checking the complete key and scope without returning the body', async () => {
  const f = fixture(true);
  f.responses['issue search'] = json([]);
  const search = (query = 'LAB-21') => f.run('search', { ...scope, query });
  const hit = await search();
  assert.equal(hit.items[0].id, issueId);
  assert.equal('body' in hit.items[0], false);
  assert.deepEqual(f.data().at(-1).args.slice(4), ['issue', 'get', 'LAB-21', '--output', 'json']);
  assert.deepEqual((await search('DEV-21')).items, []);
  for (const q of ['21', 'lab', 'LAB-21 extra', 'LAB-21/1']) {
    assert.deepEqual((await search(q)).items, []);
    assert.equal(f.data().at(-1).args[5], 'search');
  }
  f.responses['issue get'] = json({ ...ticket, workspace_id: other });
  reject(await search(), 'SCOPE_MISMATCH');
  for (const key of ['LAB-401', 'LAB-403', 'LAB-429']) {
    f.responses['issue get'] = { ...ok('', '404 issue not found: ' + key), code: 1 };
    assert.deepEqual((await search(key)).items, []);
  }
  // A current CLI says so in a sentence of its own, without the status.
  f.responses['issue get'] = { ...ok('', 'The requested resource was not found. Check the ID, or run the matching `list` command.'), code: 1 };
  assert.deepEqual((await search('LAB-900')).items, []);
  f.responses['issue get'] = { ...ok('', 'network failed for LAB-404'), code: 1 };
  reject(await search('LAB-404'), 'UNKNOWN');
  f.responses['issue get'] = { ...ok('', '403 forbidden'), code: 1 };
  reject(await search(), 'PERMISSION_DENIED');
  for (const said of ['Your session has expired or you are not signed in. Run `multica login`.', "Not authenticated. Run 'multica login'.", 'Token is invalid or expired.', '401 Unauthorized']) {
    f.responses['issue get'] = { ...ok('', said), code: 3 };
    reject(await search(), 'AUTH_REQUIRED');
  }
  f.docs['issue get'] = '';
  await f.probe();
  assert.deepEqual((await search()).items, []);
  assert.equal(f.data().at(-1).args[5], 'search');
});

test('details are projected and clipped, rechecks skip discussion, unknown comment shape is partial, wrong issue is refused', async () => {
  const f = fixture();
  const detail = opts => f.run('detail', { ...scope, issueId, ...opts });
  const res = await detail();
  assert.equal(res.issue.body, ticket.description);
  assert.equal(res.partial, false);
  assert.deepEqual(res.comments, [{ parentId: null, resolved: false, mine: false, author: 'Pat', body: 'A comment' }]);
  assert.doesNotMatch(JSON.stringify(res), /sensitive|private|@/);
  f.responses['issue get'] = json({ ...ticket, description: '界'.repeat(26000) });
  const clipped = await detail({ comments: false });
  assert.equal(clipped.partial, true);
  assert.equal(clipped.issue.body.length, 24000);
  assert.equal(f.data().at(-1).args[5], 'get');
  f.responses['issue get'] = json(ticket);
  f.responses['issue comment list'] = json({ unknown: [] });
  assert.equal((await detail()).partial, true);
  f.responses['issue comment list'] = json([{ issue_id: other, content: 'hidden' }]);
  reject(await detail(), 'SCOPE_MISMATCH');
  f.responses['issue get'] = json({ ...ticket, id: other });
  reject(await detail(), 'SCOPE_MISMATCH');
  assert.equal(f.data().at(-1).args[5], 'get');
});

test('invalid inputs and arbitrary command requests stop before inspection or help', async () => {
  const f = fixture();
  for (const [op, params] of [
    ['identity', { ...login, api: 'http://api.example.org' }],
    ['identity', { ...login, api: 'https://api.example.org:0' }],
    ['identity', { ...login, api: 'https://name@api.example.org/a' }],
    ['identity', { ...login, profile: '../default' }],
    ['identity', { ...login, profile: '' }],
    ['identity', { ...login, profile: '--server-url' }],
    ['probe', { ...binary, extra: ['--help'] }],
    ['list', { ...scope, offset: -1 }],
    ['list', { ...scope, offset: 1.5 }],
    ['list', { ...scope, offset: 0, workspaceId: 'current' }],
    ['search', { ...scope, query: '  --help' }],
    ['search', { ...scope, query: 'a\u0000b' }],
    ['search', { ...scope, query: 'x\u202ee' }],
    ['detail', { ...scope, issueId: 'LAB-21' }],
    ['detail', { ...scope, issueId, command: 'issue assign' }],
  ]) reject(await f.run(op, params), 'INVALID_PARAMS');
  for (const op of ['issue status', 'assign', 'comment delete', 'daemon', 'setup', '__proto__']) {
    reject(await f.run(op, {}), 'UNSUPPORTED');
  }
  assert.equal(f.calls.length, 0);
});

test('route, account, workspace and membership checks abort before the first business request', async () => {
  const f = fixture();
  for (const [key, response, reason] of [
    ['auth status', ok('Server: https://api.example.org.evil\nUser: Alex\nToken: sensitive'), 'ROUTE_UNVERIFIED'],
    ['auth status', ok('API: https://api.example.org\nUser: Alex\nToken: expired'), 'AUTH_REQUIRED'],
    ['auth status', ok('Server: https://api.example.org\nUser: Alex\nToken: sensitive\nTask: agent'), 'AUTH_REQUIRED'],
    ['auth status', ok('Server: https://api.example.org\nUser: Alex'), 'AUTH_REQUIRED'],
    ['user profile get', json({ id: actorId, type: 'agent' }), 'ACTOR_CHANGED'],
    ['user profile get', json({ id: other }), 'ACTOR_CHANGED'],
    ['workspace list', json([{ ID: other }]), 'SCOPE_MISMATCH'],
    ['workspace list', json([{ ID: workspaceId, id: other }]), 'SCHEMA_UNKNOWN'],
    ['workspace member list', json([{ user_id: other, name: 'Alex' }]), 'SCOPE_MISMATCH'],
    ['workspace member list', json([{ user_id: actorId }, { user_id: actorId }]), 'SCOPE_MISMATCH'],
    ['workspace member list', json([{ user_id: actorId, is_agent: true }]), 'ACTOR_CHANGED'],
    ['workspace member list', json([{ user_id: actorId, status: 'disabled' }]), 'ACTOR_CHANGED'],
    ['workspace member list', json([{ user_id: actorId, workspace_id: other }]), 'SCOPE_MISMATCH'],
  ]) {
    const original = f.responses[key];
    f.responses[key] = response;
    reject(await f.list(), reason);
    f.responses[key] = original;
  }
  assert.equal(f.data().some(c => c.args.includes('issue')), false);
});

test('weak profile or workspace syntax and unsafe list variants are blocked even if the command is advertised', async () => {
  for (const [name, before, after] of [
    ['', '--profile string', '--profile bool'],
    ['', '--workspace-id string', '--workspace string'],
    ['issue list', '--fields strings', '--fields bool'],
    ['issue list', '--assignee-id string', '--assignee string'],
    ['issue list', '--offset int', '--tenant string (required)\n      --offset int'],
    ['issue list', '(json or text)', '(text or yaml)'],
    ['workspace member list', '[workspace-id|slug|prefix]', '<unrecognized>'],
  ]) {
    const f = fixture();
    f.docs[name] = f.docs[name].replace(before, after);
    reject(await f.list(), 'CLI_UNSUPPORTED');
    assert.equal(f.data().length, 0);
  }
});

test('wrong owners, unknown pages, mixed output and duplicate JSON keys are rejected without retries or leakage', async () => {
  const f = fixture();
  for (const [response, reason] of [
    [json([{ ...ticket, workspace_id: other }]), 'SCOPE_MISMATCH'],
    [json([{ ...ticket, assignee_id: other }]), 'NOT_MINE'],
    [json([{ ...ticket, assignee_type: 'user' }]), 'NOT_MINE'],
    [json([{ ...ticket, number: 29 }]), 'SCHEMA_UNKNOWN'],
    [json({ issues: [ticket], cursor: 'next', has_more: true }), 'SCHEMA_UNKNOWN'],
    [json({ issues: [], has_more: true }), 'SCHEMA_UNKNOWN'],
    [json({ issues: [ticket], has_more: true, next_offset: 0 }), 'SCHEMA_UNKNOWN'],
    [json({ issues: [ticket], has_more: true, limit: 20, total: 1 }), 'SCHEMA_UNKNOWN'],
    [json({ issues: [ticket], has_more: 'true' }), 'SCHEMA_UNKNOWN'],
    [json({ data: [ticket] }), 'SCHEMA_UNKNOWN'],
    [ok('debug: sensitive\n' + JSON.stringify([ticket])), 'SCHEMA_UNKNOWN'],
    [ok('[{"i\\u0064":"masked",' + JSON.stringify(ticket).slice(1) + ']'), 'SCHEMA_UNKNOWN'],
    [ok('['.repeat(33) + ']'.repeat(33)), 'SCHEMA_UNKNOWN'],
    [{ code: 1, stdout: 'sensitive', stderr: 'unknown flag --fields' }, 'CLI_UNSUPPORTED'],
    [{ code: 1, stdout: '', stderr: 'HTTP 403 sensitive' }, 'PERMISSION_DENIED'],
    [Object.assign(new Error('sensitive'), { code: 'TIMEOUT' }), 'TIMEOUT'],
    [Object.assign(new Error('sensitive'), { code: 'EACCES' }), 'UNKNOWN'],
  ]) {
    const count = f.data().length;
    f.responses['issue list'] = response;
    reject(await f.list(), reason);
    assert.equal(f.data().length, count + 5);
  }
});

test('static inspection rejects wrappers, links and writable binaries and notices replacements during probe', async t => {
  const dir = await temporary(t, 'work sample ');
  const file = path.join(dir, system.program), bytes = image();
  let calls = 0;
  const handler = createHandler({
    runProgram: async () => {
      calls++;
      await fs.appendFile(file, 'replaced');
      return ok(help(false)['']);
    },
  });
  const inspect = () => handler('multica/inspect', { directory: dir });
  await fs.writeFile(file, '#!/bin/sh\n' + ' '.repeat(64), { mode: 0o700 });
  reject(await inspect(), 'UNTRUSTED_BINARY');
  await fs.writeFile(file, bytes);
  // Windows does not say who else may write to a file.
  if (mac) {
    await fs.chmod(file, 0o722);
    reject(await inspect(), 'UNTRUSTED_BINARY');
    await fs.chmod(file, 0o700);
  }
  const hash = createHash('sha256').update(bytes).digest('hex');
  assert.deepEqual(await inspect(), { ok: true, file: system.program, fingerprint: hash });
  await fs.link(file, path.join(dir, 'second name'));
  reject(await inspect(), 'UNTRUSTED_BINARY');
  await fs.rm(path.join(dir, 'second name'));
  assert.equal(calls, 0);
  reject(await handler('multica/probe', { directory: dir, fingerprint }), 'CLI_CHANGED');
  assert.equal(calls, 0);
  reject(await handler('multica/probe', { directory: dir, fingerprint: hash }), 'CLI_CHANGED');
  assert.equal(calls, 1);
  await fs.rename(file, file + '.real');
  await fs.symlink(file + '.real', file);
  reject(await inspect(), 'UNTRUSTED_BINARY');
});


test('color, several command groups and explicit arguments work without inferring flags from wrapped prose', async () => {
  const f = fixture(true);
  f.docs[''] = f.docs[''].replace('  workspace:', 'RUNTIME COMMANDS\n  workspace:')
    .replace('  issue:', 'ADDITIONAL COMMANDS\n  issue:')
    .replace('      --version', '  -v, --version');
  f.docs['issue list'] = f.docs['issue list'].replace('--assignee-id string', '--assignee-id string (required)') +
    '\n                   --fields string    An example in the preceding explanation.';
  f.docs['issue assign'] = f.docs['issue assign'].replace('--no-start', '--no-start    string');
  const probe = await f.probe();
  assert.equal(probe.version, '1.2.3');
  assert.equal(probe.capabilities.list, true);
  assert.equal(probe.capabilities.assignNoStart, false);
  assert.equal(probe.capabilities.fields, false);
  assert.ok(await f.list().then(r => r.ok));
  assert.ok(!f.data().at(-1).args.includes('--fields'));
});

test('sensitive text and unknown properties are excluded from the detail response', async () => {
  const f = fixture();
  f.responses['issue get'] = json({
    ...ticket,
    title: 'Build https://sensitive:password@example.org/task',
    description: 'token=sensitive\nsecret: sensitive\nBearer sensitive',
    attachments: [{ filename: 'sensitive', path: 'sensitive' }],
  });
  const out = await f.run('detail', { ...scope, issueId });
  assert.equal(out.ok, true);
  assert.doesNotMatch(JSON.stringify(out), /sensitive|password/);
});


test('search reports a clipped result set even when only one row survives filtering', async () => {
  const f = fixture();
  f.responses['issue search'] = json({ issues: [ticket], has_more: true });
  const result = await f.run('search', { ...scope, query: 'lab-21' });
  assert.equal(result.truncated, true);
});

test('a full page with authoritative completion metadata is complete', async () => {
  const f = fixture();
  const issues = Array.from({ length: 20 }, (_, i) => ({
    ...ticket, id: 'AAAAAAAA-AAAA-4AAA-AAAA-' + String(i).padStart(12, '0'), number: i + 1, identifier: 'LAB-' + (i + 1),
  }));
  f.responses['issue search'] = json({ issues, has_more: false, total: 20 });
  const result = await f.run('search', { ...scope, query: 'lab' });
  assert.equal(result.items.length, 20);
  assert.equal(!!result.truncated, false);
});

test('a fork with no profile flag can only serve the explicitly selected default', async () => {
  const f = fixture();
  f.docs[''] = f.docs[''].replace('--profile string', '--other string');
  reject(await f.list(), 'CLI_UNSUPPORTED');
  assert.equal(f.data().length, 0);
  assert.equal((await f.run('list', { ...scope, profile: null, offset: 0 })).ok, true);
  assert.ok(f.data().every(c => !c.args.includes('--profile')));
});

const rootComment = '00000000-0000-4000-8000-ffffffffffff';
function authorFixture() {
  const f = fixture(true);
  f.docs[''] = f.docs[''].replace('  auth:', '  agent:  Agents\n  auth:');
  f.docs.agent = 'USAGE\n  multica agent [command]\nCOMMANDS\n  list:  agents';
  f.docs['agent list'] = 'USAGE\n  multica agent list [flags]\nFLAGS\n      --output string  Format (json or text)';
  f.responses['agent list'] = json([{ id: other, workspace_id: workspaceId, name: 'Bot', instructions: 'private-extra' }]);
  f.responses['workspace member list'] = json([{ user_id: actorId, id: other, name: 'Lin', workspace_id: workspaceId }]);
  f.responses['issue get'] = json({ ...ticket, creator_type: 'member', creator_id: actorId, attachments: [{url:'private-extra'}] });
  f.responses['issue comment list'] = json([
    { issue_id: issueId, author_id: other, author_type: 'agent', content: 'Second', parent_id: rootComment, created_at: '2026-01-02T01:00:00Z' },
    { issue_id: issueId, author_id: actorId, author_type: 'member', content: 'First', id: rootComment, created_at: '2026-01-02T00:00:00Z',
      resolved_at: '2026-01-02T03:00:00Z', folded_reply_count: 2 },
    { issue_id: issueId, author_id: other, author_type: 'agent', content: 'Third', created_at: '2026-01-02T02:00:00Z' },
  ]);
  return f;
}

test('detail resolves workspace authors once, orders replies and excludes directory data', async () => {
  const f = authorFixture();
  const result = await f.run('detail', { ...scope, issueId });
  assert.equal(result.workspaceSlug, 'not-for-display');
  assert.equal(result.issue.creator, 'Lin');
  assert.equal(result.issue.assignee, 'Lin');
  assert.equal(result.issue.attachments, 1);
  assert.equal(result.commentCount, 3);
  assert.deepEqual(result.comments.map(c => c.author), ['Lin', 'Bot', 'Bot']);
  assert.equal(result.comments[1].kind, 'agent');
  assert.equal(result.comments[1].replyTo, 'Lin');
  assert.equal(result.comments[1].created, '2026-01-02T01:00:00.000Z');
  // Thread fields: the comment's own ID and parent, a resolved root with folded replies, the signed-in author.
  assert.deepEqual(result.comments.map(c => [c.id, c.parentId, c.resolved, c.mine, c.folded]), [
    [rootComment, null, true, true, 2], [undefined, rootComment, false, false, undefined], [undefined, null, false, false, undefined]]);
  // The project's id travels only as the issue's own projectId, for naming it from the directory.
  assert.equal(result.issue.projectId, other);
  assert.doesNotMatch(JSON.stringify({ ...result, issue: { ...result.issue, projectId: undefined } }),
    /private-extra|instructions|example.org|aaaaaaaaaaaa|dddddddddddd/);
  const reads = f.data().filter(c => c.args[4] === 'agent');
  assert.equal(reads.length, 1);
  assert.deepEqual(reads[0].args, ['--profile',login.profile,'--workspace-id',workspaceId,'agent','list','--output','json']);
  await f.run('detail', { ...scope, issueId, comments: false });
  assert.equal(f.data().filter(c => c.args[4] === 'agent').length, 1);
});

test('missing agent lookup, inaccessible directory and stale scope never substitute another author', async () => {
  for (const unsupported of [true, false]) {
    const f = authorFixture();
    if (unsupported) {
      f.docs['agent list'] = f.docs['agent list'].replace('string', 'bool');
      assert.ok((await f.probe()).missing.includes('agent list --output'));
    }
    else f.responses['agent list'] = { ...ok('', '403 forbidden'), code: 1 };
    const result = await f.run('detail', { ...scope, issueId });
    assert.equal(result.comments[1].author, '');
    assert.equal(result.comments[1].ref, 'dddddddd');
    assert.equal(f.data().some(c => c.args[4] === 'agent'), !unsupported);
  }
  const f = authorFixture();
  f.responses['agent list'] = json([{ id: other, name: 'Elsewhere', workspace_id: actorId }]);
  reject(await f.run('detail', { ...scope, issueId }), 'SCOPE_MISMATCH');
});

test('long discussions stay byte-bounded without losing the newest replies or exposing attachment URLs', async () => {
  const f = fixture();
  const rows = Array.from({length: 110}, (_, i) => ({
    issue_id: issueId, author: { name: 'Member' }, content: '界'.repeat(3200) + i, attachments: [{url:'private-extra'}],
  }));
  f.responses['issue comment list'] = json(rows);
  const result = await f.run('detail', { ...scope, issueId });
  assert.equal(result.commentCount, 110);
  assert.equal(result.partial, true);
  assert.equal(result.comments.at(-1).attachments, 1);
  assert.equal(result.comments.at(-1).author, 'Member');
  assert.ok(result.comments.at(-1).body.endsWith('109'));
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 192 * 1024);
  assert.doesNotMatch(JSON.stringify(result), /private-extra/);
});

test('partial comment pages distinguish unknown totals and isolate a malformed body', async () => {
  const f = fixture();
  const comments = [{ issue_id: issueId, content: { invalid: true } }, { issue_id: issueId, content: 'Second' }];
  f.responses['issue comment list'] = json({ comments, has_more: true, total: 51 });
  const first = await f.run('detail', { ...scope, issueId });
  assert.equal(first.commentCount, 51);
  assert.equal(first.partial, true);
  assert.equal(first.comments[0].truncated, true);
  assert.equal(first.comments[1].body, 'Second');
  f.responses['issue comment list'] = json({ comments, has_more: true });
  const next = await f.run('detail', { ...scope, issueId });
  assert.equal(next.moreComments, true);
  assert.equal(next.commentCount, 2);
});

test('workspace listing deliberately omits the actor filter, validates scope and keeps personal lists strict', async () => {
  for (const simple of [true, false]) {
    const f = fixture(simple);
    const workspace = { ...scope, offset: 0, scope: 'workspace' };
    f.responses['issue list'] = json({ issues: [{ ...ticket, assignee_id: other }], offset: 0, total: 2, has_more: true });
    const result = await f.run('list', workspace);
    assert.equal(result.items[0].mine, false);
    assert.equal(result.hasMore, true);
    assert.equal(result.nextOffset, 1);
    assert.deepEqual(f.data().at(-1).args.slice(0, 10), ['--profile', login.profile, '--workspace-id', workspaceId,
      'issue', 'list', '--limit', '20', '--offset', '0']);
    assert.equal(f.data().at(-1).args.includes('--fields'), !simple);
    reject(await f.list(), 'NOT_MINE');
    f.responses['issue list'] = json([{ ...ticket, workspace_id: other }]);
    reject(await f.run('list', workspace), 'SCOPE_MISMATCH');
    reject(await f.run('list', { ...workspace, scope: 'all' }), 'INVALID_PARAMS');
    assert.ok(!f.calls.some(c => c.args.includes('assign') || c.args.includes('update')));
  }
});

test('browse needs pagination but can work without assignee filtering, never drops a required flag', async () => {
  const f = fixture();
  f.docs['issue list'] = f.docs['issue list'].replace('--assignee-id string', '--assignee-id string (required)');
  const probe = await f.probe();
  assert.equal(probe.capabilities.browse, false);
  assert.equal(probe.capabilities.list, true);
  reject(await f.run('list', { ...scope, scope: 'workspace', offset: 0 }), 'CLI_UNSUPPORTED');
  assert.deepEqual(f.data(), []);
  f.docs['issue list'] = f.docs['issue list'].replace('--assignee-id string (required)', '--owner string');
  const capabilities = (await f.probe()).capabilities;
  assert.equal(capabilities.browse, true);
  assert.equal(capabilities.list, false);
  assert.equal((await f.run('list', { ...scope, scope: 'workspace', offset: 0 })).ok, true);
});

test('a body arrives before discussion with a single-use continuation and a pinned invocation context', async () => {
  const f = authorFixture();
  const split = 'b'.repeat(32);
  const body = await f.run('detail', { ...scope, issueId, split });
  assert.equal(body.issue.body, ticket.description);
  assert.equal(body.deferred, true);
  assert.equal(body.comments, undefined);
  assert.ok(!f.data().some(c => c.args.includes('comment') || c.args.includes('agent')));
  const thread = await f.run('detail', { ...scope, issueId, resume: split });
  assert.equal(thread.comments[1].author, 'Bot');
  assert.equal(thread.issue.body, undefined);
  assert.equal(f.data().length, 8);
  assert.ok(f.data().slice(-3).some(call => call.args.includes('children')));
  assert.ok(f.data().every(call => call.session === f.data()[0].session));
  reject(await f.run('detail', { ...scope, issueId, resume: split }), 'STALE');
  assert.equal(f.data().length, 8);
});

test('continuations cannot change profile, executable, API, actor, workspace, issue or survive expiry', async () => {
  let now = 0;
  const f = fixture(false, () => now);
  const split = 'b'.repeat(32);
  for (const override of [{ directory: '/another' }, { fingerprint: '2'.repeat(64) }, { profile: null }, { api: 'https://else.example' },
    { actorId: other }, { workspaceId: other }, { issueId: other }, { resume: 'e'.repeat(32) }, {}]) {
    assert.equal((await f.run('detail', { ...scope, issueId, split })).deferred, true);
    const count = f.data().length;
    if (!Object.keys(override).length) now += 15001;
    reject(await f.run('detail', { ...scope, issueId, resume: split, ...override }), 'STALE');
    assert.equal(f.data().length, count);
  }
});

function editFixture() {
  const f = fixture(true);
  f.docs.issue = f.docs.issue.replace('  get:', '  timeline:  Activity\n  property:  Custom fields\n  private-extension:  Extension\n  get:');
  f.docs['issue timeline'] = 'USAGE\n  multica issue timeline <id> [flags]\nFLAGS\n      --activity-only   Only events\n      --tail int   Most recent\n      --output string   JSON format';
  f.docs['issue property'] = 'USAGE\n  multica issue property <command> [flags]\nCOMMANDS\n  list:  Current values';
  f.docs['issue property list'] = 'USAGE\n  multica issue property list <issue-id> [flags]\nFLAGS\n      --output string   JSON format';
  f.docs['issue update'] += '\n      --title string   New title\n      --priority string   Priority\n      --status string   Status\n      --no-start   Do not start\n      --start-date string   Date (YYYY-MM-DD)\n      --due-date string   Date RFC3339\n      --assignee-id string   Assignee';
  f.responses['workspace member list'] = json([{ workspace_id: workspaceId, user_id: actorId, name: 'Lin' },
    { workspace_id: workspaceId, user_id: other, name: 'Pat' }]);
  f.responses['issue timeline'] = json([{ type: 'activity', action: 'status_changed', actor_type: 'member', actor_id: actorId,
    created_at: ticket.updated_at, details: { from: 'todo', to: 'in_progress', hidden: 'omit' } }]);
  f.responses['issue property list'] = json([{ name: 'Milestone', value: 'Winter', type: 'text' }]);
  return f;
}

const patch = { ...scope, issueId, key: ticket.identifier, updated: ticket.updated_at, field: 'title', value: 'Date menu' };

test('only verified paths and flags enable additional views and editable fields', async () => {
  const f = editFixture();
  const res = await f.run('detail', { ...scope, issueId });
  assert.ok(res.available.includes('activity') && res.available.includes('properties'));
  assert.deepEqual(res.editable, ['title', 'status', 'priority', 'start', 'assignee']);
  assert.ok(!f.calls.some(c => c.args.includes('private-extension')));
  const events = await f.run('section', { ...scope, issueId, section: 'activity' });
  assert.equal(events.rows[0].actor, 'Lin');
  assert.equal(events.rows[0].before, 'todo');
  assert.doesNotMatch(JSON.stringify(events), /omit/);
  assert.deepEqual(f.data().at(-1).args.slice(4), ['issue', 'timeline', issueId, '--activity-only', '--tail', '41', '--output', 'json']);
  assert.equal((await f.run('section', { ...scope, issueId, section: 'properties' })).rows[0].value, 'Winter');
  reject(await f.run('section', { ...scope, issueId, section: 'private-extension' }), 'INVALID_PARAMS');
  reject(await f.run('section', { ...scope, issueId, section: 'pulls' }), 'CLI_UNSUPPORTED');
});

test('mutations fail closed without exact flags, suppression or allowed input', async () => {
  for (const [from, to] of [['--no-start   ', '--no-start string   '], ['--no-start', '--skip'], ['--title string', '--title bool']]) {
    const f = editFixture();
    f.docs['issue update'] = f.docs['issue update'].replace(from, to);
    reject(await f.run('edit', patch), 'CLI_UNSUPPORTED');
    assert.equal(f.data().length, 0);
  }
  const f = editFixture();
  for (const bad of [{ field:'--anything' }, { field:'description', value:' \n ' }, { field:'description', value:'a\u202eb' },
    { field:'description', value:'see mention://agent/' + other }, { field:'description', value:'x'.repeat(24001) },
    { field:'__proto__' }, { field:'status', value:'--run' },
    { field:'start', value:'2026-02-30' }, { value:'x\ny' }, { value:'token=example' }, { args:[] }]) {
    reject(await f.run('edit', { ...patch, ...bad }), 'INVALID_PARAMS');
  }
  assert.equal(f.calls.length, 0);
  reject(await f.run('edit', { ...patch, updated:'2026-01-02T00:00:00Z' }), 'STALE');
  reject(await f.run('edit', { ...patch, field:'assignee', value: other, choice: 'Changed name' }), 'STALE');
  assert.ok(!f.data().some(c => c.args.includes('update')));
});

test('a verified change sends one literal flag with suppression and compares the exact readback', async () => {
  const f = editFixture();
  const value = '--priority=high & echo demo';
  let sends = 0;
  Object.defineProperty(f.responses, 'issue update', { enumerable:true, get() {
    sends++;
    f.responses['issue get'] = json({ ...ticket, title:value, updated_at:'2026-01-03T00:00:00Z' });
    return ok('untrusted reply');
  } });
  const result = await f.run('edit', { ...patch, value });
  assert.equal(sends, 1);
  assert.equal(result.issue.title, value);
  const calls = f.data();
  assert.deepEqual(calls.at(-2).args, ['--profile',login.profile,'--workspace-id',workspaceId,'issue','update',issueId,'--no-start','--title='+value]);
  assert.ok(calls.at(-1).args.includes('get') && calls.at(-3).args.includes('get'));
  assert.ok(calls.every(c => c.session === calls[0].session));
  assert.doesNotMatch(JSON.stringify(result), /untrusted|sensitive/);
});

test('a timed-out write is read back once without repeating the mutation', async () => {
  const f = editFixture();
  f.responses['issue update'] = Object.assign(Error('timeout'), { code:'TIMEOUT' });
  reject(await f.run('edit', patch), 'EDIT_UNCERTAIN');
  assert.equal(f.data().filter(c => c.args.includes('update')).length, 1);
  assert.ok(f.data().at(-1).args.includes('get'));
});

const projectId = '00000000-0000-4000-8000-eeeeeeeeeeee';
const batchRequest = { ...scope, issueId, key: ticket.identifier, updated: ticket.updated_at, revision: 4 };
const beforeBatch = { ...ticket, start_date: '2026-01-01', due_date: '2026-01-04', revision: 4 };
const ownerChange = { field: 'assignee', value: other, choice: 'Pat · dddddddd' };
const projectChange = { field: 'project', value: projectId, choice: 'Calendar · eeeeeeee' };
const titleChange = { field: 'title', value: 'Calendar --status=todo' };

function batchFixture() {
  const f = editFixture();
  f.docs.project = f.docs.project.replace('  resource:', '  list:  Projects\n  resource:');
  f.docs['project list'] = 'USAGE\n  multica project list [flags]\nFLAGS\n      --output string   JSON format';
  f.docs['issue update'] = f.docs['issue update'].replace('Date RFC3339', 'Date YYYY-MM-DD') +
    '\n      --project string   Project ID';
  f.responses['project list'] = json([{ id: projectId, title: 'Calendar', workspace_id: workspaceId }]);
  f.responses['issue get'] = json(beforeBatch);
  f.write = (after, reply = ok('ignored')) => {
    Object.defineProperty(f.responses, 'issue update', { enumerable: true, get() {
      f.responses['issue get'] = json(after);
      return reply;
    } });
  };
  f.updates = () => f.data().filter(call => call.args.includes('update'));
  f.edit = (changes, extra = {}) => f.run('edit', { ...batchRequest, changes, ...extra });
  return f;
}

test('one update applies all verified fields and checks the final date range, not the old dates', async () => {
  const f = batchFixture();
  const changes = [titleChange, { field: 'status', value: 'in_progress' }, { field: 'priority', value: 'low' },
    { field: 'start', value: '2026-02-01' }, { field: 'due', value: '2026-02-05' }, ownerChange, projectChange];
  f.write({ ...beforeBatch, title: titleChange.value, priority: 'low', status: 'in_progress',
    start_date: '2026-02-01T00:00:00Z', due_date: '2026-02-05', assignee_id: other, project_id: projectId,
    updated_at: '2026-02-01T00:00:00Z', revision: 5 });
  const result = await f.edit(changes);
  assert.equal(result.ok, true);
  assert.equal(result.issue.mine, false);
  assert.equal(result.issue.title, titleChange.value);
  assert.doesNotMatch(JSON.stringify(result), /private|sensitive|ignored|description|body/);
  assert.deepEqual(f.updates().map(call => call.args), [[
    '--profile', login.profile, '--workspace-id', workspaceId, 'issue', 'update', issueId, '--no-start',
    '--title=' + titleChange.value, '--status=in_progress', '--priority=low', '--start-date=2026-02-01',
    '--due-date=2026-02-05', '--assignee-id=' + other, '--project=' + projectId,
  ]]);
  assert.deepEqual(f.data().slice(-4).map(call => call.args.slice(4, 6)),
    [['project', 'list'], ['issue', 'get'], ['issue', 'update'], ['issue', 'get']]);
  assert.ok(f.data().every(call => call.session === f.data()[0].session));
});

test('malformed or mixed batches never reach CLI inspection and unsupported fields block all online work', async () => {
  const f = batchFixture();
  for (const changes of [null, [], {}, Array(8).fill(titleChange), [null], [true], [titleChange, titleChange],
    [titleChange, { field: 'title', value: 'Another' }], [{ field: 'unknown', value: 'x' }],
    [{ field: '__proto__', value: '2026-01-01' }], [{ field: ['title'], value: 'x' }],
    [{ field: 'status', value: '--start' }], [{ ...titleChange, choice: 'unwanted' }],
    [{ ...titleChange, flag: '--untrusted' }], [{ field: 'assignee', value: other }],
    [{ ...projectChange, choice: '  ' }], [{ ...projectChange, value: 'name' }],
    [titleChange, { field: 'due', value: '2026-02-30' }]]) {
    reject(await f.edit(changes), 'INVALID_PARAMS');
  }
  for (const legacy of [{ field: 'title' }, { value: 'Changed' }, { choice: 'Old' }, patch]) {
    reject(await f.edit([titleChange], legacy), 'INVALID_PARAMS');
  }
  assert.equal(f.calls.length, 0);
  f.docs['issue update'] = f.docs['issue update'].replace('--priority string', '--priority bool');
  reject(await f.edit([titleChange, { field: 'priority', value: 'low' }]), 'CLI_UNSUPPORTED');
  assert.equal(f.data().length, 0);
});

test('invalid ranges, one unchanged field, stale candidates or a mismatched revision reject the entire batch', async () => {
  const f = batchFixture();
  const late = { field: 'start', value: '2026-02-01' };
  reject(await f.edit([titleChange, late]), 'INVALID_PARAMS');
  reject(await f.edit([{ field: 'due', value: '2025-12-20' }, titleChange]), 'INVALID_PARAMS');
  reject(await f.edit([late, { field: 'due', value: '2026-01-31' }]), 'INVALID_PARAMS');
  reject(await f.edit([titleChange, { field: 'priority', value: 'high' }]), 'STALE');
  reject(await f.edit([titleChange], { revision: 3 }), 'STALE');
  reject(await f.edit([titleChange], { updated: '2026-01-02T00:00:00Z' }), 'STALE');
  reject(await f.edit([titleChange, { ...ownerChange, choice: 'Different' }, projectChange]), 'STALE');
  reject(await f.edit([ownerChange, { ...projectChange, choice: 'Different' }]), 'STALE');
  f.responses['project list'] = json([{ id: projectId, title: 'Calendar', workspace_id: other }]);
  reject(await f.edit([titleChange, projectChange]), 'SCOPE_MISMATCH');
  f.responses['issue get'] = json({ ...beforeBatch, workspace_id: other });
  reject(await f.edit([titleChange, ownerChange]), 'SCOPE_MISMATCH');
  assert.equal(f.updates().length, 0);
});

test('partial or ambiguous batch receipts are reconciled once, never replayed as single changes', async () => {
  const desired = { ...beforeBatch, title: titleChange.value, assignee_id: other };
  for (const [overrides, expected] of [[{}, true], [{ assignee_type: 'agent' }, false],
    [{ assignee_id: actorId }, false], [{ title: ticket.title }, false], [{ id: other }, false]]) {
    const f = batchFixture();
    f.write({ ...desired, ...overrides }, Object.assign(Error('timeout'), { code: 'TIMEOUT' }));
    const result = await f.edit([titleChange, ownerChange]);
    if (expected) assert.equal(result.issue.title, titleChange.value);
    else reject(result, 'EDIT_UNCERTAIN');
    assert.equal(f.updates().length, 1);
    assert.equal(f.data().filter(call => call.args[4] === 'issue' && call.args[5] === 'get').length, 2);
  }
});

test('candidate previews include the revision and exclude task, bot and unknown identities on preview and update', async () => {
  const f = batchFixture();
  const read = section => f.run('section', { ...scope, issueId, section });
  const projects = await read('projects');
  assert.equal(projects.revision, beforeBatch.revision);
  assert.deepEqual(projects.choices.map(x => x.name), [projectChange.choice]);
  const members = await read('members');
  assert.equal(members.revision, beforeBatch.revision);
  assert.equal(members.choices[1].name, ownerChange.choice);
  for (const type of [{ actor_type: 'agent' }, { user_type: 'bot' }, { role: 'task' }, { task_id: issueId },
    { type: 'unknown' }, { member_type: 'squad' }, { user: { is_agent: true } }, { user: { id: actorId } }]) {
    f.responses['workspace member list'] = json([{ user_id: actorId, name: 'Lin' },
      { user_id: other, name: 'Pat', ...type }]);
    assert.deepEqual((await read('members')).choices.map(x => x.id), [actorId]);
    reject(await f.edit([titleChange, ownerChange]), 'STALE');
  }
  assert.equal(f.updates().length, 0);
});

test('date edits compare and verify the same calendar days when a CLI returns timestamp aliases', async () => {
  const f = batchFixture();
  const start = { field: 'start', value: '2026-02-01' };
  const due = { field: 'due', value: '2026-02-05' };
  const old = { ...ticket, revision: 4, start_at: '2026-01-01T00:00+08:00', due_at: '2026-01-04T15:30:00Z' };
  f.responses['issue get'] = json(old);
  reject(await f.edit([titleChange, { ...start, value: '2026-01-01' }]), 'STALE');
  reject(await f.edit([start]), 'INVALID_PARAMS');
  reject(await f.edit([{ ...due, value: '2025-12-31' }]), 'INVALID_PARAMS');
  assert.equal(f.updates().length, 0);
  f.write({ ...old, start_at: '2026-02-01T00:00+08:00', due_at: '2026-02-05T15:30:00Z' });
  assert.equal((await f.edit([start, due])).ok, true);
  assert.equal(f.updates().length, 1);
});

test('project lookup is capability-gated, delayed until the thread, and validates project ownership', async () => {
  const f = fixture(true);
  f.docs.project = f.docs.project.replace('  resource:', '  get:  Project details\n  resource:');
  f.docs['project get'] = 'USAGE\n  multica project get <id> [flags]\nFLAGS\n      --output string   Output format (json or table)';
  f.responses['project get'] = json({ id: other, workspace_id: workspaceId, title: 'Calendar', description: 'private-extra' });
  const split = 'd'.repeat(32);
  const body = await f.run('detail', { ...scope, issueId, split });
  assert.ok(body.deferred && !body.available.includes('projectName'));
  assert.ok(!f.data().some(c => c.args.includes('project')));
  const thread = await f.run('detail', { ...scope, issueId, resume: split });
  assert.equal(thread.issue.project, 'Calendar');
  assert.doesNotMatch(JSON.stringify(thread), /private-extra/);
  f.responses['project get'] = json({ id: other, workspace_id: actorId, title: 'Foreign' });
  reject(await f.run('detail', { ...scope, issueId }), 'SCOPE_MISMATCH');
  reject(await f.run('section', { ...scope, issueId, section:'projectName' }), 'INVALID_PARAMS');
});

test('an issue read by itself says whether the person created it; an agent, somebody else or a row of a list does not count', async () => {
  const f = fixture(true);
  for (const [creator, made] of [[{ creator_type: 'member', creator_id: actorId.toUpperCase() }, true], [{ creator_type: 'member', creator_id: other }, undefined],
    [{ creator_type: 'agent', creator_id: actorId }, undefined], [{ creator_type: 'member', creator_id: null }, undefined], [{}, undefined]]) {
    f.responses['issue get'] = json({ ...ticket, ...creator });
    assert.equal((await f.run('detail', { ...scope, issueId })).issue.made, made, JSON.stringify(creator));
  }
  f.responses['issue list'] = json({ issues: [{ ...ticket, creator_type: 'member', creator_id: actorId }], offset: 0, limit: 20, total: 1, has_more: false });
  assert.equal((await f.run('list', { ...scope, offset: 0 })).items[0].made, undefined);
});

test('a redacted or abbreviated title cannot be offered as an editable original or written back', async () => {
  for (const title of ['Demo password=sample', 'a'.repeat(513)]) {
    const f = batchFixture();
    f.responses['issue get'] = json({ ...beforeBatch, title });
    const shown = await f.run('detail', { ...scope, issueId });
    assert.equal(shown.editable.includes('title'), false);
    assert.equal(shown.editable.includes('priority'), true);
    reject(await f.edit([titleChange]), 'STALE');
    assert.equal(f.updates().length, 0);
  }
});

test('a displayed candidate label cannot address two different people or projects', async () => {
  const f = batchFixture();
  for (const [section, field, id, label, command, change] of [
    ['members', 'user_id', other, 'Pat', 'workspace member list', ownerChange],
    ['projects', 'id', projectId, 'Calendar', 'project list', projectChange],
  ]) {
    const original = f.responses[command];
    const options = [id, '12345678' + id.slice(8)].map(value => ({ [field]: value, name: label, workspace_id: workspaceId }));
    if (field === 'user_id') options.push({ user_id: actorId, name: 'Lin', workspace_id: workspaceId });
    f.responses[command] = json(options);
    reject(await f.run('section', { ...scope, issueId, section }), 'SCHEMA_UNKNOWN');
    reject(await f.edit([change]), 'SCHEMA_UNKNOWN');
    f.responses[command] = original;
  }
  assert.equal(f.updates().length, 0);
});

test('inline pills, logic and synthetic CLI agree: each change is one write on the click, read again before the next', async () => {
  const { MulticaService } = await import('../../../src/multica/service/service.js');
  const { MulticaPanel } = await import('../../../src/multica/panel/panel.js');
  const { openPage } = await import('../../helpers/minidom.js');
  const f = batchFixture();
  const connection = { ...scope, id: '1'.repeat(32), name: 'Board', user: 'Lin', workspace: 'Lab',
    web: 'https://board.example.org', capabilities: { list: true, get: true } };
  const content = JSON.stringify({ enabled: true, version: 1, active: connection.id, connections: [connection], bindings: [], protectedIds: [] });
  const dialogs = [];
  const host = {
    fs: async req => { assert.equal(req.op, 'read'); return { ok: true, content }; },
    node: { request: async ({ method, params }) => ({ ok: true, result: await f.run(method.split('/')[1], params) }) },
    confirm: async args => {
      dialogs.push(args);
      return { ok: true, confirmed: true };
    },
  };
  const service = new MulticaService({ host });
  const { doc, click, put, fire, press } = openPage();
  const root = doc.createElement('div');
  doc.body.append(root);
  const panel = new MulticaPanel({ root, bar: doc.createElement('div'), lang: 'zh', changed() {}, onPlace() {}, request: (op, params) =>
    service.run(op, params, { viewId: 'inline', live: () => panel.live, page: true }) });
  const find = selector => root.querySelector(selector);
  const settle = async () => {
    for (let i = 0; i < 60 && (panel.busy || i < 4); i++) await new Promise(resolve => setImmediate(resolve));
  };
  const tap = async selector => {
    const node = find(selector);
    assert.ok(node && !node.disabled, selector);
    click(node);
    await settle();
  };
  const pick = async (key, label) => {
    await tap(`[data-mc="prop"][data-key="${key}"]`);
    const option = [...root.querySelectorAll('.mc-pop [data-mc="menu-pick"]')].find(el => el.textContent.includes(label));
    assert.ok(option, label);
    click(option);
    await settle();
  };
  let written = null;
  Object.defineProperty(f.responses, 'issue update', { enumerable: true, get() {
    if (written) f.responses['issue get'] = json(written);
    return ok('ignored');
  } });
  await panel.open();
  try {
    await settle();
    await tap('[data-mc="detail"]');
    let current = { ...beforeBatch };
    const steps = [
      [() => pick('status', '待验收'), { status: 'in_review' }, '--status=in_review'],
      [() => pick('priority', '中'), { priority: 'medium' }, '--priority=medium'],
      [async () => {
        const due = find('[data-field="date-due"]');
        due.value = '2026-02-03';
        fire(due, 'change');
        await settle();
      }, { due_date: '2026-02-03' }, '--due-date=2026-02-03'],
      [async () => {
        await tap('[data-mc="title-edit"]');
        const input = find('[data-field="title-input"]');
        input.select();
        put(input, 'Revised calendar');
        press('Enter');
        await settle();
      }, { title: 'Revised calendar' }, '--title=Revised calendar'],
    ];
    for (const [act, change, option] of steps) {
      current = { ...current, ...change, revision: current.revision + 1, updated_at: `2026-01-1${current.revision}T00:00:00Z` };
      written = current;
      const before = f.updates().length;
      await act();
      assert.equal(f.updates().length, before + 1, option);
      const args = f.updates().at(-1).args;
      assert.ok(args.includes(option), option);
      assert.ok(args.includes('--no-start'), 'a field change never starts a run');
      assert.equal(args.filter(arg => arg.startsWith('--')).length, 4, 'one field per write');
      assert.ok(find('[data-mc="prop"][data-key="status"]'), 'read again, so the next change is allowed');
      assert.ok(find('.mc-undo'));
    }
    assert.match(find('.mc-pill-status').textContent, /待验收/);
    assert.match(find('.mc-pill-priority').textContent, /中/);
    assert.match(find('[data-mc="date"][data-key="due"]').textContent, /2月3日/);
    assert.match(find('.mc-detail .mc-title').textContent, /Revised calendar/);
    assert.equal(dialogs.length, 0, 'the click is the consent');
    assert.equal(panel.detail.issue.title, 'Revised calendar');
    assert.doesNotMatch(root.innerHTML, /private_notes|sensitive|00000000-0000-4000/);
  } finally { panel.close(); }
});

test('lightweight pre-consent detail includes the issue revision without loading discussion', async () => {
  const f=batchFixture();
  const result=await f.run('detail',{...scope,issueId,comments:false});
  assert.equal(result.ok,true);
  assert.equal(result.revision,beforeBatch.revision);
  assert.ok(!f.data().some(c=>c.args.includes('comment')||c.args.includes('update')));
});

test('unknown or omitted status and priority stay readable without inventing editable fields', async () => {
  for (const [status,priority] of [['custom-step','unrated'],[null,null],[undefined,undefined]]) {
    const f=batchFixture();
    const entry={...beforeBatch,status,priority};
    f.responses['issue get']=json(entry);
    f.responses['issue list']=json({issues:[entry],offset:0,limit:20,total:1,has_more:false});
    const list=await f.list();
    assert.ok(list.ok);
    assert.equal(list.items[0].status,status||'');
    const result=await f.run('detail',{...scope,issueId});
    assert.equal(result.ok,true);
    assert.equal(result.issue.status,status||'');
    assert.equal(result.issue.priority,priority||'');
    assert.ok(result.editable.includes('title'));
    if (!status) assert.ok(!result.editable.includes('status')&&!result.editable.includes('priority'));
    assert.equal(f.updates().length,0);
  }
});

test('version drift before or during native confirmation is rejected with no update and no retry',async()=>{
  const {MulticaService}=await import('../../../src/multica/service/service.js');
  for (const timing of ['before','during','stable']) {
    const f=batchFixture();
    const connection={...scope,id:'a'.repeat(32),name:'Demo',web:'https://board.example.org',user:'Lin',workspace:'Lab',
      capabilities:{list:true,get:true}};
    const content=JSON.stringify({version:1,enabled:true,active:connection.id,connections:[connection],bindings:[],protectedIds:[]});
    const reads=()=>f.data().filter(c=>c.args.includes('issue')&&c.args.includes('get')).length;
    const drift=()=>{f.responses['issue get']=json({...beforeBatch,revision:beforeBatch.revision+1})};
    let confirmations=0,readAtPrompt;
    const host={
      fs:async r=>{assert.equal(r.op,'read');return{ok:true,content}},
      node:{request:async({method,params})=>({ok:true,result:await f.run(method.split('/')[1],params)})},
      confirm:async ()=>{
        readAtPrompt=reads();
        confirmations++;
        if(timing==='during')drift();
        return{ok:true,confirmed:true};
      },
    };
    const service=new MulticaService({host});
    const call=(op,p)=>service.run(op,{connectionId:connection.id,...p},{viewId:'confirm',live:()=>true});
    assert.ok((await call('list',{offset:0})).ok);
    assert.ok((await call('detail',{issueId})).ok);
    const first=reads();
    if(timing==='before')drift();
    f.write({...beforeBatch,title:'Revised calendar',revision:5,updated_at:'2026-01-03T00:00:00Z'});
    const submit=()=>call('edit',{issueId,updated:beforeBatch.updated_at,changes:[{field:'title',value:'Revised calendar'}]});
    const result=await submit();
    assert.equal(confirmations,timing==='before'?0:1);
    if(confirmations)assert.equal(readAtPrompt,first+1);
    if(timing==='stable')assert.equal(result.ok,true);
    else assert.equal(result.error,'STALE');
    assert.equal(reads()-first,timing==='before'?1:timing==='during'?2:3);
    assert.equal((await submit()).error,'STALE');
    assert.equal(f.updates().length,timing==='stable'?1:0);
  }
});

const post = { ...scope, issueId, key: ticket.identifier, body: 'First line\n第二行\\n', requestKey: 'ab'.repeat(16) };
const savedComment = { id: other, author_id: actorId, author_type: 'member', workspace_id: workspaceId, issue_id: issueId, content: post.body };
test('comment add is scoped, uses stdin exactly once and checks its receipt against the same member and issue', async () => {
  for (const simple of [true, false]) {
    const f = fixture(simple);
    if (!simple) f.docs['issue comment add'] += '\n      --no-start    Suppress new runs';
    f.responses['issue comment add'] = json(simple ? { id: other } : { comment: savedComment });
    f.responses['issue comment list'] = json([savedComment]);
    // Warm up the ordinary read plan before attempting a newly supported write.
    await f.list();
    const result = await f.run('comment', post);
    assert.deepEqual(result, { ok: true, commentId: other, issueId, key: ticket.identifier,
      comment: { id: other, parentId: null, resolved: false, mine: true, author: 'Alex', kind: 'member', body: post.body } });
    const writes = f.data().filter(c => c.stdin !== undefined);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].stdin, post.body);
    assert.deepEqual(writes[0].args, ['--profile', login.profile, '--workspace-id', workspaceId,
      'issue', 'comment', 'add', issueId, '--content-stdin', '--output', 'json',
      ...(simple ? [] : ['--no-start', '--idempotency-key', post.requestKey])]);
    assert.ok(f.calls.every(c => !c.args.includes(post.body)));
    assert.deepEqual(f.data().slice(-3).map(c => c.args.slice(4, 6)), [['issue', 'get'], ['issue', 'comment'], ['issue', 'comment']]);
  }
});

test('comment add refuses foreign targets, ambiguous help, control characters and unsupported stdin before sending', async () => {
  for (const change of [() => ({ body: '  ' }), () => ({ body: 'a\u202eb' }), () => ({ body: 'b'.repeat(10001) }),
    () => ({ requestKey: 'invalid' }), () => ({ contentFile: '/etc/hosts' }), () => ({ parentId: 'LAB-2' }),
    () => ({ body: 'see mention://member/' + actorId }), () => ({ body: '[@Lin](mention://member/' + ticket.identifier + ')' })]) {
    const f = fixture();
    reject(await f.run('comment', { ...post, ...change() }), 'INVALID_PARAMS');
    assert.equal(f.calls.length, 0);
  }
  for (const flag of ['--content-stdin', '--output string']) {
    const f = fixture();
    f.docs['issue comment add'] = f.docs['issue comment add'].replace(flag, '--unsupported');
    reject(await f.run('comment', post), 'CLI_UNSUPPORTED');
    assert.equal(f.data().length, 0);
  }
  const f = fixture();
  reject(await f.run('comment', { ...post, key: 'LAB-99' }), 'SCOPE_MISMATCH');
  f.responses['user profile get'] = json({ id: other });
  reject(await f.run('comment', post), 'ACTOR_CHANGED');
  assert.ok(!f.data().some(c => c.stdin !== undefined));
});

test('a failed post, guessed receipt, foreign author or mismatched readback never triggers a second comment', async () => {
  for (const [response, rows] of [
    [Object.assign(new Error(), { code: 'TIMEOUT' }), [savedComment]],
    [json({ id: other }), []],
    [json({ id: other }), [{ ...savedComment, issue_id: other }]],
    [json({ id: other }), [{ ...savedComment, author_id: other }]],
    [json({ id: other }), [{ ...savedComment, content: 'A different comment' }]],
    [json({ id: other }), [savedComment, savedComment]],
    [json({ id: actorId }), [savedComment]],
    [json({ issue_id: issueId }), [savedComment]],
  ]) {
    const f = fixture();
    f.responses['issue comment add'] = response;
    f.responses['issue comment list'] = json(rows);
    reject(await f.run('comment', post), 'COMMENT_UNCERTAIN');
    assert.equal(f.data().filter(c => c.stdin !== undefined).length, 1);
  }
});

test('legacy card lookup reads structured reference fields without fetching comments or author directories', async () => {
  const f = authorFixture();
  f.responses['issue get'] = json({ ...ticket, external_bindings: [{ source:'tracker', external_key:'EXT-77', external_id:1234 }] });
  const result = await f.run('detail', { ...scope, issueId, numbersOnly:true, comments:false });
  assert.equal(result.ok, true);
  assert.equal(result.issue.facts.references[0].key,'EXT-77');
  assert.equal(result.comments,undefined);
  assert.ok(!f.data().some(c => c.args.includes('comment') || c.args.includes('agent')));
  reject(await f.run('detail', { ...scope, issueId, numbersOnly:true }), 'INVALID_PARAMS');
});

test('the detail lists sub-issues from every stage with their assignees, and a failed read leaves the issue as it is', async () => {
  const f = fixture();
  const kid = (n, extra = {}) => ({ ...ticket, id: '00000000-0000-4000-8000-00000000000' + n, identifier: 'LAB-3' + n, number: 30 + n,
    title: 'Child ' + n, status: 'todo', assignee_id: null, assignee_type: null, ...extra });
  f.responses['issue children'] = json({ stages: [{ stage: 1, issues: [kid(1)] }],
    unstaged: [kid(2, { assignee_type: 'member', assignee_id: actorId }), kid(3, { workspace_id: other }), ticket], total: 4 });
  const result = await f.run('detail', { ...scope, issueId });
  assert.equal(result.ok, true);
  assert.deepEqual(result.children, [
    { id: '00000000-0000-4000-8000-000000000001', key: 'LAB-31', title: 'Child 1', status: 'todo' },
    { id: '00000000-0000-4000-8000-000000000002', key: 'LAB-32', title: 'Child 2', status: 'todo', assignee: 'Alex', assigneeKind: 'member' },
  ], 'another workspace and the issue itself are left out');
  assert.doesNotMatch(JSON.stringify(result.children), /sensitive|Not in the list/);
  f.responses['issue children'] = { code: 1, stdout: '', stderr: 'boom' };
  const plain = await f.run('detail', { ...scope, issueId });
  assert.equal(plain.ok, true);
  assert.equal(plain.children, undefined);
  assert.equal(plain.issue.key, 'LAB-21');
});

test('list rows name their assignee, and agents are looked up once only when a row is held by one', async () => {
  const f = fixture(true);
  f.docs[''] = f.docs[''].replace('  auth:', '  agent:  Agents\n  auth:');
  f.docs.agent = 'USAGE\n  multica agent [command]\nCOMMANDS\n  list:  agents';
  f.docs['agent list'] = 'USAGE\n  multica agent list [flags]\nFLAGS\n      --output string  Format (json or text)';
  await f.probe();
  const agentId = '00000000-0000-4000-8000-0000000000aa';
  f.responses['agent list'] = json([{ id: agentId, name: 'Robo', workspace_id: workspaceId }]);
  const second = { ...ticket, id: '00000000-0000-4000-8000-000000000022', identifier: 'LAB-22', number: 22, assignee_type: 'agent', assignee_id: agentId };
  f.responses['issue list'] = json({ issues: [ticket, second], offset: 0, limit: 20, total: 2, has_more: false });
  const page = await f.run('list', { ...scope, offset: 0, scope: 'workspace' });
  assert.deepEqual(page.items.map(i => [i.key, i.assignee, i.assigneeKind]), [['LAB-21', 'Alex', 'member'], ['LAB-22', 'Robo', 'agent']]);
  assert.equal(f.data().filter(c => c.args.includes('agent')).length, 1);
  f.responses['issue list'] = json({ issues: [ticket], offset: 0, limit: 20, total: 1, has_more: false });
  const before = f.data().filter(c => c.args.includes('agent')).length;
  await f.run('list', { ...scope, offset: 0, scope: 'workspace' });
  assert.equal(f.data().filter(c => c.args.includes('agent')).length, before, 'no agent rows, no agent lookup');
});

