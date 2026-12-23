// Automations, projects, and the wakeups and metadata of an issue through the real service and the real worker: what one of them makes
// passes the checks of the other, records lead to each other, and every read and change costs as many processes as it says here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { said, ACTOR, OTHER, WORKSPACE, id } from '../worker/fixtures/area-cli.js';
import { AUTOPILOTS, PROJECTS, WAKEUPS, METADATA } from '../worker/fixtures/area-help.js';
import { onService } from './fixtures/program.js';

const [AUTO, NEW, HELPER, SQUAD, PROJECT, TIMER, ISSUE, SECOND, RULE, REPO] = [10, 11, 20, 21, 22, 30, 40, 41, 50, 60].map(id);
const at = '2026-03-02T01:00:00Z';
const autopilot = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, title: '每日站会摘要', description: '汇总昨天的任务。\n每条一行。', project_id: PROJECT, assignee_type: 'agent', assignee_id: HELPER, status: 'active', execution_mode: 'create_issue',
  created_by_type: 'member', created_by_id: ACTOR, last_run_at: at, created_at: at, updated_at: at, subscribers: [{ user_type: 'member', user_id: OTHER }], can_write: true, ...more });
const timer = { id: TIMER, autopilot_id: AUTO, kind: 'schedule', enabled: true, cron_expression: '0 9 * * 1-5', timezone: 'Asia/Shanghai', next_run_at: at, webhook_token: null, last_fired_at: null };
const project = { id: PROJECT, workspace_id: WORKSPACE, title: '应用体验', description: '更顺。', icon: '📱', status: 'in_progress', priority: 'high', lead_type: 'agent', lead_id: HELPER, issue_count: 2, done_count: 1, resource_count: 1, created_at: at, updated_at: at };
const issue = (n, key, more = {}) => ({ id: n, workspace_id: WORKSPACE, number: Number(key.split('-')[1]), identifier: key, title: '修正滚动位置', status: 'todo', priority: 'none', assignee_type: 'squad', assignee_id: SQUAD, project_id: PROJECT, updated_at: at, ...more });
const rule = { id: RULE, workspace_id: WORKSPACE, issue_id: ISSUE, agent_id: HELPER, agent_name: '小岛助手', instruction: '再看一眼。', kind: 'event', mode: 'once', event_types: ['issue.updated'], condition: { type: 'other_issue', issue_id: SECOND, state: 'done', identifier: 'LAB-241' },
  next_fire_at: at, enabled: true, fire_count: 0, max_fires: null };
const run = { id: id(70), autopilot_id: AUTO, source: 'manual', status: 'issue_created', issue_id: ISSUE, task_id: null, triggered_at: at };
const ANSWERS = {
  'autopilot list': { autopilots: [autopilot(AUTO, { trigger_kinds: ['schedule'], next_run_at: at, last_run_status: 'completed' })], total: 1 }, 'autopilot get': { autopilot: autopilot(AUTO), triggers: [timer], collaborators: [] },
  'autopilot runs': { runs: [run], total: 1 }, 'autopilot create': autopilot(NEW), 'autopilot update': autopilot(AUTO), 'autopilot delete': said(0, '', 'Deleted.'), 'autopilot trigger': run, 'autopilot trigger-add': timer, 'autopilot trigger-update': timer,
  'autopilot trigger-delete': said(0, '', 'Deleted.'), 'autopilot trigger-rotate-url': timer,
  'project list': [project], 'project get': project, 'project create': { ...project, id: NEW }, 'project update': project, 'project status': project, 'project delete': said(0, 'Deleted.'),
  'project resource list': [{ id: REPO, project_id: PROJECT, workspace_id: WORKSPACE, resource_type: 'github_repo', resource_ref: { url: 'git@git.example.test:lab/app.git' } }], 'project resource add': {}, 'project resource update': {}, 'project resource remove': said(0, 'Removed.'),
  'issue wakeup list': [rule], 'issue wakeup create': rule, 'issue wakeup delete': {}, 'issue wakeup disable': rule, 'issue wakeup trigger': {},
  'issue metadata list': { pr_number: 7, 'waiting.on': '设计稿' }, 'issue metadata set': { pr_number: 8 }, 'issue metadata delete': {},
  'agent list': [{ id: HELPER, name: '小岛助手' }], 'squad list': [{ id: SQUAD, name: '体验小队' }], 'label list': [], 'issue list': { issues: [issue(ISSUE, 'LAB-240'), issue(SECOND, 'LAB-241')], total: 2, has_more: false },
};

const setup = () => { const v = { now: 1000 }; return Object.assign(v, onService({ now: () => v.now, commands: { ...AUTOPILOTS, ...WAKEUPS, ...METADATA, ...PROJECTS }, answers: ANSWERS })); };

test('an automation leads to its project, that to its issues, and an issue to its wakeups and metadata', async () => {
  const v = setup(), { rows: [auto] } = await v.read('automations', 'list');
  assert.deepEqual([auto.who.name, auto.project.name], ['小岛助手', '应用体验']);
  const { record } = await v.read('automations', 'open', { id: auto.id });
  assert.deepEqual([record.task, record.subscribers[0].name, record.triggerList[0].cron], ['汇总昨天的任务。\n每条一行。', '夏天', '0 9 * * 1-5']);
  assert.equal((await v.read('projects', 'open', { id: record.project.id })).record.lead.name, '小岛助手');
  const { rows: [first] } = await v.read('projects', 'issues', { id: record.project.id });
  assert.deepEqual([first.key, first.assignee], ['LAB-240', '体验小队']);
  assert.equal((await v.read('projects', 'resources', { id: record.project.id })).rows[0].url, 'git@git.example.test:lab/app.git');
  assert.deepEqual((await v.read('wakeups', 'list', { id: first.id })).rows[0].when, { issue: { id: SECOND, key: 'LAB-241', title: '' }, issueState: 'done' });
  assert.deepEqual((await v.read('metadata', 'list', { id: first.id })).rows.map(x => [x.id, x.value, x.kind]), [['pr_number', '7', 'number'], ['waiting.on', '设计稿', 'string']]);
  for (const area of ['automations', 'projects', 'wakeups', 'metadata']) assert.equal((await v.info(area)).area, area);
});

test('a read runs three commands at most besides the four account checks, and one once the names are known', async () => {
  const cold = async (area, read, p) => { const v = setup(); if (p) await v.read('projects', 'issues', { id: (await v.read('projects', 'list')).rows[0].id }); if (p?.id === AUTO) await v.read('automations', 'list'); v.now += 60_000; v.f.took(); await v.read(area, read, p); return v.ran(); };
  assert.deepEqual(await cold('automations', 'list'), ['autopilot list', 'agent list', 'project list']);
  assert.deepEqual(await cold('automations', 'open', { id: AUTO }), ['autopilot get', 'agent list', 'project list']);
  assert.deepEqual(await cold('automations', 'runs', { id: AUTO }), ['autopilot runs', 'issue list']);
  assert.deepEqual(await cold('projects', 'list'), ['project list', 'agent list']);
  assert.deepEqual(await cold('projects', 'open', { id: PROJECT }), ['project get', 'agent list']);
  assert.deepEqual(await cold('projects', 'issues', { id: PROJECT }), ['issue list', 'squad list']);
  assert.deepEqual(await cold('projects', 'resources', { id: PROJECT }), ['project resource list']);
  assert.deepEqual(await cold('wakeups', 'list', { id: ISSUE }), ['issue wakeup list']);
  assert.deepEqual(await cold('metadata', 'list', { id: ISSUE }), ['issue metadata list']);
  // Warm, a read is its one command, and asked again within a minute it is none.
  const v = setup();
  await v.read('automations', 'list');
  v.f.took();
  await v.read('automations', 'open', { id: AUTO });
  assert.deepEqual([v.f.took().checks, (await v.read('automations', 'open', { id: AUTO })).cached, v.f.calls.length], [4, true, 0]);
});

test('a change is one command, and one more where its answer does not show what is there now', async () => {
  const v = setup(), agent = { kind: 'agent', id: HELPER };
  const cost = async (area, act, p) => { await v.act(area, act, p); return v.ran(); };
  await v.read('automations', 'open', { id: (await v.read('automations', 'list')).rows[0].id });
  await v.read('projects', 'issues', { id: (await v.read('projects', 'list')).rows[0].id });
  await v.read('projects', 'resources', { id: PROJECT });
  await v.read('wakeups', 'list', { id: ISSUE });
  v.f.took();
  assert.deepEqual(await cost('automations', 'create', { values: { title: '新的', who: agent, mode: 'issue', project: PROJECT } }), ['autopilot create']);
  assert.deepEqual(await cost('automations', 'update', { id: AUTO, values: { state: 'paused' } }), ['autopilot update', 'autopilot get']);
  assert.deepEqual(await cost('automations', 'triggerAdd', { id: AUTO, values: { cron: '0 9 * * *' } }), ['autopilot trigger-add', 'autopilot get']);
  assert.deepEqual(await cost('automations', 'triggerUpdate', { id: AUTO, sub: TIMER, values: { on: false } }), ['autopilot trigger-update', 'autopilot get']);
  assert.deepEqual(await cost('automations', 'triggerUrl', { id: AUTO, sub: TIMER }), ['autopilot trigger-rotate-url', 'autopilot get']);
  assert.deepEqual(await cost('automations', 'triggerDelete', { id: AUTO, sub: TIMER }), ['autopilot trigger-delete', 'autopilot get']);
  assert.deepEqual(await cost('automations', 'run', { id: AUTO }), ['autopilot trigger', 'autopilot runs', 'issue list'], 'the issue is new');
  assert.deepEqual(await cost('automations', 'delete', { id: AUTO }), ['autopilot delete']);
  assert.deepEqual(await cost('projects', 'update', { id: PROJECT, values: { title: '新名字', lead: agent } }), ['project update']);
  assert.deepEqual(await cost('projects', 'state', { id: PROJECT, values: { state: 'paused' } }), ['project status']);
  assert.deepEqual(await cost('projects', 'resourceAdd', { id: PROJECT, values: { url: 'https://git.example.test/lab/web' } }), ['project resource add', 'project resource list']);
  assert.deepEqual(await cost('projects', 'resourceUpdate', { id: PROJECT, sub: REPO, values: { label: '应用' } }), ['project resource update', 'project resource list']);
  assert.deepEqual(await cost('projects', 'resourceRemove', { id: PROJECT, sub: REPO }), ['project resource remove', 'project resource list']);
  assert.deepEqual(await cost('projects', 'create', { values: { title: '新的' } }), ['project create']);
  assert.deepEqual(await cost('projects', 'delete', { id: PROJECT }), ['project delete']);
  assert.deepEqual(await cost('wakeups', 'create', { id: ISSUE, values: { agent, instruction: '再看', kind: 'every', every: '1h' } }), ['issue wakeup create', 'issue wakeup list']);
  assert.deepEqual(await cost('wakeups', 'off', { id: ISSUE, sub: RULE }), ['issue wakeup disable', 'issue wakeup list']);
  assert.deepEqual(await cost('wakeups', 'run', { id: ISSUE, sub: RULE }), ['issue wakeup trigger', 'issue wakeup list']);
  assert.deepEqual(await cost('wakeups', 'delete', { id: ISSUE, sub: RULE }), ['issue wakeup delete', 'issue wakeup list']);
  assert.deepEqual(await cost('metadata', 'set', { id: ISSUE, values: { key: 'pr_number', value: '8' } }), ['issue metadata set']);
  assert.deepEqual(await cost('metadata', 'remove', { id: ISSUE, values: { key: 'pr_number' } }), ['issue metadata delete', 'issue metadata list']);
});
