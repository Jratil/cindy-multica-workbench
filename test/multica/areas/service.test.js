// The areas on the logic page, against a worker and a host in memory: who may ask, which records may be named, what is
// kept and for how long, and what a change leaves behind. The last test puts the real worker behind it. Every name, ID
// and host is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MulticaService } from '../../../src/multica/service/service.js';
import { stand, ACTOR, OTHER, WORKSPACE, FINGERPRINT, id } from '../worker/fixtures/area-cli.js';
import { AGENTS, SQUADS, INBOX, DOCS, VIEWS, QUICK_ACTIONS } from '../worker/fixtures/area-help.js';
import { act, field } from './fixtures/board.js';

const [HELPER, KEEPER, STUDIO, SKILL, TOOL, SQUAD, ISSUE, PROJECT, FAR] = [10, 11, 20, 40, 50, 60, 30, 80, 90].map(id);
const fail = (error, more = {}) => ({ ok: false, error, ...more });
const INFO = {
  agents: { area: 'agents', reads: ['list', 'open', 'tasks', 'tools'], more: [{ path: 'agent pause', summary: 'Pause an agent', kind: 'change' }], acts: {
    create: act([field('name', 'line', { required: true, max: 120 }), field('machine', 'id', { required: true })]),
    update: act([field('name', 'line'), field('machine', 'id'), field('instructions', 'text', { clear: true }), field('access', 'choice', { values: ['private', 'members'] }), field('people', 'people', { of: ['member'] })],
      { some: true, extra: [{ flag: '--custom-args', type: 'string', desc: 'Arguments', required: true }] }),
    archive: act([], { danger: true }), skillsSet: act([field('skills', 'ids', { clear: true })]), toolOff: act() } },
  labels: { area: 'labels', reads: ['list'], acts: { update: act([field('name', 'line')]) }, more: [] },
  tools: { area: 'tools', reads: ['list'], acts: { remove: act() }, more: [] },
};
const person = (kind, n, name) => ({ kind, id: n, name });
const row = (n, more = {}) => ({ id: n, name: '小岛助手', note: '', state: 'idle', machine: { id: STUDIO, name: '工作室 Mac', online: true }, limit: 3, owner: person('member', ACTOR, '阿杏'), ...more });
const open = (n, more = {}) => ({ ...row(n), instructions: '先看任务。', skills: [{ id: SKILL, name: '前端规范', on: true }], ...more });
const connection = (n, more = {}) => ({ id: n.repeat(32), name: 'Board ' + n, web: 'https://board.example.test', api: 'https://api.example.test', profile: null, user: '阿杏 · 00000001', workspace: '小岛工作室',
  directory: '/trusted/sample cli', fingerprint: FINGERPRINT, actorId: ACTOR, workspaceId: WORKSPACE, capabilities: { list: true, get: true, search: true, comments: true, directory: true }, ...more });

function setup({ node } = {}) {
  const v = { now: 1000, asked: [], held: null, connection: connection('a') };
  v.file = JSON.stringify({ version: 1, enabled: true, active: v.connection.id, connections: [v.connection, connection('b', { workspaceId: FAR, fingerprint: 'd'.repeat(64) })], bindings: [], protectedIds: [] });
  v.replies = {
    areaInfo: p => INFO[p.area] || fail('INVALID_PARAMS'),
    areaRead: p => ({
      list: { rows: [row(HELPER), row(KEEPER, { name: '评审员' })], total: 2 },
      open: { record: open(p.id) },
      tasks: { rows: [{ id: id(70), state: 'done', issue: { id: ISSUE, key: 'LAB-229', title: '订单列表分页加载闪烁' } }], total: 1, cut: true },
      tools: { rows: [{ id: TOOL, name: '设计稿', on: true }], total: 1 },
    })[p.read],
    areaAct: p => ({ id: p.id, read: 'open', asked: { id: p.id }, record: open(p.id, { name: '新名字' }) }),
    list: { items: [{ id: ISSUE, key: 'LAB-229', title: '订单列表分页加载闪烁', status: 'todo', priority: 'high', project: '应用体验', mine: true, updated: '2026-03-01T00:00:00Z' }], hasMore: false, nextOffset: 1 },
    detail: p => ({ issue: { id: p.issueId, key: 'LAB-229', title: '订单列表分页加载闪烁', status: 'todo', priority: 'high', project: '', mine: true, updated: '2026-03-01T00:00:00Z' }, comments: [] }),
    directory: { members: [{ id: ACTOR, name: '阿杏', me: true }, { id: OTHER, name: '夏天' }], agents: [{ id: HELPER, name: '小岛助手' }], squads: [], labels: [], projects: [{ id: PROJECT, name: '应用体验' }], properties: [], partial: false },
  };
  const host = {
    fs: async ({ op, content }) => {
      if (op === 'read') return { ok: true, content: v.file };
      v.file = content;
      return { ok: true };
    },
    confirm: async () => ({ ok: true, confirmed: true }),
    node: { request: async ({ method, params }) => {
      const op = method.split('/')[1];
      v.asked.push({ op, params });
      if (node) return { ok: true, result: await node(op, params) };
      const reply = typeof v.replies[op] === 'function' ? v.replies[op](params) : v.replies[op];
      await v.held;
      return { ok: true, result: reply?.ok === false ? reply : { ok: true, ...reply } };
    } },
  };
  v.service = new MulticaService({ host, now: () => v.now });
  v.areas = v.service.areas;
  // One window by name; `live` tells whether its request still counts.
  v.from = (viewId, { live = () => true, active = 'a' } = {}) => (op, p = {}) => v.service.run(op, { connectionId: active.repeat(32), ...p }, { viewId, live, page: true });
  v.page = v.from('page');
  v.info = area => v.page('areaInfo', { area });
  v.read = (area, read, p) => v.page('areaRead', { area, read, ...p });
  v.act = (area, name, p) => v.page('areaAct', { area, act: name, ...p });
  // The requests that reached the worker since the last look.
  v.ran = () => v.asked.splice(0).map(x => [x.op.replace('area', '').toLowerCase(), x.params.read || x.params.act || x.params.area].filter(Boolean).join(' '));
  return v;
}

// ---- Who asks, and for what ----

test('only the page may ask for an area, never a chat tool', async () => {
  const v = setup();
  for (const [op, p] of [['areaInfo', { area: 'agents' }], ['areaRead', { area: 'agents', read: 'list' }], ['areaAct', { area: 'agents', act: 'archive', id: HELPER }]]) {
    for (const page of [undefined, false, 'true']) {
      assert.deepEqual(await v.service.run(op, { connectionId: v.connection.id, ...p }, { viewId: 'page', live: () => true, page }), fail('UNSUPPORTED'));
    }
  }
  assert.equal(v.asked.length, 0);
});

test('a request holds the names of its operation and nothing else, for the connection in use', async () => {
  const v = setup();
  await v.read('agents', 'list');
  v.ran();
  for (const [op, p, code] of [['areaRead', { read: 'list' }], ['areaAct', { act: 'archive', id: HELPER }], ['areaInfo', { area: '' }], ['areaInfo', { area: null }], ['areaInfo', { area: 'agents', read: 'list' }], ['areaInfo', { area: 'Agents' }], ['areaInfo', { area: ['agents'] }], ['areaInfo', { area: 'agents list' }],
    ['areaRead', { area: 'agents' }], ['areaRead', { area: 'agents', read: 'list', args: [] }], ['areaRead', { area: 'agents', read: 'list --all' }], ['areaRead', { area: 'agents', read: 'list', fresh: 1 }],
    ['areaRead', { area: 'agents', read: 'list', query: '' }], ['areaRead', { area: 'agents', read: 'list', query: '--all' }], ['areaRead', { area: 'agents', read: 'list', query: 'a\nb' }],
    ['areaRead', { area: 'agents', read: 'list', query: 'x'.repeat(201) }], ['areaRead', { area: 'agents', read: 'usage', days: 0 }], ['areaRead', { area: 'agents', read: 'usage', days: 400 }],
    ['areaRead', { area: 'agents', read: 'usage', days: '7' }], ['areaRead', { area: 'agents', read: 'open', id: 7 }], ['areaRead', { area: 'agents', read: 'open', id: '' }],
    ['areaAct', { area: 'agents', act: 'archive', id: HELPER, flags: {} }], ['areaAct', { area: 'agents', act: 'archive now', id: HELPER }], ['areaAct', { area: 'agents', act: 'update', id: HELPER, values: 'x' }],
    ['areaAct', { area: 'agents', act: 'update', id: HELPER, values: [] }], ['areaRead', { connectionId: 'b'.repeat(32), area: 'agents', read: 'list' }, 'STALE'], ['areaInfo', { connectionId: 'c'.repeat(32), area: 'agents' }, 'STALE']]) {
    assert.deepEqual(await v.page(op, p), fail(code || 'INVALID_PARAMS'), op + JSON.stringify(p).slice(0, 90));
  }
  assert.equal(v.asked.length, 0);
});

test('what a program offers is asked for once and handed out as a copy; an offer that is not whole is asked for again', async () => {
  const v = setup(), first = await v.info('agents');
  assert.deepEqual([first.ok, first.area, first.reads, Object.keys(first.acts), first.more], [true, 'agents', INFO.agents.reads, Object.keys(INFO.agents.acts), [{ path: 'agent pause', summary: 'Pause an agent' }]]);
  const { fields, extra } = INFO.agents.acts.update;
  assert.deepEqual([first.acts.update, first.acts.archive], [{ fields, extra }, { fields: [], extra: [], danger: true }], 'what only the worker looks at stays there');
  first.acts.update.fields.length = 0;
  v.now += 10 * 60 * 1000;
  assert.deepEqual([(await v.info('agents')).acts.update.fields.length, v.ran()], [5, ['info agents']]);
  assert.deepEqual(v.asked, []);
  v.replies.areaInfo = () => ({ ...INFO.labels, partial: true });
  assert.equal((await v.info('labels')).partial, true);
  v.replies.areaInfo = () => INFO.labels;
  assert.equal((await v.info('labels')).partial, undefined);
  await v.info('labels');
  assert.deepEqual(v.ran(), ['info labels', 'info labels']);
  // Only a location and a program are named: no account is needed to read help.
  await v.info('tools');
  assert.deepEqual(v.asked[0].params, { directory: '/trusted/sample cli', fingerprint: FINGERPRINT, area: 'tools' });
});

test('which areas a program may have is asked for once', async () => {
  const v = setup(), list = () => v.page('areaInfo');
  v.replies.areaInfo = p => p.area ? INFO[p.area] : { areas: ['agents', 'labels'], more: 'x' };
  assert.deepEqual(await list(), { ok: true, areas: ['agents', 'labels'] });
  (await list()).areas.length = 0;
  assert.deepEqual([(await list()).areas.length, v.asked.length, v.asked[0].params], [2, 1, { directory: '/trusted/sample cli', fingerprint: FINGERPRINT }]);
  assert.equal((await v.info('agents')).area, 'agents');
  for (const areas of [undefined, 'agents', ['agents', 7], ['--x'], Array(41).fill('agents')]) {
    const w = setup();
    w.replies.areaInfo = () => ({ areas });
    assert.deepEqual(await w.page('areaInfo'), fail('SCHEMA_UNKNOWN'));
  }
  // The state answer has them from then on, for this program alone.
  const state = ({ service }) => service.run('state', {}, { viewId: 'page', live: () => true, page: true });
  assert.deepEqual((await state(v)).areas, ['agents', 'labels']);
  assert.deepEqual([(await state(setup())).ok, 'areas' in await state(setup())], [true, false], 'not before it was asked');
});

// ---- Records a view was shown ----

test('a record is only named by the view that was shown it', async () => {
  const v = setup(), other = v.from('second');
  assert.deepEqual(await v.read('agents', 'open', { id: HELPER }), fail('STALE'), 'nothing was shown yet');
  await v.read('agents', 'list');
  assert.equal((await v.read('agents', 'open', { id: HELPER.toUpperCase() })).record.id, HELPER);
  assert.deepEqual(v.asked.at(-1).params, { directory: '/trusted/sample cli', fingerprint: FINGERPRINT, api: 'https://api.example.test', profile: null, actorId: ACTOR, workspaceId: WORKSPACE,
    area: 'agents', read: 'open', id: HELPER });
  v.ran();
  for (const [op, p] of [['areaRead', { read: 'open', id: HELPER }], ['areaAct', { act: 'archive', id: HELPER }], ['areaAct', { act: 'update', id: HELPER, values: { name: 'x' } }]]) {
    assert.deepEqual(await other(op, { area: 'agents', ...p }), fail('STALE'), 'another window');
  }
  assert.deepEqual(await v.read('agents', 'open', { id: FAR }), fail('STALE'));
  assert.deepEqual(await v.read('agents', 'tools', { id: HELPER, sub: FAR }), fail('STALE'));
  assert.deepEqual(v.ran(), []);
  // The same answer out of memory shows its records to the window that asked.
  assert.equal((await other('areaRead', { area: 'agents', read: 'list' })).cached, true);
  assert.equal((await other('areaRead', { area: 'agents', read: 'open', id: KEEPER })).ok, true);
});

test('IDs among the values were shown as well, people may also come from the directory of the pickers', async () => {
  const v = setup();
  await v.read('agents', 'list');
  await v.info('agents');
  v.ran();
  const update = values => v.act('agents', 'update', { id: HELPER, values });
  assert.deepEqual(await update({ machine: FAR }), fail('STALE'));
  assert.deepEqual(await v.act('agents', 'skillsSet', { id: HELPER, values: { skills: [SKILL] } }), fail('STALE'), 'its skills are on the open record');
  assert.equal((await update({ machine: PROJECT.toUpperCase() })).ok, true, 'what a picker lists counts as shown');
  assert.equal((await update({ machine: STUDIO })).ok, true, 'the machine of a row');
  await v.read('agents', 'open', { id: HELPER });
  assert.equal((await v.act('agents', 'skillsSet', { id: HELPER, values: { skills: [SKILL] } })).ok, true);
  assert.deepEqual(await v.act('agents', 'skillsSet', { id: HELPER, values: { skills: [SKILL, FAR] } }), fail('STALE'));
  assert.equal((await v.act('agents', 'skillsSet', { id: HELPER, values: { skills: [] } })).ok, true);
  v.ran();
  // The owner of a row was shown: no list is read for it. Somebody else is looked up once.
  assert.equal((await update({ access: 'members', people: [person('member', ACTOR)].map(({ kind, id }) => ({ kind, id })) })).ok, true);
  assert.deepEqual(v.ran(), ['act update']);
  assert.equal((await update({ access: 'members', people: [{ kind: 'member', id: OTHER }] })).ok, true);
  assert.deepEqual(v.ran(), ['directory', 'act update']);
  assert.deepEqual(await update({ access: 'members', people: [{ kind: 'member', id: FAR }] }), fail('STALE'));
  assert.deepEqual(await update({ access: 'members', people: [{ kind: 'agent', id: OTHER }] }), fail('STALE'), 'no agent of that ID');
  v.ran();
  for (const values of [{ people: 'x' }, { people: [OTHER] }, { people: [{ kind: 'team', id: OTHER }] }, { people: [{ kind: 'member', id: 'x' }] }, { machine: 7 }, { machine: { id: STUDIO } }, { machine: 'a\nb' }]) {
    assert.deepEqual(await update(values), fail('INVALID_PARAMS'), JSON.stringify(values));
  }
  assert.deepEqual(v.ran(), [], 'not even a list is read');
});

test('records without a UUID are named as they are, and an issue is named by its row in the list', async () => {
  const v = setup(), url = 'https://git.example.test/lab/web';
  v.replies.areaRead = p => p.read === 'list' ? { rows: [{ id: url, url, note: '' }], total: 1 } : { rows: [], total: 0 };
  await v.read('repos', 'list');
  assert.equal((await v.read('repos', 'open', { id: url })).ok, true);
  assert.deepEqual(await v.read('repos', 'open', { id: url + '/' }), fail('STALE'));
  assert.deepEqual(await v.read('wakeups', 'list', { id: ISSUE }), fail('STALE'));
  await v.page('list', { offset: 0 });
  assert.equal((await v.read('wakeups', 'list', { id: ISSUE })).ok, true);
});

test('an issue named in an area can be opened from there', async () => {
  const v = setup();
  assert.deepEqual(await v.page('detail', { issueId: ISSUE }), fail('STALE'));
  await v.read('agents', 'list');
  const tasks = await v.read('agents', 'tasks', { id: HELPER });
  assert.deepEqual([tasks.cut, tasks.total, tasks.rows[0].issue.key], [true, 1, 'LAB-229']);
  assert.equal((await v.page('detail', { issueId: ISSUE })).ok, true);
});

test('a view remembers the records it was shown up to a bound, the latest ones', async () => {
  const v = setup();
  let page = 0;
  v.replies.areaRead = () => ({ rows: Array.from({ length: 500 }, (_, i) => ({ id: id(page * 500 + i + 1) })), total: 500 });
  for (; page < 18; page++) await v.read('agents', 'list', { query: 'p' + page });
  const { ids } = v.service.views.get('page').areas;
  assert.deepEqual([ids.size, ids.has(id(1)), ids.has(id(9000))], [8000, false, true]);
});

// ---- Memory ----

test('an answer is used again for a minute, then read anew; a refresh reads its area anew', async () => {
  const v = setup(), first = await v.read('agents', 'list');
  assert.deepEqual([first.at, first.cached, first.total], [1000, undefined, 2]);
  v.now += 59_999;
  const again = await v.read('agents', 'list');
  assert.deepEqual([again.at, again.cached, again.rows], [1000, true, first.rows]);
  again.rows.length = 0;
  assert.equal((await v.read('agents', 'list')).rows.length, 2, 'a copy');
  assert.deepEqual(v.ran(), ['read list']);
  v.now += 1;
  assert.equal((await v.read('agents', 'list')).cached, undefined);
  await v.read('agents', 'open', { id: HELPER });
  await v.read('labels', 'list');
  v.ran();
  assert.equal((await v.read('agents', 'list', { fresh: true })).cached, undefined);
  assert.deepEqual([(await v.read('agents', 'list')).cached, (await v.read('labels', 'list')).cached, (await v.read('agents', 'open', { id: HELPER })).cached], [true, true, undefined]);
  assert.deepEqual(v.ran(), ['read list', 'read open']);
  // Another question is another answer.
  for (const p of [{ query: '小岛' }, { days: 7 }, { days: 30 }]) assert.equal((await v.read('agents', 'list', p)).cached, undefined);
  assert.equal((await v.read('agents', 'list', { query: ' 小岛 ' })).cached, true);
});

test('what has gone stale leaves the memory with the next request of any page', async () => {
  const v = setup();
  await v.read('agents', 'list');
  await v.read('labels', 'list');
  assert.equal(v.areas.answers.size, 2);
  v.now += 60_000;
  await v.page('list', { offset: 0 });
  assert.equal(v.areas.answers.size, 0);
});

test('at most 24 answers and 3 MB are kept, the oldest go first, and one too long is not kept at all', async () => {
  const v = setup(), kept = () => [...v.areas.answers.keys()].map(key => JSON.parse(key)[5]);
  for (let i = 0; i < 30; i++) await v.read('agents', 'list', { query: 'q' + i });
  assert.deepEqual([kept().length, kept()[0], kept().at(-1)], [24, 'q6', 'q29']);
  const text = '长'.repeat(60_000);
  let rows = 14;
  v.replies.areaRead = () => ({ rows: Array.from({ length: rows }, (_, i) => ({ id: id(i + 1), text })), total: rows });
  for (let i = 0; i < 5; i++) await v.read('agents', 'list', { query: 'big' + i });
  const size = [...v.areas.answers.values()].reduce((sum, x) => sum + x.data.length, 0);
  assert.deepEqual([kept(), size <= 3 * 1024 * 1024, size > 2.4 * 1024 * 1024], [['big2', 'big3', 'big4'], true, true]);
  rows = 60;
  const long = await v.read('agents', 'list', { query: 'long' });
  assert.deepEqual([long.rows.length, kept().includes('long')], [60, false], 'shown all the same');
});

test('the memory is emptied by another connection, by switching Multica off and by closing the last window with an area', async () => {
  const v = setup(), size = () => v.areas.answers.size;
  const fill = async (...views) => { for (const view of views) await v.from(view)('areaRead', { area: 'agents', read: 'list' }); assert.equal(size(), 1); };
  await fill('page', 'second');
  await v.from('third')('list', { offset: 0 });
  v.service.forget('page');
  assert.equal(size(), 1, 'the second window still shows one');
  v.service.forget('second');
  assert.equal(size(), 0, 'the third shows issues');
  await fill('page');
  const board = async (op, p) => assert.equal((await v.service.run(op, p, { viewId: 'page', live: () => true, page: true })).ok, true);
  await board('select', { id: 'b'.repeat(32) });
  assert.equal(size(), 0);
  await board('select', { id: 'a'.repeat(32) });
  await fill('page');
  await board('toggle', { enabled: false });
  assert.equal(size(), 0);
});

test('removing an account that is not in use leaves the records on screen usable', async () => {
  const v = setup();
  await v.read('agents', 'list');
  assert.equal((await v.service.run('remove', { id: 'b'.repeat(32) }, { viewId: 'page', live: () => true, page: true })).ok, true);
  assert.equal((await v.read('agents', 'open', { id: HELPER })).ok, true);
});

test('an answer that comes late is kept for coming back, unless its window closed or the connection changed', async () => {
  for (const [end, kept] of [[() => {}, true], [v => v.service.forget('page'), false], [v => { v.service.revision++; }, false]]) {
    const v = setup();
    let live = true, release;
    v.held = new Promise(resolve => { release = resolve; });
    const late = v.from('page', { live: () => live })('areaRead', { area: 'agents', read: 'list' });
    while (!v.asked.length) await new Promise(setImmediate);
    live = false;
    end(v);
    release();
    assert.deepEqual(await late, fail('STALE'));
    v.held = null;
    assert.equal(v.areas.answers.size, kept ? 1 : 0);
  }
});

// ---- One line of operations ----

test('whatever a page asks for next waits for the part it gave up, and a part still wanted keeps others out', async () => {
  for (const [op, p] of [['areaRead', { area: 'agents', read: 'tools', id: HELPER }], ['areaInfo', { area: 'labels' }], ['areaAct', { area: 'agents', act: 'archive', id: HELPER }], ['detail', { issueId: ISSUE }],
    ['directory', {}], ['list', { offset: 0 }], ['search', { query: '列表' }]]) {
    const v = setup();
    v.replies.search = v.replies.list;
    await v.read('agents', 'list');
    await v.page('list', { offset: 0 });
    await v.info('agents');
    v.ran();
    let wanted = true, release;
    v.held = new Promise(resolve => { release = resolve; });
    const part = v.from('page', { live: () => wanted })('areaRead', { area: 'agents', read: 'tasks', id: HELPER });
    while (!v.asked.length) await new Promise(setImmediate);
    assert.deepEqual(await v.page(op, p), fail('BUSY'), op + ' while it is wanted');
    wanted = false;
    const next = v.page(op, p);
    await new Promise(setImmediate);
    assert.deepEqual(v.ran(), ['read tasks'], op + ' waits');
    v.held = null;
    release();
    assert.deepEqual([await part, (await next).ok], [fail('STALE'), true], op);
  }
});

test('nothing waits for a change that is under way, even when its window closed', async () => {
  const v = setup();
  await v.read('agents', 'list');
  await v.info('agents');
  v.ran();
  let release;
  v.held = new Promise(resolve => { release = resolve; });
  let open = true;
  const change = v.from('page', { live: () => open })('areaAct', { area: 'agents', act: 'archive', id: HELPER });
  while (!v.asked.length) await new Promise(setImmediate);
  open = false;
  v.service.forget('page');
  const other = v.from('second')('areaRead', { area: 'agents', read: 'list' });
  await new Promise(setImmediate);
  release();
  assert.deepEqual(await other, fail('BUSY'));
  assert.deepEqual([await change, v.ran()], [fail('EDIT_UNCERTAIN'), ['act archive']], 'whoever asks for it no longer hears that it was made');
});

test('two presses on the same button send one change', async () => {
  const v = setup();
  await v.read('agents', 'list');
  await v.info('agents');
  v.ran();
  let wanted = true, release;
  v.held = new Promise(resolve => { release = resolve; });
  v.from('page', { live: () => wanted })('areaRead', { area: 'agents', read: 'tasks', id: HELPER });
  while (!v.asked.length) await new Promise(setImmediate);
  wanted = false;
  const presses = [1, 2].map(() => v.act('agents', 'archive', { id: HELPER }));
  v.held = null;
  release();
  const ends = await Promise.all(presses);
  assert.deepEqual([ends.map(x => x.error), v.ran()], [[undefined, 'BUSY'], ['read tasks', 'act archive']]);
});

// ---- Changes ----

test('a change drops what was read, issues included, and hands over the record as it is now', async () => {
  const v = setup(), issues = () => v.page('list', { offset: 0, preferCache: true });
  await v.read('agents', 'list');
  await v.read('labels', 'list');
  await issues();
  assert.equal((await issues()).cachedAt, 1000);
  v.ran();
  const changed = await v.act('agents', 'update', { id: HELPER, values: { name: '新名字', '--custom-args': '[]' } });
  assert.deepEqual([changed.ok, changed.id, changed.read, changed.record.name, changed.at], [true, HELPER, 'open', '新名字', 1000]);
  const { values, area, act: name } = v.asked.at(-1).params;
  assert.deepEqual([v.ran(), area, name, values], [['info agents', 'act update'], 'agents', 'update', { name: '新名字', '--custom-args': '[]' }]);
  const open = await v.read('agents', 'open', { id: HELPER });
  assert.deepEqual([open.cached, open.record.name, v.ran()], [true, '新名字', []]);
  assert.deepEqual([(await v.read('agents', 'list')).cached, (await v.read('labels', 'list')).cached, (await issues()).cachedAt, v.ran()], [undefined, undefined, undefined, ['read list', 'read list', 'list']]);
});

test('a change of an issue drops what the areas told of issues and of the runs on them, a look at one does not', async () => {
  const v = setup(), data = JSON.parse(v.file), known = async () => [(await v.read('agents', 'list')).cached, (await v.read('agents', 'tasks', { id: HELPER })).cached];
  Object.assign(data.connections[0].capabilities, { create: true, runs: true, cancelRun: true });
  v.file = JSON.stringify(data);
  v.replies.create = { issue: { id: FAR, key: 'LAB-245', title: '离线可用', status: 'todo', priority: 'none', project: '', mine: false } };
  v.replies.cancelRun = { issueId: ISSUE, changed: true, runs: [] };
  await known();
  for (const [op, p] of [['list', { offset: 0 }], ['detail', { issueId: ISSUE }]]) assert.equal((await v.page(op, p)).ok, true);
  assert.deepEqual(await known(), [true, true]);
  for (const [op, p] of [['cancelRun', { issueId: ISSUE, runId: id(70) }], ['create', { title: '离线可用' }]]) {
    assert.equal((await v.page(op, p)).ok, true, op);
    assert.deepEqual(await known(), [undefined, undefined], op);
  }
});

test('what came back with a change is found by the read that would ask for it, a part of a record as well', async () => {
  const v = setup(), file = id(92);
  await v.read('agents', 'open', { id: HELPER });
  await v.read('agents', 'list');
  for (const [reply, read, p, cached] of [[{ id: file, read: 'open', asked: { id: HELPER, sub: file }, record: { id: file, content: 'x' } }, 'open', { id: HELPER, sub: file }, true],
    [{ id: HELPER, read: 'tools', asked: { id: HELPER }, rows: [], total: 0 }, 'tools', { id: HELPER }, true], [{ id: HELPER, read: 'list', asked: {}, rows: [], total: 0 }, 'list', {}, true],
    [{ id: HELPER, read: 'open', asked: { id: HELPER, sub: file }, record: open(HELPER) }, 'open', { id: HELPER }, undefined]]) {
    v.replies.areaAct = () => reply;
    assert.equal((await v.act('agents', 'archive', { id: HELPER })).ok, true);
    assert.equal((await v.read('agents', read, p)).cached, cached, JSON.stringify([read, p]));
  }
  v.replies.areaAct = () => ({ id: HELPER, read: 'open', asked: { id: 7 }, record: open(HELPER) });
  assert.deepEqual(await v.act('agents', 'archive', { id: HELPER }), { ok: true, id: HELPER });
});

test('the pickers read their lists again after a change of an agent, not after one of a tool', async () => {
  for (const [area, name, again] of [['agents', 'archive', true], ['tools', 'remove', false]]) {
    const v = setup();
    await v.read(area, 'list');
    await v.page('directory');
    v.replies.areaAct = p => ({ id: p.id });
    assert.deepEqual(await v.act(area, name, { id: HELPER }), { ok: true, id: HELPER });
    v.ran();
    await v.page('directory');
    assert.deepEqual(v.ran(), again ? ['directory'] : [], area);
  }
});

test('a new record may be opened at once, also when only its ID came back', async () => {
  const v = setup();
  await v.read('agents', 'list');
  for (const reply of [{ id: FAR, read: 'open', record: row(FAR) }, { id: id(91) }]) {
    v.replies.areaAct = () => reply;
    const made = await v.act('agents', 'create', { values: { name: '新来的', machine: STUDIO } });
    assert.deepEqual([made.ok, made.id], [true, reply.id]);
    assert.equal((await v.read('agents', 'open', { id: made.id })).ok, true);
  }
});

test('an act the program lacks is refused without a command, and so is a text that was not shown whole', async () => {
  const v = setup();
  await v.read('agents', 'list');
  assert.deepEqual(await v.act('agents', 'copy', { id: HELPER }), fail('CLI_UNSUPPORTED'));
  assert.deepEqual(await v.act('agents', 'toString', { id: HELPER }), fail('CLI_UNSUPPORTED'));
  const reads = v.replies.areaRead;
  v.replies.areaRead = p => p.read === 'open' ? { record: open(p.id, { instructions: '登录用 …', hidden: ['instructions'] }) } : reads(p);
  await v.read('agents', 'open', { id: HELPER });
  v.ran();
  const update = (n, values) => v.act('agents', 'update', { id: n, values });
  assert.deepEqual(await update(HELPER, { instructions: '改过的' }), fail('HIDDEN_TEXT'));
  assert.deepEqual(v.ran(), []);
  assert.equal((await update(HELPER, { name: '新名字' })).ok, true);
  assert.equal((await update(KEEPER, { instructions: '改过的' })).ok, true, 'another one');
  // A part of a record has texts of its own, whatever its record hides.
  v.replies.areaRead = p => p.read === 'tools' ? { record: { id: p.sub, name: '设计…', hidden: ['name'] } } : { ...reads(p), ...(p.read === 'open' && { record: open(p.id, { hidden: ['instructions'] }) }) };
  await v.read('agents', 'tasks', { id: HELPER });
  await v.read('agents', 'tools', { id: HELPER, sub: id(70) });
  await v.read('agents', 'open', { id: HELPER, fresh: true });
  const part = values => v.act('agents', 'update', { id: HELPER, sub: id(70), values });
  assert.deepEqual([(await part({ name: '新名字' })).error, (await update(HELPER, { instructions: '改过的' })).error, (await part({ instructions: '改过的' })).ok], ['HIDDEN_TEXT', 'HIDDEN_TEXT', true]);
  v.replies.areaRead = reads;
  await v.read('agents', 'open', { id: HELPER, fresh: true });
  assert.equal((await update(HELPER, { instructions: '改过的' })).ok, true, 'shown whole now');
});

test('a change with an unclear end is not sent again before its record or the list was read', async () => {
  for (const lost of [fail('EDIT_UNCERTAIN'), fail('TIMEOUT'), fail('UNKNOWN')]) {
    const v = setup(), done = v.replies.areaAct;
    await v.read('agents', 'list');
    await v.info('agents');
    v.replies.areaAct = () => lost;
    const archive = n => v.act('agents', 'archive', { id: n });
    assert.deepEqual(await archive(HELPER), fail('EDIT_UNCERTAIN'));
    v.replies.areaAct = done;
    v.ran();
    assert.deepEqual([await archive(HELPER), v.ran()], [fail('EDIT_UNCERTAIN'), []], lost.error);
    // Other records and other changes go on, and reading them says nothing about this one.
    assert.equal((await archive(KEEPER)).ok, true);
    assert.equal((await v.act('agents', 'update', { id: HELPER, values: { name: '新名字' } })).ok, true);
    await v.read('agents', 'tools', { id: KEEPER });
    await v.read('labels', 'list');
    assert.equal((await archive(HELPER)).ok, false);
    const [read, more] = lost.error === 'UNKNOWN' ? ['tools', { id: HELPER }] : ['list', {}];
    assert.equal((await v.read('agents', read, more)).cached, undefined);
    assert.equal((await archive(HELPER)).ok, true, read);
  }
});

test('a change the board turned down says why and keeps nothing back', async () => {
  const v = setup(), done = v.replies.areaAct;
  await v.read('agents', 'list');
  for (const [reply, end] of [[fail('REFUSED', { reason: 'agent is already archived' }), fail('REFUSED', { reason: 'agent is already archived' })], [fail('NOT_ALLOWED'), fail('NOT_ALLOWED')], [fail('GONE'), fail('GONE')],
    [fail('BUSY'), fail('BUSY')], [fail('CLI_UNSUPPORTED'), fail('CLI_UNSUPPORTED')], [fail('CHANGED'), fail('CHANGED')]]) {
    await v.read('agents', 'open', { id: HELPER });
    v.replies.areaAct = () => reply;
    assert.deepEqual(await v.act('agents', 'archive', { id: HELPER }), end);
    // What was read before is still what the board has, unless somebody else changed it meanwhile.
    assert.equal((await v.read('agents', 'open', { id: HELPER })).cached, end.error === 'CHANGED' ? undefined : true, end.error);
  }
  v.replies.areaAct = done;
  // The page and its records are still there: a missing right for one record is no lost connection.
  assert.equal((await v.act('agents', 'archive', { id: HELPER })).ok, true);
});

test('a lost sign-in ends every view of the board, a record out of reach none', async () => {
  for (const [code, lost] of [['AUTH_REQUIRED', true], ['PERMISSION_DENIED', true], ['CLI_CHANGED', true], ['NOT_ALLOWED', false], ['GONE', false], ['REFUSED', false], ['BUSY', false]]) {
    for (const op of ['areaRead', 'areaAct']) {
      const v = setup(), good = v.replies[op];
      await v.read('labels', 'list');
      await v.read('agents', 'list');
      v.replies[op] = () => fail(code);
      assert.deepEqual(op === 'areaRead' ? await v.read('agents', 'open', { id: HELPER }) : await v.act('agents', 'archive', { id: HELPER }), fail(code));
      v.replies[op] = good;
      assert.deepEqual([v.areas.answers.size, (await v.read('agents', 'open', { id: HELPER })).ok], lost ? [0, false] : [2, true], op + ' ' + code);
    }
  }
});

test('a change that was made stands even when its reply makes no sense', async () => {
  for (const reply of [{ id: HELPER, read: 'open', record: { name: 'a\u202eb' } }, { id: HELPER, read: '--open', record: {} }, { id: HELPER, read: 'open', rows: 'x' }, { id: HELPER, note: 'a\nb' }]) {
    const v = setup();
    await v.read('agents', 'list');
    v.replies.areaAct = () => reply;
    assert.deepEqual(await v.act('agents', 'archive', { id: HELPER }), { ok: true, id: HELPER }, JSON.stringify(reply));
    assert.equal(v.areas.answers.size, 0);
  }
  const v = setup();
  await v.read('agents', 'list');
  v.replies.areaAct = () => ({ id: HELPER, note: '1 delivery: skipped' });
  assert.deepEqual(await v.act('agents', 'archive', { id: HELPER }), { ok: true, id: HELPER, note: '1 delivery: skipped' });
});

// ---- Replies ----

test('a reply of another shape reaches no page', async () => {
  const v = setup(), deep = { a: { a: { a: { a: { a: { a: { a: 1 } } } } } } };
  for (const reply of [{}, { rows: 'x', total: 0 }, { rows: [1], total: 1 }, { rows: [{ id: HELPER }], total: 0 }, { rows: [], total: 'many' }, { rows: Array.from({ length: 501 }, () => ({})), total: 501 }, { record: [] }, { record: 'x' },
    { record: { name: 'a\u0000b' } }, { record: { name: 'x'.repeat(64_002) } }, { record: { 'odd name': 1 } }, { record: { __proto__x: 1 } }, { record: { n: Infinity } }, { record: deep }]) {
    v.replies.areaRead = () => reply;
    assert.deepEqual(await v.read('agents', 'list'), fail('SCHEMA_UNKNOWN'), JSON.stringify(reply).slice(0, 80));
    assert.equal(v.areas.answers.size, 0);
  }
  const offer = edit => { const info = structuredClone(INFO.agents); edit(info); return info; };
  for (const [name, edit] of Object.entries({ area: x => { x.area = 'labels'; }, reads: x => { x.reads = ['--x']; }, acts: x => { x.acts = []; }, act: x => { x.acts['rm -rf'] = act(); }, fields: x => { x.acts.archive.fields = 'x'; },
    kind: x => { x.acts.update.fields[0].kind = 7; }, values: x => { x.acts.update.fields[3].values = ['a\nb']; }, flag: x => { x.acts.update.extra[0].flag = 'custom-args'; }, type: x => { x.acts.update.extra[0].type = 'file'; },
    path: x => { x.more[0].path = 'agent; rm'; }, more: x => { x.more[0].kind = 'secret'; }, summary: x => { x.more[0].summary = 'a\nb'; } })) {
    v.replies.areaInfo = () => offer(edit);
    assert.deepEqual(await v.info('agents'), fail('SCHEMA_UNKNOWN'), name);
  }
  v.replies.areaInfo = () => ({ ...offer(x => { x.acts.update.secret = 'x'; x.acts.update.fields[0].flag = 'name'; }), command: 'x' });
  assert.equal(/secret|command|"flag":"name"/.test(JSON.stringify(await v.info('agents'))), false, 'only what a page needs');
});

// ---- With the real worker ----

test('agents and squads work through the real worker: what it offers, reads and changes passes the checks here', async () => {
  const at = '2026-03-01T08:00:00Z', targets = [{ target_type: 'member', target_id: OTHER }];
  const agent = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, runtime_id: STUDIO, name: '小岛助手', description: '改前端的小问题', instructions: '动手前先看任务。', status: 'idle', max_concurrent_tasks: 3, model: 'claude-opus',
    thinking_level: 'high', owner_id: ACTOR, permission_mode: 'public_to', invocation_targets: targets, custom_env_key_count: 2, skills: [{ id: SKILL, name: '前端规范', enabled: true }], queue_order: 'fifo', created_at: at, updated_at: at, ...more });
  const squad = { id: SQUAD, workspace_id: WORKSPACE, name: '体验小队', description: '管首页和列表', instructions: '先拆任务。', leader_id: HELPER, creator_id: ACTOR, member_count: 1, member_preview: [{ member_type: 'agent', member_id: HELPER, role: 'leader' }], created_at: at, updated_at: at };
  const members = [{ id: id(61), squad_id: SQUAD, member_type: 'agent', member_id: HELPER, role: 'leader' }];
  const f = stand({ commands: { ...AGENTS, ...SQUADS }, answers: {
    'agent list': [agent(HELPER), agent(KEEPER, { name: '评审员' })], 'agent get': agent(HELPER), 'agent update': agent(HELPER, { name: '新名字' }), 'agent archive': { id: HELPER },
    'agent tasks': [{ id: id(70), issue_id: ISSUE, status: 'completed', kind: 'comment', created_at: at, result: { output: '改好了。' } }], 'agent mcp list': [{ id: TOOL, name: '设计稿', transport: 'http', enabled: true }], 'agent mcp disable': [],
    'runtime list': [{ id: STUDIO, name: 'Claude (studio.local)', custom_name: '工作室 Mac', provider: 'claude', status: 'online' }], 'issue list': { issues: [{ id: ISSUE, identifier: 'LAB-229', title: '订单列表分页加载闪烁' }] },
    'squad list': [squad], 'squad get': squad, 'squad member list': members, 'squad member add': {}, 'squad briefs': { briefs: [{ member_type: 'agent', member_id: HELPER, is_leader: true, brief: '你带队。' }] }, 'squad delete': {} } });
  const v = setup({ node: (op, params) => f.run(op, params) });
  const read = async (...p) => { const out = await v.read(...p); assert.equal(out.ok, true, JSON.stringify([p, out])); return out; };
  const change = async (...p) => { const out = await v.act(...p); assert.equal(out.ok, true, JSON.stringify([p, out])); return out; };
  const agents = await v.info('agents'), squads = await v.info('squads');
  assert.deepEqual([agents.reads, Object.keys(agents.acts).length, squads.reads, Object.keys(squads.acts).length], [['list', 'open', 'tasks', 'tools'], 12, ['list', 'open', 'members', 'briefs'], 6]);
  assert.deepEqual((await read('agents', 'list')).rows.map(x => [x.name, x.state, x.machine.name]), [['小岛助手', 'idle', '工作室 Mac'], ['评审员', 'idle', '工作室 Mac']]);
  const { record } = await read('agents', 'open', { id: HELPER });
  assert.deepEqual([record.access.people[0].name, record.env, record.skills[0].on, record.more], ['夏天', 2, true, [{ name: 'queue_order', value: 'fifo' }]]);
  assert.equal((await read('agents', 'tasks', { id: HELPER })).rows[0].issue.key, 'LAB-229');
  assert.equal((await read('agents', 'tools', { id: HELPER })).rows[0].on, true);
  assert.equal((await change('agents', 'update', { id: HELPER, values: { name: '新名字', machine: STUDIO, access: 'members', people: [{ kind: 'member', id: OTHER }] } })).record.name, '新名字');
  assert.deepEqual((await change('agents', 'toolOff', { id: HELPER, sub: TOOL })).rows, []);
  assert.equal((await change('agents', 'archive', { id: HELPER })).record.id, HELPER);
  assert.equal((await read('squads', 'list')).rows[0].leader.name, '小岛助手');
  assert.equal((await read('squads', 'open', { id: SQUAD })).record.creator.name, '阿杏');
  assert.equal((await read('squads', 'members', { id: SQUAD })).rows[0].leader, true);
  assert.equal((await read('squads', 'briefs', { id: SQUAD })).rows[0].text, '你带队。');
  assert.equal((await change('squads', 'memberAdd', { id: SQUAD, values: { person: { kind: 'agent', id: KEEPER }, role: '评审' } })).rows.length, 1);
  assert.deepEqual(await change('squads', 'delete', { id: SQUAD }), { ok: true, id: SQUAD });
  f.took();
  // Out of memory: no process at all.
  await read('squads', 'list');
  f.took();
  await read('squads', 'list');
  assert.deepEqual(f.took(), { checks: 0, online: [], help: [] });
});

test('a change in the inbox leaves alone what was read elsewhere, so that opening one notification after the other starts little', async () => {
  const v = setup(), issues = () => v.page('list', { offset: 0, preferCache: true }), reads = v.replies.areaRead;
  v.replies.areaInfo = () => ({ area: 'inbox', reads: ['list', 'count'], acts: { read: act() }, more: [] });
  v.replies.areaRead = p => p.read === 'count' ? { record: { unread: 2 } } : reads(p);
  v.replies.areaAct = p => ({ id: p.id });
  for (const [area, read] of [['agents', 'list'], ['inbox', 'list'], ['inbox', 'count']]) assert.equal((await v.read(area, read)).ok, true);
  await issues();
  v.ran();
  assert.deepEqual(await v.act('inbox', 'read', { id: HELPER }), { ok: true, id: HELPER });
  assert.deepEqual([(await v.read('agents', 'list')).cached, (await issues()).cachedAt, v.ran()], [true, 1000, ['info inbox', 'act read']]);
  assert.deepEqual([(await v.read('inbox', 'list')).cached, (await v.read('inbox', 'count')).cached, v.ran()], [undefined, undefined, ['read list', 'read count']]);
});

test('the inbox, docs, views and quick actions work through the real worker, and an issue in the inbox counts as shown', async () => {
  const at = '2026-03-01T08:00:00Z', [NEWS, DOC, FOLDER, NOTE, VIEW, ACTION] = [100, 101, 102, 103, 104, 105].map(id), title = '订单列表分页加载闪烁';
  const doc = { id: DOC, workspace_id: WORKSPACE, folder_id: FOLDER, title: '发布约定', revision: 4, version_count: 2, visibility: 'workspace', created_by_type: 'member', created_by_id: ACTOR, updated_by_type: 'agent', updated_by_id: HELPER, created_at: at, updated_at: at };
  const version = { doc_id: DOC, number: 1, title: '发布约定', author_type: 'member', author_id: ACTOR, message: '', action: 'edit', action_ref: null, contributors: [], created_at: at, updated_at: at };
  const view = { id: VIEW, workspace_id: WORKSPACE, owner_id: ACTOR, name: '没修的问题', scope_type: 'project', scope_id: PROJECT, scope_variant: 'all', visibility: 'private', query: { statusFilters: ['todo'], labelFilters: [FAR] }, display: { viewMode: 'list' }, created_at: at, updated_at: at };
  const action = { id: ACTION, workspace_id: WORKSPACE, name: '评审', description: '', assignee_type: 'agent', assignee_id: HELPER, target_name: '小岛助手', prompt: '看一遍改动', visibility: 'public', status: 'active', use_count: 1, created_by_id: ACTOR, updated_at: at };
  const issue = { id: ISSUE, workspace_id: WORKSPACE, identifier: 'LAB-229', title, status: 'todo', priority: 'high', assignee_type: 'member', assignee_id: ACTOR, updated_at: at };
  const news = { id: NEWS, type: 'mentioned', title, issue_id: ISSUE, issue_identifier: 'LAB-229', actor_type: 'agent', actor_id: HELPER, actor: 'agent:小岛助手', summary: '看一下', read: false, created_at: at }, done = { action: 'read', count: 1 };
  const f = stand({ commands: { ...INBOX, ...DOCS, ...VIEWS, ...QUICK_ACTIONS }, answers: {
    'inbox list': [news], 'inbox count': { workspace_id: WORKSPACE, unread: 1, workspaces: [{ workspace_id: WORKSPACE, count: 1 }, { workspace_id: FAR, count: 2 }] }, 'inbox read': done, 'inbox snooze': done,
    'doc list': { folders: [{ id: FOLDER, title: '团队', parent_id: null }], docs: [doc] }, 'doc get': { ...doc, content: '先跑测试。' }, 'doc history': ({ args }) => args.some(x => x.startsWith('--version')) ? { ...version, content: '先问一声。' } : [version],
    'doc comment list': [{ id: NOTE, author_type: 'member', author_id: OTHER, content: '好的', created_at: at }], 'doc comment add': {}, 'doc update': doc, 'doc restore': doc, 'doc move': doc,
    'view list': [view], 'view get': view, 'view issues': { issues: [issue], has_more: false }, 'view duplicate': { ...view, id: id(106) }, 'quick-action list': [action], 'quick-action run': ({ args }) => args.includes('--dry-run') ? { content: '看一遍改动' } : { trigger_outcomes: [{ status: 'blocked', reason_code: 'runtime_offline' }] },
    'agent list': [{ id: HELPER, name: '小岛助手' }], 'project list': [{ id: PROJECT, title: '应用体验' }], 'label list': [] } });
  const v = setup({ node: (op, params) => f.run(op, params) });
  const read = async (...p) => { const out = await v.read(...p); assert.equal(out.ok, true, JSON.stringify([p, out])); return out; };
  const change = async (...p) => { const out = await v.act(...p); assert.equal(out.ok, true, JSON.stringify([p, out])); return out; };
  assert.deepEqual((await v.page('areaInfo')).areas.slice(-4), ['inbox', 'docs', 'views', 'quickActions']);
  assert.equal((await read('quickActions', 'list')).rows[0].who.name, '小岛助手');
  assert.deepEqual(await v.read('quickActions', 'preview', { id: ACTION, sub: ISSUE }), fail('STALE'), 'no issue was shown yet');
  assert.deepEqual((await read('inbox', 'list')).rows[0].issue, { id: ISSUE, key: 'LAB-229', title });
  assert.deepEqual([(await read('quickActions', 'preview', { id: ACTION, sub: ISSUE })).record.text, v.service.views.get('page').rows.get(ISSUE).key], ['看一遍改动', 'LAB-229'], 'its page can be opened from there');
  assert.deepEqual((await read('inbox', 'count')).record, { unread: 1, elsewhere: 2 });
  assert.equal((await change('quickActions', 'run', { id: ACTION, sub: ISSUE })).note, 'blocked: runtime_offline');
  assert.deepEqual(await change('inbox', 'read', { id: NEWS }), { ok: true, id: NEWS });
  assert.deepEqual([await change('inbox', 'allRead'), await v.act('inbox', 'snooze', { id: NEWS }), (await change('inbox', 'snooze', { id: NEWS, values: { until: '1d' } })).id], [{ ok: true }, fail('INVALID_PARAMS'), NEWS]);
  // The versions of a doc have numbers for IDs, and they were shown as well.
  assert.deepEqual((await read('docs', 'list')).rows.map(x => x.kind), ['folder', 'doc']);
  assert.deepEqual([(await read('docs', 'open', { id: DOC })).record.by.name, await v.read('docs', 'version', { id: DOC, sub: '1' })], ['小岛助手', fail('STALE')]);
  await read('docs', 'versions', { id: DOC });
  assert.equal((await read('docs', 'version', { id: DOC, sub: '1' })).record.content, '先问一声。');
  assert.equal((await change('docs', 'edit', { id: DOC, values: { content: '先跑测试。', revision: 4 } })).record.revision, 4);
  assert.deepEqual(await v.act('docs', 'comment', { id: DOC, values: { parent: NOTE, text: '好' } }), fail('STALE'));
  await read('docs', 'comments', { id: DOC });
  assert.equal((await change('docs', 'comment', { id: DOC, values: { parent: NOTE, text: '好' } })).rows.length, 1);
  assert.deepEqual([(await change('docs', 'move', { id: DOC, values: { folder: '' } })).rows.length, await v.act('docs', 'move', { id: DOC, values: { folder: FAR } })], [2, fail('STALE')]);
  assert.equal((await read('views', 'list')).rows[0].project.name, '应用体验');
  assert.deepEqual((await read('views', 'open', { id: VIEW })).record.filters, [{ name: 'status', values: ['todo'] }, { name: 'label', values: [], more: 1 }]);
  assert.equal((await read('views', 'issues', { id: VIEW })).rows[0].key, 'LAB-229');
  assert.equal((await change('views', 'copy', { id: VIEW, values: { name: '给大家看' } })).id, id(106));
});
