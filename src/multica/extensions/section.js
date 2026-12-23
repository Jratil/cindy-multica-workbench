// An extension's part of the issue's side column: its name with the time of its answers, a row per card, what stands in the
// way, its buttons and their confirmation. Pure functions returning escaped markup: whatever a command or a file says is only
// ever text. ExtensionIssue (issueview.js) owns the state, the requests and the events.
//
// `section` is one entry of the service's `extensionIssue` reply: `asks` are the values nobody found that can be typed,
// `kept` those typed earlier for this issue, with their `value`. `view` is what the page knows about the issue, keyed by
// 'extension/card', 'extension/value' or 'extension/button':
//   entries  Map → { rows, total, at, error: { code, message, login, help, program, refused } | null, busy, want }, for cards that can be asked
//   drafts   Map → the text typed for a value and not kept yet; wrong: Map → why it was not kept
//   editing  the extension whose kept values are open to be corrected, or ''
//   run      null or { id, values: Map, plan, line, busy, error }: the button being confirmed
//   unsure   Set of the buttons whose last run may have happened and was not checked yet
// `tools` is { t, lang, now, off, wait }: `off` while nothing can be asked about the issue, `wait` while a value that
// is missing may still arrive with the discussion.
import { boardHref } from '../shared/markdown.js';

/** Text as markup, and the icons: for the tab of the extensions (page.js) as well. */
export const mcxEsc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const paths = {
  refresh: 'M13 8a5 5 0 1 1-1.5-3.6M13 3v3h-3', play: 'M5.5 3.8v8.4L12 8z', pen: 'M10.5 3.5l2 2L6 12H4v-2zM9 5l2 2',
  copy: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7', out: 'M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11 9v3.5H3.5V5H7', close: 'm4 4 8 8M12 4l-8 8',
  box: 'M8 2 13.5 5v6L8 14l-5.5-3V5zM2.5 5 8 8l5.5-3M8 8v6', plus: 'M8 3v10M3 8h10', check: 'm3 8.5 3.2 3L13 4.8', right: 'm6 4 4 4-4 4',
  folder: 'M2.5 4.5A1.5 1.5 0 0 1 4 3h2.5L8 4.5h4A1.5 1.5 0 0 1 13.5 6v5.5A1.5 1.5 0 0 1 12 13H4a1.5 1.5 0 0 1-1.5-1.5z', ban: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11M4.2 4.2l7.6 7.6',
  more: 'M3 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0M7 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
};
export const mcxIcon = (name) => `<svg class="mc-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const esc = mcxEsc, icon = mcxIcon;
const button = (key, id, label, symbol = '', attrs = '', cls = '') =>
  `<button type="button" class="mc-btn mc-small${cls}" data-mc="${key}" data-key="${esc(id)}"${attrs}>${symbol ? icon(symbol) : ''}<span>${esc(label)}</span></button>`;
const quiet = (key, id, label, attrs = '') => `<button type="button" class="mc-x-more" data-mc="${key}" data-key="${esc(id)}"${attrs}>${esc(label)}</button>`;
const skeleton = '<div class="mc-x-sk" aria-hidden="true"></div>';
// What a dot means when the row has no word for its state.
const tones = { run: ['进行中', 'In progress'], wait: ['等待中', 'Waiting'], done: ['已完成', 'Done'], bad: ['失败', 'Failed'], off: ['已停用', 'Off'] };
const faults = {
  EXT_ANSWER: ['返回的内容认不出来', 'Unrecognized answer'], EXT_LARGE: ['返回的内容太多', 'Too much data'], EXT_FILE: ['扩展文件读不了', 'The extension file cannot be read'],
  BUSY: ['正忙，请稍后重试', 'Busy, try again shortly'], CLI_UNSUPPORTED: ['这个 CLI 没有这条命令', 'This CLI lacks the command'],
  STALE: ['任务已过期，请刷新', 'The issue expired, reload it'], STOPPED: ['已停止', 'Stopped'],
};
const MINUTE = 60000, HOUR = 60 * MINUTE;

/** The address a row opens: what the board's links allow, and the same without encryption, which some teams' tools use. */
export function mcxHref(value) {
  const url = boardHref(value);
  if (url || typeof value !== 'string' || !/^http:\/\/[^/?#]/i.test(value)) return url;
  return boardHref(value.replace(/^http/i, 'https')) ? new URL(value).href : '';
}

/** How long ago, short enough for the end of a row; the day itself after a week or for a time to come. */
export function mcxAgo(at, { t, lang = 'zh', now = Date.now() }) {
  const ms = typeof at === 'number' ? at : Date.parse(at || '');
  if (!(ms > 0)) return '';
  const past = now - ms, then = new Date(ms), today = new Date(now);
  if (Math.abs(past) < MINUTE) return t('刚刚', 'just now');
  if (past > 0 && past < HOUR) return t(`${Math.floor(past / MINUTE)} 分钟前`, `${Math.floor(past / MINUTE)} min ago`);
  const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - new Date(then.getFullYear(), then.getMonth(), then.getDate())) / (24 * HOUR));
  if (past > 0 && days === 0) return t(`${Math.floor(past / HOUR)} 小时前`, `${Math.floor(past / HOUR)} h ago`);
  if (days === 1) return t('昨天', 'yesterday');
  if (days > 1 && days < 7) return t(`${days} 天前`, `${days} days ago`);
  return then.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en', { month: 'short', day: 'numeric', ...(then.getFullYear() !== today.getFullYear() && { year: 'numeric' }) });
}

function when(at, tools) {
  const text = mcxAgo(at, tools);
  if (!text) return '';
  const ms = typeof at === 'number' ? at : Date.parse(at);
  return `<time data-at="${ms}" title="${esc(new Date(ms).toLocaleString(tools.lang === 'en' ? 'en' : 'zh-CN', { dateStyle: 'medium', timeStyle: 'short' }))}">${esc(text)}</time>`;
}

/** What a card or button still lacks: `values` that can be typed, empty `settings`, or something nobody can fill in here: such a `lost` one is not shown. */
export function mcxNeeds(section, item) {
  const values = section.asks.filter(a => item.missing.includes(a.name)), settings = section.settings.filter(s => item.missing.includes(s.id));
  return { values, settings, lost: values.length + settings.length < item.missing.length };
}

/**
 * Whose failure it is. `whole`: the program's or the file's own, so it is said once and not on every card. `id` is the
 * same for cards that failed the same way; `who` is the program's name as far as it is known.
 */
export function mcxProblem(card, error) {
  const login = error.login || '', who = error.program || card.program || login.split(' ')[0];
  const file = error.code === 'EXT_FILE', whole = !!login || file || ['EXT_MISSING', 'EXT_UNSUPPORTED'].includes(error.code);
  return { whole, who, id: file ? error.code : [error.code, who, whole ? login || error.help || '' : error.message || ''].join('\n') };
}

/** A failure in words: the program's own ones when it ran and said something; `other` for a code without words here. */
export function mcxSaid(error, who, t, other = t('没查成', 'Could not load')) {
  const name = who || t('程序', 'The program');
  if (error.code === 'EXT_FAILED') {
    // Many programs start their messages with their own name.
    const said = error.message || '', lead = (who + ':').toLowerCase();
    const own = who && said.toLowerCase().startsWith(lead) ? said.slice(lead.length).trim() : said;
    return !own ? t(`${name} 出错了`, `${name} failed`) : who ? t(`${who} 说：${own}`, `${who}: ${own}`) : own;
  }
  if (error.code === 'EXT_MISSING') return who ? t(`没找到 ${who}`, `${who} not found`) : t('没找到要用的程序', 'The program was not found');
  if (error.code === 'EXT_UNSUPPORTED') return t(`${name} 在这里不能运行，可能是脚本`, `${name} cannot run here. It may be a script.`);
  if (error.code === 'TIMEOUT') return t(`${name} 没有回应`, `${name} did not answer`);
  return Object.hasOwn(faults, error.code) ? t(...faults[error.code]) : other;
}

function rowHtml(row, id, i, tools) {
  const { t } = tools;
  // It becomes a class: only one of ours.
  const tone = Object.hasOwn(tones, row.tone) ? row.tone : '';
  const dot = tone || row.status ? `<i class="mc-x-dot${tone ? ' mc-x-' + tone : ''}"${row.status ? ' aria-hidden="true"' : ` role="img" aria-label="${esc(t(...tones[tone]))}"`}></i>` : '';
  const text = row.title || (row.status || row.key ? '' : row.note);
  const url = mcxHref(row.link);
  const tip = [[row.status, row.key, text].filter(Boolean).join(' '), url && new URL(url).host].filter(Boolean).join(' · ');
  const inner = dot + (row.status ? `<b>${esc(row.status)}</b>` : '') + (!row.key ? '' : row.status ? `<span class="mc-x-id">${esc(row.key)}</span>` : `<b>${esc(row.key)}</b>`) +
    (text ? `<span class="mc-x-t">${esc(text)}</span>` : '') + when(row.time, tools);
  return url ? `<button type="button" class="mc-x-row" data-mc="ext-link" data-key="${esc(id)}" data-i="${i}" title="${esc(tip)}">${inner}</button>` :
    `<div class="mc-x-row" title="${esc(tip)}">${inner}</div>`;
}

// Rows that say anything, with their place in the answer.
const filled = (entry) => (entry?.rows || []).map((row, i) => ({ row, i })).filter(({ row }) => row.tone || row.status || row.key || row.title || row.note);
const noted = (row) => row.note && (row.title || row.status || row.key) ? `<p class="mc-x-sub${row.tone || row.status ? ' mc-x-dotted' : ''}">${esc(row.note)}</p>` : '';

function rowsHtml(card, entry, id, tools) {
  const { t } = tools;
  const rows = filled(entry), shown = rows.slice(0, card.rows || 3);
  if (!shown.length) return `<span class="mc-x-off">${t('暂无', 'None')}</span>`;
  const total = Math.max(entry.total || 0, rows.length);
  return shown.map(({ row, i }) => rowHtml(row, id, i, tools)).join('') + (total === 1 ? noted(shown[0].row) : '') +
    (total > shown.length ? quiet('ext-all', id, t(`查看全部 ${total} 条`, `Show all ${total}`)) : '');
}

// One value to type, with what was typed for it on other issues to pick from.
function valueInput(section, value, view, tools, forget = false) {
  const { t, off } = tools;
  const id = section.key + '/' + value.name, wrong = view.wrong.get(id);
  const { recent } = value, list = `mc-x-recent-${section.key}-${value.name}`;
  return `<div class="mc-x-fill"><input type="text" class="mc-x-in" data-field="ext-value" data-key="${esc(id)}" value="${esc(view.drafts.get(id) ?? value.value ?? '')}" maxlength="500" ` +
    `placeholder="${esc(value.hint)}" aria-label="${esc(value.label)}" autocomplete="off" spellcheck="false"${recent.length ? ` list="${esc(list)}"` : ''}${wrong ? ' aria-invalid="true"' : ''}>` +
    (recent.length ? `<datalist id="${esc(list)}">${recent.map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>` : '') +
    button('ext-keep', id, t('记住', 'Save'), '', off ? ' disabled' : '') + '</div>' +
    (wrong ? `<p class="mc-field-error" role="alert">${esc(wrong)}</p>` : '') + (forget ? quiet('ext-forget', id, t('清除', 'Clear'), off ? ' disabled' : '') : '');
}

// Addresses the program asked for and the file does not name: often the reason, which the program cannot know.
const blocked = ({ refused = [] }, t) => refused.length ? `<p class="mc-x-hosts" title="${t('扩展文件里没有这些地址，程序连不上', 'The extension file does not list these, so the program cannot reach them')}">` +
  `${t('没放行：', 'Not allowed: ')}${refused.map(host => `<code>${esc(host)}</code>`).join(t('、', ', '))}</p>` : '';
// A failure: its words, the addresses that were refused and another try.
const failedHtml = (id, error, who, { t, off }) => `<p class="mc-x-err">${esc(mcxSaid(error, who, t))}</p>` + blocked(error, t) +
  (error.code === 'STALE' ? quiet('reload-issue', '', t('刷新任务', 'Reload')) : quiet('ext-retry', id, t('重试', 'Retry'), off ? ' disabled' : ''));
const labelled = (label, html, busy = false) => `<span class="mc-x-k">${esc(label)}</span><div class="mc-x-v"${busy ? ' aria-busy="true"' : ''}>${html}</div>`;
const listed = (values, t) => values.map(v => v.label).join(t('、', ', '));

// What the whole program or file needs from the person, with the way to it.
function noteHtml(section, id, error, who, tools) {
  const { t, off } = tools;
  const said = mcxSaid(error, who, t), at = error.login ? said.indexOf(error.login) : -1;
  const command = `<code>${esc(error.login)}</code>`;
  const text = !error.login ? esc(said) : at < 0 ? `${esc(said)} ${command}` : esc(said.slice(0, at)) + command + esc(said.slice(at + error.login.length));
  const again = (label) => button('ext-retry', id, label, '', off ? ' disabled' : '');
  const acts = error.login ? button('ext-copy', id, t('复制命令', 'Copy command'), 'copy') + again(t('重试', 'Retry')) :
    error.code === 'EXT_FILE' ? button('ext-settings', section.key, t('打开扩展', 'Open extension')) :
      (mcxHref(error.help) ? button('ext-help', id, t('安装说明', 'How to install'), 'out') : '') + again(t('重新找', 'Look again'));
  return `<p>${text}</p>${blocked(error, t)}<div class="mc-x-acts">${acts}</div>`;
}

function askField(ask, value, t) {
  const field = ask.options?.length ?
    `<select class="mc-x-in" data-field="ext-ask" data-key="${esc(ask.id)}"><option value="">${ask.optional ? t('不填', 'None') : t('请选择', 'Choose')}</option>` +
      ask.options.map(o => `<option value="${esc(o)}"${o === value ? ' selected' : ''}>${esc(o)}</option>`).join('') + '</select>' :
    `<input type="text" class="mc-x-in" data-field="ext-ask" data-key="${esc(ask.id)}" value="${esc(value)}" maxlength="500" placeholder="${esc(ask.example)}" autocomplete="off" spellcheck="false">`;
  return `<label class="mc-x-field"><span>${esc(ask.label)}${ask.optional ? t('（可不填）', ' (optional)') : ''}</span>${field}</label>`;
}

// The exact line and the question. Nothing can be run while the line for the typed values is not here. Each word of it
// stays in one piece where it fits: `--` at the end of a line would read as something else.
function sureHtml(run, tools) {
  const { t, off } = tools;
  const line = run.line.split(' ').map(word => `<span>${esc(word)}</span>`).join(' ');
  return (run.line ? `<code class="mc-x-line${run.busy ? ' mc-x-old' : ''}" id="mc-x-line">${line}</code>` : run.busy ? skeleton : '') +
    (run.error ? `<p class="mc-x-err" role="alert">${esc(run.error)}</p>` : '') + (run.line ? `<p class="mc-x-q">${t('确认运行？', 'Run this?')}</p>` : '') +
    `<div class="mc-x-acts">${button('ext-cancel', run.id, t('取消', 'Cancel'))}` +
    `${button('ext-go', run.id, t('运行', 'Run'), 'play', (run.line ? ' aria-describedby="mc-x-line"' : '') + (run.plan && !run.busy && !off ? '' : ' disabled'), ' mc-primary')}</div>`;
}

/**
 * One extension's part as pieces in order: strings hold the structure, `{id, cls, html, label}` are the parts that can
 * be painted on their own. Empty when the extension has nothing to show on this issue.
 */
export function mcxParts(section, view, tools) {
  const { t, off, wait } = tools;
  const full = (key) => section.key + '/' + key;
  const known = (items) => items.map(item => ({ item, id: full(item.key), needs: mcxNeeds(section, item) })).filter(x => !x.needs.lost);
  const allCards = known(section.cards), allButtons = known(section.buttons);
  const cards = allCards.filter(x => !x.needs.settings.length), entries = cards.map(x => view.entries.get(x.id));
  const settings = section.settings.filter(s => [...allCards, ...allButtons].some(x => x.needs.settings.includes(s)));
  // A failure that every card which could be asked shares is the program's, whatever it is.
  const problems = cards.map(({ item }, i) => entries[i]?.error ? mcxProblem(item, entries[i].error) : null);
  const tried = problems.filter((_, i) => !cards[i].needs.values.length), alike = tried.length > 1 && tried.every(p => p && p.id === tried[0]?.id);
  // What a program is stuck on stops its buttons as well. Without its name that is known only when no card got through.
  const stuck = new Set(cards.filter((_, i) => problems[i]?.whole).map(x => x.item.program)), none = tried.length > 0 && tried.every(p => p?.whole);
  const buttons = allButtons.filter(x => !x.needs.settings.length && !(x.item.program ? stuck.has(x.item.program) : none));
  if (!cards.length && !buttons.length && !settings.length) return [];

  const parts = [`<section class="mc-x" aria-label="${esc(section.name)}">`];
  const put = (id, cls, html, label = '') => parts.push({ id: full(id), cls, html, label });
  const times = entries.filter(e => e?.rows && e.at > 0).map(e => e.at);
  const again = entries.some(e => e?.rows && (e.busy || e.want));
  const { kept } = section, editing = view.editing === section.key && kept.length > 0, names = kept.map(v => v.label + ' ' + v.value).join(t('、', ', '));
  put('top', 'mc-x-top', `<h4>${esc(section.name)}</h4>` + (kept.length ? `<button type="button" class="mc-x-ib" data-mc="ext-edit" data-key="${esc(section.key)}" aria-expanded="${editing}" ` +
      `aria-label="${esc(t('修改 ', 'Change ') + names)}" title="${esc(names)}">${icon('pen')}</button>` : '') + '<span class="mc-grow"></span>' +
    // The oldest answer on show: nothing here is older than what the heading says.
    (times.length ? when(Math.min(...times), tools) : '') +
    (cards.length ? `<button type="button" class="mc-x-ib${again ? ' mc-x-turn' : ''}" data-mc="ext-refresh" data-key="${esc(section.key)}" aria-label="${esc(t('刷新 ', 'Refresh ') + section.name)}" ` +
      `title="${t('刷新', 'Refresh')}"${off ? ' disabled' : ''}>${icon('refresh')}</button>` : ''));
  if (editing) for (const value of kept) put('edit:' + value.name, 'mc-x-card', labelled(value.label, valueInput(section, value, view, tools, true)), value.label);

  const said = new Set(), asked = new Set();
  cards.forEach(({ item: card, id, needs }, i) => {
    const entry = entries[i], problem = problems[i], shared = problem && (problem.whole || alike);
    if (needs.values.length) {
      const fresh = needs.values.filter(v => !asked.has(v.name)), rest = needs.values.filter(v => asked.has(v.name));
      for (const v of fresh) asked.add(v.name);
      return put('card:' + card.key, 'mc-x-card', labelled(card.name, wait ? skeleton : fresh.map(v => valueInput(section, v, view, tools)).join('') +
        (rest.length ? `<span class="mc-x-off">${esc(t('等', 'Waiting for ') + listed(rest, t))}</span>` : ''), wait), card.name);
    }
    if (shared && !said.has(problem.id)) {
      said.add(problem.id);
      put('note:' + card.key, 'mc-x-note', problem.whole ? noteHtml(section, id, entry.error, problem.who, tools) : failedHtml(id, entry.error, problem.who, tools));
    }
    if (shared && !entry.rows) return;
    const busy = !entry || entry.busy || !!entry.want;
    const failed = problem && !shared ? failedHtml(id, entry.error, problem.who, tools) : '';
    put('card:' + card.key, 'mc-x-card', labelled(card.name, entry?.rows ? rowsHtml(card, entry, id, tools) + failed : failed || skeleton, busy), card.name);
  });
  // A value only buttons use has no card to ask for it.
  if (!wait) for (const value of new Set(buttons.flatMap(x => x.needs.values))) {
    if (!asked.has(value.name)) put('ask:' + value.name, 'mc-x-card', labelled(value.label, valueInput(section, value, view, tools)), value.label);
  }
  settings.forEach((s, i) => put('set:' + s.id, 'mc-x-card', labelled(s.label, `<div class="mc-x-unset"><span class="mc-x-off">${t('未设置', 'Not set')}</span>` +
    `${i ? '' : button('ext-settings', section.key, t('去填写', 'Fill in'))}</div>`), s.label));

  if (buttons.length) {
    put('acts', 'mc-x-acts', buttons.map(({ item, id, needs }) => {
      const why = needs.values.length ? t('等', 'Waiting for ') + listed(needs.values, t) : view.unsure.has(id) ? t('请先核对上次的结果', 'Check the last result first') : '';
      return button('ext-plan', id, item.name, 'play', ` aria-expanded="${view.run?.id === id}"${why ? ` title="${esc(why)}"` : ''}${off || why ? ' disabled' : ''}`);
    }).join(''));
    for (const { item, id } of buttons) if (view.unsure.has(id)) {
      put('unsure:' + item.key, 'mc-x-note', `<p>${esc(t(`「${item.name}」可能已经运行，请先核对。`, `“${item.name}” may have run. Check first.`))}</p>` +
        `<div class="mc-x-acts">${button('ext-checked', id, t('已核对', 'Checked'))}</div>`);
    }
    const open = buttons.find(x => x.id === view.run?.id);
    if (open) {
      parts.push(`<div class="mc-x-ask" role="group" aria-label="${esc(open.item.name)}">`);
      if (open.item.ask.length) put('fields', 'mc-x-fields', open.item.ask.map(ask => askField(ask, view.run.values.get(ask.id) || '', t)).join(''));
      put('sure', 'mc-x-sure', sureHtml(view.run, tools));
      parts.push('</div>');
    }
  }
  parts.push('</section>');
  return parts;
}

const shell = (p, html) => `<div class="${p.cls}" data-x="${esc(p.id)}"${p.label ? ` role="group" aria-label="${esc(p.label)}"` : ''}>${html}</div>`;

/** The pieces as markup. */
export function mcxMarkup(parts) {
  return parts.map(p => typeof p === 'string' ? p : shell(p, p.html)).join('');
}

/** The same without what is inside the parts: while two frames are equal, only single parts have to be painted. */
export function mcxFrame(parts) {
  return parts.map(p => typeof p === 'string' ? p : shell(p, '')).join('');
}

/** The drawer with every row of one card, in the order the command gave them. */
export function mcxDrawer(section, card, entry, tools) {
  const { t, off } = tools;
  const id = section.key + '/' + card.key, rows = filled(entry), total = Math.max(entry?.total || 0, rows.length);
  const list = rows.map(({ row, i }) => `<li>${rowHtml(row, 'all:' + id, i, tools)}${noted(row)}</li>`).join('');
  const error = entry?.error ? `<p class="mc-x-err">${esc(mcxSaid(entry.error, mcxProblem(card, entry.error).who, t))}</p>` : '';
  const at = entry?.rows && entry.at > 0 ? new Date(entry.at) : null;
  return `<header class="mc-drawer-head"><h4 id="mc-drawer-title" class="mc-drawer-title" tabindex="-1"><bdi>${esc(card.name)}</bdi>${total ? `<span class="mc-n">${total}</span>` : ''}</h4><span class="mc-grow"></span>` +
    `<button type="button" class="mc-btn mc-small mc-ghost" data-mc="ext-retry" data-key="${esc(id)}" data-mode="drawer"${off ? ' disabled' : ''}>${icon('refresh')}<span>${t('刷新', 'Refresh')}</span></button>` +
    `<button type="button" class="mc-ibtn mc-sm" data-mc="runs-close" aria-label="${t('关闭', 'Close')}">${icon('close')}</button></header>` +
    `<div class="mc-scroll mc-drawer-body" data-mc-scroll="drawer"${entry?.busy || entry?.want ? ' aria-busy="true"' : ''}>${error}${list ? `<ul class="mc-x-all">${list}</ul>` : entry?.rows ? `<p class="mc-hint mc-drawer-empty">${t('暂无', 'None')}</p>` : ''}` +
    `${total > rows.length && rows.length ? `<p class="mc-hint">${t(`只显示前 ${rows.length} 条。`, `Only the first ${rows.length} are shown.`)}</p>` : ''}</div>` +
    (at ? `<p class="mc-drawer-foot">${t('读取于 ', 'Read at ')}${[at.getHours(), at.getMinutes()].map(n => String(n).padStart(2, '0')).join(':')}</p>` : '');
}
