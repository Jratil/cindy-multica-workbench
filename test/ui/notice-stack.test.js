import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../helpers/minidom.js';
import { NoticeStack } from '../../src/ui/notice-stack.js';

function setup(t, extra = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const { doc, click } = openPage();
  const host = doc.createElement('section');
  doc.body.append(host);
  const stack = new NoticeStack({ host, closeLabel: '关闭', ...extra });
  t.after(() => stack.dispose());
  return { stack, host, doc, click, add: (title, kind = 'success') => stack.show({ title, kind }),
    names: () => stack.rows.map(n => n.title), tick: n => t.mock.timers.tick(n) };
}

test('very recent results are visible together and duplicates refresh only their own clock', t => {
  const { stack, add, names, tick } = setup(t);
  add('A');
  add('B', 'info');
  add('C');
  tick(1800);
  add('A');
  assert.deepEqual(names(), ['A', 'B', 'C']);
  assert.equal(stack.rows[0].badge.textContent, '×2');
  tick(400);
  assert.deepEqual(names(), ['A', 'B']);
  tick(1800);
  assert.deepEqual(names(), []);
  assert.equal(stack.live.textContent, '');
});

test('trim old results without displacing a focused action; no backlog on growth', t => {
  const { stack, add, names, doc } = setup(t);
  add('A'); add('B'); add('C');
  const focus = stack.rows[0].button;
  focus.focus();
  add('D');
  assert.deepEqual(names(), ['A', 'C', 'D']);
  let width = 320;
  Object.defineProperty(stack.layer, 'clientWidth', { get: () => width });
  stack.trim();
  assert.deepEqual(names(), ['A', 'D']);
  width = 200;
  stack.trim();
  assert.deepEqual(names(), ['A']);
  assert.equal(doc.activeElement, focus);
  width = 600;
  stack.trim();
  assert.deepEqual(names(), ['A']);
});

test('pointer, focus and tab visibility independently pause a single notice', t => {
  const { stack, add, names, tick, doc } = setup(t);
  add('A'); add('B');
  const row = stack.rows[0];
  tick(1600);
  row.node.dispatchEvent({ type: 'pointerenter', pointerType: 'mouse' });
  row.button.focus();
  tick(700);
  assert.deepEqual(names(), ['A']);
  doc.visibilityState = 'hidden';
  stack.onVisibility();
  row.node.dispatchEvent({ type: 'pointerleave' });
  row.button.blur();
  tick(3000);
  assert.deepEqual(names(), ['A']);
  doc.visibilityState = 'visible';
  stack.onVisibility();
  tick(599);
  assert.deepEqual(names(), ['A']);
  tick(1);
  assert.deepEqual(names(), []);
});

test('a background view can keep an active close button without delivering focusin', t => {
  const { stack, doc, add, names } = setup(t);
  add('A'); add('B'); add('C');
  const active = stack.rows[0].button;
  doc.activeElement = active;
  add('D');
  assert.deepEqual(names(), ['A', 'C', 'D']);
  assert.equal(doc.activeElement, active);
  assert.ok(active.isConnected);
});

test('dismiss the middle row, preserve focus locally and restore only on the last dismissal', t => {
  let restored = 0;
  const { stack, add, names, doc, click } = setup(t, { restore: () => restored++ });
  add('A'); add('B'); add('C');
  click(stack.rows[1].button);
  assert.deepEqual(names(), ['A', 'C']);
  assert.equal(doc.activeElement, stack.rows[1].button);
  click(stack.rows[1].button);
  assert.equal(doc.activeElement, stack.rows[0].button);
  assert.equal(restored, 0);
  click(stack.rows[0].button);
  assert.equal(restored, 1);
});

test('only short results enter the stack and titles are treated as plain text', t => {
  const { stack, add, names } = setup(t);
  for (const k of ['warn', 'uncertain', 'undo', 'confirm', 'error']) add('A', k);
  add('<b>example</b>');
  assert.deepEqual(names(), ['<b>example</b>']);
  assert.equal(stack.layer.querySelector('b'), null);
  stack.clear();
  add('B');
  assert.deepEqual(names(), ['B']);
});

test('closing revokes the instance before releasing placement and blocks late callbacks on reopen', t => {
  let released = 0;
  const { stack, add, doc, host, tick } = setup(t, {
    locate: () => () => { released++; add('late'); },
  });
  const before = doc.listeners.length;
  add('old');
  const oldButton = stack.rows[0].button;
  oldButton.focus();
  stack.dispose(); stack.dispose();
  assert.equal(released, 1);
  assert.equal(doc.listeners.length, before - 1);
  assert.equal(host.children.length, 0);
  const next = new NoticeStack({ host, closeLabel: '关闭' });
  t.after(() => next.dispose());
  next.show({ kind: 'info', title: 'new' });
  oldButton.click();
  add('stale');
  tick(2200);
  assert.equal(stack.rows.length, 0);
  assert.equal(next.rows[0].title, 'new');
  assert.equal(host.querySelectorAll('.co-notice').length, 1);
});

test('a fading row cannot be activated or outlive its window, even with a late finish', async t => {
  const { stack, doc, add, click, host } = setup(t);
  const create = doc.createElement;
  let finish;
  doc.createElement = tag => {
    const node = create(tag);
    node.animate = () => ({ cancel() {}, finished: new Promise(resolve => { finish = resolve; }) });
    return node;
  };
  stack.layer.animate = () => {};
  add('A');
  click(stack.rows[0].button);
  assert.equal(stack.fading.node.inert, true);
  assert.equal(stack.fading.node.getAttribute('aria-hidden'), 'true');
  const late = finish;
  stack.setReduced(true);
  assert.equal(stack.layer.children.length, 0);
  add('B');
  late();
  await Promise.resolve();
  assert.equal(stack.rows[0].title, 'B');
  stack.setReduced(false);
  click(stack.rows[0].button);
  stack.dispose();
  finish();
  await Promise.resolve();
  assert.equal(host.children.length, 0);
});

test('clearing focused notifications hands keyboard control to the warning or the original action', t => {
  const { stack, doc, host, add } = setup(t);
  const trigger = doc.createElement('button');
  const warning = doc.createElement('button');
  host.append(trigger, warning);
  stack.restore = () => trigger.focus();
  add('old');
  stack.rows[0].button.focus();
  stack.clear(() => warning.focus());
  assert.equal(doc.activeElement, warning);
  assert.equal(stack.rows.length, 0);
  add('other');
  stack.clear();
  assert.equal(doc.activeElement, warning, 'no active notice: leave outside focus alone');
  add('new');
  stack.rows[0].button.focus();
  stack.clear();
  assert.equal(doc.activeElement, trigger);
});

test('disposing a focused stack leaves window-level focus restoration to the owner', t => {
  let restored = 0;
  const { stack, add } = setup(t, { restore: () => restored++ });
  add('pending');
  stack.rows[0].button.focus();
  stack.dispose();
  assert.equal(restored, 0);
});
