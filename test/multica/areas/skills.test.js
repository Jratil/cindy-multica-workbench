// The page of the skills (src/multica/areas/views/skills.js) in the real panel on a made-up board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { addSkills } from './fixtures/skills.js';
import { mount, settle, text } from './fixtures/window.js';

const skills = (options) => addSkills(areaBoard(), options);
const open = async ({ board = skills(), at = '', ...options } = {}) => {
  const ui = await mount({ board, page: 'skills', ...options });
  if (at) await ui.row(at);
  return ui;
};
const tabs = (ui) => ui.all('.ar-files button').map((el) => text(el) + (el.getAttribute('aria-pressed') === 'true' ? ' *' : ''));
const shown = (ui) => text(ui.find('[data-at="content"] .mc-markdown') || ui.find('[data-at="content"] .ar-none'));
const file = (ui, name) => ui.press(name, '.ar-files');
const deed = async (ui, words) => { await ui.press('更多', '.ar-hl'); await ui.pick(words); };
const edit = (ui) => ui.press('编辑', '[data-at="content"]');
const [STYLE, SHOTS, DOCS] = ['前端规范', '截图对比', '接口文档'];

// ── The list ──

test('those that agents use come first, the one most of them have on top; the others stand below in the order of the board', async () => {
  const board = skills();
  board.skills.reverse();
  const ui = await open({ board });
  assert.deepEqual([ui.names().slice(0, 5), ui.names().slice(-2), ui.text('.mc-group-h').slice(0, 2)], [[STYLE, '提交说明', SHOTS, '无障碍检查', '用例补全'], ['数据脱敏', DOCS], ['在用 5', '没人用 19']]);
  assert.deepEqual(ui.text('.mc-seg-bar button'), ['已装 24', '找新的']);
  assert.deepEqual(board.took(), ['skills/list', 'skills/open ' + STYLE, 'info skills'], 'one read of the list, one of the record, nothing for a row');
  // Where the agents are not known, nobody can tell which ones matter.
  for (const x of board.skills) Object.defineProperty(x, 'users', { value: null, enumerable: true });
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.deepEqual([ui.text('.ar-list .mc-group-h'), ui.names().slice(0, 2), ui.chips()], [['全部 24'], ['故障复盘', '埋点清单'], ['来自 GitHub']]);
});

test('the filters are where they came from and whether anybody uses them, and the search looks at what they are for', async () => {
  const ui = await open(), choose = async (key) => { await ui.tap(`[data-mc="ar-filter"][data-key="${key}"]`); return ui.menu(); };
  assert.deepEqual(await choose('from'), ['全部 ✓', 'GitHub', 'skills.sh', '在这里写的', 'GitLab', 'island-store', '从机器复制']);
  await ui.pick('GitHub');
  assert.deepEqual(ui.names(), [STYLE, DOCS]);
  assert.deepEqual(await choose('used'), ['全部 ✓', '在用', '没人用']);
  await ui.pick('在用');
  assert.deepEqual(ui.names(), [STYLE]);
  for (const el of ['from', 'used']) await ui.tap(`[data-mc="ar-unfilter"][data-key="${el}"]`);
  await ui.type('ar-query', '个人信息');
  assert.deepEqual(ui.names(), ['数据脱敏']);
});

// ── One of them ──

test('a skill shows its text without the lines that repeat its name, what it is for, who has it and where it came from', async () => {
  const board = skills(), ui = await open({ board });
  assert.deepEqual([ui.chips(), ui.sections(), tabs(ui)], [['来自 GitHub', '3 个智能体在用'], ['简介 编辑', 'SKILL.md SKILL.md tokens.md examples/list.md 编辑'], ['SKILL.md *', 'tokens.md', 'examples/list.md']]);
  assert.equal(shown(ui).startsWith('什么时候用 改页面、组件或样式之前先读。'), true, shown(ui));
  assert.deepEqual(ui.facts(), { 给谁用: '小岛助手 文档管家 评审员 改', 文件: '3 个', 更新: '5 天前', 来源: 'team/skills', 谁能看: '工作区所有人', 创建: '苏木 · ' + ui.facts().创建.split(' · ')[1] });
  assert.deepEqual(ui.text('.mc-propsum'), ['小岛助手、文档管家、评审员 · 3 个文件 · team/skills']);
  await ui.press('评审员', '[data-at="people"]');
  assert.deepEqual([ui.areas.key, ui.text('.ar-hl h3')], ['agents', ['评审员']]);
});

test('in English as well, with one agent as one', async () => {
  const ui = await open({ lang: 'en', at: '用例补全' });
  assert.deepEqual([ui.chips(), ui.text('.mc-group-h').slice(0, 2), Object.keys(ui.facts()), ui.text('.mc-propsum')], [['From GitLab', 'Used by 1 agent'], ['In use 5', 'Not used 19'], ['Used by', 'Files', 'Updated', 'Source', 'Seen by', 'Created'], ['小岛助手 · 1 file · lab/web/skills']]);
});

test('a file is read when its tab is chosen and only then, Markdown as it reads and any other text as it is written', async () => {
  const board = skills();
  board.skills[1].files[0].content = 'import sys\n\nleft, right = sys.argv[1:3]\nprint("<b>" + left + "</b> & " + right)\n';
  const ui = await open({ board });
  board.took();
  await file(ui, 'tokens.md');
  assert.deepEqual([board.took(), tabs(ui)[1], ui.all('[data-at="content"] th').map(text)], [['skills/file ' + STYLE], 'tokens.md *', ['名字', '用在']]);
  await file(ui, 'SKILL.md');
  await file(ui, 'tokens.md');
  assert.deepEqual(board.took(), [], 'it is there still');
  await ui.row(SHOTS);
  assert.deepEqual(tabs(ui), ['SKILL.md *', 'scripts/compare.py'], 'another skill begins with its text');
  await file(ui, 'scripts/compare.py');
  assert.deepEqual(ui.find('[data-at="content"] pre').textContent.split('\n').slice(0, 4), ['import sys', '', 'left, right = sys.argv[1:3]', 'print("<b>" + left + "</b> & " + right)'], 'with the signs it has');
});

test('while a text is read the page says so, and a file that cannot be read is read again when asked', async () => {
  const board = skills(), broken = { ok: false, error: 'TIMEOUT' };
  board.on['areaRead skills/file'] = broken;
  const ui = await open({ board });
  await file(ui, 'tokens.md');
  assert.deepEqual([ui.text('[data-at="content"] .ar-note span'), tabs(ui).length], [['等待超时，请稍后再试。'], 3]);
  delete board.on['areaRead skills/file'];
  await ui.press('重试', '[data-at="content"]');
  assert.equal(ui.all('[data-at="content"] th').length, 2);
  board.on['areaRead skills/open'] = () => new Promise(() => {});
  await ui.row(SHOTS);
  assert.deepEqual([ui.all('[data-at="content"] .ar-wait').length, ui.all('[data-at="content"] .mc-link').length], [1, 0]);
  await ui.press('更多', '.ar-hl');
  assert.deepEqual(ui.menu(), ['编辑资料', '删除技能', 'skill label add'], 'no new file while nobody knows which ones there are');
});

test('of many files the rest stands in a menu, and the one chosen there is a tab', async () => {
  const board = skills(), [x] = board.skills;
  for (let i = 0; i < 9; i++) x.files.push({ id: board.known('extra ' + i), path: `more/${i}.txt`, content: '第 ' + i + ' 个' });
  const ui = await open({ board });
  assert.deepEqual(tabs(ui), ['SKILL.md *', 'tokens.md', 'examples/list.md', 'more/0.txt', 'more/1.txt', '另外 7 个']);
  await file(ui, '另外 7 个');
  assert.deepEqual([ui.menu().length, ui.menu()[3]], [7, 'more/5.txt']);
  await ui.pick('more/5.txt');
  assert.deepEqual([tabs(ui).slice(5), shown(ui)], [['more/5.txt *', '另外 6 个'], '第 5 个']);
});

test('a text that came cut says so, one that did not come is not taken for an empty one, and neither is changed here', async () => {
  const board = skills(), [x, y] = board.skills;
  Object.assign(x, { cut: true, hidden: ['content'] });
  Object.assign(y, { content: '', cut: true, hidden: ['content'] });
  const ui = await open({ board }), said = () => ui.text('[data-at="content"] .ar-none');
  assert.deepEqual([said(), shown(ui).startsWith('什么时候用'), ui.text('[data-at="content"] .mc-link')], [['内容很长，后面的没有显示。'], true, ['网页端编辑']]);
  await ui.press('网页端编辑', '[data-at="content"]');
  assert.equal(ui.all('[data-form]').length, 0);
  await ui.row(SHOTS);
  assert.deepEqual(said(), ['这个 CLI 不给出内容，请在网页端看。']);
  // The files of such a skill are whole, so they can be.
  await file(ui, 'scripts/compare.py');
  await edit(ui);
  assert.equal(ui.find('[data-field="ar-f-content"]').value.startsWith('import sys'), true);
});

// ── Changing it ──

test('a text goes back with the revision it was made from, a file with its name, and what was saved is there at once', async () => {
  const board = skills(), ui = await open({ board }), [x] = board.skills;
  await edit(ui);
  assert.equal(ui.find('[data-field="ar-f-content"]').value.startsWith('---\nname: 前端规范'), true, 'whole, as the board has it');
  await ui.type('ar-f-content', '# 新的\n\n重新写过。');
  await ui.press('保存', '[data-at="content"]');
  assert.deepEqual([ui.last(), shown(ui)], [['update', { revision: 3, content: '# 新的\n\n重新写过。' }], '新的 重新写过。']);
  await file(ui, 'tokens.md');
  await edit(ui);
  let answer;
  board.on['areaRead skills/file'] = (p, real) => new Promise((resolve) => { answer = () => resolve(real()); });
  await ui.type('ar-f-content', '# 颜色\n\n只有一种。');
  await ui.press('保存', '[data-at="content"]');
  assert.deepEqual([ui.last(), shown(ui)], [['fileSave', x.files[0].id, { revision: 4, path: 'tokens.md', content: '# 颜色\n\n只有一种。' }], '颜色 只有一种。'], 'before it was read again');
  answer();
  await settle();
  assert.deepEqual([shown(ui), ui.message()], ['颜色 只有一种。', '已保存。']);
  await ui.press('编辑', '[data-at="note"]');
  await ui.type('ar-f-note', '约定都在这里');
  await ui.press('保存', '[data-at="note"]');
  assert.deepEqual(ui.last(), ['update', { revision: 5, note: '约定都在这里' }]);
});

test('what somebody else wrote meanwhile is not lost: nothing is saved, both texts are kept, and the second try goes by the new one', async () => {
  const board = skills(), ui = await open({ board }), [x] = board.skills;
  await edit(ui);
  await ui.type('ar-f-content', '我的话。');
  Object.assign(x, { content: '别人的话。', revision: 7 });
  await ui.press('保存', '[data-at="content"]');
  assert.deepEqual([ui.last(), x.content, ui.find('[data-field="ar-f-content"]').value, ui.all('[data-at="content"] .mc-warn').length], [['update', { revision: 3, content: '我的话。' }], '别人的话。', '我的话。', 1]);
  await ui.press('保存', '[data-at="content"]');
  assert.deepEqual([ui.last(), x.content], [['update', { revision: 7, content: '我的话。' }], '我的话。']);
});

test('an older program changes a skill without a revision, and offers what it has', async () => {
  const board = skills(), { info } = board.areas.skills;
  info.acts.update.fields = info.acts.update.fields.filter((f) => !['revision', 'access', 'viewers'].includes(f.name));
  for (const name of ['refresh', 'fileAdd', 'fileDelete']) delete info.acts[name];
  Object.assign(board.skills[0], { revision: null, access: undefined });
  const ui = await open({ board });
  assert.equal(ui.text('.ar-hl button').includes('更新到最新'), false);
  await ui.press('更多', '.ar-hl');
  assert.deepEqual(ui.menu(), ['编辑资料', '删除技能', 'skill label add']);
  await ui.pick('编辑资料');
  await ui.type('ar-f-name', '界面规范');
  await ui.press('保存', '.mc-create');
  assert.deepEqual([ui.last(), ui.names().includes('界面规范')], [['update', { name: '界面规范' }], true]);
});

test('a new file never takes the place of one that is there, and is on show once it was added', async () => {
  const board = skills(), ui = await open({ board }), save = () => ui.press('添加', '.mc-create'), sent = () => ui.sent().length;
  await deed(ui, '加一个文件');
  await ui.type('ar-f-text', '# 命名');
  for (const taken of ['tokens.md', 'SKILL.md', 'Examples/List.md']) {
    await ui.type('ar-f-path', taken);
    await save();
    assert.deepEqual([sent(), ui.text('.mc-create .mc-field-error')], [0, ['已经有这个文件。']], taken);
  }
  await ui.type('ar-f-path', 'names.md');
  await save();
  assert.deepEqual([ui.last(), tabs(ui).at(-1), shown(ui), ui.all('.mc-create').length], [['fileAdd', { revision: 3, path: 'names.md', text: '# 命名' }], 'names.md *', '命名', 0]);
});

test('a file is deleted after a question, and the text of the skill is there again', async () => {
  const board = skills(), ui = await open({ board }), { id } = board.skills[0].files[0];
  await ui.press('更多', '.ar-hl');
  assert.equal(ui.menu().some((x) => x.startsWith('删除 ')), false, 'only the one on show');
  ui.panel.closePop(true);
  await file(ui, 'tokens.md');
  await deed(ui, '删除 tokens.md');
  assert.deepEqual([ui.text('.ar-head .mc-confirm span')[0], ui.sent()], ['删除 tokens.md？不能恢复。', []]);
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.last(), tabs(ui), ui.message()], [['fileDelete', id, { revision: 3 }], ['SKILL.md *', 'examples/list.md'], '已删除。']);
});

test('what has a source is fetched from it again after a question, with the file on show; what was written here or copied is not', async () => {
  const board = skills(), ui = await open({ board }), offers = () => ui.text('.ar-hl button').includes('更新到最新');
  await file(ui, 'tokens.md');
  await ui.press('更新到最新', '.ar-hl');
  assert.deepEqual([ui.text('.ar-head .mc-confirm span')[0], ui.sent()], ['名称、简介、内容和文件都换成来源现在的，在这里改过的会丢。', []]);
  await ui.press('更新', '.mc-confirm');
  assert.deepEqual([ui.last(), shown(ui).endsWith('来源上的新内容。'), ui.message()], [['refresh', {}], true, '已是来源现在的样子。']);
  const kinds = {};
  for (const name of [SHOTS, '提交说明', '用例补全', '无障碍检查', '数据脱敏']) { await ui.row(name); kinds[ui.chips()[0]] = offers(); }
  assert.deepEqual(kinds, { '来自 skills.sh': true, 在这里写的: false, '来自 GitLab': true, '来自 island-store': true, 从机器复制: false });
});

test('deleting a skill says how many agents lose it, and the next one is on show', async () => {
  const board = skills(), ui = await open({ board });
  await deed(ui, '删除技能');
  assert.equal(ui.text('.ar-head .mc-confirm span')[0], '3 个智能体在用，删除后就没有它了。不能恢复。');
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.last(), ui.text('.ar-hl h3'), ui.names().includes(STYLE)], [['delete', {}], [SHOTS], false]);
  await ui.row(DOCS);
  await deed(ui, '删除技能');
  assert.equal(ui.text('.ar-head .mc-confirm span')[0], '删除这个技能？不能恢复。');
});

test('who can see it is everybody or some, all of them each time', async () => {
  const board = skills(), ui = await open({ board }), { known } = board, choose = async (name) => {
    await ui.tap('.mc-create [data-mc="ar-pick"][data-key="viewers"]');
    await ui.pick(name);
    ui.panel.closePop(true);
    await settle();
    await ui.press('保存', '.mc-create');
    return ui.last();
  }, person = (name) => ({ kind: 'member', id: known(name) }), faces = () => ui.all('.ar-side [role="img"]').map((el) => el.getAttribute('title'));
  await ui.press('谁能看：工作区所有人', '.ar-side');
  assert.equal(ui.all('.mc-create [data-key="viewers"]').length, 0, 'nobody is named for everybody');
  await ui.press('指定的人', '.mc-create');
  assert.deepEqual([await choose('夏 夏天'), faces()], [['update', { revision: 3, access: 'members', viewers: [person('夏天')] }], ['夏天']]);
  // Opened again it has who was named, and whoever is added goes along with them.
  ui.all('.ar-fact').find((el) => text(el).startsWith('谁能看')).querySelector('button').click();
  await settle();
  assert.deepEqual([await choose('苏 苏木'), faces()], [['update', { revision: 4, viewers: [person('夏天'), person('苏木')], access: 'members' }], ['夏天', '苏木']]);
  board.skills[0].viewers = [];
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.equal(ui.facts().谁能看, '创建人和管理员');
});

// ── For whom ──

test('which agents have it is ticked in a list of those at work here, one command for each, and the group follows', async () => {
  const board = skills(), ui = await open({ board, at: DOCS }), { known } = board, id = known(DOCS), change = async (words) => { await ui.press(words, '[data-at="people"]'); };
  assert.equal(ui.facts().给谁用, '没有人 改');
  await change('改');
  assert.deepEqual(ui.menu(), ['小岛助手', '巡检员', '文档管家', '翻译员', '评审员', '打包机器人'], 'none that is archived');
  await ui.pick('翻译员');
  assert.deepEqual([board.asked.filter(([op]) => op === 'areaAct').at(-1)[1], ui.facts().给谁用, ui.message()], [{ connectionId: 'c1', area: 'skills', act: 'agentAdd', id, sub: known('翻译员'), values: {} }, '翻译员 改', '已添加。']);
  assert.deepEqual([ui.text('.ar-list .mc-group-h'), ui.chips()[1]], [['在用 6', '没人用 18'], '1 个智能体在用']);
  await change('改');
  assert.equal(ui.all('.mc-pop [aria-checked="true"]').map(text).join().includes('翻译员'), true);
  await ui.pick('翻译员');
  assert.deepEqual([ui.last(), ui.facts().给谁用, ui.message()], [['agentRemove', known('翻译员'), {}], '没有人 改', '已添加。 | 已移除。']);
});

test('of many agents the first are named, and all of them when asked', async () => {
  const board = skills(), [x] = board.skills, first = board.agents[0];
  for (const a of board.agents) a.skills = a.state === 'archived' ? [] : [{ id: x.id, name: x.name, on: true }];
  board.agents.push({ ...first, id: board.known('值班员'), name: '值班员' });
  const ui = await open({ board });
  assert.deepEqual([ui.chips()[1], ui.facts().给谁用], ['7 个智能体在用', '小岛助手 巡检员 文档管家 翻译员 评审员 全部 7 改']);
  await ui.press('全部 7', '[data-at="people"]');
  assert.equal(ui.facts().给谁用, '小岛助手 巡检员 文档管家 翻译员 评审员 打包机器人 值班员 改');
});

test('a program that cannot take a skill away offers to add it to those who have it not', async () => {
  const board = skills();
  delete board.areas.skills.info.acts.agentRemove;
  const ui = await open({ board });
  await ui.press('添加', '[data-at="people"]');
  assert.deepEqual(ui.menu(), ['巡检员', '翻译员', '打包机器人']);
});

// ── New ones ──

test('one is written here or brought in from an address, and is on show then', async () => {
  const board = skills(), ui = await open({ board }), add = async (words) => { await ui.tap('[data-mc="ar-new"]'); await ui.pick(words); };
  await add('自己写一个');
  assert.deepEqual([ui.text('.mc-create-head b'), ui.all('.mc-create .mc-field').map((el) => el.getAttribute('data-of'))], [['写一个技能'], ['name', 'note', 'content', 'access']]);
  assert.deepEqual(ui.text('.mc-create [aria-pressed="true"]'), ['工作区所有人'], 'what the program would do without a word');
  await ui.type('ar-f-name', '命名约定');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.last(), ui.text('.ar-hl h3'), ui.message()], [['create', { name: '命名约定', access: 'workspace' }], ['命名约定'], '已新建。']);
  await add('从网址导入');
  await ui.type('ar-f-url', 'https://github.com/lab/skills/tree/main/release-notes');
  await ui.press('导入', '.mc-propform');
  assert.deepEqual([ui.last(), ui.text('.ar-hl h3'), ui.chips()[0], ui.all('.mc-propform').length], [['import', { conflict: 'fail', url: 'https://github.com/lab/skills/tree/main/release-notes' }], ['release-notes'], '来自 GitHub', 0]);
});

test('when the name is there already nothing is brought in, and the same form takes another way', async () => {
  const board = skills(), ui = await open({ board }), address = 'https://github.com/lab/skills/tree/main/截图对比', send = async () => { await ui.press('导入', '.mc-propform'); };
  await ui.tap('[data-mc="ar-new"]');
  await ui.pick('从网址导入');
  await ui.type('ar-f-url', address);
  assert.deepEqual(ui.text('.mc-propform .mc-mini button'), ['不导入', '另存一份', '换成新的'], 'what a person can want then');
  await send();
  assert.deepEqual([ui.message(), ui.find('[data-field="ar-f-url"]').value, ui.text('.ar-hl h3')], ['操作未完成 已经有同名的，没有保存。', address, [STYLE]]);
  await ui.press('另存一份', '.mc-propform');
  await send();
  assert.deepEqual([ui.last()[1], ui.text('.ar-hl h3'), ui.names().includes(SHOTS)], [{ conflict: 'rename', url: address }, ['截图对比 2'], true]);
});

test('public ones are searched with Enter, told by what they are for, and brought in from where they stand', async () => {
  const board = skills(), ui = await open({ board }), find = async (words) => { await ui.type('ar-query', words); await ui.key('Enter'); };
  await ui.press('找新的');
  assert.deepEqual([board.asked.filter(([, p]) => p?.read === 'find').length, ui.text('.ar-main .mc-empty b')], [0, ['找公开的技能，按回车']]);
  board.took();
  await find('图');
  assert.deepEqual([board.took().filter((x) => x.includes('find')).length, ui.rows()], [1, ['visual-diff 安装量 1.2 万 · 改动前后各截一张图，标出不一样的地方，再说清是不是有意的。', '截图对比 改界面后和上一版比像素']]);
  assert.deepEqual([ui.chips(), ui.text('.ar-hl button').filter(Boolean), ui.sections(), ui.facts(), ui.text('.mc-propsum'), ui.text('.mc-seg-bar button')],
    [['来自 skills.sh', '安装量 1.2 万', '★ 860'], ['导入', '看网页'], ['简介'], { 地址: 'skills.sh/lab/visual-diff' }, ['skills.sh/lab/visual-diff'], ['已装 24', '找新的']]);
  assert.deepEqual(board.asked.filter(([, p]) => p?.read === 'open'), [], 'there is nothing more to read');
  await ui.press('导入', '.ar-hl');
  assert.equal(ui.find('[data-field="ar-f-url"]').value, 'https://skills.sh/lab/visual-diff');
  await ui.press('导入', '.mc-propform');
  assert.deepEqual([ui.last(), ui.areas.key, ui.text('.ar-hl h3'), ui.message()], [['import', { conflict: 'fail', url: 'https://skills.sh/lab/visual-diff' }], 'skills', ['visual-diff'], '已导入。']);
  assert.equal(board.asked.filter(([op]) => op === 'areaAct').at(-1)[1].id, undefined, 'an address is no ID');
  // Another one has its own address, and one without a number of installs says none.
  board.found[1].url = '';
  await ui.press('找新的');
  await find('i');
  await ui.row('pixel-check');
  assert.deepEqual([ui.chips(), ui.text('.ar-hl button').filter(Boolean)], [['来自 ClawHub', '安装量 320'], []], 'without an address there is nothing to fetch, and nobody gave it a star');
  await find('图');
  await ui.row(SHOTS);
  assert.deepEqual(ui.chips(), ['来自 GitHub', '★ 41']);
  await ui.press('导入', '.ar-hl');
  assert.equal(ui.find('[data-field="ar-f-url"]').value, 'https://github.com/lab/skills/tree/main/截图对比');
  await ui.press('换成新的', '.mc-propform');
  await ui.press('导入', '.mc-propform');
  assert.deepEqual([ui.last()[1].conflict, ui.areas.key, ui.text('.ar-hl h3'), ui.names().filter((x) => x === SHOTS).length], ['overwrite', 'skills', [SHOTS], 1]);
});

test('a program without a search has no tab for it', async () => {
  const board = skills();
  board.areas.skills.info.reads = ['list', 'open', 'file'];
  const ui = await open({ board });
  assert.deepEqual(ui.text('.mc-seg-bar button'), []);
});
