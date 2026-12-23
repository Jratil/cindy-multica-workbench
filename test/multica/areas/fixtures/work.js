// More of the made-up board (board.js): projects with their issues and resources, and the wakeups and the metadata of an
// issue, in the shapes the worker makes (plugin/node/multica/areas/). For the tests of these pages and for pictures of
// them. Every name, ID and address is invented.
import { act, field, id } from './board.js';

const PROJECT = [field('title', 'line', { max: 200 }), field('icon', 'line', { clear: true, max: 40 }), field('description', 'text', { clear: true }), field('state', 'choice', { values: ['planned', 'in_progress', 'paused', 'completed', 'cancelled'] }),
  field('lead', 'person', { of: ['member', 'agent'] }), field('start', 'date', { clear: true }), field('due', 'date', { clear: true }), field('visibility', 'choice', { values: ['workspace', 'private'] }), field('members', 'people', { of: ['member'] })];
const RESOURCE = [field('url', 'line'), field('ref', 'line', { clear: true, max: 200 }), field('path', 'line', { max: 1000 }), field('machine', 'id'), field('label', 'line', { clear: true, max: 200 })];

/** What a program offers for these areas, as areaInfo answers it. */
export const WORK = {
  projects: { reads: ['list', 'open', 'issues', 'resources'], more: [{ path: 'project progress', summary: 'Show how far a project is' }], acts: {
    create: act(PROJECT, { needs: ['title'], extra: [{ flag: '--repo', type: 'strings', desc: 'With this repository' }] }), update: act(PROJECT), state: act([PROJECT[3]], { needs: ['state'] }), delete: act([], { danger: true }),
    resourceAdd: act([field('kind', 'choice', { values: ['github_repo', 'local_directory'] }), ...RESOURCE]), resourceUpdate: act(RESOURCE), resourceRemove: act() } },
  wakeups: { reads: ['list'], more: [{ path: 'issue wakeup runs', summary: 'List the latest runs of a wakeup' }], acts: {
    create: act([field('agent', 'person', { required: true, of: ['agent'] }), field('instruction', 'text', { required: true, max: 12000 }), field('kind', 'choice', { required: true, values: ['event', 'at', 'every', 'cron'] }), field('at', 'line', { max: 40 }),
      field('every', 'line', { max: 20 }), field('cron', 'line', { max: 100 }), field('zone', 'line', { max: 60 }), field('events', 'lines'), field('by', 'person', { of: ['member', 'agent'] }), field('runner', 'person', { of: ['agent'] }), field('state', 'line', { max: 80 }),
      field('label', 'id'), field('children', 'bool'), field('stage', 'number', { min: 1 }), field('pr', 'choice', { values: ['checks', 'merged', 'conflicts'] }), field('issue', 'id'), field('issueState', 'choice', { values: ['done', 'ended', 'in_review', 'blocked'] }),
      field('mode', 'choice', { values: ['once', 'continuous'] }), field('most', 'number', { min: 1, max: 1000 }), field('ends', 'line', { max: 40 })], { extra: [{ flag: '--on-timeout', type: 'string', desc: 'end or wake' }] }),
    delete: act([], { danger: true }), off: act(), run: act() } },
  metadata: { reads: ['list'], more: [], acts: { set: act([field('key', 'line', { required: true, max: 64 }), field('value', 'line', { required: true, max: 2000 }), field('kind', 'choice', { values: ['string', 'number', 'bool'] })]), remove: act([field('key', 'line', { required: true, max: 64 })]) } },
};

/** The projects of the board. Their issues and resources are found by the title of the project. */
export function addProjects(board) {
  const { at, known, who } = board, day = (days) => { const d = new Date(at(-days, 12)); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); }, nameOf = (n) => Object.keys(board.ids).find((k) => board.ids[k] === n) || '';
  const row = (key, title, status, assignee, due = '') => {
    const person = assignee && who(assignee);
    return { id: known(key), key, title, status, priority: 'medium', project: '', mine: assignee === '林橙', updated: at(1), ...(person && { assigneeKind: person.kind, assignee }), due };
  };
  const issues = {
    应用体验: [row('LAB-241', '收藏夹同步失败时的重试提示', 'in_progress', '林橙'), row('LAB-237', '修正详情页返回时的滚动位置', 'in_progress', '林橙', day(5)), row('LAB-235', '调整批量选择的键盘操作', 'todo', '夏天'), row('LAB-226', '首页卡片骨架屏', 'in_review', '林橙'),
      ...['登录页文案统一', '图片懒加载回归', '补列表空状态', '统一按钮的禁用样式', '修正深色下的分割线', '弹窗关闭后还焦点', '列表骨架屏对齐', '把颜色改成变量'].map((title, i) => row('LAB-' + (221 - i), title, 'done', i % 2 ? '小岛助手' : '阿杏')), row('LAB-188', '替换旧图标', 'cancelled', '')],
    订单: [row('LAB-229', '订单列表分页加载闪烁', 'in_progress', '小岛助手'), row('LAB-230', '支付回调超时后的重试', 'blocked', '林橙', day(-2)), ...Array.from({ length: 4 }, (_, i) => row('LAB-' + (172 - i), '订单详情的小改动 ' + (i + 1), 'todo', '')),
      ...Array.from({ length: 3 }, (_, i) => row('LAB-' + (160 - i), '订单列表的小改动 ' + (i + 1), 'done', '周舟'))],
    账户: ['头像上传前先压缩', '改手机号时再验证一次', '注销前导出数据', '登录记录按设备分组'].map((title, i) => row('LAB-' + (233 - i * 10), title, i < 2 ? 'todo' : 'backlog', '')),
  };
  const resources = { 应用体验: [{ id: known('resource app'), kind: 'github_repo', label: '', url: 'https://git.example.test/team/app.git', ref: 'main', path: '', machine: '' },
    { id: known('resource list'), kind: 'local_directory', label: '体验走查表', url: '', ref: '', path: '/Users/demo/walkthrough', machine: known('m1') }] };
  const project = (title, icon, state, done, total, more = {}) => ({ id: known(title), title, icon, note: '', state, priority: 'none', lead: null, start: '', due: '', done, total, updated: at(1), description: '', visibility: 'workspace', resources: resources[title]?.length || 0,
    creator: who('林橙'), created: at(18), ...more });
  const list = [
    project('应用体验', '📱', 'in_progress', 8, 12, { priority: 'high', lead: who('林橙'), start: day(-14), due: day(15), description: '让常用页面更顺：返回不丢位置、列表不闪、弱网有提示。', note: '让常用页面更顺：返回不丢位置、列表不闪、弱网有提示。' }),
    project('订单', '🧾', 'in_progress', 3, 9, { priority: 'medium', lead: who('小岛助手'), due: day(-3) }), project('账户', '👤', 'planned', 0, 4), project('暗色主题', '🎨', 'completed', 6, 6, { lead: who('阿杏'), due: day(-30) }), project('搜索改版', '🔎', 'completed', 11, 11, { lead: who('林橙') }),
    project('旧官网', '', 'cancelled', 0, 0),
  ];
  const change = (x, { values }) => {
    for (const [name, v] of Object.entries(values)) if (name !== 'members') x[name] = name === 'lead' ? { ...v, name: nameOf(v.id) } : v;
    if ('description' in values) x.note = values.description.replace(/\s+/g, ' ').slice(0, 300);
    x.updated = at(0);
    return board.record('projects', x);
  };
  const files = (x) => (resources[x.title] ||= []), told = (x) => board.part('resources', files(x));
  let last = 7000;
  board.add('projects', { info: structuredClone(WORK.projects), rows: list, inner: ['description', 'visibility', 'resources', 'creator', 'created'],
    parts: { issues: (x) => board.rows(issues[x.title] || []), resources: (x) => board.rows(files(x)) },
    acts: {
      create: (p) => { const x = project('', '', 'planned', 0, 0, { id: id(++last) }); list.push(x); board.ids[p.values.title] = x.id; return { id: x.id, ...change(x, p) }; },
      update: (p, x) => change(x, p), state: (p, x) => change(x, p), delete: (p, x) => { list.splice(list.indexOf(x), 1); return {}; },
      resourceAdd: (p, x) => { files(x).push({ id: id(++last), label: '', url: '', ref: '', path: '', machine: '', ...p.values }); return told(x); },
      resourceUpdate: (p, x) => { Object.assign(files(x).find((r) => r.id === p.sub), p.values); return told(x); }, resourceRemove: (p, x) => { resources[x.title] = files(x).filter((r) => r.id !== p.sub); return told(x); },
    } });
  return Object.assign(board, { projects: list, issues, resources });
}

/** Two rules that go on, two that wait, one that stopped by itself and two that are over, as one issue may have them. */
export function someWakeups(board) {
  const { at, ago, known, who } = board, base = { kind: 'event', when: {}, next: '', on: true, mode: 'once', fired: 0, most: null, ends: '', paused: '', agent: who('小岛助手'), instruction: '' };
  return [
    { kind: 'at', when: { at: at(-1, 9) }, next: at(-1, 9), instruction: '看 PR 的检查过了没有，过了就请夏天验收。' },
    { kind: 'every', when: { every: '2h' }, next: ago(-75), mode: 'continuous', fired: 3, most: 20, ends: at(-5, 18), agent: who('巡检员'), instruction: '看线上有没有新的滚动报错。\n有就贴到评论里，没有就什么也不说。' },
    { when: { events: ['comment.created'], by: who('夏天'), runner: null }, instruction: '按夏天的答复接着改。' },
    { when: { children: true }, ends: at(-7, 18), instruction: '把子任务的结果汇总到这个任务。' },
    { when: { events: ['comment.updated', 'reaction.added'], by: null, runner: null }, mode: 'continuous', on: false, paused: 'rate', fired: 12, instruction: '看看大家怎么说。' },
    { kind: 'at', when: { at: at(1, 14) }, on: false, fired: 1, instruction: '再跑一遍回归。' },
    { when: { issue: { id: known('LAB-230'), key: 'LAB-230', title: '' }, issueState: 'done' }, on: false, instruction: '合上支付的改动再试。' },
  ].map((x, i) => ({ ...base, id: known('wakeup ' + i), ...x }));
}

export const someMetadata = () => [['checked', 'true', 'bool'], ['deploy_key', '', 'string', true], ['pr_number', '412', 'number'], ['pr_url', 'https://git.example.test/team/app/pull/412', 'string'], ['waiting_on', '夏天验收', 'string']]
  .map(([key, value, kind, hidden]) => ({ id: key, key, value, kind, ...(hidden && { hidden: ['value'] }) }));

/** The wakeups and the metadata of issues: {key of the issue: rows}. An issue that is not named has none. */
export function addParts(board, { wakeups = { 'LAB-237': someWakeups(board) }, metadata = { 'LAB-237': someMetadata() } } = {}) {
  const keyOf = (n) => Object.keys(board.ids).find((k) => board.ids[k] === n), of = (all) => (p) => (all[keyOf(p.id)] ||= []), rules = of(wakeups), values = of(metadata);
  const told = (list) => board.part('list', list), nameOf = (person) => person && { ...person, name: keyOf(person.id) };
  let last = 8000;
  board.add('wakeups', { info: structuredClone(WORK.wakeups), acts: {
    create: (p) => {
      const { agent, instruction, kind, mode = 'once', most = null, ends = '', by, runner, issue, events, ...when } = p.values;
      rules(p).push({ id: id(++last), kind, when: { ...when, ...(events && { events, by: nameOf(by) || null, runner: nameOf(runner) || null }), ...(issue && { issue: { id: issue, key: keyOf(issue), title: '' } }) }, next: when.at || '', on: true,
        mode: ['every', 'cron'].includes(kind) ? 'continuous' : mode, fired: 0, most, ends, paused: '', agent: nameOf(agent), instruction });
      return told(rules(p));
    },
    off: (p) => { Object.assign(rules(p).find((w) => w.id === p.sub), { on: false, next: '' }); return told(rules(p)); }, run: (p) => { rules(p).find((w) => w.id === p.sub).fired++; return told(rules(p)); },
    delete: (p) => { rules(p).splice(rules(p).findIndex((w) => w.id === p.sub), 1); return told(rules(p)); },
  } });
  board.add('labels', { rows: ['等设计', '要回归'].map((name) => ({ id: board.known('label ' + name), name, color: '#22c55e' })) });
  board.add('metadata', { info: structuredClone(WORK.metadata), acts: {
    set: (p) => {
      const { key, value, kind = 'string' } = p.values, was = values(p).find((m) => m.key === key);
      if (was) Object.assign(was, { value, kind });
      else values(p).push({ id: key, key, value, kind });
      return told(values(p));
    },
    remove: (p) => { values(p).splice(values(p).findIndex((m) => m.key === p.values.key), 1); return told(values(p)); },
  } });
  for (const [area, list] of [['wakeups', rules], ['metadata', values]]) board.on[`areaRead ${area}/list`] = (p) => ({ ...board.rows(list(p)), at: Date.now() });
  return board;
}
