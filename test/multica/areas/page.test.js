// The engine of the areas' pages (src/multica/areas/page.js): what every page does, whatever kind of record it shows. Views of their
// own stand for all that a page can have, so that a rule is checked here once and not again with every view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, areaBoard, field, id } from './fixtures/board.js';
import { columns, label, makeEyes, mount, nameOf, settle, text } from './fixtures/window.js';

// ── A page with everything ──

const STATES = { on: ['开着', 'On'], off: ['关着', 'Off'], old: ['旧的', 'Old'] };
const change = (...names) => ({ act: 'update', names });
const thingsView = {
  key: 'things', page: 'things', icon: 'agent', name: ['东西', 'Things'], find: ['搜索东西', 'Search things'], none: ['还没有东西', 'No things yet'],
  groups: STATES, group: (x) => x.state, folded: ['old'], counts: (x) => x.state !== 'old',
  filters: { place: [['地方', 'Place'], (x) => x.place] },
  glance: { read: 'work', of: (x) => x.state === 'on' },
  locked: (x) => x.closed === true,
  row: (x, o) => ({ title: x.name, sub: [o.glance(x)?.rows[0]?.text || x.size] }),
  head: (x) => ({ title: x.name, note: x.warning, chips: [{ text: x.place, edit: change('place') }, { text: STATES[x.state], edit: change('state') }, { text: x.size, edit: change('size', 'limit') }],
    main: { act: 'start', label: ['开始', 'Start'], icon: 'play' }, menu: [{ act: 'update' }, { act: 'copy' }, { act: 'drop' }] }),
  main: (x, o) => [
    { id: 'text', title: ['说明', 'Text'], text: x.text, edit: change('text'), none: ['还没有说明', 'None yet'] },
    { id: 'work', part: 'work', title: ['做过', 'Work'], few: 3, count: 'total', rows: (p) => p.rows, none: ['还没有', 'Nothing yet'],
      row: (r) => ({ text: r.text, why: r.why, flip: [r.on, { act: 'turn', sub: r.id, with: { on: !r.on } }], menu: [{ act: 'forget', sub: r.id }, { sep: true }] }) },
  ],
  side: (x) => [[['地方', 'Place'], { text: x.place }], '-', [['次数', 'Times'], { id: 'times', part: 'work', html: (p) => `<b>${p.total}</b>` }], [['记录', 'Log'], { id: 'log', part: 'log', html: (p) => `<b>${p.rows.length}</b>`, none: ['没有', 'None'] }]],
  sum: (x) => [x.place, x.size],
  fields: {
    name: { label: ['名称', 'Name'] }, kind: { label: ['种类', 'Kind'], words: { a: ['甲', 'A'], b: ['乙', 'B'] }, start: 'a' }, extraName: { label: ['乙的名字', 'Name of B'], when: (v) => v.kind === 'b' },
    limit: { label: ['上限', 'Limit'] }, owner: { label: ['主人', 'Owner'] }, people: { label: ['哪些人', 'People'] }, place: { label: ['地方', 'Place'] }, state: { label: ['状态', 'State'], words: STATES },
    at: { label: ['时间', 'When'], cron: true }, on: { label: ['打开', 'On'] }, size: { label: ['大小', 'Size'], seen: (x) => x.size }, text: { label: ['说明', 'Text'] }, spare: { label: ['少用的', 'Rare'], spare: true },
  },
  acts: {
    create: { title: ['新建东西', 'New thing'], go: ['新建', 'Create'], done: ['已新建。', 'Created.'] }, update: { label: ['编辑', 'Edit'], title: ['编辑东西', 'Edit the thing'], names: ['name', 'limit'] },
    copy: { label: ['复制', 'Copy'], title: ['复制东西', 'Copy the thing'], names: ['name'], start: (x) => ({ name: x.name + ' 2' }) }, start: { done: ['已开始。', 'Started.'], after: ['work'] },
    forget: { label: ['忘掉', 'Forget'], ask: ['忘掉这一条？', 'Forget it?'], after: ['work'] }, drop: { label: ['扔掉', 'Drop'], ask: ['扔掉就没有了。', 'It is gone then.'], done: ['已扔掉。', 'Dropped.'], gone: true },
  },
};
const FIELDS = [field('name', 'line', { max: 20 }), field('text', 'text', { clear: true, max: 60 }), field('place', 'line'), field('size', 'line', { clear: true }), field('state', 'choice', { values: ['on', 'off', 'old'] }), field('limit', 'number', { min: 1, max: 9, clear: true })];
const NEW = [field('text', 'text'), field('name', 'line', { required: true, max: 20 }), field('kind', 'choice', { values: ['a', 'b'] }), field('extraName', 'line'), field('limit', 'number', { min: 1, max: 9 }), field('owner', 'person', { required: true, of: ['member', 'agent'] }),
  field('people', 'people', { of: ['member'] }), field('at', 'line'), field('on', 'bool'), field('spare', 'line')];
const things = () => {
  const board = areaBoard(), thing = (n, state, more = {}) => ({ id: id(n), name: '东西 ' + (n - 600), state, place: '架子', size: '小', text: '第一行\n\n- 第二行', limit: 3, warning: '', ...more });
  const list = [thing(601, 'off'), thing(602, 'on', { place: '抽屉' }), thing(603, 'on'), thing(604, 'old', { note: '蓝色的' }), thing(605, 'off', { size: '大' })];
  const work = Array.from({ length: 5 }, (_, i) => ({ id: id(700 + i), text: '第 ' + (i + 1) + ' 次', on: i % 2 === 0, why: '' }));
  board.add('things', { rows: list, inner: ['text', 'limit', 'warning'], info: { reads: ['list', 'open', 'work', 'log'], more: [{ path: 'thing pause', summary: 'Wait a while' }], acts: {
    create: act(NEW, { extra: [{ flag: '--rounds', type: 'int', desc: 'How often' }, { flag: '--fast', type: 'bool', desc: 'Be quick' }, { flag: '--tag', type: 'strings', desc: 'One each line' }] }),
    update: act(FIELDS), copy: act([field('name', 'line')]), start: act(), turn: act([field('on', 'bool', { required: true })]), forget: act([], { danger: true }), drop: act([], { danger: true }) } },
  parts: { work: () => board.rows(work), log: () => board.rows([{ id: 'a' }]) },
  acts: { create: (p) => board.make('things', list, thing(0, 'off'), p), copy: (p, x) => board.make('things', list, structuredClone(x), p), start: (p, x) => board.record('things', x), drop: (p, x) => { list.splice(list.indexOf(x), 1); return {}; },
    turn: (p) => { work.find((r) => r.id === p.sub).on = p.values.on; return board.part('work', work); }, forget: (p) => { work.splice(work.findIndex((r) => r.id === p.sub), 1); return board.part('work', work); } } });
  for (const x of list) board.ids[x.name] = x.id;
  return Object.assign(board, { things: list, work });
};
const open = (options = {}) => mount({ board: things(), page: 'things', views: [thingsView], ...options });
// What stands in a form: each field by the word over it, with what is in it.
const form = (ui) => ui.all('.mc-field').map((el) => [text(el.querySelector('span')), el.querySelector('[data-field]') ? el.querySelector('[data-field]').value : text(el.querySelector('.mc-mini, .ar-value, .ar-pick, .ar-sw'))]);

// ── Reading ──

test('the list is read first, then the record, what can be done and the parts, one at a time and each once', async () => {
  const ui = await open();
  assert.deepEqual([ui.board.took(), ui.board.clashed], [['things/list', 'things/open 东西 2', 'info things', 'things/work 东西 2', 'things/log 东西 2', 'things/work 东西 3'], undefined]);
  assert.deepEqual([ui.current(), ui.rows()], ['东西 2', ['开着 2', '东西 2 第 1 次', '东西 3 第 1 次', '关着 2', '东西 1 小', '东西 5 大', '旧的 1']]);
  await settle();
  assert.deepEqual(ui.board.took(), [], 'nothing is asked by itself');
  await ui.row('东西 1');
  assert.deepEqual([ui.board.took(), ui.current()], [['things/open 东西 1', 'things/work 东西 1', 'things/log 东西 1'], '东西 1']);
});

test('a part and what a row says are read once they are in sight, and only there', async () => {
  const eyes = makeEyes(), of = (el) => el.dataset.see || '';
  eyes.sees = (el) => of(el) === 'open';
  const ui = await open({ eyes });
  assert.deepEqual(ui.board.took(), ['things/list', 'things/open 东西 2', 'info things']);
  assert.deepEqual([ui.section('做过').querySelectorAll('.ar-wait').length, ui.facts().记录], [1, '']);
  await eyes.look((el) => of(el) === 'log');
  assert.deepEqual([ui.board.took(), ui.facts().记录, ui.facts().次数], [['things/log 东西 2'], '1', '']);
  await eyes.look((el) => of(el).startsWith('row'));
  assert.deepEqual([ui.board.took(), ui.rows().slice(1, 3)], [['things/work 东西 2', 'things/work 东西 3'], ['东西 2 第 1 次', '东西 3 第 1 次']]);
  assert.deepEqual([ui.facts().次数, ui.section('做过').querySelectorAll('.ar-line').length], ['5', 3], 'the record on show has the same answer');
});

test('a hidden page asks for nothing, and goes on where it was once it is seen again', async () => {
  const board = things(), ui = await mount({ board, page: '', views: [thingsView] });
  ui.doc.visibilityState = 'hidden';
  ui.areas.open('things');
  await settle();
  assert.deepEqual(board.took(), []);
  ui.doc.visibilityState = 'visible';
  ui.fire(ui.doc, 'visibilitychange');
  await settle();
  assert.deepEqual([board.took().length, ui.current()], [6, '东西 2']);
});

test('an open page keeps no timer, and nothing that listens or watches is left of it when another page or none is there', async (t) => {
  const eyes = makeEyes(), started = [], count = (ui) => [ui.doc, ui.win, ui.root, ui.bar].map((x) => x.listeners.length);
  t.mock.method(globalThis, 'setInterval', () => { started.push('interval'); return 0; });
  const ui = await mount({ board: things(), page: '', views: [thingsView], eyes }), before = count(ui);
  ui.areas.open('things');
  await settle();
  await ui.row('东西 1');
  assert.deepEqual([eyes.all.length, eyes.all[0].ended, count(ui)], [1, false, before], 'no text here is long');
  assert.equal(ui.all('.ar-list button').filter((el) => el.listeners.length).length, 0, 'no listener of a row');
  await ui.panel.act('issues');
  await settle();
  assert.deepEqual([eyes.all.map((x) => [x.ended, x.targets.size]), count(ui), started], [[[true, 0]], before, []]);
  ui.doc.visibilityState = 'hidden';
  ui.areas.open('things');
  ui.panel.areas.refresh();
  await settle();
  assert.equal(count(ui)[0], before[0] + 1, 'waits to be seen');
  ui.panel.close();
  assert.deepEqual([count(ui), eyes.all.every((x) => x.ended)], [ui.heard, true]);
});

test('refreshing asks the board anew and leaves what is there on show until the answer comes', async () => {
  const ui = await open(), { board } = ui;
  board.took();
  board.things[1].name = '东西二号';
  let answer;
  board.on['areaRead things/list'] = (p, real) => new Promise((resolve) => { answer = () => resolve(real()); });
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.deepEqual([board.asked.at(-1)[1].fresh, ui.current(), ui.all('.ar-wait').length], [true, '东西 2', 0]);
  answer();
  await settle();
  assert.deepEqual([ui.current(), board.took()], ['东西二号', ['things/list', 'things/open 东西 2', 'things/work 东西 2', 'things/log 东西 2', 'things/work 东西 3']]);
});

test('the pages this program can show are known once it was asked, in the order of the views', async () => {
  const board = things(), other = { ...thingsView, key: 'others', page: 'others' }, tab = { ...thingsView, key: 'parts', name: ['部分', 'Parts'] };
  const ui = await mount({ board, page: '', views: [other, thingsView, tab] });
  assert.deepEqual(ui.areas.pages(), ['things']);
  ui.areas.open('things');
  await settle();
  assert.deepEqual(ui.all('.mc-seg-bar').length, 0, 'a page of one view has no tabs');
});

// ── The list ──

test('rows stand in groups in their order; a group opens and closes, and a closed one opens for a search', async () => {
  const ui = await open();
  assert.deepEqual(ui.all('.mc-group-h').slice(0, 3).map((el) => [text(el), el.getAttribute('aria-expanded')]), [['开着 2', 'true'], ['关着 2', 'true'], ['旧的 1', 'false']]);
  await ui.press('旧的 1');
  assert.deepEqual([ui.names().at(-1), ui.at()], ['东西 4', 'ar-fold old']);
  await ui.press('开着 2');
  assert.deepEqual(ui.names(), ['东西 1', '东西 5', '东西 4']);
  await ui.press('旧的 1');
  await ui.type('ar-query', '东西');
  assert.deepEqual(ui.names().length, 5, 'closed groups open for a search');
});

test('searched from a record, the list is on show where there is room for one of the two; a row opened from it takes its place', async () => {
  const ui = await open(), seen = () => [ui.panel.finder.out, ui.root.classList.contains('mc-finding')];
  await ui.row('东西 1');
  await ui.key('f', { meta: true });
  assert.deepEqual([...seen(), ui.at()], [true, true, 'ar-query']);
  await ui.type('ar-query', '东西 5');
  await ui.row('东西 5');
  assert.deepEqual([...seen(), ui.current()], [false, false, '东西 5']);
  await ui.tap('[data-mc="ar-back"]');
  assert.deepEqual([...seen(), ui.names()], [true, false, ['东西 5']], 'back at what was found');
  ui.panel.back();
  await settle();
  assert.deepEqual([...seen(), ui.names().length], [false, false, 4]);
});

test('what is found is looked at from its beginning, and afterwards the list is where it was left, with as many rows', async () => {
  const ui = await open(), { book } = ui.panel.areas, list = () => ui.panel.finder.list(), seen = () => [list().scrollTop, book.most];
  assert.ok(list() === ui.find('.mc-master .mc-scroll'), 'the box makes room in it');
  const left = () => { list().scrollTop = 300; book.most = 180; };
  for (const end of [() => ui.type('ar-query', ''), () => ui.tap('[data-mc="ar-clear-query"]'), () => ui.tap('[data-mc="find-end"]')]) {
    left();
    await ui.key('f', { meta: true });
    assert.deepEqual(seen(), [300, 180], 'opened, nothing moves');
    await ui.type('ar-query', '东西');
    assert.deepEqual(seen(), [0, 60]);
    list().scrollTop = 40;
    await ui.type('ar-query', '东西 5');
    assert.deepEqual(seen(), [0, 60], 'other words, another beginning');
    await end();
    assert.deepEqual([...seen(), book.query], [300, 180, '']);
  }
});

test('the search looks at the name, the row, the note and what the filters know; a filter is one of the values there are', async () => {
  const ui = await open(), found = async (words) => { await ui.type('ar-query', words); return ui.names(); };
  assert.deepEqual([await found('东西 5'), await found('大'), await found('蓝色'), await found('抽屉')], [['东西 5'], ['东西 5'], ['东西 4'], ['东西 2']]);
  assert.deepEqual([await found('没有的'), ui.text('.ar-none')], [[], ['没有匹配的']]);
  await ui.tap('[data-mc="ar-clear-query"]');
  assert.deepEqual([ui.names().length, ui.at(), ui.find('[data-mc="ar-clear-query"]').hidden], [4, 'ar-query', true]);
  await ui.tap('[data-mc="ar-filter"]');
  assert.deepEqual(ui.menu(), ['全部 ✓', '抽屉', '架子']);
  await ui.pick('抽屉');
  assert.deepEqual([ui.names(), ui.text('.mc-chip-on bdi'), ui.at()], [['东西 2'], ['抽屉'], 'ar-filter place']);
  await ui.tap('[data-mc="ar-unfilter"]');
  assert.deepEqual([ui.names().length, ui.at()], [4, 'ar-filter place']);
  await ui.tap('[data-mc="ar-filter"]');
  await ui.pick('架子');
  await ui.tap('[data-mc="ar-filter"]');
  await ui.pick('全部');
  assert.equal(ui.names().length, 4);
});

test('the arrow keys go along the rows, Enter in the search to the first one, and Tab stops at one of them only', async () => {
  const ui = await open(), at = () => text(ui.doc.activeElement.querySelector('b')), stops = () => ui.all('[data-mc="ar-row"]').filter((el) => el.tabIndex === 0).map((el) => text(el.querySelector('b')));
  assert.deepEqual([stops(), ui.all('[aria-current="true"]').map((el) => text(el.querySelector('b')))], [['东西 2'], ['东西 2']]);
  ui.find('[data-field="ar-query"]').focus();
  await ui.key('Enter');
  assert.equal(at(), '东西 2');
  const walked = [];
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'End']) { await ui.key(key); walked.push(at()); }
  assert.deepEqual([walked, stops()], [['东西 3', '东西 1', '东西 5', '东西 5', '东西 1', '东西 2', '东西 5'], ['东西 5']]);
  assert.deepEqual([ui.current(), ui.board.took().filter((x) => x.startsWith('things/open')).length], ['东西 2', 1], 'going along opens nothing');
  await ui.key('Enter');
  assert.deepEqual([ui.current(), at()], ['东西 5', '东西 5'], 'the focus stays in the list');
});

test('of a long list 60 rows are drawn, the next ones as the last come near, and all of them for the End key', async () => {
  const board = things(), eyes = makeEyes();
  for (let i = 0; i < 250; i++) board.things.push({ ...board.things[0], id: id(2000 + i), name: '很多 ' + i });
  eyes.sees = (el) => el.dataset.near === undefined;
  const ui = await open({ board, eyes }), count = () => ui.all('[data-mc="ar-row"]').length, first = ui.all('[data-mc="ar-row"]')[0];
  assert.deepEqual([count(), ui.all('.ar-near').length, text(ui.find('[data-key="off"]'))], [60, 1, '关着 252']);
  assert.ok(ui.all('.ar-list *').length / 60 < 20, 'at most twenty elements a row');
  let looks = 0;
  await eyes.look((el) => el.dataset.near === undefined || ++looks === 1);
  assert.deepEqual([count(), first === ui.all('[data-mc="ar-row"]')[0]], [120, true], 'the first rows are the same elements');
  await ui.type('ar-query', '很多 24');
  assert.deepEqual([count(), ui.all('.ar-near').length], [11, 0]);
  await ui.type('ar-query', '');
  assert.equal(count(), 120, 'as many as before, so that it can be scrolled to where it was');
  ui.all('[data-mc="ar-row"]').at(-1).focus();
  await ui.key('ArrowDown');
  assert.equal(count(), 180);
  await ui.key('End');
  assert.deepEqual([count(), text(ui.doc.activeElement.querySelector('b'))], [254, '很多 249']);
});

test('a list that was cut short says so', async () => {
  const board = things();
  board.on['areaRead things/list'] = (p, answer) => ({ ...answer(), cut: true, total: 900 });
  const ui = await open({ board });
  assert.equal(ui.rows().at(-1), '只显示前 5 个');
});

test('the rows of a section stand in groups as well: closed ones first, a few to begin with, somebody at the end of a line, or as cards', async () => {
  const board = things(), rows = Array.from({ length: 70 }, (_, i) => ({ id: id(4000 + i), text: '第 ' + i, state: i < 2 ? 'late' : i < 6 ? 'now' : i === 6 ? 'odd' : 'past', who: i ? null : { kind: 'member', id: id(1), name: '阿杏' } }));
  const view = { ...thingsView, main: (x, o) => [
    { id: 'log', part: 'log', title: ['记录', 'Log'], few: 5, rows: (p) => p.rows, groups: { now: ['现在', 'Now'], late: ['晚了', 'Late'], past: ['过去', 'Past'] }, group: (r) => r.state, folded: ['past'], row: (r) => ({ text: r.text, who: r.who, go: { opt: ['line', r.text] } }) },
    { id: 'cards', part: 'log', title: ['卡片', 'Cards'], cards: true, rows: (p) => p.rows.slice(0, 2), row: (r) => ({ text: r.text, small: [r.state], go: { opt: ['card', r.text] }, on: (o.opt('card') || '第 0') === r.text }) },
    { id: 'plain', html: () => '<p class="own">没有标题</p>' }, { id: 'tabs', title: ['文件', 'Files'], tabs: '<button type="button">a.md</button>', html: 'x' },
  ] };
  board.areas.things.parts.log = () => board.rows(rows);
  const ui = await mount({ board, page: 'things', views: [view] }), at = (name) => ui.find(`[data-at="${name}"]`), heads = () => at('log').querySelectorAll('.mc-group-h').map((el) => [text(el), el.getAttribute('aria-expanded')]);
  assert.deepEqual([heads(), at('log').querySelectorAll('.ar-line').map(text)], [[['现在 4', 'true'], ['晚了 2', 'true']], ['第 2', '第 3', '第 4', '第 5', '第 0 阿']]);
  assert.equal(label(at('log').querySelector('.ar-line [role="img"]')), '阿杏');
  await ui.press('全部 70', '[data-at="log"]');
  assert.deepEqual([heads().map(([words]) => words), at('log').querySelectorAll('.ar-line').length], [['现在 4', '晚了 2', '过去 63', 'odd 1'], 7]);
  await ui.press('过去 63');
  await ui.press('现在 4');
  assert.deepEqual([heads().map(([, open]) => open), at('log').querySelectorAll('.ar-line').length, ui.at()], [['false', 'true', 'true', 'true'], 66, 'ar-do opt']);
  assert.deepEqual([at('cards').querySelectorAll('.ar-card').length, at('plain').querySelectorAll('h4').length, at('tabs').querySelectorAll('h4 button').length, at('tabs').querySelector('.sr-only').textContent], [2, 0, 1, '文件']);
  const chosen = () => at('cards').querySelectorAll('.ar-text').map((el) => el.getAttribute('aria-pressed')), before = chosen();
  ui.click(at('cards').querySelectorAll('.ar-text')[1]);
  assert.deepEqual([before, chosen(), at('log').querySelector('button.ar-text').getAttribute('aria-pressed')], [['true', 'false'], ['false', 'true'], null], 'of several to choose from one is on show, and other lines say nothing of the kind');
});

test('a list never begins with nothing but closed groups, and what a choice holds is for the record or for the page', async () => {
  const board = things();
  for (const x of board.things) x.state = 'old';
  const view = { ...thingsView, side: (x, o) => [[['天数', 'Days'], { html: String(o.opt('days') || 7), links: [['30', { opt: ['days', 30], stay: true }], ['90', { opt: ['days', 90] }]] }]] };
  const ui = await mount({ board, page: 'things', views: [view] }), days = () => ui.facts().天数.split(' ')[0];
  assert.deepEqual([ui.rows()[0], ui.names().length], ['旧的 5', 5]);
  await ui.press('90');
  await ui.row('东西 5');
  assert.equal(days(), '7');
  await ui.press('30');
  await ui.row('东西 1');
  assert.equal(days(), '30');
  await ui.press('90');
  assert.equal(days(), '90', 'the record has its own');
  await ui.press('30');
  assert.equal(days(), '30');
});

test('back from elsewhere what is on show is asked for again, from the memory of the service, and stays there meanwhile', async () => {
  const ui = await open(), { board } = ui;
  board.took();
  ui.areas.renew();
  ui.areas.open('things');
  assert.deepEqual([ui.current(), ui.all('.ar-wait').length], ['东西 2', 0]);
  await settle();
  assert.deepEqual([board.asked.filter(([, p]) => p.fresh).length, board.took().slice(0, 4)], [0, ['things/list', 'things/open 东西 2', 'things/work 东西 2', 'things/log 东西 2']]);
});

test('a long text is folded once it was drawn, opens by its button, the focus or a jump into it, and stays as it was left', async (t) => {
  const board = things();
  board.things[1].text = '很长\n\n[链接](https://example.test/a)';
  let looked = 0;
  const probe = (await mount({ board: things(), page: '' })).find('.mc-list-head') || (await mount({ board: things(), page: '' })).root, proto = Object.getPrototypeOf(probe);
  Object.defineProperty(proto, 'scrollHeight', { configurable: true, get() { looked++; return this.textContent.includes('很长') ? 900 : 40; } });
  t.after(() => delete proto.scrollHeight);
  const ui = await open({ board }), at = () => { const el = ui.find('[data-long="text"]'); return [el.children[0].classList.contains('ar-shut'), el.children[1].hidden, text(el.children[1]), el.children[1].getAttribute('aria-expanded')]; };
  assert.deepEqual(at(), [true, false, '展开', 'false']);
  const before = looked;
  ui.areas.paint();
  await ui.tap('.ar-line [role="switch"]');
  assert.equal(looked, before, 'how high it is, is not looked at with every draw');
  await ui.tap('[data-mc="ar-long"]');
  assert.deepEqual([at(), ui.at()], [[false, false, '收起', 'true'], 'ar-long']);
  await ui.row('东西 1');
  assert.deepEqual(at(), [false, true, '展开', 'false'], 'a short one has no button');
  await ui.row('东西 2');
  assert.deepEqual(at()[0], false, 'it is still open on the way back');
  await ui.tap('[data-mc="ar-long"]');
  assert.equal(at()[0], true);
  ui.find('[data-long="text"] .mc-markdown a, [data-long="text"] .mc-markdown button').focus();
  assert.equal(at()[0], false, 'the focus opens it');
  await ui.tap('[data-mc="ar-long"]');
  ui.fire(ui.find('.ar-shut'), 'scroll');
  assert.equal(at()[0], false, 'and so does the search of the browser');
  ui.panel.close();
  assert.deepEqual([ui.doc, ui.win, ui.root, ui.bar].map((x) => x.listeners.length), ui.heard, 'nothing goes on listening');
});

// ── One change, one place ──

test('a change draws its own part: other rows, sections and a field in use stay the elements they were', async () => {
  const ui = await open(), keep = () => [ui.all('[data-mc="ar-row"]')[1], ui.section('说明').children[0], ui.find('.ar-hl'), ui.find('.ar-side .ar-fact')], before = keep();
  await ui.tap('.ar-line [role="switch"]');
  assert.deepEqual([ui.sent(), ui.find('.ar-line [role="switch"]').getAttribute('aria-checked')], [[['turn', id(700), { on: false }]], 'false']);
  assert.deepEqual(keep().map((el, i) => el === before[i]), [true, true, true, true]);
  await ui.press('更多', '.ar-hl');
  await ui.pick('编辑');
  const field = await ui.type('ar-f-name', '新名字');
  ui.areas.paint();
  assert.deepEqual([field === ui.find('[data-field="ar-f-name"]'), field.value, ui.at()], [true, '新名字', 'ar-f-name']);
});

// ── A narrow window, and the way back ──

// List and record share one column: the list has no box while a record covers it.
const narrow = (ui) => { ui.find('[data-ar="list"]').getClientRects = () => (ui.find('.mc-split').classList.contains('mc-selected') ? [] : [1]); return ui; };
const covered = (ui) => ui.find('.mc-split').classList.contains('mc-selected');

test('a narrow window begins with the list; a record covers it with the focus on its name, and gives it back', async () => {
  const ui = narrow(await open());
  assert.equal(covered(ui), false);
  await ui.row('东西 5');
  assert.deepEqual([covered(ui), nameOf(ui.doc.activeElement), ui.current()], [true, 'mc-title', '东西 5']);
  await ui.tap('.mc-propsum');
  assert.deepEqual([ui.find('.mc-dbody').classList.contains('mc-props-open'), ui.find('.mc-propsum').getAttribute('aria-expanded'), ui.text('.mc-propsum')], [true, 'true', ['架子 · 大']]);
  assert.equal(ui.panel.back(), true);
  assert.deepEqual([ui.find('.mc-dbody').classList.contains('mc-props-open'), covered(ui), ui.at()], [false, true, 'ar-side'], 'the values first');
  assert.equal(ui.panel.back(), true);
  assert.deepEqual([covered(ui), text(ui.doc.activeElement.querySelector('b'))], [false, '东西 5'], 'then the record');
  await ui.row('东西 5');
  await ui.tap('[data-mc="ar-back"]');
  assert.equal(covered(ui), false, 'the arrow does the same');
});

test('what is typed over a record brings the list in front of it, and without words the record is there at the same place', async (t) => {
  const ui = columns(await open(), t, { field: true }), { panel } = ui, main = () => ui.find('.ar-main'), list = () => ui.find('.mc-master .mc-scroll');
  const seen = () => [list().shows, main().shows && main().scrollTop, ui.current(), panel.areas.query];
  list().scrollTop = 30;
  await ui.row('东西 1');
  main().scrollTop = 40;
  const record = [false, 40, '东西 1', ''], found = async (words = '东西 5') => {
    await ui.type('ar-query', words);
    assert.deepEqual([...seen(), list().scrollTop, ui.names()], [true, false, '东西 1', words, 0, [words]]);
    list().scrollTop = 10;
  };
  for (const [way, end] of [['emptied by hand', () => ui.type('ar-query', '')], ['by its button', () => ui.tap('[data-mc="ar-clear-query"]')], ['by Escape', () => panel.back()],
    ['by Escape in the list', () => { ui.find('[data-mc="ar-row"]').focus(); panel.back(); }]]) {
    await found();
    await end();
    assert.deepEqual(seen(), record, way);
    if (panel.finder.on) assert.equal(panel.back(), true, 'without words, Escape ends the search and leaves the record alone');
    assert.deepEqual([seen(), panel.finder.on], [record, false], way);
  }
  // What comes in meanwhile draws the page anew.
  await found();
  panel.render('keep', false);
  assert.deepEqual([list().shows, list().scrollTop], [true, 10]);
  await ui.type('ar-query', '');
  panel.render('keep', false);
  assert.deepEqual(seen(), record);
  // One that was found takes its place, from its beginning, also when it is the same one.
  for (const name of ['东西 1', '东西 5']) {
    await found(name === '东西 1' ? name : undefined);
    await ui.row(name);
    assert.deepEqual(seen(), [false, 0, name, name]);
    if (name === '东西 1') main().scrollTop = 40;
  }
  await ui.type('ar-query', '');
  assert.deepEqual([panel.back(), panel.back()], [true, true]);
  assert.deepEqual([list().shows, list().scrollTop, ui.names().length], [true, 30, 4], 'and the list is where it was left');
});

test('what a press on a value shows over the text closes the values that cover it in a narrow window', async () => {
  const view = { ...thingsView, main: (x, o) => [{ id: 'text', fold: false, text: o.opt('old') ? '以前的' : x.text }], side: () => [[['版本', 'Versions'], { html: '两个', links: [[['看旧的', 'Show the old one'], { opt: ['old', true], shut: true }]] }]] };
  const look = async (size) => {
    const ui = size(await mount({ board: things(), page: 'things', views: [view] }));
    await ui.row('东西 5');
    if (size === narrow) await ui.tap('.mc-propsum');
    await ui.press('看旧的', '.ar-side');
    return [ui.find('.mc-dbody').classList.contains('mc-props-open'), text(ui.find('.ar-main .ar-sec')), nameOf(ui.doc.activeElement)];
  };
  assert.deepEqual(await look(narrow), [false, '以前的', 'mc-title'], 'the control is behind the text then');
  assert.deepEqual(await look((ui) => ui), [false, '以前的', 'ar-do opt']);
});

test('Esc goes back one step at a time: a menu, a question, a form, and then the page', async () => {
  const ui = await open();
  await ui.press('更多', '.ar-hl');
  assert.deepEqual([ui.panel.back(), ui.all('.mc-pop').length, ui.at()], [true, 0, 'ar-do menu']);
  await ui.press('更多', '.ar-hl');
  await ui.pick('扔掉');
  assert.deepEqual([ui.all('.mc-confirm').length, ui.at()], [1, 'ar-no']);
  assert.deepEqual([ui.panel.back(), ui.all('.mc-confirm').length, ui.at()], [true, 0, 'ar-do menu']);
  await ui.tap('[data-mc="ar-new"]');
  assert.deepEqual([ui.panel.back(), ui.all('.mc-create').length, ui.at()], [true, 0, 'ar-new'], 'an untouched form goes at once');
  assert.equal(ui.areas.back(), false, 'nothing is left to go back to');
});

// ── Late answers ──

test('an answer that comes too late changes nothing: another record, another page, another connection, a closed window', async () => {
  const board = things(), ui = await open({ board });
  const wait = (name) => { const held = {}; board.on[name] = (p, real) => new Promise((resolve) => { held.now = () => { delete board.on[name]; resolve(real()); }; }); return held; };
  const first = wait('areaRead things/open');
  await ui.row('东西 1');
  delete board.on['areaRead things/open'];
  await ui.row('东西 5');
  first.now();
  await settle();
  assert.deepEqual([ui.current(), text(ui.section('说明')).slice(0, 6), ui.all('.ar-wait').length], ['东西 5', '说明 编辑 ', 0]);
  const second = wait('areaRead things/open');
  await ui.row('东西 1');
  await ui.tap('[data-mc="more"]');
  assert.equal(ui.all('.mc-pop').length, 1, 'what an area reads for itself holds nobody up');
  ui.panel.closePop();
  ui.panel.home();
  assert.deepEqual([ui.panel.page, ui.panel.busy], ['issues', null]);
  second.now();
  await settle();
  assert.deepEqual([ui.panel.page, ui.all('.ar').length], ['issues', 0]);
  ui.areas.open('things');
  await settle();
  const third = wait('areaRead things/list');
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  ui.areas.reset();
  third.now();
  await settle();
  assert.equal(ui.areas.state.books.size, 0, 'what belonged to another connection is not taken in');
  ui.areas.open('things');
  await settle();
  const change = wait('areaAct things/start');
  await ui.press('开始', '.ar-hl');
  ui.areas.reset();
  change.now();
  await settle();
  assert.deepEqual([ui.message(), ui.areas.state.books.size], ['', 0], 'nor is a change said to be made there');
  const last = wait('areaRead things/list');
  ui.areas.open('things');
  await settle();
  ui.panel.close();
  last.now();
  await settle();
  assert.deepEqual([ui.root.childNodes.length, ui.areas.state.books.size], [0, 0]);
});

// ── What is not there, and what cannot be read ──

test('an empty list says so and offers to make the first one; filters and rows are not there', async () => {
  const board = things();
  board.things.length = 0;
  const ui = await open({ board });
  assert.deepEqual([ui.text('.ar-main .mc-empty b'), ui.buttons('.ar-main'), ui.all('[data-mc="ar-filter"]').length, ui.all('.ar-hl').length], [['还没有东西'], ['新建'], 0, 0]);
  await ui.press('新建', '.ar-main');
  assert.equal(text(ui.find('.mc-create-head b')), '新建东西');
});

test('a list, a record or a part that cannot be read says why in its own place and is read again when asked', async () => {
  const board = things(), broken = { ok: false, error: 'TIMEOUT' };
  board.on['areaRead things/list'] = broken;
  const ui = await open({ board }), said = '等待超时，请稍后再试。';
  assert.deepEqual([ui.text('.ar-main .mc-empty b'), ui.text('.ar-main .mc-empty p'), ui.all('[data-mc="ar-filter"]').length], [['没读出来'], [said], 0]);
  board.on = { 'areaRead things/open': broken, 'areaRead things/log': broken };
  await ui.press('重试', '.ar-main');
  assert.deepEqual([ui.text('.ar-main .ar-note span'), ui.facts().记录], [[said], said + ' 重试']);
  board.took();
  await settle();
  assert.deepEqual(board.took(), [], 'it is not tried again by itself');
  board.on = {};
  await ui.press('重试', '.ar-main');
  await ui.press('重试', '.ar-side');
  assert.deepEqual([board.took(), ui.all('.ar-note').length, ui.facts().记录], [['things/open 东西 2', 'things/log 东西 2'], 0, '1']);
});

test('of a record that cannot be read stands what its row told, and nothing goes on loading; asked again it comes whole', async () => {
  const board = things(), view = { ...thingsView, head: (x) => ({ title: x.name, chips: [{ text: x.place }, { text: x.limit === undefined ? undefined : String(x.limit), edit: change('limit') }] }),
    side: (x) => [[['地方', 'Place'], { text: x.place }], '-', [['上限', 'Limit'], { text: x.limit === undefined ? undefined : String(x.limit), edit: change('limit') }], [['说明', 'Text'], { html: x.text && 'x' }], [['行', 'Lines'], { rows: x.text && (() => []), none: ['没有', 'None'] }]] };
  board.on['areaRead things/open'] = { ok: false, error: 'TIMEOUT' };
  const ui = await mount({ board, page: 'things', views: [view] }), rules = () => ui.all('.ar-side .ar-rule').length;
  assert.deepEqual([ui.all('.ar-wait').length, ui.all('.ar-blank').length, ui.sections(), Object.keys(ui.facts()), ui.chips(), rules()], [0, 0, ['做过 5 全部 5'], ['地方'], ['抽屉'], 0], 'nor does a line stand alone');
  assert.equal(ui.all('.ar-main .ar-note').length, 1);
  board.on = {};
  await ui.press('重试', '.ar-main');
  assert.deepEqual([ui.sections()[0], Object.keys(ui.facts()), ui.chips(), rules(), ui.all('.ar-note').length], ['说明 编辑', ['地方', '上限', '说明', '行'], ['抽屉', '3'], 1, 0]);
});

test('a text somebody writes stays on show when its record cannot be read any more', async () => {
  const board = things(), ui = await open({ board });
  await ui.press('编辑', '.ar-sec');
  await ui.type('ar-f-text', '写到一半');
  await ui.row('东西 1');
  board.on['areaRead things/open'] = { ok: false, error: 'TIMEOUT' };
  await ui.row('东西 2');
  assert.deepEqual([ui.find('[data-field="ar-f-text"]')?.value, ui.all('.ar-main .ar-note').length], ['写到一半', 1]);
});

test('a list that could not be read again says so where its age stands, and keeps its rows', async () => {
  const board = things(), ui = await open({ board }), foot = () => ui.text('.mc-listfoot .mc-stamp')[0];
  assert.equal(foot(), '刚刚更新');
  board.on['areaRead things/list'] = { ok: false, error: 'TIMEOUT' };
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.deepEqual([ui.names().length, foot(), ui.find('.mc-listfoot .mc-stamp').title], [4, '没更新成', '等待超时，请稍后再试。']);
  board.on = {};
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.equal(foot(), '刚刚更新');
});

test('what this program has no command for is not there: a page, a part, a control, a field', async () => {
  const board = things(), { info } = board.areas.things;
  info.reads = ['list', 'open', 'work'];
  info.acts = { update: act([field('name', 'line'), field('state', 'choice', { values: ['on', 'off'] })]) };
  const ui = await open({ board });
  assert.deepEqual([Object.keys(ui.facts()), ui.all('[data-mc="ar-new"]').length, ui.buttons('.ar-hl'), ui.buttons('.mc-statebar')], [['地方', '次数'], 0, ['返回列表', '更多'], ['开着']]);
  assert.deepEqual([ui.section('说明').querySelectorAll('h4 .mc-link').length, ui.all('.ar-line button').length], [0, 0]);
  await ui.press('更多', '.ar-hl');
  assert.deepEqual(ui.menu(), ['编辑', 'thing pause']);
  board.on['areaRead things/work'] = { ok: false, error: 'CLI_UNSUPPORTED' };
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.deepEqual([ui.sections(), Object.keys(ui.facts())], [['说明'], ['地方']], 'nor is a part it turned out to lack');
  board.on['areaRead things/list'] = { ok: false, error: 'CLI_UNSUPPORTED' };
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.deepEqual([ui.rows().length > 1, ui.areas.pages()], [true, ['things']], 'what was read stays, and so does the page');
  ui.panel.home();
  assert.deepEqual(ui.areas.pages(), [], 'but it is not offered again');
  const other = await open({ board });
  assert.deepEqual([other.text('.ar-main .mc-empty b'), other.all('[data-field="ar-query"]').length, other.all('.ar-main button').length], [['这个 CLI 没有这一页的命令'], 0, 0]);
  board.on = {};
  await other.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.equal(other.current(), '东西 2', 'after an update of the program a refresh finds it');
});

test('a record the window was not shown lately is asked for again by way of the list, once', async () => {
  const board = things(), ui = await open({ board });
  board.took();
  board.on['areaRead things/open'] = { ok: false, error: 'STALE' };
  await ui.row('东西 1');
  assert.deepEqual([board.took().slice(0, 5), ui.text('.ar-main .ar-note button')], [['things/open 东西 1', 'things/list', 'things/open 东西 1', 'things/work 东西 1', 'things/log 东西 1'], ['重试']]);
  await settle();
  assert.deepEqual(board.took(), []);
  board.on = {};
  await ui.press('重试', '.ar-main');
  assert.deepEqual([ui.all('.ar-note').length, ui.current()], [0, '东西 1']);
});

test('words of the board are text: names, values, reasons and errors bring no markup along', async () => {
  const board = things(), evil = '<img src=x onerror=alert(1)>', [, x] = board.things;
  Object.assign(x, { name: evil, place: evil, size: evil, warning: evil, text: evil, more: [{ name: evil, value: evil }] });
  board.work[0].text = board.work[0].why = evil;
  const ui = await open({ board });
  assert.deepEqual([ui.all('.ar img').length, ui.current(), ui.rows()[1].includes(evil)], [0, evil, true]);
  await ui.press('其他信息 1');
  await ui.tap('.mc-statebar button');
  board.on['areaAct things/start'] = { ok: false, error: 'REFUSED', reason: evil };
  ui.panel.closePop();
  await ui.press('开始', '.ar-hl');
  assert.deepEqual([ui.root.querySelectorAll('img').length, ui.message().includes(evil), ui.text('.ar-others dd')], [0, true, [evil]]);
});

// ── Forms ──

const save = (ui) => ui.tap('[data-form] [data-mc="ar-save"]');
const wrong = (ui) => [ui.text('.mc-field-error'), ui.at()];

test('a form has what the program takes, in the order of the view, and sends what was filled in', async () => {
  const ui = await open();
  ui.board.took();
  await ui.tap('[data-mc="ar-new"]');
  assert.deepEqual([ui.text('.mc-create-head b'), ui.at(), ui.board.took()], [['新建东西'], 'ar-f-name', []], 'an open form asks for nothing yet');
  assert.deepEqual(form(ui), [['名称 *', ''], ['种类', '甲 乙'], ['上限', ''], ['主人 *', '选择…'], ['哪些人', '选择…'], ['时间', 'own'], ['打开', ''], ['说明', '']]);
  assert.deepEqual(ui.all('.mc-mini button').map((el) => el.getAttribute('aria-pressed')), ['true', 'false'], 'the first kind is set already');
  await save(ui);
  assert.deepEqual(wrong(ui), [['这一项要填。'], 'ar-f-name']);
  await ui.type('ar-f-name', 'x');
  await ui.key('Enter');
  assert.deepEqual([ui.all('.mc-create').length, ui.all('.mc-field-error').length], [1, 0], 'Enter alone sends no form over the page');
  await ui.type('ar-f-name', 'x'.repeat(21));
  assert.equal(ui.text('.mc-field-error').length, 0, 'the note goes with the next letter');
  await save(ui);
  assert.deepEqual(wrong(ui), [['最多 20 字，现在 21 字。'], 'ar-f-name']);
  await ui.type('ar-f-name', '新的');
  await ui.press('乙', '.mc-mini');
  assert.deepEqual([form(ui).slice(1, 3), ui.at()], [[['种类', '甲 乙'], ['乙的名字', '']], 'ar-put kind'], 'a field that belongs to the choice comes with it');
  await ui.type('ar-f-extraName', '小乙');
  for (const n of ['0', '10', '2.5e9']) {
    await ui.type('ar-f-limit', n);
    await save(ui);
    assert.deepEqual(wrong(ui), [['这个数字不能用。'], 'ar-f-limit'], n);
  }
  await ui.type('ar-f-limit', '4');
  await save(ui);
  assert.deepEqual([ui.at(), ui.message()], ['ar-pick owner', '请核对 主人：这一项要填。'], 'a value that is chosen is asked for by a message');
  await ui.tap('[data-mc="ar-pick"][data-key="owner"]');
  assert.deepEqual([ui.board.asked.filter(([op]) => op === 'directory').length, ui.menu().slice(0, 2), ui.all('.mc-menu-group').map(text)], [1, ['林 林橙', '阿 阿杏'], ui.all('.mc-menu-group').map(text)]);
  await ui.pick('阿 阿杏');
  assert.equal(ui.at(), 'ar-pick owner');
  await ui.tap('[data-mc="ar-pick"][data-key="people"]');
  await ui.pick('夏 夏天');
  await ui.pick('苏 苏木');
  await ui.pick('夏 夏天');
  assert.equal(ui.all('.mc-pop').length, 1, 'several can be ticked one after the other');
  ui.panel.closePop(true);
  await settle(3);
  assert.deepEqual([form(ui).find(([name]) => name === '哪些人'), ui.at()], [['哪些人', '苏木 改'], 'ar-pick people']);
  await ui.tap('[data-mc="ar-flip"]');
  await ui.type('ar-f-text', '两行\n的说明');
  const { known } = ui.board;
  await save(ui);
  assert.deepEqual(ui.sent(), [['create', { name: '新的', kind: 'b', extraName: '小乙', limit: 4, owner: { kind: 'member', id: known('阿杏') }, people: [{ kind: 'member', id: known('苏木') }], on: true, text: '两行\n的说明' }]]);
  assert.deepEqual([ui.all('.mc-create').length, ui.current(), nameOf(ui.doc.activeElement), ui.message()], [0, '新的', 'mc-title', '已新建。']);
});

test('options the page does not know stand closed at the end, by their own names, and go along as text', async () => {
  const ui = await open();
  await ui.tap('[data-mc="ar-new"]');
  assert.equal(text(ui.find('[data-mc="ar-wide"]')), '其他选项 4');
  await ui.tap('[data-mc="ar-wide"]');
  assert.deepEqual([form(ui).slice(8).map(([name]) => name), ui.text('.mc-field .mc-hint'), ui.at()], [['少用的', '--rounds', '--fast', '--tag'], ['How often', 'Be quick', 'One each line'], 'ar-wide']);
  await ui.type('ar-f-name', '新的');
  await ui.type('ar-f---rounds', '3');
  await ui.tap('[data-mc="ar-flip"][data-key="--fast"]');
  await ui.type('ar-f---tag', ' a \n\nb');
  await ui.tap('[data-mc="ar-pick"][data-key="owner"]');
  await ui.pick('林 林橙');
  await save(ui);
  const [[, { owner, ...sent }]] = ui.sent();
  assert.deepEqual(sent, { name: '新的', kind: 'a', '--rounds': '3', '--fast': true, '--tag': ['a', 'b'] });
});

test('an existing record sends only what was changed, and nothing when nothing was', async () => {
  const ui = await open(), edit = async () => { await ui.press('更多', '.ar-hl'); await ui.pick('编辑'); };
  await edit();
  assert.deepEqual([form(ui), ui.all('.mc-pop').length], [[['名称', '东西 2'], ['上限', '3']], 1]);
  await save(ui);
  assert.deepEqual([ui.sent(), ui.all('.mc-pop').length, ui.at()], [[], 0, 'ar-do menu']);
  await edit();
  await ui.type('ar-f-name', '');
  await save(ui);
  assert.deepEqual(wrong(ui), [['不能留空。'], 'ar-f-name']);
  await ui.type('ar-f-name', '东西 2');
  await ui.type('ar-f-limit', '');
  await ui.key('Enter');
  assert.deepEqual([ui.sent(), ui.message(), ui.rows()[1]], [[['update', { limit: '' }]], '已保存。', '东西 2 第 1 次']);
  await ui.press('更多', '.ar-hl');
  await ui.pick('复制');
  assert.deepEqual(form(ui), [['名称', '东西 2 2']], 'the view fills some of it in');
  await save(ui);
  assert.deepEqual([ui.sent().at(-1), ui.current()], [['copy', { name: '东西 2 2' }], '东西 2 2']);
});

test('one or a few short values are changed at their place: Enter saves, Esc leaves it as it was', async () => {
  const ui = await open(), chip = (i) => ui.all('.mc-statebar button')[i], press = async (i) => { chip(i).focus(); chip(i).click(); await settle(3); };
  await press(2);
  assert.deepEqual([ui.all('.mc-pop .mc-field').map((el) => text(el.querySelector('span'))), ui.at(), ui.all('.mc-create').length], [['上限', '大小'], 'ar-f-limit', 0]);
  assert.deepEqual(ui.text('.mc-pop .ar-seen button'), ['大'], 'what others have is offered, the own one is not');
  await ui.tap('.mc-pop .ar-seen button');
  assert.deepEqual([ui.find('[data-field="ar-f-size"]').value, ui.at()], ['大', 'ar-f-size']);
  await ui.key('Enter');
  assert.deepEqual([ui.sent(), ui.all('.mc-pop').length, text(chip(2)), ui.at()], [[['update', { size: '大' }]], 0, '大', 'ar-do update']);
  await press(2);
  await ui.type('ar-f-size', '很大');
  ui.panel.back();
  await settle(3);
  assert.deepEqual([ui.all('.mc-pop').length, ui.sent().length, ui.areas.state.forms.size], [0, 1, 0]);
  await press(2);
  assert.equal(ui.find('[data-field="ar-f-size"]').value, '大', 'it begins with the record again');
  await press(2);
  assert.equal(ui.all('.mc-pop').length, 0, 'a second press closes it');
  await press(1);
  assert.deepEqual([ui.menu(), ui.at()], [['开着 ✓', '关着', '旧的'], ui.at()]);
  await ui.pick('开着');
  assert.equal(ui.sent().length, 1, 'what it is already is not sent');
  await press(1);
  await ui.pick('旧的');
  assert.deepEqual([ui.sent().at(-1), text(chip(1)), ui.at()], [['update', { state: 'old' }], '旧的', 'ar-do update']);
});

test('a long text is written in its own section; it is kept while one looks elsewhere and asks before it goes', async () => {
  const ui = await open(), field = () => ui.find('[data-field="ar-f-text"]');
  await ui.press('编辑', '.ar-sec');
  assert.deepEqual([field().value, ui.at(), ui.section('说明').querySelectorAll('.mc-markdown').length], ['第一行\n\n- 第二行', 'ar-f-text', 0]);
  await ui.type('ar-f-text', '新的一行');
  await ui.row('东西 1');
  assert.deepEqual([field(), ui.areas.unsaved], [null, true]);
  await ui.row('东西 2');
  assert.deepEqual([field().value, ui.areas.unsaved], ['新的一行', true]);
  field().focus();
  ui.panel.back();
  assert.deepEqual([text(ui.find('.ar-sec .mc-confirm span')), ui.at()], ['放弃没保存的修改？', 'ar-keep']);
  ui.panel.back();
  assert.deepEqual([ui.all('.mc-confirm').length, ui.at(), field().value], [0, 'ar-f-text', '新的一行'], 'Esc on the question goes on writing');
  await ui.press('取消', '.ar-sec');
  await ui.press('放弃', '.ar-sec');
  assert.deepEqual([field(), ui.areas.unsaved, text(ui.doc.activeElement)], [null, false, '编辑']);
  await ui.press('编辑', '.ar-sec');
  await ui.type('ar-f-text', 'x'.repeat(61));
  await ui.key('Enter', { meta: true });
  assert.deepEqual(wrong(ui), [['最多 60 字，现在 61 字。'], 'ar-f-text']);
  await ui.type('ar-f-text', '  新的\n一行  ');
  await ui.key('Enter', { meta: true });
  assert.deepEqual([ui.sent(), field(), text(ui.section('说明').querySelector('.mc-markdown'))], [[['update', { text: '新的\n一行' }]], null, '新的 一行']);
  await ui.press('编辑', '.ar-sec');
  await ui.press('取消', '.ar-sec');
  assert.equal(ui.all('.mc-confirm').length, 0, 'an untouched text asks nothing');
});

test('a text that was not shown whole is not edited, and one that changed meanwhile says so', async () => {
  const board = things(), ui = await open({ board });
  await ui.press('编辑', '.ar-sec');
  board.things[1].text = '别人写的';
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.deepEqual([ui.text('.mc-desc-note span')[0], ui.find('[data-field="ar-f-text"]').value], ['原来的内容已经变了，保存会覆盖它。', '第一行\n\n- 第二行']);
  await ui.press('看现在的', '.ar-sec');
  assert.deepEqual([ui.text('.mc-desc-editing .ar-below'), ui.find('[data-mc="ar-peek"]').getAttribute('aria-expanded'), ui.at()], [['别人写的'], 'true', 'ar-peek']);
  await ui.press('取消', '.ar-sec');
  board.things[1].hidden = ['text'];
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  await ui.press('网页端编辑', '.ar-sec');
  assert.deepEqual([ui.find('[data-field="ar-f-text"]'), ui.message().length > 0, ui.sent()], [null, true, []]);
});

test('a schedule is chosen by day and time, or written; what it means stands below it', async () => {
  const ui = await open(), said = () => ui.text('.ar-said')[0], field = (name) => ui.find(`[data-field="${name}"]`);
  await ui.tap('[data-mc="ar-new"]');
  assert.deepEqual([field('ar-day').value, field('ar-time'), said()], ['own', null, '']);
  await ui.choose('ar-day', '1-5');
  assert.deepEqual([field('ar-time').value, said(), ui.at()], ['09:00', '工作日 09:00', 'ar-day']);
  await ui.type('ar-time', '17:30');
  assert.equal(said(), '工作日 17:30');
  await ui.choose('ar-day', 'own');
  assert.deepEqual([field('ar-f-at').value, field('ar-time'), ui.at()], ['30 17 * * 1-5', null, 'ar-f-at']);
  await ui.type('ar-f-at', '*/20 9-18 * * 1-5');
  assert.equal(said(), '工作日 9 点到 18 点每 20 分钟');
  await ui.type('ar-f-at', '1 2 3 4 5');
  assert.equal(said(), '1 2 3 4 5', 'what cannot be said in words is shown as written');
  await ui.choose('ar-day', '0');
  assert.deepEqual([said(), ui.areas.sheet.values.at], ['每周日 09:00', '0 9 * * 0']);
});

test('something typed is asked about before the window closes, and gone when that is wanted', async () => {
  const ui = await open();
  await ui.tap('[data-mc="ar-new"]');
  await ui.type('ar-f-name', '没写完');
  assert.equal(ui.areas.unsaved, true);
  ui.panel.back();
  await ui.press('放弃', '.mc-create');
  assert.deepEqual([ui.areas.unsaved, ui.all('.mc-create').length, ui.at()], [false, 0, 'ar-new']);
  await ui.tap('[data-mc="ar-new"]');
  assert.equal(ui.find('[data-field="ar-f-name"]').value, '');
  await ui.type('ar-f-name', '又写');
  const cover = ui.find('.mc-cover');
  assert.deepEqual([!!cover, ui.find('.mc-split').inert], [true, true], 'the page behind the form is out of reach');
  await ui.press('关闭', '.mc-create');
  await ui.press('继续编辑', '.mc-create');
  assert.deepEqual([ui.find('[data-field="ar-f-name"]').value, ui.at()], ['又写', 'ar-f-name']);
  let left = 0;
  assert.deepEqual([ui.panel.unsaved, ui.panel.guardDraft(() => left++), left], [true, true, 0], 'the window asks before it goes');
  await ui.press('放弃并继续');
  assert.deepEqual([left, ui.panel.unsaved, ui.areas.sheet], [1, false, null]);
});

// ── What becomes of a change ──

test('a dangerous act asks in its place; No sends nothing, Yes once, and the record leaves the list', async () => {
  const ui = await open();
  await ui.tap('.ar-line [data-key="menu"]');
  await ui.pick('忘掉');
  assert.deepEqual([text(ui.section('做过').querySelector('.mc-confirm')), ui.at()], ['忘掉这一条？ 取消 忘掉', 'ar-no']);
  await ui.press('取消', '.mc-confirm');
  assert.deepEqual([ui.sent(), ui.at()], [[], 'ar-do menu']);
  await ui.tap('.ar-line [data-key="menu"]');
  await ui.pick('忘掉');
  await ui.press('忘掉', '.mc-confirm');
  assert.deepEqual([ui.sent(), ui.section('做过').querySelectorAll('.ar-line').length, text(ui.find('.ar-line'))], [[['forget', id(700), {}]], 3, '第 2 次']);
  await ui.press('更多', '.ar-hl');
  assert.ok(ui.all('.mc-pop button').find((el) => text(el) === '扔掉').className.includes('danger'));
  await ui.pick('扔掉');
  await ui.press('扔掉', '.mc-confirm');
  assert.deepEqual([ui.sent().at(-1), ui.current(), ui.rows()[0], ui.message()], [['drop', {}], '东西 3', '开着 1', '已保存。 | 已扔掉。']);
});

test('the focus stays with a control, a line and a row, also when there are more or fewer before them', async () => {
  // The place can be changed by a chip in the head as well, which stands before the side column.
  const board = things(), view = { ...thingsView, side: (x) => [[['名称', 'Name'], { text: x.name, edit: change('name') }], [['地方', 'Place'], { text: x.place, edit: change('place') }], [['大小', 'Size'], { text: x.size, edit: change('size') }]] };
  const ui = await mount({ board, page: 'things', views: [view] }), near = (sel, of) => text(ui.doc.activeElement.closest(sel)?.querySelector(of)), again = async () => { ui.areas.refresh(); await settle(); };
  ui.all('.ar-side .mc-pv')[1].focus();
  board.work.splice(0, 1);
  await again();
  assert.deepEqual([near('.ar-fact', '.ar-k'), ui.section('做过').querySelectorAll('.ar-line').length], ['地方', 3]);
  board.work.splice(0, 3);
  await again();
  assert.deepEqual([near('.ar-fact', '.ar-k'), ui.section('做过').querySelectorAll('.ar-line').length], ['地方', 1], 'four controls less before it');
  board.work.push({ id: id(721), text: '最后一次', on: true, why: '' });
  await again();
  ui.all('.ar-line [data-key="menu"]')[1].focus();
  board.work.splice(0, 1);
  await again();
  assert.deepEqual([near('.ar-line', '.ar-text'), ui.at()], ['最后一次', 'ar-do menu']);
  ui.all('.ar-row').find((el) => text(el.querySelector('b')) === '东西 5').focus();
  board.things.unshift({ ...structuredClone(board.things[0]), id: id(699), name: '最新的' });
  await again();
  assert.deepEqual([near('.ar-row', 'b'), ui.names().length], ['东西 5', 5]);
});

test('a menu and a question stay at the line they are about when another one comes before it', async () => {
  const board = things(), ui = await open({ board }), held = {}, first = () => text(ui.find('.ar-line .ar-text')), come = async (n, words) => { board.work.unshift({ id: id(n), text: words, on: true, why: '' }); ui.areas.refresh(); await settle(); };
  board.on['areaRead things/work'] = (p, real) => new Promise((resolve) => { held.now = () => resolve(real()); });
  await come(720, '新的一次');
  await ui.tap('.ar-line [data-key="menu"]');
  held.now();
  delete board.on['areaRead things/work'];
  await settle();
  const { anchor } = ui.panel.pop;
  assert.deepEqual([first(), text(anchor.closest('.ar-line').querySelector('.ar-text')), anchor.getAttribute('aria-expanded')], ['新的一次', '第 1 次', 'true']);
  await ui.pick('忘掉');
  await come(721, '更新的一次');
  assert.deepEqual([first(), ui.asked(), ui.at()], ['更新的一次', '第 1 次', 'ar-no']);
  await ui.press('忘掉', '.mc-confirm');
  assert.deepEqual([ui.sent(), ui.all('.ar-line .ar-text').map(text)], [[['forget', id(700), {}]], ['更新的一次', '新的一次', '第 2 次']]);
});

test('a field of the board that is called like something of a tree makes no tree of a list', async () => {
  const board = things();
  for (const x of board.things) Object.assign(x, { level: 2, top: true });
  const ui = await open({ board });
  assert.deepEqual([ui.all('.ar-list li[aria-level]').length, ui.all('.ar-nest').length, ui.rows()[1]], [0, 0, '东西 2 第 1 次']);
});

test('a change of another row than the one on show leaves the record there as it is', async () => {
  const board = things(), view = { ...thingsView, row: (x, o) => ({ ...thingsView.row(x, o), menu: [{ act: 'update', names: ['size'] }, { act: 'drop' }] }) }, ui = await mount({ board, page: 'things', views: [view] });
  const menu = async (name) => { const li = ui.all('.ar-list li').find((el) => text(el.querySelector('b')) === name), dots = li.querySelector('[data-key="menu"]'); dots.focus(); ui.click(dots); return label(dots); };
  await ui.row('东西 3');
  board.took();
  assert.equal(await menu('东西 5'), '东西 5：更多');
  await ui.pick('编辑');
  assert.equal(ui.find('[data-field="ar-f-size"]').value, '大', 'the form has the values of the row');
  await ui.type('ar-f-size', '特大');
  await ui.key('Enter');
  assert.deepEqual([board.took(), ui.current(), ui.rows().at(-2), ui.chips()[2]], [['do things/update 东西 5'], '东西 3', '东西 5 特大', '小']);
  await menu('东西 5');
  await ui.pick('扔掉');
  assert.deepEqual([ui.all('.ar-head .mc-confirm').length, text(ui.find('.ar-list .mc-confirm span')), text(ui.find('.mc-confirm').parentNode.querySelector('b'))], [0, '扔掉就没有了。', '东西 5'], 'the question stands at the row');
  board.on['areaAct things/drop'] = { ok: false, error: 'TIMEOUT' };
  await ui.press('扔掉', '.mc-confirm');
  assert.deepEqual([ui.all('.ar-list [data-key="menu"]').length, ui.all('.ar-head .mc-note').length, ui.message().includes('没等到结果')], [4 - 1, 0, true], 'and what nobody knows is about that row');
  await ui.press('刷新', '.co-feedback');
  board.on = {};
  board.took();
  await menu('东西 5');
  await ui.pick('扔掉');
  await ui.press('扔掉', '.mc-confirm');
  assert.deepEqual([board.took(), ui.current(), ui.names()], [['do things/drop 东西 5'], '东西 3', ['东西 2', '东西 3', '东西 1']]);
});

test('a change whose new state did not come with the answer has everything asked again that shows it', async () => {
  const board = things(), view = { ...thingsView, row: (x, o) => ({ ...thingsView.row(x, o), menu: [{ act: 'update', names: ['size'] }] }), acts: { ...thingsView.acts, start: { done: ['已开始。', 'Started.'], turns: { size: '中' } } } };
  const ui = await mount({ board, page: 'things', views: [view] }), bare = (p, real) => { real(); return { ok: true }; };
  board.on['areaAct things/forget'] = bare;
  board.took();
  await ui.tap('.ar-line [data-key="menu"]');
  await ui.pick('忘掉');
  await ui.press('忘掉', '.mc-confirm');
  assert.deepEqual([board.took(), text(ui.find('.ar-line')), ui.message()], [['do things/forget 东西 2', 'things/open 东西 2', 'things/work 东西 2', 'things/log 东西 2'], '第 2 次', '已保存。'], 'the parts of the record on show');
  board.on['areaAct things/update'] = bare;
  const dots = ui.all('.ar-list li').find((el) => text(el.querySelector('b')) === '东西 5').querySelector('[data-key="menu"]');
  dots.focus();
  ui.click(dots);
  await ui.pick('编辑');
  await ui.type('ar-f-size', '特大');
  await ui.key('Enter');
  assert.deepEqual([board.took().slice(0, 2), ui.rows().at(-2), ui.current()], [['do things/update 东西 5', 'things/list'], '东西 5 特大', '东西 2'], 'the list for another row');
  await settle();
  board.took();
  board.on['areaAct things/start'] = () => ({ ok: true });
  await ui.press('开始', '.ar-hl');
  assert.deepEqual([board.took(), ui.chips()[2]], [['do things/start 东西 2'], '中'], 'and nothing where the act says itself what became of it');
});

test('what a change touched is read again, and only that: the record, the parts it names, and other lists when they open', async () => {
  const board = things(), other = { ...thingsView, key: 'others', name: ['别的', 'Others'] };
  board.add('others', { ...board.areas.things, rows: board.things });
  const ui = await mount({ board, page: 'things', views: [thingsView, other] });
  const tab = (key) => ui.tap(`[data-mc="ar-tab"][data-key="${key}"]`);
  await tab('others');
  await tab('things');
  board.took();
  await tab('others');
  assert.deepEqual([board.took().filter((x) => x.endsWith('list')), ui.text('.mc-seg-bar button')], [[], ['东西 4', '别的 4']], 'the tabs of a page keep their lists');
  await tab('things');
  board.took();
  await ui.press('开始', '.ar-hl');
  assert.deepEqual([board.took(), ui.message()], [['do things/start 东西 2', 'things/work 东西 2'], '已开始。'], 'the record came with the answer');
  await ui.press('更多', '.ar-hl');
  await ui.pick('扔掉');
  await ui.press('扔掉', '.mc-confirm');
  assert.deepEqual([board.took(), ui.rows()[0]], [['do things/drop 东西 2', 'things/open 东西 3', 'things/log 东西 3'], '开着 1'], 'what is gone is known without the list');
  await tab('others');
  assert.equal(board.took()[0], 'others/list', 'its records may be told differently now');
});

test('a change that was refused says why, keeps the form with what was typed, and a switch goes back', async () => {
  const board = things(), ui = await open({ board }), refused = { ok: false, error: 'REFUSED', reason: 'name is\n taken' };
  board.on.areaAct = refused;
  await ui.tap('[data-mc="ar-new"]');
  await ui.type('ar-f-name', '占用了');
  await ui.tap('[data-mc="ar-pick"][data-key="owner"]');
  await ui.pick('林 林橙');
  await save(ui);
  assert.deepEqual([ui.message(), ui.find('[data-field="ar-f-name"]').value, ui.areas.unsaved], ['操作未完成 看板没有接受：name is taken', '占用了', true]);
  await save(ui);
  assert.equal(ui.sent().length, 2, 'it can be sent again');
  await ui.press('取消', '.mc-create');
  await ui.press('放弃', '.mc-create');
  const flip = ui.find('.ar-line [role="switch"]'), seen = [];
  board.on.areaAct = async () => { seen.push(flip.getAttribute('aria-checked')); return { ok: false, error: 'NOT_ALLOWED' }; };
  await ui.tap('.ar-line [role="switch"]');
  assert.deepEqual([seen, flip.getAttribute('aria-checked')], [['false'], 'true'], 'it moves at once');
  ui.all('.mc-statebar button')[2].click();
  await settle(3);
  await ui.type('ar-f-size', '巨大');
  await ui.key('Enter');
  assert.deepEqual([ui.all('.mc-pop').length, ui.find('[data-field="ar-f-size"]').value, ui.at()], [1, '巨大', 'ar-f-limit'], 'the small form opens again as it was left');
});

test('when nobody knows whether a change was made, it says so once and offers nothing of the record until that was looked at', async () => {
  const board = things(), ui = await open({ board }), doubt = '没等到结果，可能已经做了。刷新后核对，不要重复提交。', controls = () => ui.all('.ar-head .mc-btn, .mc-statebar button, .ar-line button, .ar-sec h4 button').map((el) => text(el) || label(el));
  assert.ok(controls().length > 9);
  for (const answer of [{ ok: false, error: 'EDIT_UNCERTAIN' }, { ok: false, error: 'TIMEOUT' }, () => { throw new Error('gone'); }]) {
    board.on.areaAct = answer;
    await ui.press('开始', '.ar-hl');
    assert.ok(ui.doc.scrolled.at(-1)?.classList.contains('mc-note'), 'what it says is in sight, and not only its button');
    assert.deepEqual([ui.text('.ar-head .mc-note span').slice(0, 1), ui.find('.ar-head .mc-note').getAttribute('role'), ui.message(), controls()], [[doubt], 'alert', '', ['刷新', '全部 5']]);
    await ui.row('东西 1');
    assert.deepEqual([ui.all('.ar-head .mc-note').length, ui.all('.ar-hl .mc-new').length], [0, 1], 'only that one record');
    await ui.row('东西 2');
    assert.deepEqual([ui.all('.ar-head .mc-note').length], [0], 'it was read again on the way back');
    assert.ok(controls().length > 9);
  }
});

test('a new record in doubt is not sent twice: the form stays, and its button waits for the list', async () => {
  const board = things(), ui = await open({ board });
  await ui.tap('[data-mc="ar-new"]');
  await ui.type('ar-f-name', '也许');
  await ui.tap('[data-mc="ar-pick"][data-key="owner"]');
  await ui.pick('林 林橙');
  board.on.areaAct = { ok: false, error: 'EDIT_UNCERTAIN' };
  await save(ui);
  const button = () => ui.find('.mc-create [data-mc="ar-save"]');
  assert.deepEqual([button().disabled, ui.text('.mc-create .mc-note span')[0].slice(0, 5), ui.message(), ui.sent().length], [true, '没等到结果', '', 1]);
  ui.find('[data-field="ar-f-name"]').focus();
  await ui.key('Enter', { meta: true });
  assert.equal(ui.sent().length, 1);
  await ui.press('刷新', '.mc-create');
  assert.deepEqual([button().disabled, ui.all('.mc-create .mc-note').length, ui.find('[data-field="ar-f-name"]').value], [false, 0, '也许']);
});

test('nobody changes a record that is locked, but others can be made beside it', async () => {
  const board = things();
  board.things[1].closed = true;
  const ui = await open({ board });
  assert.deepEqual([ui.buttons('.ar-hl'), ui.all('.mc-statebar button').length, ui.all('.ar-line button').length, ui.all('.ar-line .ar-sw').length], [['返回列表', '更多'], 0, 0, 3]);
  await ui.tap('[data-mc="ar-new"]');
  assert.equal(text(ui.find('.mc-create-head b')), '新建东西');
});

// ── Commands no page uses ──

test('a command no page uses opens with the record filled in, and the way back leads to the record', async () => {
  const ui = await open();
  const dots = ui.find('.ar-line [data-key="menu"]');
  await ui.tap('.ar-line [data-key="menu"]');
  assert.deepEqual([ui.menu(), label(dots)], [['忘掉'], '第 1 次：更多'], 'they belong to the record, not to one of its lines');
  ui.panel.closePop();
  await ui.row('东西 5');
  await ui.press('更多', '.ar-hl');
  assert.deepEqual([ui.menu(), ui.all('.mc-pop .mc-menu-sep').length], [['编辑', '复制', '扔掉', 'thing pause'], 1]);
  ui.board.on.cliScan = { version: '2.6.1', fingerprint: 'a'.repeat(64), scannedAt: Date.now(), partial: false, features: [], nodes: [{ path: 'thing', summary: '', group: 'core', leaf: false }, { path: 'thing pause', summary: 'Wait a while', leaf: true, kind: 'change' }] };
  await ui.pick('thing pause');
  assert.deepEqual([ui.panel.page, ui.panel.cli.view.selected, ui.panel.cli.view.run.values.args], ['cli', 'thing pause', [id(605)]]);
  assert.equal(ui.board.asked.some(([op]) => op === 'cliRun'), false, 'nothing runs before it was looked at');
  assert.equal(ui.panel.back(), true);
  await settle();
  assert.deepEqual([ui.panel.page, ui.current(), ui.at()], ['area', '东西 5', 'ar-do menu']);
});

// ── Bounds, and the other language ──

test('a long visit keeps a bounded number of forms, parts and texts', async () => {
  const board = things();
  for (let i = 0; i < 60; i++) board.things.push({ ...board.things[0], id: id(3000 + i), name: '多 ' + i, text: '说明 ' + i });
  const ui = await open({ board });
  await ui.press('编辑', '.ar-sec');
  await ui.type('ar-f-text', '没保存的');
  for (let i = 0; i < 45; i++) {
    await ui.row('多 ' + i);
    ui.areas.markdown('文 ' + i);
    ui.all('.ar-sec .mc-link')[0].click();
    await settle(2);
  }
  for (let i = 0; i < 30; i++) ui.areas.part('work', { days: i });
  const { forms } = ui.areas.state;
  assert.deepEqual([forms.size, [...forms.values()].filter((f) => f.dirty).length, ui.areas.rec.parts.size <= 12, ui.areas.texts.size <= 40], [20, 1, true, true], 'what was typed is the last to go');
});

test('the page speaks English as well', async () => {
  const ui = await open({ lang: 'en' });
  assert.deepEqual([ui.rows()[0], ui.sections(), Object.keys(ui.facts()), ui.text('[data-mc="ar-filter"]'), ui.buttons('.ar-hl')], ['On 2', ['Text Edit', 'Work 5 All 5'], ['Place', 'Times', 'Log'], ['Place'], ['Back to list', 'Start', 'More']]);
  await ui.tap('[data-mc="ar-new"]');
  await save(ui);
  assert.deepEqual([ui.text('.mc-create-head b'), wrong(ui)[0], ui.text('.mc-create-foot button')], [['New thing'], ['This is needed.'], ['Cancel', 'Create']]);
});
