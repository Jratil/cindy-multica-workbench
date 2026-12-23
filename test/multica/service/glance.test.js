// What another plugin's page can show of the board without its window (service.js glance): from the logic page's memory alone, and gone with the connection it was of.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MulticaService } from '../../../src/multica/service/service.js';
import { MULTICA_FREE, MULTICA_OPS } from '../../../src/multica/shared/channel.js';

const MIN = 60000;
const id = (n) => '0a0a0a0a-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (n, status, extra = {}) => ({ id: id(n), key: 'LAB-' + n, title: 'Issue ' + n, status, priority: 'low', project: 'Home', mine: true, updated: '2026-01-02T10:00:00Z', ...extra });
const connection = (c, name) => ({ id: c.repeat(32), name, user: 'Sam', workspace: name, web: 'https://board.example', api: 'https://api.example', profile: null,
  directory: '/sample/bin', fingerprint: 'b'.repeat(64), actorId: id(900), workspaceId: id(901), capabilities: { list: true, get: true, browse: true } });
const link = (c, n, taskId, extra = {}) => ({ id: String(n).padStart(32, '0'), alias: 'Desk ' + n, taskId, issueId: id(n), key: 'LAB-' + n, connectionId: c.repeat(32), ...extra });

function board(bindings = []) {
  const v = { now: 1e6, commands: [], items: [], next: null };
  let file = JSON.stringify({ version: 1, enabled: true, active: 'a'.repeat(32), connections: [connection('a', 'Lab'), connection('c', 'Bay')], bindings, protectedIds: [] });
  const host = {
    fs: async (a) => {
      if (a.op === 'write') { file = a.content; return { ok: true }; }
      return { ok: true, content: file };
    },
    node: { request: async ({ method, params }) => {
      v.commands.push(method.split('/')[1]);
      if (v.wait) await v.wait;
      const issue = method === 'multica/detail' && (v.changed || v.items.find((x) => x.id === params.issueId));
      return { ok: true, result: issue ? { ok: true, issue } : { ok: true, items: v.items, hasMore: Boolean(v.next), nextOffset: v.next || (params.offset || 0) + v.items.length } };
    } },
    confirm: async () => ({ ok: true, confirmed: true }),
  };
  v.service = new MulticaService({ host, now: () => v.now, invalidate() {}, protect() {} });
  v.run = (op, p = {}, viewId = 'window') => v.service.run(op, p, { viewId, live: () => true, page: true });
  v.list = (items, p = {}) => { v.items = items; return v.run('list', { connectionId: 'a'.repeat(32), offset: 0, ...p }); };
  v.keys = async () => (await v.run('glance')).rows.map((x) => x.key);
  return v;
}

test('it says whether the program can make an issue', async () => {
  const v = board();
  assert.equal('create' in await v.run('glance'), false);
  v.service.data.connections[0].capabilities.create = true;
  assert.equal((await v.run('glance')).create, true);
});

test('one of the operations of the channel that take no turn, for a page alone and with the board on', async () => {
  assert.ok(MULTICA_OPS.includes('glance') && MULTICA_FREE.includes('glance'));
  const v = board();
  assert.deepEqual(await v.run('glance'), { ok: true, at: 0, total: 0, waiting: 0, rows: [] });
  const chat = await v.service.run('glance', {}, { viewId: 'chat', live: () => true });
  assert.deepEqual([chat.ok, chat.error], [false, 'UNSUPPORTED'], 'no chat tool may ask');
  assert.equal((await v.run('glance', { connectionId: 'a'.repeat(32) })).ok, false, 'it takes nothing');
  await v.run('toggle', { enabled: false });
  assert.equal((await v.run('glance')).error, 'DISABLED');
  assert.deepEqual(v.commands, []);
});

test('after the owner\'s issues were listed: how many, how many wait, and those that wait before those being worked on, with their tasks', async () => {
  const v = board([link('a', 5, 'desk-5'), link('a', 6, 'desk-6', { kind: 'task', worktreeBranch: 'topic', worktreeMode: 'reuse', project: 'Home' }), link('a', 4, 'desk-4', { kind: 'task', project: 'Home', projectPath: '/sample/home', pending: true, preparing: false, requestKey: '2'.repeat(32), placement: { project: 'unsupported', cwd: 'unsupported' } }), link('c', 1, 'desk-1')]);
  await v.list([row(1, 'todo'), row(2, 'in_progress'), row(3, 'blocked'), row(4, 'in_review', { body: 'Long text' }), row(5, 'in_progress'), row(6, 'todo'), row(7, 'done')]);
  const seen = await v.run('glance');
  assert.deepEqual([seen.at, seen.total, seen.waiting], [v.now, 7, 2]);
  assert.deepEqual(seen.rows.map((x) => [x.key, x.linked]), [['LAB-4', ''], ['LAB-3', ''], ['LAB-5', 'task:desk-5'], ['LAB-2', ''], ['LAB-6', 'task:desk-6']],
    'one with a desk first among its like; a link that is not settled, or of another connection, is none');
  assert.deepEqual(Object.keys(seen.rows[0]).sort(), ['id', 'key', 'linked', 'status', 'title'], 'a few words, no text of an issue');
  assert.deepEqual(v.commands, ['list'], 'and nothing was asked for it');
});

test('it follows what is read later: another page, a new first page, an issue opened; the whole workspace\'s list is another matter', async () => {
  const v = board();
  v.next = 2;
  await v.list([row(1, 'in_review'), row(2, 'todo')]);
  v.next = null;
  await v.list([row(3, 'blocked')], { offset: 2 });
  assert.deepEqual([(await v.run('glance')).total, await v.keys()], [3, ['LAB-1', 'LAB-3']]);
  await v.list([row(8, 'blocked', { mine: false }), row(9, 'in_review')], { scope: 'workspace' });
  assert.deepEqual(await v.keys(), ['LAB-1', 'LAB-3']);
  // One read again in full, done meanwhile; then given to somebody else.
  await v.list([row(1, 'in_review'), row(3, 'blocked')]);
  v.changed = row(1, 'done', { updated: '2026-01-03T10:00:00Z' });
  await v.run('detail', { connectionId: 'a'.repeat(32), issueId: id(1) });
  assert.deepEqual([(await v.run('glance')).total, await v.keys()], [2, ['LAB-3']]);
  v.changed = row(3, 'blocked', { mine: false, updated: '2026-01-03T10:00:00Z' });
  await v.run('detail', { connectionId: 'a'.repeat(32), issueId: id(3) });
  assert.deepEqual([(await v.run('glance')).total, await v.keys()], [1, []]);
  await v.list([row(5, 'in_progress')]);
  assert.deepEqual(await v.keys(), ['LAB-5'], 'a new first page takes the place of all');
});

test('it outlives the list itself and says how old it is; asked meanwhile, a read under way goes on', async () => {
  const v = board();
  await v.list([row(1, 'in_review')]);
  const { at } = await v.run('glance');
  v.now += 3 * 60 * MIN;
  assert.deepEqual([(await v.run('glance')).at, await v.keys()], [at, ['LAB-1']]);
  let go;
  v.wait = new Promise((resolve) => { go = resolve; });
  const reading = v.list([row(2, 'blocked')]);
  assert.deepEqual(await v.keys(), ['LAB-1'], 'answered at once');
  go();
  assert.equal((await reading).ok, true, 'for the same page');
  assert.deepEqual(await v.keys(), ['LAB-2']);
  assert.deepEqual(v.commands, ['list', 'list']);
});

test('gone with its connection: another one picked, or the board switched off and on', async () => {
  const v = board();
  await v.list([row(1, 'in_review')]);
  await v.run('select', { id: 'c'.repeat(32) });
  assert.deepEqual(await v.run('glance'), { ok: true, at: 0, total: 0, waiting: 0, rows: [] });
  await v.run('select', { id: 'a'.repeat(32) });
  assert.equal((await v.run('glance')).at, 0);
  await v.list([row(1, 'in_review')]);
  await v.run('toggle', { enabled: false });
  await v.run('toggle', { enabled: true });
  assert.equal((await v.run('glance')).at, 0);
});

test('no more than it needs is kept or told: 500 issues, 60 rows', async () => {
  const v = board();
  for (let page = 0; page < 7; page++) {
    v.next = page * 100 + 100;
    await v.list(Array.from({ length: 100 }, (_, i) => row(page * 100 + i + 1, 'in_progress')), { offset: page * 100 });
  }
  const seen = await v.run('glance');
  assert.deepEqual([seen.total, seen.waiting, seen.rows.length], ['500+', 0, 60]);
  v.next = null;
  await v.list([row(701, 'in_progress')], { offset: 700 });
  assert.equal((await v.run('glance')).total, 701, 'how many there are is known at the end of the list, though not all are kept');
});
