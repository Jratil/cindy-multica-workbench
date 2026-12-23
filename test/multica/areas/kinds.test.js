// The other kinds of pages the engine draws (src/multica/areas/page.js), beside lists with records: one record without a list, rows
// without a page of their own, tabs that share an answer, and what the program searches for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, areaBoard, field, id } from './fixtures/board.js';
import { label, mount, nameOf, settle, text } from './fixtures/window.js';


// A page whose tabs stand beside it: one record without a list, and rows without a page of their own.
const RULES = { open: ['开放', 'Open'], closed: ['关闭', 'Closed'] };
const spaceView = {
  key: 'space', page: 'space', icon: 'people', name: ['概况', 'About'], list: 'none',
  head: (x) => ({ title: x.name, chips: [{ text: RULES[x.rule], edit: { act: 'update', names: ['rule'] } }] }),
  main: (x) => [{ id: 'context', title: ['背景', 'Context'], text: x.context, edit: { act: 'update', names: ['context'] }, none: ['还没有', 'Nothing yet'] }],
  side: (x, o) => [[['创建', 'Created'], { text: o.date(x.created) }]],
  fields: { rule: { label: ['规则', 'Rule'], words: RULES }, context: { label: ['背景', 'Context'] } },
};
const labelsView = {
  key: 'labels', page: 'space', icon: 'skill', name: ['标签', 'Labels'], find: ['搜索标签', 'Search labels'], none: ['还没有标签', 'No labels yet'], list: 'flat', adding: ['新建标签', 'New label'],
  line: (x) => ({ text: x.name, small: [x.color], menu: [{ act: 'update', row: x }, { act: 'delete' }] }),
  fields: { name: { label: ['名称', 'Name'] }, color: { label: ['颜色', 'Color'] } },
  acts: { create: { title: ['新建标签', 'New label'], go: ['新建', 'Create'], done: ['已新建。', 'Created.'] }, update: { label: ['编辑', 'Edit'], title: ['编辑标签', 'Edit the label'] },
    delete: { label: ['删除', 'Delete'], ask: ['删除后任务上也没有它了。', 'Issues lose it, too.'], done: ['已删除。', 'Deleted.'], gone: true } },
};
// A page the program searches for.
const findView = {
  key: 'finds', page: 'finds', icon: 'skill', name: ['找技能', 'Find skills'], find: ['搜索技能库', 'Search the store'], none: ['没有', 'None'], asks: true,
  row: (x) => ({ title: x.name, sub: x.note }), head: (x) => ({ title: x.name, main: { act: 'update', with: { on: true }, label: ['装上', 'Install'] } }), main: (x) => [{ id: 'text', title: ['说明', 'About'], text: x.text }],
};
const LABEL = [field('name', 'line', { required: true, max: 40 }), field('color', 'color')];
const spaceBoard = () => {
  const board = areaBoard(), labels = [['缺陷', '#d92d20'], ['体验', '#2e7d32'], ['文档', '#1565c0']].map(([name, color]) => ({ id: board.known('label ' + name), name, color }));
  board.add('space', { info: { reads: ['open'], more: [], acts: { update: act([field('rule', 'choice', { values: ['open', 'closed'] }), field('context', 'text', { clear: true })]) } },
    rows: [{ id: id(900), name: '小岛工作室', rule: 'open', context: '做**应用**的地方。', created: board.at(200) }] });
  board.add('labels', { info: { reads: ['list'], more: [], acts: { create: act(LABEL), update: act(LABEL), delete: act([], { danger: true }) } }, rows: labels,
    acts: { create: (p) => { const x = { id: id(901), ...p.values }; labels.push(x); return { id: x.id }; }, delete: (p, x) => { labels.splice(labels.indexOf(x), 1); return {}; } } });
  return board;
};

test('a page of one record has its tabs as the list, reads only that record and changes it in place', async () => {
  const board = spaceBoard(), ui = await mount({ board, page: 'space', views: [spaceView, labelsView] });
  assert.deepEqual(board.took(), ['space/open', 'info space']);
  assert.deepEqual([ui.rows(), ui.text('.ar-hl h3'), ui.text('.mc-search-input').length, ui.text('.mc-seg-bar').length], [['概况', '标签'], ['小岛工作室'], 0, 0]);
  assert.deepEqual([ui.chips(), text(ui.section('背景').querySelector('.mc-markdown')), Object.keys(ui.facts())], [['开放'], '做 应用 的地方。', ['创建']]);
  await ui.tap('.mc-statebar button');
  assert.deepEqual(ui.menu(), ['开放 ✓', '关闭']);
  await ui.pick('关闭');
  assert.deepEqual([ui.sent(), ui.chips(), ui.message()], [[['update', { rule: 'closed' }]], ['关闭'], '已保存。']);
});

test('a page of rows has them as lines: searched, made, changed and deleted without a record to open', async () => {
  const board = spaceBoard(), ui = await mount({ board, page: 'space', views: [spaceView, labelsView] });
  await ui.press('标签');
  assert.deepEqual([board.took(), ui.lines(), ui.text('.ar-hl h3'), ui.rows()], [['space/open', 'info space', 'labels/list', 'info labels'], ['缺陷 #d92d20', '体验 #2e7d32', '文档 #1565c0'], ['标签'], ['概况', '标签 3']]);
  await ui.key('f', { meta: true });
  assert.deepEqual([ui.at(), ui.panel.finder.out, ui.root.classList.contains('mc-finding')], ['ar-query', true, false], 'its lines are on show already');
  const page = ui.find('.ar-main');
  page.scrollTop = 50;
  await ui.type('ar-query', '文');
  assert.deepEqual([ui.lines(), page.scrollTop], [['文档 #1565c0'], 0], 'looked at from the first one, also beside the tabs');
  await ui.type('ar-query', '');
  assert.equal(page.scrollTop, 50);
  await ui.press('新建标签', '.ar-hl');
  await ui.type('ar-f-name', '性能');
  assert.deepEqual([ui.all('.mc-pop .mc-field').length, ui.all('.mc-create').length], [2, 0], 'a form of a few short fields stands at its button');
  await ui.press('新建', '.mc-pop');
  assert.deepEqual([ui.sent(), ui.lines().length, ui.all('.mc-pop').length, ui.message(), ui.at()], [[['create', { name: '性能' }]], 4, 0, '已新建。', 'ar-do create'], 'the next one can follow');
  assert.deepEqual(board.took(), ['do labels/create', 'labels/list'], 'the answer did not say what became of the list');
  await ui.tap('.ar-line [data-key="menu"]');
  await ui.pick('编辑');
  await ui.type('ar-f-name', '故障');
  await ui.key('Enter', { meta: true });
  assert.deepEqual([ui.lines()[0], board.took()], ['故障 #d92d20', ['do labels/update label 缺陷']], 'the row takes over what the answer says');
  await ui.tap('.ar-line [data-key="menu"]');
  await ui.pick('删除');
  assert.deepEqual([ui.text('.mc-confirm').length, text(ui.find('.mc-confirm span'))], [1, '删除后任务上也没有它了。']);
  // Somebody else makes one meanwhile. The question stays where it was asked.
  board.areas.labels.list.unshift({ id: id(902), name: '接口', color: '#00838f' });
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.deepEqual([ui.lines().slice(0, 2), ui.asked(), board.took()], [['接口 #00838f', '故障 #d92d20'], '故障', ['labels/list']]);
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.sent().at(-1), ui.lines(), board.took()], [['delete', {}], ['接口 #00838f', '体验 #2e7d32', '文档 #1565c0', '性能'], ['do labels/delete label 缺陷']]);
});

test('what is made on a page without a list belongs to the record on show', async () => {
  const board = spaceBoard(), make = { act: 'create', label: ['再来一个', 'One more'], names: ['name'], start: (x) => ({ name: x.name + ' 里的' }) };
  board.areas.space.info.acts.create = act(LABEL);
  board.on['areaAct space/create'] = { ok: true };
  const ui = await mount({ board, page: 'space', views: [{ ...spaceView, main: () => [{ id: 'more', title: ['更多', 'More'], html: '-', links: [[make.label, make]] }] }] });
  // A part of an issue is such a page: it holds that issue.
  ui.areas.rec = ui.areas.hold(ui.areas.view, id(900), { id: id(900), name: '小岛' });
  ui.areas.paint();
  await settle();
  await ui.press('再来一个', '.ar-main');
  await ui.press('新建', '.mc-pop');
  const [, sent] = board.asked.filter(([op]) => op === 'areaAct').at(-1);
  assert.deepEqual([sent.id, sent.values], [id(900), { name: '小岛工作室 里的' }]);
});

test('a form that is opened at a row begins with what that row has, and on a page of one record with what is on show', async () => {
  const board = spaceBoard(), about = { act: 'update', label: ['改背景', 'Change it'], names: ['rule', 'context'], start: (x) => ({ context: x.name + '：' }) }, copy = { label: ['复制', 'Copy'], title: ['复制标签', 'Copy the label'], names: ['name', 'color'], start: (x) => ({ name: x.name + ' 2' }) };
  board.areas.labels.info.acts.copy = act(LABEL);
  const ui = await mount({ board, page: 'space', views: [{ ...spaceView, main: () => [{ id: 'more', title: ['更多', 'More'], html: '-', links: [[about.label, about]] }] }, { ...labelsView, line: (x) => ({ text: x.name, menu: [{ act: 'copy' }] }), acts: { ...labelsView.acts, copy } }] });
  await ui.press('改背景');
  assert.equal(ui.find('[data-field="ar-f-context"]').value, '小岛工作室：');
  await ui.press('取消');
  await ui.press('标签');
  ui.click(ui.all('.ar-line [data-key="menu"]')[1]);
  await settle();
  await ui.pick('复制');
  assert.equal(ui.find('[data-field="ar-f-name"]').value, '体验 2');
});

test('of a list with a group that has no head the others stand closed below it, also when it is empty itself', async () => {
  const board = spaceBoard(), view = { ...labelsView, groups: { on: '', away: ['已归档', 'Archived'] }, group: (x) => (x.away ? 'away' : 'on'), folded: ['away'] }, own = board.areas.labels.list;
  own[1].away = true;
  const ui = await mount({ board, page: 'space', views: [spaceView, view] }), open = async () => { await ui.tap('.mc-listfoot [data-mc="ar-refresh"]'); return [ui.all('.ar-main .mc-group-h').map(text), ui.lines().length, ui.text('.ar-main .ar-none')]; };
  await ui.press('标签');
  assert.deepEqual(await open(), [['已归档 1'], 2, []]);
  for (const x of own) x.away = true;
  const other = await mount({ board, page: 'space', views: [spaceView, view] });
  await other.press('标签');
  assert.deepEqual([other.text('.ar-main .ar-none'), other.all('.ar-main .mc-group-h').map(text), other.lines().length], [['还没有标签'], ['已归档 3'], 0]);
  await other.type('ar-query', '文档');
  assert.deepEqual([other.text('.ar-main .ar-none'), other.lines().length], [[], 1]);
});

test('of a record that is not opened its parts say how it is: they are read anew, and end the doubt', async () => {
  const board = spaceBoard(), parts = { ...spaceView, whole: true, head: null, main: () => [{ id: 'rows', part: 'list', title: ['规则', 'Rules'], rows: (p) => p.rows, row: (r) => ({ text: r.id, menu: [{ act: 'update', names: ['rule'], sub: r.id, row: r }] }) }], side: () => [] };
  board.areas.space.info.reads.push('list');
  let rule = 'open';
  const rows = () => board.rows([{ id: 'a ' + rule, rule }]);
  board.on['areaRead space/list'] = () => ({ ...rows(), at: Date.now() });
  const ui = await mount({ board, page: 'space', views: [{ ...parts, head: () => ({ title: '规则' }) }, labelsView] }), change = async () => { await ui.tap('.ar-line [data-key="menu"]'); await ui.pick('规则'); await ui.pick('关闭'); };
  assert.deepEqual(board.took(), ['info space', 'space/list']);
  board.on['areaAct space/update'] = { ok: false, error: 'TIMEOUT' };
  await change();
  assert.deepEqual([ui.all('.ar-line button').length, ui.all('.ar-head .mc-note').length], [0, 1]);
  board.took();
  await ui.press('刷新', '.ar-head');
  assert.deepEqual([board.asked.filter(([, p]) => p.fresh).length, board.took(), ui.all('.ar-line button').length, ui.all('.ar-head .mc-note').length], [1, ['space/list'], 1, 0]);
  board.on['areaAct space/update'] = (p) => { rule = p.values.rule; return { ok: true, read: 'list', ...rows() }; };
  await change();
  assert.deepEqual([ui.lines(), board.took().slice(1)], [['a closed'], []], 'rows of a part come with the answer, whatever its name is');
});

test('a page the program searches for asks once Enter is pressed, with the words, and says when nothing was found', async () => {
  const board = areaBoard(), found = [{ id: id(910), name: '前端规范', note: '写页面', text: '怎么写页面。' }];
  board.add('finds', { info: { reads: ['list', 'open'], more: [], acts: {} }, rows: found });
  const said = [];
  board.on['areaRead finds/list'] = (p, answer) => { said.push(p.query); return p.query === '空' ? { rows: [], total: 0, at: Date.now() } : answer(); };
  const ui = await mount({ board, page: 'finds', views: [findView] });
  assert.deepEqual([said, ui.text('.ar-main .mc-empty b')], [[], ['搜索技能库']]);
  await ui.type('ar-query', '前端');
  assert.deepEqual(said, [], 'nothing is asked while somebody types');
  await ui.key('Enter');
  assert.deepEqual([said, ui.rows(), ui.text('.ar-hl h3')], [['前端'], ['前端规范 写页面'], ['前端规范']]);
  ui.panel.finder.list().scrollTop = 80;
  await ui.type('ar-query', '空');
  assert.equal(ui.panel.finder.list().scrollTop, 80, 'what was found before stays as it is until then');
  await ui.key('Enter');
  assert.deepEqual([said, ui.text('.ar-main .mc-empty b')], [['前端', '空'], ['没有找到']]);
});

test('while other words are searched for the list waits, what is typed asks nothing, and a record that is all there is opens nothing', async () => {
  const board = areaBoard(), had = areaBoard(), list = [{ id: id(920), name: '前端规范' }], found = [{ name: '写页面', url: 'https://skills.example.test/a', text: '怎么写。' }];
  board.add('store', { info: { reads: ['list', 'find'], more: [], acts: { import: act([field('url', 'url', { required: true })]) } }, rows: list,
    acts: { import: (p) => { const x = { id: id(921), name: '写页面' }; list.push(x); return { id: x.id, note: p.values.url }; } } });
  let answer;
  board.on['areaRead store/find'] = () => new Promise((resolve) => { answer = () => resolve({ rows: found, total: 1, at: Date.now() }); });
  const own = { key: 'store', page: 'store', icon: 'skill', name: ['已装', 'Installed'], find: ['搜索', 'Search'], none: ['没有', 'None'], row: (x) => ({ title: x.name }), head: (x) => ({ title: x.name }), main: () => [], add: [] };
  const find = { ...own, key: 'found', area: 'store', read: 'find', name: ['找新的', 'Find'], find: ['搜索技能库', 'Search the store'], asks: true, whole: true, id: (x) => x.url,
    head: (x) => ({ title: x.name, main: { act: 'import', id: '', with: { url: x.url }, label: ['装上', 'Install'] } }), main: (x) => [{ id: 'text', title: ['说明', 'About'], text: x.text }], acts: { import: { shows: 'store', done: ['已装上。', 'Installed.'] } } };
  const ui = await mount({ board, page: 'store', views: [own, find] }), ask = async (words) => { await ui.type('ar-query', words); await ui.key('Enter'); }, reads = () => board.took().filter((x) => x.includes('find')).length;
  await ui.tap('[data-key="found"]');
  await ask('页面');
  assert.deepEqual([reads(), ui.text('.ar-list .ar-wait').length], [1, 1]);
  await ui.type('ar-query', '页面怎么写');
  ui.areas.paint();
  answer();
  await settle();
  assert.deepEqual([ui.rows(), ui.current(), reads(), ui.text('.mc-seg-bar button')], [['写页面'], '写页面', 0, ['已装 1', '找新的']], 'it goes by the words that were given with Enter, and its tab has no number');
  await ask('别的');
  assert.deepEqual([ui.text('.ar-list .ar-wait').length, ui.rows().length], [1, 1], 'what other words found is no answer');
  answer();
  await settle();
  board.took();
  await ui.press('装上', '.ar-hl');
  assert.deepEqual([ui.sent(), ui.areas.key, ui.current(), ui.message()], [[['import', { url: 'https://skills.example.test/a' }]], 'store', '写页面', '已装上。 https://skills.example.test/a']);
  await ui.tap('[data-key="found"]');
  await ui.tap('[data-mc="ar-clear-query"]');
  assert.deepEqual([ui.text('.ar-main .mc-empty b'), ui.rows().length, had.asked.length], [['搜索技能库'], 1, 0]);
});

test('a page whose tabs stand beside it has them over its name in a narrow window, up to four, and as a menu beyond that', async () => {
  const board = spaceBoard(), five = ['a', 'b', 'c'].map((key) => ({ ...labelsView, key, area: 'labels', name: ['第 ' + key, key] }));
  const few = await mount({ board: spaceBoard(), page: 'space', views: [spaceView, labelsView] });
  assert.deepEqual([few.text('.ar-head .mc-seg-list button'), few.all('.mc-back').length, few.all('.ar-parts').length], [['概况', '标签'], 0, 0]);
  await few.tap('.ar-head .mc-seg-list [data-key="labels"]');
  few.find('[data-ar="list"]').getClientRects = () => [];
  assert.deepEqual([few.current(), few.areas.back()], ['标签', false], 'there is no list to go back to');
  const ui = await mount({ board, page: 'space', views: [spaceView, labelsView, ...five] });
  assert.equal(ui.all('.ar-head .mc-seg-list').length, 0);
  await ui.tap('.ar-parts');
  assert.deepEqual(ui.menu(), ['概况 ✓', '标签', '第 a', '第 b', '第 c']);
  await ui.pick('标签');
  assert.deepEqual([ui.current(), ui.lines().length], ['标签', 3]);
});

test('a row whose change has an unclear end is left alone until its list was read again, which the message offers', async () => {
  const board = spaceBoard(), ui = await mount({ board, page: 'space', views: [spaceView, labelsView] });
  await ui.press('标签');
  board.on['areaAct labels/delete'] = { ok: false, error: 'TIMEOUT' };
  await ui.tap('.ar-line [data-key="menu"]');
  await ui.pick('删除');
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.all('.ar-line').map((el) => el.querySelectorAll('button').length), ui.message().includes('没等到结果')], [[0, 1, 1], true]);
  board.took();
  await ui.press('刷新', '.co-feedback');
  assert.deepEqual([board.took(), ui.all('.ar-line').map((el) => el.querySelectorAll('button').length)], [['labels/list'], [1, 1, 1]]);
});

test('a form that sends all of something is made from a list that is not old', async (t) => {
  const board = spaceBoard(), fresh = { ...labelsView, acts: { ...labelsView.acts, update: { ...labelsView.acts.update, fresh: true } } }, ui = await mount({ board, page: 'space', views: [spaceView, fresh] });
  await ui.press('标签');
  const edit = async () => { board.took(); await ui.tap('.ar-line [data-key="menu"]'); await ui.pick('编辑'); return [board.took(), ui.all('[data-field="ar-f-name"]').map((el) => el.value)]; };
  assert.deepEqual(await edit(), [[], ['缺陷']]);
  ui.panel.closePop(true);
  t.mock.method(Date, 'now', () => new Date().getTime() + 120e3);
  board.areas.labels.list[0].name = '别人改的';
  assert.deepEqual(await edit(), [['labels/list'], ['别人改的']]);
  ui.panel.closePop(true);
  ui.areas.book.list.at -= 240e3;
  board.areas.labels.list.shift();
  assert.deepEqual([await edit(), ui.lines().length], [[['labels/list'], []], 2], 'one that is gone opens none');
});

// ── Tabs of one area ──

// Four tabs: two of them are the same list, and one of these shows only a part of it.
const mailTab = (key, name, more) => ({ key, page: 'mail', area: 'mail', icon: 'agent', name, find: ['搜索', 'Search'], none: ['没有', 'None'], list: 'flat',
  line: (x) => ({ text: x.name, small: [x.read ? ['已读', 'read'] : ['未读', 'unread']], acts: [{ act: 'read', label: ['标为已读', 'Mark as read'], icon: 'eye', bare: true }], menu: [{ act: 'away' }, { sep: true }, { opt: ['wide', true], label: ['展开', 'Open'] }] }),
  acts: { read: { turns: { read: true }, done: '' }, allRead: { turns: { read: true }, done: '' }, away: { gone: true, after: ['mailAway'], label: ['收走', 'Put away'], done: ['已收走。', 'Put away.'] } }, ...more });
const mailViews = [
  mailTab('mailNew', ['新的', 'New'], { called: ['信箱', 'Mail'], only: (x) => !x.read, add: (rows) => [rows.some((x) => !x.read) && { act: 'allRead', label: ['全部已读', 'All read'], icon: 'eye' }], waits: (x) => !x.read }),
  mailTab('mailAll', ['全部', 'All'], { end: ['只有最近 30 天的', 'The last 30 days'], sort: (a, b) => a.name.localeCompare(b.name), add: [] }), mailTab('mailAway', ['收走的', 'Away'], { read: 'away', add: [] }), mailTab('mailLate', ['以后', 'Later'], { read: 'late', add: [] }),
];
const mailBoard = () => {
  const board = areaBoard(), list = [['c', false], ['b', true], ['a', false]].map(([name, read]) => ({ id: board.known('mail ' + name), name, read })), away = [];
  board.add('mail', { info: { reads: ['list', 'away'], more: [], acts: { read: act(), allRead: act(), away: act() } }, rows: list,
    acts: { read: () => ({}), allRead: () => ({}), away: (p, x) => { away.push(...list.splice(list.indexOf(x), 1)); return {}; } } });
  board.on['areaRead mail/away'] = () => ({ ...board.rows(away), at: Date.now() });
  return board;
};

test('tabs that ask the same share the answer, one shows a part of it, and one whose read the program has not is not there', async () => {
  const board = mailBoard(), ui = await mount({ board, page: 'mail', views: mailViews });
  assert.deepEqual([board.took(), ui.areas.title, ui.rows(), ui.lines()], [['mail/list', 'info mail'], '信箱', ['新的 2', '全部 3', '收走的'], ['c 未读', 'a 未读']]);
  await ui.tap('[data-key="mailAll"]');
  assert.deepEqual([board.took(), ui.lines(), ui.text('.ar-main .ar-none')], [[], ['a 未读', 'b 已读', 'c 未读'], ['只有最近 30 天的']]);
});

test('what becomes of a row that an act names shows at once on every tab, and only the tab it goes to is read again', async () => {
  const board = mailBoard(), ui = await mount({ board, page: 'mail', views: mailViews });
  await ui.tap('[data-key="mailAway"]');
  await ui.tap('[data-key="mailNew"]');
  board.took();
  assert.deepEqual([label(ui.find('.ar-line .mc-ibtn')), text(ui.find('.ar-line .mc-ibtn'))], ['标为已读', ''], 'an act without words says them to whoever hears the page');
  await ui.press('标为已读');
  assert.deepEqual([ui.lines(), board.took(), ui.areas.marks('mail')], [['c 已读', 'a 未读'], ['do mail/read mail c'], { badge: 1 }], 'it stays where it is');
  await ui.press('全部已读');
  assert.deepEqual([ui.lines(), ui.buttons('.ar-hl').includes('全部已读')], [['c 已读', 'a 已读'], false]);
  await ui.tap('.ar-line [data-key="menu"]');
  assert.deepEqual([ui.menu(), ui.all('.mc-pop .mc-menu-sep').length], [['收走', '展开'], 1]);
  await ui.pick('收走');
  assert.deepEqual([ui.lines(), ui.message()], [['a 已读'], '已收走。']);
  board.took();
  await ui.tap('[data-key="mailAll"]');
  assert.deepEqual([ui.lines(), board.took()], [['a 已读', 'b 已读'], []]);
  await ui.tap('[data-key="mailAway"]');
  assert.deepEqual([ui.lines(), board.took()], [['c 未读'], ['mail/away']]);
});

test('from outside a page opens at the tab that was on show last, and at a view when a record of it is named', async () => {
  const board = areaBoard(), ui = await mount({ board, page: '' }), visit = async (...args) => { ui.areas.visit(...args); await settle(); };
  await visit('agents');
  await ui.tap('[data-mc="ar-tab"][data-key="squads"]');
  await visit('automations');
  await visit('agents');
  assert.deepEqual([ui.areas.key, ui.current()], ['squads', '体验小队']);
  await visit('agents', board.known('翻译员'));
  assert.deepEqual([ui.areas.key, ui.current(), nameOf(ui.doc.activeElement)], ['agents', '翻译员', 'mc-title']);
});
