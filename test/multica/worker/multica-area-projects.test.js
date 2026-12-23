// The area of projects: how far each one is, its issues, repositories and folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, scope, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { PROJECTS } from './fixtures/area-help.js';

const [APP, ORDERS, HELPER, SQUAD, REPO, FOLDER, FIRST, SECOND, THIRD] = [10, 11, 20, 21, 30, 31, 40, 41, 42].map(id);
const at = '2026-03-02T01:00:00Z', iso = '2026-03-02T01:00:00.000Z';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const project = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, title: '应用体验', description: '让常用页面更顺。\n- 返回不丢位置', icon: '📱', status: 'in_progress', priority: 'high', lead_type: 'member', lead_id: OTHER, creator_type: null,
  creator_id: null, start_date: '2026-03-01', due_date: '2026-03-30', created_at: at, updated_at: at, issue_count: 12, done_count: 9, resource_count: 2, workflow_id: null, visibility: 'workspace', archived_at: null, ...more });
// What only the official board adds: it leaves the cancelled one of the nine out.
const counted = { progress: { unit: 'issues', scope: 11, completed: 8, started: 2, unstarted: 1, cancelled: 1, percent: 72 }, description_revision: 3, checkin_enabled: false, checkin_interval_seconds: 86400 };
const issue = (n, key, more = {}) => ({ id: n, workspace_id: WORKSPACE, number: Number(key.split('-')[1]), identifier: key, title: '修正返回时的滚动位置', description: '很长的正文', status: 'in_progress', priority: 'medium', assignee_type: 'member',
  assignee_id: ACTOR, project_id: APP, updated_at: at, due_date: '2026-03-20', ...more });
const ISSUES = [issue(FIRST, 'LAB-237'), issue(SECOND, 'LAB-235', { assignee_type: 'agent', assignee_id: HELPER, status: 'cancelled', due_date: null }), issue(THIRD, 'LAB-230', { assignee_type: null, assignee_id: null })];
const resource = (n, more = {}) => ({ id: n, project_id: APP, workspace_id: WORKSPACE, resource_type: 'github_repo', resource_ref: { url: 'https://git.example.test/lab/app', ref: 'main', default_branch_hint: 'trunk' }, label: null, position: 0,
  created_at: at, created_by: ACTOR, ...more });
const folder = resource(FOLDER, { resource_type: 'local_directory', resource_ref: { local_path: '/Users/moss/lab/app', daemon_id: 'studio-mac', label: '本机的应用', execution_mode: 'in_place' }, position: 1 });
const board = (answers = {}, more = {}) => stand({ commands: PROJECTS, ...more, answers: { 'project list': [project(APP)], 'project get': project(APP), 'project resource list': [resource(REPO), folder], 'agent list': [{ id: HELPER, name: '小岛助手' }],
  'squad list': [{ id: SQUAD, name: '体验小队' }], 'issue list': { issues: ISSUES, total: 3, has_more: false }, ...answers } });
const sent = f => f.took().online.map(args => args.at(-2) === '--output' ? args.slice(0, -2) : args);

test('the list says how far each project is, the way its board counts', async () => {
  const f = board({ 'project list': [project(APP, counted), project(ORDERS, { title: '订单', icon: null, status: 'planned', priority: 'none', lead_type: 'agent', lead_id: HELPER, start_date: null, due_date: null, description: null }), project(id(12), { lead_type: null, lead_id: null })] });
  const { rows, total } = await f.read('projects', 'list');
  assert.deepEqual(rows[0], { id: APP, title: '应用体验', icon: '📱', note: '让常用页面更顺。 - 返回不丢位置', state: 'in_progress', priority: 'high', lead: { kind: 'member', id: OTHER, name: '夏天' }, start: '2026-03-01', due: '2026-03-30',
    done: 8, total: 11, updated: iso });
  assert.deepEqual([rows[1].done, rows[1].total, rows[1].icon, rows[1].start, rows[1].due, rows[1].note, rows[1].lead], [9, 12, '', '', '', '', { kind: 'agent', id: HELPER, name: '小岛助手' }]);
  assert.deepEqual([rows[2].lead, total], [null, 3]);
  assert.deepEqual(sent(f), [['project', 'list'], ['agent', 'list', '--include-archived']]);
  f.answers['project list'] = [];
  assert.deepEqual(await f.read('projects', 'list'), { ok: true, rows: [], total: 0 });
});

test('an open project adds its description and who may see it, and only fields nobody knows close it', async () => {
  const f = board({ 'project get': project(APP, { ...counted, creator_type: 'member', creator_id: ACTOR, visibility: 'private', lamp_mode: 'inherit' }) });
  const { record } = await f.read('projects', 'open', { id: APP });
  assert.deepEqual([record.description, record.hidden, record.visibility, record.resources, record.creator, record.created, record.done], ['让常用页面更顺。\n- 返回不丢位置', undefined, 'private', 2, { kind: 'member', id: ACTOR, name: '阿杏' }, iso, 8]);
  assert.deepEqual([record.more, sent(f)], [[{ name: 'lamp_mode', value: 'inherit' }], [['project', 'get', APP]]]);
  f.answers['project get'] = project(APP, { visibility: undefined, description: '登录 https://me:key@lab.example.test 看' });
  const older = (await f.read('projects', 'open', { id: APP })).record;
  assert.deepEqual([older.visibility, older.hidden, older.creator, older.more], ['workspace', ['description'], null, undefined]);
});

test('the issues of a project are the rows of the issue list, asked for by the ID of the project', async () => {
  const f = board(), { rows, total, cut } = await f.read('projects', 'issues', { id: APP });
  assert.deepEqual(rows[0], { id: FIRST, key: 'LAB-237', title: '修正返回时的滚动位置', status: 'in_progress', priority: 'medium', project: APP.slice(-8), mine: true, projectId: APP, updated: at, assigneeKind: 'member', assignee: '阿杏', due: '2026-03-20' });
  assert.deepEqual([total, cut, rows.map(x => [x.mine, x.assignee, x.due])], [3, undefined, [[true, '阿杏', '2026-03-20'], [false, '小岛助手', ''], [false, undefined, '2026-03-20']]]);
  assert.deepEqual(sent(f), [['issue', 'list', '--project=' + APP, '--limit=100', '--sort=created_at', '--direction=desc', '--include-closed',
    '--fields=id,workspace_id,number,identifier,title,status,priority,assignee_type,assignee_id,project_id,updated_at,due_date'], ['agent', 'list', '--include-archived']]);
  const { items } = await f.run('list', { ...scope, offset: 0, scope: 'workspace' });
  assert.deepEqual(rows.map(({ due, ...x }) => x), items);
});

test('a project with more issues than a page says so, and one row that cannot be read does not hide the others', async () => {
  const many = Array.from({ length: 100 }, (_, i) => issue(id(1000 + i), 'LAB-' + (400 - i), { assignee_type: 'squad', assignee_id: SQUAD }));
  const f = board({ 'issue list': { issues: many, total: 131, has_more: true } }), out = await f.read('projects', 'issues', { id: APP });
  assert.deepEqual([out.rows.length, out.total, out.cut, out.rows[0].assignee, out.rows[0].assigneeKind], [100, 131, true, '体验小队', 'squad']);
  f.answers['issue list'] = { issues: [...ISSUES, issue(id(43), 'odd'), issue(id(44), 'LAB-9', { title: '' })], total: 5, has_more: false };
  const some = await f.read('projects', 'issues', { id: APP });
  assert.deepEqual([some.rows.length, some.total, some.cut], [3, 5, true]);
  f.answers['issue list'] = { issues: [issue(FIRST, 'LAB-237', { workspace_id: GONE })], total: 1, has_more: false };
  assert.deepEqual(await f.read('projects', 'issues', { id: APP }), fail('SCOPE_MISMATCH'));
  // A program that cannot ask for one project would list all of them.
  const { ['issue list']: all, ...commands } = PROJECTS;
  const older = board({}, { commands: { ...commands, 'issue list': all.filter(x => !x.startsWith('project ')) } });
  assert.deepEqual([(await older.info('projects')).reads, await older.read('projects', 'issues', { id: APP })], [['list', 'open', 'resources'], fail('CLI_UNSUPPORTED')]);
});

test('resources are repositories by their address and folders with their machine', async () => {
  const f = board({ 'project resource list': [resource(REPO), folder, resource(id(32), { resource_ref: { url: 'git@git.example.test:lab/web.git' }, label: '网页' }), resource(id(33), { resource_type: 'notes', resource_ref: null }),
    resource(id(34), { resource_type: 'local_directory', resource_ref: { local_path: '/srv/a', daemon_id: GONE.toUpperCase() } }), resource('x')] });
  const { rows, total } = await f.read('projects', 'resources', { id: APP });
  assert.deepEqual(rows.slice(0, 2), [{ id: REPO, kind: 'github_repo', label: '', url: 'https://git.example.test/lab/app', ref: 'main', path: '', machine: '' },
    { id: FOLDER, kind: 'local_directory', label: '本机的应用', url: '', ref: '', path: '/Users/moss/lab/app', machine: 'studio-mac' }]);
  assert.deepEqual([rows.slice(2).map(x => [x.kind, x.label, x.url, x.machine]), total], [[['github_repo', '网页', 'git@git.example.test:lab/web.git', ''], ['notes', '', '', ''], ['local_directory', '', '', GONE]], 5]);
  assert.deepEqual(sent(f), [['project', 'resource', 'list', APP]]);
});

test('an address is shown when it is one of the web or of git, without a sign-in, and never what a browser would run', async () => {
  const f = board(), shown = async url => { f.answers['project resource list'] = [resource(REPO, { resource_ref: { url } })]; const [x] = (await f.read('projects', 'resources', { id: APP })).rows; return x.hidden ? [x.url, x.hidden] : x.url; };
  for (const url of ['https://git.example.test/lab/libstdc++.git', 'http://git.example.test:8080/lab', 'ssh://git@git.example.test:7999/lab/app.git', 'git@git.example.test:lab/app.git', 'git.example.test:lab/app.git']) assert.equal(await shown(url), url);
  assert.deepEqual(await shown('https://me:key@git.example.test/lab'), ['https://…@git.example.test/lab', ['url']]);
  for (const url of ['javascript:alert(1)', 'JavaScript:x', 'data:text/html,x', 'file:///etc/hosts', 'ssh://me:key@git.example.test/lab', '/srv/a', '', null, 7]) assert.equal(await shown(url), '', String(url));
});

test('what the official program offers for projects: the priority is nobody’s to set, new commands show in the menu', async () => {
  const f = board(), { reads, acts, more } = await f.info('projects'), names = act => acts[act].fields.map(x => x.name + (x.required ? '*' : ''));
  assert.deepEqual([reads, Object.keys(acts)], [['list', 'open', 'issues', 'resources'], ['create', 'update', 'state', 'delete', 'resourceAdd', 'resourceUpdate', 'resourceRemove']]);
  assert.deepEqual([names('create'), names('update'), names('state')], [['title*', 'icon', 'description', 'state', 'lead', 'start', 'due', 'visibility', 'members'], ['title', 'icon', 'description', 'state', 'lead', 'start', 'due', 'visibility', 'members'], ['state*']]);
  assert.deepEqual([names('resourceAdd'), names('resourceUpdate')], [['kind', 'url', 'ref', 'path', 'machine', 'label'], ['url', 'ref', 'path', 'machine', 'label']]);
  assert.deepEqual(acts.create.extra.map(x => [x.flag, x.type]), [['--repo', 'strings'], ['--workflow', 'string']]);
  assert.deepEqual([acts.update.extra, acts.resourceUpdate.extra.map(x => x.flag)], [[], ['--default-branch-hint', '--sparse-paths', '--ref-label', '--execution-mode', '--clear-sparse-paths', '--position']]);
  assert.deepEqual([Object.keys(acts).filter(name => acts[name].danger), acts.update.fields.find(x => x.name === 'lead')], [['delete'], { name: 'lead', kind: 'person', of: ['member', 'agent'] }]);
  assert.deepEqual(more.map(x => [x.path, x.kind]), [['project archive', 'change'], ['project progress', 'read'], ['project member list', 'read']]);
  const plain = ['project create', 'project update'].map(path => [path, PROJECTS[path].filter(x => !/^(?:visibility|member|workflow) /.test(x))]);
  const older = (await board({}, { commands: { ...PROJECTS, ...Object.fromEntries(plain) } }).info('projects')).acts;
  assert.deepEqual([older.create.fields.map(x => x.name), older.create.extra.map(x => x.flag)], [['title', 'icon', 'description', 'state', 'lead', 'start', 'due'], ['--repo']]);
});

test('each change of a project is one command that answers with the whole record', async () => {
  const f = board({ 'project create': project(ORDERS, { title: '订单', issue_count: 0, done_count: 0 }), 'project update': project(APP, { title: '新名字' }), 'project status': project(APP, { status: 'completed' }), 'project delete': said(0, 'Project deleted.') });
  const act = async (name, p) => { const out = await f.act('projects', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); return { ...out, sent: sent(f) }; };
  const made = await act('create', { values: { title: '订单', icon: '🧾', lead: { kind: 'member', id: OTHER }, start: '2026-03-01', state: 'planned', description: '一\n二' } });
  assert.deepEqual([made.id, made.record.total, made.sent], [ORDERS, 0, [['project', 'create', '--title=订单', '--icon=🧾', '--description=一\n二', '--status=planned', '--lead=' + OTHER, '--start-date=2026-03-01']]]);
  const changed = await act('update', { id: APP, values: { title: '新名字', due: '', description: '', icon: '', visibility: 'private', members: [{ kind: 'member', id: OTHER }] } });
  assert.deepEqual([changed.record.title, changed.record.done, changed.sent], ['新名字', 9, [['project', 'update', APP, '--title=新名字', '--icon=', '--description=', '--due-date=', '--visibility=private', '--member=' + OTHER]]]);
  const done = await act('state', { id: APP, values: { state: 'completed' } });
  assert.deepEqual([done.read, done.record.state, done.sent], ['open', 'completed', [['project', 'status', APP, 'completed']]]);
  assert.deepEqual(await act('delete', { id: APP }), { ok: true, id: APP, sent: [['project', 'delete', APP]] });
  for (const [name, values] of [['state', {}], ['state', { state: 'done' }], ['update', { priority: 'high' }], ['update', { lead: { kind: 'squad', id: SQUAD } }], ['update', { lead: '' }], ['update', { start: '3月1日' }], ['update', { visibility: 'public' }]]) {
    assert.deepEqual(await f.act('projects', name, { id: APP, values }), fail('INVALID_PARAMS'), name + JSON.stringify(values));
  }
  assert.equal(f.took().online.length, 0);
});

test('a resource is attached, edited and detached, and all of them come back', async () => {
  const f = board({ 'project resource add': resource(id(35)), 'project resource update': resource(REPO), 'project resource remove': said(0, 'Resource removed.') });
  const act = async (name, p) => { const out = await f.act('projects', name, { id: APP, ...p }); assert.deepEqual([out.ok, out.id, out.read, out.rows?.length], [true, APP, 'resources', 2], name + JSON.stringify(out)); const [first, second] = sent(f); assert.deepEqual(second, ['project', 'resource', 'list', APP]); return first.slice(2); };
  assert.deepEqual(await act('resourceAdd', { values: { kind: 'github_repo', url: 'git@git.example.test:lab/web.git', ref: 'v2', label: '网页' } }), ['add', APP, '--type=github_repo', '--url=git@git.example.test:lab/web.git', '--ref=v2', '--label=网页']);
  assert.deepEqual(await act('resourceAdd', { values: { kind: 'local_directory', path: '/srv/lab/app', machine: 'studio-mac', '--execution-mode': 'worktree' } }), ['add', APP, '--type=local_directory', '--local-path=/srv/lab/app', '--daemon-id=studio-mac', '--execution-mode=worktree']);
  assert.deepEqual(await act('resourceUpdate', { sub: REPO, values: { ref: '', label: '' } }), ['update', APP, REPO, '--ref=', '--clear-label']);
  assert.deepEqual(await act('resourceRemove', { sub: REPO }), ['remove', APP, REPO]);
  for (const values of [{}, { url: '' }, { url: 'a\nb' }, { machine: '--url=x' }, { kind: 'notes' }]) {
    assert.deepEqual(await f.act('projects', 'resourceAdd', { id: APP, values }), fail('INVALID_PARAMS'), JSON.stringify(values));
  }
  assert.deepEqual(await f.act('projects', 'resourceUpdate', { id: APP, values: { ref: 'v3' } }), fail('INVALID_PARAMS'), 'which one');
  assert.equal(f.took().online.length, 0);
});

test('what does not fit together is turned down by the program or the board, an unclear end is one', async () => {
  const f = board(), end = async (act, values, answer) => { f.answers[act.startsWith('resource') ? 'project resource add' : 'project ' + act] = answer; return f.act('projects', act, { ...(act !== 'create' && { id: APP }), values }); };
  assert.deepEqual(await end('resourceAdd', { ref: 'main' }, said(1, 'github_repo requires --url (or pass a JSON payload via --ref)')), fail('REFUSED', 'github_repo requires --url (or pass a JSON payload via --ref)'));
  assert.deepEqual(await end('resourceAdd', { kind: 'local_directory', path: '/srv/a' }, said(1, 'local_directory requires --local-path and --daemon-id (or pass a JSON payload via --ref)')),
    fail('REFUSED', 'local_directory requires --local-path and --daemon-id (or pass a JSON payload via --ref)'));
  assert.deepEqual(await end('update', { members: [{ kind: 'member', id: OTHER }] }, said(1, '--member requires --visibility private')), fail('REFUSED', '--member requires --visibility private'));
  assert.deepEqual(await end('create', { title: 'x', state: 'paused' }, said(1, 'invalid status "paused"; valid values: planned, in_progress')), fail('REFUSED', 'invalid status "paused"; valid values: planned, in_progress'));
  assert.deepEqual(await end('update', { due: '2026-02-01' }, said(5, 'Invalid request: due_date must not be before start_date')), fail('REFUSED', 'due_date must not be before start_date'));
  assert.deepEqual(await end('update', { title: 'x' }, said(4, 'The requested resource was not found.')), fail('GONE'));
  assert.deepEqual(await end('update', { title: 'x' }, said(1, 'The service is unavailable.')), fail('EDIT_UNCERTAIN'));
});
