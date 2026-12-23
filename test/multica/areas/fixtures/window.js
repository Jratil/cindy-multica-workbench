// The panel on the made-up board (board.js), with what a person does to it: the same markup and events as in the page,
// without a browser. Text comes back as somebody reads it, and elements by a few words, never as a whole page.
import { openPage } from '../../../helpers/minidom.js';
import { MulticaPanel } from '../../../../src/multica/panel/panel.js';
import { AreaPage } from '../../../../src/multica/areas/page.js';
import { areaBoard } from './board.js';

export const next = () => new Promise((resolve) => setImmediate(resolve));
/** Lets everything that is on its way come to an end. */
export const settle = async (n = 30) => { for (let i = 0; i < n; i++) await next(); };

/** Text as it is read: each run of text apart from the next. */
export const text = (el) => {
  const parts = [], walk = (n) => (n.childNodes ? n.childNodes.forEach(walk) : parts.push(n.data));
  if (el) walk(el);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
};
export const label = (el) => el?.getAttribute('aria-label');
/** An element in a few words. */
export const nameOf = (el) => (el ? [el.dataset?.mc || el.dataset?.field || el.className || el.tagName, el.dataset?.key || el.dataset?.i].filter(Boolean).join(' ') : String(el));

/**
 * An IntersectionObserver that sees what the test says: `eyes.look(el => …)` tells every observer what is in sight now.
 * Put into the page with `mount({ eyes })`.
 */
export function makeEyes() {
  const eyes = { all: [], sees: () => true };
  eyes.Observer = class {
    constructor(fn) { Object.assign(this, { fn, targets: new Map(), ended: false }); eyes.all.push(this); }
    observe(el) { if (!this.targets.has(el)) { this.targets.set(el, undefined); queueMicrotask(() => this.look()); } }
    unobserve(el) { this.targets.delete(el); }
    disconnect() { this.targets.clear(); this.ended = true; }
    look() {
      const entries = [];
      for (const [target, was] of this.targets) {
        const isIntersecting = target.isConnected && !!eyes.sees(target);
        if (isIntersecting === was) continue;
        this.targets.set(target, isIntersecting);
        entries.push({ target, isIntersecting });
      }
      if (entries.length && !this.ended) this.fn(entries);
    }
  };
  eyes.look = async (sees) => {
    if (sees) eyes.sees = sees;
    for (const x of eyes.all) if (!x.ended) x.look();
    await settle();
  };
  return eyes;
}

/**
 * The columns of a page as its styles have them: what is hidden is not on show, says nothing of how far it is scrolled and cannot be
 * scrolled. One column under 720 px, with the list or what is open, or with `folded` two of them and the list folded beside what is open.
 * `field`: the bar has room for the field of the search, as it has from 500 px on. `without`: what else the styles hide.
 */
export function columns(ui, t, { folded = false, field = folded, without = '' } = {}) {
  const proto = Object.getPrototypeOf(ui.root), shows = Object.getOwnPropertyDescriptor(proto, 'shows'), tops = new WeakMap();
  const hides = (split, front) => (folded ? split.contains('mc-list-hidden') && !front && '.mc-master' : split.contains('mc-selected') && !front ? '.mc-master' : '.mc-detail');
  const hidden = (el) => {
    const split = el.closest('.mc-split'), column = split && hides(split.classList, !!split.closest('.mc-finding'));
    return (!!column && !!el.closest(column)) || (!!without && !!el.closest(without));
  };
  Object.defineProperty(proto, 'shows', { configurable: true, get() { return shows.get.call(this) && !hidden(this); } });
  Object.defineProperty(proto, 'scrollTop', { configurable: true, get() { return (this.shows && tops.get(this)) || 0; }, set(v) { if (this.shows) tops.set(this, v); } });
  const begin = (el) => { delete el.scrollTop; el.childNodes?.forEach(begin); };
  begin(ui.root);
  Object.defineProperty(ui.panel.finder, 'narrow', { value: !field });
  t.after(() => { Object.defineProperty(proto, 'shows', shows); delete proto.scrollTop; });
  return ui;
}

/** The panel with one of its pages open. `views`: other views than the real ones, `eyes`: see above, `page` '': no page of the areas yet. */
export async function mount({ board = areaBoard(), lang = 'zh', eyes = null, page = 'agents', id = '', views = null, ...options } = {}) {
  const ui = openPage(), { doc } = ui;
  if (eyes) ui.win.IntersectionObserver = eyes.Observer;
  const root = doc.createElement('div'), bar = doc.createElement('div');
  doc.body.append(bar, root);
  // Who listened to the page before the panel was there.
  const heard = [doc, ui.win, root, bar].map((x) => x.listeners.length);
  const panel = new MulticaPanel({ root, bar, lang, changed() {}, invalidateRead() {}, onPlace() {}, request: board.request, ...options });
  if (views) panel.areas = new AreaPage(panel, panel.areas.kit, views);
  const all = (sel) => [...bar.querySelectorAll(sel), ...root.querySelectorAll(sel)], find = (sel) => all(sel)[0] || null;
  const press = async (el, why = '') => {
    if (!el) throw new Error('nothing to press: ' + why);
    ui.click(el);
    await settle();
  };
  const said = (sel) => all(sel).map(text);
  Object.assign(ui, {
    board, panel, root, bar, all, find, heard, text: said,
    areas: panel.areas, at: () => nameOf(doc.activeElement),
    /** Presses the control with these words on it, or with this name for whoever hears the page. */
    press: async (words, within = '') => press(all((within && within + ' ') + 'button').find((el) => el.shows && [text(el), el.getAttribute('aria-label')].includes(words)), `${within} ${words}`),
    tap: async (sel) => press(find(sel), sel),
    row: async (name) => press(all('[data-mc="ar-row"]').find((el) => text(el.querySelector('b')) === name), name),
    key: async (key, more) => { const ev = ui.type1(key, more); await settle(); return ev; },
    type: async (name, value) => {
      const el = find(`[data-field="${name}"]`);
      if (!el) throw new Error('no field ' + name);
      el.focus();
      el.select();
      ui.put(el, value);
      await settle(3);
      return el;
    },
    choose: async (name, value) => { const el = find(`[data-field="${name}"]`); el.focus(); el.value = value; ui.fire(el, 'change'); await settle(3); },
    menu: () => all('.mc-pop [role]').filter((el) => ['menuitem', 'option', 'menuitemcheckbox'].includes(el.getAttribute('role'))).map((el) => text(el)),
    pick: async (words) => press(all('.mc-pop [role]').find((el) => el.tagName === 'BUTTON' && text(el).replace(/ ✓$/, '') === words), 'in the menu: ' + words),
    chip: (i) => press(all('.mc-statebar button')[i], 'chip ' + i),
    rows: () => all('.ar-list li').map((el) => text(el)), names: () => said('[data-mc="ar-row"] b'), current: () => said('.ar-hl h3')[0],
    /** The lines of a section, or of a flat page. */
    lines: (at) => said(at ? `[data-at="${at}"] .ar-line` : '.ar-main .ar-line'), buttons: (within) => all(within + ' button').map((el) => text(el) || label(el)),
    sections: () => all('.ar-sec h4').map((el) => text(el)), section: (title) => all('.ar-sec').find((el) => text(el.querySelector('h4')).startsWith(title)) || null,
    facts: () => Object.fromEntries(all('.ar-fact').map((el) => [text(el.querySelector('.ar-k')), text(el.querySelector('.ar-v'))])),
    /** The line that the question on show stands below. */
    asked: () => { const q = find('.mc-confirm'), all = [...q?.parentNode.children || []]; return text(all[all.indexOf(q) - 1]?.querySelector('.ar-text')); },
    chips: () => said('.mc-statebar .mc-pill'), message: () => said('.co-note-message, .co-notice-title').join(' | '),
    sent: () => board.asked.filter(([op]) => op === 'areaAct').map(([, p]) => [p.act, ...(p.sub ? [p.sub] : []), p.values]),
    last: () => ui.sent().at(-1),
  });
  ui.type1 = openPageKey(ui);
  await panel.open();
  await settle();
  board.took();
  if (page) {
    panel.areas.open(page, id);
    await settle();
  }
  return ui;
}

// A key where the focus is, sent the way minidom sends one.
function openPageKey(ui) {
  const { fire, doc } = ui;
  return (key, { meta = false, shift = false } = {}) => {
    doc.byKeyboard = true;
    const el = doc.activeElement, ev = fire(el, 'keydown', { key, metaKey: meta, shiftKey: shift });
    if (!ev.defaultPrevented && !meta && key === 'Enter' && el.tagName === 'BUTTON' && !el.disabled) fire(el, 'click', { detail: 0 });
    return ev;
  };
}
