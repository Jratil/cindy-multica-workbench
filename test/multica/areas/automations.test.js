// The page of the automations (src/multica/areas/views/automations.js) in the real panel on a made-up board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { label, mount, settle, text } from './fixtures/window.js';

const cards = (ui) => ui.all('.ar-card').map(text);
const card = async (ui, i, words) => { ui.all('.ar-card [data-key="menu"]')[i].focus(); ui.click(ui.all('.ar-card [data-key="menu"]')[i]); if (words) await ui.pick(words); };

test('the list says when each one runs and whether the last time went wrong; those that rest stand below', async () => {
  const ui = await mount({ page: 'automations' }), rows = ui.rows();
  assert.deepEqual([rows[0], rows[1], rows[3], rows[4], rows[5]], ['启用 3', '每日站会摘要 工作日 09:00 · 下次明天', '同步翻译词条 每 6 小时 · 上次出错', '已暂停 1', '周报草稿 每周五 17:00']);
  assert.match(rows[2], /^依赖安全巡检 每周一 08:00 · 下次\d+月\d+日$/);
  assert.deepEqual([ui.all('.ar-list .ar-red[role="img"]').map(label), ui.areas.state.books.get('automations').rows.length], [['上次出错'], 4]);
  assert.deepEqual(ui.board.took().slice(0, 2), ['automations/list', 'automations/open 每日站会摘要']);
});

test('one automation shows its task, its runs with a strip of the latest, and what starts it', async () => {
  const ui = await mount({ page: 'automations' }), runs = ui.lines('runs');
  assert.deepEqual([ui.chips(), ui.sections()], [['启用', '工作日 09:00', '小岛助手'], ['要做的事 编辑', '运行记录 42']]);
  assert.deepEqual([runs.length, /^成功 今天 09:00 2 分 14 秒 LAB-240$/.test(runs[0]), runs[2].startsWith('成功 · 手动'), runs[3].startsWith('没跑成：机器不在线')], [8, true, true, true]);
  assert.deepEqual([ui.all('.ar-strip i').length, label(ui.find('.ar-strip'))], [21, '最近 21 次：18 次成功，2 次没跑成']);
  await ui.press('全部 42');
  assert.deepEqual([ui.lines('runs').length, /^跳过：上一次还没跑完 \S+ 09:00$/.test(ui.lines('runs')[10])], [42, true], 'one that was skipped took no time');
  assert.deepEqual([cards(ui).map((x) => x.replace(/ 编辑.*/, '')), ui.facts().做法, ui.facts().任务标题, ui.facts().项目], [['定时 工作日 09:00 下次 明天 09:00', 'Webhook …7f2c'], '每次新建一个任务', '站会摘要 {{date}}', '应用体验']);
  assert.deepEqual(ui.all('[data-at="triggers"] [role="switch"]').map((el) => el.getAttribute('aria-checked')), ['true', 'false']);
  assert.deepEqual(ui.all('.ar-side .ar-value [role="img"]').map(label), ['林橙', '阿杏']);
});

test('one that failed says why in the words there are, and can be run again', async () => {
  const ui = await mount({ page: 'automations' }), { board } = ui;
  await ui.row('同步翻译词条');
  assert.deepEqual([ui.lines('runs').map((x) => x.replace(/ 今天.*秒/, '')), ui.all('.ar-strip').length], [['没跑成：agent run failed 重跑'], 0]);
  await ui.press('重跑');
  assert.deepEqual([ui.sent(), ui.message(), ui.lines('runs')[0].startsWith('进行中 · 手动')], [[['run', {}]], '已开始。', true]);
  board.took();
  await ui.press('现在跑一次');
  assert.deepEqual(board.took(), ['do automations/run 同步翻译词条', 'automations/open 同步翻译词条'], 'its runs came with the answer');
});

test('it is paused and goes on, somebody else does it, and what it does is changed', async () => {
  const ui = await mount({ page: 'automations' }), { known } = ui.board;
  await ui.tap('.mc-statebar button');
  assert.deepEqual(ui.menu(), ['启用 ✓', '已暂停']);
  await ui.pick('已暂停');
  assert.deepEqual([ui.sent(), ui.chips()[0], ui.rows().at(-2).slice(0, 6)], [[['update', { state: 'paused' }]], '已暂停', '每日站会摘要']);
  ui.all('.mc-statebar button')[2].click();
  await settle();
  assert.deepEqual([ui.menu().includes('体 体验小队'), ui.menu().includes('巡检员'), ui.menu().includes('夏 夏天')], [true, true, false], 'agents and squads');
  await ui.pick('巡检员');
  assert.deepEqual(ui.sent().at(-1), ['update', { who: { kind: 'agent', id: known('巡检员') } }]);
  await ui.press('做法：每次新建一个任务');
  await ui.pick('直接跑，不建任务');
  assert.deepEqual([ui.facts().做法, ui.facts().任务标题], ['直接跑，不建任务', undefined], 'without an issue there is no title of one');
  await ui.press('项目：应用体验');
  await ui.pick('无');
  assert.deepEqual([ui.sent().at(-1), ui.facts().项目], [['update', { project: '' }], '无']);
  await ui.press('编辑', '[data-at="task"]');
  await ui.type('ar-f-task', '只写三句话。');
  await ui.key('Enter', { meta: true });
  assert.deepEqual([ui.sent().at(-1), text(ui.find('[data-at="task"] .mc-markdown'))], [['update', { task: '只写三句话。' }], '只写三句话。']);
});

test('what starts it is switched, changed, added and taken away', async () => {
  const ui = await mount({ page: 'automations' }), { board } = ui, [timer, hook] = board.automations[0].triggerList.map((x) => x.id);
  await ui.tap('.ar-card [role="switch"]');
  assert.deepEqual([ui.sent(), ui.message(), ui.find('.ar-card [role="switch"]').getAttribute('aria-checked'), ui.chips()[1]], [[['triggerUpdate', timer, { on: false }]], '', 'false', '还没有触发'], 'a switch says enough itself');
  await ui.tap('.ar-card [role="switch"]');
  await ui.tap('.ar-card .ar-text');
  assert.deepEqual([ui.find('[data-field="ar-day"]').value, ui.find('[data-field="ar-time"]').value, ui.text('.mc-pop .ar-said')], ['1-5', '09:00', ['工作日 09:00']]);
  await ui.type('ar-time', '08:30');
  await ui.press('保存', '.mc-pop');
  assert.deepEqual([ui.sent().at(-1), cards(ui)[0].startsWith('定时 工作日 08:30')], [['triggerUpdate', timer, { cron: '30 8 * * 1-5' }], true]);
  await card(ui, 1);
  assert.deepEqual(ui.menu(), ['编辑', '换一个地址', '删除']);
  await ui.pick('换一个地址');
  assert.equal(text(ui.find('.ar-side .mc-confirm')), '旧地址马上失效。 取消 换一个地址');
  await ui.press('换一个地址', '.mc-confirm');
  await card(ui, 1, '删除');
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.sent().slice(-2), cards(ui).length], [[['triggerUrl', hook, {}], ['triggerDelete', hook, {}]], 1]);
  await ui.press('添加触发');
  assert.deepEqual(ui.all('.mc-create .mc-field').map((el) => text(el.querySelector('span'))), ['什么来触发', '什么时候', '时区', '备注名']);
  await ui.press('Webhook', '.mc-create');
  assert.equal(ui.all('.mc-create .mc-field').length, 2, 'an address has no time');
  await ui.press('定时', '.mc-create');
  await ui.choose('ar-day', '1');
  await ui.press('添加', '.mc-create');
  const [name, values] = ui.sent().at(-1);
  assert.deepEqual([name, values.kind, values.cron, values.zone.length > 2, cards(ui).length], ['triggerAdd', 'schedule', '0 9 * * 1', true, 2]);
});

test('a new one leads on to when it runs, and one that is deleted is gone', async () => {
  const ui = await mount({ page: 'automations' }), { board } = ui;
  await ui.tap('[data-mc="ar-new"]');
  assert.deepEqual(ui.all('.mc-create .mc-field').map((el) => text(el.querySelector('span')).replace(' ?', '')), ['名称 *', '谁来做 *', '要做的事', '做法 *', '任务标题', '项目', '通知谁']);
  await ui.press('直接跑，不建任务', '.mc-create');
  assert.equal(ui.all('[data-field="ar-f-issueTitle"]').length, 0);
  await ui.type('ar-f-title', '清理旧分支');
  await ui.tap('[data-mc="ar-pick"][data-key="who"]');
  await ui.pick('巡检员');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent(), ui.current(), ui.text('.mc-create-head b'), ui.message()], [[['create', { title: '清理旧分支', who: { kind: 'agent', id: board.known('巡检员') }, mode: 'run' }]], '清理旧分支', ['添加触发'], '已新建，再加上什么时候跑。']);
  await ui.press('添加', '.mc-create');
  assert.deepEqual([ui.sent().at(-1)[0], ui.chips()[1]], ['triggerAdd', '工作日 09:00']);
  await ui.press('更多', '.ar-hl');
  await ui.pick('删除');
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.sent().at(-1), ui.rows().some((x) => x.includes('清理旧分支'))], [['delete', {}], false]);
});

test('one that others look after can only be looked at, and why it stopped by itself is said', async () => {
  const board = areaBoard(), [x] = board.automations;
  Object.assign(x, { editable: false, state: 'paused', paused: '连续失败 5 次' });
  const ui = await mount({ board, page: 'automations', id: '' });
  await ui.row('每日站会摘要');
  assert.deepEqual([ui.text('.ar-head .mc-note'), ui.all('.mc-statebar button').length, ui.all('.ar-hl .mc-new').length, ui.all('.ar-card button').length], [['已自动暂停：连续失败 5 次'], 0, 0, 0]);
  assert.equal(ui.all('[data-mc="ar-new"]').length, 1, 'a new one can be made all the same');
});

test('a schedule in another time zone names it, one that has no words is shown as written, and several are counted', async () => {
  const board = areaBoard(), [a, b, c, d] = board.automations;
  a.schedules = [{ cron: '0 9 * * 1-5', zone: 'Pacific/Kiritimati' }];
  b.schedules = [{ cron: '0 9 1-9 * *', zone: '' }];
  c.schedules = [{ cron: '0 9 * * *', zone: '' }, { cron: '0 18 * * *', zone: '' }];
  Object.assign(d, { schedules: [], triggers: ['webhook'] });
  const ui = await mount({ board, page: 'automations' }), said = ui.rows().filter((x) => !/ \d$/.test(x)).map((x) => x.split(' · ')[0].replace(/^\S+ /, ''));
  assert.deepEqual(said, ['工作日 09:00（Pacific/Kiritimati）', '0 9 1-9 * *', '每天 09:00 等 2 个时间', 'Webhook']);
});

test('in English', async () => {
  const ui = await mount({ page: 'automations', lang: 'en' });
  assert.deepEqual([ui.rows()[1], ui.chips()[1], ui.sections()], ['每日站会摘要 Weekdays 09:00 · next tomorrow', 'Weekdays 09:00', ['What to do Edit', 'Runs 42']]);
});
