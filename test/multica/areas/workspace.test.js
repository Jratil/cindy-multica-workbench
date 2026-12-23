// The page of the workspace (src/multica/areas/views/workspace.js and the files beside it) in the real panel on a made-up workspace. The
// last tests put the real service and the real worker behind it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workspaceViews } from '../../../src/multica/areas/views/workspace.js';
import { said, ACTOR, OTHER, WORKSPACE, id as uuid } from '../worker/fixtures/area-cli.js';
import * as help from '../worker/fixtures/area-help.js';
import { areaBoard, id } from './fixtures/board.js';
import { onProgram } from './fixtures/program.js';
import { label, makeEyes, mount, settle, text } from './fixtures/window.js';
import { addWorkspace } from './fixtures/workspace.js';

const open = (page = 'workspace', { change = () => {}, caps, ...options } = {}) => {
  const board = addWorkspace(areaBoard({ caps }));
  change(board.space, board);
  return mount({ board, page, ...options });
};
// A line as it is read: its name, the mark behind it and the small texts.
const lineOf = (el) => ['.ar-text', '.ar-tag', 'small'].flatMap((sel) => el.querySelectorAll(sel).map(text)).join(' · ');
const lines = (ui) => ui.all('.ar-main .ar-line').map(lineOf);
const line = (ui, name) => ui.all('.ar-main .ar-line').find((el) => text(el.querySelector('.ar-text')) === name);
const press = async (ui, el) => { ui.click(el); await settle(); };
const more = (ui, name) => press(ui, line(ui, name).querySelector('.ar-dots'));
const go = (ui, name) => press(ui, line(ui, name).querySelector('button.ar-text'));
const tab = (ui, name) => press(ui, ui.all('.ar-list button').find((el) => text(el.querySelector('b')) === name));
const said1 = (ui, sel) => ui.text(sel)[0];
// The names of the fields of a form, with the marks behind them.
const fields = (ui, within) => ui.all(within + ' .mc-field').map((el) => text(el.children[0]));
const value = (ui, name, n = 0) => ui.all(`[data-field="${name}"]`)[n]?.value;
// The colors of a choice, the one taken in brackets.
const tints = (ui) => ui.all('.ar-tints button').map((el) => (el.getAttribute('aria-pressed') === 'true' ? `[${label(el)}]` : label(el))).join(' ');
const options = (ui) => ui.all('.ar-opt').map((el) => `${label(el.querySelector('.ar-opt-tint'))}${el.querySelector('input') ? ' …' : ''}`);
const nth = async (ui, name, n, words) => { const el = ui.all(`[data-field="${name}"]`)[n]; el.focus(); el.select(); ui.put(el, words); await settle(3); };

test('the page has its parts beside it. Only the one on show is read, and again no sooner than after a minute', async () => {
  const ui = await open();
  assert.deepEqual([ui.board.took(), ui.rows(), said1(ui, '.ar-hl h3')], [['people/list', 'info people'], ['成员 12', '标签', '自定义属性', '仓库', '工具', '基本信息'], '成员']);
  await tab(ui, '标签');
  await tab(ui, '自定义属性');
  await tab(ui, '仓库');
  await tab(ui, '工具');
  await tab(ui, '基本信息');
  assert.deepEqual([ui.board.took(), ui.rows()], [['labels/list', 'info labels', 'properties/list', 'info properties', 'repos/list', 'info repos', 'tools/list', 'info tools', 'workspace/open', 'info workspace'],
    ['成员 12', '标签 6', '自定义属性 4', '仓库 2', '工具 2', '基本信息']]);
  await tab(ui, '标签');
  assert.deepEqual([ui.board.took(), lines(ui).length, ui.board.clashed], [[], 6, undefined]);
  // Away and back by the rail: at the part it was left at.
  ui.panel.goTo('agents');
  await settle();
  ui.panel.goTo('workspace');
  await settle();
  assert.equal(said1(ui, '.ar-hl h3'), '标签');
});

test('for a narrow window the parts are a menu at the name, which begins at the one on show', async () => {
  const ui = await open('labels');
  await ui.tap('[data-mc="ar-parts"]');
  assert.deepEqual([ui.menu(), text(ui.doc.activeElement)], [['成员', '标签 6 ✓', '自定义属性', '仓库', '工具', '基本信息'], '标签 6 ✓']);
  await ui.pick('工具');
  assert.deepEqual([said1(ui, '.ar-hl h3'), ui.all('.mc-pop').length], ['工具', 0]);
});

test('a part this program has no commands for is not listed', async () => {
  const ui = await open('workspace', { change: (space, board) => { delete board.areas.tools.info; delete board.areas.repos.info; } });
  ui.panel.places();
  await settle();
  assert.deepEqual(ui.rows(), ['成员 12', '标签', '自定义属性', '基本信息']);
});

// ── Members ──

test('members stand with their role and address, whom to ask first and oneself marked, and are found by both', async () => {
  const ui = await open('people', { change: ({ people }) => { people[3].role = 'auditor'; people[4].name = ''; people.push(people.shift()); } });
  assert.deepEqual([lines(ui).slice(0, 4), lines(ui).slice(-2)], [['林橙 · 我 · 所有者 · user1@example.test', '阿杏 · 管理员 · user2@example.test', '夏天 · 管理员 · user3@example.test', 'user5@example.test · 成员'],
    ['顾问小南 · 访客 · user12@example.test', '苏木 · auditor · user4@example.test']]);
  await ui.type('ar-query', '管理员');
  assert.deepEqual(lines(ui).length, 2);
  await ui.type('ar-query', 'USER12@');
  assert.deepEqual(lines(ui), ['顾问小南 · 访客 · user12@example.test']);
  // No command changes a role or removes somebody.
  assert.deepEqual([ui.all('.ar-main .ar-dots').length, ui.all('.ar-main button').length], [0, 0]);
});

test('somebody is invited at the button, with a role; the list has them once they accept', async () => {
  const ui = await open('people');
  await ui.press('邀请成员', '.ar-hl');
  assert.deepEqual([fields(ui, '.mc-pop'), ui.text('.mc-pop .mc-mini button'), ui.all('.mc-pop .mc-mini button').map((el) => el.getAttribute('aria-pressed'))], [['邮箱 *', '角色'], ['成员', '管理员'], ['true', 'false']]);
  await ui.press('发邀请', '.mc-pop');
  assert.deepEqual([ui.sent(), ui.text('.mc-field-error')], [[], ['这一项要填。']]);
  await ui.type('ar-f-mail', ' nana@example.test ');
  await ui.press('管理员', '.mc-pop');
  await ui.press('发邀请', '.mc-pop');
  assert.deepEqual([ui.sent(), ui.message(), lines(ui).length, ui.all('.mc-pop').length], [[['invite', { mail: 'nana@example.test', role: 'admin' }]], '邀请已发出，对方接受后会出现在这里。', 12, 0]);
  const alone = await open('people', { change: (space, board) => { board.areas.people.info = { ...board.areas.people.info, acts: {} }; } });
  assert.deepEqual([lines(alone).length, alone.text('.ar-hl .mc-new')], [12, []]);
});

// ── Labels ──

test('labels say how many issues have them, and that nothing uses one', async () => {
  const ui = await open('labels', { change: ({ labels }) => { labels[4].count = null; labels[3].count = 1; labels[2].color = ''; } });
  assert.deepEqual(lines(ui), ['体验 · 18 个任务 · 看得见、点得着的改动', 'Web · 11 个任务', '性能 · 7 个任务', '回归 · 1 个任务 · 以前修好过，又坏了', '文案', '数据 · 没有用到']);
  assert.deepEqual(ui.all('.ar-main .ar-line .ar-tint circle').map((el) => el.getAttribute('fill')).slice(0, 3), ['#5b7fd6', '#3f8f6b', 'none'], 'a color the board does not tell is a ring');
  const english = await open('labels', { lang: 'en', change: ({ labels }) => { labels[1].count = 1; } });
  assert.deepEqual([lines(english).slice(0, 2), lines(english).at(-1)], [['体验 · 18 issues · 看得见、点得着的改动', 'Web · 1 issue'], '数据 · Not used']);
});

test('a new label is made beside its button, with a color no other has, and the next one can follow at once', async () => {
  const ui = await open('labels', { change: ({ labels }) => { labels[0].color = '#ef4444'; labels[1].color = '#f97316'; } });
  ui.board.took();
  await ui.press('新建标签', '.ar-hl');
  assert.deepEqual([ui.all('.mc-create').length, fields(ui, '.mc-pop'), tints(ui), ui.at()], [0, ['名称 *', '颜色 *', '说明'], '红 橙 [黄] 绿 青 蓝 靛 紫 粉 灰', 'ar-f-name']);
  await ui.type('ar-f-name', '无障碍');
  await ui.press('紫', '.mc-pop');
  assert.deepEqual([tints(ui), ui.at(), value(ui, 'ar-f-name')], ['红 橙 黄 绿 青 蓝 靛 [紫] 粉 灰', 'ar-turn color', '无障碍']);
  ui.find('[data-field="ar-f-name"]').focus();
  await ui.key('Enter');
  assert.deepEqual([ui.sent(), ui.board.took(), lines(ui)[0], lines(ui).length, ui.rows()[1], ui.message()], [[['create', { name: '无障碍', color: '#a855f7' }]], ['do labels/create'], '无障碍 · 没有用到', 7, '标签 7', '已新建。'], 'what came back stands there, and nothing is read again');
  assert.equal(label(ui.doc.activeElement) || text(ui.doc.activeElement), '新建标签');
  // Another color than the ten, by the field of the browser.
  await ui.press('新建标签', '.ar-hl');
  assert.equal(tints(ui), '红 橙 [黄] 绿 青 蓝 靛 紫 粉 灰');
  await ui.type('ar-f-name', '夜间');
  await ui.type('ar-f-color', '#123456');
  ui.fire(ui.find('[data-field="ar-f-color"]'), 'change');
  await settle();
  assert.deepEqual([tints(ui), value(ui, 'ar-f-color')], ['红 橙 黄 绿 青 蓝 靛 紫 粉 灰', '#123456']);
  await ui.press('新建', '.mc-pop');
  assert.deepEqual(ui.sent().at(-1), ['create', { name: '夜间', color: '#123456' }]);
});

test('a press on its name changes a label in place: only what is another one is sent', async () => {
  const ui = await open('labels');
  await go(ui, '性能');
  assert.deepEqual([value(ui, 'ar-f-name'), value(ui, 'ar-f-color'), value(ui, 'ar-f-note'), tints(ui).includes('[')], ['性能', '#d9822b', '', false]);
  await ui.type('ar-f-name', '性能和耗电');
  await ui.key('Enter');
  assert.deepEqual([ui.sent(), lines(ui)[2], ui.message()], [[['update', { name: '性能和耗电' }]], '性能和耗电 · 7 个任务', '已保存。']);
  await go(ui, '性能和耗电');
  await ui.key('Escape');
  ui.panel.back();
  await settle();
  assert.deepEqual([ui.all('.mc-pop').length, ui.sent().length], [0, 1]);
  await more(ui, '回归');
  assert.deepEqual(ui.menu(), ['编辑', '删除']);
  await ui.pick('编辑');
  await ui.type('ar-f-note', '');
  await ui.press('保存', '.mc-pop');
  assert.deepEqual([ui.sent().at(-1), lines(ui)[3]], [['update', { note: '' }], '回归 · 4 个任务']);
});

test('a label is deleted after a question that says how many issues lose it', async () => {
  const ui = await open('labels'), question = async (name) => { await more(ui, name); await ui.pick('删除'); return said1(ui, '.mc-confirm span'); };
  assert.equal(await question('数据'), '删除这个标签？没有任务在用。');
  await ui.press('取消', '.mc-confirm');
  assert.equal(await question('体验'), '18 个任务也会去掉它，不能恢复。');
  ui.board.took();
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.sent(), ui.board.took(), lines(ui).length, ui.rows()[1]], [[['delete', {}]], ['do labels/delete label 体验'], 5, '标签 5']);
});

test('a name that is taken is refused with what was typed still there; an unclear end is looked at first', async () => {
  const ui = await open('labels');
  await ui.press('新建标签', '.ar-hl');
  await ui.type('ar-f-name', 'web');
  await ui.press('新建', '.mc-pop');
  assert.deepEqual([value(ui, 'ar-f-name'), lines(ui).length], ['web', 6]);
  assert.match(ui.message() + ui.text('.co-feedback, .co-note-message').join(' '), /a label with that name already exists/);
  ui.panel.back();
  ui.board.on['areaAct labels/update'] = { ok: false, error: 'EDIT_UNCERTAIN' };
  await go(ui, '性能');
  await ui.type('ar-f-name', '快');
  await ui.press('保存', '.mc-pop');
  assert.equal(line(ui, '性能').querySelectorAll('button').length, 0, 'nothing of it is offered until the list was read');
  assert.equal(line(ui, '文案').querySelectorAll('button').length > 0, true);
  await ui.press('刷新', '');
  assert.equal(line(ui, '性能').querySelectorAll('button').length > 0, true);
});

// ── Custom properties ──

test('a custom property says what it holds, who uses it and what there is to choose from; archived ones are closed at the end', async () => {
  const ui = await open('properties', { change: ({ properties }) => { properties[2].kind = 'rating'; } });
  assert.deepEqual([lines(ui), ui.rows()[2]], [['严重程度 · 单选 · 7 个任务 · 有多急', '影响的端 · 多选 · 5 个任务', '计划上线 · rating · 3 个任务', '设计稿 · 链接 · 没有用到'], '自定义属性 4']);
  assert.deepEqual(ui.text('.ar-main .ar-below'), ['高 中 低', 'iOS Android Web 小程序 桌面']);
  assert.deepEqual(ui.text('.ar-main .mc-group-h'), ['已归档 1']);
  await ui.tap('.ar-main .mc-group-h');
  assert.equal(lines(ui).at(-1), '旧编号 · 文本 · 12 个任务');
  await more(ui, '旧编号');
  assert.deepEqual(ui.menu(), ['恢复']);
  ui.board.took();
  await ui.pick('恢复');
  assert.deepEqual([ui.sent(), ui.board.took(), lines(ui).length, ui.text('.ar-main .mc-group-h'), ui.rows()[2]], [[['restore', {}]], ['do properties/restore property 旧编号'], 5, [], '自定义属性 5']);
  await more(ui, '设计稿');
  await ui.pick('归档');
  assert.equal(said1(ui, '.mc-confirm span'), '归档后不能再选它，任务上已有的值还在。可以恢复。');
  await ui.press('归档', '.mc-confirm');
  assert.deepEqual([ui.sent().at(-1), lines(ui).length, lines(ui).at(-1), ui.text('.ar-main .mc-group-h')], [['archive', {}], 5, '设计稿 · 链接 · 没有用到', ['已归档 1']], 'the group stays as it was left');
});

test('with nothing but archived ones the page says that there are none, and the archive stays closed', async () => {
  const ui = await open('properties', { change: ({ properties }) => { for (const x of properties) x.archived = true; } });
  assert.deepEqual([lines(ui), ui.text('.ar-main .ar-none'), ui.text('.ar-main .mc-group-h'), ui.rows()[2]], [[], ['还没有自定义属性'], ['已归档 5'], '自定义属性 0']);
});

test('of many options the first are shown, and how many there are besides', async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: id(8000 + i), name: '选项' + i, color: '#3b82f6' }));
  const ui = await open('properties', { change: ({ properties }) => { properties[0].options = many; properties[1].options = many.slice(0, 12); } });
  assert.deepEqual([ui.all('.ar-main .ar-below')[0].querySelectorAll('.mc-label').length, ui.text('.ar-main .ar-below .mc-muted'), ui.all('.ar-main .ar-below')[1].querySelectorAll('.mc-label').length], [12, ['还有 18 个'], 12]);
});

test('a new property gets its options one after the other, each with a color of its own', async () => {
  const ui = await open('properties');
  await ui.press('新建属性', '.ar-hl');
  assert.deepEqual([fields(ui, '.mc-create').slice(0, 4), options(ui)], [['名称 *', '类型 * ?', '选项 * ?', '说明'], ['新选项：红 …']]);
  await ui.type('ar-f-name', '环境');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent(), ui.text('.co-note-message')], [[], ['请核对 选项：这一项要填。']]);
  await nth(ui, 'ar-t-options', 0, '生产');
  await ui.key('Enter');
  assert.deepEqual([options(ui), ui.doc.activeElement.dataset.i], [['生产：红 …', '新选项：橙 …'], '1'], 'Enter goes on to the next one');
  await ui.key('Enter');
  assert.deepEqual([options(ui).length, ui.sent().length], [2, 0], 'an empty one is filled in first');
  await nth(ui, 'ar-t-options', 1, '预发');
  await ui.press('加一个选项', '.mc-create');
  await nth(ui, 'ar-t-options', 2, '测试');
  // Another color for the second one.
  await press(ui, ui.all('.ar-opt-tint')[1]);
  assert.deepEqual([tints(ui), ui.all('.ar-opt-tint').map((el) => el.getAttribute('aria-expanded'))], ['红 [橙] 黄 绿 青 蓝 靛 紫 粉 灰', ['false', 'true', 'false']]);
  await ui.press('灰', '.ar-tints');
  assert.deepEqual([options(ui), ui.all('.ar-tints').length, label(ui.doc.activeElement)], [['生产：红 …', '预发：灰 …', '测试：黄 …'], 0, '预发：灰']);
  assert.deepEqual([0, 1, 2].map((n) => value(ui, 'ar-t-options', n)), ['生产', '预发', '测试']);
  await ui.press('新建', '.mc-create');
  assert.deepEqual(ui.sent(), [['create', { name: '环境', kind: 'select', options: ['生产:#ef4444', '预发:#6b7280', '测试:#eab308'] }]]);
  assert.deepEqual([lines(ui)[0], ui.text('.ar-main .ar-below')[0], ui.all('.mc-create').length], ['环境 · 单选 · 没有用到', '生产 预发 测试', 0]);
});

test('only what is chosen from has options', async () => {
  const ui = await open('properties');
  await ui.press('新建属性', '.ar-hl');
  await ui.type('ar-f-name', '到期');
  await ui.tap('[data-mc="ar-pick"][data-key="kind"]');
  assert.deepEqual(ui.menu(), ['文本', '数字', '单选 ✓', '多选', '日期', '勾选', '链接', '成员', '多个成员', '多条文本', '多个链接']);
  await ui.pick('日期');
  assert.equal(ui.all('.ar-opt').length, 0);
  await ui.press('新建', '.mc-create');
  assert.deepEqual(ui.sent(), [['create', { name: '到期', kind: 'date' }]]);
  await go(ui, '计划上线');
  assert.deepEqual([ui.all('.ar-opt').length, fields(ui, '.mc-create')], [0, ['名称', '说明']]);
});

test('a change of options sends all of them: those that stay keep their name, their color and their place', async () => {
  const ui = await open('properties', { change: ({ properties }) => { properties[0].options[1].color = ''; } });
  await go(ui, '严重程度');
  assert.deepEqual([options(ui), ui.all('[data-field="ar-t-options"]').length], [['高：红', '中：灰', '低：灰'], 0], 'an option that is there cannot be renamed');
  await ui.press('保存', '.mc-create');
  assert.deepEqual([ui.sent(), ui.all('.mc-create').length], [[], 0], 'nothing was changed');
  await go(ui, '严重程度');
  await press(ui, ui.all('.ar-opt-tint')[0]);
  await ui.press('粉', '.ar-tints');
  await ui.press('加一个选项', '.mc-create');
  await nth(ui, 'ar-t-options', 0, '说不清');
  await ui.press('去掉 低', '.mc-create');
  await ui.press('保存', '.mc-create');
  assert.deepEqual(ui.sent(), [['update', { options: ['高:#ec4899', '中:#6b7280', '说不清:#ef4444'] }]]);
  assert.deepEqual([ui.text('.ar-main .ar-below')[0], ui.board.space.properties[0].options.map((x) => x.id).slice(0, 2)], ['高 中 说不清', [ui.board.ids['option 高'], ui.board.ids['option 中']]]);
  // One that issues still use stays: the board says so, and the form is kept.
  await go(ui, '严重程度');
  await ui.press('去掉 高', '.mc-create');
  await ui.press('保存', '.mc-create');
  assert.match(ui.message() + ui.text('.co-feedback, .co-note-message').join(' '), /cannot remove options still in use: "高" \(3 issues\)/);
  assert.deepEqual([options(ui).length, ui.text('.ar-main .ar-below')[0]], [2, '高 中 说不清']);
});

test('the form for options begins with those there are now, not with a list that has been open for long', async (t) => {
  const ui = await open('properties'), { now } = Date, others = ui.board.space.properties[0].options;
  others.push({ id: id(8100), name: '紧急', color: '#a855f7', used: 0 });
  await go(ui, '严重程度');
  assert.deepEqual([options(ui).length, ui.board.took().length], [3, 2], 'within a minute what is on show counts');
  await ui.press('取消', '.mc-create');
  t.mock.method(Date, 'now', () => now() + 61e3);
  await go(ui, '严重程度');
  assert.deepEqual([ui.board.took(), options(ui)], [['properties/list'], ['高：红', '中：橙', '低：灰', '紧急：紫']]);
  await press(ui, ui.all('.ar-opt-tint')[0]);
  await ui.press('粉', '.ar-tints');
  await ui.press('保存', '.mc-create');
  assert.deepEqual(ui.sent(), [['update', { options: ['高:#ec4899', '中:#f97316', '低:#6b7280', '紧急:#a855f7'] }]]);
});

test('more options than one change can name are not offered for editing', async () => {
  const ui = await open('properties', { change: ({ properties }) => { properties[0].options = Array.from({ length: 101 }, (_, i) => ({ id: id(8000 + i), name: '选项' + i, color: '#3b82f6' })); } });
  await go(ui, '严重程度');
  assert.equal(ui.all('.ar-opt').length, 0);
  await ui.type('ar-f-name', '多严重');
  await ui.press('保存', '.mc-create');
  assert.deepEqual(ui.sent(), [['update', { name: '多严重' }]]);
});

// ── Repositories and tools ──

test('a repository is its path, with its host and what it is for; it is added, described and removed here', async () => {
  const ui = await open('repos', { change: ({ repos }) => { repos.push({ id: 'ssh://git.example.test:2222/lab/tools.git', url: 'ssh://git.example.test:2222/lab/tools.git', note: '' }, { id: 'odd', url: 'odd', note: '' }); } });
  assert.deepEqual(lines(ui), ['lab/web · git.example.test · 网页端', 'lab/app · git.example.test · 手机端', 'lab/tools · git.example.test', 'odd']);
  assert.equal(line(ui, 'lab/app').querySelector('.ar-text').getAttribute('title'), 'git@git.example.test:lab/app.git');
  ui.board.took();
  await ui.press('添加仓库', '.ar-hl');
  assert.deepEqual([fields(ui, '.mc-pop'), ui.text('.mc-pop .ar-wide')], [['地址 *', '说明'], ['其他选项 2']]);
  await ui.type('ar-f-url', 'https://git.example.test/lab/docs');
  await ui.press('添加', '.mc-pop');
  assert.deepEqual([ui.sent(), ui.board.took(), lines(ui).length], [[['add', { url: 'https://git.example.test/lab/docs' }]], ['do repos/add'], 5], 'the list came with it');
  await more(ui, 'lab/web');
  assert.deepEqual(ui.menu(), ['改说明', '移除']);
  await ui.pick('改说明');
  assert.equal(value(ui, 'ar-f-note'), '网页端');
  await ui.type('ar-f-note', '网页和后台');
  await ui.press('保存', '.mc-pop');
  assert.deepEqual([ui.sent().at(-1), lines(ui)[0]], [['add', { url: 'https://git.example.test/lab/web', note: '网页和后台' }], 'lab/web · git.example.test · 网页和后台']);
  await more(ui, 'lab/app');
  await ui.pick('移除');
  await ui.press('移除', '.mc-confirm');
  assert.deepEqual([ui.sent().at(-1), lines(ui).length], [['remove', {}], 4]);
});

test('a repository with a sign-in in its address says that it is changed on the web, and leads there', async () => {
  const ui = await open('repos', { change: ({ repos }) => { repos.push({ id: '', url: 'https://…@git.example.test/lab/old', note: '旧的' }, { id: '', url: 'https://…@git.example.test/lab/older', note: '' }); } });
  assert.deepEqual([lines(ui).slice(2), ui.text('.ar-main .ar-why')], [['lab/old · git.example.test · 旧的', 'lab/older · git.example.test'], ['地址里有登录信息，要在网页端改。', '地址里有登录信息，要在网页端改。']]);
  await more(ui, 'lab/old');
  assert.deepEqual(ui.menu(), ['在网页端管理']);
  await ui.pick('在网页端管理');
  assert.deepEqual([ui.text('.mc-url'), ui.sent()], [['https://board.example.test/island/settings?tab=repositories'], []]);
});

test('a tool shows its name and kind and can be removed; what sets one up is left to the web', async () => {
  const ui = await open('tools', { change: ({ tools }) => { tools.push({ id: id(7001), name: '搜索', transport: 'ws' }); } });
  assert.deepEqual([lines(ui), ui.text('.ar-hl .mc-new')], [['设计稿 · HTTP 服务', '浏览器 · 本机程序', '搜索 · ws'], []]);
  ui.board.took();
  await more(ui, '浏览器');
  assert.deepEqual(ui.menu(), ['移除']);
  await ui.pick('移除');
  assert.equal(said1(ui, '.mc-confirm span'), '所有智能体从下一次运行起都不能再用它。');
  await ui.press('移除', '.mc-confirm');
  assert.deepEqual([ui.sent(), ui.board.took(), lines(ui).length], [[['remove', {}]], ['do tools/remove tool 浏览器'], 2]);
  await ui.tap('.ar-hl [data-key="menu"]');
  await ui.pick('在网页端管理');
  assert.deepEqual(ui.text('.mc-url'), ['https://board.example.test/island/settings?tab=mcp']);
});

// ── Basic information ──

test('the basic information has what every agent is told, with why it matters behind the mark', async () => {
  const ui = await open('basics');
  assert.deepEqual([ui.sections(), Object.entries(ui.facts()).map((x) => x.join(' ')).slice(0, 3)], [['简介 编辑', '给每个智能体的背景 ? 编辑'], ['名称 小岛工作室', '任务前缀 LAB', '标识 ? island']]);
  await ui.tap('.ar-main .help-q');
  assert.match(said1(ui, '.mc-pop'), /每次运行都会先读到这段话/);
  await ui.press('编辑', '.ar-main [data-at="context"]');
  await ui.type('ar-f-context', '说中文。\n\n先看设计稿。');
  await ui.press('保存', '.ar-main');
  assert.deepEqual([ui.sent(), text(ui.section('给每个智能体的背景').querySelector('.mc-markdown'))], [[['update', { context: '说中文。\n\n先看设计稿。' }]], '说中文。 先看设计稿。']);
});

test('changing the prefix says what comes of it before it is sent; the slug cannot be changed', async () => {
  const ui = await open('basics'), values = () => ui.all('.ar-fact').map((el) => el.querySelector('.ar-v button') !== null);
  assert.deepEqual(values(), [true, true, false, false]);
  await press(ui, ui.all('.ar-fact .ar-v button')[1]);
  assert.deepEqual([value(ui, 'ar-f-prefix'), ui.text('.mc-pop small'), ui.text('.mc-pop .mc-primary')], ['LAB', ['所有任务都会重新编号，用旧编号的链接会失效。'], ['改前缀']]);
  await ui.type('ar-f-prefix', 'ISL');
  await ui.key('Enter');
  assert.deepEqual([ui.sent(), ui.facts().任务前缀], [[['update', { prefix: 'ISL' }]], 'ISL']);
});

test('what cannot be done here leads to that part of the web page, where the connection has one', async () => {
  const link = async (page) => {
    const ui = await open(page);
    await ui.tap('.ar-hl [data-key="menu"]');
    await ui.pick('在网页端管理');
    return ui.text('.mc-url')[0];
  };
  assert.deepEqual([await link('people'), await link('basics')], ['https://board.example.test/island/settings?tab=members', 'https://board.example.test/island/settings?tab=workspace']);
  const none = await open('people', { change: (space, board) => { board.on.state = (p, answer) => { const a = answer(); a.connections[0].web = ''; return a; }; } });
  assert.deepEqual([none.all('.ar-hl [data-key="menu"]').length, none.text('.ar-hl .help-q')], [0, ['?']]);
});

// ── Beside the rest of the window ──

test('an issue that stands open has a changed label and a changed property at once, and so have its pickers', async () => {
  const ui = await open('', { caps: { labels: true, properties: true }, change: (space, board) => {
    board.on.detail = (p, answer) => { const a = answer(); return { ...a, issue: { ...a.issue, labels: [{ id: space.labels[2].id, name: '性能', color: '#d9822b' }] }, properties: [], available: [] }; };
    board.on.discussion = (p) => ({ issue: { id: p.issueId, key: 'LAB-237' }, comments: [] });
  } });
  const field = '[data-mc="prop"][data-key="labels"]', offered = async () => { await ui.tap(field); const all = ui.menu().map((x) => x.replace(/ ✓$/, '')); ui.panel.closePop(); return all; };
  await press(ui, ui.all('[data-mc="detail"]')[0]);
  assert.deepEqual([said1(ui, field), await offered(), ui.all('[data-mc="prop-edit"]').length], ['性能', ['体验', 'Web', '性能', '回归', '文案', '数据'], 4]);
  ui.panel.goTo('labels');
  await settle();
  await go(ui, '性能');
  await ui.type('ar-f-name', '速度');
  await ui.press('保存', '.mc-pop');
  await tab(ui, '自定义属性');
  await more(ui, '设计稿');
  await ui.pick('归档');
  await ui.press('归档', '.mc-confirm');
  const asked = ui.board.asked.filter(([op]) => op === 'detail').length;
  ui.panel.goTo('issues');
  await settle();
  assert.deepEqual([said1(ui, field), await offered(), ui.all('[data-mc="prop-edit"]').length, ui.board.asked.filter(([op]) => op === 'detail').length - asked], ['速度', ['体验', 'Web', '速度', '回归', '文案', '数据'], 3, 0], 'the issue itself is not read again for it');
});

test('of three hundred labels 60 are drawn, and none of them listens by itself', async () => {
  const eyes = Object.assign(makeEyes(), { sees: (el) => !el.dataset.near }), ui = await open('labels', { eyes, change: ({ labels }) => { for (let i = 0; i < 300; i++) labels.push({ id: id(5000 + i), name: '标签 ' + i, color: '#6b7280', note: '', count: 0 }); } });
  const drawn = ui.all('.ar-main .ar-line').length;
  await eyes.look(() => true);
  assert.deepEqual([drawn, ui.all('.ar-main .ar-line').length > drawn, ui.all('.ar-main .ar-line').flatMap((el) => [el, ...el.querySelectorAll('button')]).filter((el) => el.listeners.length).length], [60, true, 0]);
});

test('text of the board brings no markup along', async () => {
  const bad = '<img src=x onerror=alert(1)>"\'', ui = await open('labels', { change: (space) => {
    Object.assign(space.labels[0], { name: bad, note: bad, color: '"><img src=x>' });
    Object.assign(space.properties[0], { name: bad, note: bad, kind: bad, icon: bad });
    Object.assign(space.properties[1], { options: [{ id: id(9001), name: bad, color: '"><img src=x>' }] });
    Object.assign(space.people[0], { name: bad, role: bad, mail: bad });
    Object.assign(space.repos[0], { url: 'https://git.example.test/' + bad, note: bad });
    Object.assign(space.tools[0], { name: bad, transport: bad });
    Object.assign(space.about, { name: bad, slug: bad, prefix: bad, note: bad, context: bad });
  } }), images = () => ui.all('.ar img, .mc-pop img').length, seen = [];
  for (const part of ['labels', 'properties', 'people', 'repos', 'tools', 'basics']) {
    ui.areas.open(part);
    await settle();
    seen.push(images());
  }
  // In the forms as well, and in what a mark is called for whoever hears it.
  ui.areas.open('properties');
  await settle();
  await go(ui, '影响的端');
  seen.push(images(), ui.all('.ar-opt').length);
  await press(ui, ui.all('.ar-opt-tint')[0]);
  seen.push(images(), ui.all('.ar-tints').length);
  assert.deepEqual(seen, [0, 0, 0, 0, 0, 0, 0, 1, 0, 1]);
});

test('every word of the page is there in Chinese and in English', () => {
  const pairs = [], walk = (v) => {
    if (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string') && /[\u4e00-\u9fff]/.test(v[0])) pairs.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(workspaceViews);
  assert.equal(pairs.length > 60, true);
  assert.deepEqual(pairs.filter(([, en]) => !en.trim() || /[\u4e00-\u9fff]/.test(en)), []);
});

// ── On the real service and the real worker ──

const at = '2026-03-01T08:00:00Z', [LOOK, FRESH, LEVEL, HIGH, LOW, TOOL] = [60, 61, 70, 71, 72, 80].map(uuid), REPO = 'https://git.example.test/lab/web';
const LABEL = { id: LOOK, workspace_id: WORKSPACE, name: '体验', description: '', color: '#5B7FD6', usage_count: 18 };
const FIELD = { id: LEVEL, name: '严重程度', type: 'select', description: '', icon: '', config: { options: [{ id: HIGH, name: '高', color: '#EF4444' }, { id: LOW, name: '低', color: '#6b7280' }] }, archived: false, usage_count: 7 };
const SPACE = { id: WORKSPACE, name: '小岛工作室', slug: 'island', description: '', context: '说中文。', issue_prefix: 'LAB', created_at: at };
const ANSWERS = {
  'workspace member list': [{ user_id: ACTOR, name: '阿杏', email: 'user1@example.test', role: 'owner', workspace_id: WORKSPACE }, { user_id: OTHER, name: '夏天', email: 'user2@example.test', role: 'member', workspace_id: WORKSPACE }], 'workspace member invite': {},
  'label list': [LABEL], 'label create': { ...LABEL, id: FRESH, name: '回归', usage_count: 0 }, 'label update': { ...LABEL, name: '手感' }, 'label delete': { id: FRESH, deleted: true },
  'property list': [FIELD], 'property create': { ...FIELD, id: uuid(73), name: '环境' }, 'property update': FIELD, 'property archive': { ...FIELD, archived: true }, 'property unarchive': FIELD,
  'repo list': [{ url: REPO, description: '网页端' }], 'repo add': { added: [], repos: [{ url: REPO, description: '网页端' }, { url: 'git@git.example.test:lab/app.git' }] }, 'repo remove': { removed: [], repos: [] },
  'workspace mcp list': [{ id: TOOL, name: '设计稿', transport: 'http' }], 'workspace mcp remove': said(0, '', 'removed'), 'workspace get': SPACE, 'workspace update': { ...SPACE, issue_prefix: 'ISL' },
};

test('what the forms send passes the service and the worker, one command for each change and none to look at it again', async () => {
  const board = onProgram({ can: ['list', 'get', 'search', 'comments', 'directory'], commands: { ...help.PEOPLE, ...help.LABELS, ...help.PROPERTIES, ...help.REPOS, ...help.TOOLS, ...help.WORKSPACE }, answers: ANSWERS });
  const ui = await mount({ board, page: '' }), { ran } = board;
  const part = async (key) => { ui.areas.open(key); await settle(200); };
  const wait = () => settle(200);

  await part('labels');
  assert.deepEqual([lines(ui), ran().filter((x) => x.startsWith('label'))], [['体验 · 18 个任务'], ['label list']]);
  await ui.press('新建标签', '.ar-hl');
  await ui.type('ar-f-name', '回归');
  await ui.press('新建', '.mc-pop');
  await wait();
  assert.deepEqual([ran(), lines(ui)], [['label create --name=回归 --color=#ef4444'], ['回归 · 没有用到', '体验 · 18 个任务']]);
  await go(ui, '体验');
  await ui.type('ar-f-name', '手感');
  await ui.press('保存', '.mc-pop');
  await wait();
  assert.deepEqual([ran(), lines(ui)[1]], [[`label update ${LOOK} --name=手感`], '手感 · 18 个任务']);
  await more(ui, '回归');
  await ui.pick('删除');
  await ui.press('删除', '.mc-confirm');
  await wait();
  assert.deepEqual([ran(), lines(ui).length], [['label delete ' + FRESH], 1]);

  await part('properties');
  ran();
  await go(ui, '严重程度');
  await ui.press('加一个选项', '.mc-create');
  await nth(ui, 'ar-t-options', 0, '中: 一般');
  await ui.press('保存', '.mc-create');
  await wait();
  assert.deepEqual(ran(), [`property update ${LEVEL} --option=高:#ef4444 --option=低:#6b7280 "--option=中: 一般:#f97316"`]);
  await more(ui, '严重程度');
  await ui.pick('归档');
  await ui.press('归档', '.mc-confirm');
  await wait();
  assert.deepEqual([ran(), ui.text('.ar-main .mc-group-h')], [['property archive ' + LEVEL], ['已归档 1']]);

  await part('repos');
  ran();
  await ui.press('添加仓库', '.ar-hl');
  await ui.type('ar-f-url', 'git@git.example.test:lab/app.git');
  await ui.press('添加', '.mc-pop');
  await wait();
  assert.deepEqual([ran(), lines(ui)], [['repo add --url=git@git.example.test:lab/app.git'], ['lab/web · git.example.test · 网页端', 'lab/app · git.example.test']]);
  await more(ui, 'lab/web');
  await ui.pick('改说明');
  await ui.type('ar-f-note', '');
  await ui.press('保存', '.mc-pop');
  await wait();
  assert.deepEqual(ran(), [`repo add --url=${REPO} --description=`]);
  await more(ui, 'lab/web');
  await ui.pick('移除');
  await ui.press('移除', '.mc-confirm');
  await wait();
  assert.deepEqual([ran(), lines(ui)], [['repo remove ' + REPO], []]);

  await part('people');
  ran();
  await ui.press('邀请成员', '.ar-hl');
  await ui.type('ar-f-mail', 'nana@example.test');
  await ui.press('发邀请', '.mc-pop');
  await wait();
  assert.deepEqual(ran().filter((x) => /invite/.test(x)), ['workspace member invite nana@example.test --role=member']);

  await part('tools');
  ran();
  await more(ui, '设计稿');
  await ui.pick('移除');
  await ui.press('移除', '.mc-confirm');
  await wait();
  assert.deepEqual([ran(), lines(ui)], [['workspace mcp remove ' + TOOL], []]);

  await part('basics');
  ran();
  await press(ui, ui.all('.ar-fact .ar-v button')[1]);
  await ui.type('ar-f-prefix', 'ISL');
  await ui.key('Enter');
  await wait();
  assert.deepEqual([ran(), ui.facts().任务前缀], [['workspace update --issue-prefix=ISL'], 'ISL']);
});
