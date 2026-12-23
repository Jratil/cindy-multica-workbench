// The page of the plugin: the board's window (multica/panel/panel.js) with the list of its pages beside it, or behind its title
// where the page is narrow. The same page is Cindy's full view and, as one document, the one in its sidebar.
import { MulticaLink } from '../multica/panel/link.js';
import { MulticaPanel } from '../multica/panel/panel.js';
import { PLACE_FOOT } from '../multica/shared/places.js';
import { waitLayer } from '../ui/loading.js';
import { ChannelBridge, ToolBridge } from './bridge.js';
import { PageMenu } from './menu.js';
import { hostContext, isDark, langOf, wearHost } from './theme.js';

const RAIL_FROM = 740; // px: a narrower page has no room for the list of pages beside it
const SLOW_MS = 8000; // the logic page takes a moment to start; after this the page says that it is waiting for it

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const glyph = (path, size, width) => `<svg class="wb-i" viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true"${width ? ` style="stroke-width:${width}"` : ''}><path d="${path}"/></svg>`;
const DOWN = 'm4 6 4 4 4-4';
const isComposing = (ev) => ev.isComposing || ev.keyCode === 229;

export class WorkbenchPage {
  /** `app`: the connected App of the MCP Apps SDK in the sidebar, null in the full view. */
  constructor(app = null) {
    // `visit`: the panel and its line to the service; `news`: what the logic page said last.
    Object.assign(this, { app, lang: 'zh', dark: false, visit: null, news: null });
    this.t = (zh, en) => (this.lang === 'zh' ? zh : en);
    this.menu = new PageMenu($('window'));
  }

  async start() {
    await this.wear();
    this.bind();
    this.bridge = this.app ? new ToolBridge(this.app, (news) => this.hear(news)) : new ChannelBridge((news) => this.hear(news));
    this.bridge.start();
    window.addEventListener('pagehide', () => {
      this.leave();
      this.bridge.stop();
    });
    const wait = waitLayer({ host: $('board'), targets: [$('board')], label: this.t('正在打开…', 'Opening…'), size: 'screen' });
    const slow = setTimeout(() => { wait.layer.querySelector('p').textContent = this.t('插件后台还没有响应，正在重试…', 'The plugin has not answered yet. Trying again…'); }, SLOW_MS);
    await this.bridge.ready;
    clearTimeout(slow);
    wait.dispose();
    this.mount();
  }

  // ── Cindy's colours and language ──

  async wear() {
    let locale = '';
    if (this.app) {
      const context = hostContext(this.app);
      wearHost(context);
      locale = context.locale;
    } else {
      try {
        const { context } = await (await fetch('/app-context')).json();
        locale = context.uiLocale || context.locale;
      } catch { /* Cindy's language is not known: Chinese */ locale = 'zh'; }
    }
    this.lang = langOf(locale);
    document.documentElement.lang = this.lang === 'zh' ? 'zh-CN' : 'en';
    this.shade();
  }

  shade() {
    this.dark = isDark();
    document.documentElement.classList.toggle('theme-dark', this.dark);
  }

  /** The host context changed (the sidebar only). */
  async hostChanged() {
    const { lang, visit } = this;
    await this.wear();
    if (this.lang === lang || !visit) return;
    visit.panel.lang = this.lang;
    if (visit.panel.state && !visit.panel.held) visit.panel.render('keep', false);
    this.draw();
  }

  bind() {
    // Cindy changes its colours without touching the page; this element's transitions tell.
    for (const type of ['transitionrun', 'transitionend']) $('themeProbe').addEventListener(type, () => this.shade());
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.shade());
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced = still.matches;
    still.addEventListener('change', () => {
      this.reduced = still.matches;
      if (!this.visit) return;
      this.visit.panel.reduced = this.reduced;
      this.visit.panel.feedback?.setReduced(this.reduced);
    });
    window.addEventListener('resize', () => {
      const narrow = window.innerWidth < RAIL_FROM;
      if (narrow === this.narrow) return;
      this.menu.close(false);
      this.draw();
    });
    document.addEventListener('visibilitychange', () => this.bridge.hello());
    $('window').addEventListener('click', (ev) => {
      const button = ev.target.closest('button');
      if (button === $('pick')) this.pick();
      else if (button?.dataset.place && $('rail').contains(button)) this.visit?.panel.goTo(button.dataset.place);
      else if (button?.dataset.space) this.connections();
    });
    $('rail').addEventListener('keydown', (ev) => {
      const all = [...$('rail').querySelectorAll('button')], at = all.indexOf(ev.target);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[ev.key];
      if (to === undefined || at < 0) return;
      ev.preventDefault();
      all[(to + all.length) % all.length].focus();
    });
    if (this.app) this.heldEscape();
    document.addEventListener('keydown', (ev) => {
      // Once a press, and not the one that ends an input method's word.
      if (ev.key !== 'Escape' || ev.defaultPrevented || ev.repeat || isComposing(ev)) return;
      if (this.menu.el) this.menu.close();
      else if (!this.visit?.panel.back()) return;
      ev.preventDefault();
    });
  }

  // In its sidebar Cindy keeps a short press of Escape for itself. Held, the key repeats, and that does get here: the first
  // repeat stands for the press.
  heldEscape() {
    let seen = false;
    window.addEventListener('keyup', (ev) => { if (ev.key === 'Escape') seen = false; }, true);
    window.addEventListener('blur', () => { seen = false; });
    window.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || seen) return;
      seen = true;
      if (!ev.repeat || isComposing(ev)) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      ev.target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    }, true);
  }

  // ── The panel ──

  /** A new panel with a line of its own to the service, at the page `place` when it has it. */
  async mount(place = '') {
    const { bridge, app } = this;
    const link = new MulticaLink(bridge);
    const visit = this.visit = { link, panel: null };
    const here = () => this.visit === visit;
    const panel = visit.panel = new MulticaPanel({
      root: $('board'), bar: $('bar'), lang: this.lang, reduced: this.reduced,
      request: async (op, payload) => (here() ? link.request(op, { ...payload, lang: this.lang }) : { ok: false, error: 'STALE' }),
      // A new request ends a reading on its way (multica/shared/channel.js), and `state` changes nothing.
      invalidateRead: () => { if (here()) link.request('state').catch(() => {}); },
      changed: () => {},
      statusOf: (id) => this.news?.tasks[id] || null,
      openTask: async (id) => (await bridge.request('open', { id })).ok === true,
      // In the full view a link is an ordinary one; in the sidebar Cindy opens it.
      openWeb: app && (async (url) => typeof app.openLink === 'function' && !(await app.openLink({ url }))?.isError),
      onPlace: () => { if (here()) this.draw(); },
    });
    panel.open();
    this.draw();
    if (!place) return;
    await panel.opening;
    if (here() && panel.places().some((x) => x.key === place)) panel.goTo(place);
  }

  leave() {
    const { visit } = this;
    if (!visit) return;
    this.visit = null;
    visit.panel.close();
    visit.link.close();
  }

  /** What the logic page says: whether another window changed something, and how the linked tasks are doing. */
  hear(news) {
    const was = this.news, { visit } = this;
    this.news = news;
    if (!visit || !was) return;
    if (news.rev !== was.rev && news.source !== this.bridge.viewId) {
      // Another connection, or other links: what this panel shows is over.
      const { place } = visit.panel;
      this.leave();
      this.mount(place);
    } else {
      if (news.links !== was.links) visit.panel.renew();
      if (news.boardRevision !== was.boardRevision) visit.panel.message(this.t('看板可能有更新，可刷新核对。', 'The board may have changed. Refresh to check.'));
      visit.panel.update();
    }
  }

  // ── The list of pages ──

  connections() { if (this.visit?.panel.goTo('issues')) this.visit.panel.act('settings'); }

  draw() {
    const { visit, t } = this;
    if (!visit) return;
    const { panel } = visit, places = panel.places(), at = places.find((x) => x.key === panel.place) || places[0];
    this.narrow = window.innerWidth < RAIL_FROM;
    const many = Boolean(panel.active) && places.length > 1;
    const said = (x) => (x.badge ? t(`${x.name}，${x.badge} 个等你`, `${x.name}, ${x.badge} waiting for you`) : x.dot ? t(`${x.name}，有新变化`, `${x.name}, something new`) : '');
    const rail = $('rail');
    rail.hidden = this.narrow || !many;
    rail.setAttribute('aria-label', t('页面', 'Pages'));
    let group = 0;
    const space = panel.active?.workspace;
    const html = rail.hidden ? '' : (space ? `<button type="button" class="wb-space" data-space="1" title="${esc(space)}" aria-label="${esc(t(`${space}，设置`, `${space}, settings`))}">${esc(Array.from(space)[0])}</button>` : '') + places.map((x) => {
      const gap = x.group === group ? '' : x.group === PLACE_FOOT ? '<span class="wb-grow"></span>' : '<hr>';
      group = x.group;
      return `${gap}<button type="button" data-place="${x.key}"${x === at ? ' aria-current="page"' : ''}${said(x) ? ` aria-label="${esc(said(x))}"` : ''}>${glyph(x.icon, 18)}<span>${esc(x.name)}</span>${x.badge ? `<i>${x.badge}</i>` : x.dot ? '<i class="is-dot"></i>' : ''}</button>`;
    }).join('');
    if (this.railHtml !== html) {
      const focused = rail.contains(document.activeElement) && document.activeElement.dataset.place;
      this.railHtml = html;
      rail.innerHTML = html;
      if (focused) rail.querySelector(`[data-place="${focused}"]`)?.focus({ preventScroll: true });
    }
    const pick = $('pick'), title = $('title');
    pick.hidden = !this.narrow || !many;
    pick.innerHTML = pick.hidden ? '' : `${glyph(at.icon, 16)}<span>${esc(at.name)}</span>${glyph(DOWN, 11, 2)}`;
    title.hidden = !pick.hidden;
    title.textContent = many ? at.name : 'Multica';
    this.menu.draw(this.menuHtml());
  }

  menuHtml() {
    const { panel } = this.visit;
    let group = 0;
    return panel.places().map((x) => {
      const next = Math.min(x.group, PLACE_FOOT - 1), gap = next === group ? '' : '<hr>';
      group = next;
      return `${gap}<button type="button" role="menuitem" class="wb-qr" data-place="${x.key}"${x.key === panel.place ? ' aria-current="page"' : ''}>${glyph(x.icon, 16)}<span class="wb-name">${esc(x.name)}</span>` +
        `${x.n ? `<small>${x.n}</small>` : ''}${x.badge || x.dot ? '<i class="is-dot"></i>' : ''}</button>`;
    }).join('');
  }

  pick() {
    this.menu.toggle($('pick'), {
      label: this.t('页面', 'Pages'), html: this.menuHtml(),
      pick: (item) => {
        this.visit?.panel.goTo(item.dataset.place);
        $('pick').focus({ preventScroll: true });
      },
    });
  }
}

let page = null;

/** Starts the page: boot.js in the full view, the module script with the connected App in the sidebar. */
export function boot(app = null) {
  page = new WorkbenchPage(app);
  window.MulticaWorkbenchPage = page; // for pictures and debugging
  page.start();
  return page;
}

export const hostContextChanged = () => page?.hostChanged();
