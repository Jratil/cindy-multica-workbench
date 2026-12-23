// The pages of agents, squads and automations on the real service and the real worker (fixtures/program.js): what each press makes of
// its command line. Every name, ID and text is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { said, id, ACTOR, OTHER, WORKSPACE } from '../worker/fixtures/area-cli.js';
import { AGENTS, SQUADS, AUTOPILOTS } from '../worker/fixtures/area-help.js';
import { onProgram } from './fixtures/program.js';
import { mount } from './fixtures/window.js';

const [HELPER, KEEPER, STUDIO, CLOUD, ISSUE, SKILL, DRAW, TOOL, SQUAD, DAILY, TIMER, RUN, PROJECT] = [10, 11, 20, 21, 30, 40, 41, 50, 60, 70, 71, 80, 90].map(id);
const at = new Date(Date.now() - 86400e3).toISOString(), soon = new Date(Date.now() + 3600e3).toISOString();
const agent = (n, name, more = {}) => ({ id: n, workspace_id: WORKSPACE, runtime_id: STUDIO, runtime_bound: true, name, description: '', instructions: '先看任务。', custom_args: [], has_custom_env: true, custom_env_key_count: 2,
  permission_mode: 'private', invocation_targets: [], status: 'idle', max_concurrent_tasks: 3, model: 'claude-opus', thinking_level: 'high', service_tier: '', owner_id: ACTOR, skills: [{ id: SKILL, name: '前端规范', enabled: true }],
  created_at: at, updated_at: at, archived_at: null, queue_policy: 'fifo', ...more });
const task = (n, status, more = {}) => ({ id: id(n), agent_id: HELPER, issue_id: ISSUE, status, kind: 'direct', created_at: at, started_at: at, completed_at: status === 'running' ? null : at, error: '', result: null, ...more });
const squad = { id: SQUAD, workspace_id: WORKSPACE, name: '体验小队', description: '', instructions: '先拆任务。', handoff_mode: 'direct', leader_id: HELPER, creator_id: ACTOR, created_at: at, updated_at: at, archived_at: null, member_count: 2 };
const timer = { id: TIMER, autopilot_id: DAILY, kind: 'schedule', enabled: true, cron_expression: '0 9 * * 1-5', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, next_run_at: soon, webhook_token: null, label: null, last_fired_at: at };
const autopilot = { id: DAILY, workspace_id: WORKSPACE, title: '每日站会摘要', description: '汇总昨天的任务。', project_id: PROJECT, assignee_type: 'agent', assignee_id: HELPER, status: 'active', pause_reason: null, execution_mode: 'create_issue',
  issue_title_template: null, created_by_type: 'member', created_by_id: ACTOR, last_run_at: at, created_at: at, updated_at: at, subscribers: [{ user_type: 'member', user_id: OTHER }], can_write: true };

const played = ({ commands = {}, answers = {} } = {}) => onProgram({ short: { [HELPER]: '<agent>' }, commands: { ...AGENTS, ...SQUADS, ...AUTOPILOTS, ...commands }, answers: {
    'agent list': [agent(HELPER, '小岛助手', { status: 'working' }), agent(KEEPER, '文档管家')], 'agent get': agent(HELPER, '小岛助手', { status: 'working' }), 'runtime list': [{ id: STUDIO, workspace_id: WORKSPACE, daemon_id: 'studio', name: 'Claude (studio)', custom_name: '工作室 Mac', provider: 'claude', status: 'online' },
      { id: CLOUD, workspace_id: WORKSPACE, daemon_id: 'cloud', name: 'Codex (cloud)', custom_name: '云端 1 号', provider: 'codex', status: 'online' }],
    'agent tasks': [task(81, 'running'), task(82, 'completed'), task(83, 'failed', { error: '用例超时' })], 'agent mcp list': [{ id: TOOL, name: '设计稿', transport: 'http', enabled: true }],
    'issue list': { issues: [{ id: ISSUE, identifier: 'LAB-229', title: '订单列表分页加载闪烁' }], total: 1 }, 'squad list': [squad], 'squad get': squad, 'project list': [{ id: PROJECT, title: '应用体验' }],
    'squad member list': [{ id: id(61), squad_id: SQUAD, member_type: 'agent', member_id: HELPER, role: 'leader' }, { id: id(62), squad_id: SQUAD, member_type: 'member', member_id: OTHER, role: '验收' }],
    'squad briefs': { handoff_mode: 'direct', briefs: [{ member_type: 'agent', member_id: HELPER, is_leader: true, brief: '你在小队里负责**拆任务**。' }] },
    'autopilot list': { autopilots: [{ ...autopilot, trigger_kinds: ['schedule'], next_run_at: soon, last_run_status: 'completed' }], total: 1 }, 'autopilot get': { autopilot, triggers: [timer], collaborators: [] },
    'autopilot runs': { runs: [{ id: RUN, autopilot_id: DAILY, source: 'schedule', status: 'failed', issue_id: null, task_id: null, triggered_at: at, completed_at: at, failure_reason: 'runtime offline' }], total: 1 },
    'agent update': agent(HELPER, '小岛助手'), 'agent archive': {}, 'squad member add': {}, 'autopilot trigger': { id: id(85), autopilot_id: DAILY, source: 'manual', status: 'running', triggered_at: new Date().toISOString() }, 'autopilot trigger-update': timer, ...answers } });

test('an agent as the program has it: its list, its record, its runs and tools', async () => {
  const board = played(), ui = await mount({ board }), facts = ui.facts();
  assert.deepEqual([ui.rows(), ui.chips()], [['在忙 1', '小岛助手 正在做 LAB-229 1/3', '空闲 1', '文档管家 工作室 Mac · 昨天'], ['在忙 1/3', 'claude-opus', '工作室 Mac']]);
  assert.deepEqual([ui.lines('now').length, ui.lines('recent').length, ui.text('.ar-why')], [1, 2, ['用例超时']]);
  assert.deepEqual([facts.思考, facts.技能, facts.工具, facts.谁能叫它, facts['变量 ?'], ui.text('[data-at="instructions"] .mc-markdown')], ['高', '前端规范 改', '设计稿 改', '只有主人', '2 个', ['先看任务。']]);
  assert.deepEqual(board.took().filter(([op]) => op.startsWith('area')).map(([op, { read }]) => op + (read ? ' ' + read : '')), ['areaRead list', 'areaRead open', 'areaInfo', 'areaRead tasks', 'areaRead tools']);
  assert.equal(board.ran().filter((x) => x.startsWith('agent tasks')).length, 1, 'what the row says is the part of the record');
});

test('a press on a page is one command of the program, with what was typed', async () => {
  const board = played(), ui = await mount({ board });
  board.ran();
  await ui.chip(0);
  await ui.type('ar-f-model', 'claude-haiku');
  await ui.key('Enter');
  assert.deepEqual([board.ran().filter((x) => x.includes('update')), ui.message()], [['agent update <agent> --model=claude-haiku'], '已保存。']);
  await ui.chip(1);
  assert.deepEqual([ui.menu(), ui.all('.mc-pop .mc-menu-group').length], [['Claude ✓', 'Codex'], 2], 'what runs on each machine, below the name of the machine');
  await ui.pick('Codex');
  assert.deepEqual(board.ran().filter((x) => x.includes('update')), ['agent update <agent> --runtime-id=' + CLOUD]);
  await ui.press('更多', '.ar-hl');
  await ui.pick('归档');
  await ui.press('归档', '.mc-confirm');
  assert.deepEqual(board.ran().filter((x) => x.includes('archive ')), ['agent archive <agent>']);
});

test('what a newer program has besides shows without a change here: an option, a command, a field', async () => {
  const board = played({ commands: { ...AGENTS, 'agent update': [...AGENTS['agent update'], 'mood string   How it feels'], 'agent hush': ['<id>', 'Keep it quiet for a while', ...AGENTS['agent archive'].slice(2)] } }), ui = await mount({ board });
  await ui.press('更多', '.ar-hl');
  assert.ok(ui.menu().includes('agent hush'));
  ui.panel.closePop();
  await ui.press('其他信息 1');
  assert.deepEqual(ui.text('.ar-others dt, .ar-others dd'), ['queue_policy', 'fifo']);
  const { acts } = ui.areas.book.info.data;
  assert.ok(acts.update.extra.some((x) => x.flag === '--mood'));
});

test('a squad with its members and what they are told, and somebody more in it', async () => {
  const board = played(), ui = await mount({ board, page: 'squads' });
  assert.deepEqual([ui.rows(), ui.lines('members'), ui.lines('briefs'), ui.facts()['交接 ?']], [['体 体验小队 2 个成员 · 队长 小岛助手'], ['小岛助手 队长', '夏 夏天 验收'], ['小岛助手 查看'], '成员直接交接']);
  board.ran();
  await ui.press('添加', '[data-at="members"]');
  await ui.tap('[data-mc="ar-pick"]');
  await ui.pick('文档管家');
  await ui.type('ar-f-role', '写说明');
  await ui.press('添加', '.mc-create');
  assert.deepEqual([board.ran().filter((x) => x.includes('member add')), ui.message()], [[`squad member add ${SQUAD} --member-id=${KEEPER} --type=agent --role=写说明`], '已添加。']);
});

test('a member that was taken out is gone on the page also when the list after it could not be read', async () => {
  const board = played(), ui = await mount({ board, page: 'squads' }), both = board.f.answers['squad member list'];
  let left = both, asked = 0;
  board.f.answers['squad member remove'] = () => { left = both.slice(0, 1); return {}; };
  // The first look after the change ends without an answer.
  board.f.answers['squad member list'] = () => { if (left !== both && !asked++) throw Object.assign(new Error(), { code: 'TIMEOUT' }); return left; };
  assert.equal(ui.lines('members').length, 2);
  await ui.press('夏天：更多', '[data-at="members"]');
  await ui.pick('移出小队');
  assert.deepEqual([ui.lines('members'), ui.message(), asked], [['小岛助手 队长'], '已移出。', 2]);
});

test('an automation with its times and runs; it is run now, and its trigger switched', async () => {
  const board = played(), ui = await mount({ board, page: 'automations' });
  assert.deepEqual([ui.rows(), ui.chips(), ui.facts().项目], [['启用 1', '每日站会摘要 工作日 09:00 · 下次' + (new Date(soon).getDate() === new Date().getDate() ? '今天' : '明天')], ['启用', '工作日 09:00', '小岛助手'], '应用体验'], 'the list does not tell the times, but the record does');
  assert.deepEqual(ui.lines('runs').map((x) => x.replace(/ 昨天.*/, '')), ['没跑成：runtime offline']);
  board.ran();
  await ui.press('现在跑一次');
  assert.deepEqual([board.ran().filter((x) => x.startsWith('autopilot trigger')), ui.message()], [['autopilot trigger ' + DAILY], '已开始。']);
  await ui.tap('.ar-card [role="switch"]');
  assert.deepEqual(board.ran().filter((x) => x.startsWith('autopilot trigger')), [`autopilot trigger-update ${DAILY} ${TIMER} --enabled=false`]);
});

test('a refusal comes in the words of the board, and an end nobody knows keeps the change from being made twice', async () => {
  const board = played(), ui = await mount({ board }), archive = async () => { await ui.press('更多', '.ar-hl'); await ui.pick('归档'); await ui.press('归档', '.mc-confirm'); };
  board.f.answers['agent archive'] = said(1, 'Request conflict: agent is leading a squad');
  await archive();
  assert.ok(ui.message().includes('agent is leading a squad'), ui.message());
  board.f.answers['agent archive'] = () => { throw Object.assign(new Error(), { code: 'TIMEOUT' }); };
  await archive();
  assert.deepEqual([ui.all('.ar-head .mc-note').length, ui.all('.ar-hl .mc-new').length], [1, 1], 'giving it work changes nothing of it');
  board.ran();
  await ui.press('刷新', '.ar-head');
  assert.deepEqual([ui.all('.ar-head .mc-note').length, board.ran().filter((x) => x.includes('archive')).length], [0, 1]);
});
