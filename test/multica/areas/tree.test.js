// A list that is a tree, rows with a menu of their own, and a search the program goes on with (src/multica/areas/page.js, draw.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nested } from '../../../src/multica/areas/draw.js';
import { act, areaBoard, field, id } from './fixtures/board.js';
import { makeEyes, mount, nameOf, settle, text } from './fixtures/window.js';

// Boxes with leaves in them: a box is no record.
const SIDES = { left: ['左边', 'Left'], right: ['右边', 'Right'] };
const leavesView = {
  key: 'leaves', page: 'leaves', icon: 'agent', name: ['叶子', 'Leaves'], find: ['搜索叶子', 'Search leaves'], none: ['还没有', 'None yet'],
  groups: SIDES, group: (x) => x.side, tree: { up: (x) => x.box, branch: (x) => x.kind === 'box' }, finds: { read: 'find', hint: ['按回车搜正文', 'Enter searches the text'] },
  row: (x) => ({ title: x.name, sub: x.said || x.side, menu: x.kind === 'box' && [{ sep: true }, { act: 'nothing' }, { sep: true }, { act: 'rename', names: ['name'] }, { act: 'leafCreate', with: { box: { id: x.id } } }, { sep: true }, { act: 'nothing' }, { sep: true }, { act: 'move' }, { act: 'place', names: ['box'] }, { sep: true }] }),
  head: (x) => ({ title: x.name, chips: [{ text: x.box ? '在盒子里' : '最上层' }], menu: [{ act: 'rename', names: ['name'] }] }), main: (x) => [{ id: 'text', title: ['正文', 'Text'], text: x.text }],
  add: [{ act: 'create' }, { act: 'boxCreate' }],
  fields: { name: { label: ['名称', 'Name'] }, box: { label: ['放在哪里', 'Where'], empty: ['最上层', 'Top'], from: ['leaves', (r, i, rows, x) => r.kind === 'box' && r.id !== x?.id && { id: r.id, name: r.name }] } },
  acts: { create: { label: ['新叶子', 'New leaf'], title: ['新叶子', 'New leaf'] }, boxCreate: { label: ['新盒子', 'New box'], title: ['新盒子', 'New box'] }, leafCreate: { label: ['在这里放一片', 'Put one here'], title: ['新叶子', 'New leaf'] }, rename: { label: ['改名', 'Rename'] }, move: { label: ['拿出来', 'Take out'] }, place: { label: ['放到…', 'Put into…'] } },
};
const leavesBoard = (more = []) => {
  const board = areaBoard(), row = (n, kind, name, box = 0, side = 'left') => ({ id: id(3000 + n), kind, name, box: box ? id(3000 + box) : '', side });
  const list = [row(1, 'box', '甲'), row(2, 'box', '乙', 1), row(3, 'box', '丙', 0, 'right'), row(4, 'leaf', '一', 2), row(5, 'leaf', '二', 1), row(6, 'leaf', '三'), row(7, 'leaf', '四', 3, 'left'), row(8, 'leaf', '五', 99), ...more.map((x) => row(...x))];
  const NAME = field('name', 'line', { required: true }), all = () => ({ read: 'list', ...board.rows(list) }), at = (n) => list.find((x) => x.id === n);
  const make = (kind) => (p) => { const x = { ...row(900, kind, p.values.name), box: p.values.box || '' }; list.push(x); return x; };
  board.add('leaves', { rows: list, inner: ['text'], info: { reads: ['list', 'open', 'find'], more: [{ path: 'leaf press', summary: 'Press it flat' }], acts: { create: act([NAME]), leafCreate: act([NAME, field('box', 'id')]), boxCreate: act([NAME, field('box', 'id', { clear: true })]), rename: act([NAME]), move: act(), place: act([field('box', 'id', { required: true, clear: true })]) } },
    acts: { create: (p) => { const x = make('leaf')(p); return { id: x.id, ...board.record('leaves', x) }; }, leafCreate: (p) => { const x = make('leaf')(p); return { id: x.id, ...board.record('leaves', x) }; }, boxCreate: (p) => { const x = make('box')(p); return { id: x.id, ...all() }; },
      rename: (p) => { at(p.id).name = p.values.name; return all(); }, place: (p) => { at(p.id).box = p.values.box; return all(); }, move: (p) => { for (const x of list) if (x.box === p.id) x.box = ''; return all(); } } });
  board.on['areaRead leaves/find'] = (p) => ({ ...board.rows(list.filter((x) => x.kind === 'leaf' && (p.query === '叶脉' ? ['一', '四'].includes(x.name) : false)).map((x) => ({ ...x, said: '…叶脉…' }))), at: Date.now() });
  for (const x of list) board.ids[x.name] = x.id;
  return Object.assign(board, { leaves: list });
};
const open = (options = {}) => mount({ board: leavesBoard(), page: 'leaves', views: [leavesView], ...options });
// The rows with how far in they stand, and an arrow for a branch: 1▾甲.
const tree = (ui) => ui.all('.ar-list li').map((li) => { const b = li.querySelector('.ar-row'), state = b?.getAttribute('aria-expanded'); return (li.getAttribute('aria-level') || '') + (state === 'true' ? '▾' : state === 'false' ? '▸' : '') + text(b?.querySelector('b') || li); });
const at = (ui) => text(ui.doc.activeElement.querySelector('b'));

test('each row stands behind the one it is in, at its level; one in nothing that is there stands at the top, and none is lost', () => {
  const order = (...rows) => nested(rows.map(([n, up = '']) => ({ id: n, up })), (x) => x.up).map((x) => x.level + x.id + (x.top.id === x.id ? '' : '<' + x.top.id)).join(' ');
  assert.equal(order(['b', 'a'], ['a'], ['c'], ['d', 'b'], ['e', 'a'], ['f', 'gone']), '1a 2b<a 3d<a 2e<a 1c 1f');
  assert.equal(order(['a', 'b'], ['b', 'a'], ['c', 'c'], ['d']), '1d 1a 2b<a 1c', 'two that are in each other, and one in itself');
  assert.equal(order(), '');
});

test('a tree is drawn in groups by the topmost row, with how many records there are; the first record is one that is no branch', async () => {
  const ui = await open();
  assert.deepEqual(tree(ui), ['左边 4', '1▾甲', '2▾乙', '3一', '2二', '1三', '1五', '右边 1', '1▾丙', '2四']);
  assert.deepEqual([ui.current(), ui.board.took()], ['一', ['leaves/list', 'leaves/open 一', 'info leaves']], 'a branch is not opened as a record');
  assert.deepEqual(ui.all('.ar-list small').length, 0, 'one line each');
});

test('a press on a branch closes it with all below it, the record stays, and one that is chosen elsewhere is uncovered', async () => {
  const ui = await open();
  ui.board.took();
  await ui.tap('.ar-row[data-mc="ar-fold"]');
  assert.deepEqual([tree(ui).slice(0, 4), ui.current(), nameOf(ui.doc.activeElement).split(' ')[0]], [['左边 4', '1▸甲', '1三', '1五'], '一', 'ar-fold']);
  ui.areas.open('leaves', ui.board.known('一'));
  await settle();
  assert.deepEqual([tree(ui).slice(0, 4), ui.board.took().length], [['左边 4', '1▾甲', '2▾乙', '3一'], 0]);
});

test('of a long tree the branches begin closed, but for those above the record on show', async () => {
  const many = Array.from({ length: 70 }, (_, i) => [100 + i, 'leaf', '很多 ' + i, 3, 'left']);
  const ui = await open({ board: leavesBoard(many) });
  assert.deepEqual([tree(ui), ui.current()], [['左边 4', '1▸甲', '1三', '1五', '右边 71', '1▸丙'], '三']);
  const eyes = makeEyes();
  eyes.sees = (el) => el.dataset.near === undefined;
  const far = await mount({ board: leavesBoard(many), page: '', views: [leavesView], eyes });
  far.areas.open('leaves', far.board.leaves.at(-1).id);
  await settle();
  assert.deepEqual([far.current(), far.all('.ar-row').length, far.all('.ar-near').length], ['很多 69', 60, 1], 'sixty rows first, as in every list');
});

test('the arrow keys go along a tree, open and close it, and lead in and out', async () => {
  const ui = await open(), go = async (...keys) => { const out = []; for (const key of keys) { await ui.key(key); out.push(at(ui)); } return out; };
  ui.all('.ar-row')[0].focus();
  assert.deepEqual(await go('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'), ['乙', '一', '一', '乙', '乙', '甲', '甲']);
  assert.deepEqual(tree(ui).slice(0, 2), ['左边 4', '1▸甲']);
  assert.deepEqual([await go('ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'End', 'Home'), ui.board.took().filter((x) => x.startsWith('leaves/open')).length], [['甲', '乙', '乙', '一', '四', '甲'], 1], 'going along opens no record');
  assert.deepEqual([await go('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight')].flat().slice(-2), ['三', '三'], 'one at the top leads nowhere');
  await go('Home');
  assert.deepEqual(ui.all('.ar-list button').filter((el) => el.tabIndex === 0 && el.dataset.mc !== 'ar-fold').map(nameOf).concat(ui.all('.ar-row').filter((el) => el.tabIndex === 0).map((el) => text(el))), ['ar-do menu', '甲'], 'Tab stops at one row and its menu');
});

test('a row has a menu of its own: about that row, whatever is on show, and without the commands of the record', async () => {
  const ui = await open();
  ui.board.took();
  const more = async (name) => { const li = ui.all('.ar-list li').find((el) => text(el.querySelector('b')) === name); ui.click(li.querySelector('.ar-dots')); await settle(); };
  await more('丙');
  assert.deepEqual([ui.menu(), ui.all('.mc-pop .mc-menu-sep').length], [['改名', '在这里放一片', '拿出来', '放到…'], 1], 'a line divides it, but none stands at an edge or beside another');
  await ui.pick('改名');
  assert.equal(ui.find('[data-field="ar-f-name"]').value, '丙', 'its own value, not that of the record');
  await ui.type('ar-f-name', '丁');
  await ui.key('Enter');
  assert.deepEqual([ui.sent(), tree(ui).at(-2), ui.current(), ui.board.took()], [[['rename', { name: '丁' }]], '1▾丁', '一', ['do leaves/rename 丙']], 'the answer was the list, and nothing is read again');
  await more('甲');
  await ui.pick('在这里放一片');
  await ui.type('ar-f-name', '六');
  await ui.press('新建', '.mc-pop');
  assert.deepEqual([ui.sent().at(-1), ui.current(), tree(ui).includes('2六')], [['leafCreate', { box: ui.board.known('甲'), name: '六' }], '六', true]);
  await ui.press('更多', '.ar-hl');
  assert.deepEqual(ui.menu(), ['改名', 'leaf press'], 'the record has the program\'s other commands');
});

test('a branch that was made is shown where it stands, with the record still open; what a new list says of the record is taken over', async () => {
  const ui = await open();
  await ui.tap('[data-mc="ar-new"]');
  assert.deepEqual(ui.menu(), ['新叶子', '新盒子']);
  await ui.pick('新盒子');
  await ui.type('ar-f-name', '新的');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.current(), at(ui), tree(ui).includes('1▾新的')], ['一', '新的', true]);
  ui.board.took();
  assert.deepEqual(ui.text('.mc-statebar .mc-pill'), ['在盒子里']);
  const li = ui.all('.ar-list li').find((el) => text(el.querySelector('b')) === '乙');
  ui.click(li.querySelector('.ar-dots'));
  await settle();
  await ui.pick('拿出来');
  assert.deepEqual([ui.text('.mc-statebar .mc-pill'), ui.board.took(), text(ui.section('正文')).slice(0, 2)], [['最上层'], ['do leaves/move 乙'], '正文'], 'without reading it again');
});

test('what can be chosen goes by the row it is for, and nowhere is a place as well', async () => {
  const ui = await open(), more = async (name) => { const li = ui.all('.ar-list li').find((el) => text(el.querySelector('b')) === name); ui.click(li.querySelector('.ar-dots')); await settle(); await ui.pick('放到…'); };
  await more('丙');
  assert.deepEqual(ui.menu(), ['最上层 ✓', '甲', '乙'], 'not into itself');
  await ui.pick('甲');
  assert.deepEqual([ui.sent().at(-1), tree(ui).includes('2▾丙')], [['place', { box: ui.board.known('甲') }], true]);
  await more('丙');
  assert.deepEqual(ui.menu(), ['最上层', '甲 ✓', '乙']);
  await ui.pick('最上层');
  assert.deepEqual([ui.sent().at(-1), tree(ui).includes('1▾丙')], [['place', { box: '' }], true], 'a value that is needed may be nothing when the program takes that');
  await ui.tap('[data-mc="ar-new"]');
  await ui.pick('新盒子');
  assert.deepEqual(ui.text('.mc-create .ar-pick'), ['最上层'], 'said in a form as well');
  await ui.tap('.mc-create .ar-pick');
  assert.deepEqual(ui.menu(), ['最上层 ✓', '甲', '乙', '丙'], 'for a new one there is no row');
});

test('typing finds records by name, without the tree; Enter has the program search, until the words change', async () => {
  const ui = await open();
  ui.board.took();
  await ui.type('ar-query', '一');
  assert.deepEqual([tree(ui), ui.board.took()], [['左边 1', '一', '按回车搜正文'], []]);
  await ui.type('ar-query', '甲');
  assert.deepEqual(tree(ui), ['没有匹配的', '按回车搜正文'], 'a branch is no record');
  await ui.type('ar-query', '叶脉');
  await ui.key('Enter');
  assert.deepEqual([ui.board.asked.at(-1)[1].query, tree(ui), ui.text('.ar-list small'), ui.at()], ['叶脉', ['一', '四'], ['…叶脉…', '…叶脉…'], 'ar-query']);
  await ui.key('Enter');
  assert.equal(at(ui), '一', 'a second Enter goes to what was found');
  await ui.row('四');
  assert.deepEqual([ui.current(), ui.all('[aria-current="true"]').map((el) => text(el.querySelector('b')))], ['四', ['四']]);
  ui.board.took();
  await ui.type('ar-query', '叶');
  assert.deepEqual(tree(ui), ['没有匹配的', '按回车搜正文']);
  await ui.type('ar-query', '叶脉');
  assert.deepEqual([tree(ui), ui.board.took()], [['一', '四'], []], 'the same words find it again without asking');
  await ui.tap('[data-mc="ar-clear-query"]');
  assert.deepEqual([tree(ui).length, ui.board.took()], [10, []], 'the tree was never let go');
});

test('a search that finds nothing, one that fails, and a program that cannot search', async () => {
  const ui = await open(), find = async (words) => { await ui.type('ar-query', words); await ui.key('Enter'); };
  await find('没有的');
  assert.deepEqual(tree(ui), ['没有找到']);
  ui.board.on['areaRead leaves/find'] = { ok: false, error: 'TIMEOUT' };
  await find('叶脉');
  assert.match(tree(ui).join(), /等待超时.*重试/);
  ui.board.on['areaRead leaves/find'] = () => ({ ...ui.board.rows([ui.board.leaves[3]]), cut: true, at: 1 });
  await ui.press('重试', '.ar-list');
  assert.deepEqual(tree(ui), ['一', '只显示前 1 个']);
  const board = leavesBoard();
  board.areas.leaves.info.reads.pop();
  const plain = await open({ board });
  await plain.type('ar-query', '一');
  await plain.key('Enter');
  assert.deepEqual([tree(plain), at(plain)], [['左边 1', '一'], '一'], 'Enter goes to the first row there');
});
