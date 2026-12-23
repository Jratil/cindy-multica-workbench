// What a view can say of the fields and acts of its records (src/multica/areas/page.js): other kinds and values than the program
// names, fields it draws itself, what is wrong with a value, the state a change goes by, and what an act does besides.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, areaBoard, field, id } from './fixtures/board.js';
import { mount, settle, text } from './fixtures/window.js';

const change = (...names) => ({ act: 'update', names });
// A list of names with a colour each, as a view draws it: one can be added with Enter, renamed and taken away.
const chips = {
  own: (v, o) => (v || []).map((x, i) => `<span class="chip"><input type="text" class="mc-control" data-field="ar-t-tags" data-i="${i}"><button type="button" data-mc="ar-turn" data-key="tags" data-i="${i}">${o.esc(x)}</button></span>`).join('') +
    '<input type="text" class="mc-control" data-field="ar-t-tags" data-new="1" data-on="1">',
  turn: (v, data, typed) => (data.new ? (data.enter ? [...(v || []), typed] : v || []) : typed === undefined ? v.filter((_, i) => i !== Number(data.i)) : v.map((x, i) => (i === Number(data.i) ? typed : x))),
  text: (v, data) => (data.new ? '' : v[data.i]), to: (v) => (v || []).map((x) => x.trim()).filter(Boolean),
};
const notesView = {
  key: 'notes', page: 'notes', icon: 'skill', name: ['笔记', 'Notes'], find: ['搜索笔记', 'Search notes'], none: ['还没有', 'None yet'],
  row: (x) => ({ title: x.name, sub: [x.seen ? ['看过', 'seen'] : ['没看过', 'not seen']] }),
  head: (x) => ({ title: x.name, chips: [{ text: x.mood || '-', edit: change('mood') }, { text: x.until || '-', edit: change('until', 'day') }, { text: x.rare || '-', edit: change('rare') }, { text: x.every || '-', edit: change('every') }],
    main: { issue: x.issue, also: { act: 'see' }, label: ['打开任务', 'Open the issue'] }, menu: [{ act: 'update' }, { act: 'revert' }, { act: 'away' }] }),
  main: (x, o) => [
    { id: 'text', title: ['内容', 'Text'], text: x.text, edit: change('text') },
    { id: 'file', part: 'file', title: ['文件', 'File'], html: (p) => { const edit = { act: 'fileSave', names: ['content'], sub: 'a.md', row: p }; return o.editor(edit) || `<pre>${o.esc(p.content)}</pre>${o.can(edit) ? `<button type="button"${o.deed(edit)}>改</button>` : ''}`; } },
    { id: 'open', title: ['展开', 'Open'], html: String(o.opt('file') || '没有') },
  ],
  fields: {
    name: { label: ['名称', 'Name'], wrong: (v, x) => (v === '占用' && x.name !== v ? ['已经有这个名字。', 'This name is taken.'] : ''), note: ['改名后链接会变。', 'Links change with it.'] },
    mood: { label: ['心情', 'Mood'], values: ['bad', 'good', 'odd'], words: { good: ['好', 'Good'], bad: ['坏', 'Bad'] } }, every: { label: ['多久', 'How often'], values: ['30m', '2h'], words: { '30m': ['半小时', 'Half an hour'] } },
    until: { label: ['到什么时候', 'Until'], as: 'moment' }, day: { label: ['哪天', 'Day'], as: 'date', min: '2026-01-02' }, rare: { label: ['少用的', 'Rare'], spare: true }, tags: { label: ['标签', 'Tags'], wide: true, ...chips },
  },
  acts: {
    create: { title: ['新笔记', 'New note'], go: ['新建', 'Create'], opts: (v) => ({ file: v.name }) }, update: { label: ['编辑', 'Edit'], title: ['编辑笔记', 'Edit the note'], names: ['name', 'tags'], along: (x) => ({ revision: x.revision, other: 1 }) },
    fileSave: { opts: (v) => ({ file: v.content.length }) }, revert: { label: ['退回', 'Revert'], along: (x) => ({ revision: x.revision }) }, see: { turns: { seen: true } }, away: { label: ['收走', 'Put away'], gone: true, done: ['已收走。', 'Put away.'], undo: 'back' }, back: {},
  },
};
const REVISION = field('revision', 'number', { min: 1, required: true });
const notes = () => {
  const board = areaBoard(), note = (n, more = {}) => ({ id: id(n), name: '笔记 ' + (n - 800), mood: 'good', until: '', day: '', rare: '', every: '', tags: ['甲', '乙'], text: '原来的内容', revision: 4, seen: false, issue: { id: board.known('LAB-229'), key: 'LAB-229', title: '' }, ...more });
  const list = [note(801), note(802, { mood: 'late' })], file = { id: 'a.md', content: '第一版' }, gone = [];
  board.add('notes', { rows: list, inner: ['text', 'revision', 'tags'], info: { reads: ['list', 'open', 'file'], more: [], acts: {
    create: act([field('name', 'line', { required: true }), field('mood', 'choice', { values: ['good', 'bad', 'other'] })]),
    update: act([field('name', 'line'), field('mood', 'choice', { values: ['good', 'bad', 'other'] }), field('every', 'line'), field('until', 'line', { clear: true }), field('day', 'line', { clear: true }), field('rare', 'line'), field('tags', 'lines', { clear: true }), field('text', 'text'), REVISION]),
    fileSave: act([field('content', 'text')]), revert: act([REVISION]), see: act(), away: act(), back: act() } },
  parts: { file: () => ({ record: { ...file } }) },
  acts: { create: (p) => board.make('notes', list, note(803), p), fileSave: (p) => { file.content = p.values.content; return {}; }, revert: () => ({}), see: () => ({}), away: (p, x) => { gone.push(...list.splice(list.indexOf(x), 1)); return {}; }, back: () => { list.unshift(...gone.splice(0)); return {}; } } });
  for (const x of list) board.ids[x.name] = x.id;
  return Object.assign(board, { notes: list, file });
};
const open = (board = notes()) => mount({ board, page: 'notes', views: [notesView] });
const at = (ui, name) => ui.find(`[data-at="${name}"]`);

test('a view asks in its own way: a few values for a line, fewer of those the program has, a day and a moment', async () => {
  const ui = await open();
  await ui.chip(0);
  assert.deepEqual(ui.menu(), ['坏', '好 ✓'], 'in the order of the view, without what only one of the two knows');
  ui.panel.closePop(true);
  await ui.chip(3);
  assert.deepEqual(ui.menu(), ['半小时', '2h']);
  await ui.pick('2h');
  await ui.chip(1);
  assert.deepEqual(ui.all('.mc-pop input').map((el) => [el.type, el.getAttribute('min')]), [['datetime-local', null], ['date', '2026-01-02']]);
  await ui.type('ar-f-until', '2026-03-02T09:30');
  await ui.type('ar-f-day', '2026-03-05');
  await ui.key('Enter');
  assert.deepEqual(ui.sent(), [['update', { every: '2h', revision: 4 }], ['update', { until: new Date('2026-03-02T09:30').toISOString(), day: '2026-03-05', revision: 4 }]]);
  await ui.chip(1);
  assert.deepEqual([ui.find('[data-field="ar-f-until"]').value, ui.find('[data-field="ar-f-day"]').value], ['2026-03-02T09:30', '2026-03-05'], 'a moment is shown in the time of this computer');
  await ui.type('ar-f-until', '');
  await ui.key('Enter');
  assert.deepEqual(ui.sent().at(-1), ['update', { until: '', revision: 4 }]);
});

test('a page of the board on the web opens at its address, once the short name of the workspace is known', async () => {
  const board = notes(), views = [{ ...notesView, head: (x) => ({ title: x.name, menu: [{ web: 'settings?tab=' + x.mood, label: ['在网页端', 'On the web'] }] }) }], ui = await mount({ board, page: 'notes', views });
  board.add('workspace', { info: { reads: ['open'], more: [], acts: {} }, rows: [{ id: id(1), name: '小岛工作室', slug: 'island' }] });
  const go = async () => { board.took(); await ui.press('更多', '.ar-hl'); await ui.pick('在网页端'); const said = [board.took(), ui.text('.mc-link-cover bdi')]; ui.panel.closeWeb(); return said; };
  assert.deepEqual(await go(), [['workspace/open'], ['https://board.example.test/island/settings?tab=good']]);
  await ui.row('笔记 2');
  assert.deepEqual(await go(), [[], ['https://board.example.test/island/settings?tab=late']]);
});

test('ticks go by what the record itself has, and leave out what nobody can take away here', async () => {
  const board = notes(), people = [{ id: board.known('小岛助手'), name: '小岛助手' }];
  board.areas.notes.info.acts.give = act();
  board.areas.notes.acts.give = (p, x) => ({ ...board.record('notes', x) });
  const pick = (more) => ({ ...notesView, side: (x, o) => [[['给谁', 'For'], { html: 'x', links: [[['改', 'Edit'], { pick: 'people', have: people, from: ['agents', (a) => a.state !== 'archived' && { id: a.id, name: a.name, icon: o.avatar({ ...a, kind: 'agent' }) }], label: ['给谁', 'For'], add: 'give', ...more }]] }]] });
  const ui = await mount({ board, page: 'notes', views: [pick({})] });
  await ui.press('改', '.ar-side');
  assert.deepEqual(ui.menu(), ['巡检员', '文档管家', '翻译员', '评审员', '打包机器人']);
  await ui.pick('翻译员');
  assert.deepEqual(board.asked.at(-1)[1].sub, board.known('翻译员'));
  board.areas.notes.info.acts.take = act();
  const more = await mount({ board, page: 'notes', views: [pick({ off: 'take' })] });
  await more.press('改', '.ar-side');
  assert.equal(more.menu()[0], '小岛助手 ✓');
});

test('a menu of nothing but choices shows the present one, and an empty field says what that means', async () => {
  const days = (o) => ({ menu: [7, 30].map((n) => ({ opt: ['days', n], label: [`${n} 天`, `${n} days`], on: (o.opt('days') || 7) === n })) });
  const view = { ...notesView, side: (x, o) => [[['天数', 'Days'], { text: String(o.opt('days') || 7), edit: days(o) }]], fields: { ...notesView.fields, rare: { label: ['少用的', 'Rare'], empty: ['不限', 'No limit'] } } };
  const ui = await mount({ board: notes(), page: 'notes', views: [view] });
  await ui.tap('.ar-side .mc-pv');
  assert.deepEqual(ui.menu(), ['7 天 ✓', '30 天']);
  await ui.pick('30 天');
  assert.deepEqual([ui.facts().天数, ui.at()], ['30', 'ar-do menu']);
  await ui.chip(2);
  assert.equal(ui.find('[data-field="ar-f-rare"]').getAttribute('placeholder'), '不限');
});

test('a deed with values of its own is sent as it is, and opens the form only when something is still needed', async () => {
  const seen = [], create = { ...notesView.acts.create, start: (x) => { seen.push(x); return {}; } };
  const view = { ...notesView, acts: { ...notesView.acts, create }, head: (x) => ({ title: x.name, menu: [{ act: 'update', with: { mood: 'bad' }, label: ['不高兴', 'Unhappy'] }, { act: 'create', with: { mood: 'bad' }, label: ['新的一条', 'A new one'] }, { act: 'create', with: { name: '快的' }, label: ['马上记', 'At once'] }] }) };
  const ui = await mount({ board: notes(), page: 'notes', views: [view] }), pick = async (words) => { await ui.press('更多', '.ar-hl'); await ui.pick(words); };
  await pick('不高兴');
  await pick('新的一条');
  assert.deepEqual([ui.sent(), ui.text('.mc-pop .mc-field span')[0]], [[['update', { mood: 'bad', revision: 4 }]], '名称 *']);
  await ui.type('ar-f-name', '第三条');
  await ui.key('Enter');
  await pick('马上记');
  assert.deepEqual(ui.sent().slice(1), [['create', { mood: 'bad', name: '第三条' }], ['create', { name: '快的' }]]);
  assert.deepEqual([ui.board.asked.filter(([op]) => op === 'areaAct').map(([, p]) => p.id), seen], [[id(801), undefined, undefined], [null]], 'another record of a list is about none of them, wherever it is made');
});

test('a rare field stands behind the others, but not when it is all there is', async () => {
  const ui = await open();
  await ui.chip(2);
  assert.deepEqual([ui.text('.mc-pop .mc-field span')[0], ui.all('[data-mc="ar-wide"]').length, ui.at()], ['少用的', 0, 'ar-f-rare']);
});

test('a view says what is wrong with a value, and more about a field below it', async () => {
  const ui = await open();
  await ui.press('更多', '.ar-hl');
  await ui.pick('编辑');
  assert.deepEqual(ui.text('.mc-field .mc-hint'), ['改名后链接会变。']);
  await ui.type('ar-f-name', '占用');
  await ui.key('Enter', { meta: true });
  assert.deepEqual([ui.text('.mc-field-error'), ui.sent()], [['已经有这个名字。'], []]);
});

test('a field that its view draws turns with each press and Enter, and leaves what is being typed alone', async () => {
  const ui = await open(), fields = () => ui.all('[data-field="ar-t-tags"]'), put = async (el, value) => { el.focus(); el.select(); ui.put(el, value); await settle(3); };
  await ui.press('更多', '.ar-hl');
  await ui.pick('编辑');
  const box = ui.all('.mc-field')[1];
  assert.deepEqual([box.tagName, fields().map((el) => el.value)], ['DIV', ['甲', '乙', '']], 'no label, whose press would press the first button');
  const first = fields()[0];
  await put(first, '甲一');
  assert.ok(first === fields()[0], 'typing draws nothing anew');
  await put(fields()[2], '丙');
  await ui.key('Enter');
  assert.deepEqual([fields().map((el) => el.value), ui.doc.activeElement.dataset.new, ui.all('.mc-create').length], [['甲一', '乙', '丙', ''], '1', 1], 'Enter is for the field and sends nothing');
  await ui.press('乙', '.mc-create');
  assert.deepEqual([fields().map((el) => el.value), ui.sent()], [['甲一', '丙', ''], []]);
  await put(fields()[1], '  ');
  await ui.key('Enter', { meta: true });
  assert.deepEqual(ui.sent(), [['update', { tags: ['甲一'], revision: 4 }]], 'sent as the view says');
});

test('the state a change began with goes along; when somebody was faster what was typed stays, and is saved on the new state', async () => {
  const board = notes(), ui = await open(board), field = () => ui.find('[data-field="ar-f-text"]'), note = () => ui.text('.mc-desc-note span');
  await ui.press('编辑', '[data-at="text"]');
  await ui.type('ar-f-text', '我写的');
  Object.assign(board.notes[0], { text: '别人写的', revision: 5 });
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.deepEqual([field().value, note()], ['我写的', []], 'the program looks after that itself');
  board.on['areaAct notes/update'] = (p, answer) => (p.values.revision === board.notes[0].revision ? answer() : { ok: false, error: 'CHANGED' });
  field().focus();
  await ui.key('Enter', { meta: true });
  assert.deepEqual([ui.sent(), field().value, note()[0], ui.message()], [[['update', { text: '我写的', revision: 4 }]], '我写的', '刚被别人改过，没有保存。再存一次会换成这里的内容。', '']);
  await ui.press('看现在的');
  assert.equal(text(ui.find('.mc-desc-editing .ar-below')), '别人写的');
  const real = board.on['areaAct notes/update'];
  board.on['areaAct notes/update'] = { ok: false, error: 'BUSY' };
  await ui.press('保存', '[data-at="text"]');
  board.on['areaAct notes/update'] = real;
  await ui.press('保存', '[data-at="text"]');
  assert.deepEqual([ui.sent().at(-1), field(), text(at(ui, 'text').querySelector('.mc-markdown'))], [['update', { text: '我写的', revision: 5 }], null, '我写的']);
  board.on['areaAct notes/revert'] = { ok: false, error: 'CHANGED' };
  board.took();
  await ui.press('更多', '.ar-hl');
  await ui.pick('退回');
  assert.deepEqual([ui.sent(), ui.message(), board.asked.length > 1], [[['revert', { revision: 5 }]], '操作未完成 刚被别人改过，这次没有生效。看过新的再来一次。', true], 'without a form it is said, and the record read again');
});

test('a program that does not take the state of a record is not told it', async () => {
  const board = notes();
  board.areas.notes.info.acts.update.fields = board.areas.notes.info.acts.update.fields.filter((f) => f.name !== 'revision');
  const ui = await open(board);
  await ui.chip(0);
  await ui.pick('坏');
  assert.deepEqual(ui.sent(), [['update', { mood: 'bad' }]]);
});

test('a text of a part is edited by what the part says of it, and shows the new one at once', async () => {
  const board = notes(), ui = await open(board), pre = () => text(at(ui, 'file').querySelector('pre'));
  board.notes[0].hidden = ['content'];
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  await ui.press('改', '[data-at="file"]');
  assert.equal(ui.find('[data-field="ar-f-content"]').value, '第一版', 'what is left out of the record has nothing to do with it');
  board.file.content = '第二版';
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.equal(ui.text('.mc-desc-note span')[0], '原来的内容已经变了，保存会覆盖它。', 'it goes by the part as it is now');
  await ui.type('ar-f-content', '第三版');
  let answer;
  board.on['areaRead notes/file'] = (p, real) => new Promise((resolve) => { answer = () => resolve(real()); });
  await ui.key('Enter', { meta: true });
  assert.deepEqual([ui.sent(), pre(), text(at(ui, 'open')).includes('3'), !!answer], [[['fileSave', 'a.md', { content: '第三版' }]], '第三版', true, true], 'before the part was read again');
  answer();
  board.on = {};
  await settle();
  assert.equal(pre(), '第三版');
  board.file.hidden = ['content'];
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  await ui.press('改', '[data-at="file"]');
  assert.deepEqual([ui.find('[data-field="ar-f-content"]'), ui.message().length > 0], [null, true]);
});

test('something done besides shows at once, waits for a free line and says nothing when it fails', async () => {
  const board = notes(), ui = await open(board), { panel } = ui;
  let answer;
  board.on.detail = (p, real) => new Promise((resolve) => { answer = () => resolve(real()); });
  board.on['areaAct notes/see'] = { ok: false, error: 'TIMEOUT' };
  board.took();
  await ui.press('打开任务', '.ar-hl');
  assert.deepEqual([board.asked.map(([op]) => op), ui.areas.state.errands.length, ui.areas.book.rows[0].seen], [['detail'], 1, true], 'the issue comes first');
  answer();
  await settle();
  assert.deepEqual([board.asked.map(([op, p]) => op + (p.act ? ' ' + p.act : '')).filter((op) => op !== 'extensionIssue').slice(0, 3), board.clashed, ui.message()], [['detail', 'areaAct see', 'directory'], undefined, ''], 'then this, and then what the issue lacks');
  assert.equal(panel.back(), true);
  await settle();
  assert.deepEqual([ui.rows()[0], panel.page], ['笔记 1 没看过', 'area'], 'back there it is as the board has it');
});

test('a change on its way in the background is not cut short', async () => {
  const board = notes(), ui = await open(board), { panel } = ui;
  let answer;
  board.on['areaAct notes/see'] = () => new Promise((resolve) => { answer = () => resolve({ ok: true }); });
  ui.areas.besides({ act: 'see', id: id(801) });
  ui.areas.next();
  await settle(3);
  assert.deepEqual([panel.busy.quiet, panel.held], [true, true]);
  await ui.chip(0);
  await ui.pick('坏');
  assert.equal(ui.sent().length, 1, 'what comes next waits for it');
  answer();
  await settle();
  assert.deepEqual([ui.sent().map(([name]) => name), board.clashed], [['see', 'update'], undefined]);
  board.on = { 'areaAct notes/update': (p, real) => new Promise((resolve) => { answer = () => resolve(real()); }) };
  await ui.chip(0);
  await ui.pick('好');
  ui.areas.besides({ act: 'see', id: id(802) });
  ui.areas.next();
  answer();
  await settle();
  assert.deepEqual([ui.sent().slice(2).map(([name]) => name), board.clashed], [['update', 'see'], undefined], 'nor is one lost that came meanwhile');
});

test('what an act took away can be brought back from the message, and a new record leads to what the act names', async () => {
  const board = notes(), ui = await open(board);
  await ui.press('更多', '.ar-hl');
  await ui.pick('收走');
  assert.deepEqual([ui.rows(), ui.message()], [['笔记 2 没看过'], '已收走。']);
  await ui.press('撤销');
  assert.deepEqual([ui.sent().map(([name]) => name), ui.rows()], [['away', 'back'], ['笔记 1 没看过', '笔记 2 没看过']]);
});
