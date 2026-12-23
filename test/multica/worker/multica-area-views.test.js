// The saved views: what each one filters by in plain words, its issues, and the few changes the window makes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, scope, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { VIEWS } from './fixtures/area-help.js';

const [BUGS, QUEUE, LAUNCH, PROJECT, LABEL, LAMP, HELPER, TEAM, ISSUE] = [10, 11, 12, 20, 21, 22, 40, 41, 30].map(id);
const at = '2026-03-01T08:00:00Z', iso = '2026-03-01T08:00:00.000Z';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const view = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, owner_id: ACTOR, name: '没修的问题', scope_type: 'workspace', scope_id: null, scope_variant: 'all', visibility: 'private', definition_version: 1, query: {}, display: {}, revision: 3, created_at: at, updated_at: at, ...more });
const board = (answers = {}, more = {}) => stand({ commands: VIEWS, ...more, answers: { 'view list': [view(BUGS)], 'view get': view(BUGS), 'project list': [{ id: PROJECT, title: '应用体验' }], 'label list': [{ id: LABEL, name: '体验' }],
  'agent list': [{ id: HELPER, name: '小岛助手' }], 'squad list': [{ id: TEAM, name: '体验小队' }], ...answers } });
const sent = f => { const { online } = f.took(); return online.map(args => args.slice(0, -2)); };
const open = async (query, display = {}, more = {}) => { const f = board({ 'view get': view(BUGS, { query, display, ...more }) }), { record } = await f.read('views', 'open', { id: BUGS }); return { f, ...record }; };

test('the list says where each view belongs and whose it is, and asks for projects only when one belongs to a project', async () => {
  const f = board({ 'view list': [view(BUGS), view(QUEUE, { name: '等我看', scope_type: 'my', scope_variant: 'assigned', owner_id: GONE })] });
  const { rows, total } = await f.read('views', 'list');
  assert.deepEqual(rows[0], { id: BUGS, name: '没修的问题', scope: 'workspace', tab: 'all', project: null, visibility: 'private', owner: { kind: 'member', id: ACTOR, name: '阿杏' }, updated: iso });
  assert.deepEqual([total, rows[1].scope, rows[1].tab, rows[1].owner.name, sent(f)], [2, 'my', 'assigned', '', [['view', 'list']]]);
  f.answers['view list'] = [view(LAUNCH, { scope_type: 'project', scope_id: PROJECT, visibility: 'workspace' })];
  assert.deepEqual([(await f.read('views', 'list')).rows[0].project, sent(f)], [{ id: PROJECT, name: '应用体验' }, [['view', 'list'], ['project', 'list']]]);
});

test('what a view filters by is said in words, with names where a list has them and a number where none has', async () => {
  const { f, filters, more } = await open({ statusFilters: ['todo', 'in_progress'], priorityFilters: [], assigneeFilters: [{ type: 'agent', id: HELPER }, { type: 'member', id: OTHER }], includeNoAssignee: true, creatorFilters: [{ type: 'agent', id: GONE }],
    projectFilters: [PROJECT, GONE], includeNoProject: false, dueDateFilters: ['overdue'], negatedFilters: ['status', 'dueDate', 'label'], propertyFilters: { [LAMP]: ['true'], [GONE]: [] }, advancedFilter: null, agentRunningFilter: true, unreadFilter: false,
    dateFilter: { field: 'created_at', preset: 'last_7_days' }, lampFilters: ['on'], shade: 'round' });
  assert.deepEqual(filters, [{ name: 'status', values: ['todo', 'in_progress'], not: true }, { name: 'assignee', values: ['小岛助手', '夏天'] }, { name: 'no assignee', values: [] }, { name: 'creator', values: [], more: 1 },
    { name: 'project', values: ['应用体验'], more: 1 }, { name: 'due date', values: ['overdue'], not: true }, { name: 'property', values: [], more: 1 }, { name: 'agent running', values: [] }, { name: 'created', values: ['last_7_days'] },
    { name: 'lamp', values: ['on'] }, { name: 'shade', values: ['round'] }]);
  assert.deepEqual([more, sent(f).map(x => x.slice(0, 2).join(' '))], [undefined, ['view get', 'agent list', 'project list']]);
  const plain = await open({});
  assert.deepEqual([plain.filters, plain.display, sent(plain.f).length], [[], [], 1]);
  assert.deepEqual((await open({ dateFilter: { field: 'updated_at', from: '2026-02-01', to: '2026-02-28' } })).filters, [{ name: 'updated', values: ['2026-02-01..2026-02-28'] }]);
  assert.deepEqual((await open({ dateFilter: { field: 'updated_at', from: '2026-02-01', to: '2026-02-01' } })).filters[0].values, ['2026-02-01']);
  assert.deepEqual((await open({ dateFilter: { field: 'updated_at', preset: null, from: null, to: null } })).filters, [], 'one without a day filters nothing');
  assert.deepEqual((await open({ labelFilters: [LABEL] })).filters, [{ name: 'label', values: ['体验'] }]);
});

test('conditions joined by "or" are one sentence, and one of another shape is left out', async () => {
  const is = (field, values, negated = false) => ({ type: 'condition', id: 'c', field, negated, values }), all = (...children) => ({ type: 'group', id: 'g', match: 'all', children }), any = (...children) => ({ ...all(...children), match: 'any' });
  const words = async tree => (await open({ advancedFilter: tree })).filters;
  assert.deepEqual(await words(all(is('status', ['todo']), any(is('priority', ['high']), is('assignee', ['agent:' + HELPER, 'none'], true)))), [{ name: 'advanced', values: ['status: todo and (priority: high or not assignee: 小岛助手, none)'] }]);
  assert.deepEqual(await words(any(is('property:' + LAMP, [LABEL, { op: 'gte', value: 3 }]), is('dueDate', []), all(is('label', [LABEL])), 'x', { type: 'lamp' })), [{ name: 'advanced', values: ['property: +2 or label: 体验'] }]);
  assert.deepEqual([await words(all()), await words(all(all(all(all(all(is('status', ['todo'])))))))], [[], []], 'nothing in it, or deeper than any page makes one');
});

test('how a view looks is a list of plain settings, and a definition of another shape is none', async () => {
  const { display, created } = await open({}, { viewMode: 'table', sortBy: 'property:' + LAMP, sortDirection: 'asc', showSubIssues: false, ganttZoom: '', cardProperties: { priority: true }, tableColumns: [{ key: 'title' }] });
  assert.deepEqual([display, created], [[{ name: 'view mode', value: 'table' }, { name: 'sort by', value: 'property' }, { name: 'sort direction', value: 'asc' }, { name: 'show sub issues', value: false }], iso]);
  const odd = await open('x', [1]);
  assert.deepEqual([odd.filters, odd.display], [[], []]);
});

test('the issues of a view are rows as the issue list makes them, in its order, and the first hundred', async () => {
  const issue = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, number: 229, identifier: 'LAB-229', title: '订单列表分页加载闪烁', status: 'todo', priority: 'high', assignee_type: 'agent', assignee_id: HELPER, project_id: PROJECT, updated_at: at, ...more });
  const mine = issue(id(31), { number: 12, identifier: 'LAB-12', assignee_type: 'member', assignee_id: ACTOR, project_id: null }), rows = [issue(ISSUE), mine], page = { limit: 100, has_more: false, next_cursor: null };
  const f = board({ 'view issues': { view: { id: BUGS, name: '没修的问题' }, issues: rows, total: 2, ...page }, 'issue list': { issues: rows, total: 2, has_more: false, offset: 0 } });
  const found = await f.read('views', 'issues', { id: BUGS });
  assert.deepEqual(sent(f)[0], ['view', 'issues', BUGS, '--limit=100', '--fields=id,workspace_id,number,identifier,title,status,priority,assignee_type,assignee_id,project_id,updated_at']);
  const list = await f.run('list', { ...scope, offset: 0, scope: 'workspace' });
  assert.deepEqual([found.rows, found.total, found.cut], [list.items, 2, undefined]);
  assert.deepEqual(found.rows.map(x => [x.key, x.mine, x.assignee]), [['LAB-229', false, '小岛助手'], ['LAB-12', true, '阿杏']]);
  // A squad has its name here as well, for one more list.
  f.answers['view issues'] = { view: { id: BUGS }, issues: [issue(ISSUE, { assignee_type: 'squad', assignee_id: TEAM }), { id: 'x' }], total: 240, ...page, has_more: true, next_cursor: 'c2' };
  f.took();
  const long = await f.read('views', 'issues', { id: BUGS });
  assert.deepEqual([long.rows.map(x => x.assignee), long.total, long.cut, sent(f).map(x => x[0])], [['体验小队'], 240, true, ['view', 'squad']]);
  f.answers['view issues'] = { view: { id: BUGS }, issues: [issue(ISSUE, { workspace_id: GONE })], ...page };
  assert.deepEqual(await f.read('views', 'issues', { id: BUGS }), fail('SCOPE_MISMATCH'));
});

test('what the official program offers for views: a definition is nowhere to be changed, and creating one is in the menu', async () => {
  const f = board(), { reads, acts, more } = await f.info('views');
  assert.deepEqual(reads, ['list', 'open', 'issues']);
  assert.deepEqual(Object.entries(acts).map(([name, x]) => [name, x.fields.map(field => field.name + (field.required ? '*' : '')).join(' '), x.extra.map(o => o.flag).join(), !!x.danger]),
    [['copy', 'name visibility', '', false], ['rename', 'name*', '--visibility', false], ['delete', '', '', true]]);
  assert.deepEqual(more, [{ path: 'view create', summary: 'Create a saved view', kind: 'change' }]);
  // The program calls the argument <view>. One that wants something else there is not given an ID.
  const g = board({}, { commands: { ...VIEWS, 'view get': ['<name>', ...VIEWS['view get'].slice(1)] } });
  assert.deepEqual((await g.info('views')).reads, ['list', 'issues']);
});

test('a view is copied, renamed and deleted, and a no of the board or the program is one', async () => {
  const f = board({ 'view duplicate': view(QUEUE, { name: '没修的问题 (copy)' }), 'view update': view(BUGS, { name: '还没修' }), 'view delete': { id: BUGS, deleted: true } });
  const act = async (name, values) => ({ ...await f.act('views', name, { id: BUGS, ...(values && { values }) }), sent: sent(f) });
  const copy = await act('copy');
  assert.deepEqual([copy.id, copy.record.name, copy.sent], [QUEUE, '没修的问题 (copy)', [['view', 'duplicate', BUGS]]]);
  assert.deepEqual((await act('copy', { name: '给大家看', visibility: 'workspace' })).sent, [['view', 'duplicate', BUGS, '--name=给大家看', '--visibility=workspace']]);
  const renamed = await act('rename', { name: '还没修' });
  assert.deepEqual([renamed.record.name, renamed.sent], ['还没修', [['view', 'update', BUGS, '--name=还没修']]]);
  assert.deepEqual(await act('delete'), { ok: true, id: BUGS, sent: [['view', 'delete', BUGS]] });
  for (const [name, p] of [['rename', { id: BUGS }], ['rename', { id: BUGS, values: { name: '' } }], ['rename', { id: BUGS, values: { name: 'x'.repeat(81) } }], ['copy', { id: BUGS, values: { visibility: 'public' } }], ['delete', { id: '没修的问题' }],
    ['rename', { id: BUGS, values: { name: 'x', '--status': ['todo'] } }], ['copy', { id: BUGS, values: { '--clear-filters': true } }]]) assert.deepEqual(await f.act('views', name, p), fail('INVALID_PARAMS'), name + JSON.stringify(p).slice(0, 80));
  assert.equal(f.took().online.length, 0);
  const end = async (name, path, answer) => { f.answers[path] = answer; const { sent: ran, ...out } = await act(name, name === 'rename' ? { name: '还没修' } : undefined); assert.equal(ran.length, 1); return out; };
  assert.deepEqual(await end('rename', 'view update', said(1, 'update view "没修的问题": it changed since it was read (revision 3), so nothing was saved; re-run to apply your change to the latest version')),
    fail('REFUSED', 'it changed since it was read (revision 3), so nothing was saved'));
  assert.equal((await end('delete', 'view delete', said(1, 'delete view "没修的问题": only the owner can change a private view, and only the owner or a workspace owner/admin a shared one'))).error, 'REFUSED');
  assert.deepEqual(await end('copy', 'view duplicate', said(1, 'view "没修的问题" is stored as definition_version 2, but this CLI writes version 1; update it')), fail('REFUSED', 'is stored as definition_version 2, but this CLI writes version 1'));
  assert.deepEqual(await end('rename', 'view update', said(1, '--name: view name must be between 1 and 80 characters')), fail('REFUSED', '--name: view name must be between 1 and 80 characters'));
  assert.deepEqual([await end('delete', 'view delete', said(4, 'The requested resource was not found.')), await end('delete', 'view delete', said(2, 'Request timed out'))], [fail('GONE'), fail('EDIT_UNCERTAIN')]);
});
