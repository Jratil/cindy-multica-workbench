// The search of a top bar: when its box is there, that it moves nothing and hides nothing that was found, and where the focus goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../helpers/minidom.js';
import { BarSearch, findsKey, searchBar } from '../../src/ui/searchbar.js';
import { copyKeyName, findKeyName, sendKeyName } from '../../src/ui/keys.js';
import { styles } from '../../scripts/build.mjs';

/**
 * A bar with a search over a page with a list and one button. `wide`: the field stands in the bar. `at` and `covered` are what is on show,
 * `list` is where the list begins, null when there is none.
 */
function stage({ wide = false, search = true, list = 58 } = {}) {
  const ui = openPage(), { doc } = ui, on = { at: 'list', covered: false, wide };
  const [bar, page] = ['header', 'div'].map((tag) => doc.createElement(tag));
  bar.innerHTML = search ? searchBar({ act: 'data-do', field: 'data-field="words" maxlength="9"', clears: 'empty', label: 'Find it', clear: 'Clear', cancel: 'Cancel' }) : '<b>none</b>';
  page.innerHTML = '<ul></ul><button type="button" id="inside">Inside</button>';
  doc.body.append(bar, page);
  const rects = { bar: { left: 60, top: 11, width: 300, height: 30 }, page: { left: 0, top: 52, width: 400, height: 600 }, list: { top: list } };
  bar.getBoundingClientRect = () => rects.bar;
  page.getBoundingClientRect = () => rects.page;
  page.children[0].getBoundingClientRect = () => rects.list;
  if (search) Object.defineProperty(bar.querySelector('.mc-find-box'), 'offsetHeight', { value: 40 });
  const finder = new BarSearch({ bar, page, place: () => on.at, covered: () => on.covered, list: () => (rects.list.top === null ? null : page.children[0]) });
  Object.defineProperty(finder, 'narrow', { get: () => !on.wide });
  const opener = bar.querySelector('.mc-find'), inside = page.querySelector('#inside');
  /** What of it can be seen: the box, the list in front of what was opened, the button pressed. */
  const seen = () => [bar.classList.contains('mc-find-out'), page.classList.contains('mc-finding'), opener.getAttribute('aria-expanded') === 'true'];
  /** What it did to the page: its classes, and the room for the box in the list. */
  const touched = () => [page.className, page.style['--find-room']];
  return { ...ui, on, bar, page, finder, opener, inside, seen, touched, rects, at: () => doc.activeElement, place: () => ['x', 'y', 'w'].map((k) => bar.style[`--find-${k}`]) };
}
const [SHUT, OUT] = [[false, false, false], [true, false, true]];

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

test('in a narrow bar it opens in a box over the top of the page, as wide as that, and does nothing to the page', () => {
  const o = stage(), { finder, seen } = o;
  finder.fit();
  assert.deepEqual(seen(), SHUT);
  o.inside.focus();
  assert.equal(finder.open(), true);
  assert.deepEqual([seen(), o.at() === finder.field, o.place(), o.touched()], [OUT, true, ['-52px', '47px', '384px'], ['', undefined]]);
  o.rects.page.width = 460;
  finder.fit();
  assert.equal(o.place()[2], '444px');
  finder.close();
  assert.deepEqual([seen(), o.at() === o.inside, o.touched()], [SHUT, true, ['', undefined]], 'the focus goes back to where it was');
});

test('what was found begins below the box: a list that starts under it leaves room, once there are words and only as long', () => {
  const type = ({ finder }, words) => { finder.field.value = words; finder.typed(); }, room = (o) => o.page.style['--find-room'];
  // The box ends 46 px below the top of the page, which is at 52.
  for (const [top, px] of [[58, '40px'], [92, '6px'], [97.5, '1px'], [98, undefined], [131.5, undefined], [null, undefined]]) {
    const o = stage({ list: top });
    o.finder.open();
    assert.equal(room(o), undefined, 'nothing moves before somebody types');
    type(o, 'la');
    assert.equal(room(o), px, String(top));
  }
  const o = stage(), { finder, on } = o;
  finder.open();
  type(o, ' ');
  assert.equal(room(o), undefined, 'a blank is no word');
  type(o, 'lamp');
  type(o, '');
  assert.equal(room(o), '0px', 'emptied, the list stands where it stood');
  type(o, 'lamp');
  o.rects.list.top = 131.5;
  finder.fit();
  assert.equal(room(o), '0px', 'another list, further down');
  o.rects.list.top = 58;
  finder.fit();
  finder.close();
  assert.equal(room(o), '40px', 'the words are still in it, and so is the box');
  finder.field.value = '';
  finder.close();
  assert.deepEqual([room(o), finder.out], ['0px', false]);
  type(o, 'lamp');
  on.wide = true;
  finder.fit();
  assert.equal(room(o), '0px', 'in the bar the field covers nothing');
  on.wide = false;
  finder.fit();
  assert.equal(room(o), '40px');
  finder.stop();
  assert.equal(room(o), '0px');
});

test('by its styles the box floats over the row of tabs and over nothing of the next one, and moves no part of the page', () => {
  const rules = [...styles().replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]);
  const of = (selector, name) => rules.filter(([at]) => at === selector).map(([, body]) => new RegExp(`(?:^|[;\\s])${name}: ?([^;]+)`).exec(body)?.[1]).find(Boolean), px = (...at) => parseFloat(of(...at));
  assert.equal(of('.mc-find-out .mc-find-box', 'position'), 'absolute');
  // What the search says on the page itself only chooses between the list and what is open, and brings a folded list.
  const touched = rules.filter(([selector]) => /\.mc-find(?:ing|-room)\b/.test(selector)).map(([selector, body]) => [selector.replace(/\s+/g, ' '), body.trim().replace(/;$/, '')]);
  assert.deepEqual(touched, [['.mc-panel:not(.mc-finding) .mc-list-hidden', 'grid-template-columns: minmax(0, 1fr)'], ['.mc-panel:not(.mc-finding) .mc-list-hidden > .mc-master', 'display: none'],
    ['.mc-split:not(.mc-selected) .mc-detail, .mc-panel:not(.mc-finding) .mc-selected .mc-master, .mc-finding .mc-detail', 'display: none']]);
  // The room is inside what scrolls, and keeps a row clear of the box that comes into sight by keyboard.
  const roomy = rules.filter(([, body]) => body.includes('--find-room'));
  assert.deepEqual(roomy.map(([selector]) => selector), ['.mc-master > .mc-scroll']);
  assert.deepEqual([of('.mc-master > .mc-scroll', 'padding-top'), of('.mc-master > .mc-scroll', 'scroll-padding-top')], ['var(--find-room, 0px)', 'calc(12px + var(--find-room, 0px))']);
  // 6 px below the bar begins the box; the tabs are one line of 13 px text with their padding, twice.
  const box = [6, 6 + 2 * px('.mc-find-out .mc-find-box', 'padding') + px('.mc-find-out .mc-find-field', 'height')], tabs = px('.mc-list-head', 'padding');
  const under = tabs + 13 * 1.5 + 2 * px('.mc-seg button', 'padding') + 2 * px('.mc-seg', 'padding');
  assert.ok(box[0] < tabs && box[1] > under && box[1] < under + px('.mc-list-head', 'gap'), `the box ${box.join('–')}, the tabs ${tabs}–${under}`);
});

test('a wide bar has the field: no box, and the focus goes back all the same', () => {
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
  assert.deepEqual(seen(), [true, true, true]);
  finder.close();
  assert.deepEqual(seen(), SHUT);
});

test('in a wide bar no box says that somebody searches: the list is in front for the words alone, and the search goes on without them', () => {
  const o = stage({ wide: true }), { finder, seen, on } = o, type = (words) => { finder.field.value = words; finder.typed(); return seen()[1]; };
  on.covered = true;
  o.inside.focus();
  finder.open();
  assert.deepEqual([seen(), o.at() === finder.field], [SHUT, true], 'what was opened stays until something is typed');
  assert.deepEqual(['l', 'la', '', 'l', ' '].map(type), [true, true, false, true, false]);
  assert.deepEqual([finder.on, seen()], [true, SHUT]);
  type('la');
  // The window gets narrow, with nothing typed as well: the box is there, and the list with it.
  on.wide = false;
  finder.fit();
  assert.deepEqual(seen(), [true, true, true]);
  assert.equal(type(''), true);
  on.wide = true;
  finder.fit();
  assert.deepEqual(seen(), SHUT);
  type('la');
  finder.leave();
  finder.fit();
  assert.deepEqual(seen(), SHUT, 'one that was found is on show, the words still in the field');
  assert.equal(type('l'), true, 'other words bring the list again');
  finder.field.value = '';
  finder.close();
  assert.deepEqual([seen(), finder.on], [SHUT, false]);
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
