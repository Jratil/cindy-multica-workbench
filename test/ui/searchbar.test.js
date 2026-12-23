// The search of a top bar: when its box is there, what it leaves in sight, and where the focus goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../helpers/minidom.js';
import { BarSearch, findsKey, searchBar } from '../../src/ui/searchbar.js';
import { copyKeyName, findKeyName, sendKeyName } from '../../src/ui/keys.js';

/** A bar with a search over a page with one button. `wide`: the field stands in the bar. `at` and `covered` are what is on show. */
function stage({ wide = false, search = true } = {}) {
  const ui = openPage(), { doc } = ui, on = { at: 'list', covered: false, wide };
  const [bar, page] = ['header', 'div'].map((tag) => doc.createElement(tag));
  bar.innerHTML = search ? searchBar({ act: 'data-do', field: 'data-field="words" maxlength="9"', clears: 'empty', label: 'Find it', clear: 'Clear', cancel: 'Cancel' }) : '<b>none</b>';
  page.innerHTML = '<button type="button" id="inside">Inside</button>';
  doc.body.append(bar, page);
  const rects = { bar: { left: 60, top: 11, width: 300, height: 30 }, page: { left: 0, top: 52, width: 400, height: 600 } };
  bar.getBoundingClientRect = () => rects.bar;
  page.getBoundingClientRect = () => rects.page;
  const finder = new BarSearch({ bar, page, place: () => on.at, covered: () => on.covered });
  Object.defineProperty(finder, 'narrow', { get: () => !on.wide });
  const opener = bar.querySelector('.mc-find'), inside = page.querySelector('#inside');
  /** What of it can be seen: the box, the room for it on the page, the list in front of what was opened, the button pressed. */
  const seen = () => [bar.classList.contains('mc-find-out'), page.classList.contains('mc-find-room'), page.classList.contains('mc-finding'), opener.getAttribute('aria-expanded') === 'true'];
  return { ...ui, on, bar, page, finder, opener, inside, seen, rects, at: () => doc.activeElement, place: () => ['x', 'y', 'w'].map((k) => bar.style[`--find-${k}`]) };
}
const [SHUT, OUT] = [[false, false, false, false], [true, true, false, true]];

test('⌘F and Ctrl+F open the search, ⌘K and Ctrl+K as well; nothing else does', () => {
  const key = (k, more) => findsKey({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...more });
  assert.deepEqual(['f', 'F', 'k', 'K'].flatMap((k) => [key(k, { metaKey: true }), key(k, { ctrlKey: true })]), Array(8).fill(true));
  assert.deepEqual([key('f'), key('f', { metaKey: true, shiftKey: true }), key('f', { ctrlKey: true, altKey: true }), key('g', { metaKey: true }), key('', { metaKey: true }), findsKey({ metaKey: true })], Array(6).fill(false));
  assert.deepEqual(['MacIntel', 'iPhone', 'iPad', 'darwin', 'Win32', 'Linux x86_64', ''].map((p) => findKeyName(p)), ['⌘F', '⌘F', '⌘F', '⌘F', 'Ctrl+F', 'Ctrl+F', 'Ctrl+F']);
  // The others go by the same keyboard: sending in a sentence and on a key of its own, and copying.
  assert.deepEqual(['MacIntel', 'Win32'].map((p) => [sendKeyName(false, p), sendKeyName(true, p), copyKeyName(p)]), [['⌘↵', '⌘ ↵', '⌘C'], ['Ctrl+↵', 'Ctrl+↵', 'Ctrl+C']]);
});

test('its parts say what they do, in the attribute the page goes by', () => {
  const { bar, finder, opener } = stage(), { field } = finder;
  assert.deepEqual([...bar.querySelectorAll('button')].map((b) => [b.dataset.do, b.hidden]), [['find', false], ['empty', true], ['find-end', false]]);
  assert.deepEqual([field.dataset.field, field.getAttribute('maxlength'), field.getAttribute('placeholder'), field.getAttribute('aria-label')], ['words', '9', 'Find it', 'Find it']);
  assert.match(opener.getAttribute('title'), /^Find it \((⌘F|Ctrl\+F)\)$/);
});

test('in a narrow bar it opens in a box the width of the page, right under the bar, and the page makes room', () => {
  const o = stage(), { finder, seen } = o;
  finder.fit();
  assert.deepEqual(seen(), SHUT);
  o.inside.focus();
  assert.equal(finder.open(), true);
  assert.deepEqual([seen(), o.at() === finder.field, o.place()], [OUT, true, ['-52px', '49px', '384px']]);
  o.rects.page.width = 460;
  finder.fit();
  assert.equal(o.place()[2], '444px');
  finder.close();
  assert.deepEqual([seen(), o.at() === o.inside], [SHUT, true], 'the focus goes back to where it was');
});

test('a wide bar has the field: no box, no room, and the focus goes back all the same', () => {
  const o = stage({ wide: true });
  o.inside.focus();
  o.finder.field.value = 'ab';
  assert.equal(o.finder.open(), true);
  assert.deepEqual([o.seen(), o.at() === o.finder.field, o.finder.field.selected], [SHUT, true, [0, 2]], 'the words before are ready to be typed over');
  o.finder.open();
  o.finder.close();
  assert.ok(o.at() === o.inside);
  // The window gets narrow while somebody searches, and wide again.
  o.finder.open();
  o.on.wide = false;
  o.finder.fit();
  assert.deepEqual(o.seen(), OUT);
  o.on.wide = true;
  o.finder.fit();
  assert.deepEqual(o.seen(), SHUT);
});

test('opened by its button, the focus goes back to it; to the page when neither is there; and is left alone where it went meanwhile', () => {
  const o = stage(), { finder } = o;
  o.click(o.opener);
  finder.open();
  finder.close();
  assert.ok(o.at() === o.opener);
  o.inside.focus();
  finder.open();
  o.inside.remove();
  o.opener.hidden = true;
  o.page.setAttribute('tabindex', '-1');
  finder.close();
  assert.ok(o.at() === o.page);
  o.page.innerHTML = '<button type="button" id="other">Other</button>';
  finder.open();
  o.page.children[0].focus();
  finder.close();
  assert.ok(o.at() === o.page.children[0]);
});

test('while words are in it the box stays, with nobody in it as well, until something opened from the list is in front', () => {
  const o = stage(), { finder, seen, on } = o;
  finder.open();
  finder.field.value = 'lamp';
  finder.typed();
  finder.leave();
  on.covered = true;
  finder.fit();
  assert.deepEqual(seen(), SHUT, 'the issue is on show');
  on.covered = false;
  finder.fit();
  assert.deepEqual(seen(), OUT, 'back at the list, with what was searched for');
  finder.field.value = '';
  finder.typed();
  assert.deepEqual(seen(), OUT, 'emptied by hand, it is still being typed in');
  finder.close();
  assert.deepEqual(seen(), SHUT);
});

test('searching from something that stands over the list shows the list; closing it, what was there', () => {
  const o = stage(), { finder, seen, on } = o;
  on.covered = true;
  finder.open();
  assert.deepEqual(seen(), [true, true, true, true]);
  finder.close();
  assert.deepEqual(seen(), SHUT);
  // In a wide bar over a page with room for one of the two: from the first letter on.
  on.wide = true;
  finder.field.focus();
  assert.deepEqual(seen(), SHUT);
  finder.field.value = 'l';
  finder.typed();
  assert.deepEqual(seen(), [false, false, true, false]);
});

test('the search of one page does not go on on the next, and a page without one has none', () => {
  const o = stage(), { finder, on } = o;
  finder.open();
  on.at = 'agents';
  finder.fit();
  assert.deepEqual([o.seen(), finder.on], [SHUT, false]);
  const none = stage({ search: false });
  none.finder.fit();
  assert.deepEqual([none.finder.open(), none.finder.out, none.finder.on], [false, false, false]);
});

test('it follows the width of the bar as long as the page is there', () => {
  const o = stage(), eyes = [];
  o.win.ResizeObserver = class { constructor(cb) { Object.assign(this, { cb, on: [] }); eyes.push(this); } observe(el) { this.on.push(el); } disconnect() { this.on = []; } };
  o.finder.start();
  assert.deepEqual([eyes.length, eyes[0].on[0] === o.bar], [1, true]);
  o.finder.open();
  o.on.wide = true;
  eyes[0].cb();
  assert.deepEqual(o.seen(), SHUT);
  o.on.wide = false;
  eyes[0].cb();
  assert.deepEqual(o.seen(), OUT);
  o.finder.stop();
  assert.deepEqual([eyes[0].on.length, o.seen().slice(0, 2), o.finder.on], [0, [false, false], false]);
  delete o.win.ResizeObserver;
  o.finder.start();
});
