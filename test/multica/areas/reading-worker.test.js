// The inbox, the docs, the saved views and the quick actions on the real service and the real worker (fixtures/program.js): what each
// press makes of its command line. Every name, ID and text is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { id, ACTOR, OTHER, OUT, WORKSPACE } from '../worker/fixtures/area-cli.js';
import { INBOX, DOCS, VIEWS, QUICK_ACTIONS } from '../worker/fixtures/area-help.js';
import { onProgram } from './fixtures/program.js';
import { mount, settle, text } from './fixtures/window.js';

const [NEWS, PAUSED, DOC, NOTE, TEAM, RULES, TALK, VIEW, ACTION, ISSUE, HELPER] = [100, 101, 110, 111, 120, 121, 130, 140, 150, 30, 10].map(id);
const at = new Date(Date.now() - 36e5).toISOString(), title = '订单列表分页加载闪烁', by = { created_by_type: 'member', created_by_id: ACTOR, updated_by_type: 'agent', updated_by_id: HELPER, created_at: at, updated_at: at };
const news = { id: NEWS, type: 'mentioned', title, issue_id: ISSUE, issue_identifier: 'LAB-229', comment_id: id(50), actor_type: 'agent', actor_id: HELPER, actor: 'agent:小岛助手', summary: '看一下', read: false, created_at: at };
const folder = (n, name, more = {}) => ({ id: n, workspace_id: WORKSPACE, parent_id: null, title: name, visibility: 'workspace', ...by, ...more });
const doc = (more = {}) => ({ id: DOC, workspace_id: WORKSPACE, folder_id: TEAM, title: '发布约定', revision: 4, version_count: 2, visibility: 'workspace', ...by, ...more });
const version = (number, more = {}) => ({ doc_id: DOC, number, title: '发布约定', author_type: 'member', author_id: ACTOR, message: '', action: 'edit', action_ref: null, contributors: [], created_at: at, updated_at: at, ...more });
const stdout = (x) => ({ code: 0, stdout: JSON.stringify(x), stderr: '' });
const issue = { id: ISSUE, workspace_id: WORKSPACE, identifier: 'LAB-229', number: 229, title, description: '', status: 'todo', priority: 'high', assignee_type: 'member', assignee_id: ACTOR, creator_type: 'member', creator_id: OTHER, created_at: at, updated_at: at };

const SHORT = { [NEWS]: '<news>', [PAUSED]: '<paused>', [DOC]: '<doc>', [TEAM]: '<team>', [RULES]: '<rules>', [TALK]: '<talk>', [VIEW]: '<view>', [ACTION]: '<action>', [ISSUE]: '<issue>' };
function played(answers = {}, commands = {}) {
  const made = [];
  return onProgram({ short: SHORT, can: ['list', 'browse', 'get', 'comments', 'directory'], commands: { ...INBOX, ...DOCS, ...VIEWS, ...QUICK_ACTIONS, 'issue get': ['<id>', 'Get issue details', OUT], 'issue comment list': ['<issue-id>', 'List comments', OUT], ...commands }, answers: {
    'inbox list': ({ args }) => (args.includes('--snoozed') || args.includes('--archived') ? [] : [news, { ...news, id: PAUSED, type: 'autopilot_paused', title: '每天整理任务', issue_id: null, issue_identifier: undefined, comment_id: undefined, actor_type: null, actor_id: null, actor: undefined, summary: '连续失败 3 次。' }]),
    ...Object.fromEntries(['read', 'unread', 'archive', 'unarchive', 'snooze', 'unsnooze'].map((verb) => ['inbox ' + verb, { action: verb, count: 1 }])),
    'doc list': () => stdout({ folders: [folder(TEAM, '团队'), folder(RULES, '发布', { parent_id: TEAM }), ...made], docs: [doc()] }), 'doc get': { ...doc(), content: '先跑测试。' }, 'doc history': ({ args }) => (args.some((x) => x.startsWith('--version')) ? { ...version(1), content: '先问一声。' } : [version(2), version(1)]),
    'doc comment list': [{ id: TALK, author_type: 'member', author_id: OTHER, content: '好的', created_at: at }], 'doc comment add': {}, 'doc create': doc({ id: NOTE, title: '随手记', folder_id: RULES }), 'doc update': doc(), 'doc restore': doc(), 'doc move': doc(), 'doc search': { docs: [] },
    'doc folder create': () => { made.push(folder(id(122), '归档', { parent_id: RULES })); return stdout(made[0]); }, 'doc folder update': folder(TEAM, '小组'), 'doc folder move': folder(RULES, '发布'),
    'view list': [{ id: VIEW, workspace_id: WORKSPACE, owner_id: ACTOR, name: '没修的问题', scope_type: 'workspace', scope_id: null, scope_variant: 'all', visibility: 'private', query: {}, display: {}, created_at: at, updated_at: at }], 'view issues': { issues: [issue], has_more: false },
    'quick-action list': [{ id: ACTION, workspace_id: WORKSPACE, name: '评审', description: '', assignee_type: 'agent', assignee_id: HELPER, target_name: '小岛助手', prompt: '看一遍改动', visibility: 'public', status: 'active', use_count: 1, created_by_id: ACTOR, updated_at: at }],
    'quick-action run': ({ args }) => (args.includes('--dry-run') ? { content: '看一遍改动' } : { trigger_outcomes: [{ status: 'blocked', reason_code: 'runtime_offline' }] }),
    'agent list': [{ id: HELPER, name: '小岛助手' }], 'issue list': { issues: [issue], total: 1, has_more: false }, 'issue get': issue, 'issue comment list': [], ...answers } });
}
const more = async (ui, el) => { ui.click(el); await settle(); };

test('the inbox as the program has it, and each press one command for the whole issue', async () => {
  const board = played(), ui = await mount({ board, page: 'inbox' }), row = (n) => ui.all('.ar-main .ar-line')[n], act = async (n, key) => { ui.click(row(n).querySelector(`[data-key="${key}"]`)); await settle(); };
  assert.deepEqual([ui.all('.ar-main .ar-text').map(text), ui.text('.ar-main .ar-why')], [['LAB-229 ' + title, '每天整理任务'], ['小岛助手 提到了你：看一下', '自动化停下了：连续失败 3 次。']]);
  assert.deepEqual([board.ran().filter((x) => x.startsWith('inbox')), ui.areas.marks('inbox').badge], [['inbox list'], 2]);
  await act(1, 'archive');
  await act(0, 'menu');
  await ui.pick('标为已读');
  await act(0, 'menu');
  await ui.pick(ui.menu().find((x) => x.startsWith('推迟到明天')));
  const [archive, read, snooze, ...rest] = board.ran();
  assert.deepEqual([archive, read, /^inbox snooze <news> --until=?\s?\d{4}-\d\d-\d\dT\d\d:\d\d:00(\.000)?Z$/.test(snooze), rest], ['inbox archive <paused>', 'inbox read <news>', true, []]);
  await ui.press('撤销');
  assert.equal(board.ran()[0], 'inbox unsnooze <news>');
});

test('a press on a notification opens its issue, however long ago the window first named it', async () => {
  const board = played(), ui = await mount({ board, page: 'inbox' }), open = async () => { board.ran(); ui.click(ui.all('.ar-main .ar-text')[0]); await settle(); return [ui.panel.page, ui.panel.detail?.issue.key, ui.message(), board.ran().filter((x) => /^(issue get|inbox read)/.test(x)).map((x) => x.split(' ').slice(0, 2).join(' '))]; };
  assert.deepEqual(await open(), ['issues', 'LAB-229', '', ['issue get', 'inbox read']]);
  ui.panel.back();
  await settle();
  // A row is good for a quarter of an hour. In a window that is in use it is as good as new with each list that names it again.
  for (const minutes of [10, 10]) {
    board.later(minutes);
    await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  }
  assert.deepEqual((await open()).slice(0, 3), ['issues', 'LAB-229', '']);
});

test('a doc is changed from the revision that was read, moved with who sees it, and given back an old version', async () => {
  const board = played(), ui = await mount({ board, page: 'docs' });
  assert.deepEqual([ui.all('.ar-list .ar-row b').map(text), text(ui.find('[data-at="text"]')), ui.facts().版本], [['团队', '发布', '发布约定'], '先跑测试。', '2 查看']);
  board.ran();
  await ui.press('编辑', '.ar-head');
  await ui.type('ar-f-content', '先跑测试，再发布。');
  await ui.key('Enter', { meta: true });
  const [edit] = board.ran();
  assert.match(edit, /^doc update <doc> .*--base-revision=?\s?4/);
  await ui.chip(0);
  await ui.pick('最上层');
  await ui.chip(1);
  await ui.pick('只有我');
  assert.deepEqual(board.ran().filter((x) => x.startsWith('doc move')).map((x) => x.replaceAll('=', ' ')), ['doc move <doc> --folder root', 'doc move <doc> --folder root --visibility private']);
  await ui.press('查看', '.ar-side');
  ui.click(ui.all('[data-at="versions"] .ar-text')[1]);
  await settle();
  assert.match(text(ui.find('[data-at="old"]')), /先问一声。$/);
  board.ran();
  await ui.press('恢复到这一版');
  await ui.press('恢复', '.mc-confirm');
  assert.match(board.ran()[0].replaceAll('=', ' '), /^doc restore <doc> (?=.*--version 1)(?=.*--base-revision 4)/);
  await ui.press('回复', '[data-at="talk"]');
  await ui.type('ar-f-text', '收到');
  await ui.key('Enter', { meta: true });
  assert.match(board.ran()[0].replaceAll('=', ' '), /^doc comment add <doc> .*--parent <talk>/);
});

test('folders are made, renamed and moved, and a doc begins in one', async () => {
  const board = played(), ui = await mount({ board, page: 'docs' }), of = async (name) => more(ui, ui.all('.ar-list li').find((el) => text(el.querySelector('.ar-row b')) === name).querySelector('[data-key="menu"]')), ran = () => board.ran().filter((x) => !/ (list|get)( |$)/.test(x)).map((x) => x.replaceAll('=', ' '));
  ran();
  await of('发布');
  await ui.pick('新文件夹');
  await ui.type('ar-f-title', '归档');
  await ui.key('Enter');
  await of('团队');
  await ui.pick('改名');
  await ui.type('ar-f-title', '小组');
  await ui.key('Enter');
  await of('发布');
  await ui.pick('移动到…');
  await ui.pick('最上层');
  await of('发布');
  await ui.pick('新文档');
  await ui.type('ar-f-title', '随手记');
  await ui.press('新建', '.mc-create');
  assert.deepEqual(ran().map((x) => x.split(' ').sort().join(' ')), ['doc folder create --title 归档 --parent <rules> --visibility workspace', 'doc folder update <team> --title 小组', 'doc folder move <rules> --parent root', 'doc create --title 随手记 --folder <rules> --visibility workspace'].map((x) => x.split(' ').sort().join(' ')));
});

test('the issues of a saved view stand in the list, and a quick action is shown before it writes', async () => {
  const board = played(), ui = await mount({ board, page: '', onPlace() {} });
  assert.deepEqual(ui.all('.mc-seg-bar button').map(text), ['我的 1', '全部', '没修的问题', '已绑定 0']);
  await ui.tap('.mc-seg-bar [data-mc="view"]');
  assert.deepEqual([ui.all('.mc-item b').map(text), board.ran().filter((x) => x.startsWith('view')).map((x) => x.split(' ').slice(0, 3).join(' '))], [[title], ['view list', 'view issues <view>']]);
  await more(ui, ui.find('[data-mc="detail"]'));
  await ui.tap('[data-mc="detail-more"]');
  await ui.pick('评审 小岛助手');
  assert.equal(text(ui.find('.mc-quick .ar-below')), '看一遍改动');
  assert.deepEqual(board.ran().filter((x) => x.startsWith('quick')), ['quick-action list --include-archived', 'quick-action run <action> <issue> --dry-run']);
  await ui.press('发出', '.mc-pop');
  assert.deepEqual([board.ran().filter((x) => x.startsWith('quick')), ui.message()], [['quick-action run <action> <issue>'], '请核对 评论已发出，小岛助手 没有开始：机器不在线。']);
});

test('a program without these commands has none of it: no page, no scope and nothing in a menu', async () => {
  const f = played(), none = (list) => Object.fromEntries(Object.keys(list).filter((path) => /^(inbox|doc|view|quick-action)\b/.test(path)).map((path) => [path, undefined]));
  for (const path of Object.keys({ ...none(INBOX), ...none(DOCS), ...none(VIEWS), ...none(QUICK_ACTIONS) })) delete f.f.commands[path];
  const ui = await mount({ board: f, page: '', onPlace() {} });
  assert.deepEqual([ui.panel.places().map((x) => x.key).filter((x) => ['inbox', 'docs'].includes(x)), ui.all('.mc-seg-bar button').map(text)], [[], ['我的 1', '全部', '已绑定 0']]);
  await more(ui, ui.find('[data-mc="detail"]'));
  await ui.tap('[data-mc="detail-more"]');
  assert.deepEqual([ui.menu(), ui.text('.mc-quick-slot'), f.ran().filter((x) => /^(inbox|doc|view|quick-action)\b/.test(x))], [['复制链接', '复制分支名', '刷新'], [''], []]);
});
