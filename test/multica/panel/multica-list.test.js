// The list of issues as somebody uses it: searched as one types over the whole workspace, narrowed by filters the program
// makes a list by, read on as one scrolls, with numbers that claim no more than was read, and drawn in portions. The board
// is made up and answers like the service; time and what is in sight are the test's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../helpers/minidom.js';
import { columns, makeEyes, settle, text } from '../areas/fixtures/window.js';
import { framed } from './framed.js';

const U = (n) => '0e0e0e0e-0000-4000-8000-' + String(n).padStart(12, '0');
const HOME = U(901), GARDEN = U(902), names = { [HOME]: '小屋', [GARDEN]: '花园' };
const row = (n, more = {}) => ({ id: U(n), key: 'LAB-' + n, title: '台灯 ' + n, status: 'todo', priority: 'medium', project: '', projectId: HOME, mine: true, updated: '2026-03-01T00:00:00Z', ...more });
const rows = (count, from = 1, more = {}) => Array.from({ length: count }, (_, i) => row(from + i, more));
const caps = { list: true, browse: true, search: true, get: true, comments: true, directory: true };

/**
 * A board behind the service. `mine` and `all` are its lists, `takes` the filters its program has, `total`: whether it says
 * how many there are, `finds`: what a search looks through besides the title, `closed`: whether it looks at finished ones.
 */
function program({ mine = [], all = mine, takes = ['status', 'priority', 'project'], total = true, closed = true, capabilities = {} } = {}) {
  const b = { mine, all, takes, asked: [], on: {}, waiting: {} };
  const connection = { id: 'c1', name: '小岛', workspace: '小岛工作室', user: '林橙', web: 'https://board.example.test', api: 'https://api.example.test', profile: null, capabilities: { ...caps, ...capabilities } };
  const answers = {
    state: () => ({ enabled: true, active: 'c1', connections: [connection], bindings: [] }),
    list(p) {
      const done = (r) => ['done', 'cancelled'].includes(r.status), size = p.offset || p.more ? 50 : 20;
      const found = (p.scope ? b.all : b.mine).filter((r) => (!p.status || (p.status === 'open' ? !done(r) : p.status.includes(r.status))) && (!p.priority || r.priority === p.priority) && (!p.project || r.projectId === p.project));
      const part = found.slice(p.offset, p.offset + size), hasMore = p.offset + size < found.length;
      return { items: part, hasMore, nextOffset: p.offset + part.length, ...(hasMore && total && { total: found.length }), ...(b.takes && { filters: b.takes }) };
    },
    search(p) {
      const found = b.all.filter((r) => (closed || !['done', 'cancelled'].includes(r.status)) && [r.key, r.title, r.said].join(' ').toLowerCase().includes(p.query.toLowerCase())), size = p.more ? 50 : 20;
      return { items: found.slice(0, size), closed, ...(found.length > size && { truncated: true, ...(total && { total: found.length }) }) };
    },
    detail: (p) => ({ issue: { ...b.all.find((r) => r.id === p.issueId), body: '正文', facts: {} }, comments: [] }),
    directory: () => ({ members: [], agents: [], squads: [], labels: [], properties: [], projects: Object.entries(names).map(([id, name]) => ({ id, name })) }),
  };
  b.request = async (op, p) => {
    if (!['state', 'extensionIssue', 'areaInfo'].includes(op)) b.asked.push([op, p]);
    if (b.waiting[op]) await b.waiting[op];
    const answer = b.on[op]?.(p) || answers[op]?.(p);
    return structuredClone(answer ? { ok: true, ...answer } : { ok: false, error: 'UNSUPPORTED' });
  };
  // What was asked since the last look, a few words each.
  b.took = () => b.asked.splice(0).map(([op, { connectionId, preferCache, closed: finished, ...p }]) => (op === 'search' ? p.query + (p.more ? ' more' : '') : op === 'list' ? JSON.stringify(p) : op));
  // Answers to `op` wait until the function this returns is called.
  b.hold = (op) => {
    let go;
    b.waiting[op] = new Promise((resolve) => { go = resolve; });
    return async () => { delete b.waiting[op]; go(); await settle(); };
  };
  return b;
}
const page = (offset, more = {}) => JSON.stringify({ offset, ...more });

async function open(t, board, { eyes = null, lang = 'zh' } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-03-02T00:00:00Z') });
  const ui = openPage();
  if (eyes) ui.win.IntersectionObserver = eyes.Observer;
  const { root, panel } = framed(ui.doc, { lang, request: board.request });
  const all = (sel) => root.querySelectorAll(sel), find = (sel) => all(sel)[0] || null;
  const pass = async (ms = 1) => { t.mock.timers.tick(ms); await settle(); };
  Object.assign(ui, { board, panel, root, all, find, pass,
    // The issues on show in their order, a group by its name and number, with 「其他人的任务」 before those.
    list: () => find('.mc-list').children.map((el) => (el.matches('.mc-item') ? text(el.querySelector('.mc-key')) : el.matches('.mc-group-h') ? '[' + text(el) + ']' : text(el))),
    keys: () => all('.mc-item .mc-key').map(text), said: () => text(find('.mc-said')), tab: () => text(find('.mc-seg-bar [data-mc="issues"]')),
    // One key after another, with a moment between them.
    async type(words, init) {
      const field = find('[data-field="query"]');
      field.focus();
      field.select();
      ui.put(field, words, init);
      await settle();
    },
    async tap(sel) { const el = find(sel); if (!el) throw new Error('nothing to press: ' + sel); ui.click(el); await settle(); },
    async filter(key, name) {
      await ui.tap(`[data-mc="filter"][data-key="${key}"]`);
      const item = all('.mc-pop [data-mc="menu-pick"]').find((el) => text(el.querySelector('.mc-opt-label')) === name);
      if (!item) throw new Error(`no ${name} among ${ui.menu().join(', ')}`);
      ui.click(item);
      await settle();
      await pass();
    },
    menu: () => all('.mc-pop .mc-opt-label').map(text),
  });
  await panel.open();
  await settle();
  await pass();
  return ui;
}
// Eyes that see the end of the list only when the test says so: `glance` once, as when somebody scrolls there and more
// rows come in.
const eyesOn = () => {
  const eyes = makeEyes();
  eyes.sees = () => false;
  eyes.glance = async () => {
    let seen = 0;
    await eyes.look(() => !seen++);
  };
  return eyes;
};

// ── Its box, and the keys to it ──

/** The box of a narrow bar, the list in front of the issue, the words, and where the focus is. */
const searching = ({ panel, doc }) => [panel.finder.out, panel.root.classList.contains('mc-finding'), panel.board.query, doc.activeElement.dataset.field || doc.activeElement.dataset.mc || ''];

test('⌘F and Ctrl+F open the search over the issue one reads; closed, the issue is there again; one that was found takes its place', async (t) => {
  const ui = await open(t, program({ mine: [row(1), row(2, { title: '窗帘' })] })), { panel, doc } = ui, seen = () => searching(ui);
  await ui.tap('.mc-item');
  ui.find('[data-mc="copy-id"]').focus();
  assert.equal(ui.press('f', { ctrl: true }).defaultPrevented, true);
  assert.deepEqual(seen(), [true, true, '', 'query']);
  assert.equal(panel.back(), true);
  assert.deepEqual([...seen(), panel.detail.issue.key], [false, false, '', 'copy-id', 'LAB-1']);
  ui.press('f', { meta: true });
  await ui.type('窗');
  assert.deepEqual([seen(), ui.keys()], [[true, true, '窗', 'query'], ['LAB-2']]);
  await ui.tap('.mc-item');
  assert.deepEqual([...seen().slice(0, 3), panel.detail.issue.key], [false, false, '窗', 'LAB-2']);
  // On the way back the words are there, and the box that closes them.
  panel.back();
  assert.deepEqual([seen(), ui.keys()], [[true, false, '窗', 'detail'], ['LAB-2']]);
  await ui.type('');
  panel.render('keep', false);
  assert.deepEqual(seen(), [true, false, '', 'query'], 'erased, it is there for other words, whatever comes in meanwhile');
  await ui.type('窗');
  await ui.tap('[data-mc="find-end"]');
  assert.deepEqual([seen(), ui.keys().length], [[false, false, '', 'find'], 2]);
  // The button and the key open it and close it. A press beside it does not.
  await ui.tap('[data-mc="find"]');
  await ui.type('灯');
  ui.fire(ui.find('.mc-list'), 'pointerdown', { button: 0 });
  assert.deepEqual(seen(), [true, false, '灯', 'query']);
  ui.press('f', { meta: true });
  await settle();
  assert.deepEqual(seen(), [false, false, '', 'find']);
  await ui.tap('[data-mc="find"]');
  await ui.tap('[data-mc="find"]');
  assert.deepEqual(seen(), [false, false, '', 'find']);
  await ui.tap('.mc-item');
  ui.press('f', { meta: true });
  panel.close();
  assert.equal([panel.root, ui.root.children[0]].filter((el) => /mc-find/.test(el.className)).length, 0, 'nothing of it stays on the elements of the window');
  assert.equal(ui.press('f', { meta: true }).defaultPrevented, false);
  assert.ok(!doc.listeners.some((x) => x.type === 'keydown'));
});

test('searched from an issue somebody was reading, it is there again at the same place, whatever was typed', async (t) => {
  const ui = columns(await open(t, program({ mine: [row(1), row(2, { title: '窗帘' })] })), t), { panel } = ui, issue = () => ui.find('[data-mc-scroll="issue"]');
  await ui.tap('.mc-item');
  for (const words of ['', '窗', '没有的']) {
    issue().scrollTop = 40;
    ui.press('f', { meta: true });
    assert.deepEqual([issue().shows, panel.finder.list()?.shows], [false, true], 'the list is in front, and the box makes room there');
    if (words) await ui.type(words);
    await ui.tap('[data-mc="find-end"]');
    assert.deepEqual([issue().shows, issue().scrollTop, panel.finder.list()], [true, 40, undefined], words);
  }
});

// Where the bar has room for the field, no box says that somebody searches: the list is in front for the words alone.
for (const [where, look] of [['in one column', { field: true }], ['beside a folded list', { folded: true }]]) {
  test(`${where} what is typed over an issue brings the list, and without words the issue is there at the same place`, async (t) => {
    const ui = columns(await open(t, program({ mine: [row(1), row(2, { title: '窗帘' })] })), t, look), { panel } = ui, { field } = panel.finder;
    if (look.folded) panel.toggleList(true);
    const list = () => ui.find('.mc-master .mc-scroll'), issue = () => ui.find('[data-mc-scroll="issue"]');
    const seen = () => [list().shows, panel.detail?.issue.key, issue()?.shows && issue().scrollTop];
    list().scrollTop = 30;
    await ui.tap('.mc-item');
    issue().scrollTop = 40;
    assert.deepEqual(seen(), [false, 'LAB-1', 40]);
    ui.press('f', { meta: true });
    assert.deepEqual([seen(), ui.doc.activeElement === field], [[false, 'LAB-1', 40], true], 'nothing is typed yet');
    await ui.type('chuang', { isComposing: true });
    assert.deepEqual(seen(), [false, 'LAB-1', 40], 'and half a word is none');
    const found = async () => {
      await ui.type('窗');
      await ui.pass(300);
      assert.deepEqual([list().shows, list().scrollTop, panel.detail?.issue.key, ui.keys()], [true, 0, 'LAB-1', ['LAB-2']]);
      list().scrollTop = 10;
    };
    for (const [way, end] of [['emptied by hand', () => ui.type('')], ['by its button', () => ui.tap('[data-mc="clear-query"]')], ['by Escape', () => panel.back()], ['by Escape in the list', () => { ui.find('.mc-item').focus(); panel.back(); }]]) {
      await found();
      await end();
      assert.deepEqual([seen(), panel.board.query], [[false, 'LAB-1', 40], ''], way);
      if (panel.finder.on) assert.equal(panel.back(), true, 'without words, Escape ends the search and leaves the issue alone');
      assert.deepEqual([seen(), panel.finder.on], [[false, 'LAB-1', 40], false], way);
    }
    // One that was found takes its place, from its beginning. What is typed over that one brings the list again.
    await found();
    await ui.tap('.mc-item');
    assert.deepEqual(seen(), [false, 'LAB-2', 0]);
    await ui.type('灯');
    await ui.pass(300);
    assert.deepEqual([list().shows, ui.keys(), panel.detail.issue.key], [true, ['LAB-1'], 'LAB-2']);
    await ui.type('');
    if (look.folded) panel.toggleList(false);
    else assert.equal(panel.back() && panel.back(), true);
    assert.deepEqual([list().shows, list().scrollTop, ui.keys().length], [true, 30, 2], 'and the list is where it was left');
  });
}

test('folding the list while it shows what was found puts it away', async (t) => {
  const ui = columns(await open(t, program({ mine: [row(1), row(2, { title: '窗帘' })] })), t, { folded: true }), { panel } = ui, list = () => ui.find('.mc-master .mc-scroll');
  await ui.tap('.mc-item');
  await ui.type('窗');
  await ui.tap('[data-mc="list-toggle"]');
  assert.deepEqual([list().shows, panel.detail.issue.key, panel.board.query], [false, 'LAB-1', '窗']);
  await ui.type('窗帘');
  assert.equal(list().shows, true, 'other words bring it again');
});

test('beside an issue the search stands in the bar: Escape in it ends the search first, then leaves the issue', async (t) => {
  const ui = await open(t, program({ mine: [row(1), row(2, { title: '窗帘' })] })), { panel } = ui;
  Object.defineProperty(panel.finder, 'narrow', { value: false });
  await ui.tap('.mc-item');
  ui.press('f', { meta: true });
  await ui.type('窗');
  assert.equal(panel.finder.out, false);
  ui.press('f', { meta: true });
  assert.deepEqual([panel.board.query, ui.find('[data-field="query"]').selected], ['窗', [0, 1]], 'again: to type other words');
  panel.back();
  assert.deepEqual([panel.board.query, !!panel.detail], ['', true]);
  panel.back();
  assert.equal(panel.detail, null);
});

test('a page without a search leads to the one of the issues, and none opens under a window', async (t) => {
  const ui = await open(t, program({ mine: [row(1)], capabilities: { create: true } })), { panel } = ui;
  await ui.tap('[data-mc="links"]');
  assert.equal(panel.finder.field, null);
  ui.press('f', { meta: true });
  assert.deepEqual([panel.page, ...searching(ui)], ['issues', true, false, '', 'query']);
  await ui.type('灯');
  await ui.tap('[data-mc="create"]');
  assert.deepEqual([!!ui.find('.mc-create'), ...searching(ui).slice(0, 3)], [true, false, false, '灯'], 'the box is not in the way of the sheet');
  assert.equal(ui.press('f', { meta: true }).defaultPrevented, false);
  assert.equal(searching(ui)[3] === 'query', false);
  panel.back();
  await settle();
  assert.deepEqual([ui.find('.mc-create'), ...searching(ui).slice(0, 3)], [null, true, false, '灯']);
});

test('the arrow keys go from the search to what it found, along it, and back', async (t) => {
  const ui = await open(t, program({ mine: [row(1), row(2), row(3)] })), at = () => ui.doc.activeElement.dataset.i ?? ui.doc.activeElement.dataset.field;
  ui.press('f', { meta: true });
  const went = (...keys) => keys.map((key) => { ui.press(key); return at(); });
  assert.deepEqual(went('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp'), ['0', '1', '2', '2', '1', '0', 'query', 'query']);
  ui.press('ArrowDown', { shift: true });
  assert.equal(at(), 'query', 'only by itself');
});

// ── Searched as one types ──

test('what one types shows among the rows that are there at once, and is searched for in the whole workspace after a pause', async (t) => {
  const mine = [row(1, { title: '台灯的开关' }), row(2, { title: '窗帘' })];
  const board = program({ mine, all: [...mine, row(3, { title: '台灯太亮', mine: false, status: 'done' }), row(4, { title: '书架', said: '放一盏台灯', mine: false, status: 'in_progress' })] });
  const ui = await open(t, board);
  board.took();
  const field = ui.find('[data-field="query"]');
  await ui.type('台灯');
  assert.deepEqual([ui.keys(), ui.said(), board.took()], [['LAB-1'], '正在搜索整个工作区…', []]);
  await ui.pass(300);
  assert.deepEqual(board.took(), [], 'not before the pause is over');
  await ui.pass(60);
  assert.deepEqual(board.took(), ['台灯']);
  assert.deepEqual(ui.list(), ['[待办 1]', 'LAB-1', '其他人的任务', '[进行中 1]', 'LAB-4', '[已完成 1]', 'LAB-3'], 'once each, finished ones under their state, and one\'s own first');
  assert.equal(ui.said(), '整个工作区找到 3 个');
  assert.equal(ui.find('[data-field="query"]') === field && ui.doc.activeElement === field, true, 'the field one types in stays the element it is');
  await ui.tap('[data-mc="workspace"]');
  assert.deepEqual(ui.list(), ['[进行中 1]', 'LAB-4', '[待办 1]', 'LAB-1', '[已完成 1]', 'LAB-3'], 'all together under 「全部」');
  await ui.tap('[data-mc="clear-query"]');
  assert.deepEqual([ui.keys(), ui.said()], [['LAB-4', 'LAB-1', 'LAB-2'], ''], 'and the list as it is without words');
});

test('words are searched for only when the input method is done with them, a letter only when Enter is pressed', async (t) => {
  const board = program({ mine: [row(1)] }), ui = await open(t, board);
  board.took();
  await ui.type('tai', { isComposing: true });
  await ui.pass(1000);
  assert.deepEqual([board.took(), ui.keys()], [[], ['LAB-1']], 'the list is not narrowed by half a word either');
  await ui.type('台');
  ui.fire(ui.find('[data-field="query"]'), 'compositionend');
  await ui.pass(200);
  // The next word is begun before the pause is over.
  await ui.type('台de', { isComposing: true });
  await ui.pass(1000);
  assert.deepEqual(board.took(), []);
  await ui.type('台灯');
  ui.fire(ui.find('[data-field="query"]'), 'compositionend');
  await ui.pass(350);
  assert.deepEqual(board.took(), ['台灯'], 'one character of another script is a word: asked for as soon as it stays');
  await ui.type('l');
  await ui.pass(1000);
  assert.deepEqual([board.took(), ui.said(), ui.keys()], [[], '只找了已读到的 1 个，回车搜索整个工作区', ['LAB-1']]);
  ui.press('Enter');
  await settle();
  assert.deepEqual([board.took(), ui.said()], [['l'], '整个工作区找到 1 个']);
  for (const words of ['7', '灯']) {
    await ui.type(words);
    await ui.pass(350);
    assert.deepEqual(board.took(), [words]);
  }
  await ui.type('-7');
  await ui.pass(1000);
  assert.deepEqual(board.took(), [], 'what the program would take for an option is never sent');
  ui.press('Enter');
  assert.match(ui.find('.mc-query-error').textContent, /短横线/);
});

test('a word being composed stays whole when the saved views come and the bar is drawn again', async (t) => {
  const board = program({ mine: [row(1), row(2, { title: '窗帘' })] });
  board.on.areaInfo = () => ({ areas: ['views'] });
  board.on.areaRead = () => ({ rows: [{ id: U(700), name: '没修的问题', scope: 'workspace' }], total: 1 });
  const come = board.hold('areaRead'), ui = await open(t, board), field = ui.find('[data-field="query"]');
  await ui.type('tai', { isComposing: true });
  field.setSelectionRange = () => assert.fail('the caret belongs to the input method');
  await come();
  assert.ok(ui.find('.mc-seg-bar [data-mc="view"]'));
  assert.equal(ui.find('[data-field="query"]') === field && ui.doc.activeElement === field, true, 'the field stays the element it is');
  assert.equal(field.value, 'tai');
  await ui.type('台灯');
  ui.fire(field, 'compositionend');
  assert.deepEqual(ui.keys(), ['LAB-1']);
  ui.panel.render('keep', false);
  assert.deepEqual([field.value, ui.find('.mc-query-clear').hidden, ui.doc.activeElement === field], ['台灯', false, true]);
});

test('what is found is looked at from its beginning, and the list after that where it was left', async (t) => {
  const board = program({ mine: rows(30) }), ui = await open(t, board), place = () => ui.find('.mc-master .mc-scroll').scrollTop, scroll = (top) => { ui.find('.mc-master .mc-scroll').scrollTop = top; };
  scroll(500);
  await ui.type('台');
  await ui.pass(350);
  assert.equal(place(), 0);
  scroll(300);
  await ui.tap('.mc-item');
  assert.equal(place(), 300, 'an issue beside it moves nothing');
  await ui.type('台灯');
  assert.equal(place(), 0, 'other words find other issues');
  scroll(200);
  await ui.tap('[data-mc="workspace"]');
  assert.equal(place(), 0, 'and so does another tab, in another order');
  await ui.tap('[data-mc="issues"]');
  await ui.tap('[data-mc="clear-query"]');
  assert.equal(place(), 500);
  await ui.type('灯');
  scroll(100);
  await ui.type('');
  assert.equal(place(), 500, 'erased as well');
});

test('Enter does not wait, the latest words win, and what was found stays until there is something newer', async (t) => {
  const board = program({ mine: [], all: [row(1, { title: '书', said: '灯罩' }), row(2, { title: '灯泡' }), row(3, { title: '灯绳' })] }), ui = await open(t, board);
  board.took();
  await ui.type('灯罩');
  ui.press('Enter');
  await settle();
  assert.deepEqual([board.took(), ui.keys()], [['灯罩'], ['LAB-1']]);
  const go = board.hold('search');
  await ui.type('灯');
  await ui.pass(350);
  assert.deepEqual([ui.keys(), ui.said(), board.took()], [['LAB-1'], '正在搜索整个工作区…', ['灯']], 'found by a comment for the words before, and still there');
  await ui.type('灯泡');
  await ui.pass(350);
  await ui.type('灯绳');
  await ui.pass(350);
  assert.deepEqual(board.took(), ['灯泡', '灯绳'], 'each is sent as its turn comes; the service runs one at a time and only the last');
  await go();
  assert.deepEqual([ui.keys(), ui.said()], [['LAB-3'], '整个工作区找到 1 个']);
  ui.press('Enter');
  await ui.pass(1000);
  assert.deepEqual(board.took(), [], 'nothing is asked for that is on show');
});

test('words that were answered within the last minute are not asked for again', async (t) => {
  const board = program({ mine: [], all: [row(1, { title: '灯泡' }), row(2, { title: '灯绳' })] }), ui = await open(t, board);
  for (const words of ['灯泡', '灯绳']) {
    await ui.type(words);
    await ui.pass(350);
  }
  board.took();
  await ui.type('灯泡');
  assert.deepEqual([ui.keys(), ui.said()], [['LAB-1'], '整个工作区找到 1 个'], 'there at once');
  await ui.pass(1000);
  assert.deepEqual(board.took(), []);
  await ui.pass(60000);
  assert.deepEqual([ui.keys(), board.took()], [['LAB-1'], []], 'what is on show stays, nothing is asked by the clock');
  await ui.type('灯绳');
  await ui.pass(350);
  assert.deepEqual(board.took(), ['灯绳']);
  await ui.tap('.mc-listfoot [data-mc="list"]');
  assert.deepEqual(board.took(), ['灯绳'], '「刷新」 asks for the words again');
});

test('the line says what was looked through: nothing found, more than is shown, no finished ones, a search that failed', async (t) => {
  const board = program({ mine: [], all: rows(46) }), ui = await open(t, board);
  await ui.type('没有的');
  await ui.pass(350);
  assert.equal(ui.said(), '搜过整个工作区');
  assert.match(text(ui.find('.mc-list')), /没有找到 标题、描述和评论里都没有。/);
  await ui.type('台灯');
  await ui.pass(350);
  assert.deepEqual([ui.keys().length, ui.said(), ui.list()[0]], [20, '整个工作区找到 46 个，这里是前 20 个', '[待办 20+]']);
  // Where nothing tells what is in sight, a button brings the others.
  await ui.tap('[data-mc="next"]');
  assert.deepEqual([ui.keys().length, ui.said(), ui.list()[0], ui.find('[data-mc="next"]')], [46, '整个工作区找到 46 个', '[待办 46]', null]);
  board.on.search = () => ({ items: rows(20), truncated: true, closed: false });
  await ui.type('LAB');
  await ui.pass(350);
  assert.equal(ui.said(), '整个工作区里先找到这 46 个，还有更多。不含已完成的', 'with those that were read before and have the words as well');
  board.on.search = () => ({ ok: false, error: 'TIMEOUT' });
  await ui.type('台灯 1');
  await ui.pass(350);
  assert.equal(ui.said(), '没能搜索整个工作区，只找了已读到的 46 个。等待超时，请稍后再试。 重试');
  assert.equal(ui.keys()[0], 'LAB-1', 'what is there is looked through all the same');
  board.took();
  await ui.pass(60000);
  assert.deepEqual(board.took(), [], 'it is not tried again by itself');
  delete board.on.search;
  await ui.tap('.mc-said [data-mc="search"]');
  assert.equal(board.took().length, 1);
  assert.match(ui.said(), /^整个工作区找到/);
});

test('what else was found comes as one scrolls there, once; when it does not come, a button says why', async (t) => {
  const eyes = eyesOn(), board = program({ mine: [], all: rows(120) }), ui = await open(t, board, { eyes });
  await ui.type('台灯');
  await ui.pass(350);
  assert.deepEqual([ui.keys().length, ui.list().at(-1)], [20, '正在读取更多…']);
  board.took();
  board.on.search = () => ({ ok: false, error: 'TIMEOUT' });
  await eyes.look(() => true);
  await eyes.look();
  assert.deepEqual([board.took(), ui.keys().length, ui.list().at(-1), ui.said()], [['台灯 more'], 20, '等待超时，请稍后再试。 加载更多', '整个工作区找到 120 个，这里是前 20 个']);
  delete board.on.search;
  eyes.sees = () => false;
  await ui.tap('[data-mc="next"]');
  assert.deepEqual([board.took(), ui.keys().length, ui.doc.activeElement.dataset.i], [['台灯 more'], 50, '20'], 'the focus goes to the first row that came');
  assert.deepEqual([ui.said(), ui.find('.mc-total')], ['整个工作区找到 120 个，这里是前 50 个', null], 'the program finds no more at once');
  await eyes.look(() => true);
  assert.deepEqual(board.took(), []);
  // The field is cleared while the others are read, and they do not come.
  eyes.sees = () => false;
  await ui.type('LAB');
  await ui.pass(350);
  const go = board.hold('search');
  board.on.search = () => ({ ok: false, error: 'TIMEOUT' });
  await eyes.look(() => true);
  await ui.tap('[data-mc="clear-query"]');
  await go();
  assert.deepEqual([ui.panel.busy, ui.said(), ui.find('[data-mc="next"]')], [null, '', null]);
});

test('a program that cannot search leaves the issues that were read, and says how many those are', async (t) => {
  const board = program({ mine: rows(3), capabilities: { search: false } }), ui = await open(t, board);
  board.took();
  await ui.type('台灯 2');
  await ui.pass(1000);
  ui.press('Enter');
  await ui.pass(1000);
  assert.deepEqual([ui.keys(), ui.said(), board.took()], [['LAB-2'], '这个 CLI 不能搜索，只找了已读到的 3 个', []]);
  await ui.type('书架');
  assert.match(text(ui.find('.mc-list')), /已读到的任务里没有/);
  assert.equal(ui.find('[data-field="query"]').getAttribute('placeholder'), '筛选编号、标题');
});

test('an issue that is open stays open while one searches, and a click on a row goes before a search under way', async (t) => {
  const board = program({ mine: rows(3) }), ui = await open(t, board);
  await ui.tap('.mc-item');
  await ui.pass();
  const body = ui.find('.mc-detail .mc-markdown');
  board.took();
  const go = board.hold('search');
  await ui.type('台灯');
  await ui.pass(350);
  assert.equal(ui.panel.held, false, 'a search holds nobody up');
  await ui.tap('.mc-item[data-i="1"]');
  assert.deepEqual([board.took(), text(ui.find('.mc-detail .mc-title'))], [['台灯', 'detail', '台灯'], '台灯 2'], 'and the search is taken up again after it');
  await go();
  assert.equal(ui.said(), '整个工作区找到 3 个');
  assert.equal(body.isConnected, false);
  const shown = ui.find('.mc-detail .mc-markdown');
  await ui.type('台灯 3');
  await ui.pass(350);
  assert.deepEqual([ui.find('.mc-detail .mc-markdown') === shown, ui.keys()], [true, ['LAB-3']], 'the issue beside the list is not touched');
});

// ── Filters ──

test('a filter is asked of the program, so that the list is complete; what is known shows until it is there', async (t) => {
  const all = [...rows(30, 1, { status: 'done' }), ...rows(25, 50, { status: 'in_review' }), row(90, { status: 'blocked' })];
  const board = program({ mine: [], all }), ui = await open(t, board);
  await ui.tap('[data-mc="workspace"]');
  board.took();
  assert.deepEqual(ui.list().slice(0, 1), ['[已完成 20+]']);
  await ui.tap('[data-mc="filter"][data-key="status"]');
  assert.deepEqual(ui.menu(), ['全部', '未完成', '待排期', '待办', '进行中', '待验收', '阻塞', '已完成', '已取消'], 'every state there is, whatever was read so far');
  ui.panel.back();
  const go = board.hold('list');
  await ui.filter('status', '待验收');
  assert.deepEqual([ui.keys(), ui.said(), text(ui.find('.mc-list'))], [[], '正在读取…', ''], 'nobody is told that there is none before the program said so');
  assert.deepEqual(board.took(), [page(0, { scope: 'workspace', status: ['in_review'] })]);
  await go();
  assert.deepEqual([ui.keys().length, ui.said(), ui.list()[0]], [20, '', '[待验收 25]'], 'with the number the program gives for this one state');
  await ui.tap('[data-mc="next"]');
  assert.deepEqual([board.took(), ui.keys().length], [[page(20, { scope: 'workspace', status: ['in_review'] })], 25]);
  await ui.filter('status', '未完成');
  assert.deepEqual([board.took(), ui.list().filter((x) => x[0] === '[')], [[page(0, { scope: 'workspace', status: 'open' })], ['[待验收 20+]']]);
  await ui.filter('priority', '紧急');
  assert.deepEqual([board.took(), text(ui.find('.mc-list'))], [[page(0, { scope: 'workspace', status: 'open', priority: 'urgent' })], '没有符合筛选的任务 清除筛选']);
  await ui.tap('.mc-list [data-mc="filter-clear"]');
  assert.deepEqual([ui.all('.mc-chip-on').length, ui.list()[0], board.took()], [0, '[已完成 20+]', []], 'the list without filters is as it was');
});

test('another filter does not wait for the one before, whose list is not shown any more', async (t) => {
  const board = program({ mine: [...rows(30), ...rows(3, 50, { status: 'in_review' }), row(60, { status: 'blocked' })] }), ui = await open(t, board);
  board.took();
  const go = board.hold('list');
  await ui.filter('status', '待验收');
  await ui.filter('status', '阻塞');
  assert.deepEqual(board.took(), [page(0, { status: ['in_review'] }), page(0, { status: ['blocked'] })]);
  await go();
  assert.deepEqual([ui.list(), ui.said()], [['[阻塞 1]', 'LAB-60'], '']);
});

test('a project is chosen by its name, all that the workspace has, and asked for by its ID', async (t) => {
  const board = program({ mine: rows(3) }), ui = await open(t, board);
  board.took();
  await ui.tap('[data-mc="filter"][data-key="project"]');
  assert.deepEqual([board.took(), ui.menu()], [['directory'], ['全部', '小屋', '花园']]);
  ui.panel.back();
  await ui.filter('project', '花园');
  assert.deepEqual(board.took(), [page(0, { project: GARDEN })]);
  assert.match(text(ui.find('.mc-chip-on')), /项目 · 花园/);
});

test('a filter this program does not take looks at what was read, and the line says at how many', async (t) => {
  for (const [takes, said] of [[null, '这个 CLI 不能按状态读取，只筛了已读到的 20 个'], [['priority', 'project'], '这个 CLI 不能按状态读取，只筛了已读到的 20 个']]) {
    const board = program({ mine: [...rows(19), row(20, { status: 'blocked' }), row(21, { status: 'blocked' })], takes }), ui = await open(t, board);
    board.took();
    await ui.tap('[data-mc="filter"][data-key="status"]');
    assert.deepEqual(ui.menu(), ['全部', '未完成', '待办', '阻塞'], 'the states the rows have');
    ui.panel.back();
    await ui.filter('status', '阻塞');
    assert.deepEqual([ui.keys(), ui.said(), board.took()], [['LAB-20'], said, []]);
    await ui.tap('[data-mc="next"]');
    assert.deepEqual([ui.keys(), ui.said()], [['LAB-20', 'LAB-21'], ''], 'and nothing more once all of them are there');
    ui.panel.close();
  }
});

test('a program that has the option and does not go by it is taken at its rows; a list that failed is asked for with a press', async (t) => {
  const board = program({ mine: [...rows(19), row(20, { status: 'blocked' }), ...rows(5, 30)] }), ui = await open(t, board);
  board.on.list = (p) => (p.status ? { ok: false, error: 'TIMEOUT' } : null);
  board.took();
  await ui.filter('status', '阻塞');
  assert.deepEqual([ui.keys(), ui.said()], [['LAB-20'], '没读出来，只筛了已读到的 20 个。等待超时，请稍后再试。 重试']);
  board.took();
  await ui.pass(60000);
  assert.deepEqual(board.took(), []);
  board.on.list = (p) => (p.status ? { ok: false, error: 'CLI_UNSUPPORTED' } : null);
  await ui.filter('status', '待办');
  assert.deepEqual([board.took().length, ui.keys().length, ui.said()], [1, 19, '这个 CLI 不能按状态读取，只筛了已读到的 20 个']);
  await ui.filter('status', '阻塞');
  assert.deepEqual(board.took(), [], 'it is not tried with every filter');
});

test('filters narrow what a search found, and the line says how many they hide', async (t) => {
  const all = [row(1, { status: 'blocked' }), row(2), row(3, { status: 'done', mine: false })], board = program({ mine: all.slice(0, 2), all }), ui = await open(t, board);
  await ui.filter('status', '阻塞');
  board.took();
  await ui.type('台灯');
  await ui.pass(350);
  assert.deepEqual([ui.keys(), ui.said()], [['LAB-1'], '整个工作区找到 3 个，符合筛选的 1 个']);
  await ui.filter('status', '待验收');
  assert.deepEqual([ui.keys(), ui.said()], [[], '整个工作区找到 3 个，符合筛选的 0 个']);
  assert.match(text(ui.find('.mc-list')), /找到的任务都不符合筛选 清除筛选/);
  assert.deepEqual(board.took(), ['台灯'], 'the search is the same whatever is chosen');
  await ui.tap('.mc-list [data-mc="filter-clear"]');
  assert.deepEqual([ui.keys(), ui.said()], [['LAB-2', 'LAB-1', 'LAB-3'], '整个工作区找到 3 个']);
});

// ── Read on as one scrolls ──

test('the next page is read when the end of the list comes near, one at a time, and larger than the first', async (t) => {
  const eyes = eyesOn(), board = program({ mine: rows(200) }), ui = await open(t, board, { eyes });
  assert.deepEqual([ui.keys().length, ui.find('[data-mc="next"]'), ui.list().at(-1)], [20, null, '正在读取更多…'], 'no button to press');
  board.took();
  const go = board.hold('list');
  await eyes.look(() => true);
  await eyes.look();
  assert.deepEqual(board.took(), [page(20)], 'one page, however often it is looked at');
  for (let i = 0; i < 2; i++) {
    await ui.tap('[data-mc="fold"]');
    await ui.pass();
  }
  assert.deepEqual(board.took(), [], 'nor for a list that is drawn anew meanwhile');
  eyes.sees = () => false;
  await go();
  assert.deepEqual([ui.keys().length, board.took()], [60, []], 'the rows that came are enough');
  assert.equal(ui.panel.board.rows.length, 70);
  await eyes.glance();
  assert.deepEqual([ui.keys().length, board.took()], [70, []], 'those that are there are drawn before others are asked for');
  await eyes.glance();
  assert.deepEqual([ui.panel.board.rows.length, board.took()], [120, [page(70)]]);
});

test('nothing is read while the window is hidden, folded away or on another page, and it goes on after that', async (t) => {
  const eyes = eyesOn(), board = program({ mine: rows(200) }), ui = await open(t, board, { eyes });
  board.took();
  ui.doc.visibilityState = 'hidden';
  await eyes.look(() => true);
  assert.deepEqual(board.took(), []);
  eyes.sees = () => false;
  ui.doc.visibilityState = 'visible';
  ui.panel.near = true; // still where it was
  ui.fire(ui.doc, 'visibilitychange');
  await settle();
  assert.deepEqual(board.took(), [page(20)]);
  ui.panel.shown = false;
  await eyes.look(() => true);
  await ui.pass(1000);
  assert.deepEqual(board.took(), []);
  ui.panel.shown = true;
  await ui.tap('[data-mc="links"]');
  await eyes.look();
  await ui.pass(1000);
  assert.deepEqual([board.took(), eyes.all.every((x) => x.ended)], [[], true], 'and nothing is watched there');
  ui.panel.close();
  assert.equal(ui.doc.listeners.some((x) => x.type === 'visibilitychange'), false);
});

test('a list whose end stays in sight is read a few pages on, then a button asks', async (t) => {
  const eyes = makeEyes(), board = program({ mine: [row(1), ...rows(400, 2, { status: 'done' })] }), ui = await open(t, board, { eyes });
  await settle(200);
  await ui.pass();
  assert.deepEqual(board.took().filter((x) => /^\{"offset":\d+\}$/.test(x)), [0, 20, 70, 120, 170].map((n) => page(n)), 'finished ones are folded away, so the end stays in sight');
  assert.equal(text(ui.find('.mc-list [data-mc="next"]')), '加载更多');
  await ui.pass(60000);
  assert.deepEqual(board.took(), []);
  eyes.sees = () => false;
  await ui.tap('[data-mc="next"]');
  assert.deepEqual([board.took(), ui.find('[data-mc="next"]')], [[page(220)], null], 'pressed once, it goes on by itself');
});

test('a page that was not read leaves a button with the reason, and a click goes before a page under way', async (t) => {
  const eyes = eyesOn(), board = program({ mine: rows(200) }), ui = await open(t, board, { eyes });
  board.took();
  board.on.list = () => ({ ok: false, error: 'TIMEOUT' });
  await eyes.look(() => true);
  assert.deepEqual([ui.keys().length, ui.list().at(-1), board.took().length], [20, '等待超时，请稍后再试。 加载更多', 1]);
  await eyes.look();
  assert.deepEqual(board.took(), [], 'not tried again by itself');
  delete board.on.list;
  eyes.sees = () => false;
  await ui.tap('[data-mc="next"]');
  assert.deepEqual([board.took(), ui.panel.board.rows.length, ui.doc.activeElement.dataset.i], [[page(20)], 70, '20'], 'the focus goes to the first row that came');
  const go = board.hold('list');
  await eyes.glance(); // draws the rest
  await eyes.look(() => true);
  assert.deepEqual(board.took(), [page(70)]);
  eyes.sees = () => false;
  await ui.tap('.mc-item');
  assert.deepEqual(board.took().slice(0, 1), ['detail'], 'the issue is read at once');
  await go();
  assert.equal(ui.panel.board.rows.length, 70, 'the page is asked for again when its end comes near');
});

test('while a failed read stands there nothing goes on by itself; put away, it does', async (t) => {
  const eyes = eyesOn(), board = program({ mine: rows(200) }), ui = await open(t, board, { eyes });
  board.on.detail = () => ({ ok: false, error: 'TIMEOUT' });
  await ui.tap('.mc-item');
  board.took();
  await eyes.look(() => true);
  await ui.pass(1000);
  assert.deepEqual([board.took(), !!ui.find('[data-mc="retry-read"]')], [[], true]);
  eyes.sees = () => false;
  await ui.tap('[data-mc="dismiss-read"]');
  await ui.pass();
  assert.deepEqual(board.took(), [page(20)]);
});

test('a program that sends the same page again and again is not asked for more', async (t) => {
  const eyes = eyesOn(), board = program({ mine: rows(20) }), ui = await open(t, board, { eyes });
  board.on.list = (p) => ({ items: rows(20), hasMore: true, nextOffset: p.offset + 20 });
  await ui.tap('.mc-listfoot [data-mc="list"]');
  board.took();
  await eyes.look(() => true);
  await eyes.look();
  assert.deepEqual([board.took().length, ui.keys().length, ui.panel.board.next], [1, 20, null]);
});

// ── Numbers ──

test('numbers claim no more than was read: 「20+」, or how many the program says there are', async (t) => {
  for (const [total, tab, group] of [[true, '我的 120', '[待办 20+]'], [false, '我的 20+', '[待办 20+]']]) {
    const board = program({ mine: rows(120), total, takes: [] }), ui = await open(t, board);
    assert.deepEqual([ui.tab(), ui.list()[0], ui.panel.issueMarks()], [tab, group, { n: total ? 120 : '20+', badge: 0 }]);
    for (let i = 0; i < 2; i++) await ui.tap('[data-mc="next"]');
    assert.deepEqual([ui.tab(), ui.list()[0]], ['我的 120', '[待办 120]'], 'the end of the list tells it as well');
    ui.panel.close();
  }
});

test('those that wait for the owner beyond the first page are asked for by themselves, once, and are in the list and the numbers', async (t) => {
  const eyes = eyesOn(), mine = [row(1, { status: 'in_review' }), ...rows(119, 2), row(200, { status: 'blocked' })];
  const board = program({ mine }), ui = await open(t, board, { eyes });
  assert.deepEqual(board.took(), [page(0), page(0, { status: ['in_review', 'blocked'], more: true })]);
  assert.deepEqual([ui.panel.issueMarks(), ui.tab()], [{ n: 121, badge: 2 }, '我的 121']);
  assert.deepEqual(ui.list().filter((x) => x[0] === '['), ['[待验收 1]', '[待办 19+]', '[阻塞 1]']);
  await eyes.glance();
  await ui.pass(60000);
  assert.deepEqual(board.took(), [page(20)], 'not once more');
  // A program that cannot be asked for them: then the number says that there may be others.
  const plain = await open(t, program({ mine, takes: null }));
  assert.deepEqual(plain.panel.issueMarks(), { n: 121, badge: '1+' });
});

test('an issue is the same wherever it is listed, as the program had it last', async (t) => {
  const mine = [row(1, { assignee: '林橙' }), row(2)], board = program({ mine }), ui = await open(t, board), who = () => ui.all('.mc-item').map((el) => el.querySelector('.mc-who')?.getAttribute('title') || '');
  assert.deepEqual(who(), ['林橙', '林橙']);
  // Changed on the board since then, and nobody has it any more.
  board.all = [row(1, { title: '落地灯', mine: false, updated: '2026-03-01T08:00:00Z' }), row(2, { title: '旧的说法', updated: '2026-02-01T00:00:00Z' })];
  await ui.type('LAB');
  await ui.pass(350);
  assert.deepEqual([ui.all('.mc-item b').map(text), who()], [['台灯 2', '落地灯'], ['林橙', '']], 'what is known already is newer than an old answer');
  await ui.tap('[data-mc="clear-query"]');
  assert.deepEqual(ui.all('.mc-item b').map(text), ['落地灯', '台灯 2']);
});

test('an issue that was changed here leaves the list it no longer belongs to, and the numbers with it', async (t) => {
  const board = program({ mine: rows(60) }), ui = await open(t, board);
  await ui.filter('status', '待办');
  assert.equal(ui.list()[0], '[待办 60]');
  ui.panel.syncRow({ ...board.mine[0], status: 'done' });
  ui.panel.paintList();
  assert.deepEqual([ui.list()[0], ui.keys()[0], ui.panel.shelf.next], ['[待办 59]', 'LAB-2', 19], 'the program\'s own list goes on one row earlier');
  ui.panel.syncRow({ ...board.mine[1], mine: false }, true);
  ui.panel.paintList();
  assert.equal(ui.tab(), '我的 59');
});

// ── Drawn in portions ──

test('of a long list the first sixty rows are drawn, more when they come near, and what is there stays the element it is', async (t) => {
  const eyes = eyesOn(), board = program({ mine: rows(300) }), ui = await open(t, board, { eyes });
  ui.panel.board.rows = rows(300);
  Object.assign(ui.panel.board, { next: null, total: null });
  ui.panel.paintList();
  await settle();
  assert.deepEqual([ui.keys().length, ui.list()[0]], [60, '[待办 300]']);
  const seen = ui.all('.mc-item'), third = seen[2];
  third.focus();
  await eyes.glance();
  assert.equal(ui.keys().length, 120);
  assert.equal(ui.all('.mc-item').slice(0, 60).every((el, i) => el === seen[i]), true);
  assert.equal(ui.doc.activeElement === third, true, 'the focus stays where it was');
  assert.equal(ui.all('.mc-list button').filter((el) => el.listeners.length).length, 0, 'no listener of a row');
  // Rows of another state come in above: those below are moved, not made anew.
  ui.panel.board.rows = [...ui.panel.board.rows, row(500, { status: 'in_progress' })];
  ui.panel.paintList();
  assert.deepEqual([ui.keys()[0], ui.all('.mc-item')[1] === seen[0], ui.doc.activeElement === third], ['LAB-500', true, true]);
  await ui.type('台灯 29');
  assert.deepEqual(ui.keys(), rows(300).map((r) => r.key).filter((key) => key.includes('29')), 'all are looked through, drawn or not');
});

test('what is on show says the same in English', async (t) => {
  const board = program({ mine: [], all: rows(46) }), ui = await open(t, board, { lang: 'en' });
  await ui.type('台灯');
  assert.equal(ui.said(), 'Searching the whole workspace…');
  await ui.pass(350);
  assert.equal(ui.said(), '46 found in the whole workspace, the first 20 are here');
  await ui.type('l');
  assert.equal(ui.said(), 'Only the issues read so far (20). Press Enter to search the whole workspace.');
});
