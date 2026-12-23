// The markup of the areas' pages, out of the data their views return (page.js says how a view is written). Pure functions; `o` are
// the tools of the page. Text is escaped here. Only what a view calls `html`, `mark` or `tabs` is markup already.
import { mcAvatar, mcStatusIcon } from '../panel/editor.js';
import { dayWords, dateWords, timeWords, spanWords, cronWords, localZone } from './words.js';
import { sendKeyName } from '../../ui/keys.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const attr = (name, value) => ` ${name}="${esc(value)}"`;
/** What there is of a list, and one thing or none as a list. */
export const some = (list) => (list || []).filter(Boolean);
export const all = (v) => (Array.isArray(v) ? v : v ? [v] : []);
/** The deed that changes these fields of a record. */
export const change = (...names) => ({ act: 'update', names });
const PATHS = {
  agent: 'M4.6 5.4h6.8a1.8 1.8 0 0 1 1.8 1.8v3.6a1.8 1.8 0 0 1-1.8 1.8H4.6a1.8 1.8 0 0 1-1.8-1.8V7.2a1.8 1.8 0 0 1 1.8-1.8M8 5.4V3M6 8.2v1.4M10 8.2v1.4',
  people: 'M6 7.6a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6M1.8 13c.3-2.4 2-3.6 4.2-3.6s3.9 1.2 4.2 3.6M10.6 3.4a2.2 2.2 0 0 1 0 4M12 9.8c1.4.5 2.1 1.6 2.3 3.2',
  auto: 'M13.2 8A5.2 5.2 0 1 1 11.4 4M11.6 2v2.4H9.2M8 5.4V8l1.8 1.2', model: 'M8 2.4 13 5.2v5.6L8 13.6l-5-2.8V5.2z',
  machine: 'M2.4 3.4h11.2v7.2H2.4zM5.6 13.2h4.8M8 10.6v2.6', skill: 'M8.8 1.8 3.6 9h3.8l-.8 5.2L12.4 7H8.4z',
  eye: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8M8 6.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2', stop: 'M4.4 4.4h7.2v7.2H4.4z', play: 'M5.2 3.6v8.8L12.2 8z',
  tag: 'M2.8 7.4V3h4.4l6 6-4.4 4.4z', repo: 'M4 2.6h8.4v10.8H4a1.2 1.2 0 0 1 0-2.4h8.4', user: 'M8 8.2a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2M3 13.4c.5-2.4 2.5-3.6 5-3.6s4.5 1.2 5 3.6',
  tool: 'M9.8 2.8a3.2 3.2 0 0 0-3 4.2L2.8 11a1.6 1.6 0 0 0 2.2 2.2L9 9.2a3.2 3.2 0 0 0 4.2-3.8L11.2 7.4 8.8 7l-.4-2.4z', space: 'M2.6 4.6h6M11.4 4.6h2M9.9 3.1v3M2.6 11.4h2M7.4 11.4h6M6 9.9v3',
};
const FULL = ['play'];
// The states of a run: the mark of an issue that looks like it, and the words for whoever hears the page.
const RUNS = { queued: ['todo', '排队中', 'Queued'], running: ['in_progress', '进行中', 'Running'], issue: ['in_progress', '已建任务', 'Issue created'], done: ['done', '做完了', 'Done'],
  failed: ['blocked', '出错', 'Failed'], cancelled: ['cancelled', '已取消', 'Cancelled'], skipped: ['cancelled', '已跳过', 'Skipped'] };

/** The tools of a view: words for text and times, and marks. `icon` draws the panel's own. */
export function areaTools({ t, icon }) {
  const w = (x) => (Array.isArray(x) ? t(...x) : String(x ?? ''));
  const sign = (name) => (Object.hasOwn(PATHS, name) ? `<svg class="mc-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="${PATHS[name]}"${FULL.includes(name) ? ' fill="currentColor"' : ''}/></svg>` : icon(name));
  const nameOf = (p) => p?.name || t('未知', 'Unknown');
  const dot = (tone) => `<u class="ar-dot ar-${tone}"></u>`;
  const avatar = (p, size = '') => mcAvatar(nameOf(p), p?.kind, size);
  return {
    t, w, esc, icon: sign, dot, avatar, name: nameOf,
    day: (iso) => dayWords(iso, t), date: (iso) => dateWords(iso, t), time: (iso, exact) => timeWords(iso, t, { exact }), span: (ms, how) => spanWords(ms, t, how), zone: localZone,
    // Who made something and when: 林橙 · 9月8日. Unknown until the record was read.
    made: (who, at) => (at === undefined ? undefined : some([who && nameOf(who), dateWords(at, t)]).join(' · ')),
    // The words of a Markdown text for one line: links and mentions by their names, without the marks.
    plain: (text) => String(text || '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`|(^|\s)(#+|>)(?=\s)/g, '').trim(),
    // A schedule in words, or as it is written; with its time zone when that is not the one of this computer.
    when: ({ cron, zone }) => (cronWords(cron, t) || cron) + (zone && zone !== localZone() ? t(`（${zone}）`, ` (${zone})`) : ''),
    // Somebody large with the dot of a state, somebody by name, and several small ones that say their names when pointed at.
    face: (p, tone) => `<span class="ar-face">${avatar(p, ' mc-av-lg')}${tone ? dot(tone) : ''}</span>`,
    tile: (name, tone = 'plain') => `<span class="ar-tile ar-${tone}">${sign(name)}</span>`,
    person: (p) => `<span class="ar-who"${attr('title', nameOf(p))}>${avatar(p)}<bdi>${esc(nameOf(p))}</bdi></span>`,
    faces: (list) => list.map((p) => `<span role="img"${attr('title', nameOf(p))}${attr('aria-label', nameOf(p))}>${avatar(p)}</span>`).join(''),
    tags: (list) => list.map((x) => `<span class="mc-label${x.off ? ' ar-off' : ''}"${attr('title', x.name)}>${esc(x.name)}</span>`).join(''),
    // The mark of an issue's status, and of a run.
    status: (status, size = 15) => mcStatusIcon(status, size),
    run(state) {
      const [status, ...words] = RUNS[state] || ['todo', state, state];
      return `<span class="ar-run" role="img"${attr('aria-label', t(...words))}>${mcStatusIcon(status, 15)}</span>`;
    },
    // Days or runs as bars, the newest at the right: a number for each with the part of it that went wrong, or a tone.
    bars(days) {
      const most = Math.max(1, ...days.map((d) => d.n)), high = (n) => (n ? Math.max(3, Math.round((n / most) * 26)) : 1), width = 100 / days.length;
      return `<svg class="ar-bars" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">${days.map((d, i) => `<rect x="${(i * width).toFixed(1)}" y="${28 - high(d.n)}" width="${(width - 3).toFixed(1)}" height="${high(d.n)}"/>` +
        (d.bad ? `<rect class="ar-red" x="${(i * width).toFixed(1)}" y="${28 - high(d.n)}" width="${(width - 3).toFixed(1)}" height="${Math.min(high(d.n), Math.max(4, Math.round((d.bad / most) * 26)))}"/>` : '')).join('')}</svg>`;
    },
    strip: (tones, label) => `<span class="ar-strip" role="img"${attr('aria-label', label)}${attr('title', label)}>${tones.map((tone) => `<i class="ar-${tone}"></i>`).join('')}</span>`,
  };
}

// ── Controls ──

const button = (o, deed, cls, html, more = '') => `<button type="button" class="${cls}"${o.deed(deed)}${more}>${html}</button>`;
const pops = ' aria-haspopup="true" aria-expanded="false"';

/** A button that does something: `{label, icon, …deed}`. */
const doHtml = (o, x, cls = 'mc-btn mc-small') => button(o, x, cls, (x.icon ? o.icon(x.icon) : '') + `<span>${esc(o.w(x.label))}</span>`);
const linkHtml = (o, label, deed) => button(o, deed, 'mc-btn mc-link', esc(o.w(label)));
const bareHtml = (o, x) => button(o, x, 'mc-ibtn mc-sm ar-dots', o.icon(x.icon), attr('aria-label', o.w(x.label)) + attr('title', o.w(x.label)));

/** The ⋯ of a record or a line, when this program can do something of its menu. `more`: the commands no page uses belong in it, `of`: what it is about. */
function menuHtml(o, menu, cls = 'mc-ibtn', { more = false, of = '' } = {}) {
  const label = o.t('更多', 'More'), items = some(menu).filter((x) => o.can(x));
  return items.some((x) => !x.sep) || more ? button(o, { menu: items, more }, cls, o.icon('dots'), attr('aria-label', (of && of + o.t('：', ': ')) + label) + attr('title', label) + pops) : '';
}

const switchHtml = (o, on, deed, label) => (o.can(deed) ?
  button(o, deed, 'ar-sw', '', ` role="switch" aria-checked="${on}"${attr('aria-label', label)}`) : `<span class="ar-sw" role="img" data-on="${on}"${attr('aria-label', label)}></span>`);

/** A button of the page itself. `words`, `more` attributes and the `mark` before the words are markup. */
export const pressHtml = (mc, words, cls = '', more = '', mark = '') => `<button type="button" class="mc-btn mc-small${cls}" data-mc="${mc}"${more}>${mark}<span>${words}</span></button>`;

/** The small question before something that is not easily undone, in the place where it was asked for. */
export const askHtml = (o, { text, label, no, keys: [stay, go] = ['ar-no', 'ar-yes'] }) => `<div class="mc-confirm" role="group"${attr('aria-label', o.w(label))}><span>${esc(o.w(text))}</span>` +
  pressHtml(stay, esc(no ? o.w(no) : o.t('取消', 'Cancel'))) + pressHtml(go, esc(o.w(label)), ' mc-danger-fill') + '</div>';

/** While something is read, when it could not be read, and where nothing is yet. */
export const waitHtml = (o) => `<p class="ar-wait" role="status"><i class="co-wait-ring" aria-hidden="true"></i>${o.t('正在读取…', 'Loading…')}</p>`;
export const errorHtml = (o, text, name) => `<p class="ar-note"><span>${esc(text)}</span>${name ? `<button type="button" class="mc-btn mc-link" data-mc="ar-retry"${attr('data-key', name)}>${o.t('重试', 'Retry')}</button>` : ''}</p>`;
export const stateHtml = (o, { icon, title, text = '', act = '' }) => `<div class="mc-empty"><span class="mc-mark">${o.icon(icon)}</span><b>${esc(o.w(title))}</b>` +
  `${text ? `<p class="mc-hint">${esc(o.w(text))}</p>` : ''}${act}</div>`;

// ── The list ──

/**
 * A row: `{mark, title, sub, html, end, alert, menu}`. `sub` is a text or several, `html` stands in its place, `alert` is why it has a
 * dot. In a tree (`level`) it has one line, and is `open` or closed when it holds others.
 */
export function rowHtml(o, r, { id, level }, see, open) {
  const sub = level ? '' : r.html || esc(Array.isArray(r.sub) ? some(r.sub).map(o.w).join(' · ') : o.w(r.sub));
  const mark = level ? `<span class="ar-nest">${open === undefined ? '' : o.icon(open ? 'caret' : 'chev')}${r.mark || ''}</span>` : r.mark || '';
  return `<button type="button" class="ar-row" data-mc="${open === undefined ? 'ar-row"' : `ar-fold" aria-expanded="${open}"`}${attr('data-key', id)} tabindex="-1"${see ? attr('data-see', see) : ''}>${mark}` +
    `<span class="ar-t"><b>${esc(o.w(r.title))}</b>${sub ? `<small>${sub}</small>` : ''}</span>${r.end ? `<em>${esc(r.end)}</em>` : ''}` +
    `${r.alert ? `<u class="ar-dot ar-red" role="img"${attr('aria-label', o.w(r.alert))}${attr('title', o.w(r.alert))}></u>` : ''}</button>${r.menu ? menuHtml(o, some(r.menu).map((x) => ({ ...x, at: 'row:' + id })), 'mc-ibtn mc-sm ar-dots', { of: o.w(r.title) }) + o.asked('row:' + id) : ''}`;
}

/** Rows as a tree: each behind the one that `up` names, siblings as they came, with its `level` and the topmost one above it, `top`. */
export function nested(rows, up) {
  const inside = new Map(rows.map((x) => [x.id, []])), seen = new Set(), out = [];
  const walk = (list, level, above) => {
    for (const x of list) {
      if (seen.has(x.id)) continue;
      const top = above || x;
      seen.add(x.id);
      out.push({ ...x, level, top });
      walk(inside.get(x.id), level + 1, top);
    }
  };
  // One whose place is not there stands at the top, and so does one of two that are in each other.
  walk([...rows.filter((x) => !inside.get(up(x))?.push(x)), ...rows], 1);
  return out;
}

/** The head of a group, which opens and closes it: one of the list by its `key`, any other one by a `deed`. */
export const groupHtml = (o, { key, label, n, folded }, deed) => `<button type="button" class="mc-group-h"${deed ? o.deed(deed) : ' data-mc="ar-fold"' + attr('data-key', key)} aria-expanded="${!folded}">` +
  `${o.icon(folded ? 'chev' : 'caret')}<span>${esc(label)}</span><span class="mc-n">${n}</span></button>`;

/** Rows by their group, `[[key, rows]]`, in the order of `groups`; those with another key come last. Without `groups` all are one, with the key ''. */
export function grouped(rows, { groups, group }) {
  const of = new Map(Object.keys(groups || {}).map((key) => [key, []]));
  for (const r of rows) {
    const key = groups ? group(r) : '';
    if (!of.has(key)) of.set(key, []);
    of.get(key).push(r);
  }
  return [...of].filter(([, list]) => list.length);
}

/** The filters over the list: `[{key, label, value}]`, a dashed chip to add one, a full one to change or drop it. */
export const filtersHtml = (o, list) => list.map(({ key, label, value }) => {
  const open = (cls, html) => `<button type="button"${cls} data-mc="ar-filter"${attr('data-key', key)} aria-haspopup="listbox" aria-expanded="false">${html}</button>`;
  return value ? `<span class="mc-chip mc-chip-on">${open('', `${esc(label)} · <bdi>${esc(value)}</bdi>`)}<button type="button" class="mc-chip-x" data-mc="ar-unfilter"${attr('data-key', key)}` +
    `${attr('aria-label', o.t('清除', 'Clear') + ' ' + label)}>${o.icon('close')}</button></span>` : open(' class="mc-chip"', o.icon('plus') + esc(label));
}).join('');

/** The views of one page: beside its title, over the list of a narrow window, or as the list of a page without one. */
export const tabsHtml = (o, tabs, cls) => (tabs.length < 2 ? '' : `<div class="mc-seg ${cls}" role="group"${attr('aria-label', o.t('种类', 'Kind'))}>` + tabs.map((x) =>
  `<button type="button" data-mc="ar-tab" data-key="${x.key}" aria-pressed="${x.on}">${esc(x.name)}${x.n === '' ? '' : ` <span class="mc-n">${x.n}</span>`}</button>`).join('') + '</div>');
export const tabRowHtml = (o, x) => `<button type="button" class="ar-row ar-tab" data-mc="ar-tab" data-key="${x.key}"${x.on ? ' aria-current="true"' : ''}>${o.icon(x.icon)}` +
  `<span class="ar-t"><b>${esc(x.name)}</b></span>${x.n === '' ? '' : `<em>${x.n}</em>`}</button>`;

// ── The record ──

// The place of a value that is still being read.
const BLANK = '<i class="ar-blank"></i>';
const inside = (o, c) => (c.dot ? o.dot(c.dot) : '') + (c.icon ? o.icon(c.icon) : '') + (c.mark || '') + (c.text === undefined ? BLANK : `<span${attr('title', o.w(c.text))}>${esc(o.w(c.text))}</span>`);
const spoken = (o, c) => attr('aria-label', [o.label(c.edit), o.w(c.text)].filter(Boolean).join(o.t('：', ': ')));

/** A chip under the name: `{icon, mark, dot, text, tone, title, edit}`. With something to `edit` it is a button. */
export function chipHtml(o, c) {
  const cls = 'mc-pill' + (c.tone ? ' ar-' + c.tone : ''), title = c.title ? attr('title', o.w(c.title)) : '', told = c.text !== undefined;
  if (!told && o.failed()) return '';
  return told && o.can(c.edit) ? button(o, c.edit, cls, inside(o, c) + o.icon('caret'), title + spoken(o, c) + pops) : `<span class="${cls}"${title}>${inside(o, c)}</span>`;
}

/** The head: `{mark, title, help, chips, main, menu, note}`. `above` and `beside` its name stand the tabs of a narrow window, `asked` is a question in it. */
export const headHtml = (o, h, { back, above = '', beside = '', asked = '' }) => `${above}<div class="ar-hl">${back && `<button type="button" class="mc-ibtn mc-sm mc-back" data-mc="ar-back"${attr('aria-label', back)}${attr('title', back)}>${o.icon('back')}</button>`}` +
  `${h.mark || ''}<h3 class="mc-title" tabindex="-1">${esc(o.w(h.title))}</h3>${beside}${h.help ? helpHtml(o, h.title, h.help) : ''}<span class="mc-grow"></span>${some([].concat(h.main)).filter((x) => o.can(x)).map((x, i) => doHtml(o, x, `mc-btn mc-small mc-new${i || x.quiet ? '' : ' mc-primary'}`)).join('')}` +
  `${menuHtml(o, h.menu, 'mc-ibtn', { more: o.commands() })}</div>${barHtml(some(h.chips).map((c) => chipHtml(o, c)).join(''))}${h.note || ''}${asked}`;
const barHtml = (chips) => chips && `<div class="mc-statebar">${chips}</div>`;

/**
 * A line of a section or of a flat page, or a card: `{mark, key, text, title, tag, by, small: [text], why, bad, off, on, go, acts, flip, who,
 * menu, html}`. `go` is what a press on its text does, `by` and `acts` are controls before and after the small texts, with `link` as links
 * and `bare` as icons, `flip` is a switch `[on, deed]`, `who` somebody at its end, `why` a second line and `html` what is open below it.
 * `on`: whether it is the one on show of several to choose from. `at` names its place, where a question about it stands: by its ID, as
 * others may come before it meanwhile.
 */
export function lineHtml(o, l, at, card = false) {
  const here = (deed) => ({ ...deed, at });
  const small = some(l.small).map((x) => `<small>${esc(o.w(x))}</small>`).join('');
  const text = (l.key ? `<code>${esc(l.key)}</code>` : '') + (card ? `<b>${esc(o.w(l.text))}</b>${small}` : esc(o.w(l.text)));
  const name = o.w(l.text) || l.key, controls = (list) => some(list).filter((x) => o.can(x)).map((x) => (x.link ? linkHtml(o, x.label, here(x)) : x.bare ? bareHtml(o, here(x)) : doHtml(o, here(x)))).join('');
  return `<div class="${card ? 'ar-card' : 'ar-line'}${l.off ? ' ar-off' : ''}">${l.mark || ''}` +
    (o.can(l.go) ? button(o, here(l.go), 'ar-text', text, (l.title ? attr('title', o.w(l.title)) : '') + (l.on === undefined ? '' : attr('aria-pressed', l.on))) : `<span class="ar-text"${attr('title', o.w(l.title) || name)}>${text}</span>`) +
    `${l.tag ? `<span class="ar-tag">${esc(o.w(l.tag))}</span>` : ''}${controls(l.by)}${card ? '' : small}${controls(l.acts)}` +
    `${l.flip ? switchHtml(o, l.flip[0], here(l.flip[1]), name) : ''}${l.who ? o.faces([l.who]) : ''}${menuHtml(o, some(l.menu).map(here), 'mc-ibtn mc-sm ar-dots', { of: name })}</div>` +
    `${l.why ? `<p class="ar-why${l.bad ? ' ar-badly' : ''}"${attr('title', l.why)}>${esc(l.why)}</p>` : ''}${o.asked(at)}${l.html ? `<div class="ar-below">${l.html}</div>` : ''}`;
}

// The lines of a section or cell, in groups that open and close where it has some. `few` stands for the first ones, until all
// are asked for. Of a long list the next are drawn when the last come near.
function linesHtml(o, s, rows, card) {
  const every = !s.few || rows.length <= s.few || o.opt(s.id);
  let left = every ? o.most(s.id) : s.few, out = '';
  for (const [key, list] of grouped(rows.map((r, n) => ({ ...r, i: r.i ?? n })), s)) {
    const id = s.id + ' ' + key, folded = o.opt(id) ?? !!s.folded?.includes(key), label = o.w(s.groups?.[key] ?? key), fits = list.slice(0, left);
    if (folded || fits.length) out += label && groupHtml(o, { label, n: list.length, folded }, { opt: [id, !folded] });
    if (folded) continue;
    out += fits.map((r) => lineHtml(o, s.row(r), s.id + ':' + (r.id || r.i), card)).join('');
    if (fits.length < list.length) return out + (every ? `<i class="ar-near"${attr('data-near', s.id)}></i>` : '');
    left -= list.length;
  }
  return out;
}

// A text that may be long. The page folds it when it is, and shows the button then.
const longHtml = (o, id, text) => `<div class="ar-long" data-long="${esc(id)}"><div>${o.markdown(text)}</div><button type="button" class="mc-btn mc-link" data-mc="ar-long" hidden></button></div>`;

/**
 * A section: `{id, title, help, count, right, links: [[words, deed]], …}` with either `text` (Markdown, `edit` to change it; folded
 * when it is long, unless `fold` is false), `html` (or a function of the part's data), or the rows of a `part`: `rows(data)`, `row(r)` as
 * a line or with `cards` as a card, `few` to begin with, `none` for no rows, and `groups`, `group(r)`, `folded` as a list has them.
 * `count` true counts the rows, 'total' tells how many the board has. `right(data)` stands at the end of the title, `tabs` are markup in
 * the place of its words, and without a title there is no heading. A `quiet` one is not there while it is empty, and none is whose part
 * this program has no command for.
 */
export function sectionHtml(o, s) {
  const p = s.part ? o.part(s.part, s.args) : null, data = p?.data, ready = !p || !!data, { t } = o;
  const rows = ready && s.rows ? s.rows(data) : null;
  if (p?.lacking || (s.quiet && !rows?.length)) return '';
  const link = ([label, deed]) => (o.can(deed) ? linkHtml(o, label, deed) : ''), plus = data?.cut ? '+' : '';
  const more = s.few && rows?.length > s.few ? linkHtml(o, o.opt(s.id) ? ['收起', 'Fewer'] : [`全部 ${rows.length}${plus}`, `All ${rows.length}${plus}`], { opt: [s.id, !o.opt(s.id)] }) : '';
  const right = ready && s.right ? s.right(data) : '', editor = s.edit && o.editor(s.edit), none = s.none ? `<p class="ar-none">${esc(o.w(s.none))}</p>` : '';
  const edit = s.edit && !editor && s.text !== undefined ? link([o.hidden(s.edit) ? ['网页端编辑', 'Edit on the web'] : s.text ? ['编辑', 'Edit'] : ['添加', 'Add'], s.edit]) : '';
  const untold = !s.rows && s.text === undefined && s.html === undefined, waits = !ready || untold;
  // The record could not be read: that stands above, and what only it could tell is not there.
  if (untold && ready && !editor && o.failed()) return '';
  const body = editor || (p?.error ? errorHtml(o, p.error, s.id) : waits ? waitHtml(o) : s.rows ? linesHtml(o, s, rows, s.cards) || none : (typeof s.html === 'function' ? s.html(data) : s.html) ?? (s.text ? (s.fold === false ? o.markdown(s.text) : longHtml(o, s.id, s.text)) : none));
  const count = s.count === 'total' ? data && data.total + (data.total > data.rows.length ? '' : plus) : s.count === true ? rows && rows.length + plus : s.count;
  if (!s.title) return body;
  return `<h4>${s.tabs ? `<b class="sr-only">${esc(o.w(s.title))}</b>${s.tabs}` : esc(o.w(s.title))}${count === undefined || count === null ? '' : `<i>${esc(count)}</i>`}${s.help ? helpHtml(o, s.title, s.help) : ''}<span>${right}${right ? '' : more}${some(s.links).map(link).join('')}${edit}</span></h4>${body}${right && more ? `<p class="ar-all">${more}</p>` : ''}`;
}

/** A value of the side column: a cell like a chip, `html`, or `rows` as cards, of a `part` or not, with `links` behind it and `none` for nothing. '' when this program has no command for it, or its record could not be read. */
function valueHtml(o, c) {
  const p = c.part ? o.part(c.part, c.args) : null, data = p?.data;
  if (p?.lacking) return '';
  if (p && !data) return p.error ? errorHtml(o, p.error, c.id) : BLANK;
  const plain = !('html' in c) && !('rows' in c);
  if ((plain ? c.text : c.rows || c.html) === undefined && o.failed()) return '';
  if (plain) return c.text !== undefined && o.can(c.edit) ? button(o, c.edit, 'mc-pv', inside(o, c), spoken(o, c) + pops) : `<span class="mc-pv mc-pv-ro">${inside(o, c)}</span>`;
  const html = c.rows ? linesHtml(o, c, c.rows(data), true) : typeof c.html === 'function' ? c.html(data) : c.html;
  if (html === undefined) return BLANK;
  return `<div class="ar-value">${html || (c.none ? `<span class="mc-muted">${esc(o.w(c.none))}</span>` : '')}${some(c.links).filter(([, deed]) => o.can(deed)).map(([label, deed]) => linkHtml(o, label, deed)).join('')}</div>`;
}
export function factHtml(o, label, c) {
  const value = valueHtml(o, c);
  return value && `<span class="ar-k">${esc(o.w(label))}${c.help ? helpHtml(o, label, c.help) : ''}</span><div class="ar-v">${value}</div>`;
}

const helpHtml = (o, label, text) => `<button type="button" class="help-q" data-mc="ar-help"${attr('title', o.w(text))}${attr('aria-label', o.w(label) + o.t('：', ': ') + o.w(text))}${pops}>?</button>`;

// ── Forms ──

const HOURS = [['1-5', '工作日', 'Weekdays'], ['*', '每天', 'Every day'], ['1', '每周一', 'Mondays'], ['2', '每周二', 'Tuesdays'], ['3', '每周三', 'Wednesdays'], ['4', '每周四', 'Thursdays'], ['5', '每周五', 'Fridays'],
  ['6', '每周六', 'Saturdays'], ['0', '每周日', 'Sundays']];
/** A schedule as a day and a time, null when it is written another way. */
export function cronParts(cron) {
  const m = /^(\d{1,2}) (\d{1,2}) \* \* (\*|1-5|[0-6])$/.exec(cron);
  return m && Number(m[1]) < 60 && Number(m[2]) < 24 ? { day: m[3], time: m[2].padStart(2, '0') + ':' + m[1].padStart(2, '0') } : null;
}

// A schedule by its day and time, or as it is written when it is another kind or 自己写 was chosen (`f.own`), with its words below.
function cronHtml(o, f, x, field) {
  const { t } = o, option = (key, words) => `<option value="${key}">${esc(words)}</option>`;
  return `<div class="ar-cron"><select class="mc-control" data-field="ar-day"${attr('aria-label', t('哪些天', 'Which days'))}>${HOURS.map(([key, ...words]) => option(key, t(...words))).join('')}${option('own', t('自己写', 'Write it'))}</select>` +
    (!f.own && cronParts(f.values[x.name]) ? `<input type="time" class="mc-control" data-field="ar-time"${attr('aria-label', t('几点', 'At what time'))}>` :
      `<input type="text" class="mc-control" ${field}${attr('aria-label', o.w(x.label) + ' (cron)')} placeholder="0 9 * * 1-5" autocomplete="off" spellcheck="false">`) + '</div><small class="ar-said" data-said></small>';
}

const INPUTS = { number: 'number', date: 'date', moment: 'datetime-local', color: 'color', url: 'url' };

// One field of a form with its name over it. Values are set by the page, so that what is typed is never drawn over.
// `title`: what stands over the form already is not said again.
function fieldHtml(o, f, x, title) {
  const { t } = o, label = o.w(x.label) || x.name, field = `data-field="ar-f-${esc(x.name)}"${x.required ? ' aria-required="true"' : ''}`, value = f.values[x.name];
  const key = attr('data-key', x.name), long = !x.own && (x.kind === 'text' || x.kind === 'lines');
  const choose = (text, cls = '') => `<button type="button" class="mc-pill ar-pick${cls}" data-mc="ar-pick"${key}${pops}${attr('aria-label', label + t('：', ': ') + text)}><span>${esc(text)}</span>${o.icon('caret')}</button>`;
  const words = (v) => o.w(x.words?.[v]) || v;
  let control;
  if (x.own) control = x.own(value, o);
  else if (x.kind === 'bool') control = `<button type="button" class="ar-sw" role="switch" data-mc="ar-flip"${key} aria-checked="${!!value}"${attr('aria-label', label)}></button>`;
  else if (x.kind === 'choice' && x.values.length < 4) {
    control = `<span class="mc-mini" role="group"${attr('aria-label', label)}>${x.values.map((v, i) => `<button type="button" data-mc="ar-put"${key} data-i="${i}" aria-pressed="${v === value}">${esc(words(v))}</button>`).join('')}</span>`;
  } else if (x.kind === 'choice') control = choose(value ? words(value) : t('选择…', 'Choose…'));
  else if (['id', 'person'].includes(x.kind)) control = choose(value ? o.name(value) : o.w(x.empty) || t('选择…', 'Choose…'), value || x.empty ? '' : ' mc-muted');
  else if (['ids', 'people'].includes(x.kind)) control = `<span class="ar-value">${o.tags(all(value).map((v) => ({ name: o.name(v) })))}${choose(all(value).length ? t('改', 'Change') : t('选择…', 'Choose…'))}</span>`;
  else if (x.cron) control = cronHtml(o, f, x, field);
  else if (long) control = `<textarea class="mc-control" rows="${x.rows || (x.kind === 'text' ? 7 : 2)}" ${field} spellcheck="false"></textarea>`;
  else control = `<input type="${INPUTS[x.kind] || 'text'}" class="mc-control" ${field}${x.empty ? attr('placeholder', o.w(x.empty)) : ''}${x.min === undefined ? '' : attr('min', x.min)}${x.max === undefined || x.kind !== 'number' ? '' : attr('max', x.max)} maxlength="${x.max || 500}" autocomplete="off" spellcheck="false">`;
  const seen = (x.seen || []).filter((v) => v !== value).slice(0, 5);
  const more = seen.length ? `<span class="ar-seen">${seen.map((v) => `<button type="button" class="mc-chip" data-mc="ar-put"${key}${attr('data-v', v)}>${esc(words(v))}</button>`).join('')}</span>` : '';
  const name = `<span${label === title ? ' class="sr-only"' : ''}>${x.name.startsWith('--') ? `<code>${esc(x.name)}</code>` : esc(label)}${x.required ? `<b class="ar-must" title="${t('必填', 'Required')}">*</b>` : ''}${x.help ? helpHtml(o, label, x.help) : ''}</span>`;
  // Only a typed field is labelled by a <label>: a press on the name of a button would press the button.
  const tag = long || (!x.own && control.startsWith('<input')) ? 'label' : 'div';
  return `<${tag} class="mc-field${x.wide || long ? ' ar-whole' : ''}" data-of="${esc(x.name)}">${name}${control}${more}${x.note ? `<small class="mc-hint">${esc(o.w(x.note))}</small>` : ''}</${tag}>`;
}

/**
 * A form. `f.place` is where it stands: 'sheet' over the page, 'pop' at the value it changes, 'text' in the section of a long text.
 * `spare` fields stand behind 其他选项, `peek` is the text as it is now when somebody else changed it, `asked` a question in the form.
 */
export function formHtml(o, f, { title, fields, spare, go, note = '', peek = '', asked = '' }) {
  const { t } = o, drawn = (list) => list.map((x) => fieldHtml(o, f, x, title)).join('');
  const cancel = pressHtml('ar-cancel', t('取消', 'Cancel')), save = pressHtml('ar-save', esc(go), ' mc-primary', f.unsure ? ' disabled' : '');
  if (f.place === 'text') {
    const [x] = fields;
    return `<div class="mc-desc mc-desc-editing" data-form="${f.n}">${note}<textarea class="mc-desc-input" data-field="ar-f-${esc(x.name)}" rows="8" spellcheck="false"${attr('aria-label', o.w(x.label) + ' (Markdown)')}></textarea>` +
      `<div class="mc-desc-tools"><span class="mc-hint">Markdown</span><span class="mc-grow"></span><kbd aria-hidden="true">${sendKeyName(true)}</kbd>${cancel}${save}</div>${peek && `<div class="ar-below">${peek}</div>`}${asked}</div>`;
  }
  const more = spare.length ? `<button type="button" class="mc-btn mc-small mc-ghost ar-wide" data-mc="ar-wide" aria-expanded="${!!f.wide}">${o.icon(f.wide ? 'caret' : 'chev')}<span>${t('其他选项', 'Other options')}</span>` +
    `<span class="mc-n">${spare.length}</span></button>${f.wide ? `<div class="ar-spare">${drawn(spare)}</div>` : ''}` : '';
  if (f.place === 'pop') return `<div class="mc-menu mc-propform" role="dialog"${attr('aria-label', title)} data-form="${f.n}">${note}${drawn(fields)}${more}<div class="mc-row mc-actions">${cancel}${save}</div></div>`;
  return `<div class="mc-cover"><section class="mc-create" role="dialog" aria-modal="true" aria-labelledby="ar-form-title" data-form="${f.n}"><header class="mc-create-head"><b id="ar-form-title">${esc(title)}</b><span class="mc-grow"></span>` +
    `<button type="button" class="mc-ibtn mc-sm" data-mc="ar-cancel"${attr('aria-label', t('关闭', 'Close'))}>${o.icon('close')}</button></header><div class="ar-fields">${note}${drawn(fields)}${more}</div>${asked}` +
    `<footer class="mc-create-foot"><span class="mc-hint">${sendKeyName()} ${t(go, `to ${go.toLowerCase()}`)}</span><span class="mc-grow"></span>${cancel}${save}</footer></section></div>`;
}
