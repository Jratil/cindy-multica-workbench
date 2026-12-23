// The page of the agents (src/multica/areas/views/agents.js) in the real panel on a made-up board. What all pages have in common is
// tested in page.test.js, kinds.test.js, tree.test.js and forms.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { label, mount, settle, text } from './fixtures/window.js';

const link = (ui, fact) => ui.press('改', `[data-at="${fact}"]`);
const fact = (ui, name) => ui.all('.ar-fact').find((el) => text(el.querySelector('.ar-k')) === name);

test('the list says who is at what, who could work and who is away; the archived ones stand closed at the end', async () => {
  const ui = await mount(), day = ui.rows()[6].split(' · ')[1];
  assert.deepEqual(ui.rows(), ['在忙 2', '小岛助手 正在做 LAB-229 1/3', '巡检员 正在做 每日巡检 1/1', '空闲 3', '文档管家 工作室 Mac · 昨天', '翻译员 工作室 Mac · 3 天前', '评审员 云端 1 号 · ' + day, '离线 1', '打包机器人 家里的 iMac 不在线', '已归档 1']);
  assert.deepEqual(ui.text('.mc-seg-bar button'), ['智能体 6', '小队'], 'the archived one is not counted');
  await ui.tap('[data-mc="ar-filter"][data-key="state"]');
  assert.deepEqual(ui.menu(), ['全部 ✓', '在忙', '空闲', '离线', '已归档']);
  await ui.pick('离线');
  assert.deepEqual(ui.rows(), ['离线 1', '打包机器人 家里的 iMac 不在线']);
});

test('one agent shows what it is doing, what it did with the result, and its instructions', async () => {
  const ui = await mount();
  assert.deepEqual([ui.chips(), ui.sections()], [['在忙 1/3', 'Claude Opus 5.6', '工作室 Mac'], ['正在做 1', '最近做过 全部 48', '工作说明 编辑']]);
  assert.deepEqual(ui.lines('now'), ['LAB-229 订单列表分页加载闪烁 12 分钟 看过程 停止']);
  const recent = ui.lines('recent');
  assert.deepEqual([recent.length, /^LAB-226 首页卡片骨架屏 PR .*10:30 18 分$/.test(recent[0]), recent[2].endsWith('出错'), ui.text('.ar-why')], [4, true, true, ['用例超时：lazy-image.test.js 等了 60 秒没有结果']]);
  assert.deepEqual(ui.all('[data-at="recent"] .ar-run').map(label).slice(0, 3), ['做完了', '做完了', '出错'], 'the marks say what they mean');
  await ui.press('全部 48');
  assert.deepEqual([ui.lines('recent').length, ui.sections()[1]], [48, '最近做过 收起']);
  await ui.row('巡检员');
  assert.deepEqual([ui.lines('now').map((x) => x.replace(/ \d.*/, '')), ui.section('正在做').querySelectorAll('.ar-line button').length], [['每日巡检'], 0], 'a run without an issue has no log to show');
  await ui.row('评审员');
  assert.deepEqual([ui.sections(), ui.text('.ar-main .ar-none')], [['最近做过', '工作说明 添加'], ['还没做过活', '还没有说明']]);
});

test('its values say what it works with, who may ask it and how its week was', async () => {
  const ui = await mount(), facts = ui.facts();
  assert.deepEqual([facts.思考, facts.同时做, facts.技能, facts.工具, facts.谁能叫它, facts['变量 ?'], facts['近 7 天']], ['高', '最多 3 件', '前端规范 截图对比 提交说明 全部 5 改', '设计稿 浏览器 日志平台 改', '工作区所有人', '2 个', '11 次， 8 次做完']);
  assert.deepEqual([ui.all('.ar-side .ar-off').map(text), ui.all('.ar-bars rect').length, ui.all('.ar-bars .ar-red').length], [['日志平台'], 8, 1], 'what is off is struck through; a day with a failure has two bars');
  await ui.press('全部 5');
  assert.equal(ui.facts().技能, '前端规范 截图对比 提交说明 用例补全 无障碍检查 改');
  await ui.row('评审员');
  assert.deepEqual([ui.facts().谁能叫它, ui.all('.ar-side .ar-value [role="img"]').map(label), ui.facts()['近 7 天'], ui.facts().技能], ['阿 夏 改', ['阿杏', '夏天'], '没有运行', '没有 改']);
});

test('an agent whose values are not known, or are new to this version, is shown as it is', async () => {
  const board = areaBoard();
  Object.assign(board.agents[2], { state: 'dreaming', model: '', machine: null, limit: null, effort: 'galactic', tier: 'priority', runtimes: [], owner: null, access: { mode: 'moon', people: [] }, more: [] });
  board.on['areaRead agents/tasks'] = (p, answer) => ({ ...answer(), cut: true });
  const ui = await mount({ board });
  await ui.row('文档管家');
  const facts = ui.facts();
  assert.deepEqual([ui.chips(), facts.思考, facts.同时做, facts.档位, facts.谁能叫它], [['dreaming', '默认模型', '没有机器'], 'galactic', '不限', 'priority', 'moon']);
  assert.deepEqual([ui.rows().at(-2), facts['近 7 天'], ui.sections()[0]], ['dreaming 1', '1+ 次， 1+ 次做完', '最近做过'], 'what a cut list cannot say for sure has a plus');
});

test('model, thinking and limit are changed at their place, the machine and who may ask are chosen', async () => {
  const ui = await mount(), { known } = ui.board;
  await ui.chip(0);
  assert.deepEqual([ui.find('[data-field="ar-f-model"]').value, ui.text('.mc-pop .ar-seen button')], ['Claude Opus 5.6', ['Claude Sonnet 5.6', 'Claude Haiku 5.5']]);
  await ui.type('ar-f-model', 'Claude Haiku 5.5');
  await ui.key('Enter');
  await ui.chip(1);
  assert.deepEqual(ui.menu(), ['工作室 Mac ✓', '工作室 Mac · Codex', '工作室 Mac · Gemini', '云端 1 号', '家里的 iMac 不在线']);
  await ui.pick('云端 1 号');
  await ui.press('思考：高');
  await ui.type('ar-f-effort', 'low');
  await ui.key('Enter');
  assert.deepEqual([ui.sent(), ui.chips().slice(1), ui.facts().思考], [[['update', { model: 'Claude Haiku 5.5' }], ['update', { machine: known('云端 1 号') }], ['update', { effort: 'low' }]], ['Claude Haiku 5.5', '云端 1 号'], '低']);
  await ui.press('谁能叫它：工作区所有人');
  assert.deepEqual(ui.all('.mc-create .mc-field').length, 1);
  await ui.press('指定的人', '.mc-create');
  assert.equal(ui.all('.mc-create .mc-field').length, 2, 'who they are is asked for then');
  await ui.tap('[data-mc="ar-pick"][data-key="people"]');
  await ui.pick('夏 夏天');
  ui.panel.closePop(true);
  await settle(3);
  await ui.press('保存', '.mc-create');
  assert.deepEqual([ui.sent().at(-1), ui.facts().谁能叫它], [['update', { access: 'members', people: [{ kind: 'member', id: known('夏天') }] }], '夏 改']);
});

test('skills are chosen together, tools one by one: given, switched on and off', async () => {
  const ui = await mount(), { known } = ui.board, skill = (name) => known('skill ' + name), skills = fact(ui, '技能');
  ui.all('.ar-side .mc-link').find((el) => skills.contains(el) && text(el) === '改').click();
  await settle(3);
  await ui.tap('[data-mc="ar-pick"]');
  assert.deepEqual([ui.menu().length, ui.menu().filter((x) => x.endsWith('✓')).length], [10, 5]);
  await ui.pick('用例补全');
  await ui.pick('接口文档');
  ui.panel.closePop(true);
  await settle(3);
  await ui.press('保存', '.mc-create');
  assert.deepEqual(ui.sent(), [['skillsSet', { skills: ['前端规范', '截图对比', '提交说明', '无障碍检查', '接口文档'].map(skill) }]]);
  const tool = async (name) => { await link(ui, 'tools'); await ui.pick(name); return ui.sent().at(-1).slice(0, 2); };
  await link(ui, 'tools');
  assert.deepEqual(ui.menu(), ['设计稿 ✓', '浏览器 ✓', '看板', '日志平台']);
  ui.panel.closePop(true);
  assert.deepEqual([await tool('设计稿'), await tool('日志平台'), await tool('看板')], [['toolOff', known('tool 设计稿')], ['toolOn', known('tool 日志平台')], ['toolAdd', known('tool 看板')]]);
  assert.equal(ui.facts().工具, '设计稿 浏览器 日志平台 看板 改');
});

test('an agent is made, copied, archived and brought back', async () => {
  const ui = await mount(), { known } = ui.board;
  await ui.tap('[data-mc="ar-new"]');
  assert.deepEqual(ui.all('.mc-create .mc-field').map((el) => text(el.querySelector('span'))), ['名称 *', '机器 *', '模型', '思考', '同时做几件', '谁能叫它', '简介', '工作说明']);
  await ui.type('ar-f-name', '截图员');
  await ui.tap('[data-mc="ar-pick"][data-key="machine"]');
  await ui.pick('云端 1 号');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent(), ui.current(), ui.message()], [[['create', { name: '截图员', machine: known('云端 1 号') }]], '截图员', '已新建。']);
  await ui.row('小岛助手');
  await ui.press('更多', '.ar-hl');
  assert.deepEqual(ui.menu(), ['编辑资料', '复制一个', '归档', 'agent pause']);
  await ui.pick('复制一个');
  assert.deepEqual([ui.find('[data-field="ar-f-name"]').value, text(ui.find('[data-key="machine"] span'))], ['小岛助手 副本', '工作室 Mac']);
  await ui.press('复制', '.mc-create');
  assert.deepEqual([ui.sent().at(-1), ui.current()], [['copy', { name: '小岛助手 副本' }], '小岛助手 副本']);
  await ui.press('更多', '.ar-hl');
  await ui.pick('归档');
  assert.equal(text(ui.find('.mc-confirm span')), '归档后不再接活，正在跑的会停下。');
  await ui.press('归档', '.mc-confirm');
  assert.deepEqual([ui.chips()[0], ui.text('.ar-hl .mc-new'), ui.rows().at(-1)], ['已归档', ['恢复'], '已归档 2']);
  await ui.press('恢复', '.ar-hl');
  assert.deepEqual([ui.chips()[0], ui.sent().slice(-2).map(([name]) => name), ui.text('.ar-hl .mc-new')], ['空闲', ['archive', 'restore'], ['派活']]);
});

test('work is given in the new-issue form with the agent filled in, and the issue leads back to the agent', async () => {
  const ui = await mount(), { board, panel } = ui;
  await ui.row('文档管家');
  await ui.press('派活', '.ar-hl');
  assert.deepEqual([panel.page, text(ui.find('[data-mc="create-prop"][data-key="assignee"]')), ui.at()], ['area', '文档管家 · 开始', 'create-title']);
  ui.panel.back();
  await settle(3);
  assert.deepEqual([ui.all('.mc-create').length, ui.at()], [0, 'ar-do give']);
  await ui.press('派活', '.ar-hl');
  await ui.type('create-title', '补一页安装说明');
  await ui.tap('[data-mc="create-submit"]');
  const [, sent] = board.asked.find(([op]) => op === 'create');
  assert.deepEqual([sent.title, sent.assignee, sent.start, panel.page], ['补一页安装说明', { kind: 'agent', id: board.known('文档管家') }, true, 'issues']);
  assert.equal(panel.back(), true);
  await settle();
  assert.deepEqual([panel.page, ui.current()], ['area', '文档管家']);
});

test('the log of a run opens at its issue and leads back; stopping a run asks first and goes by way of the issue', async () => {
  const ui = await mount(), { board, panel } = ui;
  await ui.press('看过程');
  assert.deepEqual([panel.page, panel.detail.issue.key, panel.drawer.run, ui.root.textContent.includes('闪烁来自重复请求')], ['issues', 'LAB-229', board.known('run 1'), true]);
  assert.equal(panel.back(), true);
  await settle();
  assert.deepEqual([panel.page, ui.current()], ['area', '小岛助手']);
  await ui.press('停止', '[data-at="now"]');
  assert.deepEqual([text(ui.section('正在做').querySelector('.mc-confirm')), ui.at()], ['停止这次运行？ 继续运行 停止', 'ar-no']);
  board.asked.length = 0;
  await ui.press('停止', '.mc-confirm');
  assert.deepEqual([board.asked.slice(0, 2).map(([op, p]) => [op, p.issueId === board.known('LAB-229'), p.runId]), ui.message()], [[['detail', true, undefined], ['cancelRun', true, board.known('run 1')]], '已停止运行。']);
  assert.deepEqual([ui.sections()[0], ui.lines('recent')[0].slice(0, 17), ui.chips()[0], ui.rows()[0]], ['最近做过 全部 49', 'LAB-229 订单列表分页加载闪', '空闲', '在忙 1'], 'what it does was read again, and what it is');
});

test('a run that could not be stopped says so and is not said to be stopped', async () => {
  const ui = await mount(), { board } = ui, stop = async () => { await ui.press('停止', '[data-at="now"]'); await ui.press('停止', '.mc-confirm'); };
  board.on.cancelRun = { ok: false, error: 'NO_RUN' };
  await stop();
  assert.deepEqual([ui.message().includes('已停止'), ui.message().length > 0, ui.sections()[0]], [false, true, '正在做 1']);
  board.on.detail = { ok: false, error: 'GONE' };
  await stop();
  assert.equal(board.asked.filter(([op]) => op === 'cancelRun').length, 1, 'without its issue nothing is asked for');
});

test('in English', async () => {
  const ui = await mount({ lang: 'en' });
  assert.deepEqual([ui.rows().slice(0, 2), ui.chips()[0], ui.sections()], [['Busy 2', '小岛助手 Working on LAB-229 1/3'], 'Busy 1/3', ['Working on 1', 'Recent work All 48', 'Instructions Edit']]);
  assert.deepEqual([Object.keys(ui.facts()), ui.facts()['7 days'], ui.facts()['At once']], [['Thinking', 'At once', 'Skills', 'Tools', 'Access', 'Env ?', '7 days', 'Created'], '11 runs, 8 done', 'Up to 3']);
  assert.deepEqual(ui.text('.mc-propsum'), ['Thinking high · 5 skills · 11 runs in 7 days']);
});
