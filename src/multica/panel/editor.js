// Fields change in place: each value is a button that opens a small menu. This module draws the marks
// (status, priority, people, labels) and the menus; the panel owns their state, keys and requests.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const kinds = {
  backlog: 'backlog', todo: 'todo', open: 'todo', in_progress: 'ip', in_review: 'review', blocked: 'blocked',
  done: 'done', completed: 'done', closed: 'done', cancelled: 'cancel', canceled: 'cancel',
};
const svg = (body, size = 14, cls = '') => `<svg class="mc-glyph${cls}" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`;

export const MC_STATUS_ORDER = Object.freeze(['backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done', 'cancelled']);
export const MC_PRIORITY_ORDER = Object.freeze(['urgent', 'high', 'medium', 'low', 'none']);

/** A board status as one of the drawn kinds; unknown statuses get a plain ring. */
export function mcStatusKind(status) {
  const key = String(status ?? '').toLowerCase();
  return Object.hasOwn(kinds, key) ? kinds[key] : 'other';
}

export function mcStatusIcon(status, size = 14) {
  const kind = mcStatusKind(status);
  const ring = (extra = '') => `<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5"${extra}/>`;
  const body = {
    backlog: ring(' stroke-dasharray="2 2"'),
    todo: ring(), other: ring(),
    ip: ring() + '<path d="M8 4.2a3.8 3.8 0 0 1 0 7.6z" fill="currentColor"/>',
    review: ring() + '<circle cx="8" cy="8" r="3" fill="currentColor"/>',
    blocked: ring() + '<path d="M4.3 11.7 11.7 4.3" stroke="currentColor" stroke-width="1.5"/>',
    done: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="m5 8 2 2 4-4.2" fill="none" class="mc-cut" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    cancel: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="m5.5 5.5 5 5m0-5-5 5" class="mc-cut" stroke-width="1.5" stroke-linecap="round"/>',
  }[kind];
  return svg(body, size, ' mc-st mc-st-' + kind);
}

export function mcPriorityIcon(priority, size = 14) {
  const key = String(priority ?? '').toLowerCase();
  if (key === 'urgent' || key === 'critical') {
    return svg('<rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="currentColor"/><path d="M8 4.5V9" class="mc-cut" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="11.4" r="1.1" class="mc-cutf"/>', size, ' mc-pri mc-pri-urgent');
  }
  const n = { high: 3, medium: 2, low: 1 }[key] || 0;
  const bars = [[2.5, 9.5, 3.5], [6.5, 6.5, 6.5], [10.5, 3, 10]].map(([x, y, h], i) =>
    `<rect x="${x}" y="${y}" width="3" height="${h}" rx="1" fill="currentColor"${i < n ? '' : ' fill-opacity=".22"'}/>`).join('');
  return svg(bars, size, ' mc-pri');
}

const bot = '<rect x="3" y="5" width="10" height="8" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 2.5V5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="6.2" cy="9" r="1" fill="currentColor"/><circle cx="9.8" cy="9" r="1" fill="currentColor"/>';
export const MC_BOT = svg(bot, 12);

/** A round initial for people, a rounded square for agents and a ring for squads; the colour follows the name. */
export function mcAvatar(name, kind = 'member', size = '') {
  const text = String(name ?? '').trim();
  if (kind === 'agent') return `<span class="mc-av mc-av-bot${size}" aria-hidden="true">${MC_BOT}</span>`;
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return `<span class="mc-av mc-av-c${hash % 6 + 1}${kind === 'squad' ? ' mc-av-squad' : ''}${size}" aria-hidden="true">${esc(Array.from(text)[0] || '·')}</span>`;
}

export function mcLabel(label) {
  const color = typeof label?.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(label.color) ? label.color : 'currentColor';
  return `<span class="mc-label"><svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="3.5" fill="${color}"/></svg>${esc(label?.name)}</span>`;
}

/**
 * A picking menu: an optional filter, options grouped under small headers, the current one ticked and
 * number keys shown for short lists. Option values stay in the panel; the markup carries positions only.
 */
export function mcMenu({ label, filter, placeholder = '', items, index = 0, numbers = false, multi = false, empty = '' }) {
  let group = '';
  const rows = items.map((item, n) => {
    const head = item.group && item.group !== group ? `<div class="mc-menu-group">${esc(item.group)}</div>` : '';
    group = item.group || group;
    const mark = multi ? `<span class="mc-check" aria-hidden="true">${item.current ? '✓' : ''}</span>` :
      item.current ? '<span class="mc-k" aria-hidden="true">✓</span>' : numbers && n < 9 ? `<span class="mc-k" aria-hidden="true">${n + 1}</span>` : '';
    const state = multi ? ` aria-checked="${!!item.current}"` : '';
    return `${item.sep ? '<div class="mc-menu-sep"></div>' : ''}${head}<button type="button" role="${multi ? 'menuitemcheckbox' : 'option'}" tabindex="-1" class="mc-opt${item.danger ? ' mc-danger' : ''}" ` +
      `data-mc="menu-pick" data-i="${item.i}" aria-selected="${n === index}"${state}>${item.html}${item.meta ? `<span class="mc-opt-meta">${esc(item.meta)}</span>` : ''}${multi ? '' : mark}${multi ? mark : ''}</button>`;
  }).join('');
  const search = filter === undefined ? '' : `<div class="mc-menu-filter"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>` +
    `<input type="text" data-field="menu-filter" value="${esc(filter)}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder || label)}" autocomplete="off" spellcheck="false"></div>`;
  return `<div class="mc-menu" role="${multi ? 'menu' : 'listbox'}" aria-label="${esc(label)}">${search}<div class="mc-menu-list">${rows || `<p class="mc-menu-empty">${esc(empty)}</p>`}</div></div>`;
}

/** A menu of commands, each with its own action key. `foot` is markup below them. */
export function mcActions(label, items, foot = '') {
  return `<div class="mc-menu mc-menu-actions" role="menu" aria-label="${esc(label)}">` + items.map(item => item.sep ? '<div class="mc-menu-sep"></div>' :
    `<button type="button" role="menuitem" class="mc-opt${item.danger ? ' mc-danger' : ''}" data-mc="${item.mc}"${item.attrs || ''}>${item.icon || ''}<span>${esc(item.label)}</span></button>`).join('') + foot + '</div>';
}
