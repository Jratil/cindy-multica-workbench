// Lists the program picks by state, priority and project, pages of several sizes, and a search that looks at finished issues as
// well: each by the options its help shows, with the plain list and search where it lacks one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTOR, OTHER, OUT, WORKSPACE, id, said, scope, stand } from './fixtures/area-cli.js';

const LIST = ['assignee-id string   Whose', 'limit int   How many, 1 to 100', 'offset int   How many to skip', OUT];
const FILTERS = ['status string   Filter by status', 'priority string   Filter by priority', 'project string   Filter by project ID'];
const COMMANDS = {
  'issue list': ['', 'List issues', ...FILTERS, ...LIST],
  'issue search': ['<query>', 'Search issues', 'include-closed   Include done and cancelled issues', 'limit int   How many', OUT],
  'issue get': ['<id>', 'Get issue details', OUT],
};
const PROJECT = id(70);
const row = (n, more = {}) => ({ id: id(100 + n), workspace_id: WORKSPACE, identifier: 'LAB-' + n, number: n, title: '任务 ' + n, status: 'todo', priority: 'high',
  project_id: PROJECT, assignee_id: ACTOR, assignee_type: 'member', updated_at: '2026-03-01T00:00:00Z', ...more });
const rows = (count, from = 1, more = {}) => Array.from({ length: count }, (_, i) => row(from + i, more));
const page = (issues, more = {}) => ({ issues, total: issues.length, limit: 20, offset: 0, has_more: false, ...more });
const board = (answers, commands = {}) => stand({ commands: { ...COMMANDS, ...commands }, answers });
const list = (f, more = {}) => f.run('list', { ...scope, offset: 0, ...more });
const search = (f, query, more = {}) => f.run('search', { ...scope, query, ...more });
const keys = answer => answer.items.map(x => x.key);
const refused = code => ({ ok: false, error: code });

test('a list by state, priority and project asks the program for just those, whoever has them', async () => {
  const f = board({ 'issue list': page([row(1, { status: 'in_review' }), row(2, { status: 'blocked' })]) });
  const all = await list(f, { status: ['in_review', 'blocked'], priority: 'high', project: PROJECT.toUpperCase(), scope: 'workspace' });
  assert.deepEqual(keys(all), ['LAB-1', 'LAB-2']);
  assert.deepEqual(all.filters, ['status', 'priority', 'project'], 'and says what it can be asked for');
  assert.deepEqual(f.took().online, [['issue', 'list', '--status', 'in_review,blocked', '--priority', 'high', '--project', PROJECT, '--limit', '20', '--offset', '0', '--output', 'json']]);
  await list(f, { status: ['in_review', 'blocked'] });
  assert.deepEqual(f.took().online[0].slice(0, 6), ['issue', 'list', '--assignee-id', ACTOR, '--status', 'in_review,blocked']);
  await list(f);
  assert.ok(!f.took().online[0].some(x => ['--status', '--priority', '--project'].includes(x)));
});

test('an option this program lacks, or has in another form, is not asked for and not offered', async () => {
  const plain = board({ 'issue list': page([row(1)]) }, { 'issue list': ['', 'List issues', ...LIST] });
  const all = await list(plain);
  assert.deepEqual([all.ok, 'filters' in all], [true, false], 'the plain list as ever');
  plain.took();
  for (const more of [{ status: ['todo'] }, { status: 'open' }, { priority: 'high' }, { project: PROJECT }]) assert.deepEqual(await list(plain, more), refused('CLI_UNSUPPORTED'));
  assert.deepEqual(plain.took().online, []);
  const some = board({ 'issue list': page([row(1)]) }, { 'issue list': ['', 'List issues', 'status string   Filter by status', 'priority   Urgent ones only', ...LIST] });
  assert.deepEqual((await list(some)).filters, ['status']);
  assert.deepEqual(await list(some, { priority: 'high' }), refused('CLI_UNSUPPORTED'));
});

test('a program that has the option and does not go by it is not believed', async () => {
  const f = board({ 'issue list': page([row(1), row(2, { status: 'done' })]) });
  assert.deepEqual(await list(f, { status: ['todo'] }), refused('CLI_UNSUPPORTED'));
  assert.deepEqual(await list(f, { priority: 'low' }), refused('CLI_UNSUPPORTED'));
  assert.deepEqual(await list(f, { project: OTHER }), refused('CLI_UNSUPPORTED'));
  assert.deepEqual(keys(await list(f)), ['LAB-1', 'LAB-2']);
});

test('unfinished means the states every board has, or those the board has itself where its program lists them', async () => {
  const asked = f => f.took().online.map(args => args[0] === 'issue' ? args[args.indexOf('--status') + 1] : args.slice(0, 2).join(' '));
  const f = board({ 'issue list': page([row(1)]) });
  assert.equal((await list(f, { status: 'open' })).ok, true);
  assert.deepEqual(asked(f), ['backlog,todo,in_progress,in_review,blocked']);
  const states = [['todo', 'unstarted'], ['qa', 'started'], ['done', 'done'], ['released', 'done'], ['dropped', 'closed']].map(([key, category], n) => ({ id: id(200 + n), key, name: key, category }));
  const own = board({ 'issue list': page([row(1, { status: 'qa' })]), 'issue-status list': states }, { 'issue-status list': ['', 'List issue statuses', OUT] });
  // With a sign-in file that stays the same, reads share the check of the account for a minute.
  own.answers['auth status'] = ({ session }) => { session.profileStamp = 'one'; return said(0, '', 'Server: https://api.example.test\nUser: 阿杏\nToken: sample'); };
  assert.equal((await list(own)).ok, true);
  assert.ok(!own.took().help.some(path => path.startsWith('issue-status')), 'nothing is learned of them before');
  assert.deepEqual(keys(await list(own, { status: 'open' })), ['LAB-1']);
  assert.deepEqual(asked(own), ['issue-status list', 'todo,qa']);
  await list(own, { status: 'open' });
  assert.deepEqual(asked(own), ['todo,qa'], 'the states are read once for the reads that share a check');
  own.answers['issue-status list'] = said(1, 'server error');
  own.clock = () => 100000;
  own.answers['issue list'] = page([row(1)]);
  assert.equal((await list(own, { status: 'open' })).ok, true, 'without them the usual ones do');
  assert.deepEqual(asked(own), ['issue-status list', 'backlog,todo,in_progress,in_review,blocked']);
});

test('values that are no key never reach the program', async () => {
  const f = board({ 'issue list': page([]) });
  for (const more of [{ status: 'done' }, { status: [] }, { status: ['--all'] }, { status: ['a,b'] }, { status: [1] }, { priority: '-x' }, { priority: ['high'] }, { project: 'LAB' },
    { limit: 0 }, { limit: 101 }, { limit: '20' }, { closed: true }]) assert.deepEqual(await list(f, more), refused('INVALID_PARAMS'), JSON.stringify(more));
  assert.deepEqual(await search(f, 'x', { closed: false }), refused('INVALID_PARAMS'));
  assert.deepEqual(f.took().online, []);
});

test('a page is as long as it was asked for, and says how many there are when more exist than were read', async () => {
  const f = board({ 'issue list': page(rows(50, 21), { limit: 50, offset: 20, total: 140, has_more: true }) });
  const answer = await list(f, { offset: 20, limit: 50 });
  assert.deepEqual([answer.items.length, answer.hasMore, answer.nextOffset, answer.total], [50, true, 70, 140]);
  assert.deepEqual(f.took().online[0].slice(-6), ['--limit', '50', '--offset', '20', '--output', 'json']);
  assert.deepEqual(await list(f, { offset: 20 }), refused('SCHEMA_UNKNOWN'), 'more than was asked for is no answer');
  f.answers['issue list'] = page(rows(3));
  const whole = await list(f);
  assert.deepEqual([whole.hasMore, 'total' in whole], [false, false], 'a list that is all there needs no number');
});

test('a total that only counts the page is no total, and an empty page is the end whatever it says', async () => {
  const f = board({ 'issue list': page(rows(20), { total: 20, has_more: true }) });
  const full = await list(f);
  assert.deepEqual([full.ok, full.hasMore, full.nextOffset, 'total' in full], [true, true, 20, false], 'exactly one page: the CLI cannot tell and says that more may follow');
  f.answers['issue list'] = page([], { offset: 20, total: 20 });
  assert.deepEqual([(await list(f, { offset: 20 })).hasMore, (await list(f, { offset: 20 })).items], [false, []]);
  f.answers['issue list'] = page([], { offset: 20, total: 45 });
  assert.equal((await list(f, { offset: 20 })).hasMore, false);
  for (const odd of [page(rows(3), { total: 3, has_more: true }), page(rows(3), { total: 9 }), page(rows(3), { total: 2 })]) {
    f.answers['issue list'] = odd;
    assert.deepEqual(await list(f), refused('SCHEMA_UNKNOWN'));
  }
});

test('a search looks at finished issues as well when it is asked to and the program can, and says whether it did', async () => {
  const f = board({ 'issue search': { issues: [row(1), row(2, { status: 'done' })], total: 24 } });
  const found = await search(f, '台灯', { closed: true });
  assert.deepEqual([keys(found), found.closed, found.truncated, found.total], [['LAB-1', 'LAB-2'], true, true, 24]);
  assert.deepEqual(f.took().online, [['issue', 'search', '台灯', '--include-closed', '--limit', '20', '--output', 'json']]);
  const plain = await search(f, '台灯');
  assert.equal('closed' in plain, false);
  await search(f, '台灯', { closed: true, limit: 50 });
  assert.deepEqual(f.took().online.map(args => args.slice(3, -2)), [['--limit', '20'], ['--include-closed', '--limit', '50']]);
  const old = board({ 'issue search': [row(1)] }, { 'issue search': ['<query>', 'Search issues', 'limit int   How many', OUT] });
  assert.equal((await search(old, '台灯', { closed: true })).closed, false);
  assert.deepEqual(old.took().online, [['issue', 'search', '台灯', '--limit', '20', '--output', 'json']]);
});

test('words that look like a key find what names them; only the issue of the same number under other letters is another one', async () => {
  const f = board({ 'issue search': { issues: [
    row(4), row(5, { title: '接入 GPT-4' }), row(6, { matched_comment_snippet: '…等 gpt-4 的额度…' }), row(7, { description: '用 GPT-4 试过' }),
  ] }, 'issue get': said(4, 'The requested resource was not found.') });
  assert.deepEqual(keys(await search(f, 'GPT-4')), ['LAB-5', 'LAB-6', 'LAB-7']);
  f.answers['issue search'] = { issues: [row(4, { title: '迁移 GPT-4 的配置' })] };
  assert.deepEqual(keys(await search(f, 'GPT-4')), ['LAB-4'], 'which counts when it names the key itself');
  // The issue itself comes first, also where the program's search only knows the texts.
  f.answers['issue search'] = { issues: [row(9, { description: '等 LAB-3' })] };
  f.answers['issue get'] = row(3);
  f.took();
  assert.deepEqual(keys(await search(f, 'lab-3')), ['LAB-3', 'LAB-9']);
  assert.deepEqual(f.took().online.map(args => args.slice(0, 3)), [['issue', 'search', 'lab-3'], ['issue', 'get', 'lab-3']]);
  f.answers['issue search'] = { issues: [row(3), row(9, { description: '等 LAB-3' })] };
  assert.deepEqual(keys(await search(f, 'LAB-3')), ['LAB-3', 'LAB-9']);
  assert.equal(f.took().online.length, 1);
});
