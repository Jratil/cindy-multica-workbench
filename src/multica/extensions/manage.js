// The extension tab at work: its state, its requests and its clicks (page.js draws it). Only choosing a folder takes the
// panel's one request at a time. Everything else goes out on its own, so the tab can be used while an issue loads in the
// background and before the CLI was ever scanned.
import { mcActions } from '../panel/editor.js';
import { copyText } from '../../ui/clipboard.js';
import { copyKeyName } from '../../ui/keys.js';
import { WAIT, waitButton } from '../../ui/loading.js';
import { extensionText } from './format.js';
import { mcxHref } from './section.js';
import { EXTENSION_ICON, extensionTabParts, extensionUnset, extensionWaits, extensionSettingState } from './page.js';

const fresh = () => ({ sel: '', adding: false, offer: '', confirm: '' });
// What the page shows of a list. The handles of files may be new with every answer and are not on it.
const shape = (data) => data && JSON.stringify([data.items.map((x) => (x.offer ? { ...x, offer: { ...x.offer, id: '' } } : x)), data.offers.map((x) => ({ ...x, id: '' }))]);
const NAME = '.mc-xp-name';
const FILE = '[data-mc="extm-offer"]';
const FOLDER = '[data-mc="extm-folder"]';
// How long the first list may take before the approved extensions are asked for without it.
const SOON = 400;

// A pressed control takes no second press before its answer, and shows a ring when that takes a moment.
function hold(el) {
  if (!el?.isConnected) return () => {};
  let ring = null;
  el.setAttribute('aria-disabled', 'true');
  const timer = setTimeout(() => { if (el.isConnected && el.matches('.mc-btn, .mc-ibtn')) ring = waitButton(el); }, WAIT.showAfter);
  return () => {
    clearTimeout(timer);
    ring?.dispose();
    el.removeAttribute('aria-disabled');
  };
}

// A setting is one line of plain text. One that starts with a dash would read as an option of its command.
const usable = (text) => !text.trim() || (!!extensionText(text) && !text.trim().startsWith('-'));

export class ExtensionManage {
  constructor(panel) {
    this.panel = panel;
    this.reset();
  }

  /** Forgets everything read for a connection. Answers still on their way are dropped. */
  reset() {
    this.visit = {};
    this.data = null; // the service's list: {items, offers}
    this.view = fresh();
    this.target = ''; // the extension asked for before the list was there
    this.want = new Map(); // key: where its switch was put, until the answer
    this.drafts = new Map(); // 'key/setting': what was typed and is not saved yet
    this.states = new Map(); // 'key/setting': 'saved', 'wrong' or 'failed'
    this.found = new Map(); // command: what was found of it, for answers that did not look
    this.error = '';
    this.told = null; // the last message, shown again when the page is redrawn under it
    this.reading = false;
    this.changes = 0;
    this.line = Promise.resolve();
  }

  get shown() {
    const { panel } = this;
    return panel.live && panel.page === 'cli' && panel.cli?.view.tab === 'extensions';
  }

  menuItem() {
    return { mc: 'extm-open', label: this.panel.t('扩展', 'Extensions'), icon: EXTENSION_ICON };
  }

  parts() {
    const { panel, view, want, drafts, states, error } = this;
    // A field that is drawn anew never tells that it was left, so what was typed so far is saved now.
    for (const { key } of this.data?.items || []) if (this.typed(key).some(([at]) => states.get(at) !== 'failed')) this.save(key);
    // A web address of a file opens like a link of an issue: shown in full, then confirmed.
    const link = (url) => (mcxHref(url) ? panel.urls.push(url) - 1 : -1);
    return extensionTabParts(this.data, { ...view, want, drafts, states, error }, panel.t, { link });
  }

  item(key = this.view.sel) { return this.data?.items.find((x) => x.key === key) || null; }
  get offer() { return this.data?.offers.find((x) => x.source === this.view.offer && x.ext) || null; }
  // The file whose approval is on the page, as text: the one opened, else the newer one of the extension on show.
  get deciding() {
    const file = this.offer || (this.view.adding ? null : this.item()?.offer);
    return file ? JSON.stringify(file.ext) : '';
  }

  /** Opens the tab, on the extension `key` when one is named. */
  open(key = '') {
    const { panel } = this;
    if (!panel.live || !panel.state?.enabled || !panel.active || (panel.busy && !panel.busy.quiet)) return;
    // Opened while it is on show, the tab goes back to its first page.
    if (key || this.shown) this.view = { ...fresh(), sel: key || this.view.sel };
    const there = !!key && !!this.item(key);
    this.target = there ? '' : key;
    this.select();
    this.forgetSaved();
    // An issue leads here by the button of the extension.
    panel.openCli('extensions', there ? this.entry(key) : '', key && `[data-mc="ext-settings"][data-key="${key}"]`);
    if (there) this.reveal();
    return this.read();
  }

  // Where an extension is entered: at the first setting it lacks, else at its name.
  entry(key) {
    const [empty] = extensionUnset(this.item(key));
    return empty ? `[data-field="extm-setting"][data-key="${key}/${empty.id}"]` : NAME;
  }

  select() {
    const items = this.data?.items || [];
    if (!this.item()) this.view.sel = (items.find((x) => extensionWaits(x, this.panel.t)) || items[0])?.key || '';
  }

  // Focus stays where it is unless told otherwise; the heading has no key of its own to be found again by.
  paint(focus = 'keep') {
    const { panel } = this;
    if (!this.shown || (panel.busy && !panel.busy.quiet)) return;
    const at = panel.root.ownerDocument.activeElement;
    panel.render(focus === 'keep' && at?.classList?.contains('mc-xp-name') ? NAME : focus, false);
    if (focus !== 'keep') this.reveal();
  }

  // Focus is set without scrolling. What has it comes into sight, and so does the line of the extension on show.
  reveal() {
    const { panel } = this;
    for (const el of [panel.$('[data-mc="extm-item"][aria-current="true"]'), panel.root.ownerDocument.activeElement]) el?.scrollIntoView?.({ block: 'nearest' });
  }

  tell(text, kind) {
    const { panel } = this;
    if (!panel.live) return;
    panel.message(text, kind);
    this.told = { text, kind, at: Date.now(), note: panel.feedback.current };
  }

  // For an answer nobody waits for. Drawing the page takes its messages away, so one that is still being read is said again.
  repaint(focus) {
    const { told, panel } = this;
    const still = told && (told.note ? told.note === panel.feedback.current : Date.now() - told.at < 3000);
    this.paint(focus);
    if (still && this.shown) this.tell(told.text, told.kind);
  }

  // ── Requests ──

  async ask(op, payload) {
    const { panel, visit } = this;
    let answer;
    try { answer = await panel.request(op, { connectionId: panel.active.id, ...payload }); }
    catch { answer = null; }
    return visit === this.visit && panel.live ? answer || { ok: false, error: 'UNKNOWN' } : null;
  }

  // Every answer brings the whole list. One that did not look for the programs keeps what is known of them.
  take(answer) {
    const before = shape(this.data);
    const { items, offers, absent } = answer;
    for (const x of [...items, ...offers]) for (const [command, state] of Object.entries(x.programs || {})) this.found.set(command, state);
    const known = (x) => {
      const names = x.programs ? [] : (x.ext?.programs || []).map((p) => p.command).filter((name) => this.found.has(name));
      return names.length ? { ...x, programs: Object.fromEntries(names.map((name) => [name, this.found.get(name)])) } : x;
    };
    this.data = { items: items.map(known), offers: offers.map(known), ...(absent && { absent }) };
    this.error = '';
    if (!this.offer) this.view.offer = '';
    if (!this.item(this.view.confirm)) this.view.confirm = '';
    this.select();
    return before !== shape(this.data);
  }

  // A list that no click waits for, on the page when it brings something new.
  refresh(answer) {
    const { panel } = this;
    const moved = this.take(answer);
    const target = this.target && this.item(this.target);
    if (target) this.view.sel = target.key;
    this.target = '';
    // An open menu or link card would go with the page; what is new is drawn with the next click then.
    if ((moved || target) && !panel.pop && !panel.webPrompt) this.repaint(target ? this.entry(target.key) : 'keep');
  }

  // Looking for files and programs waits for the cards' commands of this moment. The approved extensions are known before.
  async glance() {
    const answer = await this.ask('extensions', {});
    if (answer?.ok === true && !this.data && answer.items.length) this.refresh(answer);
  }

  /** Reads the list, the files and the programs again. `el` is the button that asked for it. */
  async read(el = null) {
    if (this.reading) return;
    const { changes, visit } = this;
    const first = !this.data;
    const release = hold(el);
    this.reading = true;
    const early = first && setTimeout(() => visit === this.visit && this.glance(), SOON);
    const answer = await this.ask('extensions', { check: true });
    clearTimeout(early);
    release();
    if (visit !== this.visit) return;
    this.reading = false;
    if (!answer) return;
    const { panel } = this;
    if (answer.ok !== true) {
      if (answer.error === 'DISABLED' || (this.data && this.shown)) return this.fail(answer, false);
      this.error = panel.errorText(answer.error);
      return this.data ? undefined : this.paint();
    }
    // A change was answered since this was asked, so this list may be the older one.
    if (changes !== this.changes) return this.read();
    // An extension asked for by name takes the place of what was there.
    const seen = this.target ? '' : this.deciding;
    this.refresh(answer);
    if (!this.shown || first) return;
    // What was there to approve is gone or not what was read. A button for it approves the new one.
    if (seen && seen !== this.deciding) this.tell(panel.errorText('EXT_FILE'), 'warn');
    // Looking again may find the same as before; say that it was done.
    else if (el) this.tell(panel.t('已重新找过。', 'Looked again.'), 'info');
  }

  // Changes go out one after another in the order they were made, so the latest answer has the latest list.
  // `payload` may be a function: it is then made when the turn comes, and null leaves the request out.
  change(op, payload, { el, done, failed } = {}) {
    const { visit } = this;
    const release = hold(el);
    const turn = this.line.then(async () => {
      const body = visit !== this.visit ? null : typeof payload === 'function' ? payload() : payload;
      const answer = body && await this.ask(op, body);
      release();
      if (!answer) return;
      if (answer.ok !== true) {
        failed?.();
        return this.fail(answer);
      }
      this.changes++;
      this.take(answer);
      done?.();
    });
    this.line = turn.catch(() => {});
    return turn;
  }

  // Nothing typed or opened is dropped with a failure. When the service no longer knows what was decided on, the files are read again.
  fail({ error }, again = true) {
    const { panel } = this;
    if (error === 'DISABLED') return panel.accept({ enabled: false });
    this.tell(panel.errorText(error), error === 'CANCELLED' ? 'info' : 'error');
    if (again && ['EXT_FILE', 'STALE'].includes(error)) return this.read();
  }

  // ── Clicks ──

  act(key, el) {
    const { panel, view } = this;
    const { t } = panel;
    if (key === 'extm-open') return this.open();
    if (!this.shown || el?.getAttribute('aria-disabled') === 'true') return;
    panel.dismissFailure();
    const item = this.item();
    switch (key) {
      case 'extm-item':
        if (!this.item(el.dataset.key)) return;
        this.forgetSaved();
        Object.assign(view, { sel: el.dataset.key, adding: false, confirm: '' });
        return this.paint();
      case 'extm-add':
        Object.assign(view, { adding: true, confirm: '' });
        return this.paint(this.data?.offers.some((x) => x.ext) ? FILE : FOLDER);
      case 'extm-offer': {
        const offer = this.data?.offers[Number(el.dataset.i)];
        return offer?.ext && this.review(offer);
      }
      case 'extm-cancel': return this.leaveOffer();
      case 'extm-approve': return this.offer && this.add(this.offer, el);
      case 'extm-update': return item?.offer && this.update(item, el);
      case 'extm-later': return item?.offer && this.change('extensionLater', { offer: item.offer.id }, { el, done: () => {
        this.paint(NAME);
        this.tell(t('继续用这一版，文件再变时会提醒。', 'Keeping this version. You will be told when the file changes again.'), 'info');
      } });
      case 'extm-switch': return this.item(el.dataset.key) && this.turn(this.item(el.dataset.key));
      case 'extm-more':
        if (panel.pop?.anchor === el) return panel.closePop(true);
        return panel.openPop('more', el, mcActions(t('更多', 'More'), [{ mc: 'extm-remove-ask', label: t('移除', 'Remove'), danger: true }]));
      case 'extm-remove-ask':
        view.confirm = view.sel;
        return this.paint('[data-mc="extm-remove-cancel"]');
      case 'extm-remove-cancel':
        view.confirm = '';
        return this.paint('[data-mc="extm-more"]');
      case 'extm-remove': return item && view.confirm === item.key && this.remove(item, el);
      case 'extm-folder': return this.pick(el);
      case 'extm-refresh': return this.read(el);
      case 'extm-copy': return this.copy(el.dataset.copy);
      case 'extm-save': return this.save(el.dataset.key.split('/')[0], el);
    }
  }

  review(offer) {
    this.view.offer = offer.source;
    for (const part of ['extm-file', 'extm-offer', 'extm-side']) delete this.panel.scroll[part];
    this.paint(NAME);
  }

  leaveOffer() {
    const at = this.data?.offers.findIndex((x) => x.source === this.view.offer);
    this.view.offer = '';
    this.paint(`${FILE}[data-i="${at}"]`);
  }

  // After an extension was added or updated.
  arrive(key, done, next = '') {
    Object.assign(this.view, { sel: key, adding: false, offer: '', confirm: '' });
    const { t } = this.panel;
    const item = this.item(key), [empty] = extensionUnset(item);
    this.paint(this.entry(key));
    const then = empty ? t(`还要填「${empty.label}」`, `Fill in “${empty.label}” next`) : next;
    this.tell(done + (then && t('，', '. ') + then) + t('。', '.'), 'success');
    // A program that nobody looked for yet.
    if (item.ext?.programs.some((p) => !item.programs?.[p.command])) return this.read();
  }

  add(offer, el) {
    const { t } = this.panel;
    return this.change('extensionAdd', { offer: offer.id }, { el, done: () =>
      this.arrive(offer.ext.key, t('已启用', 'Turned on'), t('打开任务就能看到', 'Open an issue to see it')) });
  }

  update(item, el) {
    const { t } = this.panel;
    const { id, version } = item.offer;
    return this.change('extensionAdd', { offer: id }, { el, done: () =>
      this.arrive(item.key, version && version !== item.ext?.version ? t(`已更新到 ${version}`, `Updated to ${version}`) : t('已更新', 'Updated')) });
  }

  // The switch moves at once and goes back when the change could not be made.
  turn(item) {
    const { key } = item;
    const on = !(this.want.has(key) ? this.want.get(key) : item.on === true);
    const settle = () => {
      if (this.want.get(key) === on) this.want.delete(key);
      this.repaint();
    };
    this.want.set(key, on);
    this.paint();
    return this.change('extensionSwitch', { key, on }, { done: settle, failed: settle });
  }

  remove(item, el) {
    const at = this.data.items.indexOf(item);
    return this.change('extensionRemove', { key: item.key }, { el, done: () => {
      for (const kept of [this.drafts, this.states]) for (const x of [...kept.keys()]) if (x.startsWith(item.key + '/')) kept.delete(x);
      const { items } = this.data;
      const next = items[Math.min(at, items.length - 1)];
      this.view = { ...fresh(), sel: next?.key || '' };
      this.paint(next ? `[data-mc="extm-item"][data-key="${next.key}"]` : FOLDER);
      this.tell(this.panel.t('已移除，文件没有动。', 'Removed. The file was not touched.'), 'success');
    } });
  }

  // The system's folder dialog waits for the owner, so it takes the panel's slot. A refusal is handed over as an answer: the
  // panel would take a dialog that is not allowed for a board that is lost, and drop what it holds.
  pick(el) {
    const { panel } = this;
    const before = this.data;
    const payload = { connectionId: panel.active.id };
    return panel.run('extensionPick', payload, (answer) => {
      if (answer.refused) {
        panel.restoreFocus(el);
        return this.fail(answer.refused, false);
      }
      this.changes++;
      this.take(answer);
      const { items, offers } = this.data;
      const news = offers.filter((x) => !before?.offers.some((y) => y.source === x.source));
      const newer = items.find((x) => x.offer && !before?.items.find((y) => y.key === x.key)?.offer);
      if (news.length === 1 && news[0].ext) return this.review(news[0]);
      if (!news.length && newer) {
        Object.assign(this.view, { sel: newer.key, adding: false });
        return this.paint(NAME);
      }
      this.view.adding = true;
      const first = offers.findIndex((x) => x.ext && (!news.length || news.includes(x)));
      this.paint(first < 0 ? FOLDER : `${FILE}[data-i="${first}"]`);
      if (!news.length) this.tell(panel.t('没有新的扩展文件。', 'No new extension files.'), 'info');
    }, async () => {
      const answer = await panel.request('extensionPick', payload);
      return answer?.ok === true ? answer : { ok: true, refused: answer || {} };
    });
  }

  // Runs inside the click: the copy command needs its user activation.
  async copy(text) {
    const { panel, visit } = this;
    const { t } = panel;
    const ticket = panel.copyTicket = {};
    const copied = !!text && await copyText(panel.root.ownerDocument, text, panel.root);
    if (ticket !== panel.copyTicket || visit !== this.visit || !this.shown) return;
    this.tell(copied ? t('已复制。', 'Copied.') : t(`未能复制，请选中文字后按 ${copyKeyName()}。`, `Copy failed. Select the text and press ${copyKeyName()}.`), copied ? 'success' : 'warn');
  }

  // ── Settings: kept while typed, saved when the field is left or Enter is pressed ──

  edit(el, left) {
    const at = el.dataset.key || '';
    const [key] = at.split('/');
    if (!this.item(key)) return;
    if (left) return this.save(key);
    this.drafts.set(at, el.value);
    this.say(at, '');
  }

  // What was typed for `key` and differs from what is saved: `[[place, text]]`.
  typed(key) {
    const item = this.item(key);
    return (item?.ext?.settings || []).map((s) => `${key}/${s.id}`)
      .filter((at) => this.drafts.has(at) && this.drafts.get(at).trim() !== (item.settings?.[at.slice(key.length + 1)] || ''))
      .map((at) => [at, this.drafts.get(at)]);
  }

  save(key, el) {
    let sent = [];
    const mark = (state) => {
      for (const [at, text] of sent) {
        if (this.drafts.get(at) !== text) continue; // typed on meanwhile
        if (state === 'saved') this.drafts.delete(at);
        this.say(at, state);
      }
    };
    return this.change('extensionSettings', () => {
      const typed = this.typed(key);
      for (const [at, text] of typed) if (!usable(text)) this.say(at, 'wrong');
      sent = typed.filter(([, text]) => usable(text));
      if (!sent.length) return null;
      // The service takes all of them.
      const { ext, settings } = this.item(key);
      const values = {};
      for (const { id } of ext.settings) if (settings?.[id]) values[id] = settings[id];
      for (const [at, text] of sent) values[at.slice(key.length + 1)] = text.trim();
      return { key, values };
    }, { el, done: () => mark('saved'), failed: () => mark('failed') });
  }

  // In place: the press that left the field may still be on its way to another control, which drawing the page would take away
  // from under it.
  say(at, state) {
    if (state) this.states.set(at, state);
    else this.states.delete(at);
    if (!this.shown) return;
    const { panel } = this;
    const [key, id] = at.split('/');
    const item = this.item(key), setting = item?.ext?.settings.find((s) => s.id === id);
    if (!setting) return;
    const empty = !setting.optional && !String(this.drafts.get(at) ?? item.settings?.[id] ?? '').trim();
    const slot = panel.$(`[data-state-of="${at}"]`);
    if (slot) slot.innerHTML = extensionSettingState(state || (empty ? 'empty' : ''), at, panel.t);
    const dot = panel.$(`[data-mc="extm-item"][data-key="${key}"]`)?.querySelector('.mc-xp-new');
    if (!dot) return;
    const waits = extensionWaits(item, panel.t);
    dot.hidden = !waits;
    dot.setAttribute('aria-label', waits);
    dot.setAttribute('title', waits);
  }

  forgetSaved() {
    for (const [at, state] of this.states) if (state === 'saved') this.states.delete(at);
  }

  /** Esc: a changed setting goes back first, then the question, the open file and the files found close. */
  back() {
    const { view, panel } = this;
    if (!this.shown || (panel.busy && !panel.busy.quiet)) return false;
    const field = panel.root.ownerDocument.activeElement;
    const at = field?.dataset?.field === 'extm-setting' ? field.dataset.key : '';
    const [key, id] = at.split('/');
    if (at && this.typed(key).some(([x]) => x === at)) {
      this.drafts.delete(at);
      field.value = this.item(key).settings?.[id] || '';
      this.say(at, '');
    } else if (view.confirm) {
      view.confirm = '';
      this.paint('[data-mc="extm-more"]');
    } else if (this.offer) this.leaveOffer();
    else if (view.adding && this.data?.items.length) {
      view.adding = false;
      this.paint('[data-mc="extm-add"]');
    } else return false;
    return true;
  }
}
