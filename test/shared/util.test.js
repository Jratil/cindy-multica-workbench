import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAgo, formatDuration, isObj } from '../../src/shared/util.js';

test('lengths of time in both languages', () => {
  const MIN = 60_000;
  assert.deepEqual([30_000, 5 * MIN, 65 * MIN, 120 * MIN, 49 * 60 * MIN, -1, NaN].map((ms) => formatDuration(ms)), ['不到 1 分钟', '5 分钟', '1 小时 5 分钟', '2 小时', '2 天', '', '']);
  assert.deepEqual([30_000, 5 * MIN, 65 * MIN, 120 * MIN, 49 * 60 * MIN].map((ms) => formatDuration(ms, 'en')), ['under a minute', '5 min', '1 h 5 min', '2 h', '2 d']);
});

test('how long ago something was, a clock that runs ahead included', () => {
  const now = 1e9;
  assert.deepEqual([now - 10, now + 5000, now - 600_000, 0].map((ts) => formatAgo(ts, now)), ['刚刚', '刚刚', '10 分钟前', '']);
  assert.deepEqual([now - 10, now - 600_000].map((ts) => formatAgo(ts, now, 'en')), ['just now', '10 min ago']);
});

test('an object is neither an array nor nothing', () => {
  assert.deepEqual([{}, [], null, undefined, 'x', 0].map(isObj), [true, false, false, false, false, false]);
});
