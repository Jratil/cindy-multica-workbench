// What stands on an issue beside its own fields: its wakeups and its metadata (src/multica/areas/issue.js and their views), in the
// real panel on a made-up board. Values are compared as short texts, never as elements.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { addParts, addProjects, someMetadata, someWakeups } from './fixtures/work.js';
import { makeEyes, mount, settle, text } from './fixtures/window.js';

const KEY = 'LAB-237';
/** The panel with an issue open. `issue`: what its page says of it besides, `parts`: its wakeups and metadata. */
async function open({ board = addProjects(areaBoard()), parts, issue = {}, key = KEY, ...options } = {}) {
  addParts(board, parts && { wakeups: {}, metadata: {}, ...parts });
  board.on.detail = (p, answer) => { const out = answer(); if (out.issue) Object.assign(out.issue, issue); return out; };
  const ui = await mount({ board, page: '', ...options });
  board.asked.length = 0;
  const show = (name = key) => { ui.panel.openDetail({ id: board.known(name), key: name }); return settle(60); };
  await show();
  const part = (name) => ui.find(`.ar-of-${name}`), list = (name) => [...part(name).querySelectorAll('.ar-card, .ar-line, .ar-why, .mc-group-h')].map((el) => (el.className === 'mc-group-h' ? '— ' : '') + text(el));
  return Object.assign(ui, { board, show, part, list, head: (name) => text(part(name).querySelector('h4')), rule: (n) => board.known('wakeup ' + n),
    menuOf: async (name, n = 0) => { ui.click(part(name).querySelectorAll('.ar-dots')[n]); await settle(); },
    card: async (name, n = 0) => { ui.click(part(name).querySelectorAll('button.ar-text')[n]); await settle(); },
    fields: () => ui.all('.mc-create .mc-field, .mc-pop .mc-field').map((el) => el.dataset.of) });
}
const asked = (ui) => ui.board.asked.splice(0).map(([op, p]) => [op, p.area, p.read || p.act].filter(Boolean).join(' '));

test('the parts are read after everything of the issue itself, one thing at a time, and once', async () => {
  const ui = await open();
  assert.deepEqual(asked(ui).slice(-6), ['directory', 'runs', 'areaInfo wakeups', 'areaRead wakeups list', 'areaInfo metadata', 'areaRead metadata list']);
  ui.panel.render('keep', false);
  ui.panel.paintSide();
  await settle();
  assert.deepEqual([asked(ui), ui.board.clashed, ui.head('wakeups'), ui.head('metadata')], [[], undefined, '定时叫醒 4 ? 新建', '附加信息 5 ? 添加'], 'drawing the page again asks for nothing');
  // Another issue has its own, and what the program can do is known by now.
  await ui.show('LAB-241');
  assert.deepEqual(asked(ui).filter((x) => x.startsWith('area')), ['areaRead wakeups list', 'areaRead metadata list']);
});

test('nothing is read below the edge of the column, on a hidden page or while the issue itself is not here yet', async () => {
  const eyes = makeEyes();
  eyes.sees = (el) => !el.dataset.see || el.dataset.see === 'none';
  const ui = await open({ eyes }), areas = () => asked(ui).filter((x) => x.startsWith('area'));
  assert.deepEqual(areas(), []);
  await eyes.look((el) => el.dataset.see === 'metadata');
  assert.deepEqual(areas(), ['areaInfo metadata', 'areaRead metadata list'], 'only what came into sight');
  ui.doc.visibilityState = 'hidden';
  await eyes.look(() => true);
  assert.deepEqual(areas(), []);
  ui.doc.visibilityState = 'visible';
  ui.fire(ui.doc, 'visibilitychange');
  await settle();
  assert.deepEqual(areas(), ['areaInfo wakeups', 'areaRead wakeups list']);
  // The comments are still on their way.
  let go;
  ui.board.on.detail = (p, answer) => (p.discussion ? new Promise((done) => { go = () => done(answer()); }) : { ...answer(), deferred: true });
  await ui.show('LAB-241');
  assert.deepEqual([areas(), typeof go], [[], 'function']);
  go();
  await settle();
  assert.deepEqual(areas(), ['areaRead wakeups list', 'areaRead metadata list']);
});

test('an issue that has to be read again is not asked about before that', async () => {
  const eyes = makeEyes();
  eyes.sees = (el) => !el.dataset.see;
  const ui = await open({ eyes }), areas = () => asked(ui).filter((x) => x.startsWith('areaRead'));
  ui.panel.detail.needsReload = true;
  eyes.sees = () => true;
  await eyes.look(() => true);
  assert.deepEqual(areas(), []);
  ui.panel.openDetail(ui.panel.detail.row, true);
  await settle(60);
  assert.deepEqual(areas(), ['areaRead wakeups list', 'areaRead metadata list']);
});

test('a program without the commands has no such part, and one without any of them on an issue two quiet lines', async () => {
  const board = addProjects(areaBoard()), ui = await open({ board, parts: {}, key: 'LAB-241' });
  assert.deepEqual([ui.head('wakeups'), text(ui.part('wakeups')), ui.head('metadata'), text(ui.part('metadata'))], ['定时叫醒 ? 新建', '定时叫醒 ? 新建', '附加信息 ? 添加', '附加信息 ? 添加']);
  const older = (info) => { const old = addProjects(areaBoard()), add = old.add; old.add = (key, x) => add(key, key === 'wakeups' ? { ...x, info } : x); return old; };
  const less = await open({ board: older({ reads: [], acts: {}, more: [] }) });
  assert.deepEqual([text(less.part('wakeups')), less.head('metadata'), asked(less).filter((x) => x.includes('wakeups'))], ['', '附加信息 5 ? 添加', ['areaInfo wakeups']]);
  // One that has not even a group of that name is not asked about it.
  const none = await open({ board: older(null) });
  assert.deepEqual([text(none.part('wakeups')), none.head('metadata'), asked(none).filter((x) => x.includes('wakeups'))], ['', '附加信息 5 ? 添加', []]);
  // The issue has no second line for them.
  assert.equal(ui.all('[data-extra="wakeups"]').length, 0);
});

test('a card says what wakes whom and when next, and all of it once it is pressed', async () => {
  const ui = await open();
  const [at, every, reply, children, stopped, why, over] = ui.list('wakeups');
  assert.deepEqual([at, reply, children, over], ['明天 09:00 叫醒 小岛助手 看 PR 的检查过了没有，过了就请夏天验收。', '有新评论时（夏天） 叫醒 小岛助手 按夏天的答复接着改。', '子任务都做完时 叫醒 小岛助手 把子任务的结果汇总到这个任务。', '— 已结束 2']);
  assert.match(every, /^每 2 小时 叫醒 巡检员 · 下次 \S+( \d\d:\d\d)? 看线上有没有新的滚动报错。 有就贴到评论里，没有就什么也不说。$/);
  assert.deepEqual([stopped, why], ['评论有修改、有人表态时 叫醒 小岛助手 看看大家怎么说。', '一小时内叫了太多次，已停下']);
  await ui.card('wakeups', 1);
  assert.match(text(ui.part('wakeups').querySelector('.ar-below')), /^看线上有没有新的滚动报错。 有就贴到评论里，没有就什么也不说。 叫过 3 次 · 最多 20 次 · 到 \d+月\d+日 为止$/);
  await ui.tap('.ar-of-wakeups .mc-group-h');
  assert.deepEqual(ui.list('wakeups').slice(-2).map((x) => x.replace(/^昨天 14:00/, '…')), ['… 叫醒 小岛助手 · 已经叫过 再跑一遍回归。', 'LAB-230 做完时 叫醒 小岛助手 · 已关掉 合上支付的改动再试。 打开']);
});

test('every kind of rule has its words, in both languages, and one nobody knows is named', async () => {
  const board = addProjects(areaBoard()), { who, known } = board, base = someWakeups(board)[2];
  const rules = [{ every: '90m' }, { every: '1h' }, { every: '24h' }, { every: '72h' }, { every: '45s' }, { cron: '0 9 * * 1-5', zone: '' }, { children: true, stage: 2 }, { pr: 'checks' }, { pr: 'merged' }, { pr: 'conflicts' }, { state: 'in_review' }, { state: 'qa_check' }, { assignee: who('评审员') }, { label: 'x' },
    { events: ['task.completed', 'task.failed', 'task.cancelled'], runner: who('评审员') }, { events: ['task.failed', 'moon.rises'] }, { issue: { id: known('LAB-230'), key: 'LAB-230' }, issueState: 'ended' }, { issue: { id: known('x'), key: '' }, issueState: 'blocked' }, { other: 'moon_phase' }, { events: [] }];
  const wakeups = { [KEY]: rules.map((when, i) => ({ ...base, id: known('rule ' + i), when, instruction: '' })) }, titles = (ui) => [...ui.part('wakeups').querySelectorAll('.ar-card b')].map(text);
  assert.deepEqual(titles(await open({ board, parts: { wakeups } })), ['每 90 分钟', '每小时', '每天', '每 3 天', '每 45 秒', '工作日 09:00', '第 2 阶段的子任务都做完时', 'PR 检查跑完时', 'PR 合并时', 'PR 有冲突时', '状态变成「待验收」时', '状态变成「qa_check」时', '交给 评审员 时', '加上某个标签时',
    '运行结束时（评审员）', '运行出错、moon.rises时', 'LAB-230 做完或取消时', '另一个任务 阻塞时', '等到某件事：moon_phase', '等到某件事']);
  const en = titles(await open({ board: addProjects(areaBoard()), parts: { wakeups }, lang: 'en' }));
  assert.deepEqual(en, ['Every 90 minutes', 'Every hour', 'Every day', 'Every 3 days', 'Every 45 seconds', 'Weekdays 09:00', 'When the sub-issues of stage 2 are done', 'Pull request: its checks end', 'Pull request: it is merged', 'Pull request: it has conflicts', 'When its status is “In review”', 'When its status is “qa_check”',
    'When it is given to 评审员', 'When it gets a certain label', 'On the end of a run (评审员)', 'On a failed run, moon.rises', 'When LAB-230 is done or cancelled', 'When another issue is blocked', 'When something happens: moon_phase', 'When something happens']);
});

test('a new wakeup is one of ten kinds, each with its own few questions', async () => {
  const ui = await open({ parts: {} }), kinds = async (n) => { await ui.press('新建', '.ar-of-wakeups'); const all = ui.menu(); if (n !== undefined) await ui.pick(all[n]); return all; };
  const names = await kinds();
  assert.deepEqual(names, ['到某个时间', '每隔一段时间', '按日程', '有人回复时', '运行结束时', '子任务都做完时', 'PR 有结果时', '状态变化时', '加上标签时', '等另一个任务']);
  ui.panel.closePop(true);
  const asks = [];
  for (let n = 0; n < names.length; n++) {
    await kinds(n);
    asks.push([ui.fields().filter((x) => !['agent', 'instruction'].includes(x)).join(' '), text(ui.find('.mc-create .ar-wide'))]);
    await ui.press('取消', '.mc-create');
  }
  assert.deepEqual(asks, [['at', ''], ['every ends', '其他选项 1'], ['cron ends', '其他选项 2'], ['by ends', '其他选项 1'], ['runner ends', '其他选项 1'], ['ends', '其他选项 1'], ['pr ends', ''], ['state ends', ''], ['label ends', ''], ['issue issueState ends', '']]);
});

test('an older program offers the kinds it can make, not one whose first question it does not know', async () => {
  const board = addProjects(areaBoard()), add = board.add, lacks = ['label', 'pr', 'by'];
  board.add = (key, x) => add(key, key !== 'wakeups' ? x : { ...x, info: { ...x.info, acts: { ...x.info.acts, create: { ...x.info.acts.create, fields: x.info.acts.create.fields.filter((f) => !lacks.includes(f.name)) } } } });
  const ui = await open({ board, parts: {} });
  await ui.press('新建', '.ar-of-wakeups');
  assert.deepEqual(ui.menu(), ['到某个时间', '每隔一段时间', '按日程', '有人回复时', '运行结束时', '子任务都做完时', '状态变化时', '等另一个任务'], 'without the filter it is the reply of anybody');
});

test('what is asked goes to the board as it takes it, and stands on the issue at once', async () => {
  const ui = await open({ parts: {}, issue: { assignee: '小岛助手', facts: { assigneeKind: 'agent' } } }), { board } = ui, helper = { kind: 'agent', id: board.known('小岛助手') };
  const add = async (kind, fill) => {
    await ui.press('新建', '.ar-of-wakeups');
    await ui.pick(kind);
    await fill();
    await ui.type('ar-f-instruction', '再看一眼。');
    await ui.press('新建', '.mc-create');
    const [act, { agent: who, instruction, ends, ...values }] = ui.sent().at(-1);
    assert.deepEqual([act, who, instruction, ui.all('.mc-create').length], ['create', helper, '再看一眼。', 0], 'the agent the issue is with is filled in');
    return [values, ends && Math.round((new Date(ends).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5)];
  };
  const soon = new Date(Date.now() + 2 * 36e5);
  soon.setSeconds(0, 0);
  const local = new Date(soon - soon.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  assert.deepEqual(await add('到某个时间', () => ui.type('ar-f-at', local)), [{ kind: 'at', at: soon.toISOString() }, undefined]);
  assert.deepEqual(await add('每隔一段时间', async () => { await ui.tap('[data-mc="ar-pick"][data-key="every"]'); await ui.pick('每 6 小时'); }), [{ kind: 'every', every: '6h' }, 7], 'it ends in a week unless somebody says otherwise');
  assert.deepEqual((await add('按日程', () => {}))[0], { kind: 'cron', cron: '0 9 * * 1-5', zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  assert.deepEqual((await add('有人回复时', async () => { await ui.tap('[data-mc="ar-pick"][data-key="by"]'); await ui.pick('夏 夏天'); }))[0], { kind: 'event', events: ['comment.created'], by: { kind: 'member', id: board.known('夏天') }, mode: 'once' });
  assert.deepEqual((await add('PR 有结果时', () => ui.press('合并', '.mc-create')))[0], { kind: 'event', pr: 'merged' });
  assert.deepEqual((await add('加上标签时', async () => { await ui.tap('[data-mc="ar-pick"][data-key="label"]'); await ui.pick('等设计'); }))[0], { kind: 'event', label: board.known('label 等设计') });
  // The list of the whole workspace was looked at before, and has this one as well.
  ui.panel.board.workspace.rows = [[KEY, '修正详情页返回时的滚动位置'], ['LAB-229', '订单列表分页加载闪烁']].map(([key, title]) => ({ id: board.known(key), key, title, status: 'todo' }));
  assert.deepEqual((await add('等另一个任务', async () => { await ui.tap('[data-mc="ar-pick"][data-key="issue"]'); assert.deepEqual(ui.menu(), ['LAB-229 订单列表分页加载闪烁'], 'those of this window, without this one'); await ui.pick('LAB-229 订单列表分页加载闪烁'); }))[0], { kind: 'event', issue: board.known('LAB-229'), issueState: 'done' });
  assert.deepEqual([ui.head('wakeups'), ui.list('wakeups').length, ui.message().split(' | ').at(-1)], ['定时叫醒 7 ? 新建', 7, '已新建。']);
});

test('a time that has passed is not sent, and nobody to wake neither', async () => {
  const ui = await open({ parts: {} });
  await ui.press('新建', '.ar-of-wakeups');
  await ui.pick('到某个时间');
  await ui.type('ar-f-instruction', '看一眼。');
  await ui.type('ar-f-at', '2026-01-01T09:00');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent(), ui.text('.mc-create .mc-field-error')], [[], ['这个时间已经过了。']]);
  await ui.type('ar-f-at', '2999-01-01T09:00');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent(), ui.message().includes('叫醒谁：这一项要填。'), ui.at()], [[], true, 'ar-pick agent']);
});

test('turning one off and deleting it ask first where it stands, waking it now does not and shows its run', async () => {
  const ui = await open();
  await ui.menuOf('wakeups', 1);
  assert.deepEqual(ui.menu(), ['现在叫一次', '关掉', '删除', 'issue wakeup runs']);
  asked(ui);
  await ui.pick('现在叫一次');
  assert.deepEqual([asked(ui), ui.message()], [['areaAct wakeups run', 'runs'], '已叫醒。']);
  await ui.menuOf('wakeups', 1);
  await ui.pick('关掉');
  assert.deepEqual([ui.text('.mc-confirm span')[0], asked(ui), ui.at()], ['关掉后不能在这里再打开，只能新建一条。', [], 'ar-no']);
  assert.deepEqual([ui.panel.back(), ui.all('.mc-confirm').length, ui.panel.detail?.issue.key], [true, 0, KEY], 'Esc answers the question and leaves the issue open');
  await ui.menuOf('wakeups', 1);
  await ui.pick('关掉');
  await ui.press('关掉', '.mc-confirm');
  await ui.menuOf('wakeups', 0);
  await ui.pick('删除');
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.board.asked.filter(([op]) => op === 'areaAct').map(([, p]) => [p.act, p.id === ui.board.known(KEY), p.sub]), ui.head('wakeups'), ui.list('wakeups').at(-1)], [[['off', true, ui.rule(1)], ['delete', true, ui.rule(0)]], '定时叫醒 2 ? 新建', '— 已结束 3']);
  assert.equal(text(ui.doc.activeElement), '新建', 'the focus stays near what is gone');
  // One that is over can only go.
  await ui.tap('.ar-of-wakeups .mc-group-h');
  await ui.menuOf('wakeups', 3);
  assert.deepEqual(ui.menu(), ['删除', 'issue wakeup runs']);
});

test('a command no page has is opened with the issue and the wakeup filled in, and leads back to the issue', async () => {
  const ui = await open();
  ui.board.on.cliScan = (p, answer) => ({ ...answer(), nodes: [{ path: 'issue', summary: 'Work with issues', group: 'core', leaf: false }, { path: 'issue wakeup', summary: 'Manage wakeups', leaf: false }, { path: 'issue wakeup runs', summary: 'List the latest runs of a wakeup', leaf: true, kind: 'read' }] });
  await ui.menuOf('wakeups', 0);
  await ui.pick('issue wakeup runs');
  assert.deepEqual([ui.panel.page, ui.panel.cli.view.run.path, ui.panel.cli.view.run.values.args], ['cli', 'issue wakeup runs', [ui.board.known(KEY), ui.rule(0)]]);
  assert.equal(ui.panel.back(), true);
  await settle();
  assert.deepEqual([ui.panel.page, ui.panel.detail.issue.key, ui.head('wakeups'), ui.doc.activeElement.closest('.ar-part')?.dataset.ar], ['issues', KEY, '定时叫醒 4 ? 新建', 'wakeups'], 'and to where it was asked for');
});

test('the issue one waits for is a press away', async () => {
  const board = addProjects(areaBoard()), other = { ...someWakeups(board)[6], on: true }, ui = await open({ board, parts: { wakeups: { [KEY]: [other] } } });
  await ui.press('打开', '.ar-of-wakeups');
  await settle(60);
  assert.deepEqual([ui.panel.page, ui.panel.detail.issue.key, ui.panel.detail.row.area], ['issues', 'LAB-230', undefined]);
});

test('metadata: a value is set, changed and taken out, a yes or no flips, and one that is not shown whole can only go', async () => {
  const ui = await open();
  assert.deepEqual(ui.list('metadata'), ['checked', 'deploy_key 已隐藏', 'pr_number 412', 'pr_url https://git.example.test/team/app/pull/412 打开', 'waiting_on 夏天验收']);
  await ui.tap('.ar-of-metadata [role="switch"]');
  await ui.card('metadata', 0);
  await ui.type('ar-f-value', '413');
  await ui.press('保存', '.mc-pop');
  assert.deepEqual([ui.sent(), ui.list('metadata')[2]], [[['set', { key: 'checked', kind: 'bool', value: 'false' }], ['set', { key: 'pr_number', kind: 'number', value: '413' }]], 'pr_number 413'], 'its kind stays');
  await ui.press('添加', '.ar-of-metadata');
  await ui.type('ar-f-key', 'round');
  await ui.type('ar-f-value', '2');
  await ui.press('数字', '.mc-pop');
  await ui.press('添加', '.mc-pop');
  assert.deepEqual([ui.sent().at(-1), ui.list('metadata').at(-1), ui.head('metadata')], [['set', { key: 'round', value: '2', kind: 'number' }], 'round 2', '附加信息 6 ? 添加']);
  await ui.menuOf('metadata', 1);
  assert.deepEqual(ui.menu(), ['移除'], 'saving what is shown would spoil it');
  await ui.pick('移除');
  assert.equal(ui.text('.mc-confirm span')[0], '移除后智能体就读不到它了。');
  await ui.press('移除', '.mc-confirm');
  assert.deepEqual([ui.sent().at(-1), ui.list('metadata')[1]], [['remove', { key: 'deploy_key' }], 'pr_number 413']);
});

test('when nobody knows whether a change was made, nothing more is offered before it was looked at', async () => {
  const ui = await open();
  ui.board.on['areaAct wakeups/off'] = { ok: false, error: 'EDIT_UNCERTAIN' };
  await ui.menuOf('wakeups', 0);
  await ui.pick('关掉');
  await ui.press('关掉', '.mc-confirm');
  assert.deepEqual([ui.part('wakeups').querySelectorAll('.ar-dots').length, ui.text('.ar-of-wakeups .mc-note span'), ui.part('metadata').querySelectorAll('.ar-dots').length], [0, ['没等到结果，可能已经做了。刷新后核对，不要重复提交。', '刷新'], 5], 'the metadata is not in doubt');
  assert.equal(text(ui.doc.activeElement), '刷新');
  asked(ui);
  await ui.press('刷新', '.ar-of-wakeups');
  assert.deepEqual([ui.board.asked.map(([op, p]) => [op, p.area, p.fresh]), ui.part('wakeups').querySelectorAll('.ar-dots').length, ui.all('.ar-of-wakeups .mc-note').length], [[['areaRead', 'wakeups', true]], 5, 0]);
});

test('a list that could not be read says so and is asked for again by a press, the rest of the issue stays', async () => {
  const ui = await open();
  const answer = ui.board.on['areaRead wakeups/list'];
  ui.board.on['areaRead wakeups/list'] = { ok: false, error: 'TIMEOUT' };
  await ui.show('LAB-241');
  assert.equal(ui.text('.ar-of-wakeups .ar-note button')[0], '重试');
  ui.board.on['areaRead wakeups/list'] = answer;
  asked(ui);
  await ui.press('重试', '.ar-of-wakeups');
  assert.deepEqual([asked(ui), ui.head('wakeups'), ui.all('.ar-of-wakeups .ar-note').length], [['areaRead wakeups list'], '定时叫醒 ? 新建', 0]);
});

test('an issue that is over takes no new wakeup, and its rules are read again once it is closed', async () => {
  const ui = await open();
  asked(ui);
  ui.board.on.detail = (p, answer) => { const out = answer(); out.issue.status = 'done'; return out; };
  ui.panel.openDetail(ui.panel.detail.row, 'quiet');
  await settle(60);
  assert.deepEqual([asked(ui).filter((x) => x.startsWith('area')), ui.head('wakeups'), ui.head('metadata')], [['areaRead wakeups list', 'areaRead metadata list'], '定时叫醒 4 ?', '附加信息 5 ? 添加']);
  // Asked for by hand, everything is read anew.
  ui.panel.openDetail(ui.panel.detail.row, true);
  await settle(60);
  assert.deepEqual(ui.board.asked.filter(([op]) => op === 'areaRead').map(([, p]) => [p.area, p.fresh]), [['wakeups', true], ['metadata', true]]);
});

test('a form stands over the issue it was opened on, waits for it, and is asked about before the window goes', async () => {
  const ui = await open();
  await ui.press('新建', '.ar-of-wakeups');
  await ui.pick('到某个时间');
  assert.deepEqual([ui.find('.mc-split').inert, ui.panel.unsaved], [true, false]);
  await ui.type('ar-f-instruction', '写到一半');
  await ui.show('LAB-241');
  assert.deepEqual([ui.all('.mc-create').length, ui.find('.mc-split').inert, ui.panel.unsaved], [0, false, true]);
  await ui.show();
  assert.deepEqual([ui.find('[data-field="ar-f-instruction"]').value, ui.panel.unsaved], ['写到一半', true]);
  assert.equal(ui.panel.back(), true);
  await settle();
  assert.deepEqual([text(ui.find('.mc-create .mc-confirm span')), ui.panel.detail.issue.key], ['放弃没保存的修改？', KEY]);
  await ui.press('放弃', '.mc-create');
  assert.deepEqual([ui.all('.mc-create').length, ui.panel.unsaved, ui.find('.mc-split').inert], [0, false, false]);
});

test('the parts keep apart what they number, ask one question at a time and leave nothing behind', async () => {
  const eyes = makeEyes(), ui = await open({ eyes });
  const numbers = (name) => [...ui.part(name).querySelectorAll('[data-mc="ar-do"]')].map((el) => Number(el.dataset.i));
  assert.deepEqual([numbers('wakeups').every((n) => n >= 1000 && n < 2000), numbers('metadata').every((n) => n >= 2000)], [true, true]);
  await ui.menuOf('wakeups', 0);
  await ui.pick('删除');
  await ui.menuOf('metadata', 2);
  await ui.pick('移除');
  assert.deepEqual([ui.text('.ar-of-wakeups .mc-confirm').length, ui.text('.ar-of-metadata .mc-confirm').length, ui.at()], [0, 1, 'ar-no']);
  const observing = () => eyes.all.filter((x) => x.targets.size).length;
  assert.equal(observing(), 2);
  ui.panel.close();
  assert.equal(observing(), 0);
});

test('a question stays with the issue it was asked on, and is gone with it', async () => {
  const board = addProjects(areaBoard()), ui = await open({ board, parts: { wakeups: { [KEY]: someWakeups(board), 'LAB-241': someWakeups(board).map((x, i) => ({ ...x, id: board.known('other ' + i) })) } } });
  const ask = async () => { await ui.menuOf('wakeups', 0); await ui.pick('关掉'); return ui.all('.ar-of-wakeups .mc-confirm').length; };
  assert.equal(await ask(), 1);
  await ui.show('LAB-241');
  assert.deepEqual([ui.list('wakeups').length, ui.all('.mc-confirm').length], [7, 0], 'the same row of another issue is not asked about');
  assert.equal(await ask(), 1);
  ui.panel.home();
  assert.deepEqual([ui.panel.detail, ui.panel.back()], [null, false], 'on the list there is nothing left to answer');
});

test('what waits in the form of one part never gets into that of the other', async () => {
  const ui = await open();
  await ui.press('新建', '.ar-of-wakeups');
  await ui.pick('到某个时间');
  await ui.type('ar-f-instruction', '写到一半');
  await ui.show('LAB-241');
  await ui.press('添加', '.ar-of-metadata');
  await ui.type('ar-f-key', 'round');
  // The part with the waiting form is drawn anew, as when an answer of its own comes.
  ui.panel.parts[0].paint();
  assert.equal(ui.find('[data-field="ar-f-key"]').value, 'round');
});

test('linking a task to the issue keeps what the parts have and what is typed in them', async () => {
  const ui = await open();
  await ui.press('新建', '.ar-of-wakeups');
  await ui.pick('到某个时间');
  await ui.type('ar-f-instruction', '写到一半');
  const { state, active } = ui.panel;
  ui.panel.accept({ enabled: true, active: active.id, connections: state.connections, bindings: [] });
  await settle();
  await ui.show();
  assert.equal(ui.find('[data-field="ar-f-instruction"]').value, '写到一半');
});
