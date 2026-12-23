// The agents: who is busy with what, who could work and who is away; and of one of them its runs, its instructions, what it
// works with and who may ask it. How a view is written: ../page.js.
import { change } from '../draw.js';
import { plural } from '../words.js';

const STATES = { busy: ['在忙', 'Busy'], error: ['出错', 'Error'], idle: ['空闲', 'Idle'], offline: ['离线', 'Offline'], archived: ['已归档', 'Archived'] };
const TONES = { busy: 'blue', error: 'red', idle: 'green', offline: 'off', archived: 'off' };
const EFFORTS = { none: ['不思考', 'None'], minimal: ['最低', 'Minimal'], low: ['低', 'Low'], medium: ['中', 'Medium'], high: ['高', 'High'], xhigh: ['很高', 'Extra high'], max: ['最高', 'Max'] };
const ACCESS = { private: ['只有主人', 'Its owner'], workspace: ['工作区所有人', 'Everyone here'], members: ['指定的人', 'Chosen people'] };
const KINDS = { chat: ['聊天', 'Chat'], autopilot: ['自动化', 'Automation'], quick_create: ['写一个任务', 'Writing an issue'], comment: ['回复评论', 'Answering a comment'] };
const DEFAULT = ['默认', 'Default'], WEEK = 7, DAY = 864e5;

const working = (r) => r.state === 'running' || r.state === 'queued';
const span = (r) => Date.parse(r.ended) - Date.parse(r.started);

// A run as a line. Its log is that of its issue.
function run(r, o) {
  const log = r.issue && { issue: r.issue, run: r.id };
  const line = { mark: o.run(r.state), key: r.issue?.key, text: r.issue?.title || r.about || o.w(KINDS[r.kind]) || o.t('一次运行', 'A run'), go: log, title: r.said };
  if (r.state === 'queued') return { ...line, small: [['排队中', 'Queued']], acts: [log && { ...log, stop: true, label: ['停止', 'Stop'], icon: 'stop' }] };
  if (r.state === 'running') {
    return { ...line, small: [o.span(Date.now() - Date.parse(r.started), { going: true })],
      acts: [log && { ...log, label: ['看过程', 'Log'], icon: 'eye' }, log && { ...log, stop: true, label: ['停止', 'Stop'], icon: 'stop' }] };
  }
  return { ...line, small: [o.time(r.ended || r.started || r.created), { failed: ['出错', 'Failed'], cancelled: ['已取消', 'Cancelled'] }[r.state] || o.span(span(r))],
    why: r.state === 'failed' ? r.error : '', bad: true, by: [r.pr && { url: r.pr, label: 'PR', link: true }] };
}

// The runs of the last seven days: how many, how many of them were done, and a bar for each day with its failures.
function week(p, o) {
  const today = new Date().setHours(0, 0, 0, 0), days = Array.from({ length: WEEK }, () => ({ n: 0, bad: 0 }));
  let n = 0, done = 0, all = !p.cut;
  for (const r of p.rows) {
    const at = WEEK - 1 - Math.round((today - new Date(r.started || r.created).setHours(0, 0, 0, 0)) / DAY), day = days[at];
    // A list that was cut short has all of these days when it goes back beyond them.
    if (at < 0) all = true;
    if (!day) continue;
    n++;
    day.n++;
    if (r.state === 'failed') day.bad++;
    if (r.state === 'done') done++;
  }
  const more = all ? '' : '+';
  return { n: n + more, done: done + more, html: n ? o.bars(days) : '' };
}

export const agentsView = {
  key: 'agents', page: 'agents', icon: 'agent', name: ['智能体', 'Agents'], find: ['搜索智能体', 'Search agents'], none: ['还没有智能体', 'No agents yet'],
  groups: STATES, group: (x) => x.state, folded: ['archived'], counts: (x) => x.state !== 'archived',
  filters: { state: [['状态', 'State'], (x, o) => o.w(STATES[x.state]) || x.state], machine: [['机器', 'Machine'], (x) => x.machine?.name] },
  // The list does not say what busy ones do: it is read for those in sight.
  glance: { read: 'tasks', of: (x) => x.state === 'busy' },
  row(x, o) {
    const jobs = (o.glance(x)?.rows || []).filter(working), [job] = jobs, { t } = o, machine = x.machine?.name;
    const sub = x.state === 'offline' && machine ? t(`${machine} 不在线`, `${machine} is offline`) : job ? t('正在做 ', 'Working on ') + (job.issue?.key || job.about || o.w(KINDS[job.kind])) : [machine, o.day(x.updated)];
    return { mark: o.face({ ...x, kind: 'agent' }, TONES[x.state]), title: x.name, sub, end: job && x.limit ? `${jobs.length}/${x.limit}` : '' };
  },
  head(x, o) {
    const jobs = (o.part('tasks')?.data?.rows || []).filter(working).length, state = o.w(STATES[x.state]) || x.state;
    return {
      mark: o.face({ ...x, kind: 'agent' }, TONES[x.state]), title: x.name,
      chips: [{ dot: TONES[x.state], tone: TONES[x.state], text: jobs && x.limit ? `${state} ${jobs}/${x.limit}` : state },
        { icon: 'model', text: x.model || ['默认模型', 'Default model'], edit: change('model') },
        { icon: 'machine', text: x.machine ? x.machine.name || ['未知机器', 'Unknown machine'] : ['没有机器', 'No machine'], edit: change('machine') }],
      main: x.state === 'archived' ? { act: 'restore', label: ['恢复', 'Restore'], icon: 'refresh' } : { give: { kind: 'agent', id: x.id, name: x.name }, label: ['派活', 'Assign work'], icon: 'plus' },
      menu: [{ act: 'update' }, { act: 'copy' }, x.state === 'archived' ? { act: 'restore' } : { act: 'archive' }],
    };
  },
  main: (x, o) => [
    { id: 'now', part: 'tasks', title: ['正在做', 'Working on'], count: true, quiet: true, rows: (p) => p.rows.filter(working), row: (r) => run(r, o) },
    { id: 'recent', part: 'tasks', title: ['最近做过', 'Recent work'], few: 4, rows: (p) => p.rows.filter((r) => !working(r)), row: (r) => run(r, o), none: ['还没做过活', 'Nothing yet'] },
    x.note && { id: 'note', title: ['简介', 'About'], text: x.note, edit: change('note') },
    { id: 'instructions', title: ['工作说明', 'Instructions'], text: x.instructions, edit: change('instructions'), none: ['还没有说明', 'None yet'] },
  ],
  side(x, o) {
    const skills = x.skills?.map((s) => ({ name: s.name, off: !s.on })), few = skills?.length > 4 && !o.opt('skills');
    return [
      [['思考', 'Thinking'], { text: x.effort ? o.w(EFFORTS[x.effort]) || x.effort : DEFAULT, edit: change('effort') }],
      [['同时做', 'At once'], { text: x.limit ? [`最多 ${x.limit} 件`, `Up to ${x.limit}`] : ['不限', 'No limit'], edit: change('limit') }],
      x.tier && [['档位', 'Tier'], { text: x.tier, edit: change('tier') }],
      [['技能', 'Skills'], { html: skills && o.tags(few ? skills.slice(0, 3) : skills), none: ['没有', 'None'],
        links: [few && [[`全部 ${skills.length}`, `All ${skills.length}`], { opt: ['skills', true] }], skills && [['改', 'Edit'], { act: 'skillsSet', names: ['skills'] }]] }],
      [['工具', 'Tools'], { id: 'tools', part: 'tools', html: (p) => o.tags(p.rows.map((r) => ({ name: r.name, off: !r.on }))), none: ['没有', 'None'],
        links: [[['改', 'Edit'], { pick: 'tools', from: 'tools', label: ['工具', 'Tools'], add: 'toolAdd', on: 'toolOn', off: ['toolOff', 'toolRemove'] }]] }],
      [['谁能叫它', 'Access'], x.access?.mode === 'members' ? { html: o.faces(x.access.people), none: ACCESS.members, links: [[['改', 'Edit'], change('access', 'people')]] } :
        { text: x.access && (ACCESS[x.access.mode] || x.access.mode), edit: change('access', 'people') }],
      x.runtimes?.length > 1 && [['运行环境', 'Runs on'], { html: o.tags(x.runtimes.map((r) => ({ name: r.name || o.t('未知机器', 'Unknown machine'), off: r.online === false }))) }],
      x.env > 0 && [['变量', 'Env'], { text: [`${x.env} 个`, String(x.env)], help: ['运行时交给它的环境变量。可能是密钥，这里只显示有几个。', 'Environment variables handed to its runs. They may be keys, so only their number is shown.'] }],
      '-',
      [['近 7 天', '7 days'], { id: 'week', part: 'tasks', html: (p) => {
        const { n, done, html } = week(p, o);
        return html && `<p>${o.t(`<b>${n}</b> 次，<b>${done}</b> 次做完`, `${plural(n, 'run', `<b>${n}</b>`)}, <b>${done}</b> done`)}</p>${html}`;
      }, none: ['没有运行', 'No runs'] }],
      [['创建', 'Created'], { text: o.made(x.owner, x.created) }],
    ];
  },
  sum(x, o) {
    const effort = o.w(EFFORTS[x.effort]) || x.effort, runs = o.part('tasks').data, { n } = runs ? week(runs, o) : {};
    return [effort && [`思考 ${effort}`, `Thinking ${effort.toLowerCase()}`], x.skills && [`${x.skills.length} 个技能`, plural(x.skills.length, 'skill')], runs && [`近 7 天 ${n} 次`, `${plural(n, 'run')} in 7 days`]];
  },
  fields: {
    name: { label: ['名称', 'Name'] },
    machine: { label: ['机器', 'Machine'], from: ['machines', (m) => (m.runtimes || []).map((r) => ({ id: r.id, name: r.name, group: m.name, meta: r.online ? '' : ['不在线', 'offline'] }))] },
    model: { label: ['模型', 'Model'], seen: (x) => x.model, empty: DEFAULT },
    effort: { label: ['思考', 'Thinking'], seen: (x) => x.effort, words: EFFORTS, empty: DEFAULT },
    limit: { label: ['同时做几件', 'Runs at once'] },
    access: { label: ['谁能叫它', 'Who may ask'], words: ACCESS, get: (x) => x.access?.mode },
    people: { label: ['哪些人', 'Which people'], get: (x) => x.access?.people, when: (v) => v.access === 'members', with: 'access', required: true },
    note: { label: ['简介', 'About'], rows: 2 },
    instructions: { label: ['工作说明', 'Instructions'] },
    tier: { label: ['档位', 'Tier'], spare: true, help: ['模型的服务档位，例如 priority。留空用默认的。', 'Service tier of the model, such as priority. Empty for the default.'] },
    skills: { label: ['技能', 'Skills'], from: 'skills' },
  },
  acts: {
    create: { title: ['新建智能体', 'New agent'] },
    update: { label: ['编辑资料', 'Edit details'], title: ['编辑智能体', 'Edit the agent'], names: ['name', 'note', 'tier'] },
    copy: { label: ['复制一个', 'Duplicate'], title: ['复制智能体', 'Duplicate the agent'], names: ['name', 'machine', 'model'], go: ['复制', 'Duplicate'], done: ['已复制。', 'Duplicated.'],
      start: (x, o) => ({ name: x.name + o.t(' 副本', ' copy') }) },
    skillsSet: { title: ['技能', 'Skills'] },
    restore: { after: ['tasks'] },
    archive: { ask: ['归档后不再接活，正在跑的会停下。', 'It takes no more work, and what it runs is stopped.'], after: ['tasks'] },
  },
};
