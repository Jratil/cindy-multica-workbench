// The automations: when each one runs, in words, and how it went the last time; and of one of them what it has to do, its
// runs and what starts it. How a view is written: ../page.js.
import { change } from '../draw.js';

const STATES = { on: ['启用', 'On'], paused: ['已暂停', 'Paused'] };
const MODES = { issue: ['每次新建一个任务', 'A new issue each time'], run: ['直接跑，不建任务', 'Runs without an issue'] };
const KINDS = { schedule: ['定时', 'Schedule'], webhook: ['Webhook', 'Webhook'], api: ['API', 'API'] };
const RUNS = { running: ['进行中', 'Running'], issue: ['已建任务', 'Issue created'], done: ['成功', 'Done'], failed: ['没跑成', 'Failed'], skipped: ['跳过', 'Skipped'], queued: ['排队中', 'Queued'] };
const BY = { manual: ['手动', 'by hand'], webhook: ['Webhook', 'webhook'], api: ['API', 'API'] };
const STRIP = 21, SCHEDULE = ['cron', 'zone', 'label'];

const again = { act: 'run', label: ['重跑', 'Run again'], icon: 'refresh' };

// When it runs: its first schedule in words with the number of the others, or what else starts it.
function starts(x, o) {
  const [first, ...rest] = x.schedules || [];
  if (first) return o.when(first) + (rest.length ? o.t(` 等 ${rest.length + 1} 个时间`, ` and ${rest.length} more`) : '');
  return [...new Set(x.triggers)].map((kind) => o.w(KINDS[kind]) || kind).join(o.t('、', ', '));
}

function run(r, o, first) {
  const said = o.w(RUNS[r.state]) || r.state, by = BY[r.by] && o.w(BY[r.by]), took = Date.parse(r.ended) - Date.parse(r.at);
  const why = r.reason || r.code?.replaceAll('_', ' ');
  return { mark: o.run(r.state), text: (why ? said + o.t('：', ': ') + why : said) + (by ? ' · ' + by : ''), title: why, small: [o.time(r.at, true), took >= 1000 && o.span(took, { fine: true })],
    acts: [r.issue && { issue: r.issue, run: r.task, label: r.issue.key || ['任务', 'Issue'], link: true }, first && r.state === 'failed' && again] };
}

// The latest runs as a row of bars, the newest at the right.
function strip(p, o) {
  const last = p.rows.slice(0, STRIP).reverse(), count = (...states) => last.filter((r) => states.includes(r.state)).length;
  const label = o.t(`最近 ${last.length} 次：${count('done')} 次成功，${count('failed')} 次没跑成`, `Last ${last.length}: ${count('done')} done, ${count('failed')} failed`);
  return last.length < 2 ? '' : o.strip(last.map((r) => ({ done: 'green', failed: 'red', running: 'blue', issue: 'blue' })[r.state] || 'off'), label);
}

function trigger(c, o) {
  const timed = c.kind === 'schedule', sub = c.id, kind = o.w(KINDS[c.kind]) || c.kind, edit = { act: 'triggerUpdate', names: timed ? SCHEDULE : ['label'], sub, row: c };
  return { text: c.label || kind, off: !c.on, small: [c.label && kind, timed && o.when(c), c.hook && `…${c.hook}`, c.next && o.t('下次 ', 'Next ') + o.time(c.next, true)], go: edit,
    flip: [c.on, { act: 'triggerUpdate', sub, with: { on: !c.on }, done: '' }], menu: [edit, c.kind === 'webhook' && { act: 'triggerUrl', sub }, { act: 'triggerDelete', sub }] };
}

export const automationsView = {
  key: 'automations', page: 'automations', icon: 'auto', name: ['自动化', 'Automations'], find: ['搜索自动化', 'Search automations'], none: ['还没有自动化', 'No automations yet'],
  groups: STATES, group: (x) => x.state, counts: (x) => x.state === 'on',
  filters: { who: [['智能体', 'Agent'], (x) => x.who?.name], project: [['项目', 'Project'], (x) => x.project?.name] },
  locked: (x) => x.editable === false,
  row(x, o) {
    const bad = x.last?.state === 'failed', on = x.state === 'on';
    return { mark: o.tile('auto', !on ? 'off' : bad ? 'red' : 'green'), title: x.title, sub: [starts(x, o) || ['还没有触发', 'Nothing starts it'], bad ? ['上次出错', 'failed last time'] : x.next && o.t('下次', 'next ') + o.day(x.next)],
      alert: bad && on && ['上次出错', 'Failed last time'] };
  },
  head(x, o) {
    const on = x.state === 'on', timed = (x.triggerList || []).filter((c) => c.kind === 'schedule');
    return {
      title: x.title,
      chips: [{ dot: on ? 'green' : 'off', tone: on ? 'green' : 'off', text: STATES[x.state] || x.state, edit: change('state') },
        { icon: 'cal', text: starts(x, o) || ['还没有触发', 'Nothing starts it'], edit: timed.length === 1 && { act: 'triggerUpdate', names: SCHEDULE, sub: timed[0].id, row: timed[0] } },
        x.who && { mark: o.avatar(x.who, ' ar-small'), text: o.name(x.who), edit: change('who') }],
      main: { act: 'run', label: ['现在跑一次', 'Run now'], icon: 'play' },
      menu: [{ act: 'update' }, { act: 'delete' }],
      note: x.paused && o.t('已自动暂停：', 'Paused by itself: ') + x.paused,
    };
  },
  main: (x, o) => [
    { id: 'task', title: ['要做的事', 'What to do'], text: x.task, edit: change('task'), none: ['还没写要做什么', 'Nothing written yet'] },
    { id: 'runs', part: 'runs', title: ['运行记录', 'Runs'], count: 'total', few: 8, rows: (p) => p.rows, right: (p) => strip(p, o), row: (r) => run(r, o, r.i === 0), none: ['还没有跑过', 'It has not run yet'] },
  ],
  side: (x, o) => [
    [['触发', 'Starts by'], { id: 'triggers', rows: x.triggerList && (() => x.triggerList), row: (c) => trigger(c, o), none: ['还没有', 'Nothing yet'], links: [[['添加触发', 'Add one'], { act: 'triggerAdd' }]] }],
    [['做法', 'How'], { text: MODES[x.mode] || x.mode, edit: change('mode') }],
    x.mode === 'issue' && x.issueTitle && [['任务标题', 'Issue title'], { text: x.issueTitle, edit: change('issueTitle') }],
    [['项目', 'Project'], { text: x.project ? x.project.name || ['未知项目', 'Unknown project'] : ['无', 'None'], edit: change('project') }],
    [['通知', 'Tells'], { html: x.subscribers && o.faces(x.subscribers), none: ['没有人', 'Nobody'], links: [[['改', 'Edit'], change('subscribers')]] }],
    '-',
    [['创建', 'Created'], { text: o.made(x.creator, x.created) }],
  ],
  sum: (x, o) => [x.triggerList && [`${x.triggerList.length} 个触发`, `${x.triggerList.length} triggers`], MODES[x.mode], x.project?.name],
  fields: {
    title: { label: ['名称', 'Name'] },
    who: { label: ['谁来做', 'Who does it'] },
    task: { label: ['要做的事', 'What to do'] },
    mode: { label: ['做法', 'How'], words: MODES, start: 'issue' },
    issueTitle: { label: ['任务标题', 'Issue title'], when: (v) => v.mode !== 'run', help: ['新任务的标题。{{date}} 会换成当天日期，留空用自动化的名称。', 'Title of the new issue. {{date}} becomes the day. Empty for the name of the automation.'] },
    project: { label: ['项目', 'Project'], from: 'projects' },
    subscribers: { label: ['通知谁', 'Who is told'] },
    state: { label: ['状态', 'State'], words: STATES },
    kind: { label: ['什么来触发', 'Started by'], words: KINDS, start: 'schedule' },
    cron: { label: ['什么时候', 'When'], cron: true, when: (v) => v.kind !== 'webhook', start: '0 9 * * 1-5' },
    zone: { label: ['时区', 'Time zone'], when: (v) => v.kind !== 'webhook', start: (o) => o.zone() },
    label: { label: ['备注名', 'Label'] },
  },
  acts: {
    create: { title: ['新建自动化', 'New automation'], done: ['已新建，再加上什么时候跑。', 'Created. Now say when it runs.'], then: 'triggerAdd' },
    update: { label: ['编辑资料', 'Edit details'], title: ['编辑自动化', 'Edit the automation'], names: ['title', 'mode', 'issueTitle', 'project', 'subscribers'] },
    run: { done: ['已开始。', 'Started.'] },
    delete: { ask: ['删除这个自动化和它的运行记录？不能恢复。', 'Delete this automation and its runs? This cannot be undone.'], gone: true },
    triggerAdd: { title: ['添加触发', 'What starts it'] },
    triggerUpdate: { label: ['编辑', 'Edit'], title: ['触发', 'Trigger'] },
    triggerUrl: { label: ['换一个地址', 'New address'], ask: ['旧地址马上失效。', 'The old address stops working at once.'], done: ['已换新地址，在网页端查看。', 'It has a new address. See it on the web.'] },
    triggerDelete: { ask: ['删除这个触发？', 'Delete this trigger?'] },
  },
};
