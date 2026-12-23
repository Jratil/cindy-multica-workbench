// The page of the inbox (src/multica/areas/views/inbox.js) in the real panel on a made-up board.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { addInbox } from './fixtures/reading.js';
import { mount, settle, text } from './fixtures/window.js';

const open = async (change, options = {}) => {
  const board = addInbox(areaBoard());
  change?.(board);
  return mount({ board, page: 'inbox', ...options });
};
// Each row: ● for an unread one, its title with what stands behind it, and the line below.
const lines = (ui) => ui.all('.ar-main .ar-line').map((el) => (el.querySelector('.sr-only') ? '● ' : '') + text(el.querySelector('.ar-text')));
const below = (ui) => ui.text('.ar-main .ar-why');
const at = (ui, words) => ui.all('.ar-main .ar-line').find((el) => text(el).includes(words));
const press = async (ui, words, sel = '.ar-text') => { const el = at(ui, words).querySelector(sel); el.focus(); ui.click(el); await settle(); };
const more = (ui, words) => press(ui, words, '[data-key="menu"]');
const badge = (ui) => ui.areas.marks('inbox').badge;
const tab = async (ui, words) => { ui.click(ui.all('.ar-list [data-mc="ar-tab"]').find((el) => text(el).startsWith(words))); await settle(); };

test('unread ones first, a row for each issue with who did what; the number of them goes to the rail', async () => {
  const ui = await open();
  assert.deepEqual(lines(ui), ['● LAB-237 修正详情页返回时的滚动位置', '● LAB-229 订单列表分页加载闪烁', '● LAB-226 首页卡片骨架屏', '● 同步翻译词条']);
  assert.deepEqual(below(ui).slice(0, 3), ['小岛助手 在等你回答：返回列表时，要不要连筛选条件一起恢复？', '小岛助手 评论了：改好了，截图在评论里。闪烁来自重复请求，现在会先留着旧数据，等新的一页到了再换。', '阿杏 提到了你：@林橙 骨架屏的圆角和真实卡片对不上，看下第二张图。'], 'without the marks of the text');
  assert.match(below(ui)[3], /^自动化停下了：连续失败 3 次/, 'the board itself has no name');
  assert.deepEqual([badge(ui), ui.areas.title, ui.board.took()], [4, '收件箱', ['inbox/list', 'info inbox']], 'one read, and none for the number alone');
  await tab(ui, '全部 9');
  assert.deepEqual([lines(ui).length, lines(ui)[4], below(ui).slice(4), ui.board.took()], [9, 'LAB-218 图片懒加载回归', ['巡检员 没有做完：用例超时：lazy-image.test.js 等了 60 秒没有结果', '夏天 改了状态', '周舟 把它交给了你', '子任务都结束了', '苏木 有新消息'], []], 'a kind nobody knows yet is news as well');
  assert.deepEqual([badge(ui), ui.text('.ar-list li')], [4, ['未读 4', '全部 9', '已推迟', '归档']]);
});

test('a press opens the issue, which comes first, and its row counts as read; back from there the unread ones are read again', async () => {
  const ui = await open(), { panel, board } = ui;
  board.took();
  await press(ui, 'LAB-237');
  assert.deepEqual([panel.page, panel.detail.issue.key], ['issues', 'LAB-237']);
  const asked = board.asked.map(([op, p]) => (p.act ? 'read' : op)).filter((op) => ['detail', 'read'].includes(op));
  assert.deepEqual([asked, badge(ui), board.inbox[0].read, board.clashed], [['detail', 'read'], 3, true, undefined]);
  assert.equal(panel.back(), true);
  await settle();
  assert.deepEqual([lines(ui)[0], lines(ui).length, ui.areas.key], ['● LAB-229 订单列表分页加载闪烁', 3, 'inbox']);
  await tab(ui, '全部');
  assert.equal(lines(ui)[0], 'LAB-237 修正详情页返回时的滚动位置');
  await press(ui, 'LAB-237');
  panel.back();
  await settle();
  assert.deepEqual([ui.areas.key, board.asked.filter(([, p]) => p.act === 'read').length], ['inboxAll', 1], 'back in its tab, and marked once');
});

test('the issue opens at the comment the row is about, with its thread open, unless one went on to something else', async () => {
  const comment = (n, more = {}) => ({ id: areaId('comment ' + n), author: '阿杏', kind: 'member', body: '第 ' + n + ' 条', created: new Date(Date.now() - (60 - n) * 6e4).toISOString(), parentId: null, resolved: false, mine: false, ...more });
  let board, answer;
  const areaId = (name) => board.known(name);
  // Twenty threads. The one it is about is an old one that was resolved, and the row is about the answer in it.
  const list = () => [comment(1, { resolved: true }), comment(2, { id: board.inbox[1].comment, parentId: areaId('comment 1'), body: '改好了' }), ...Array.from({ length: 19 }, (_, i) => comment(i + 3))];
  const later = () => { board.on.detail = (p, real) => { const a = real(); return p.discussion ? new Promise((resolve) => { answer = () => resolve({ ...a, comments: list() }); }) : { ...a, comments: undefined, deferred: true }; }; };
  const ui = await open((b) => { board = b; later(); });
  await press(ui, 'LAB-229');
  assert.deepEqual([ui.at(), ui.all('.mc-sought').length], ['mc-title', 0]);
  answer();
  await settle();
  assert.deepEqual([ui.text('.mc-sought').map((x) => x.includes('改好了')), ui.doc.activeElement === ui.find('.mc-sought'), ui.all('.mc-tcard').length], [[true], true, 20], 'as far back as it is');
  // The activity comes after the comments and has the discussion drawn anew.
  ui.panel.paintDiscussion();
  assert.equal(ui.doc.activeElement === ui.find('.mc-sought'), true, 'the focus stays there');
  ui.panel.back();
  await settle();
  await tab(ui, '全部');
  await press(ui, 'LAB-229');
  ui.find('[data-mc="detail-more"]').focus();
  answer();
  await settle();
  assert.deepEqual([ui.at(), ui.all('.mc-tcard').length < 20], ['detail-more', true], 'the focus is not taken from somebody who is at something else');
  // Read again it is an issue like any other.
  ui.panel.openDetail(ui.panel.detail.row, true);
  await settle();
  answer();
  await settle();
  assert.deepEqual([ui.panel.detail.sought, ui.panel.detail.comments.length], [undefined, 21]);
});

test('one without an issue shows its text below, which counts as read, and closes again', async () => {
  const ui = await open();
  await press(ui, '同步翻译词条');
  assert.deepEqual([text(ui.find('.ar-main .ar-below')).slice(0, 14), below(ui)[3], lines(ui)[3], ui.sent()], ['连续失败 3 次，已经停下。', '自动化停下了', '同步翻译词条', [['read', {}]]]);
  await press(ui, '同步翻译词条');
  assert.deepEqual([ui.all('.ar-main .ar-below').length, ui.sent().length], [0, 1]);
  await more(ui, '同步翻译词条');
  assert.deepEqual(ui.menu(), ['标为未读', '归档'], 'only what is about an issue can be put aside');
});

test('archived with one press, and back from the message', async () => {
  const ui = await open(), { board } = ui;
  board.took();
  await press(ui, 'LAB-229', '[data-key="archive"]');
  assert.deepEqual([lines(ui).length, ui.message(), badge(ui), board.took()], [3, '已归档。', 3, ['do inbox/archive ' + Object.keys(board.ids).find((k) => board.ids[k] === board.archived[0].id)]], 'nothing is read for it');
  await ui.press('撤销');
  assert.deepEqual([lines(ui).length, ui.message(), badge(ui)], [4, '已移回收件箱。', 4]);
  await press(ui, 'LAB-226', '[data-key="archive"]');
  await tab(ui, '归档');
  assert.deepEqual([lines(ui), below(ui)[1], ui.text('.ar-main .ar-none')], [['LAB-226 首页卡片骨架屏', 'LAB-205 补全安装说明', 'LAB-199 列表骨架屏对齐'], '文档管家 评论了：已经补上，合并了。', ['只有最近 30 天的']]);
  await press(ui, 'LAB-205', '[data-key="restore"]');
  assert.deepEqual([ui.sent().at(-1)[0], lines(ui).length], ['restore', 2]);
  await more(ui, 'LAB-199');
  assert.deepEqual(ui.menu(), ['移回收件箱'], 'in the menu as well, which is all a narrow window has');
  await ui.pick('移回收件箱');
  assert.deepEqual([ui.sent().at(-1)[0], lines(ui).length], ['restore', 1]);
  await tab(ui, '全部');
  assert.equal(lines(ui).some((x) => x.includes('LAB-205')), true, 'and the inbox was read again');
});

test('it is put aside until later today, tomorrow, Monday or any moment, as far as these are ahead', async (t) => {
  const ahead = async (now) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(now).getTime() });
    const ui = await open();
    await more(ui, 'LAB-229');
    const words = ui.menu().slice(2), sent = [];
    assert.equal(ui.all('.mc-pop .mc-menu-sep').length, 1);
    for (const word of words.slice(0, -1)) {
      await ui.pick(word);
      sent.push(ui.sent().at(-1)[1].until);
      await ui.press('撤销');
      await more(ui, 'LAB-229');
    }
    t.mock.timers.reset();
    return [words, sent.map((x) => new Date(x).toString().slice(0, 21)), ui];
  };
  // A Tuesday.
  const [words, sent, ui] = await ahead('2026-03-03T11:40');
  assert.deepEqual([words, sent], [['推迟到今天 15:00', '推迟到明天 09:00', '推迟到下周一 09:00', '推迟到别的时间…'], ['Tue Mar 03 2026 15:00', 'Wed Mar 04 2026 09:00', 'Mon Mar 09 2026 09:00']]);
  assert.deepEqual(ui.sent().map(([name]) => name).slice(0, 2), ['snooze', 'wake'], 'undone each time');
  // Full hours where the clock is half an hour off the others as well.
  const zone = process.env.TZ;
  process.env.TZ = 'Asia/Kolkata';
  try { assert.deepEqual((await ahead('2026-03-03T11:00'))[0].slice(0, 2), ['推迟到今天 14:00', '推迟到明天 09:00']); } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
  // Late on a Sunday three hours lead into Monday, which is tomorrow.
  assert.deepEqual((await ahead('2026-03-08T22:30')).slice(0, 2), [['推迟到明天 09:00', '推迟到别的时间…'], ['Mon Mar 09 2026 09:00']]);
  assert.deepEqual((await ahead('2026-03-09T08:00'))[0], ['推迟到今天 11:00', '推迟到明天 09:00', '推迟到下周一 09:00', '推迟到别的时间…'], 'on a Monday the next one');
});

test('any moment is asked for in the time of this computer, and what is put aside stands in its tab until it is brought back', async () => {
  const ui = await open();
  await more(ui, 'LAB-229');
  await ui.pick('推迟到别的时间…');
  const day = new Date(), tomorrow = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 9), local = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  assert.deepEqual([ui.find('.mc-pop input').type, ui.find('.mc-pop input').value, ui.all('.mc-pop button').map(text)], ['datetime-local', local(tomorrow), ['取消', '推迟']], 'it begins with tomorrow morning');
  await ui.type('ar-f-until', '2027-01-04T10:30');
  await ui.key('Enter');
  assert.deepEqual([ui.sent(), lines(ui).length, ui.message()], [[['snooze', { until: new Date('2027-01-04T10:30').toISOString() }]], 3, '已推迟。']);
  await tab(ui, '已推迟');
  assert.deepEqual([lines(ui), below(ui)], [['LAB-229 订单列表分页加载闪烁', 'LAB-241 收藏夹同步失败时的重试提示', 'LAB-235 调整批量选择的键盘操作'], ['这期间有 2 条新消息']]);
  await press(ui, 'LAB-241', '[data-key="wake"]');
  assert.deepEqual([ui.sent().at(-1)[0], lines(ui).length, ui.message()], ['wake', 2, '已移回收件箱。']);
  await more(ui, 'LAB-235');
  assert.deepEqual([ui.menu()[0], ui.menu().length > 3], ['移回收件箱', true], 'in the menu as well, which is all a narrow window has');
  await ui.pick('推迟到别的时间…');
  assert.equal(ui.find('.mc-pop input').value, local(new Date(ui.board.snoozed.at(-1).until)), 'or put aside for longer, from the moment it has');
});

test('all are read after a question, and a row can be made unread again', async () => {
  const ui = await open();
  await ui.press('全部标为已读');
  assert.deepEqual([text(ui.find('.mc-confirm')), ui.sent()], ['收件箱里的都标为已读？ 取消 标为已读', []]);
  await ui.press('标为已读', '.mc-confirm');
  assert.deepEqual([ui.sent(), badge(ui), lines(ui)[0], ui.all('.ar-hl .mc-new').length, ui.message()], [[['allRead', {}]], undefined, 'LAB-237 修正详情页返回时的滚动位置', 0, '都标为已读了。']);
  await more(ui, 'LAB-226');
  await ui.pick('标为未读');
  assert.deepEqual([ui.sent().at(-1)[0], badge(ui), lines(ui)[2]], ['unread', 1, '● LAB-226 首页卡片骨架屏']);
});

test('after an end nobody knows a row offers nothing until the list was read again', async () => {
  const ui = await open((board) => { board.on['areaAct inbox/archive'] = { ok: false, error: 'EDIT_UNCERTAIN' }; });
  await press(ui, 'LAB-229', '[data-key="archive"]');
  assert.deepEqual([lines(ui).length, ui.message().slice(0, 7), at(ui, 'LAB-229').querySelectorAll('[data-key="archive"], [data-key="menu"]').length], [4, '修改结果待核实', 0]);
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  assert.equal(at(ui, 'LAB-229').querySelectorAll('[data-key="archive"], [data-key="menu"]').length, 2);
});

test('an empty inbox, one that is all read, one that cannot be read, and a program without some of it', async () => {
  const none = await open((board) => { for (const x of board.inbox) x.read = true; });
  assert.deepEqual([lines(none), text(none.find('.ar-main .mc-empty')), badge(none)], [[], '都看过了', undefined]);
  await tab(none, '全部 9');
  assert.equal(lines(none).length, 9);
  const failed = await open((board) => { board.on['areaRead inbox/list'] = { ok: false, error: 'TIMEOUT' }; });
  assert.match(text(failed.find('.ar-main .mc-empty')), /没读出来.*重试/);
  const old = await open((board) => { const { info } = board.areas.inbox; info.reads = ['list']; delete info.acts.snooze; delete info.acts.allRead; });
  assert.deepEqual([old.text('.ar-list li'), old.all('.ar-hl .mc-new').length], [['未读 4', '全部 9'], 0]);
  await more(old, 'LAB-229');
  assert.deepEqual([old.menu(), old.all('.mc-pop .mc-menu-sep').length], [['标为已读', '归档'], 0], 'and no line below them');
  const { panel } = await mount({ board: areaBoard(), page: 'agents' });
  assert.deepEqual([panel.places().some((x) => x.key === 'inbox'), panel.areas.open('inbox')], [false, true], 'without the commands it is not listed');
});

test('every kind of news the board has is said in both languages', async () => {
  const kinds = ['issue_assigned', 'issue_subscribed', 'issue_snoozed', 'issue_created', 'unassigned', 'assignee_changed', 'status_changed', 'priority_changed', 'start_date_changed', 'due_date_changed', 'new_comment', 'mentioned', 'reaction_added',
    'task_failed', 'agent_question', 'children_done', 'blockers_done', 'doc_comment', 'doc_mentioned', 'quick_create_done', 'quick_create_failed', 'quick_create_unconfirmed', 'autopilot_paused', 'autopilot_quota_exceeded', 'project_owner_joined',
    'app_action_requested', 'app_action_reminder', 'app_action_result', 'app_connect_requested', 'app_tool_calls_quota_exceeded'];
  const said = async (lang) => { const ui = await open((board) => board.inbox.splice(0, 99, ...kinds.map((kind, i) => ({ ...board.inbox[0], id: board.known('kind ' + i), kind, text: '' }))), { lang }); return below(ui); };
  const [zh, en] = [await said('zh'), await said('en')];
  assert.deepEqual([zh.length, new Set(zh).size, zh.some((x) => x.includes('有新消息')), new Set(en).size, en.some((x) => x.includes('has news'))], [30, 30, false, 30, false]);
});

test('in English, and as the list of a narrow window', async () => {
  const ui = await open(null, { lang: 'en' });
  assert.deepEqual([ui.areas.title, below(ui)[0], ui.text('.mc-seg-list button')], ['Inbox', '小岛助手 has a question for you: 返回列表时，要不要连筛选条件一起恢复？', ['Unread 4', 'All 9', 'Snoozed', 'Archived']]);
  await more(ui, 'LAB-229');
  assert.deepEqual([ui.menu()[0], ui.menu().at(-1), /^Snooze until tomorrow 09:00$/.test(ui.menu().find((x) => x.includes('tomorrow')))], ['Mark as read', 'Snooze until another time…', true]);
});
mock.reset();
