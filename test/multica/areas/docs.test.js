// The page of the docs (src/multica/areas/views/docs.js) in the real panel on a made-up board: the tree, a doc with its editor, what
// happens when somebody else was faster, versions, discussions and the search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { addDocs } from './fixtures/reading.js';
import { mount, settle, text } from './fixtures/window.js';

const open = async (doc = '发布约定', change, options = {}) => {
  const board = addDocs(areaBoard());
  change?.(board);
  const ui = await mount({ board, page: 'docs', ...options });
  if (doc && ui.current() !== doc) await ui.row(doc);
  board.took();
  return ui;
};
const main = (ui, id) => text(ui.find(`[data-at="${id}"]`));
const field = (ui, name = 'content') => ui.find(`[data-field="ar-f-${name}"]`);
// The rows with how far in they stand: 2发布.
const tree = (ui) => ui.all('.ar-list li').map((li) => (li.getAttribute('aria-level') || '') + text(li.querySelector('.ar-row b') || li));
const of = async (ui, folder) => { const li = ui.all('.ar-list li').find((el) => text(el.querySelector('.ar-row b')) === folder); ui.click(li.querySelector('[data-key="menu"]')); await settle(); };
const edit = async (ui, words) => { await ui.press('编辑', '.ar-head'); await ui.type('ar-f-content', words); };

test('a tree for everybody and one for its owner, and of a doc where it is, who sees it and who wrote it last', async () => {
  const ui = await open();
  assert.deepEqual(tree(ui), ['工作区 5', '1团队', '2发布', '3发布约定', '3回滚步骤', '2值班安排', '1设计', '2颜色与间距', '1新人指南', '只有我 2', '1草稿', '2列表改版想法', '1随手记']);
  assert.deepEqual([ui.current(), ui.chips(), ui.sections()], ['发布约定', ['团队 / 发布', '工作区所有人'], ['讨论 2 ?']]);
  assert.equal(ui.all('.ar-list [data-key="menu"]').length, ui.board.docs.filter((x) => x.kind === 'folder').length, 'a folder has its menu in the tree, a doc on its page');
  const facts = ui.facts();
  assert.deepEqual([facts.更新.startsWith('小岛助手 · '), facts.版本, facts.创建.startsWith('阿杏 · ')], [true, '5 查看', true]);
  assert.match(main(ui, 'text'), /^发布分三步.*先放 10%，看 20 分钟错误率/);
  await ui.row('值班安排');
  assert.deepEqual([main(ui, 'text'), main(ui, 'talk')], ['还没有内容', '讨论 0 ? 还没有讨论'], 'a folder is not opened, a doc without a word says so');
  await ui.row('随手记');
  assert.deepEqual(ui.chips(), ['最上层', '只有我']);
});

test('the text is changed in its place, from the revision it was read at', async () => {
  const ui = await open();
  await edit(ui, '一步就好。');
  await ui.key('Enter', { meta: true });
  assert.deepEqual([ui.sent(), main(ui, 'text'), field(ui), ui.message()], [[['edit', { revision: 7, content: '一步就好。' }]], '一步就好。', null, '已保存。']);
  await edit(ui, '');
  await ui.press('保存', '.ar-main');
  assert.deepEqual([ui.sent().at(-1), main(ui, 'text')], [['edit', { revision: 8, content: '' }], '还没有内容'], 'on the new one, and it may be emptied');
});

test('when somebody else was faster nothing typed is lost: it is said, the new text can be looked at, and saving again replaces it', async () => {
  const ui = await open('发布约定', (board) => { board.strict = true; }), { board } = ui, doc = board.docs.find((x) => x.title === '发布约定');
  await edit(ui, '我写的');
  Object.assign(doc, { revision: 9 });
  board.texts.发布约定 = '别人写的';
  await ui.press('保存', '.ar-main');
  assert.deepEqual([field(ui).value, ui.text('.mc-desc-note span')[0], ui.message()], ['我写的', '刚被别人改过，没有保存。再存一次会换成这里的内容。', '']);
  await ui.press('看现在的');
  assert.equal(text(ui.find('.mc-desc-editing .ar-below')), '别人写的');
  await ui.press('保存', '.ar-main');
  assert.deepEqual([ui.sent().map(([, x]) => x.revision), main(ui, 'text'), board.texts.发布约定], [[7, 9], '我写的', '我写的']);
  // The other acts that go by a revision have nothing to lose: it is said, and the doc read again.
  doc.revision = 20;
  board.on['areaAct docs/rename'] = { ok: false, error: 'CHANGED' };
  await ui.press('更多', '.ar-hl');
  await ui.pick('改名');
  await ui.type('ar-f-title', '发布规矩');
  await ui.key('Enter');
  assert.deepEqual([ui.sent().at(-1), field(ui, 'title').value], [['rename', { revision: 10, title: '发布规矩' }], '发布规矩']);
});

test('what was typed is asked about before it goes', async () => {
  const ui = await open();
  await edit(ui, '换一个说法');
  assert.equal(ui.panel.unsaved, true);
  await ui.press('取消', '.ar-main');
  assert.match(text(ui.find('.mc-confirm')), /^放弃没保存的修改/);
  await ui.press('继续编辑');
  assert.equal(field(ui).value, '换一个说法');
  await ui.row('回滚步骤');
  await ui.row('发布约定');
  assert.equal(field(ui).value, '换一个说法', 'another doc in between takes nothing away');
});

test('a version takes the place of the text, and the doc can go back to it', async () => {
  const ui = await open(), { board } = ui, cards = () => ui.all('[data-at="versions"] .ar-card').map((el) => text(el) + (el.className.includes('ar-off') ? '' : ' *'));
  assert.equal(board.asked.length, 0);
  await ui.press('查看', '.ar-side');
  assert.deepEqual([cards().length, cards()[0].startsWith('现在的 小岛助手 · '), cards()[0].endsWith('补上灰度的比例 *'), /^第 4 版 林橙 · .* 恢复自第 2 版$/.test(cards()[1])], [5, true, true, true]);
  const third = () => ui.all('[data-at="versions"] .ar-text')[2];
  third().focus();
  ui.click(third());
  await settle();
  assert.deepEqual(ui.all('[data-at="versions"] .ar-text').map((el) => el.getAttribute('aria-pressed')), ['false', 'false', 'true', 'false', 'false'], 'said to whoever hears the page');
  assert.deepEqual([cards()[2].endsWith('*'), ui.doc.activeElement === third(), ui.all('.ar-head [data-key="edit"]').length, ui.find('[data-at="text"]')], [true, true, 0, null], 'the present text cannot be changed while it is not there');
  assert.match(main(ui, 'old'), /^夏 第 3 版 夏天 · .* 恢复到这一版 回到现在的 发布分三步.*先放一部分/);
  await ui.press('回到现在的');
  assert.match(main(ui, 'text'), /先放 10%/);
  ui.click(ui.all('[data-at="versions"] .ar-text')[4]);
  await settle();
  await ui.press('恢复到这一版');
  assert.deepEqual([/现在的内容会换成这一版/.test(text(ui.find('.mc-confirm'))), ui.sent(), text(ui.find('[data-at="old"]')).indexOf('以后还能换回来') < text(ui.find('[data-at="old"]')).indexOf('发布分两步')], [true, [], true], 'the question stands above the text, which may be long');
  await ui.press('恢复', '.mc-confirm');
  assert.deepEqual([ui.sent(), ui.message(), cards().length, main(ui, 'text').startsWith('发布分两步。')], [[['restore', { revision: 7, version: 1 }]], '已恢复。', 6, true]);
  await ui.press('收起', '[data-at="versions"]');
  assert.deepEqual([cards().length, ui.facts().版本], [0, '6 查看']);
});

test('an old version too long to be shown whole says so as well', async () => {
  const ui = await open('发布约定', (board) => { const { version } = board.areas.docs.parts; board.areas.docs.parts.version = (x, p) => { const a = version(x, p); a.record.cut = true; return a; }; });
  await ui.press('查看', '.ar-side');
  ui.click(ui.all('[data-at="versions"] .ar-text')[1]);
  await settle();
  assert.match(main(ui, 'old'), /太长了，只显示到这里。$/);
});

test('discussions stand with their answers, those that are done below and closed; an answer goes into its discussion', async () => {
  const ui = await open('发布约定', (board) => { board.threads.发布约定.unshift(board.threads.发布约定.pop()); }), talks = () => ui.all('[data-at="talk"] .ar-line').map(text), said = () => ui.all('[data-at="talk"] .ar-below').map(text);
  assert.deepEqual([talks().map((x) => x.replace(/ (昨天|\d+月).*?\d\d:\d\d/, '')), said().length], [['阿 阿杏 回复', '夏 夏天 已解决'], 1]);
  assert.match(said()[0], /^先放 10%，看 20 分钟错误率 10% 是不是太少了？.* 小岛助手 昨天 16:32 看了最近三次发布/);
  assert.match(ui.find('[data-at="talk"] .help-q').getAttribute('title'), /它会接着处理。.*网页端/);
  await ui.press('夏天', '[data-at="talk"]');
  assert.deepEqual([said()[1], ui.all('[data-at="talk"] [data-key="comment"]').length], ['回滚步骤的链接能不能放在最前面？', 2]);
  await ui.press('夏天', '[data-at="talk"]');
  await ui.press('回复', '[data-at="talk"]');
  await ui.type('ar-f-text', '那就先放 30%。');
  await ui.key('Enter', { meta: true });
  assert.deepEqual([ui.sent(), ui.message(), said()[0].endsWith('那就先放 30%。'), ui.sections()], [[['comment', { parent: ui.board.known('talk 1'), text: '那就先放 30%。' }]], '已回复。', true, ['讨论 2 ?']]);
});

test('a new doc and a new folder, at the top or in a folder whose visibility it has', async () => {
  const ui = await open(), { known } = ui.board;
  await ui.tap('[data-mc="ar-new"]');
  assert.deepEqual(ui.menu(), ['新文档', '新文件夹']);
  await ui.pick('新文档');
  assert.deepEqual(ui.all('.mc-create .mc-field').map((el) => el.dataset.of), ['title', 'folder', 'visibility', 'content']);
  await ui.tap('.mc-create [data-mc="ar-wide"]');
  assert.deepEqual(ui.all('.ar-spare .mc-field').map((el) => text(el.children[0])), ['这一版的说明']);
  await ui.type('ar-f-title', '灰度检查单');
  await ui.press('只有我', '.mc-create');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent().at(-1), ui.current(), ui.chips()], [['create', { title: '灰度检查单', visibility: 'private' }], '灰度检查单', ['最上层', '只有我']]);
  await of(ui, '发布');
  assert.deepEqual(ui.menu(), ['新文档', '新文件夹', '改名', '移动到…']);
  await ui.pick('新文件夹');
  await ui.type('ar-f-title', '归档');
  await ui.key('Enter');
  assert.deepEqual([ui.sent().at(-1), tree(ui).slice(1, 4), ui.current()], [['folderCreate', { folder: known('folder 发布'), visibility: 'workspace', title: '归档' }], ['1团队', '2发布', '3归档'], '灰度检查单'], 'it is shown, and the doc stays open');
  await ui.tap('[data-mc="ar-new"]');
  await ui.pick('新文档');
  await ui.type('ar-f-title', '在草稿里');
  await ui.tap('.mc-create .ar-pick');
  assert.deepEqual([ui.menu()[0], ui.menu().slice(1).sort(), ui.menu().indexOf('团队 / 发布 / 归档') - ui.menu().indexOf('团队')], ['最上层 ✓', ['团队', '团队 / 发布', '团队 / 发布 / 归档', '草稿 只有我', '设计'].sort(), 2], 'by their paths');
  await ui.pick('草稿 只有我');
  assert.deepEqual(ui.all('.mc-create .mc-field').map((el) => el.dataset.of), ['title', 'folder', 'content'], 'a folder says who sees it');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent().at(-1), ui.chips()], [['create', { title: '在草稿里', folder: known('folder 草稿') }], ['草稿', '只有我']]);
});

test('a folder is renamed and moved, but not into itself or what is in it, and never into the other tree', async () => {
  const ui = await open(), { known } = ui.board;
  await of(ui, '团队');
  await ui.pick('改名');
  assert.equal(field(ui, 'title').value, '团队');
  await ui.type('ar-f-title', '小组');
  await ui.key('Enter');
  assert.deepEqual([ui.sent().at(-1), ui.chips()[0], ui.message()], [['folderRename', { title: '小组' }], '小组 / 发布', '已改名。']);
  await of(ui, '小组');
  await ui.pick('移动到…');
  assert.deepEqual(ui.menu(), ['最上层 ✓', '设计']);
  await ui.pick('设计');
  assert.deepEqual([ui.sent().at(-1), ui.chips()[0], ui.current()], [['folderMove', { folder: known('folder 设计') }], '设计 / 小组 / 发布', '发布约定']);
});

test('a doc is renamed and moved; seen by others it stands at the top of the other tree', async () => {
  const ui = await open(), { known } = ui.board;
  await ui.press('更多', '.ar-hl');
  assert.deepEqual(ui.menu(), ['改名', '在网页打开', 'doc edit']);
  await ui.pick('改名');
  await ui.type('ar-f-title', '发布规矩');
  await ui.key('Enter');
  assert.deepEqual([ui.sent().at(-1), ui.current(), tree(ui)[3]], [['rename', { revision: 7, title: '发布规矩' }], '发布规矩', '3发布规矩']);
  await ui.chip(0);
  assert.deepEqual(ui.menu().sort(), ['最上层', '团队', '团队 / 发布 ✓', '设计'].sort());
  await ui.pick('最上层');
  assert.deepEqual([ui.sent().at(-1), ui.chips()], [['move', { folder: '' }], ['最上层', '工作区所有人']]);
  await ui.chip(0);
  await ui.pick('设计');
  assert.deepEqual(ui.sent().at(-1), ['move', { folder: known('folder 设计') }]);
  await ui.chip(1);
  await ui.pick('只有我');
  assert.deepEqual([ui.sent().at(-1), ui.chips(), tree(ui).slice(-4), ui.message().split(' | ').at(-1)], [['move', { folder: '', visibility: 'private' }], ['最上层', '只有我'], ['1草稿', '2列表改版想法', '1发布规矩', '1随手记'], '已改好，现在放在最上层。']);
});

test('typing finds names and folders, Enter the texts', async () => {
  const ui = await open();
  await ui.type('ar-query', '发布');
  assert.deepEqual([ui.rows().slice(0, 3), ui.board.took()], [['工作区 2', '发布约定 团队 / 发布', '回滚步骤 团队 / 发布'], []]);
  await ui.type('ar-query', '标签');
  assert.deepEqual(ui.rows(), ['没有匹配的', '按回车搜索正文']);
  await ui.key('Enter');
  assert.deepEqual([ui.rows().map((x) => x.split(' ')[0]), ui.rows()[0].includes('main 打标签，例如 v2.8.0'), ui.board.took()], [['发布约定', '回滚步骤'], true, ['docs/find']], 'with the words round them, without the marks');
  await ui.row('回滚步骤');
  assert.deepEqual([ui.current(), ui.chips()[0]], ['回滚步骤', '团队 / 发布']);
});

test('one too long to be shown whole says so and is not changed here', async () => {
  const ui = await open('发布约定', (board) => { const real = board.on['areaRead docs/open']; board.on['areaRead docs/open'] = (p, a) => { const r = real(p, a); if (r.record) Object.assign(r.record, { cut: true, hidden: ['content'] }); return r; }; });
  assert.equal(text(ui.find('.ar-head .mc-note')), '太长了，这里只有前面一部分。全文和修改请到网页端。');
  await ui.press('编辑', '.ar-head');
  assert.deepEqual([field(ui), ui.sent(), ui.message().length > 0], [null, [], true]);
});

test('a program with less of it, one without any, no docs yet, and in English', async () => {
  const less = await open('发布约定', (board) => { const { info } = board.areas.docs; info.reads = ['list', 'open']; info.acts = {}; });
  assert.deepEqual([less.sections(), less.all('.ar-head button').map((el) => text(el) || el.getAttribute('aria-label')), less.facts().版本, less.all('.ar-list [data-key="menu"]').length], [[], ['返回列表', '更多'], '5 查看', 0]);
  const none = await open('', (board) => { board.docs.length = 0; });
  assert.match(text(none.find('.mc-empty')), /^还没有文档/);
  const { panel } = await mount({ board: areaBoard(), page: 'agents' });
  assert.equal(panel.places().some((x) => x.key === 'docs'), false);
  const en = await open('发布约定', null, { lang: 'en' });
  assert.deepEqual([en.areas.title, tree(en)[0], en.chips()[1], en.sections()], ['Docs', 'Workspace 5', 'Everyone here', ['Discussion 2 ?']]);
});
