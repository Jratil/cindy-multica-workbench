// The page of the machines (src/multica/areas/views/machines.js) in the real panel on a made-up board, whose days end today.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { addMachines } from './fixtures/machines.js';
import { makeEyes, mount, settle, text } from './fixtures/window.js';

const machines = (options) => addMachines(areaBoard(), options);
const open = async ({ board = machines(), at = '', ...options } = {}) => {
  const ui = await mount({ board, page: 'machines', ...options });
  if (at) await ui.row(at);
  return ui;
};
const [STUDIO, CLOUD, HOME] = ['工作室 Mac', '云端 1 号', '家里的 iMac'];
const at = (name) => `[data-at="${name}"]`;
const cards = (ui) => ui.all(at('runtimes') + ' .ar-line').map(text);
const dots = async (ui, n) => { ui.all(at('runtimes') + ' .ar-dots')[n].click(); await settle(); };
// The rows of a table as they are heard, and as they are seen: what stands below a column, the number over it, its height.
const lines = (ui, name) => ui.all(at(name) + ' tbody tr');
const table = (ui, name) => lines(ui, name).map((el) => [text(el.querySelector('th span')), ...el.querySelectorAll('td').map(text)]);
const columns = (ui, name) => lines(ui, name).map((el) => [text(el.querySelector('small')), el.className.split(' ').includes('ar-top') ? text(el.querySelector('td span')) : '', Number(/\d+/.exec(el.querySelector('i').getAttribute('style'))[0])]);
const offers = (ui) => ui.text('.ar-hl button').filter(Boolean);
const again = (ui) => ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
const ago = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return d; };
const day = (days) => `${ago(days).getMonth() + 1}月${ago(days).getDate()}日`;
const iso = (days) => [ago(days).getFullYear(), ago(days).getMonth() + 1, ago(days).getDate()].map((n) => String(n).padStart(2, '0')).join('-');

test('those that are there come first, with their runtimes and how many agents are at work; the others say when they were seen', async () => {
  const board = machines(), ui = await open({ board });
  assert.deepEqual(ui.rows(), ['在线 2', '工作室 Mac 3 个运行环境 · 在忙 2', '云端 1 号 1 个运行环境', '离线 1', '家里的 iMac 4 天前在线过']);
  board.machines[1].newer = '1.5.0';
  await again(ui);
  assert.equal(ui.rows()[2], '云端 1 号 1 个运行环境 · 可更新');
  // Machines with the same host name are told apart by whose they are.
  Object.assign(board.machines[2], { name: STUDIO });
  await again(ui);
  assert.deepEqual([ui.rows()[1], ui.rows()[2], ui.rows()[4]], ['工作室 Mac 林橙 · 在忙 2', '云端 1 号 1 个运行环境 · 可更新', '工作室 Mac 林橙 · 4 天前在线过']);
  const en = await open({ lang: 'en' });
  assert.deepEqual(en.rows(), ['Online 2', '工作室 Mac 3 runtimes · 2 busy', '云端 1 号 1 runtime', 'Offline 1', '家里的 iMac seen 4 days ago']);
});

// ── One of them ──

test('a machine shows each of its runtimes with version, work, limit and agents, and is called by its state and program', async () => {
  const ui = await open();
  assert.deepEqual([ui.chips(), offers(ui)], [['在线', 'multica 2.6.1'], ['改名']]);
  assert.deepEqual(cards(ui), ['Claude Code 2.1.40 在忙 2 最多 3 件 3 个智能体在用', 'Codex 0.92.0 空闲 1 个智能体在用', 'Gemini CLI 0.30.1 空闲 没人用']);
  assert.deepEqual([ui.facts().系统, ui.all('.ar-side [role="img"]').map((el) => el.getAttribute('title')), ui.facts().添加.split(' · ')[0], ui.text('.mc-propsum')],
    ['macOS 26', ['小岛助手', '巡检员', '文档管家', '翻译员'], '林橙', ['macOS 26 · 林橙 · 小岛助手、巡检员、文档管家、翻译员']]);
  await ui.row(HOME);
  assert.deepEqual([ui.chips(), cards(ui), Object.keys(ui.facts())[0]], [['离线', 'multica 2.5.0 · 可更新', '同时做几件不限'], ['Claude Code 2.1.40 离线 1 个智能体在用'], '最近在线']);
});

test('while a machine is read its list says already what it has, and nobody is taken for no agents', async () => {
  const board = machines();
  board.on['areaRead machines/open'] = () => new Promise(() => {});
  const ui = await open({ board });
  assert.deepEqual([cards(ui).map((x) => x.split(' ')[0]), ui.text('.ar-hl h3'), 'text' in ui.facts(), ui.facts().用它的, ui.sections().length], [['Claude', 'Codex', 'Gemini'], [STUDIO], false, '', 1]);
});

test('who uses a runtime stands in a menu of its card, each one a way to its page', async () => {
  const board = machines(), real = board.on['areaRead machines/open'];
  // One of them has two runtimes of the machine.
  board.on['areaRead machines/open'] = (p, answer) => { const out = real(p, answer), [claude, codex] = out.record.runtimes; codex.agents.push(claude.agents[0]); return out; };
  const ui = await open({ board });
  assert.deepEqual([cards(ui)[1], ui.all('.ar-side [role="img"]').length], ['Codex 0.92.0 空闲 2 个智能体在用', 4], 'and stands beside it once');
  await ui.press('3 个智能体在用', at('runtimes'));
  assert.deepEqual(ui.menu(), ['小岛助手', '巡检员', '文档管家']);
  await ui.pick('文档管家');
  assert.deepEqual([ui.areas.key, ui.text('.ar-hl h3')], ['agents', ['文档管家']]);
});

// ── What was used, and when ──

test('the use is that of the runtime at work, or else of the one most agents have', async () => {
  const board = machines(), of = (tool) => board.runtimeOf(STUDIO, tool).id;
  board.machines[0].runtimes.reverse();
  const asked = async (busy) => {
    const real = board.on['areaRead machines/open'];
    board.on['areaRead machines/open'] = (p, answer) => { const out = real(p, answer); out.record.runtimes.forEach((r, i) => { r.busy = busy[i]; }); return out; };
    await open({ board });
    board.on['areaRead machines/open'] = real;
    return board.asked.splice(0).filter(([, p]) => p.read === 'usage').map(([, p]) => p.sub);
  };
  assert.deepEqual([await asked([0, 1, 0]), await asked([0, 0, 0]), await asked([null, null, null])], [[of('Codex')], [of('Claude Code')], [of('Claude Code')]]);
});

test('the use is read for one runtime alone, and once it is in sight', async () => {
  const board = machines(), eyes = makeEyes(), of = (el) => el.dataset.see || '', { id } = board.runtimeOf(STUDIO, 'Claude Code');
  board.machines[0].runtimes.reverse();
  eyes.sees = (el) => of(el) === 'open';
  const ui = await open({ board, eyes });
  assert.deepEqual(board.took(), ['machines/list', 'machines/open ' + STUDIO, 'info machines']);
  await eyes.look((el) => of(el) === 'usage');
  assert.deepEqual([board.asked.map(([, p]) => [p.read, p.sub, p.days]), ui.all(at('activity') + ' .ar-wait').length], [[['usage', id, 7]], 1]);
  board.took();
  await eyes.look(() => true);
  assert.deepEqual([board.took(), ui.all('.ar-wait').length], [['machines/activity ' + STUDIO], 0]);
});

test('seven days stand side by side, the newest at the right, each with its amount; the same table has all numbers to be heard', async () => {
  const board = machines(), usage = { days: [{ date: iso(3), input: 1e6, output: 2e5, cache: 8.8e6, cost: 3.5, unpriced: 0 }, { date: iso(0), input: 0, output: 5000, cache: 0, cost: null, unpriced: 5000 }], total: { input: 1e6, output: 205000, cache: 8.8e6, cost: 3.5, unpriced: 5000 } };
  board.on['areaRead machines/usage'] = { record: usage, at: Date.now() };
  const ui = await open({ board }), week = Array.from({ length: 7 }, (_, i) => '日一二三四五六'[ago(6 - i).getDay()]);
  assert.deepEqual(columns(ui, 'usage'), week.map((name, i) => [name, i === 3 ? '1,000 万' : i === 6 ? '5,000' : '', i === 3 ? 72 : i === 6 ? 1 : 0]), 'a day without any use is there as well');
  assert.deepEqual([ui.text('.ar-use b'), ui.text('.ar-use span')], [['1,001 万', '$3.50'], ['1,001 万 token', '$3.50 费用，另有 5,000 token 没有价格']]);
  assert.deepEqual([table(ui, 'usage')[3], table(ui, 'usage')[6], table(ui, 'usage')[0]], [[day(3), '1,000 万', '100 万', '20 万', '880 万', '$3.50'], [day(0), '5,000', '0', '5,000', '0', ''], [day(6), '0', '0', '0', '0', '$0']]);
  assert.deepEqual([3, 6, 0].map((i) => lines(ui, 'usage')[i].getAttribute('data-tip')), [`${day(3)} · 1,000 万 · $3.50`, `${day(0)} · 5,000`, null], 'and a word for whoever points at a column');
  assert.deepEqual([ui.all('.ar-start').length, ui.all('.ar-end').length, ui.text(at('usage') + ' caption')], [3 + 8, 2 + 8, ['每天用了多少 token']], 'which stays inside at both ends');
  // A board that counts in another time zone is a day ahead for some hours.
  usage.days[1].date = iso(-1);
  await again(ui);
  assert.deepEqual([columns(ui, 'usage').at(-1)[1], table(ui, 'usage').at(-1)[0], columns(ui, 'usage').length], ['5,000', day(-1), 7]);
});

test('in English the numbers have their own units, and the days their short names', async () => {
  const ui = await open({ lang: 'en' }), [all, cost] = ui.text('.ar-use span');
  assert.match(all, /^\d+(\.\d)?M tokens$/);
  assert.match(cost, /^\$\d+\.\d\d Cost, \d+(\.\d)?k more tokens have no price$/);
  assert.deepEqual([columns(ui, 'usage')[6][0], cards(ui)[0]], [ago(0).toLocaleDateString('en', { weekday: 'short' }), 'Claude Code 2.1.40 2 busy Up to 3 Used by 3 agents']);
});

test('without any price there is no cost, a cost of nothing is one, and a runtime nobody used says so', async () => {
  const board = machines(), one = (more) => ({ record: { days: [{ date: iso(1), input: 10, output: 0, cache: 0, cost: null, unpriced: 10, ...more }], total: { input: 10, output: 0, cache: 0, cost: null, unpriced: 10, ...more } }, at: Date.now() });
  board.on['areaRead machines/usage'] = one();
  const ui = await open({ board }), said = () => ui.text('.ar-use b');
  assert.deepEqual([said(), ui.text(at('usage') + ' thead th')], [['10'], ['日期', '合计', '输入', '输出', '缓存']]);
  board.on['areaRead machines/usage'] = one({ cost: 0, unpriced: 0 });
  await again(ui);
  assert.deepEqual([said(), ui.text('.ar-use span')[1], table(ui, 'usage')[5].at(-1)], [['10', '$0'], '$0 费用', '$0']);
  board.on['areaRead machines/usage'] = one({ cost: 0.004, unpriced: 0 });
  await again(ui);
  assert.deepEqual(said(), ['10', '< $0.01']);
  board.on['areaRead machines/usage'] = { record: { days: [], total: { input: 0, output: 0, cache: 0, cost: null, unpriced: 0 } }, at: Date.now() };
  await again(ui);
  assert.deepEqual([ui.text(at('usage') + ' .ar-none'), ui.all(at('usage') + ' table').length], [['这 7 天没有用过'], 0]);
});

test('for thirty days the old columns stay until the new ones are there, the button keeps the focus, and the next machine shows as many', async () => {
  const board = machines(), ui = await open({ board });
  board.took();
  let answer;
  board.on['areaRead machines/usage'] = (p, real) => new Promise((resolve) => { answer = () => { delete board.on['areaRead machines/usage']; resolve(real()); }; });
  await ui.press('30 天', at('usage'));
  assert.deepEqual([ui.all('.ar-dim').length, columns(ui, 'usage').length, ui.all('.ar-wait').length, board.took(), text(ui.doc.activeElement)], [1, 7, 0, ['machines/usage ' + STUDIO], '30 天']);
  answer();
  await settle();
  assert.deepEqual([ui.all('.ar-dim').length, columns(ui, 'usage').length, text(ui.doc.activeElement), ui.text(at('usage') + ' [aria-pressed="true"]')], [0, 30, '30 天', ['30 天']]);
  assert.deepEqual([columns(ui, 'usage').filter(([, said]) => said).length, columns(ui, 'usage').filter(([tick]) => tick).map(([tick]) => tick)], [1, [28, 21, 14, 7, 0].map((n) => `${ago(n).getMonth() + 1}/${ago(n).getDate()}`)], 'only the highest says its amount, and one day of each week its date');
  await ui.press('7 天', at('usage'));
  assert.deepEqual(board.took(), [], 'both are there now');
  await ui.press('30 天', at('usage'));
  await ui.row(CLOUD);
  assert.deepEqual([columns(ui, 'usage').length, board.asked.filter(([, p]) => p.read === 'usage').map(([, p]) => p.days)], [30, [30]]);
});

test('the numbers stand as a table when they are asked for, for the days and the hours', async () => {
  const ui = await open(), looks = () => [ui.all('.ar-cols').length, ui.all('.mc-md-table').length];
  assert.deepEqual(looks(), [2, 0]);
  await ui.press('表格', at('usage'));
  assert.deepEqual([looks(), ui.text(at('usage') + ' thead th'), table(ui, 'usage').length, table(ui, 'activity')[0], table(ui, 'activity').length], [[0, 2], ['日期', '合计', '输入', '输出', '缓存', '费用'], 7, ['07:00', '2 次'], 14], 'without the hours it did nothing in');
  await ui.press('图', at('usage'));
  assert.deepEqual(looks(), [2, 0]);
});

test('another runtime is chosen by its name, and only this one is read', async () => {
  const board = machines(), ui = await open({ board }), { id } = board.runtimeOf(STUDIO, 'Codex');
  board.asked.length = 0;
  await ui.tap(at('usage') + ' .mc-pill');
  assert.deepEqual(ui.menu(), ['Claude Code ✓', 'Codex', 'Gemini CLI']);
  await ui.pick('Codex');
  assert.deepEqual(board.asked.map(([, p]) => [p.read, p.sub]), [['usage', id], ['activity', id]]);
  assert.deepEqual([ui.text('.ar-use span').length, ui.text(at('activity') + ' .ar-none')], [1, ['还没有跑过']]);
  await ui.row(CLOUD);
  assert.deepEqual([ui.sections()[1].split(' ')[0], ui.all(at('usage') + ' .mc-pill').length], ['用量', 0], 'one runtime is no choice');
});

test('the hours of the day are all there, the busiest one with its number', async () => {
  const ui = await open(), hours = columns(ui, 'activity');
  assert.deepEqual([hours.length, hours.map(([tick]) => tick).filter(Boolean), hours.map(([, said], h) => said && [h, said]).filter(Boolean)], [24, ['00:00', '06:00', '12:00', '18:00'], [[14, '26 次']]]);
  assert.deepEqual([ui.sections()[2].startsWith('几点在跑 148 次'), lines(ui, 'activity')[8].getAttribute('data-tip')], [true, '08:00 · 7 次']);
});

test('a use that cannot be read is read again when asked, and the rest of the page is there', async () => {
  const board = machines();
  board.on['areaRead machines/usage'] = { ok: false, error: 'TIMEOUT' };
  const ui = await open({ board });
  assert.deepEqual([ui.text(at('usage') + ' .ar-note span'), columns(ui, 'activity').length], [['等待超时，请稍后再试。'], 24]);
  delete board.on['areaRead machines/usage'];
  await ui.press('重试', at('usage'));
  assert.equal(columns(ui, 'usage').length, 7);
});

// ── What can be done ──

test('a machine is named through all its runtimes, a runtime of several by itself, and without a name it goes by its host', async () => {
  const board = machines(), ui = await open({ board }), [claude, codex] = board.machines[0].runtimes;
  await ui.press('改名', '.ar-hl');
  assert.equal(ui.find('[data-field="ar-f-name"]').value, STUDIO);
  await ui.type('ar-f-name', '客厅');
  await ui.key('Enter');
  assert.deepEqual([ui.last(), ui.text('.ar-hl h3'), ui.names()[0]], [['rename', claude.id, { whole: true, name: '客厅' }], ['客厅'], '客厅']);
  await dots(ui, 1);
  await ui.pick('改名');
  assert.equal(ui.find('[data-field="ar-f-name"]').value, 'Codex');
  await ui.type('ar-f-name', '备用的');
  await ui.key('Enter');
  assert.deepEqual([ui.last(), cards(ui)[1].startsWith('备用的')], [['rename', codex.id, { name: '备用的' }], true]);
  await ui.row(CLOUD);
  await dots(ui, 0);
  assert.deepEqual(ui.menu(), ['同时最多几件'], 'the name of the only one is that of its machine');
  ui.panel.closePop(true);
  await ui.press('改名', '.ar-hl');
  await ui.type('ar-f-name', '');
  await ui.key('Enter');
  assert.deepEqual(ui.last()[2], { name: '' }, 'one runtime needs no word for all of them');
});

test('how much runs at once is a number for each runtime, none for no limit, and stands on top where there is only one', async () => {
  const board = machines(), ui = await open({ board }), { id } = board.runtimeOf(STUDIO, 'Claude Code'), set = async (n) => {
    await dots(ui, 0);
    await ui.pick('同时最多几件');
    const { value } = ui.find('[data-field="ar-f-limit"]');
    await ui.type('ar-f-limit', n);
    await ui.key('Enter');
    return value;
  };
  assert.deepEqual([await set(''), ui.last(), cards(ui)[0]], ['3', ['limit', id, { limit: '' }], 'Claude Code 2.1.40 在忙 2 3 个智能体在用']);
  assert.deepEqual([await set('6'), ui.last()[2], cards(ui)[0]], ['', { limit: 6 }, 'Claude Code 2.1.40 在忙 2 最多 6 件 3 个智能体在用']);
  await ui.row(CLOUD);
  assert.equal(cards(ui)[0], 'Claude Code 2.1.40 空闲 1 个智能体在用', 'said once');
  await ui.press('同时最多几件：同时最多 4 件', '.mc-statebar');
  await ui.type('ar-f-limit', '5');
  await ui.key('Enter');
  assert.deepEqual([ui.last()[2], ui.chips()[2]], [{ limit: 5 }, '同时最多 5 件']);
});

test('an older machine that is there is told to update after a question; one that is away cannot be', async () => {
  const board = machines(), [, cloud] = board.machines;
  Object.assign(cloud, { version: '2.5.0', newer: '2.6.1' });
  const ui = await open({ board, at: CLOUD });
  await ui.press('更新：multica 2.5.0 · 可更新', '.mc-statebar');
  assert.deepEqual([ui.text('.ar-head .mc-confirm span')[0], ui.sent()], ['让它装上 multica 2.6.1 并重启？', []]);
  await ui.press('更新', '.mc-confirm');
  assert.deepEqual([ui.last(), ui.message()], [['update', cloud.runtimes[0].id, { version: '2.6.1' }], '已经告诉它了。过几分钟刷新，看看版本。']);
  Object.assign(board.machines[0], { newer: '1.5.0' });
  await again(ui);
  await ui.row(STUDIO);
  await ui.press('更新：multica 2.6.1 · 可更新', '.mc-statebar');
  assert.equal(ui.text('.ar-head .mc-confirm span')[0], '让它装上 multica 1.5.0 并重启？它正在干活，最好等它空下来。');
  await ui.row(HOME);
  assert.deepEqual([ui.chips()[1], ui.text('.mc-statebar button')], ['multica 2.5.0 · 可更新', ['同时做几件不限']]);
});

test('only a runtime that is away can be deleted, its agents along with it; with the last one the machine is gone', async () => {
  const board = machines(), ui = await open({ board }), [first] = board.machines[2].runtimes;
  await dots(ui, 0);
  assert.deepEqual(ui.menu(), ['改名', '同时最多几件'], 'it would come back by itself');
  ui.panel.closePop(true);
  await ui.row(HOME);
  await dots(ui, 0);
  await ui.pick('删除');
  assert.deepEqual([ui.text(at('runtimes') + ' .mc-confirm span')[0], ui.sent()], ['1 个智能体会没有地方跑，在它上面排着的也会取消。', []]);
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.last(), ui.names(), ui.text('.ar-hl h3')], [['delete', first.id, { unbind: true }], [STUDIO, CLOUD], [STUDIO]]);
  // Of several the others stay, and without agents there is nothing to take from them.
  const [studio] = board.machines, codex = board.runtimeOf(STUDIO, 'Gemini CLI');
  Object.assign(codex, { online: false });
  await again(ui);
  await dots(ui, 2);
  await ui.pick('删除');
  assert.equal(ui.text(at('runtimes') + ' .mc-confirm span')[0], '从列表里删除？它再上线时会回来。');
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.last(), studio.runtimes.length, cards(ui).length, ui.text('.ar-hl h3')], [['delete', codex.id, {}], 2, 2, [STUDIO]]);
});

test('an older program shows what it can tell and offers what it can do', async () => {
  const board = machines(), { info } = board.areas.machines;
  info.reads = ['list', 'open', 'activity'];
  info.acts = { rename: { ...info.acts.rename, fields: info.acts.rename.fields.slice(0, 1) } };
  const ui = await open({ board });
  assert.deepEqual([ui.sections().map((x) => x.split(' ')[0]), offers(ui)], [['运行环境', '几点在跑'], []], 'it names no whole machine');
  await dots(ui, 0);
  assert.deepEqual(ui.menu(), ['改名']);
});
