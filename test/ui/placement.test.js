// Where a tip goes (src/ui/placement.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeTip } from '../../src/ui/placement.js';

test('a tip stays inside the window, off what it belongs to, with its pointer over that', () => {
  const tip = { w: 280, h: 104 };
  for (const view of [{ w: 400, h: 800 }, { w: 1200, h: 620 }]) {
    for (const x of [10, view.w / 2, view.w - 90]) {
      for (const y of [10, 300, view.h - 40]) {
        for (const prefer of ['below', 'above']) {
          const anchor = { x, y, w: 80, h: 26 }, p = placeTip({ anchor, tip, view, prefer }), where = JSON.stringify([view, anchor, prefer]);
          assert.ok(p.x >= 8 && p.x + tip.w <= view.w - 8, 'x ' + where);
          assert.ok(p.y >= 0 && p.y + tip.h <= view.h, 'y ' + where);
          assert.ok(p.y >= y + 26 || p.y + tip.h <= y, 'covers it ' + where);
          assert.ok(p.arrow >= 12 && p.arrow <= tip.w - 12 && p.x + p.arrow >= x - 1 && p.x + p.arrow <= x + 81, 'pointer ' + where);
        }
      }
    }
  }
});

test('it goes to the side asked for, and to the other one where there is no room', () => {
  const at = (y, prefer) => placeTip({ anchor: { x: 100, y, w: 120, h: 20 }, tip: { w: 160, h: 30 }, view: { w: 800, h: 900 }, prefer }).side;
  assert.deepEqual([at(300), at(870), at(300, 'above'), at(10, 'above')], ['below', 'above', 'above', 'below']);
});
