// The command page: what the local Multica CLI offers, read from its own help, what an update of it
// changed, which features of the panel it can serve, and one command with a form that runs it. The commands
// stand in a list and the chosen one beside it, in the columns of the other pages (.mc-split). Pure
// functions returning escaped markup; the panel owns the requests, the view state and every event through
// the data-mc / data-field hooks.
import { formatAgo } from '../../shared/util.js';
import { PLACE_LOOKS } from '../shared/places.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const attr = (name, value) => ` ${name}="${esc(value)}"`;
const PATHS = {
  term: 'm3.5 5 3 3-3 3M8.5 11.5h4', refresh: 'M14 7a6 6 0 1 0-.7 4M14 3v4h-4', copy: 'M6 6h8v8H6zM10 3V2H2v8h1',
  right: 'm6 4 4 4-4 4', down: 'm4 6 4 4 4-4', back: 'M10 3 5 8l5 5',
  tick: 'm3.5 8.5 3 3 6-7', cross: 'm4.5 4.5 7 7m0-7-7 7', play: 'M5 3.5v9l7.5-4.5z',
  pen: 'M10.5 2.5l3 3L6 13H3v-3z', ban: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11M4.2 4.2l7.6 7.6',
};
const icon = (name) => `<svg class="mc-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
const btn = (key, label, cls, sym, more = '') =>
  `<button type="button" data-mc="${key}" class="mc-btn ${cls}"${more}>${sym ? icon(sym) : ''}<span>${esc(label)}</span></button>`;
const ring = '<i class="co-wait-ring" aria-hidden="true"></i>';
const GROUPS = { core: ['核心', 'Core'], runtime: ['运行时', 'Runtime'], other: ['其他', 'Other'] };
const KINDS = { read: ['只读', 'Read-only'], change: ['会修改数据', 'Changes data'], blocked: ['不能在这里运行', 'Not runnable here'] };
// What a command's place in the scan is called: a page of the window, or the squads, which are on the page of the agents.
const placeName = (key) => (key === 'squads' ? ['智能体 › 小队', 'Agents › Squads'] : key !== 'cli' && PLACE_LOOKS[key]?.[0]);
// Why a command is not offered here, by the scan's word for it.
const REASONS = {
  signIn: ['登录和退出要在终端里完成。', 'Sign in and out in a terminal.'],
  processes: ['它管理这台电脑上的后台程序，请在终端里运行。', 'It manages background processes on this computer. Run it in a terminal.'],
  terminal: ['它要一直在终端里运行。', 'It keeps running in a terminal.'],
  files: ['它要读写本机文件，请在终端里运行。', 'It reads or writes local files. Run it in a terminal.'],
  run: ['它只在智能体运行时有效。', "It only works inside an agent's run."],
};
// Flags the run form leaves out, because the panel sets them itself on every run (connection scope, JSON output).
// `*-stdin` switches are left out too: a run gets no stdin.
const MANAGED = new Set(['profile', 'workspace-id', 'server-url', 'output']);
// The options people use, in the order they stand in. A command with many has the others behind a button.
const COMMON = ('title name content description instructions query search status state priority assignee agent project label type kind role ' +
  'to email color value scope model cron since limit').split(' ');
const [FEW, SPARE] = [5, 3]; // so many options stand there whatever they are, and fewer than so many are not folded
const HINTS = { strings: 'a,b', duration: '30s' };
// Why the help of a command could not be read.
const ERRORS = {
  TIMEOUT: ['等待超时，请重试。', 'Timed out. Try again.'],
  BUSY: ['还有命令在运行，请稍后再试。', 'Busy. Try again shortly.'],
  UNSUPPORTED: ['这个命令不能在这里运行。', 'This command cannot run here.'],
  CLI_UNSUPPORTED: ['这个 CLI 不支持。', 'This CLI does not support it.'],
  INVALID_PARAMS: ['请检查填写的参数。', 'Check the values.'],
  CANCELLED: ['已停止等待。', 'Stopped waiting.'],
};

// The features and their groups by the keys of the worker's table (plugin/node/multica/features/index.cjs).
const FEATURES = {
  mine: ['我的任务', 'My issues'], workspace: ['全部任务', 'All issues'], search: ['搜索', 'Search'], detail: ['详情', 'Details'], discussion: ['讨论', 'Discussion'],
  activity: ['动态', 'Activity'], children: ['子任务', 'Sub-issues'], dependencies: ['依赖', 'Dependencies'], blockers: ['依赖', 'Dependencies'], pulls: ['关联 PR', 'Linked PRs'],
  comment: ['发评论', 'Post comment'], mention: ['@ 提及', '@ mentions'], reply: ['回复', 'Reply'], resolve: ['解决讨论', 'Resolve'], deleteComment: ['删除评论', 'Delete comment'],
  idempotency: ['防重复提交', 'Duplicate guard'], status: ['状态', 'Status'], priority: ['优先级', 'Priority'], assignee: ['负责人', 'Assignee'], projectDates: ['项目、日期', 'Project & dates'],
  labels: ['标签', 'Labels'], properties: ['自定义属性', 'Custom properties'], titleDescription: ['标题、正文', 'Title & text'], subscribe: ['关注', 'Subscribe'],
  assignStart: ['指派并开始', 'Assign & start'], rerun: ['重跑', 'Rerun'], cancelRun: ['取消运行', 'Cancel run'], runs: ['运行记录', 'Run history'], usage: ['用量', 'Usage'],
  create: ['新建任务', 'New issue'], createSub: ['新建子任务', 'New sub-issue'], listFields: ['按字段拉列表', 'List by fields'],
};
const FEATURE_GROUPS = { read: ['查看', 'Read'], discuss: ['讨论', 'Discuss'], edit: ['修改', 'Edit'], agent: ['智能体与新建', 'Agents & new'] };
const feature = (t, key) => t(...(FEATURES[key] || [key, key]));

const problem = (t, { error }) => (Object.hasOwn(ERRORS, error) ? t(...ERRORS[error]) : t('未能完成', 'Could not finish') + ` (${error})`);

const TREES = new WeakMap();

/**
 * The nodes of a scan (service.js scanOf), each below the one it belongs to and sorted by name, under a root with path ''.
 * A node has its `name`, `depth` and `children` besides, with the `count` of the commands below it, and `used` when the
 * panel runs it or one below it. A group has no kind, but for one that is not offered and whose commands could not be
 * read. The root has all of them in its `index`, by their paths.
 */
export function cliTree(nodes) {
  const root = { path: '', children: [], count: 0 }, index = root.index = new Map([['', root]]);
  for (const x of nodes) {
    const at = x.path.lastIndexOf(' '), uses = x.uses || [], node = { ...x, uses, name: x.path.slice(at + 1), depth: x.path.split(' ').length, children: [], count: 0, used: uses.length > 0 };
    index.get(x.path.slice(0, Math.max(0, at))).children.push(node);
    index.set(x.path, node);
  }
  const finish = (node) => {
    node.children.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const child of node.children) {
      finish(child);
      node.count += child.leaf ? 1 : child.count;
      node.used ||= child.used;
    }
    if (!node.leaf) node.kind = node.why && !node.children.length ? 'blocked' : '';
  };
  finish(root);
  return root;
}

// Search words: a pasted command line is cut before its first flag or placeholder.
function terms(query) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words[0] === 'multica') words.shift();
  const cut = words.findIndex((w, i) => i > 0 && /^[-<[]/.test(w));
  return cut > 0 ? words.slice(0, cut) : words;
}

/**
 * The paths to show for `query`: nodes whose path or summary holds every word (any case), their
 * ancestors (shown expanded) and everything below them. A blank query shows every node.
 */
export function cliSearch(tree, query) {
  const show = new Set();
  const words = terms(query);
  const visit = (node, trail, inside) => {
    const hit = inside || words.every((w) => `${node.path} ${node.summary}`.toLowerCase().includes(w));
    if (hit) for (const p of [...trail, node.path]) show.add(p);
    for (const child of node.children) visit(child, [...trail, node.path], hit);
  };
  for (const node of tree.children) visit(node, [], false);
  return show;
}

const SAFE = /^[\p{L}\p{N}_@%+=:,./-]+$/u;
const posix = (v) => (SAFE.test(v) ? v : `'${v.replace(/'/g, "'\\''")}'`);
// PowerShell reads a comma as a list, has uses of its own for "-" and "@" at the start of a word, and takes every curly
// single quote for a straight one.
const PLAIN = /^[\p{L}\p{N}_+./][\p{L}\p{N}_@%+=:./-]*$/u;
function powerShell(v) {
  if (PLAIN.test(v)) return v;
  // The one that comes with Windows puts double quotes round words with a blank and leaves the rest to whoever writes the
  // line: a double quote needs a backslash, and backslashes before one have to be doubled.
  const inner = v.replace(/(\\*)"/g, '$1$1\\"');
  return `'${(/\s/.test(v) ? inner.replace(/\\+$/, '$&$&') : inner).replace(/['\u2018-\u201b]/g, '$&$&')}'`;
}

/**
 * The command line as shown and copied, quoted for the shell of the computer it is of (`windows`: PowerShell, else a POSIX
 * one): `multica <path> <args> <flags>`, a switch (`true`) as its name alone. Positional values that start with "-" go after
 * "--" so the CLI does not read them as flags.
 */
export function cliCommandLine(path, args, flags, windows = false) {
  const quote = windows ? powerShell : posix;
  const opts = Object.entries(flags).flatMap(([name, value]) => (value === true ? ['--' + name] : ['--' + name, quote(value)]));
  const dash = args.some((a) => a.startsWith('-'));
  return ['multica', path, ...(dash ? [...opts, '--'] : []), ...args.map(quote), ...(dash ? [] : opts)].join(' ');
}

// The options of a form. What a run from here is refused, such as a path of a file, is only there for a command that
// does not run here: its line is copied to a terminal.
const formFlags = (help, kind) => (help?.flags || []).filter((f) => !MANAGED.has(f.name) && !f.name.endsWith('-stdin') && (!f.blocked || kind === 'blocked'));
const CONTROL = /[\u0000-\u001f\u007f]/;

/**
 * What the form values run: `{args, flags, line, ready, missing, invalid, at}`. Values are trimmed, empty ones left out (an
 * empty optional argument only at the end), a variadic argument splits on spaces, comma lists are tidied, numbers checked.
 * Flags follow the help's order. `line` is what the bar and the confirmation show, `at` the selector of the first field that
 * is missing or wrong. `help` is null while it is still being read, and `windows` says for which shell the line is.
 */
export function cliRunInput(node, help, values, windows) {
  const missing = [], invalid = [], args = [], flags = {}, spots = new Map();
  const note = (list, label, spot) => { list.push(label); spots.set(label, spot); };
  const specs = help?.args || [];
  const filled = specs.map((a, i) => (values.args[i] || '').trim());
  let last = -1;
  filled.forEach((v, i) => { if (v) last = i; });
  specs.forEach((a, i) => {
    const label = `<${a.name}>`, spot = `[data-field="cli-arg"][data-i="${i}"]`;
    if (!filled[i]) {
      if (a.required || i < last) note(missing, label, spot);
    } else {
      if (CONTROL.test(filled[i])) note(invalid, label, spot);
      args.push(...(a.variadic ? filled[i].split(/\s+/) : [filled[i]]));
    }
  });
  for (const f of formFlags(help, cliKind(node, help))) {
    const label = '--' + f.name, spot = `[data-flag="${f.name}"]`, raw = values.flags[f.name];
    if (f.type === 'bool') {
      if (raw) flags[f.name] = true;
      continue;
    }
    const value = (raw || '').trim();
    if (!value) {
      if (f.required) note(missing, label, spot);
      continue;
    }
    if (CONTROL.test(value) || (f.type === 'int' && !/^[-+]?\d+$/.test(value)) ||
      (f.type === 'float' && !Number.isFinite(Number(value)))) note(invalid, label, spot);
    flags[f.name] = f.type === 'strings' ? value.split(',').map((x) => x.trim()).filter(Boolean).join(',') : value;
  }
  const ready = !!help && !missing.length && !invalid.length;
  return { args, flags, line: cliCommandLine(node.path, args, flags, windows), ready, missing, invalid, at: spots.get([...missing, ...invalid][0]) || '' };
}

const kindMark = (kind, t) => (kind === 'change' || kind === 'blocked'
  ? `<span class="cli-sym cli-${kind}" role="img"${attr('aria-label', t(...KINDS[kind]))}${attr('title', t(...KINDS[kind]))}>${icon(kind === 'change' ? 'pen' : 'ban')}</span>` : '');
const dot = (t) => `<span class="cli-dot" role="img"${attr('aria-label', t('这里在用', 'Used here'))}${attr('title', t('这里在用', 'Used here'))}></span>`;
const whyNot = (node, t) => `<p class="cli-why">${icon('ban')}<span>${esc(t(...(REASONS[node.why] || ['请在终端里运行。', 'Run it in a terminal.'])))}</span></p>`;
// Where a command is used: a link to that page as far as the window has it, with the feature when just one runs it.
const where = (n, t, opts) => (n && placeName(n.place) && opts.goes(n.place) ?
  `<button type="button" class="mc-link cli-go" data-mc="cli-go"${attr('data-place', n.place)}>` +
    `${esc(t(...placeName(n.place)) + (n.uses.length === 1 ? ' › ' + feature(t, n.uses[0]) : ''))}</button>` : '');
const bits = (n, t) => `<span class="cli-nm">${esc(n.name)}</span><span class="cli-d">${esc(n.summary)}</span>` +
  `${kindMark(n.kind, t)}${n.used ? dot(t) : ''}${n.children.length ? `<span class="cli-cnt">${esc(n.count)}</span>` : ''}`;
// A part that opens and closes, `key` being its button. Its look is that of the other pages' groups.
const fold = (key, open, label, n = '', more = '') => `<button type="button" class="mc-group-h" data-mc="${key}" aria-expanded="${open}">${icon(open ? 'down' : 'right')}` +
  `<span>${esc(label)}</span>${n ? `<span class="mc-n">${esc(n)}</span>` : ''}${more}</button>`;

/**
 * How careful a run must be: the stricter of what the scan and the command's own help say, so the page never runs more
 * freely than either allows.
 */
export function cliKind(node, help) {
  const kinds = [node.kind, help?.kind || node.kind];
  return kinds.includes('blocked') ? 'blocked' : kinds.every((k) => k === 'read') ? 'read' : 'change';
}

// A line of a shell. It may break between words, never inside `--flag`.
const lineHtml = (line) => line.split(' ').map((w) => (w.includes('-') ? `<span class="cli-w">${esc(w)}</span>` : esc(w))).join(' ');
// A button that runs. While it does, 运行中… stands in the place of its label.
const runBtn = (key, label, cls, t, more) => `<button type="button" data-mc="${key}" class="mc-btn mc-primary cli-do ${cls}"${attr('aria-label', label)}${more}>${icon('play')}` +
  `<span>${esc(label)}</span><span class="cli-going">${esc(t('运行中…', 'Running…'))}</span></button>`;

// The values of the command on show, as far as `run`, the panel's state of a run, is about it.
const valuesOf = (node, run) => (run?.path === node.path ? run.values : { args: [], flags: {} });

/**
 * The options of a command in the order of its form: `{first, rest}`. Required ones and those people use come first,
 * and all of them when there are few; `rest` is folded.
 */
export function cliOptions(node, help) {
  const all = formFlags(help, cliKind(node, help));
  const rank = (f) => (f.required ? -1 : COMMON.includes(f.name) ? COMMON.indexOf(f.name) : COMMON.length);
  const sorted = [...all].sort((x, y) => rank(x) - rank(y)), first = sorted.filter((f) => rank(f) < COMMON.length), rest = sorted.slice(first.length);
  return all.length <= FEW || rest.length < SPARE ? { first: sorted, rest: [] } : { first, rest };
}

/**
 * The form of a command: a field for each argument and option by its type (string → text, switch → checkbox,
 * number → number, list → comma list), each with what the help says of it. `more` unfolds the options that are
 * folded; what was typed in them counts either way. While a run is asked about nothing can be changed.
 */
export function cliFormHtml(node, help, run, t, more) {
  const values = valuesOf(node, run), lock = run?.path === node.path && run.confirm ? ' disabled' : '';
  const name = (text, f) => `<span class="cli-l"><code>${esc(text)}</code>${f.required ? `<b class="cli-req"${attr('title', t('必填', 'Required'))}>*</b>` : ''}${f.desc ? `<small>${esc(f.desc)}</small>` : ''}</span>`;
  const input = (f, data, hint) => `<input class="cli-in" ${data}${hint ? attr('placeholder', hint) : ''}${f.required ? ' aria-required="true"' : ''} autocomplete="off" spellcheck="false"${lock}>`;
  const args = help.args.map((a, i) => `<label class="cli-field">${name((a.required ? `<${a.name}>` : `[${a.name}]`) + (a.variadic ? '…' : ''), a)}` +
    `${input(a, `type="text" data-field="cli-arg" data-i="${i}"${attr('value', values.args[i])}`, a.variadic && t('多个用空格分开', 'Space-separated'))}</label>`);
  const field = (f) => {
    const data = `data-field="cli-flag"${attr('data-flag', f.name)}`, num = f.type === 'int' || f.type === 'float';
    if (f.type === 'bool') return `<label class="cli-check"${attr('title', f.desc)}><input type="checkbox" ${data}${values.flags[f.name] ? ' checked' : ''}${lock}>${name('--' + f.name, f)}</label>`;
    return `<label class="cli-field"${attr('title', f.desc)}>${name('--' + f.name, f)}` +
      `${input(f, `type="${num ? 'number' : 'text'}"${num ? ` step="${f.type === 'int' ? 1 : 'any'}"` : ''} ${data}${attr('value', values.flags[f.name])}`, HINTS[f.type])}</label>`;
  };
  // Switches take less room than fields, so they stand together behind them.
  const grid = (list, before = []) => {
    const cells = [...before, ...list.filter((f) => f.type !== 'bool').map(field)], checks = list.filter((f) => f.type === 'bool').map(field);
    return (cells.length ? `<div class="cli-fields">${cells.join('')}</div>` : '') + (checks.length ? `<div class="cli-fields">${checks.join('')}</div>` : '');
  };
  const { first, rest } = cliOptions(node, help), front = grid(first, args), set = rest.filter((f) => values.flags[f.name]).length;
  return `<div class="cli-form">${front || (rest.length || cliKind(node, help) === 'blocked' ? '' : `<p class="cli-note">${esc(t('不用填什么，直接运行就行。', 'Nothing to fill in. Just run it.'))}</p>`)}` +
    (rest.length ? fold('cli-more', more, front ? t('其他参数', 'Other options') : t('参数', 'Options'), rest.length, set && !more ? `<span class="cli-set">${esc(t(`填了 ${set} 个`, `${set} set`))}</span>` : '') + (more ? `<div class="cli-rest">${grid(rest)}</div>` : '') : '') + '</div>';
}

/**
 * The bar at the foot of a command, whatever is scrolled above it: the line exactly as it would run now with a copy
 * button, and 运行 for a command that only reads, 确认后运行… for one that may change data. That one is asked about in
 * the bar itself (`run.confirm`), with the whole line. A value that is missing or wrong is named, and leads to its field
 * (`cli-need`). A command that does not run here says why in the place of the button. Without its help, which is still
 * being read, a command does not run yet.
 */
export function cliFootHtml(node, help, run, t, opts) {
  const kind = cliKind(node, help), { line, ready, missing, invalid } = cliRunInput(node, help, valuesOf(node, run), opts.connection.windows), at = attr('data-path', node.path);
  // A read the service still wants confirmed (it judged the command again) gets the same question.
  if (kind !== 'blocked' && run?.path === node.path && run.confirm) {
    const { workspace: ws } = opts.connection;
    return `<div class="cli-confirm" role="group"${attr('aria-label', t('确认运行', 'Confirm run'))}><p>${esc(t(`可能修改「${ws}」的数据，确认运行？`, `May change data in ${ws}. Run it?`))}</p><code data-cli-line>${lineHtml(line)}</code><div class="cli-acts">` +
      btn('cli-run-cancel', t('取消', 'Cancel'), 'mc-small', '') + runBtn('cli-run-confirm', t('运行', 'Run'), 'mc-small', t, at + (ready ? '' : ' disabled')) + '</div></div>';
  }
  const need = missing.length ? t('还需填写 ', 'Fill in ') + missing.join(t('、', ', ')) : invalid.length ? t('请检查 ', 'Check ') + invalid.join(t('、', ', ')) : '';
  const go = kind === 'blocked' ? '' : runBtn('cli-run', kind === 'change' ? t('确认后运行…', 'Review and run…') : t('运行', 'Run'), '', t, at + attr('data-kind', kind) + (ready ? '' : ' disabled'));
  return (kind === 'blocked' ? whyNot(node, t) : need ? `<button type="button" class="mc-link cli-need" data-mc="cli-need">${esc(need)}</button>` : '') +
    `<div class="cli-line"><code data-cli-line data-key="cli-line" role="textbox" aria-readonly="true" tabindex="0"${attr('aria-label', t('要运行的命令', 'The command as it would run'))}>${lineHtml(line)}</code></div>` +
    btn('cli-copy', t('复制', 'Copy'), 'mc-quiet', 'copy', attr('data-copy', line)) + go;
}

// An array of objects, or an object holding exactly one such array beside plain values, as table rows.
function rowsOf(json) {
  if (Array.isArray(json)) return json.length && json.every(plain) ? { rows: json, facts: [] } : null;
  if (!plain(json)) return null;
  const keys = Object.keys(json);
  const lists = keys.filter((k) => Array.isArray(json[k]) && json[k].length && json[k].every(plain));
  const facts = keys.filter((k) => !lists.includes(k));
  if (lists.length !== 1 || facts.some((k) => json[k] !== null && typeof json[k] === 'object')) return null;
  return { rows: json[lists[0]], name: lists[0], facts: facts.map((k) => clip(`${k} ${json[k]}`, 80)) };
}

function tableHtml({ rows, name, facts }, t) {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const shown = cols.slice(0, 8);
  // A nested record reads as its name (or title, key, identifier); a list as its items' names; anything else as JSON.
  const label = (v) => {
    if (Array.isArray(v)) return v.every(x => x === null || typeof x !== 'object' || label(x) !== null) ?
      v.map(x => x !== null && typeof x === 'object' ? label(x) : String(x)).join(', ') : null;
    for (const k of ['name', 'title', 'display_name', 'identifier', 'key']) if (typeof v[k] === 'string' && v[k]) return v[k];
    return null;
  };
  const cell = (v) => (v === null || v === undefined ? '<td class="cli-nil">—</td>' :
    `<td>${esc(clip(typeof v === 'object' ? label(v) ?? JSON.stringify(v) : String(v), 160))}</td>`);
  const notes = [name, t(`${rows.length} 行`, `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`), ...facts];
  if (rows.length > 200) notes.push(t('只显示前 200 行', 'First 200 shown'));
  if (cols.length > 8) notes.push(t(`另有 ${cols.length - 8} 列未显示`, `${cols.length - 8} more columns hidden`));
  return `<p class="cli-note">${esc(notes.filter(Boolean).join(' · '))}</p><div class="cli-table"><table><thead><tr>${shown.map((c) => `<th>${esc(c)}</th>`).join('')}` +
    `</tr></thead><tbody>${rows.slice(0, 200).map((r) => `<tr>${shown.map((c) => cell(r[c])).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/**
 * The result of a run, which can take the focus: exit code and time, then the output (an array of objects
 * as a table of at most 8 columns and 200 rows, other JSON pretty-printed, text as it came), stderr muted,
 * a note when the output was cut, and 复制输出 (`cli-copy-output`).
 */
export function cliOutputHtml(result, t) {
  const { code, ms } = result, time = ms < 1000 ? `${ms} ms` : t(`${(ms / 1000).toFixed(1)} 秒`, `${(ms / 1000).toFixed(1)} s`);
  const out = result.stdout.trimEnd(), err = result.stderr.trimEnd();
  const has = result.json !== undefined;
  const table = has ? rowsOf(result.json) : null;
  const note = (text) => `<p class="cli-note">${esc(text)}</p>`;
  const body = table ? tableHtml(table, t) : has ? (Array.isArray(result.json) && !result.json.length ? note(t('结果为空', 'Empty result')) :
    `<pre class="cli-pre">${esc(JSON.stringify(result.json, null, 2))}</pre>`) : out ? `<pre class="cli-pre">${esc(out)}</pre>` : err ? '' : note(t('没有输出', 'No output'));
  const said = t(`退出码 ${code}`, `Exit code ${code}`);
  return `<section class="cli-out" data-key="cli-out" tabindex="-1"${attr('aria-label', [t('输出', 'Output'), said, time].join(t('，', ', ')))}><div class="cli-out-h"><b class="cli-exit${code === 0 ? '' : ' cli-bad'}">` +
    `${esc(said)}</b><span>${esc(time)}</span>` +
    `${result.truncated ? `<span class="cli-cut">${esc(t('输出过长，已截断', 'Output truncated'))}</span>` : ''}` +
    `${out || err ? btn('cli-copy-output', t('复制输出', 'Copy output'), 'mc-small mc-quiet', 'copy') : ''}</div>${body}` +
    `${err ? `<pre class="cli-pre cli-err">${esc(err)}</pre>` : ''}</section>`;
}

// The news of a scan as lists, or null without any. `count` leaves out new commands that are not offered.
const offered = (x) => x.place !== 'none';
function newsOf({ changes }) {
  return changes && { ...changes, count: changes.added.filter(offered).length + changes.changed.length + changes.removed.length };
}

const programName = (scan) => clip(('multica ' + (scan?.version || '')).trim(), 60);
const scannedWords = ({ scannedAt }, t) => {
  const ago = formatAgo(scannedAt, Date.now(), t('zh', 'en'));
  return t(`${ago}扫描`, `Scanned ${ago}`);
};

// Which program this is, as far as it was scanned. `act`: with the number of its commands, and the button that scans them again.
function headHtml(scan, tree, t, c, act = !!scan) {
  const day = scan?.built?.slice(0, 10), { path: where } = c;
  const fact = (k, val) => `<span><span class="cli-k">${esc(k)}</span>${val}</span>`;
  const facts = [
    where && fact(t('位置', 'Path'), `<code>${esc(where)}</code><button type="button" class="cli-ibtn" data-mc="cli-copy"${attr('data-copy', where)}` +
      `${attr('aria-label', t('复制位置', 'Copy path'))}${attr('title', t('复制位置', 'Copy path'))}>${icon('copy')}</button>`),
    fact(t('配置', 'Profile'), `<code>${esc(c.profile)}</code>`),
    fact(t('工作区', 'Workspace'), `<bdi>${esc(c.workspace)}</bdi>`),
    scan && fact(t('指纹', 'Fingerprint'), `<code${attr('title', scan.fingerprint)}>${esc(scan.fingerprint.slice(0, 12))}</code>`),
  ].filter(Boolean).join('');
  const acts = act ? `<div class="cli-act"><span><b>${tree.count}</b> ${esc(t('个命令', tree.count === 1 ? 'command' : 'commands'))}</span>` +
    `<span>${esc(scannedWords(scan, t))}</span>${btn('cli-rescan', t('重新扫描', 'Rescan'), 'mc-small', 'refresh')}</div>` : '';
  return `<header class="cli-head"><span class="cli-icon">${icon('term')}</span><div class="cli-name"><b>${esc(programName(scan))}</b>` +
    `${day ? `<span>${esc(t(`${day} 构建`, `Built ${day}`))}</span>` : ''}</div>${acts}<div class="cli-facts">${facts}</div></header>`;
}

const hintWords = (t) => t('选一个命令，填好它要的内容，在这里就能运行。', 'Choose a command, fill in what it needs and run it here.');

// The list of commands as a column of the page: `top` are the tabs of a narrow window. A command that only reads and
// needs nothing has a button that runs it at once, on the row pointed at or focused.
function listHtml(scan, tree, v, t, top) {
  const query = v.query.trim(), sel = v.selected;
  const show = query ? cliSearch(tree, query) : null;
  const out = [];
  const visit = (n) => {
    if (show && !show.has(n.path)) return;
    const kids = n.children.length > 0, expanded = kids && (!!show || v.expanded.has(n.path)), at = attr('data-path', n.path);
    const tog = !kids ? '<span class="cli-tog"></span>' : show ? `<span class="cli-tog">${icon('down')}</span>` :
      `<button type="button" class="cli-tog" data-mc="cli-toggle"${at} aria-expanded="${expanded}"` +
      `${attr('aria-label', (expanded ? t('收起 ', 'Collapse ') : t('展开 ', 'Expand ')) + n.path)}>${icon(expanded ? 'down' : 'right')}</button>`;
    out.push(`<div class="cli-row${n.path === sel ? ' cli-sel' : ''}" data-depth="${Math.min(n.depth - 1, 7)}">${tog}` +
      `<button type="button" class="cli-node" data-mc="cli-node"${at} aria-pressed="${n.path === sel}">${bits(n, t)}</button>` +
      `${n.leaf && n.bare && n.kind === 'read' ? `<button type="button" class="cli-now" data-mc="cli-now"${at}${attr('aria-label', t('运行 ', 'Run ') + n.path)}>${icon('play')}<span>${esc(t('运行', 'Run'))}</span></button>` : ''}</div>`);
    if (expanded) n.children.forEach(visit);
  };
  for (const g of Object.keys(GROUPS)) {
    const top = tree.children.filter((n) => (n.group || 'other') === g && (!show || show.has(n.path)));
    if (!top.length) continue;
    out.push(`<h3 class="cli-tg">${esc(t(...GROUPS[g]))}</h3>`);
    top.forEach(visit);
  }
  const again = t('重新扫描', 'Rescan');
  return `<div class="mc-list-head">${top}<p class="cli-hint">${esc(hintWords(t))}</p><p class="cli-legend"><span><i class="cli-dot"></i>${esc(t('这里在用', 'Used here'))}</span>` +
    `<span class="cli-change">${icon('pen')}${esc(t('会修改', 'Changes data'))}</span><span class="cli-blocked">${icon('ban')}${esc(t('不可运行', 'Not runnable'))}</span></p></div>` +
    `<nav class="mc-scroll cli-tree" data-mc-scroll="cli-tree${query && ' found'}"${attr('aria-label', t('命令', 'Commands'))}>` +
    `${out.join('') || `<p class="cli-none">${esc(query ? t('没有匹配的命令', 'No matching commands') : t('没有读到命令', 'No commands found'))}</p>`}</nav>` +
    `<div class="mc-listfoot"><button type="button" class="mc-ibtn mc-sm" data-mc="cli-rescan"${attr('aria-label', again)}${attr('title', again)}>${icon('refresh')}</button>` +
    `<span class="mc-stamp">${esc(scannedWords(scan, t))}</span><span class="mc-grow"></span><span class="mc-ws">${esc(programName(scan))}</span></div>`;
}

// What the help says of a command, folded at the end of its page: the usage, the long text with its examples, which
// features run it, and every option it has.
function aboutHtml(node, help, t) {
  const { usage, description: long, flags } = help;
  const marked = esc(usage).replace(/&lt;\S*?&gt;(\.\.\.)?|\[(?!flags\])[^\s\]]+\](\.\.\.)?/g, (m) => `<span class="cli-arg">${m}</span>`);
  return (usage ? `<div class="cli-usage"><code>${marked}</code>${btn('cli-copy', t('复制', 'Copy'), 'mc-small mc-quiet', 'copy', attr('data-copy', usage))}</div>` : '') +
    (long && long !== help.summary ? `<p class="cli-long">${esc(long)}</p>` : '') +
    (node.uses.length ? `<div class="cli-uses">${esc(t('这里在用', 'Used here'))}${node.uses.map((u) => `<span class="cli-tag">${esc(feature(t, u))}</span>`).join('')}</div>` : '') +
    (flags.length ? `<table class="cli-flags"><thead><tr><th>${esc(t('参数', 'Flag'))}</th><th>${esc(t('类型', 'Type'))}</th><th>${esc(t('说明', 'Description'))}</th></tr></thead><tbody>` +
      flags.map((f) => `<tr><td>--${esc(f.name)}${f.required ? `<b class="cli-req"${attr('title', t('必填', 'Required'))}>*</b>` : ''}</td><td class="cli-ty">${esc(f.type)}</td>` +
        `<td class="cli-ds">${esc(f.desc)}${f.blocked ? `<span class="cli-def">${esc(t('不能在这里填', 'Not set here'))}</span>` : ''}</td></tr>`).join('') + '</tbody></table>' : '');
}

/**
 * One command: its name with whether it only reads, the result of its run, its form, what the help says, and the bar
 * that runs it, which stays in sight. A group has its commands instead. The way back is always there in a narrow window,
 * and in a wide one when it leads to another page (`opts.away`).
 */
function commandHtml(node, v, t, opts) {
  const help = v.help[node.path], result = v.run?.path === node.path && v.run.result;
  const loading = !help || help.pending, failed = !loading && help.ok === false, known = loading || failed ? null : help;
  // A command that is not offered here may refuse to show its help too. The reason and its line say enough then.
  const shut = failed && !!node.why && !node.children.length, runs = node.leaf || shut, kind = cliKind(node, known);
  const back = opts.away ? t('返回', 'Back') : t('返回列表', 'Back to list');
  let body = node.leaf && known && result ? cliOutputHtml(result, t) : '';
  if (node.why && !runs) body += whyNot(node, t);
  if (loading) body += `<p class="cli-wait">${ring}<span>${esc(t('正在读取用法…', 'Reading usage…'))}</span></p>`;
  else if (failed && !shut) body += `<p class="cli-alert"><span>${esc(t('读取用法失败：', 'Could not read usage: ') + problem(t, help))}</span>` +
    `${btn('cli-help-retry', t('重试', 'Retry'), 'mc-small mc-quiet', 'refresh', attr('data-path', node.path))}</p>`;
  if (node.leaf && known) body += cliFormHtml(node, known, v.run, t, v.more);
  if (!runs) {
    body += `<div class="cli-subs"><h3>${esc(node.children.length ? t(`${node.children.length} 个子命令`, `${node.children.length} subcommands`) : t('没有读到子命令', 'No subcommands found'))}</h3>` +
      node.children.map((c) => `<button type="button" class="cli-sub" data-mc="cli-node"${attr('data-path', c.path)}>${bits(c, t)}</button>`).join('') + '</div>';
  }
  const about = known && aboutHtml(node, known, t);
  if (about) body += fold('cli-about', !!v.about, t('用法和说明', 'Usage and help')) + (v.about ? `<div class="cli-about">${about}</div>` : '');
  return `<header class="cli-dh"><div class="cli-hl"><button type="button" class="mc-ibtn mc-sm mc-back${opts.away ? ' mc-back-on' : ''}" data-mc="cli-back"${attr('aria-label', back)}${attr('title', back)}>${icon('back')}</button>` +
    `<h2 class="cli-path" data-key="cli-path" tabindex="-1">${esc(node.path)}</h2>${runs ? `<span class="cli-kind cli-${kind}">${esc(t(...KINDS[kind]))}</span>` : ''}<span class="mc-grow"></span>${where(node, t, opts)}</div>` +
    `<p class="cli-desc">${esc(known?.summary || node.summary)}</p></header><div class="mc-scroll cli-detail" data-mc-scroll="cli-detail">${body}</div>` +
    `${runs ? `<footer class="cli-foot">${cliFootHtml(node, known, v.run, t, opts)}</footer>` : ''}`;
}

function featuresHtml(feats, tree, v, t) {
  const words = terms(v.query);
  const groups = new Map();
  for (const f of feats) {
    const name = feature(t, f.key);
    if (!words.every((w) => [name, f.key, ...f.uses, ...f.missing].join(' ').toLowerCase().includes(w))) continue;
    // A command the panel uses opens in the command tree when it was scanned.
    const link = (u) => {
      const [path] = u.split(' --');
      return tree.index.has(path) ? `<button type="button" class="cli-cmd" data-mc="cli-node"${attr('data-path', path)}>${esc(u)}</button>` : `<code>${esc(u)}</code>`;
    };
    const code = (f.ok || !f.missing.length ? f.uses.map(link) : []).concat(f.missing.length ?
      `<span class="cli-miss">${esc(t('缺少 ', 'Missing ') + f.missing.join(' · '))}</span>` : []).join('<i class="cli-sep"> · </i>');
    if (!groups.has(f.group)) groups.set(f.group, []);
    groups.get(f.group).push(`<div class="cli-frow${f.ok ? '' : ' cli-off'}"><span class="${f.ok ? 'cli-yes' : 'cli-nope'}" role="img"` +
      `${attr('aria-label', f.ok ? t('可用', 'Available') : t('不可用', 'Unavailable'))}>${icon(f.ok ? 'tick' : 'cross')}</span><span>${esc(name)}</span><span class="cli-fcode">${code}</span></div>`);
  }
  const html = [...groups].map(([g, rows]) => `<section class="cli-fg"><h3>${esc(t(...FEATURE_GROUPS[g]))}</h3>${rows.join('')}</section>`).join('');
  return `<div class="cli-feat" data-mc-scroll="cli-features${words.length ? ' found' : ''}">${html ? `<div class="cli-cols">${html}</div>` :
    `<p class="cli-none">${esc(t('没有匹配的功能', 'No matching features'))}</p>`}</div>`;
}

// When this computer got the build, in days of the calendar, and the build before it.
function updated({ installed }, { from, to }, t) {
  const day = (at) => new Date(at).setHours(0, 0, 0, 0);
  const days = installed ? Math.round((day(Date.now()) - day(installed)) / 864e5) : -1;
  const when = days < 0 ? '' : days < 2 ? t(...[['今天', 'today'], ['昨天', 'yesterday']][days]) : t(`${days} 天前`, `${days} days ago`);
  const old = from !== to ? from : '';
  return old || when ? t(`${when}${old && `从 ${old} `}更新`, ['Updated', old && `from ${old}`, when].filter(Boolean).join(' ')) : '';
}

// 新变化: what the build on this computer has more, otherwise and less than the one whose changes the owner has seen
// (`scan.changes`), and 都看过了 (`cli-seen`). Each command opens in the list, and names the page it is used on.
function newsHtml({ added, changed, removed }, scan, { index }, t, opts) {
  const here = added.filter(offered), away = added.filter((x) => !offered(x));
  const open = (path, label, cls) => `<button type="button" class="${cls}" data-mc="cli-node"${attr('data-path', path)}>${esc(label)}</button>`;
  const name = (path) => `<code>${index.has(path) ? open(path, path, 'cli-cmd') : esc(path)}</code>`;
  // Without a page of its own, or as long as the window has none for it, a command runs from its form in the list.
  const link = (path) => where(index.get(path), t, opts) || (index.has(path) ? open(path, t('命令', 'Commands'), 'mc-link') : '');
  const row = (path, what, end = '') => `<li class="cli-nr">${name(path)}<span>${what}</span>${end}</li>`;
  const section = (title, rows, rest = '') => `<section class="cli-ns"><h3>${esc(title)}<span class="cli-n">${rows.length}</span></h3>${rows.length ? `<ul>${rows.join('')}</ul>` : ''}${rest}</section>`;
  const options = (list, one, many) => (list.length ? `${esc(list.length > 1 ? many : one)} ${list.map((x) => `<code>--${esc(x)}</code>`).join(' ')}` : '');
  // The features that are off now because they need what is gone.
  const affects = (gone) => {
    const off = scan.features.filter((f) => !f.ok && f.missing.some(gone)).map((f) => feature(t, f.key));
    return off.length ? `<b class="cli-miss">${esc(t('影响：', 'Affects: ') + off.join(t('、', ', ')))}</b>` : '';
  };
  const what = (x) => [options(x.added, t('多了一个参数', 'New flag'), t(`多了 ${x.added.length} 个参数`, `${x.added.length} new flags`)),
    options(x.removed, t('少了一个参数', 'Flag gone'), t(`少了 ${x.removed.length} 个参数`, `${x.removed.length} flags gone`)),
    affects((use) => x.removed.some((flag) => use === `${x.path} --${flag}`))].filter(Boolean).join(t('，', ', '));
  const rest = away.length ? `<p class="cli-note">${esc(here.length ? t(`另有 ${away.length} 条不能在这里运行：`, `${away.length} more, not runnable here: `) :
    t('不能在这里运行：', 'Not runnable here: '))}${away.map((x) => name(x.path)).join(' · ')}</p>` : '';
  const when = updated(scan, scan.changes, t);
  return `<div class="cli-news" data-mc-scroll="cli-news"><header class="cli-nh"><span class="cli-icon">${icon('term')}</span>` +
    `<div><h2>${esc(programName(scan))}</h2>${when ? `<small>${esc(when)}</small>` : ''}</div>` +
    `${btn('cli-seen', t('都看过了', 'Got it'), 'cli-seen', 'tick')}</header>` +
    (added.length ? section(here.length ? t('新命令，已经能用', 'New commands, ready to use') : t('新命令', 'New commands'),
      here.map(({ path }) => row(path, esc(index.get(path)?.summary), link(path))), rest) : '') +
    (changed.length ? section(t('有变化', 'Changed'), changed.map((x) => row(x.path, what(x), link(x.path)))) : '') +
    section(t('不能用了', 'No longer there'), removed.map((path) => row(path, affects((use) => use === path || use.startsWith(path + ' ')))),
      removed.length ? '' : `<p>${esc(t('没有', 'None'))}</p>`) + '</div>';
}

// What the page and the bar of the window over it are drawn from: the tabs there are and the one on show. 新变化 is the
// first tab as long as the scan has changes, and the one on show until another is chosen (`tab: ''`).
function partsOf(scan, view, t, { extensions, scannable }) {
  let tree = scan && TREES.get(scan);
  if (scan && !tree) TREES.set(scan, (tree = cliTree(scan.nodes)));
  const own = !!scan || scannable, news = scan && newsOf(scan), feats = scan?.features;
  const tab = view.tab === 'extensions' || !own ? 'extensions' : view.tab === 'features' ? 'features' : ['', 'news'].includes(view.tab) ? (news ? 'news' : 'features') : 'commands';
  const tabs = [news && ['news', t('新变化', "What's new"), news.count], own && ['features', t('功能', 'Features'), scan ? `${feats.filter((f) => f.ok).length}/${feats.length}` : ''],
    own && ['commands', t('命令', 'Commands'), scan ? tree.count : ''], ['extensions', t('扩展', 'Extensions'), extensions.count]].filter(Boolean);
  const seg = (cls) => `<div class="mc-seg ${cls}" role="group"${attr('aria-label', t('视图', 'View'))}>` + tabs.map(([key, label, n]) =>
    `<button type="button" data-mc="cli-tab" data-tab="${key}" aria-pressed="${tab === key}">${esc(label)}${n === '' ? '' : ` <span class="mc-n">${esc(n)}</span>`}</button>`).join('') + '</div>';
  return { tree, news, tab, seg };
}

/**
 * The page's part of the window's bar: its tabs, then the search (`opts.search(label)` draws the window's own field), or
 * what the extensions have there. A bar without room for the tabs leaves them to the page (panel.css).
 */
export function cliBarHtml(scan, view, t, opts) {
  const { tab, seg } = partsOf(scan, view, t, opts), grow = '<span class="mc-grow"></span>';
  return seg('mc-seg-bar') + (tab === 'extensions' ? grow + opts.extensions.bar : scan ? opts.search(tab === 'features' ? t('搜索功能', 'Search features') : t('搜索命令', 'Search commands')) : grow);
}

/**
 * The page for `scan` (the answer of cliScan, or null before the first one) and the panel's view state `{tab, query,
 * selected, open, more, about, expanded, help, run}`: what is new, the features, the extensions, or the list of commands
 * beside the chosen one, which covers the list in a narrow window while it is `open`. The tree made of a scan is kept with
 * it for the next drawing.
 *
 * `opts`: `split(list, record, open)` draws the window's two columns and `search(label)` its search field. `connection` has
 * the profile, the workspace, the path of the program for its card and whether that is on Windows. `goes(place)` says whether the window has the page of
 * a place, so that a link leads there (`cli-go`), and `away` that the way back from the command leads to another page.
 * `extensions` is the last tab, drawn by its own module (`{count, bar, body}`); it is the only one of a CLI that cannot be
 * scanned (`scannable`).
 */
export function cliPageHtml(scan, view, t, opts) {
  const { tree, news, tab, seg } = partsOf(scan, view, t, opts), { extensions, connection } = opts;
  const card = (act) => headHtml(scan, tree, t, connection, act);
  // The tabs of a narrow window, whose bar has no room for them.
  const top = `<div class="cli-bar">${seg('mc-seg-list')}${tab === 'extensions' ? extensions.bar : ''}</div>`;
  if (tab === 'extensions') return `<section class="mc-cli" data-tab="extensions">${top}${card()}${extensions.body}</section>`;
  if (!scan) {
    return `<section class="mc-cli">${top}${card()}<div class="cli-empty"><span class="cli-icon">${icon('term')}</span><b>${esc(t('还没扫描这台电脑的 CLI', 'Not scanned yet'))}</b>` +
      `<p>${esc(t('只读取帮助，约 15 秒，不改数据。', 'Reads its help only, about 15 s. Changes nothing.'))}</p>${btn('cli-rescan', t('扫描', 'Scan'), 'mc-small mc-primary', 'refresh')}</div></section>`;
  }
  const notes = scan.partial ? `<p class="cli-alert">${esc(t('只读到部分命令：命令太多或用时太长。', 'Partial: the scan hit its size or time limit.'))}</p>` : '';
  const page = (body) => `<section class="mc-cli"${attr('data-tab', tab)}>${body}</section>`;
  if (tab !== 'commands') return page(top + notes + (tab === 'news' ? newsHtml(news, scan, tree, t, opts) : card() + featuresHtml(scan.features, tree, view, t)));
  const picked = view.selected && tree.index.get(view.selected);
  // With nothing chosen, a wide window has room for what to do here and for the program the commands are of.
  const record = picked ? commandHtml(picked, view, t, opts) :
    `${card(false)}<div class="mc-empty cli-blank"><span class="mc-mark">${icon('play')}</span><b>${esc(hintWords(t))}</b></div>`;
  return page(notes + opts.split(listHtml(scan, tree, view, t, top), record, !!picked && view.open));
}
