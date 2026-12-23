// A made-up workspace on the made-up board (board.js): members, labels, custom properties, repositories, tools and what
// is said about the workspace itself, answered and refused like the real worker does it (plugin/node/multica/areas/).
// Tests drive the page with it and the pictures are taken on it. Every name, address and ID is invented.
//
//   const board = addWorkspace(areaBoard());
//   board.space                          the records themselves: {people, labels, properties, repos, tools, about}
import { act, field } from './board.js';

const NOTE = field('note', 'line', { clear: true });
const LABEL = [field('name', 'line', { max: 60 }), field('color', 'color'), NOTE];
const PROPERTY = [field('name', 'line', { max: 60 }), NOTE, field('icon', 'line', { clear: true, max: 40 }), field('options', 'lines')];
const KINDS = ['text', 'number', 'select', 'multi_select', 'date', 'checkbox', 'url', 'actor', 'multi_actor', 'multi_text', 'multi_url'];

/** What a program offers for the parts of the workspace, as areaInfo answers it. */
export const SPACE_INFO = {
  people: { reads: ['list'], more: [], acts: { invite: act([field('mail', 'line', { required: true, max: 254 }), field('role', 'choice', { values: ['member', 'admin'] })]) } },
  labels: { reads: ['list', 'open'], more: [], acts: { create: act(LABEL, { needs: ['name', 'color'] }), update: act(LABEL), delete: act([], { danger: true }) } },
  properties: { reads: ['list', 'open'], more: [], acts: { create: act([...PROPERTY, field('kind', 'choice', { values: KINDS })], { needs: ['name', 'kind'] }), update: act(PROPERTY), archive: act(), restore: act() } },
  repos: { reads: ['list'], more: [], acts: {
    add: act([field('url', 'line', { required: true }), NOTE], { extra: [{ flag: '--sparse-paths', type: 'strings', desc: 'Directories to check out' }, { flag: '--clear-sparse-paths', type: 'bool', desc: 'Check out everything again' }] }),
    remove: act([], { danger: true }) } },
  tools: { reads: ['list'], more: [], acts: { remove: act([], { danger: true }) } },
  workspace: { reads: ['open'], more: [], acts: { update: act([field('name', 'line', { max: 120 }), field('note', 'text', { clear: true }), field('context', 'text', { clear: true }), field('prefix', 'line', { max: 20 })]) } },
};

export function addWorkspace(board) {
  const { known, at, rows } = board, person = (name, role, n, me = false) => ({ id: known(name), name, mail: `user${n}@example.test`, role, me, joined: at(200 - n * 9) });
  const people = [person('林橙', 'owner', 1, true), person('阿杏', 'admin', 2), person('夏天', 'admin', 3), ...['苏木', '周舟', '陈默', '许愿', '何田', '沈星', '江南', '白露'].map((name, i) => person(name, 'member', 4 + i)), person('顾问小南', 'guest', 12)];
  const label = (name, color, count, note = '') => ({ id: known('label ' + name), name, color, note, count });
  const labels = [label('体验', '#5b7fd6', 18, '看得见、点得着的改动'), label('Web', '#3f8f6b', 11), label('性能', '#d9822b', 7), label('回归', '#b0567a', 4, '以前修好过，又坏了'), label('文案', '#7a6a58', 2), label('数据', '#4e9bb0', 0)];
  const option = (name, color, used = 0) => ({ id: known('option ' + name), name, color, used });
  const property = (name, kind, count, more = {}) => ({ id: known('property ' + name), name, kind, note: '', icon: '', options: [], archived: false, count, ...more });
  const properties = [property('严重程度', 'select', 7, { note: '有多急', icon: 'flag', options: [option('高', '#ef4444', 3), option('中', '#f97316', 4), option('低', '#6b7280')] }),
    property('影响的端', 'multi_select', 5, { options: [['iOS', '#3b82f6'], ['Android', '#22c55e'], ['Web', '#6366f1'], ['小程序', '#14b8a6'], ['桌面', '#a855f7']].map(([name, color], i) => option(name, color, i < 4 ? 1 : 0)) }),
    property('计划上线', 'date', 3), property('设计稿', 'url', 0), property('旧编号', 'text', 12, { archived: true })];
  const repo = (url, note, id = url) => ({ id, url, note });
  const repos = [repo('https://git.example.test/lab/web', '网页端'), repo('git@git.example.test:lab/app.git', '手机端')];
  const tools = [['设计稿', 'http'], ['浏览器', 'stdio']].map(([name, transport]) => ({ id: known('tool ' + name), name, transport }));
  const about = { id: known('workspace'), name: '小岛工作室', slug: 'island', prefix: 'LAB', note: '做应用，也做网页。', created: at(300),
    context: '我们做一个帮人记事的应用，有手机端和网页端。\n\n- 用中文写评论和提交说明\n- 改界面前先看设计稿\n- 不直接改 `main`，按任务号开分支' };

  const refuse = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
  // A record of a list as a read or a change shows it: how often an option is used is not told.
  const shown = (x) => ({ ...structuredClone(x), ...(x.options && { options: x.options.map(({ used, ...y }) => ({ ...y })) }) });
  const record = (x) => ({ id: x.id, read: 'open', record: shown(x) }), list = (all) => ({ read: 'list', ...rows(all) });
  const plain = (p, x) => { for (const [k, v] of Object.entries(p.values || {})) if (k !== 'options' && !k.startsWith('--')) x[k] = v; };
  // Options come as lines, all of them each time. One is known again by its name, and one that is used stays.
  function choose(x, lines) {
    if (!lines) return null;
    const now = lines.map((text) => { const m = /^(.+):(#[0-9a-f]{6})$/i.exec(text), name = m ? m[1] : text, old = x.options.find((y) => y.name.toLowerCase() === name.toLowerCase()); return { ...(old || option(name)), name, color: m ? m[2] : '#6b7280' }; });
    const lost = x.options.filter((y) => y.used && !now.some((z) => z.id === y.id));
    if (lost.length) return refuse('REFUSED', `cannot remove options still in use: ${lost.map((y) => `"${y.name}" (${y.used} issues)`).join(', ')}; clear or change those values first`);
    x.options = now;
    return null;
  }
  const taken = (all, p, x) => all.some((y) => y !== x && y.name.toLowerCase() === p.values?.name?.toLowerCase());
  const made = (all, p, x) => { Object.assign(x, p.values && { id: known(`${p.area} ${p.values.name} new`) }); plain(p, x); all.push(x); return record(x); };

  // What the worker checks before it runs anything: an ID only where the command takes one, and the fields a command needs.
  const ONE = { labels: ['update', 'delete'], properties: ['update', 'archive', 'restore'], repos: ['remove'], tools: ['remove'] };
  const right = (acts, area) => Object.fromEntries(Object.entries(acts).map(([name, run]) => [name, (p, x) => {
    const { fields } = SPACE_INFO[area].acts[name], values = p.values || {};
    const wrong = !!p.id !== !!ONE[area]?.includes(name) || p.sub !== undefined || (name === 'update' && !Object.keys(values).length) || fields.some((f) => f.required && !(f.name in values)) ||
      Object.entries(values).some(([key, v]) => { const f = fields.find((y) => y.name === key); return key.startsWith('--') ? false : !f || ((v === '' || v === null) && !f.clear) || (f.kind === 'lines' && !v.length); });
    return wrong ? refuse('INVALID_PARAMS') : run(p, x);
  }]));

  const parts = { people, labels, properties, repos, tools, workspace: [about] };
  const acts = {
    people: { invite: () => ({}) },
    labels: { create: (p) => (taken(labels, p) ? refuse('REFUSED', 'a label with that name already exists') : made(labels, p, label('', '', 0))),
      update: (p, x) => (taken(labels, p, x) ? refuse('REFUSED', 'a label with that name already exists') : (plain(p, x), record(x))), delete: (p, x) => { labels.splice(labels.indexOf(x), 1); return {}; } },
    properties: { create: (p) => { const x = property('', '', 0); return choose(x, p.values.options) || made(properties, p, x); }, update: (p, x) => choose(x, p.values.options) || (plain(p, x), record(x)),
      archive: (p, x) => { x.archived = true; return record(x); }, restore: (p, x) => { x.archived = false; return record(x); } },
    repos: { add: (p) => { const old = repos.find((x) => x.url === p.values.url); if (old) plain(p, old); else repos.push(repo(p.values.url, p.values.note || '')); return list(repos); },
      remove: (p, x) => { repos.splice(repos.indexOf(x), 1); return list(repos); } },
    tools: { remove: (p, x) => { tools.splice(tools.indexOf(x), 1); return {}; } },
    workspace: { update: (p) => { plain(p, about); const { read, record: now } = record(about); return { read, record: now }; } },
  };
  for (const [area, all] of Object.entries(parts)) board.add(area, { info: SPACE_INFO[area], rows: all, acts: right(acts[area], area) });
  // Archived ones come last, and nobody is told how often an option is used.
  board.on['areaRead properties/list'] = () => ({ ...rows([...properties].sort((a, b) => a.archived - b.archived).map(shown)), at: Date.now() });
  // The pickers of the issue page have a directory of their own, with what is there when it is read.
  board.on.directory = (p, answer) => ({ ...answer(), labels: structuredClone(labels).map(({ id, name, color }) => ({ id, name, color })),
    properties: properties.filter((x) => !x.archived).map(shown).map(({ id, name, kind, note, icon, options }) => ({ id, name, type: kind, description: note, icon, options })) });
  board.space = { people, labels, properties, repos, tools, about };
  return board;
}
