// A made-up board for the pages of the areas: agents, squads and automations with what belongs to them, answered in the
// shapes of the real service (src/multica/areas/service.js, one read at a time, IDs only when they were shown). Tests drive
// the panel with it and the pictures are taken on it. Every name, ID and address is invented.
//
//   const board = areaBoard();
//   new MulticaPanel({ request: board.request, … });
//   board.asked                          what was asked: [op, payload]
//   board.on['areaRead agents/list'] = … an answer of its own, or a function of the payload; also for a whole op
//   board.add('projects', { info, rows, inner, parts, acts })        an area more, for the test of its page: see add() below
const DAY = 864e5;
export const id = (n) => 'c0de0000-0000-4000-8000-' + String(n).padStart(12, '0');
export const field = (name, kind, more = {}) => ({ name, kind, ...more });
/** An act with its fields. Those that `needs` names are required. */
export const act = (fields = [], { needs = [], ...more } = {}) => ({ fields: fields.map((f) => (needs.includes(f.name) ? { ...f, required: true } : f)), extra: [], ...more });

const ABOUT = [field('note', 'text', { clear: true, max: 2000 }), field('instructions', 'text', { clear: true })];
const SETTINGS = [...ABOUT, field('machine', 'id'), field('model', 'line', { clear: true, max: 120 }), field('effort', 'line', { clear: true, max: 40 }), field('tier', 'line', { clear: true, max: 40 }),
  field('limit', 'number', { min: 1 }), field('access', 'choice', { values: ['private', 'workspace', 'members'] }), field('people', 'people', { of: ['member'] })];
const AUTOMATION = [field('title', 'line', { max: 200 }), field('task', 'text', { clear: true }), field('who', 'person', { of: ['agent', 'squad'] }), field('mode', 'choice', { values: ['issue', 'run'] }),
  field('project', 'id', { clear: true }), field('issueTitle', 'line', { clear: true, max: 200 }), field('subscribers', 'people', { of: ['member'], clear: true })];
const TRIGGER = [field('cron', 'line', { max: 100 }), field('zone', 'line', { max: 60 }), field('label', 'line', { clear: true })];
const MEMBER = field('person', 'person', { required: true, of: ['agent', 'member'] });

/** What a program offers for each area, as areaInfo answers it. */
export const INFO = {
  agents: { reads: ['list', 'open', 'tasks', 'tools'], more: [{ path: 'agent pause', summary: 'Take no new work for a while' }], acts: {
    create: act([field('name', 'line', { max: 120 }), ...SETTINGS], { needs: ['name', 'machine'], extra: [{ flag: '--custom-args', type: 'string', desc: 'Arguments as a JSON array' }, { flag: '--quiet', type: 'bool', desc: 'Say less' }] }),
    update: act([field('name', 'line', { max: 120 }), ...SETTINGS]), copy: act([field('name', 'line', { max: 120 }), ...SETTINGS]),
    archive: act([], { danger: true }), restore: act(), skillsSet: act([field('skills', 'ids', { clear: true })]),
    toolAdd: act(), toolRemove: act(), toolOn: act(), toolOff: act() } },
  squads: { reads: ['list', 'open', 'members', 'briefs'], more: [], acts: {
    create: act([field('name', 'line', { required: true, max: 120 }), field('leader', 'person', { required: true, of: ['agent'] }), ...ABOUT, field('handoff', 'choice', { values: ['leader', 'direct'] })]),
    update: act([field('name', 'line', { max: 120 }), field('leader', 'person', { of: ['agent'] }), ...ABOUT, field('handoff', 'choice', { values: ['leader', 'direct'] })]),
    delete: act([], { danger: true }), memberAdd: act([MEMBER, field('role', 'line', { max: 120 })]), memberRemove: act([MEMBER]), memberRole: act([MEMBER, field('role', 'line', { required: true, max: 120 })]) } },
  automations: { reads: ['list', 'open', 'runs'], more: [], acts: {
    create: act(AUTOMATION, { needs: ['title', 'who', 'mode'] }), update: act([...AUTOMATION, field('state', 'choice', { values: ['on', 'paused'] })]), delete: act([], { danger: true }), run: act(),
    triggerAdd: act([field('kind', 'choice', { values: ['schedule', 'webhook'] }), ...TRIGGER]), triggerUpdate: act([field('on', 'bool'), ...TRIGGER]),
    triggerDelete: act([], { danger: true }), triggerUrl: act([], { danger: true }) } },
};

export function areaBoard({ now = Date.now(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone, caps = {} } = {}) {
  // `days` before today at a time of the day, `minutes` ago.
  const at = (days, h = 9, m = 0) => { const d = new Date(now - days * DAY); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const ago = (minutes) => new Date(now - minutes * 6e4).toISOString();
  let last = 1000;
  const ids = {}, known = (name) => (ids[name] ||= id(++last));
  const member = (name, me) => ({ id: known(name), name, ...(me && { me }) });
  const members = [member('林橙', true), member('阿杏'), member('夏天'), member('苏木'), member('周舟'), member('陈默')];
  const who = (name) => { const kind = members.some((x) => x.name === name) ? 'member' : agents.some((x) => x.name === name) ? 'agent' : 'squad'; return { kind, id: known(name), name }; };
  const runtime = (name, provider, online = true) => ({ id: known(name), name, provider, online });
  const machines = [{ id: known('m1'), name: '工作室 Mac', online: true, system: 'macOS 26', version: '2.6.1', count: 3, busy: 2, seen: ago(1), mine: true,
    runtimes: [runtime('工作室 Mac', 'claude'), runtime('工作室 Mac · Codex', 'codex'), runtime('工作室 Mac · Gemini', 'gemini')] },
  { id: known('m2'), name: '云端 1 号', online: true, system: 'Ubuntu 24.04', version: '2.6.1', count: 1, busy: 0, seen: ago(1), mine: false, runtimes: [runtime('云端 1 号', 'claude')] },
  { id: known('m3'), name: '家里的 iMac', online: false, system: 'macOS 15', version: '2.5.0', count: 1, busy: 0, seen: at(4), mine: true, runtimes: [runtime('家里的 iMac', 'claude', false)] }];
  const skills = ['前端规范', '截图对比', '提交说明', '用例补全', '无障碍检查', '接口文档', '数据脱敏', '发布清单', '日志排查', '翻译润色'].map((name, i) => ({ id: known('skill ' + name), name, note: '', from: { kind: i % 2 ? 'local' : 'github', text: '' }, users: i < 5 ? 2 : 0, updated: at(12 + i) }));
  const tools = ['设计稿', '浏览器', '看板', '日志平台'].map((name) => ({ id: known('tool ' + name), name, transport: 'http' }));
  const machineOf = (name) => { const r = machines.flatMap((m) => m.runtimes).find((x) => x.name === name); return r ? { id: r.id, name: r.name, online: r.online } : null; };

  const agent = (name, state, machine, updated, more = {}) => ({ id: known(name), name, note: '', state, model: 'Claude Opus 5.6', effort: 'high', machine: machineOf(machine), limit: 3, owner: { kind: 'member', id: known('林橙'), name: '林橙' }, updated,
    instructions: '', access: { mode: 'workspace', people: [] }, tier: '', runtimes: [{ ...machineOf(machine), provider: 'claude', model: 'Claude Opus 5.6', effort: 'high', limit: 3 }], skills: [], env: 0, created: at(105), ...more });
  const agents = [
    agent('小岛助手', 'busy', '工作室 Mac', ago(12), {
      instructions: '负责应用前端的小改动。动手前先看任务里的「期望」，不清楚就在评论里问。\n\n- 改完先跑一遍相关测试，再把截图贴到任务\n- 不直接改 `main`，按任务号开分支\n- 超过 30 分钟没有进展，说明卡在哪里',
      skills: skills.slice(0, 5).map(({ id: n, name }, i) => ({ id: n, name, on: i !== 3 })), env: 2, more: [{ name: 'conversation_history', value: 'kept' }, { name: 'queue_policy', value: 'fifo' }] }),
    agent('巡检员', 'busy', '工作室 Mac', ago(4), { model: 'Claude Sonnet 5.6', effort: 'medium', limit: 1, instructions: '每天看一遍错误日志。' }),
    agent('文档管家', 'idle', '工作室 Mac', at(1, 15), { effort: 'low', note: '整理和翻新文档' }),
    agent('翻译员', 'idle', '工作室 Mac', at(3, 11), { model: 'Claude Haiku 5.5', effort: '' }),
    agent('评审员', 'idle', '云端 1 号', at(14, 11), { access: { mode: 'members', people: [{ kind: 'member', id: known('阿杏'), name: '阿杏' }, { kind: 'member', id: known('夏天'), name: '夏天' }] } }),
    agent('打包机器人', 'offline', '家里的 iMac', at(4, 9)),
    agent('旧版助手', 'archived', '工作室 Mac', at(60, 9)),
  ];

  const issue = (key, title) => ({ id: known(key), key, title });
  const run = (n, state, from, minutes, more = {}) => ({ id: known('run ' + n), state, kind: 'direct', issue: null, about: '', created: from, started: state === 'queued' ? '' : from, ended: ['running', 'queued'].includes(state) ? '' : new Date(Date.parse(from) + minutes * 6e4).toISOString(), error: '', said: '', pr: '', ...more });
  const old = [['LAB-214', '补列表空状态', 2, 11], ['LAB-211', '统一按钮的禁用样式', 2, 9], ['LAB-208', '修正深色下的分割线', 3, 7], ['LAB-203', '弹窗关闭后还焦点', 4, 22], ['LAB-199', '列表骨架屏对齐', 5, 14], ['LAB-190', '把颜色改成变量', 6, 31]];
  const tasks = {
    小岛助手: [run(1, 'running', ago(12), 0, { issue: issue('LAB-229', '订单列表分页加载闪烁') }), run(2, 'done', at(0, 10, 12), 18, { issue: issue('LAB-226', '首页卡片骨架屏'), said: '骨架屏和真实卡片等高，切换不再跳动。', pr: 'https://git.example.test/lab/app/pull/412' }),
      run(3, 'done', at(1, 17, 40), 6, { issue: issue('LAB-221', '登录页文案统一') }), run(4, 'failed', at(1, 15, 3), 2, { issue: issue('LAB-218', '图片懒加载回归'), error: '用例超时：lazy-image.test.js 等了 60 秒没有结果' }),
      ...old.map(([key, title, days, minutes], i) => run(5 + i, 'done', at(days, 11, 30 - i), minutes, { issue: issue(key, title) })), run(12, 'cancelled', at(6, 9), 1, { issue: issue('LAB-188', '替换旧图标') }),
      ...Array.from({ length: 38 }, (_, i) => run(20 + i, 'done', at(9 + i, 10), 5 + i, { issue: issue('LAB-' + (150 - i), '早些时候的小改动 ' + (i + 1)) }))],
    巡检员: [run(80, 'running', ago(4), 0, { kind: 'autopilot', about: '每日巡检' }), run(81, 'done', at(1, 9), 5, { kind: 'autopilot', about: '每日巡检' })],
    文档管家: [run(90, 'done', at(1, 15), 12, { issue: issue('LAB-205', '补全安装说明') })],
  };
  const given = { 小岛助手: [{ ...tools[0], on: true }, { ...tools[1], on: true }, { ...tools[3], on: false }] };

  const squad = (name, leader, people, more = {}) => ({ id: known(name), name, note: '', count: people.length, leader: { kind: 'agent', id: known(leader), name: leader }, people: people.map(([n]) => who(n)), updated: at(2, 10),
    instructions: '', handoff: 'leader', creator: who('林橙'), created: at(40), members: people, ...more });
  const squads = [squad('体验小队', '小岛助手', [['小岛助手', '前端改动'], ['评审员', '看代码'], ['文档管家', '补说明'], ['阿杏', '定方案']], { note: '负责应用体验相关的任务', instructions: '先由队长拆任务。每个改动至少有一个人看过再合并。' }),
    squad('发布小队', '打包机器人', [['打包机器人', '打包'], ['巡检员', '发布后巡检']], { handoff: 'direct' })];
  const membersOf = (x) => x.members.map(([name, role], i) => ({ id: known('member ' + x.name + name), person: who(name), role, leader: !i }));

  const trigger = (n, kind, on, more = {}) => ({ id: known('trigger ' + n), kind, label: '', on, cron: '', zone: '', next: '', last: '', hook: '', ...more });
  const daily = (n, cron, on, next) => trigger(n, 'schedule', on, { cron, zone, next: on ? next : '', last: at(0, 9) });
  // What the record says of its triggers goes by those that are on.
  const starts = (x) => {
    const on = x.triggerList.filter((c) => c.on), timed = on.filter((c) => c.kind === 'schedule');
    return Object.assign(x, { schedules: timed.map(({ cron, zone: z }) => ({ cron, zone: z })), triggers: [...new Set(on.map((c) => c.kind))], next: x.state === 'on' ? timed.map((c) => c.next).sort()[0] || '' : '' });
  };
  const auto = (name, state, triggerList, lastState, more = {}) => {
    return { ...starts({ state, triggerList }), id: known(name), title: name, note: '', who: who('小岛助手'), project: { id: known('应用体验'), name: '应用体验' }, last: { at: at(0, 9), state: lastState }, mode: 'issue', editable: true, task: '', issueTitle: '', paused: '', subscribers: [who('林橙'), who('阿杏')], creator: who('阿杏'), created: at(118), triggerList, ...more };
  };
  const automations = [
    auto('每日站会摘要', 'on', [daily(1, '0 9 * * 1-5', true, at(-1, 9)), trigger(2, 'webhook', false, { hook: '7f2c' })], 'done', { issueTitle: '站会摘要 {{date}}',
      task: '汇总昨天有更新的任务：谁改了什么、哪些卡住了、今天要验收哪几个。每条一行，带任务编号，发到站会任务的评论里。' }),
    auto('依赖安全巡检', 'on', [daily(3, '0 8 * * 1', true, at(-6, 8))], 'done', { who: who('巡检员'), mode: 'run', project: null }),
    auto('同步翻译词条', 'on', [daily(4, '0 */6 * * *', true, at(-1, 0))], 'failed', { who: who('翻译员') }),
    auto('周报草稿', 'paused', [daily(5, '0 17 * * 5', true, '')], 'done', { who: who('文档管家'), paused: '' }),
  ];
  const passed = (n, state, when, seconds, more = {}) => ({ id: known('pass ' + n), state, by: 'schedule', at: when, ended: seconds ? new Date(Date.parse(when) + seconds * 1000).toISOString() : '', reason: '', code: '', issue: issue('LAB-240', '站会摘要'), task: '', ...more });
  const runs = { 每日站会摘要: [passed(1, 'done', at(0, 9), 134), passed(2, 'done', at(1, 9), 118), passed(3, 'done', at(2, 16, 20), 160, { by: 'manual' }), passed(4, 'failed', at(3, 9), 0, { reason: '机器不在线', issue: null }),
    ...Array.from({ length: 38 }, (_, i) => passed(5 + i, i === 6 ? 'skipped' : i === 13 ? 'failed' : 'done', at(4 + i, 9), i === 6 ? 0 : 100 + i, i === 6 ? { issue: null, reason: '上一次还没跑完', ended: at(4 + i, 9) } : {}))],
  同步翻译词条: [passed(60, 'failed', at(0, 6), 41, { issue: null, reason: '', code: 'agent_run_failed' })] };

  // ── The areas ──

  const areas = {};
  /**
   * An area of the board. `info` is what areaInfo answers for it, without one it is only a list for other pages. `rows` are
   * its records with everything `open` has; `inner` names what the list leaves out of them. `parts` answers the other reads:
   * {tasks: (x) => rows([…])}, and `acts` makes the changes a plain update is not enough for: {archive: (payload, x) => answer}.
   */
  const add = (key, { info = null, rows: list = [], inner = [], parts = {}, acts = {} }) => { areas[key] = { info, list, inner, parts, acts }; };
  const rowOf = (area, x) => Object.fromEntries(Object.entries(x).filter(([k]) => !areas[area].inner.includes(k)));
  const openOf = (area, x) => { const { members: own, ...record } = x; return structuredClone(record); };
  const rows = (list) => ({ rows: structuredClone(list), total: list.length });
  const board = { asked: [], on: {}, areas, add, rows, openOf, at, ago, ids, known, who, tasks, given, runs, tools, agents, squads, automations, machines, skills, members, busy: 0 };
  const directory = () => ({ members: structuredClone(members), agents: agents.filter((x) => x.state !== 'archived').map(({ id: n, name }) => ({ id: n, name })), squads: squads.map(({ id: n, name, count }) => ({ id: n, name, count })), labels: [],
    projects: ['应用体验', '订单', '账户'].map((name) => ({ id: known(name), name })), properties: [] });
  /** What a plain change does to a record: the values in the shape the record has them. */
  const change = (x, p) => {
    const values = p.values || {}, persons = (list) => list.map(({ kind, id: n }) => { const name = Object.keys(ids).find((k) => ids[k] === n); return { kind, id: n, name }; });
    for (const [k, v] of Object.entries(values)) {
      if (k.startsWith('--')) continue;
      if (k === 'machine') { const r = machines.flatMap((m) => m.runtimes).find((y) => y.id === v); x.machine = { id: v, name: r.name, online: r.online }; } else if (k === 'project') x.project = v ? { id: v, name: Object.keys(ids).find((n) => ids[n] === v) } : null;
      else if (['leader', 'who'].includes(k)) [x[k]] = persons([v]);
      else if (k === 'subscribers') x.subscribers = persons(v);
      else if (k === 'access') x.access = { mode: v, people: v === 'members' ? persons(values.people || []) : [] };
      else if (k === 'skills') x.skills = skills.filter((s) => v.includes(s.id)).map((s) => ({ id: s.id, name: s.name, on: true }));
      else if (k !== 'people') x[k] = v;
    }
    x.updated = new Date(now).toISOString();
  };
  // The answers of a change: the record as it is now, a new one with its ID, or the rows of a part.
  const record = (area, x) => ({ read: 'open', record: openOf(area, x) }), part = (read, list) => ({ read, ...rows(list) });
  const make = (area, list, x, p) => { x.id = id(++last); change(x, p); ids[x.name || x.title] = x.id; list.push(x); return { id: x.id, ...record(area, x) }; };
  Object.assign(board, { change, make, record, part });
  const personOf = (p) => Object.keys(ids).find((name) => ids[name] === p.values.person.id), turn = (on) => (p, x) => { given[x.name].find((t) => t.id === p.sub).on = on; return part('tools', given[x.name]); };
  add('agents', { info: INFO.agents, rows: agents, inner: ['instructions', 'access', 'tier', 'runtimes', 'skills', 'env', 'created', 'more'],
    parts: { tasks: (x) => rows(tasks[x.name] || []), tools: (x) => rows(given[x.name] || []) },
    acts: {
      create: (p) => make('agents', agents, agent('', 'idle', '工作室 Mac', ago(0)), p), copy: (p, x) => make('agents', agents, { ...structuredClone(x), state: 'idle' }, p),
      archive: (p, x) => { x.state = 'archived'; return record('agents', x); }, restore: (p, x) => { x.state = 'idle'; return record('agents', x); }, toolOn: turn(true), toolOff: turn(false),
      toolAdd: (p, x) => { (given[x.name] ||= []).push({ ...tools.find((t) => t.id === p.sub), on: true }); return part('tools', given[x.name]); },
    } });
  add('squads', { info: INFO.squads, rows: squads, inner: ['instructions', 'handoff', 'creator', 'created', 'members'],
    parts: { members: (x) => rows(membersOf(x)), briefs: (x) => rows(membersOf(x).filter((m) => m.person.kind === 'agent').map(({ person, leader, role }) => ({ person, leader, text: `你在「${x.name}」里负责**${role}**。\n\n${x.instructions}` }))) },
    acts: {
      create: (p) => make('squads', squads, squad('', '小岛助手', [['小岛助手', '']]), p), delete: (p, x) => { squads.splice(squads.indexOf(x), 1); return {}; },
      memberAdd: (p, x) => { x.members.push([personOf(p), p.values.role || '']); x.count++; return part('members', membersOf(x)); },
      memberRemove: (p, x) => { x.members = x.members.filter(([name]) => name !== personOf(p)); x.count--; return part('members', membersOf(x)); },
      memberRole: (p, x) => { x.members.find(([name]) => name === personOf(p))[1] = p.values.role; return part('members', membersOf(x)); },
    } });
  add('automations', { info: INFO.automations, rows: automations, inner: ['task', 'issueTitle', 'paused', 'subscribers', 'creator', 'created', 'triggerList'],
    parts: { runs: (x) => rows(runs[x.title] || []) },
    acts: {
      create: (p) => make('automations', automations, auto('', 'on', [], '', { last: { at: '', state: '' } }), p), delete: (p, x) => { automations.splice(automations.indexOf(x), 1); return {}; },
      run: (p, x) => { (runs[x.title] ||= []).unshift(passed('new' + ++last, 'running', new Date(now).toISOString(), 0, { by: 'manual', issue: null })); return part('runs', runs[x.title]); },
      triggerAdd: (p, x) => { x.triggerList.push(trigger('new' + ++last, p.values.kind, true, { cron: p.values.cron || '', zone: p.values.zone || '', label: p.values.label || '', next: at(-1, 9) })); return record('automations', starts(x)); },
      triggerUpdate: (p, x) => { Object.assign(x.triggerList.find((c) => c.id === p.sub), p.values); return record('automations', starts(x)); },
      triggerDelete: (p, x) => { x.triggerList = x.triggerList.filter((c) => c.id !== p.sub); return record('automations', starts(x)); }, triggerUrl: (p, x) => record('automations', x),
    } });
  // Lists other pages choose from.
  for (const [key, list] of Object.entries({ machines, skills, tools })) add(key, { rows: list });

  // ── What it answers ──

  const refuse = (error, more = {}) => ({ ok: false, error, ...more });
  // An area of one record is asked for without an ID.
  const recordOf = ({ area, id: n }) => { const list = areas[area]?.list || []; return n ? list.find((y) => y.id === n) : list[0]; };
  const shown = new Set();
  const show = (v) => { if (Array.isArray(v)) v.forEach(show); else if (v && typeof v === 'object') { if (v.id) shown.add(v.id); Object.values(v).forEach(show); } };
  const connection = { id: 'c1', name: '小岛工作室', user: '林橙', workspace: '小岛工作室', web: 'https://board.example.test', api: 'https://api.example.test', profile: 'island',
    capabilities: { list: true, browse: true, search: true, get: true, comments: true, directory: true, create: true, cliScan: true, cliRun: true, runs: true, rerun: true, cancelRun: true, assign: true, labels: false, ...caps } };
  const mine = [['LAB-237', '修正详情页返回时的滚动位置'], ['LAB-229', '订单列表分页加载闪烁']].map(([key, title]) => ({ id: known(key), key, title, status: 'in_progress', priority: 'high', project: '应用体验', mine: true, updated: ago(30), assignee: '林橙', commentCount: 1 }));
  const logs = [{ seq: 1, kind: 'text', text: '先看列表组件和分页的状态。', at: ago(11) }, { seq: 2, kind: 'tool', text: 'Read · OrderList.tsx', at: ago(10) }, { seq: 3, kind: 'text', text: '闪烁来自重复请求，改成保留旧数据。', at: ago(6) }];
  const answers = {
    state: () => ({ enabled: true, active: 'c1', connections: [connection], bindings: [] }),
    list: () => ({ items: mine, hasMore: false, nextOffset: mine.length }),
    directory: () => ({ ...directory(), cachedAt: now }),
    detail: (p) => { const [key] = Object.entries(ids).find(([, v]) => v === p.issueId) || []; return key ? { issue: { id: p.issueId, key, title: Object.values(tasks).flat().find((r) => r.issue?.key === key)?.issue.title || key, status: 'in_progress', priority: 'high', project: '应用体验', mine: false, updated: ago(3), body: '示例描述', facts: {} }, comments: [], editable: [], available: [] } : refuse('STALE'); },
    runs: (p) => ({ runs: Object.entries(tasks).flatMap(([name, list]) => list.filter((r) => r.issue?.id === p.issueId).map((r) => ({ id: r.id, agent: name, agentId: known(name), status: r.state, started: r.started, ...(r.ended && { finished: r.ended }) }))) }),
    runMessages: () => ({ messages: logs }), usage: () => ({ usage: { input: 1000, output: 200, total: 1200 } }),
    cancelRun: (p) => {
      for (const r of Object.values(tasks).flat()) if (r.id === p.runId) Object.assign(r, { state: 'cancelled', ended: ago(0) });
      for (const x of agents) if (x.state === 'busy' && !tasks[x.name].some((r) => r.state === 'running')) x.state = 'idle';
      return { changed: true, runs: [] };
    },
    create: (p) => ({ issue: { id: known('LAB-245'), key: 'LAB-245', title: p.title, status: 'todo', priority: 'none', project: '应用体验', mine: false } }),
    cliScan: () => ({ version: '2.6.1', built: '2026-12-03', fingerprint: 'a'.repeat(64), scannedAt: now, partial: false, features: [], nodes: [{ path: 'agent', summary: 'Work with agents', group: 'core', leaf: false }, { path: 'agent pause', summary: 'Take no new work for a while', leaf: true, kind: 'change' }] }),
    cliHelp: (p) => ({ path: p.path, summary: 'Take no new work for a while', usage: `multica ${p.path} <id> [flags]`, kind: 'change', args: [{ name: 'id', required: true }], flags: [] }),
    areaInfo: ({ area }) => (!area ? { areas: Object.keys(areas).filter((key) => areas[key].info) } : areas[area]?.info ? structuredClone({ area, ...areas[area].info }) : refuse('INVALID_PARAMS')),
    areaRead(p) {
      const own = areas[p.area], read = own?.parts[p.read], x = recordOf(p);
      if (!own) return refuse('INVALID_PARAMS');
      if (p.read === 'list') return { ...rows(own.list.map((x) => rowOf(p.area, x))), at: now };
      if (p.id && !shown.has(p.id)) return refuse('STALE');
      if (!x) return refuse('GONE');
      return p.read === 'open' ? { record: openOf(p.area, x), at: now } : read ? { ...read(x, p), at: now } : refuse('CLI_UNSUPPORTED');
    },
    areaAct(p) {
      const own = areas[p.area], x = recordOf(p);
      if (!own?.info?.acts[p.act]) return refuse('CLI_UNSUPPORTED');
      // To make another record is no act on one of them. What belongs to an issue is made with the ID of that.
      if (p.id && x && /^create$|Create$/.test(p.act)) return refuse('INVALID_PARAMS');
      if (p.id && !shown.has(p.id)) return refuse('STALE');
      if (own.acts[p.act]) return { ...(p.id && { id: p.id }), ...own.acts[p.act](p, x), at: now };
      change(x, p);
      return { id: p.id, ...record(p.area, x), at: now };
    },
  };
  // Questions for the board come one at a time, as at the real service.
  board.request = async (op, payload) => {
    board.asked.push([op, payload]);
    const name = op === 'areaRead' ? `${op} ${payload.area}/${payload.read}` : op === 'areaAct' ? `${op} ${payload.area}/${payload.act}` : op, own = board.on[name] ?? board.on[op];
    if (op !== 'extensionIssue' && ++board.busy > 1) board.clashed = `${name} while something else was asked`;
    try {
      const said = own === undefined ? answers[op]?.(payload) : typeof own === 'function' ? await own(payload, () => answers[op](payload)) : own;
      if (!said) return refuse('UNSUPPORTED');
      show(said);
      return said.ok === false ? said : { ok: true, ...said };
    } finally { if (op !== 'extensionIssue') board.busy--; }
  };
  /** What was asked of the areas since the last look: 'agents/list', 'agents/open 小岛助手', 'info agents', 'do agents/archive'. */
  board.took = () => board.asked.splice(0).filter(([op]) => op.startsWith('area')).map(([op, p]) => {
    const name = p.id && Object.keys(ids).find((k) => ids[k] === p.id);
    return op === 'areaInfo' ? ['info', p.area].filter(Boolean).join(' ') : [op === 'areaAct' ? 'do' : '', `${p.area}/${p.read || p.act}`, name || p.id || ''].filter(Boolean).join(' ');
  });
  return board;
}
