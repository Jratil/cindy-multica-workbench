// The pages of the areas in the Multica window: agents with their squads, automations, and every kind of record that is added
// as a view. One engine for all: a list with groups, filters and search, one record with its sections and values, and forms made
// of what the connected program takes. draw.js draws, words.js says times and schedules, the panel owns the window, its menus,
// messages and requests.
//
// TO ADD A PAGE, write views/<key>.js, put it into AREA_VIEWS below and into VIEW_MODULES of scripts/build.mjs before this file.
// A view holds facts and small functions that return data; it asks for nothing and keeps nothing. Words are pairs
// ['中文', 'English'] or plain text and are escaped by the drawing. Only `html`, `mark` and `tabs` are markup, made with the
// tools `o` (draw.js areaTools, and tools() below). `x` is a record: its row, with all of `open` once that was read. What is
// undefined is still being read and drawn as a grey bar, or left out when it could not be read. Styles of one page hang on
// `.ar-of-<page>` or `.ar-of-<key>`, those of a section or a value on `[data-at="<id>"]`.
//
// THE PAGE
//   key, page, icon   its name, the page it is a tab of, its mark. `area` when its data comes from an area of another name, `read` when its list does
//   name, find, none  the word on its tab, in the search field and in an empty list; `called` is the name of the page when no tab has it
//   list              'flat': rows without a page of their own, as lines `line(x, o)` of the main column with the tabs beside them;
//                     `head(null, o)` may add to the title there. 'none': one record without a list
//   add, adding       the deeds of the button in the bar, [{act: 'create'}] without them, or a function (rows, o); and the word on it
//   asks, finds       the program searches: `read` is asked with the words once Enter is pressed. With `finds` {read, hint} it only
//                     searches as well, and what that read finds stands in place of the list
//   id(x)             the name of a row that has no ID
//   whole             the row is all there is of a record: it is not opened. Without a list its parts stand for it
//   locked(x)         nobody here may change it
//   waits(x)          it waits for the owner, which the rail of the window counts
// THE LIST
//   row(x, o)         {mark, title, sub, html, end, alert, menu: [deed]}                draw.js rowHtml
//   groups, group     {key: words} in their order, '' for one without a head, and the key of a row; `folded`: keys closed at first
//   sort, only, end   the order inside a group, the rows a tab shows of those it read, and words below the last one
//   tree              {up(x), branch(x)}: rows stand below the one that `up` names. A branch is no record, a press opens and closes
//                     it. As they are drawn, rows have a `level` and a `top`, the topmost one above them
//   filters           {key: [words, (x, o) => text]}
//   counts(x)         rows that count for the number on the tab
//   glance            {read, of(x)}: a part read for the rows it is true for; `o.glance(x)` then gives it to `row`
// THE RECORD
//   head(x, o)        {mark, title, help, chips: [cell], main: deed or [deed], menu: [deed], note}   headHtml, chipHtml
//   main(x, o)        the sections: a text, html, or the rows of a part                 sectionHtml, lineHtml
//   side(x, o)        [[words, cell], …], '-' for a rule                                factHtml
//   sum(x, o)         the few words that stand for `side` in a narrow window, `sumIcon` the mark before them
//
// `fields` {field of an act: …}, in the order of a form, on top of what the program says of the field (`required`, `clear`, `max` …):
//   label, help, note, empty   its name, what stands behind a 「?」, a line below it, what an empty one means
//   words, values              words for its values; the values offered, in their order. A line with `values` is a choice
//   as, rows, cron             another kind to ask it with (`date`, `moment`, …), the height of a text, a schedule by day and time
//   get, start, seen           its value in a record of another shape, the one a new record begins with, `seen(x)`: what other rows have
//   from                       what can be chosen: 'projects', the name of an area, or [area, (row, i, rows, x) => {id, name, group, meta, icon} or a list of them]
//   when(values), with         only shown then; sent whenever the field of that name is
//   wrong(value, x)            words when the value cannot be
//   spare, wide                behind 其他选项, in full width
//   own(v, o), turn(v, data, text), text(v, data), to(v)   it draws itself: its markup; the new value after a press on `data-mc="ar-turn"` with
//                              its name as `data-key`, after typing in `data-field="ar-t-<name>"`, or with `data.enter`; what such a field
//                              shows; and what is sent. After a press the focus goes to `[data-on]` in it
// `acts` {act: …}, on top of the usual words for create, archive, restore, add, delete, remove, and acts that end in the last three or in Create:
//   label, title, names, go    its word in a menu, over its form, the fields of the form, the word on its button
//   ask, done, undo            the question before it, what is said after it, the act that takes it back
//   start(x, o)                values its form begins with. `x` is the row or the record it is about, null when that is none
//   along(x, row)              values of the record that go with it, such as the revision somebody began with. Others may be faster: then the
//                              form stays, and goes on from the new state
//   turns, gone                what becomes of the row: these values, or it leaves the list. Nothing is read for that
//   after                      the parts to read again, or with `turns` and `gone` the tabs
//   opts(values), shows, then  what `o.opt` gives afterwards, the view the new record belongs to, the act whose form opens next
//   fresh                      the form sends all of something: it is made from a list that is not old
//
// A PART is any other read of the area. `part: 'tasks'` in a section or a cell has it read once it comes into sight, with
// `args: {sub, days}`; `o.part(name, args)` gives {data: {rows, total, cut} or the record, error}. Rows have their number in `i`.
//
// A DEED says what a control does, and stands wherever something can be pressed. `act` with `names` changes those fields: in a
// menu, a small form at the value, in the section of its long text or in a sheet, whatever the kinds of the fields ask for.
// `act` alone opens the form when `acts` has a title for it, asks first when it is dangerous, and is sent otherwise; with values
// of its own in `with` only when a field that is needed is not among them. `sub` and `row` (where the form's values come from,
// instead of the record) go along. It is about the record or the row it stands with, and `create` or `…Create` about none, unless
// the page has no list. Whatever `acts` says of an act can stand in the deed as well. Other deeds belong to the page:
//   {opt: [key, value]}        changes what `o.opt(key)` gives, with `stay` for all records, with `shut` the values of a narrow window close
//   {menu: [deed]}             a menu; one of nothing but `opt` is a list to choose from, `on` its present one. {sep: true} divides it
//   {give: person}             opens a new issue for somebody, or in a project
//   {issue, run}               an issue at the log of a run, or with `comment` at that comment; with `stop` it stops the run
//   {open: [view, id]}         another record; {url} an address on the web, {web: path} a page of the workspace there
//   {pick, from, add, on, off} ticks what the record has of another area: the rows of the part `pick`, or `have`
// `also: {act}` on any of them does something besides, in the background. What this program cannot do is not drawn.
import { mcActions } from '../panel/editor.js';
import { multicaAccessLost } from '../shared/channel.js';
import { momentOf } from './words.js';
import { all, areaTools, cronParts, askHtml, errorHtml, factHtml, filtersHtml, formHtml, grouped, groupHtml, headHtml, lineHtml, nested, pressHtml, rowHtml, sectionHtml, some, stateHtml, tabRowHtml, tabsHtml, waitHtml } from './draw.js';
import { agentsView } from './views/agents.js';
import { squadsView } from './views/squads.js';
import { automationsView } from './views/automations.js';
import { inboxViews } from './views/inbox.js';
import { docsView } from './views/docs.js';
import { projectsView } from './views/projects.js';
import { skillsView, findSkillsView } from './views/skills.js';
import { machinesView } from './views/machines.js';
import { workspaceViews } from './views/workspace.js';

export const AREA_VIEWS = [projectsView, agentsView, squadsView, automationsView, skillsView, findSkillsView, machinesView, ...inboxViews, docsView, ...workspaceViews];

const KEEP = 60 * 1000; // so long the service answers from its memory; an older list is read again when its page opens
const ROWS = 60; // rows drawn at once, and more each time the last come near
const GLANCES = 6; // rows whose part is read for the list, each time the list was read
const FORMS = 20, PARTS = 12, TEXTS = 40, COMMANDS = 8, ERRANDS = 20;
const LONG = 24000, LINE = 500;
const TITLE = '.mc-detail .mc-title'; // where the focus goes when what had it is gone
// Areas whose records the panel's own pickers know by name.
const PICKED = ['agents', 'squads', 'projects', 'labels', 'properties', 'people'];
const SHORT = ['line', 'number', 'date', 'moment', 'url', 'color', 'bool'];
const MENU = ['choice', 'id', 'person'];
const MANY = ['ids', 'people'];
const LOST = ['EDIT_UNCERTAIN', 'TIMEOUT', 'UNKNOWN'];
// Acts that make something new: their form starts with nothing of the record.
const adds = (act) => /^(create|add|import|invite)$|(Add|Create)$/.test(act);
// Those of them that make another record.
const makes = (act) => /^create$|Create$/.test(act);

// The group without a head, which is the list proper: the others stand below it.
const plainGroup = (view) => Object.entries(view.groups || {}).find(([, words]) => !words);
const areaOf = (view) => view.area || view.key;
const readOf = (view) => view.read || 'list';

// The words for acts that say the same on every page: `memberAdd` has those of `add`, `folderCreate` those of `create`.
const USUAL = {
  create: { go: ['新建', 'Create'], done: ['已新建。', 'Created.'] }, add: { go: ['添加', 'Add'], done: ['已添加。', 'Added.'] }, remove: { label: ['移除', 'Take out'], done: ['已移除。', 'Taken out.'] },
  delete: { label: ['删除', 'Delete'], done: ['已删除。', 'Deleted.'] }, archive: { label: ['归档', 'Archive'], done: ['已归档。', 'Archived.'] }, restore: { label: ['恢复', 'Restore'], done: ['已恢复。', 'Restored.'] },
};

const numbered = (rows) => rows.map((r, i) => ({ ...r, i }));
// What an answer says of a part, and whether it brings the list of a page.
const partIn = ({ rows, total, cut, record }) => record || { rows: numbered(rows), total, cut };
const listIn = (a, view) => a.read === 'list' && !!a.rows && view.list !== 'none';

// An answer and when it came. `old`: it stays on show and is read again. `lacking`: this program has no command for it.
const slot = () => ({ data: null, at: 0, old: false, error: '', lacking: false });
const due = (s) => (!s.at || s.old) && !s.error;
const age = (s) => Object.assign(s, { old: true, error: '', lacking: false });
const put = (s, data, at) => Object.assign(s, { data, at: at || Date.now(), old: false, error: '' });
const partKey = (name, args) => JSON.stringify([name, args]);
const fresh = () => ({ areas: slot(), views: slot(), quick: slot(), infos: new Map(), books: new Map(), last: {}, forms: new Map(), sheet: null, unsure: new Set(), errands: [] });

// What a value is sent as, by the kind of its field.
const SENT = {
  moment: (v) => momentOf(v)?.toISOString() || '',
  number: (v) => (String(v ?? '').trim() === '' ? '' : Number(v)), bool: Boolean, id: (v) => v?.id || '', ids: (v) => all(v).map((x) => x.id),
  person: (v) => (v ? { kind: v.kind, id: v.id } : null), people: (v) => all(v).map(({ kind, id }) => ({ kind, id })),
  lines: (v) => (Array.isArray(v) ? v : String(v ?? '').split('\n')).map((x) => x.trim()).filter(Boolean),
};
const sent = (x, v) => (x.to || SENT[x.kind] || ((s) => String(s ?? '').trim()))(v);
// A field that takes little room: such forms stand at the control that opens them.
const short = (x) => (x.own ? !x.wide : SHORT.includes(x.kind) || (x.kind === 'choice' && x.values.length < 4));
const nothing = (v) => v === '' || v === null || (Array.isArray(v) && !v.length);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The area whose rows can be chosen, and what each of them gives: its ID and name when the view names nothing but the area.
const rowsFrom = (from = []) => (typeof from === 'string' ? [from, ({ id, name }) => ({ id, name })] : from);
// The kind of field for an option the area does not know, by the type the program gives it.
const EXTRA = { bool: 'bool', strings: 'lines', int: 'number', float: 'number' };

// ── What stands on the page: chunks, each in an element of its own ──

const HIGH = 300; // a text higher than this is folded to 260 pixels (page.css)
const drawn = new WeakMap(), heights = new WeakMap();
const chunk = (id, html, more) => ({ id, html, ...more });
const opening = (c) => `<${c.tag || 'div'}${['class', 'at', 'see'].map((k) => (c[k] ? ` ${k === 'class' ? k : 'data-' + k}="${c[k]}"` : '')).join('')}${c.level ? ` aria-level="${c.level}" style="--ar-level: ${c.level}"` : ''}>`;
const whole = (c) => opening(c) + c.html + `</${c.tag || 'div'}>`;

// Stands over the last rows that are drawn (page.css): once it is in sight, the next ones are.
const NEAR = chunk('near', '<i class="ar-near" data-near="list"></i>');

// Writes the chunks that changed into `el`, and new ones behind the others. With other chunks than before all are written.
function patch(el, chunks) {
  const old = drawn.get(el) || [];
  drawn.set(el, chunks);
  if (!old.length || old.length > chunks.length || old.some((c, i) => c.id !== chunks[i].id || opening(c) !== opening(chunks[i]))) {
    el.innerHTML = chunks.map(whole).join('');
    return;
  }
  const nodes = [...el.children];
  old.forEach((c, i) => { if (c.html !== chunks[i].html) nodes[i].innerHTML = chunks[i].html; });
  if (chunks.length === old.length) return;
  const box = el.ownerDocument.createElement(el.tagName);
  box.innerHTML = chunks.slice(old.length).map(whole).join('');
  el.append(...box.children);
}

// A moment as a field of the browser has it: in the time of this computer, to the minute.
const localText = (v) => {
  const at = momentOf(v);
  return at ? new Date(at - at.getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
};

// What a deed does and to what, without the values that the row had.
const sense = (deed) => JSON.stringify(deed, (key, v) => (key === 'row' ? undefined : v));

// By what a control is found again after its place was drawn anew.
const placeOf = (el) => ['mc', 'i', 'key', 'field'].filter((k) => el?.dataset?.[k] !== undefined).map((k) => `[data-${k}="${el.dataset[k]}"]`).join('');

export class AreaPage {
  /** `kit`: the panel's own drawing helpers {icon, split}. `base`: where the numbers of its controls begin, when several stand on one page. */
  constructor(panel, kit, views = AREA_VIEWS) {
    Object.assign(this, { panel, kit, views, base: 0, count: 0, eye: null });
    this.reset();
  }

  /** Forgets everything of a connection. */
  reset() {
    this.rest();
    this.state = fresh();
    Object.assign(this, { book: null, rec: null, pending: null, listed: false, deeds: [], items: [], barDrawn: '' });
  }

  // Leaves nothing behind that listens: the page is not on show.
  rest() {
    this.eye?.disconnect();
    this.sleeper?.();
    this.jumper?.();
    Object.assign(this, { eye: null, sleeper: null, jumper: null, sight: new WeakSet(), texts: new Map() });
  }

  get shown() { return this.panel.live && this.panel.page === 'area' && !!this.book; }
  get view() { return this.book.view; }
  get key() { return this.book?.view.key || ''; }
  /** Whether a record is open that stands over the list where there is room for one of the two only. */
  get covers() { return !!this.book?.open && !!this.rec; }
  get area() { return areaOf(this.view); }
  /** The record on show: its row, with the open record over it. */
  get record() { return this.rec && { ...this.rec.row, ...this.rec.open.data }; }

  // ── The pages ──

  /** The pages this program can show, in the order of the views. Whoever asks first has its list of areas read. */
  pages() {
    if (!this.panel.active) return [];
    if (!this.listed) {
      this.listed = true;
      queueMicrotask(() => this.next());
    }
    // One that turns out to have no commands stays for as long as it is on show, with what it says about that.
    return [...new Set(this.views.filter((v) => this.has(v) || (this.shown && v === this.view)).map((v) => v.page))];
  }

  /** The service knew the areas of the program already. */
  know(areas) { put(this.state.areas, areas); }

  /** Whether the program was asked by now. Until then pages() has all of them. */
  get asked() { return !!this.state.areas.data; }

  /** The page a view is a tab of, or the page of that name. */
  pageOf(key) { return this.views.find((v) => v.key === key || v.page === key)?.page || ''; }

  /** What the frame marks a page with: how many of its records wait for the owner, as far as its list was read. */
  marks(page) {
    let n = 0;
    for (const b of this.state.books.values()) if (b.view.page === page) n += this.waiting(b);
    return n ? { badge: n } : {};
  }

  // Counted for as long as the rows are kept, remembered after that.
  waiting({ view, list, rows, waited }) { return view.waits && list.data ? rows.filter((x) => view.waits(x)).length : waited; }

  has(view) {
    const { areas, books } = this.state, { data } = this.infoOf(view);
    return !books.get(view.key)?.gone && (!areas.data || areas.data.includes(areaOf(view))) && (!data || !view.read || data.reads.includes(view.read));
  }

  // What the program offers for an area. Its views share the answer.
  infoOf(view) {
    const { infos } = this.state, area = areaOf(view);
    if (!infos.has(area)) infos.set(area, slot());
    return infos.get(area);
  }

  tabs() { return this.views.filter((v) => v.page === this.view.page && (v === this.view || this.has(v))); }

  bookOf(view) {
    const { books } = this.state;
    if (!books.has(view.key)) {
      books.set(view.key, { view, list: slot(), info: this.infoOf(view), rows: [], cut: false, gone: false, again: false, fresh: false, query: '', filters: {}, folded: new Set(view.folded),
        opts: {}, unfolded: new Set(), asked: '', most: ROWS, sel: '', open: false, waited: 0, glances: new Map() });
    }
    return books.get(view.key);
  }

  /** The word for the page, and where it is: what open() takes. */
  get title() {
    const of = this.views.filter((v) => v.page === this.view.page);
    return this.tools().w(of.find((v) => v.called)?.called || of[0].name);
  }
  get place() { return [this.key, this.rec?.id || '']; }

  /** Shows a page from outside, at the tab that was on show last. Chosen again without a record it goes back to its list where that is covered. */
  visit(key, id, here) {
    if (!here || id || (key !== this.key && key !== this.view.page)) return this.open((!id && this.state.last[key]) || key, id);
    return !this.narrow || this.toList();
  }

  /** Shows a view or the page it belongs to, at the record `id` when one is named, with the focus on `focus`. False while a change is on its way. */
  open(key, id = '', focus = '') {
    const { panel } = this;
    const view = this.views.find((v) => v.key === key) || this.views.find((v) => v.page === key);
    if (!panel.live || !panel.active || !view || (panel.busy && !panel.busy.quiet)) return false;
    const book = this.book = this.bookOf(view);
    // Only the lists of one page are kept. Those of another one come from the service, or are read again.
    for (const b of this.state.books.values()) if (b.view.page !== view.page) Object.assign(b, { waited: this.waiting(b), rows: [], list: slot(), glances: new Map() });
    if (Date.now() - book.list.at >= KEEP) age(book.list);
    this.state.last[view.page] = view.key;
    this.pending = null;
    if (view.list === 'flat') this.rec = null;
    else this.select(id || book.sel, !!id || book.open);
    Object.assign(panel, { page: 'area', selected: null });
    panel.render(focus || (id ? TITLE : `[data-mc="ar-tab"][data-key="${view.key}"], [data-mc="ar-row"][tabindex="0"], ${TITLE}`));
    return true;
  }

  // What is kept of a record on show. The part that its row says something of is one of its own, so it goes along.
  hold(view, id, row) {
    const { glances } = this.bookOf(view);
    return { view, id, row: row || (id ? { id } : {}), open: slot(), parts: new Map(glances.has(id) ? [[partKey(view.glance.read), glances.get(id)]] : []), opts: {}, most: {} };
  }

  // The record `id` takes the place of the one on show. `open`: somebody chose it, so a narrow window shows it instead of the list.
  select(id, open) {
    const { book } = this, { view } = book, row = [...book.rows, ...(this.found?.rows || [])].find((x) => x.id === id);
    if (open) book.open = true;
    book.sel = id;
    if (view.tree) this.uncover(id);
    this.pending = null;
    if (!id && view.list !== 'none') this.rec = null;
    else if (this.rec?.id !== id || this.rec.view !== view) {
      const { read, of } = view.glance || {}, was = this.rec?.view === view && this.rec.parts.get(partKey(read));
      if (was && of(this.rec.row)) book.glances.set(this.rec.id, was);
      this.rec = this.hold(view, id, row);
      this.panel.urls = [];
      this.texts = new Map();
    } else if (row) this.rec.row = row;
  }

  // ── Reading: one thing after another, in the panel's line ──

  /** Reads the next thing that is on show without an answer. Called when something was drawn or came into sight, and when the line is free. */
  next() {
    const { panel, state } = this;
    if (!panel.live || !panel.active || panel.shown === false || panel.busy || panel.queued || panel.failure) return false;
    if (this.errand()) return true;
    const want = this.wanted();
    if (!want) return false;
    const { into, op, payload, take } = want;
    this.run(op || 'areaRead', payload, (a) => {
      if (a.ok) take(a);
      else if (a.error === 'STALE' && this.book && !this.book.again) {
        // The service has let go of what this window was shown. The list names the records again, once.
        this.book.again = true;
        age(this.book.list);
      } else {
        into.lacking = a.error === 'CLI_UNSUPPORTED';
        into.error = into.lacking ? panel.t('这个 CLI 没有这个命令。', 'Not available with this CLI.') : panel.errorText(a.error);
        if (into.lacking && into === this.book?.list) this.book.gone = true;
      }
      if (state === this.state) this.paint();
    }, true);
    return true;
  }

  // Something done besides, such as marking as read what is opened. The row shows it at once, the act waits until the line
  // is free, and nobody hears of it when it fails.
  besides(deed) {
    const { book, area, state } = this, spec = this.spec(deed);
    if (!this.can(deed) || state.errands.length >= ERRANDS) return;
    this.resettle({}, { spec, id: deed.id, book, rec: this.rec });
    state.errands.push({ area, act: deed.act, ...(deed.id && { id: deed.id }), values: {} });
  }

  /** Sends the next of these. Called when the line is free, by an issue as well before it reads what it lacks. */
  errand() {
    const { panel, state } = this, payload = state.errands.shift();
    return !!payload && (this.run('areaAct', payload, () => panel.afterDetail(), true), true);
  }

  // The list comes first, then the record, what can be done here, the parts in sight and at last what the busy rows are at.
  wanted() {
    const { book, rec, state, panel } = this, doc = panel.root.ownerDocument;
    if (this.shown) {
      if (doc.visibilityState === 'hidden') return this.sleep(doc);
      const { area, view } = this, read = (into, name, more, take) => ({ into, payload: { area, read: name, ...more }, take });
      if (view.list !== 'none' && due(book.list) && !book.gone && (!view.asks || book.asked)) {
        return read(book.list, readOf(view), { ...(book.fresh && { fresh: true }), ...(view.asks && { query: book.asked }) }, (a) => this.listRead(book, a));
      }
      if (book.gone) return null;
      const { found } = this;
      if (found && due(found.list)) return read(found.list, view.finds.read, { query: found.words }, (a) => Object.assign(found, { rows: numbered(a.rows), cut: !!a.cut, list: put(found.list, true, a.at) }));
      const seen = [...panel.root.querySelectorAll('[data-see]')].filter((el) => !this.eye || this.sight.has(el)).map((el) => el.dataset.see).sort((a, b) => a.startsWith('row') - b.startsWith('row'));
      if (rec && !view.whole && due(rec.open) && seen.includes('open')) {
        return read(rec.open, 'open', { ...(rec.id && { id: rec.id }), ...(view.list === 'none' && book.fresh && { fresh: true }) }, (a) => this.recordRead(book, rec, a.record, a.at));
      }
      if (due(book.info)) return { into: book.info, op: 'areaInfo', payload: { area }, take: (a) => put(book.info, a) };
      for (const name of seen) {
        const part = this.wants.get(name);
        if (part && due(part.into)) return read(part.into, part.read, { ...part.args, ...(view.whole && book.fresh && { fresh: true }) }, (a) => this.partRead(book, rec, part.into, a));
      }
    }
    if (this.listed && due(state.areas)) {
      return { into: state.areas, op: 'areaInfo', payload: {}, take: (a) => {
        put(state.areas, a.areas);
        panel.renderBar();
      } };
    }
    // For the scopes of the issues (issues.js). While a menu is open they wait for the next drawing.
    if (panel.page !== 'issues' || !due(state.views) || !state.areas.data?.includes('views') || doc.visibilityState === 'hidden') return null;
    return { into: state.views, payload: { area: 'views', read: 'list', ...(state.views.data && { fresh: true }) }, take: (a) => {
      put(state.views, a.rows);
      if (a.rows.length && !panel.pop) panel.render('keep', false);
    } };
  }

  // Nobody looks at a hidden page. Its reading goes on when it is seen again, that of the list of issues as well.
  sleep(doc) {
    if (this.sleeper) return null;
    const wake = () => {
      this.sleeper?.();
      this.sleeper = null;
      this.panel.afterDetail();
    };
    this.sleeper = () => doc.removeEventListener('visibilitychange', wake);
    doc.addEventListener('visibilitychange', wake);
    return null;
  }

  // One request in the panel's line. A lost sign-in goes the panel's way; any other answer is handed on, refused or not.
  run(op, payload, done, quiet = false, more = null) {
    const { panel, state } = this, connectionId = panel.active.id;
    return panel.run(op, payload, ({ answer }) => (state === this.state ? done(answer) : undefined), async () => {
      let answer;
      try { answer = more ? await more(connectionId) : await panel.request(op, { connectionId, ...payload }); } catch { /* No answer is an unknown one. */ }
      answer ||= { ok: false, error: 'UNKNOWN' };
      return answer.ok !== true && (multicaAccessLost(answer.error) || answer.error === 'DISABLED') ? answer : { ok: true, answer };
    }, { quiet });
  }

  // The same from a control: that is where the wait shows, also when something was picked from its menu.
  runAt(el, ...request) {
    const { panel } = this;
    if (el?.isConnected) panel.trigger = el;
    try { return this.run(...request); } finally { panel.trigger = null; }
  }

  // Tabs that ask the same of the same area have the answer with it. Which rows a tab shows is decided here, so that one
  // stays where it is when it changes.
  listRead(book, answer) {
    const same = (v) => v.page === book.view.page && areaOf(v) === areaOf(book.view) && readOf(v) === readOf(book.view) && !v.asks;
    for (const v of [book.view, ...this.views.filter((v) => v !== book.view && same(v))]) this.take(this.bookOf(v), answer);
    if (book !== this.book || book.view.list) return;
    const { rec } = this, row = rec && book.rows.find((x) => x.id === rec.id);
    if (row) rec.row = row;
    else if (!rec || !answer.cut) this.select(this.ordered()[0]?.id || '', false);
  }

  // What the program found for the words in the search, as long as those stand there.
  get found() {
    const { found, query } = this.book;
    return found && found.words === query.trim() ? found : null;
  }

  // Whether the program can look for these words as well, which it does with Enter.
  get searches() {
    const { view, book } = this;
    return !!view.finds && !this.found && !!book.query.trim() && !!book.info.data?.reads.includes(view.finds.read);
  }

  take(book, { rows, cut, at }) {
    const { view, folded } = book, first = !book.list.at, named = view.id ? rows.map((x) => ({ ...x, id: view.id(x) })) : rows;
    put(book.list, true, at);
    Object.assign(book, { rows: numbered(view.only ? named.filter(view.only) : named), cut: !!cut, fresh: false, glances: new Map() });
    // A list never begins with nothing but closed groups, unless one without a head is the list proper and says that it is empty.
    const groups = view.groups && !plainGroup(view) ? grouped(book.rows, view) : [];
    if (first && groups.length && groups.every(([key]) => folded.has(key))) folded.delete(groups[0][0]);
    // Of a long tree the branches begin closed.
    if (first && view.tree && book.rows.length > ROWS) {
      for (const x of book.rows) if (view.tree.branch(x)) folded.add(x.id);
      this.uncover(book.sel, book);
    }
    // Rows were read again with their list, and so was whatever was made here. The record on show is read by itself.
    this.sure(view, undefined, book === this.book && this.rec ? this.rec.id : null);
    for (const f of this.state.forms.values()) if (f.view === view && adds(f.deed.act)) f.unsure = false;
  }

  recordRead(book, rec, record, at) {
    put(rec.open, record, at);
    book.fresh = book.again = false;
    this.sure(book.view, rec.id);
    // The row has some of the same values, which may be newer here.
    for (const key of Object.keys(rec.row)) if (key in record) rec.row[key] = record[key];
  }

  partRead(book, rec, into, a) {
    put(into, partIn(a), a.at);
    if (!book.view.whole) return;
    // Of a record that is not read itself its parts say how it is.
    book.fresh = false;
    this.sure(book.view, rec.id);
  }

  /** Reads what is on show again. It stays there until the answers come. */
  refresh() {
    const { book } = this;
    // Another program may be there by now, with commands this one had not.
    if (book.gone || book.info.error) age(book.info);
    Object.assign(book, { fresh: true, gone: false });
    this.renew();
    this.paint();
  }

  /** Asks for what is on show again. The service answers from its memory where nothing changed. */
  renew() {
    const { book, rec } = this;
    if (!book) return;
    book.again = false;
    for (const s of some([book.list, this.found?.list, rec?.open, ...(rec?.parts.values() || [])])) age(s);
  }

  // ── What a view draws with ──

  tools() {
    if (this.o) return this.o;
    const { panel } = this, { t } = panel;
    return this.o = { ...areaTools({ t, icon: this.kit.icon }),
      can: (deed) => this.can(deed), deed: (deed) => this.number(deed), label: (deed) => this.nameOf(deed), hidden: (deed) => this.hidden(deed), editor: (deed) => this.editor(deed),
      opt: (key) => this.rec?.opts[key] ?? this.book.opts[key], failed: () => !!this.rec?.open.error, most: (id) => (this.eye ? this.rec?.most[id] || ROWS : Infinity), asked: (at) => (this.pending?.at === at ? this.question() : ''),
      part: (name, args) => this.part(name, args), glance: (x) => this.glance(x)?.data, rows: () => this.book.rows, markdown: (text) => this.markdown(text), commands: () => this.commands().length > 0 };
  }

  // A control gets the number of its deed, anew with each drawing. What the deed is about goes along, as something else may be on
  // show by the time it is pressed: the record, or on a flat page and in the menu of a row the row, with its values unless
  // something new is made there. Another record of a list is about none of them; without a list it belongs to the one there is.
  number(deed) {
    const { line, view } = this, about = (d) => ({ id: makes(d.act) && view.list !== 'none' ? '' : this.about, ...(line && !adds(d.act) && { row: line }), ...d });
    this.deeds.push(deed.menu ? { ...deed, menu: deed.menu.map(about) } : about(deed));
    return ` data-mc="ar-do" data-i="${this.deeds.length - 1}" data-key="${deed.act || Object.keys(deed)[0]}"`;
  }

  // The answer of a part of the record on show, asked for once it is in sight.
  part(name, args) {
    const { rec } = this, into = this.answerOf(name, args), { data } = this.book.info;
    if (data && !data.reads.includes(name)) into.lacking = true;
    if (!into.lacking) this.reads.push({ into, read: name, args: { ...(rec.id && { id: rec.id }), ...args } });
    return into;
  }

  // Where the answer of a part goes. A record keeps the last few.
  answerOf(name, args) {
    const { parts } = this.rec, key = partKey(name, args);
    if (!parts.has(key)) {
      if (parts.size >= PARTS) parts.delete(parts.keys().next().value);
      parts.set(key, slot());
    }
    return parts.get(key);
  }

  // The part that a row of the list says something of: for the record on show the one it has itself.
  glance(x, make = false) {
    const { glances } = this.book;
    if (x.id === this.rec?.id) return this.answerOf(this.view.glance.read);
    if (make && !glances.has(x.id)) glances.set(x.id, slot());
    return glances.get(x.id);
  }

  // Markdown numbers its links each time it is made, so every text of a record is made once.
  markdown(text) {
    if (!this.texts.has(text)) {
      if (this.texts.size >= TEXTS) this.texts.clear();
      this.texts.set(text, this.panel.markdown(text));
    }
    return this.texts.get(text);
  }

  // ── What can be done ──

  info(act) { return this.book.info.data?.acts[act]; }

  // Commands of the program that no page uses, for the menu of a record.
  commands() { return this.panel.caps.cliScan ? (this.book.info.data?.more || []).slice(0, COMMANDS) : []; }

  // The record on show, when a deed is about that one. On a page of a single record both have no ID.
  shownFor(deed) { return (deed.id ?? this.about) === this.rec?.id ? this.record : null; }

  /** Whether a deed can be done here and now: by this program, with one of its fields, and on a record that is not in doubt. */
  can(deed) {
    if (!deed) return false;
    // What a lock keeps is the record itself: not the button for a new one, and not another row.
    const { caps } = this.panel, x = this.shownFor(deed) || deed.row;
    if (deed.pick) return [deed.add, deed.on, ...all(deed.off)].some((act) => act && this.can({ act, id: deed.id }));
    if (deed.give) return !!caps.create;
    if (deed.web) return !!this.panel.active.web;
    // The board only opens issues it has named here.
    if (deed.issue) return !!(caps.get && deed.issue.key && (!deed.stop || caps.cancelRun));
    if (!deed.act) return true;
    const info = this.info(deed.act), takes = (name) => info.fields.some((f) => (f.name || f) === name);
    return !!info && !this.state.unsure.has(this.lock(deed.id ?? this.about)) && !(x && this.view.locked?.(x)) && (!deed.names || deed.names.some(takes)) && Object.keys(deed.with || {}).every(takes);
  }

  lock(id, view = this.view) { return view.key + ' ' + (id || ''); }
  // What the board has is known again, of one record or of all, `but` one that is read by itself.
  sure(view, id, but = null) {
    const { unsure } = this.state;
    for (const key of [...unsure]) if (id === undefined ? key.startsWith(view.key + ' ') && key !== this.lock(but, view) : key === this.lock(id, view)) unsure.delete(key);
  }

  // An act with its words: those of the deed itself, else of the view, else the usual ones.
  spec(deed) { return { ...USUAL[/(Add|Create|Delete|Remove)$/.exec(deed.act)?.[1].toLowerCase() || deed.act], ...this.view.acts?.[deed.act], ...deed }; }

  /** The fields of an act as this program takes them, with the view's words, in the view's order. */
  fields(deed) {
    const info = this.info(deed.act), own = this.view.fields || {}, order = Object.keys(own), { names } = this.spec(deed);
    const rank = (f) => order.indexOf(f.name) + 1 || order.length + 1, about = this.aboutOf(deed);
    const gone = { ...deed.with, ...this.spec(deed).along?.(this.record || {}, deed.row) };
    return some(info?.fields).filter((f) => (!names || names.includes(f.name)) && !(f.name in gone)).map((f) => {
      // The view may ask in another way than the program says it: with a kind of its own, or for one of a few values.
      const x = { ...own[f.name], ...f }, { as, values } = own[f.name] || {};
      if (values) x.values = f.values ? values.filter((v) => f.values.includes(v)) : values;
      return { ...x, about, kind: as || (x.values && f.kind === 'line' ? 'choice' : f.kind) };
    }).sort((a, b) => rank(a) - rank(b));
  }

  // Values that go with an act without being asked for, such as the state it was made on. A program may not take them.
  along(deed) {
    const takes = some(this.info(deed.act)?.fields).map((f) => f.name);
    return Object.fromEntries(Object.entries(this.spec(deed).along?.(this.record || {}, deed.row) || {}).filter(([name, v]) => takes.includes(name) && v !== null && v !== undefined));
  }

  nameOf(deed) { return this.o.w(deed.names ? this.view.fields?.[deed.names[0]]?.label || deed.names[0] : this.spec(deed).label); }

  // A text that was not shown whole would lose the rest.
  hidden(deed) { return !!deed.names?.some((name) => (deed.row || this.record)?.hidden?.includes(name)); }

  // ── Drawing ──

  /** The page as it is put into the panel: its columns, still empty. paint() fills them. */
  html() {
    const { panel, view } = this, o = this.tools(), tag = view.list ? 'nav' : 'div', of = new Set([view.page, view.key]);
    const list = `<div class="mc-list-head" data-ar="tools"></div><${tag} class="mc-scroll" data-mc-scroll="ar-list-${view.key}" aria-label="${o.esc(o.w(view.name))}"><ul class="ar-list" data-ar="list"></ul><div data-ar="near"></div></${tag}>` +
      '<div class="mc-listfoot" data-ar="foot"></div>';
    const detail = '<div class="ar-head" data-see="open" data-ar="head"></div><div class="ar-sum" data-ar="sum"></div><div class="mc-dbody"><div class="mc-dmain"><div class="mc-scroll ar-main" data-mc-scroll="ar-main"><div data-ar="main"></div><div data-ar="more"></div></div></div>' +
      '<aside class="mc-side ar-side" data-mc-scroll="ar-side" data-ar="side"></aside></div>';
    return `<div class="ar${view.list === 'flat' ? ' ar-flat' : ''}${[...of].map((key) => ' ar-of-' + key).join('')}">${this.kit.split(list, detail, false, { width: panel.layout.width, hidden: false }, panel.t)}<div data-ar="sheet"></div></div>`;
  }

  /** The panel has drawn a page: this one is filled in, and with another one everything is let go. */
  drawn() {
    const { panel } = this;
    this.rest();
    if (this.shown) this.paint();
    else if (panel.busy?.quiet && ['areaRead', 'areaInfo'].includes(panel.busy.op)) panel.stop();
  }

  // All columns as chunks. The deeds and the parts asked for are collected on the way.
  columns() {
    const { view, rec, o } = this, x = this.record;
    Object.assign(this, { deeds: Array(this.base), reads: [], wants: new Map(), about: rec?.id });
    const flat = view.list === 'flat', state = this.empty();
    const head = flat ? { title: view.name, main: this.adds().map((d) => ({ label: this.addWord(), icon: 'plus', quiet: true, ...d })), ...view.head?.(null, o) } : x && view.head?.(x, o);
    const top = head ? [chunk('head', headHtml(o, { ...head, note: this.note(head.note) }, { back: view.list ? '' : o.t('返回列表', 'Back to list'), ...this.narrowTabs(), asked: o.asked('') }))] : [];
    const sum = x ? some(view.sum?.(x, o)).map(o.w).join(' · ') : '', sections = x ? some(view.main?.(x, o)) : [], facts = x ? some(view.side?.(x, o)) : [];
    this.reads = [];
    const { main, more } = flat ? this.lines(state) : { main: sections.map((s) => this.asking(s.id, sectionHtml(o, s), { tag: 'section', class: 'ar-sec', at: s.id })).filter((c) => c.html), more: [] };
    if (rec?.open.error) main.unshift(chunk('failed', errorHtml(o, rec.open.error, rec.open.lacking ? '' : 'open'), { class: 'ar-failed' }));
    if (x?.more?.length) main.push(chunk('others', this.others(x.more), { tag: 'section', class: 'ar-sec' }));
    if (state && !main.length) main.push(chunk('state', state));
    const side = facts.map((f, i) => (f === '-' ? chunk('-' + i, '', { class: 'ar-rule' }) : this.asking(f[1].id || 'side' + i, factHtml(o, ...f), { class: 'ar-fact', at: f[1].id }))).filter((c) => c.html || c.class === 'ar-rule')
      // A rule stands between two values.
      .filter((c, i, every) => c.class !== 'ar-rule' || (i && every[i + 1] && every[i - 1].class !== 'ar-rule'));
    return { tools: [chunk('tools', this.toolbar())], ...this.list(state), foot: [chunk('foot', this.foot())], head: top, main, more, side, sheet: this.sheetChunks(),
      sum: sum && side.length ? [chunk('sum', `<button type="button" class="mc-propsum" data-mc="ar-side" aria-expanded="${!!rec.opts.side}">${o.icon(view.sumIcon || 'skill')}<span>${o.esc(sum)}</span>${o.icon('caret')}</button>`)] : [] };
  }

  // In a narrow window the tabs that stand beside a page have no column: up to four of them stand over it, more are a menu at its name.
  narrowTabs() {
    const { view, o } = this, tabs = view.list ? this.tabs() : [];
    return tabs.length < 5 ? { above: tabsHtml(o, tabs.map((v) => this.tab(v)), 'mc-seg-list') } :
      { beside: `<button type="button" class="mc-ibtn mc-sm ar-parts" data-mc="ar-parts" aria-haspopup="true" aria-expanded="false" aria-label="${o.t('其他部分', 'Other parts')}">${o.icon('caret')}</button>` };
  }

  // What was drawn last, with the part it asked for: that is read once this is in sight. The element carries the name it is found by.
  asking(id, html, more) {
    const reads = this.reads.splice(0);
    if (reads.length) this.wants.set(id, reads.find((r) => due(r.into)) || reads[0]);
    return chunk(id, html, { ...more, ...(reads.length && { see: id }) });
  }

  sheetChunks() { return this.sheet ? [chunk('sheet', this.formMarkup(this.sheet))] : []; }

  /** Draws what changed. `focus` is a selector for what gets the focus; else it stays where it is, also when its place was drawn anew. */
  paint(focus = '') {
    const { panel } = this;
    if (!this.shown) return;
    this.tools();
    this.watch();
    const doc = panel.root.ownerDocument, active = doc.activeElement, keep = panel.focusKey(), { pop } = panel, before = this.deeds;
    for (const [name, chunks] of Object.entries(this.columns())) {
      const el = panel.$(`[data-ar="${name}"]`);
      if (el) patch(el, chunks);
    }
    this.fill();
    this.folds();
    this.frame();
    // An open menu belongs to the control that took the place of the one it was opened from.
    if (pop && !pop.anchor?.isConnected) (pop.anchor = panel.find(this.again(pop.anchor, before)) || pop.anchor)?.setAttribute('aria-expanded', 'true');
    const lost = active !== doc.body && !active?.isConnected;
    if (lost && keep) keep.selector = this.again(active, before) || keep.selector;
    const target = panel.find(focus) || (lost || focus ? panel.find(!focus && keep?.selector) || panel.find(TITLE) : null);
    if (target) {
      target.focus({ preventScroll: true });
      if (focus) target.scrollIntoView?.({ block: 'nearest' });
      else if (keep?.caret) try { target.setSelectionRange?.(...keep.caret); } catch { /* Not a text field. */ }
    }
    this.watch();
    queueMicrotask(() => this.next());
  }

  // The selector of the control that stands now for `el`, which the last drawing took away. One with a deed is known by the
  // deed, as its number may be its neighbour's by now, and where several do the same by which of them it was.
  again(el, before) {
    const i = Number(el?.dataset?.i), did = el?.dataset?.mc === 'ar-do' && sense(before[i]);
    const alike = (deeds) => deeds.flatMap((deed, n) => (sense(deed) === did ? [n] : [])), now = did ? alike(this.deeds) : [];
    return now.length ? `[data-mc="ar-do"][data-i="${now[alike(before).indexOf(i)] ?? now.at(-1)}"]` : placeOf(el);
  }

  // A long text is folded, so that what stands below it is in sight. How high it is, is looked at once when it was drawn; from
  // then on it is as somebody left it. Whatever goes into its hidden part opens it.
  folds() {
    const { panel, book, rec } = this;
    let shut = false;
    for (const el of panel.root.querySelectorAll('[data-long]')) {
      const key = rec.id + ' ' + el.dataset.long, [body, button] = el.children;
      if (!heights.has(el)) heights.set(el, body.scrollHeight > HIGH);
      const long = heights.get(el), open = book.unfolded.has(key), words = open ? this.o.t('收起', 'Show less') : this.o.t('展开', 'Show all');
      body.classList.toggle('ar-shut', long && !open);
      button.hidden = !long;
      if (button.textContent !== words) button.textContent = words;
      button.setAttribute('aria-expanded', String(open));
      shut ||= long && !open;
    }
    if (!shut || this.jumper) return;
    const { root } = panel, look = ({ target }) => target.closest?.('.ar-shut') && this.unfold(target.closest('[data-long]'), true);
    this.jumper = () => ['focusin', 'scroll'].forEach((type) => root.removeEventListener(type, look, true));
    for (const type of ['focusin', 'scroll']) root.addEventListener(type, look, true);
  }

  unfold(el, open) {
    const { unfolded } = this.book, key = this.rec.id + ' ' + el.dataset.long;
    if (open) {
      if (unfolded.size >= TEXTS) unfolded.delete([...unfolded][0]);
      unfolded.add(key);
    } else unfolded.delete(key);
    this.folds();
    if (!open) el.closest('.ar-sec')?.scrollIntoView?.({ block: 'nearest' });
  }

  frame() {
    const { panel, view, rec, book } = this, split = panel.$('.mc-split'), was = this.barDrawn;
    split.classList.toggle('mc-selected', !!view.list || this.covers);
    split.classList.toggle('ar-alone', !rec && view.list !== 'flat');
    split.inert = !!this.sheet || !!panel.$('.mc-create');
    panel.$('.mc-dbody').classList.toggle('mc-props-open', !!rec?.opts.side);
    this.mark();
    if (this.bar() !== was) panel.renderBar();
    panel.finder.fit();
  }

  // One row is the current one. It is the only one the Tab key stops at; the arrow keys go on from there.
  mark() {
    const rows = [...this.panel.$('[data-ar="list"]').querySelectorAll('.ar-row')].filter((el) => el.dataset.mc !== 'ar-tab'), on = rows.find((el) => el.dataset.key === this.rec?.id);
    for (const el of rows) {
      if (el === on) el.setAttribute('aria-current', 'true');
      else el.removeAttribute('aria-current');
    }
    this.tabStop(rows, on || rows[0]);
  }
  // The ⋯ of a row goes with it.
  tabStop(rows, at) { for (const el of rows) for (const x of el.parentNode.children) x.tabIndex = el === at ? 0 : -1; }

  // What the view has to say over the record, and that nobody knows whether the last change was made.
  note(text = '') {
    const { o, rec } = this, warn = (words, more = '') => `<div class="mc-note mc-warn mc-lock"${more && ' role="alert"'}><span>${o.esc(words)}</span>${more}</div>`;
    return (text ? warn(text) : '') + (rec && this.state.unsure.has(this.lock(rec.id)) ? warn(this.doubt(),
      pressHtml('ar-refresh', o.t('刷新', 'Refresh'), '', '', o.icon('refresh'))) : '');
  }
  doubt() { return this.o.t('没等到结果，可能已经做了。刷新后核对，不要重复提交。', 'No answer came, but it may have been done. Refresh and check before trying again.'); }

  // ── The list ──

  matches(x) {
    const { view, o, book } = this, words = book.query.trim().toLowerCase();
    if (!Object.entries(book.filters).every(([key, value]) => o.w(view.filters[key][1](x, o)) === value)) return false;
    if (!words || view.asks) return true;
    if (view.tree?.branch(x)) return false;
    const row = view.list === 'flat' ? view.line(x, o) : view.row(x, o), known = Object.values(view.filters || {}).map(([, value]) => value(x, o));
    return [row.title, row.key, row.text, row.why, ...all(row.sub), ...all(row.small), x.note, ...known].map(o.w).join(' ').toLowerCase().includes(words);
  }

  // The program is asked for these words. Without any there is nothing that was found.
  search(words) {
    const { book } = this;
    book.asked = words;
    if (words) return age(book.list);
    Object.assign(book, { rows: [], list: slot() });
    this.select('', false);
  }

  groups(rows = this.book.rows) {
    const { sort, tree } = this.view;
    if (tree && !this.book.query) return this.branches(rows);
    return grouped(sort ? [...rows].sort(sort) : rows, this.view);
  }
  ordered() {
    const { tree } = this.view, rows = this.groups().flatMap(([, list]) => list);
    // Of a tree the records, those in closed branches when there is no other.
    return !tree ? rows : [rows, this.book.rows].map((list) => list.filter((x) => !tree.branch(x))).find((list) => list.length) || [];
  }

  // The rows of a tree that no closed branch hides, by the group of the topmost one, and how many records there are.
  branches(rows) {
    const { view, book } = this, { up, branch } = view.tree, all = nested(rows, up), group = (x) => view.group?.(x.top) ?? '';
    let shut = Infinity; // the level of the closed branch above
    const shown = all.filter((x) => {
      if (x.level > shut) return false;
      shut = branch(x) && book.folded.has(x.id) ? x.level : Infinity;
      return true;
    });
    return grouped(shown, { groups: view.groups, group }).map(([key, list]) => [key, list, all.filter((x) => !branch(x) && group(x) === key).length]);
  }

  // Opens the branches above a row, so that it can be seen.
  uncover(id, { rows, folded, view } = this.book) {
    const of = new Map(rows.map((x) => [x.id, x]));
    for (let up = of.get(id), n = 0; up && n < 40; n++) folded.delete((up = of.get(view.tree.up(up)))?.id);
  }

  // The rows that match, as many as are drawn by now, with the heads of their groups. `more`: there are others.
  rowsOf(draw, tag) {
    const { view, book, o, found } = this, out = [], rows = found ? found.rows : book.rows.filter((x) => this.matches(x)), say = (id, words) => out.push(chunk(id, `<p class="ar-none">${o.esc(o.w(words))}</p>`, { tag }));
    const { searches } = this;
    let left = this.eye ? book.most : Infinity;
    const groups = found ? [['', rows]] : this.groups(rows), plain = plainGroup(view);
    if (!rows.length) say('none', found ? ['没有找到', 'Nothing found'] : ['没有匹配的', 'No matches']);
    else if (plain && !book.query && !groups.some(([key]) => key === plain[0])) say('none', view.none);
    for (const [key, list, n = list.length] of groups) {
      const folded = book.folded.has(key) && !book.query, label = o.w(view.groups?.[key] ?? key);
      if (!folded && !left) return { out, more: true };
      if (label) out.push(chunk('group ' + key, groupHtml(o, { key, label, n, folded }), { tag }));
      if (folded) continue;
      out.push(...list.slice(0, left).map(draw));
      if (list.length > left) return { out, more: true };
      left -= list.length;
    }
    if ((found || book).cut) say('cut', [`只显示前 ${(found || book).rows.length} 个`, `Only the first ${(found || book).rows.length}`]);
    if (view.end) say('end', view.end);
    if (searches) say('search', view.finds.hint);
    return { out, more: false };
  }

  // Why there is no list: the program has none, it cannot be read, or nothing is in it. '' when there is one or it is being read.
  empty() {
    const { view, book, o } = this, { icon } = view, act = (key, sign, word) => `<button type="button" class="mc-btn mc-primary" data-mc="${key}">${o.icon(sign)}<span>${o.esc(word)}</span></button>`;
    if (view.list === 'none' || book.rows.length) return '';
    if (book.gone) return stateHtml(o, { icon, title: ['这个 CLI 没有这一页的命令', 'Not available with this CLI'], text: ['更新 multica 后再来看看。', 'Update multica and come back.'] });
    if (book.list.error) return stateHtml(o, { icon, title: ['没读出来', 'Not loaded'], text: book.list.error, act: act('ar-refresh', 'refresh', o.t('重试', 'Retry')) });
    if (view.asks && !book.asked) return stateHtml(o, { icon, title: view.find });
    return book.list.at && !book.list.old ? stateHtml(o, { icon, title: view.asks ? ['没有找到', 'Nothing found'] : view.none, act: this.adds().length && !view.list ? act('ar-new', 'plus', this.addWord()) : '' }) : '';
  }

  list(state) {
    const { view, book, o } = this, li = (id, html, cls) => chunk(id, html, { tag: 'li', class: cls });
    if (view.list) return { list: this.tabs().map((v) => li(v.key, tabRowHtml(o, this.tab(v)))), near: [] };
    // Other words were searched for: what the last ones found is no answer to them.
    if (state || !book.rows.length || (view.asks && book.list.old)) return { list: [li('state', state || waitHtml(o), state && 'ar-state')], near: [] };
    const { found } = this;
    if (found && !found.list.at) return { list: [li('state', found.list.error ? errorHtml(o, found.list.error, 'found') : waitHtml(o))], near: [] };
    let glances = GLANCES;
    const { out, more } = this.rowsOf((x) => {
      // What a busy one is at is read for the first few of them, once their rows are in sight.
      const asks = view.glance?.of(x) && glances-- > 0;
      if (asks) this.wants.set('row' + x.i, { into: this.glance(x, true), read: view.glance.read, args: { id: x.id } });
      const level = view.tree && x.level;
      Object.assign(this, { about: x.id, line: x });
      return chunk(x.id, rowHtml(o, view.row(x, o), { ...x, level }, asks ? 'row' + x.i : '', level && view.tree.branch(x) ? !book.folded.has(x.id) : undefined), { tag: 'li', level });
    }, 'li');
    Object.assign(this, { about: this.rec?.id, line: undefined });
    return { list: out, near: more ? [NEAR] : [] };
  }

  lines(state) {
    const { view, book, o } = this;
    if (state || !book.rows.length) return { main: state ? [] : [chunk('wait', waitHtml(o))], more: [] };
    const { out, more } = this.rowsOf((x) => {
      Object.assign(this, { about: x.id, line: x });
      return chunk(x.id, lineHtml(o, view.line(x, o), 'all:' + x.id));
    });
    this.about = this.line = undefined;
    return { main: out, more: more ? [NEAR] : [] };
  }

  tab(v) {
    const { o } = this, b = this.state.books.get(v.key);
    return { key: v.key, icon: v.icon, name: o.w(v.name), on: v === this.view, n: b?.list.at && v.list !== 'none' && !v.asks ? (v.counts ? b.rows.filter(v.counts).length : b.rows.length) + (b.cut ? '+' : '') : '' };
  }

  toolbar() {
    const { view, book, o } = this;
    if (view.list) return '';
    const filters = book.rows.length ? Object.entries(view.filters || {}).map(([key, [label]]) => ({ key, label: o.w(label), value: book.filters[key] || '' })) : [];
    return tabsHtml(o, this.tabs().map((v) => this.tab(v)), 'mc-seg-list') + (filters.length ? `<div class="mc-chips">${filtersHtml(o, filters)}</div>` : '');
  }

  foot() {
    const { book, o, panel } = this, label = o.t('刷新', 'Refresh'), space = o.esc(panel.active.workspace || panel.active.name), { at, error } = this.view.list === 'none' ? this.rec.open : book.list;
    // What was read before is still there when it could not be read again. How old it is would then sound as if it had been.
    const stamp = at && error ? `<span class="mc-stamp ar-stale" role="status" title="${o.esc(error)}">${o.t('没更新成', 'Not updated')}</span>` : `<span class="mc-stamp">${at ? o.esc(panel.ago(at)) : ''}</span>`;
    return `<button type="button" class="mc-ibtn mc-sm" data-mc="ar-refresh" aria-label="${label}" title="${label}">${o.icon('refresh')}</button>${stamp}` +
      `<span class="mc-grow"></span><span class="mc-ws" title="${space}">${space}</span>`;
  }

  // Fields this version does not know, closed at the end.
  others(list) {
    const { o } = this, on = !!o.opt('others');
    return groupHtml(o, { label: o.t('其他信息', 'Other fields'), n: list.length, folded: !on }, { opt: ['others', !on] }) +
      (on ? `<dl class="ar-others">${list.map((f) => `<dt>${o.esc(f.name)}</dt><dd>${o.esc(f.value)}</dd>`).join('')}</dl>` : '');
  }

  // ── The bar ──

  get query() { return this.book?.query || ''; }
  // What the button in the bar, or beside the title of a flat page, can make or do. It belongs to no record.
  adds() {
    const { add = [{ act: 'create' }] } = this.view;
    return some(typeof add === 'function' ? add(this.book.rows, this.o) : add).map((d) => ({ ...d, id: '' })).filter((d) => this.can(d));
  }
  addWord() { return this.o.w(this.view.adding || ['新建', 'New']); }

  /** The page's part of the window's top bar: its tabs, the search and the button for a new one. */
  bar() {
    const o = this.tools(), { view, panel, book } = this, word = o.esc(this.addWord());
    return this.barDrawn = (view.list ? '' : tabsHtml(o, this.tabs().map((v) => this.tab(v)), 'mc-seg-bar')) + (view.list === 'none' || book.gone ? '<span class="mc-grow"></span>' : panel.searchBox('ar-', o.w(view.find))) +
      (this.adds().length && !view.list ? `<button type="button" class="mc-btn mc-primary mc-small mc-new" data-mc="ar-new" aria-label="${word}" title="${word}">${o.icon('plus')}<span>${word}</span></button>` : '');
  }

  // ── What is in sight ──

  watch() {
    const { panel } = this, win = panel.root.ownerDocument.defaultView;
    if (!win?.IntersectionObserver) return;
    this.eye ||= new win.IntersectionObserver((entries) => this.sees(entries));
    for (const el of panel.root.querySelectorAll('[data-see], [data-near]')) this.eye.observe(el);
  }

  sees(entries) {
    if (!this.shown || !this.eye) return;
    let more = false;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) { this.sight.delete(target); continue; }
      this.sight.add(target);
      const { near } = target.dataset;
      if (!near || !target.isConnected) continue;
      more = true;
      if (near === 'list') this.book.most += ROWS;
      else this.rec.most[near] = (this.rec.most[near] || ROWS) + ROWS;
      // Looked at again after the drawing, it tells whether the rows that came are enough.
      this.eye.unobserve(target);
    }
    if (more) this.paint();
    else this.next();
  }

  // ── Clicks ──

  act(key, el) {
    if (!this.shown || el?.getAttribute('aria-disabled') === 'true') return;
    const { panel, book, rec, view } = this, i = Number(el?.dataset.i), name = el?.dataset.key, form = this.formOf(el);
    panel.dismissFailure();
    switch (key) {
      case 'ar-tab': {
        return name === this.key ? this.paint() : this.open(name);
      }
      case 'ar-parts': return this.choices(el, this.title, this.tabs().map((v) => ({ name: this.o.w(v.name), on: v === view, icon: this.o.icon(v.icon), meta: String(this.tab(v).n), take: () => this.open(v.key) })));
      case 'ar-row': return this.show(name);
      case 'ar-back': return this.toList();
      case 'ar-fold':
        if (!book.folded.delete(name)) book.folded.add(name);
        return this.paint();
      case 'ar-filter': return this.filter(name, el);
      case 'ar-unfilter':
        delete book.filters[name];
        return this.paint(`[data-mc="ar-filter"][data-key="${name}"]`);
      case 'ar-clear-query':
        if (view.asks) this.search('');
        return this.seek('', () => {
          panel.renderBar();
          this.paint('[data-field="ar-query"]');
        });
      case 'ar-refresh': return this.refresh();
      case 'ar-retry': return this.retry(name);
      case 'ar-new': return this.adds().length > 1 ? this.menu(this.adds(), el) : this.adds().length && this.perform(this.adds()[0], el);
      case 'ar-do': return this.do(this.deeds[i], el);
      case 'ar-item': return this.do(this.items[i], panel.trigger);
      case 'ar-no': return this.unask();
      case 'ar-yes': return this.pending && this.send(this.pending, {}, el);
      case 'ar-long': return this.unfold(el.closest('[data-long]'), el.getAttribute('aria-expanded') !== 'true');
      case 'ar-side':
        rec.opts.side = !rec.opts.side;
        return this.paint();
      case 'ar-help':
        if (panel.pop?.anchor === el) return panel.closePop(true);
        return panel.openPop('help', el, `<div class="mc-menu ar-help" role="note">${this.o.esc(el.getAttribute('title'))}</div>`);
      case 'ar-save': return form && this.submit(form, el);
      case 'ar-cancel': return form && this.cancel(form);
      case 'ar-keep':
        form.asked = false;
        return this.paint(this.firstField(form));
      case 'ar-drop': return this.drop(form);
      case 'ar-wide':
        form.wide = !form.wide;
        this.redraw(form, '[data-mc="ar-wide"]');
        return panel.find('.ar-spare .mc-field')?.scrollIntoView?.({ block: 'nearest' });
      case 'ar-flip': return this.set(form, name, !form.values[name], `[data-mc="ar-flip"][data-key="${name}"]`);
      case 'ar-put':
        if (el.dataset.v !== undefined) return this.set(form, name, el.dataset.v, `[data-field="ar-f-${name}"]`);
        return this.set(form, name, this.fieldOf(form, name).values[i], placeOf(el));
      case 'ar-pick': return this.pickInto(form, name, el);
      case 'ar-turn': return this.turn(form, name, el);
      case 'ar-peek':
        form.peek = !form.peek;
        return this.redraw(form, '[data-mc="ar-peek"]');
    }
  }

  /** Shows a record that was chosen. In a narrow window it covers the list, so its name gets the focus. */
  show(id) {
    const { panel } = this;
    this.select(id, true);
    for (const name of ['.ar-main', '.ar-side']) panel.$(name).scrollTop = 0;
    this.paint();
    if (this.narrow) panel.find(TITLE)?.focus({ preventScroll: true });
  }

  // List and record share one column, and the record is on show.
  get narrow() { return this.book.open && !this.view.list && !this.panel.$('[data-ar="list"]')?.getClientRects().length; }

  toList() {
    const { book, rec } = this;
    book.open = false;
    if (rec) rec.opts.side = false;
    this.paint(`[data-mc="ar-row"][data-key="${rec?.id}"]`);
  }

  retry(name) {
    const { rec, book } = this;
    book.again = false;
    age(name === 'open' ? rec.open : name === 'found' ? this.found.list : this.wants.get(name)?.into || book.list);
    this.paint();
  }

  filter(key, el) {
    const { book, o, view } = this, [label, value] = view.filters[key], now = book.filters[key], again = () => this.paint(`[data-mc="ar-filter"][data-key="${key}"]`);
    const values = [...new Set(this.ordered().map((x) => o.w(value(x, o))).filter(Boolean))];
    return this.choices(el, o.w(label), [{ name: o.t('全部', 'All'), on: !now, take: () => { delete book.filters[key]; again(); } },
      ...values.map((v) => ({ name: v, on: v === now, take: () => { book.filters[key] = v; again(); } }))], values.length > 8);
  }

  // A list to choose one thing of the page from: `{name, on, icon, meta, take}`. A `long` one can be searched.
  choices(el, name, list, long = list.length > 8) {
    const { panel } = this;
    if (panel.pop?.anchor === el) return panel.closePop(true);
    return panel.openPop('filter', el, '', { def: { name }, filter: long, index: Math.max(0, list.findIndex((x) => x.on)), source: list.map((x) => ({ ...x, label: x.name, current: x.on })), take: (item) => {
      panel.closePop(true);
      item.take();
    } });
  }

  // `more`: the commands no page uses stand below what can be done with a record here.
  menu(deeds, el, more = []) {
    const { panel, o } = this;
    if (panel.pop?.anchor === el) return panel.closePop(true);
    // What a program lacks leaves no line at an edge and none beside another.
    const items = deeds.filter((d) => this.can(d)).filter((d, i, all) => !d.sep || (all[i + 1] && !all[i + 1].sep && all.findIndex((x) => !x.sep) < i));
    if (items.length && !more.length && items.every((d) => d.opt)) {
      return this.choices(el, el.textContent.trim() || el.title, items.map((d) => ({ name: o.w(d.label), on: d.on ?? o.opt(d.opt[0]) === d.opt[1], take: () => this.do(d, el) })));
    }
    this.items = [...items, ...more.map((command) => ({ command }))];
    const entry = (label, i, { danger, title } = {}) => ({ mc: 'ar-item', label, danger, attrs: ` data-i="${i}"${title ? ` title="${o.esc(title)}"` : ''}` });
    return panel.openPop('more', el, mcActions(o.t('更多', 'More'), [...items.map((d, i) => (d.sep ? d : entry(o.w(this.spec(d).label) || (d.names && this.nameOf(d)) || d.act, i, { danger: this.info(d.act)?.danger }))),
      ...(items.length && more.length ? [{ sep: true }] : []), ...more.map((c, i) => entry(c.path, items.length + i, { title: c.summary }))]));
  }

  do(deed, el) {
    const { panel, rec, book } = this, from = [...this.place, placeOf(el)];
    if (!deed || !this.can(deed)) return;
    if (deed.menu) return this.menu(deed.menu, el, deed.more ? this.commands() : []);
    if (deed.opt) {
      if (deed.also) this.besides({ id: deed.id, ...deed.also });
      const [key, value] = deed.opt, shut = deed.shut && rec?.opts.side;
      // What it shows stands in the main column, which the values cover in a narrow window. They close, and this control with them.
      if (shut) rec.opts.side = false;
      if (rec && !deed.stay) rec.opts[key] = value;
      else {
        delete rec?.opts[key];
        book.opts[key] = value;
      }
      return this.paint(shut ? TITLE : '');
    }
    if (deed.command) return panel.openCommand(deed.command.path, rec?.id ? [rec.id] : [], from);
    if (deed.give) return panel.openCreate(false, deed.give);
    if (deed.url) return panel.previewWeb(el, deed.url);
    if (deed.web) return this.goWeb(deed.web, el);
    if (deed.open) return this.open(...deed.open);
    if (deed.pick) return this.tick(deed, el);
    if (deed.stop) return this.ask({ ...deed, ask: ['停止这次运行？', 'Stop this run?'], label: ['停止', 'Stop'], no: ['继续运行', 'Keep running'] });
    if (deed.also) this.besides({ id: deed.id, ...deed.also });
    if (deed.issue) return panel.openIssueFrom(deed.issue, deed.run, from, deed.comment);
    return this.perform(deed, el);
  }

  // A page of the board on the web, for what cannot be done here. Its address has the short name of the workspace, which is
  // asked for once; without it the board opens.
  goWeb(path, el) {
    const { panel, state } = this, { web } = panel.active, slug = state.slug || panel.detail?.workspaceSlug;
    const show = (name) => panel.previewWeb(el, name ? `${web}/${name}/${path}` : web);
    return slug || state.slug === '' ? show(slug) : this.runAt(el, 'areaRead', { area: 'workspace', read: 'open' }, (a) => show(state.slug = String(a.record?.slug || '')));
  }

  perform(deed, el) {
    const { panel, book } = this, spec = this.spec(deed);
    if (!this.can(deed)) return;
    // What is sent whole must not be made from a list that is an hour old: the list is read first, and the row is the one it has now.
    if (spec.fresh && Date.now() - book.list.at >= KEEP) {
      const place = placeOf(el);
      return this.runAt(el, 'areaRead', { area: this.area, read: readOf(this.view) }, (a) => {
        if (!a.ok) return panel.message(panel.errorText(a.error), 'warn', 'detail');
        this.listRead(book, a);
        this.paint();
        const row = book.rows.find((x) => x.id === deed.id);
        return (row || !deed.id) && this.perform({ ...deed, ...(row && { row }), fresh: false }, panel.find(place) || el);
      });
    }
    if (this.hidden(deed)) return panel.message(panel.errorText('HIDDEN_TEXT'), 'info', 'detail');
    // With values of its own it is complete, unless something is still needed.
    if (deed.names || (spec.title && (!deed.with || this.fields(deed).some((x) => x.required)))) return this.edit(deed, el);
    if (spec.ask || this.info(deed.act).danger) return this.ask(deed);
    if (el?.getAttribute('role') === 'switch') this.flip(el);
    return this.send(deed, {}, el);
  }

  // A switch moves at once. It goes back when the change was not made.
  flip(el) { el.setAttribute('aria-checked', String(el.getAttribute('aria-checked') !== 'true')); }

  // The question stands where it was asked for, and the focus goes back there with a no.
  ask(deed) {
    this.pending = { at: '', ...deed, from: this.panel.focusKey()?.selector };
    this.paint('[data-mc="ar-no"]');
  }
  question() {
    const { ask, label, go, no } = this.spec(this.pending), word = this.o.w(label);
    return askHtml(this.o, { text: ask || [`${word}？`, `${word}?`], label: go || label, no });
  }
  unask() {
    const from = this.pending?.from;
    this.pending = null;
    this.paint(from || TITLE);
  }

  // ── Changing values ──

  // Changes the fields a deed names, each kind in its own way: a menu for one of several, else a form.
  edit(deed, el) {
    const fields = this.fields(deed), [x] = fields;
    if (!x) return;
    if (deed.names?.length !== 1 || !MENU.includes(x.kind)) return this.begin(deed, fields, el);
    return this.choose(x, this.valueOf(x), el, (item, at) => {
      this.panel.closePop(true);
      if (!item.current) return this.send(deed, { [x.name]: sent(x, x.kind === 'choice' ? item.value : item.id ? item : null) }, at);
    });
  }

  // The record or the row a deed changes. There is none for something new.
  aboutOf(deed) { return deed.row || (adds(deed.act) ? null : this.record); }

  valueOf({ get, name, about }) { return get ? get(about || {}) : about?.[name]; }

  // The list of what a field can be set to. `many` lets several be ticked. `take` gets the one chosen and the control it was opened from.
  choose(x, now, el, take, { many = false, closed } = {}) {
    const { panel, o } = this, have = new Set(all(now).map((v) => v?.id ?? v));
    if (panel.pop?.anchor === el) return panel.closePop(true);
    return this.options(x, (list) => {
      const source = list.map((item) => ({ ...item, label: item.name, current: have.has(item.id) }));
      if (x.clear && !many) source.unshift({ id: '', label: o.w(x.empty) || o.t('无', 'None'), current: !have.size });
      panel.openPop('filter', el, '', { def: { name: o.w(x.label) }, source, filter: source.length > 8, multi: many, closed, index: Math.max(0, source.findIndex((s) => s.current)),
        take: (item) => take(item, panel.pop.anchor) });
    });
  }

  // Its own values, people of the panel's directory, or the records of another area, each read when it is needed.
  options(x, then) {
    const { panel, o } = this, people = { member: ['成员', 'Members'], agent: ['智能体', 'Agents'], squad: ['小队', 'Squads'] };
    if (x.values) return then(x.values.map((v) => ({ id: v, value: v, name: o.w(x.words?.[v]) || v })));
    if (x.of || x.from === 'projects') {
      const found = () => then(x.of ? x.of.flatMap((kind) => panel.directory[kind + 's'].map((p) => ({ id: p.id, name: p.name, kind, group: x.of.length > 1 ? o.w(people[kind]) : '', icon: o.avatar({ ...p, kind }) }))) : panel.directory.projects);
      return panel.directory ? found() : panel.loadDirectory(found);
    }
    const [area, make] = rowsFrom(x.from);
    return area && this.run('areaRead', { area, read: 'list' }, (a) => (a.ok ? then(a.rows.flatMap((r, i) => some(all(make(r, i, a.rows, x.about)))).map((item) => ({ ...item, meta: o.w(item.meta), group: o.w(item.group) }))) : panel.message(panel.errorText(a.error), 'warn', 'detail')));
  }

  // Ticks what the record has of another area. Each press is a change of its own: given or turned on, turned off or taken
  // away. What it has and nobody can take away here is not in the list.
  tick(deed, el) {
    const { panel } = this, have = new Map((deed.have || this.answerOf(deed.pick).data?.rows || []).map((r) => [r.id, r])), off = all(deed.off).find((act) => this.can({ act, id: deed.id }));
    const [area, make] = rowsFrom(deed.from), left = (...args) => some(all(make(...args))).filter((x) => off || !have.has(x.id) || have.get(x.id).on === false);
    return this.choose({ label: deed.label, from: [area, left] }, [...have.values()].filter((r) => r.on !== false), el, (item, at) => {
      panel.closePop(true);
      const act = item.current ? off : have.has(item.id) ? deed.on : deed.add;
      return act && this.send({ act, id: deed.id, sub: item.id, after: [deed.pick] }, {}, at);
    }, { many: true });
  }

  // ── Forms. What was typed stays for the visit, until it is sent or given up ──

  // The form over the page. It stays with the view it was opened on.
  get sheet() {
    const f = this.state.sheet;
    return f?.view === this.view ? f : null;
  }
  formOf(el) {
    const n = Number(el?.closest?.('[data-form]')?.dataset.form);
    return [...this.state.forms.values()].find((f) => f.n === n) || null;
  }
  formKey(deed) { return [this.key, deed.id ?? this.about, deed.sub, deed.act, deed.names, JSON.stringify(deed.with)].join(' '); }

  begin(deed, fields, el) {
    const { forms } = this.state, { o } = this, spec = this.spec(deed), key = this.formKey(deed);
    let f = forms.get(key);
    if (!f) {
      const base = {}, values = {};
      for (const x of fields) {
        values[x.name] = base[x.name] = this.valueOf(x);
        if (x.start !== undefined && adds(deed.act)) values[x.name] = typeof x.start === 'function' ? x.start(o) : x.start;
      }
      Object.assign(values, spec.start?.(deed.row || this.shownFor(deed), o));
      const first = fields.filter((x) => !x.spare), few = first.length ? first : fields;
      const place = deed.names && fields.length === 1 && fields[0].kind === 'text' ? 'text' : few.length < 4 && few.every(short) ? 'pop' : 'sheet';
      f = { n: ++this.count, key, view: this.view, deed, base, values, place, dirty: false, late: false, along: this.along(deed), from: this.panel.focusKey()?.selector };
      if (forms.size >= FORMS) forms.delete([...forms.values()].find((x) => !x.dirty)?.key || forms.keys().next().value);
      forms.set(key, f);
    }
    if (f.place === 'pop') return this.popForm(f, el);
    if (f.place === 'sheet') this.state.sheet = f;
    this.paint(this.firstField(f));
  }

  popForm(f, el) {
    const { panel } = this;
    if (panel.pop?.anchor === el) return panel.closePop(true);
    panel.openPop('propform', el, this.formMarkup(f), { form: f, closed: () => { if (!f.going) this.state.forms.delete(f.key); } });
    this.fill();
    const field = panel.pop?.el.querySelector('[data-field]');
    field?.focus({ preventScroll: true });
    if (field?.tagName === 'INPUT') field.select?.();
  }

  // The fields of a form as they are now: some are there only with a certain value of another one.
  formFields(f) { return this.fields(f.deed).filter((x) => !x.when || x.when(f.values)); }
  // Options of the program that the area does not know go by their own name.
  extras(f) { return f.deed.names ? [] : some(this.info(f.deed.act)?.extra).map((x) => ({ name: x.flag, kind: EXTRA[x.type] || 'line', required: x.required, note: x.desc, spare: true })); }

  formMarkup(f) {
    const { o } = this, spec = this.spec(f.deed), list = [...this.formFields(f).map((x) => (x.seen ? { ...x, seen: this.often(x.seen) } : x)), ...this.extras(f)];
    const rare = list.filter((x) => x.spare && !x.required), spare = rare.length < list.length ? rare : [], fields = list.filter((x) => !spare.includes(x)), [x] = fields;
    // The text as it is now, when somebody else changed it. Where the program looks after that itself, only once it has said so.
    const now = f.place === 'text' ? this.valueOf(x) : undefined, moved = now !== undefined && !same(sent(x, now), sent(x, f.base[x.name])) && (f.late || !Object.keys(f.along).length);
    const note = f.unsure ? this.doubt() : f.late ? o.t('刚被别人改过，没有保存。再存一次会换成这里的内容。', 'Somebody else changed it just now, so this was not saved. Saving again puts this in its place.') :
      moved ? o.t('原来的内容已经变了，保存会覆盖它。', 'The text was changed meanwhile. Saving replaces it.') : '';
    return formHtml(o, f, { title: o.w(spec.title) || this.nameOf(f.deed), fields, spare, go: o.w(spec.go) || o.t('保存', 'Save'),
      note: note && `<div class="mc-note mc-warn mc-desc-note" role="alert"><span>${note}</span>${f.unsure ? pressHtml('ar-refresh', o.t('刷新', 'Refresh')) : moved ? pressHtml('ar-peek', o.t('看现在的', 'Show it'), '', ` aria-expanded="${!!f.peek}"`) : ''}</div>`,
      peek: moved && f.peek ? this.markdown(now || '') : '',
      asked: f.asked ? askHtml(o, { text: ['放弃没保存的修改？', 'Discard unsaved changes?'], label: ['放弃', 'Discard'], no: ['继续编辑', 'Keep editing'], keys: ['ar-keep', 'ar-drop'] }) : '' });
  }

  // The values that other rows have, the most frequent first.
  often(of) {
    const times = new Map();
    for (const v of this.book.rows.map(of)) if (v) times.set(v, (times.get(v) || 0) + 1);
    return [...times].sort((a, b) => b[1] - a[1]).map(([v]) => v);
  }

  // The form of a long text, in the place of the text.
  editor(deed) {
    const f = this.state.forms.get(this.formKey({ id: this.about, ...deed }));
    // The part it belongs to may have been read again.
    if (f && deed.row) f.deed = { ...f.deed, row: deed.row };
    return f ? this.formMarkup(f) : '';
  }

  firstField(f) { return ['[data-field]', '[data-mc="ar-pick"]', '[data-mc="ar-put"]'].map((x) => `[data-form="${f.n}"] ${x}`).join(', '); }

  // Fields hold no values in the markup. What was typed is put into them, so that drawing the page never writes over it.
  fill() {
    for (const el of this.panel.root.querySelectorAll('[data-form] [data-field]')) {
      const f = this.formOf(el), { field } = el.dataset, own = field.startsWith('ar-f-');
      if (!f) continue;
      const name = own ? field.slice(5) : el.closest('[data-of]').dataset.of, v = f.values[name], half = (!own && cronParts(v)) || { day: 'own', time: '' };
      const text = own ? (el.type === 'datetime-local' ? localText(v) : Array.isArray(v) ? v.join('\n') : String(v ?? '')) :
        field.startsWith('ar-t-') ? this.fieldOf(f, name).text(v, el.dataset) : field === 'ar-day' ? (f.own ? 'own' : half.day) : half.time;
      if (el.value !== text) el.value = text;
      if (field === 'ar-day') this.say(el, v);
    }
  }

  redraw(f, focus) {
    if (f.place !== 'pop') return this.paint(`[data-form="${f.n}"] ${focus}`);
    const { pop } = this.panel;
    if (pop?.form !== f) return;
    pop.html = this.formMarkup(f);
    this.panel.paintPop();
    this.fill();
    pop.el.querySelector(focus)?.focus({ preventScroll: true });
  }

  fieldOf(f, name) { return this.formFields(f).find((x) => x.name === name); }

  // A field that its view draws was pressed, typed in (`text`) or given with Enter. While somebody types it is not drawn anew.
  turn(f, name, el, text, enter = false) {
    f.values[name] = this.fieldOf(f, name).turn(f.values[name], { ...el.dataset, ...(enter && { enter }) }, text);
    f.dirty = this.changed(f);
    if (text !== undefined && !enter) return;
    this.redraw(f, placeOf(el));
    this.panel.root.querySelector(`[data-form="${f.n}"] [data-of="${name}"] [data-on]`)?.focus({ preventScroll: true });
  }

  set(f, name, value, focus) {
    f.values[name] = value;
    f.dirty = this.changed(f);
    this.redraw(f, focus);
  }

  // Other words to search for, or none any more. What is found is looked at from its beginning, and after that the list where it was left.
  seek(words, draw) {
    const { panel, book } = this, list = [...panel.content.querySelectorAll('.mc-master .mc-scroll, .ar-flat .ar-main')].find((el) => el.getClientRects().length);
    if (!book.query.trim()) book.left = { top: list?.scrollTop || 0, most: book.most };
    const at = words.trim() ? { top: 0, most: ROWS } : book.left;
    Object.assign(book, { query: words, most: at.most });
    draw();
    if (list && !this.view.asks) list.scrollTop = at.top;
  }

  /** Something was typed or chosen in a field of this page. */
  typed(el, type) {
    const { panel, book } = this, { field } = el.dataset, f = this.formOf(el);
    if (field === 'ar-query' && type !== 'change') return this.seek(el.value, () => {
      panel.$('[data-mc="ar-clear-query"]').hidden = !el.value;
      if (!this.view.asks) this.paint();
    });
    if (!f) return;
    if (panel.invalidField?.field === el) panel.clearInvalid();
    if (field.startsWith('ar-t-')) return type === 'change' ? undefined : this.turn(f, field.slice(5), el, el.value);
    if (field.startsWith('ar-f-')) {
      const name = field.slice(5);
      f.values[name] = el.value;
      if (el.closest('.ar-cron')) this.say(el, el.value);
      // What the view draws round it, such as the colours beside one that was mixed, goes by the value.
      else if (type === 'change' && this.fieldOf(f, name)?.own) this.redraw(f, placeOf(el));
    } else {
      // A schedule by its day and its time. 自己写 shows it the way the board has it.
      const { of } = el.closest('[data-of]').dataset, now = cronParts(f.values[of]) || { day: '1-5', time: '09:00' };
      const split = () => !f.own && !!cronParts(f.values[of]), was = split(), [h, m] = (field === 'ar-time' && el.value || now.time).split(':').map(Number);
      f.own = field === 'ar-day' && el.value === 'own';
      if (!f.own) f.values[of] = `${m} ${h} * * ${field === 'ar-day' ? el.value : now.day}`;
      this.say(el, f.values[of]);
      if (split() !== was) this.redraw(f, f.own ? `[data-field="ar-f-${of}"]` : '[data-field="ar-day"]');
    }
    f.dirty = this.changed(f);
  }

  // The schedule being written, in words below it.
  say(el, cron) { el.closest('[data-of]').querySelector('[data-said]').textContent = cron ? this.o.when({ cron }) : ''; }

  pickInto(f, name, el) {
    const { panel } = this, x = this.fieldOf(f, name), many = MANY.includes(x.kind), focus = `[data-mc="ar-pick"][data-key="${name}"]`;
    const value = (item) => (item.id ? { id: item.id, name: item.name, kind: item.kind } : null);
    return this.choose(x, f.values[name], el, (item) => {
      if (!many) {
        panel.closePop(false);
        return this.set(f, name, x.kind === 'choice' ? item.value : value(item), focus);
      }
      const { pop } = panel, now = all(f.values[name]), had = now.some((v) => v.id === item.id);
      f.values[name] = had ? now.filter((v) => v.id !== item.id) : [...now, value(item)];
      f.dirty = this.changed(f);
      pop.source[item.i].current = !had;
      panel.paintPop();
      (pop.el.querySelector('[data-field="menu-filter"]') || pop.el.querySelector(`[data-i="${item.i}"]`))?.focus({ preventScroll: true });
    }, { many, closed: many ? () => this.redraw(f, focus) : undefined });
  }

  // What a form would send: only what differs from the record, and the first thing that is wrong with it.
  collect(f) {
    const values = {}, { t } = this.panel, fields = [...this.formFields(f), ...this.extras(f)], about = f.deed.row || this.record;
    let wrong = null;
    for (const x of fields) {
      const now = sent(x, f.values[x.name]), was = sent(x, f.base[x.name]), most = x.max || (x.kind === 'text' ? LONG : LINE);
      const bad = x.required && !x.clear && nothing(now) ? t('这一项要填。', 'This is needed.') : same(now, was) ? '' : nothing(now) ? !x.clear && !nothing(was) && t('不能留空。', 'This cannot be empty.') :
        x.kind === 'number' ? !(now >= (x.min ?? -Infinity) && now <= (x.max ?? Infinity)) && t('这个数字不能用。', 'This number is not possible.') :
          (typeof now === 'string' && now.length > most && t(`最多 ${most} 字，现在 ${now.length} 字。`, `At most ${most} characters, now ${now.length}.`)) || this.o.w(x.wrong?.(now, about) || '');
      if (bad) wrong ||= { name: x.name, text: bad };
      if (same(now, was)) continue;
      // Options go to the program as text.
      values[x.name] = x.name.startsWith('--') && x.kind === 'number' ? String(now) : now;
      const partner = fields.find((y) => y.name === x.with);
      if (partner) values[partner.name] = sent(partner, f.values[partner.name]);
    }
    return { values, wrong };
  }
  changed(f) { return Object.keys(this.collect(f).values).length > 0; }

  submit(f, el) {
    const { panel } = this, { values, wrong } = this.collect(f);
    if (f.unsure) return;
    if (wrong) {
      if (panel.field('ar-f-' + wrong.name)) return panel.invalid('ar-f-' + wrong.name, wrong.text);
      panel.root.querySelector(`[data-form="${f.n}"] [data-mc="ar-pick"][data-key="${wrong.name}"]`)?.focus({ preventScroll: true });
      return panel.message(this.nameOf({ names: [wrong.name] }) + panel.t('：', ': ') + wrong.text, 'warn', 'detail');
    }
    if (!Object.keys(values).length) return this.drop(f);
    // A small form closes meanwhile, so the value it belongs to is what waits.
    if (f.place === 'pop') f.at = panel.pop?.anchor;
    f.going = true;
    return this.send(f.deed, values, f.at || el, f);
  }

  cancel(f) {
    if (f.place === 'pop') return this.panel.closePop(true);
    if (!f.dirty) return this.drop(f);
    f.asked = true;
    this.paint('[data-mc="ar-keep"]');
  }

  // Closes a form. The focus goes back to what opened it.
  drop(f) {
    this.close(f);
    if (f.place === 'pop') return this.panel.closePop(true);
    this.paint(f.from || TITLE);
  }
  close(f) {
    this.state.forms.delete(f.key);
    if (this.state.sheet === f) this.state.sheet = null;
  }

  /** Whether something typed on these pages would go with them, and letting go of it. */
  get unsaved() { return [...this.state.forms.values()].some((f) => f.dirty && f.place !== 'pop'); }
  discard() {
    this.state.forms.clear();
    this.state.sheet = null;
  }

  // ── Sending ──

  send(deed, values, el, f = null) {
    const { book, rec, area } = this, spec = this.spec(deed), id = deed.id ?? rec?.id;
    const kinds = this.info(deed.act)?.fields || [], more = Object.entries(deed.with || {}).map(([name, v]) => [name, sent(kinds.find((x) => x.name === name) || {}, v)]);
    // The state a form began with goes along, and after somebody else was faster the one that was read since.
    const along = f && !f.late ? f.along : this.along(deed);
    const about = { deed, spec, id, book, rec, f, el, values }, done = (a) => (a.ok ? this.settle(a, about) : this.refused(a, about));
    if (deed.stop) return this.stopRun(deed, done, el);
    return this.runAt(el, 'areaAct', { area, act: deed.act, ...(id && { id }), ...(deed.sub && { sub: deed.sub }), values: { ...along, ...Object.fromEntries(more), ...values } }, done);
  }

  // Stops a run by way of its issue, which the board then shows to this window: one that is open on the issue page has to be read again.
  stopRun({ issue, run }, done, el) {
    const { panel } = this;
    return this.runAt(el, 'areaAct', {}, (a) => {
      if (panel.detail && panel.detail.issue.id !== issue.id) panel.detail.needsReload = true;
      done(a.ok ? { ok: true, stopped: true } : a);
    }, false, async (connectionId) => {
      const seen = await panel.request('detail', { connectionId, issueId: issue.id, preferCache: true });
      return seen?.ok ? panel.request('cancelRun', { connectionId, issueId: issue.id, runId: run }) : seen;
    });
  }

  // The change was made. What the board or the act itself says of it is shown at once, what may have changed besides is read again.
  settle(a, { deed, spec, id, book, rec, f, values }) {
    const { panel } = this, { view } = book, { t } = panel, on = this.book === book && this.rec === rec, made = a.id && a.id !== id ? a.id : '', own = rec?.id === id;
    if (f) this.close(f);
    this.pending = null;
    if (PICKED.includes(areaOf(view))) Object.assign(panel, { directory: null, directoryTried: false });
    this.resettle(a, { spec, id, made, book, rec });
    // A text of a part is the new one at once, and what the act wants to have on show then is.
    if (f?.place === 'text' && deed.row) Object.assign(deed.row, values);
    if (rec) Object.assign(rec.opts, spec.opts?.(values));
    // A new branch is no record: it is shown where it stands.
    const branch = made && view.tree && book.rows.some((x) => x.id === made && view.tree.branch(x));
    if (this.book === book && !view.list) {
      if (branch) this.uncover(made);
      else if (made) (spec.shows || this.select(made, true));
      else if (on && own && spec.gone) {
        book.open = false;
        this.select(this.ordered()[0]?.id || '', false);
      }
    }
    const { record, read = 'open' } = a;
    if (made) {
      if (record && this.rec?.id === made) this.recordRead(book, this.rec, record, a.at);
    } else if (rec && listIn(a, view)) {
      // The new list says of the record on show what may have changed, whichever row it was about.
      rec.open.data &&= { ...rec.open.data, ...book.rows.find((x) => x.id === rec.id) };
    } else if (own && !spec.gone) {
      if (record && read === 'open') this.recordRead(book, rec, record, a.at);
      else if (!spec.turns) age(rec.open);
      for (const [key, part] of rec.parts) {
        const [name] = JSON.parse(key);
        if (read === name && (a.rows || record)) put(part, partIn(a), a.at);
        // The board may have made the change without a word of what became of it. Then all that shows it is asked again.
        else if ((!a.read && !spec.turns) || spec.after?.includes(name)) age(part);
      }
    }
    if (made && spec.shows) this.open(spec.shows, made);
    else this.paint(branch ? `.ar-row[data-key="${made}"]` : made && !view.list ? TITLE : (on && f?.from) || '');
    const said = a.stopped ? t('已停止运行。', 'Run stopped.') : this.o.w('done' in spec ? spec.done : t('已保存。', 'Saved.'));
    const back = { act: spec.undo, id, back: true }, undo = spec.undo && this.can(back) ? { label: t('撤销', 'Undo'), run: () => this.shown && this.send(back, {}) } : null;
    if (said || a.note) panel.message([said, a.note].filter(Boolean).join(' '), 'success', 'detail', undo);
    if (spec.then && made && this.can({ act: spec.then })) this.perform({ act: spec.then }, null);
  }

  // The lists after a change. What became of the row is known from the answer, or by `turns` and `gone`, for all tabs of the area.
  // Other lists may name the record as well, so they are read again when they open, and of these tabs those `after` names.
  resettle(a, { spec, id, made, book, rec }) {
    const { view } = book, { turns, gone } = spec, known = turns || gone, listed = view.list === 'flat' || id !== rec?.id, row = a.record && (a.read || 'open') === 'open' && { ...a.record, id: made || id };
    for (const b of this.state.books.values()) {
      const kin = known && areaOf(b.view) === areaOf(view);
      if (b !== book && !(kin && !spec.after?.includes(b.view.key))) age(b.list);
      if (kin) b.rows = numbered(b.rows.filter((x) => !(gone && x.id === id)).map((x) => (turns && (!id || x.id === id) ? { ...x, ...turns } : x)));
    }
    if (turns && rec && (!id || id === rec.id)) {
      rec.row = { ...rec.row, ...turns };
      rec.open.data &&= { ...rec.open.data, ...turns };
    }
    if (listIn(a, view)) return this.listRead(book, a);
    if (made && row) book.rows = numbered([row, ...book.rows.filter((x) => x.id !== made)]);
    else if (row && listed) book.rows = numbered(book.rows.map((x) => (x.id === id ? { ...x, ...row } : x)));
    else if (made || spec.back || (listed && !known)) age(book.list);
  }

  /** Says why something was not done, or that nobody knows and `refresh` shows it. */
  tell({ error, reason }, refresh) {
    const { panel } = this, { t } = panel, lost = LOST.includes(error);
    panel.message(lost ? this.doubt() : error === 'REFUSED' && reason ? t('看板没有接受：', 'The board declined: ') + String(reason).replace(/\s+/g, ' ').trim().slice(0, 160) : panel.errorText(error),
      lost ? 'uncertain' : 'error', 'detail', lost ? { label: t('刷新', 'Refresh'), run: refresh } : null);
  }

  // It was turned down, or nobody knows. Nothing typed is lost, and what may have been done is not offered again unseen.
  refused(a, { deed, id, book, f, el }) {
    const { panel, state } = this, lost = LOST.includes(a.error);
    if (el?.isConnected && el.getAttribute('role') === 'switch') this.flip(el);
    if (lost) {
      if (f && adds(deed.act)) f.unsure = true;
      else state.unsure.add(this.lock(id, book.view));
    }
    if (['STALE', 'GONE'].includes(a.error)) age(book.list);
    if (a.error === 'CLI_UNSUPPORTED') age(book.info);
    // Somebody else was faster. What there is now is read, and the form goes on with what was typed.
    const late = a.error === 'CHANGED';
    if (late) this.renew();
    if (f) f.late ||= late;
    this.pending = null;
    if (f) f.going = false;
    this.paint();
    if (f?.at?.isConnected) this.popForm(f, f.at);
    // The doubt stands with the record or in the form, where the button is that ends it. It is said once, as is that somebody was faster.
    const note = lost && panel.root.querySelector('.mc-note [data-mc="ar-refresh"]');
    if (note) note.closest('.mc-note').scrollIntoView?.({ block: 'nearest' });
    if ((late && f) || note) return;
    this.tell(a, () => this.shown && this.refresh());
  }

  // ── Keys ──

  /** The keys of this page: ↑ ↓ along the list, ← → in a tree, Enter in its search and its small forms, ⌘↵ in every form. True when it took one. */
  pressed(ev) {
    if (!this.shown) return false;
    const { panel, view, book } = this, el = ev.target, { field = '', mc } = el.dataset || {}, f = this.formOf(el), sure = ev.metaKey || ev.ctrlKey;
    let step = '';
    if (f && ev.key === 'Enter' && !sure && field.startsWith('ar-t-')) {
      ev.preventDefault();
      this.turn(f, field.slice(5), el, el.value, true);
      return true;
    }
    if (f) {
      if (ev.key !== 'Enter' || !el.dataset.field || !(sure || (f.place === 'pop' && el.tagName === 'INPUT')) || (panel.busy && !panel.busy.quiet)) return false;
      ev.preventDefault();
      this.submit(f, panel.root.querySelector(`[data-form="${f.n}"] [data-mc="ar-save"]`));
      return true;
    }
    if (field === 'ar-query' && ev.key === 'Enter' && view.asks) {
      ev.preventDefault();
      this.search(el.value.trim());
      this.paint();
      return true;
    }
    if (field === 'ar-query' && ev.key === 'Enter' && this.searches) {
      ev.preventDefault();
      book.found = { words: book.query.trim(), rows: [], cut: false, list: slot() };
      this.paint();
      return true;
    }
    const row = el.classList.contains('ar-row') && (mc !== 'ar-tab' || view.list);
    if (field === 'ar-query') step = ['Enter', 'ArrowDown'].includes(ev.key) ? 'Home' : '';
    else if (row) step = ['ArrowDown', 'ArrowUp', 'Home', 'End', ...(view.tree && !book.query ? ['ArrowLeft', 'ArrowRight'] : [])].includes(ev.key) && !sure && !ev.altKey ? ev.key : '';
    if (!step) return false;
    ev.preventDefault();
    this.walk(el, step);
    return true;
  }

  // The focus goes along the rows. At the end of those that are drawn, more of them are. In a tree → opens a branch or goes
  // into it, ← closes it or goes to the one a row is in.
  walk(from, step) {
    const list = this.panel.$('[data-ar="list"]'), rows = () => [...list.querySelectorAll('.ar-row')], at = rows().indexOf(from);
    let to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: Infinity }[step];
    if (to === undefined) {
      const { view: { tree }, book } = this, all = rows(), of = (el) => book.rows.find((x) => x.id === el?.dataset.key) || {}, x = of(from), into = step === 'ArrowRight';
      if (tree.branch(x) && book.folded.has(x.id) === into) return this.act('ar-fold', from);
      to = into ? at + (tree.up(of(all[at + 1])) === x.id) : all.findIndex((el) => el.dataset.key === tree.up(x));
      if (to < 0) to = at;
    }
    if (to >= rows().length && this.panel.$('[data-near="list"]')) {
      this.book.most = step === 'End' ? Infinity : this.book.most + ROWS;
      this.paint();
    }
    const all = rows(), row = all[Math.min(Math.max(to, 0), all.length - 1)];
    if (!row) return;
    if (row.dataset.mc !== 'ar-tab') this.tabStop(all, row);
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'nearest' });
  }

  /** Esc: a form first, which asks when something was changed, then a question, then the values over the record, then back to the list. */
  back() {
    if (!this.shown || (this.panel.busy && !this.panel.busy.quiet)) return false;
    const f = this.sheet || this.formOf(this.panel.root.ownerDocument.activeElement), { rec } = this;
    if (f?.asked) {
      f.asked = false;
      this.paint(this.firstField(f));
    } else if (f) this.cancel(f);
    else if (this.pending) this.unask();
    else if (rec?.opts.side && this.panel.$('.mc-propsum')?.getClientRects().length) {
      rec.opts.side = false;
      this.paint('[data-mc="ar-side"]');
    } else if (this.narrow) this.toList();
    else return false;
    return true;
  }
}
