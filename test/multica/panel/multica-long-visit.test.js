// The window can stay open for hours: what it keeps does not grow with the issues seen, it asks for
// nothing by itself, and closing it leaves nothing behind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../helpers/minidom.js';
import { emptyWindow, framed } from './framed.js';

const caps = Object.fromEntries(['list', 'search', 'get', 'comments', 'commentStdin', 'reply', 'runs', 'rerun', 'usage'].map(k => [k, true]));
const connection = { id: 'a', name: 'Island', workspace: 'Coast', user: 'Lee', api: 'https://api.test', web: 'https://board.test', profile: 'island', capabilities: caps };
const row = i => ({ id: 'i' + i, key: 'DEMO-' + i, title: 'Number ' + i, mine: true, project: 'Web', status: 'todo', priority: 'high' });
const next = () => new Promise(resolve => setImmediate(resolve));

/** `visit()` opens the window as the page does. */
function board(answers = {}) {
  const page = openPage(), root = emptyWindow(page.doc), requests = [];
  const replies = {
    state: () => ({ enabled: true, active: 'a', connections: [structuredClone(connection)], bindings: [], areas: [] }), list: () => ({ items: [row(1), row(2)], hasMore: false }),
    detail: ({ issueId }) => ({ partial: false, issue: { ...row(issueId.slice(1)), body: 'Text' }, comments: [{ id: 'c1', author: 'Kai', kind: 'member', body: 'Hello', created: '2026-03-01T00:00:00Z' }], commentCount: 1, available: ['activity'] }),
    section: () => ({ rows: [] }), usage: () => ({ usage: { input: 1, output: 1, total: 2 } }),
    runs: ({ issueId }) => ({ runs: [{ id: 'r' + issueId, agent: 'Bot', status: 'done', started: '2026-03-01T00:00:00Z' }] }), ...answers,
  };
  const count = () => [page.doc, page.win, page.doc.body, ...page.doc.body.querySelectorAll('*')].reduce((n, el) => n + el.listeners.length, 0);
  return { ...page, root, requests, count, nodes: () => page.doc.querySelectorAll('*').length, async visit() {
    const { panel } = framed(page.doc, { reduced: true, request: async (op, payload) => {
      requests.push(op);
      return replies[op] ? { ok: true, ...replies[op](payload) } : { ok: false, error: 'UNSUPPORTED' };
    } }, root);
    const quiet = async () => { for (let i = 0, calm = 0; i < 200 && calm < 4; i++) { await next(); calm = panel.busy || panel.queued ? 0 : calm + 1; } };
    await panel.open();
    await quiet();
    return { panel, issue: async i => { await panel.openDetail(row(i)); await quiet(); } };
  } };
}

test('the runs of the last forty issues are kept, and of an older one while the end of its rerun is not known', async () => {
  const o = board({ rerun: () => ({ ok: false, error: 'RUN_UNCERTAIN' }) });
  const { panel, issue } = await o.visit();
  await issue(1);
  await panel.rerun();
  await next();
  assert.equal(panel.runData.get('i1').uncertain, true);
  for (let i = 2; i <= 60; i++) await issue(i);
  assert.equal(panel.runData.size, 40);
  assert.deepEqual(['i1', 'i2', 'i21', 'i22', 'i60'].map(id => panel.runData.has(id)), [true, false, false, true, true]);
  assert.equal(panel.runData.get('i60').runs.length, 1);
  // One that went is read again on the way back.
  const read = o.requests.filter(op => op === 'runs').length;
  await issue(2);
  assert.equal(o.requests.filter(op => op === 'runs').length, read + 1);
  assert.equal(panel.runData.get('i2').runs.length, 1);
  panel.close();
});

test('of the comment boxes only those with something in them are kept', async () => {
  const o = board();
  const { panel, issue } = await o.visit();
  const box = () => o.root.querySelector('[data-field="comment-body"]');
  await issue(1);
  box().focus();
  o.put(box(), 'To be continued');
  await issue(2);
  panel.replyTo(0);
  for (let i = 3; i <= 20; i++) await issue(i);
  assert.deepEqual([...panel.composers.keys()], ['i1', 'i2', 'i20']);
  await issue(1);
  assert.equal(box().value, 'To be continued');
  await issue(2);
  assert.equal(panel.composers.get('i2').replyTo.id, 'c1');
  panel.close();
});

test('an open window asks for nothing by itself, however long it stays, also when the page is hidden and shown again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const o = board();
  const { panel, issue } = await o.visit();
  await issue(1);
  o.requests.length = 0;
  for (const state of ['visible', 'hidden', 'visible']) {
    o.doc.visibilityState = state;
    o.fire(o.doc, 'visibilitychange');
    o.fire(o.win, 'focus');
    for (let i = 0; i < 60; i++) { t.mock.timers.tick(30000); await next(); }
  }
  assert.deepEqual(o.requests, []);
  panel.close();
});

test('closing the window leaves no element and no listener behind, however often it was opened', async () => {
  const o = board();
  const before = [o.nodes(), o.count()];
  for (let i = 0; i < 5; i++) {
    const { panel, issue } = await o.visit();
    await issue(1);
    await issue(2);
    assert.ok(o.nodes() > before[0] && o.count() > before[1]);
    panel.close();
    assert.deepEqual([o.nodes(), o.count()], before);
  }
});

test('the listeners of an open window do not grow with what it shows', async () => {
  const some = Array.from({ length: 60 }, (_, i) => row(i + 1));
  const counted = [];
  for (const items of [some.slice(0, 5), some]) {
    const o = board({ list: () => ({ items, hasMore: false }) });
    const { panel, issue } = await o.visit();
    await issue(1);
    counted.push(o.count());
    panel.close();
  }
  assert.equal(counted[0], counted[1]);
});
