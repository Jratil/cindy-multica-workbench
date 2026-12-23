// The search of a page: a field in its top bar, or where the bar is narrow a button there that opens it in a box. The box floats over the
// top of the page and moves nothing there, and a press beside it leaves it open: 「取消」, Escape and the button close it. Only what was found
// for the words makes room for it, where the list of them would begin under the box: inside that list, by `--find-room` on the page.
import { findKeyName } from './keys.js';

const GLASS = 'M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0M10.5 10.5l3 3';
const glass = `<svg class="mc-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="${GLASS}"/></svg>`;
const SIDE = 8, TOP = 6; // px from the edges of the page to the box

/** Whether a key opens the search: ⌘F or Ctrl+F, and ⌘K or Ctrl+K. */
export const findsKey = (ev) => (ev.metaKey || ev.ctrlKey) && !ev.altKey && !ev.shiftKey && /^[fk]$/i.test(ev.key || '');

/**
 * Its markup, all text ready for it: the `label` it is known by, `clear` and `cancel`. `act` is the attribute that names what a button does:
 * `opens` or `ends` the search, or `clears` the field. `field` is what the input has besides.
 */
export function searchBar({ act, field, opens = 'find', ends = 'find-end', clears, label, clear, cancel }) {
  return `<div class="mc-search"><button type="button" class="mc-ibtn mc-find" ${act}="${opens}" aria-expanded="false" aria-label="${label}" title="${label} (${findKeyName()})">${glass}</button>` +
    `<div class="mc-find-box"><div class="mc-find-field">${glass}<input type="text" class="mc-search-input" ${field} aria-label="${label}" placeholder="${label}" autocomplete="off" spellcheck="false">` +
    `<kbd>${findKeyName()}</kbd><button type="button" class="mc-query-clear" ${act}="${clears}" aria-label="${clear}" title="${clear}" hidden><svg class="mc-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div>` +
    `<button type="button" class="mc-btn mc-ghost mc-small mc-find-end" ${act}="${ends}" title="Esc">${cancel}</button></div></div>`;
}

export class BarSearch {
  /**
   * `bar` has the markup above in it, `page` is what stands under the bar. `place()` names what is on show there, for the search of one page
   * does not go on on the next; `covered()` says whether something was opened from the list the words are for. Where there is room for one
   * of the two only, the list is on show as long as the box is there, and in a bar with room for the field as long as there are words in it:
   * then the page has the class `mc-finding`. `list()` is what scrolls with the things found, null where the box does not reach them; its
   * styles take the room. `home()` takes the focus after it when nothing else can.
   */
  constructor({ bar, page, place = () => '', covered = () => false, list = () => null, home = () => page }) {
    // `on`: it was opened and not closed since; `out`: the box is there; `front`: the list is in front of what was opened from it;
    // `from`: where the focus was before; `room`: px left for the box.
    Object.assign(this, { bar, page, place, covered, list, home, on: false, out: false, front: false, from: null, at: '', room: 0 });
  }

  get field() { return this.bar.querySelector('.mc-search-input'); }
  /** Whether the bar has room for no more than the button. The styles decide it. */
  get narrow() { return !!this.bar.querySelector('.mc-find')?.getClientRects().length; }

  start() {
    const { ResizeObserver: Watch } = this.bar.ownerDocument.defaultView || {};
    if (!Watch) return;
    this.eye = new Watch(() => this.fit());
    this.eye.observe(this.bar);
  }

  stop() {
    this.eye?.disconnect();
    this.on = false;
    this.from = null;
    this.show(false);
  }

  /** False on a page without one. */
  open() {
    const { field, bar } = this, at = bar.ownerDocument.activeElement;
    if (!field) return false;
    if (at !== field) this.from = at;
    Object.assign(this, { on: true, at: this.place() });
    this.fit();
    field.focus({ preventScroll: true });
    field.select?.();
    return true;
  }

  /** The focus goes back to where it was, or to the button. */
  close() {
    const { from, bar } = this, doc = bar.ownerDocument, held = bar.contains(doc.activeElement);
    Object.assign(this, { on: false, from: null });
    this.fit();
    if (!held) return;
    const seen = (el) => el?.isConnected && el !== doc.body && el.getClientRects().length > 0;
    [from, bar.querySelector('.mc-find'), this.home()].find(seen)?.focus({ preventScroll: true });
  }

  /** Somebody typed in the field. */
  typed() {
    if (!this.on) Object.assign(this, { on: true, at: this.place() });
    this.fit();
  }

  /** Something was opened from the list: it takes the place of the search, whose words stay for the way back. */
  leave() {
    this.on = false;
    this.from = null;
  }

  /** Puts the box where it belongs. Called when the bar or the page was drawn, when the words changed and when the width did. */
  fit() {
    const { bar, page, field } = this, words = !!field?.value.trim();
    if (this.on && this.at !== this.place()) this.leave();
    const covered = this.covered(), out = !!field && (this.on || (!!field.value && !covered)) && this.narrow;
    this.show(out, this.on && covered && (out || words));
    bar.querySelector('.mc-find')?.setAttribute('aria-expanded', String(this.out));
    if (!this.out) return;
    const b = bar.getBoundingClientRect(), p = page.getBoundingClientRect();
    for (const [name, px] of [['x', p.left - b.left + SIDE], ['y', p.top - b.top + TOP], ['w', p.width - 2 * SIDE]]) bar.style.setProperty(`--find-${name}`, `${Math.round(px)}px`);
    // By its own height: while it comes in, it is not where it will be.
    const list = words ? this.list() : null, end = p.top + TOP + bar.querySelector('.mc-find-box').offsetHeight;
    this.keep(list ? Math.max(0, Math.ceil(end - list.getBoundingClientRect().top)) : 0);
  }

  /** The box, and the list in front of what covers it. */
  show(out, front = false) {
    Object.assign(this, { out, front });
    this.bar.classList.toggle('mc-find-out', out);
    this.page.classList.toggle('mc-finding', front);
    if (!out) this.keep(0);
  }

  /** The room at the top of the list, so that the first thing found is not under the box. */
  keep(px) {
    if (px === this.room) return;
    this.room = px;
    this.page.style.setProperty('--find-room', `${px}px`);
  }
}
