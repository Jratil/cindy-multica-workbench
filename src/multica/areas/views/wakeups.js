// What has an agent come back to an issue: a moment, a span, a schedule, or something that happens. One section of the issue's
// side column (../issue.js). How a view is written: ../page.js.
import { issueLabels } from '../../shared/fields.js';
import { plural } from '../words.js';

const EVENTS = {
  'comment.created': ['有新评论', 'a new comment'], 'comment.updated': ['评论有修改', 'an edited comment'], 'comment.deleted': ['评论被删', 'a deleted comment'], 'comment.resolved': ['讨论解决', 'a resolved thread'], 'comment.unresolved': ['讨论重新打开', 'a reopened thread'],
  'issue.updated': ['任务有改动', 'any change of the issue'], 'issue.status_changed': ['状态变化', 'another status'], 'issue.assignee_changed': ['换负责人', 'another assignee'], 'issue.parent_changed': ['换父任务', 'another parent'], 'issue.project_changed': ['换项目', 'another project'],
  'issue.labels_changed': ['标签变化', 'other labels'], 'issue.properties_changed': ['属性变化', 'another property'], 'issue.metadata_changed': ['附加信息变化', 'other metadata'],
  'task.queued': ['运行排队', 'a queued run'], 'task.dispatched': ['运行交给智能体', 'a run handed over'], 'task.started': ['运行开始', 'a run that starts'], 'task.deferred': ['运行推迟', 'a run put off'], 'task.waiting_local_directory': ['运行等文件夹', 'a run waiting for its folder'],
  'task.completed': ['运行做完', 'a finished run'], 'task.failed': ['运行出错', 'a failed run'], 'task.cancelled': ['运行取消', 'a cancelled run'],
  'reaction.added': ['有人表态', 'a reaction'], 'reaction.removed': ['表态收回', 'a reaction taken back'], 'attachment.attached': ['加了附件', 'a new attachment'], 'attachment.detached': ['附件移除', 'a removed attachment'],
};
const ENDS = ['task.completed', 'task.failed', 'task.cancelled'];
const PR = { checks: ['检查跑完', 'Its checks end'], merged: ['合并', 'It is merged'], conflicts: ['有冲突', 'It has conflicts'] };
const OTHER = { done: ['做完', 'Is done'], ended: ['做完或取消', 'Is done or cancelled'], in_review: ['待验收', 'Is in review'], blocked: ['阻塞', 'Is blocked'] };
const PAUSED = { max_fires: ['次数用完了，已停下', 'Stopped: used up'], loop: ['和别的叫醒互相触发，已停下', 'Stopped: it and another one set each other off'], rate: ['一小时内叫了太多次，已停下', 'Stopped: too many times in an hour'] };
const UNITS = { h: ['小时', 'hour'], m: ['分钟', 'minute'], s: ['秒', 'second'] };
const SPANS = ['30m', '1h', '2h', '6h', '24h'];
const HOUR = 36e5, FIVE = 3e5;
const passed = (at) => Date.parse(at) <= Date.now() && ['这个时间已经过了。', 'That time has passed.'];
const small = (words) => words.toLowerCase();

// 90m is 每 90 分钟, 24h is 每天.
function every(span) {
  const n = parseInt(span, 10), days = span.endsWith('h') && n % 24 === 0 ? n / 24 : 0, [zh, en] = days ? ['天', 'day'] : UNITS[span.at(-1)] || [span, span], many = days || n;
  return many > 1 ? [`每 ${many} ${zh}`, `Every ${many} ${en}s`] : ['每' + zh, 'Every ' + en];
}

function when(w, o) {
  const { t } = o, said = (words, key) => o.w(words[key]) || key, by = w.by || w.runner;
  if (w.at !== undefined) return o.time(w.at, true) || t('某个时间', 'At a time');
  if (w.every) return o.w(every(w.every));
  if (w.cron) return o.when(w);
  if (w.children) return w.stage ? t(`第 ${w.stage} 阶段的子任务都做完时`, `When the sub-issues of stage ${w.stage} are done`) : t('子任务都做完时', 'When its sub-issues are done');
  if (w.pr) return t(`PR ${said(PR, w.pr)}时`, `Pull request: ${small(said(PR, w.pr))}`);
  if (w.issue) return t(`${w.issue.key || '另一个任务'} ${said(OTHER, w.issueState)}时`, `When ${w.issue.key || 'another issue'} ${small(said(OTHER, w.issueState))}`);
  if (w.state) return t(`状态变成「${said(issueLabels.status, w.state)}」时`, `When its status is “${said(issueLabels.status, w.state)}”`);
  if (w.assignee) return t(`交给 ${o.name(w.assignee)} 时`, `When it is given to ${o.name(w.assignee)}`);
  if (w.label) return t('加上某个标签时', 'When it gets a certain label');
  if (!w.events?.length) return t('等到某件事', 'When something happens') + (w.other ? t('：', ': ') + w.other : '');
  const all = ENDS.every((x) => w.events.includes(x)), named = [...(all ? [t('运行结束', 'the end of a run')] : []), ...w.events.filter((x) => !all || !ENDS.includes(x)).map((x) => said(EVENTS, x))];
  return t(`${named.join('、')}时`, `On ${named.join(', ')}`) + (by ? t(`（${o.name(by)}）`, ` (${o.name(by)})`) : '');
}

// Whom it wakes and when next, and the first words of what the agent is told. A press on the card shows all of that.
function wakeup(w, o) {
  const { id: sub, on, fired, most, ends, instruction } = w, open = !!o.opt(sub), line = (...parts) => parts.filter(Boolean).map(o.w).join(' · ');
  const next = on && w.kind !== 'at' && w.next && o.t('下次 ', 'next ') + o.time(w.next, true), over = !on && !w.paused && (w.mode === 'once' && fired ? ['已经叫过', 'has gone off'] : ['已关掉', 'turned off']);
  const times = line(fired > 0 && [`叫过 ${fired} 次`, `${plural(fired, 'time')} so far`], on && most && [`最多 ${most} 次`, `at most ${most}`], on && ends && [`到 ${o.date(ends)} 为止`, `until ${o.date(ends)}`]);
  return { mark: o.avatar(w.agent), text: when(w.when, o), off: !on, why: w.paused && (o.w(PAUSED[w.paused]) || w.paused), bad: true, go: { opt: [sub, !open] }, by: [w.when.issue && { issue: w.when.issue, label: ['打开', 'Open'], link: true }],
    small: [line([`叫醒 ${o.name(w.agent)}`, `Wakes ${o.name(w.agent)}`], next || over), !open && instruction.slice(0, 200)],
    html: open && `<p>${o.esc(instruction || o.t('没有交代要做什么。', 'It is told nothing.'))}</p>${times && `<small>${o.esc(times)}</small>`}`,
    menu: [on && { act: 'run', sub }, on && { act: 'off', sub }, { act: 'delete', sub }] };
}

// One kind of new wakeup: what is settled with it, and what has to be asked besides whom to wake and what for.
const kind = (zh, en, settled, ...names) => ({ act: 'create', label: [zh, en[0].toUpperCase() + en.slice(1)], title: ['叫醒：' + zh, 'Wake an agent ' + en], with: { kind: 'event', ...settled }, names: [...names, 'agent', 'instruction'] });
const KINDS = [
  kind('到某个时间', 'at a time', { kind: 'at' }, 'at'),
  kind('每隔一段时间', 'again and again', { kind: 'every' }, 'every', 'ends', 'most'),
  kind('按日程', 'on a schedule', { kind: 'cron' }, 'cron', 'zone', 'ends', 'most'),
  kind('有人回复时', 'on a reply', { events: ['comment.created'] }, 'by', 'ends', 'mode', 'most'),
  kind('运行结束时', 'when a run ends', { events: ENDS }, 'runner', 'ends', 'mode', 'most'),
  kind('子任务都做完时', 'when its sub-issues are done', { children: true }, 'ends', 'stage'),
  kind('PR 有结果时', 'on news of its pull request', {}, 'pr', 'ends'),
  kind('状态变化时', 'on another status', {}, 'state', 'ends'),
  kind('加上标签时', 'once it gets a label', {}, 'label', 'ends'),
  kind('等另一个任务', 'after another issue', {}, 'issue', 'issueState', 'ends'),
];
// One is offered when the program takes what decides it: that is settled with `events` and `children`, else it is asked first.
const offered = (o) => KINDS.filter((x) => o.can(x) && (x.with.events || x.with.children || o.can({ ...x, names: x.names.slice(0, 1) })));

export const wakeupsView = {
  key: 'wakeups', page: 'issue', name: ['定时叫醒', 'Wakeups'], list: 'none', whole: true,
  main(x, o) {
    const news = x.over ? [] : offered(o), on = o.part('list').data?.rows.filter((w) => w.on).length;
    return [{ id: 'wakeups', part: 'list', title: wakeupsView.name, count: on || undefined, help: ['到时间或等到某件事，就让智能体回到这个任务接着做。', 'Has an agent come back to this issue at a time, or once something happens.'],
      cards: true, groups: { on: '', over: ['已结束', 'Over'] }, group: (w) => (w.on || w.paused ? 'on' : 'over'), folded: ['over'], rows: (p) => p.rows, row: (w) => wakeup(w, o), links: [news.length > 0 && [['新建', 'New'], { menu: news }]] }];
  },
  fields: {
    at: { label: ['时间', 'Time'], as: 'moment', required: true, wrong: passed, start: () => new Date(Math.ceil((Date.now() + HOUR) / FIVE) * FIVE).toISOString() },
    every: { label: ['多久一次', 'How often'], values: SPANS, words: Object.fromEntries(SPANS.map((x) => [x, every(x)])), start: '2h' },
    cron: { label: ['什么时候', 'When'], cron: true, start: '0 9 * * 1-5' },
    by: { label: ['谁的回复', 'Whose reply'], clear: true, empty: ['任何人', 'Anybody'] },
    runner: { label: ['谁的运行', 'Whose run'], clear: true, empty: ['任何智能体', 'Any agent'] },
    pr: { label: ['PR 怎样了', 'What of it'], words: PR, required: true, start: 'checks' },
    state: { label: ['变成', 'Which status'], values: ['todo', 'in_progress', 'in_review', 'blocked'], words: issueLabels.status, required: true, start: 'in_review' },
    label: { label: ['哪个标签', 'Which label'], required: true, from: 'labels' },
    issue: { label: ['哪个任务', 'Which issue'], required: true, from: 'issues' },
    issueState: { label: ['怎样了', 'What of it'], words: OTHER, start: 'done' },
    agent: { label: ['叫醒谁', 'Whom to wake'] },
    instruction: { label: ['要它做什么', 'What to do'], rows: 4 },
    // What goes on by itself costs runs, so it ends in a week unless somebody says otherwise.
    ends: { label: ['到什么时候为止', 'Until'], as: 'moment', clear: true, wrong: passed, start: () => new Date(new Date(Date.now() + 168 * HOUR).setHours(18, 0, 0, 0)).toISOString() },
    stage: { label: ['第几阶段', 'Which stage'], spare: true, help: ['留空就是全部子任务。', 'All sub-issues, when it is empty.'] },
    mode: { label: ['叫几次', 'How many times'], words: { once: ['只叫一次', 'Once'], continuous: ['每次都叫', 'Every time'] }, spare: true, start: 'once' },
    most: { label: ['最多几次', 'At most'], spare: true, when: (v) => v.mode !== 'once' },
    zone: { label: ['时区', 'Time zone'], spare: true, start: (o) => o.zone() },
  },
  acts: {
    // The agent the issue is with is the likely one.
    create: { start: (x) => ({ agent: x.agent() }) },
    run: { label: ['现在叫一次', 'Wake now'], done: ['已叫醒。', 'Woken.'] },
    off: { label: ['关掉', 'Turn off'], ask: ['关掉后不能在这里再打开，只能新建一条。', 'It cannot be turned on again here, only made anew.'], done: ['已关掉。', 'Turned off.'] },
    delete: { ask: ['删除后不再叫醒，还没开始的运行也会撤回。', 'It wakes nobody any more, and a run that has not started is taken back.'] },
  },
};
