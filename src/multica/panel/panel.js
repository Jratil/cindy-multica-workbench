// A short-lived view inside Requirements. The only boundary with the host is the injected
// set of callbacks. Nothing from a board is rendered as markup, a link or a task instruction.
import { issueFields, issueEnums, issueExtras, issueLabels, issueWaits, filterWord, countOf } from '../shared/fields.js';
import { mcStatusIcon, mcPriorityIcon, mcAvatar, mcLabel, mcMenu, mcActions, mcStatusKind, MC_STATUS_ORDER, MC_PRIORITY_ORDER } from './editor.js';
import { mcThreads, mcActivity, mcTimeline, mcFacts, mcExtras, mcSubscribers, mcDependencies, mcPropertyValues, mcPropertyDefs, mcRuns, mcRunMessages, mcUsage, mcRunCard, mcRunList, mcRunLog, mcRunState } from './sections.js';
import { mentionQuery, mentionOptions, insertMention, syncMentions, composeBody, heardHtml, pickerHtml, composerHtml, COMMENT_MAX } from './composer.js';
import { cliBarHtml, cliPageHtml, cliFootHtml, cliRunInput, cliKind } from './commands.js';
import { mcxHref } from '../extensions/section.js';
import { ExtensionIssue } from '../extensions/issueview.js';
import { extensionErrors } from '../extensions/page.js';
import { ExtensionManage } from '../extensions/manage.js';
import { AreaPage } from '../areas/page.js';
import { IssueAreas } from '../areas/issues.js';
import { issueParts } from '../areas/issue.js';
import { plural } from '../areas/words.js';
import { issueMarkdown, boardHref, issueReferences } from '../shared/markdown.js';
import { worktreeName, checkoutName, generatedBranch } from '../shared/branch.js';
import { multicaAccessLost } from '../shared/channel.js';
import { PLACE_LOOKS } from '../shared/places.js';
import { windowsPath } from '../shared/folders.js';
import { Feedback, feedbackHelp } from '../../ui/feedback.js';
import { WAIT, waitLayer, waitButton } from '../../ui/loading.js';
import { MOTION, playMotion, stopMotion } from '../../ui/motion.js';
import { copyText } from '../../ui/clipboard.js';
import { copyKeyName, sendKeyName } from '../../ui/keys.js';
import { BarSearch, findsKey, searchBar } from '../../ui/searchbar.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const words = (...parts) => parts.filter(Boolean).map(esc).join(' · ');
const paths = {
  issues: 'M3 2h10v12H3zM6 5h4M6 8h4M6 11h2',
  links: 'M6 5l2-2a3.54 3.54 0 0 1 5 5l-2 2m-1 1-2 2a3.54 3.54 0 0 1-5-5l2-2m1 4 4-4',
  settings: 'M2 5h2m4 0h6M2 11h6m4 0h2M4 5a2 2 0 1 1 4 0 2 2 0 1 1-4 0m4 6a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
  plus: 'M8 3v10M3 8h10', back: 'M10 3 5 8l5 5', next: 'm6 3 5 5-5 5',
  refresh: 'M13 8a5 5 0 1 1-1.5-3.6M13 3v3h-3', tick: 'm3.5 8.5 3 3 6-7',
  folder: 'M2.5 4.5A1.5 1.5 0 0 1 4 3h2.5L8 4.5h4A1.5 1.5 0 0 1 13.5 6v5.5A1.5 1.5 0 0 1 12 13H4a1.5 1.5 0 0 1-1.5-1.5z',
  copy: 'M5.5 5.5h8v8h-8zM10.5 3.2A1.8 1.8 0 0 0 9 2.5H4.3A1.8 1.8 0 0 0 2.5 4.3V9a1.8 1.8 0 0 0 .7 1.5',
  search: 'M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0M10.5 10.5l3 3',
  branch: 'M4 2v12M4 10c0-4 8-1 8-6M10 3a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
  more: 'M6 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 3.5 14h8a1.5 1.5 0 0 0 1.5-1.5V10M9 2h5v5M14 2 7 9',
  dots: 'M3 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0M7 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  close: 'm4 4 8 8M12 4l-8 8', caret: 'm4.5 6.5 3.5 3.5 3.5-3.5', chev: 'm6 4 4 4-4 4',
  reply: 'M6.5 4 3 7.5 6.5 11M3.5 7.5H10a3.5 3.5 0 0 1 3.5 3.5v1',
  cal: 'M2.5 5.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2zM2.5 7h11M5.5 2v3M10.5 2v3',
  chat: 'M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H7l-3 2.5V11',
  pen: 'M10.5 3.5l2 2L6 12H4v-2zM9 5l2 2', term: 'm3.5 5 3 3-3 3M8.5 11.5h4',
  sidebar: 'M2.5 4a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 13.5 4v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 12zM6.5 2.5v11',
  inbox: 'M2.4 9.4 4.2 3.6h7.6l1.8 5.8v3H2.4zM2.4 9.4h3.2l.9 1.6h3l.9-1.6h3.2', archive: 'M2.6 3.4h10.8v2.8H2.6zM3.6 6.2v6.4h8.8V6.2M6.6 8.8h2.8',
  model: 'M8 2.2 9.5 6.5 13.8 8 9.5 9.5 8 13.8 6.5 9.5 2.2 8l4.3-1.5z', shield: 'M8 2l5 1.9v3.9c0 3-2.1 5.1-5 6.2-2.9-1.1-5-3.2-5-6.2V3.9z',
  play: 'M5.5 3.8v8.4L12 8z', at: 'M10.6 8a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0v1.1a1.9 1.9 0 0 0 3.8 0V8A6.4 6.4 0 1 0 11 13.4',
};

// Writes a list of parts, `{id, html}` with one element each. What did not change stays the element it is, so the place
// somebody scrolled to, what is being pointed at and the focus stay with it when others come in between.
const written = new WeakMap();
function write(box, parts) {
  const old = written.get(box) || new Map(), now = new Map(), make = [], doc = box.ownerDocument, at = doc.activeElement;
  const held = at && box.contains(at) && [...old].find(([, { el }]) => el.contains(at))?.[0];
  for (const part of parts) {
    const had = old.get(part.id), same = had?.html === part.html;
    if (!same) make.push(part);
    now.set(part.id, same ? had : null);
  }
  const made = doc.createElement('div');
  made.innerHTML = make.map(({ html }) => html).join('');
  const fresh = [...made.children];
  make.forEach(({ id, html }, i) => now.set(id, { html, el: fresh[i] }));
  for (const [id, { el }] of old) if (now.get(id)?.el !== el) el.remove();
  let i = 0;
  for (const { el } of now.values()) {
    if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
    i++;
  }
  written.set(box, now);
  if (held && !at.isConnected) {
    const el = now.get(held)?.el, all = el ? [el, ...el.querySelectorAll('button')].filter((x) => x.matches('button')) : [];
    (all.find((x) => x.dataset.mc === at.dataset.mc) || all[0])?.focus({ preventScroll: true });
  }
}

// The list column of a wide window: its width (dragged, kept on this computer) and whether it is folded away.
const LIST_WIDTH = { min: 200, max: 480, base: 260 };
const LAYOUT_KEY = 'multica-layout';
function readLayout(win) {
  try {
    const v = JSON.parse(win?.localStorage?.getItem(LAYOUT_KEY) || '{}');
    const width = Number.isFinite(v?.width) ? Math.round(Math.min(LIST_WIDTH.max, Math.max(LIST_WIDTH.min, v.width))) : LIST_WIDTH.base;
    return { width, hidden: v?.hidden === true };
  } catch { return { width: LIST_WIDTH.base, hidden: false }; }
}
function saveLayout(win, layout) {
  try { win?.localStorage?.setItem(LAYOUT_KEY, JSON.stringify({ width: layout.width, hidden: layout.hidden })); }
  catch { /* The layout simply resets next time. */ }
}
const icon = (name) => name ? `<svg class="mc-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="${paths[name]}"/></svg>` : '';
const button = (key, label, cls = '', symbol = '', attrs = '') =>
  `<button type="button" data-mc="${key}" class="mc-btn ${cls}" ${attrs}>${icon(symbol)}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
const pressed = (on) => `aria-pressed="${on}"`;
const badge = (text, style = '') => `<span class="mc-badge ${style}">${esc(text)}</span>`;
const hint = (text) => `<p class="mc-hint">${esc(text)}</p>`;
const info = (text, warn = false) => `<div class="mc-note${warn ? ' mc-warn' : ''}">${esc(text)}</div>`;
const title = (text) => `<h3 tabindex="-1" class="mc-title">${esc(text)}</h3>`;
const caption = (label, control) => `<label class="mc-field"><span>${esc(label)}</span>${control}</label>`;
const field = (key, label, len, placeholder = '', rows = 0) => {
  const attrs = `class="mc-control" data-field="${key}" maxlength="${len}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"`;
  return caption(label, rows ? `<textarea rows="${rows}" ${attrs}></textarea>` : `<input type="text" ${attrs}>`);
};
// Option values are positions in the choices being displayed. Opaque IDs stay out of the DOM.
const select = (key, label, choices, placeholder = '') =>
  `<select class="mc-control" data-field="${key}" aria-label="${esc(label)}">` +
  (placeholder ? `<option value="">${esc(placeholder)}</option>` : '') +
  choices.map((name, i) => `<option value="${i}">${esc(name)}</option>`).join('') + '</select>';
const row = (...items) => `<div class="mc-row">${items.join('')}</div>`;
const actions = (...items) => `<div class="mc-row mc-actions">${items.join('')}</div>`;
const stamp = (text) => `<bdi class="mc-key">${esc(text)}</bdi>`;
const detailRow = (label, value) => `<div class="mc-fact"><span>${esc(label)}</span><bdi>${esc(value)}</bdi></div>`;
const sheet = (form, aside, foot = '') => `<div class="mc-scroll mc-sheet${foot ? ' mc-task-sheet' : ''}" data-mc-scroll="sheet">
  <div class="mc-paper">${form}</div><aside class="mc-aside">${aside}</aside></div>${foot ? `<div class="mc-bottom mc-sheet-actions">${foot}</div>` : ''}`;
const split = (list, detail, selected, layout, t) =>
  `<div class="mc-split${selected ? ' mc-selected' : ''}${layout.hidden && selected ? ' mc-list-hidden' : ''}" style="--mc-list-w: ${layout.width}px">` +
  `<div class="mc-master">${list}<div class="mc-splitter" role="separator" aria-orientation="vertical" tabindex="0"` +
  ` aria-label="${t('列表宽度', 'List width')}" aria-valuemin="${LIST_WIDTH.min}" aria-valuemax="${LIST_WIDTH.max}" aria-valuenow="${layout.width}"` +
  ` title="${t('拖动调整宽度，双击恢复', 'Drag to resize, double-click to reset')}"></div></div><div class="mc-detail">${detail}</div></div>`;
const drafts = [
  ['开工', 'Start', '目标和第一步', 'Goal and first step'],
  ['阻塞', 'Blocked', '遇到了什么，需要谁确认', 'What is blocked and who can help'],
  ['提验', 'Review', '已完成什么，怎么验收，还缺哪些验证', 'Changes, review steps and outstanding checks'],
  ['转交', 'Handoff', '当前进展、接手人和下一步', 'Progress, next owner and next step'],
  ['关闭', 'Close', '验收结论和关闭依据', 'Acceptance result and reason to close'],
];

export function issueLabel(t, field, value) {
  const options = issueLabels[field];
  const key = String(value).toLowerCase();
  return options && Object.hasOwn(options, key) ? t(...options[key]) : value;
}

const clock = at => [at.getHours(), at.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
const isoTime = raw => typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/i.test(raw) && Number.isFinite(Date.parse(raw));

function localTime(lang, raw) {
  if (!isoTime(raw)) return raw;
  return new Date(raw).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
}

// Discussion times: the clock for today, the day for this year, the date otherwise.
function shortTime(lang, raw) {
  if (!isoTime(raw)) return raw || '';
  const at = new Date(raw), now = new Date();
  if (at.toDateString() === now.toDateString()) return clock(at);
  const day = at.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en', { month: 'short', day: 'numeric' });
  return at.getFullYear() === now.getFullYear() ? day + ' ' + clock(at) : at.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'medium' });
}

const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '';

const statusLabels = {
  running: ['工作中', 'Working'], awaiting: ['等你回复', 'Needs you'], error: ['出错', 'Error'],
  done: ['已完成', 'Done'], idle: ['空闲', 'Idle'], unknown: ['状态未知', 'Unknown'], pending: ['待核实', 'Check delivery'],
  setup: ['尚未投递', 'Not sent'], placement: ['项目待核实', 'Check project'],
  directory: ['目录待核实', 'Check folder'],
  saving: ['回执待保存', 'Save receipt'],
};
const errors = {
  DISABLED: ['Multica 已关闭。', 'Multica is off.'],
  UNSUPPORTED: ['当前环境不支持这项操作。', 'This action is unavailable here.'],
  PERMISSION_DENIED: ['未获授权，请检查插件权限。', 'Access denied. Check plugin permissions.'],
  CANCELLED: ['已取消。', 'Cancelled.'],
  INVALID_PARAMS: ['请检查填写内容和所选项目。', 'Check your entries and selection.'],
  STALE: ['本次选择已过期，请重新选择。', 'Selection expired. Select again.'],
  UNTRUSTED_BINARY: ['无法确认程序来源，请重新选择可信的 CLI。', 'Choose a trusted CLI. Its origin could not be verified.'],
  CLI_CHANGED: ['程序已更改，请重新添加连接并核对指纹。', 'The CLI changed. Add a connection and check its fingerprint again.'],
  CLI_UNSUPPORTED: ['这个 CLI 缺少所需命令。可改用手工登记。', 'This CLI lacks required commands. Manual entry is available.'],
  ROUTE_UNVERIFIED: ['无法核实联网范围。请检查 API 地址，或使用手工登记。', 'Could not verify the network route. Check the API address or use manual entry.'],
  AUTH_REQUIRED: ['登录已失效，请在官方 CLI 中重新登录指定配置。', 'Sign in again to the selected profile in your CLI.'],
  ACTOR_CHANGED: ['账号已变化，请重新核对连接。', 'Account changed. Verify your connection again.'],
  SCOPE_MISMATCH: ['实例或工作区不匹配，请重新核对连接。', 'Instance or workspace mismatch. Verify the connection again.'],
  SCHEMA_UNKNOWN: ['无法识别返回内容，请核对 CLI 版本。', 'Unrecognized response. Check the CLI version.'],
  TIMEOUT: ['等待超时，请稍后再试。', 'Timed out. Try again later.'],
  STORE_FAILED: ['本机记录无法读写，请检查存储权限。', 'Could not access local records. Check storage permissions.'],
  NOT_MINE: ['任务未分配给你，请刷新后重试。', 'This issue is not assigned to you. Refresh and try again.'],
  ALREADY_BOUND: ['已经绑定过，请先查看「已绑定」。', 'Already linked. Check the linked tasks first.'],
  DELIVERY_UNCERTAIN: ['未确认投递结果。请先在 Cindy 核对会话，切勿重复投递。', 'Delivery unconfirmed. Check Cindy before sending anything else.'],
  GROUP_UNAVAILABLE: ['会话已在其他需求中，或本地需求无法保存。原绑定仍然保留。', 'Already grouped or unable to save. Your task link is unchanged.'],
  TARGET_UNAVAILABLE: ['目标暂不可用，请重新选择会话或项目。', 'Target unavailable. Select a task or project again.'],
  TASK_CHANGED: ['模型或权限在别处改过了，已经更新，请再核对一次。', 'The model or permission was changed elsewhere and is up to date now. Check again.'],
  MODEL_UNVERIFIED: ['请选择本机的单个模型，不能使用远端来源或智能路由。', 'Choose one model on this computer. Remote sources and smart routing are unavailable.'],
  DELIVERY_REJECTED: ['指令未被接收，请重新选择目标。', 'Delivery was rejected. Select the target again.'],
  GIT_MISSING: ['没有找到 Git for Windows。装好后点「重新检查」。', 'Git for Windows was not found. Install it, then choose Recheck.'],
  BRANCH_UNKNOWN: ['未能识别分支。请在项目中核对后重查。', 'Branch unknown. Check your project and try again.'],
  BRANCH_CHANGED: ['分支或起始提交已改变，请重新检查。', 'The branch or commit changed. Check it again.'],
  BRANCH_INVALID: ['请填写新分支名，例如 feature/date-filter。可用文字、数字和 - _ . / +，不能有空格、连续点或 .lock 后缀。', 'Enter a new branch such as feature/date-filter. Use letters, digits and - _ . / +. Avoid spaces, double dots and .lock suffixes.'],
  BRANCH_EXISTS: ['新分支名与已有分支冲突，请换个前缀、重新检查或选择已有分支。', 'Change the prefix, recheck for a new suffix, or choose an existing branch.'],
  WORKTREE_UNAVAILABLE: ['无法安全创建工作树。请核对项目权限和 .worktrees/ 的 Git 忽略规则，再重新检查。', 'Cannot safely create a worktree. Check project permissions and Git ignore rules for .worktrees/ before rechecking.'],
  WORKTREE_CONFLICT: ['工作树路径已被占用。请点「重新检查」生成新尾号，再核对路径。', 'That worktree path is in use. Recheck to generate a new suffix and review the path.'],
  WORKTREE_SETUP: ['未发送指令。请核对会话和新分支，再处理这条记录。', 'No instruction sent. Check the task and new branch before clearing this record.'],
  PROJECT_UNVERIFIED: ['Cindy 已接收，项目或启动目录尚待核实。可在「已绑定」中核对，无需重发。', 'Cindy accepted the task. Check the project and startup folder in Linked without resending.'],
  BUSY: ['上次操作还在处理或确认间隔过短，请稍后再试。', 'Still busy or too soon to confirm again. Please try again shortly.'],
  COMMENT_UNCERTAIN: ['评论可能已发送。请打开该任务刷新讨论核对，避免重复发送。', 'The comment may have been posted. Refresh the discussion and check before posting again.'],
  COMMENT_CHECK_FAILED: ['未能核对目标任务，评论未发送。', 'Could not verify the destination. No comment was sent.'],
  EDIT_UNCERTAIN: ['未确认修改，请打开网页版核对。', 'Change unconfirmed. Check the issue.'],
  LINE_TOO_LONG: ['内容太长，这台 Windows 电脑一次传不过去。请缩短后再试。', 'Too long to hand to a program on Windows at once. Shorten it and try again.'],
  EDIT_CHECK_FAILED: ['修改前无法复核任务，未提交修改。', 'Could not recheck the issue. Nothing was changed.'],
  CONFIRM_REQUIRED: ['这条命令可能修改数据，请先确认。', 'This command may change data. Confirm it first.'],
  CREATE_UNCERTAIN: ['新建结果未确认。请刷新列表核对，避免重复新建。', 'Creation unconfirmed. Refresh the list before creating again.'],
  REFUSED: ['看板没有接受这次修改，内容未变。', 'The board declined this change. Nothing changed.'],
  TAKEN: ['已经有同名的，没有保存。', 'The name is taken, so nothing was saved.'],
  CHANGED: ['刚被别人改过，这次没有生效。看过新的再来一次。', 'Somebody else changed it just now, so nothing was done. Look at it first, then try again.'],
  NO_RUN: ['还没有可以重跑的运行，请重新指派并开始。', 'There is no run to repeat yet. Assign the issue again and start.'],
  DERIVED_WAIT: ['这条等待由阶段或父任务决定，不能在这里移除。', 'This wait follows from the stage or parent. It cannot be removed here.'],
  HIDDEN_TEXT: ['描述里有隐去的内容，在这里保存会覆盖原文，请到网页端编辑。', 'Parts of this description are hidden here. Edit it on the web to keep them.'],
  NOT_ALLOWED: ['这个账号没有权限。', 'This account is not allowed to.'],
  GONE: ['已经不在了，可能被删除了。', 'It is not there any more. It may have been deleted.'],
  ...extensionErrors,
  UNKNOWN: ['未能完成操作，请稍后再试。', 'Could not complete this action. Please try later.'],
};
const remoteReads = ['list', 'search', 'detail', 'section', 'cliScan', 'cliHelp'];
// Reads that follow an open issue. They lock writes but leave reading, copying and typing alone.
const quietOps = ['discussion', 'activity', 'directory', 'refresh', 'runs', 'usage', 'depSearch', 'extensionBoard'];
// Reads that nobody waits for: the list of issues is searched as one types and read on as one scrolls, a page of an area
// reads its parts. They give way to whatever is asked for meanwhile and are taken up again after it.
const LISTING = ['list', 'search'], GIVING = [...LISTING, 'areaRead', 'areaInfo'];
const interruptible = [...remoteReads, ...quietOps, 'runMessages', 'targets', 'project', 'detect', 'probe', 'test', 'areaRead'];
// Writes to the shown issue's lists: who follows it, what it waits for and its custom properties.
const listWrites = ['subscribe', 'blocker', 'property'];
const detailOps = ['detail', 'discussion', 'section', 'edit', 'comment', 'labels', 'commentState', 'refresh', 'activity', 'directory',
  ...listWrites, 'runs', 'runMessages', 'rerun', 'cancelRun', 'usage', 'depSearch', 'extensionBoard', 'extensionRun', 'areaAct'];
const quietKeys = ['stop', 'list-toggle', 'desc-hidden', 'back', 'copy-id', 'copy-reference', 'external', 'comment-copy', 'copy-link', 'copy-branch', 'web-close', 'web-go', 'web-copy'];
// What opens something from the list on show: an issue, a record, a command.
const openers = ['detail', 'ar-row', 'cli-node', 'cli-now', 'cli-go'];
// The controls of extensions ask outside the board's line. What has to wait for it, a run, does so by itself.
const quietKey = key => quietKeys.includes(key) || key.startsWith('ext-');
const liveFields = ['comment-body', 'create-body', 'create-title', 'query', 'desc-body', 'dep-query', 'menu-filter', 'ext-value', 'ext-ask'];
const buttonWaits = ['taskModel', 'taskPermission', 'chatAsk', 'open', 'group', 'save', 'toggle', 'edit', 'labels', 'commentState', 'comment', 'create', 'directory', 'cliRun', 'cliHelp', 'cliSeen',
  ...listWrites, 'runs', 'runMessages', 'rerun', 'cancelRun', 'extensionRun', 'areaRead', 'areaAct'];
// The longest description the panel sends (Markdown, mention links included).
const DESC_MAX = 24000;
const waiting = {
  state: ['正在打开 Multica…', 'Opening Multica…'],
  list: ['正在读取看板…', 'Reading the board…'],
  search: ['正在搜索任务…', 'Searching issues…'],
  discussion: ['正在读取讨论…', 'Loading discussion…'],
  activity: ['正在读取动态…', 'Loading activity…'],
  directory: ['正在读取成员名单…', 'Loading people…'],
  refresh: ['正在刷新任务…', 'Refreshing the issue…'],
  section: ['正在读取记录…', 'Reading records…'],
  comment: ['正在发送评论，请勿重复发送…', 'Posting. Do not resend…'],
  commentState: ['正在更新讨论…', 'Updating the discussion…'],
  edit: ['正在修改…', 'Saving the change…'],
  labels: ['正在修改标签…', 'Updating labels…'],
  subscribe: ['正在修改关注…', 'Updating followers…'],
  blocker: ['正在修改依赖…', 'Updating dependencies…'],
  property: ['正在修改属性…', 'Updating the property…'],
  depSearch: ['正在搜索任务…', 'Searching issues…'],
  runs: ['正在读取运行记录…', 'Loading runs…'],
  runMessages: ['正在读取运行消息…', 'Loading run messages…'],
  usage: ['正在读取用量…', 'Loading usage…'],
  rerun: ['正在重新运行…', 'Starting the run again…'],
  cancelRun: ['正在停止运行…', 'Stopping the run…'],
  extensionBoard: ['正在查询扩展…', 'Loading extensions…'],
  extensionRun: ['正在运行命令，请勿重复操作…', 'Running the command. Do not run it again…'],
  areaInfo: ['正在读取…', 'Loading…'],
  areaRead: ['正在读取…', 'Loading…'],
  areaAct: ['正在修改…', 'Saving the change…'],
  create: ['正在新建，请勿重复提交…', 'Creating. Do not resubmit…'],
  cliScan: ['正在扫描本机 CLI 的全部命令，约需 15 秒…', 'Scanning every CLI command, about 15 seconds…'],
  cliHelp: ['正在读取命令说明…', 'Reading command help…'],
  cliRun: ['正在运行命令…', 'Running the command…'],
  detail: ['正在读取详情…', 'Loading issue…'],
  detect: ['正在查找本机 Multica 程序和连接…', 'Looking for Multica and connections…'],
  probe: ['正在检查 CLI…', 'Checking CLI…'],
  extensionPick: ['请在弹出的窗口里选文件夹…', 'Choose a folder in the window that opened…'],
  test: ['正在验证连接…', 'Verifying connection…'],
  targets: ['正在读取本机会话…', 'Loading local tasks…'],
  project: ['正在核对分支…', 'Checking branch…'],
  verifyProject: ['正在核对原会话…', 'Checking the original task…'],
  bind: ['正在绑定…', 'Linking…'],
  start: ['正在新建会话，请勿重复提交…', 'Starting the task. Do not send again…'],
  taskModel: ['请选择模型…', 'Choose a model…'],
};
const ROWS = 60; // rows drawn at once, and more each time the last come near
const PAGES = 4; // pages that are read one after another while the end of the list stays in sight; then a button asks
const SEEK_MS = 350; // the pause after the last key before the words are searched for
const FOUND_MS = 60 * 1000; // words that were answered this lately are not asked for again, nor is a list by a filter
const FOUND = 12, SIFTED = 6; // so many answers and lists are kept for coming back to them
// A list as far as it was read. `next`: where it goes on, null at its end. `total`: how many there are, when that is more
// than was read and the program says so. `last`: the issues of its last page. `failed`: why it did not go on. `most` rows
// of it are drawn, `turns` pages came in a row. One of a saved view has that as its `view`; all of it comes at once, and `cut`
// says that there are more.
const emptyList = workspace => ({ rows: null, next: null, total: null, last: '', failed: '', at: 0, cached: false, most: ROWS, turns: 0, ...(workspace && { scope: 'workspace' }) });
const emptyBoard = () => ({
  // The owner's issues, and beside them those of the whole workspace, which `search` has on show.
  ...emptyList(), workspace: emptyList(true), search: false, folded: new Set(['done', 'cancel']),
  // `takes`: the filters this program picks its lists by, known with the first of them. `sifted`: the lists it made that
  // way, by what it was asked.
  filters: { status: '', priority: '', project: '' }, takes: null, sifted: new Map(),
  // `found`: what the program found, by the words. `hit`: the one on show, which stays there while other words are searched
  // for. `due`: the words to be asked for, once they are `ready`. `lost`: words that got no answer, and why. `sought`: how
  // much is drawn of what the words show, and the groups closed in it.
  query: '', found: new Map(), hit: null, due: null, lost: null, sought: { most: ROWS, folded: new Set() },
  // Whether those that wait for the owner were asked for besides, and whether all of them came.
  waits: '',
});
// How much a task may do before it asks, and how hard its model thinks, in Cindy's words. The last of the first: what that means.
const permissions = {
  ask: ['默认权限', 'Ask', '先问你', 'asks you first'], auto: ['自动审批', 'Auto', '有风险才问', 'asks when it is risky'],
  bypassPermissions: ['完全访问', 'Full access', '不再问', 'does not ask'],
};
const efforts = { minimal: ['最小', 'Minimal'], low: ['低', 'Low'], medium: ['中', 'Medium'], high: ['高', 'High'], xhigh: ['超高', 'Extra high'], max: ['最高', 'Max'], ultra: ['极致', 'Ultra'] };
// When a chat asks before it changes one of the owner's own issues.
const chatAsks = {
  all: ['每次都问', 'Every time', '改什么都先问你。', 'Asks before every change.'],
  text: ['发文字才问', 'Words only', '评论、标题和描述先问你；状态、标签这类直接改。', 'Asks before a comment, a title or a description goes out. Status, labels and the like are changed at once.'],
  none: ['都不问', 'Never', '评论和描述也直接发。', 'Comments and descriptions go out at once too.'],
};
// Older saved connections only report the assigned-list capability.
const LETTER = /^\p{Script=Latin}$/u; // one alone is found nearly everywhere
const PROJECT = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const unique = rows => [...new Map(rows.map(r => [r.id, r])).values()];
// Into a map that keeps the last few.
function keep(map, key, value, most) {
  map.delete(key);
  if (map.size >= most) map.delete(map.keys().next().value);
  map.set(key, value);
}
const projectReady = e => e.check?.branch && (e.workspace === 'isolated' ? e.check.worktree === true :
  e.workspace === 'reuse' ? !!e.selectedBranch && e.selectedBranch.id === e.check.branches?.[e.branchIndex]?.id :
    e.workspace === 'current' && typeof e.check.clean === 'boolean');
function checkoutPath(entry) {
  const check = entry?.check;
  if (entry?.workspace !== 'isolated' || !check?.worktree || !check.worktreeRoot?.endsWith('/.worktrees')) return '';
  const name = checkoutName(entry.worktreeBranch, check.worktreeSuffix);
  return name ? check.worktreeRoot + '/' + name : '';
}
const awaitingProject = b => b?.pending && !!b.taskId;
const awaitingReceipt = b => b?.pending && !b.preparing && !b.taskId;
const placementLabels = {
  waiting: ['列表中暂未找到', 'Not listed yet'], denied: ['无查看权限', 'Access denied'],
  unsupported: ['当前宿主不支持核对', 'Check unavailable on this host'],
  inactive: ['项目或会话不可见', 'Project or task is not visible'],
  unavailable: ['暂时无法核实', 'Could not verify'], unknown: ['未提供核验信息', 'No verification data'],
  mismatch: ['与所选项目不符', 'Does not match the selected project'],
};
const groupOrder = ['ip', 'review', 'todo', 'blocked', 'backlog', 'other', 'done', 'cancel'];
// Issues whose runs, with up to a thousand messages each, are kept for the visit: the window may stay open for hours.
const RUNS_KEPT = 40;
const emptyComposer = () => ({ text: '', caret: 0, mentions: [], replyTo: null });
const excerpt = text => String(text ?? '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_>#~]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48);

// A description already holds links, some of them mentions. Hide them behind one unused character each
// (same length) so a new @Name is only ever found in the text typed around them.
function maskLinks(text) {
  let fill = 0xe000;
  while (fill < 0xe0ff && text.includes(String.fromCharCode(fill))) fill++;
  const mark = String.fromCharCode(fill), spans = [];
  const masked = text.replace(/!?\[(?:[^[\]\\\n]|\\.)*\]\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)|<https?:\/\/[^\s<>]+>|https?:\/\/[^\s<>()]+/g, m => {
    spans.push(m);
    return mark.repeat(m.length);
  });
  return { masked, spans, mark };
}

/** The description to send: new @ mentions become mention links, the links already there stay exactly as they were. */
function composeDescription(text, mentions) {
  const { masked, spans, mark } = maskLinks(text);
  const out = composeBody(masked, mentions);
  if (!spans.length) return out;
  let result = '', n = 0;
  for (let k = 0; k < out.length;) {
    if (out[k] === mark && n < spans.length) {
      result += spans[n];
      k += spans[n++].length;
    } else result += out[k++];
  }
  return result;
}

// Who follows the issue, what it waits for and its custom properties: with the discussion or a full detail.
const issueLists = ({ subscribers, dependencies, properties }) => ({ ...(subscribers && { subscribers: mcSubscribers(subscribers) }),
  ...(dependencies && { dependencies: mcDependencies(dependencies) }), ...(properties && { properties: mcPropertyValues(properties) }) });

// A property value as the CLI takes it: option and member ids for choices (lists for the multiple kinds),
// true or false, a number, a day, or text.
function propertyItems(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string' && value) return value.split(',').map(s => s.trim()).filter(Boolean);
  return [];
}

function placementSummary(s, t) {
  if (!s.kind || !s.taskId) return '';
  const { project, cwd } = s.placement || {};
  const status = key => t(...(Object.hasOwn(placementLabels, key) ? placementLabels[key] : placementLabels.unknown));
  const line = (field, value, tone = '') => `<dt>${esc(field)}</dt><dd class="${tone}">${esc(value)}</dd>`;
  return '<dl class="mc-placement">' +
    line(t('投递回执', 'Delivery'), t('Cindy 已接收', 'Accepted by Cindy'), 'mc-checked') +
    line(t('项目归属', 'Project'), project === 'verified' ? t('已核实 · ', 'Verified · ') + s.project : status(project),
      project === 'verified' ? 'mc-checked' : 'mc-unchecked') +
    line(t('启动目录', 'Startup folder'), cwd === 'root' ? t('已核实 · 项目根目录', 'Verified · project root') :
      cwd === 'mismatch' ? t('与项目根目录不符', 'Differs from project root') : status(cwd),
      cwd === 'root' ? 'mc-checked' : 'mc-unchecked') +
    (s.worktreeBranch ? line(t('工作树', 'Worktree'),
      t('按指令进入，执行目录未核实', 'Selected by instruction. Actual execution folder unverified.')) : '') + '</dl>';
}

function validOrigin(value) {
  try {
    const u = new URL(value);
    return value.length <= 280 && /^https:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(value) &&
      u.port !== '0' && !u.hostname.endsWith('.') && !u.hostname.includes('..');
  } catch { return false; }
}

const validProfile = (v) => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(v) && !v.includes('..');
const profileLabel = (t, v) => v === null ? t('CLI 默认配置', 'CLI default') : v;
const picked = ({ pickId, file }) => pickId ? { pickId, file } : {};

// The pages that the frame round the panel lists, in its order. `on`: whether this
// connection has it. `at`: whether it is on show. `marks`: its numbers, `n` records and `badge` of them waiting for the
// owner, or `dot` for news. `go`: how it opens, `here` when it is on show already.
// The ones made of an area (areas/page.js) are there when the program has commands for them. Those that many programs
// lack (`rare`) are listed only once it was asked, so that none comes up and goes again.
const areaPlace = (key, rare = false) => ({ key, on: p => p.areas.pages().includes(key) && (!rare || p.areas.asked), at: p => p.page === 'area' && p.areas.view.page === key,
  marks: p => p.areas.marks(key), go: (p, { tab, id }, here) => p.areas.visit(tab || key, id, here) });
const PLACES = [
  areaPlace('inbox', true),
  { key: 'issues', on: () => true, marks: p => p.issueMarks(), go: (p, to, here) => p.goIssues(to, here) },
  ...['projects', 'agents', 'automations', 'skills'].map(key => areaPlace(key)),
  areaPlace('docs', true),
  ...['machines', 'workspace'].map(key => areaPlace(key)),
  { key: 'cli', on: p => !!p.active, at: p => p.page === 'cli', marks: p => p.news ? { dot: true } : {},
    go: (p, to, here) => (here && p.cliToList()) || (p.caps.cliScan ? p.openCli(p.cli?.view.tab) : p.openExtensions()) },
];
// Where the focus is on the command page as it opens: on the tab, or on the command that covers the list.
const CLI_TOP = '[data-mc="cli-tab"][aria-pressed="true"], .cli-path';

export class MulticaPanel {
  /**
   * `root`, `bar`: where the pages and their controls are drawn. `request(op, payload)` reaches the service (panel/link.js),
   * `invalidateRead()` ends a read on its way. `openTask(id)` opens a linked task in Cindy, `statusOf(id)` says how it is
   * doing; `openWeb(url)` opens a link where the page cannot do it itself. `changed()`: the links did, `onPlace()`: the page
   * on show, the list of pages or their numbers did. Only a page with requirements of its own has `projectGroup({ taskId, alias })`, which
   * puts a linked task into one, and `grouped(id)`.
   */
  constructor({ root, bar, request, invalidateRead, lang, reduced = false, changed, statusOf, grouped = () => false, projectGroup = null, openTask, openWeb = null, onPlace }) {
    Object.assign(this, { root, bar, request, invalidateRead, lang, reduced, changed, statusOf, grouped, projectGroup, openTask, openWeb, onPlace });
    // Out of sight, behind another page or folded away, the panel starts no read. The frame says so, goTo() ends it.
    this.shown = true;
    this.t = (zh, en) => this.lang === 'zh' ? zh : en;
    this.extensionTab = new ExtensionManage(this);
    this.layout = readLayout(root.ownerDocument?.defaultView);
    this.extensionIssue = new ExtensionIssue(this);
    this.areas = new AreaPage(this, { icon, split });
    this.issueAreas = new IssueAreas(this, { button, actions, hint });
    this.parts = issueParts(this, { icon, split });
    this.finder = new BarSearch({ bar, page: root, place: () => [this.page, this.page === 'area' && this.areas.key, this.cli?.view.tab, !!this.$('.mc-cover')].join(), covered: () => this.covered, list: () => [this.$('.mc-master .mc-scroll')].find((el) => el?.getClientRects().length) });
    // Dragging the list's edge: the width follows the pointer and is kept when it is let go.
    this.onSplitter = (ev) => {
      const handle = ev.target.closest?.('.mc-splitter');
      if (!handle || ev.button !== 0 || !this.root.contains(handle)) return;
      const split = handle.closest('.mc-split');
      if (!split) return;
      ev.preventDefault();
      const from = ev.clientX, base = this.layout.width;
      handle.classList.add('mc-dragging');
      handle.setPointerCapture?.(ev.pointerId);
      const move = (e) => this.sizeList(base + e.clientX - from, split, handle, false);
      const end = () => {
        handle.classList.remove('mc-dragging');
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        saveLayout(this.root.ownerDocument.defaultView, this.layout);
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    };
    this.onClick = (ev) => {
      const el = ev.target.closest('[data-mc]');
      if (!el || !this.owns(el) || el.disabled || el.closest('[data-leaving]')) return;
      if (this.pop && !this.pop.el.contains(el) && el !== this.pop.anchor) this.closePop(false);
      const opener = el.getAttribute('role') === 'menuitem' && this.pop?.el.contains(el) ? this.pop.anchor : null;
      if (opener) this.closePop(true);
      this.trigger = opener || el;
      try { this.act(el.dataset.mc, el); }
      finally { this.trigger = null; }
    };
    // A pick from the @ list keeps the caret in the text.
    this.onDown = (ev) => { if (ev.target.closest?.('[data-mc="mention-pick"]')) ev.preventDefault(); };
    const input = (ev) => {
      const el = ev.target, key = el.dataset?.field;
      // The field an input method is at a word in: it holds more than the panel knows of.
      this.composing = ev.isComposing ? el : null;
      if (key?.startsWith('extm-')) return this.extensionTab.edit(el, ev.type === 'change');
      if (key?.startsWith('ar-')) return ev.isComposing ? undefined : this.pageAt(el).typed(el, ev.type);
      // What is searched for is looked up as one types. An input method first ends its word (compositionend).
      if (key === 'query' && ev.isComposing) return clearTimeout(this.seekTimer);
      if (key === 'cli-query' || key === 'query' ? ev.isComposing : ev.type === 'compositionend') return;
      const change = el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'date';
      if (!key || (ev.type === 'change') !== change) return;
      if (!this.held || (this.busy.quiet && liveFields.includes(key))) this.edit(key, el.type === 'checkbox' ? el.checked : el.value, el);
    };
    this.onInput = (ev) => {
      const { finder } = this, seeks = ev.target === finder.field && !ev.isComposing && ev.type !== 'change', typed = () => this.swap(() => finder.typed());
      // The list is in front before the words change it. Afterwards it may begin at another height, or stand on another tab.
      if (seeks) typed();
      input(ev);
      if (seeks) typed();
    };
    this.onKey = (ev) => this.key(ev);
    // A press anywhere outside an open menu closes it; its own button toggles it.
    this.onOutside = (ev) => {
      const pop = this.pop;
      if (pop && !pop.el.contains(ev.target) && !pop.anchor?.contains?.(ev.target) && ev.target !== pop.field) this.closePop(false);
    };
    this.onShortcut = (ev) => {
      if (this.live && findsKey(ev) && !ev.defaultPrevented && this.openSearch()) ev.preventDefault();
    };
  }

  owns(el) { return this.root.contains(el) || this.bar.contains(el); }

  // For what comes by itself, an answer above all: the focus is taken from nobody who is at work beside the panel, nor from
  // the entry its page was opened by.
  focusOn(el) {
    const { activeElement: at, body } = this.root.ownerDocument;
    if (at === body || this.owns(at)) el?.focus({ preventScroll: true });
  }

  open() {
    if (this.live) return this.opening;
    this.live = true;
    this.reset();
    this.root.classList.add('mc-panel', 'co-wait-host');
    this.root.classList.toggle('mc-still', this.reduced);
    this.root.innerHTML = '<div class="co-wait-announcement" role="status" aria-live="polite" aria-atomic="true"></div><div class="mc-content"></div>';
    this.announcement = this.$('.co-wait-announcement');
    this.content = this.$('.mc-content');
    this.bar.classList.add('mc-bar');
    this.feedback = new Feedback(this.root, el => this.restoreFocus(el), this.t('关闭', 'Dismiss'), this.reduced);
    for (const host of [this.root, this.bar]) {
      host.addEventListener('click', this.onClick);
      host.addEventListener('mousedown', this.onDown);
      host.addEventListener('input', this.onInput);
      host.addEventListener('compositionend', this.onInput);
      host.addEventListener('change', this.onInput);
      host.addEventListener('keydown', this.onKey);
    }
    this.root.addEventListener('pointerdown', this.onSplitter);
    this.root.addEventListener('dblclick', this.onSplitterReset = (ev) => {
      if (!ev.target.closest?.('.mc-splitter')) return;
      this.sizeList(LIST_WIDTH.base, ev.target.closest('.mc-split'), ev.target, true);
    });
    this.root.ownerDocument.addEventListener('keydown', this.onShortcut);
    this.finder.start();
    this.root.ownerDocument.addEventListener('pointerdown', this.onOutside, true);
    this.opening = this.run('state', {}, a => this.accept(a));
    return this.opening;
  }

  close() {
    if (!this.live) return;
    this.live = false;
    this.queued = null;
    stopMotion(this.content);
    this.help?.dispose();
    this.help = null;
    this.copyTicket = null;
    this.closePop(false);
    this.finder.stop();
    this.watchEnd(false);
    clearTimeout(this.seekTimer);
    clearTimeout(this.undoTimer);
    this.feedback.dispose();
    this.feedback = null;
    this.clearInvalid();
    this.closeWeb(false);
    this.stop();
    this.dismissFailure();
    this.opening = this.content = this.announcement = null;
    this.reset();
    for (const host of [this.root, this.bar]) {
      host.removeEventListener('click', this.onClick);
      host.removeEventListener('mousedown', this.onDown);
      host.removeEventListener('input', this.onInput);
      host.removeEventListener('compositionend', this.onInput);
      host.removeEventListener('change', this.onInput);
      host.removeEventListener('keydown', this.onKey);
    }
    this.root.removeEventListener('pointerdown', this.onSplitter);
    if (this.onSplitterReset) this.root.removeEventListener('dblclick', this.onSplitterReset);
    this.root.ownerDocument.removeEventListener('keydown', this.onShortcut);
    this.root.ownerDocument.removeEventListener('pointerdown', this.onOutside, true);
    write(this.bar, []);
    this.root.innerHTML = '';
  }

  reset() {
    this.urls = [];
    this.state = null;
    this.board = emptyBoard();
    this.detail = this.selected = this.setup = this.entry = this.staleDraft = this.creating = this.direct = this.kept = null;
    this.page = 'issues';
    this.linkFrom = false; // whether the link on show was opened from an issue
    this.again = false; // whether something came from another plugin that is not on show yet
    this.told = '';
    this.scroll = {};
    this.late = new Map(); // how far parts are to be scrolled that were hidden when they should have been
    // Whether the end of the list is near, and whether rows are left to draw there.
    this.near = this.undrawn = false;
    this.notes = new Map();
    this.composers = new Map();
    this.commentChecks = new Set();
    this.directory = this.cli = null;
    this.extensionTab.reset();
    this.directoryTried = this.projectsAsked = false;
    this.queued = null;
    this.tlMode = 'all';
    this.propsOpen = false;
    // Description drafts per issue (kept for the visit like comment drafts), agent runs read per issue,
    // and the runs drawer: { issueId, run: the id of the run whose messages are shown, or null }.
    this.descDrafts = new Map();
    this.runData = new Map();
    this.drawer = null;
    this.propsMore = false;
    this.extensionIssue.reset();
    for (const x of this.pages) x.reset();
  }

  $(selector) { return this.root.querySelector(selector) || this.bar.querySelector(selector); }
  field(key) { return this.$(`[data-field="${key}"]`); }
  // The first visible match, the bar before the page: a narrow layout shows one copy of a control.
  find(selector) {
    if (!selector) return null;
    const all = [...this.bar.querySelectorAll(selector), ...this.root.querySelectorAll(selector)]
      .filter(el => !el.closest('.co-feedback, .co-notices, .mc-wait'));
    return all.find(el => el.getClientRects().length) || all[0] || null;
  }
  get active() { return this.state?.connections.find(c => c.id === this.state.active); }
  get caps() { return this.active?.capabilities || {}; }
  // The pages of the engine, and the one a control is on: on an issue the part it stands in or its menu was opened from.
  get pages() { return [this.areas, ...this.parts]; }
  pageAt(el) {
    const part = el?.closest?.('.ar-part')?.dataset.ar;
    if (part) this.partAt = this.parts.find((x) => part.startsWith(x.name));
    return this.page === 'issues' ? this.partAt || this.parts[0] : this.areas;
  }
  // Something is under way that the next thing waits for. What a page reads by itself holds nobody up.
  get held() { return !!this.busy && !(this.busy.quiet && GIVING.includes(this.busy.op)); }
  // An update of the CLI changed something the owner has not looked at: the command page opens on it.
  get news() { return this.state?.news === true; }

  // The list column's width, kept within its bounds; `save` writes it to this computer at once.
  sizeList(width, split = this.$('.mc-split'), handle = split?.querySelector('.mc-splitter'), save = true) {
    const w = Math.round(Math.min(LIST_WIDTH.max, Math.max(LIST_WIDTH.min, Number(width) || LIST_WIDTH.base)));
    this.layout.width = w;
    split?.style.setProperty('--mc-list-w', w + 'px');
    handle?.setAttribute('aria-valuenow', String(w));
    if (save) saveLayout(this.root.ownerDocument.defaultView, this.layout);
  }

  // Fold the list away beside an open issue, or bring it back.
  toggleList(hidden = !this.layout.hidden) {
    this.layout.hidden = hidden;
    saveLayout(this.root.ownerDocument.defaultView, this.layout);
    this.swap(() => {
      this.$('.mc-split')?.classList.toggle('mc-list-hidden', hidden && !!this.$('.mc-split.mc-selected'));
      // The press goes before the search, which may have brought the list.
      this.finder.leave();
      this.finder.fit();
    });
    this.renderBar();
    this.$('[data-mc="list-toggle"]')?.focus({ preventScroll: true });
  }

  // A list row's project by name: from the directory when known, never a bare fragment of an id.
  projectLabel(item) {
    const named = item?.projectId && this.directory?.projects?.find(p => p.id === item.projectId)?.name;
    if (named) return named;
    const p = typeof item?.project === 'string' ? item.project : '';
    return /^[0-9a-f]{8}$/i.test(p) ? '' : p;
  }
  get links() { return this.state?.bindings || []; }
  forIssue(id) { return this.links.find(b => b.connectionId === this.active?.id && b.issueId === id); }

  accept(a, page = 'issues', selectedId = '') {
    const { task = { permission: 'ask' }, chat = 'text' } = a;
    const { notes, composers, commentChecks, board, scroll, directory, directoryTried, cli, tlMode, descDrafts, runData } = this;
    const pages = this.pages.map((x) => x.state);
    const sameConnection = this.active?.id === (a.active || undefined);
    this.reset();
    const { enabled } = a, bindings = enabled ? a.bindings : [];
    // Preserve other drafts during this visit if the owner links or unlinks a different task.
    if (sameConnection) for (const b of bindings) {
      if (notes.has(b.id)) this.notes.set(b.id, notes.get(b.id));
    }
    this.state = { enabled, bindings, connections: enabled ? a.connections : [], active: enabled ? a.active : '', news: enabled && !!a.news, task, chat, shared: a.shared };
    if (sameConnection && this.active) {
      Object.assign(this, { composers, commentChecks, directory, directoryTried, cli, tlMode, descDrafts, runData });
      this.pages.forEach((x, i) => { x.state = pages[i]; });
    }
    if (this.active && a.areas) this.areas.know(a.areas);
    // Local binding changes do not start a new board visit. Keep the list,
    // search and filters, including the user's decision to stop a read.
    if (page !== 'issues' && sameConnection && this.active) {
      this.board = board;
      for (const key of ['list', 'workspace', 'found']) this.scroll[key] = scroll[key];
    }
    this.content.innerHTML = '';
    this.changed();
    if (!this.live) return;
    this.page = page;
    this.selected = bindings.find(b => b.id === selectedId) || null;
    this.render(this.selected ? '.mc-detail .mc-title' : enabled ? `[data-mc="${page}"]` : '[data-mc="enable"]');
    this.entered = page !== 'issues' || !enabled;
    this.enter();
  }

  // Only entry or an explicitly selected connection starts this read, once the list is in sight.
  // Repaints, navigation, cancellation and failures never retry it.
  enter() {
    if (this.entered || !this.shown || this.page !== 'issues' || !this.state || this.caps.list !== true) return;
    this.entered = true;
    this.first = this.read('list', true);
  }

  // ── Its pages, for the frame round it ──

  /** The pages this connection has, in order: `{key, name, group, icon, n?, badge?, dot?}` (shared/places.js). */
  places() {
    return PLACES.filter(x => x.on(this)).map(({ key, marks }) => {
      const [name, group, icon] = PLACE_LOOKS[key];
      return { key, name: this.t(...name), group, icon, ...marks?.(this) };
    });
  }

  /** The key of the page on show. Setting up, links and the steps of a task belong to the issues. */
  get place() { return PLACES.find(x => x.at?.(this))?.key || 'issues'; }

  /**
   * Shows a page, at one of its records when `to` names one, or at a tab of it by the tab's own name. Every page is found
   * again as it was left, with what was typed on it, so nothing has to be asked first. A read gives way. False, and
   * nothing happens, while a change is on its way.
   */
  goTo(name, to = {}) {
    const key = this.areas.pageOf(name) || name;
    if (key !== name) to = { ...to, tab: name };
    const place = PLACES.find(x => x.key === key), stays = this.place === key;
    if (!this.live || !this.state || !place?.on(this) || ((!stays || to.id) && !this.giveWay())) return false;
    if (this.place === 'issues' && !stays) this.kept = { page: this.page, selected: this.selected };
    const here = this.shown && stays;
    this.shown = true;
    place.go(this, to, here);
    return true;
  }

  // The issues as they were left, or the one named by `id`. `leave` is called on the way back from an issue that was
  // opened from outside the panel.
  goIssues({ id, key, bindingId, leave }, here) {
    const away = this.place !== 'issues';
    if (id) {
      Object.assign(this, { page: 'issues', selected: null, direct: leave ? { leave } : null });
      if (this.creating) this.creating.closed = true;
      if (away) this.render('[data-mc="issues"]', false);
      return this.openDetail({ ...(this.knownRow(id) || { id, key }), ...(bindingId && { bindingId }), ...(leave && { direct: true }) });
    }
    if (here) return this.home();
    if (away) {
      Object.assign(this, { page: 'issues', ...this.kept });
      this.render('[data-mc="issues"]');
    }
    this.enter();
    this.afterDetail();
  }

  issueMarks() {
    const { board: b } = this, { rows } = b, waiting = rows?.filter(r => r.mine !== false && ['review', 'blocked'].includes(mcStatusKind(r.status))).length;
    return rows ? { n: this.numberOf(b), badge: countOf(waiting, b.next !== null && b.waits !== 'all') } : {};
  }

  // The frame hears of another page, other pages or other numbers, not of every draw.
  tellPlace() {
    const now = JSON.stringify([this.place, this.places(), this.active?.workspace]);
    if (now === this.told) return;
    this.told = now;
    this.onPlace();
  }

  /** Whether something typed here would go with the panel. */
  get unsaved() {
    const { creating: s, entry: e } = this;
    return !!(s && (s.title + s.body.text).trim()) || !!(e && (e.alias + e.text).trim()) || this.pages.some((x) => x.unsaved) || [...this.descDrafts.values()].some(x => x.text !== x.base) ||
      [...this.composers.values(), ...this.notes.values()].some(x => x.text.trim());
  }

  // Makes room for something else: a foreground read is stopped, one in the background goes on. A change on its way stays.
  giveWay() {
    if (!this.busy || this.busy.quiet) return true;
    const { op } = this.busy;
    if (!interruptible.includes(op)) return false;
    this.stop();
    if (remoteReads.includes(op)) this.invalidateRead();
    if (op === 'list' && !this.board.rows) this.entered = false;
    return true;
  }

  // Snapshots affect only the small status labels. Preserve focus, selection and all scroll positions.
  update() {
    if (!this.live || !this.state?.enabled) return;
    const group = this.$('[data-mc="group"]');
    if (group && this.selected?.taskId) {
      const linked = this.grouped(this.selected.taskId);
      if (group.disabled !== linked) {
        group.disabled = linked;
        group.querySelector('span').textContent = linked
          ? this.t('已在本地需求中', 'Already grouped') : this.t('加入本地需求', 'Add to local requirements');
      }
    }
    for (const el of this.root.querySelectorAll('[data-mc-status]')) {
      const binding = this.links[el.dataset.mcStatus];
      if (!binding) continue;
      const check = binding.receiptUnsaved ? 'saving' : binding.placement?.project === 'verified' ? 'directory' : 'placement';
      const raw = binding.preparing ? 'setup' : awaitingProject(binding) ? check : binding.pending ? 'pending' : this.statusOf(binding.taskId);
      const key = Object.hasOwn(statusLabels, raw) ? raw : 'unknown';
      if (el.dataset.state !== key) {
        el.dataset.state = key;
        const label = this.t(...statusLabels[key]), last = [...el.children].pop();
        (last || el).textContent = last ? label : 'Cindy · ' + label;
      }
    }
    this.extensionIssue.tick();
  }

  /** How the conversation of a link is doing, written by update(). `before`: what else is said in front of it, as spans. */
  status(binding, before = '') {
    return `<span class="mc-badge mc-state" data-mc-status="${this.links.indexOf(binding)}">${before && before + '<span></span>'}</span>`;
  }

  // The words for a failed operation, by its code.
  errorText(code) { return this.t(...errors[Object.hasOwn(errors, code) ? code : 'UNKNOWN']); }

  message(text = '', kind = 'info', area = '', action = null) {
    if (!this.live) return;
    if (!text || this.invalidField) return;
    if (this.failure || this.webPrompt) return;
    const detail = this.page === 'links' ? this.selected : this.page === 'issues' && this.detail;
    const column = this.page === 'cli' ? (this.$('.cli-foot') ? '.cli-detail' : '.mc-cli') : this.page === 'area' && area === 'detail' ? '.mc-detail .mc-scroll' : this.creating && !this.creating.closed ? '.mc-create' :
      area === 'list' || (!detail && area !== 'detail') ? '.mc-master' : '.mc-detail .mc-scroll';
    const targets = [this.$(column), this.$('.mc-split'), this.$('.mc-sheet'), this.content].filter(Boolean);
    const headline = kind === 'uncertain' && area === 'detail' ? this.t('修改结果待核实', 'Check the change') :
      kind === 'uncertain' ? this.t('投递结果待核实', 'Check delivery') :
      kind === 'error' ? this.t('操作未完成', 'Action incomplete') :
      kind === 'warn' ? this.t('请核对', 'Check before continuing') : '';
    this.feedback.show({ kind, title: headline || text, text: headline ? text : '', targets, action });
  }

  deliveryNotice() {
    const { t } = this;
    const showRecords = () => {
      if (!this.live || this.held) return;
      if (!this.state) return this.run('state', {}, a => this.accept(a, 'links'));
      if (!this.state.enabled) {
        this.message(t('Multica 已停用。请先在项目中核对会话。', 'Multica is off. Check the project for the task first.'), 'warn');
        return;
      }
      const target = this.selected?.pending ? this.$('.mc-detail .mc-title') : this.find('[data-mc="links"]');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'nearest' });
    };
    this.message(t(...errors.DELIVERY_UNCERTAIN), 'uncertain', '', {
      label: t('查看记录', 'View records'), run: showRecords,
    });
  }

  waitArea(op) {
    if (op === 'create' && this.$('.mc-create')) return [this.$('.mc-create')];
    if (this.page === 'cli') return [op === 'cliHelp' && this.$('.mc-detail'), this.$('.mc-cli') || this.content].filter(Boolean);
    if ((op === 'runs' || op === 'runMessages') && this.$('.mc-drawer')) return [this.$('.mc-drawer')];
    const column = detailOps.includes(op) ? '.mc-detail' : '.mc-master';
    const split = this.$('.mc-split');
    if (split && (remoteReads.includes(op) || detailOps.includes(op))) return [this.$(column), split];
    if (split && op === 'targets' && this.detail) return [this.$('.mc-detail'), split];
    const sheet = this.$('.mc-sheet');
    return [sheet || split || this.content];
  }

  // Everything a click or key could start while a request is open.
  controls() {
    const scope = [this.content, this.bar, this.pop?.el].filter(Boolean);
    return scope.flatMap(el => [...el.querySelectorAll('button, input, select, textarea')]);
  }

  beginWait(ticket) {
    const { op, focus } = ticket;
    const label = this.t(...(waiting[op] || ['正在处理…', 'Working…']));
    const cancellable = interruptible.includes(op) && ticket.cancellable !== false;
    if (ticket.quiet) {
      // The list of issues says itself what it is at, over its rows.
      const own = LISTING.includes(op);
      const area = (own ? this.$('.mc-list') : op === 'discussion' || op === 'activity' ? this.$('.mc-discussion') : op === 'runs' || op === 'usage' ? this.$('.mc-runs-slot') :
        op === 'depSearch' ? this.pop?.el : this.$(op === 'extensionBoard' ? '.mc-x-slot' : '.mc-dhead')) || this.content;
      ticket.target = area;
      area.setAttribute('aria-busy', 'true');
      // A background read locks nothing: a click made meanwhile waits for it (act) and runs right after.
      ticket.locked = [];
      if (!own) this.announcement.textContent = label;
      ticket.delay = setTimeout(() => {
        if (this.live && this.busy === ticket) ticket.target.classList.add('mc-reading');
      }, WAIT.showAfter);
      ticket.slow = setTimeout(() => {
        if (this.live && this.busy === ticket) ticket.target.querySelector('[data-mc="stop"]')?.classList.add('mc-primary');
      }, WAIT.slowAfter);
      return;
    }
    const targets = this.waitArea(op);
    const small = buttonWaits.includes(op) && focus?.matches?.('.mc-btn, .mc-pill, .mc-pv, .mc-opt, .mc-ibtn, [data-mc="filter"]');
    if (small) {
      ticket.button = focus;
      focus.setAttribute('aria-disabled', 'true');
    }
    ticket.target = small ? focus : targets.find(el => el.getClientRects().length) || this.content;
    ticket.target.setAttribute('aria-busy', 'true');
    // Keep the surrounding text selectable and scrollable. Commands still share one ticket.
    ticket.locked = this.controls().filter(el => !el.inert && el !== ticket.button);
    for (const el of ticket.locked) el.inert = true;
    this.announcement.textContent = label;
    const show = () => {
      if (!this.live || this.busy !== ticket) return;
      if (small && focus.isConnected && focus.getClientRects().length) {
        ticket.visual = waitButton(focus);
        return;
      }
      ticket.visual = waitLayer({
        host: this.root, targets, label, size: remoteReads.includes(op) ? 'panel' : 'dialog',
        controls: cancellable ? [['stop', this.t('停止等待', 'Stop waiting')]] : [],
      });
      const stop = ticket.visual.layer.querySelector('button');
      this.feedback.clearShort(stop ? () => stop.focus({ preventScroll: true }) : undefined);
      const active = this.root.ownerDocument.activeElement;
      if (op === 'detect' || active === this.root.ownerDocument.body || active === focus) this.focusOn(stop);
    };
    if (op === 'detect' || op === 'start' || (!small && (op === 'edit' || op === 'comment' || op === 'create'))) show();
    else ticket.delay = setTimeout(show, WAIT.showAfter);
    if (cancellable) ticket.slow = setTimeout(() => {
      if (this.live && this.busy === ticket) ticket.visual?.slow?.();
    }, WAIT.slowAfter);
  }

  // The click that waited for a background read; dropped when the page changed under it. A change picked
  // from a menu or a key waits the same way, as the request it was about to make.
  flushQueued() {
    const q = this.queued;
    if (!q || this.busy || !this.live) return;
    this.queued = null;
    q.el?.classList.remove('mc-queued');
    if (q.run) q.run();
    else if (q.el.isConnected) this.act(q.key, q.el);
    if (!this.busy) this.afterDetail();
  }

  stop(animate = false) {
    const ticket = this.busy;
    if (!ticket) return;
    this.busy = null;
    clearTimeout(ticket.delay);
    clearTimeout(ticket.slow);
    ticket.visual?.dispose(animate && !this.reduced);
    ticket.button?.removeAttribute('aria-disabled');
    ticket.target.removeAttribute('aria-busy');
    ticket.target.classList.remove('mc-reading');
    for (const el of ticket.locked) el.inert = false;
    this.announcement.textContent = '';
  }

  dismissFailure(restore = false) {
    const failure = this.failure;
    if (!failure) return;
    this.failure = null;
    failure.visual.dispose();
    this.announcement.textContent = '';
    if (restore) this.restoreFocus(failure.focus);
    this.readSoon(); // nothing was read by itself while it stood there
  }

  restoreFocus(focus) {
    const target = focus?.isConnected && focus !== this.root.ownerDocument.body && focus.getClientRects().length && !focus.disabled && !focus.closest('[inert]') ? focus :
      this.find('.mc-seg [aria-pressed="true"]') || this.$('.mc-title');
    this.focusOn(target);
  }

  // A new open never shares a request token with the last one, even for the same operation.
  // `about`: what a read that gives way is of.
  async run(op, payload, done, local, { quiet = false, cancellable = true, about = '' } = {}) {
    if (!this.live) return;
    if (this.held) {
      // Picked from a menu or typed while a background read finishes: wait for it like a click (the latest wins).
      if (this.busy.quiet && !quiet) {
        const el = this.trigger?.isConnected ? this.trigger : null;
        this.queued?.el?.classList.remove('mc-queued');
        this.queued = { el, run: () => this.run(op, payload, done, local, { quiet, cancellable }) };
        el?.classList.add('mc-queued');
      }
      return;
    }
    // What a page reads by itself gives way. In the service the next request waits for it, and its answer is kept.
    this.stop();
    // The list goes on reading beside whatever somebody is at.
    if (!quiet || !LISTING.includes(op)) {
      this.copyTicket = null;
      this.dismissFailure();
      this.help?.hide(true);
      this.clearInvalid();
    }
    if (!quiet) this.closePop(false);
    this.$('.mc-wait[data-leaving]')?.remove();
    if (op !== 'open' && op !== 'group' && !quiet) this.feedback.dismiss(false);
    const t = this.t;
    const ticket = this.busy = { op, quiet, cancellable, about, focus: this.trigger?.isConnected ? this.trigger : this.root.ownerDocument.activeElement };
    this.beginWait(ticket);
    let response;
    try { response = await (local ? local() : this.request(op, payload)); }
    catch { response = { ok: false, error: 'UNKNOWN' }; }
    if (ticket !== this.busy || !this.live) return;
    // Of a write that ended in a way nobody can name it is not known whether it was made.
    const { ok, error } = response, unnamed = !ok && (error === 'UNKNOWN' || !Object.hasOwn(errors, error)), unclear = unnamed || error === 'TIMEOUT';
    if (op === 'comment' && unclear) response = { ok: false, error: 'COMMENT_UNCERTAIN' };
    if (op === 'create' && unclear) response = { ok: false, error: 'CREATE_UNCERTAIN' };
    if (op === 'edit' && (unclear || error === 'EDIT_UNCERTAIN')) {
      this.stop();
      return this.lockEdit();
    }
    if (op === 'start' && (ok ? !response.binding?.taskId || response.binding.pending : unnamed)) response = { ok: false, error: 'DELIVERY_UNCERTAIN' };
    this.stop(response.ok);
    if (this.again) queueMicrotask(() => this.renew());
    if (this.queued) queueMicrotask(() => this.flushQueued());
    // What else waits for the board's line goes on: a page of an area, extension cards after the click that came between, or
    // the parts of an issue, and then the list of issues.
    else queueMicrotask(() => {
      if (!this.areas.next() && (quiet || !this.extensionIssue.next())) this.parts.some((x) => x.next());
      this.readSoon();
    });
    if (response.ok) return done(response);
    if (!quiet) this.restoreFocus(ticket.focus);
    const code = Object.hasOwn(errors, response.error) ? response.error : 'UNKNOWN';
    // A change the board turned down, in its own words; the issue was read back unchanged.
    const said = code === 'REFUSED' && response.reason ? t('看板没有接受：', 'The board declined: ') + response.reason : t(...errors[code]);
    const d = this.detail;
    if (op === 'comment' && code === 'COMMENT_UNCERTAIN') {
      this.commentChecks.add(payload.issueId);
      this.render(this.page === 'links' ? '[data-field="draft"]' : '[data-field="comment-body"]', false);
      return this.message(said, 'warn', 'detail');
    }
    if (op === 'create' && code === 'CREATE_UNCERTAIN') {
      this.creating = null;
      this.render('[data-mc="list"]', false);
      return this.message(said, 'warn', 'list');
    }
    if (quiet && !multicaAccessLost(code) && !['DISABLED', 'NOT_MINE'].includes(code)) {
      if (op === 'discussion') return this.finishDiscussion(null, said);
      if (op === 'activity' && d) {
        d.activityError = t('未能读取动态。', 'Activity unavailable.');
        return this.paintDiscussion();
      }
      if (op === 'refresh' && d) {
        d.needsReload = true;
        this.render('[data-mc="reload-issue"]', false);
        return this.message(t('已修改，但未能刷新任务。刷新后可继续修改。', 'Changed, but the issue could not be refreshed. Refresh before changing it again.'), 'warn', 'detail');
      }
      // A CLI without these commands simply shows no card; other failures offer a retry in the card.
      if (op === 'runs' || op === 'usage') {
        const entry = this.runData.get(payload.issueId);
        if (code === 'CLI_UNSUPPORTED' && this.active) {
          this.active.capabilities = { ...(this.active.capabilities || {}), [op]: false };
          this.paintSide();
        } else {
          if (entry && op === 'runs') entry.error = t('未能读取运行。', 'Runs unavailable.');
          this.paintRuns();
        }
        return this.afterDetail();
      }
      if (op === 'depSearch' && this.pop?.kind === 'dep') {
        this.pop.error = said;
        return this.paintPop();
      }
      if (op === 'directory') return this.afterDetail();
      return;
    }
    if ((op === 'rerun' || op === 'cancelRun') && d && !multicaAccessLost(code) && code !== 'DISABLED') {
      const entry = this.runData.get(payload.issueId);
      if (code === 'CANCELLED') return this.message(t('已取消，未操作。', 'Cancelled. Nothing was done.'), 'info', 'detail');
      if (['TIMEOUT', 'UNKNOWN', 'RUN_UNCERTAIN'].includes(code) && entry) {
        // Never offered again before the runs are read once more: a second click could start a second run.
        entry.uncertain = true;
        this.paintRuns();
        return this.message(t('未确认结果。请刷新运行记录核对，不要重复操作。', 'Result unconfirmed. Refresh the runs to check before trying again.'), 'warn', 'detail');
      }
      // Declined: the same click would be declined again, so the question is put away.
      if (code === 'REFUSED' && entry?.confirm) {
        entry.confirm = false;
        this.paintRuns('[data-mc="run-cancel-ask"]');
      }
      return this.message(said, 'warn', 'detail');
    }
    if ((op === 'runs' || op === 'runMessages') && d && !multicaAccessLost(code) && !['DISABLED', 'STALE'].includes(code)) {
      return this.message(t('未能读取运行记录。', 'Could not load the runs.') + ' ' + said, 'warn', 'detail');
    }
    if (listWrites.includes(op) && d && !multicaAccessLost(code) && !['DISABLED', 'STALE', 'CANCELLED'].includes(code)) {
      if (['TIMEOUT', 'UNKNOWN', 'EDIT_UNCERTAIN'].includes(code)) {
        // An unconfirmed change is read again before anything else changes, never sent twice.
        d.needsReload = true;
        this.render('[data-mc="reload-issue"]', false);
        return this.message(t('未确认修改结果，请刷新任务核对。不要重复提交。', 'Change unconfirmed. Refresh the issue to check before trying again.'), 'warn', 'detail');
      }
      if (['REFUSED', 'DERIVED_WAIT'].includes(code) && d.confirmDep !== undefined) {
        const at = d.confirmDep;
        delete d.confirmDep;
        this.render(`[data-mc="dep-remove-ask"][data-i="${at}"]`, false);
      }
      return this.message(said, 'warn', 'detail');
    }
    if (['edit', 'labels', ...listWrites, 'runs', 'runMessages'].includes(op) && d) {
      if (code === 'STALE') {
        d.needsReload = true;
        this.render('[data-mc="reload-issue"]', false);
        return this.message(t('任务已变化或已过期。请刷新后重新核对。', 'The issue changed or expired. Refresh and review again.'), 'warn', 'detail');
      }
      if (code === 'CANCELLED') return this.message(t('已取消，未修改。', 'Cancelled. Nothing was changed.'), 'info', 'detail');
      if (!multicaAccessLost(code) && code !== 'DISABLED') return this.message(said, 'warn', 'detail');
    }
    if (op === 'commentState' && d && !multicaAccessLost(code) && code !== 'DISABLED') {
      return this.message(['TIMEOUT', 'UNKNOWN'].includes(code) ? t('未确认结果，请刷新讨论核对。', 'Result unconfirmed. Refresh the discussion to check.') :
        said, 'warn', 'detail');
    }
    if (op === 'cliHelp' && this.cli?.view.help[payload.path]?.pending && !multicaAccessLost(code) && code !== 'DISABLED') {
      // The form shows its own retry in place of the fields.
      this.cli.view.help[payload.path] = { ok: false, error: code };
      return this.render('keep', false);
    }
    if (op === 'cliRun' && this.cli?.view.run) {
      const { run } = this.cli.view, ask = code === 'CONFIRM_REQUIRED';
      // A change without an answer may have been made: the question is put away, so that no second press repeats it.
      if (ask || run.confirm) {
        run.confirm = ask;
        this.render(`[data-mc="cli-run${ask ? '-confirm' : ''}"]`, false);
      }
      return ask ? undefined : this.message(said, 'warn');
    }
    if (op === 'directory' && !multicaAccessLost(code) && code !== 'DISABLED') {
      // A CLI that cannot list members simply offers no @ or pickers; only an asked-for list says why.
      if (code === 'CLI_UNSUPPORTED' && this.active) {
        this.active.capabilities = { ...(this.active.capabilities || {}), directory: false };
        if (quiet) return;
      }
      return this.message(t('未能读取成员和标签名单。', 'Could not load people and labels.') + ' ' + said, 'warn', 'detail');
    }
    if (['start', 'bind'].includes(op) && code === 'STALE' && this.entry?.issue && d) {
      const { issue, alias, text, worktreeBranch } = this.entry;
      this.staleDraft = { id: issue.id, alias, text, worktreeBranch };
      this.page = 'issues';
      this.entry = null;
      d.locked = true;
      this.render('[data-mc="reload-issue"]', false);
      this.$('[data-mc="reload-issue"]')?.scrollIntoView?.({ block: 'nearest' });
      this.message(t('任务已变化或过期。请刷新任务，再选择目标。', 'The issue changed or expired. Reload it and select a target again.'), 'warn', 'detail');
      return;
    }
    if (op === 'start' && code === 'TASK_CHANGED') {
      return this.run('state', {}, a => {
        this.chosen(a);
        this.message(said, 'warn');
      });
    }
    if (op === 'section' && code === 'STALE' && d) {
      d.needsReload = true;
      this.render('[data-mc="reload-issue"]', false);
      this.message(t('任务已变化或已过期。请刷新后重新核对。', 'The issue changed or expired. Refresh and review again.'), 'warn', 'detail');
      return;
    }
    if (remoteReads.includes(op) && ['TIMEOUT', 'BUSY', 'UNKNOWN'].includes(code)) {
      const label = said;
      this.announcement.textContent = label;
      const visual = waitLayer({
        host: this.root, targets: this.waitArea(op), label, failed: true,
        controls: [['retry-read', t('重试', 'Retry')], ['dismiss-read', t('关闭', 'Dismiss')]],
      });
      this.failure = { visual, focus: ticket.focus, retry: () => this.run(op, payload, done, local, { quiet, cancellable }) };
      const retry = visual.layer.querySelector('button');
      this.feedback.clear(() => this.focusOn(retry));
      this.focusOn(retry);
      return;
    }
    if (code === 'DISABLED') {
      this.accept({ enabled: false });
      return;
    }
    if (op === 'detect') {
      if (code === 'CANCELLED') this.cancelDiscovery();
      else {
        this.beginSetup();
        this.message(said, 'error');
      }
      return;
    }
    if (this.setup && ['probe', 'test', 'save'].includes(op) && ['STALE', 'CLI_CHANGED'].includes(code)) {
      this.editSetup(true);
      this.message(said, 'error');
      this.$('[data-mc="pick"]')?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (op === 'state') this.render('[data-mc="retry"]');
    if (op === 'open' && this.links.includes(payload.binding)) {
      const current = payload.binding;
      const area = payload.fromList ? 'list' : 'detail';
      return this.message(t('未能打开原会话。可以复制会话 ID 在 Cindy 中核对，无需再次投递。',
        'Could not open the original task. Copy its ID to check in Cindy without resending.'), 'warn', area,
      { label: t('复制会话 ID', 'Copy task ID'), run: () => this.copyTaskId(current, area) });
    }
    if (op === 'verifyProject' && ['DELIVERY_UNCERTAIN', 'PROJECT_UNVERIFIED'].includes(code)) {
      if (code === 'PROJECT_UNVERIFIED') {
        return this.run('state', {}, a => {
          this.accept(a, 'links', payload.id);
          if (this.live && awaitingProject(this.selected)) {
            this.$('[data-mc="verify-project"]')?.focus({ preventScroll: true });
            this.message(t('核对结果已更新，未重复投递。', 'Checks updated. Nothing was resent.'), 'info', 'detail');
          }
        });
      }
      return this.message(t('未取得有效回执。请在 Cindy 核对，未重复投递。', 'No verified receipt. Check Cindy. Nothing was resent.'), 'info', 'detail');
    }
    if (this.entry?.workspace === 'isolated' && ['BRANCH_INVALID', 'BRANCH_EXISTS'].includes(code)) {
      this.page = 'prepare';
      if (code === 'BRANCH_EXISTS') this.entry.conflict = this.entry.worktreeBranch;
      this.render('[data-field="worktreeBranch"]', false);
      return this.invalid('worktreeBranch', said);
    }
    if (this.entry?.workspace === 'reuse' && op === 'project' && payload.branchId &&
        ['WORKTREE_UNAVAILABLE', 'WORKTREE_CONFLICT', 'BRANCH_UNKNOWN', 'BRANCH_INVALID'].includes(code)) {
      this.entry.selectedBranch = null;
      this.entry.branchIndex = '';
      this.render('[data-field="branchIndex"]', false);
      return this.invalid('branchIndex', t('无法安全使用这个分支或工作树。请选择其他项，或重新检查项目。', 'Cannot verify this branch or worktree. Choose another or recheck the project.'));
    }
    if (this.entry && ['GIT_MISSING', 'BRANCH_UNKNOWN', 'BRANCH_CHANGED', 'DELIVERY_REJECTED', 'TARGET_UNAVAILABLE', 'WORKTREE_UNAVAILABLE', 'WORKTREE_CONFLICT'].includes(code)) {
      this.entry.check = null;
      this.page = 'prepare';
      this.render('[data-mc="project"]');
    }
    if ((multicaAccessLost(code) || code === 'NOT_MINE') && this.active && this.page !== 'connect') {
      if (multicaAccessLost(code)) {
        this.notes.clear();
        this.composers.clear();
        this.commentChecks.clear();
        this.descDrafts.clear();
        this.runData.clear();
        this.extensionIssue.forget();
        for (const x of this.pages) x.reset();
        this.directory = this.cli = this.drawer = null;
      }
      this.selected = this.creating = null;
      this.board = emptyBoard();
      this.entry = this.detail = this.staleDraft = null;
      this.page = 'issues';
      this.render('[data-mc="more"]');
    }
    if (['bind', 'start'].includes(op) && ['ALREADY_BOUND', 'DELIVERY_UNCERTAIN', 'TIMEOUT', 'STORE_FAILED', 'WORKTREE_SETUP', 'PROJECT_UNVERIFIED'].includes(code)) {
      const uncertain = op === 'start' && code !== 'ALREADY_BOUND';
      const visit = this.content;
      const before = new Set(this.links.map((b) => b.id));
      const previousNotes = this.notes;
      const previousBoard = this.board;
      const active = this.active?.id;
      this.reset();
      this.content.innerHTML = '';
      await this.run('state', {}, a => {
        // Never land on another project's removal action after a lost receipt.
        const match = a.bindings.find((b) => b.id === response.bindingId && b.pending &&
          !before.has(b.id) && b.alias === payload.alias && b.connectionId === payload.connectionId && b.issueId === payload.issueId);
        this.accept(a, 'links', uncertain && match ? match.id : '');
        if (!response.boardError && a.enabled && (a.active || undefined) === active) {
          if (this.active) this.board = previousBoard;
          for (const b of this.links) if (previousNotes.has(b.id)) this.notes.set(b.id, previousNotes.get(b.id));
        }
      });
      if (this.content === visit && !this.busy) {
        if (code === 'PROJECT_UNVERIFIED') {
          if (!awaitingProject(this.selected)) this.message(said, 'warn');
        } else if (code === 'WORKTREE_SETUP') {
          if (Object.hasOwn(errors, response.boardError)) this.message(t(...errors[response.boardError]), 'warn');
          else if (!this.selected?.preparing) this.message(said, 'error');
        }
        else if (uncertain) this.deliveryNotice();
        else this.message(said, 'warn');
      }
      return;
    }
    const verify = ['CLI_CHANGED', 'ACTOR_CHANGED', 'SCOPE_MISMATCH', 'AUTH_REQUIRED', 'ROUTE_UNVERIFIED'].includes(code);
    const action = verify && this.state?.enabled && this.page === 'issues' ?
      { label: t('检查连接', 'Review connection'), run: () => this.act('settings') } : null;
    this.message(said, code === 'CANCELLED' ? 'info' : verify ? 'warn' : 'error',
      ['list', 'search'].includes(op) ? 'list' : '', action);
  }

  // Esc: the innermost open thing first, then the page, then the window.
  back() {
    if (!this.live) return false;
    if (this.help?.hide()) return true;
    if (this.webPrompt) { this.closeWeb(); return true; }
    if (this.pop) {
      this.closePop(true);
      return true;
    }
    if (this.endSearch()) return true;
    if (this.feedback.current) {
      this.feedback.dismiss();
      return true;
    }
    if (this.failure) {
      this.dismissFailure(true);
      return true;
    }
    if (this.extensionTab.back() || this.pages.some((x) => x.back())) return true;
    if (this.held) {
      if (!interruptible.includes(this.busy.op) || this.busy.cancellable === false) return false;
      const { op, focus, quiet } = this.busy;
      this.stop();
      if (op === 'discussion') {
        this.finishDiscussion(null, this.t('已停止等待讨论。', 'Stopped waiting for discussion.'));
      } else if (op === 'activity' && this.detail) {
        this.detail.activityError = this.t('已停止读取动态。', 'Stopped loading activity.');
        this.paintDiscussion();
      } else if (op === 'directory' || op === 'refresh') {
        if (op === 'refresh' && this.detail) {
          this.detail.needsReload = true;
          this.render('[data-mc="reload-issue"]', false);
        }
      } else if (op === 'runs' && quiet && this.detail) {
        const entry = this.runData.get(this.detail.issue.id);
        if (entry && !entry.runs) entry.error = this.t('已停止读取运行。', 'Stopped loading runs.');
        this.paintRuns();
      } else if (op === 'usage' || op === 'depSearch') {
        // Nothing to undo: the card keeps its runs, the picker its local matches.
      } else if (op === 'extensionBoard') {
        this.extensionIssue.stopped();
      } else if (op === 'cliHelp') {
        this.invalidateRead();
        this.cli.view.help[this.cli.view.selected] = { ok: false, error: 'CANCELLED' };
        this.render('[data-mc="cli-help-retry"]', false);
      } else if (op === 'detect') {
        // Revoke the visit before a late local lookup can request native confirmation.
        this.invalidateRead();
        this.cancelDiscovery();
      } else {
        if (remoteReads.includes(op)) this.invalidateRead();
        if (op === 'project' && this.entry?.workspace === 'reuse' && this.entry.check) {
          this.entry.branchIndex = '';
          this.entry.selectedBranch = null;
          this.render('[data-field="branchIndex"]', false);
        } else this.restoreFocus(focus);
        this.message(this.t('已停止等待。', 'Stopped waiting.'), 'info',
          op === 'list' || op === 'search' ? 'list' : op === 'detail' ? 'detail' : '');
      }
      return true;
    }
    const d = this.detail;
    if (this.page === 'issues' && d && this.drawer?.issueId === d.issue.id) {
      if (this.drawer.area) return this.toArea();
      if (this.drawer.run !== null) this.drawerBack();
      else this.closeDrawer();
      return true;
    }
    if (this.page === 'issues' && d?.titleDraft !== undefined) {
      delete d.titleDraft;
      this.render('[data-mc="title-edit"]', false);
      return true;
    }
    // Esc in the description editor cancels it; a changed text asks first, and Esc on that question keeps editing.
    if (this.page === 'issues' && d && this.descDrafts.has(d.issue.id) && this.$('.mc-desc-editing')?.contains(this.root.ownerDocument.activeElement)) {
      this.cancelDescription();
      return true;
    }
    if (this.page === 'issues' && d?.confirmDelete !== undefined) {
      const i = d.confirmDelete;
      delete d.confirmDelete;
      this.render(`[data-mc="comment-copy"][data-i="${i}"]`, false);
      return true;
    }
    if (this.page === 'issues' && d?.confirmDep !== undefined) {
      const at = d.confirmDep;
      delete d.confirmDep;
      this.render(`[data-mc="dep-remove-ask"][data-i="${at}"]`, false);
      return true;
    }
    if (this.page === 'issues' && d && this.runData.get(d.issue.id)?.confirm) {
      this.runData.get(d.issue.id).confirm = false;
      this.paintRuns('[data-mc="run-cancel-ask"]');
      return true;
    }
    if (this.creating && !this.creating.closed) return this.closeCreate();
    if (this.page === 'issues' && d && this.extensionIssue.back()) return true;
    const composer = d && this.composers.get(d.issue.id);
    if (this.page === 'issues' && composer?.replyTo && this.field('comment-body') === this.root.ownerDocument.activeElement) {
      composer.replyTo = null;
      this.paintDock(true);
      return true;
    }
    if (this.page === 'cli' && this.$('.cli-confirm')?.getClientRects().length) {
      this.cliAct('cli-run-cancel');
      return true;
    }
    if (this.toArea() || (this.page === 'cli' && !this.cli.away && this.cliToList())) return true;
    const paused = this.page === 'area';
    let focus;
    if (this.page === 'confirm') {
      this.page = 'prepare';
      focus = '[data-mc="review"]';
    } else if (this.page === 'prepare') {
      this.page = this.entry.from;
      focus = `[data-mc="${this.entry.issue ? this.entry.mode : 'manual'}"]`;
      this.entry = null;
    } else if (this.page === 'connect') {
      if (this.setup.identity) {
        this.setup.identity = null;
        focus = '[data-mc="test"]';
      } else if (this.setup.choices) {
        const { choices, index } = this.setup;
        const selector = `[data-mc="candidate"][data-i="${index}"]`;
        this.beginSetup({ scan: choices }, selector);
        this.$(selector)?.scrollIntoView?.({ block: 'nearest' });
        return true;
      } else if (this.setup.probe && !this.setup.detected) {
        this.setup.probe = this.setup.pickId = null;
        focus = '[data-mc="pick"]';
      } else {
        const { from, recheck, manual } = this.setup;
        this.page = from;
        this.setup = null;
        focus = recheck ? `[data-mc="recheck"][data-i="${recheck}"]` : manual ? '[data-mc="configure"]' : '[data-mc="connect"]';
      }
    } else if (this.page === 'area') {
      return false; // a page of the window's own, with nothing open in it
    } else if (this.page === 'links' && this.selected) {
      focus = `[data-mc="link"][data-i="${this.links.indexOf(this.selected)}"]`;
      this.selected = null;
      if (this.linkFrom) this.page = 'issues';
    } else if (this.page === 'cli' && !this.cli.from) {
      return false; // the same, with its list on show
    } else if (this.page !== 'issues') {
      focus = this.page === 'links' ? '[data-mc="links"]' : this.page === 'cli' ? this.cli.from : '[data-mc="more"]';
      this.page = 'issues';
    } else if (d?.row.direct && this.direct) {
      const { leave } = this.direct;
      this.detail = this.direct = null;
      this.render('', false);
      leave();
      return true;
    } else if (d?.row.bindingId && this.links.some(b => b.id === d.row.bindingId)) {
      this.selected = this.links.find(b => b.id === d.row.bindingId);
      this.page = 'links';
      this.detail = null;
      focus = '[data-mc="linked-issue"]';
    } else if (d) {
      const index = this.items()?.findIndex(item => item.id === d.row.id);
      const row = `[data-mc="detail"][data-i="${index}"]`;
      focus = this.$(row) ? row : '[data-field="query"]';
      this.detail = null;
    } else return false;
    this.render(focus);
    // The issue that is still open there goes on reading what it lacked.
    if (paused) this.afterDetail();
    return true;
  }

  // Back to the page of an area, from the issue or the command it led to.
  toArea() {
    const area = this.page === 'cli' ? this.cli.area : this.page === 'issues' && this.detail?.row.area;
    if (!area) return false;
    if (this.page === 'issues') this.detail = this.drawer = null;
    this.areas.renew();
    return this.areas.open(...area);
  }

  // Its own tab pressed: back to the list from any page that is not a step of a flow, and from an issue that covers it.
  home() {
    if (!this.live || this.held || !this.state?.enabled || ['connect', 'prepare', 'confirm'].includes(this.page)) return;
    this.closePop(false);
    if (this.creating) this.creating.closed = true;
    const paused = this.page === 'area';
    if (this.page === 'issues' && this.$('.mc-back')?.getClientRects().length) this.detail = this.direct = null;
    this.page = 'issues';
    this.selected = null;
    this.render('[data-mc="issues"]');
    if (paused) this.afterDetail();
  }

  edit(key, value, el) {
    this.dismissFailure();
    if (this.invalidField?.key === key && this.validEdit(key, value)) this.clearInvalid();
    const { setup, entry, board, detail: d } = this;
    if (key.startsWith('ext-')) return this.extensionIssue.edit(key, value, el);
    if (key === 'menu-filter' && this.pop?.source) {
      this.pop.query = value;
      this.pop.index = 0;
      return this.paintPop();
    }
    if (key === 'comment-body' || key === 'create-body' || key === 'desc-body') return this.typed(el);
    if (key === 'dep-query' && this.pop?.kind === 'dep') {
      this.pop.query = value;
      this.pop.index = 0;
      this.pop.error = '';
      return this.paintPop();
    }
    if (key === 'prop-input') {
      const error = this.pop?.el.querySelector('.mc-field-error');
      if (error) {
        error.hidden = true;
        error.textContent = '';
        el?.removeAttribute('aria-invalid');
      }
      return;
    }
    if (key === 'create-title' && this.creating) {
      this.creating.title = value;
      const go = this.$('[data-mc="create-submit"]');
      if (go) go.disabled = !value.trim();
      return;
    }
    if (key === 'create-due' && this.creating) {
      this.creating.due = value;
      return;
    }
    if ((key === 'date-start' || key === 'date-due') && d) {
      const name = key.slice(5);
      if (!value || value === day(d.issue.facts?.[name])) return;
      const previous = day(d.issue.facts?.[name]);
      this.trigger = this.$(`[data-mc="date"][data-key="${name}"]`);
      try {
        return this.change(name, value, this.dateLabel(value), {}, previous ? { field: name, value: previous, label: this.dateLabel(previous) } : null);
      } finally { this.trigger = null; }
    }
    if (key === 'title-input' && d) {
      d.titleDraft = value;
      return;
    }
    if (key === 'cli-query' && this.cli) return this.findCli(value);
    if ((key === 'cli-arg' || key === 'cli-flag') && this.cli?.view.run) {
      this.readCli();
      return this.paintCliFoot();
    }
    if (key === 'query') {
      const before = this.words, scroll = this.$('.mc-master .mc-scroll');
      if (!before && scroll?.getClientRects().length) this.scroll[this.placeKey] = scroll.scrollTop;
      board.query = value;
      // The same words, with a blank behind them.
      if (this.words === before && !(board.due && !board.due.ready)) return this.paintList();
      Object.assign(board.sought, { most: ROWS, folded: new Set() });
      this.seek();
      // What is found is looked at from its beginning, and after that the list where it was left.
      this.scroll.found = 0;
      if (scroll) {
        scroll.dataset.mcScroll = this.placeKey;
        this.scrollPart(scroll, this.scroll[this.placeKey] || 0);
      }
      return;
    }
    if (key === 'connection') {
      const c = this.state.connections[value];
      if (c && c.id !== this.state.active) {
        this.field(key).value = String(this.state.connections.indexOf(this.active));
        this.run('select', { id: c.id }, a => this.accept(a));
      }
    } else if (key === 'draft' || key === 'kind') {
      const note = this.note();
      if (key === 'kind') note.kind = Number(value);
      else note.text = value;
      this.syncDraft();
      if (this.feedback.current?.kind === 'warn') this.feedback.dismiss(false);
    } else if (setup) setup[key] = value;
    else if (entry) {
      entry[key] = value;
      if (key === 'worktreeBranch') {
        const preview = this.$('.mc-checkout-path');
        if (preview) preview.textContent = checkoutPath(entry);
        const use = this.$('[data-mc="use-branch"]');
        if (use) use.hidden = this.matchingBranch() < 0;
      }
      if (key === 'branchFilter') {
        entry.selectedBranch = null;
        entry.branchIndex = '';
        const select = this.field('branchIndex');
        select.innerHTML = this.branchOptions();
        select.value = '';
        this.$('.mc-existing-result').innerHTML = '';
        const review = this.$('[data-mc="review"]');
        review.disabled = true;
        review.setAttribute('aria-describedby', 'mc-review-reason');
        this.$('#mc-review-reason').hidden = false;
        return;
      }
      if (key === 'branchIndex') return this.selectBranch(value);
      if (key === 'projectId') {
        entry.check = null;
        entry.conflict = '';
        entry.workspace = '';
        this.render('[data-field="projectId"]', false);
        if (value !== '') this.act('project');
      }
    }
  }

  key(ev) {
    const el = ev.target, key = el.dataset?.field;
    if (ev.isComposing || this.pageAt(el).pressed(ev) || (this.page === 'cli' && this.cliKey(ev, el))) return;
    // The list edge by keyboard: arrows resize (Shift for bigger steps), Home and End go to the bounds, Enter folds.
    if (el.classList?.contains('mc-splitter')) {
      const step = ev.shiftKey ? 48 : 16;
      const sizes = { ArrowLeft: this.layout.width - step, ArrowRight: this.layout.width + step, Home: LIST_WIDTH.min, End: LIST_WIDTH.max };
      if (Object.hasOwn(sizes, ev.key)) {
        ev.preventDefault();
        return this.sizeList(sizes[ev.key], el.closest('.mc-split'), el);
      }
      if (ev.key === 'Enter') {
        ev.preventDefault();
        return this.toggleList(true);
      }
    }
    // From the search down into the issues it found, along them, and back up into it.
    if (['ArrowDown', 'ArrowUp'].includes(ev.key) && (key === 'query' || el.matches?.('.mc-list [data-mc="detail"]')) && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey) {
      const rows = [...this.content.querySelectorAll('.mc-list [data-mc="detail"]')].filter((x) => !x.disabled), at = rows.indexOf(el) + (ev.key === 'ArrowDown' ? 1 : -1);
      const to = at >= 0 ? rows[at] : key === 'query' ? null : this.finder.field;
      if (to?.getClientRects().length) {
        ev.preventDefault();
        to.focus({ preventScroll: true });
        to.scrollIntoView?.({ block: 'nearest' });
      }
      return;
    }
    const pop = this.pop;
    // Picking keeps the pill or field that opened the menu as the place a wait shows.
    const pick = n => { try { return this.pick(n); } finally { this.trigger = null; } };
    if (pop && pop.kind !== 'mention' && pop.kind !== 'propform' && !pop.el.querySelector('[data-field="menu-filter"], [data-field="dep-query"]') && pop.el.contains(el) && ['ArrowDown', 'ArrowUp'].includes(ev.key)) {
      const all = [...pop.el.querySelectorAll('button')];
      ev.preventDefault();
      return all[(all.indexOf(el) + (ev.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus({ preventScroll: true });
    }
    if (pop?.kind === 'propform' && key === 'prop-input' && ev.key === 'Enter') {
      ev.preventDefault();
      return this.saveProperty(false);
    }
    if (pop && (pop.el.contains(el) || el === pop.field)) {
      const items = pop.kind === 'mention' ? pop.options : pop.kind === 'dep' ? this.depItems() : this.popItems();
      if (['ArrowDown', 'ArrowUp'].includes(ev.key) && items?.length) {
        ev.preventDefault();
        pop.index = (pop.index + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
        return this.paintPop();
      }
      if ((ev.key === 'Enter' || (ev.key === 'Tab' && pop.kind === 'mention')) && items?.length && (pop.kind === 'mention' || key === 'menu-filter' || key === 'dep-query')) {
        ev.preventDefault();
        return pick(pop.index);
      }
      if (pop.numbers && key === 'menu-filter' && !pop.query && /^[1-9]$/.test(ev.key) && items[Number(ev.key) - 1]) {
        ev.preventDefault();
        return pick(Number(ev.key) - 1);
      }
    }
    if (this.held && !(this.busy.quiet && liveFields.includes(key))) return;
    if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
      if (key === 'comment-body') { ev.preventDefault(); return this.act('comment', this.$('[data-mc="comment"]')); }
      if (key === 'desc-body') { ev.preventDefault(); return this.act('desc-save', this.$('[data-mc="desc-save"]')); }
      if (key === 'create-body' || key === 'create-title') { ev.preventDefault(); return this.act('create-submit'); }
    }
    if (ev.key !== 'Enter') return;
    if (key === 'query') {
      ev.preventDefault();
      this.act('search');
    } else if (key === 'title-input') {
      ev.preventDefault();
      this.act('title-save');
    } else if (key === 'create-title') {
      ev.preventDefault();
      this.field('create-body')?.focus();
    } else if (key?.startsWith('ext-') && el.tagName === 'INPUT') {
      ev.preventDefault();
      this.extensionIssue.enter(key, el);
    }
  }

  act(key, el) {
    if (!this.live) return;
    if (key === 'find') return this.finder.out ? this.endSearch() : this.openSearch();
    if (key === 'find-end') return this.endSearch();
    if (openers.includes(key)) this.finder.leave();
    // The extension tab asks on its own: a read in the background holds none of its clicks up.
    if (key.startsWith('extm-') && (!this.busy || this.busy.quiet)) return this.extensionTab.act(key, el);
    if (key.startsWith('ar-') && (!this.busy || this.busy.quiet) && !this.webPrompt) return this.pageAt(el).act(key, el);
    if (this.held && key !== 'stop') {
      if (this.busy.quiet && !quietKey(key) && el?.isConnected) {
        // A background read is under way: run this click as soon as it returns (the latest click wins),
        // and start no further background reads before it.
        this.queued?.el?.classList.remove('mc-queued');
        this.queued = { key, el };
        el.classList.add('mc-queued');
        return;
      }
      if (!this.busy.quiet || !quietKey(key)) return;
      if (key === 'back') this.back();
    }
    if (this.webPrompt) {
      if (!this.webPrompt.cover.contains(el)) return;
      if (key === 'web-close') this.closeWeb();
      else if (key === 'web-go' || key === 'web-copy') return this.followWeb(key);
      return;
    }
    if (key === 'retry-read' || key === 'dismiss-read') {
      const failed = this.failure;
      if (!failed || !failed.visual.layer.contains(el)) return;
      this.dismissFailure(true);
      this.trigger = failed.focus;
      if (key === 'retry-read') return failed.retry();
      return;
    }
    this.dismissFailure();
    if (key.startsWith('ext-')) return this.extensionIssue.act(key, el);
    if (key.startsWith('cli-')) return this.cliAct(key, el);
    const { t, setup, entry, board, selected, detail: d } = this;
    const i = el?.dataset.i;
    const c = this.state?.connections[i];
    switch (key) {
      case 'stop':
        this.feedback.dismiss(false);
        this.help?.hide(true);
        return this.back();
      case 'back':
        this.feedback.dismiss(false);
        return this.back();
      case 'retry': return this.run('state', {}, a => this.accept(a));
      case 'enable': case 'disable': return this.run('toggle', { enabled: key === 'enable' }, a => {
        this.accept(a);
        if (key === 'enable' && this.live && this.state?.enabled && !this.state.connections.length) return this.discover();
      });
      case 'more': return this.toggleMenu('more', el);
      case 'list-toggle': return this.toggleList();
      case 'detail-more': return this.toggleMenu('detail', el);
      case 'view': return this.issueAreas.pick(el);
      case 'quick': return this.issueAreas.ask(this.issueAreas.rows[i]);
      case 'quick-run': return this.issueAreas.run();
      case 'quick-no': return this.closePop(true);
      case 'issues': case 'workspace': {
        const search = key === 'workspace', other = board.search !== search || !!this.viewed;
        if (other) this.detail = null;
        if (search && board.workspace.view) this.standIn();
        this.page = 'issues';
        this.selected = null;
        board.search = search;
        this.render(`[data-mc="${key}"]`);
        if (other && this.words) this.$('.mc-master .mc-scroll').scrollTop = 0; // the same issues in another order
        if (search && !this.words && this.lists && !this.shelf.rows && this.shelf === this.whole) return this.read('list', true);
        return;
      }
      case 'links': case 'settings':
        this.page = key;
        this.selected = null;
        return this.render(key === 'settings' ? '.mc-title' : `[data-mc="${key}"]`);
      case 'cli': return this.goTo('cli');
      case 'task-model': return this.pickModel(el);
      case 'task-permission': return this.permissionMenu(el);
      case 'chat-ask':
        if (el.dataset.when !== this.state.chat) return this.run('chatAsk', { when: el.dataset.when }, a => this.chosen(a));
        return;
      case 'select': case 'remove':
        if (c) return this.run(key, { id: c.id }, a => {
          this.accept(a, key === 'remove' ? 'settings' : 'issues');
          this.message(key === 'remove' ? t('已移除本地连接。', 'Connection removed.') :
            t('已切换连接。', 'Connection selected.'), 'success');
        });
        return;
      case 'connect': return this.discover();
      case 'source': {
        const source = setup?.sources?.[i];
        if (source) return this.discover(source.id);
        return;
      }
      case 'candidate': return this.useCandidate(setup?.scan, i);
      case 'recheck':
        if (c) this.beginSetup({ name: c.name, web: c.web, api: c.api, profile: c.profile, recheck: i });
        return;
      case 'configure':
        if (setup?.probe) return this.editSetup();
        return this.beginSetup({ ...setup?.scan?.picked, manual: true });
      case 'default-profile':
        if (setup.profile === null) setup.profile = setup.namedProfile || '';
        else {
          setup.namedProfile = setup.profile;
          setup.profile = null;
        }
        return this.render('[data-mc="default-profile"]', false);
      case 'pick':
        // Starting another folder selection revokes every earlier handle, even on cancellation.
        setup.pickId = setup.choices = null;
        this.render('[data-mc="pick"]', false);
        return this.run('pick', {}, a => {
          Object.assign(setup, picked(a));
          if (setup.tryPicked && setup.pickId && !setup.web && !setup.api && setup.profile === '' && !setup.name) {
            return this.discover(null, setup.pickId);
          }
          this.render('[data-mc="probe"]', false);
        });
      case 'probe': return this.probe();
      case 'test':
        return this.run('test', { probeId: setup.probe.probeId }, a => {
          setup.identity = { user: a.user, workspaces: a.workspaces };
          setup.workspace = '';
          this.render('[data-field="workspace"]');
        });
      case 'save': {
        const ws = setup.identity.workspaces[setup.workspace];
        if (!ws || !setup.identity.user) return this.invalid('workspace', t('请核对身份并选择工作区。', 'Check your account and choose a workspace.'));
        return this.run('save', { probeId: setup.probe.probeId, workspaceId: ws.id }, a => {
          // The same connection may run another build of the program from here on.
          this.cli = null;
          this.accept(a);
          this.message(t('已保存连接。', 'Connection saved.'), 'success');
        });
      }
      case 'clear-query':
        this.edit('query', '');
        this.render('[data-field="query"]', false);
        if (board.search && this.lists && !this.shelf.rows && this.shelf === this.whole) return this.read('list', true);
        return;
      case 'list': case 'next': case 'refresh-workspace': return this.read(key);
      case 'search': return this.seek(true);
      case 'filter': return this.toggleMenu('filter', el, el.dataset.key);
      case 'filter-clear': return this.sift(el.dataset.key, '');
      case 'fold': {
        const group = this.listGroups?.[i], shut = this.words ? board.sought.folded : board.folded;
        if (!group) return;
        if (!shut.delete(group)) shut.add(group);
        this.paintList();
        return this.$(`[data-mc="fold"][data-i="${i}"]`)?.focus({ preventScroll: true });
      }
      case 'extra': return this.readExtra(el.dataset.extra);
      case 'refresh-issue':
      case 'reload-issue': return this.openDetail(d?.row, true);
      case 'detail': return this.openDetail(this.items()?.[i]);
      case 'reload-discussion': return this.openDetail(d?.row, true);
      case 'manual': case 'bind': case 'start': case 'reload': return this.prepare(key);
      case 'new': case 'existing':
        if (key === 'new' && entry.issue && !entry.issue.mine) return;
        entry.mode = key === 'new' ? 'start' : 'bind';
        this.render(`[data-mc="${key}"]`, false);
        return;
      case 'project': {
        const target = entry.projects[entry.projectId];
        if (!target) return;
        entry.check = null;
        entry.branchIndex = entry.branchFilter = '';
        entry.selectedBranch = null;
        this.render('[data-mc="project"]', false);
        return this.run('project', { projectId: target.id }, a => {
          entry.check = a;
          entry.conflict = '';
          if (!entry.workspace) entry.workspace = a.worktree && a.clean === false ? 'isolated' : 'current';
          this.render('[data-mc="project"]', false);
        });
      }
      case 'current': case 'isolated': case 'reuse':
        if (this.page !== 'prepare' || !entry?.check || (key === 'isolated' && !entry.check.worktree)) return;
        if (key === 'reuse' && !entry.check.branches?.length) return;
        entry.workspace = key;
        this.render(`[data-mc="${key}"]`, false);
        return;
      case 'use-branch': {
        if (this.page !== 'prepare' || entry?.workspace !== 'isolated') return;
        const index = this.matchingBranch();
        if (index < 0) return;
        entry.workspace = 'reuse';
        entry.branchFilter = '';
        return this.selectBranch(String(index));
      }
      case 'branch-ref': {
        if (this.page !== 'prepare' || entry?.workspace !== 'isolated' || !entry.check?.worktree) return;
        const suggested = this.branchSuggestion(entry.references[i]);
        if (!suggested) return;
        const target = this.field('worktreeBranch');
        if (!target) return;
        this.edit('worktreeBranch', suggested);
        target.value = suggested;
        target.focus({ preventScroll: true });
        target.setSelectionRange?.(suggested.length, suggested.length);
        target.scrollIntoView?.({ block: 'nearest' });
        return;
      }
      case 'review': return this.review();
      case 'dispatch': return this.dispatch();
      case 'linked-issue':
        if (this.page !== 'links' || !selected?.issueId || selected.pending || selected.connectionId !== this.active?.id) return;
        return this.openDetail({ id: selected.issueId, key: selected.key, bindingId: selected.id });
      case 'link':
        if (!this.links[i]) return;
        // Back leads to where it was opened from: the issue or its row, or else the list of links.
        this.linkFrom = this.page === 'issues';
        this.page = 'links';
        this.selected = this.links[i];
        this.render('.mc-detail .mc-title');
        return;
      case 'verify-project':
        if (!awaitingProject(selected) && !awaitingReceipt(selected)) return;
        return this.run('verifyProject', { id: selected.id }, a => {
          this.accept(a, 'links', selected.id);
          if (this.selected?.placement?.project === 'verified' && this.selected.placement.cwd === 'root') {
            this.message(t('已核实项目和启动目录。', 'Project and startup folder verified.'), 'success');
          }
        });
      case 'unbind':
        return this.run('unbind', { id: selected.id }, a => {
          this.accept(a, 'links');
          this.message(selected.pending ? t('已移除本地记录。', 'Local record removed.') :
            this.projectGroup ? t('已解除绑定，原会话和本地需求已保留。', 'Unlinked. Chat and local requirements kept.') : t('已解除绑定，原会话已保留。', 'Unlinked. The chat is kept.'), 'success');
        });
      case 'open': case 'open-link': {
        const binding = key === 'open' ? selected : this.links[i];
        if (!binding?.taskId) return;
        const fromList = !!el.closest('.mc-master');
        return this.run('open', { binding, fromList }, () => el.focus({ preventScroll: true }), async () => ({
          ok: await this.openTask(binding.taskId), error: 'TARGET_UNAVAILABLE',
        }));
      }
      case 'group': {
        if (!selected?.taskId || selected.pending) return;
        const { alias, taskId } = selected;
        return this.run('group', {}, () => {
          this.message(t('已加入本地需求。', 'Added to local requirements.'), 'success');
          el.focus({ preventScroll: true });
        }, async () => ({ ok: await this.projectGroup({ taskId, alias }), error: 'GROUP_UNAVAILABLE' }));
      }
      case 'comment': return this.postComment();
      case 'copy': return this.copy();
      case 'copy-id': return this.copyIssue();
      case 'copy-reference': {
        if (this.page !== 'issues' || !d) return;
        const ref = issueReferences(d.issue)[i];
        const value = el.dataset.ref === 'id' ? ref?.id : ref?.key;
        if (value) return this.copyIssue(value, t('关联编号已复制。', 'External ID copied.'));
        return;
      }
      case 'copy-link': return d && this.copyIssue(this.issueAddress(), t('链接已复制。', 'Link copied.'));
      case 'copy-branch': return d && this.copyIssue(this.branchName(), t('分支名已复制。', 'Branch name copied.'));
      case 'external': return this.previewWeb(el);
      case 'earlier':
        if (!d?.comments) return;
        d.limit = (d.limit || 12) + 12;
        return this.render(d.limit < mcThreads(d.comments).length ? '[data-mc="earlier"]' : '.mc-thread', false);
      case 'prop': return this.toggleMenu('field', el, el.dataset.key);
      case 'menu-pick': return this.pick(Number(i), true);
      case 'assign-start': case 'assign-only': return this.assign(key === 'assign-start');
      case 'date': return this.pickDate(el.dataset.key);
      case 'title-edit':
        if (!this.canEdit('title')) return;
        d.titleDraft = d.issue.title;
        return this.render('[data-field="title-input"]', false);
      case 'title-cancel':
        if (d) delete d.titleDraft;
        return this.render('[data-mc="title-edit"]', false);
      case 'title-save': return this.saveTitle();
      case 'undo': return this.undo();
      case 'undo-close':
        if (d) d.undo = null;
        clearTimeout(this.undoTimer);
        this.$('.mc-undo')?.remove();
        return this.find('.mc-detail .mc-title')?.focus({ preventScroll: true });
      case 'tl-mode':
        if (!d || !['all', 'comments'].includes(el.dataset.mode) || this.tlMode === el.dataset.mode) return;
        this.tlMode = el.dataset.mode;
        delete d.activityError;
        this.paintDiscussion(`[data-mc="tl-mode"][data-mode="${this.tlMode}"]`);
        return this.loadActivity();
      case 'thread-open': case 'thread-close':
        if (!d?.comments?.[i]) return;
        if (key === 'thread-open') d.open.add(Number(i));
        else d.open.delete(Number(i));
        return this.paintDiscussion(`[data-mc="${key === 'thread-open' ? 'thread-close' : 'thread-open'}"][data-i="${i}"]`);
      case 'reply': return this.replyTo(Number(i));
      case 'reply-cancel': {
        const s = d && this.composers.get(d.issue.id);
        if (s) s.replyTo = null;
        return this.paintDock(true);
      }
      case 'comment-copy': return this.copyComment(Number(i));
      case 'comment-more': return this.toggleMenu('comment', el, Number(i));
      case 'comment-delete-ask':
        if (!d?.comments?.[i]?.mine) return;
        d.confirmDelete = Number(i);
        return this.render('[data-mc="comment-delete-cancel"]', false);
      case 'comment-delete-cancel': {
        const at = d?.confirmDelete;
        if (at === undefined) return;
        delete d.confirmDelete;
        return this.render(`[data-mc="comment-copy"][data-i="${at}"]`, false);
      }
      case 'comment-delete': return this.commentState(Number(i), 'delete');
      case 'comment-state': return this.commentState(Number(i), el.dataset.action);
      case 'mention-open': return this.openMention();
      case 'mention-pick': return this.pick(Number(i));
      case 'props-toggle':
        this.propsOpen = !this.propsOpen;
        return this.render('[data-mc="props-toggle"]', false);
      case 'open-child': {
        const kid = this.children()?.[i];
        return kid && this.openDetail(this.knownRow(kid.id) || { id: kid.id, key: kid.key });
      }
      case 'open-mention-issue':
        return this.page === 'area' ? this.areas.do({ issue: { id: el.dataset.id, key: el.textContent.trim().replace(/^@/, '') } }, el) : this.openMentionIssue(el);
      case 'dep-open': {
        const row = this.dependencyRow(el.dataset.key, Number(i));
        if (row) return this.openDetail(this.knownRow(row.id) || { id: row.id, key: row.key });
        return;
      }
      case 'dep-add': return this.toggleMenu('dep', el);
      case 'dep-pick': return this.pick(Number(i));
      case 'dep-remove-ask':
        if (!d || !this.removable(Number(i)) || !this.canEdit('blockers')) return;
        d.confirmDep = Number(i);
        return this.render('[data-mc="dep-remove-cancel"]', false);
      case 'dep-remove-cancel': {
        const at = d?.confirmDep;
        if (at === undefined) return;
        delete d.confirmDep;
        return this.render(`[data-mc="dep-remove-ask"][data-i="${at}"]`, false);
      }
      case 'dep-remove': {
        const row = this.removable(Number(i));
        if (row && d?.confirmDep === Number(i)) return this.blocker('remove', row);
        return;
      }
      case 'subs-pick': return this.toggleMenu('subs', el);
      case 'subscribe-me': return d && this.subscribe(this.following(d) ? 'remove' : 'add', null);
      case 'prop-edit': return this.editProperty(el, Number(i));
      case 'prop-save': return this.saveProperty(false);
      case 'prop-clear': return this.saveProperty(true);
      case 'props-more':
        this.propsMore = !this.propsMore;
        return this.render('[data-mc="props-more"]', false);
      case 'runs-refresh': return this.readRuns();
      case 'runs-open': return this.openDrawer();
      case 'runs-close': return this.closeDrawer();
      case 'runs-back': return this.drawerBack();
      case 'runs-reload': return this.drawer && this.drawer.run !== null ? this.readLog(this.drawer.run, true) : this.readRuns();
      case 'run-open': return this.openRun(Number(i));
      case 'run-more': return this.drawer && this.drawer.run !== null ? this.readLog(this.drawer.run, true) : undefined;
      case 'rerun': return this.rerun();
      case 'run-cancel-ask': case 'run-cancel-keep': {
        const entry = d && this.runData.get(d.issue.id);
        if (!entry?.runs?.[0] || !this.caps.cancelRun) return;
        entry.confirm = key === 'run-cancel-ask';
        return this.paintRuns(key === 'run-cancel-ask' ? '[data-mc="run-cancel-keep"]' : '[data-mc="run-cancel-ask"]');
      }
      case 'run-cancel': return this.cancelRun();
      case 'desc-edit': return this.editDescription();
      case 'desc-hidden': return this.message(this.t(...errors.HIDDEN_TEXT), 'info', 'detail');
      case 'desc-save': return this.saveDescription();
      case 'desc-cancel': return this.cancelDescription();
      case 'desc-keep': return this.keepDescription();
      case 'desc-discard':
        if (d) this.descDrafts.delete(d.issue.id);
        return this.render('[data-mc="desc-edit"]', false);
      case 'desc-mention': return this.openMention('desc-body');
      case 'create': case 'create-sub': return this.openCreate(key === 'create-sub');
      case 'create-cancel': return this.closeCreate();
      case 'create-prop': return this.toggleMenu('create', el, el.dataset.key);
      case 'create-submit': return this.submitCreate();
    }
  }

  validEdit(key, value) {
    const text = String(value).trim();
    if (key === 'worktreeBranch') return !!checkoutName(value, this.entry.check?.worktreeSuffix) && !this.branchConflict(value);
    if (key === 'query') return !text.startsWith('-');
    if (key === 'web' || key === 'api') return validOrigin(text);
    if (key === 'profile') return validProfile(text);
    return !!text;
  }

  clearInvalid() {
    const current = this.invalidField;
    if (!current) return;
    current.field.removeAttribute('aria-invalid');
    current.field.removeAttribute('aria-describedby');
    current.message.remove();
    this.invalidField = null;
  }

  invalid(key, text) {
    this.clearInvalid();
    const field = key === 'pick' ? this.$('[data-mc="pick"]') : this.field(key);
    const slot = field?.closest('.mc-field, .mc-find-field, .mc-picker, .mc-create-main, .mc-title-row, .mc-desc-editing');
    if (!slot) return this.message(text, 'warn');
    const message = this.root.ownerDocument.createElement('span');
    message.id = 'mc-invalid-' + key;
    message.className = 'mc-field-error' + (key === 'query' ? ' mc-query-error' : '');
    message.setAttribute('role', 'alert');
    message.textContent = text;
    slot.append(message);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', message.id);
    this.invalidField = { key, field, message };
    this.feedback.clear(() => field.focus({ preventScroll: true }));
    field.focus({ preventScroll: true });
    slot.scrollIntoView?.({ block: 'nearest' });
  }

  beginSetup(fields = {}, focus = '[data-field="name"]') {
    this.setup = { from: this.setup?.from || this.page, name: '', web: '', api: '', profile: '', ...fields };
    this.page = 'connect';
    this.render(focus);
  }

  editSetup(repick = false) {
    const { name, web, api, profile, recheck, namedProfile, manual } = this.setup;
    this.beginSetup({ name, web, api, profile, recheck, namedProfile, manual, ...(!repick && picked(this.setup)) },
      repick ? '[data-mc="pick"]' : '[data-field="name"]');
  }

  cancelDiscovery() {
    if (this.setup) {
      this.page = this.setup.from;
      this.setup = null;
      this.render('[data-mc="connect"]');
    } else this.$('[data-mc="connect"]')?.focus({ preventScroll: true });
    this.message(this.t('已停止查找。可手动配置连接或手工登记会话。', 'Discovery stopped. You can set up a connection or enter a task manually.'));
  }

  discover(sourceId, pickId) {
    if (!this.state?.enabled) return;
    const t = this.t;
    return this.run('detect', sourceId ? { sourceId } : pickId ? { pickId } : {}, a => {
      const { sources, candidates, version, fingerprint, capabilities, missing, extraCommands, partial } = a;
      if (sources) return this.beginSetup({ sources }, '.mc-title');
      const scan = { picked: picked(a), report: { version, fingerprint, capabilities, missing, extraCommands, partial }, candidates };
      if (scan.candidates.length > 1) return this.beginSetup({ scan }, '.mc-title');
      if (scan.candidates.length) return this.useCandidate(scan, 0);
      this.beginSetup({ ...scan.picked, tryPicked: !scan.picked.pickId }, scan.picked.pickId ? '[data-field="name"]' : '[data-mc="pick"]');
      this.invalid(scan.picked.pickId ? 'name' : 'pick', scan.picked.pickId ?
        t('已找到程序，未读到连接。请填写连接信息。', 'CLI found. No connection settings were found. Enter them below.') :
        t('未找到本机 Multica 程序。请先选择程序所在目录，继续自动查找地址。', 'Multica was not found. Choose its folder to detect the addresses.'));
    });
  }

  useCandidate(scan, index) {
    const candidate = scan?.candidates[index];
    if (!candidate) return;
    const { probeId, ...fields } = candidate;
    const probe = probeId ? { ...scan.report, probeId } : null;
    const choices = scan.candidates.length > 1 ? scan : null;
    const missing = Object.keys(fields).find(k => fields[k] === '');
    this.beginSetup({ ...fields, ...scan.picked, choices, index, probe, detected: true },
      probe ? '.mc-title' : `[data-field="${missing || 'name'}"]`);
    if (!probe) {
      this.invalid(missing || 'name', this.t('已填入找到的内容。请补全连接信息并检查。', 'Found settings filled in. Complete the details and check the CLI.'));
    }
  }

  probe() {
    const { t, setup } = this;
    const data = { pickId: setup.pickId };
    for (const k of ['name', 'web', 'api', 'profile']) {
      if (k === 'profile' && setup[k] === null) {
        data[k] = null;
        continue;
      }
      const value = data[k] = typeof setup[k] === 'string' ? setup[k].trim() : '';
      if (!value) return this.invalid(k, t('请补全连接信息。', 'Complete the connection details.'));
      if ((k === 'web' || k === 'api') && !validOrigin(value)) return this.invalid(k,
        t('请填写带 HTTPS 协议的域名，不含路径、用户名和参数。', 'Use an HTTPS origin without a path, user name or parameters.'));
    }
    if (data.profile !== null && !validProfile(data.profile)) {
      return this.invalid('profile', t('请填已有配置名，以字母或数字开头，可含点、下划线和短横线。', 'Start with a letter or digit. Use letters, digits, single dots, underscores or hyphens.'));
    }
    if (!data.pickId) return this.invalid('pick', t('请先选择 CLI 所在目录。', 'Choose the CLI folder first.'));
    setup.choices = null;
    setup.detected = false;
    return this.run('probe', data, a => {
      setup.probe = a;
      this.render('.mc-title');
    });
  }

  // ── The list of issues: what it is made of, and what is read of it when ──
  //
  // Words in the search field look through everything, whichever tab is on show: at once through the issues read so far, by
  // key and title, and after a short pause the program searches the whole workspace, finished issues included. The tab only
  // decides what comes first: in 「我的」 one's own issues do.
  //
  // The filters narrow whatever is listed. Without words the program is asked for the list they make, as far as it has the
  // options, so that this list is complete. What a search found is narrowed here, because no program searches by a state
  // or a priority. The line over the list then says how many the filters hide, so that nobody takes one of those for an
  // issue that does not exist.

  get words() { return this.board.query.trim(); }

  /** The list of the tab on show, whole. */
  get whole() { return this.board.search ? this.board.workspace : this.board; }

  /** The saved view that stands in the place of the whole workspace (../areas/issues.js). Words look through everything from there as well. */
  get viewed() { return (this.board.search && this.board.workspace.view) || null; }

  /** Puts the list of a view in that place, or the whole workspace again. */
  standIn(view) { this.board.workspace = { ...emptyList(true), ...(view && { view }) }; }

  /** The name by which it is kept how far the list was scrolled. */
  get placeKey() { return this.words ? 'found' : this.board.search ? 'workspace' : 'list'; }

  /** Whether this program can list it. */
  get lists() { return !!(this.board.search ? this.caps.browse : this.caps.list); }

  /** The filters the program is asked for, as the request has them. Any other one looks at what was read, and all do in a view. */
  get asked() {
    const { filters: { status, priority, project }, takes } = this.board, has = (key, ok) => ok && !this.viewed && !!takes?.includes(key);
    return { ...(has('status', status === 'open' || filterWord(status)) && { status: status === 'open' ? status : [status] }),
      ...(has('priority', filterWord(priority)) && { priority }), ...(has('project', PROJECT.test(project)) && { project }) };
  }

  /** The list on show: the tab's own, or the one the program makes of it by the filters. */
  get shelf() {
    const { board: b, whole, asked } = this, key = JSON.stringify([b.search, asked]);
    if (!Object.keys(asked).length) return whole;
    if (!b.sifted.has(key)) keep(b.sifted, key, { ...emptyList(b.search), asked }, SIFTED);
    return b.sifted.get(key);
  }

  /** Every list that was read. An issue is one and the same object in all of them. */
  shelves() {
    const b = this.board;
    return [b, b.workspace, ...b.sifted.values(), ...b.found.values(), b.hit].filter(list => list?.rows);
  }

  // The rows the list is drawn from: the list on show, and while there are words whatever else was read or found so far. A
  // row is known by its place among them.
  items() {
    const { board: b, shelf, whole } = this;
    if (!this.words) return shelf.rows || whole.rows || (shelf === whole ? null : b.rows);
    return unique([shelf, whole, ...this.shelves()].flatMap(({ rows }) => rows || []));
  }

  knownRow(id) {
    for (const { rows } of this.shelves()) {
      const row = rows.find(r => r.id === id);
      if (row) return row;
    }
    return null;
  }

  // Rows as the program has them. What was read before learns of them, unless that is newer. An issue that changed may lack
  // what it had before, somebody it is given to for one.
  learn(items) {
    const known = new Map(this.shelves().flatMap(({ rows }) => rows.map(r => [r.id, r])));
    return items.map(r => {
      const old = known.get(r.id), before = Date.parse(old?.updated), now = Date.parse(r.updated);
      if (!old || before > now) return old || r;
      if (before !== now) for (const key of Object.keys(old)) if (!(key in r)) delete old[key];
      return Object.assign(old, r);
    });
  }

  // An answer in its list, `on` as its next page. False when it is the last page once more: a program that sends the same
  // again and again has no others.
  take(list, a, on) {
    const { board: b } = this, rows = this.learn(a.items), last = rows.map(r => r.id).join(), repeated = a.hasMore === true &&
      (last === (on ? list.last : '') || !Number.isSafeInteger(a.nextOffset) || a.nextOffset <= (on ? list.next : 0));
    if (!on) Object.assign(list, { rows: [], cut: a.cut === true, at: Number.isFinite(a.cachedAt) ? a.cachedAt : Date.now(), cached: Number.isFinite(a.cachedAt), most: ROWS, turns: 0 });
    if (!on && list === b) b.waits = '';
    const next = a.hasMore && !repeated ? a.nextOffset : null;
    Object.assign(list, { rows: unique(list.rows.concat(rows)), next, total: next !== null && Number.isSafeInteger(a.total) ? a.total : null, last, failed: '' });
    b.takes ??= a.filters || null;
    return !repeated;
  }

  // How a page of a list is asked for.
  pageOf(list, offset) { return { offset, ...(list.scope && { scope: list.scope }), ...list.asked }; }

  // Asked for with a press: the list from its beginning, what the words find once more, or the next rows where they do not
  // come by themselves.
  read(key, onEntry = false) {
    const { board: b, caps, shelf, words } = this, on = key === 'next', searched = !!words && !!caps.search;
    if (searched && !on) return this.seek(true, true);
    if (searched ? !this.goesOn && !this.stuck : !this.lists) return;
    const offset = on ? shelf.next : 0, before = searched ? this.items().length : shelf.rows?.length || 0;
    const came = () => {
      this.paintList();
      const first = [...this.content.querySelectorAll('[data-mc="detail"]')].find(el => Number(el.dataset.i) >= before && !el.disabled);
      this.focusOn(first || this.$('[data-mc="next"]'));
      this.tellPlace();
    };
    if (searched) return this.run('search', { connectionId: this.active.id, ...this.askOf(words, true) }, a => {
      this.takeHit(words, a, true);
      came();
    });
    if (offset === null) return;
    // What else was read may be as old as what is looked at now, and so may the list of the views.
    if (!on && !onEntry) {
      b.found.clear();
      for (const [k, list] of b.sifted) if (list !== shelf) b.sifted.delete(k);
      this.areas.state.views.old = true;
    }
    const { view } = shelf;
    return this.run('list', { connectionId: this.active.id, ...this.pageOf(shelf, offset), ...(onEntry && { preferCache: true }) }, a => {
      if (!on && !view) b.takes = null; // the program may be another one by now
      const more = this.take(shelf, a, on);
      if (on) {
        shelf.turns = 0;
        came();
      } else {
        this.detail = null;
        this.render(onEntry ? `[data-mc="${view ? 'view' : b.search ? 'workspace' : 'issues'}"]` : key === 'refresh-workspace' ? '[data-field="query"]' : '[data-mc="list"]', false);
        this.$('.mc-master .mc-scroll').scrollTop = 0;
      }
      if (!more) this.sameAgain();
    }, view && (() => this.issueAreas.list(view, !onEntry)));
  }

  sameAgain() {
    this.message(this.t('没有读到新的任务。已停止翻页，请刷新列表。', 'No new issues on this page. Refresh the list to continue.'), 'info', 'list');
  }

  // Another filter makes another list, which is looked at from its beginning. One made a while ago is asked for anew.
  sift(key, value) {
    const { board: b } = this;
    if (key && !Object.hasOwn(b.filters, key)) return;
    b.filters = key ? { ...b.filters, [key]: value } : { status: '', priority: '', project: '' };
    for (const [k, { at }] of b.sifted) if (Date.now() - at > FOUND_MS) b.sifted.delete(k);
    b.sought.most = ROWS;
    this.render(key ? `[data-mc="filter"][data-key="${key}"]` : '[data-mc="filter"]', false);
    const scroll = this.$('.mc-master .mc-scroll');
    if (scroll) scroll.scrollTop = 0;
    if (!this.words && this.lists && this.shelf === this.whole && !this.whole.rows) return this.read('list', true);
  }

  // ── Searched as one types ──

  // The words in the field are other ones, or `now` somebody pressed Enter. What is known of them shows at once, and what was
  // found for the ones before stays until the program has answered. It is asked after a short pause, or now, unless it said
  // it a moment ago (`fresh`: all the same). A letter alone waits for Enter.
  seek(now = false, fresh = false) {
    const { board: b, words, caps } = this, answer = b.found.get(words), hit = !fresh && answer && Date.now() - answer.at < FOUND_MS ? answer : null;
    clearTimeout(this.seekTimer);
    if (now && caps.search && words.startsWith('-')) return this.invalid('query', this.t('首字符不能是短横线。', 'A search cannot start with a hyphen.'));
    const asks = !!words && !!caps.search && !hit && !words.startsWith('-') && (now || !LETTER.test(words));
    Object.assign(b, { lost: null, due: asks ? { words, fresh, ready: now } : null, ...(asks ? {} : { hit }) });
    if (asks && !now) {
      const { due } = b;
      this.seekTimer = setTimeout(() => {
        due.ready = true;
        this.readOn();
      }, SEEK_MS);
    }
    this.paintList();
    if (now) this.readOn();
  }

  // How words are searched for. `more`: as many as the program finds at once, for whoever comes to the end of the first ones.
  askOf(words, more = false) { return { query: words, closed: true, ...(more && { more }), ...(!this.board.due?.fresh && { preferCache: true }) }; }

  lookUp(words, more = false) {
    const { board: b } = this, shown = b.hit;
    return this.quietly('search', this.askOf(words, more), a => {
      if (b.due?.words === words) b.due = null;
      if (a.ok) this.takeHit(words, a, more);
      else if (more) shown.failed = this.errorText(a.error);
      else if (this.words === words) Object.assign(b, { hit: null, lost: { words, said: this.errorText(a.error) } });
    }, words);
  }

  // What was found for `words`. Somebody may have typed other ones by now: then it is there until those are answered.
  takeHit(words, a, full) {
    const { board: b } = this, here = this.words;
    const hit = { words, rows: this.learn(a.items), total: Number.isSafeInteger(a.total) ? a.total : null, more: a.truncated === true, full, failed: '', open: a.closed === false, at: Date.now() };
    keep(b.found, words, hit, FOUND);
    if (here && (here === words || b.hit?.words !== here)) b.hit = hit;
  }

  // ── Reading on, one thing after another, while somebody looks ──

  /** Reads what the list on show lacks next. Called when it was drawn, when its end came near and when the line is free. True when something was begun. */
  readOn() {
    const { board: b, words, shelf, busy } = this, { due, hit } = b, doc = this.root.ownerDocument;
    if (!this.live || !this.shown || !this.active || this.page !== 'issues' || this.held || this.queued || this.failure) return false;
    const searched = !!words && !!this.caps.search, seeks = !!due?.ready && busy?.about !== due.words;
    const sifts = !searched && this.lists && shelf !== this.whole && !shelf.rows && !shelf.failed && busy?.about !== shelf;
    // Other words or another filter take the place of what is under way. Everything else waits for its turn.
    if (busy && !seeks && !sifts) return false;
    if (doc.visibilityState === 'hidden') {
      this.areas.sleep(doc);
      return false;
    }
    if (seeks) return this.lookUp(due.words);
    if (sifts) return this.readPage(shelf);
    if (this.near && this.goesOn) return searched ? this.lookUp(hit.words, true) : this.readPage(shelf);
    return !this.detail && !searched && this.readWaiting();
  }

  /** Whether more comes by itself once the end of what is listed is near. */
  get goesOn() {
    const { board: { hit }, words, shelf } = this;
    if (words && this.caps.search) return hit?.words === words && hit.more && !hit.full && !hit.failed;
    return this.lists && !!shelf.rows && shelf.next !== null && !shelf.failed && shelf.turns < PAGES;
  }

  /** Why what is listed did not go on, '' as long as it does. */
  get stuck() {
    const { board: { hit }, words, shelf } = this;
    return words && this.caps.search ? (hit?.words === words && hit.failed) || '' : shelf.failed;
  }

  // The next page of a list, or the first one of a list by filters.
  readPage(list) {
    const { board: b } = this, on = !!list.rows;
    list.turns++;
    return this.quietly('list', { ...this.pageOf(list, on ? list.next : 0), preferCache: true }, a => {
      if (a.ok) {
        if (!this.take(list, a, on)) this.sameAgain();
      } else if (a.error === 'CLI_UNSUPPORTED' && list.asked) b.takes = []; // it has the option and does not go by it
      else list.failed = this.errorText(a.error);
    }, list);
  }

  // Those that wait for the owner may stand further down in a long list than anybody scrolled. They are asked for by
  // themselves, once after its first page, for the list and for the numbers of the rail and the handle.
  readWaiting() {
    const { board: b } = this;
    if (b.waits || !b.rows || b.next === null || !this.caps.list || !b.takes?.includes('status')) return false;
    return this.quietly('list', { offset: 0, status: [...issueWaits], more: true, preferCache: true }, a => {
      b.waits = !a.ok ? 'failed' : a.hasMore ? 'some' : 'all';
      if (a.ok) b.rows = unique(b.rows.concat(this.learn(a.items)));
    });
  }

  // A request nobody waits for. A lost sign-in goes the panel's way, any other failure is the list's to tell. What came is
  // drawn into the list and the numbers, and nothing else of the page is touched: somebody may be typing.
  quietly(op, payload, take, about = '') {
    const { board, active } = this;
    this.run(op, payload, ({ answer }) => {
      if (board !== this.board) return;
      take(answer);
      this.paintList();
      this.tellPlace();
      this.afterDetail();
    }, async () => {
      let answer;
      try { answer = await this.request(op, { connectionId: active.id, ...payload }); } catch { /* No answer is an unknown one. */ }
      answer ||= { ok: false, error: 'UNKNOWN' };
      return answer.ok !== true && (multicaAccessLost(answer.error) || ['DISABLED', 'NOT_MINE'].includes(answer.error)) ? answer : { ok: true, answer };
    }, { quiet: true, about });
    return true;
  }

  // After whatever a drawing was part of: an issue somebody asked for goes first.
  readSoon() {
    this.soon ||= setTimeout(() => {
      this.soon = 0;
      if (!this.readOn()) this.areas.next();
    }, 0);
  }

  /** Whether this page can tell what is in sight. Where it cannot, all rows are drawn and a button leads on. */
  get sighted() { return !!this.root.ownerDocument.defaultView?.IntersectionObserver; }

  // The end of the list is looked out for as long as something comes after it, and anew after each drawing: that tells
  // whether the rows that came were enough.
  watchEnd(on) {
    const mark = this.$('.mc-near');
    this.near = false;
    this.eye?.disconnect();
    this.eye = null;
    if (mark) mark.hidden = !on;
    if (!mark || !on || !this.sighted) return;
    this.eye = new this.root.ownerDocument.defaultView.IntersectionObserver(entries => this.seesEnd(entries));
    this.eye.observe(mark);
  }

  seesEnd(entries) {
    if (!this.live || this.page !== 'issues') return;
    this.near = entries.at(-1).isIntersecting;
    if (!this.near) this.shelf.turns = 0; // the rows that came were enough, the next ones are asked for by scrolling
    else if (this.undrawn) {
      this.extent.most += ROWS;
      this.paintList();
    } else this.readOn();
  }

  /** How much is drawn of what is on show. */
  get extent() { return this.words ? this.board.sought : this.shelf.rows ? this.shelf : this.whole; }

  prepare(key) {
    const issue = key === 'manual' ? null : key === 'reload' ? this.entry.issue : this.detail?.issue;
    if (issue && ((key === 'start' && !issue.mine) || this.forIssue(issue.id))) return;
    if (key !== 'manual' && key !== 'reload' && !issue) return;
    this.run('targets', {}, a => {
      const { tasks, projects } = a;
      if (key === 'manual' && this.setup) {
        this.page = this.setup.from;
        this.setup = null;
      }
      const prior = key === 'reload' ? this.entry : issue && issue.id === this.staleDraft?.id ? this.staleDraft : null;
      this.staleDraft = null;
      const references = issueReferences(issue);
      if (issue && !references.some(r => this.branchSuggestion(r))) references.push({ source: 'Multica', id: '', key: issue.key, fallback: true });
      this.entry = {
        from: prior?.from || this.page, issue, tasks, projects, alias: prior?.alias || '', text: prior?.text || '',
        references, workspace: '', worktreeBranch: prior?.worktreeBranch || '', branchFilter: '', branchIndex: '', selectedBranch: null,
        taskId: '', projectId: '', check: null, mode: prior?.mode || (key === 'start' || (key === 'manual' && !tasks.length) ? 'start' : 'bind'),
      };
      this.page = 'prepare';
      this.render('[data-field="alias"]');
    });
  }

  review() {
    const { t, entry: e } = this;
    if (!e.alias.trim()) return this.invalid('alias', t('请给会话起一个本地代号。', 'Choose a local alias for the task.'));
    const start = e.mode === 'start';
    if (!start && !e.tasks[e.taskId]) return this.invalid('taskId', t('请选择已有会话。', 'Select a task.'));
    if (start) {
      if (!e.projects[e.projectId]) return this.invalid('projectId', t('请选择本机项目。', 'Select a local project.'));
      if (!projectReady(e)) return this.invalid('projectId', t('请先核对分支和工作区。', 'Check the branch and working tree first.'));
      if (e.workspace === 'isolated') {
        if (!worktreeName(e.worktreeBranch)) return this.invalid('worktreeBranch', t(...errors.BRANCH_INVALID));
        if (!checkoutPath(e)) return this.invalid('worktreeBranch', t('无法生成工作树路径。请缩短分支名或重新检查项目。', 'Unable to build a worktree path. Shorten the branch name or recheck the project.'));
        if (this.branchConflict(e.worktreeBranch)) {
          return this.invalid('worktreeBranch', t(...errors.BRANCH_EXISTS));
        }
      }
      if (!e.text.trim()) return this.invalid('text', t('请写下要发给 Cindy 的指令。', 'Write your instruction for Cindy.'));
    }
    this.page = 'confirm';
    this.render('.mc-bottom [data-mc="back"]');
  }

  dispatch() {
    const e = this.entry;
    if (this.page !== 'confirm' || !e) return;
    const payload = { alias: e.alias.trim() };
    if (e.issue) {
      if ((e.mode === 'start' && !e.issue.mine) || !this.active || this.forIssue(e.issue.id)) return;
      payload.connectionId = this.active.id;
      payload.issueId = e.issue.id;
    }
    if (e.mode === 'start') {
      if (!projectReady(e) || !e.projects[e.projectId]) return;
      if (e.workspace === 'isolated') {
        if (!checkoutPath(e) || this.branchConflict(e.worktreeBranch)) return;
        payload.worktreeBranch = e.worktreeBranch;
      }
      payload.projectId = e.projects[e.projectId].id;
      if (e.workspace === 'reuse') payload.branchId = e.selectedBranch.id;
      payload.branch = e.workspace === 'reuse' ? e.selectedBranch.branch : e.check.branch;
      payload.text = e.text.trim();
      // What was on show: another window may have chosen something else meanwhile.
      const { route, permission } = this.state.task;
      Object.assign(payload, { permission, ...(route && { route }) });
    } else payload.taskId = e.tasks[e.taskId].id;
    this.run(e.mode, payload, a => {
      this.accept(a, 'links', a.binding?.id);
      if (this.live && a.newEdits) return this.message(this.t('已投递。核对期间出现未提交改动，已提醒 Cindy 保留。',
        'Sent. Uncommitted changes appeared during confirmation. Cindy was instructed to preserve them.'), 'warn', 'detail');
      if (this.live && this.projectGroup && a.binding?.issueId && !a.binding.pending && !this.grouped(a.binding.taskId)) {
        return this.message(this.t('绑定已保存，本地需求未添加。请核对容量后点「加入本地需求」。',
          'Link saved. Check the local limit, then choose Add to local requirements.'), 'warn', 'detail');
      }
      if (this.live) this.message(a.binding?.placement?.project === 'verified' && a.binding?.placement?.cwd === 'root' ?
        this.t('已接收，项目和启动目录已核实。', 'Accepted. Project and startup folder verified.') :
        e.mode === 'start' ? this.t('已投递，打开会话可查看进度。', 'Sent. Open the chat to follow its progress.') :
        this.t('已绑定会话，未发送指令。', 'Task linked. No instruction sent.'), 'success');
    });
  }

  note() {
    const id = this.selected.id;
    if (!this.notes.has(id)) this.notes.set(id, { kind: 0, text: '' });
    return this.notes.get(id);
  }

  syncDraft() {
    const { kind, text } = this.note();
    const template = drafts[kind];
    const value = text.trim().replace(/^(?:\[Cindy\]\s*)+/i, '');
    this.field('draft').placeholder = this.t(...template.slice(2));
    this.field('preview').value = `[Cindy] ${this.t(...template)}${value ? ' · ' + value : ''}`;
    this.$('[data-mc="copy"]').disabled = !value;
    this.syncComment();
  }

  canComment() {
    const caps = this.caps;
    return !!(caps.commentStdin && caps.comments && caps.get);
  }

  commentTarget() {
    if (!this.canComment()) return;
    if (this.page === 'links') {
      const s = this.selected;
      if (s?.pending || !s?.issueId || s.connectionId !== this.active.id) return;
      return s.issueId;
    }
    if (this.page === 'issues' && this.detail && !this.detail.locked) return this.detail.issue.id;
  }

  // Kept for the visit, so a comment begun is still there on the way back. An empty one goes with its issue.
  composer(id) {
    if (!this.composers.has(id)) {
      for (const [other, s] of this.composers) if (!s.text && !s.replyTo) this.composers.delete(other);
      this.composers.set(id, emptyComposer());
    }
    return this.composers.get(id);
  }

  commentBody() {
    if (this.page !== 'links') {
      const s = this.detail && this.composers.get(this.detail.issue.id);
      return s ? composeBody(s.text, s.mentions) : '';
    }
    return this.$('[data-mc="copy"]')?.disabled ? '' : this.field('preview')?.value || '';
  }

  syncComment() {
    const send = this.$('[data-mc="comment"]');
    if (!send) return;
    const body = this.commentBody();
    const limit = this.page === 'links' ? 2000 : COMMENT_MAX;
    send.disabled = !body.trim() || body.length > limit;
    const note = this.$('.mc-comment-limit');
    if (note) note.hidden = body.length <= limit;
  }

  postComment() {
    const issueId = this.commentTarget();
    const body = this.commentBody();
    const linked = this.page === 'links';
    if (!issueId || this.commentChecks.has(issueId) || !body.trim() || body.length > (linked ? 2000 : COMMENT_MAX)) return;
    const { t } = this;
    const s = !linked && this.composers.get(issueId);
    const parent = s?.replyTo?.id;
    const payload = { connectionId: this.active.id, issueId, body };
    if (parent) payload.parentId = parent;
    return this.run('comment', payload, a => {
      if (linked) this.note().text = '';
      else this.composers.delete(issueId);
      const d = this.detail;
      if (d?.issue.id === issueId) {
        delete d.cachedAt;
        delete d.threadError;
        const posted = a.comment && typeof a.comment === 'object' ? { ...a.comment } :
          { author: this.active.user, kind: 'member', body, mine: true, created: new Date().toISOString() };
        posted.id ||= a.commentId;
        if (parent && !posted.parentId) posted.parentId = parent;
        d.comments = [...(d.comments || []), posted];
        d.commentCount = Math.max(d.comments.length, (d.commentCount || 0) + 1);
      }
      this.render(linked ? '[data-field="draft"]' : '[data-field="comment-body"]', false);
      if (!linked) this.$('.mc-detail .mc-scroll')?.scrollTo?.({ top: 1e6 });
      this.message(t('评论已发送。', 'Comment posted.'), 'success', 'detail');
    });
  }

  replyTo(i) {
    const d = this.detail, x = d?.comments?.[i];
    if (!x?.id || !this.caps.reply || !this.commentTarget() || this.commentChecks.has(d.issue.id)) return;
    const s = this.composer(d.issue.id);
    s.replyTo = { id: x.id, author: x.author || this.t('未知作者', 'Unknown author'), excerpt: excerpt(x.body) };
    this.paintDock(true);
  }

  // Resolve, reopen and delete act on one comment of the displayed issue. Delete asks inline first.
  commentState(i, action) {
    const d = this.detail, x = d?.comments?.[i], c = this.active;
    const allowed = action === 'delete' ? x?.mine && this.caps.deleteComment : this.caps.resolve;
    if (!x?.id || !allowed || !['resolve', 'unresolve', 'delete'].includes(action) || d.locked) return;
    const { t } = this;
    return this.run('commentState', { connectionId: c.id, issueId: d.issue.id, commentId: x.id, action }, () => {
      if (this.detail !== d) return;
      delete d.confirmDelete;
      if (action === 'delete') {
        d.comments = d.comments.filter(item => item !== x);
        d.commentCount = Math.max(0, (d.commentCount || d.comments.length + 1) - 1);
        d.open = new Set();
      } else {
        x.resolved = action === 'resolve';
        if (action === 'resolve') d.open.delete(i);
      }
      this.paintDiscussion('.mc-thread');
      this.message(action === 'delete' ? t('已删除评论。', 'Comment deleted.') : action === 'resolve' ?
        t('已标记为解决。', 'Thread resolved.') : t('已重新打开讨论。', 'Thread reopened.'), 'success', 'detail');
    });
  }

  copyComment(i) {
    const x = this.detail?.comments?.[i];
    if (x?.body) return this.copyIssue(x.body, this.t('评论原文已复制。', 'Comment copied.'));
  }

  async copyTaskId(binding, area) {
    if (!this.live || !this.links.includes(binding) || !binding.taskId) return;
    const ticket = this.copyTicket = {};
    const copied = await copyText(this.root.ownerDocument, binding.taskId, this.root);
    if (this.copyTicket === ticket && this.live && this.links.includes(binding)) {
      if (copied) return this.message(this.t('已复制会话 ID。', 'Task ID copied.'), 'success', area);
      // Reveal the private ID only after an explicit copy request fails.
      const fallback = area === 'list' ? this.$(`[data-copy-for="${this.links.indexOf(binding)}"]`) :
        this.$('.mc-detail .mc-task-id');
      if (!fallback) return;
      fallback.hidden = false;
      fallback.innerHTML = caption(this.t('请手动复制会话 ID', 'Copy the task ID manually'),
        '<input type="text" class="mc-control" readonly spellcheck="false" dir="ltr">');
      const input = fallback.querySelector('input');
      input.value = binding.taskId;
      input.focus();
      input.select();
    }
  }

  // Copies run inside the click: the copy command needs its user activation.
  async copyIssue(text, done) {
    const current = this.detail;
    const origin = this.trigger;
    if (!current) return;
    const ticket = this.copyTicket = {};
    const value = text || current.issue.key;
    if (!value) return;
    const copied = await copyText(this.root.ownerDocument, value, this.root);
    if (this.copyTicket === ticket && this.live && this.page === 'issues' && (!origin || origin.isConnected) &&
        (!this.busy || this.busy.quiet) && current === this.detail) this.message(copied ?
      (done || this.t('编号已复制，可在看板中搜索。', 'Copied the ID for search on your board.')) :
      this.t('未能复制，请手动复制：', 'Copy failed. Copy it by hand: ') + value.slice(0, 80), copied ? 'success' : 'warn', 'detail');
  }

  async copy() {
    const ticket = this.copyTicket = {};
    const field = this.field('preview');
    const value = field.value;
    const ok = await copyText(this.root.ownerDocument, value, this.root);
    if (ticket !== this.copyTicket || !this.live || this.held || this.field('preview') !== field || field.value !== value) return;
    if (!ok) {
      // Leave the draft selected for the copy keys.
      field.focus();
      field.select();
    }
    this.message(ok ? this.t('已复制草稿，未发送。', 'Draft copied. Nothing was sent.') :
      this.t('已选中草稿，请按 ⌘C 或 Ctrl+C 复制。', 'Draft selected. Press ⌘C or Ctrl+C to copy.'), ok ? 'success' : 'warn', 'detail');
  }

  // Where focus goes after a repaint that must not move it.
  focusKey() {
    const a = this.root.ownerDocument.activeElement;
    if (!a || a === this.root.ownerDocument.body || !this.owns(a) || a.closest('.co-feedback, .co-notices, .mc-wait, .mc-pop')) return null;
    const keys = ['field', 'mc', 'i', 'key', 'tab', 'path', 'mode', 'extra', 'action'].filter(k => a.dataset?.[k] !== undefined && /^[\w .:/-]*$/.test(a.dataset[k]));
    const selector = keys.map(k => `[data-${k}="${a.dataset[k]}"]`).join('') || (a.classList.contains('mc-title') ? '.mc-detail .mc-title' : a.matches('.mc-thread') ? '.mc-thread' :
      a.matches('.mc-drawer-title') ? '.mc-drawer-title' : '');
    return selector ? { selector, caret: typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null } : null;
  }

  render(focus, animate = true) {
    const { t, state, page, setup, entry, board } = this;
    const keep = focus === 'keep' ? this.focusKey() : null;
    this.copyTicket = null;
    this.help?.dispose();
    this.help = null;
    this.closeWeb(false);
    this.closePop(false);
    this.clearInvalid();
    this.urls = [];
    this.watchEnd(false);
    this.keepScroll();
    if (focus === '.mc-detail .mc-title') {
      delete this.scroll[page === 'links' ? 'draft' : 'issue'];
      delete this.scroll.side;
    }
    let html;
    if (!state) html = this.empty(t('本机记录暂不可用', 'Local records unavailable'), '', button('retry', t('重试', 'Retry'), 'mc-primary', 'refresh'));
    else if (!state.enabled) html = this.welcome(true);
    else if (page === 'connect') html = this.connectionForm();
    else if (page === 'prepare' || page === 'confirm') html = this.taskForm();
    else if (page === 'cli') html = this.cliPage();
    else if (page === 'area') html = this.areas.html() + this.createSheet();
    else html = page === 'settings' ? this.settings() : page === 'links' ? this.linked() : this.inbox();
    this.renderBar();
    // A detached copy loses the panel's container queries, scroll geometry and
    // private text. Replace it synchronously and animate only the live destination.
    stopMotion(this.content);
    this.content.innerHTML = html;
    this.late.clear();
    const help = this.$('[aria-describedby="mc-help-text"]');
    if (help) this.help = feedbackHelp(this.root, help, help.dataset.explain);
    const fields = setup || entry || (page === 'links' && this.selected && !this.selected.pending ? this.note() : board);
    const d = this.detail;
    for (const el of this.content.querySelectorAll('[data-field]')) {
      const k = el.dataset.field;
      if (k === 'connection') el.value = String(state.connections.indexOf(this.active));
      else if (k === 'draft') el.value = fields.text;
      else if (k === 'comment-body') el.value = d ? this.composers.get(d.issue.id)?.text || '' : '';
      else if (k === 'title-input') el.value = d?.titleDraft ?? '';
      else if (k === 'desc-body') el.value = d ? this.descDrafts.get(d.issue.id)?.text ?? '' : '';
      else if (k === 'create-title') el.value = this.creating?.title || '';
      else if (k === 'create-body') el.value = this.creating?.body.text || '';
      else if (k === 'create-due') el.value = this.creating?.due || '';
      else if ((k === 'cli-arg' || k === 'cli-flag') && this.cli?.view.run) {
        const { args, flags } = this.cli.view.run.values;
        if (k === 'cli-arg') el.value = args[Number(el.dataset.i) || 0] ?? '';
        else if (el.type === 'checkbox') el.checked = flags[el.dataset.flag] === true;
        else el.value = flags[el.dataset.flag] ?? '';
      } else if (fields !== board && Object.hasOwn(fields, k)) el.value = String(fields[k] ?? '');
    }
    for (const x of this.pages) x.drawn();
    this.finder.fit();
    // On another page the list reads nothing. It goes on when it is on show again.
    if (page !== 'issues' && this.busy?.quiet && LISTING.includes(this.busy.op)) this.stop();
    if (this.creating && !this.creating.closed && this.$('.mc-create')) this.$('.mc-split').inert = true;
    // The runs drawer covers the main column: what is under it takes no clicks and no Tab.
    if (this.$('.mc-drawer')) for (const el of this.content.querySelectorAll('[data-mc-scroll="issue"], .mc-dock')) el.inert = true;
    if (this.$('.mc-list')) this.paintList();
    if (this.field('preview')) this.syncDraft();
    else if (this.field('comment-body')) this.syncComment();
    this.update();
    for (const el of this.content.querySelectorAll('[data-mc-scroll]')) {
      const k = el.dataset.mcScroll;
      this.scrollPart(el, k === 'sheet' && animate ? 0 : this.scroll[k] || 0);
    }
    if (d?.undo) this.armUndo();
    this.extensionIssue.drawn();
    const target = keep ? this.find(keep.selector) : focus === 'keep' ? null :
      this.find(focus) || (page === 'issues' && !this.detail && this.find('.mc-seg [aria-pressed="true"]')) ||
      this.content.querySelector('.mc-title') || this.content.querySelector('button');
    const focusNext = () => {
      this.focusOn(target);
      const text = target && (target.tagName === 'TEXTAREA' || (target.tagName === 'INPUT' && ['text', 'search', ''].includes(target.type || '')));
      const caret = keep?.caret || (text ? [target.value.length, target.value.length] : null);
      if (text && caret && this.root.ownerDocument.activeElement === target) {
        try { target.setSelectionRange?.(caret[0], caret[1]); } catch { /* Not a text field. */ }
      }
    };
    this.feedback.clear(target ? focusNext : undefined);
    if (target && this.root.ownerDocument.activeElement !== target) focusNext();
    if (animate && !this.reduced) {
      const surface = this.$('.mc-selected .mc-detail') || this.$('.mc-split') || this.$('.mc-cli') ||
        this.$('.mc-sheet') || this.$('.mc-intro') || this.$('.mc-empty');
      if (surface) playMotion(surface, [{ opacity: .94 }, { opacity: 1 }], MOTION.panelPage, { owner: this.content });
    }
  }

  /** Notes how far everything is scrolled, for the next time it is drawn. */
  keepScroll() {
    for (const el of this.content.querySelectorAll('[data-mc-scroll]')) {
      const top = el.getClientRects().length ? el.scrollTop : this.late.get(el);
      if (top !== undefined) this.scroll[el.dataset.mcScroll] = top;
    }
  }

  /** Scrolls a part of the page. What is hidden cannot be scrolled: that is done once it is on show. */
  scrollPart(el, top) {
    el.scrollTop = top;
    if (el.getClientRects().length) this.late.delete(el);
    else this.late.set(el, top);
  }

  /** Something may have come on show since. */
  scrollLate() { for (const [el, top] of this.late) this.scrollPart(el, top); }

  // A step that may bring the list on show, in front of what is open, or take it away. Each of the two stands where it was left.
  swap(step) {
    this.keepScroll();
    const done = step();
    this.scrollLate();
    return done;
  }

  // The panel's part of the window's one top bar: scope, search, new and the menu. What is as it was stays the element it
  // is, the search field above all: somebody may be composing a word in it.
  renderBar() {
    const { t, page, state, bar } = this;
    const doc = this.root.ownerDocument, active = doc.activeElement;
    const keep = bar.contains(active) ? this.focusKey() : null;
    let html = '';
    if (state?.enabled && !['connect', 'prepare', 'confirm'].includes(page)) {
      html = page === 'settings' ? `<span class="mc-crumb"><span aria-hidden="true">/</span><b>${t('设置', 'Settings')}</b></span>` : '';
      if (['issues', 'links'].includes(page)) {
        const open = !this.layout.hidden;
        const label = open ? t('收起列表', 'Hide list') : t('展开列表', 'Show list');
        html += `<button type="button" class="mc-ibtn mc-list-toggle" data-mc="list-toggle" aria-pressed="${open}" aria-label="${label}" title="${label}">${icon('sidebar')}</button>`;
      }
      if (page !== 'cli' && page !== 'area') html += this.scopes('mc-seg-bar');
      html += page === 'area' ? this.areas.bar() : page === 'cli' ? this.cli.bar : page === 'issues' && this.active ? this.searchBox() : '<span class="mc-grow"></span>';
      if (page === 'issues' && this.caps.create) html += `<button type="button" class="mc-btn mc-primary mc-small mc-new" data-mc="create" aria-label="${t('新建任务', 'New issue')}">${icon('plus')}<span>${t('新建', 'New')}</span></button>`;
      html += `<button type="button" class="mc-ibtn" data-mc="more" aria-haspopup="menu" aria-expanded="false" aria-label="${t('更多', 'More')}" title="${t('更多', 'More')}">${icon('dots')}</button>`;
    }
    const made = doc.createElement('div');
    made.innerHTML = html;
    write(bar, [...made.children].map(el => ({ id: el.className, html: el.outerHTML })));
    const query = bar.querySelector('.mc-search-input');
    if (query) {
      if (query !== this.composing) query.value = page === 'area' ? this.areas.query : page === 'cli' ? this.cli.view.query : this.board.query;
      bar.querySelector('.mc-query-clear').hidden = !query.value;
    }
    if (keep && !active.isConnected) {
      const el = bar.querySelector(keep.selector);
      el?.focus({ preventScroll: true });
      if (keep.caret) el?.setSelectionRange?.(...keep.caret);
    }
    this.tellPlace();
  }

  scopes(cls) {
    const { t, board: b, page } = this;
    const caps = this.caps;
    const seg = (key, label, on, n) => `<button type="button" data-mc="${key}" ${pressed(on)}>${esc(label)}${n === undefined ? '' : ` <span class="mc-n">${n}</span>`}</button>`;
    return `<div class="mc-seg ${cls}" role="group" aria-label="${t('范围', 'Scope')}">` +
      seg('issues', t('我的', 'Mine'), page === 'issues' && !b.search, this.numberOf(b)) +
      (this.active && (caps.search || caps.browse) ? seg('workspace', t('全部', 'All'), page === 'issues' && b.search && !this.viewed) : '') +
      this.issueAreas.scope() + seg('links', t('已绑定', 'Linked'), page === 'links', this.links.length) + '</div>';
  }

  // `own` begins the names of its field and its button on a page with a search of its own.
  searchBox(own = '', label = '') {
    const { t } = this;
    label = esc(label) || (this.caps.search ? t('搜索编号、标题、评论', 'Search keys, titles, comments') : t('筛选编号、标题', 'Filter keys and titles'));
    return searchBar({ act: 'data-mc', field: `data-field="${own}query" maxlength="200"`, clears: own + 'clear-query', label, clear: t('清空搜索', 'Clear search'), cancel: t('取消', 'Cancel') });
  }

  /** Whether a sheet stands over the page, or an issue, a record or a command over the list where there is room for one of the two only. */
  get covered() { return !!this.$('.mc-cover') || (this.page === 'issues' ? !!this.detail : this.page === 'area' ? this.areas.covers : this.cli?.view.open === true); }

  /**
   * Opens the search of the page on show, or closes the box that has it already. A page without one leads to the one of the issues. False
   * where there is none, and under a window that has to be closed first.
   */
  openSearch() {
    const { finder, page } = this;
    if (this.webPrompt || this.$('.mc-cover')) return false;
    if (finder.out && this.root.ownerDocument.activeElement === finder.field) return this.endSearch();
    this.closePop(false);
    if (!finder.field && ['links', 'settings'].includes(page) && this.active) this.act('issues');
    return this.swap(() => finder.open());
  }

  /** Ends the search, its words with it, from its box, its field or the list it brought. False when there is nothing to end. */
  endSearch() {
    const { finder } = this, { field } = finder, open = finder.front && this.$('.mc-detail');
    const came = !!open && (!open.getClientRects().length || !!open.closest('.mc-list-hidden')); // the list is there for the search alone
    if (!field || !(finder.out || came || (this.root.ownerDocument.activeElement === field && (finder.on || field.value)))) return false;
    if (field.value) this.act(this.bar.querySelector('.mc-query-clear').dataset.mc);
    this.swap(() => finder.close());
    return true;
  }

  empty(heading, sub = '', control = '', symbol = 'issues') {
    return `<div class="mc-empty"><span class="mc-mark">${icon(symbol)}</span><b>${esc(heading)}</b>${sub ? hint(sub) : ''}${control}</div>`;
  }

  welcome(off) {
    const t = this.t;
    const heading = off ? t('把任务带进 Cindy', 'Bring issues into Cindy') : t('从哪里开始？', 'Where would you like to start?');
    const intro = off ? t('启用时会恢复已保存的连接。如果还没有连接，会自动查找本机的 Multica 程序和配置。', 'Enabling restores your saved connections. If there are none, Cindy looks for Multica and its settings on this computer.') :
      t('查找本机已有的连接来查看任务，也可以只在本机手工登记会话。', 'Find a local connection to view issues, or enter a task manually without connecting.');
    const action = off ? button('enable', t('启用 Multica', 'Enable Multica'), 'mc-primary mc-large', 'plus') :
      row(button('connect', t('查找本机连接', 'Find connections'), 'mc-primary mc-large', 'search'), this.configureButton());
    const explain = off ?
      t('有已选连接时，打开面板会读取分配给你的任务。不会自动登录或领任务。', 'With a selected connection, opening the panel loads your assigned issues. No automatic sign-in or task pickup.') :
      t('查找仅在本机进行，测试连接前会请你确认。', 'Discovery is offline. You confirm before testing a connection.');
    const foot = t('指令、评论和修改都在你点击后才发送。对话里代你改任务时，按「设置」里选的询问。', 'Tasks, comments and changes go out when you click. For changes made from a chat, Settings say when it asks.');
    return `<div class="mc-scroll mc-welcome"><div class="mc-intro">${deskArt()}
      <div>${badge(off ? t('当前已关闭', 'Currently off') : t('本机已启用', 'Enabled locally'), off ? '' : 'mc-ok')}
      ${title(heading)}<p>${esc(intro)}</p>${action}${off ? '' : this.localEntry()}${hint(explain)}</div></div>
      <div class="mc-caption">${icon('tick')}${esc(foot)}</div></div>`;
  }

  settings() {
    const { t, state } = this;
    const connections = state.connections.map((c, i) => {
      const current = c.id === state.active;
      const linked = c.hasBindings === true || this.links.some(b => b.connectionId === c.id);
      return `<section class="mc-connection">${row(`<b>${esc(c.name)}</b>`, current ? badge(t('当前连接', 'Selected'), 'mc-ok') :
        button('select', t('使用此连接', 'Use connection'), 'mc-quiet', 'tick', `data-i="${i}"`))}
        ${hint([c.user, c.workspace].join(' · '))}${detailRow(t('网页', 'Web'), c.web)}${detailRow('API', c.api)}
        ${detailRow(t('配置', 'Profile'), profileLabel(t, c.profile))}${this.capabilities(c.capabilities)}
        ${button('recheck', t('重新选择并检查 CLI', 'Choose and verify CLI again'), 'mc-small', 'refresh', `data-i="${i}"`)}
        ${linked ? hint(t('解除此连接的会话绑定后才能移除。', 'Unlink its tasks before removing this connection.')) :
          button('remove', t('移除连接', 'Remove connection'), 'mc-quiet mc-danger', '', `data-i="${i}"`)}</section>`;
    }).join('');
    return sheet(title(t('新建 Cindy 会话', 'New Cindy tasks')) + this.taskChoice() +
      '<div class="mc-rule"></div>' + this.chatChoice() + '<div class="mc-rule"></div>' + title(t('已保存的连接', 'Saved connections')) +
      row(button('connect', t('新增连接', 'Add connection'), 'mc-primary', 'search'), this.configureButton()) +
      (connections || info(t('新增连接时会查找本机程序和配置。', 'Adding a connection looks for Multica and its settings on this computer.'))),
      title(t('此电脑', 'This computer')) + info(t('连接选择只保存在这台电脑上，不会修改 CLI 的默认账号。', 'Switching connections leaves your CLI defaults unchanged.')) +
      (state.shared?.length ? info(t(`绑定、模型、权限和询问方式跟「${state.shared.map(x => x.zh).join('」「')}」共用，在哪边改都一样。`, `Links, the model, the permission and when a chat asks are shared with ${state.shared.map(x => x.en).join(' and ')}.`)) : '') +
      hint(t('查看和绑定不会更改任务。评论和修改在你点击后发送。', 'Reading and linking leave the issue unchanged. Comments and changes are sent when you click.')) +
      '<div class="mc-rule"></div>' + title(t('停用 Multica', 'Turn off Multica')) +
      hint(t('保留连接和会话绑定，重新启用后可继续使用。', 'Saved connections and linked tasks will be available when you turn it back on.')) +
      row(button('disable', t('停用', 'Turn off'), 'mc-danger')));
  }

  // ── What new tasks use, and when a chat asks ──

  /** The model and the permission, each a button that changes it for this task and those after it. */
  taskChoice() {
    const { t } = this, { model, permission } = this.taskWords();
    const pill = (key, label, value, symbol, popup) => `<div class="mc-field"><span>${esc(label)}</span><button type="button" class="mc-pill" data-mc="${key}" aria-haspopup="${popup}" aria-expanded="false" ` +
      `aria-label="${esc(label + t('：', ': ') + value)}">${icon(symbol)}<span>${esc(value)}</span>${icon('caret')}</button></div>`;
    return `<div class="mc-new-task">${pill('task-model', t('模型', 'Model'), model || t('选择模型', 'Choose a model'), 'model', 'dialog')}` +
      `${pill('task-permission', t('权限', 'Permission'), permission, 'shield', 'listbox')}</div>`;
  }

  taskWords() {
    const { t } = this, { name, route, permission } = this.state.task;
    const effort = route?.effort;
    return { model: route ? [name, effort && (efforts[effort] ? t(...efforts[effort]) : effort), route.fastMode && 'Fast'].filter(Boolean).join(' · ') : '',
      permission: t(...permissions[permission]) };
  }

  chatChoice() {
    const { t } = this, now = this.state.chat;
    const explain = t('说的是你自己的任务：分配给你的、你创建后没派给别人的，或者绑定了本机会话的。改别人的任务、新建、指派、提及别人、启动或取消智能体、删除评论，每次都会问。',
      'This is about your own issues: assigned to you, created by you and not assigned to somebody else, or linked to a task on this computer. Somebody else’s issue, a new issue, an assignment, a mention, starting or stopping an agent and deleting a comment always ask.');
    const help = `<button type="button" class="help-q" aria-describedby="mc-help-text" aria-label="${t('什么时候会问', 'When it asks')}" data-explain="${esc(explain)}">?</button>`;
    return row(title(t('对话里改任务', 'Changes from a chat')), help) +
      `<div class="mc-seg mc-chat-ask" role="group" aria-label="${t('对话里改任务', 'Changes from a chat')}">` +
      Object.entries(chatAsks).map(([when, words]) => `<button type="button" data-mc="chat-ask" data-when="${when}" ${pressed(when === now)}>${t(...words)}</button>`).join('') + '</div>' +
      hint(t(...chatAsks[now].slice(2)));
  }

  permissionMenu(anchor) {
    const { t } = this, now = this.state.task.permission;
    if (this.pop?.anchor === anchor) return this.closePop(true);
    const source = Object.entries(permissions).map(([value, words]) => ({ value, label: t(...words), meta: t(...words.slice(2)), current: value === now }));
    this.openPop('filter', anchor, '', { def: { name: t('权限', 'Permission') }, source, index: source.findIndex((x) => x.current), take: (item) => {
      this.closePop(true);
      if (item.value !== now) this.run('taskPermission', { permission: item.value }, a => this.chosen(a));
    } });
  }

  /** Cindy's own list of models, beside the button. Where a page has none, the background opens the one in the middle of the window. */
  pickModel(el) {
    const beside = globalThis.cindyUI?.pickModel;
    return this.run('taskModel', {}, a => this.chosen(a), beside && (async () => {
      const { x, y, width, height } = el.getBoundingClientRect(), { route: initial } = this.state.task;
      const pick = (more) => beside({ anchor: { x, y, width, height }, allowRemote: false, ...more });
      let picked = await pick(initial && { initial });
      // One that Cindy no longer has cannot be where the list begins.
      if (initial && picked?.errorCode === 'INVALID_REQUEST') picked = await pick();
      if (picked?.ok) return this.request('taskModel', { route: picked.route });
      return picked?.errorCode === 'CANCELLED' ? { ok: true, ...this.state } : this.request('taskModel', {});
    }));
  }

  /**
   * Links or choices came from another plugin: they come on show, and what somebody reads or writes here stays. A form for an
   * issue that is linked by now is over.
   */
  async renew() {
    this.again = false;
    if (!this.live || !this.state?.enabled) return;
    const a = await this.request('links', {});
    const { state } = this;
    if (!a?.ok || !this.live || !state?.enabled || !a.enabled || (a.active || '') !== (state.active || '')) return;
    if (this.held) return void (this.again = true); // once what is under way is done
    const { bindings, task, chat, shared } = a, choices = JSON.stringify([state.task, state.chat, state.shared]) !== JSON.stringify([task, chat, shared]);
    Object.assign(state, { bindings, task, chat, shared });
    if (this.selected) this.selected = bindings.find((b) => b.id === this.selected.id) || null;
    this.changed();
    this.paintNumbers();
    const { entry } = this;
    if (entry?.issue && this.forIssue(entry.issue.id)) {
      this.page = entry.from;
      this.entry = null;
      this.render('.mc-detail .mc-title', false);
      return this.message(this.t('这个任务刚在另一个插件里绑定了会话。', 'This issue was just linked to a task in another plugin.'), 'info', 'detail');
    }
    if (this.page === 'links' || (choices && ['settings', 'prepare', 'confirm'].includes(this.page))) return this.render('keep', false);
    if (this.page !== 'issues') return;
    this.paintList();
    const box = this.$('.mc-statebar');
    if (box && this.detail) box.innerHTML = this.stateBar(this.detail);
    this.update();
  }

  /** The service kept a choice: the page says so, whatever else is on it stays. */
  chosen(a) {
    Object.assign(this.state, { task: a.task, chat: a.chat });
    this.render('keep', false);
  }

  capabilities(caps = {}) {
    const t = this.t;
    const items = [[caps.list, t('分配给我', 'Assigned to me')], [caps.browse, t('工作区列表', 'Workspace list')],
      [caps.get, t('详情', 'Details')], [caps.comments, t('评论', 'Comments')], [caps.search, t('搜索', 'Search')]];
    return row(...items.map(([yes, label]) => badge(label + (yes ? ' ✓' : t(' 不可用', ' unavailable')), yes ? 'mc-ok' : '')));
  }

  stepHeader(text, step) {
    return `<div class="mc-nav mc-steps">${button('back', this.t('返回', 'Back'), 'mc-quiet', 'back')}<b>${esc(text)}</b>${stamp(step)}</div>`;
  }

  configureButton() {
    return button('configure', this.t('手动配置', 'Manual setup'), 'mc-quiet', 'settings');
  }

  localEntry() {
    return row(button('manual', this.t('仅在本机登记会话', 'Enter a local task'), 'mc-quiet', 'plus'));
  }

  cliReport(p) {
    const { t } = this, { missing } = p;
    const explain = t('按 CLI 能力开放功能。完整命令和功能对照见「⋯ → 命令行」。', 'Features follow what this CLI supports. See More → Commands for the full list.');
    const help = `<button type="button" class="help-q" aria-describedby="mc-help-text" aria-label="${t('如何使用这些命令', 'How commands are used')}" data-explain="${esc(explain)}">?</button>`;
    return row(title(t('CLI 检查结果', 'CLI check')), help) + detailRow(t('版本', 'Version'), p.version) +
      detailRow(t('程序指纹', 'Fingerprint'), p.fingerprint) + this.capabilities(p.capabilities) +
      (p.partial ? hint(t('检查结果可能不完整。', 'The check may be incomplete.')) : '') +
      (missing.length ? detailRow(t('缺少', 'Missing'), missing.join(', ')) : '') +
      detailRow(t('其他命令', 'Other commands'), p.extraCommands);
  }

  connectionChoices() {
    const { t, setup: { sources, scan } } = this;
    const heading = sources ? t('选择本机程序', 'Choose a local CLI') : t('选择已有连接', 'Choose a connection');
    const pending = t('待补充', 'Missing');
    const options = (sources || scan.candidates).map((v, i) => {
      const name = sources ? v.label : v.name;
      const identity = sources ? name : profileLabel(t, v.profile);
      const alias = sources ? '' : badge(name, !v.probeId ? 'mc-warn' : v.profile === null ? 'mc-ok' : '');
      const details = sources ? stamp('SHA-256 · ' + v.fingerprint) :
        `<span class="mc-origin"><span>${t('网页', 'Web')}</span><bdi>${esc(v.web || pending)}</bdi></span>
        <span class="mc-origin"><span>API</span><bdi>${esc(v.api || pending)}</bdi></span>`;
      return `<button type="button" class="mc-item mc-option" data-mc="${sources ? 'source' : 'candidate'}" data-i="${i}">
        <span class="mc-choice"><span class="mc-row"><b>${esc(identity)}</b>${alias}</span>${details}</span>${icon('next')}</button>`;
    }).join('');
    const aside = sources ? title(t('运行前核对', 'Before running')) +
      hint(t('选中后，核对确认框里的程序路径和指纹。只运行你信任的程序。', 'Check the path and fingerprint in the confirmation dialog. Run only a CLI you trust.')) +
      info(t('确认后仅在本机读取版本、命令和连接配置。', 'After confirmation, the CLI reads its version, commands and connection settings offline.')) :
      this.cliReport(scan.report);
    const origin = sources ? '' : hint(t('来自本机 CLI。相同地址可能有多个配置，测试后请核对账号和工作区。',
      'From the local CLI. Profiles may share an address. Verify the account and workspace after testing.'));
    return sheet(row(title(heading), this.configureButton()) + origin + `<div class="mc-options">${options}</div>`, aside + this.localEntry());
  }

  connectionForm() {
    const { t, setup: s } = this;
    const p = s.probe;
    const who = s.identity;
    const top = this.stepHeader(s.recheck ? t('重新验证连接', 'Verify connection again') : t('新增连接', 'Add connection'), (who ? 3 : p ? 2 : 1) + ' / 3');
    if (s.sources || s.scan) return top + this.connectionChoices();
    const connection = detailRow(t('名称', 'Name'), s.name) + detailRow(t('网页', 'Web'), s.web) +
      detailRow('API', s.api) + detailRow(t('配置', 'Profile'), profileLabel(t, s.profile));
    if (!p) {
      const choose = s.pickId ? t('重新选择', 'Choose again') : t('选择所在目录', 'Choose folder');
      const picker = `<div class="mc-picker">${row(button('pick', choose, '', 'folder'), s.pickId ? stamp(s.file === 'multica.exe' ? s.file : 'multica') : '')}</div>`;
      const useDefault = s.profile === null;
      const profile = `<label class="mc-default"><input type="checkbox" data-mc="default-profile" ${useDefault ? 'checked' : ''}>
        ${t('使用 CLI 默认配置', 'Use CLI default')}</label>`;
      return top + sheet(row(title(t('手动配置连接', 'Manual setup')), s.recheck ? '' :
        button('connect', t('重新查找', 'Find again'), 'mc-quiet mc-end', 'refresh')) +
        (s.tryPicked ? picker : '') +
        field('name', t('连接名称', 'Connection name'), 48, t('例如，海岛团队', 'Example, Island team')) +
        field('web', t('网页地址 · HTTPS', 'Board address · HTTPS'), 280) +
        field('api', t('预期 API 地址 · HTTPS', 'Expected API origin · HTTPS'), 280) +
        `<div class="mc-profile">${profile}${useDefault ? '' : field('profile', t('已登录的配置名', 'Signed-in profile'), 128, 'profile')}</div>` +
        (s.tryPicked ? '' : picker) +
        actions(button('probe', t('检查本机 CLI', 'Check local CLI'), 'mc-primary', 'next')),
        title(t('连接前准备', 'Before connecting')) +
        hint(t('地址请填完整协议和域名，省略路径和参数。API 地址用于核对，不能覆盖当前配置。', 'Include the protocol and host only. The expected API origin is used for verification and never overrides the profile.')) +
        hint(t('选择 multica 程序本身所在的文件夹（Windows 上是 multica.exe）。暂不支持链接、脚本、应用包、网络位置或可被他人写入的文件夹。', 'Select the folder of the multica program itself (multica.exe on Windows). Links, scripts, app bundles, network locations and folders writable by others are unsupported.')) +
        info(t('不用填写密码或令牌。下一步由你决定是否联网核对身份。', 'No passwords or tokens. You decide whether to verify online in the next step.')) +
        (s.recheck ? '' : this.localEntry()));
    }
    if (!who) {
      return top + sheet(row(title(t('核对联网目标', 'Check the destination')), s.detected ? badge(t('本机找到', 'Found locally'), 'mc-ok') : '') + connection +
        info(t('测试只读取当前账号和工作区列表，不读取任务。', 'Test reads your account and workspace list only.')) +
        (!p.capabilities?.fields ? hint(t('没有字段筛选参数。后续读取任务时，允许 CLI 读取完整记录并在本机裁剪后展示。', 'No field selection. Listing issues will allow the CLI to fetch full records and trim them locally.')) : '') +
        actions(s.detected ? this.configureButton() : '', button('test', t('测试连接', 'Test connection'), 'mc-primary', 'next')),
        this.cliReport(p) + (s.detected ? this.localEntry() : ''));
    }
    const ws = t('工作区', 'Workspace');
    return top + sheet(title(t('确认账号与工作区', 'Confirm account and workspace')) +
      detailRow(t('当前账号', 'Account'), who.user) +
      (who.workspaces.length ? caption(ws, select('workspace', ws, who.workspaces.map(w => w.name), t('请选择工作区', 'Choose a workspace'))) +
        actions(button('save', t('确认本人并保存', 'Confirm and save'), 'mc-primary', 'tick')) :
        info(t('没有可用工作区，请返回核对配置。', 'No workspaces available. Go back and check the profile.'), true)),
      title(t('保存到此电脑', 'Save on this computer')) + connection +
      hint(t('打开后显示我的任务。列表和详情在内存中保留 5 分钟，可手动刷新。', 'Opening shows your issues. Lists and details stay in memory for 5 minutes. Refresh at any time.')));
  }

  // What a filter can be set to. A program that takes it can be asked for any state, priority or project there is; else only
  // what the rows have is of use. A chosen value stays even if no row has it any more.
  choices(key) {
    const { filters, takes } = this.board, seen = [...(this.items() || []).map(item => key === 'project' ? item.projectId || item.project : item[key]), filters[key]];
    const all = { status: MC_STATUS_ORDER, priority: MC_PRIORITY_ORDER }[key] || (this.directory?.projects || []).map(p => p.id);
    return [...new Set([...(key === 'status' ? ['open'] : []), ...(takes?.includes(key) && !this.viewed ? all : all.filter(value => seen.includes(value))), ...seen])].filter(Boolean);
  }

  filterLabel(key, value) {
    const { t } = this;
    if (key === 'status' && value === 'open') return t('未完成', 'Open');
    if (key !== 'project') return issueLabel(t, key, value);
    return this.directory?.projects?.find(p => p.id === value)?.name || (this.items() || []).find(item => item.projectId === value)?.project || value;
  }

  /** Whether an issue passes the filters. */
  fits(item) {
    const { status, priority, project } = this.board.filters;
    return (!status || (status === 'open' ? !['done', 'cancel'].includes(mcStatusKind(item.status)) : item.status === status)) &&
      (!priority || item.priority === priority) && (!project || (item.projectId || item.project) === project);
  }

  chips() {
    const { t, board: b } = this;
    const names = { status: t('状态', 'Status'), priority: t('优先级', 'Priority'), project: t('项目', 'Project') };
    return Object.keys(names).map(key => {
      const value = b.filters[key];
      if (!value) return `<button type="button" class="mc-chip" data-mc="filter" data-key="${key}" aria-haspopup="listbox" aria-expanded="false">${icon('plus')}${esc(names[key])}</button>`;
      return `<span class="mc-chip mc-chip-on"><button type="button" data-mc="filter" data-key="${key}" aria-haspopup="listbox" aria-expanded="false">${esc(names[key])} · <bdi>${esc(this.filterLabel(key, value))}</bdi></button>` +
        `<button type="button" class="mc-chip-x" data-mc="filter-clear" data-key="${key}" aria-label="${t('清除', 'Clear')} ${esc(names[key])}">${icon('close')}</button></span>`;
    }).join('');
  }

  inbox() {
    const { t, board: b, active: c, state } = this;
    if (!state.connections.length) return this.welcome(false);
    if (!c) return this.empty(t('选择一个已保存的连接', 'Choose a saved connection'), '',
      button('settings', t('设置', 'Settings'), 'mc-primary', 'settings'), 'settings');
    const caps = this.caps;
    const scope = state.connections.length > 1 ?
      select('connection', t('切换连接', 'Select connection'), state.connections.map(x =>
        [x.name, profileLabel(t, x.profile), x.workspace].join(' · '))) : `<span class="mc-ws" title="${esc(c.user)}">${esc(c.workspace || c.name)}</span>`;
    const head = `<div class="mc-list-head">${this.scopes('mc-seg-list')}<div class="mc-chips">${this.chips()}</div><div class="mc-said" role="status"></div>${caps.get ? '' :
      `<p class="mc-hint" id="mc-detail-unavailable">${t('当前 CLI 不支持详情，可浏览列表或手工登记。', 'This CLI cannot open details. Browse the list or use manual entry.')}</p>`}</div>`;
    const foot = `<div class="mc-listfoot"><button type="button" class="mc-ibtn mc-sm" data-mc="${b.search ? 'refresh-workspace' : 'list'}" aria-label="${t('刷新', 'Refresh')}" title="${t('刷新', 'Refresh')}">${icon('refresh')}</button>` +
      `<span class="mc-stamp"></span><span class="mc-grow"></span>${scope}</div>`;
    const list = head + `<div class="mc-scroll" data-mc-scroll="${this.placeKey}"><div class="mc-list"></div><i class="mc-near" hidden></i></div>` + foot;
    const placeholder = this.empty(caps.get ? t('选择一个任务', 'Choose an issue') : t('当前 CLI 不支持详情', 'Details unavailable'),
      caps.get ? t('点开查看正文和讨论，查看不会改变看板状态。', 'Open an issue to view its description and comments. Viewing leaves board status unchanged.') :
        t('仍可手工登记。', 'You can still use manual entry.'));
    return split(list, this.detail ? this.issueDetail() : placeholder, Boolean(this.detail), this.layout, this.t) + this.createSheet() + (this.detail ? this.parts.map((x) => x.html('-form')).join('') : '');
  }

  ago(at) {
    const { t } = this;
    const minutes = Math.floor((Date.now() - at) / 60000);
    return minutes < 1 ? t('刚刚更新', 'Just updated') : minutes < 60 ? t(`${minutes} 分钟前更新`, `Updated ${minutes} min ago`) : t('更新于 ', 'Updated at ') + clock(new Date(at));
  }

  // Draws the list, the line over it and its numbers. The search field and an issue beside the list stay as they are.
  paintList() {
    const { t, board: b, words, shelf } = this, box = this.$('.mc-list');
    if (!box) return;
    const clear = this.$('[data-mc="clear-query"]');
    if (clear) clear.hidden = !b.query;
    const rows = this.items(), found = new Set(words ? b.hit?.rows.map(r => r.id) : []), terms = words.toLowerCase().split(/\s+/);
    const says = ({ key, title }) => { const text = `${key} ${title}`.toLowerCase(); return terms.every(term => text.includes(term)); };
    // What the words find among all that is known, then what the filters leave of it.
    const listed = (rows || []).map((item, i) => ({ item, i })).filter(({ item }) => found.has(item.id) || says(item)), shown = listed.filter(({ item }) => this.fits(item));
    write(box, rows ? this.rowParts(shown, listed.length) : [{ id: 'none', html: this.notRead() }]);
    const line = this.lineOf(rows?.length || 0, listed.length, shown.length);
    write(this.$('.mc-said'), line ? [{ id: 'line', html: `<p>${line}</p>` }] : []);
    // How old it is, and the way to read it again.
    const { rows: read, at, cached } = (words && b.hit) || (shelf.rows ? shelf : this.whole);
    this.$('.mc-stamp').textContent = !read ? '' : cached ? t('缓存于 ', 'Cached at ') + clock(new Date(at)) : this.ago(at);
    this.$('.mc-listfoot .mc-ibtn').hidden = !read;
    this.paintNumbers();
    this.watchEnd(this.undrawn || this.goesOn);
    this.update();
    this.readSoon();
  }

  /** The numbers beside the names of the two lists. */
  paintNumbers() {
    const numbers = { issues: this.numberOf(this.board), links: this.links.length };
    for (const host of [this.root, this.bar]) for (const [key, n] of Object.entries(numbers)) for (const el of host.querySelectorAll(`[data-mc="${key}"] .mc-n`)) el.textContent = n;
  }

  /** How many issues a list has, as far as that is known. */
  numberOf({ rows, next, total }) {
    return !rows ? '' : next === null ? rows.length : total >= rows.length ? total : countOf(rows.length, true);
  }

  // The rows by their state, as many as are drawn by now, each part of the list with a name of its own. `of`: how many there
  // were before the filters.
  rowParts(shown, of) {
    const { t, board: b, words, shelf, asked, extent } = this, me = this.active.user, parts = [], shut = words ? extent.folded : b.folded;
    // More may belong here than was read. Then the numbers claim no total, unless the program told it: of one state alone,
    // or all of those that wait for the owner.
    const open = words && this.caps.search ? b.hit?.words !== words || b.hit.more : !shelf.rows || shelf.next !== null || shelf.cut;
    const alone = !words && shelf.total && asked.status?.length === 1 && Object.values(b.filters).filter(Boolean).length === Object.keys(asked).length;
    const count = ({ kind, rows }) => alone ? shelf.total : countOf(rows.length, open && !(!words && shelf === b && b.waits === 'all' && ['review', 'blocked'].includes(kind)));
    let left = this.sighted ? extent.most : Infinity;
    this.listGroups = [];
    this.undrawn = false;
    const add = (entries, side = '') => {
      const groups = new Map();
      for (const entry of entries) {
        const status = String(entry.item.status || ''), kind = mcStatusKind(status), id = side + (kind === 'other' ? 'other:' + status : kind);
        if (!groups.has(id)) groups.set(id, { id, kind, status, rows: [] });
        groups.get(id).rows.push(entry);
      }
      for (const g of [...groups.values()].sort((a, c) => groupOrder.indexOf(a.kind) - groupOrder.indexOf(c.kind))) {
        if (!left) return void (this.undrawn = true);
        const folded = shut.has(g.id), n = this.listGroups.push(g.id) - 1, fit = folded ? [] : g.rows.slice(0, left);
        parts.push({ id: 'group ' + g.id, html: `<button type="button" class="mc-group-h" data-mc="fold" data-i="${n}" aria-expanded="${!folded}">` +
          `${icon(folded ? 'chev' : 'caret')}${mcStatusIcon(g.status)}<span>${esc(issueLabel(t, 'status', g.status) || t('无状态', 'No status'))}</span><span class="mc-n">${count(g)}</span></button>` });
        for (const { item, i } of fit) parts.push({ id: item.id, html: this.rowHtml(item, i, me) });
        left -= fit.length;
        if (!folded && fit.length < g.rows.length) return void (this.undrawn = true);
      }
    };
    if (words && !b.search) {
      // One's own come first, whoever else has one that the words are in.
      const others = shown.filter(({ item }) => item.mine === false);
      add(shown.filter(({ item }) => item.mine !== false));
      if (others.length && !this.undrawn) parts.push({ id: 'others', html: `<p class="mc-others">${t('其他人的任务', 'Issues of others')}</p>` });
      if (!this.undrawn) add(others, '+');
    } else add(shown);
    const none = shown.length ? '' : this.nothing(of, open);
    if (none) parts.push({ id: 'none', html: none });
    const next = this.undrawn ? '' : this.nextHtml();
    if (next) parts.push({ id: 'next', html: next });
    return parts;
  }

  rowHtml(item, i, me) {
    const linked = this.forIssue(item.id), who = item.assignee || (item.mine ? me : ''), project = this.projectLabel(item);
    const count = Number.isSafeInteger(item.commentCount) && item.commentCount > 0 ? `<span class="mc-count">${icon('chat')}${item.commentCount}</span>` : '';
    // Of one's own the row says as well when none is linked.
    const none = linked || item.mine === false ? '' : `<span class="mc-unlinked">${this.t('未绑定<i> Cindy</i>', 'Not linked')}</span>`;
    const issue = `<button type="button" class="mc-item" data-mc="detail" data-i="${i}" ${pressed(item.id === this.detail?.row?.id)}${this.caps.get ? '' : ' disabled aria-describedby="mc-detail-unavailable"'}>` +
      `${mcStatusIcon(item.status, 15)}<span class="mc-ttl">${stamp(item.key)}<b>${esc(item.title)}</b></span>${mcPriorityIcon(item.priority)}` +
      `<span class="mc-sub">${project ? `<span class="mc-proj">${esc(project)}</span>` : ''}${count}${none}` +
      `${who ? `<span class="mc-who" title="${esc(who)}">${mcAvatar(who, item.assigneeKind)}</span>` : ''}</span></button>`;
    return linked ? `<div class="mc-linked">${issue}${this.linkBox(linked)}<div class="mc-task-id" data-copy-for="${this.links.indexOf(linked)}" hidden></div></div>` : issue;
  }

  /** What is linked to an issue: how the conversation in Cindy is doing, the page of the link, and the conversation itself. */
  linkBox(link) {
    const { t } = this, i = this.links.indexOf(link), label = t('绑定页', 'Link');
    return `<div class="mc-cindy mc-cindy-on">${this.status(link, `<span class="mc-word">${t('已绑定', 'Linked')}</span><span class="mc-app">Cindy ·</span>`)}<span class="mc-cindy-acts">` +
      `${button('link', label, 'mc-small', '', `data-i="${i}" title="${t('看这条绑定，写进度评论', 'This link, and a progress comment')}" aria-label="${label} · ${esc(link.alias)}"`)}` +
      `${this.openLinkButton(link)}</span></div>`;
  }

  // Nothing was read for this tab yet.
  notRead() {
    const { t, board: b, caps } = this;
    if (b.search) return caps.browse ? this.empty(t('尚未读取工作区', 'Workspace not loaded'), '', button('list', t('读取工作区任务', 'Load workspace issues'), 'mc-primary', 'refresh')) :
      this.empty(t('输入关键词搜索', 'Type to search'), t('当前 CLI 不支持浏览工作区列表。', 'This CLI cannot list workspace issues.'), '', 'search');
    return !caps.list ? info(t('CLI 不支持读取我的任务。可使用手工登记。', 'CLI cannot read your assigned issues. Use manual entry.'), true) :
      '<div class="mc-assigned-retry">' + this.empty(t('任务尚未加载', 'Issues not loaded'), '', button('list', t('重新读取', 'Reload'), 'mc-primary', 'refresh')) + '</div>';
  }

  // Why no row is there, as far as that is known: '' while the answer is on its way.
  nothing(of, open) {
    const { t, board: b, words, shelf } = this, say = (heading, sub, act) => this.empty(heading, sub, act, 'search');
    if (words ? b.due : shelf !== this.whole && !shelf.rows && !shelf.failed) return '';
    if (Object.values(b.filters).some(Boolean) && (of || !words)) {
      return say(words ? t('找到的任务都不符合筛选', 'None of the issues found match the filters') : open ? t('已读到的任务都不符合筛选', 'None of the issues read so far match the filters') :
        t('没有符合筛选的任务', 'No issues match the filters'), '', button('filter-clear', t('清除筛选', 'Clear filters'), 'mc-small'));
    }
    if (words) return b.hit?.words === words ? say(t('没有找到', 'Nothing found'), t('标题、描述和评论里都没有。', 'Not in any title, description or comment.')) : say(t('已读到的任务里没有', 'Not among the issues read so far'));
    return say(shelf.view ? t('这个视图里没有任务', 'No issues in this view') : b.search ? t('工作区暂无任务', 'No issues in this workspace') : t('还没有分配给你的任务', 'No issues assigned to you'));
  }

  // Where the list goes on: by itself, as long as somebody can be seen to come to its end. A button is there for a page that
  // was not read, for a list whose end stays in sight however much is read, and where nothing tells what is in sight.
  nextHtml() {
    const { t, shelf, goesOn, stuck } = this;
    if (!goesOn && (this.words && this.caps.search ? !stuck : !shelf.rows || shelf.next === null)) {
      return shelf.cut && !this.words ? `<div class="mc-total">${t(`只显示前 ${shelf.rows.length} 个`, `Only the first ${shelf.rows.length}`)}</div>` : '';
    }
    if (this.sighted && goesOn) return `<p class="mc-total">${t('正在读取更多…', 'Loading more…')}</p>`;
    return `<div class="mc-total">${stuck ? `<span>${esc(stuck)}</span>` : ''}${button('next', t('加载更多', 'Load more'), 'mc-small')}</div>`;
  }

  // What was looked through, in a line over the list. Nothing is said of a list that is simply all there.
  // `read`: how many issues there are to look through here, `of`: what the words find among them, `n`: what the filters leave.
  lineOf(read, of, n) {
    const { t, board: b, words, shelf, whole, caps } = this, { hit, lost } = b;
    const line = (text, more = '') => `<span>${esc(text)}</span>${more}`, runs = text => '<i class="co-wait-ring" aria-hidden="true"></i>' + line(text);
    const again = key => button(key, t('重试', 'Retry'), 'mc-link');
    if (words && !caps.search) return line(t(`这个 CLI 不能搜索，只找了已读到的 ${read} 个`, `This CLI cannot search. Only the issues read so far (${read}) were looked through.`));
    if (words && b.due) return runs(t('正在搜索整个工作区…', 'Searching the whole workspace…'));
    if (words && hit?.words !== words) return line(lost ? t(`没能搜索整个工作区，只找了已读到的 ${read} 个。`, `The workspace could not be searched. Only the issues read so far (${read}) were looked through. `) + lost.said :
      t(`只找了已读到的 ${read} 个，回车搜索整个工作区`, `Only the issues read so far (${read}). Press Enter to search the whole workspace.`), lost ? again('search') : '');
    if (words) {
      const total = Math.max(hit.total || 0, of), known = hit.total || !hit.more;
      const what = !of ? t('搜过整个工作区', 'Searched the whole workspace') : !known ? t(`整个工作区里先找到这 ${of} 个，还有更多`, `The first ${of} found in the whole workspace, there are more`) :
        t(`整个工作区找到 ${total} 个`, `${total} found in the whole workspace`) + (total > of ? t(`，这里是前 ${of} 个`, `, the first ${of} are here`) : '');
      return line(what + (n < of ? t(`，符合筛选的 ${n} 个`, `, ${n} match the filters`) : '') + (hit.open ? t('。不含已完成的', '. Finished ones are not included') : ''));
    }
    if (shelf !== whole && !shelf.rows) return shelf.failed ? line(t(`没读出来，只筛了已读到的 ${read} 个。`, `Not loaded. Only the issues read so far (${read}) were filtered. `) + shelf.failed, again('list')) : runs(t('正在读取…', 'Loading…'));
    // Filters this program does not take look at the rows alone.
    const names = { status: t('状态', 'status'), priority: t('优先级', 'priority'), project: t('项目', 'project') };
    const own = Object.keys(names).filter(key => b.filters[key] && !(key in this.asked)).map(key => names[key]).join(t('和', ' and '));
    if (own && shelf.cut) return line(t(`只筛了已读到的 ${read} 个`, `Only the issues read so far (${read}) were filtered`));
    return own && shelf.rows && shelf.next !== null ? line(t(`这个 CLI 不能按${own}读取，只筛了已读到的 ${read} 个`, `This CLI cannot list by ${own}. Only the issues read so far (${read}) were filtered.`)) : '';
  }

  // Destinations are scoped to the current render. A board can supply text,
  // never a navigation attribute or a host operation.
  previewWeb(el, address = this.urls[el.dataset.i]) {
    const { t } = this;
    const here = ['cli', 'area'].includes(this.page) || (this.page === 'issues' && this.detail);
    if (!here || !this.content.contains(el)) return;
    const url = mcxHref(address);
    if (!url) return;
    const doc = this.root.ownerDocument;
    this.$('.mc-link-cover[data-leaving]')?.remove();
    const cover = doc.createElement('div');
    cover.className = 'mc-link-cover';
    const open = t('打开网页', 'Open link');
    cover.innerHTML = `<div class="mc-link-card" role="alertdialog" aria-modal="true" aria-describedby="mc-web-address" aria-label="${open}">
      ${title(new URL(url).host)}<bdi id="mc-web-address" class="mc-url" dir="ltr" tabindex="0">${esc(url)}</bdi>
      <div class="mc-hint" role="status"></div>
      ${actions(button('web-close', t('取消', 'Cancel'), 'mc-quiet'), button('web-copy', t('复制链接', 'Copy link')),
        this.openWeb ? button('web-go', open, 'mc-primary') : '')}</div>`;
    // From the full page the host opens https links only and drops any other without a word.
    if (!this.openWeb && url.startsWith('http:')) {
      cover.querySelector('[role="status"]').textContent = t('这里只能打开 https 链接，请复制后在浏览器里打开。', 'Only https links open from here. Copy this one into a browser.');
    } else if (!this.openWeb) {
      // The desktop host intercepts same-frame navigation on an actual click.
      const anchor = doc.createElement('a');
      anchor.className = 'mc-btn mc-primary';
      anchor.setAttribute('href', url);
      anchor.setAttribute('rel', 'noreferrer noopener');
      anchor.setAttribute('tabindex', '0');
      anchor.textContent = open;
      cover.querySelector('.mc-actions').append(anchor);
    }
    this.webPrompt = { cover, url, el };
    this.content.inert = true;
    this.root.append(cover);
    const cancel = cover.querySelector('[data-mc="web-close"]');
    this.feedback.clear(() => cancel.focus({ preventScroll: true }));
    cancel.focus({ preventScroll: true });
  }

  closeWeb(restore = true) {
    const prompt = this.webPrompt;
    if (!restore) this.$('.mc-link-cover[data-leaving]')?.remove();
    if (!prompt) return;
    this.webPrompt = null;
    this.content.inert = false;
    const { cover } = prompt;
    cover.inert = true;
    if (restore) this.restoreFocus(prompt.el);
    cover.setAttribute('aria-hidden', 'true');
    if (restore && cover.getAnimations && !this.reduced) {
      cover.dataset.leaving = '';
      const exit = cover.getAnimations().find(a => a.animationName === 'co-feedback-leave');
      if (exit) {
        exit.finished.then(() => cover.remove(), () => cover.remove());
        return;
      }
    }
    cover.remove();
  }

  async followWeb(key) {
    const prompt = this.webPrompt;
    if (!prompt || prompt.pending || mcxHref(prompt.url) !== prompt.url) return;
    prompt.pending = true;
    const copy = key === 'web-copy';
    let ok = false;
    try {
      if (copy) ok = await copyText(this.root.ownerDocument, prompt.url, prompt.cover.isConnected ? prompt.cover : this.root);
      else if (this.openWeb) ok = await this.openWeb(prompt.url);
    } catch { /* The destination remains selectable when the host declines. */ }
    if (this.webPrompt !== prompt) return;
    prompt.pending = false;
    if (!copy && ok) return this.closeWeb();
    prompt.cover.querySelector('[role="status"]').textContent = copy ?
      (ok ? this.t('链接已复制。', 'Link copied.') : this.t('请选中上方地址手动复制。', 'Select and copy the address above.')) :
      this.t('未打开网页，可复制链接。', 'Link not opened. You can copy it instead.');
  }

  /** The page of an area: `key` names it, `id` one of its records. False while a change is on its way. */
  openArea(key, id) { return this.areas.open(key, id); }

  // An issue named on the page of an area, at the log of one of its runs when `run` names one, or at one of its comments.
  // `area` is the way back.
  openIssueFrom({ id, key }, run, area, comment) {
    return this.openDetail({ ...(this.knownRow(id) || { id, key }), area, run, comment });
  }

  // `refresh` true re-reads in the foreground; 'quiet' re-reads after a change and keeps what is on screen.
  openDetail(item, refresh = false, after) {
    if (!item || !this.caps.get) return;
    const request = { connectionId: this.active.id, issueId: item.id };
    if (item.bindingId) request.bindingId = item.bindingId;
    const quiet = refresh === 'quiet';
    const prior = this.detail?.issue.id === item.id ? this.detail : null;
    return this.run(quiet ? 'refresh' : 'detail', refresh ? request : { ...request, preferCache: true }, a => {
      if (a.issue?.id !== item.id || (item.key && a.issue?.key !== item.key)) return this.message(this.t(...errors.SCHEMA_UNKNOWN), 'error');
      if (item.bindingId || item.area) {
        this.page = 'issues';
        this.selected = null;
      }
      const { subscribers, dependencies, properties, ...rest } = a;
      this.detail = {
        ...rest, row: { ...item, key: a.issue.key, run: undefined, comment: undefined }, sought: item.comment, sections: a.activity ? { activity: a.activity } : {},
        limit: prior?.limit, open: prior?.open || new Set(), undo: quiet ? prior?.undo : null, ...issueLists(a),
      };
      // A re-read after a change keeps the lists on screen until its own discussion brings them again.
      if (quiet && prior) for (const key of ['subscribers', 'dependencies', 'properties']) {
        if (this.detail[key] === undefined && prior[key] !== undefined) this.detail[key] = prior[key];
      }
      if (!quiet) {
        // Opening an issue reads its runs again; the drawer belongs to the issue it was opened on.
        this.runData.delete(item.id);
        this.drawer = item.run && this.caps.runs ? { issueId: item.id, run: item.run, area: true, wants: true } : null;
      }
      const draft = this.descDrafts.get(item.id);
      // An edit whose result was unconfirmed and that the board now shows is no longer a draft.
      if (draft && draft.text !== draft.base && typeof a.issue.body === 'string' &&
          composeDescription(draft.text, draft.mentions).trim() === a.issue.body) this.descDrafts.delete(item.id);
      if (a.comments && !a.cachedAt) this.commentChecks.delete(item.id);
      this.detail.issue.facts ||= {};
      this.syncRow(a.issue);
      this.render(quiet ? 'keep' : this.drawer?.wants ? '.mc-drawer-title' : '.mc-detail .mc-title', !quiet && !prior);
      this.extensionIssue.open({ fresh: refresh === true, quiet });
      if (refresh === true) for (const x of this.parts) if (x.shown) x.refresh();
      if (a.deferred && this.live) {
        after?.();
        return this.run('discussion', {}, result => this.finishDiscussion(result), () =>
          this.request('detail', { ...request, discussion: true }), { quiet: true });
      }
      after?.();
      this.toComment();
      this.afterDetail();
    }, quiet ? () => this.request('detail', request) : undefined, { quiet });
  }

  // The comment somebody came to see is in sight once the discussion is there, with its thread open and all that is newer,
  // unless they went on to something else meanwhile.
  toComment() {
    const d = this.detail, i = d.sought && d.comments ? d.comments.findIndex(c => c.id === d.sought) : -1;
    const { activeElement } = this.root.ownerDocument, title = this.$('.mc-detail .mc-title');
    if (i < 0 || activeElement !== title || this.$('[data-mc-scroll="issue"]').scrollTop) return;
    const threads = mcThreads(d.comments), n = threads.findIndex(th => th.root === i || th.replies.includes(i));
    d.limit = Math.max(d.limit || 0, threads.length - n, 12);
    d.open.add(threads[n].root);
    this.paintDiscussion('.mc-sought');
    this.$('.mc-sought')?.scrollIntoView?.({ block: 'center' });
  }

  // After the issue and its comments: activity for the discussion, then the names for pickers and @,
  // then the agent runs for the card, the issue's token use, the extension cards on the connected CLI and the parts of the
  // issue that are in sight. Each one is read once, in the background.
  afterDetail() {
    if (!this.live || !this.shown || this.busy || this.queued) return;
    if (this.page === 'area') return this.areas.next();
    // The list goes first when somebody searches, filters or scrolls it.
    if (this.areas.errand() || this.readOn() || !this.detail) return;
    if (this.loadLog() || this.loadActivity()) return;
    if (this.caps.directory && !this.directory && !this.directoryTried) {
      this.directoryTried = true;
      this.loadDirectory(null, true);
      return;
    }
    if (this.loadRuns() || this.loadUsage() || this.extensionIssue.next()) return;
    if (!this.parts.some((x) => x.next()) && this.page === 'issues') this.readWaiting();
  }

  // A run that somebody came to see: the runs of its issue and then its messages go before everything else. One the issue
  // does not list any more leaves the list of the others.
  loadLog() {
    const dr = this.drawer, entry = dr && this.runData.get(dr.issueId);
    if (!dr?.wants) return false;
    if (!entry) return this.loadRuns();
    dr.wants = false;
    if (entry.runs?.some(r => r.id === dr.run)) {
      this.readLog(dr.run, false);
      return true;
    }
    dr.run = null;
    this.paintDrawer();
    return false;
  }

  loadActivity() {
    const d = this.detail;
    if (!d || this.busy || this.tlMode !== 'all' || d.sections.activity || d.activityError || d.locked || d.needsReload ||
        !d.available?.includes('activity')) return false;
    const payload = { connectionId: this.active.id, issueId: d.issue.id, section: 'activity' };
    this.run('activity', {}, result => {
      if (this.detail !== d) return;
      d.sections.activity = result;
      this.paintDiscussion();
      this.afterDetail();
    }, () => this.request('section', payload), { quiet: true });
    return true;
  }

  loadDirectory(then, quiet = false) {
    const c = this.active;
    if (!c || !this.caps.directory) return;
    return this.run('directory', { connectionId: c.id }, a => {
      if (this.active !== c) return;
      const { members, agents, squads, labels, projects, properties, capabilities = {} } = a;
      this.directory = { members, agents, squads, labels, projects, properties: mcPropertyDefs(properties) };
      // The worker's own check of the installed CLI: show the actions it allows from now on.
      const changed = Object.entries(capabilities).some(([k, v]) => c.capabilities[k] !== v);
      if (changed) c.capabilities = { ...c.capabilities, ...capabilities };
      if (then) then();
      else if (changed && this.detail && this.page === 'issues') this.render('keep', false);
      else if (this.page === 'issues' && this.$('.mc-list')) {
        this.paintList();
        // Property definitions add rows to the side column without moving anything else, and a label may have another name.
        if (this.detail && (this.directory.properties.length || this.issueLabels(this.detail.issue).length)) this.paintSide();
      }
      if (quiet) this.afterDetail();
    }, undefined, { quiet });
  }

  // Patch only the discussion so that reading, selection and link previews survive.
  finishDiscussion(result, error = '') {
    const d = this.detail;
    if (!d?.deferred) return;
    d.deferred = false;
    this.extensionIssue.settled();
    if (result?.comments) {
      d.comments = result.comments;
      d.commentCount = result.commentCount;
      d.moreComments = result.moreComments;
      d.threadPartial = result.partial;
      for (const field of ['creator', 'assignee', 'project']) if (result.issue[field]) d.issue[field] = result.issue[field];
      Object.assign(d, issueLists(result));
      if (result.children) {
        d.children = result.children;
        const slot = this.$('.mc-subs-slot');
        if (slot) slot.innerHTML = this.subIssues(d);
      }
      if (this.commentChecks.delete(d.issue.id)) {
        this.render('[data-field="comment-body"]', false);
        return this.afterDetail();
      }
      const head = this.$('.mc-statebar');
      if (head) head.innerHTML = this.stateBar(d);
      this.paintSide();
    } else {
      d.threadError = error || this.t('未能读取讨论。', 'Discussion unavailable.');
    }
    this.paintDiscussion();
    this.toComment();
    this.afterDetail();
  }

  paintDiscussion(focus) {
    const d = this.detail;
    const area = this.$('.mc-discussion');
    if (!d || !area) return;
    const { activeElement: at } = this.root.ownerDocument, focused = area.contains(at) && (at.classList.contains('mc-sought') ? '.mc-sought' : '.mc-thread');
    area.innerHTML = this.threadMarkup(d);
    this.update();
    this.focusOn(focus ? area.querySelector(focus) || this.find(focus) : focused ? area.querySelector(focused) : null);
  }

  markdown(raw) {
    return `<div class="mc-prose mc-markdown">${issueMarkdown(raw, url => this.urls.push(url) - 1, this.lang)}</div>`;
  }

  attachment(n) {
    const { t } = this;
    return Number.isSafeInteger(n) && n > 0 ?
      `<p class="mc-hint mc-attachment">${t('附件', 'Attachments')} · ${n} · ${t('在网页版中查看', 'View on the board')}</p>` : '';
  }

  threadMarkup(d) {
    const { t } = this;
    const comments = d.comments || [], threads = mcThreads(comments), count = Math.max(d.commentCount || 0, comments.length);
    const told = d.available?.includes('activity'), activity = told && this.tlMode === 'all';
    const mode = told ? `<span class="mc-mini" role="group" aria-label="${t('显示', 'Show')}"><button type="button" data-mc="tl-mode" data-mode="all" ${pressed(activity)}>${t('全部', 'All')}</button>` +
      `<button type="button" data-mc="tl-mode" data-mode="comments" ${pressed(!activity)}>${t('只看评论', 'Comments')}</button></span>` : '';
    const head = `<div class="mc-sect-h mc-thread" tabindex="-1"><b>${t('讨论', 'Discussion')}</b>` +
      `${d.comments ? `<span class="mc-n">${count}${d.moreComments ? '+' : ''}</span>` : ''}<span class="mc-grow"></span>${mode}</div>`;
    if (d.deferred) {
      return head + `<div class="mc-row mc-thread-wait"><i class="co-wait-ring" aria-hidden="true"></i>${t(...waiting.discussion)}
        ${button('stop', t('停止等待', 'Stop waiting'), 'mc-small')}</div>`;
    }
    if (d.threadError) return head + `<div class="mc-row mc-thread-note">${hint(d.threadError)}
      ${button('reload-discussion', t('重新读取详情', 'Reload issue'), 'mc-small', 'refresh')}</div>`;
    const shown = threads.slice(-(d.limit || 12));
    const since = shown[0]?.when && shown.length < threads.length ? Date.parse(shown[0].when) : -Infinity;
    const lines = activity && d.sections.activity ? mcActivity(d.sections.activity.rows, {
      t, esc, issueLabel, time: raw => shortTime(this.lang, raw), icon: (action, value) => action === 'status_changed' && value ?
        `<span class="mc-event-icon">${mcStatusIcon(value, 13)}</span>` : `<span class="mc-event-icon mc-event-dot"></span>`,
    }).filter(line => !(Date.parse(line.when) < since)) : [];
    const items = mcTimeline([...shown.map(th => ({ when: th.when, html: this.threadHtml(th, d) })), ...lines]);
    const earlier = shown.length < threads.length ? button('earlier', t(`查看更早的 ${threads.length - shown.length} 个讨论`, `Show ${threads.length - shown.length} earlier threads`), 'mc-small mc-ghost') : '';
    const state = !d.comments ? hint(t('未读取评论', 'Comments not loaded')) :
      !items.length ? hint(t('还没有讨论。', 'No discussion yet.')) : '';
    const activityNote = activity && d.activityError ? hint(d.activityError) : '';
    return head + `${d.threadPartial ? hint(t('讨论可能不完整，请在网页版中核对。', 'Some comments may be missing. Check the original issue.')) : ''}` +
      `${earlier}<div class="mc-tl">${items.map(x => x.html).join('')}</div>${state}${activityNote}`;
  }

  threadHtml(th, d) {
    const { t } = this;
    const list = d.comments, root = list[th.root];
    const caps = this.caps;
    const open = d.open.has(th.root);
    if (th.resolved && !open) {
      return `<div class="mc-resolved"><b>${icon('tick')}${t('已解决', 'Resolved')}</b><span class="mc-resolved-q"><bdi>${esc(root.author || t('未知作者', 'Unknown author'))}</bdi>：${esc(excerpt(root.body))}</span>` +
        `${th.replies.length ? `<span>${t(`${th.replies.length} 条回复`, `${th.replies.length} ${th.replies.length === 1 ? 'reply' : 'replies'}`)}</span>` : ''}` +
        button('thread-open', t('展开', 'Expand'), 'mc-small mc-ghost', '', `data-i="${th.root}"`) + '</div>';
    }
    const live = !d.locked && this.commentTarget() && !this.commentChecks.has(d.issue.id);
    const foot = [
      root.id && caps.reply && live ? button('reply', t('回复', 'Reply'), 'mc-quiet mc-small', 'reply', `data-i="${th.root}"`) : '',
      root.id && caps.resolve && !d.locked ? button('comment-state', th.resolved ? t('重新打开', 'Reopen') : t('解决', 'Resolve'),
        'mc-quiet mc-small', th.resolved ? 'refresh' : 'tick', `data-i="${th.root}" data-action="${th.resolved ? 'unresolve' : 'resolve'}"`) : '',
      th.resolved ? button('thread-close', t('收起', 'Collapse'), 'mc-quiet mc-small', '', `data-i="${th.root}"`) : '',
    ].join('');
    return `<div class="mc-tcard${th.resolved ? ' mc-tcard-done' : ''}">${this.commentHtml(th.root, false, d)}` +
      `${th.replies.length ? `<div class="mc-replies">${th.replies.map(i => this.commentHtml(i, true, d)).join('')}</div>` : ''}` +
      `${foot ? `<div class="mc-tfoot">${foot}</div>` : ''}</div>`;
  }

  commentHtml(i, nested, d) {
    const { t } = this;
    const x = d.comments[i];
    const caps = this.caps;
    const kinds = { agent: t('智能体', 'Agent'), squad: t('小队', 'Squad'), system: t('系统', 'System'), member: t('成员', 'Member') };
    const kind = kinds[x.kind] || '';
    const author = x.author || [kind || t('未知作者', 'Unknown author'), x.ref].filter(Boolean).join(' · ');
    const live = !d.locked && this.commentTarget() && !this.commentChecks.has(d.issue.id);
    const meta = `<div class="mc-row mc-person"><bdi>${esc(author)}</bdi>${x.author && kind && x.kind !== 'member' ? `<span class="mc-kind">${esc(kind)}</span>` : ''}
      ${x.replyTo && !nested ? `<span class="mc-hint">${t('回复', 'to')} <bdi>${esc(x.replyTo)}</bdi></span>` : ''}
      ${x.created ? `<time title="${esc(localTime(this.lang, x.created))}">${esc(shortTime(this.lang, x.created))}</time>` : ''}</div>`;
    const tools = [
      x.id && caps.reply && live ? button('reply', t('回复', 'Reply'), 'mc-quiet', 'reply', `data-i="${i}"`) : '',
      button('comment-copy', t('复制', 'Copy'), 'mc-quiet', 'copy', `data-i="${i}"`),
      x.id && x.mine && caps.deleteComment && !d.locked ? `<button type="button" class="mc-ibtn mc-sm" data-mc="comment-more" data-i="${i}" aria-haspopup="menu" aria-expanded="false" aria-label="${t('更多', 'More')}">${icon('dots')}</button>` : '',
    ].join('');
    const confirm = d.confirmDelete === i ? `<div class="mc-confirm" role="group" aria-label="${t('删除评论', 'Delete comment')}"><span>${t('删除这条评论？删除后无法恢复。', 'Delete this comment? This cannot be undone.')}</span>` +
      button('comment-delete-cancel', t('取消', 'Cancel'), 'mc-small') + button('comment-delete', t('删除', 'Delete'), 'mc-small mc-danger-fill', '', `data-i="${i}"`) + '</div>' : '';
    return `<article class="mc-comment${nested ? ' mc-reply' : ''}${x.id && x.id === d.sought ? ' mc-sought" tabindex="-1' : ''}">${mcAvatar(author, x.kind, nested ? '' : ' mc-av-lg')}
      <div class="mc-comment-body">${meta}${this.markdown(x.body)}${this.attachment(x.attachments)}
      ${x.truncated ? hint(t('评论有省略，请到网页版查看。', 'Comment shortened. See original issue.')) : ''}${confirm}</div>
      <div class="mc-hover">${tools}</div></article>`;
  }

  issueAddress() {
    const d = this.detail, root = this.active?.web;
    if (!d || !root) return '';
    const direct = typeof d.workspaceSlug === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(d.workspaceSlug) &&
      /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}-\d+$/.test(d.issue.key);
    return validOrigin(root) && boardHref(direct ? `${root}/${d.workspaceSlug}/issues/${d.issue.key}` : root) || '';
  }

  branchName() {
    const issue = this.detail?.issue;
    if (!issue) return '';
    return issueReferences(issue).map(r => this.branchSuggestion(r)).find(Boolean) || this.branchSuggestion({ key: issue.key });
  }

  canEdit(key) {
    const d = this.detail, caps = this.caps;
    if (!d || d.locked || d.needsReload) return false;
    if (key === 'labels') return !!(caps.labels && caps.directory);
    if (key === 'subscribe') return !!caps.subscribe;
    if (key === 'subscribers') return !!(caps.subscribe && caps.directory);
    if (key === 'blockers') return !!caps.blockers;
    if (key === 'properties') return !!(caps.properties && caps.directory);
    // The text sent replaces the whole description: only from a complete body read with its version,
    // and never from one shown with parts left out, which saving would overwrite.
    if (key === 'description') return this.describable(d) && !d.issue.bodyHidden;
    if (!d.editable?.includes(key)) return false;
    return key === 'assignee' || key === 'project' ? !!caps.directory : true;
  }

  // By the name and in the color the directory has for them: the page of the workspace may have changed one since the
  // issue was read.
  issueLabels(issue) {
    const now = l => this.directory?.labels.find(x => x.id === l.id) || l;
    return issue.labels ? issue.labels.map(now) : (issue.facts?.labels || []).filter(Boolean).map(name => ({ name }));
  }

  projectName(issue) {
    const { t } = this;
    const f = issue.facts || {};
    const project = /^[0-9a-f]{8}$/i.test(issue.project) ? '' : issue.project;
    return f.hasProject === false ? t('无项目', 'No project') : project || (f.hasProject ? t('未返回项目名称', 'Name unavailable') : '');
  }

  dateLabel(value) {
    const raw = day(value);
    if (!raw) return '';
    const [y, m, dd] = raw.split('-').map(Number);
    return this.lang === 'zh' ? (y === new Date().getFullYear() ? `${m}月${dd}日` : `${y}年${m}月${dd}日`) :
      new Date(y, m - 1, dd).toLocaleDateString('en', { month: 'short', day: 'numeric', ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  }

  pill(key) {
    const { t, detail: d } = this;
    const issue = d.issue, f = issue.facts || {};
    let html;
    if (key === 'status') html = mcStatusIcon(issue.status, 15) + `<span>${esc(f.statusName || issueLabel(t, 'status', issue.status) || t('无状态', 'No status'))}</span>`;
    else if (key === 'priority') html = mcPriorityIcon(issue.priority) + `<span>${esc(issueLabel(t, 'priority', issue.priority) || t('无优先级', 'No priority'))}</span>`;
    else {
      const name = issue.assignee || (issue.mine ? this.active.user : '');
      html = name ? mcAvatar(name, f.assigneeKind) + `<span>${esc(name)}</span>` :
        `<span class="mc-muted">${f.unassigned && !f.assigneeKind ? t('未分配', 'Unassigned') : t('负责人', 'Assignee')}</span>`;
    }
    const cls = `mc-pill mc-pill-${key}${key === 'status' ? ' mc-st-' + mcStatusKind(issue.status) : ''}`;
    const label = t(...issueFields[key]);
    return this.canEdit(key) ? `<button type="button" class="${cls}" data-mc="prop" data-key="${key}" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(label)}">${html}${icon('caret')}</button>` :
      `<span class="${cls}" aria-label="${esc(label)}">${html}</span>`;
  }

  stateBar(d) {
    const link = this.forIssue(d.issue.id);
    return ['status', 'priority', 'assignee'].map(k => this.pill(k)).join('') + '<span class="mc-grow"></span>' + this.cindyBox(link, d);
  }

  cindyBox(link, d) {
    const { t } = this;
    if (d.locked) return '';
    if (link) return this.linkBox(link);
    const mine = d.issue.mine === true;
    return `<div class="mc-cindy">${mine ? button('start', t('交给 Cindy', 'Give to Cindy'), 'mc-primary mc-small', 'next') : ''}` +
      `${button('bind', t('绑定会话', 'Link task'), mine ? 'mc-small mc-ghost' : 'mc-small', 'links')}</div>`;
  }

  propSummary(d) {
    return `<button type="button" class="mc-propsum" data-mc="props-toggle" aria-expanded="${this.propsOpen}">${this.propSummaryInner(d)}</button>`;
  }

  // The narrow window's one line for the side column: project, due date and labels, then how many
  // dependencies and followers, which stay in view when the line is cut short.
  propSummaryInner(d) {
    const { t } = this;
    const issue = d.issue, f = issue.facts || {};
    const labels = this.issueLabels(issue).length;
    const deps = d.dependencies;
    // Without the structured list (an older CLI) the first issue it waits for is named, as before.
    const wait = !deps && (f.blockedBy || [])[0];
    const parts = [this.projectName(issue), day(f.due) && t('截止 ', 'Due ') + this.dateLabel(f.due),
      wait && t('等待 ', 'Waiting on ') + String(wait).split(' ')[0], labels && t(`${labels} 个标签`, plural(labels, 'label'))].filter(Boolean);
    const links = deps ? deps.blockedBy.length + deps.blocking.length : 0;
    const counts = (links ? `<span class="mc-propsum-n">${t('依赖 ', 'Deps ')}${links}</span>` : '') +
      (d.subscribers?.length ? `<span class="mc-propsum-n">${t('关注 ', 'Followers ')}${d.subscribers.length}</span>` : '');
    return `${icon('folder')}<span class="mc-propsum-t">${esc(parts.join(' · ') || t('属性', 'Fields'))}</span>${counts}${icon('caret')}`;
  }

  sideColumn(d) {
    const { t } = this;
    const issue = d.issue, f = issue.facts || {};
    const prop = (label, html) => `<div class="mc-prop"><span class="mc-prop-k">${esc(label)}</span><div class="mc-prop-v">${html}</div></div>`;
    const editable = (key, html, label) => this.canEdit(key) ?
      `<button type="button" class="mc-pv" data-mc="prop" data-key="${key}" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(label)}">${html}</button>` : `<span class="mc-pv mc-pv-ro">${html}</span>`;
    const project = this.projectName(issue);
    const labels = this.issueLabels(issue);
    const date = key => {
      const value = day(f[key]);
      const label = t(...issueFields[key]);
      const [y, m, dd] = value ? value.split('-').map(Number) : [];
      const today = new Date();
      const left = key === 'due' && value ? Math.round((new Date(y, m - 1, dd) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5) : null;
      const tone = left === null ? '' : left < 0 ? ' mc-late' : left <= 7 ? ' mc-soon' : '';
      const note = left === null || left > 30 ? '' : left < 0 ? t(` · 已过 ${-left} 天`, ` · ${plural(-left, 'day')} late`) : left === 0 ? t(' · 今天', ' · today') : t(` · 还有 ${left} 天`, ` · ${plural(left, 'day')} left`);
      const text = `${icon('cal')}<span>${value ? esc(this.dateLabel(value) + note) : `<span class="mc-muted">${t('未设置', 'Not set')}</span>`}</span>`;
      const short = key === 'start' ? t('开始', 'Start') : t('截止', 'Due');
      if (!this.canEdit(key)) return prop(short, `<span class="mc-pv mc-pv-ro${tone}">${text}</span>`);
      return prop(short, `<span class="mc-date"><button type="button" class="mc-pv${tone}" data-mc="date" data-key="${key}" aria-label="${esc(label)}">${text}</button>` +
        `<input type="date" class="mc-date-input" data-field="date-${key}" value="${esc(value)}" tabindex="-1" aria-label="${esc(label)}"></span>`);
    };
    const refs = issueReferences(issue);
    const copy = (ref, i, kind, text) => `<button type="button" class="mc-idchip" data-mc="copy-reference" data-i="${i}" data-ref="${kind}" aria-label="${esc(t('复制', 'Copy') + ' ' + ref.source + ' ' + text)}">` +
      `<span class="mc-idlbl">${esc(kind === 'id' ? 'ID' : ref.source)}</span><bdi>${esc(kind === 'id' ? ref.id : ref.key)}</bdi>${icon('copy')}</button>`;
    const refRows = refs.map((ref, i) => `<div class="mc-fact-ref">${ref.key ? copy(ref, i, 'key', ref.key) : ''}` +
      `${ref.id && ref.id !== ref.key ? copy(ref, i, 'id', 'ID ' + ref.id) : ''}` +
      `${ref.url ? button('external', t('打开 ↗', 'Open ↗'), 'mc-link', '', `data-i="${this.urls.push(ref.url) - 1}" title="${esc(new URL(ref.url).host)}"`) : ''}</div>`).join('');
    const created = [issue.creator && t(`${issue.creator} 创建`, `Created by ${issue.creator}`), f.created && localTime(this.lang, f.created)].filter(Boolean).join(' · ');
    const time = raw => localTime(this.lang, raw);
    return `<div class="mc-x-slot">${this.extensionIssue.html()}</div>` + prop(t('项目', 'Project'), editable('project', `${icon('folder')}<span>${project ? esc(project) : `<span class="mc-muted">${t('选择项目', 'Choose')}</span>`}</span>`, t('项目', 'Project'))) +
      prop(t('标签', 'Labels'), editable('labels', labels.length ? labels.map(mcLabel).join('') : `<span class="mc-muted">${t('添加标签', 'Add labels')}</span>`, t('标签', 'Labels'))) +
      date('start') + date('due') +
      (refRows ? prop(t('关联编号', 'External IDs'), `<div class="mc-ext">${refRows}</div>`) : prop(t('关联编号', 'External IDs'), `<span class="mc-pv mc-pv-ro mc-muted">${t('未返回', 'Not provided')}</span>`)) +
      mcFacts(issue, { t, esc, row: prop, omit: { deps: !!d.dependencies, custom: !!d.properties } }) +
      this.dependencyRows(d, prop) +
      mcExtras(d, { t, esc, button, row: prop, issueLabel, time, omit: [this.caps.runs && 'runs', d.properties && 'properties'] }) +
      this.subscriberRow(d, prop) + this.propertySection(d) + this.runSection(d) + this.parts.map((x) => x.html()).join('') +
      `<div class="mc-foot-meta">${created ? `<span>${esc(created)}</span>` : ''}${issue.updated ? `<span>${t('更新于 ', 'Updated ')}${esc(time(issue.updated))}</span>` : ''}` +
      `${Number.isFinite(d.cachedAt) ? `<span>${t('缓存于 ', 'Cached at ')}${clock(new Date(d.cachedAt))}</span>` : ''}</div>`;
  }

  // ── Side column, second part: what the issue waits for, who follows it, its custom properties and agent runs. ──

  dependencyRow(side, i) {
    const deps = this.detail?.dependencies;
    return (side === 'blockedBy' || side === 'blocking') && deps?.[side]?.[i] || null;
  }

  // A wait somebody added can be taken away again; one that follows from the stage or parent cannot.
  removable(i) {
    const row = this.dependencyRow('blockedBy', i);
    return row && !row.derived ? row : null;
  }

  // What the issue waits for can be removed here (the board names the shown issue as the waiting one),
  // except a wait that follows from the stage or parent, which says so instead; what waits for it is
  // listed to open.
  dependencyRows(d, prop) {
    const deps = d.dependencies;
    if (!deps) return '';
    const { t } = this;
    const can = this.canEdit('blockers');
    const row = (x, i, side) => {
      const waited = side === 'blockedBy', fixed = waited && x.derived;
      const why = fixed ? t('由阶段或父任务决定，不能在这里移除', 'Follows from the stage or parent, cannot be removed here') : '';
      const open = `<button type="button" class="mc-pv mc-dep${fixed ? ' mc-dep-fixed' : ''}" data-mc="dep-open" data-key="${side}" data-i="${i}" title="${esc([x.key + ' ' + x.title, why].filter(Boolean).join(' · '))}">` +
        `<span class="mc-dep-l1">${mcStatusIcon(x.status, 13)}${stamp(x.key)}${x.status ? `<span class="mc-muted">${esc(issueLabel(t, 'status', x.status))}</span>` : ''}` +
        `${fixed ? `<span class="mc-muted">${t('按阶段', 'By stage')}</span>` : ''}</span>` +
        `<span class="mc-dep-t">${esc(x.title)}</span></button>`;
      const remove = waited && can && !fixed ? `<button type="button" class="mc-ibtn mc-sm mc-dep-x" data-mc="dep-remove-ask" data-i="${i}" ` +
        `aria-label="${esc(t('移除依赖 ', 'Remove dependency ') + x.key)}" title="${t('移除', 'Remove')}">${icon('close')}</button>` : '';
      const ask = waited && can && !fixed && d.confirmDep === i ? `<div class="mc-confirm mc-confirm-side" role="group" aria-label="${t('移除依赖', 'Remove dependency')}">` +
        `<span>${t('不再等待 ', 'Stop waiting on ')}<bdi>${esc(x.key)}</bdi>${t('？', '?')}</span>` +
        button('dep-remove-cancel', t('取消', 'Cancel'), 'mc-small') + button('dep-remove', t('移除', 'Remove'), 'mc-small mc-danger-fill', '', `data-i="${i}"`) + '</div>' : '';
      return `<div class="mc-deprow">${open}${remove}</div>${ask}`;
    };
    const add = can ? button('dep-add', t('添加依赖', 'Add dependency'), 'mc-quiet mc-small mc-dep-add', 'plus', 'aria-haspopup="listbox" aria-expanded="false"') : '';
    const waits = deps.blockedBy.map((x, i) => row(x, i, 'blockedBy')).join('');
    const blocks = deps.blocking.map((x, i) => row(x, i, 'blocking')).join('');
    const first = waits ? prop(t('等待', 'Waiting on'), `<div class="mc-deps">${waits}${add}</div>`) :
      add ? prop(t('依赖', 'Depends on'), `<div class="mc-deps">${add}</div>`) :
        blocks ? '' : prop(t('依赖', 'Dependencies'), `<span class="mc-pv-text mc-muted">${t('暂无依赖', 'No dependencies')}</span>`);
    return first + (blocks ? prop(t('阻塞', 'Blocking'), `<div class="mc-deps">${blocks}</div>`) : '');
  }

  subscriberRow(d, prop) {
    const subs = d.subscribers;
    if (!subs) return '';
    const { t } = this;
    const shown = subs.slice(0, 5), more = subs.length - shown.length;
    const names = subs.map(s => s.name).join(t('、', ', '));
    const stack = shown.length ? `<span class="mc-stack">${shown.map(s => mcAvatar(s.name, s.kind)).join('')}</span>${more > 0 ? `<span class="mc-n">+${more}</span>` : ''}` :
      `<span class="mc-muted">${t('无人关注', 'No followers')}</span>`;
    const label = t('关注的人', 'Followers') + (names ? t('：', ': ') + names : '');
    const value = this.canEdit('subscribers') ? `<button type="button" class="mc-pv mc-subs" data-mc="subs-pick" aria-haspopup="menu" aria-expanded="false" ` +
      `aria-label="${esc(label)}" title="${esc(names)}">${stack}<span class="mc-subs-add">${icon('plus')}</span></button>` :
      `<span class="mc-pv mc-pv-ro mc-subs" title="${esc(names)}">${stack}</span>`;
    const me = this.following(d);
    const toggle = this.canEdit('subscribe') ? button('subscribe-me', me ? t('取消关注', 'Unfollow') : t('关注', 'Follow'), 'mc-small mc-follow' + (me ? ' mc-ghost' : '')) : '';
    return prop(t('关注', 'Following'), `<div class="mc-subs-row">${value}${toggle}</div>`);
  }

  // Whether the signed-in person follows the issue: as the board marks it, or by their id in the directory.
  following(d) {
    const me = this.directory?.members.find(m => m.me)?.id;
    return (d.subscribers || []).some(s => s.me || (!!me && s.kind === 'member' && s.id === me));
  }

  // One row per definition from the directory, each with the issue's value; before the definitions arrive,
  // the values the issue has. Shown once the issue's values were read (they come with the discussion).
  propertyRows(d) {
    const values = d.properties || [];
    const defs = this.directory?.properties || [];
    if (defs.length) return defs.map(def => ({ def, value: values.find(v => v.id === def.id) || null }));
    return values.map(value => ({ def: null, value }));
  }

  propertySet(value) {
    return !!value && value.value !== null && value.value !== '' && !(Array.isArray(value.value) && !value.value.length);
  }

  propertyText(def, value) {
    const { t } = this;
    if (!this.propertySet(value)) return '';
    const type = def?.type || value.type;
    const items = propertyItems(value.value);
    const join = names => names.join(t('、', ', '));
    if (def && (type === 'select' || type === 'multi_select')) {
      const names = items.map(v => def.options.find(o => o.id === v || o.name === v)?.name).filter(Boolean);
      if (names.length) return join(names);
    }
    if (type === 'actor' || type === 'multi_actor') {
      const names = items.map(v => this.directory?.members.find(m => m.id === v)?.name).filter(Boolean);
      if (names.length) return join(names);
    }
    if (type === 'checkbox') return [true, 'true'].includes(value.value) ? t('是', 'Yes') : [false, 'false'].includes(value.value) ? t('否', 'No') : value.display;
    if (type === 'date' && day(String(value.value))) return this.dateLabel(String(value.value));
    return value.display;
  }

  propertySection(d) {
    if (!d.properties) return '';
    const { t } = this;
    const rows = this.propertyRows(d);
    if (!rows.length) return '';
    const can = this.canEdit('properties');
    // A long list keeps the set values and folds the rest behind one line.
    const set = rows.filter(r => this.propertySet(r.value));
    const fold = rows.length > 8 && set.length < rows.length;
    const keep = new Set(fold && !this.propsMore ? [...set, ...rows.filter(r => !set.includes(r)).slice(0, Math.max(0, 8 - set.length))] : rows);
    const hidden = rows.length - keep.size;
    const html = rows.map((r, i) => keep.has(r) ? this.propertyRow(r, i, can) : '').join('');
    const more = fold ? button('props-more', hidden ? t(`还有 ${hidden} 项未设置`, `${hidden} more, not set`) : t('收起未设置的', 'Hide the unset ones'), 'mc-link mc-props-more') : '';
    const explain = t('工作区自定义的字段。点值修改，清除即取消设置；改完可撤销。', 'Fields your workspace defines. Click a value to change it; clearing removes it, and a change can be undone.');
    const help = `<button type="button" class="help-q" aria-describedby="mc-help-text" aria-label="${t('自定义属性说明', 'About custom properties')}" data-explain="${esc(explain)}">?</button>`;
    return `<div class="mc-side-h"><span>${t('自定义属性', 'Custom properties')}</span>${can ? help : ''}</div>${html}${more}`;
  }

  propertyRow({ def, value }, i, can) {
    const { t } = this;
    const name = def?.name || value.name, type = def?.type || value?.type || 'other';
    const text = this.propertyText(def, value);
    const on = type === 'checkbox' && [true, 'true'].includes(value?.value);
    const mark = type === 'checkbox' ? `<span class="mc-tick${on ? ' mc-tick-on' : ''}" aria-hidden="true">${on ? icon('tick') : ''}</span>` :
      type === 'date' ? icon('cal') : '';
    const people = (type === 'actor' || type === 'multi_actor') && text ? propertyItems(value.value)
      .map(v => this.directory?.members.find(m => m.id === v)).filter(Boolean).slice(0, 3).map(m => mcAvatar(m.name)).join('') : '';
    const shown = text ? `${people}<span class="mc-pv-val">${esc(text)}</span>` : `<span class="mc-muted">${t('未设置', 'Not set')}</span>`;
    const link = type === 'url' && text && boardHref(String(value.value)) ?
      button('external', t('打开 ↗', 'Open ↗'), 'mc-link mc-prop-link', '', `data-i="${this.urls.push(String(value.value)) - 1}" title="${esc(new URL(String(value.value)).host)}"`) : '';
    const editable = can && def && type !== 'other';
    const popup = type === 'checkbox' ? '' : ['number', 'date', 'text', 'url'].includes(type) ? 'dialog' : type.startsWith('multi') ? 'menu' : 'listbox';
    const html = editable ? `<button type="button" class="mc-pv" data-mc="prop-edit" data-i="${i}"${popup ? ` aria-haspopup="${popup}" aria-expanded="false"` : ''} ` +
      `aria-label="${esc(name + t('：', ': ') + (text || t('未设置', 'Not set')))}"${type === 'checkbox' ? ` aria-pressed="${on}"` : ''}>${mark}${shown}</button>` :
      `<span class="mc-pv mc-pv-ro">${mark}${shown}</span>`;
    return `<div class="mc-prop"><span class="mc-prop-k" title="${esc(name)}">${esc(name)}</span><div class="mc-prop-v">${html}${link}</div></div>`;
  }

  runSection(d) {
    if (!this.caps.runs) return '';
    const { t } = this;
    return `<div class="mc-side-h"><span>${t('智能体运行', 'Agent runs')}</span></div><div class="mc-runs-slot">${this.runCard(d)}</div>`;
  }

  runTools() {
    return { t: this.t, esc, button, avatar: (name, kind) => mcAvatar(name, kind), time: raw => shortTime(this.lang, raw), clock: raw => clock(new Date(raw)) };
  }

  runCard(d) {
    const entry = this.runData.get(d.issue.id);
    if (!entry && (d.locked || d.needsReload)) return `<div class="mc-runcard mc-run-none"><span class="mc-muted">${this.t('刷新任务后显示。', 'Shown after a refresh.')}</span></div>`;
    return mcRunCard({ runs: entry?.runs ?? null, usage: entry?.usage || null, error: entry?.error || '', uncertain: entry?.uncertain, confirm: entry?.confirm,
      can: { rerun: !!this.caps.rerun && !d.locked && !d.needsReload, cancel: !!this.caps.cancelRun && !d.locked && !d.needsReload, log: true } }, this.runTools());
  }

  // The runs card changes on its own (background reads, rerun, cancel) without redrawing the column.
  paintRuns(focus) {
    const d = this.detail, slot = this.$('.mc-runs-slot');
    if (!d || this.page !== 'issues') return;
    const had = slot?.contains(this.root.ownerDocument.activeElement) ? this.focusKey() : null;
    if (slot) slot.innerHTML = this.runCard(d);
    if (this.drawer?.issueId === d.issue.id) this.paintDrawer();
    this.focusOn(focus ? this.find(focus) : had ? this.find(had.selector) : null);
  }

  // The side column again, keeping what has focus: for lists that arrive while the issue stays on screen.
  paintSide() {
    const d = this.detail, side = this.$('.mc-side');
    if (!d || !side) return;
    const keep = side.contains(this.root.ownerDocument.activeElement) ? this.focusKey() : null;
    side.innerHTML = this.sideColumn(d);
    for (const x of this.parts) x.drawn();
    const summary = this.$('.mc-propsum');
    if (summary) summary.innerHTML = this.propSummaryInner(d);
    this.update();
    const help = side.querySelector('[aria-describedby="mc-help-text"]');
    if (help) {
      this.help?.dispose();
      this.help = feedbackHelp(this.root, help, help.dataset.explain);
    }
    const back = keep && this.find(keep.selector);
    back?.focus({ preventScroll: true });
    if (keep?.caret) back?.setSelectionRange?.(...keep.caret);
  }

  children() { return this.detail?.children; }

  subIssues(d) {
    const { t } = this;
    const kids = this.children();
    const add = this.caps.create && !d.locked ? button('create-sub', t('子任务', 'Sub-issue'), 'mc-ghost mc-small', 'plus') : '';
    if (!kids?.length && !add) return '';
    const done = (kids || []).filter(k => mcStatusKind(k.status) === 'done').length;
    const progress = kids?.length ? `<span class="mc-n">${done} / ${kids.length}</span><span class="mc-progress" aria-hidden="true"><i data-p="${Math.round(done / kids.length * 10)}"></i></span>` : '';
    const rows = (kids || []).map((k, i) => `<button type="button" class="mc-subrow${mcStatusKind(k.status) === 'done' ? ' mc-done' : ''}" data-mc="open-child" data-i="${i}">` +
      `${mcStatusIcon(k.status, 15)}${stamp(k.key)}<span class="mc-subtitle">${esc(k.title)}</span>${k.assignee ? mcAvatar(k.assignee, k.assigneeKind) : ''}</button>`).join('');
    return `<section class="mc-sect"><div class="mc-sect-h"><b>${t('子任务', 'Sub-issues')}</b>${progress}<span class="mc-grow"></span>${add}</div>${rows}</section>`;
  }

  dock(d) {
    const { t } = this;
    const id = this.commentTarget();
    if (!id) return !d.locked && this.caps.comments ?
      `<div class="mc-dock mc-dock-off">${hint(t('当前连接不能直接发送评论，可重新检测 CLI 或打开网页版。', 'Posting is unavailable. Recheck the CLI or open the issue.'))}</div>` : '';
    if (this.commentChecks.has(id)) {
      return `<div class="mc-dock mc-dock-check">${info(t(...errors.COMMENT_UNCERTAIN), true)}` +
        `<textarea class="mc-control" data-field="comment-body" rows="2" maxlength="10000" aria-label="${t('评论草稿', 'Comment draft')}"></textarea></div>`;
    }
    return `<div class="mc-dock">${this.dockInner(d)}</div>`;
  }

  dockInner(d) {
    const { t } = this;
    const s = this.composer(d.issue.id);
    const at = this.caps.directory ? t('，输入 @ 提及成员或智能体', ', type @ to mention') : '';
    return composerHtml(s, t, {
      placeholder: (s.replyTo ? t('写回复', 'Write a reply') : t('写评论', 'Write a comment')) + at,
      disabled: !!d.locked, busy: !!this.busy && !this.busy.quiet,
    });
  }

  // Repaint the comment box around its text without losing the caret.
  paintDock(focus = false) {
    const d = this.detail, dock = this.$('.mc-dock');
    if (!d || !dock || dock.classList.contains('mc-dock-check') || dock.classList.contains('mc-dock-off')) return;
    const doc = this.root.ownerDocument;
    const old = this.field('comment-body');
    const had = focus || (old && doc.activeElement === old);
    const s = this.composer(d.issue.id);
    dock.innerHTML = this.dockInner(d);
    const box = this.field('comment-body');
    if (!box) return;
    box.value = s.text;
    this.syncComment();
    if (had) {
      box.focus({ preventScroll: true });
      box.setSelectionRange?.(s.caret, s.caret);
    }
  }

  undoBar(d) {
    if (!d.undo) return '';
    const { t } = this;
    return `<div class="mc-undo" role="status"><span>${icon('tick')}${esc(d.undo.text)}</span>` +
      `${d.undo.payload ? button('undo', t('撤销', 'Undo'), 'mc-undo-btn') : ''}` +
      `<button type="button" class="mc-undo-x" data-mc="undo-close" aria-label="${t('关闭', 'Dismiss')}">${icon('close')}</button></div>`;
  }

  // An undo offer stays while it is pointed at or focused, and leaves on its own after a while.
  armUndo() {
    clearTimeout(this.undoTimer);
    const d = this.detail;
    this.undoTimer = setTimeout(() => {
      const bar = this.$('.mc-undo');
      if (!this.live || this.detail !== d || !d?.undo || !bar) return;
      if (bar.matches(':hover') || bar.contains(this.root.ownerDocument.activeElement)) return this.armUndo();
      d.undo = null;
      bar.remove();
    }, 8000);
    this.undoTimer?.unref?.();
  }

  issueDetail() {
    const { t, detail: d } = this;
    const issue = d.issue;
    const address = this.issueAddress();
    const web = address ? button('external', t('网页版', 'Issue'), 'mc-ghost mc-small mc-web', 'more', `data-i="${this.urls.push(address) - 1}" title="${esc(new URL(address).host)}"`) : '';
    const refs = issueReferences(issue);
    const first = refs[0];
    const ref = first ? `<span class="mc-idsep" aria-hidden="true"></span><button type="button" class="mc-idchip" data-mc="copy-reference" data-i="0" data-ref="${first.key ? 'key' : 'id'}" ` +
      `aria-label="${esc(t('复制', 'Copy') + ' ' + first.source)}" title="${t('复制关联编号', 'Copy external ID')}"><span class="mc-idlbl">${esc(first.key ? first.source : 'ID')}</span><bdi>${esc(first.key || first.id)}</bdi>${icon('copy')}</button>` : '';
    const ids = `<div class="mc-ids">${this.backToList()}<button type="button" class="mc-idchip mc-idkey" data-mc="copy-id" title="${t('复制编号', 'Copy ID')}" aria-label="${t('复制编号', 'Copy ID')} ${esc(issue.key)}">` +
      `<bdi>${esc(issue.key)}</bdi>${icon('copy')}</button>${ref}<span class="mc-grow"></span>${web}` +
      `<button type="button" class="mc-ibtn mc-sm" data-mc="detail-more" aria-haspopup="menu" aria-expanded="false" aria-label="${t('更多', 'More')}">${icon('dots')}</button></div>`;
    const heading = d.titleDraft !== undefined ? `<div class="mc-title-row"><input type="text" class="mc-control mc-title-input" data-field="title-input" maxlength="100" aria-label="${t('标题', 'Title')}">` +
      button('title-cancel', t('取消', 'Cancel'), 'mc-small') + button('title-save', t('保存', 'Save'), 'mc-small mc-primary') + '</div>' :
      `<div class="mc-title-row">${title(issue.title)}${this.canEdit('title') ? `<button type="button" class="mc-ibtn mc-sm mc-title-edit" data-mc="title-edit" aria-label="${t('改标题', 'Edit title')}">${icon('pen')}</button>` : ''}</div>`;
    const lock = d.locked || d.needsReload ? `<div class="mc-note mc-warn mc-lock">${esc(d.unverified ? t('未能确认修改结果，请刷新或打开网页版核对。', 'Change unconfirmed. Refresh or check the issue.') :
      t('请刷新任务后再修改、绑定或交给 Cindy。', 'Refresh the issue before changing, linking or starting work.'))}` +
      button('reload-issue', t('刷新任务', 'Reload'), 'mc-small', 'refresh') + '</div>' : '';
    const link = this.forIssue(issue.id);
    const body = `${d.partial ? info(t('内容可能不完整，请在网页版中核对。', 'Some content may be missing. Check the original issue.'), true) : ''}${lock}` +
      `${link ? '<div class="mc-task-id" hidden></div>' : ''}${this.description(d)}${this.attachment(issue.attachments)}` +
      `<div class="mc-subs-slot">${this.subIssues(d)}</div><section class="mc-sect mc-discussion">${this.threadMarkup(d)}</section>`;
    return `<div class="mc-dhead">${ids}${heading}<div class="mc-statebar">${this.stateBar(d)}</div>${this.propSummary(d)}</div>` +
      `<div class="mc-dbody${this.propsOpen ? ' mc-props-open' : ''}"><div class="mc-dmain"><div class="mc-scroll mc-pad" data-mc-scroll="issue">${body}</div>` +
      `${this.undoBar(d)}${this.dock(d)}${this.drawerHtml(d)}</div><aside class="mc-side" data-mc-scroll="side">${this.sideColumn(d)}</aside></div>`;
  }

  // ── Description: read as Markdown, edited in place as Markdown with @ like comments. ──

  describable(d) {
    return !!this.caps.description && !d.partial && typeof d.issue.body === 'string' && isoTime(d.issue.updated);
  }

  description(d) {
    const { t } = this;
    const issue = d.issue, s = this.descDrafts.get(issue.id);
    if (s) return this.descEditor(d, s);
    const empty = !issue.body;
    // Parts left out here: the button says where to edit, and a click says why.
    const hidden = issue.bodyHidden === true && !d.locked && !d.needsReload && this.describable(d);
    const edit = this.canEdit('description') ? `<button type="button" class="mc-btn mc-small mc-ghost mc-desc-edit${empty ? ' mc-desc-add' : ''}" data-mc="desc-edit" ` +
      `aria-label="${t('编辑描述', 'Edit description')}">${icon('pen')}<span>${empty ? t('添加描述', 'Add description') : t('编辑', 'Edit')}</span></button>` :
      hidden ? `<button type="button" class="mc-btn mc-small mc-ghost mc-desc-edit mc-desc-locked" data-mc="desc-hidden" aria-disabled="true" ` +
        `title="${esc(t(...errors.HIDDEN_TEXT))}">${icon('pen')}<span>${t('网页端编辑', 'Edit on web')}</span></button>` : '';
    return `<div class="mc-desc${empty ? ' mc-desc-empty' : ''}">${this.markdown(issue.body || t('暂无描述', 'No description'))}${edit}</div>`;
  }

  // Who a new @ in the description reaches: mentions already in the text were sent before.
  descNotify(s) { return heardHtml(syncMentions({ text: maskLinks(s.text).masked, mentions: s.mentions }).mentions, this.t); }

  descEditor(d, s) {
    const { t } = this;
    const can = this.canEdit('description');
    const over = composeDescription(s.text, s.mentions).trim().length - DESC_MAX;
    // The board's description moved since this draft began (another edit, or a reload after a conflict).
    const moved = s.base !== (d.issue.body ?? '');
    const note = moved ? `<div class="mc-note mc-warn mc-desc-note"><span>${t('看板上的描述已更新，保存会覆盖它。', 'The description changed on the board. Saving replaces it.')}</span>` +
      `${button('desc-discard', t('放弃我的修改', 'Discard mine'), 'mc-small')}</div>` : '';
    const ask = s.confirm ? `<div class="mc-confirm" role="group" aria-label="${t('放弃修改', 'Discard changes')}"><span>${t('放弃未保存的修改？', 'Discard unsaved changes?')}</span>` +
      button('desc-keep', t('继续编辑', 'Keep editing'), 'mc-small') + button('desc-discard', t('放弃', 'Discard'), 'mc-small mc-danger-fill') + '</div>' : '';
    const at = this.caps.directory ? `<button type="button" class="mc-cbtn" data-mc="desc-mention" aria-label="${t('提及', 'Mention')}"${can ? '' : ' disabled'}>${icon('at')}</button>` : '';
    return `<div class="mc-desc mc-desc-editing">${note}<textarea class="mc-desc-input" data-field="desc-body" rows="8" spellcheck="false" aria-autocomplete="list" ` +
      `aria-label="${t('描述（Markdown）', 'Description (Markdown)')}" placeholder="${t('用 Markdown 写描述', 'Write the description in Markdown')}${this.caps.directory ? t('，输入 @ 提及成员或智能体', ', type @ to mention') : ''}"${can ? '' : ' readonly'}></textarea>` +
      `<div class="mc-desc-tools">${at}<span class="mc-notify mc-desc-notify">${this.descNotify(s)}</span><span class="mc-grow"></span>` +
      `<span class="mc-over" role="status"${over > 0 ? '' : ' hidden'}>${over > 0 ? t(`超出 ${over} 字`, `${over} characters over`) : ''}</span><kbd aria-hidden="true">${sendKeyName(true)}</kbd>` +
      `${button('desc-cancel', t('取消', 'Cancel'), 'mc-small')}${button('desc-save', t('保存', 'Save'), 'mc-small mc-primary', '', can && over <= 0 ? '' : 'disabled')}</div>${ask}</div>`;
  }

  // While typing: who is reached, how much is over and whether it can be saved, without touching the text.
  paintDescTools() {
    const d = this.detail, s = d && this.descDrafts.get(d.issue.id);
    if (!s) return;
    const notify = this.$('.mc-desc-notify');
    if (notify) notify.innerHTML = this.descNotify(s);
    const over = composeDescription(s.text, s.mentions).trim().length - DESC_MAX;
    const note = this.$('.mc-desc-editing .mc-over');
    if (note) {
      note.hidden = over <= 0;
      note.textContent = over > 0 ? this.t(`超出 ${over} 字`, `${over} characters over`) : '';
    }
    const save = this.$('[data-mc="desc-save"]');
    if (save) save.disabled = over > 0 || !this.canEdit('description');
  }

  editDescription() {
    const d = this.detail;
    if (!d || !this.canEdit('description')) return;
    if (!this.descDrafts.has(d.issue.id)) {
      const body = d.issue.body ?? '';
      this.descDrafts.set(d.issue.id, { text: body, caret: body.length, mentions: [], base: body, confirm: false });
    }
    this.render('[data-field="desc-body"]', false);
  }

  // Back to the text, the caret where it was.
  keepDescription() {
    const d = this.detail, s = d && this.descDrafts.get(d.issue.id);
    if (!s) return;
    s.confirm = false;
    this.render('[data-field="desc-body"]', false);
    const box = this.field('desc-body');
    if (box && this.root.ownerDocument.activeElement === box) box.setSelectionRange?.(s.caret, s.caret);
  }

  cancelDescription() {
    const d = this.detail, s = d && this.descDrafts.get(d.issue.id);
    if (!s) return;
    if (s.confirm) return this.keepDescription();
    if (s.text === s.base) {
      this.descDrafts.delete(d.issue.id);
      return this.render('[data-mc="desc-edit"]', false);
    }
    s.confirm = true;
    this.render('[data-mc="desc-keep"]', false);
  }

  saveDescription() {
    const d = this.detail, s = d && this.descDrafts.get(d.issue.id), { t } = this;
    if (!s || !this.canEdit('description')) return;
    const value = composeDescription(s.text, s.mentions).trim();
    if (value.length > DESC_MAX) return this.message(t('描述最多 24000 字，请缩短后保存。', 'Shorten the description to 24,000 characters before saving.'), 'warn', 'detail');
    const before = d.issue.body ?? '';
    if (value === before) {
      this.descDrafts.delete(d.issue.id);
      return this.render('[data-mc="desc-edit"]', false);
    }
    s.confirm = false;
    this.trigger = this.$('[data-mc="desc-save"]');
    try {
      return this.change('description', value, '', {}, { field: 'description', value: before, label: '' });
    } finally { this.trigger = null; }
  }

  backToList() {
    const { t, detail: d } = this;
    const label = this.page === 'issues' && d?.row.area ? t('返回', 'Back') : this.page === 'issues' && d?.row.direct ? t('返回需求', 'Requirements') :
      this.page === 'issues' && d?.row.bindingId ? t('返回绑定', 'Back to link') : this.page === 'links' && this.linkFrom && d ? t('返回任务', 'Back to issue') : t('返回列表', 'Back to list');
    const always = this.page === 'issues' ? d?.row.direct || d?.row.bindingId || d?.row.area : this.page === 'links' && this.linkFrom;
    return `<button type="button" class="mc-ibtn mc-sm mc-back${always ? ' mc-back-on' : ''}" data-mc="back" aria-label="${esc(label)}" title="${esc(label)}">${icon('back')}</button>`;
  }

  openLinkButton(binding) {
    if (!binding.taskId) return '';
    const label = this.t('打开会话', 'Open chat');
    return button('open-link', label, 'mc-small mc-open-link', '',
      `data-i="${this.links.indexOf(binding)}" aria-label="${label} · ${esc(binding.alias)}"`);
  }

  linked() {
    const { t, selected: s, state } = this;
    const source = b => state.connections.find(c => c.id === b.connectionId);
    const manual = t('手工登记', 'Manual entry');
    if (!this.links.length) return this.empty(t('还没有绑定会话', 'No linked tasks'),
      t('打开一个任务，或在「⋯」里手工登记会话。', 'Open an issue, or use Manual entry in the More menu.'), '', 'links');
    const list = `<div class="mc-list-head mc-list-head-links">${this.scopes('mc-seg-list')}</div><div class="mc-scroll" data-mc-scroll="bindings">${this.links.map((b, i) =>
      `<div class="mc-link-row"><button type="button" class="mc-item" data-mc="link" data-i="${i}" ${pressed(s === b)}>
        <span class="mc-row">${stamp(b.key || source(b)?.name || manual)}${this.status(b)}</span>
        <b>${esc(b.alias)}</b><span class="mc-sub">${words(b.project, source(b)?.workspace)}</span></button>
        ${this.openLinkButton(b)}</div><div class="mc-task-id" data-copy-for="${i}" hidden></div>`).join('')}</div>`;
    if (!s) return split(list, this.empty(t('选择一个会话', 'Choose a task'),
      t('查看任务、打开会话或发送进度评论。', 'View an issue, open its chat or post an update.'), '', 'links'), false, this.layout, t);
    const c = source(s);
    const placement = awaitingProject(s);
    const inspect = !s.pending && s.issueId && c?.id === this.active?.id && c?.capabilities.get ?
      button('linked-issue', t('查看任务', 'View issue'), 'mc-small mc-end', 'issues') : '';
    const heading = row(this.backToList(), stamp(s.key || c?.name || manual), this.status(s), inspect) + title(s.alias) +
      `<p class="mc-hint">${words(s.project, c?.name, c?.workspace, c?.user)}</p>` +
      (s.worktreeBranch ? row(icon('branch'), stamp(s.worktreeBranch), badge(s.worktreeMode === 'reuse' ?
        t('复用工作树', 'Existing worktree') : t('独立 worktree', 'Separate worktree'))) : '') +
      (s.worktreeDir ? detailRow(t('项目内路径', 'Path in project'), s.worktreeDir) : '') + placementSummary(s, t) +
      '<div class="mc-task-id" hidden></div>';
    const pending = s.receiptUnsaved ? t('回执尚未保存到本机。请在关闭前重新核对并保存，不会重发。', 'Receipt not saved locally. Check again before closing to save it without resending.') :
      placement ? t('核对只读取原会话，不会重复投递。', 'Checks use the original task and never resend.') :
      s.preparing ? t('未发送指令。请先核对分支和工作树。移除记录会保留已创建的分支和目录，可从「已有分支 / 工作树」继续。', 'No instruction sent. Check the branch and worktree. Removing this record keeps any branch and folder created. Resume with an existing branch or worktree.') :
      t('请先在 Cindy 核对会话，确认结果后再移除本地记录。', 'Check the task in Cindy before removing this local record.');
    const target = this.commentTarget();
    const canPost = target && !this.commentChecks.has(target);
    const draft = s.pending ? (s.preparing || s.receiptUnsaved ? `<div role="alert" class="mc-note mc-warn">${esc(pending)}</div>` : hint(pending)) +
      (awaitingReceipt(s) ? row(button('verify-project', t('查询投递回执', 'Check receipt'), 'mc-primary', 'refresh')) :
        placement ? row(button('verify-project', s.receiptUnsaved ? t('核对并保存', 'Check and save') :
          s.placement?.project === 'verified' ? t('重新核对目录', 'Check folder') : t('重新核对项目', 'Check project'), 'mc-primary', 'refresh'),
        button('open', t('打开原会话', 'Open original chat'), '', 'more')) : '') :
      row(button('open', t('打开 Cindy 会话', 'Open Cindy chat'), 'mc-primary', 'more'), this.projectGroup ? button('group', t('加入本地需求', 'Add to local requirements'), '', 'plus') : '') +
      '<div class="mc-rule"></div>' +
      caption(t('评论草稿', 'Comment draft'), select('kind', t('草稿类型', 'Draft type'), drafts.map(d => t(...d)))) +
      field('draft', t('进度说明', 'Update'), 4000, '', 3) +
      caption(t('评论预览', 'Comment preview'), '<textarea data-field="preview" rows="3" spellcheck="false" class="mc-control mc-preview" readonly></textarea>') +
      (target && !canPost ? info(t(...errors.COMMENT_UNCERTAIN), true) : '') +
      (canPost ? `<p class="mc-hint mc-comment-limit" hidden>${t('评论预览最多 2000 字，请缩短后发送。', 'Shorten the comment preview to 2,000 characters before posting.')}</p>` :
        s.issueId && !target ? hint(s.connectionId === this.active?.id ?
          t('当前连接未启用评论发送，可重新检测 CLI 或复制草稿。', 'Posting is unavailable. Recheck the CLI or copy the draft.') :
          t('切换到该任务的连接后可发送评论。', 'Select this issue’s connection before posting.')) : '') +
      hint(t('离开面板或切换连接会清空草稿。', 'Drafts clear when you leave or switch connections.'));
    const copy = s.pending ? '' : `<div class="mc-bottom">${actions(
      button('copy', t('复制草稿', 'Copy draft'), canPost ? '' : 'mc-primary', 'copy'),
      canPost ? button('comment', t('发送评论', 'Post comment'), 'mc-primary', 'next', 'disabled') : '')}</div>`;
    return split(list, `<div class="mc-scroll mc-pad" data-mc-scroll="draft">${heading}${draft}
      <div class="mc-rule"></div>${row(button('unbind', s.pending ? t('核实后移除记录', 'Remove after checking') : t('解除绑定', 'Unlink task'), 'mc-danger mc-quiet'),
        hint(s.worktreeBranch ? t('保留会话、分支和工作目录。', 'Keeps the task, branch and checkout.') : this.projectGroup ? t('保留原会话和本地需求。', 'Keeps the chat and local requirements.') : t('保留原会话。', 'Keeps the chat.')))}</div>${copy}`, true, this.layout, t);
  }

  // ── Menus: the top and detail menus, filters, field pickers and the @ list share one popup. ──

  toggleMenu(kind, anchor, key) {
    if (this.pop?.anchor === anchor && (this.pop.kind === kind || (kind === 'prop' && this.pop.kind === 'propform'))) return this.closePop(true);
    const { t, detail: d } = this;
    if (kind === 'more') {
      const caps = this.caps, b = this.board;
      const refresh = this.page === 'area' ? 'ar-refresh' : this.page !== 'issues' || !this.active || !(this.words ? caps.search : this.lists && (!b.search || this.whole.rows)) ? '' : b.search ? 'refresh-workspace' : 'list';
      const items = [
        caps.cliScan ? { mc: 'cli', label: t('命令行', 'Commands'), icon: icon('term') } : null,
        this.active ? this.extensionTab.menuItem() : null,
        { mc: 'settings', label: t('设置', 'Settings'), icon: icon('settings') },
        refresh ? { mc: refresh, label: t('刷新列表', 'Refresh list'), icon: icon('refresh') } : null,
        { mc: 'manual', label: t('手工登记', 'Manual entry'), icon: icon('plus') },
      ].filter(Boolean);
      return this.openPop('more', anchor, mcActions(t('更多', 'More'), items));
    }
    if (kind === 'detail' && d) {
      const items = [
        this.issueAddress() ? { mc: 'copy-link', label: t('复制链接', 'Copy link'), icon: icon('links') } : null,
        { mc: 'copy-branch', label: t('复制分支名', 'Copy branch name'), icon: icon('branch') },
        { mc: 'refresh-issue', label: t('刷新', 'Refresh'), icon: icon('refresh') },
      ].filter(Boolean);
      this.openPop('detail', anchor, mcActions(t('更多', 'More'), items, '<div class="mc-quick-slot"></div>'));
      return this.issueAreas.menu();
    }
    if (kind === 'comment' && d?.comments?.[key]?.mine) {
      return this.openPop('comment', anchor, mcActions(t('评论', 'Comment'), [{ mc: 'comment-delete-ask', label: t('删除', 'Delete'), danger: true, attrs: ` data-i="${key}"` }]));
    }
    if (kind === 'dep') {
      if (!d || !this.canEdit('blockers')) return;
      return this.openPop('dep', anchor, '', { results: null, term: '', error: '' });
    }
    if (kind === 'subs' || kind === 'prop') {
      if (!d || !this.canEdit(kind === 'subs' ? 'subscribers' : 'properties')) return;
      if (!this.directory) {
        return this.loadDirectory(() => {
          const again = this.find(kind === 'subs' ? '[data-mc="subs-pick"]' : `[data-mc="prop-edit"][data-i="${key}"]`);
          if (again) this.toggleMenu(kind, again, key);
        });
      }
      if (kind === 'subs') {
        const subs = d.subscribers || [];
        const person = (group, x, type) => ({ group, value: x.id, label: x.name, icon: mcAvatar(x.name, type), meta: x.me ? t('我', 'Me') : '',
          current: subs.some(s => s.id === x.id && s.kind === type), person: { id: x.id, kind: type, name: x.name } });
        const items = [...this.directory.members.map(x => person(t('成员', 'Members'), x, 'member')), ...this.directory.agents.map(x => person(t('智能体', 'Agents'), x, 'agent'))];
        return this.openPop('subs', anchor, '', { key: 'subscribers', source: items, multi: true });
      }
      const row = this.propertyRows(d)[key], def = row?.def;
      if (!def || def.type === 'other' || def.type === 'checkbox') return;
      if (['number', 'date', 'text', 'url'].includes(def.type)) {
        this.openPop('propform', anchor, this.propertyForm(def, row.value), { key, def, value: row.value });
        // A browser takes the value attribute; set the property as well so every engine shows it.
        const input = this.pop?.el.querySelector('[data-field="prop-input"]');
        if (input) {
          input.value = this.propertyInput(def, row.value);
          input.focus({ preventScroll: true });
        }
        return;
      }
      const items = this.propertyChoices(def, row.value);
      return this.openPop('prop', anchor, '', { key: 'prop', def, value: row.value, source: items, multi: def.type === 'multi_select' || def.type === 'multi_actor',
        index: Math.max(0, items.findIndex(x => x.current)) });
    }
    if (kind === 'filter') {
      // The projects have their names in the directory. Without it those the rows name are there to choose from.
      if (key === 'project' && this.board.takes?.includes(key) && !this.directory && this.caps.directory && !this.projectsAsked) {
        this.projectsAsked = true;
        return this.loadDirectory(() => this.toggleMenu(kind, this.find(`[data-mc="filter"][data-key="${key}"]`), key));
      }
      const values = this.choices(key);
      const items = [{ value: '', label: t('全部', 'All'), current: !this.board.filters[key] }, ...values.map(v => ({
        value: v, label: this.filterLabel(key, v), current: this.board.filters[key] === v,
        icon: key === 'status' && v !== 'open' ? mcStatusIcon(v) : key === 'priority' ? mcPriorityIcon(v) : '',
      }))];
      return this.openPop('filter', anchor, '', { key, source: items, filter: key === 'project' && values.length > 8 });
    }
    if (kind === 'field' || kind === 'create') {
      if (kind === 'field' && !this.canEdit(key)) return;
      if (['assignee', 'project', 'labels'].includes(key) && !this.directory) {
        if (!this.caps.directory) return;
        return this.loadDirectory(() => {
          const again = this.find(kind === 'field' ? `[data-mc="prop"][data-key="${key}"]` : `[data-mc="create-prop"][data-key="${key}"]`);
          if (again) this.toggleMenu(kind, again, key);
        });
      }
      const items = this.fieldItems(key, kind === 'create');
      const current = Math.max(0, items.findIndex(x => x.current));
      return this.openPop(kind, anchor, '', { key, source: items, index: current, numbers: key === 'status' || key === 'priority', multi: key === 'labels' });
    }
  }

  // Choices for one field, current one marked. People and lists come from the connection's directory.
  fieldItems(key, creating) {
    const { t, detail: d, directory: dir } = this;
    const draft = creating ? this.creating : null;
    const issue = draft ? null : d.issue;
    if (key === 'status' || key === 'priority') {
      const order = key === 'status' ? MC_STATUS_ORDER : MC_PRIORITY_ORDER;
      const now = draft ? draft[key] : issue[key];
      return order.filter(v => issueEnums[key].includes(v)).map(v => ({
        value: v, label: issueLabel(t, key, v), current: v === now, icon: key === 'status' ? mcStatusIcon(v) : mcPriorityIcon(v),
      }));
    }
    if (key === 'assignee') {
      const now = draft ? draft.assignee : null;
      const name = issue ? issue.assignee || (issue.mine ? this.active.user : '') : '';
      const kind = issue?.facts?.assigneeKind || 'member';
      const person = (group, label, x, kindName) => ({ group: label, value: x.id, kind: kindName, label: x.name, icon: mcAvatar(x.name, kindName),
        meta: kindName === 'agent' ? t('智能体', 'Agent') : kindName === 'squad' && Number.isSafeInteger(x.count) ? t(`${x.count} 人`, x.count === 1 ? '1 person' : `${x.count} people`) : '',
        current: now ? now.id === x.id && now.kind === kindName : !!name && x.name === name && (kind === kindName || (kindName === 'member' && !issue.facts?.assigneeKind)) });
      return [{ value: null, kind: 'none', label: t('未分配', 'Unassigned'), current: now ? false : issue ? !name : true, icon: `<span class="mc-av mc-av-none" aria-hidden="true"></span>` },
        ...dir.members.map(x => person('member', t('成员', 'Members'), x, 'member')),
        ...dir.agents.map(x => person('agent', t('智能体', 'Agents'), x, 'agent')),
        ...dir.squads.map(x => person('squad', t('小队', 'Squads'), x, 'squad'))];
    }
    if (key === 'project') {
      const now = draft ? draft.project?.id : null;
      const name = issue ? this.projectName(issue) : '';
      return [...(draft ? [{ value: null, label: t('无项目', 'No project'), current: !now, icon: icon('folder') }] : []),
        ...dir.projects.map(x => ({ value: x.id, label: x.name, current: draft ? now === x.id : x.name === name, icon: icon('folder') }))];
    }
    if (key === 'labels') {
      const have = draft ? new Set(draft.labels) : new Set(this.issueLabels(issue).map(l => l.id || ('name:' + l.name)));
      return dir.labels.map(x => ({ value: x.id, label: x.name, color: x.color, current: have.has(x.id) || (!draft && have.has('name:' + x.name)), icon: mcLabel({ name: '', color: x.color }) }));
    }
    return [];
  }

  popItems() {
    const pop = this.pop;
    if (!pop?.source) return [];
    const q = (pop.query || '').trim().toLowerCase();
    return pop.source.map((item, i) => ({ ...item, i })).filter(item => !q || String(item.label).toLowerCase().includes(q));
  }

  openPop(kind, anchor, html, extra = {}) {
    this.closePop(false);
    const doc = this.root.ownerDocument;
    const el = doc.createElement('div');
    el.className = 'mc-pop mc-pop-' + kind;
    this.root.append(el);
    this.pop = { kind, anchor, el, html, index: 0, query: '', ...extra };
    anchor?.setAttribute?.('aria-expanded', 'true');
    this.paintPop();
    // A list begins at the entry that is taken now.
    const first = el.querySelector('[data-field="menu-filter"], [data-field="dep-query"], [data-field="prop-input"]') || el.querySelector('[aria-selected="true"]') || el.querySelector('[role="menuitem"], [role="option"], button');
    if (kind !== 'mention') first?.focus({ preventScroll: true });
  }

  paintPop() {
    const pop = this.pop;
    if (!pop) return;
    const { t } = this;
    if (pop.kind === 'mention') pop.el.innerHTML = pickerHtml(pop.options, pop.index, t);
    else if (pop.confirm) {
      pop.el.innerHTML = `<div class="mc-menu mc-assign" role="group" aria-label="${t('指派', 'Assign')}"><p>${t('指派给 ', 'Assign to ')}<b>${esc(pop.confirm.label)}</b></p>` +
        `<p class="mc-hint">${t('指派并开始会让智能体马上开始干活。', 'Assign and start lets the agent begin right away.')}</p>` +
        actions(button('assign-only', t('只指派', 'Assign only'), 'mc-small'), button('assign-start', t('指派并开始', 'Assign and start'), 'mc-small mc-primary')) + '</div>';
    } else if (pop.kind === 'dep') {
      this.paintDepPop();
    } else if (pop.source) {
      const items = this.popItems();
      pop.index = Math.min(pop.index, Math.max(0, items.length - 1));
      const labels = { status: t('状态', 'Status'), priority: t('优先级', 'Priority'), assignee: t('负责人', 'Assignee'), project: t('项目', 'Project'), labels: t('标签', 'Labels'),
        subscribers: t('关注的人', 'Followers') };
      const placeholder = { status: t('改状态…', 'Change status…'), priority: t('改优先级…', 'Change priority…'), assignee: t('指派给…', 'Assign to…'),
        project: t('选择项目…', 'Choose project…'), labels: t('筛选标签…', 'Filter labels…'), subscribers: t('筛选成员…', 'Filter people…') }[pop.key] || t('筛选…', 'Filter…');
      const list = mcMenu({
        label: pop.def ? pop.def.name : labels[pop.key] || '', filter: pop.kind === 'filter' && !pop.filter ? undefined : pop.query, placeholder,
        items: items.map(item => ({ i: item.i, group: item.group, current: item.current, meta: item.meta, sep: item.sep, danger: item.clear,
          html: `${item.icon || ''}<span class="mc-opt-label">${esc(item.label)}</span>` })),
        index: pop.index, numbers: pop.numbers, multi: pop.multi, empty: t('没有匹配项', 'No matches'),
      });
      const field = pop.el.querySelector('[data-field="menu-filter"]');
      if (field && this.root.ownerDocument.activeElement === field) {
        const holder = this.root.ownerDocument.createElement('div');
        holder.innerHTML = list;
        pop.el.querySelector('.mc-menu-list').innerHTML = holder.querySelector('.mc-menu-list').innerHTML;
      } else pop.el.innerHTML = list;
    } else pop.el.innerHTML = pop.html;
    this.placePop();
  }

  placePop() {
    const { el, anchor, kind } = this.pop;
    if (!anchor?.getBoundingClientRect) return;
    const base = this.root.getBoundingClientRect(), r = anchor.getBoundingClientRect();
    // The @ list draws itself in an absolutely placed child; below a field it is measured to stay inside the panel.
    const child = kind === 'mention' && this.pop.below ? el.children[0] : null;
    const width = Math.max(el.offsetWidth, child?.offsetWidth || 0), height = Math.max(el.offsetHeight, child?.offsetHeight || 0);
    let left = r.left - base.left;
    if (kind === 'more' || kind === 'detail' || kind === 'comment') left = r.right - base.left - width;
    left = Math.max(8, Math.min(left, base.width - width - 8));
    const above = kind === 'mention' && !this.pop.below;
    let top = above ? r.top - base.top - height - 6 : r.bottom - base.top + 4;
    if (!above && top + height > base.height - 8 && r.top - base.top - height - 4 > 8) top = r.top - base.top - height - 4;
    if (top < 4) top = Math.max(4, r.bottom - base.top + 4);
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
  }

  closePop(restore = true) {
    const pop = this.pop;
    if (!pop) return false;
    this.pop = null;
    pop.el.remove();
    pop.anchor?.setAttribute?.('aria-expanded', 'false');
    if (restore && pop.anchor?.isConnected) pop.anchor.focus({ preventScroll: true });
    pop.closed?.();
    return true;
  }

  pick(index, clicked = false) {
    const pop = this.pop;
    if (!pop) return;
    if (pop.kind === 'mention') return this.insertPicked(index);
    if (pop.kind === 'dep') return this.pickDep(index);
    const item = clicked ? { ...pop.source?.[index], i: index } : this.popItems()[index];
    if (!item || item.label === undefined) return;
    if (pop.take) return pop.take(item);
    if (pop.kind === 'subs') {
      this.trigger = pop.anchor;
      this.closePop(true);
      return this.subscribe(item.current ? 'remove' : 'add', item.person);
    }
    if (pop.kind === 'prop') return this.pickProperty(item);
    if (pop.kind === 'filter') {
      this.closePop(false);
      return this.sift(pop.key, item.value);
    }
    if (pop.kind === 'create') return this.pickCreate(pop.key, item);
    if (pop.kind !== 'field') return;
    if (pop.key === 'labels') return this.toggleLabel(item);
    if (item.current) return this.closePop(true);
    if (pop.key === 'assignee' && item.kind === 'agent' && this.caps.assign) {
      pop.confirm = item;
      this.paintPop();
      return pop.el.querySelector('[data-mc="assign-start"]')?.focus({ preventScroll: true });
    }
    return this.applyField(pop.key, item, false);
  }

  assign(start) {
    const item = this.pop?.confirm;
    if (!item) return;
    if (this.pop.kind === 'create') {
      this.creating.assignee = { kind: item.kind, id: item.value, name: item.label };
      this.creating.start = start;
      this.closePop(true);
      return this.render('keep', false);
    }
    return this.applyField('assignee', item, start);
  }

  // One field, one write. The undo offer is the previous value, when it can be named exactly.
  applyField(key, item, start) {
    const d = this.detail, { t } = this;
    const anchor = this.pop?.anchor;
    this.closePop(true);
    if (!d) return;
    this.trigger = anchor?.isConnected ? anchor : this.trigger;
    const issue = d.issue, f = issue.facts || {};
    if (key === 'status' || key === 'priority') {
      const before = String(issue[key] || '');
      return this.change(key, item.value, item.label, {}, issueEnums[key].includes(before) ? { field: key, value: before, label: issueLabel(t, key, before) } : null);
    }
    if (key === 'assignee') {
      const name = issue.assignee || (issue.mine ? this.active.user : '');
      const kind = f.assigneeKind || 'member';
      const list = { member: this.directory.members, agent: this.directory.agents, squad: this.directory.squads }[kind] || [];
      const same = list.filter(x => x.name === name);
      const undo = !name ? { field: 'assignee', value: null, label: t('未分配', 'Unassigned') } :
        same.length === 1 ? { field: 'assignee', value: same[0].id, label: name, extra: { kind, start: false } } : null;
      const extra = item.value === null ? {} : { kind: item.kind, start: !!start };
      return this.change('assignee', item.value, item.value === null ? t('未分配', 'Unassigned') : item.label, extra, undo);
    }
    if (key === 'project') {
      const name = this.projectName(issue);
      const same = this.directory.projects.filter(x => x.name === name);
      return this.change('project', item.value, item.label, {}, same.length === 1 ? { field: 'project', value: same[0].id, label: name } : null);
    }
  }

  change(field, value, label, extra = {}, undo = null, undoing = false) {
    const d = this.detail, c = this.active, { t } = this;
    if (!d || !c || d.locked || d.needsReload) return;
    const names = { status: t('状态', 'Status'), priority: t('优先级', 'Priority'), assignee: t('负责人', 'Assignee'), project: t('项目', 'Project'),
      start: t('开始日期', 'Start date'), due: t('截止日期', 'Due date'), title: t('标题', 'Title') };
    const payload = { connectionId: c.id, issueId: d.issue.id, updated: d.issue.updated, changes: [{ field, value, ...extra }] };
    return this.run('edit', payload, result => {
      if (this.detail !== d || result.issue?.id !== d.issue.id || result.issue.key !== d.issue.key) return this.lockEdit();
      const issue = { ...d.issue, ...result.issue, facts: { ...d.issue.facts, ...(result.issue.facts || {}) } };
      if (['title', 'status', 'priority'].includes(field) && issue[field] !== value) return this.lockEdit();
      if (field === 'assignee') {
        issue.assignee = value === null ? '' : label;
        issue.facts.assigneeKind = value === null ? '' : extra.kind;
        issue.facts.unassigned = value === null;
      } else if (field === 'project') {
        Object.assign(issue, { project: label, projectId: value });
        issue.facts.hasProject = true;
      } else if (field === 'start' || field === 'due') issue.facts[field] = value;
      else if (field === 'status') delete issue.facts.statusName;
      // The read-back of a change carries no body: show what was sent until the re-read below brings the board's.
      else if (field === 'description') {
        issue.body = value;
        if (!undoing) this.descDrafts.delete(d.issue.id);
      }
      if (field === 'title') delete d.titleDraft;
      this.syncRow(issue, d.issue.mine);
      d.issue = issue;
      d.sections = {};
      delete d.activityError;
      d.undo = field === 'description' ? { text: undoing ? t('已撤销描述修改', 'Description change undone') : t('已保存描述', 'Description saved'), payload: undoing ? null : undo } :
        undoing ? { text: t('已撤销', 'Undone') + ' · ' + names[field] + ' ' + label, payload: null } :
          { text: names[field] + t('已改为 ', ' changed to ') + label, payload: undo };
      this.render(field === 'title' ? '[data-mc="title-edit"]' : field === 'description' && !this.descDrafts.has(d.issue.id) ? '[data-mc="desc-edit"]' : 'keep', false);
      // The board's revision moved: read it again before the next change.
      this.openDetail(d.row, 'quiet');
    });
  }

  // The offer names the write that puts the previous value back: a field edit, a property, a dependency or a follower.
  undo() {
    const u = this.detail?.undo?.payload;
    if (!u || this.held) return;
    this.trigger = this.$('.mc-undo-btn');
    this.detail.undo = null;
    if (u.op === 'property') return this.setProperty(u.def, u.value, u.label, true);
    if (u.op === 'blocker') return this.blocker(u.action, u.row, true);
    if (u.op === 'subscribe') return this.subscribe(u.action, u.person, true);
    return this.change(u.field, u.value, u.label, u.extra || {}, null, true);
  }

  toggleLabel(item) {
    const d = this.detail, c = this.active, { t } = this;
    if (!d || !c) return;
    const anchor = this.pop?.anchor;
    const add = !item.current;
    const payload = { connectionId: c.id, issueId: d.issue.id, add: add ? [item.value] : [], remove: add ? [] : [item.value] };
    this.trigger = anchor;
    this.closePop(true);
    return this.run('labels', payload, a => {
      if (this.detail !== d) return;
      d.issue.labels = a.labels;
      d.undo = { text: (add ? t('已添加标签 ', 'Label added: ') : t('已移除标签 ', 'Label removed: ')) + item.label,
        payload: null };
      this.render('keep', false);
      this.openDetail(d.row, 'quiet');
    });
  }

  pickDate(key) {
    const input = this.field('date-' + key);
    if (!input || !this.canEdit(key)) return;
    try {
      if (typeof input.showPicker === 'function') return input.showPicker();
    } catch { /* Fall back to the field itself. */ }
    input.classList.add('mc-date-open');
    input.focus({ preventScroll: true });
  }

  saveTitle() {
    const d = this.detail, { t } = this;
    if (!d || d.titleDraft === undefined) return;
    const value = d.titleDraft.trim();
    if (value === d.issue.title) {
      delete d.titleDraft;
      return this.render('[data-mc="title-edit"]', false);
    }
    if (!value || value.length > 100 || /[\p{Cc}]/u.test(value)) return this.invalid('title-input', t('请填写不超过 100 字的标题。', 'Use up to 100 characters.'));
    const before = d.issue.title;
    this.trigger = this.$('[data-mc="title-save"]');
    try {
      return this.change('title', value, value, {}, before && before.length <= 100 ? { field: 'title', value: before, label: before } : null);
    } finally { this.trigger = null; }
  }

  // Keep the read-back, never a replayable edit: an unconfirmed write needs a fresh read first.
  lockEdit() {
    const d = this.detail;
    if (!d) return;
    d.locked = d.unverified = true;
    d.undo = null;
    d.sections = {};
    const { board: b } = this;
    for (const list of [b, b.workspace]) if (list.rows?.some(item => item.id === d.issue.id)) Object.assign(list, emptyList(list.scope));
    for (const kept of [b.sifted, b.found]) kept.clear();
    b.hit = null;
    this.render('[data-mc="reload-issue"]', false);
    this.message(this.t('未能确认修改结果，请刷新或打开网页版核对。不要重复提交。', 'Change unconfirmed. Refresh or check the issue before trying again.'), 'uncertain', 'detail');
  }

  syncRow(issue, previouslyMine = issue.mine) {
    const { id, key, title, status, project, projectId, priority, mine, updated } = issue, { board: b, whole, shelf } = this, row = this.knownRow(id);
    const now = { key, title, status, project, priority, mine, updated, ...(projectId && { projectId }) }, passed = !!row && this.fits(row);
    const changed = !!row && ['status', 'priority', 'mine', 'projectId'].some(name => name in now && row[name] !== now[name]);
    for (const { rows } of this.shelves()) Object.assign(rows.find(item => item.id === id) || {}, now);
    // The program's own list is one shorter by now, so it goes on one row earlier.
    const shorten = list => Object.assign(list, { next: list.next && Math.max(1, list.next - 1), total: list.total && list.total - 1 });
    if (changed) for (const [k, list] of b.sifted) if (list !== shelf) b.sifted.delete(k); // made before the change
    if (shelf !== whole && passed && !this.fits(row) && shelf.rows?.includes(row)) shorten(shelf);
    if (!mine && b.rows?.some(item => item.id === id)) {
      b.rows = b.rows.filter(item => item.id !== id);
      shorten(b);
    } else if (mine && !previouslyMine && b.rows && !b.rows.some(item => item.id === id)) {
      b.rows.unshift(row || { id, ...now });
      if (b.total) b.total++;
    }
  }

  readExtra(section) {
    const d = this.detail;
    if (!d || !d.available?.includes(section) || !issueExtras.includes(section) || d.locked) return;
    const payload = { connectionId: this.active.id, issueId: d.issue.id, section };
    return this.run('section', payload, result => {
      if (d !== this.detail) return;
      d.sections[section] = result;
      this.render(`[data-extra="${section}"]`, false);
    });
  }

  // ── Followers, dependencies and custom properties: one write each, read back like the other fields. ──

  // Me (no person) or someone from the directory. The board answers with the whole list again.
  subscribe(action, person, undoing = false) {
    const d = this.detail, c = this.active, { t } = this;
    if (!d || !c || !this.canEdit('subscribe') || !['add', 'remove'].includes(action)) return;
    const payload = { connectionId: c.id, issueId: d.issue.id, action };
    if (person) Object.assign(payload, { userId: person.id, kind: person.kind });
    return this.run('subscribe', payload, a => {
      if (this.detail !== d) return;
      d.subscribers = mcSubscribers(a.subscribers);
      const text = action === 'add' ? (person ? t('已添加关注 ', 'Now following: ') + person.name : t('已关注', 'Following')) :
        (person ? t('已取消关注 ', 'No longer following: ') + person.name : t('已取消关注', 'Unfollowed'));
      d.undo = undoing ? { text: t('已撤销', 'Undone') + ' · ' + text, payload: null } :
        { text, payload: { op: 'subscribe', action: action === 'add' ? 'remove' : 'add', person } };
      this.render(person ? '[data-mc="subs-pick"]' : '[data-mc="subscribe-me"]', false);
      this.openDetail(d.row, 'quiet');
    });
  }

  // The shown issue waits for `row` (add) or stops waiting for it (remove).
  blocker(action, row, undoing = false) {
    const d = this.detail, c = this.active, { t } = this;
    if (!d || !c || !this.canEdit('blockers') || !row?.id || row.id === d.issue.id || !['add', 'remove'].includes(action)) return;
    return this.run('blocker', { connectionId: c.id, issueId: d.issue.id, action, blockerId: row.id }, a => {
      if (this.detail !== d) return;
      delete d.confirmDep;
      d.dependencies = mcDependencies(a.dependencies);
      const text = (action === 'add' ? t('已添加依赖 ', 'Now waiting on ') : t('已移除依赖 ', 'No longer waiting on ')) + row.key;
      d.undo = undoing ? { text: t('已撤销', 'Undone') + ' · ' + text, payload: null } :
        { text, payload: { op: 'blocker', action: action === 'add' ? 'remove' : 'add', row } };
      this.render('[data-mc="dep-add"]', false);
      this.openDetail(d.row, 'quiet');
    });
  }

  // Issues to wait for: the loaded rows matching the typed text, or the workspace search for it.
  depItems() {
    const pop = this.pop, d = this.detail;
    if (pop?.kind !== 'dep' || !d) return [];
    const deps = d.dependencies || { blockedBy: [], blocking: [] };
    const taken = new Set([d.issue.id, ...deps.blockedBy.map(x => x.id), ...deps.blocking.map(x => x.id)]);
    const query = (pop.query || '').trim(), q = query.toLowerCase();
    const searched = !!pop.results && pop.term === query;
    let rows = pop.results || [];
    if (!searched) {
      const seen = new Map();
      for (const r of [...this.shelves().flatMap(({ rows }) => rows), ...(this.children() || [])]) if (!seen.has(r.id)) seen.set(r.id, r);
      rows = [...seen.values()].filter(r => !q || `${r.key} ${r.title}`.toLowerCase().includes(q));
    }
    const items = rows.filter(r => !taken.has(r.id)).slice(0, 8).map(({ id, key, title, status }) => ({ kind: 'issue', row: { id, key, title, status } }));
    if (this.caps.search && query && !query.startsWith('-') && !searched) items.push({ kind: 'search' });
    return items;
  }

  paintDepPop() {
    const pop = this.pop, { t } = this;
    const items = this.depItems();
    const query = (pop.query || '').trim();
    pop.index = Math.min(pop.index, Math.max(0, items.length - 1));
    const rows = items.map((x, n) => x.kind === 'search' ?
      `<button type="button" role="option" tabindex="-1" class="mc-opt mc-dep-search" data-mc="dep-pick" data-i="${n}" aria-selected="${n === pop.index}">${icon('search')}` +
        `<span class="mc-opt-label">${t('在工作区搜索', 'Search the workspace for')} “${esc(query)}”</span><span class="mc-k" aria-hidden="true">↵</span></button>` :
      `<button type="button" role="option" tabindex="-1" class="mc-opt" data-mc="dep-pick" data-i="${n}" aria-selected="${n === pop.index}">${mcStatusIcon(x.row.status, 14)}` +
        `${stamp(x.row.key)}<span class="mc-opt-label">${esc(x.row.title)}</span></button>`).join('');
    const searching = this.busy?.op === 'depSearch';
    const note = pop.error ? `<p class="mc-menu-empty" role="status">${esc(pop.error)}</p>` : searching ? `<p class="mc-menu-empty" role="status">${t('搜索中…', 'Searching…')}</p>` :
      !items.length ? `<p class="mc-menu-empty">${pop.results ? t('没有可添加的任务', 'No issue to add') : t('输入编号或标题', 'Type a key or title')}</p>` : '';
    const head = pop.results && pop.term === query ? `<div class="mc-menu-group">${t('搜索结果', 'Results')}</div>` : '';
    const list = `<div class="mc-menu-list" role="listbox" aria-label="${t('选择要等待的任务', 'Choose the issue to wait on')}">${head}${rows}${note}</div>`;
    const field = pop.el.querySelector('[data-field="dep-query"]');
    if (field) {
      const holder = this.root.ownerDocument.createElement('div');
      holder.innerHTML = list;
      pop.el.querySelector('.mc-menu-list').innerHTML = holder.querySelector('.mc-menu-list').innerHTML;
      return;
    }
    const filter = `<div class="mc-menu-filter"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/>` +
      `<path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><input type="text" data-field="dep-query" maxlength="200" ` +
      `placeholder="${t('搜索编号或标题…', 'Search keys or titles…')}" aria-label="${t('等待哪个任务', 'Issue to wait on')}" autocomplete="off" spellcheck="false"></div>`;
    pop.el.innerHTML = `<div class="mc-menu mc-dep-menu">${filter}${list}<div class="mc-picker-foot" aria-hidden="true">${t('↑↓ 选择 · ↵ 添加 · esc 关闭', '↑↓ select · ↵ add · esc close')}</div></div>`;
  }

  pickDep(index) {
    const item = this.depItems()[index];
    if (!item) return;
    if (item.kind === 'search') return this.searchDeps();
    this.trigger = this.pop?.anchor;
    this.closePop(true);
    return this.blocker('add', item.row);
  }

  searchDeps() {
    const pop = this.pop, d = this.detail, c = this.active;
    const query = (pop?.query || '').trim();
    if (pop?.kind !== 'dep' || !d || !c || !query || !this.caps.search || query.startsWith('-') || this.held) return;
    pop.error = '';
    const id = d.issue.id;
    this.run('depSearch', { connectionId: c.id, query }, a => {
      if (this.pop !== pop || this.detail?.issue.id !== id) return;
      Object.assign(pop, { results: a.items, term: query, index: 0 });
      this.paintPop();
    }, () => this.request('search', { connectionId: c.id, query }), { quiet: true });
    this.paintPop();
  }

  editProperty(el, i) {
    const d = this.detail, { t } = this;
    if (!d || !this.canEdit('properties')) return;
    const row = this.propertyRows(d)[i];
    if (!row?.def || row.def.type === 'other') return;
    if (row.def.type !== 'checkbox') return this.toggleMenu('prop', el, i);
    const on = [true, 'true'].includes(row.value?.value);
    return this.setProperty(row.def, !on, on ? t('否', 'No') : t('是', 'Yes'));
  }

  // Choices as ids: options of a select, members for people. What the board named another way stays as it came.
  propertyIds(def, value) {
    const list = def.type === 'actor' || def.type === 'multi_actor' ? this.directory?.members || [] : def.options;
    return propertyItems(value?.value).map(v => list.find(x => x.id === v || x.name === v)?.id || v);
  }

  // The value to send to put this one back exactly (an undo).
  propertyRaw(def, v) {
    if (!this.propertySet(v)) return null;
    const type = def.type;
    if (type === 'multi_select' || type === 'multi_actor') return this.propertyIds(def, v);
    if (type === 'select' || type === 'actor') return this.propertyIds(def, v)[0] ?? null;
    if (type === 'checkbox') return [true, 'true'].includes(v.value);
    if (type === 'number') return Number(v.value);
    if (type === 'date') return day(String(v.value)) || null;
    return String(v.value);
  }

  propertyInput(def, value) {
    if (!this.propertySet(value)) return '';
    return def.type === 'date' ? day(String(value.value)) : String(value.value ?? '');
  }

  propertyChoices(def, value) {
    const { t } = this;
    const have = this.propertyIds(def, value);
    const multi = def.type === 'multi_select' || def.type === 'multi_actor';
    const items = def.type === 'select' || def.type === 'multi_select' ?
      def.options.map(o => ({ value: o.id, label: o.name, current: have.includes(o.id) })) :
      (this.directory?.members || []).map(m => ({ value: m.id, label: m.name, icon: mcAvatar(m.name), current: have.includes(m.id), meta: m.me ? t('我', 'Me') : '' }));
    if (this.propertySet(value)) items.push({ value: null, label: multi ? t('全部清除', 'Clear all') : t('清除', 'Clear'), clear: true, sep: true, icon: icon('close') });
    return items;
  }

  propertyForm(def, value) {
    const { t } = this;
    const type = def.type;
    const hint = { number: t('数字', 'A number'), date: '', text: t('文字', 'Text'), url: t('网址', 'Web address') }[type];
    const input = `<input class="mc-control" data-field="prop-input" type="${type === 'date' ? 'date' : 'text'}"${type === 'number' ? ' inputmode="decimal"' : type === 'url' ? ' inputmode="url"' : ''} ` +
      `maxlength="500" autocomplete="off" spellcheck="false" value="${esc(this.propertyInput(def, value))}" aria-label="${esc(def.name)}" placeholder="${esc(hint)}">`;
    return `<div class="mc-menu mc-propform" role="dialog" aria-label="${esc(def.name)}"><b class="mc-propform-h">${esc(def.name)}</b>${input}` +
      `<p class="mc-field-error" role="alert" hidden></p><div class="mc-row mc-actions">` +
      `${this.propertySet(value) ? button('prop-clear', t('清除', 'Clear'), 'mc-small mc-quiet mc-danger') : ''}${button('prop-save', t('保存', 'Save'), 'mc-small mc-primary')}</div></div>`;
  }

  pickProperty(item) {
    const pop = this.pop, def = pop?.def;
    if (!def) return;
    const multi = def.type === 'multi_select' || def.type === 'multi_actor';
    const ids = this.propertyIds(def, pop.value);
    this.trigger = pop.anchor;
    this.closePop(true);
    if (item.clear) return this.setProperty(def, null, '');
    if (multi) {
      const next = item.current ? ids.filter(x => x !== item.value) : [...ids, item.value];
      return this.setProperty(def, next.length ? next : null, item.label);
    }
    if (item.current) return;
    return this.setProperty(def, item.value, item.label);
  }

  saveProperty(clear) {
    const pop = this.pop, { t } = this;
    if (pop?.kind !== 'propform') return;
    const def = pop.def, input = pop.el.querySelector('[data-field="prop-input"]');
    const raw = clear ? '' : String(input?.value ?? '').trim();
    const set = this.propertySet(pop.value);
    let value = raw, error = '';
    if (!raw) value = null;
    else if (def.type === 'number') {
      if (!/^-?\d+(\.\d+)?$/.test(raw) || !Number.isFinite(Number(raw))) error = t('请填写数字。', 'Enter a number.');
      else value = Number(raw);
    } else if (def.type === 'date') {
      if (day(raw) !== raw || !Number.isFinite(Date.parse(raw))) error = t('请选择日期。', 'Choose a date.');
    } else if (raw.length > 500 || /[\p{Cc}]/u.test(raw)) error = t('最多 500 字，不能换行。', 'Up to 500 characters on one line.');
    else if (def.type === 'url' && !/^https?:\/\/\S+$/i.test(raw)) error = t('请填写完整的网址，含协议。', 'Enter a full web address with its scheme.');
    if (error) {
      const slot = pop.el.querySelector('.mc-field-error');
      slot.textContent = error;
      slot.hidden = false;
      input?.setAttribute('aria-invalid', 'true');
      return input?.focus({ preventScroll: true });
    }
    const same = value === null ? !set : set && String(this.propertyRaw(def, pop.value)) === String(value);
    this.trigger = pop.anchor;
    this.closePop(true);
    if (same) return;
    return this.setProperty(def, value, value === null ? '' : def.type === 'date' ? this.dateLabel(value) : String(value));
  }

  // One property, one write; `next` null unsets it. The undo offer puts the previous value back, or unsets it.
  setProperty(def, next, label, undoing = false) {
    const d = this.detail, c = this.active, { t } = this;
    if (!d || !c || !def || !this.canEdit('properties')) return;
    const before = (d.properties || []).find(v => v.id === def.id) || null;
    const previous = this.propertyRaw(def, before), previousLabel = this.propertyText(def, before);
    return this.run('property', { connectionId: c.id, issueId: d.issue.id, propertyId: def.id, value: next }, a => {
      if (this.detail !== d) return;
      d.properties = mcPropertyValues(a.properties);
      const now = d.properties.find(v => v.id === def.id);
      const text = next === null ? t('已清除 ', 'Cleared ') + def.name : def.name + t('已改为 ', ' changed to ') + (this.propertyText(def, now) || label);
      d.undo = undoing ? { text: t('已撤销', 'Undone') + ' · ' + def.name, payload: null } :
        { text, payload: { op: 'property', def, value: previous, label: previousLabel } };
      this.render('keep', false);
      this.openDetail(d.row, 'quiet');
    });
  }

  // ── Agent runs: the card reads the runs once per opening, the drawer shows them and their messages. ──

  // The oldest is read again when it is opened again. A run whose end is not known stays: its lock does with it.
  runEntry(id) {
    if (!this.runData.has(id)) {
      const old = this.runData.size >= RUNS_KEPT && [...this.runData].find(([, entry]) => !entry.uncertain);
      if (old) this.runData.delete(old[0]);
      this.runData.set(id, { runs: null, logs: new Map() });
    }
    return this.runData.get(id);
  }

  loadRuns() {
    const d = this.detail;
    if (!d || this.busy || !this.caps.runs || d.locked || d.needsReload || this.page !== 'issues' || this.runData.has(d.issue.id)) return false;
    const id = d.issue.id, entry = this.runEntry(id);
    this.run('runs', { connectionId: this.active.id, issueId: id }, a => {
      Object.assign(entry, { runs: mcRuns(a.runs), error: '', at: Date.now() });
      if (this.detail?.issue.id === id) this.paintRuns();
      this.afterDetail();
    }, undefined, { quiet: true });
    return true;
  }

  // Tokens only for an issue that has runs; read once after them, and again after a refresh.
  loadUsage() {
    const d = this.detail;
    if (!d || this.busy || !this.caps.usage || d.locked || d.needsReload || this.page !== 'issues') return false;
    const entry = this.runData.get(d.issue.id);
    if (!entry?.runs?.length || entry.usage !== undefined) return false;
    const id = d.issue.id;
    entry.usage = null;
    this.run('usage', { connectionId: this.active.id, issueId: id }, a => {
      entry.usage = mcUsage(a.usage);
      if (this.detail?.issue.id === id) this.paintRuns();
      this.afterDetail();
    }, undefined, { quiet: true });
    return true;
  }

  // Asked for: the card's retry, the drawer's refresh. Never on a timer.
  readRuns() {
    const d = this.detail, c = this.active;
    if (!d || !c || !this.caps.runs || d.locked || d.needsReload) return;
    const id = d.issue.id;
    return this.run('runs', { connectionId: c.id, issueId: id }, a => {
      if (this.detail?.issue.id !== id) return;
      Object.assign(this.runEntry(id), { runs: mcRuns(a.runs), error: '', uncertain: false, confirm: false, at: Date.now(), usage: undefined });
      this.paintRuns();
      if (this.drawer?.issueId === id && this.drawer.run === null) this.scrollDrawer();
      this.afterDetail();
    });
  }

  readLog(runId, append) {
    const d = this.detail, c = this.active;
    const entry = d && this.runData.get(d.issue.id);
    if (!entry || !c || !this.caps.runs || d.locked || d.needsReload) return;
    const id = d.issue.id, log = entry.logs.get(runId);
    const payload = { connectionId: c.id, issueId: id, runId };
    if (append && log?.messages.length) payload.since = log.messages.at(-1).seq;
    return this.run('runMessages', payload, a => {
      if (this.detail?.issue.id !== id) return;
      const kept = append && log ? log.messages : [], seen = new Set(kept.map(m => m.seq));
      entry.logs.set(runId, { messages: [...kept, ...mcRunMessages(a.messages).filter(m => !seen.has(m.seq))].slice(-1000), more: a.more === true, at: Date.now() });
      if (this.drawer?.issueId === id && this.drawer.run === runId) this.paintDrawer(true);
      this.afterDetail();
    });
  }

  rerun() {
    const d = this.detail, c = this.active, { t } = this;
    if (!d || !c || !this.caps.rerun || d.locked || d.needsReload || this.runData.get(d.issue.id)?.uncertain) return;
    const id = d.issue.id;
    return this.run('rerun', { connectionId: c.id, issueId: id }, a => this.afterRun(d, id, a, t('已重新排队运行。', 'The run was queued again.')));
  }

  cancelRun() {
    const d = this.detail, c = this.active, { t } = this;
    const entry = d && this.runData.get(d.issue.id), run = entry?.runs?.[0];
    if (!run || !c || !this.caps.cancelRun || !entry.confirm || d.locked || d.needsReload) return;
    const id = d.issue.id;
    return this.run('cancelRun', { connectionId: c.id, issueId: id, runId: run.id }, a => this.afterRun(d, id, a, t('已停止运行。', 'Run stopped.')));
  }

  // The runs as read back after a rerun or a cancel, or read again when none came back.
  afterRun(d, id, a, text) {
    if (a.runs) Object.assign(this.runEntry(id), { runs: mcRuns(a.runs), error: '', uncertain: false, confirm: false, at: Date.now(), usage: undefined });
    else this.runData.delete(id);
    if (this.detail?.issue.id !== id) return;
    this.paintRuns('[data-mc="runs-open"]');
    // The issue may have moved (its status, its version): read it again, the runs come along when needed.
    // The note follows that read, which redraws the page.
    this.openDetail(d.row, 'quiet', () => this.message(text, 'success', 'detail'));
  }

  drawerHtml(d) {
    if (this.drawer?.issueId !== d.issue.id) return '';
    return `<section class="mc-drawer" role="dialog" aria-labelledby="mc-drawer-title">${this.drawerInner(d)}</section>`;
  }

  drawerInner(d) {
    const { t } = this, dr = this.drawer;
    if (dr.ext) return this.extensionIssue.drawer(dr.ext);
    const entry = this.runData.get(d.issue.id);
    const run = dr.run !== null ? entry?.runs?.find(r => r.id === dr.run) : null;
    const log = run && entry.logs.get(run.id);
    const tools = this.runTools();
    const agent = run && (run.agent || t('智能体', 'Agent'));
    const head = `<header class="mc-drawer-head">${run ? `<button type="button" class="mc-ibtn mc-sm" data-mc="runs-back" aria-label="${t('返回运行列表', 'Back to runs')}">${icon('back')}</button>` : ''}` +
      `<h4 id="mc-drawer-title" class="mc-drawer-title" tabindex="-1">${run ? `${mcAvatar(agent, 'agent')}<bdi>${esc(agent)}</bdi>${mcRunState(run.status, t)}` : t('运行记录', 'Run history')}</h4>` +
      `<span class="mc-grow"></span><button type="button" class="mc-btn mc-small mc-ghost" data-mc="runs-reload" title="${t('不会自动刷新，点此读取最新的', 'Nothing refreshes on its own: click to read the latest')}">` +
      `${icon('refresh')}<span>${t('刷新', 'Refresh')}</span></button>` +
      `<button type="button" class="mc-ibtn mc-sm" data-mc="runs-close" aria-label="${t('关闭运行记录', 'Close run history')}">${icon('close')}</button></header>`;
    const loading = `<p class="mc-hint mc-drawer-empty">${t('读取中…', 'Loading…')}</p>`;
    const body = !run ? (entry?.runs ? mcRunList(entry.runs, tools) : entry?.error ? `<p class="mc-hint mc-drawer-empty">${esc(entry.error)}</p>` : loading) :
      log ? mcRunLog(log, tools) + (log.more ? button('run-more', t('加载更多', 'Load more'), 'mc-small mc-ghost mc-run-more') : '') : loading;
    const at = run ? log?.at : entry?.at;
    return head + `<div class="mc-scroll mc-drawer-body" data-mc-scroll="drawer">${body}</div>` +
      (at ? `<p class="mc-drawer-foot">${t('读取于 ', 'Read at ')}${clock(new Date(at))}</p>` : '');
  }

  paintDrawer(bottom = false) {
    const d = this.detail, el = this.$('.mc-drawer');
    if (!d || !el) return;
    const keep = el.contains(this.root.ownerDocument.activeElement) ? this.focusKey() : null;
    const top = el.querySelector('.mc-drawer-body')?.scrollTop || 0;
    el.innerHTML = this.drawerInner(d);
    const body = el.querySelector('.mc-drawer-body');
    if (body) body.scrollTop = bottom ? body.scrollHeight : top;
    (keep && this.find(keep.selector) || (keep ? el.querySelector('.mc-drawer-title') : null))?.focus({ preventScroll: true });
  }

  // The newest sits at the bottom of both lists.
  scrollDrawer() {
    const body = this.$('.mc-drawer-body');
    if (body) body.scrollTop = body.scrollHeight;
  }

  openDrawer() {
    const d = this.detail;
    if (!d || !this.caps.runs || this.page !== 'issues') return;
    this.drawer = { issueId: d.issue.id, run: null };
    // In a narrow window the fields sit over the main column: the drawer takes their place.
    this.propsOpen = false;
    this.render('.mc-drawer-title', false);
    this.scrollDrawer();
    if (!this.runData.get(d.issue.id)?.runs) return this.readRuns();
  }

  closeDrawer() {
    if (!this.drawer) return;
    const from = this.drawer.ext ? `[data-mc="ext-all"][data-key="${this.drawer.ext}"]` : '[data-mc="runs-open"]';
    const back = this.find(from)?.getClientRects().length ? from : '.mc-detail .mc-title';
    this.drawer = null;
    delete this.scroll.drawer;
    this.render(back, false);
  }

  drawerBack() {
    const dr = this.drawer;
    if (!dr || dr.run === null) return;
    const i = this.runData.get(dr.issueId)?.runs?.findIndex(r => r.id === dr.run) ?? -1;
    dr.run = null;
    dr.area = false;
    this.render(i >= 0 ? `[data-mc="run-open"][data-i="${i}"]` : '.mc-drawer-title', false);
    this.scrollDrawer();
  }

  openRun(i) {
    const d = this.detail, entry = d && this.runData.get(d.issue.id), run = entry?.runs?.[i];
    if (!run || this.drawer?.issueId !== d.issue.id) return;
    this.drawer.run = run.id;
    this.render('.mc-drawer-title', false);
    this.scrollDrawer();
    if (!entry.logs.has(run.id)) return this.readLog(run.id, false);
  }

  // ── Mentions: the panel owns the events, the composer module the text and the list. ──

  // The text state behind a field that takes @: the comment box, the new issue's description, or the description editor.
  textState(field) {
    const d = this.detail;
    if (field === 'create-body') return this.creating?.body || null;
    if (field === 'desc-body') return d && this.descDrafts.get(d.issue.id) || null;
    return d ? this.composer(d.issue.id) : null;
  }

  typed(el) {
    const field = el.dataset.field;
    const s = this.textState(field);
    if (!s) return;
    const before = s.mentions.length;
    s.text = el.value;
    s.caret = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    if (field === 'desc-body') {
      // Links already in the description are not new mentions: only the text around them is matched.
      s.mentions = syncMentions({ text: maskLinks(s.text).masked, mentions: s.mentions }).mentions;
      this.paintDescTools();
    } else Object.assign(s, syncMentions(s));
    if (field === 'comment-body') {
      if (s.mentions.length !== before) {
        this.paintDock(true);
        el = this.field('comment-body') || el;
        if (this.pop?.kind === 'mention') this.pop.field = el;
      } else this.syncComment();
    }
    this.mentionFor(el, s);
  }

  mentionFor(el, s) {
    const found = this.caps.directory ? mentionQuery(s.text, s.caret) : null;
    if (!found) {
      if (this.pop?.kind === 'mention') this.closePop(false);
      return;
    }
    if (!this.directory) {
      if (!this.held) this.loadDirectory(() => {
        const field = this.field(el.dataset.field);
        if (field) this.mentionFor(field, s);
      }, true);
      return;
    }
    const options = mentionOptions(this.directory, found.query);
    if (this.pop?.kind === 'mention' && this.pop.field === el) {
      this.pop.options = options;
      this.pop.index = Math.min(this.pop.index, Math.max(0, options.length - 1));
      return this.paintPop();
    }
    // The comment box opens the list above itself; the larger text fields open it below.
    const below = el.dataset.field !== 'comment-body';
    this.openPop('mention', below ? el.closest('.mc-desc-editing') || el : el.closest('.mc-dock') || el, '', { field: el, options, state: s, below });
    if (below && this.pop) {
      this.pop.el.classList.add('mc-pop-below');
      this.placePop();
    }
  }

  openMention(key = 'comment-body') {
    const box = this.field(key);
    const d = this.detail;
    if (!box || !d || box.disabled || box.readOnly || box.hasAttribute?.('readonly')) return;
    const s = this.textState(key);
    if (!s) return;
    const at = typeof box.selectionStart === 'number' ? box.selectionStart : box.value.length;
    const lead = at > 0 && !/\s/.test(box.value[at - 1]) ? ' @' : '@';
    box.value = box.value.slice(0, at) + lead + box.value.slice(at);
    box.focus({ preventScroll: true });
    box.setSelectionRange?.(at + lead.length, at + lead.length);
    if (typeof box.selectionStart !== 'number') box.selectionStart = at + lead.length;
    this.typed(box);
  }

  insertPicked(index) {
    const pop = this.pop;
    const option = pop?.options?.[index];
    if (!option) return;
    const s = pop.state, el = pop.field;
    Object.assign(s, insertMention(s, option));
    this.closePop(false);
    if (!el.isConnected) return;
    el.value = s.text;
    if (el.dataset.field === 'comment-body') this.paintDock(true);
    else {
      el.focus({ preventScroll: true });
      el.setSelectionRange?.(s.caret, s.caret);
      if (el.dataset.field === 'desc-body') this.paintDescTools();
    }
  }

  openMentionIssue(el) {
    const id = el.dataset.id;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id || '')) return;
    const row = this.knownRow(id);
    if (row) return this.openDetail(row);
    const key = el.textContent.trim().replace(/^@/, '');
    if (!this.caps.search || !/^[\w-]{1,40}$/.test(key)) return this.message(this.t('这个任务不在已读取的列表中，可在「全部」里搜索。', 'That issue is not in a loaded list. Search for it under All.'), 'info', 'detail');
    this.board.query = key;
    this.board.search = true;
    this.detail = null;
    this.render('[data-field="query"]', false);
    return this.seek(true);
  }

  // ── New issue sheet. Its draft stays for this visit until it is created or the window closes. ──

  // `who` has the issue already filled in, as the one to do it or as the project it is for, on the page where somebody asked for it.
  openCreate(sub, who = null) {
    if (!this.caps.create || !(who ? this.page === 'area' : this.page === 'issues')) return;
    const d = this.detail;
    if (sub && !d) return;
    const parent = sub ? { id: d.issue.id, key: d.issue.key, title: d.issue.title } : null;
    const typed = this.creating && (this.creating.title + this.creating.body.text).trim();
    if (!this.creating || this.creating.parent?.id !== parent?.id || (who && !typed)) {
      this.creating = { parent, title: '', body: emptyComposer(), status: 'todo', priority: 'none', assignee: null, start: false,
        project: null, labels: [], due: '' };
    }
    delete this.creating.closed;
    if (who?.kind === 'project') this.creating.project = { id: who.id, name: who.name };
    else if (who) Object.assign(this.creating, { assignee: who, start: who.kind === 'agent' });
    this.render('[data-field="create-title"]', false);
  }

  closeCreate() {
    if (!this.creating || this.creating.closed) return false;
    // Closing keeps the draft for this visit; only creating it or leaving the window drops it.
    this.creating.closed = true;
    this.render(this.page === 'area' ? '.ar-hl [data-key="give"]' : this.creating.parent ? '[data-mc="create-sub"]' : '[data-mc="create"]', false);
    return true;
  }

  createSheet() {
    const s = this.creating;
    if (!s || s.closed) return '';
    const { t } = this;
    const pill = (key, html, label) => `<button type="button" class="mc-pill" data-mc="create-prop" data-key="${key}" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(label)}">${html}${icon('caret')}</button>`;
    const dir = !!this.caps.directory;
    const labels = s.labels.map(id => this.directory?.labels.find(l => l.id === id)).filter(Boolean);
    const pills = pill('status', mcStatusIcon(s.status, 15) + `<span>${esc(issueLabel(t, 'status', s.status))}</span>`, t('状态', 'Status')) +
      pill('priority', mcPriorityIcon(s.priority) + `<span>${esc(issueLabel(t, 'priority', s.priority))}</span>`, t('优先级', 'Priority')) +
      (dir ? pill('assignee', s.assignee ? mcAvatar(s.assignee.name, s.assignee.kind) + `<span>${esc(s.assignee.name)}${s.assignee.kind === 'agent' && s.start ? t(' · 开始', ' · start') : ''}</span>` :
        `<span class="mc-muted">${t('负责人', 'Assignee')}</span>`, t('负责人', 'Assignee')) +
        pill('project', icon('folder') + (s.project ? `<span>${esc(s.project.name)}</span>` : `<span class="mc-muted">${t('项目', 'Project')}</span>`), t('项目', 'Project')) +
        (this.caps.labels ? pill('labels', labels.length ? labels.map(mcLabel).join('') : `<span class="mc-muted">${t('标签', 'Labels')}</span>`, t('标签', 'Labels')) : '') : '') +
      `<label class="mc-pill mc-pill-date">${icon('cal')}<span class="mc-muted">${t('截止', 'Due')}</span><input type="date" data-field="create-due" aria-label="${t('截止日期', 'Due date')}"></label>`;
    const at = dir ? t('，输入 @ 提及成员或智能体', ', type @ to mention') : '';
    return `<div class="mc-cover"><section class="mc-create" role="dialog" aria-modal="true" aria-labelledby="mc-create-title">
      <header class="mc-create-head"><b id="mc-create-title">${s.parent ? t('新建子任务', 'New sub-issue') : t('新建任务', 'New issue')}</b>
        ${s.parent ? `<span class="mc-badge">${t('父任务 ', 'Parent ')}<bdi>${esc(s.parent.key)}</bdi></span>` : ''}<span class="mc-grow"></span>
        <button type="button" class="mc-ibtn mc-sm" data-mc="create-cancel" aria-label="${t('关闭', 'Close')}">${icon('close')}</button></header>
      <div class="mc-create-main"><input type="text" class="mc-create-title" data-field="create-title" maxlength="200" placeholder="${t('标题', 'Title')}" aria-label="${t('标题', 'Title')}" autocomplete="off">
        <textarea class="mc-create-body" data-field="create-body" rows="7" maxlength="10000" placeholder="${t('描述（可选）', 'Description (optional)')}${at}" aria-label="${t('描述', 'Description')}"></textarea></div>
      <div class="mc-create-pills">${pills}</div>
      <footer class="mc-create-foot"><span class="mc-hint">${sendKeyName()} ${t('创建', 'to create')}</span><span class="mc-grow"></span>
        ${button('create-cancel', t('取消', 'Cancel'), 'mc-small')}${button('create-submit', t('创建', 'Create'), 'mc-small mc-primary', '', s.title.trim() ? '' : 'disabled')}</footer></section></div>`;
  }

  pickCreate(key, item) {
    const s = this.creating;
    if (!s) return;
    if (key === 'labels') {
      const at = s.labels.indexOf(item.value);
      if (at < 0) s.labels.push(item.value);
      else s.labels.splice(at, 1);
      const anchor = this.pop.anchor;
      this.render('keep', false);
      const again = this.find('[data-mc="create-prop"][data-key="labels"]') || anchor;
      return this.toggleMenu('create', again, 'labels');
    }
    if (key === 'assignee' && item.kind === 'agent' && this.caps.assign) {
      this.pop.confirm = item;
      this.paintPop();
      return this.pop.el.querySelector('[data-mc="assign-start"]')?.focus({ preventScroll: true });
    }
    if (key === 'status' || key === 'priority') s[key] = item.value;
    else if (key === 'assignee') {
      s.assignee = item.value === null ? null : { kind: item.kind, id: item.value, name: item.label };
      s.start = false;
    } else if (key === 'project') s.project = item.value === null ? null : { id: item.value, name: item.label };
    this.closePop(false);
    this.render(`[data-mc="create-prop"][data-key="${key}"]`, false);
  }

  submitCreate() {
    const s = this.creating, c = this.active, { t } = this;
    if (!s || s.closed || !c) return;
    const title = s.title.trim();
    if (!title) return this.invalid('create-title', t('请填写标题。', 'Enter a title.'));
    if (title.length > 200 || /[\p{Cc}]/u.test(title)) return this.invalid('create-title', t('标题最多 200 字，不能有换行等控制字符。', 'Use up to 200 characters without line breaks.'));
    const payload = { connectionId: c.id, title };
    const description = composeBody(s.body.text, s.body.mentions).trim();
    if (description) payload.description = description;
    if (s.status) payload.status = s.status;
    if (s.priority && s.priority !== 'none') payload.priority = s.priority;
    if (s.assignee) {
      payload.assignee = { kind: s.assignee.kind, id: s.assignee.id };
      payload.start = !!s.start;
    }
    if (s.project) payload.project = s.project.id;
    if (s.parent) payload.parentId = s.parent.id;
    if (s.due) payload.due = s.due;
    if (s.labels.length) payload.labels = [...s.labels];
    return this.run('create', payload, a => {
      const issue = a.issue;
      const row = { id: issue.id, key: String(issue.key || ''), title: String(issue.title || title), status: issue.status || s.status,
        priority: issue.priority || s.priority, project: issue.project || s.project?.name || '', ...(s.project && { projectId: s.project.id }), mine: issue.mine === true, ...(issue.updated ? { updated: issue.updated } : {}) };
      this.creating = null;
      const area = this.page === 'area' ? this.areas.place : null;
      this.page = 'issues';
      const d = this.detail;
      const note = () => this.message((s.parent ? t('已创建子任务 ', 'Sub-issue created: ') : t('已创建 ', 'Created ')) + row.key, 'success', 'detail');
      if (s.parent && d?.issue.id === s.parent.id) {
        d.children?.push(row);
        this.render('[data-mc="create-sub"]', false);
        return note();
      }
      const list = row.mine && this.board.rows ? this.board : this.board.workspace;
      list.rows?.unshift(row);
      if (list.total) list.total++;
      this.render('[data-mc="create"]', false);
      if (this.caps.get) return this.openDetail({ ...row, area }, false, note);
      note();
    });
  }

  // ── Command page: one scan per CLI, help on selection, runs behind an in-panel confirmation. ──

  // `from` is what led here when it was not the ⋯ menu: it has focus again on the way back. Without a `tab` the page
  // opens on what is new, or on the features. `command` is one to have on show, with its first arguments; the way back
  // from it leads to where it was opened (`away`). All of it is drawn at once: a wait for the scan stands over what is
  // there when it begins.
  openCli(tab = '', focus = '', from = '', command = null) {
    const own = tab !== 'extensions';
    if (own && !this.caps.cliScan) return;
    this.cli ||= { scan: null, bar: '', view: { tab, query: '', selected: null, open: false, expanded: new Set(), help: {}, run: null } };
    const v = this.cli.view;
    if (!own || v.tab === 'extensions') v.tab = tab;
    Object.assign(this.cli, { from, area: command?.area || null, away: !!command && !!(command.area || from) });
    if (command) {
      Object.assign(v, { tab: 'commands', query: '', run: null });
      this.chooseCli(command.path);
      v.run.values.args = [...command.args];
    }
    this.page = 'cli';
    this.selected = null;
    this.render(focus || CLI_TOP);
    if (command) this.seeCli();
    if (own) return this.cli.scan ? this.showHelp() : this.scanCli(false);
  }

  // The form of one command with its first arguments filled in, opened from the page of an area, or from an issue whose
  // control `from` has the focus again on the way back.
  openCommand(path, args, area, from = '') { return this.openCli('commands', '', from, { path, args, area }); }

  // The last tab: extensions, with the one named `key` on show. It needs no scan.
  openExtensions(key = '') { return this.extensionTab.open(key); }

  scanCli(refresh) {
    const c = this.active;
    if (!c || !this.cli) return;
    this.cli.asked = true;
    return this.run('cliScan', { connectionId: c.id, ...(refresh ? { refresh: true } : {}) }, a => {
      const v = this.cli.view;
      this.cli.scan = a;
      this.state.news = !!a.changes;
      v.help = {};
      if (v.selected && !this.cliNode(v.selected)) Object.assign(v, { selected: null, run: null, open: false });
      this.render(CLI_TOP, false);
      if (!refresh) this.seeCli();
      this.showHelp();
      if (a.partial) this.message(this.t('命令较多，只扫描了一部分。', 'Only part of the commands were scanned.'), 'info');
    });
  }

  // What the page is drawn with. The extensions draw themselves once for the page and the bar over it.
  cliOptions() {
    const { t, cli, active: c } = this;
    return { connection: { workspace: c.workspace, profile: profileLabel(t, c.profile), path: cli.scan?.location, windows: c.windows },
      scannable: !!this.caps.cliScan, goes: place => this.hasPlace(place), away: cli.away,
      split: (list, record, open) => split(list, record, open, { width: this.layout.width, hidden: false }, t), search: label => this.searchBox('cli-', label) };
  }

  cliPage() {
    const { t, cli } = this, options = { ...this.cliOptions(), extensions: this.extensionTab.parts() };
    cli.bar = cliBarHtml(cli.scan, cli.view, t, options);
    return cliPageHtml(cli.scan, cli.view, t, options);
  }

  // The bar of the command on show, drawn anew as its form is filled in. The focus is in the form.
  paintCliFoot() {
    const v = this.cli.view, node = this.cliNode(v.selected), foot = this.$('.cli-foot');
    if (node && foot) foot.innerHTML = cliFootHtml(node, v.help[node.path], v.run, this.t, this.cliOptions());
  }

  // Whether the window has the place the scan names: a page, or a tab of one.
  hasPlace(place) {
    const key = this.areas.pageOf(place) || place;
    return key !== 'cli' && this.places().some(p => p.key === key);
  }

  cliNode(path) {
    return this.cli?.scan?.nodes.find(n => n.path === path) || null;
  }

  // The request and readiness of the selected command, from the same values as its line.
  cliInput() {
    const v = this.cli?.view, node = this.cliNode(v?.selected), help = node && v.help[node.path];
    if (!node || !v.run || v.run.path !== node.path || !help || help.ok === false || help.pending) return null;
    return cliRunInput(node, help, v.run.values);
  }

  // Reads the help of the command on show unless it was read, and again when somebody left while it was being read.
  // `then` goes on with the command.
  showHelp(then) {
    const { tab, selected, help } = this.cli.view;
    return tab === 'commands' && this.cliNode(selected) && (!help[selected] || help[selected].pending) ? this.readHelp(selected, then) : then?.();
  }

  // `then` goes on with the command once its help is there, unless another one was chosen meanwhile.
  readHelp(path, then) {
    const v = this.cli.view, c = this.active;
    if (!c || this.held) return;
    v.help[path] = { pending: true };
    return this.run('cliHelp', { connectionId: c.id, path }, a => {
      v.help[path] = a;
      this.render('keep', false);
      if (v.selected === path) return then?.();
    });
  }

  // What stands in the fields goes into the values of the run. A folded option has no field and keeps its own.
  readCli() {
    const run = this.cli?.view.run;
    if (!run) return;
    const args = [...run.values.args], flags = { ...run.values.flags };
    for (const el of this.content.querySelectorAll('[data-field="cli-arg"]')) args[Number(el.dataset.i) || 0] = String(el.value ?? '').trim();
    for (const el of this.content.querySelectorAll('[data-field="cli-flag"]')) {
      const name = el.dataset.flag, value = el.type === 'checkbox' ? el.checked === true : String(el.value ?? '').trim();
      if (!name) continue;
      if (value) flags[name] = value;
      else delete flags[name];
    }
    run.values = { args: Array.from(args, v => v ?? ''), flags };
  }

  // The command `path` takes the place of the one on show, below its open groups. What was typed for it stays when it
  // is the same one, but nothing is asked any more. In a narrow window it covers the list.
  chooseCli(path) {
    const v = this.cli.view;
    if (v.selected !== path) v.more = false;
    if (v.run?.path !== path) v.run = { path, values: { args: [], flags: {} }, result: null };
    v.run.confirm = false;
    path.split(' ').slice(0, -1).forEach((_, i, words) => v.expanded.add(words.slice(0, i + 1).join(' ')));
    Object.assign(v, { selected: path, open: true });
  }

  // The row of the command on show comes into sight in the list beside it.
  seeCli(block = 'center') { this.$('.cli-sel')?.scrollIntoView?.({ block }); }

  // List and command share one column, and the command is on show.
  get cliCovers() { return this.cli?.view.open === true && !!this.$('.cli-tree') && !this.$('.cli-tree').getClientRects().length; }

  // Back to the list where it covers it, at the row of the command.
  cliToList() {
    if (!this.cliCovers) return false;
    const v = this.cli.view;
    v.open = false;
    Object.assign(this.cli, { area: null, away: false });
    this.render(`.cli-node[data-path="${v.selected}"]`, false);
    this.root.ownerDocument.activeElement?.scrollIntoView?.({ block: 'nearest' });
    return true;
  }

  // Beside the news the search finds any command, in the list. What is found is looked at from its beginning, and after that
  // the list where it was left: the two have places of their own.
  findCli(query) {
    const v = this.cli.view;
    Object.assign(v, { query, ...(this.$('.cli-news') && { tab: 'commands' }) });
    for (const key of ['cli-tree found', 'cli-features found']) {
      const el = this.$(`[data-mc-scroll="${key}"]`);
      if (el) el.scrollTop = 0;
      delete this.scroll[key];
    }
    return this.render('keep', false);
  }

  // To the first value that is missing or wrong, out of the folded options when it is one of them.
  toCliNeed() {
    const v = this.cli.view, at = this.cliInput()?.at;
    if (!at) return;
    if (!this.content.querySelector(at)) {
      v.more = true;
      this.render('keep', false);
    }
    const el = this.content.querySelector(at);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView?.({ block: 'center' });
  }

  // Runs the command on show with what stands in its form. One that may change something is asked about first, in the bar.
  runCli(sure = false) {
    const v = this.cli.view, { run } = v, node = this.cliNode(v.selected), input = this.cliInput(), doc = this.root.ownerDocument;
    if (!input || !node.leaf) return;
    const kind = cliKind(node, v.help[node.path]);
    if (kind === 'blocked') return;
    if (!input.ready) return this.toCliNeed();
    if (kind === 'change' && !sure) {
      run.confirm = true;
      return this.render('[data-mc="cli-run-confirm"]', false);
    }
    const payload = { connectionId: this.active.id, path: node.path, args: [...input.args], flags: { ...input.flags }, ...(sure && { confirmed: true }) };
    // The wait shows on the button of the bar, wherever the run was asked for.
    const from = doc.activeElement, button = this.trigger = this.$(`[data-mc="${sure ? 'cli-run-confirm' : 'cli-run'}"]`);
    try {
      return this.run('cliRun', payload, a => {
        run.result = { code: a.code, stdout: a.stdout, stderr: a.stderr, json: a.json, truncated: a.truncated, ms: a.ms };
        run.confirm = false;
        // The result comes into sight. It takes the focus unless that went somewhere else meanwhile.
        const stayed = [from, button, doc.body, null].includes(doc.activeElement);
        this.render(stayed ? '.cli-out' : 'keep', false);
        this.$('.cli-detail').scrollTop = 0;
      });
    } finally { this.trigger = null; }
  }

  cliAct(key, el) {
    const v = this.cli?.view, c = this.active, { t } = this;
    if (!v || this.page !== 'cli' || !c) return;
    if (key === 'cli-rescan') return this.scanCli(!!this.cli.scan);
    if (key === 'cli-tab') {
      if (el.dataset.tab === 'extensions') return this.openExtensions();
      if (!['news', 'features', 'commands'].includes(el.dataset.tab)) return;
      v.tab = el.dataset.tab;
      if (v.tab === 'news') v.query = '';
      this.render(CLI_TOP, false);
      // Opened on its last tab, the page has not asked for the scan yet.
      return this.cli.scan || this.cli.asked ? this.showHelp() : this.scanCli(false);
    }
    if (key === 'cli-seen') {
      return this.run('cliSeen', { connectionId: c.id }, () => {
        delete this.cli.scan.changes;
        this.state.news = false;
        v.tab = 'features';
        this.render(CLI_TOP, false);
      });
    }
    if (key === 'cli-go') return this.hasPlace(el.dataset.place) && this.goTo(el.dataset.place);
    if (key === 'cli-back') {
      this.feedback.dismiss(false);
      if (this.toArea() || (!this.cli.away && this.cliToList())) return;
      // Who leaves says no to what is asked.
      if (v.run?.confirm) this.cliAct('cli-run-cancel');
      return this.back();
    }
    if (key === 'cli-clear-query') {
      this.findCli('');
      return this.find('[data-field="cli-query"]')?.focus({ preventScroll: true });
    }
    const path = el?.dataset.path;
    if (key === 'cli-toggle') {
      if (!this.cliNode(path)) return;
      if (!v.expanded.delete(path)) v.expanded.add(path);
      return this.render('keep', false);
    }
    if (key === 'cli-node' || key === 'cli-now') {
      if (!this.cliNode(path)) return;
      const other = v.selected !== path, listed = !!this.$('.cli-tree');
      this.chooseCli(path);
      // Named on another tab, the command is shown in the list. Focus goes along.
      if (!listed) Object.assign(v, { tab: 'commands', query: '' });
      if (v.help[path]?.ok === false) delete v.help[path];
      this.render('keep', false);
      if (other) this.$('.cli-detail').scrollTop = 0;
      if (this.cliCovers) this.$('.cli-path').focus({ preventScroll: true });
      else this.seeCli(listed ? 'nearest' : 'center');
      return this.showHelp(key === 'cli-now' ? () => this.runCli() : undefined);
    }
    if (key === 'cli-more' || key === 'cli-about') {
      const part = key.slice(4);
      v[part] = !v[part];
      this.render('keep', false);
      // What was unfolded comes into sight below its button, as much as there is room for.
      if (v[part]) for (const at of [`.cli-${part === 'more' ? 'rest' : 'about'}`, `[data-mc="${key}"]`]) this.$(at)?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    if (key === 'cli-help-retry') return this.cliNode(path) && !v.help[path]?.pending && this.readHelp(path);
    if (key === 'cli-need') return this.toCliNeed();
    if (key === 'cli-copy' || key === 'cli-copy-output') {
      const result = v.run?.result;
      // A copy button names its own text (usage, command line, program path).
      const text = key === 'cli-copy' ? el?.dataset.copy : result ? (result.json !== undefined ? JSON.stringify(result.json, null, 2) : String(result.stdout || result.stderr || '')) : '';
      if (!text) return;
      const ticket = this.copyTicket = {};
      return copyText(this.root.ownerDocument, text, this.root).then(ok => {
        if (this.copyTicket === ticket && this.live && this.page === 'cli') {
          this.message(ok ? t('已复制。', 'Copied.') : t(`未能复制，请选中文字后按 ${copyKeyName()}。`, `Copy failed. Select the text and press ${copyKeyName()}.`), ok ? 'success' : 'warn');
        }
      });
    }
    if (!v.run) return;
    if (key === 'cli-run-cancel') {
      v.run.confirm = false;
      return this.render('[data-mc="cli-run"]', false);
    }
    this.readCli();
    if (key === 'cli-run' || (key === 'cli-run-confirm' && v.run.confirm)) return this.runCli(key === 'cli-run-confirm');
  }

  // The keys of the command page: Enter in a field, or ⌘↵ as in other forms, runs the command as its button does, ↑ ↓ go
  // along the list from the search on, → and ← open and close a group. True when it took one.
  cliKey(ev, el) {
    const { field, mc, path } = el.dataset || {};
    // Enter held down on the way to the question is no answer to it.
    if (ev.key === 'Enter' && ev.repeat && mc === 'cli-run-confirm') {
      ev.preventDefault();
      return true;
    }
    if (ev.key === 'Enter' && ['cli-arg', 'cli-flag'].includes(field) && !ev.repeat) {
      ev.preventDefault();
      this.act('cli-run', this.$('[data-mc="cli-run"]'));
      return true;
    }
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return false;
    const rows = field === 'cli-query' || el.classList?.contains('cli-node') ? [...this.root.querySelectorAll('.cli-node')] : [], at = rows.indexOf(el);
    if (!rows.length) return false;
    if (at >= 0 && ['ArrowRight', 'ArrowLeft'].includes(ev.key)) {
      const open = ev.key === 'ArrowRight', group = this.$(`[data-mc="cli-toggle"][data-path="${path}"]`);
      ev.preventDefault();
      if (group && (group.getAttribute('aria-expanded') === 'true') !== open) this.act('cli-toggle', group);
      else (open ? group && rows[at + 1] : rows.find(x => x.dataset.path === path.split(' ').slice(0, -1).join(' ')))?.focus();
      return true;
    }
    const to = at < 0 ? { ArrowDown: 0, Enter: 0 }[ev.key] : { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[ev.key];
    if (to === undefined) return false;
    ev.preventDefault();
    rows[Math.min(Math.max(to, 0), rows.length - 1)].focus();
    return true;
  }

  branchSuggestion(ref) {
    const key = ref?.key || (/^\d{1,20}$/.test(ref?.id) ? ref.id : '');
    return key && worktreeName('feature/' + key) ? 'feature/' + key : '';
  }

  branchConflict(name) {
    const other = this.entry.conflict;
    return other && other.normalize().toLowerCase() === name.normalize().toLowerCase();
  }

  referenceRows(fill = false) {
    const { entry, t } = this;
    return entry.references.map((ref, i) => {
      const id = /^\d{1,20}$/.test(ref.id) ? ref.id : '';
      if ((!id && !ref.key) || (!fill && ref.fallback)) return '';
      const suggestion = fill && this.branchSuggestion(ref);
      const command = suggestion ? button('branch-ref', t('用编号命名', 'Use number'), 'mc-small mc-quiet mc-end', '',
        `data-i="${i}" title="${esc(suggestion)}" aria-label="${t('填入分支名', 'Use branch name')} ${esc(suggestion)}"`) : '';
      return `<div class="mc-ref mc-row"><span class="mc-sub">${esc(ref.source)}</span>${stamp(ref.key || id)}` +
        (ref.key && id && id !== ref.key ? `<span class="mc-sub">ID ${esc(id)}</span>` : '') + command + '</div>';
    }).join('');
  }

  matchingBranch() {
    const e = this.entry;
    return e?.check?.branches?.findIndex(b => b.branch === e.worktreeBranch) ?? -1;
  }

  branchOptions() {
    const { t, entry: e } = this;
    const query = e.branchFilter.trim().toLowerCase();
    const choices = e.check.branches.map((b, i) => {
      if (![b.branch, b.treeName].some(name => name?.toLowerCase().includes(query))) return '';
      const state = b.checkedOut ? (b.branch === e.check.branch ? t('当前目录', 'Current folder') :
        t('工作树', 'Worktree') + (b.treeName ? ' ' + b.treeName : '')) : t('未检出', 'Not checked out');
      return `<option value="${i}">${esc(b.branch)} · ${esc(state)}</option>`;
    }).join('');
    return '<option value="">' + (choices ? t('选择本地分支或工作树', 'Choose a local branch or worktree') :
      t('没有匹配的分支', 'No matching branches')) + '</option>' + choices;
  }

  selectBranch(value) {
    const { entry: e, t } = this;
    if (this.page !== 'prepare' || e?.workspace !== 'reuse' || !e.check) return;
    e.selectedBranch = null;
    e.branchIndex = value;
    const option = e.check.branches?.[value];
    this.render('[data-field="branchIndex"]', false);
    if (!option?.id) return;
    const projectId = e.projects[e.projectId].id;
    return this.run('project', { projectId, branchId: option.id }, a => {
      if (a.branch !== option.branch || a.checkedOut !== option.checkedOut || typeof a.clean !== 'boolean' ||
          typeof a.worktreeDir !== 'string' || !(a.worktreeDir.startsWith('/') || windowsPath(a.worktreeDir)) || !a.commit) {
        e.branchIndex = '';
        this.render('[data-field="branchIndex"]', false);
        return this.invalid('branchIndex', t(...errors.BRANCH_CHANGED));
      }
      e.selectedBranch = { ...a, id: option.id };
      this.render('[data-field="branchIndex"]', false);
      this.$('.mc-existing-result')?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  dirtyNotice() {
    return info(this.t('这个目录有未提交改动。可继续开发，请留意与其他会话的修改冲突。',
      'This checkout has uncommitted changes. You can continue. Watch for edits from other tasks.'), true);
  }

  existingForm() {
    const { entry: e, t } = this;
    if (!e.check.branches?.length) return hint(t('请重新检查项目中的本地分支。', 'Recheck local branches.'));
    const b = e.selectedBranch;
    const name = t('已有分支或工作树', 'Existing branch or worktree');
    const search = e.check.branches.length > 6 ?
      `<input type="search" data-field="branchFilter" class="mc-control" aria-label="${t('筛选分支', 'Filter branches')}" placeholder="${t('按分支名、工作树名或编号筛选', 'Filter branches and worktrees')}" autocomplete="off" spellcheck="false">` : '';
    const selectBranch = `<select class="mc-control" data-field="branchIndex" aria-label="${name}">${this.branchOptions()}</select>`;
    const details = !b ? '' : row(stamp(b.branch), stamp(b.commit), !b.checkedOut ?
      badge(t('将新建工作树', 'New worktree')) : b.clean ? badge(t('工作区干净', 'Clean'), 'mc-ok') :
        badge(t('未提交改动', 'Uncommitted changes'), 'mc-warn')) +
      `<bdi class="mc-checkout-path" dir="ltr">${esc(b.worktreeDir)}</bdi>` +
      (!b.checkedOut ? hint(t('从该分支的当前提交检出，不切换项目原分支。', 'Check out this branch at its own commit. The original checkout stays on its branch.')) :
        b.clean ? hint(t('直接使用这棵工作树，不新建分支或目录。', 'Use this checkout without creating a branch or folder.')) : this.dirtyNotice());
    return `<div class="mc-branch-name">${search}${caption(name, selectBranch)}<div class="mc-existing-result">${details}</div></div>`;
  }

  workspaceForm() {
    const { t, entry: e } = this;
    const c = e.check;
    if (!c?.branch) return '';
    const isolated = e.workspace === 'isolated', reuse = e.workspace === 'reuse';
    const explain = t('新分支和工作树目录共用 6 位十六进制随机尾号。已有分支保留原名，优先复用已检出的目录。会话从项目根目录启动，指令要求在选定工作树内操作，文件访问权限仍由宿主管理。',
      'New branches and folders share a random 6-digit hexadecimal suffix. Existing branches keep their names and reuse their checkout when available. Tasks start at the project root with instructions to work in the selected tree. The host controls file access.');
    const help = `<button type="button" class="help-q" aria-describedby="mc-help-text" aria-label="${t('开发方式说明', 'About worktrees')}" data-explain="${esc(explain)}">?</button>`;
    const controls = row(button('current', t('当前目录', 'Current'), 'mc-small', '', pressed(!isolated && !reuse)),
      button('isolated', t('新建分支', 'New branch'), 'mc-small', '', pressed(isolated) + (c.worktree ? '' : ' disabled')),
      button('reuse', t('已有分支 / 工作树', 'Existing branch / tree'), 'mc-small', '', pressed(reuse) + (c.branches?.length ? '' : ' disabled')), help);
    const tip = isolated ? c.worktree ?
      t('从当前提交新建独立工作树，不带入未提交改动。', 'Create a worktree from this commit, excluding uncommitted changes.') : t(...errors.WORKTREE_UNAVAILABLE) :
      reuse ? t('优先复用工作树。未检出的分支会在新目录中检出。', 'Reuse a worktree or check out the selected branch in a new one.') :
        t('直接在当前分支开发。', 'Use this checkout and branch.');
    const limitation = !c.worktree && !c.branches?.length ?
      t('当前仅可使用原目录，未找到可安全检出或复用的分支。', 'Only the current folder is available. No verified checkout or branch to reuse.') :
      !c.worktree ? t('当前项目无法安全创建工作树。', 'A new checkout is unavailable here.') :
        !c.branches?.length ? t('没有可复用的本地分支。', 'No local branches available for reuse.') : '';
    const note = `<div class="mc-workspace">${controls}${hint(tip)}${limitation ? hint(limitation) : ''}</div>`;
    if (reuse) return note + this.existingForm();
    if (!isolated) return note + (c.clean ? '' : this.dirtyNotice());
    if (!c.worktree) return note;
    const input = `<div class="mc-ref-input"><input type="text" data-field="worktreeBranch" class="mc-control" maxlength="96" placeholder="feature/date-filter" autocomplete="off" spellcheck="false" aria-describedby="mc-branch-suffix"><bdi id="mc-branch-suffix" dir="ltr">-${esc(c.worktreeSuffix)}</bdi></div>`;
    return note + '<div class="mc-branch-name">' +
      caption(t('新分支名称', 'New branch name'), input) +
      `<bdi class="mc-checkout-path" dir="ltr" aria-label="${t('工作树路径', 'Worktree path')}">${esc(checkoutPath(e))}</bdi>` +
      button('use-branch', t('已有同名分支，直接使用', 'Use the existing branch instead'), 'mc-quiet mc-small mc-use-branch', 'branch', this.matchingBranch() < 0 ? 'hidden' : '') +
      this.referenceRows(true) + '</div>';
  }

  workspaceReview() {
    const { entry: e, t } = this;
    if (e.workspace === 'current') return detailRow(t('当前分支', 'Branch'), e.check.branch) + (e.check.clean ? '' : this.dirtyNotice());
    const selected = e.workspace === 'reuse' ? e.selectedBranch : null;
    const mode = selected ? selected.checkedOut ? t('复用已有工作树', 'Reuse checkout') :
      t('检出已有分支', 'Check out existing branch') : t('新建分支和工作树', 'Create branch and worktree');
    const target = selected?.branch || generatedBranch(e.worktreeBranch, e.check.worktreeSuffix);
    const base = selected ? selected.commit : [e.check.branch, e.check.commit].filter(Boolean).join(' · ');
    return detailRow(t('开发方式', 'Workspace'), mode) + detailRow(t('起始提交', 'Base'), base) +
      detailRow(selected ? t('已有分支', 'Existing branch') : t('新分支', 'New branch'), target) +
      detailRow(t('工作树路径', 'Worktree path'), selected?.worktreeDir || checkoutPath(e)) +
      (selected && !selected.clean ? this.dirtyNotice() : '') +
      info(t('计划从所选项目的根目录启动。通过指令进入工作树并核对分支和提交，宿主未指定工作树为启动目录。', 'The task targets the project root. Instructions ask Cindy to enter this checkout and verify its branch and commit. The host does not set the worktree as its startup folder.'));
  }

  taskForm() {
    const { t, entry: e, active } = this;
    const review = this.page === 'confirm';
    const start = e.mode === 'start';
    const target = start ? e.projects[e.projectId] : e.tasks[e.taskId];
    const top = this.stepHeader(review ? t('核对本次操作', 'Review action') :
      !e.issue ? t('手工登记', 'Manual entry') : start ? t('交给 Cindy', 'Give to Cindy') : t('仅绑定会话', 'Link task'), review ? '2 / 2' : '1 / 2');
    const source = e.issue ? row(stamp(e.issue.key), e.issue.mine ? badge(t('分配给我', 'Assigned to me'), 'mc-ok') : '') +
      title(e.issue.title) + hint([active.name, active.workspace, active.user].join(' · ')) :
      row(badge(t('仅本机', 'Local only'), 'mc-ok')) + title(t('手工登记', 'Manual entry')) +
      hint(t('用代号跟进工作，不绑定远端任务，也不运行 Multica CLI。', 'Track work by alias without a remote issue or Multica CLI.'));
    const task = this.taskWords();
    const policy = start ?
      info(t('指令和分支名会进入会话历史，模型提供方可能在云端处理。请只写获准分享的内容。', 'Your instruction and branch name enter task history and may be processed in the cloud. Share only approved content.'), true) :
      info(t('仅保存绑定，不会投递指令或消耗模型额度。需要继续时请打开会话。', 'Linking saves the association without sending a message or using model quota. Open the task to continue.'));
    const isolated = start && e.workspace === 'isolated';
    const aside = source + (review || !isolated || !e.check?.worktree ? this.referenceRows() : '') + '<div class="mc-rule"></div>' + policy +
      hint(t('不附加任务正文和评论，会话需要时自己读。', 'Issue text and comments are not attached. The task reads them when it needs to.'));
    const existing = t('已有会话', 'Existing task');
    const project = t('本机项目', 'Local project');
    const alias = t('本地代号', 'Local alias');
    const instruction = t('发给 Cindy 的指令', 'Instruction for Cindy');
    const label = x => [x.project, x.label].filter(Boolean).join(' · ');
    if (review) {
      const details = title(start ? t('新建并投递一次', 'Send one new task') : t('仅绑定已有会话', 'Link existing task')) +
        detailRow(alias, e.alias.trim()) + detailRow(start ? project : existing, label(target)) +
        (e.issue && this.projectGroup ? hint(t('绑定后自动加入本地需求，保留已有分组。', 'Linked tasks join local requirements automatically. Existing groups stay intact.')) : '') +
        (start ? detailRow(t('模型', 'Model'), task.model || t('新建时选择', 'Chosen when it starts')) + detailRow(t('权限', 'Permission'), task.permission) + this.workspaceReview() +
          (e.check.observationMissing ? info(t('当前宿主不支持核对项目列表。投递后将保留回执，项目归属待核实。', 'Project listing is unavailable. The receipt will be retained with project membership unverified.'), true) : '') +
          `<b>${instruction}</b><div class="mc-prose mc-note">${esc(e.text.trim())}</div>` +
          hint(t('Cindy 会先核对分支和提交，并消耗模型额度。', 'The task checks the branch and commit first and uses model quota.')) : '');
      return top + sheet(details, aside, actions(button('back', t('修改', 'Edit')), button('dispatch', !start ? t('确认绑定', 'Confirm link') :
        task.model ? t('确认并新建', 'Start task') : t('选择模型并新建', 'Choose a model and start'), 'mc-primary', 'tick')));
    }
    const linkOnly = e.issue && !e.issue.mine;
    const modes = linkOnly ? '' : row(button('existing', t('仅绑定已有会话', 'Link existing'), '', 'links', pressed(!start)),
      button('new', t('新建项目会话', 'New project task'), '', 'plus', pressed(start)));
    let fields = field('alias', alias, 60, t('例如，日期校验 01', 'Example, Date check 01')) + modes;
    const options = start ? e.projects : e.tasks;
    if (!options.length) {
      fields += info(start ? t('没有可用的本机项目，请先在 Cindy 中添加。', 'Add a local project in Cindy first.') :
        linkOnly ? t('暂无可绑定的本机会话。', 'No local tasks available to link.') :
          t('没有可绑定的会话。也可以新建项目会话。', 'No tasks available to link. You can create a project task instead.'));
    } else if (!start) {
      fields += caption(existing, select('taskId', existing, options.map(label), t('请选择会话', 'Select task')));
    } else {
      fields += caption(project, select('projectId', project, options.map(label), t('选择后检查分支', 'Select to check the branch')));
      if (target) {
        const check = e.check;
        fields += row(icon('branch'), stamp(check?.branch || t('分支待核对', 'Check branch')),
          check ? badge(check.clean ? t('工作区干净', 'Clean') : t('未提交改动', 'Uncommitted changes'), check.clean ? 'mc-ok' : 'mc-warn') : '',
          button('project', t('重新检查', 'Recheck'), 'mc-quiet mc-end', 'refresh')) + this.workspaceForm();
      }
      fields += field('text', instruction, 4000, t('描述目标和验收条件，请勿粘贴敏感材料。', 'Describe the goal and acceptance criteria. Omit sensitive details.'), e.workspace === 'current' ? 5 : 3) + this.taskChoice();
    }
    const ready = start ? projectReady(e) : options.length;
    const reason = !options.length ? t('暂无可用目标', 'No available target') :
      !target ? t('请先选择项目', 'Choose a project') : !e.check ? t('请先核对分支', 'Check the branch') :
        e.workspace === 'reuse' ? t('请选择已有分支或工作树', 'Select a branch or worktree') :
          t('请重新选择开发方式', 'Choose an available workspace');
    const why = `<span id="mc-review-reason" class="mc-hint"${ready ? ' hidden' : ''}>${reason}</span>`;
    return top + sheet(fields, aside, actions(why, button('reload', t('重选目标', 'Reload targets'), 'mc-quiet', 'refresh'),
      button('review', t('核对本次操作', 'Review action'), 'mc-primary', 'next', ready ? '' : 'disabled aria-describedby="mc-review-reason"')));
  }

  // Unsaved work that leaving the window would drop: a new issue being written, a changed description.
  guardDraft(leave) {
    const s = this.creating;
    const creating = !!s && !s.closed && !!(s.title.trim() || s.body.text.trim());
    const described = [...this.descDrafts.values()].some(x => x.text !== x.base);
    const typed = this.pages.some((x) => x.unsaved);
    if (!this.live || (!creating && !described && !typed)) return false;
    if (!this.held) this.stop();
    else {
      // A read can be stopped to ask first; a write in flight cannot.
      const { op } = this.busy;
      if (!interruptible.includes(op)) return false;
      this.stop();
      if (remoteReads.includes(op) || quietOps.includes(op)) this.invalidateRead();
      if (op === 'discussion') this.finishDiscussion(null, this.t('已停止等待讨论。', 'Stopped waiting for discussion.'));
      else if (op === 'extensionBoard') this.extensionIssue.stopped();
    }
    if (this.failure) this.dismissFailure(false);
    if (this.webPrompt) this.closeWeb();
    this.closePop(false);
    const { t } = this;
    const text = typed ? t('有填好的内容还没有保存。离开会丢弃它们。', 'Something you filled in is unsaved. Leaving discards it.') : creating && described ? t('新任务和描述的修改都还没有保存。离开会丢弃它们。', 'The new issue and a description change are unsaved. Leaving discards them.') :
      creating ? t('新任务还没有创建。离开会丢弃这份草稿。', 'The new issue has not been created. Leaving discards this draft.') :
        t('描述的修改还没有保存。离开会丢弃修改。', 'A description change is unsaved. Leaving discards it.');
    this.message(text, 'warn', 'detail', {
      label: t('放弃并继续', 'Discard and continue'),
      run: () => {
        if (!this.live || this.busy || (creating && this.creating !== s)) return;
        this.creating = null;
        this.descDrafts.clear();
        for (const x of this.pages) x.discard();
        leave();
      },
    });
    return true;
  }
}

// A small pixel workstation.
function deskArt() {
  return `<svg class="mc-desk" viewBox="0 0 106 82" aria-hidden="true" shape-rendering="crispEdges">
    <path fill="var(--mc-tint)" d="M8 12h72v6h10v8h6v30h-6v10h-8v5H14v-7H8z"/>
    <path fill="var(--mc-green)" d="M16 4h2v4h4v2h-4v4h-2v-4h-4V8h4zm76 9h2v3h3v2h-3v3h-2v-3h-3v-2h3z"/>
    <path fill="#412d2622" d="M5 66h96v4h-9v3H14v-3H5z"/>
    <path fill="#594b49" d="M12 44h82v24H82V54H24v14H12z"/>
    <path fill="#af7650" d="M15 50h6v15h-6zm70 0h6v15h-6z"/>
    <path fill="#594b49" d="M16 31h74v4h3v5h4v5h2v8H7v-8h2v-5h4v-5h3z"/>
    <path fill="#c48a62" d="M9 45h88v5H9z"/>
    <path fill="#ffd394" d="M18 34h70v3h3v5h4v3h2v2H9v-2h2v-3h4v-5h3z"/>
    <path fill="#fff2c2" d="M10 46h86v1H10zM19 35h68v2H19z"/>
    <path fill="#564743" d="M22 24h3v-5h4v8h2v-4h5v8h-3v4h-2v6h-9v-6h-2v-4h-3v-8h5z"/>
    <path fill="#539366" d="M19 25h3v3h4v-7h2v9h3v-5h3v5h-3v2h-9v-2h-3z"/>
    <path fill="#f9f1d2" d="M23 34h7v2h-1v3h-5v-3h-1z"/>
    <path fill="#383844" d="M40 14h16v2h5v5h3v13h-3v4h-6v3h2v15H38V41h3v-4h-5v-4h-2V20h3v-3h3z"/>
    <path fill="#367872" d="M41 16h14v2h5v4h2v8h-4v-5h-5v-2h-3v4h-6v2h-6v3h-2V22h3v-3h2z"/>
    <path fill="#ffd8b2" d="M51 25h2v2h4v7h-2v2H43v-2h-4v-4h6v-2h6z"/>
    <path fill="#383844" d="M45 30h2v4h-2zm8 0h2v4h-2z"/>
    <path fill="#367872" d="M42 39h12v2h2v7H40v-7h2z"/>
    <path fill="#384253" d="M46 37h26v3h2v4h-2v5H43v-2h-3v-2h6z"/>
    <path fill="#9bbbd2" d="M48 40h23v2h-2v5H49z"/>
    <path fill="#d5ecfa" d="M57 42h5v3h-5z"/>
    <path fill="#514347" d="M32 52h22v3h2v12h-3v2h-7v4h7v2H33v-2h7v-4h-7v-2h-3V55h2z"/>
    <path fill="#7388a1" d="M34 54h18v2h2v9h-2v2H34v-2h-2v-9h2z"/>
    <path fill="#adc3d3" d="M34 55h18v2H34z"/>
    <path fill="#263d40" d="M69 4h18v2h2v23H67V6h2z"/>
    <path fill="#fff8e8" d="M69 6h18v21H69z"/>
    <path fill="#4e9883" d="M72 14h3v3h2v-2h2v-2h2v-2h3v3h-2v2h-2v2h-2v2h-4v-2h-2z"/>
  </svg>`;
}
