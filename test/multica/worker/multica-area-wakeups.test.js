// The area of wakeups, the rules of one issue that have an agent come back to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { WAKEUPS } from './fixtures/area-help.js';

const [ISSUE, SECOND, HELPER, KEEPER, LABEL, RULE] = [10, 11, 20, 21, 22, 30].map(id);
const at = '2026-03-02T01:00:00Z', next = '2026-03-03T01:00:00Z', nextIso = '2026-03-03T01:00:00.000Z';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const helper = { kind: 'agent', id: HELPER, name: '小岛助手' };
const rule = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, issue_id: ISSUE, agent_id: HELPER, created_by: ACTOR, source_task_id: null, instruction: '看报价回齐没有。\n回齐了整理成表。', kind: 'every', mode: 'continuous', event_types: [],
  filter_actor_type: null, filter_actor_id: null, filter_actor_name: '', filter_agent_id: null, filter_agent_name: null, interval_seconds: 3600, cron_expression: null, timezone: 'UTC', next_fire_at: next, enabled: true, disabled_at: null, revision: 1,
  agent_name: '小岛助手', expires_at: null, on_timeout: null, condition: null, max_fires: null, fire_count: 0, paused_reason: null, created_at: at, updated_at: at, ...more });
const event = (more = {}) => ({ kind: 'event', mode: 'once', interval_seconds: null, next_fire_at: null, ...more });
const until = condition => event({ condition, event_types: ['issue.updated'], next_fire_at: next });
const board = (answers = {}, more = {}) => stand({ commands: WAKEUPS, ...more, answers: { 'issue wakeup list': [rule(RULE)], 'agent list': [{ id: HELPER, name: '小岛助手' }, { id: KEEPER, name: '评审员' }],
  'issue list': { issues: [{ id: SECOND, identifier: 'LAB-230', title: '支付回调' }], total: 1 }, ...answers } });
const sent = f => f.took().online.map(args => args.at(-2) === '--output' ? args.slice(0, -2) : args);

test('each wakeup says whom it wakes, what sets it off, when next and how often it did', async () => {
  const f = board({ 'issue wakeup list': [rule(RULE, { fire_count: 3, max_fires: 20, expires_at: '2026-03-30T01:00:00Z' }), rule(id(31), { kind: 'cron', interval_seconds: null, cron_expression: '0 9 * * 1-5', timezone: 'Asia/Shanghai' }),
    rule(id(32), { kind: 'at', mode: 'once', interval_seconds: null, enabled: false }), rule(id(33), { interval_seconds: 5400, enabled: false, paused_reason: 'rate' }), rule(id(34), { interval_seconds: 90 })] });
  const { rows, total } = await f.read('wakeups', 'list', { id: ISSUE });
  assert.deepEqual(rows[0], { id: RULE, kind: 'every', when: { every: '1h' }, next: nextIso, on: true, mode: 'continuous', fired: 3, most: 20, ends: '2026-03-30T01:00:00.000Z', paused: '', agent: helper, instruction: '看报价回齐没有。\n回齐了整理成表。' });
  assert.deepEqual(rows.map(x => [x.when, x.on, x.next, x.paused]), [[{ every: '1h' }, true, nextIso, ''], [{ cron: '0 9 * * 1-5', zone: 'Asia/Shanghai' }, true, nextIso, ''], [{ at: nextIso }, false, '', ''], [{ every: '90m' }, false, '', 'rate'],
    [{ every: '90s' }, true, nextIso, '']]);
  // Its agent is in the answer, so no list is read for a name.
  assert.deepEqual([total, rows[1].most, rows[1].ends, sent(f)], [5, null, '', [['issue', 'wakeup', 'list', ISSUE]]]);
});

test('an event says what and whose, a condition what the board waits for, and neither has a next time', async () => {
  const f = board({ 'issue wakeup list': [rule(RULE, event({ event_types: ['comment.created', 'comment.updated'], filter_actor_type: 'member', filter_actor_id: OTHER, filter_actor_name: '夏天' })),
    rule(id(31), event({ event_types: ['task.completed'], filter_agent_id: KEEPER, filter_agent_name: '评审员' })), rule(id(32), until({ type: 'issue_field', field: 'status', value: 'in_review' })), rule(id(33), until({ type: 'children_done' })),
    rule(id(34), until({ type: 'children_done', stage: 2 })), rule(id(35), until({ type: 'pull_request', event: 'checks_finished' })), rule(id(36), until({ type: 'pull_request', event: 'merged' })),
    rule(id(37), until({ type: 'other_issue', issue_id: SECOND, state: 'done', identifier: 'LAB-230' })), rule(id(38), until({ type: 'issue_field', field: 'assignee', assignee_type: 'agent', assignee_id: KEEPER })),
    rule(id(39), until({ type: 'issue_field', field: 'label', label_id: LABEL })), rule(id(40), until({ type: 'issue_field', field: 'property', property_id: GONE, value: 3 })), rule(id(41), until({ type: 'moon_phase' }))] });
  const { rows } = await f.read('wakeups', 'list', { id: ISSUE });
  assert.deepEqual(rows.map(x => x.when), [{ events: ['comment.created', 'comment.updated'], by: { kind: 'member', id: OTHER, name: '夏天' }, runner: null }, { events: ['task.completed'], by: null, runner: { kind: 'agent', id: KEEPER, name: '评审员' } },
    { state: 'in_review' }, { children: true }, { children: true, stage: 2 }, { pr: 'checks' }, { pr: 'merged' }, { issue: { id: SECOND, key: 'LAB-230', title: '' }, issueState: 'done' }, { assignee: { kind: 'agent', id: KEEPER, name: '评审员' } },
    { label: LABEL }, { other: 'property' }, { other: 'moon_phase' }]);
  assert.deepEqual([[...new Set(rows.map(x => x.next))], rows[0].mode], [[''], 'once']);
  // Only the one that waits for an agent named by its ID needs the names.
  assert.deepEqual(sent(f), [['issue', 'wakeup', 'list', ISSUE], ['agent', 'list', '--include-archived']]);
});

test('names an older board leaves out come from the lists, and a wakeup of another issue is none of these', async () => {
  const f = board({ 'issue wakeup list': [rule(RULE, { agent_name: undefined, fire_count: undefined }), rule(id(31), { issue_id: SECOND }), rule('odd'), rule(id(32), until({ type: 'other_issue', issue_id: SECOND, state: 'ended' }))] });
  const { rows, total } = await f.read('wakeups', 'list', { id: ISSUE });
  assert.deepEqual([rows.map(x => x.id), total, rows[0].agent, rows[0].fired, rows[1].when.issue], [[RULE, id(32)], 2, helper, 0, { id: SECOND, key: 'LAB-230', title: '支付回调' }]);
  assert.deepEqual(sent(f).map(args => args.slice(0, 2).join(' ')), ['issue wakeup', 'agent list', 'issue list']);
  f.answers['issue wakeup list'] = [rule(RULE, { workspace_id: GONE })];
  assert.deepEqual(await f.read('wakeups', 'list', { id: ISSUE }), fail('SCOPE_MISMATCH'));
});

test('what the official program offers: no way to change a rule or to turn it on, which would replace it', async () => {
  const f = board(), { reads, acts, more } = await f.info('wakeups');
  assert.deepEqual([reads, Object.keys(acts), Object.keys(acts).filter(name => acts[name].danger), Object.keys(acts).filter(name => acts[name].wakes)], [['list'], ['create', 'delete', 'off', 'run'], ['delete'], ['run']]);
  assert.deepEqual(acts.create.fields.filter(x => x.required).map(x => x.name), ['agent', 'instruction', 'kind']);
  assert.deepEqual(acts.create.fields.filter(x => !x.required).map(x => x.name), ['at', 'every', 'cron', 'zone', 'events', 'by', 'runner', 'state', 'label', 'children', 'stage', 'pr', 'issue', 'issueState', 'mode', 'most', 'ends']);
  assert.deepEqual(acts.create.extra.map(x => x.flag), ['--task-id', '--parent', '--after', '--expires-in', '--on-timeout', '--until-assignee', '--until-property']);
  assert.deepEqual(more, [{ path: 'issue wakeup runs', summary: 'List the latest runs of a wakeup', kind: 'read' }]);
  const { ['issue list']: list } = WAKEUPS, older = board({}, { commands: { 'issue list': list } });
  const none = await older.info('wakeups');
  assert.deepEqual([none.reads, none.acts, none.more, older.took().help], [[], {}, [], ['', 'issue']]);
  assert.deepEqual(await older.read('wakeups', 'list', { id: ISSUE }), fail('CLI_UNSUPPORTED'));
});

test('a new wakeup is one command under the names its row has, and the rules of the issue come back', async () => {
  const f = board({ 'issue wakeup create': rule(id(35)) }), agent = { kind: 'agent', id: HELPER }, base = ['issue', 'wakeup', 'create', ISSUE, '--agent-id=' + HELPER, '--instruction=看一眼。\n再说。'];
  const create = async values => { const out = await f.act('wakeups', 'create', { id: ISSUE, values: { agent, instruction: '看一眼。\n再说。', ...values } }); assert.deepEqual([out.ok, out.id, out.read, out.rows?.length], [true, ISSUE, 'list', 1], JSON.stringify(out));
    const [first, second] = sent(f); assert.deepEqual([first.slice(0, 6), second], [base, ['issue', 'wakeup', 'list', ISSUE]]); return first.slice(6); };
  assert.deepEqual(await create({ kind: 'at', at: '2026-03-03T09:00:00+08:00' }), ['--kind=at', '--at=2026-03-03T09:00:00+08:00']);
  assert.deepEqual(await create({ kind: 'every', every: '1h', ends: next, most: 10 }), ['--kind=every', '--every=1h', '--max-fires=10', '--expires-at=' + next]);
  assert.deepEqual(await create({ kind: 'cron', cron: '0 9 * * 1-5', zone: 'Asia/Shanghai' }), ['--kind=cron', '--cron=0 9 * * 1-5', '--timezone=Asia/Shanghai']);
  assert.deepEqual(await create({ kind: 'event', events: ['comment.created', 'comment.updated'], by: { kind: 'member', id: OTHER }, mode: 'continuous' }),
    ['--kind=event', '--event=comment.created', '--event=comment.updated', '--filter-actor-id=' + OTHER, '--filter-actor-type=member', '--mode=continuous']);
  assert.deepEqual(await create({ kind: 'event', children: true, stage: 2, '--expires-in': '72h', '--on-timeout': 'wake' }), ['--kind=event', '--until-children-done', '--stage=2', '--expires-in=72h', '--on-timeout=wake']);
  assert.deepEqual(await create({ kind: 'event', issue: SECOND, issueState: 'ended' }), ['--kind=event', '--until-issue=' + SECOND, '--until-issue-state=ended']);
  for (const values of [{ kind: 'daily' }, { kind: 'at', at: 'a\nb' }, { kind: 'event', by: { kind: 'squad', id: GONE } }, { kind: 'event', pr: 'closed' }, { kind: 'every', most: 0 }, { kind: 'event', issue: 'LAB-1' }, { kind: 'at', instruction: ' ' }, { kind: 'at', '--instruction-file': '/etc/hosts' }]) {
    assert.deepEqual(await f.act('wakeups', 'create', { id: ISSUE, values: { agent, instruction: '看', ...values } }), fail('INVALID_PARAMS'), JSON.stringify(values));
  }
  assert.deepEqual(await f.act('wakeups', 'create', { id: ISSUE, values: { instruction: '看', kind: 'at' } }), fail('INVALID_PARAMS'), 'nobody to wake: a person is no agent');
  assert.equal(f.took().online.length, 0);
});

test('one is deleted, turned off or set off by its own ID, and what is there now comes with it', async () => {
  const f = board({ 'issue wakeup delete': { id: RULE, deleted: true }, 'issue wakeup disable': rule(RULE, { enabled: false }), 'issue wakeup trigger': { id: RULE, triggered: true } });
  for (const [act, verb] of [['delete', 'delete'], ['off', 'disable'], ['run', 'trigger']]) {
    const out = await f.act('wakeups', act, { id: ISSUE, sub: RULE });
    assert.deepEqual([out.ok, out.id, out.read, out.total, sent(f)], [true, ISSUE, 'list', 1, [['issue', 'wakeup', verb, ISSUE, RULE], ['issue', 'wakeup', 'list', ISSUE]]], act);
  }
  assert.deepEqual(await f.act('wakeups', 'off', { id: ISSUE }), fail('INVALID_PARAMS'));
  // The change stands although the rules cannot be read afterwards.
  f.answers['issue wakeup list'] = said(2, 'Request timed out');
  assert.deepEqual(await f.act('wakeups', 'off', { id: ISSUE, sub: RULE }), { ok: true, id: ISSUE });
});

test('the board and the program turn a wakeup down in their own words, an unclear end stays unclear', async () => {
  const f = board(), create = async answer => { f.answers['issue wakeup create'] = answer; return f.act('wakeups', 'create', { id: ISSUE, values: { agent: { kind: 'agent', id: HELPER }, instruction: '看', kind: 'event' } }); };
  assert.deepEqual(await create(said(5, 'Invalid request: invalid wakeup: select at least one supported event')), fail('REFUSED', 'invalid wakeup: select at least one supported event'));
  assert.deepEqual(await create(said(1, 'use one --until-* condition per wakeup')), fail('REFUSED', 'use one --until-* condition per wakeup'));
  assert.deepEqual(await create(said(1, '--until-pr takes checks, merged or conflicts')), fail('REFUSED', '--until-pr takes checks, merged or conflicts'));
  assert.deepEqual(await create(said(1, '--every requires a positive whole-second duration')), fail('REFUSED', '--every requires a positive whole-second duration'));
  assert.deepEqual(await create(said(3, 'You do not have permission to access this resource.')), fail('NOT_ALLOWED'));
  assert.deepEqual(await create(said(1, 'The service is unavailable.')), fail('EDIT_UNCERTAIN'));
  assert.equal(sent(f).length, 6, 'each was sent once');
});
