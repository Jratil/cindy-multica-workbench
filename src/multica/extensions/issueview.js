// The extensions' part of the issue page. Right after an issue is drawn it asks what the extensions that are on have for it and
// loads their cards one after another: cards with a program of their own next to everything else, cards on the connected CLI
// as the last of the panel's background reads. A button's command runs only after its exact line was confirmed in place.
// The panel owns the page and calls the methods below; section.js draws.
import { mcxParts, mcxMarkup, mcxFrame, mcxDrawer, mcxNeeds, mcxProblem, mcxSaid, mcxAgo } from './section.js';
import { extensionText } from './format.js';
import { multicaAccessLost } from '../shared/channel.js';

// Answers that say the command did not run. After any other one but its own failure it may have.
const notRun = ['EXT_NEEDS', 'EXT_MISSING', 'EXT_UNSUPPORTED', 'EXT_FILE', 'EXT_NONE', 'STALE', 'BUSY', 'CANCELLED', 'INVALID_PARAMS', 'UNSUPPORTED', 'CLI_UNSUPPORTED', 'STORE_FAILED'];
const TYPING = 250;
const VIEWS = 40;

export class ExtensionIssue {
  constructor(panel) {
    this.panel = panel;
    this.views = new Map();
    this.last = null;
    // The cards of the last issue, drawn as loading on the next one until its own are known.
    this.shape = null;
    // What stands in the column now: its structure and the markup of each part in it.
    this.frame = '';
    this.leaves = new Map();
    this.timer = 0;
    this.away = false;
  }

  // ── The issue on show ──

  // Kept for the visit: opened again, an issue shows its last answers at once. An open confirmation is not kept.
  current() {
    const { active, detail } = this.panel;
    const id = active && detail ? active.id + ' ' + detail.issue.id : '';
    let view = id ? this.views.get(id) : null;
    if (id && !view) {
      if (this.views.size >= VIEWS) this.views.delete(this.views.keys().next().value);
      view = { connectionId: active.id, issueId: detail.issue.id, sections: null, entries: new Map(), drafts: new Map(), wrong: new Map(), editing: '',
        run: null, unsure: new Set(), turn: 0, loading: false, complete: false, later: false };
      this.views.set(id, view);
    }
    if (view !== this.last) {
      this.last = view;
      if (view) Object.assign(view, { run: null, editing: '' });
    }
    return view;
  }

  shows(view) { return this.panel.live && this.current() === view; }

  tools() {
    const { t, lang, detail: d } = this.panel, view = this.current();
    return { t, lang, now: Date.now(), off: !view?.sections || !!d.locked || !!d.needsReload, wait: !!d.deferred && !view?.complete };
  }

  *cards(view) {
    for (const section of view?.sections || []) for (const card of section.cards) yield { section, card, id: section.key + '/' + card.key, entry: view.entries.get(section.key + '/' + card.key) };
  }

  button(view, id) {
    const [key, name] = id.split('/');
    return view?.sections?.find(s => s.key === key)?.buttons.find(b => b.key === name);
  }

  // ── Drawing ──

  parts() {
    const view = this.current();
    if (!view) return [];
    const sections = view.sections || (this.shape?.id === view.connectionId ? this.shape.sections : []), tools = this.tools();
    return sections.flatMap(section => mcxParts(section, view, tools));
  }

  /** The part's markup for the side column; '' while no extension has anything to show. */
  html() {
    const parts = this.parts();
    this.frame = mcxFrame(parts);
    this.leaves = new Map(parts.filter(p => p.id).map(p => [p.id, p.html]));
    return mcxMarkup(parts);
  }

  // Only what changed is drawn again, so that a field being typed in stays the same field. `typed` names the part whose own
  // field brought the change.
  paint(focus = '', typed = '') {
    const { panel } = this, slot = panel.$('.mc-x-slot');
    if (slot) {
      const active = panel.root.ownerDocument.activeElement, inside = slot.contains(active);
      const had = inside ? panel.focusKey() : null, home = inside ? (active.closest('[data-x]')?.dataset.x || '').split('/')[0] : '';
      const parts = this.parts();
      if (mcxFrame(parts) !== this.frame) slot.innerHTML = this.html();
      else for (const { id, html } of parts) {
        if (!id || this.leaves.get(id) === html) continue;
        const el = id !== typed && slot.querySelector(`[data-x="${id}"]`);
        if (el) el.innerHTML = html;
        this.leaves.set(id, html);
      }
      const lost = inside && !active.isConnected;
      const same = had && slot.querySelector(had.selector);
      const target = focus && slot.querySelector(focus) || (lost && same) || ((lost || focus) && home && slot.querySelector(`[data-mc="ext-refresh"][data-key="${home}"]`));
      if (target) {
        target.focus({ preventScroll: true });
        if (target === same && had.caret) target.setSelectionRange?.(...had.caret);
      }
    }
    if (panel.drawer?.ext) panel.paintDrawer();
  }

  /** The drawer of one card with all its rows. */
  drawer(id) {
    const view = this.current(), [key, name] = id.split('/');
    const section = view?.sections?.find(s => s.key === key), card = section?.cards.find(c => c.key === name);
    return mcxDrawer(section || { key }, card || { key: name, name: '' }, view?.entries.get(id), this.tools());
  }

  /** Times on show grow older in place. */
  tick() {
    const { root, t, lang } = this.panel, tools = { t, lang, now: Date.now() };
    for (const el of root.querySelectorAll('.mc-x-slot time, .mc-x-all time')) {
      const text = mcxAgo(Number(el.dataset.at), tools);
      if (el.textContent !== text) el.textContent = text;
    }
  }

  // ── Asking ──

  async send(op, payload) {
    try {
      const reply = await this.panel.request(op, payload);
      if (reply && typeof reply === 'object') return reply;
    } catch { /* The same as no answer. */ }
    return { ok: false, error: 'UNKNOWN' };
  }

  ask(op, view, more = {}) { return this.send(op, { connectionId: view.connectionId, issueId: view.issueId, ...more }); }

  // For requests in the panel's own line: a lost sign-in goes the panel's way, any other outcome is said by the card
  // or the button it belongs to.
  async outcome(op, payload) {
    const reply = await this.send(op, payload);
    return reply.ok !== true && (multicaAccessLost(reply.error) || reply.error === 'DISABLED') ? reply : { ok: true, reply };
  }

  /**
   * After the issue was drawn: what the extensions have for it, then their cards. `fresh` runs their commands again;
   * `quiet` is a re-read after a change, which keeps what is on screen until the whole issue is here.
   */
  async open({ fresh = false, quiet = false } = {}) {
    const view = this.current();
    this.away = false;
    if (!view) return;
    const { deferred } = this.panel.detail;
    view.later = quiet && !!deferred;
    if (view.later) return;
    const turn = ++view.turn;
    if (!deferred) view.complete = true;
    const reply = await this.ask('extensionIssue', view);
    if (view.turn !== turn || !this.shows(view)) return;
    const taken = this.take(view, reply, fresh);
    this.paint();
    if (taken) this.load(view);
  }

  /** The discussion is here or was given up. It brings the custom properties, where a value may be found that was missing or another one. */
  settled() {
    const view = this.current();
    if (!view) return;
    view.complete = true;
    if (view.later || !view.sections || view.sections.length) this.open();
  }

  /** After every full draw. Another page may have switched an extension on or filled in a setting: ask again on the way back. */
  drawn() {
    const { panel } = this;
    if (panel.page !== 'issues') this.away = true;
    else if (!panel.detail) this.away = false;
    // An issue that is just being opened asks by itself right after this.
    else if (this.away) queueMicrotask(() => { if (this.away && panel.live && panel.page === 'issues') this.open(); });
  }

  // The sections as they are now. Rows on screen stay until their command has been answered again. Nothing is said here
  // about extensions that cannot be read: the extension tab does.
  take(view, reply, fresh = false) {
    if (reply.ok !== true || !Array.isArray(reply.sections)) {
      view.sections ||= [];
      return false;
    }
    view.sections = reply.sections;
    const entries = new Map();
    for (const { card, id, entry } of this.cards(view)) {
      if (card.missing.length) continue;
      const now = entry || { rows: null, total: 0, at: 0, error: null, busy: false, want: '', again: false };
      // One that is being asked just now is asked once more only if it gets through: its value may be another one.
      if (fresh) now.want = 'fresh';
      else if (now.busy && card.lane !== 'board') now.again = true;
      else now.want ||= 'known';
      entries.set(id, now);
    }
    view.entries = entries;
    if (view.run && this.button(view, view.run.id)?.missing.length !== 0) view.run = null;
    const standIn = (section, items) => items.filter(item => { const n = mcxNeeds(section, item); return !n.lost && !n.settings.length; }).map(item => ({ ...item, missing: [] }));
    this.shape = { id: view.connectionId, sections: view.sections.map(s => ({ ...s, asks: [], kept: [], settings: [], cards: standIn(s, s.cards), buttons: standIn(s, s.buttons) })) };
    return true;
  }

  due(view, lane) {
    for (const next of this.cards(view)) {
      const { card, entry } = next;
      if (!entry || (card.lane === 'board' ? 'board' : 'program') !== lane) continue;
      // Board cards are asked for only while the panel is idle: one still marked as busy was dropped with its request.
      if (entry.want ? lane === 'board' || !entry.busy : lane === 'board' && entry.busy) return next;
    }
    return null;
  }

  start({ section, card, entry }) {
    const fresh = entry.want === 'fresh';
    Object.assign(entry, { want: '', busy: true });
    this.paint();
    return { key: section.key, card: card.key, ...(fresh && { fresh }) };
  }

  // Cards with a program of their own, one at a time. An answer that comes after the issue was left goes to that
  // issue's own memory, never to the page.
  async load(view) {
    this.panel.afterDetail();
    if (view.loading) return;
    view.loading = true;
    for (let next; this.shows(view) && (next = this.due(view, 'program'));) {
      this.settle(view, next, await this.ask('extensionQuery', view, this.start(next)));
    }
    view.loading = false;
    if (this.shows(view)) this.paint();
  }

  /** The panel's last background read: one more card on the connected CLI. False when none is waiting. */
  next() {
    const { panel } = this, view = this.current(), d = panel.detail;
    if (!panel.live || panel.busy || panel.queued || panel.page !== 'issues' || !view?.sections || d.locked || d.needsReload) return false;
    const next = this.due(view, 'board');
    if (!next) return false;
    const payload = { connectionId: view.connectionId, issueId: view.issueId, ...this.start(next) };
    panel.run('extensionBoard', payload, ({ reply }) => {
      this.settle(view, next, reply);
      if (this.shows(view)) this.paint();
      panel.afterDetail();
    }, () => this.outcome('extensionBoard', payload), { quiet: true });
    return true;
  }

  settle(view, { section, card, id, entry }, reply) {
    const ok = reply.ok === true && Array.isArray(reply.rows);
    if (ok && entry.again) entry.want ||= 'known';
    Object.assign(entry, { busy: false, again: false });
    if (ok) return Object.assign(entry, { rows: reply.rows, total: reply.total, at: reply.at, error: null });
    // The sections may have been read again meanwhile: what the answer changes, it changes in the ones there are now.
    const cards = [...this.cards(view)];
    if (reply.error === 'EXT_NEEDS') {
      for (const x of cards) if (x.entry === entry) x.card.missing = reply.missing;
      if (view.entries.get(id) === entry) view.entries.delete(id);
      return;
    }
    const { error: code = 'UNKNOWN', message = '', login = '', help = '', program = '', refused = [] } = reply;
    entry.error = { code, message, login, help, program, refused };
    // What the program itself is stuck on, its other cards would only hear again.
    if (card.program && mcxProblem(card, entry.error).whole) for (const x of cards) {
      if (x.section.key === section.key && x.card.program === card.program && x.entry?.want) Object.assign(x.entry, { want: '', error: entry.error });
    }
  }

  // Asked for: run these cards' commands again. A failure makes room for the new answer, rows stay until it is here.
  again(view, wanted) {
    for (const x of this.cards(view)) if (x.entry && wanted(x)) Object.assign(x.entry, { want: 'fresh', error: null });
    this.paint();
    return this.load(view);
  }

  /** A read in the panel's line was stopped: cards that have nothing yet say so instead of loading for ever. */
  stopped() {
    for (const { card, entry } of this.cards(this.current())) {
      if (card.lane !== 'board' || !entry || !(entry.busy || entry.want)) continue;
      Object.assign(entry, { busy: false, want: '', error: entry.rows ? entry.error : { code: 'STOPPED', message: '', login: '', help: '' } });
    }
    this.paint();
  }

  // The service no longer holds the issue: nothing more can be asked before it is read again.
  expired() {
    const { panel } = this, { t } = panel;
    panel.detail.needsReload = true;
    panel.render('[data-mc="reload-issue"]', false);
    panel.message(t('任务已变化或已过期。请刷新后重新核对。', 'The issue changed or expired. Refresh and review again.'), 'warn', 'detail');
  }

  reset() {
    clearTimeout(this.timer);
    this.last = null;
    if (!this.panel.live) this.forget();
  }

  /** Nothing read for the old identity is kept. */
  forget() {
    this.views.clear();
    this.last = this.shape = null;
  }

  // ── Values typed by hand ──

  async keep(view, id, forget = false) {
    const { t } = this.panel, [key, name] = id.split('/');
    const section = view.sections.find(s => s.key === key), known = section && [...section.kept, ...section.asks].find(v => v.name === name);
    if (!known) return;
    const field = `[data-field="ext-value"][data-key="${id}"]`;
    const typed = view.drafts.get(id) ?? known.value ?? '', value = forget ? '' : extensionText(typed);
    const refuse = (text) => {
      view.wrong.set(id, text);
      this.paint(field);
    };
    if (!forget && !value) return refuse(typed.trim() ? t('只能是一行文字，最多 500 字。', 'One line of up to 500 characters.') : t('请先填写。', 'Enter a value first.'));
    const reply = await this.ask('extensionKeep', view, { key, name, value });
    if (!this.shows(view)) return;
    if (reply.error === 'STALE') return this.expired();
    if (reply.ok !== true) return refuse(reply.error === 'INVALID_PARAMS' ? t('这个值不能用。', 'This value cannot be used.') : t('没能记住，请稍后再试。', 'Could not save it. Try again.'));
    // An older question about the sections must not undo this, and the rows on show may be for another value.
    view.turn++;
    for (const x of [...this.cards(view)]) if (x.section.key === key) view.entries.delete(x.id);
    for (const map of [view.drafts, view.wrong]) map.delete(id);
    view.editing = '';
    const taken = this.take(view, reply);
    this.paint(value ? `[data-mc="ext-edit"][data-key="${key}"]` : field);
    if (taken) this.load(view);
  }

  toggleEdit(view, key) {
    const open = view.editing !== key, ids = (view.sections.find(s => s.key === key)?.kept || []).map(v => key + '/' + v.name);
    view.editing = open ? key : '';
    for (const id of ids) for (const map of [view.drafts, view.wrong]) map.delete(id);
    this.paint(open ? `[data-field="ext-value"][data-key="${ids[0]}"]` : `[data-mc="ext-edit"][data-key="${key}"]`);
  }

  // ── Buttons: the exact line first, then one run of it ──

  prepare(view, id) {
    if (view.run?.id === id) return this.cancel(view);
    const item = this.button(view, id);
    if (!item || item.missing.length || view.unsure.has(id)) return;
    // A choice of one is made; any other is the person's.
    const values = new Map(item.ask.filter(a => !a.optional && a.options.length === 1).map(a => [a.id, a.options[0]]));
    view.run = { id, name: item.name, values, plan: '', line: '', busy: true, error: '', turn: 0 };
    return this.plan(view, item.ask.length ? `[data-field="ext-ask"][data-key="${item.ask[0].id}"]` : '[data-mc="ext-cancel"]');
  }

  // Asks for the line of the values as they are now; nothing runs. Only the answer to the latest question counts.
  async plan(view, focus = '') {
    clearTimeout(this.timer);
    const { run } = view, { t } = this.panel;
    if (!run || !this.shows(view)) return;
    const turn = ++run.turn, [key, name] = run.id.split('/');
    Object.assign(run, { plan: '', busy: true, error: '' });
    this.paint(focus);
    // Just opened, or grown by its line, the question can end below the edge of a short column.
    const reveal = () => this.panel.$('.mc-x-ask')?.scrollIntoView?.({ block: 'nearest' });
    if (focus) reveal();
    const reply = await this.ask('extensionPlan', view, { key, button: name, values: Object.fromEntries([...run.values].map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)) });
    if (run.turn !== turn || view.run !== run || !this.shows(view)) return;
    if (reply.error === 'STALE') return this.expired();
    const { ok, plan = '', line = '' } = reply;
    Object.assign(run, { busy: false, plan, line });
    if (!ok) {
      // A field that is still empty speaks for itself.
      const asked = this.button(view, run.id)?.ask.map(a => a.id) || [];
      run.error = reply.error === 'EXT_NEEDS' ? (reply.missing.every(x => asked.includes(x)) ? '' : t('还缺一个值，请刷新后再试。', 'A value is missing. Refresh and try again.')) :
        reply.error === 'INVALID_PARAMS' ? t('有一个值不能用，请核对。', 'One of the values cannot be used. Check them.') : mcxSaid({ code: reply.error }, '', t, t('没能列出命令，请稍后再试。', 'Could not prepare the command. Try again.'));
    }
    this.paint();
    reveal();
  }

  cancel(view) {
    clearTimeout(this.timer);
    const { id } = view.run;
    view.run = null;
    this.paint(`[data-mc="ext-plan"][data-key="${id}"]`);
  }

  go(view) {
    const { run } = view, { plan } = run || {};
    if (!plan || run.busy) return;
    const payload = { connectionId: view.connectionId, plan };
    // The click may wait for a background read: what was put away or changed meanwhile does not run.
    return this.panel.run('extensionRun', payload, ({ reply }) => this.ran(view, run, reply), () => view.run === run && run.plan === plan ?
      this.outcome('extensionRun', payload) : { ok: true, reply: { ok: false, error: 'CANCELLED' } }, { cancellable: false });
  }

  ran(view, run, reply) {
    const { panel } = this, { t } = panel;
    if (view.run !== run) return;
    const who = run.line.split(' ')[0], key = run.id.split('/')[0], back = `[data-mc="ext-plan"][data-key="${run.id}"]`;
    if (reply.ok === true) {
      view.run = null;
      const said = reply.message ? t(`${run.name}：`, `${run.name}: `) + reply.message.slice(0, 160) : t(`已运行「${run.name}」。`, `“${run.name}” is done.`);
      const note = () => panel.message(said, 'success', 'detail');
      for (const x of this.cards(view)) if (x.section.key === key && reply.after.includes(x.card.key) && x.entry) x.entry.want = 'fresh';
      this.paint(back);
      // The board's own CLI may have changed this very issue: it is read again first, and the note follows that read.
      if (who === 'multica') panel.openDetail(panel.detail.row, 'quiet', note);
      else note();
      return this.load(view);
    }
    if (reply.error === 'EXT_FAILED') {
      // It ended and said so. The line can be confirmed again, with a plan of its own.
      const { login, refused = [] } = reply;
      const said = mcxSaid({ code: reply.error, message: reply.message }, who, t) + (refused.length ? t(' 没放行：', ' Not allowed: ') + refused.join(t('、', ', ')) : '');
      panel.message(said, 'error', 'detail', login ? { label: t('复制命令', 'Copy command'), run: () => panel.copyIssue(login, t('命令已复制。', 'Command copied.')) } : null);
      return this.plan(view, '[data-mc="ext-cancel"]');
    }
    if (notRun.includes(reply.error)) {
      panel.message(reply.error === 'STALE' ? t('这次确认已过期，请再核对一次。', 'This confirmation expired. Check the line again.') :
        [t('没有运行。', 'Nothing was run.'), mcxSaid({ code: reply.error }, who, t, '')].filter(Boolean).join(' '), 'warn', 'detail');
      return this.plan(view, '[data-mc="ext-cancel"]');
    }
    // It may have happened. The cards are read again to look at, and the button waits until somebody says they checked.
    view.run = null;
    view.unsure.add(run.id);
    this.again(view, x => x.section.key === key);
    panel.message(t(`「${run.name}」可能已经运行。请先核对结果，不要重复运行。`, `“${run.name}” may have run. Check the result before running it again.`), 'uncertain', 'detail');
  }

  // ── Events, from the panel ──

  act(key, el) {
    const { panel } = this, { t } = panel, view = this.current(), id = el?.dataset?.key || '';
    if (!view?.sections || panel.page !== 'issues') return;
    const card = [...this.cards(view)].find(x => x.id === id);
    switch (key) {
      case 'ext-refresh': return this.again(view, x => x.section.key === id);
      case 'ext-retry': {
        const same = card?.entry?.error && mcxProblem(card.card, card.entry.error).id;
        return this.again(view, x => x === card || x.id === id || (!!same && x.section === card.section && !!x.entry.error && mcxProblem(x.card, x.entry.error).id === same));
      }
      case 'ext-link': return panel.previewWeb(el, view.entries.get(id.replace(/^all:/, ''))?.rows?.[Number(el.dataset.i)]?.link || '');
      case 'ext-help': return panel.previewWeb(el, card?.entry?.error?.help || '');
      case 'ext-copy': return card?.entry?.error?.login && panel.copyIssue(card.entry.error.login, t('命令已复制。', 'Command copied.'));
      case 'ext-all': return card && this.showAll(id);
      case 'ext-settings': return this.later(el, () => panel.openExtensions(id));
      case 'ext-edit': return this.toggleEdit(view, id);
      case 'ext-keep': return this.keep(view, id);
      case 'ext-forget': return this.keep(view, id, true);
      case 'ext-plan': return this.prepare(view, id);
      case 'ext-cancel': return view.run && this.cancel(view);
      case 'ext-go': return this.go(view);
      case 'ext-checked':
        view.unsure.delete(id);
        return this.paint(`[data-mc="ext-plan"][data-key="${id}"]`);
    }
  }

  // Leaving the page waits for a background read like any other click, but as a call: the column may be drawn again
  // before the read is over.
  later(el, run) {
    const { panel } = this;
    if (!panel.held) return run();
    panel.queued?.el?.classList.remove('mc-queued');
    panel.queued = { el, run };
    el.classList.add('mc-queued');
  }

  showAll(id) {
    const { panel } = this;
    panel.drawer = { issueId: panel.detail.issue.id, run: null, ext: id };
    // In a narrow window the fields sit over the main column: the drawer takes their place.
    panel.propsOpen = false;
    panel.render('.mc-drawer-title', false);
    const body = panel.$('.mc-drawer-body');
    if (body) body.scrollTop = 0;
  }

  edit(key, value, el) {
    const view = this.current(), id = el.dataset.key, part = el.closest('[data-x]');
    if (!view || !part) return;
    if (key === 'ext-value') {
      view.drafts.set(id, value);
      if (view.wrong.delete(id)) {
        part.querySelector('.mc-field-error')?.remove();
        el.removeAttribute('aria-invalid');
      }
      return this.paint('', part.dataset.x);
    }
    const { run } = view;
    if (!run) return;
    run.values.set(id, value);
    run.turn++;
    Object.assign(run, { plan: '', busy: true, error: '' });
    this.paint('', part.dataset.x);
    clearTimeout(this.timer);
    if (el.tagName === 'SELECT') return this.plan(view);
    this.timer = setTimeout(() => this.plan(view), TYPING);
    this.timer?.unref?.();
  }

  /** Enter in a field: keep the value, or show the line for the typed values and move on to the question. */
  async enter(key, el) {
    const view = this.current();
    if (!view) return;
    if (key === 'ext-value') return this.keep(view, el.dataset.key);
    if (view.run && !view.run.plan) await this.plan(view);
    if (view.run?.plan) this.paint('[data-mc="ext-go"]');
  }

  /** Esc: the open confirmation, then the values being corrected. False when neither is open. */
  back() {
    const view = this.current();
    if (view?.run) this.cancel(view);
    else if (view?.editing) this.toggleEdit(view, view.editing);
    else return false;
    return true;
  }
}
