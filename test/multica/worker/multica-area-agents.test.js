// The area of agents: what its pages get from the answers of both programs, and the command line behind each change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { AGENTS } from './fixtures/area-help.js';

const [HELPER, KEEPER, OLD, STUDIO, CLOUD, ISSUE, OLDER, SKILL, DRAW, TOOL] = [10, 11, 12, 20, 21, 30, 31, 40, 41, 50].map(id);
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const at = '2026-03-01T08:00:00.123456Z', iso = '2026-03-01T08:00:00.123Z';
const agent = (n, more = {}) => ({
  id: n, workspace_id: WORKSPACE, runtime_id: STUDIO, runtime_bound: true, name: '小岛助手', description: '改前端的小问题', instructions: '动手前先看任务。\n不清楚就在评论里问。',
  conversation_starters: [{ label: '看看今天', prompt: '今天有什么？' }], avatar_url: null, runtime_mode: 'local', runtime_config: {}, custom_args: ['--verbose', '--api-key=sample'], mcp_config: null,
  has_custom_env: true, custom_env_key_count: 2, mcp_config_redacted: true, visibility: 'private', permission_mode: 'private', invocation_targets: [], status: 'idle', max_concurrent_tasks: 3,
  model: 'claude-opus', thinking_level: 'high', service_tier: '', tool_details_visibility: 'everyone', owner_id: ACTOR, skills: [], disabled_runtime_skills: [], created_at: at, updated_at: at,
  archived_at: null, archived_by: null, ...more });
const MACHINES = [{ id: STUDIO, workspace_id: WORKSPACE, daemon_id: 'studio', name: 'Claude (studio.local)', custom_name: '工作室 Mac', provider: 'claude', status: 'online' },
  { id: CLOUD, workspace_id: WORKSPACE, daemon_id: 'cloud', name: 'Codex (云端 1 号)', custom_name: null, provider: 'codex', status: 'offline' }];
const board = (answers = {}, more = {}) => stand({ commands: AGENTS, ...more, answers: { 'agent list': [agent(HELPER)], 'agent get': agent(HELPER), 'runtime list': MACHINES, 'agent mcp list': [],
  'issue list': { issues: [{ id: ISSUE, identifier: 'LAB-229', title: '订单列表分页加载闪烁' }], total: 1 }, 'agent tasks': [], ...answers } });
const open = async (x, more) => { const f = board({ 'agent get': agent(HELPER, x) }, more), out = await f.read('agents', 'open', { id: HELPER }); assert.equal(out.ok, true, JSON.stringify(out)); return { f, ...out.record }; };
const sent = f => { const { online } = f.took(); return online.map(args => args.slice(0, -2)); };

test('the list has a row for each agent, archived ones last, with its machine by the name people gave it', async () => {
  const f = board({ 'agent list': [agent(OLD, { name: '旧助手', archived_at: at }), agent(HELPER), agent(KEEPER, { name: '文档/翻译', runtime_id: CLOUD, owner_id: GONE, status: 'working', model: '', thinking_level: '' })] });
  const { rows, total } = await f.read('agents', 'list');
  assert.deepEqual(rows[0], { id: HELPER, name: '小岛助手', note: '改前端的小问题', state: 'idle', model: 'claude-opus', effort: 'high', machine: { id: STUDIO, name: '工作室 Mac', online: true },
    limit: 3, owner: { kind: 'member', id: ACTOR, name: '阿杏' }, updated: iso });
  assert.deepEqual([total, rows.map(x => [x.name, x.state, x.machine.name])], [3, [['小岛助手', 'idle', '工作室 Mac'], ['文档/翻译', 'busy', '云端 1 号'], ['旧助手', 'archived', '工作室 Mac']]]);
  assert.deepEqual(rows[1].owner, { kind: 'member', id: GONE, name: '' }, 'somebody who left');
  assert.deepEqual(sent(f), [['agent', 'list', '--include-archived'], ['runtime', 'list']]);
  // Neither what an agent is told nor its settings travel with a list.
  assert.equal(/动手前|api-key|sample/.test(JSON.stringify(rows)), false);
});

test('an agent at rest is offline while all of its machines are away, and ready with one there', async () => {
  const state = async (x, answers) => { const f = board({ 'agent list': [agent(HELPER, x)], ...answers }), { rows } = await f.read('agents', 'list'); return [rows[0].state, rows[0].machine?.online]; };
  const none = { 'runtime list': [] };
  assert.deepEqual(await state({ runtime_id: CLOUD }), ['offline', false]);
  assert.deepEqual(await state({ status: 'offline' }), ['idle', true], 'stored before its first run');
  assert.deepEqual(await state({ runtime_id: CLOUD, runtime_ids: [CLOUD, STUDIO], runtimes: [{ runtime_id: CLOUD }, { runtime_id: STUDIO }] }), ['idle', false], 'the second one is there');
  assert.deepEqual(await state({ status: 'working', runtime_id: CLOUD }), ['busy', false]);
  assert.deepEqual(await state({ status: 'error' }), ['error', true]);
  assert.deepEqual(await state({ status: 'blocked' }), ['blocked', true], 'a word of the board nobody knows here');
  assert.deepEqual(await state({ runtime_id: '', runtime_bound: false }), ['offline', undefined]);
  // A machine nobody shared with this person: the agent says whether it is there, or nobody does.
  assert.deepEqual(await state({ runtime_availability: 'online' }, none), ['idle', true]);
  assert.deepEqual(await state({ runtime_availability: 'unstable' }, none), ['offline', false]);
  assert.deepEqual(await state({}, none), ['idle', null]);
});

test('an open agent adds what it is told, may use and who may ask it, and only counts its environment variables', async () => {
  const { f, ...record } = await open({ skills: [{ id: SKILL, name: '前端规范', description: '约定', enabled: true }, { id: DRAW, name: '截图对比', enabled: false }],
    permission_mode: 'public_to', invocation_targets: [{ target_type: 'member', target_id: OTHER }, { target_type: 'member', target_id: ACTOR }], service_tier: 'priority' });
  assert.deepEqual([record.instructions, record.tier, record.env, record.created], ['动手前先看任务。\n不清楚就在评论里问。', 'priority', 2, iso]);
  assert.deepEqual(record.skills, [{ id: SKILL, name: '前端规范', on: true }, { id: DRAW, name: '截图对比', on: false }]);
  assert.deepEqual(record.access, { mode: 'members', people: [{ kind: 'member', id: OTHER, name: '夏天' }, { kind: 'member', id: ACTOR, name: '阿杏' }] });
  assert.deepEqual(record.runtimes, [{ id: STUDIO, name: '工作室 Mac', provider: 'claude', online: true, model: 'claude-opus', effort: 'high', limit: 3 }]);
  assert.deepEqual(record.more, [{ name: 'tool_details_visibility', value: 'everyone' }]);
  assert.equal(/verbose|api-key|sample|今天/.test(JSON.stringify(record)), false);
  assert.deepEqual(sent(f), [['agent', 'get', HELPER], ['runtime', 'list']]);
  const access = async x => (await open(x)).access;
  assert.deepEqual(await access({ permission_mode: 'public_to', invocation_targets: [{ target_type: 'workspace', target_id: null }] }), { mode: 'workspace', people: [] });
  assert.deepEqual(await access({}), { mode: 'private', people: [] });
  assert.deepEqual(await access({ permission_mode: undefined, visibility: 'workspace' }), { mode: 'workspace', people: [] }, 'a board from before there was a choice');
  assert.deepEqual(await access({ permission_mode: 'by_team' }), { mode: 'by_team', people: [] });
  assert.deepEqual([(await open({ custom_env_key_count: undefined })).env, (await open({ custom_env_key_count: 0, has_custom_env: false })).env], [null, 0]);
});

test('an agent that runs in several places shows how it runs in each, and the fields of its board close the record', async () => {
  const { f, runtimes, more } = await open({ runtime_id: CLOUD, runtime_ids: [STUDIO, CLOUD], night_shift: true, queue_order: 'fifo', load_limit: 80, lunch_break: null,
    seating: { row: 3 }, tags: ['web', 'ui'], tool_details_visibility: undefined,
    runtimes: [{ runtime_id: STUDIO, model: 'claude-opus', thinking_level: 'max', service_tier: '', max_concurrent_tasks: 2 }, { runtime_id: CLOUD, model: 'gpt-codex', thinking_level: '', max_concurrent_tasks: 5 }] });
  assert.deepEqual(runtimes, [{ id: CLOUD, name: '云端 1 号', provider: 'codex', online: false, model: 'gpt-codex', effort: 'high', limit: 5 },
    { id: STUDIO, name: '工作室 Mac', provider: 'claude', online: true, model: 'claude-opus', effort: 'max', limit: 2 }]);
  assert.deepEqual(more, [{ name: 'night_shift', value: true }, { name: 'queue_order', value: 'fifo' }, { name: 'load_limit', value: 80 }, { name: 'tags', value: 'web, ui' }]);
  assert.equal(sent(f).length, 2);
});

test('the runs of an agent name their issue when a list knows it and never start a command for one', async () => {
  const run = (n, more = {}) => ({ id: id(n), agent_id: HELPER, runtime_id: STUDIO, workspace_id: WORKSPACE, issue_id: ISSUE, kind: 'comment', status: 'completed', priority: 0, created_at: at,
    dispatched_at: at, started_at: at, completed_at: '2026-03-01T08:20:00Z', attempt: 1, error: null, trigger_summary: '分页按钮\n点了没反应', result: { output: '改好了，截图在评论里。', pr_url: 'https://git.example.test/lab/web/pull/7', work_dir: '/Users/sample/lab' }, ...more });
  const f = board({ 'agent tasks': [run(60, { status: 'running', completed_at: null, result: null }), run(61, { status: 'dispatched', started_at: null, issue_id: OLDER }), run(62), run(63, { status: 'failed', error: '超时了', failure_reason: 'timeout', issue_id: '' }),
    run(64, { status: 'cancelled', issue_id: OLDER, issue_identifier: 'LAB-12', issue_title: '补列表空状态', result: { output: 'x'.repeat(5000), pr_url: 'ftp://x' } }), run(65, { status: 'paused', kind: 'chat', issue_id: null, error: null, failure_reason: 'runtime_offline' })] });
  const { rows, cut } = await f.read('agents', 'tasks', { id: HELPER });
  assert.deepEqual(rows[2], { id: id(62), state: 'done', kind: 'comment', issue: { id: ISSUE, key: 'LAB-229', title: '订单列表分页加载闪烁' }, about: '分页按钮 点了没反应', created: iso, started: iso,
    ended: '2026-03-01T08:20:00.000Z', error: '', said: '改好了，截图在评论里。', pr: 'https://git.example.test/lab/web/pull/7' });
  assert.deepEqual(rows.map(x => [x.state, x.issue && x.issue.key]), [['running', 'LAB-229'], ['queued', ''], ['done', 'LAB-229'], ['failed', null], ['cancelled', 'LAB-12'], ['paused', null]]);
  assert.deepEqual([rows[1].issue, rows[1].started, rows[3].error, rows[5].error], [{ id: OLDER, key: '', title: '' }, '', '超时了', 'runtime_offline']);
  assert.deepEqual([rows[4].said.length, rows[4].pr, cut, JSON.stringify(rows).includes('/Users')], [1000, '', undefined, false]);
  assert.deepEqual(sent(f), [['agent', 'tasks', HELPER, '--limit=100'], ['issue', 'list', '--limit=100', '--sort=created_at', '--direction=desc', '--include-closed', '--fields=id,identifier,title']]);
  // A newer program names the issue itself: then no list is read. A full page says that there is more.
  f.answers['agent tasks'] = Array.from({ length: 100 }, (_, i) => run(100 + i, { issue_identifier: 'LAB-' + i, issue_title: '任务' }));
  const g = board({ 'agent tasks': f.answers['agent tasks'] }), full = await g.read('agents', 'tasks', { id: HELPER });
  assert.deepEqual([full.rows.length, full.cut, sent(g).length], [100, true, 1]);
});

test('the tools of an agent, and one switched off', async () => {
  const f = board({ 'agent mcp list': [{ id: TOOL, name: '设计稿', transport: 'http', enabled: true }, { id: SKILL, name: '浏览器', transport: 'stdio', enabled: false }] });
  assert.deepEqual((await f.read('agents', 'tools', { id: HELPER })).rows, [{ id: TOOL, name: '设计稿', transport: 'http', on: true }, { id: SKILL, name: '浏览器', transport: 'stdio', on: false }]);
  assert.equal(sent(f).length, 1);
});

test('what the official program offers for agents: every act of the page, two options on top, nothing that handles secrets or files', async () => {
  const f = board(), { reads, acts, more } = await f.info('agents');
  assert.deepEqual(reads, ['list', 'open', 'tasks', 'tools']);
  assert.deepEqual(Object.keys(acts), ['create', 'update', 'copy', 'archive', 'restore', 'skillsAdd', 'skillsSet', 'skillsRemove', 'toolAdd', 'toolRemove', 'toolOn', 'toolOff']);
  assert.deepEqual(acts.update.fields.map(x => x.name), ['name', 'note', 'machine', 'model', 'effort', 'tier', 'instructions', 'limit', 'access', 'people']);
  assert.deepEqual(acts.create.fields.filter(x => x.required).map(x => x.name), ['name', 'machine']);
  assert.deepEqual(['create', 'update', 'copy'].map(name => acts[name].extra.map(x => x.flag)), [['--custom-args', '--conversation-starters'], ['--custom-args', '--conversation-starters'],
    ['--custom-args', '--conversation-starters', '--no-skills']]);
  assert.deepEqual([acts.archive.danger, acts.skillsSet.fields, more], [true, [{ name: 'skills', kind: 'ids', clear: true }], []]);
  assert.deepEqual(f.took().help.filter(page => page.startsWith('agent env')), []);
  // A program without the newest command lacks that act alone, one with a new command has it in the menu.
  const { ['agent skills remove']: _, ...older } = AGENTS;
  const g = board({}, { commands: { ...older, 'agent pause': ['<id>', 'Pause an agent'] } }), less = await g.info('agents');
  assert.deepEqual([less.acts.skillsRemove, less.more], [undefined, [{ path: 'agent pause', summary: 'Pause an agent', kind: 'change' }]]);
});

test('each change of an agent is one command, and the answer or one more brings the record back', async () => {
  const f = board({ 'agent update': agent(HELPER, { name: '新名字' }), 'agent create': agent(KEEPER, { name: '评审员' }), 'agent copy': agent(OLD, { name: '小岛助手 (copy)' }), 'agent archive': agent(HELPER, { archived_at: at }),
    'agent restore': agent(HELPER), 'agent skills add': [], 'agent skills set': [], 'agent skills remove': [],
    ...Object.fromEntries(['add', 'remove', 'enable', 'disable'].map(verb => ['agent mcp ' + verb, [{ id: TOOL, name: '设计稿', transport: 'http', enabled: verb !== 'disable' }]])) });
  const act = async (name, p) => { const out = await f.act('agents', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); return { ...out, sent: sent(f) }; };
  await f.read('agents', 'list');
  f.took();
  const updated = await act('update', { id: HELPER, values: { name: '新名字', machine: CLOUD, model: '', effort: 'high', limit: 4, instructions: '一\n二' } });
  assert.deepEqual([updated.id, updated.record.name, updated.sent], [HELPER, '新名字', [['agent', 'update', HELPER, '--name=新名字', '--runtime-id=' + CLOUD, '--model=', '--thinking-level=high', '--instructions=一\n二', '--max-concurrent-tasks=4']]]);
  const made = await act('create', { values: { name: '评审员', machine: STUDIO, note: '看代码' } });
  assert.deepEqual([made.id, made.record.id, made.sent], [KEEPER, KEEPER, [['agent', 'create', '--name=评审员', '--description=看代码', '--runtime-id=' + STUDIO]]]);
  const copied = await act('copy', { id: HELPER, values: {} });
  assert.deepEqual([copied.id, copied.record.name, copied.sent], [OLD, '小岛助手 (copy)', [['agent', 'copy', HELPER]]]);
  f.answers['agent get'] = agent(HELPER, { archived_at: at, permission_mode: 'public_to', invocation_targets: [{ target_type: 'workspace', target_id: null }] });
  const archived = await act('archive', { id: HELPER });
  assert.deepEqual([archived.record.state, archived.record.access.mode, archived.sent], ['archived', 'workspace', [['agent', 'archive', HELPER], ['agent', 'get', HELPER]]]);
  assert.deepEqual((await act('restore', { id: HELPER })).sent.map(x => x[1]), ['restore', 'get']);
  assert.deepEqual((await act('skillsAdd', { id: HELPER, values: { skills: [SKILL, DRAW] } })).sent[0], ['agent', 'skills', 'add', HELPER, '--skill-ids=' + SKILL, '--skill-ids=' + DRAW]);
  assert.deepEqual((await act('skillsSet', { id: HELPER, values: { skills: [] } })).sent[0], ['agent', 'skills', 'set', HELPER, '--skill-ids=']);
  assert.deepEqual((await act('skillsRemove', { id: HELPER, values: { skill: SKILL } })).sent[0], ['agent', 'skills', 'remove', HELPER, '--skill-ids=' + SKILL]);
  for (const [name, verb, on] of [['toolAdd', 'add', true], ['toolRemove', 'remove', true], ['toolOn', 'enable', true], ['toolOff', 'disable', false]]) {
    const { read, rows, sent } = await act(name, { id: HELPER, sub: TOOL });
    assert.deepEqual([read, rows[0].on, sent], ['tools', on, [['agent', 'mcp', verb, HELPER, TOOL]]], name);
  }
  // Nothing was read twice for names: the machines are known from the list.
  assert.equal(f.calls.length, 0);
  // Whoever counts the agents of a skill counts anew after a change of skills, not after one of tools.
  const squads = async () => { f.answers['squad list'] = [{ id: id(70), name: '体验小队', leader_id: HELPER }]; await f.read('squads', 'list'); return sent(f).length; };
  assert.deepEqual([await squads(), await squads()], [2, 1]);
  await act('toolOn', { id: HELPER, sub: TOOL });
  assert.equal(await squads(), 1);
  await act('skillsAdd', { id: HELPER, values: { skills: [SKILL] } });
  assert.equal(await squads(), 2);
});

test('who may ask an agent is one choice, its members come along', async () => {
  const f = board({ 'agent update': agent(HELPER) }), access = async values => { assert.equal((await f.act('agents', 'update', { id: HELPER, values })).ok, true); return sent(f)[0].slice(3); };
  assert.deepEqual(await access({ access: 'private' }), ['--permission-mode=private']);
  assert.deepEqual(await access({ access: 'workspace' }), ['--permission-mode=public_to', '--public-to-workspace']);
  assert.deepEqual(await access({ access: 'members', people: [{ kind: 'member', id: OTHER }, { kind: 'member', id: ACTOR }] }),
    ['--permission-mode=public_to', '--public-to-member=' + OTHER, '--public-to-member=' + ACTOR]);
  assert.deepEqual(await f.act('agents', 'update', { id: HELPER, values: { access: 'members', people: [{ kind: 'agent', id: HELPER }] } }), fail('INVALID_PARAMS'));
});

test('the board says no to a change in its own words, and so does the program', async () => {
  const f = board(), end = async (path, answer, act, p) => { f.answers[path] = answer; return f.act('agents', act, p); };
  assert.deepEqual(await end('agent archive', said(1, 'Request conflict: agent is already archived'), 'archive', { id: HELPER }), fail('REFUSED', 'agent is already archived'));
  assert.deepEqual(await end('agent update', said(1, '--max-concurrent-tasks must be between 1 and 50 (got 99)'), 'update', { id: HELPER, values: { limit: 99 } }),
    fail('REFUSED', '--max-concurrent-tasks must be between 1 and 50 (got 99)'));
  assert.deepEqual(await end('agent copy', said(1, 'copying to a different runtime (--runtime-id) requires --model, because the model may not exist there'), 'copy', { id: HELPER, values: { machine: CLOUD } }),
    fail('REFUSED', 'copying to a different runtime (--runtime-id) requires --model, because the model may not exist there'));
  assert.deepEqual(await end('agent update', said(3, 'You do not have permission to access this resource.'), 'update', { id: HELPER, values: { limit: 2 } }), fail('NOT_ALLOWED'));
});
