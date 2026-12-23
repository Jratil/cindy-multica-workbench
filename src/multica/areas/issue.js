// The parts of an issue that are areas of their own: the wakeups on it and its metadata. Each is a page of the engine (page.js)
// with one record, the issue, and one section at the end of the issue's side column. It is read when it comes into sight.
//
// TO ADD A PART, write its view with a `main` of one section, whose ID is the key of the view, and put it into the list below.
import { AreaPage } from './page.js';
import { wakeupsView } from './views/wakeups.js';
import { metadataView } from './views/metadata.js';
import { mcStatusKind } from '../panel/editor.js';

class IssuePart extends AreaPage {
  // They stand on one page together, so each counts its forms and its controls from a number of its own.
  constructor(panel, kit, view, n) {
    super(panel, kit, [view]);
    Object.assign(this, { name: view.key, base: n * 1000, count: n * 1000 });
  }

  get shown() {
    const { panel, rec } = this;
    return panel.live && panel.page === 'issues' && !!rec && panel.detail?.issue.id === rec.id;
  }

  // A form belongs to the issue it was opened on, and waits there while another one is on show.
  get sheet() { return super.sheet?.deed.id === this.rec.id ? super.sheet : null; }

  /** Its place in the side column, and with '-form' the one of its forms over the page. drawn() fills them. */
  html(what = '') { return `<div class="ar ar-part ar-of-${this.name}" data-ar="${this.name}${what}"></div>`; }

  /** The panel has drawn an issue, or its side column. */
  drawn() {
    const { panel, views: [view] } = this, { issue } = (panel.page === 'issues' && panel.detail) || {};
    this.rest();
    if (!issue) return;
    const { id, status, assignee, facts } = issue, over = ['done', 'cancel'].includes(mcStatusKind(status));
    this.book = this.bookOf(view);
    if (this.rec?.id !== id) Object.assign(this, { rec: this.hold(view, id), pending: null });
    // The board turns off what waits on an issue once it is over.
    else if (this.rec.row.over !== over) this.renew();
    this.rec.row = { id, over, agent: () => facts?.assigneeKind === 'agent' && panel.directory?.agents.filter((x) => x.name === assignee).map((x) => ({ ...x, kind: 'agent' }))[0] };
    this.paint();
  }

  // Until it is known whether the program has commands for it there is only a place to come into sight. What nobody knows for
  // sure is said right below the heading.
  columns() {
    const { main, sheet } = super.columns(), { key, book } = this;
    return { [key]: book.info.data ? main.map((c) => ({ ...c, html: c.html.replace('</h4>', (end) => end + this.note()) })) : [{ id: key, html: '', see: key }], [key + '-form']: sheet };
  }

  // What lies under a form takes no clicks and no Tab.
  frame() { this.panel.$('.mc-split').inert = !!this.panel.$('.mc-create'); }

  // What had the focus may be gone with its card. The button that ends a doubt has it then, the one for a new card or the first
  // there is: all are nearer than the name of the issue.
  paint(focus = '') {
    const { panel } = this, doc = panel.root.ownerDocument, was = doc.activeElement, place = `[data-ar="${this.name}"] `, inside = !!panel.$(place)?.contains(was);
    super.paint(focus);
    if (inside && !was.isConnected && doc.activeElement === panel.$('.mc-detail .mc-title')) ['.mc-note button', 'h4 .mc-link', 'button'].map((x) => panel.$(place + x)).find(Boolean)?.focus({ preventScroll: true });
  }

  // Which areas the program has comes first, which the window's list of pages asks for, and the issue itself.
  wanted() {
    const { panel, book } = this, { detail: d, areas } = panel, el = this.shown && panel.$(`[data-see="${this.key}"]`), { data, error } = areas.state.areas;
    return el && (!this.eye || this.sight.has(el)) && !(d.locked || d.needsReload) && (data || error) && areas.has(book.view) ? super.wanted() : null;
  }

  // One question at a time.
  act(key, el) {
    for (const x of this.panel.parts) if (x !== this && x.pending) x.unask();
    return super.act(key, el);
  }

  // Below what can be done with a row stand the commands of the program that no page has, for this issue and this row.
  menu(deeds, el) {
    const { sub } = deeds[0] || {};
    super.menu(deeds, el, sub ? this.commands() : []);
    this.items = this.items.map((d) => (d.command ? { ...d, sub } : d));
  }

  // From here another issue opens like any other of this page, and the way back from a command leads to this one.
  do(deed, el) {
    const { panel, rec, name } = this, { issue, command, sub } = deed || {};
    if (issue) return panel.openDetail(panel.knownRow(issue.id) || { id: issue.id, key: issue.key });
    if (!command) return super.do(deed, el);
    panel.openCommand(command.path, [rec.id, sub], null, `.ar-of-${name} button`);
  }

  // An issue is chosen among those this window has listed.
  options(x, then) {
    if (x.from !== 'issues') return super.options(x, then);
    const { panel } = this, all = new Map();
    for (const r of [...panel.shelves().map(({ rows }) => rows), panel.children()].flat()) if (r?.id && r.key && r.id !== this.rec.id) all.set(r.id, r);
    return then([...all.values()].map(({ id, key, title, status }) => ({ id, name: `${key} ${title}`, icon: this.o.status(status, 14) })));
  }

  // Work that starts shows among the runs of the issue.
  settle(a, about) {
    super.settle(a, about);
    if (about.deed.act === 'run' && this.panel.runData.delete(about.id)) this.panel.afterDetail();
  }
}

export const issueParts = (panel, kit) => [wakeupsView, metadataView].map((view, i) => new IssuePart(panel, kit, view, i + 1));
