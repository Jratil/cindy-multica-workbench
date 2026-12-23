// The extension tab of the command page: the added extensions beside one of them in full, what a newer file changes, a file to
// approve before it is added, and the files found. Pure functions returning escaped markup; manage.js owns the state, the
// requests and the events.
import { extensionCommand, extensionNames, extensionHost, extensionRows } from './format.js';
import { mcxEsc, mcxIcon, mcxParts, mcxMarkup } from './section.js';

const esc = mcxEsc, icon = mcxIcon;
const attr = (name, value) => ` ${name}="${esc(value)}"`;
// A path or the place of a mistake: one line without characters that hide or reorder text.
const plainLine = (v, max = 240) => {
  const s = String(v ?? '').replace(/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]+/gu, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};
const btn = (key, label, cls = '', sym = '', more = '') =>
  `<button type="button" data-mc="${key}" class="mc-btn mc-small${cls ? ' ' + cls : ''}"${more}>${sym ? icon(sym) : ''}<span>${esc(label)}</span></button>`;
const iconButton = (key, label, sym, more = '') =>
  `<button type="button" data-mc="${key}" class="mc-ibtn mc-sm"${attr('aria-label', label)}${attr('title', label)}${more}>${icon(sym)}</button>`;
const helpMark = (label, text) =>
  `<button type="button" class="help-q" aria-describedby="mc-help-text"${attr('aria-label', label)}${attr('data-explain', text)}>?</button>`;

export const EXTENSION_ICON = icon('box');
// Where a file is found without choosing a folder.
const EXTENSION_FOLDER = '~/.multica/extensions';

/** What a failed operation of an extension says, by its code: part of the panel's table of errors. */
export const extensionErrors = {
  EXT_NEEDS: ['还缺内容，先填好再试。', 'Something is missing. Fill it in first.'],
  EXT_MISSING: ['没找到要用的程序，先装好再试。', 'The program it needs was not found. Install it first.'],
  EXT_UNSUPPORTED: ['要用的程序在这里不能运行，可能是脚本。', 'The program it needs cannot run here. It may be a script.'],
  EXT_FAILED: ['程序没有运行成功，请稍后再试。', 'The program did not succeed. Try again later.'],
  EXT_ANSWER: ['看不懂程序返回的内容，扩展可能要更新。', 'The answer is not what the extension expects. It may need an update.'],
  EXT_LARGE: ['返回的内容太多，显示不了。', 'The answer is too large to show.'],
  EXT_FILE: ['扩展文件变了或读不出来，请重新核对。', 'The extension file changed or cannot be read. Check it again.'],
  EXT_FULL: ['最多添加 12 个扩展，先移除不用的。', 'At most 12 extensions. Remove one you do not use first.'],
  EXT_NONE: ['这个文件夹里没有扩展文件（*.multica.json）。', 'This folder has no extension files (*.multica.json).'],
  RUN_UNCERTAIN: ['没等到结果，可能已经执行了。请先核对，不要重复运行。', 'No result came back, but it may have run. Check before running it again.'],
};

// Why a file cannot be used: every code readExtension returns, and those of a file that could not be read.
const PROBLEMS = {
  NOT_JSON: ['不是有效的 JSON', 'Not valid JSON'],
  TOO_LONG: ['文件超过 64 KB', 'Larger than 64 KB'],
  UNREADABLE: ['读不了这个文件', 'This file cannot be read'],
  VERSION: ['这个格式版本不支持', 'This format version is not supported'],
  UNKNOWN_FIELD: ['有不认识的字段', 'Unknown field'],
  MISSING: ['缺少必填内容', 'Something required is missing'],
  BAD_VALUE: ['写法不对', 'Not written correctly'],
  TOO_MANY: ['数量超过上限', 'Too many entries'],
  DUPLICATE: ['写重复了', 'Listed twice'],
  HOST: ['这个地址不能用，要写域名', 'This address is not allowed. Use a host name'],
  FOLDER: ['这个文件夹不能用', 'This folder is not allowed'],
  UNKNOWN_NAME: ['用了没有定义的名字', 'Uses a name that is not defined'],
};

/** Why a file is refused, in words, and the place in it: `{text, at}`. */
export function extensionProblem(problem, t) {
  const at = plainLine(problem?.at, 120);
  // The key of a file is only ever the same as another file's.
  if (problem?.code === 'DUPLICATE' && at === 'key') return { text: t('和另一个扩展重复', 'Same as another extension'), at };
  return { text: t(...(Object.hasOwn(PROBLEMS, problem?.code) ? PROBLEMS[problem.code] : ['这个文件不能用', 'This file cannot be used'])), at };
}

const problemHtml = (problem, t, lead = '') => {
  const { text, at } = extensionProblem(problem, t);
  return `<span class="mc-xp-gone">${esc(lead + text)}${at ? ` <code>${esc(at)}</code>` : ''}</span>`;
};

const ISSUE = { id: ['任务 ID', 'Issue ID'], key: ['任务编号', 'Issue key'], title: ['标题', 'Title'], url: ['任务链接', 'Issue link'], project: ['项目', 'Project'] };
const issueField = (name, t) => t(...ISSUE[name.replace(/^issue\./, '')]);

// A name of a command as a chip: blue for what comes from the issue, grey for a setting, amber for what is asked.
function chip({ name, label, kind }, t, several) {
  if (kind === 'ask') return `<span class="mc-xp-v mc-xp-ask"${attr('title', label)}>${esc(t('运行时填', 'asked') + (several ? t('', ': ') + label : ''))}</span>`;
  if (kind === 'setting') return `<span class="mc-xp-v mc-xp-own"${attr('title', t('设置', 'Setting'))}>${esc(label)}</span>`;
  return `<span class="mc-xp-v"${attr('title', t('来自任务', 'From the issue'))}>${esc(kind === 'issue' ? issueField(name, t) : label)}</span>`;
}

// A line may break between words, never inside `--flag`.
const wordsHtml = (text) => esc(text).replace(/\S*-\S*/g, '<span class="mc-xp-w">$&</span>');

function commandHtml(ext, item, t) {
  const pieces = extensionCommand(ext, item);
  const several = pieces.filter((p) => p.kind === 'ask').length > 1;
  return `<code>${pieces.map((p) => (p.text !== undefined ? wordsHtml(p.text) : chip(p, t, several))).join('')}</code>`;
}

const itemsHtml = (ext, items, t) =>
  `<div class="mc-xp-items">${items.map((item) => `<div class="mc-xp-it"><b>${esc(item.name)}</b>${commandHtml(ext, item, t)}</div>`).join('')}</div>`;
const section = (title, body, small = '', help = '') =>
  `<div class="mc-xp-sec"><h4>${esc(title)}${help}${small ? `<small>${esc(small)}</small>` : ''}</h4><div>${body}</div></div>`;
const sizeOf = (ext, t) => [ext.cards.length && t(`${ext.cards.length} 张卡片`, `${ext.cards.length} card${ext.cards.length > 1 ? 's' : ''}`),
  ext.buttons.length && t(`${ext.buttons.length} 个按钮`, `${ext.buttons.length} button${ext.buttons.length > 1 ? 's' : ''}`)].filter(Boolean).join(' · ');
const nameHtml = (text) => `<h3 class="mc-xp-name" tabindex="-1">${esc(text)}</h3>`;
const headHtml = (name, controls = '') => `<div class="mc-xp-head"><div>${name}</div>${controls ? `<div>${controls}</div>` : ''}</div>`;
const about = (ext) => (ext.about ? `<p class="mc-xp-about">${esc(ext.about)}</p>` : '');
const edition = (ext) => `<small>${esc([ext.version, ext.author].filter(Boolean).join(' · '))}</small>`;

// An address without encryption says so where it is listed.
const hostHtml = (name, open, t) =>
  `<span class="mc-xp-host"><code>${esc(name)}</code>${open ? `<span class="mc-xp-open">${esc(t('未加密', 'not encrypted'))}</span>` : ''}</span>`;

// The programs with what each may reach. `programs` tells what was found on this computer (null while nobody looked),
// `link(url)` gives the number of a web address the panel can open, -1 for any other.
function programsHtml(ext, programs, t, link) {
  const rows = ext.programs.map((p) => {
    const found = programs && Object.hasOwn(programs, p.command) ? programs[p.command] : null;
    const at = found?.location ? `<code>${esc(plainLine(found.location))}</code>` : '';
    let state = '';
    if (found?.state === 'ok') state = `<span class="mc-xp-ok">${icon('check')}${esc(t('已安装', 'Installed'))}</span>`;
    else if (found?.state === 'unsupported') state = `<span class="mc-xp-gone">${esc(t('这里不能运行，可能是脚本', 'Cannot run here, perhaps a script'))}</span>`;
    else if (found) {
      const page = p.help ? link(p.help) : -1;
      state = `<span class="mc-xp-gone">${esc(t('没找到', 'Not found'))}</span>` +
        (page >= 0 ? btn('external', t('安装说明', 'How to install'), 'mc-xp-do', 'out', ` data-i="${page}"`) : p.help ? `<code>${esc(p.help)}</code>` : '') +
        btn('extm-refresh', t('重新找', 'Look again'), 'mc-xp-do', 'refresh');
    }
    const hosts = p.hosts.map((h) => hostHtml(extensionHost(h), !h.secure, t)).join('');
    return `<div><b>${esc(p.command)}</b>${at}${state}</div>` +
      `<div><span class="mc-xp-dim">${esc(hosts ? t('只能连', 'Connects only to') : t('不能联网', 'No network'))}</span>${hosts}</div>` +
      (p.folder ? `<div><span class="mc-xp-dim">${esc(t('只能读写', 'Reads and writes only'))}</span><code>${esc(p.folder)}</code></div>` : '');
  });
  if ([...ext.cards, ...ext.buttons].some((item) => item.program === 'multica')) {
    rows.push(`<div><b>multica</b><span class="mc-xp-dim">${esc(t('当前连接的 CLI', 'The connected CLI'))}</span></div>`);
  }
  return rows.map((html) => `<div class="mc-xp-prog">${html}</div>`).join('');
}

const programHelp = (t) => helpMark(t('程序怎么运行', 'How programs run'),
  t('程序在系统沙箱里运行：只能连列出的地址，只能读写列出的文件夹，不能启动别的程序。按名字在 ~/.multica/bin、~/.local/bin、/opt/homebrew/bin 和 /usr/local/bin 里找。',
    'Programs run in the system sandbox. They reach only the listed addresses and folder and start no other program. They are looked up by name in ~/.multica/bin, ~/.local/bin, /opt/homebrew/bin and /usr/local/bin.'));
const extensionHelp = (t) => helpMark(t('什么是扩展', 'What an extension is'),
  t('扩展是一个 *.multica.json 文件，写着要运行的命令和要显示的内容，里面没有代码。启用前会列出它要做的每件事。',
    'An extension is a *.multica.json file that names commands to run and what to show. It holds no code. Everything it does is listed before you turn it on.'));

const isOn = (item, v) => (v.want?.has(item.key) ? v.want.get(item.key) : item.on === true);

/** The settings an extension cannot do without and does not have yet. */
export const extensionUnset = (item) => (item.ext?.settings || []).filter((s) => !s.optional && !item.settings?.[s.id]);

/** What waits for the owner at an extension, '' when nothing does. */
export function extensionWaits(item, t) {
  if (item.offer) return t('有新版本', 'New version');
  return item.on && extensionUnset(item).length ? t('有设置没填', 'A setting is empty') : '';
}

/** What stands beside a setting's field: that it is needed, saved, cannot be used, or was not saved (with a retry). */
export function extensionSettingState(state, at, t) {
  if (state === 'wrong') return `<span class="mc-xp-gone">${esc(t('只能是一行文字，不能以 - 开头', 'One line that does not start with a dash'))}</span>`;
  if (state === 'failed') return `<span class="mc-xp-gone">${esc(t('没保存', 'Not saved'))}</span>${btn('extm-save', t('重试', 'Retry'), 'mc-xp-do', '', attr('data-key', at))}`;
  if (state === 'saved') return `<span class="mc-xp-ok">${icon('check')}${esc(t('已保存', 'Saved'))}</span>`;
  return state === 'empty' ? `<span class="mc-xp-need">${esc(t('必填', 'Required'))}</span>` : '';
}

function settingsHtml(item, v, t) {
  if (!item.ext.settings.length) return '';
  return `<div class="mc-xp-sec mc-xp-sets">${item.ext.settings.map((s) => {
    const at = `${item.key}/${s.id}`, id = `mc-xp-set-${s.id}`;
    const value = v.drafts?.get(at) ?? item.settings?.[s.id] ?? '';
    const state = v.states?.get(at) || (!s.optional && !value ? 'empty' : '');
    return `<h4><label for="${id}">${esc(s.label)}</label>${s.optional ? `<small>${esc(t('可不填', 'Optional'))}</small>` : ''}</h4><div class="mc-xp-f">` +
      `<input type="text" id="${id}" class="mc-xp-in" data-field="extm-setting"${attr('data-key', at)}${attr('value', value)}${attr('placeholder', s.example)}` +
      ` maxlength="500" autocomplete="off" spellcheck="false" aria-describedby="${id}-state"${s.optional ? '' : ' aria-required="true"'}>` +
      `<span class="mc-xp-said" id="${id}-state"${attr('data-state-of', at)} role="status">${extensionSettingState(state, at, t)}</span></div>`;
  }).join('')}</div>`;
}

const CHANGES = { added: ['新增', 'New'], changed: ['改动', 'Changed'], removed: ['移除', 'Gone'] };
const REACH = { program: ['会运行的程序', 'Program it runs'], host: ['能连的地址', 'Address it reaches'], folder: ['能读写的文件夹', 'Folder it uses'] };
const PARTS = { value: ['从任务里找的内容', 'Found in the issue'], setting: ['设置', 'Setting'] };
const isReach = (what) => Object.hasOwn(REACH, what);

const isOlder = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('-')[0].split('.').map(Number));
  const i = [0, 1, 2].find((n) => (x[n] || 0) !== (y[n] || 0));
  return i !== undefined && (x[i] || 0) < (y[i] || 0);
};

/** The changes of a newer file with what it newly reaches first; the rest keeps its order. */
export function extensionReachFirst(changes) {
  const first = (c) => isReach(c.what) && c.change === 'added';
  return [...changes.filter(first), ...changes.filter((c) => !first(c))];
}

function updateHtml(item, t) {
  const { offer, ext } = item, { version } = offer;
  // A card may change only in what it shows; its command is then the one already approved.
  const command = ({ what, change, item: part }) => {
    const was = ext?.[what + 's']?.find((x) => x.key === part.key);
    const html = commandHtml(change === 'removed' ? ext : offer.ext, part, t);
    return change === 'changed' && was && commandHtml(ext, was, t) === html ? `<span>${esc(t('命令没变', 'Same command'))}</span>` : html;
  };
  const rows = extensionReachFirst(offer.changes).map((c) => {
    const reach = isReach(c.what);
    const name = reach ? t(...REACH[c.what]) : c.name;
    const what = c.what === 'host' ? hostHtml(c.name, /^http:/.test(c.name), t) :
      // The command names a program, so one that changed has another address for its instructions.
      reach ? `<span class="mc-xp-host"><code>${esc(c.name)}</code>${c.change === 'changed' ? `<span class="mc-xp-dim">${esc(t('安装说明换了地址', 'new address for its instructions'))}</span>` : ''}</span>` :
      c.item ? command(c) : `<span>${esc(Object.hasOwn(PARTS, c.what) ? t(...PARTS[c.what]) : '')}</span>`;
    return `<li class="mc-xp-${Object.hasOwn(CHANGES, c.change) ? c.change : 'changed'}"><em>${esc(t(...(CHANGES[c.change] || CHANGES.changed)))}</em><b>${esc(name)}</b>${what}</li>`;
  }).join('');
  const title = version === ext?.version ? t('文件有改动', 'The file changed') :
    ext && isOlder(version, ext.version) ? t(`文件换成了 ${version}`, `The file is now ${version}`) : t(`有新版本 ${version}`, `Version ${version} is available`);
  return `<section class="mc-xp-up"${attr('aria-label', title)}><div><b>${esc(title)}</b>${btn('extm-later', t('先用旧版', 'Keep this one'), 'mc-ghost')}` +
    `${btn('extm-update', t('更新', 'Update'), 'mc-primary')}</div>${rows ? `<ul class="mc-xp-diff">${rows}</ul>` :
      `<p>${esc(t('命令、地址和文件夹都没变', 'Commands, addresses and folders stay the same'))}</p>`}</section>`;
}

const removeHtml = (item, t) => `<div class="mc-confirm mc-xp-confirm" role="group"${attr('aria-label', t('移除扩展', 'Remove the extension'))}>` +
  `<span>${esc(t('移除它？设置和记住的内容会一起删掉，文件不动。', 'Remove it? Its settings and kept values go too. The file stays.'))}</span>` +
  `${btn('extm-remove-cancel', t('取消', 'Cancel'))}${btn('extm-remove', t('移除', 'Remove'), 'mc-danger-fill')}</div>`;

function detailHtml(item, v, t, o) {
  const { ext } = item;
  const on = isOn(item, v);
  const label = t('在当前连接启用', 'On for this connection');
  const controls = `${ext ? `<button type="button" role="switch" class="mc-xp-sw" data-mc="extm-switch"${attr('data-key', item.key)} aria-checked="${on}"${attr('aria-label', label)}${attr('title', label)}></button>` : ''}` +
    iconButton('extm-more', t('更多', 'More'), 'more', ' aria-haspopup="menu" aria-expanded="false"');
  // A mistake in the file leaves the approved copy in use; who edits the file reads here what is wrong with it.
  const broken = o.offers.find((x) => x.problem && x.source === item.source);
  const file = item.source ? section(t('文件', 'File'), `<code>${esc(plainLine(item.source))}</code>${broken ? problemHtml(broken.problem, t, t('改过，但读不了：', 'Changed, but cannot be used: ')) : ''}`) : '';
  const head = headHtml(nameHtml(ext ? ext.name : item.key) + (ext ? edition(ext) : ''), controls);
  const ask = v.confirm === item.key ? removeHtml(item, t) : '';
  const update = item.offer ? updateHtml(item, t) : '';
  if (!ext) {
    // Approved with another version of the plugin and refused by this one: kept, off, and still removable.
    return `${head}<p class="mc-xp-about">${problemHtml(item.problem, t, t('这个版本读不了它：', 'This version cannot read it: '))}</p>${ask}${update}${file}`;
  }
  const programs = programsHtml(ext, item.programs, t, o.link);
  return head + about(ext) + ask + update +
    (ext.cards.length ? section(t('卡片', 'Cards'), itemsHtml(ext, ext.cards, t), t('打开任务就查', 'Read when an issue opens')) : '') +
    (ext.buttons.length ? section(t('按钮', 'Buttons'), itemsHtml(ext, ext.buttons, t), t('每次先确认', 'Ask every time')) : '') +
    (programs ? section(t('程序', 'Programs'), programs, '', programHelp(t)) : '') + settingsHtml(item, v, t) + file;
}

function listHtml(items, v, t) {
  return `<nav class="mc-xp-list" data-mc-scroll="extm-list"${attr('aria-label', t('扩展', 'Extensions'))}>${items.map((item) => {
    const on = isOn(item, v), wait = extensionWaits(item, t);
    const small = [!on && t('已关闭', 'Off'), item.ext ? sizeOf(item.ext, t) : t('读不了', 'Cannot be read')].filter(Boolean).join(' · ');
    return `<button type="button" class="mc-xp-one${on ? '' : ' mc-xp-off'}" data-mc="extm-item"${attr('data-key', item.key)}${!v.adding && item.key === v.sel ? ' aria-current="true"' : ''}>` +
      `<span class="mc-xp-ic">${icon('box')}</span><span class="mc-xp-t"><b>${esc(item.ext?.name || item.key)}</b><small>${esc(small)}</small></span>` +
      `<i class="mc-xp-new" role="img"${attr('aria-label', wait)}${attr('title', wait)}${wait ? '' : ' hidden'}></i></button>`;
  }).join('')}</nav>`;
}

// ── A file before it is added ──

/** What the commands of a file hand over from the issue, in the order they first use it: `[{name, label, kind}]`. */
export function extensionHanded(ext) {
  const names = [...new Set([...ext.cards, ...ext.buttons].flatMap(extensionNames))];
  return names.map((name) => {
    const value = ext.values.find((x) => x.id === name);
    return value ? { name, label: value.label, kind: 'value' } : name.startsWith('issue.') ? { name, label: '', kind: 'issue' } : null;
  }).filter(Boolean);
}

const PLACES = /\{([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){0,7})(?:\|(date))?\}/g;
const NUMBERS = [10482, 318, 4823, 1207, 96, 2051, 733, 5610];

// Objects without a prototype: a path of the file may hold any name, `__proto__` too.
function put(o, path, value) {
  const names = path.split('.');
  const last = names.pop();
  for (const name of names) {
    if (!Object.hasOwn(o, name)) o[name] = Object.create(null);
    if (typeof o[name] !== 'object') return;
    o = o[name];
  }
  if (!Object.hasOwn(o, last)) o[last] = value;
}

/**
 * Made-up rows of a card: an answer filled with the file's own words (a state of each tone, a number of the form a value looks
 * for, the card's name) goes through the same reading as a real one, so the preview shows the card as the file will draw it.
 */
export function extensionSample(ext, card, t, now = Date.now()) {
  const { show } = card;
  const single = show.list === undefined;
  const states = Object.entries(card.tones).filter(([, tone], i, all) => all.findIndex((x) => x[1] === tone) === i).map(([word]) => word);
  const number = NUMBERS[ext.cards.indexOf(card)] || 42;
  const pattern = extensionNames(card).map((name) => ext.values.find((x) => x.id === name)?.find.find((f) => f.from === 'text')?.arg).find(Boolean);
  const words = {
    status: (i) => states[i % states.length] || t('状态', 'state'),
    key: (i, whole) => (whole && pattern ? pattern.replace(/#+/g, String(number - 9 * i)) : String(number - 9 * i)),
    title: (i) => t('示例', 'Sample ') + card.name + (single ? '' : ' ' + (i + 1)),
    note: () => t('示例', 'sample'),
    time: (i) => new Date(now - (i * 90 + 1) * 60000).toISOString(),
  };
  const rows = Array.from({ length: single ? 1 : Math.min(card.rows, 3) }, (_, i) => {
    const row = Object.create(null);
    for (const field of Object.keys(words)) {
      for (const [place, path, as] of (show[field] || '').matchAll(PLACES)) {
        put(row, path, as === 'date' ? new Date(now + 3 * 864e5).toISOString() : words[field](i, place === show[field]));
      }
    }
    return row;
  });
  const answer = show.list ? Object.create(null) : single ? rows[0] : rows;
  if (show.list) put(answer, show.list, rows);
  return extensionRows(card, answer, { lang: t('zh', 'en') })?.rows || [];
}

// The extension's part of an issue as the issue page draws it, on made-up answers. It is there to be looked at only.
function previewHtml(ext, t, now) {
  const whole = (x) => ({ ...x, missing: [] });
  const shown = { key: ext.key, name: ext.name, asks: [], kept: [], settings: [], cards: ext.cards.map(whole), buttons: ext.buttons.map(whole) };
  const entries = new Map(ext.cards.map((card) => {
    const rows = extensionSample(ext, card, t, now);
    // One row of a list is where more usually follow.
    return [`${ext.key}/${card.key}`, { rows, total: card.rows === 1 && card.show.list !== undefined ? 12 : rows.length }];
  }));
  const parts = mcxParts(shown, { entries, drafts: new Map(), wrong: new Map(), unsure: new Set() }, { t, lang: t('zh', 'en'), now });
  return `<div class="mc-xp-paper" inert>${mcxMarkup(parts)}</div>`;
}

function offerHtml(offer, t, o) {
  const { ext } = offer;
  const handed = extensionHanded(ext);
  const programs = programsHtml(ext, offer.programs, t, o.link);
  const settings = ext.settings.map((s) => `<span class="mc-xp-v mc-xp-own">${esc(s.label + (s.optional ? t('（可不填）', ' (optional)') : ''))}</span>`).join(' ');
  return `<div class="mc-xp-offer" data-mc-scroll="extm-file"><div class="mc-xp-main" data-mc-scroll="extm-offer">${headHtml(nameHtml(ext.name) + edition(ext))}${about(ext)}` +
    (programs ? section(t('会运行', 'Runs'), programs, '', programHelp(t)) : '') +
    (ext.cards.length ? section(t('自动查', 'On its own'), itemsHtml(ext, ext.cards, t), t('打开任务时', 'When an issue opens')) : '') +
    (ext.buttons.length ? section(t('点了才运行', 'On a click'), itemsHtml(ext, ext.buttons, t), t('每次先确认', 'Asks every time')) : '') +
    (handed.length ? section(t('交给它的', 'Handed over'), `<div class="mc-xp-chips">${handed.map((x) => chip(x, t)).join(' ')}</div>`, t('任务里的内容', 'From the issue')) : '') +
    (settings ? section(t('要填的设置', 'Settings'), `<div class="mc-xp-chips">${settings}</div>`, t('启用后填', 'Filled in afterwards')) : '') +
    `</div><aside class="mc-xp-side" data-mc-scroll="extm-side"${attr('aria-label', t('预览', 'Preview'))}><p>${esc(t('预览 · 示例内容', 'Preview · made-up rows'))}</p>${previewHtml(ext, t, o.now)}</aside></div>` +
    `<div class="mc-xp-foot"><code>${esc(plainLine(offer.source))}</code>${btn('extm-cancel', t('取消', 'Cancel'))}${btn('extm-approve', t('启用', 'Turn on'), 'mc-primary')}</div>`;
}

// ── The files found, and what the tab says before there is anything ──

const folderHtml = (t) => `<code>${EXTENSION_FOLDER}</code>${iconButton('extm-copy', t('复制位置', 'Copy the path'), 'copy', attr('data-copy', EXTENSION_FOLDER))}`;

function foundHtml(offers, t) {
  return `<div class="mc-xp-found">${offers.map((offer, i) => {
    const source = plainLine(offer.source), cut = source.lastIndexOf('/');
    if (offer.ext) {
      return `<button type="button" class="mc-xp-file" data-mc="extm-offer" data-i="${i}"><span class="mc-xp-ic">${icon('box')}</span>` +
        `<span class="mc-xp-t"><span><b>${esc(offer.ext.name)}</b> ${edition(offer.ext)}</span><code>${esc(source)}</code></span>${icon('right')}</button>`;
    }
    const folder = source.slice(0, Math.max(0, cut));
    return `<div class="mc-xp-file mc-xp-refused"><span class="mc-xp-ic">${icon('ban')}</span><span class="mc-xp-t"><span><b>${esc(source.slice(cut + 1))}</b>` +
      `${folder && folder !== EXTENSION_FOLDER ? ` <small>${esc(folder)}</small>` : ''}</span>${problemHtml(offer.problem, t)}</span></div>`;
  }).join('')}</div>`;
}

const addHtml = (offers, t) => `<div class="mc-xp-main" data-mc-scroll="extm-add">` +
  headHtml(nameHtml(t('添加扩展', 'Add an extension')) + extensionHelp(t),
    iconButton('extm-refresh', t('重新找', 'Look again'), 'refresh') + btn('extm-folder', t('选文件夹', 'Choose folder'), '', 'folder')) +
  `<p class="mc-xp-where">${t(`放进 ${folderHtml(t)} 的文件会列在这里`, `Files in ${folderHtml(t)} are listed here`)}</p>${offers.length ? foundHtml(offers, t) : ''}</div>`;

const emptyHtml = (title, body, more) => `<div class="mc-xp-empty"><span class="mc-xp-ic">${icon('box')}</span><b>${title}</b><p>${body}</p><div>${more}</div></div>`;

/**
 * The tab for `data` (the service's list, null before its first answer, `absent` where the system has no extensions) and the
 * view state of manage.js: `{sel, adding, offer, confirm, want, drafts, states, error}`. Returns `{count, bar, body}`: the
 * number on the tab, what stands right of the tabs, and everything below them. `link(url)` numbers a web address the panel
 * can open, `now` is the clock.
 */
export function extensionTabParts(data, v, t, { link = () => -1, now = Date.now() } = {}) {
  const o = { link, now, offers: data?.offers };
  if (!data) {
    return { count: '', bar: '', body: v.error ?
      emptyHtml(esc(t('没读出扩展', 'Extensions not loaded')), esc(v.error), btn('extm-refresh', t('重试', 'Retry'), 'mc-primary', 'refresh')) :
      `<div class="mc-xp-empty mc-xp-wait" role="status"><i class="co-wait-ring" aria-hidden="true"></i><p>${esc(t('正在读取扩展…', 'Loading extensions…'))}</p></div>` };
  }
  if (data.absent) {
    return { count: '', bar: '', body: emptyHtml(esc(t('扩展还不能在 Windows 上用', 'Extensions are not available on Windows yet')),
      esc(t('它的程序只在系统沙箱里运行，Windows 没有沙箱。', 'Their programs only run in a system sandbox, which Windows does not have.')), '') };
  }
  const { offers } = data;
  // The service lists an approved file that this version refuses with an empty one in its place and the reason.
  const items = data.items.map((x) => (x.problem ? { ...x, ext: null } : x));
  const count = items.length || '';
  const open = v.offer && offers.find((x) => x.source === v.offer && x.ext);
  if (open) return { count, bar: '', body: offerHtml(open, t, o) };
  if (!items.length) {
    return { count, bar: '', body: offers.length ? `<div class="mc-xp mc-xp-alone">${addHtml(offers, t)}</div>` :
      emptyHtml(esc(t('还没有扩展', 'No extensions yet')) + extensionHelp(t), t(`把 *.multica.json 放进 ${folderHtml(t)}`, `Put *.multica.json files in ${folderHtml(t)}`),
        btn('extm-folder', t('选文件夹', 'Choose folder'), 'mc-primary', 'folder') + btn('extm-refresh', t('重新找', 'Look again'), 'mc-ghost', 'refresh')) };
  }
  const item = items.find((x) => x.key === v.sel) || items[0];
  const found = offers.filter((x) => x.ext).length;
  const label = found ? attr('aria-label', t(`添加扩展，找到 ${found} 个`, `Add an extension, ${found} found`)) : '';
  const bar = v.adding ? '' : `<button type="button" data-mc="extm-add" class="mc-btn mc-small mc-xp-new-one"${label}>${icon('plus')}<span>${esc(t('添加扩展', 'Add extension'))}</span>` +
    `${found ? `<span class="cli-n">${found}</span>` : ''}</button>`;
  return { count, bar, body: `<div class="mc-xp">${listHtml(items, { ...v, sel: item.key }, t)}${v.adding ? addHtml(offers, t) :
    `<div class="mc-xp-main"${attr('data-mc-scroll', 'extm-main:' + item.key)}>${detailHtml(item, v, t, o)}</div>`}</div>` };
}
