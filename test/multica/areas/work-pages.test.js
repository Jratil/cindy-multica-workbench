// The page of the projects, and the wakeups and metadata of an issue, on the real service and the real worker (fixtures/program.js): what
// each press makes of its command line. Every name, ID and text is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { said, id, ACTOR, OTHER, WORKSPACE } from '../worker/fixtures/area-cli.js';
import { LABELS, METADATA, PROJECTS, WAKEUPS } from '../worker/fixtures/area-help.js';
import { onProgram } from './fixtures/program.js';
import { mount, settle, text } from './fixtures/window.js';

const [HELPER, PROJECT, REPO, RULE, ISSUE, LABEL] = [10, 20, 30, 40, 50, 60].map(id), at = new Date(Date.now() - 86400e3).toISOString();
const project = { id: PROJECT, workspace_id: WORKSPACE, title: '应用体验', description: '更顺。', icon: '📱', status: 'in_progress', priority: 'high', lead_type: 'member', lead_id: ACTOR, start_date: null, due_date: '2020-03-01', issue_count: 3, done_count: 1, resource_count: 1,
  visibility: 'workspace', creator_type: 'member', creator_id: ACTOR, created_at: at, updated_at: at };
const issue = (n, key, status) => ({ id: n, workspace_id: WORKSPACE, number: Number(key.split('-')[1]), identifier: key, title: '修正滚动位置', status, priority: 'none', assignee_type: 'agent', assignee_id: HELPER, project_id: PROJECT, updated_at: at });
const rule = (more = {}) => ({ id: RULE, workspace_id: WORKSPACE, issue_id: ISSUE, agent_id: HELPER, agent_name: '小岛助手', instruction: '再看一眼。', kind: 'every', mode: 'continuous', interval_seconds: 7200, event_types: null, condition: null,
  next_fire_at: new Date(Date.now() + 3600e3).toISOString(), enabled: true, fire_count: 3, max_fires: null, expires_at: null, ...more });

const SHORT = { [HELPER]: '<agent>', [PROJECT]: '<project>', [ISSUE]: '<issue>', [RULE]: '<rule>', [REPO]: '<repo>' };
const DETAIL = { ok: true, issue: { id: ISSUE, key: 'LAB-240', title: '修正滚动位置', status: 'in_progress', priority: 'none', assignee: '小岛助手', body: '', facts: { assigneeKind: 'agent' } }, comments: [], editable: [], available: [] };
const played = (answers = {}) => onProgram({ short: SHORT, made: { detail: DETAIL }, can: ['get', 'directory', 'create'], commands: { ...LABELS, ...WAKEUPS, ...METADATA, ...PROJECTS }, answers: {
    'project list': [project], 'project get': project, 'project update': project, 'project status': { ...project, status: 'completed' }, 'project delete': said(0, 'Deleted.'), 'project resource add': {}, 'project resource remove': said(0, 'Removed.'),
    'project resource list': [{ id: REPO, project_id: PROJECT, workspace_id: WORKSPACE, resource_type: 'github_repo', resource_ref: { url: 'https://git.example.test/lab/app.git', ref: 'main' } }],
    'issue list': { issues: [issue(ISSUE, 'LAB-240', 'in_progress'), issue(id(51), 'LAB-241', 'done'), issue(id(52), 'LAB-242', 'cancelled'), issue(id(53), 'LAB-243', 'todo')], total: 4, has_more: false },
    'issue wakeup list': [rule()], 'issue wakeup create': rule(), 'issue wakeup disable': rule({ enabled: false }), 'issue wakeup trigger': {}, 'issue wakeup delete': {}, 'issue metadata list': { pr_number: 7, ready: true }, 'issue metadata set': { pr_number: 7, ready: false }, 'issue metadata delete': {},
    'agent list': [{ id: HELPER, name: '小岛助手' }], 'label list': [{ id: LABEL, workspace_id: WORKSPACE, name: '等设计', color: '#22c55e' }], 'runtime list': [], ...answers } });
// On the page of the projects, with the rail of the window, which asks what the program has. `ui.ran()` tells the changes
// among the commands since the last look.
const open = async (answers) => {
  const board = played(answers), ui = await mount({ board, page: 'projects' });
  ui.panel.places();
  await settle();
  board.ran();
  return Object.assign(ui, { ran: () => board.ran().filter((line) => !/^[a-z ]+ (list|get)\b/.test(line)), f: board.f });
};
const daysTo = (iso) => Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
const card = (ui, part) => [...ui.find(`.ar-of-${part}`).querySelectorAll('.ar-card, .ar-line')].map(text);

test('a project as the program has it, and a command for each press on its page', async () => {
  const ui = await open();
  assert.deepEqual([ui.rows(), ui.chips(), ui.find('.ar-main .ar-stack').getAttribute('aria-label')], [['进行中 1', '📱 应用体验 1/3'], ['进行中', '阿 阿杏', '2020年3月1日 截止'], '已完成 1 · 进行中 1 · 其他 1'], 'the cancelled one does not count');
  assert.deepEqual([ui.facts()['优先级 ?'], ui.facts().资源, ui.facts().可见], ['高', 'lab/app main 添加', '工作区所有人']);
  await ui.chip(0);
  await ui.pick('已完成');
  assert.deepEqual([ui.ran(), ui.chips()[0]], [['project status <project> completed'], '已完成']);
  await ui.chip(2);
  await ui.type('ar-f-due', '2027-03-01');
  await ui.press('保存', '.mc-pop');
  assert.deepEqual(ui.ran(), ['project update <project> --due-date=2027-03-01']);
  await ui.press('添加', '[data-at="resources"]');
  await ui.type('ar-f-url', 'git@git.example.test:lab/web.git');
  await ui.type('ar-f-ref', 'next');
  await ui.press('添加', '.mc-create');
  assert.deepEqual(ui.ran(), ['project resource add <project> --type=github_repo --url=git@git.example.test:lab/web.git --ref=next']);
  await ui.press('lab/app：更多', '[data-at="resources"]');
  await ui.pick('移除');
  assert.deepEqual(ui.ran(), ['project resource remove <project> <repo>']);
  await ui.press('更多', '.ar-hl');
  await ui.pick('删除项目');
  assert.deepEqual(ui.ran(), [], 'it asks first');
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.ran(), ui.rows()], [['project delete <project>'], ['还没有项目 新建']]);
});

test('from a project to one of its issues, what wakes somebody there and what is kept with it, a command for each press', async () => {
  const ui = await open();
  await ui.tap('[data-at="issues"] .ar-text');
  await settle(60);
  assert.deepEqual([ui.panel.page, card(ui, 'wakeups').map((x) => x.replace(/下次 .*\d\d:\d\d/, '下次 …')), card(ui, 'metadata')], ['issues', ['每 2 小时 叫醒 小岛助手 · 下次 … 再看一眼。'], ['pr_number 7', 'ready']]);
  const menu = async (part, words) => { ui.click(ui.find(`.ar-of-${part} .ar-dots`)); await settle(); await ui.pick(words); };
  await menu('wakeups', '现在叫一次');
  assert.deepEqual(ui.ran(), ['issue wakeup trigger <issue> <rule>']);
  await menu('wakeups', '关掉');
  await ui.press('关掉', '.mc-confirm');
  assert.deepEqual(ui.ran(), ['issue wakeup disable <issue> <rule>']);
  const made = async (kind, fill = () => {}) => {
    await ui.press('新建', '.ar-of-wakeups');
    await ui.pick(kind);
    await fill();
    await ui.type('ar-f-instruction', '看一眼。');
    await ui.press('新建', '.mc-create');
    assert.deepEqual([ui.all('.mc-create').length, ui.message().split(' | ').at(-1)], [0, '已新建。'], kind);
    const lines = ui.ran(), always = 'issue wakeup create <issue> --agent-id=<agent> --instruction=看一眼。 ';
    assert.deepEqual([lines.length, lines[0].slice(0, always.length)], [1, always], 'the agent of the issue is filled in');
    // The day it ends as +7, whatever day and time it is now.
    return lines[0].slice(always.length).match(/"[^"]*"|\S+/g).map((x) => (x.startsWith('--expires-at=') ? '+' + daysTo(x.slice(13)) : x)).sort().join(' ');
  };
  assert.match(await made('到某个时间'), /^--at=\d{4}-\d\d-\d\dT\d\d:\d\d:\S+ --kind=at$/);
  assert.equal(await made('每隔一段时间'), '+7 --every=2h --kind=every');
  assert.equal(await made('按日程'), `"--cron=0 9 * * 1-5" +7 --kind=cron --timezone=${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
  assert.equal(await made('有人回复时', async () => { await ui.tap('[data-mc="ar-pick"][data-key="by"]'); await ui.pick('夏 夏天'); }), `+7 --event=comment.created --filter-actor-id=${OTHER} --filter-actor-type=member --kind=event --mode=once`);
  assert.equal(await made('运行结束时'), '+7 --event=task.cancelled --event=task.completed --event=task.failed --kind=event --mode=once');
  assert.equal(await made('子任务都做完时'), '+7 --kind=event --until-children-done');
  assert.equal(await made('PR 有结果时'), '+7 --kind=event --until-pr=checks');
  assert.equal(await made('状态变化时'), '+7 --kind=event --until-status=in_review');
  assert.equal(await made('加上标签时', async () => { await ui.tap('[data-mc="ar-pick"][data-key="label"]'); await ui.pick('等设计'); }), '+7 --kind=event --until-label=' + LABEL);
  await ui.tap('.ar-of-metadata [role="switch"]');
  assert.deepEqual(ui.ran(), ['issue metadata set <issue> --key=ready --value=false --type=bool']);
  await ui.press('添加', '.ar-of-metadata');
  await ui.type('ar-f-key', 'round');
  await ui.type('ar-f-value', '2');
  await ui.press('添加', '.mc-pop');
  assert.deepEqual(ui.ran(), ['issue metadata set <issue> --key=round --value=2 --type=string']);
  await menu('metadata', '移除');
  await ui.press('移除', '.mc-confirm');
  assert.deepEqual(ui.ran(), ['issue metadata delete <issue> --key=pr_number']);
});
