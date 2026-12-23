// The area of automations: what its pages get from the answers of both programs, the command line behind each change, and a
// run that the board did not start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { AUTOPILOTS } from './fixtures/area-help.js';

const [DAILY, WEEKLY, DRAFT, HELPER, SQUAD, PROJECT, TIMER, HOOK, ISSUE, FRESH, RUN, TASK] = [10, 11, 12, 20, 21, 22, 30, 31, 40, 41, 50, 60].map(id);
const at = '2026-03-02T01:00:00Z', iso = '2026-03-02T01:00:00.000Z', later = '2026-03-03T01:00:00Z', laterIso = '2026-03-03T01:00:00.000Z';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const helper = { kind: 'agent', id: HELPER, name: '小岛助手' };
const autopilot = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, title: '每日站会摘要', description: '汇总昨天有更新的任务。\n每条一行。', project_id: null, assignee_type: 'agent', assignee_id: HELPER, status: 'active',
  pause_reason: null, execution_mode: 'create_issue', issue_title_template: null, created_by_type: 'member', created_by_id: ACTOR, last_run_at: at, created_at: at, updated_at: at, subscribers: [], can_write: true, ...more });
const listed = (n, more = {}) => autopilot(n, { trigger_kinds: ['schedule'], next_run_at: later, last_run_status: 'completed', ...more });
const trigger = (n, more = {}) => ({ id: n, autopilot_id: DAILY, kind: 'schedule', enabled: true, cron_expression: '0 9 * * 1-5', timezone: 'Asia/Shanghai', next_run_at: later, webhook_token: null, webhook_path: null,
  webhook_url: null, provider: null, has_signing_secret: false, signing_secret_hint: null, label: null, last_fired_at: at, created_at: at, updated_at: at, ...more });
const webhook = trigger(HOOK, { kind: 'webhook', enabled: false, cron_expression: null, timezone: null, next_run_at: null, provider: 'generic', label: '发布后', has_webhook_token: true, webhook_token_hint: '7f2c', last_fired_at: null });
const opened = (more = {}, triggers = [trigger(TIMER), webhook]) => ({ autopilot: { ...autopilot(DAILY, more), can_manage_access: true }, triggers, collaborators: [{ user_type: 'member', user_id: OTHER }] });
const run = (n, more = {}) => ({ id: n, autopilot_id: DAILY, trigger_id: TIMER, source: 'schedule', status: 'completed', issue_id: null, task_id: TASK, triggered_at: at, completed_at: '2026-03-02T01:02:14Z',
  failure_reason: null, trigger_payload: null, result: { output: '好了' }, created_at: at, ...more });
const board = (answers = {}, more = {}) => stand({ commands: AUTOPILOTS, ...more, answers: {
  'autopilot list': { autopilots: [listed(DAILY)], total: 1 }, 'autopilot get': opened(), 'autopilot runs': { runs: [run(RUN)], total: 1 }, 'agent list': [{ id: HELPER, name: '小岛助手' }],
  'squad list': [{ id: SQUAD, name: '体验小队' }], 'project list': [{ id: PROJECT, title: '应用体验' }], 'issue list': { issues: [{ id: ISSUE, identifier: 'LAB-240', title: '站会 3月2日' }], total: 1 }, ...answers } });
const sent = f => f.took().online.map(args => args.at(-2) === '--output' ? args.slice(0, -2) : args);
const ran = f => sent(f).map(args => args.slice(0, 2).join(' '));

test('the list says who works, when next and how it went, with the times where a program tells them', async () => {
  const f = board({ 'autopilot list': { autopilots: [listed(DAILY, { schedules: [{ cron_expression: '0 9 * * 1-5', timezone: 'Asia/Shanghai' }] }), listed(WEEKLY, { title: '依赖安全巡检', assignee_type: 'squad', assignee_id: SQUAD,
    execution_mode: 'run_only', last_run_status: 'failed', can_write: false }), listed(DRAFT, { title: '周报草稿', status: 'paused', trigger_kinds: undefined, last_run_at: null, last_run_status: undefined, can_write: undefined })], total: 3 } });
  const { rows, total, cut } = await f.read('automations', 'list');
  assert.deepEqual(rows[0], { id: DAILY, title: '每日站会摘要', note: '汇总昨天有更新的任务。 每条一行。', state: 'on', who: helper, project: null, schedules: [{ cron: '0 9 * * 1-5', zone: 'Asia/Shanghai' }],
    triggers: ['schedule'], next: laterIso, last: { at: iso, state: 'done' }, mode: 'issue', editable: true });
  assert.deepEqual([total, cut, rows[1].who, rows[1].schedules, rows[1].triggers, rows[1].next, rows[1].last.state, rows[1].mode, rows[1].editable],
    [3, undefined, { kind: 'squad', id: SQUAD, name: '体验小队' }, [], ['schedule'], laterIso, 'failed', 'run', false]);
  // A paused one starts nothing, even where the program notes a time.
  assert.deepEqual([rows[2].state, rows[2].triggers, rows[2].next, rows[2].last, rows[2].editable], ['paused', [], '', { at: '', state: '' }, true]);
  assert.deepEqual(sent(f), [['autopilot', 'list'], ['agent', 'list', '--include-archived'], ['squad', 'list']]);
});

test('three commands at most: the names of projects come with the next look', async () => {
  const f = board({ 'autopilot list': { autopilots: [listed(DAILY, { project_id: PROJECT }), listed(WEEKLY, { assignee_type: 'squad', assignee_id: SQUAD })], total: 2 } });
  const first = await f.read('automations', 'list');
  assert.deepEqual([first.rows[0].project, ran(f)], [{ id: PROJECT, name: '' }, ['autopilot list', 'agent list', 'squad list']]);
  assert.deepEqual([(await f.read('automations', 'list')).rows[0].project, ran(f)], [{ id: PROJECT, name: '应用体验' }, ['autopilot list', 'project list']]);
  f.answers['autopilot list'] = [listed(DAILY, { status: 'archived', execution_mode: 'chat_turn', last_run_status: 'waiting', assignee_id: GONE })];
  const [odd] = (await f.read('automations', 'list')).rows;
  assert.deepEqual([odd.state, odd.mode, odd.last.state, odd.who.name, odd.next, ran(f).length], ['archived', 'chat_turn', 'waiting', '', '', 1]);
});

test('an open one adds the task, who is told and every trigger, and takes its times from those that are on', async () => {
  const f = board({ 'autopilot get': opened({ project_id: PROJECT, issue_title_template: '站会 {{date}}', subscribers: [{ user_type: 'member', user_id: OTHER, created_at: at }] },
    [trigger(TIMER, { next_run_at: '2026-03-04T01:00:00Z' }), trigger(id(32), { cron_expression: '0 18 * * 5', label: '周五' }), trigger(id(33), { enabled: false, next_run_at: at }), webhook]) });
  const { record } = await f.read('automations', 'open', { id: DAILY });
  assert.deepEqual([record.task, record.issueTitle, record.paused, record.subscribers, record.creator, record.created, record.project, record.hidden, record.more],
    ['汇总昨天有更新的任务。\n每条一行。', '站会 {{date}}', '', [{ kind: 'member', id: OTHER, name: '夏天' }], { kind: 'member', id: ACTOR, name: '阿杏' }, iso, { id: PROJECT, name: '应用体验' }, undefined, undefined]);
  assert.deepEqual([record.schedules, record.triggers, record.next, record.last], [[{ cron: '0 9 * * 1-5', zone: 'Asia/Shanghai' }, { cron: '0 18 * * 5', zone: 'Asia/Shanghai' }], ['schedule'], laterIso, { at: iso, state: '' }]);
  assert.deepEqual(record.triggerList[1], { id: id(32), kind: 'schedule', label: '周五', on: true, cron: '0 18 * * 5', zone: 'Asia/Shanghai', next: laterIso, last: iso, hook: '' });
  assert.deepEqual(record.triggerList.map(t => [t.on, t.next]), [[true, '2026-03-04T01:00:00.000Z'], [true, laterIso], [false, ''], [false, '']]);
  assert.deepEqual(record.triggerList[3], { id: HOOK, kind: 'webhook', label: '发布后', on: false, cron: '', zone: '', next: '', last: '', hook: '7f2c' });
  assert.deepEqual(sent(f), [['autopilot', 'get', DAILY], ['agent', 'list', '--include-archived'], ['project', 'list']]);
});

test('a zone in front of the times goes where it is the one noted next to them, and stays where it is another', async () => {
  const own = (cron, timezone = 'Asia/Shanghai') => ({ cron_expression: cron, timezone });
  const f = board({ 'autopilot list': { autopilots: [listed(DAILY, { schedules: [own('TZ=Asia/Shanghai 35 10 * * *'), own('CRON_TZ=Asia/Shanghai  0 9 * * 1-5'), own('TZ=Europe/Paris 35 10 * * *'), own('TZ=Asia/Shanghai 35 10 * * *', null)] })], total: 1 },
    'autopilot get': opened({}, [trigger(TIMER, own('TZ=Asia/Shanghai 35 10 * * *'))]) });
  assert.deepEqual((await f.read('automations', 'list')).rows[0].schedules, [{ cron: '35 10 * * *', zone: 'Asia/Shanghai' }, { cron: '0 9 * * 1-5', zone: 'Asia/Shanghai' },
    { cron: 'TZ=Europe/Paris 35 10 * * *', zone: 'Asia/Shanghai' }, { cron: 'TZ=Asia/Shanghai 35 10 * * *', zone: '' }]);
  const { record } = await f.read('automations', 'open', { id: DAILY });
  assert.deepEqual([record.schedules[0].cron, record.triggerList[0].cron, record.triggerList[0].zone], ['35 10 * * *', '35 10 * * *', 'Asia/Shanghai']);
});

test('a paused one says why and has no next time, a text with a credential is marked, new fields close the record', async () => {
  const f = board({ 'autopilot get': opened({ status: 'paused', pause_reason: 'agent_runtime_required', description: '用 token: sample-1 登录后汇总', run_budget: 5, target_chat_session_id: GONE }) });
  const { record } = await f.read('automations', 'open', { id: DAILY });
  assert.deepEqual([record.state, record.paused, record.next, record.triggerList[0].next, record.triggerList[0].on], ['paused', 'agent_runtime_required', '', '', true]);
  assert.deepEqual([record.task, record.hidden, record.more], ['用 … 登录后汇总', ['task'], [{ name: 'run_budget', value: 5 }]]);
  for (const answer of [[], { triggers: [] }, { autopilot: 'x' }]) { f.answers['autopilot get'] = answer; assert.deepEqual(await f.read('automations', 'open', { id: DAILY }), fail('SCHEMA_UNKNOWN'), JSON.stringify(answer)); }
  f.answers['autopilot get'] = opened({ id: WEEKLY });
  assert.deepEqual(await f.read('automations', 'open', { id: DAILY }), fail('GONE'));
});

test('the runs name what started them, the issue they made, why one did not start and the run of the agent', async () => {
  const f = board({ 'autopilot runs': { runs: [run(RUN, { status: 'issue_created', issue_id: ISSUE, task_id: null, completed_at: null, result: null }), run(id(51), { status: 'running', source: 'manual', trigger_id: null, completed_at: null }),
    run(id(52)), run(id(53), { status: 'skipped', task_id: null, failure_reason: 'assignee runtime is offline', reason_code: 'runtime_offline' }), run(id(54), { status: 'failed', source: 'webhook', failure_reason: '超时了\n第 2 次' })], total: 42 } });
  const { rows, total, cut } = await f.read('automations', 'runs', { id: DAILY });
  assert.deepEqual(rows[0], { id: RUN, state: 'issue', by: 'schedule', at: iso, ended: '', reason: '', code: '', issue: { id: ISSUE, key: 'LAB-240', title: '站会 3月2日' }, task: '' });
  assert.deepEqual(rows.map(x => [x.state, x.by, x.reason, x.code, x.task]), [['issue', 'schedule', '', '', ''], ['running', 'manual', '', '', TASK], ['done', 'schedule', '', '', TASK],
    ['skipped', 'schedule', 'assignee runtime is offline', 'runtime_offline', ''], ['failed', 'webhook', '超时了 第 2 次', '', TASK]]);
  assert.deepEqual([rows[2].ended, rows[2].issue, total, cut], ['2026-03-02T01:02:14.000Z', null, 42, true], 'the program says how many there are');
  assert.deepEqual(sent(f), [['autopilot', 'runs', DAILY, '--limit=50'], ['issue', 'list', '--limit=100', '--sort=created_at', '--direction=desc', '--include-closed', '--fields=id,identifier,title']]);
  f.answers['autopilot runs'] = { runs: [run(RUN)], total: 1 };
  const g = board({ 'autopilot runs': f.answers['autopilot runs'] });
  assert.deepEqual([(await g.read('automations', 'runs', { id: DAILY })).cut, ran(g)], [undefined, ['autopilot runs']]);
});

test('what the official program offers for automations, and an older one', async () => {
  const f = board(), { reads, acts, more } = await f.info('automations');
  assert.deepEqual([reads, Object.keys(acts)], [['list', 'open', 'runs'], ['create', 'update', 'delete', 'run', 'triggerAdd', 'triggerUpdate', 'triggerDelete', 'triggerUrl']]);
  const names = act => acts[act].fields.map(x => x.name + (x.required ? '*' : ''));
  assert.deepEqual([names('create'), names('update')], [['title*', 'task', 'who*', 'mode*', 'project', 'issueTitle', 'subscribers'], ['title', 'task', 'who', 'mode', 'project', 'issueTitle', 'subscribers', 'state']]);
  assert.deepEqual([names('triggerAdd'), names('triggerUpdate')], [['kind', 'cron', 'zone', 'label'], ['on', 'cron', 'zone', 'label']]);
  const field = name => acts.update.fields.find(x => x.name === name);
  assert.deepEqual([field('who').of, field('mode').values, field('state').values, field('subscribers')], [['agent', 'squad'], ['issue', 'run'], ['on', 'paused'], { name: 'subscribers', kind: 'people', of: ['member'], clear: true }]);
  // Nothing is offered under two names, and nothing that reads a file.
  assert.deepEqual(Object.entries(acts).map(([name, x]) => [name, x.extra.map(o => o.flag)]).filter(([, extra]) => extra.length), [['triggerUpdate', ['--clear-event-filters']]]);
  assert.deepEqual([Object.keys(acts).filter(name => acts[name].danger), Object.keys(acts).filter(name => acts[name].wakes)], [['delete', 'triggerDelete', 'triggerUrl'], ['run']]);
  assert.deepEqual(more, [{ path: 'autopilot deliveries', summary: 'List webhook deliveries of an autopilot', kind: 'read' }]);
  const { ['autopilot deliveries']: _, ['autopilot trigger-list']: __, ...commands } = AUTOPILOTS;
  const older = await board({}, { commands: { ...commands, 'autopilot create': commands['autopilot create'].filter(x => !x.startsWith('squad')), 'autopilot runs': ['<id>', 'List runs of an autopilot'] } }).info('automations');
  assert.deepEqual([older.reads, older.more, older.acts.create.fields.find(x => x.name === 'who').of], [['list', 'open'], [], ['agent']]);
});

test('each change of an automation is one command, and the record is read again after it', async () => {
  const f = board({ 'autopilot create': autopilot(DRAFT, { title: '新的' }), 'autopilot update': autopilot(DAILY), 'autopilot delete': said(0, '', 'Autopilot deleted.') });
  await f.read('automations', 'list');
  f.took();
  const act = async (name, p) => { const out = await f.act('automations', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); return { ...out, sent: sent(f) }; };
  // A new one has no triggers yet, so its answer is the whole record.
  const made = await act('create', { values: { title: '新的', who: { kind: 'squad', id: SQUAD }, mode: 'run', task: '每条一行。\n带编号。', subscribers: [{ kind: 'member', id: OTHER }, { kind: 'member', id: ACTOR }] } });
  assert.deepEqual([made.id, made.read, made.record.triggerList, made.sent], [DRAFT, 'open', [], [['autopilot', 'create', '--title=新的', '--description=每条一行。\n带编号。', '--squad-id=' + SQUAD, '--mode=run_only', '--subscriber=' + OTHER, '--subscriber=' + ACTOR]]]);
  const changed = await act('update', { id: DAILY, values: { state: 'paused', who: { kind: 'agent', id: HELPER }, project: PROJECT, mode: 'issue', issueTitle: '站会 {{date}}' } });
  assert.deepEqual([changed.id, changed.read, changed.record.triggerList.length, changed.sent],
    [DAILY, 'open', 2, [['autopilot', 'update', DAILY, '--agent=' + HELPER, '--mode=create_issue', '--project=' + PROJECT, '--issue-title-template=站会 {{date}}', '--status=paused'], ['autopilot', 'get', DAILY]]]);
  assert.deepEqual((await act('update', { id: DAILY, values: { task: '', project: null, issueTitle: '', subscribers: [] } })).sent[0], ['autopilot', 'update', DAILY, '--description=', '--project=', '--issue-title-template=', '--clear-subscribers']);
  assert.deepEqual(await act('delete', { id: DAILY }), { ok: true, id: DAILY, sent: [['autopilot', 'delete', DAILY]] });
  for (const [name, p] of [['create', { values: { title: '新的', mode: 'run' } }], ['create', { values: { title: '新的', who: { kind: 'member', id: OTHER }, mode: 'run' } }], ['create', { values: { title: '新的', who: { kind: 'agent', id: HELPER }, mode: 'chat' } }],
    ['update', { id: DAILY, values: { state: 'archived' } }], ['update', { id: DAILY, values: { title: '' } }], ['update', { id: DAILY, values: { subscribers: [{ kind: 'agent', id: HELPER }] } }], ['update', { id: DAILY, values: { '--squad': 'x' } }]]) {
    assert.deepEqual(await f.act('automations', name, p), fail('INVALID_PARAMS'), name + JSON.stringify(p.values));
  }
  assert.equal(f.took().online.length, 0);
});

test('a trigger is changed by its ID, and the live address of a webhook never comes back with it', async () => {
  const live = { ...webhook, webhook_token: 'sample-live-token', webhook_path: '/api/webhooks/sample-live-token', webhook_url: 'https://board.example.test/api/webhooks/sample-live-token', webhook_token_hint: undefined };
  const f = board({ 'autopilot trigger-add': live, 'autopilot trigger-update': trigger(TIMER), 'autopilot trigger-delete': said(0, '', 'Trigger deleted.'), 'autopilot trigger-rotate-url': live });
  await f.read('automations', 'list');
  f.took();
  const act = async (name, p) => { const out = await f.act('automations', name, { id: DAILY, ...p }); assert.deepEqual([out.ok, out.read, out.record?.id], [true, 'open', DAILY], name + JSON.stringify(out)); assert.equal(JSON.stringify(out).includes('sample-live'), false, name); return sent(f); };
  assert.deepEqual(await act('triggerAdd', { values: { kind: 'webhook', label: '发布后' } }), [['autopilot', 'trigger-add', DAILY, '--kind=webhook', '--label=发布后'], ['autopilot', 'get', DAILY]]);
  assert.deepEqual((await act('triggerAdd', { values: { cron: '0 9 * * *', zone: 'Asia/Shanghai' } }))[0], ['autopilot', 'trigger-add', DAILY, '--cron=0 9 * * *', '--timezone=Asia/Shanghai']);
  assert.deepEqual((await act('triggerUpdate', { sub: TIMER, values: { on: false } }))[0], ['autopilot', 'trigger-update', DAILY, TIMER, '--enabled=false']);
  assert.deepEqual((await act('triggerUpdate', { sub: TIMER, values: { on: true, label: '' } }))[0], ['autopilot', 'trigger-update', DAILY, TIMER, '--enabled', '--label=']);
  assert.deepEqual((await act('triggerDelete', { sub: TIMER }))[0], ['autopilot', 'trigger-delete', DAILY, TIMER]);
  assert.deepEqual((await act('triggerUrl', { sub: HOOK }))[0], ['autopilot', 'trigger-rotate-url', DAILY, HOOK, '--yes']);
  // Not even when a program prints one where its end belongs.
  f.answers['autopilot get'] = opened({}, [{ ...live, webhook_token_hint: 'sample-live-token' }]);
  const { record } = await f.read('automations', 'open', { id: DAILY });
  assert.deepEqual([record.triggerList[0].hook, JSON.stringify(record).includes('sample-live')], ['', false]);
  f.answers['autopilot trigger-add'] = said(1, '--cron is required for --kind schedule');
  assert.deepEqual(await f.act('automations', 'triggerAdd', { id: DAILY, values: { label: 'x' } }), fail('REFUSED', '--cron is required for --kind schedule'));
  for (const values of [{}, { kind: 'api' }, { on: true }]) assert.deepEqual(await f.act('automations', 'triggerAdd', { id: DAILY, values }), fail('INVALID_PARAMS'), JSON.stringify(values));
  assert.deepEqual(await f.act('automations', 'triggerUpdate', { id: DAILY, values: { on: true } }), fail('INVALID_PARAMS'), 'which one');
});

test('a run started by hand brings the runs back, its new issue by name although the issues were read just before', async () => {
  const f = board({ 'autopilot runs': { runs: [run(RUN, { status: 'issue_created', issue_id: ISSUE })], total: 1 }, 'autopilot trigger': run(id(55), { status: 'issue_created', source: 'manual', issue_id: FRESH }) });
  assert.equal((await f.read('automations', 'runs', { id: DAILY })).rows[0].issue.key, 'LAB-240');
  f.took();
  f.answers['autopilot runs'].runs.unshift(run(id(55), { status: 'issue_created', source: 'manual', issue_id: FRESH }));
  f.answers['issue list'].issues.unshift({ id: FRESH, identifier: 'LAB-241', title: '站会 3月3日' });
  const out = await f.act('automations', 'run', { id: DAILY });
  assert.deepEqual([out.ok, out.id, out.read, out.rows.map(x => x.issue.key), ran(f)], [true, DAILY, 'runs', ['LAB-241', 'LAB-240'], ['autopilot trigger', 'autopilot runs', 'issue list']]);
});

test('a run that the board did not start is told apart from one with an unclear end', async () => {
  const f = board(), start = async answer => { f.answers['autopilot trigger'] = answer; const out = await f.act('automations', 'run', { id: DAILY }); assert.equal(ran(f).filter(x => x === 'autopilot trigger').length, 1, 'sent once'); return out; };
  const json = more => JSON.stringify(run(RUN, more)), skipped = { status: 'skipped', failure_reason: 'assignee runtime is offline' };
  // An error on top of the answer, or none: the board says the same.
  assert.deepEqual(await start(said(1, 'autopilot did not run (status: skipped): assignee runtime is offline', json(skipped))), fail('REFUSED', 'assignee runtime is offline'));
  assert.deepEqual(await start(said(0, '', json({ ...skipped, reason_code: 'runtime_offline' }))), fail('REFUSED', 'assignee runtime is offline [runtime_offline]'));
  assert.deepEqual(await start(run(RUN, { status: 'failed' })), fail('REFUSED', 'failed'));
  assert.deepEqual(await start(said(1, 'autopilot did not run (status: waiting)', json({ status: 'waiting' }))), fail('REFUSED', 'waiting'), 'a state nobody knows here, which the program counts as not started');
  assert.equal((await start(run(RUN, { status: 'queued' }))).ok, true, 'one that the program is content with');
  assert.deepEqual(await start(said(5, 'Invalid request: autopilot is not active')), fail('REFUSED', 'autopilot is not active'));
  // Rights, in the program's own words and in the usual ones.
  assert.deepEqual(await start(said(3, 'the person this run acts for cannot trigger this autopilot: triggering requires its creator, a workspace admin, or a granted collaborator')), fail('NOT_ALLOWED'));
  assert.deepEqual(await start(said(3, 'You do not have permission to access this resource.')), fail('NOT_ALLOWED'));
  // Everything else may have started one.
  for (const answer of [said(1, 'The service is unavailable.'), said(2, 'Request timed out'), said(1, 'odd', json({ status: 'running' })), said(-1, '', json({ status: 'issue_created' })), said(1, '', '{"error":"odd"}'), said(1, '', '"skipped"'),
    said(3, 'Your session has expired or you are not signed in.'), Object.assign(new Error(), { code: 'TIMEOUT' })]) assert.deepEqual(await start(answer), fail('EDIT_UNCERTAIN'), answer.stderr ?? answer.code);
});
