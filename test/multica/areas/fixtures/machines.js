// The machines of the made-up board (board.js) with their runtimes, what those used and when they worked. Tests of their
// page and the pictures of it add them: addMachines(areaBoard()). With `more` there are nine of them, as a team has.
// Every name, version and number is invented.
import { act, field } from './board.js';

/** What the official program offers for machines, as areaInfo answers it. */
export const MACHINES = { reads: ['list', 'open', 'usage', 'activity'], more: [], acts: {
  rename: act([field('name', 'line', { clear: true, max: 100 }), field('whole', 'bool')]), limit: act([field('limit', 'number', { clear: true, min: 1 })]),
  update: act([field('version', 'line', { required: true, max: 60 })]), delete: act([field('unbind', 'bool')], { danger: true }) } };

// Ten thousand tokens a day, the newest day last, and the runs that began in each hour of the day.
const WEEK = [210, 260, 180, 320, 90, 40, 280], HOURS = [0, 0, 0, 0, 0, 0, 0, 2, 7, 16, 22, 14, 5, 9, 26, 19, 12, 8, 3, 0, 1, 4, 0, 0];
const TOOLS = { claude: ['Claude Code', '2.1.40'], codex: ['Codex', '0.92.0'], gemini: ['Gemini CLI', '0.30.1'] };

export function addMachines(board, { more = false, now = Date.now() } = {}) {
  const { machines: list, agents, at, known, who } = board, tool = (r, limit) => Object.assign(r, { name: TOOLS[r.provider][0], version: TOOLS[r.provider][1], limit, shared: true });
  const [studio, cloud, imac] = list, on = (r) => agents.filter((a) => a.machine?.id === r.id && a.state !== 'archived');
  if (more) {
    for (let i = 0; i < 6; i++) list.push({ id: known('m' + (10 + i)), name: ['评审机', '夏天的笔记本', '打包机 2 号', 'build-7', '会议室 mini', '旧工作站'][i], online: i < 3, system: i % 2 ? 'Ubuntu 24.04' : 'macOS 26', version: i % 2 ? '2.5.0' : '2.6.1', count: 0, busy: 0, seen: at(i < 3 ? 0 : 3 * i, 10), mine: i === 1,
      runtimes: ['claude', 'codex', 'gemini'].slice(0, 1 + (i % 3)).map((provider) => ({ id: known(`r${i} ${provider}`), name: provider, provider, online: i < 3 })) });
  }
  for (const m of list) for (const r of m.runtimes) tool(r, null);
  studio.runtimes[0].limit = 3;
  cloud.runtimes[0].limit = 4;
  Object.assign(studio.runtimes[1], { shared: false });
  for (const m of list) {
    Object.assign(m, { owner: who(m === cloud ? '阿杏' : m.mine ? '林橙' : '夏天'), created: at(89) });
    if (m.version !== '2.6.1') m.newer = '2.6.1';
    m.count = m.runtimes.length;
  }
  // The tools that a machine has several of are used by other agents than those of the first.
  for (const [name, r] of [['翻译员', studio.runtimes[1]]]) agents.find((a) => a.name === name).machine = { id: r.id, name: studio.name, online: true };
  const details = (r) => { const all = on(r), busy = all.filter((a) => a.state === 'busy').length; return { ...r, busy: r.online ? busy : 0, agents: all.map(({ id, name }) => ({ kind: 'agent', id, name })) }; };
  const whole = (m) => ({ ...board.openOf('machines', m), busy: m.runtimes.reduce((n, r) => n + details(r).busy, 0), runtimes: m.runtimes.map(details) });
  const row = ({ created, ...m }) => ({ ...m, runtimes: m.runtimes.map(({ id, name, provider, online }) => ({ id, name, provider, online })) });
  const runtime = (p) => list.flatMap((m) => m.runtimes).find((r) => r.id === p.sub), record = (m) => ({ read: 'open', record: whole(m) });
  const date = (days) => { const d = new Date(now - days * 864e5); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
  const sums = (days) => ['input', 'output', 'cache', 'unpriced'].reduce((out, k) => ({ ...out, [k]: days.reduce((n, d) => n + d[k], 0) }), {});
  // What a runtime used: much on the first one, a little on others, without a price on the last kind.
  const usage = (r, span) => {
    const part = { claude: 1, codex: 0.2, gemini: 0 }[r.provider], days = [];
    for (let i = span - 1; i >= 0; i--) {
      const n = Math.round(WEEK[(WEEK.length - 1 - (i % 7) + 7) % 7] * (1 - i * 0.02) * part) * 1e4;
      if (n) days.push({ date: date(i), input: n * 0.08, output: n * 0.02, cache: n * 0.9, cost: r.provider === 'codex' ? null : Math.round(n * 1.16e-2) / 1e4, unpriced: r.provider === 'codex' ? n : i === 2 ? n / 10 : 0 });
    }
    const priced = days.filter((d) => d.cost !== null);
    return { id: r.id, days, total: { ...sums(days), cost: priced.length ? Math.round(priced.reduce((n, d) => n + d.cost, 0) * 100) / 100 : null } };
  };
  board.add('machines', {
    info: structuredClone(MACHINES), rows: list,
    parts: { usage: (m, p) => ({ record: usage(runtime(p), p.days || 30) }), activity: (m, p) => board.rows(runtime(p).provider === 'claude' ? HOURS.map((count, hour) => ({ hour, count })).filter((h) => h.count) : []) },
    acts: {
      rename: (p, m) => { if (p.values.whole || m.runtimes.length === 1) m.name = p.values.name || 'studio'; else runtime(p).name = p.values.name || TOOLS[runtime(p).provider][0]; return record(m); },
      limit: (p, m) => { runtime(p).limit = p.values.limit || null; return record(m); }, update: () => ({}),
      delete: (p, m) => {
        m.runtimes = m.runtimes.filter((r) => r.id !== p.sub);
        m.count = m.runtimes.length;
        if (m.count) return record(m);
        list.splice(list.indexOf(m), 1);
        return {};
      },
    } });
  Object.assign(board.on, { 'areaRead machines/list': (p, answer) => { const out = answer(); return out.rows ? { ...out, rows: out.rows.map((m) => row({ ...m, busy: whole(list.find((x) => x.id === m.id)).busy })) } : out; },
    'areaRead machines/open': (p, answer) => { const out = answer(); return out.record ? { ...out, record: whole(list.find((m) => m.id === p.id)) } : out; } });
  // Tests name a machine by its name alone.
  for (const [name, n] of Object.entries(board.ids)) if (/^m\d+$/.test(name) && list.some((m) => m.id === n)) delete board.ids[name];
  for (const m of list) board.ids[m.name] = m.id;
  return Object.assign(board, { runtimeOf: (name, tool) => list.find((m) => m.name === name).runtimes.find((r) => r.name === tool), usage, imac });
}
