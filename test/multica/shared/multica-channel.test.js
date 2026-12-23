// A one-visit pipe for the main view and the same contract over the sidebar's App.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MULTICA_TOOL, MULTICA_OPS, MulticaRouter } from '../../../src/multica/shared/channel.js';
import { MulticaLink } from '../../../src/multica/panel/link.js';
import { WorkbenchLogic } from '../../../src/app/logic.js';
import { PAGE_TOOL } from '../../../src/app/names.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../../../plugin/ghost.json', import.meta.url), 'utf8'));
const request = { viewId: 'view1', nonce: 'c0'.repeat(16), seq: 1, payload: {} };
function pair() {
  const participants = new Set();
  return (name) => {
    const p = {
      name,
      postMessage(data) {
        for (const receiver of participants) if (receiver !== p && receiver.name === name) queueMicrotask(() => receiver.onmessage({ data }));
      },
      close() { participants.delete(p); },
    };
    participants.add(p);
    return p;
  };
}

test('only the two tools of the page are page-only; no general terminal or shell, and the one CLI run is page-only', () => {
  const tool = manifest.tools.find((t) => t.name === MULTICA_TOOL);
  assert.deepEqual(manifest.mcpApps.ui.tools, { [PAGE_TOOL]: { visibility: ['app'] }, [MULTICA_TOOL]: { visibility: ['app'] } });
  assert.deepEqual(tool.parameters.properties.op.enum, MULTICA_OPS);
  assert.ok(MULTICA_OPS.includes('comment'));
  assert.ok(!MULTICA_OPS.some((op) => /exec|command|shell|argv|status|assign|update/i.test(op)));
  // A scanned leaf runs only through the page's own tool, never through a model-visible one.
  assert.ok(MULTICA_OPS.includes('cliRun'));
  for (const t of manifest.tools.filter((x) => x.name !== MULTICA_TOOL)) assert.ok(!JSON.stringify(t.parameters).includes('cliRun'), t.name);
  assert.ok(!manifest.agent.hostTools.includes('terminal'));
  assert.ok(!manifest.network && !manifest.node.inheritEnv && !manifest.node.childSpawn);
});

test('reject undeclared operations, stale pages, replay and attempts to switch transports', async () => {
  let here = true;
  const used = [];
  const router = new MulticaRouter({ run: async (...args) => { used.push(args); return { ok: true }; } }, () => here);
  const ask = (op, extra = {}, source = 'app') => router.handle({ ...request, op, ...extra }, source, 'call');
  assert.equal((await ask('start')).error, 'STALE');
  assert.equal((await ask('begin')).ok, true);
  assert.equal((await ask('exec')).error, 'INVALID_PARAMS');
  assert.equal((await ask('start', {}, 'channel')).error, 'STALE');
  assert.equal((await ask('start', { nonce: 'cb'.repeat(16) })).error, 'STALE');
  assert.equal((await ask('start', { payload: [] })).error, 'INVALID_PARAMS');
  assert.equal((await ask('state', { seq: 2 })).ok, true);
  assert.equal((await ask('start', { seq: 2 })).error, 'INVALID_PARAMS');
  here = false;
  assert.equal((await ask('start', { seq: 3 })).error, 'STALE');
  assert.equal(used.length, 1);
  assert.equal(used[0][2].callId, 'call');
  // The page's app tool carries a call ID too. Only the page flag skips native dialogs for comments and edits.
  assert.equal(used[0][2].page, true);
  assert.equal(used[0][2].live(), false);
});

test('only a handshake is broadcast over the main channel, and closing invalidates an in-flight visit', async () => {
  const channel = pair();
  let leave;
  const held = new Promise((resolve) => { leave = resolve; });
  let started;
  const entered = new Promise((resolve) => { started = resolve; });
  const heard = [];
  let live;
  const router = new MulticaRouter({ run: async (op, data, ctx) => {
    live = ctx.live;
    if (op === 'test') { started(); await held; }
    return { ok: true, value: data.secret };
  } }, () => true, channel);
  const link = new MulticaLink({
    viewId: 'one',
    request(type, args) {
      heard.push({ type, ...args });
      return router.handle({ viewId: this.viewId, op: 'begin', ...args }, 'channel');
    },
  }, channel);
  const res = await link.request('detail', { secret: 'fictional body' });
  assert.deepEqual(res, { ok: true, value: 'fictional body' });
  assert.equal(heard.length, 1);
  assert.ok(!JSON.stringify(heard).includes('fictional body'));
  const pending = link.request('test');
  await entered;
  assert.equal(live(), true);
  link.close();
  assert.equal((await pending).error, 'STALE');
  assert.equal(live(), false);
  leave();
  assert.equal(router.pages.size, 0);
  assert.equal((await link.request('state')).error, 'STALE');
});

test('sidebar runs through the app-only tool; a missing receipt is never turned into a second task', async () => {
  const calls = [];
  const results = new Map();
  const host = { send: async (m) => { results.set(m.callId, m.result); } };
  const logic = new WorkbenchLogic(host, { postMessage: () => assert.fail('unexpected broadcast') }, { now: () => 10, wait: () => 0 });
  logic.hello('side', true);
  let attempts = 0;
  logic.board.run = async (op, payload, ctx) => {
    assert.equal(ctx.viewId, 'side');
    assert.ok(ctx.callId);
    if (op === 'start') attempts++;
    return { ok: true, privateDetail: 'Only in this response' };
  };
  const app = { async callServerTool({ name, arguments: args }, budget) {
    assert.equal(name, MULTICA_TOOL);
    assert.equal(budget.timeout, budget.maxTotalTimeout);
    if (args.op === 'start') assert.ok(budget.timeout > 90000);
    const callId = String(calls.push(args.op));
    await logic.onHostMessage({ type: 'tool-call', tool: name, callId, args });
    if (args.op === 'start') throw new Error('lost result');
    return results.get(callId);
  } };
  const link = new MulticaLink({ viewId: 'side', app });
  assert.equal((await link.request('detail')).privateDetail, 'Only in this response');
  assert.ok(!JSON.stringify(logic.news).includes('Only in this response'));
  assert.equal((await link.request('start')).error, 'DELIVERY_UNCERTAIN');
  assert.equal(attempts, 1);
  link.close();
  assert.deepEqual(calls, ['begin', 'detail', 'start', 'end']);
});

test('a lost reply to any write says that it may have happened', async () => {
  const link = new MulticaLink({ viewId: 'side', app: { async callServerTool({ arguments: args }) {
    if (args.op !== 'begin') throw new Error('lost result');
    return { structuredContent: { ok: true } };
  } } });
  const heard = {};
  for (const op of ['start', 'comment', 'create', 'edit', 'commentState', 'labels', 'subscribe', 'blocker', 'property', 'cliRun', 'rerun', 'cancelRun',
    'extensionRun', 'areaAct', 'areaRead', 'detail']) heard[op] = (await link.request(op)).error;
  assert.deepEqual(heard, { start: 'DELIVERY_UNCERTAIN', comment: 'COMMENT_UNCERTAIN', create: 'CREATE_UNCERTAIN', edit: 'EDIT_UNCERTAIN',
    commentState: 'EDIT_UNCERTAIN', labels: 'EDIT_UNCERTAIN', subscribe: 'EDIT_UNCERTAIN', blocker: 'EDIT_UNCERTAIN', property: 'EDIT_UNCERTAIN',
    cliRun: 'RUN_UNCERTAIN', rerun: 'RUN_UNCERTAIN', cancelRun: 'RUN_UNCERTAIN', extensionRun: 'RUN_UNCERTAIN',
    areaAct: 'EDIT_UNCERTAIN', areaRead: 'UNSUPPORTED', detail: 'UNSUPPORTED' });
});

test('only an explicit state retry reopens a failed handshake', async () => {
  const calls = [];
  const link = new MulticaLink({ viewId: 'preview', app: {
    async callServerTool({ arguments: args }) {
      calls.push(args.op);
      if (calls.length === 1) throw Error('offline');
      return { structuredContent: { ok: true, enabled: false } };
    },
  } });
  assert.equal((await link.request('state')).ok, false);
  assert.equal((await link.request('start')).ok, false);
  assert.deepEqual(calls, ['begin']);
  assert.equal((await link.request('state')).ok, true);
  assert.deepEqual(calls, ['begin', 'begin', 'state']);
  link.close();
});

test('ending a board wait makes a delayed result stale without replacing the visit', async () => {
  const channel = pair();
  let finish;
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const router = new MulticaRouter({ run: async op => {
    if (op !== 'search') return { ok: true };
    entered();
    return new Promise(resolve => { finish = resolve; });
  } }, () => true, channel);
  const link = new MulticaLink({
    viewId: 'test',
    request: (type, args) => router.handle({ viewId: 'test', op: 'begin', ...args }, 'channel'),
  }, channel);
  const search = link.request('search', { query: 'paper' });
  await started;
  assert.equal((await link.request('state')).ok, true);
  finish({ ok: true, items: [{ id: 'old' }] });
  assert.equal((await search).error, 'STALE');
  assert.equal((await link.request('state')).ok, true);
  link.close();
});

test('a change in an area reaches the other windows, a read none, and a lost sign-in ends their board as well', async () => {
  const told = [], replies = [];
  const router = new MulticaRouter({ run: async () => replies.shift() }, () => true, undefined, viewId => told.push(viewId));
  let seq = 0;
  const ask = (op, reply) => { replies.push(reply); return router.handle({ ...request, op, seq: ++seq }, 'app', 'call'); };
  await router.handle({ ...request, op: 'begin' }, 'app', 'call');
  const heard = async (op, reply) => { told.length = 0; await ask(op, reply); return told.length; };
  const no = error => ({ ok: false, error });
  assert.deepEqual([await heard('areaAct', { ok: true }), await heard('areaAct', no('EDIT_UNCERTAIN')), await heard('areaAct', no('REFUSED')), await heard('areaAct', no('NOT_ALLOWED'))], [1, 1, 0, 0]);
  assert.deepEqual([await heard('areaRead', { ok: true }), await heard('areaInfo', { ok: true }), await heard('areaRead', no('GONE')), await heard('areaRead', no('NOT_ALLOWED'))], [0, 0, 0, 0]);
  assert.deepEqual([await heard('areaRead', no('AUTH_REQUIRED')), await heard('areaAct', no('SCOPE_MISMATCH'))], [1, 1]);
});

test('the next request of a page ends its read of an area, never a change', async () => {
  const waits = {};
  const router = new MulticaRouter({ run: (op) => new Promise(resolve => { waits[op] = resolve; }) }, () => true);
  await router.handle({ ...request, op: 'begin' }, 'app', 'call');
  const ops = ['areaInfo', 'areaRead', 'areaAct', 'state'].map((op, i) => router.handle({ ...request, op, seq: i + 1 }, 'app', 'call'));
  for (const op of Object.keys(waits)) waits[op]({ ok: true, op });
  assert.deepEqual((await Promise.all(ops)).map(r => r.op || r.error), ['STALE', 'STALE', 'areaAct', 'state']);
});
