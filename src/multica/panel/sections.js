// The reading parts of an issue: comment threads, activity lines for the discussion, the facts of the
// side column, and the lists that come with the discussion or on request (who follows the issue, what it
// waits for, its custom properties, agent runs and their messages). Board text is plain text here; the
// panel supplies markup only for its own controls, and opaque IDs never reach the markup.
const extras = {
  pulls: ['PR', 'Pull requests'], runs: ['运行', 'Runs'], properties: ['自定义字段', 'Custom fields'],
};
const events = {
  squad_leader_evaluated: ['小队评估完成', 'Squad evaluation completed'],
  created: ['创建了任务', 'created the issue'], description_updated: ['编辑了描述', 'edited the description'],
  issue_created: ['创建了任务', 'created the issue'], issue_reopened: ['重新打开了任务', 'reopened the issue'],
  issue_closed: ['关闭了任务', 'closed the issue'], issue_archived: ['归档了任务', 'archived the issue'],
  status_changed: ['把状态改为', 'changed status to'], title_changed: ['修改了标题', 'changed the title'],
  priority_changed: ['把优先级改为', 'changed priority to'], description_changed: ['编辑了描述', 'edited the description'],
  assignee_changed: ['变更了负责人', 'changed the assignee'], project_changed: ['变更了项目', 'changed the project'],
  stage_changed: ['变更了阶段', 'changed the stage'], parent_changed: ['变更了父任务', 'changed the parent'],
  due_date_changed: ['调整了截止日期', 'changed the due date'], start_date_changed: ['调整了开始日期', 'changed the start date'],
  label_added: ['添加了标签', 'added a label'], label_removed: ['移除了标签', 'removed a label'],
  property_changed: ['修改了字段', 'changed a field'],
  task_started: ['开始了一次运行', 'started a run'], task_completed: ['完成了一次运行', 'completed a run'],
  task_failed: ['运行失败', 'run failed'], task_cancelled: ['取消了运行', 'cancelled a run'],
};
const kinds = { member: ['成员', 'Member'], agent: ['智能体', 'Agent'], squad: ['小队', 'Squad'], system: ['系统', 'System'] };
const states = {
  queued: ['排队中', 'Queued'], pending: ['等待中', 'Pending'], running: ['运行中', 'Running'],
  failed: ['失败', 'Failed'], succeeded: ['成功', 'Succeeded'], merged: ['已合并', 'Merged'],
  draft: ['草稿', 'Draft'], skipped: ['已跳过', 'Skipped'], open: ['待合并', 'Open'],
};

// Board identifiers never reach the page as text.
function readable(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi, '').trim();
}

const rank = when => {
  const value = Date.parse(when);
  return Number.isFinite(value) ? value : -Infinity;
};

/**
 * Comments as threads: each reply under the root of its chain, orphans as roots, oldest first. Comments come
 * oldest first, so a parent precedes its replies; a link to a later comment is ignored, which also breaks loops.
 */
export function mcThreads(list) {
  const ids = new Map();
  list.forEach((c, i) => { if (c.id && !ids.has(c.id)) ids.set(c.id, i); });
  const rootOf = i => {
    while (ids.get(list[i].parentId) < i) i = ids.get(list[i].parentId);
    return i;
  };
  const threads = new Map();
  list.forEach((c, i) => {
    const root = rootOf(i);
    if (!threads.has(root)) threads.set(root, { root, replies: [] });
    if (root !== i) threads.get(root).replies.push(i);
  });
  return [...threads.values()].map(x => ({ ...x, resolved: !!list[x.root].resolved, when: list[x.root].created || '' }));
}

/** Activity rows as single discussion lines with their time; comment events are already threads. */
export function mcActivity(rows, { t, esc, issueLabel, time, icon }) {
  const translate = (labels, key) => Object.hasOwn(labels, key) ? t(...labels[key]) : '';
  const name = value => `<bdi>${esc(value)}</bdi>`;
  return rows.map(item => {
    const action = readable(item.action) || readable(item.name);
    if (action === 'comment_added') return null;
    const field = action === 'status_changed' ? 'status' : action === 'priority_changed' ? 'priority' : '';
    const value = raw => field ? issueLabel(t, field, readable(raw)) : readable(raw);
    const after = value(item.after) || readable(item.value);
    const before = value(item.before);
    const actor = readable(item.actor) || translate(kinds, item.kind);
    const verb = translate(events, action) || action.replace(/_/g, ' ') || t('更新了任务', 'updated the issue');
    const label = action === 'property_changed' && item.name !== action ? readable(item.name) : '';
    const detail = field ? (after ? name(after) : '') : before && after ? `${name(before)} → ${name(after)}` : after ? name(after) : '';
    const when = readable(item.when) ? time(readable(item.when)) : '';
    return {
      when: readable(item.when),
      html: `<div class="mc-event">${icon(action, readable(item.after))}${actor ? `<b>${name(actor)}</b>` : ''}<span>${esc(verb)}</span>` +
        `${label ? `<span class="mc-badge">${esc(label)}</span>` : ''}${detail ? `<span class="mc-event-value">${detail}</span>` : ''}` +
        `${when ? `<time>· ${esc(when)}</time>` : ''}</div>`,
    };
  }).filter(Boolean);
}

/** Interleave by time: undated lines keep their place at the start, ties keep their order. */
export function mcTimeline(items) {
  return items.map((item, n) => ({ ...item, n })).sort((a, b) => rank(a.when) - rank(b.when) || a.n - b.n);
}

/**
 * Read-only facts for the side column; empty when the board did not report them. `omit.deps` and `omit.custom`
 * leave out the parts the panel draws itself from the structured lists that came with the discussion.
 */
export function mcFacts(issue, { t, esc, row, omit = {} }) {
  const f = issue?.facts || {};
  const text = (label, value) => readable(value) ? row(label, `<span class="mc-pv-text">${esc(readable(value))}</span>`) : '';
  const list = values => (values || []).map(readable).filter(Boolean);
  const many = (label, values) => list(values).length ? row(label, `<span class="mc-pv-list">${list(values).map(v => `<span>${esc(v)}</span>`).join('')}</span>`) : '';
  const custom = omit.custom ? '' : (f.properties || []).filter(p => readable(p?.name) && !/^metadata$/i.test(readable(p.name))).map(p => text(readable(p.name), p.value)).join('');
  const deps = omit.deps ? '' : many(t('等待', 'Waiting on'), f.blockedBy) + many(t('阻塞了', 'Blocking'), f.blocking) +
    (f.blockedCount > list(f.blockedBy).length ? text(t('阻塞数量', 'Blocked count'), f.blockedCount) : '');
  return text(t('父任务', 'Parent'), f.parent) + (deps || (!omit.deps && f.knownDependencies === true ? row(t('依赖', 'Dependencies'), `<span class="mc-pv-text mc-muted">${t('暂无依赖', 'No dependencies')}</span>`) : '')) +
    text(t('里程碑', 'Milestone'), f.milestone) + text(t('迭代', 'Cycle'), f.cycle) + text(t('阶段', 'Stage'), f.stage) + custom;
}

/** Records read on request (PRs, runs, custom fields): a load button, then the newest rows. `omit` lists kinds drawn elsewhere. */
export function mcExtras(d, { t, esc, button, row, issueLabel, time, omit = [] }) {
  const can = key => Array.isArray(d.available) && d.available.includes(key) && !omit.includes(key);
  return Object.keys(extras).filter(can).map(key => {
    const data = d.sections?.[key];
    const load = button('extra', data ? t('刷新', 'Refresh') : t('查看', 'Show'), 'mc-link', '', `data-extra="${key}"`);
    if (!data?.rows) return row(t(...extras[key]), load);
    const rows = key === 'properties' ? data.rows : [...data.rows].sort((a, b) => rank(b.when) - rank(a.when));
    const items = rows.map(item => {
      const name = readable(item.name), value = readable(item.value);
      if (key === 'properties') return name && !/^metadata$/i.test(name) ? `<li><b>${esc(name)}</b> ${esc(value)}</li>` : '';
      const state = Object.hasOwn(states, item.state) ? t(...states[item.state]) : issueLabel(t, 'status', readable(item.state));
      const caption = key === 'runs' && name === 'run' ? t('运行', 'Run') : key === 'pulls' && name === 'pull' ? 'PR' : name;
      const text = key === 'runs' && /^\d+$/.test(value) ? t(`第 ${value} 次尝试`, `Attempt ${value}`) : value;
      const meta = [item.actor !== name && readable(item.actor), readable(item.when) && time(readable(item.when))].filter(Boolean).join(' · ');
      return `<li><span class="mc-row"><b>${esc(caption)}</b>${state ? `<span class="mc-badge">${esc(state)}</span>` : ''}</span>` +
        `${text ? `<span>${esc(text)}</span>` : ''}${meta ? `<span class="mc-hint">${esc(meta)}</span>` : ''}</li>`;
    }).join('');
    const note = data.partial ? `<p class="mc-hint">${t('仅显示部分记录。', 'Partial records.')}</p>` : '';
    return row(t(...extras[key]), `<div class="mc-extra">${items ? `<ul>${items}</ul>` : data.partial ? '' :
      `<span class="mc-muted">${t('暂无记录', 'No records')}</span>`}${note}${load}</div>`);
  }).join('');
}

// ── Lists that came with the discussion or were read for this issue. The service checked them; here their names become
// text for the page, and what has none is left out. ──

const nameOf = (value, max = 96) => readable(value).replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const withNames = (rows, max) => rows.map(x => ({ ...x, name: nameOf(x.name, max) })).filter(x => x.name);

/** People who follow the issue. */
export const mcSubscribers = rows => withNames(rows);

/** What the issue waits for (blockedBy) and what waits for it (blocking). */
export function mcDependencies({ blockedBy, blocking }) {
  const side = rows => rows.map(x => ({ ...x, title: nameOf(x.title, 300), status: nameOf(x.status, 40) }));
  return { blockedBy: side(blockedBy), blocking: side(blocking) };
}

/** The issue's own custom property values, with the board's text for each or its value as text. */
export const mcPropertyValues = rows => withNames(rows, 120).filter(x => !/^metadata$/i.test(x.name)).map(x => ({ ...x,
  display: nameOf(x.display, 300) || (x.value !== null && !Array.isArray(x.value) ? nameOf(String(x.value), 300) : '') }));

/** Property definitions from the directory: one row each in the side column, with the choices of a select. */
export const mcPropertyDefs = rows => withNames(rows, 120).map(x => ({ ...x, options: withNames(x.options || []) }));

/** Agent runs, newest first as read. */
export const mcRuns = rows => rows.map(x => ({ ...x, agent: nameOf(x.agent), error: nameOf(x.error, 300) }));

/** A run's messages in their order. Their text is shown as text, never as markup. */
export const mcRunMessages = rows => [...rows].sort((a, b) => a.seq - b.seq);

/** The issue's token use over all its runs, or null when nothing was counted. */
export const mcUsage = usage => Object.keys(usage).length ? usage : null;

/** Tokens as the card shows them: 「1.2 万 token」 or 「12.3k tokens」. */
export function mcTokens(usage, t) {
  if (!usage || ['total', 'input', 'output'].every(k => usage[k] === undefined)) return '';
  const n = usage.total ?? (usage.input || 0) + (usage.output || 0);
  const short = (v, unit) => (v < 100 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString('en') + unit;
  return t(n >= 1e8 ? short(n / 1e8, ' 亿 token') : n >= 10000 ? short(n / 10000, ' 万 token') : n.toLocaleString('en') + ' token',
    n >= 1e9 ? short(n / 1e9, 'B tokens') : n >= 1e6 ? short(n / 1e6, 'M tokens') : n >= 1000 ? short(n / 1000, 'k tokens') : n + ' tokens');
}

/** How long a run took, rounded for reading. */
export function mcDuration(ms, t) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const s = Math.round(ms / 1000), m = Math.round(ms / 60000), h = Math.floor(ms / 3600000);
  if (s < 60) return t(`${s} 秒`, `${s} s`);
  if (m < 60) return t(`${m} 分钟`, `${m} min`);
  const rest = Math.round((ms - h * 3600000) / 60000);
  return t(`${h} 小时${rest ? ` ${rest} 分` : ''}`, `${h} h${rest ? ` ${rest} min` : ''}`);
}

const runLabels = {
  queued: ['排队中', 'Queued'], running: ['运行中', 'Running'], done: ['已完成', 'Done'],
  failed: ['失败', 'Failed'], cancelled: ['已取消', 'Cancelled'], other: ['状态未知', 'Unknown'],
};
const runMarks = {
  queued: '<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 2"/>',
  running: '<circle cx="8" cy="8" r="3.5" fill="currentColor"/>',
  done: '<path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  failed: '<path d="m4.5 4.5 7 7m0-7-7 7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  cancelled: '<path d="M4 8h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  other: '<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/>',
};

/** A run's state as a coloured word with its mark. */
export const mcRunState = (status, t) => `<span class="mc-run-st mc-run-${status}"><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">${runMarks[status]}</svg>${t(...runLabels[status])}</span>`;

/** When a run went: 「11:02 – 11:08」, with the day when it was not today. */
function runSpan(run, { time, clock }) {
  if (!run.started) return '';
  const end = run.finished && new Date(run.finished).toDateString() === new Date(run.started).toDateString() ? clock(run.finished) : run.finished ? time(run.finished) : '';
  return time(run.started) + (end ? ' – ' + end : '');
}

/**
 * The side column's card for the latest run (the first one read): who ran, its state, when, how long, the
 * issue's tokens, and the buttons the CLI allows. `card` holds { runs, usage, error, uncertain, confirm, can }.
 */
export function mcRunCard(card, tools) {
  const { t, esc, avatar, button } = tools;
  const { runs, usage, error, uncertain, confirm, can } = card;
  const log = can.log && runs?.length ? button('runs-open', t('运行记录', 'Run history'), 'mc-small mc-ghost') : '';
  if (error && !runs) {
    return `<div class="mc-runcard mc-run-none"><span class="mc-muted">${esc(error)}</span>${button('runs-refresh', t('重试', 'Retry'), 'mc-small mc-ghost', 'refresh')}</div>`;
  }
  if (!runs) return `<div class="mc-runcard mc-run-none mc-run-wait"><span class="mc-muted">${t('读取中…', 'Loading…')}</span></div>`;
  const run = runs[0];
  if (!run) return `<div class="mc-runcard mc-run-none"><span class="mc-muted">${t('还没有运行', 'No runs yet')}</span></div>`;
  const active = run.status === 'running' || run.status === 'queued';
  const ms = run.ms ?? (run.started && run.finished ? Date.parse(run.finished) - Date.parse(run.started) : NaN);
  const tokens = mcTokens(usage, t);
  const detail = usage ? [usage.input !== undefined && t('输入 ', 'Input ') + usage.input, usage.output !== undefined && t('输出 ', 'Output ') + usage.output,
    usage.cacheRead !== undefined && t('缓存读取 ', 'Cache read ') + usage.cacheRead, usage.cost !== undefined && t('费用 ', 'Cost ') + usage.cost].filter(Boolean).join(' · ') : '';
  const meta = [runSpan(run, tools) && `<span>${esc(runSpan(run, tools))}</span>`, !active && mcDuration(ms, t) && `<span>${esc(mcDuration(ms, t))}</span>`,
    tokens && `<span class="mc-run-tokens" title="${esc(t('这个任务所有运行的用量', 'Usage over all runs of this issue') + (detail ? ' · ' + detail : ''))}">${esc(tokens)}</span>`].filter(Boolean).join('');
  const acts = [
    can.rerun && !active && !uncertain ? button('rerun', t('重跑', 'Run again'), 'mc-small', 'play') : '',
    can.cancel && active && !uncertain ? button('run-cancel-ask', t('取消', 'Cancel'), 'mc-small') : '', log,
  ].join('');
  const ask = confirm && active ? `<div class="mc-confirm" role="group" aria-label="${t('取消运行', 'Cancel run')}"><span>${t('停止这次运行？', 'Stop this run?')}</span>` +
    button('run-cancel-keep', t('继续运行', 'Keep running'), 'mc-small') + button('run-cancel', t('停止', 'Stop'), 'mc-small mc-danger-fill') + '</div>' : '';
  return `<div class="mc-runcard mc-run-is-${esc(run.status)}"><div class="mc-run-l1">${avatar(run.agent || t('智能体', 'Agent'), 'agent')}` +
    `<b><bdi>${esc(run.agent || t('智能体', 'Agent'))}</bdi></b>${mcRunState(run.status, t)}</div>` +
    (meta ? `<div class="mc-run-l2">${meta}</div>` : '') + (run.error ? `<p class="mc-run-err">${esc(run.error)}</p>` : '') +
    (uncertain ? `<p class="mc-hint">${t('上次操作结果未确认，请刷新核对。', 'The last action is unconfirmed. Refresh to check.')}</p>` : '') +
    (acts ? `<div class="mc-run-acts">${acts}</div>` : '') + ask + '</div>';
}

/** The drawer's list of runs, oldest first so the newest sits at the bottom; each row opens its messages. */
export function mcRunList(runs, tools) {
  const { t, esc, avatar } = tools;
  if (!runs?.length) return `<p class="mc-hint mc-drawer-empty">${t('还没有运行。', 'No runs yet.')}</p>`;
  return '<ol class="mc-runlist">' + runs.map((run, i) => ({ run, i })).reverse().map(({ run, i }) => {
    const ms = run.ms ?? (run.started && run.finished ? Date.parse(run.finished) - Date.parse(run.started) : NaN);
    const meta = [runSpan(run, tools), mcDuration(ms, t)].filter(Boolean).join(' · ');
    return `<li><button type="button" class="mc-runrow" data-mc="run-open" data-i="${i}">${avatar(run.agent || t('智能体', 'Agent'), 'agent')}` +
      `<span class="mc-runrow-main"><b><bdi>${esc(run.agent || t('智能体', 'Agent'))}</bdi></b>${meta ? `<span class="mc-hint">${esc(meta)}</span>` : ''}` +
      `${run.error ? `<span class="mc-run-err">${esc(run.error)}</span>` : ''}</span>${mcRunState(run.status, t)}</button></li>`;
  }).join('') + '</ol>';
}

/** A run's messages, oldest first: tool calls and results in monospace, the agent's own text as text. */
export function mcRunLog(log, tools) {
  const { t, esc, time } = tools;
  const kinds = { tool: t('工具', 'Tool'), result: t('结果', 'Result'), error: t('错误', 'Error') };
  const items = log.messages.map(m => {
    const at = m.at ? `<time>${esc(time(m.at))}</time>` : '';
    if (m.kind === 'text') return `<li class="mc-msg mc-msg-text"><p>${esc(m.text)}</p>${at}</li>`;
    if (m.kind === 'other') return `<li class="mc-msg mc-msg-other"><p>${esc(m.text)}</p>${at}</li>`;
    return `<li class="mc-msg mc-msg-${m.kind}"><span class="mc-msg-k">${kinds[m.kind]}${at}</span><pre>${esc(m.text)}</pre></li>`;
  }).join('');
  return items ? `<ol class="mc-log">${items}</ol>` : `<p class="mc-hint mc-drawer-empty">${t('这次运行还没有消息。', 'No messages in this run yet.')}</p>`;
}
