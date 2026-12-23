// The logic page: which pages are there, what they hear, how the linked tasks are doing, and that a tool call always ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkbenchLogic } from '../../src/app/logic.js';
import { HELLO_MS, PAGE_TOOL } from '../../src/app/names.js';
import { MULTICA_TOOL } from '../../src/multica/shared/channel.js';
import { binding, connection, other, settle } from '../helpers/workbench.js';

const mine = { ...binding, id: '4'.repeat(32), taskId: 'desk-mine', kind: 'task', project: 'Calendar' };
const elsewhere = { ...binding, id: '5'.repeat(32), taskId: 'desk-elsewhere', connectionId: other.id };
const kept = { version: 1, enabled: true, active: connection.id, connections: [connection, other], bindings: [binding, mine, elsewhere], protectedIds: [] };

function setup({ data = kept, observe, tasks } = {}) {
  const v = { now: 1e6, told: [], sent: [], asked: [], waits: [], states: {} };
  const host = {
    fs: async ({ op }) => (op === 'read' ? { ok: true, content: JSON.stringify(data) } : { ok: true }),
    node: { request: async () => ({ ok: true, result: { ok: true } }) },
    observe: observe || {
      sessionStatus: async ({ sessionIds }) => { v.asked.push(sessionIds); return { sessions: sessionIds.map((id) => ({ id, status: v.states[id] || 'idle' })) }; },
      openSession: async ({ sessionId }) => { v.opened = ['session', sessionId]; return { opened: true }; },
    },
    tasks,
    send: async (m) => { v.sent.push(m); },
  };
  v.host = host;
  v.logic = new WorkbenchLogic(host, { postMessage: (m) => v.told.push(m) }, { now: () => v.now, wait: (fn, ms) => v.waits.push([fn, ms]), multicaChannel: () => ({ postMessage() {}, close() {} }) });
  v.load = async () => { await v.logic.board.run('state', {}, { viewId: 'one', live: () => true }); };
  /** The next look at the linked tasks is due. */
  v.look = async () => { const due = v.waits.splice(0); for (const [fn] of due) await fn(); return due.length; };
  v.news = () => v.told.filter((m) => m.type === 'news').map((m) => m.news);
  v.call = async (tool, args) => { await v.logic.onHostMessage({ type: 'tool-call', tool, args, callId: 'c' }); return v.sent.at(-1); };
  return v;
}

test('a page is there while it says hello, a hidden one for longer, and is forgotten once it is silent', async () => {
  const v = setup(), { logic } = v;
  assert.equal(logic.present('one'), false);
  logic.hello('one', true);
  logic.hello('two', false);
  v.now += HELLO_MS.visible * 5;
  assert.deepEqual([logic.present('one'), logic.present('two')], [true, true]);
  v.now += HELLO_MS.visible * 2;
  assert.deepEqual([logic.present('one'), logic.present('two')], [false, true]);
  assert.equal((await logic.router.handle({ op: 'begin', viewId: 'one', nonce: 'a'.repeat(32) }, 'app')).error, 'STALE');
  logic.hello('three', true);
  assert.deepEqual([...logic.views.keys()], ['two', 'three'], 'the silent one went when a new one came');
  for (let i = 0; i < 40; i++) logic.hello('more-' + i, true);
  assert.equal(logic.views.size, 16);
});

test('over the channel a new page hears the news once, and each request gets its answer', async () => {
  const v = setup(), { logic } = v;
  const say = (type, more = {}) => logic.onMessage({ type, viewId: 'one', ...more });
  await say('hello', { visible: true });
  await say('hello', { visible: true });
  assert.equal(v.news().length, 1);
  assert.deepEqual(v.news()[0], { rev: 0, boardRevision: 0, links: 0, source: '', tasks: {} });
  await say('mc-begin', { reqId: 'r1', nonce: 'a'.repeat(32) });
  await say('open', { reqId: 'r2', id: 'desk-abcd' });
  await say('odd', { reqId: 'r3' });
  assert.deepEqual(v.told.slice(1), [
    { type: 'result', reqId: 'r1', result: { ok: true } },
    { type: 'result', reqId: 'r2', result: { ok: false, error: 'STALE' } },
    { type: 'result', reqId: 'r3', result: { ok: false, error: 'UNSUPPORTED' } },
  ]);
  for (const odd of [null, 'x', {}, { type: 'hello', viewId: '../x' }, { type: 'open', viewId: 'one', reqId: 7 }]) await logic.onMessage(odd);
  assert.equal(v.told.length, 4, 'nothing else is answered');
  assert.equal(logic.router.pages.size, 1);
  await say('bye');
  assert.deepEqual([logic.router.pages.size, logic.views.size], [0, 0]);
});

test('the linked tasks of the connection are looked at while a page is on show, and only a change is told', async () => {
  const v = setup(), { logic } = v;
  await v.load();
  assert.deepEqual(logic.linked, ['desk-abcd', 'desk-mine'], 'not those of another connection');
  logic.hello('one', true);
  logic.hello('one', true);
  assert.equal(v.waits.length, 1, 'one look at a time');
  v.states = { 'desk-abcd': 'running', 'desk-mine': 'what' };
  await v.look();
  assert.deepEqual(v.asked, [['desk-abcd', 'desk-mine']]);
  assert.deepEqual(v.news().map((x) => x.tasks), [{ 'desk-abcd': 'running' }], 'a state it does not know is left out');
  await v.look();
  assert.equal(v.news().length, 1, 'the same again is not told');
  logic.hello('one', false);
  await v.look();
  assert.equal(v.waits.length, 0, 'hidden: no more looks');
  assert.equal(v.asked.length, 2);
  logic.hello('one', true);
  v.states['desk-abcd'] = 'done';
  await v.look();
  assert.deepEqual(v.news().at(-1).tasks, { 'desk-abcd': 'done' });
});

test('when Cindy cannot say how they are doing, nothing is shown and it is left alone for a minute', async () => {
  let asked = 0, fails = false;
  const v = setup({ observe: { sessionStatus: async () => { asked++; if (fails) throw Object.assign(new Error('no'), { code: 'REMOTE_UNAVAILABLE' }); return { sessions: [{ id: 'desk-abcd', status: 'running' }] }; } } });
  await v.load();
  v.logic.hello('one', true);
  await v.look();
  fails = true;
  await v.look();
  assert.deepEqual(v.news().map((x) => x.tasks), [{ 'desk-abcd': 'running' }, {}]);
  for (let i = 0; i < 5; i++) await v.look();
  assert.equal(asked, 2);
  v.now += 61000;
  v.logic.hello('one', true);
  fails = false;
  await v.look();
  assert.equal(asked, 3);
  assert.deepEqual(v.news().at(-1).tasks, { 'desk-abcd': 'running' });
  // Neither a Cindy without the call nor a board that is off or without links asks anything.
  for (const more of [{ observe: {} }, { data: { ...kept, enabled: false } }, { data: { ...kept, bindings: [] } }]) {
    const other = setup(more);
    await other.load();
    other.logic.hello('one', true);
    await other.look();
    assert.deepEqual([other.asked, other.news()], [[], []]);
  }
});

test('only linked tasks open: one the plugin started by its own right, any other as the conversation it is', async () => {
  const opened = [];
  let mode = 'open';
  const tasks = { open: async ({ taskId }) => { opened.push('task ' + taskId); if (mode === 'throw') throw new Error('no'); return { opened: mode === 'open' }; } };
  const v = setup({ tasks }), { logic } = v;
  await v.load();
  logic.board.ownsProjectTask = (id) => id === 'desk-mine';
  assert.deepEqual(await logic.open('desk-mine'), { ok: true });
  assert.deepEqual(opened, ['task desk-mine']);
  assert.equal(v.opened, undefined);
  assert.deepEqual(await logic.open('desk-abcd'), { ok: true });
  assert.deepEqual([opened.length, v.opened], [1, ['session', 'desk-abcd']]);
  for (mode of ['throw', 'refuse']) {
    v.opened = null;
    assert.deepEqual(await logic.open('desk-mine'), { ok: true });
    assert.deepEqual(v.opened, ['session', 'desk-mine'], mode);
  }
  for (const id of ['desk-elsewhere', 'x', '', undefined]) assert.deepEqual(await logic.open(id), { ok: false, error: 'STALE' });
  v.host.observe.openSession = async () => ({ opened: false });
  assert.deepEqual(await logic.open('desk-abcd'), { ok: false, error: 'TARGET_UNAVAILABLE' });
  v.host.observe.openSession = async () => { throw Object.assign(new Error('no'), { code: 'PERMISSION_DENIED' }); };
  assert.deepEqual(await logic.open('desk-abcd'), { ok: false, error: 'PERMISSION_DENIED' });
  delete v.host.observe.openSession;
  assert.deepEqual(await logic.open('desk-abcd'), { ok: false, error: 'UNSUPPORTED' });
});

test('the page’s tool answers hello with the news, and nothing it does not know', async () => {
  const v = setup();
  const said = async (args) => (await v.call(PAGE_TOOL, args)).result.structuredContent;
  assert.deepEqual(await said({ op: 'hello', viewId: 'side', visible: true }), { ok: true, news: { rev: 0, boardRevision: 0, links: 0, source: '', tasks: {} } });
  assert.ok(v.logic.present('side'));
  assert.deepEqual(await said({ op: 'open', viewId: 'side', id: 'x' }), { ok: false, error: 'STALE' });
  for (const args of [{ op: 'exec', viewId: 'side' }, { op: 'hello' }, { op: 'hello', viewId: '../x' }, {}]) assert.equal((await said(args)).error, 'INVALID_PARAMS', JSON.stringify(args));
  assert.deepEqual(await said({ op: 'bye', viewId: 'side' }), { ok: true });
  assert.equal(v.logic.views.size, 0);
  assert.equal(v.told.length, 0, 'the sidebar’s page hears it in its next hello');
});

test('every tool call is answered, whatever goes wrong, and a lost connection to the call is no failure', async () => {
  const v = setup(), { logic } = v;
  assert.deepEqual([(await v.call('nothing', {})).ok, v.sent.at(-1).errorCode], [false, 'UNKNOWN_TOOL']);
  assert.equal((await v.call(PAGE_TOOL, null)).errorCode, 'UNKNOWN_TOOL');
  assert.equal((await v.call(MULTICA_TOOL, null)).result.structuredContent.error, 'INVALID_PARAMS');
  logic.router.handle = async () => { throw new Error('/Users/someone/secret'); };
  const failed = await v.call(MULTICA_TOOL, {});
  assert.equal(failed.errorCode, 'TOOL_FAILED');
  assert.ok(!JSON.stringify(failed).includes('secret'));
  v.host.send = async () => { throw new Error('gone'); };
  await logic.onHostMessage({ type: 'tool-call', tool: 'nothing', args: {}, callId: 'x' });
  const { length } = v.sent;
  await logic.onHostMessage({ type: 'other' });
  await logic.onHostMessage(null);
  assert.equal(v.sent.length, length);
});

test('a change in one window is told to the others with who made it', async () => {
  const v = setup(), { logic } = v;
  await v.load();
  logic.hello('one', true);
  const ask = (op, seq, payload = {}) => logic.router.handle({ op, viewId: 'one', nonce: 'a'.repeat(32), seq, payload }, 'app');
  await ask('begin');
  await ask('state', 1);
  assert.equal(v.told.length, 0);
  assert.equal((await ask('select', 2, { id: other.id })).ok, true);
  await settle(2);
  assert.deepEqual(v.news().map(({ rev, source }) => [rev, source]), [[1, 'one']]);
  assert.deepEqual(logic.linked, ['desk-elsewhere']);
});
