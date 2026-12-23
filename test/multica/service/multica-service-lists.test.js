// Lists of issues between the page and the worker: by filters, in larger pages, a search as somebody types. They come
// beside the issue on show, an answer nobody waits for any more is not lost, and the handle's numbers claim no more than
// is known.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MulticaService } from '../../../src/multica/service/service.js';

const id = (n) => '0b0b0b0b-0000-4000-8000-' + String(n).padStart(12, '0');
const A = 'a'.repeat(32), C = 'c'.repeat(32), updated = '2026-01-02T10:00:00Z';
const row = (n, more = {}) => ({ id: id(n), key: 'LAB-' + n, title: 'Issue ' + n, status: 'todo', priority: 'low', project: 'Home', projectId: id(800), mine: true, updated, ...more });
const rows = (count, from = 1, more = {}) => Array.from({ length: count }, (_, i) => row(from + i, more));
const page = (items, more = {}) => ({ items, hasMore: false, nextOffset: items.length, ...more });
const connection = (key, name) => ({ id: key, name, user: 'Sam', workspace: name, web: 'https://board.example', api: 'https://api.example', profile: null, directory: '/sample/bin',
  fingerprint: 'b'.repeat(64), actorId: id(900), workspaceId: id(901), capabilities: { list: true, search: true, get: true, browse: true } });
const refused = (error) => ({ ok: false, error });

// `v.answers[op]`: what the worker says, or a function of what it was asked. `v.asked`: what that was, without the connection.
function board() {
  const v = { now: 1e6, asked: [], answers: { list: page(rows(3)), search: { items: [row(1)] }, detail: ({ issueId }) => ({ issue: row(Number(issueId.slice(-3))) }) } };
  let file = JSON.stringify({ version: 1, enabled: true, active: A, connections: [connection(A, 'Lab'), connection(C, 'Bay')], bindings: [], protectedIds: [] });
  const host = {
    fs: async (a) => (a.op === 'write' ? (file = a.content, { ok: true }) : { ok: true, content: file }),
    node: { request: async ({ method, params }) => {
      const op = method.split('/')[1], { directory, fingerprint, api, profile, actorId, workspaceId, ...own } = params;
      v.asked.push([op, own]);
      const answer = v.answers[op];
      return { ok: true, result: { ok: true, ...await (typeof answer === 'function' ? answer(params) : answer) } };
    } },
    confirm: async () => ({ ok: true, confirmed: true }),
  };
  v.service = new MulticaService({ host, now: () => v.now });
  v.run = (op, p = {}, source = {}) => v.service.run(op, { connectionId: A, ...p }, { viewId: 'window', live: () => true, page: true, ...source });
  v.took = () => v.asked.splice(0);
  // A request of a window that looks at something else once `leave` was called.
  v.leaving = (op, p) => {
    let here = true;
    return { answer: v.run(op, p, { live: () => here }), leave: () => { here = false; } };
  };
  // The next answer to `op` waits for `go`.
  v.hold = (op) => {
    const answer = v.answers[op];
    let go;
    const wait = new Promise((resolve) => { go = resolve; });
    v.answers[op] = async (p) => { await wait; return typeof answer === 'function' ? answer(p) : answer; };
    return () => { v.answers[op] = answer; go(); };
  };
  return v;
}
const next = () => new Promise((resolve) => setImmediate(resolve));

test('a list by filters goes to the worker as it was asked for, and says what the program can be asked for and how many there are', async () => {
  const v = board();
  v.answers.list = page(rows(20), { hasMore: true, nextOffset: 20, total: 140, filters: ['project', 'status', 'colour'] });
  const answer = await v.run('list', { offset: 0, scope: 'workspace', status: ['in_review', 'blocked'], priority: 'low', project: id(800).toUpperCase() });
  assert.deepEqual([answer.total, answer.filters, answer.hasMore], [140, ['status', 'project'], true]);
  assert.deepEqual(v.took(), [['list', { scope: 'workspace', offset: 0, status: ['in_review', 'blocked'], priority: 'low', project: id(800) }]]);
  await v.run('list', { offset: 0, status: 'open' });
  assert.deepEqual(v.took(), [['list', { offset: 0, status: 'open' }]]);
  for (const more of [{ status: 'done' }, { status: [] }, { status: ['a,b'] }, { status: ['--x'] }, { priority: '' }, { priority: ['low'] }, { project: 'Home' }, { limit: 50 }, { closed: true }]) {
    assert.deepEqual(await v.run('list', { offset: 0, ...more }), refused('INVALID_PARAMS'), JSON.stringify(more));
  }
  for (const odd of [{ total: 2 }, { total: '140' }]) {
    v.answers.list = page(rows(3), odd);
    assert.deepEqual(await v.run('list', { offset: 0 }), refused('SCHEMA_UNKNOWN'));
  }
});

test('a page reads on in larger steps, a chat tool gets the pages it always got', async () => {
  const v = board();
  const limits = async (op, p, source) => { await v.run(op, p, source); return v.took().map(([, asked]) => asked.limit); };
  assert.deepEqual(await limits('list', { offset: 0 }), [undefined], 'the first look stays as quick as it was');
  assert.deepEqual(await limits('list', { offset: 0, status: ['todo'] }), [undefined]);
  v.answers.list = page(rows(50), { nextOffset: 70 });
  assert.deepEqual(await limits('list', { offset: 20 }), [50]);
  assert.deepEqual(await limits('list', { offset: 0, status: ['todo'], more: true }), [50]);
  assert.deepEqual(await limits('search', { query: 'lamp' }), [undefined]);
  assert.deepEqual(await limits('search', { query: 'lamp', more: true }), [50]);
  assert.deepEqual(await limits('list', { offset: 20 }, { page: false, viewId: 'chat' }), [undefined]);
  assert.deepEqual(await v.run('list', { offset: 0, more: true }), refused('INVALID_PARAMS'));
});

test('a search says whether finished issues were looked at and how many were found', async () => {
  const v = board();
  v.answers.search = { items: rows(20), truncated: true, total: 46, closed: true };
  const found = await v.run('search', { query: ' lamp ', closed: true });
  assert.deepEqual([found.items.length, found.truncated, found.total, found.closed], [20, true, 46, true]);
  assert.deepEqual(v.took(), [['search', { query: 'lamp', closed: true }]]);
  v.answers.search = { items: [], closed: 'yes' };
  assert.deepEqual(await v.run('search', { query: 'lamp' }), { ok: true, items: [] });
});

test('more of a list, a list by a filter and a search come beside the issue on show; a list from its beginning takes its place', async () => {
  const v = board();
  const open = async () => { await v.run('list', { offset: 0 }); await v.run('detail', { issueId: id(2) }); return v.service.views.get('window'); };
  for (const [op, p] of [['list', { offset: 20 }], ['list', { offset: 0, status: ['todo'] }], ['search', { query: 'lamp' }]]) {
    const view = await open(), shown = view.issue;
    assert.equal(shown.id, id(2));
    v.answers[op] = { ...page([row(50)], { nextOffset: 21 }) };
    assert.equal((await v.run(op, p)).ok, true);
    assert.equal(view.issue === shown && view.onScreen === shown, true, op + ': a change still knows which issue it is about');
    assert.equal((await v.run('detail', { issueId: id(50) })).ok, true, 'and what was listed can be opened');
    v.answers = { ...board().answers };
  }
  const view = await open();
  await v.run('list', { offset: 0 });
  assert.deepEqual([view.issue, view.onScreen], [undefined, undefined]);
});

test('an answer that comes when its page has turned to something else is there for a minute, for when it comes back', async () => {
  const v = board();
  const asks = [['search', { query: 'lamp', closed: true }], ['list', { offset: 20 }], ['list', { offset: 0, status: 'open' }]];
  for (const [op, p] of asks) {
    v.answers.list = page([row(7)], { nextOffset: 21 });
    const go = v.hold(op), asked = v.leaving(op, p);
    await next();
    asked.leave();
    go();
    assert.deepEqual(await asked.answer, refused('STALE'), 'the window that left hears nothing of it');
    v.took();
    const again = await v.run(op, { ...p, preferCache: true });
    assert.deepEqual([again.ok, again.items.length, again.cachedAt, v.took()], [true, 1, v.now, []], op + ' starts nothing');
    assert.equal((await v.run('detail', { issueId: again.items[0].id })).ok, true);
    v.took();
    v.now += 60000;
    await v.run(op, { ...p, preferCache: true });
    assert.deepEqual(v.took().map(([name]) => name), [op], 'after a minute it is asked for anew');
  }
});

test('what is asked for next waits for the read that was left behind, and of several only the last one is asked', async () => {
  const v = board();
  const go = v.hold('search'), first = v.leaving('search', { query: 'la' });
  await next();
  first.leave();
  const second = v.leaving('search', { query: 'lam' });
  await next();
  second.leave();
  const third = v.run('search', { query: 'lamp' });
  await next();
  assert.deepEqual(v.took().map(([, p]) => p.query), ['la'], 'one program at a time');
  go();
  assert.deepEqual([(await first.answer).error, (await second.answer).error, (await third).ok], ['STALE', 'STALE', true]);
  assert.deepEqual(v.took().map(([, p]) => p.query), ['lamp'], 'the words in between are never asked for');
  // A read somebody still waits for is in nobody's way: the other one hears that the line is taken.
  const free = v.hold('search'), busy = v.run('search', { query: 'desk' });
  await next();
  assert.deepEqual(await v.run('search', { query: 'chair' }, { viewId: 'other' }), refused('BUSY'));
  free();
  assert.equal((await busy).ok, true);
});

test('nothing is kept of a read that ends after the board was switched off or another connection was chosen', async () => {
  const v = board();
  for (const [op, p] of [['toggle', { enabled: false }], ['select', { id: C }]]) {
    const go = v.hold('list'), asked = v.leaving('list', { offset: 20 });
    await next();
    asked.leave();
    const turned = v.service.run(op, p, { viewId: 'window', live: () => true, page: true });
    await next();
    go();
    assert.deepEqual([(await asked.answer).ok, (await turned).ok], [false, true]);
    assert.deepEqual([v.service.recent.size, v.service.mine === null || v.service.mine.connectionId !== v.service.data.active], [0, true], op);
    await v.service.run('toggle', { enabled: true }, { viewId: 'window', live: () => true, page: true });
  }
});

test('the handle says 「20+」 of a long list, or how many there are when the program does, and asks for those that wait for the owner by themselves', async () => {
  const v = board();
  const glance = async () => { const { total, waiting, rows } = await v.service.run('glance', {}, { viewId: 'window', live: () => true, page: true }); return [total, waiting, rows.map((x) => x.key)]; };
  v.answers.list = page([row(1, { status: 'in_review' }), ...rows(19, 2)], { hasMore: true, nextOffset: 20, filters: ['status'] });
  await v.run('list', { offset: 0 });
  assert.deepEqual(await glance(), ['20+', '1+', ['LAB-1']]);
  v.answers.list = page([row(1, { status: 'in_review' }), row(60, { status: 'blocked' })]);
  await v.run('list', { offset: 0, status: ['in_review', 'blocked'], more: true });
  assert.deepEqual(await glance(), ['21+', 2, ['LAB-1', 'LAB-60']], 'one from beyond the first page is there, and there are no others');
  v.answers.list = page([row(1, { status: 'in_review' }), ...rows(19, 2)], { hasMore: true, nextOffset: 20, total: 57 });
  await v.run('list', { offset: 0 });
  assert.deepEqual((await glance()).slice(0, 2), [57, '1+'], 'a list read anew has to look for them again');
  v.answers.list = page(rows(50, 200, { status: 'blocked' }), { hasMore: true, nextOffset: 50 });
  await v.run('list', { offset: 0, status: ['in_review', 'blocked'], more: true });
  assert.deepEqual((await glance()).slice(0, 2), [70, '51+']);
  // Lists by something else say nothing of all of them, and the whole workspace is another matter.
  v.answers.list = page([row(1)]);
  await v.run('list', { offset: 0 });
  v.answers.list = page([row(2)], { hasMore: true, nextOffset: 1 });
  await v.run('list', { offset: 0, status: ['todo'] });
  await v.run('list', { offset: 0, scope: 'workspace' });
  assert.deepEqual((await glance()).slice(0, 2), [2, 0]);
});
