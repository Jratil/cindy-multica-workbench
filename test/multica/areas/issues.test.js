// The two areas that belong to the issue page (src/multica/areas/issues.js): saved views as scopes of the list, and quick actions
// in the menu of an issue, in the real panel on a made-up board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { addQuickActions, addViews } from './fixtures/reading.js';
import { addParts } from './fixtures/work.js';
import { mount, settle, text } from './fixtures/window.js';

// A window whose program has views and quick actions, with the issues on show.
async function open({ views = true, quick = true, caps, change, ...options } = {}) {
  const board = areaBoard({ caps });
  if (views) addViews(board);
  if (quick) addQuickActions(board);
  change?.(board);
  const first = [], { request } = board;
  // mount() empties the list of what was asked: what opening the window asks is kept here.
  board.request = (op, p) => { if (op !== 'extensionIssue') first.push(p.area ? `${p.area}/${p.read || p.act || 'info'}` : op); return request(op, p); };
  const ui = await mount({ board, page: '', onPlace() {}, ...options });
  return Object.assign(ui, { first, scopes: () => ui.all('.mc-seg-bar button').map((el) => text(el) + (el.getAttribute('aria-pressed') === 'true' ? ' *' : '')), titles: () => ui.all('.mc-item b').map(text),
    // Everything asked since the last look, the reads of the extensions left out.
    asked: () => first.splice(0) });
}
const VIEW = '.mc-seg-bar [data-mc="view"]', BASE = ['复制链接', '复制分支名', '刷新'], LAB237 = '修正详情页返回时的滚动位置';
const issue = async (ui, title) => { const el = ui.all('[data-mc="detail"]').find((x) => text(x.querySelector('b')) === title); ui.click(el); await settle(); };
const view = async (ui, name) => { await ui.tap(VIEW); await ui.pick(name); };

// ── Saved views ──

test('which views there are is read once, after the list, and a program without them shows nothing of it', async () => {
  const ui = await open();
  assert.deepEqual([ui.asked(), ui.scopes()], [['state', 'list', 'areaInfo', 'views/list'], ['我的 2 *', '全部', '视图', '已绑定 0']]);
  assert.deepEqual([ui.board.clashed, ui.text('.mc-seg-list')], [undefined, ['我的 2 全部 视图 已绑定 0']], 'over the list of a narrow window as well');
  await ui.panel.act('links');
  await ui.panel.act('issues');
  await settle();
  assert.deepEqual(ui.asked(), [], 'once a visit');
  const none = await open({ views: false });
  assert.deepEqual([none.asked(), none.scopes()], [['state', 'list', 'areaInfo'], ['我的 2 *', '全部', '已绑定 0']]);
  const empty = await open({ change: (board) => { board.views.length = 0; } });
  assert.deepEqual(empty.scopes(), ['我的 2 *', '全部', '已绑定 0']);
  const failed = await open({ change: (board) => { board.on['areaRead views/list'] = { ok: false, error: 'TIMEOUT' }; } });
  assert.deepEqual([failed.scopes().length, failed.message(), failed.first.filter((x) => x === 'views/list').length], [3, '', 1], 'it is not tried again and again');
});

test('nothing of it is read behind another page, folded away or in a hidden window, and the focus stays when the views come', async () => {
  let ui, answer;
  ui = await open({ change: (board) => { board.on['areaRead views/list'] = (p, real) => new Promise((resolve) => { answer = () => resolve(real()); }); } });
  ui.find('.mc-seg-bar [data-mc="links"]').focus();
  answer();
  await settle();
  assert.deepEqual([ui.scopes().length, ui.at()], [4, 'links']);
  const late = await open({ change: (board) => { board.on['areaRead views/list'] = (p, real) => new Promise((resolve) => { answer = () => resolve(real()); }); } });
  late.click(late.find('[data-mc="more"]'));
  answer();
  await settle();
  assert.deepEqual([late.all('.mc-pop').length, late.scopes().length], [1, 3], 'a menu that is open stays open');
  const { panel, doc } = ui, { areas } = panel, asks = () => { areas.state.views.old = true; return areas.next(); };
  ui.asked();
  panel.shown = false;
  assert.equal(asks(), false);
  panel.shown = true;
  doc.visibilityState = 'hidden';
  assert.equal(asks(), false);
  doc.visibilityState = 'visible';
  panel.page = 'links';
  assert.equal(asks(), false);
  panel.page = 'issues';
  assert.deepEqual([asks(), ui.asked()], [true, ['views/list']]);
});

test('one view is a scope by its name; several stand behind a button, in the order of where they belong', async () => {
  const one = await open({ change: (board) => { board.views.length = 1; } });
  assert.deepEqual(one.scopes(), ['我的 2 *', '全部', '没修的问题', '已绑定 0']);
  one.asked();
  await one.tap(VIEW);
  assert.deepEqual([one.asked(), one.scopes(), one.titles().length, one.at()], [['views/issues'], ['我的 2', '全部', '没修的问题 *', '已绑定 0'], 3, 'view']);
  const ui = await open({ change: (board) => { board.views.reverse(); } });
  await ui.tap(VIEW);
  assert.deepEqual([ui.menu(), ui.all('.mc-menu-group').map(text)], [['没修的问题', '等我看的', '下个版本 应用体验'], ['全部任务', '我的任务', '项目']]);
  await ui.pick('等我看的');
  assert.deepEqual([ui.scopes(), ui.titles(), ui.at(), ui.find(VIEW).getAttribute('aria-label')], [['我的 2', '全部', '等我看的 *', '已绑定 0'], ['首页卡片骨架屏'], 'view', '视图：等我看的']);
  await ui.tap(VIEW);
  assert.deepEqual(ui.menu()[1], '等我看的 ✓');
  const same = await open({ change: (board) => { for (const v of board.views) v.scope = 'my'; } });
  await same.tap(VIEW);
  assert.deepEqual([same.menu().length, same.all('.mc-menu-group').length], [3, 0], 'no heading when all belong to one');
});

test('the issues of a view stand in the usual list: grouped, filtered and opened like the others', async () => {
  const ui = await open();
  await view(ui, '没修的问题');
  assert.deepEqual(ui.all('.mc-group-h').map(text), ['进行中 1', '待办 1', '阻塞 1']);
  await ui.type('query', '回调');
  assert.deepEqual(ui.titles(), ['支付回调超时后的重试']);
  await ui.type('query', '');
  // The program cannot be asked for a part of a view: its filters look at the issues that are there.
  ui.asked();
  await ui.tap('[data-mc="filter"][data-key="status"]');
  assert.deepEqual(ui.menu(), ['全部 ✓', '未完成', '待办', '进行中', '阻塞']);
  await ui.pick('阻塞');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual([ui.titles().length, ui.asked(), text(ui.find('.mc-said'))], [1, [], '']);
  await ui.tap('[data-mc="filter-clear"]');
  await issue(ui, '图片懒加载回归');
  assert.deepEqual([ui.panel.detail.issue.key, ui.all('.mc-item[aria-pressed="true"] b').map(text)], ['LAB-218', ['图片懒加载回归']]);
  assert.equal(ui.panel.back(), true);
  assert.deepEqual([ui.panel.detail, ui.titles().length, ui.at()], [null, 3, 'detail 2'], 'back to its row');
});

test('a view that was left for 我的 is found as it was, 全部 takes its place, and a refresh reads it and the list of views anew', async () => {
  const ui = await open();
  await view(ui, '没修的问题');
  await ui.tap('.mc-seg-bar [data-mc="issues"]');
  assert.deepEqual([ui.scopes(), ui.titles().length], [['我的 2 *', '全部', '视图', '已绑定 0'], 2]);
  ui.asked();
  await view(ui, '没修的问题');
  assert.deepEqual([ui.titles().length, ui.scopes()[2], ui.asked()], [3, '没修的问题 *', []], 'its issues are still there');
  await ui.tap('.mc-seg-bar [data-mc="issues"]');
  await ui.tap('.mc-seg-bar [data-mc="workspace"]');
  assert.deepEqual([ui.scopes()[1], ui.titles().length, ui.asked()], ['全部 *', 2, ['list']], 'also by way of 我的');
  await view(ui, '没修的问题');
  await issue(ui, '图片懒加载回归');
  await ui.tap('.mc-seg-bar [data-mc="workspace"]');
  assert.deepEqual([ui.scopes()[1], ui.panel.detail], ['全部 *', null]);
  await view(ui, '没修的问题');
  ui.board.viewed.没修的问题.pop();
  ui.board.views.pop();
  ui.asked();
  await ui.tap('.mc-listfoot [data-mc="refresh-workspace"]');
  assert.deepEqual([ui.titles().length, ui.scopes()[2], ui.asked(), ui.board.asked.slice(-2).map(([, p]) => p.fresh)], [2, '没修的问题 *', ['views/issues', 'views/list'], [true, true]]);
  await ui.tap(VIEW);
  assert.equal(ui.menu().length, 2);
  // One that somebody deleted stays on show under its name until another is chosen.
  ui.panel.closePop();
  ui.board.views.length = 0;
  await ui.tap('.mc-listfoot [data-mc="refresh-workspace"]');
  assert.deepEqual(ui.scopes(), ['我的 2', '全部', '没修的问题 *', '已绑定 0']);
});

test('a search from a view is one of the whole workspace; without it the view is there again', async () => {
  const ui = await open({ change: (board) => { board.on.search = { items: [{ id: board.known('LAB-999'), key: 'LAB-999', title: '别处的回调', status: 'todo', priority: 'low', project: '', mine: false }] }; } });
  await view(ui, '没修的问题');
  await ui.type('query', '回调');
  ui.find('[data-field="query"]').focus();
  await ui.key('Enter');
  assert.deepEqual([ui.titles().sort(), ui.scopes()[2]], [['别处的回调', '支付回调超时后的重试'], '没修的问题 *'], 'beside those of the view, which stays the tab');
  assert.equal(text(ui.find('.mc-said')), '整个工作区找到 2 个');
  ui.asked();
  await ui.tap('[data-mc="clear-query"]');
  assert.deepEqual([ui.titles().length, ui.scopes()[2], ui.asked()], [3, '没修的问题 *', []]);
});

test('a view without issues, one cut short, one that could not be read, and one the service has let go of', async () => {
  const ui = await open();
  await view(ui, '下个版本 应用体验');
  assert.equal(text(ui.find('.mc-list .mc-empty b')), '这个视图里没有任务');
  ui.board.cut = true;
  await view(ui, '没修的问题');
  assert.equal(ui.text('.mc-list .mc-total').at(-1), '只显示前 3 个');
  ui.board.on['areaRead views/issues'] = { ok: false, error: 'GONE' };
  await view(ui, '等我看的');
  assert.equal(ui.titles().length, 0);
  assert.match(ui.panel.root.textContent + ui.message(), /已经不在了/);
  // The list of views names it again, and the issues are asked for once more.
  let old = true;
  ui.board.on['areaRead views/issues'] = (p, answer) => (old ? { ok: false, error: 'STALE' } : answer());
  ui.board.on['areaRead views/list'] = (p, answer) => { old = false; return answer(); };
  ui.asked();
  await view(ui, '等我看的');
  assert.deepEqual([ui.titles(), ui.asked().slice(0, 3)], [['首页卡片骨架屏'], ['views/issues', 'views/list', 'views/issues']]);
});

// ── Quick actions ──

const MORE = '[data-mc="detail-more"]';

test('the actions stand at the end of the menu of an issue, read when it is opened, with whom each is for', async () => {
  const ui = await open();
  await issue(ui, LAB237);
  assert.equal(ui.asked().some((x) => x.startsWith('quickActions')), false, 'nothing before that');
  let answer;
  ui.board.on['areaRead quickActions/list'] = (p, real) => new Promise((resolve) => { answer = () => resolve(real()); });
  await ui.tap(MORE);
  assert.deepEqual([ui.menu(), ui.text('.mc-quick-slot'), ui.asked()], [BASE, ['快捷操作 正在读取…'], ['quickActions/list']]);
  answer();
  await settle();
  assert.deepEqual([ui.menu(), ui.at()], [[...BASE, '看一遍改动 评审员', '写更新说明 文档管家', '催一下'], 'copy-link'], 'the archived one is not there, and the focus stays');
  // The next time they are there at once, and the ones read meanwhile take their place, under the focus too.
  ui.panel.closePop();
  ui.board.quick.splice(1, 1);
  await ui.tap(MORE);
  assert.equal(ui.menu().length, 6);
  ui.all('.mc-pop [data-mc="quick"]')[2].focus();
  answer();
  await settle();
  assert.deepEqual([ui.menu().slice(3), ui.at()], [['看一遍改动 评审员', '催一下'], 'copy-link']);
  ui.panel.closePop();
  await ui.tap(MORE);
  ui.panel.closePop();
  answer();
  await settle();
  assert.deepEqual(ui.all('.mc-pop').length, 0, 'nothing opens for a menu that was closed');
  const none = await open({ quick: false });
  await issue(none, LAB237);
  none.asked();
  await none.tap(MORE);
  assert.deepEqual([none.menu(), none.text('.mc-quick-slot'), none.asked()], [BASE, [''], []]);
  const failed = await open({ change: (board) => { board.on['areaRead quickActions/list'] = { ok: false, error: 'TIMEOUT' }; } });
  await issue(failed, LAB237);
  await failed.tap(MORE);
  assert.deepEqual([failed.menu(), failed.text('.mc-quick-slot'), failed.message()], [BASE, ['快捷操作 没读出来，再打开一次试试'], '']);
  // Opened again it is tried again, and those that were read once stay when a later read fails.
  failed.board.on['areaRead quickActions/list'] = (p, real) => new Promise((resolve) => { answer = () => resolve(real()); });
  failed.panel.closePop();
  await failed.tap(MORE);
  assert.deepEqual(failed.text('.mc-quick-slot'), ['快捷操作 正在读取…']);
  answer();
  await settle();
  assert.equal(failed.menu().length, 6);
  failed.board.on['areaRead quickActions/list'] = { ok: false, error: 'TIMEOUT' };
  failed.panel.closePop();
  await failed.tap(MORE);
  assert.equal(failed.menu().length, 6);
  const empty = await open({ change: (board) => { board.quick.length = 0; } });
  await issue(empty, LAB237);
  await empty.tap(MORE);
  assert.deepEqual([empty.menu(), empty.text('.mc-quick-slot')], [BASE, ['']], 'without any there is no heading for them');
});

test('the menu waits for the read under way, and what the issue still lacks goes on after its actions', async () => {
  const held = {}, hold = (board, op) => { board.on[op] = (p, real) => new Promise((resolve) => { held[op] = () => { delete board.on[op]; resolve(real()); }; }); };
  const ui = await open({ caps: { usage: true }, change: (board) => { hold(board, 'runs'); } });
  await issue(ui, '订单列表分页加载闪烁');
  ui.asked();
  await ui.tap(MORE);
  assert.deepEqual([ui.all('.mc-pop').length, ui.asked()], [0, []], 'like every click');
  held.runs();
  await settle();
  assert.deepEqual([ui.menu().length, ui.asked(), ui.board.clashed], [6, ['quickActions/list', 'usage'], undefined]);
});

test('opened while a part of the issue is read, the menu has its actions first, and stays open when that part comes', async () => {
  let go, asked = 0;
  const ui = await open({ change: (board) => {
    addParts(board);
    const read = board.on['areaRead wakeups/list'];
    board.on['areaRead wakeups/list'] = (p) => (asked++ ? read(p) : new Promise((resolve) => { go = () => resolve(read(p)); }));
  } });
  await issue(ui, LAB237);
  assert.equal(ui.asked().at(-1), 'wakeups/list');
  await ui.tap(MORE);
  assert.deepEqual([ui.menu().length, ui.asked()], [6, ['quickActions/list', 'wakeups/list', 'metadata/info', 'metadata/list']], 'and then what the issue still lacks');
  go();
  await settle();
  assert.deepEqual([ui.menu().length, ui.at(), text(ui.find('.ar-of-wakeups h4')), text(ui.find('.ar-of-metadata h4')), ui.asked()], [6, 'copy-link', '定时叫醒 4 ? 新建', '附加信息 5 ? 添加', []]);
  await ui.pick('看一遍改动 评审员');
  await ui.press('发出', '.mc-pop');
  assert.deepEqual([ui.sent().map(([name]) => name), ui.message()], [['run'], '已发出，评审员 开始做了。']);
});

test('an action shows the comment it will write and who goes to work, and only then it runs', async () => {
  const ui = await open();
  await issue(ui, LAB237);
  await ui.tap(MORE);
  ui.asked();
  await ui.pick('看一遍改动 评审员');
  assert.deepEqual([ui.find('.mc-quick').getAttribute('aria-label'), text(ui.find('.mc-quick-h')), text(ui.find('.mc-quick .ar-below')), text(ui.find('.mc-quick .mc-hint')), ui.at()],
    ['看一遍改动', '看一遍改动 评审员', '@评审员 看一遍这个任务的改动，有问题直接写在评论里，没问题就说可以合并。', '这条评论会发到任务里。评审员 看到就开始做。', 'quick-run']);
  assert.deepEqual([ui.sent(), ui.asked()], [[], ['quickActions/preview']], 'nothing was written yet');
  await ui.press('发出', '.mc-pop');
  assert.deepEqual([ui.sent().map(([name]) => name), ui.asked().slice(0, 2), ui.message(), ui.all('.mc-pop').length, ui.at()], [['run'], ['quickActions/run', 'detail'], '已发出，评审员 开始做了。', 0, 'detail-more'], 'the discussion is read again');
  const [[, p]] = ui.board.asked.filter(([op]) => op === 'areaAct');
  assert.deepEqual([p.id, p.sub], [ui.board.quick[0].id, ui.panel.detail.issue.id]);
});

test('an action for nobody says so, one whose agent is gone as well, and where it cannot be shown beforehand its own words stand', async () => {
  const ui = await open({ change: (board) => { board.on['areaRead quickActions/preview'] = { ok: false, error: 'CLI_UNSUPPORTED' }; board.quick[1].missing = true; } });
  await issue(ui, LAB237);
  const look = async (name) => { await ui.tap(MORE); await ui.pick(name); return [text(ui.find('.mc-quick .ar-below')), text(ui.find('.mc-quick .mc-hint'))]; };
  assert.deepEqual(await look('催一下'), ['进展怎么样？今天能给个结论吗？', '这条评论会发到任务里。']);
  await ui.press('取消', '.mc-pop');
  assert.deepEqual([ui.at(), ui.sent()], ['detail-more', []], 'a no writes nothing, and the focus is back on the menu');
  assert.deepEqual(await look('写更新说明 文档管家'), ['@文档管家 把这个改动写成一句更新说明。', '这条评论会发到任务里。文档管家 已经不在，没有人会开始。']);
  assert.equal(ui.panel.back(), true);
  assert.deepEqual([ui.all('.mc-pop').length, ui.at(), ui.sent()], [0, 'detail-more', []], 'Esc is a no');
});

test('who did not start is said with the reason; an end nobody knows asks to look first, and a no says why', async () => {
  const run = async (answer) => {
    const ui = await open({ change: (board) => { board.on['areaAct quickActions/run'] = answer; } });
    await issue(ui, LAB237);
    await ui.tap(MORE);
    await ui.pick('看一遍改动 评审员');
    ui.asked();
    await ui.press('发出', '.mc-pop');
    return [ui.message(), ui.asked().includes('detail')];
  };
  assert.deepEqual(await run({ note: 'blocked: runtime_offline' }), ['请核对 评论已发出，评审员 没有开始：机器不在线。', true]);
  assert.deepEqual([await run({ note: 'coalesced' }), await run({ note: 'deferred' })], [['请核对 评论已发出，评审员 会在正在做的那次里看到它。', true], ['请核对 评论已发出，评审员 晚点开始。', true]]);
  assert.deepEqual([await run({ note: 'blocked: lamp_lit' }), await run({ note: 'lamp: lit' })], [['请核对 评论已发出，评审员 没有开始：lamp lit。', true], ['请核对 评论已发出，lamp: lit', true]], 'words nobody knows yet stand as they are');
  assert.deepEqual(await run({ ok: false, error: 'EDIT_UNCERTAIN' }), ['修改结果待核实 没等到结果，可能已经做了。刷新后核对，不要重复提交。', false]);
  assert.deepEqual(await run({ ok: false, error: 'REFUSED', reason: 'quick action is archived' }), ['操作未完成 看板没有接受：quick action is archived', false]);
});
