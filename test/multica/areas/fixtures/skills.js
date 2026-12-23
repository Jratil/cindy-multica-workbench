// The skills of the made-up board (board.js) with their texts, files and agents, and public ones to be found. Tests of
// their page and the pictures of it add them: addSkills(areaBoard()). With `many` the board has that number of them,
// most copied from machines and used by nobody, as boards of a team have. Every name, text and address is invented.
import { act, field } from './board.js';

const PATH = field('path', 'line', { required: true }), REVISION = field('revision', 'number', { min: 1 });
const ABOUT = [field('name', 'line', { max: 120 }), field('note', 'text', { clear: true, max: 4000 }), field('content', 'text', { max: 64000 }),
  field('access', 'choice', { values: ['workspace', 'members'] }), field('viewers', 'people', { of: ['member'], clear: true })];
/** What the official program offers for skills, as areaInfo answers it. */
export const SKILLS = {
  reads: ['list', 'open', 'file', 'find'], more: [{ path: 'skill label add', summary: 'Put a label on a skill' }], acts: {
    create: act(ABOUT, { needs: ['name'] }), update: act([...ABOUT, REVISION]), delete: act([], { danger: true }),
    import: act([field('url', 'url', { required: true }), field('conflict', 'choice', { values: ['fail', 'rename', 'overwrite', 'skip'] })]), refresh: act(),
    fileAdd: act([PATH, field('text', 'text', { required: true, max: 64000 }), REVISION]), fileSave: act([PATH, field('content', 'text', { required: true, max: 64000 }), REVISION]),
    fileDelete: act([REVISION], { danger: true }), agentAdd: act(), agentRemove: act() } };

const RULES = '---\nname: 前端规范\ndescription: 组件、样式和命名的约定\n---\n\n# 什么时候用\n\n改页面、组件或样式之前先读。\n\n# 约定\n\n- 颜色、间距只用变量，不写死\n- 一个组件一个文件，样式放在旁边\n- 暗色、窄窗、键盘三样都要看';
// Name, what it is for, where it came from, the agents that have it, its files.
const LIST = [
  ['前端规范', '组件、样式和命名的约定', ['github', 'team/skills'], ['小岛助手', '评审员', '文档管家'], { 'tokens.md': '# 颜色\n\n| 名字 | 用在 |\n|---|---|\n| `paper` | 底色 |\n| `ink` | 正文 |', 'examples/list.md': '# 列表\n\n一行一个，先图标后名字。' }],
  ['截图对比', '改界面后和上一版比像素', ['url', 'skills.sh/lab/skills/shots'], ['小岛助手', '评审员'], { 'scripts/compare.py': 'import sys\n\nleft, right = sys.argv[1:3]\nprint(f"{left} <> {right}")\n' }],
  ['提交说明', '一句话说清为什么改', ['made', ''], ['小岛助手', '文档管家'], {}], ['用例补全', '给没测到的分支补上用例', ['gitlab', 'lab/web/skills'], ['小岛助手'], {}],
  ['无障碍检查', '键盘、读屏和对比度各看一遍', ['store', 'island-store 1.2.0'], ['小岛助手'], {}], ['接口文档', '从代码生成接口说明', ['github', 'team/skills'], [], {}],
  ['数据脱敏', '导出前去掉个人信息', ['local', 'claude'], [], {}], ['发布清单', '发布前要看的几件事', ['made', ''], [], {}], ['日志排查', '从一条报错找到那一行', ['local', 'codex'], [], {}],
  ['翻译润色', '让译文读起来像原来就这么写', ['local', 'claude'], [], {}],
];
const MORE = ['周报', '表格整理', '会议纪要', '图标命名', '依赖升级', '压测脚本', '灰度检查', '数据核对', '邮件草稿', '代码走查', '幻灯片', '封面图', '埋点清单', '故障复盘'];
const FOUND = [
  { name: 'visual-diff', note: '改动前后各截一张图，标出不一样的地方，再说清是不是有意的。', source: 'skills_sh', url: 'https://skills.sh/lab/visual-diff', count: 12400, stars: 860 },
  { name: 'pixel-check', note: '按设计稿量尺寸和颜色。', source: 'clawhub', url: 'https://clawhub.example.test/lab/pixel-check', count: 320, stars: null },
  { name: '截图对比', note: '改界面后和上一版比像素', source: 'github', url: 'https://github.com/lab/skills/tree/main/截图对比', count: null, stars: 41 },
];

export function addSkills(board, { many = 24, now = Date.now() } = {}) {
  const { agents, at, known, skills: list, who } = board, no = (error) => ({ ok: false, error });
  const having = (x) => agents.filter((a) => a.state !== 'archived' && a.skills.some((s) => s.id === x.id));
  const skill = (name, note, [kind, text], files, i) => ({ id: known('skill ' + name), name, note, from: { kind, text }, get users() { return having(this).length; }, updated: at(5 + i, 11), content: `# ${name}\n\n${note}。`,
    files: Object.entries(files).map(([path, content]) => ({ id: known(`file ${name} ${path}`), path, content, get size() { return new TextEncoder().encode(this.content).length; } })),
    get people() { return having(this).map(({ id: n, name: said }) => ({ kind: 'agent', id: n, name: said })); }, access: 'workspace', viewers: [], revision: 3, creator: who('苏木'), created: at(75 + i) });
  list.length = 0;
  LIST.forEach(([name, note, from, users, files], i) => {
    const x = skill(name, note, from, files, i);
    list.push(x);
    for (const agent of agents) agent.skills = [...agent.skills.filter((s) => s.id !== x.id), ...(users.includes(agent.name) ? [{ id: x.id, name, on: true }] : [])];
  });
  Object.assign(list[0], { content: RULES, more: [{ name: 'license', value: 'MIT' }] });
  for (let i = LIST.length; i < many; i++) {
    const n = i - LIST.length, name = MORE[n] || ['report-builder', 'browser-notes', 'table-tools', 'meeting-digest'][n % 4] + '-' + n;
    list.push(skill(name, n % 5 === 4 ? '' : '要做这件事的时候先看它：什么时候用，分哪几步，做完怎么检查，哪些情况要停下来问人', ['local', n % 3 ? 'claude' : 'codex'], {}, i));
  }
  const files = (x) => x.files.map(({ id: n, path, size }) => ({ id: n, path, size }));
  // The record with its files by name and size only, after a change from the revision the board has.
  const record = (x) => ({ read: 'open', record: { ...board.openOf('skills', x), files: files(x) } });
  const write = (p, x, make) => {
    if (p.values?.revision && p.values.revision !== x.revision) return no('CHANGED');
    make();
    Object.assign(x, { revision: x.revision + 1, updated: new Date(now).toISOString() });
    return record(x);
  };
  const made = (name, more) => {
    const x = Object.assign(skill(name, '', ['made', ''], {}, 0), { created: new Date(now).toISOString(), updated: new Date(now).toISOString(), creator: who('林橙'), ...more });
    list.push(x);
    return { id: x.id, ...record(x) };
  };
  const plain = ({ revision, viewers, ...values }) => ({ ...values, ...(viewers && { viewers: viewers.map(({ kind, id: n }) => ({ kind, id: n, name: board.members.find((m) => m.id === n).name })) }) });
  board.add('skills', {
    info: structuredClone(SKILLS), rows: list, inner: ['content', 'files', 'people', 'access', 'viewers', 'revision', 'creator', 'created', 'more'],
    parts: {
      file: (x, p) => { const { size, ...file } = x.files.find((f) => f.id === p.sub); return { record: file }; },
      find: (x, p) => board.rows(FOUND.filter((f) => (f.name + f.note).toLowerCase().includes(p.query.toLowerCase()))),
    },
    acts: {
      create: (p) => made(p.values.name, plain(p.values)), update: (p, x) => write(p, x, () => Object.assign(x, plain(p.values))),
      delete: (p, x) => { list.splice(list.indexOf(x), 1); for (const a of agents) a.skills = a.skills.filter((s) => s.id !== x.id); return {}; },
      import({ values: { url, conflict = 'fail' } }) {
        const found = FOUND.find((f) => f.url === url) || { name: decodeURIComponent(url.split('/').at(-1)), note: '从网址导入的' }, twin = list.find((x) => x.name === found.name);
        if (twin && conflict === 'fail') return no('TAKEN');
        const from = { kind: url.includes('github.com') ? 'github' : 'url', text: url.replace(/^https:\/\/(?:github\.com\/)?/, '').split('/tree/')[0] }, text = { note: found.note, content: `# ${found.name}\n\n${found.note}`, from };
        return twin && conflict === 'overwrite' ? { id: twin.id, ...write({}, twin, () => Object.assign(twin, text)) } : made(found.name + (twin ? ' 2' : ''), text);
      },
      refresh: (p, x) => write(p, x, () => { x.content += '\n\n来源上新加的一句。'; for (const f of x.files) f.content += '\n\n来源上的新内容。'; }),
      // One command writes the file of a path, whether it is there or not.
      fileAdd: (p, x) => write(p, x, () => { x.files = [...x.files.filter((f) => f.path !== p.values.path), ...skill('', '', ['', ''], { [p.values.path]: p.values.text }, 0).files]; }),
      fileSave: (p, x) => write(p, x, () => { x.files.find((f) => f.id === p.sub).content = p.values.content; }), fileDelete: (p, x) => write(p, x, () => { x.files = x.files.filter((f) => f.id !== p.sub); }),
      agentAdd: (p, x) => { agents.find((a) => a.id === p.sub).skills.push({ id: x.id, name: x.name, on: true }); return record(x); },
      agentRemove: (p, x) => { const a = agents.find((y) => y.id === p.sub); a.skills = a.skills.filter((s) => s.id !== x.id); return record(x); },
    } });
  // An open skill names its files without their texts.
  board.on['areaRead skills/open'] = (p, answer) => { const out = answer(), x = list.find((y) => y.id === p.id); return out.record ? { ...out, record: { ...out.record, files: files(x) } } : out; };
  // Tests name a skill by its name alone.
  for (const x of list) {
    delete board.ids['skill ' + x.name];
    board.ids[x.name] = x.id;
  }
  return Object.assign(board, { found: FOUND });
}
