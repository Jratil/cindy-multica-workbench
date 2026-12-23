// The page's movements (src/ui/motion.js), on elements that note what animate() is asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOTION, playMotion, stopMotion } from '../../src/ui/motion.js';

function el() {
  const calls = [];
  return { calls, animate(keyframes, timing) { const a = { keyframes, timing, onfinish: null, oncancel: null }; calls.push(a); return a; } };
}
const FADE = [{ opacity: 0 }, { opacity: 1 }];

test('stopping the owner also stops what moves elsewhere for it, and cleans up once', () => {
  const layer = el(), owner = el(), child = el();
  layer.contains = (node) => node === owner;
  let n = 0;
  const move = playMotion(child, FADE, MOTION.panelPage, { owner, done: () => n++ });
  stopMotion(layer);
  move.oncancel();
  move.onfinish();
  assert.equal(n, 1);
});

test('a new movement of the same element ends the one before, whose late end changes nothing', () => {
  const box = el(), ended = [];
  const first = playMotion(box, FADE, MOTION.panelPage, { done: () => ended.push('first') });
  const second = playMotion(box, FADE, MOTION.panelPage, { done: () => ended.push('second') });
  assert.deepEqual(ended, ['first']);
  first.oncancel();
  assert.deepEqual(ended, ['first']);
  second.onfinish();
  assert.deepEqual(ended, ['first', 'second']);
});

test('with reduced motion, or where nothing can animate, only the end is told', () => {
  const box = el();
  let n = 0;
  const done = () => n++;
  assert.equal(playMotion(box, FADE, MOTION.panelPage, { reduced: true, done }), null);
  assert.equal(playMotion({}, FADE, MOTION.panelPage, { done }), null);
  assert.equal(playMotion(null, FADE, MOTION.panelPage, { done }), null);
  box.animate = () => { throw new TypeError('unsupported'); };
  assert.equal(playMotion(box, FADE, MOTION.panelPage, { done }), null);
  assert.deepEqual([n, box.calls.length], [4, 0]);
});
