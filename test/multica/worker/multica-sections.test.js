import { test } from 'node:test';
import assert from 'node:assert/strict';
import { facts, sectionRows } from '../../../plugin/node/multica/board/sections.cjs';

// Repeated digits are deliberate fixtures, never identifiers copied from a board.
const id = digit => '00000000-0000-4000-8000-' + String(digit).repeat(12);
const params = { workspaceId: id(1), issueId: id(2) };
const scope = { workspace_id: params.workspaceId, issue_id: params.issueId };
const directory = {
  member: new Map([[id(3), 'Reviewer']]),
  agent: new Map([[id(4), 'Assistant']]),
};
const read = (section, value) => sectionRows(section, value, params, directory);
const day = n => '2026-01-0' + n + 'T10:00:00Z';

test('facts retain readable dates, dependency references and named metadata without private content', () => {
  const out = facts({
    created_at: day(1), start_date: '2026-01-02', due_date: '2026-01-03', last_activity_at: day(2),
    stage: 0, status_name: 'Checking', labels: ['UI', { name: 'Review' }, { id: id(5) }, 'UI'],
    project_id: id(6), assignee_type: 'agent', creator_type: 'member', parent_issue: { identifier: 'DEMO-1', title: 'Outline' },
    blocked_by: [{ id: id(7), identifier: 'DEMO-3', title: 'Draft', via: 'private-data' }],
    blocking: [{ identifier: 'DEMO-5', title: 'Publish' }], blocked_count: 2,
    metadata: { description: 'private-data' },
    properties: { [id(7)]: { name: 'Color', type: 'select', value: id(8), display_values: { [id(8)]: 'Blue' } },
      [id(8)]: { value: 'private-data' }, [id(9)]: 'private-data' },
  }, directory);
  assert.deepEqual(out, {
    created: day(1), start: '2026-01-02', due: '2026-01-03', lastActivity: day(2), stage: '0', statusName: 'Checking',
    labels: ['UI', 'Review'], hasProject: true, unassigned: false, assigneeKind: 'agent', creatorKind: 'member',
    parent: 'DEMO-1 · Outline', blockedBy: ['DEMO-3 · Draft'], blocking: ['DEMO-5 · Publish'], knownDependencies: true,
    blockedCount: 2, properties: [{ name: 'Color', value: 'Blue' }],
  });
});

test('absent assignment and dependencies stay distinct from explicitly empty fields', () => {
  assert.equal(facts({}).knownDependencies, false);
  assert.equal(facts({ blocked_by: [] }).knownDependencies, false);
  assert.equal(facts({ blocked_by: [], blocking: [] }).knownDependencies, true);
  assert.equal(facts({}).unassigned, false);
  assert.equal(facts({ assignee_id: null }).unassigned, false);
  assert.equal(facts({ assignee_id: null, assignee_type: null }).unassigned, true);
  assert.equal(facts({ parent_issue_id: id(9) }).parent, undefined);
  assert.equal(facts({}).hasProject, undefined);
  assert.equal(facts({ project_id: null }).hasProject, false);
  assert.equal(facts({ properties: { _private: { name: 'Safe', value: 'private-data' } } }).properties.length, 0);
  assert.equal(facts({ stage: { name: 'Draft' } }).stage, 'Draft');
});

test('known task and issue events retain type, actor and time even without a before and after', () => {
  const actions = ['task_completed', 'task_started', 'task_failed', 'task_cancelled', 'description_updated',
    'issue_archived', 'issue_reopened', 'issue_closed', 'squad_leader_evaluated'];
  const { rows, partial } = read('activity', actions.map(action => ({
    type: 'activity', action, actor_type: 'agent', actor_id: id(4), created_at: day(1), details: { result: 'private-data' },
  })));
  assert.equal(partial, false);
  assert.deepEqual(rows.map(row => row.action), actions);
  assert.ok(rows.every(row => row.when === day(1) && row.actor === 'Assistant'));
  assert.doesNotMatch(JSON.stringify(rows), /private-data/);
});

test('title changes preserve ordinary slash separators while dropping paths and URLs', () => {
  const { rows } = read('activity', [
    { type: 'activity', action: 'title_changed', created_at: day(1), details: {
      from: '编辑/发布 /local/private-data', to: 'Read / write demo://private-data/item',
    } },
    { type: 'activity', action: 'title_changed', created_at: day(2), details: {
      from: '/local/private-data', to: 'C:\\private-data\\item',
    } },
  ]);
  assert.equal(rows[0].action, 'title_changed');
  assert.equal(rows[0].when, day(2));
  assert.equal(rows[0].before, undefined);
  assert.equal(rows[0].after, undefined);
  assert.match(rows[1].before, /编辑\/发布/);
  assert.match(rows[1].after, /Read \/ write/);
  assert.doesNotMatch(JSON.stringify(rows), /private-data/);
});

test('properties only project named readable values and never stringify dynamic objects', () => {
  const properties = [
    { name: 'Count', value: 0 }, { name: 'Required', value: false },
    { name: 'Tags', display_values: [{ name: 'Green' }, 'Blue', id(9)] },
    { name: 'Priority', display: { label: 'High' }, value: id(2) },
    { name: 'Review', type: 'member', value: id(3) },
    { name: 'Private key', value: 'private-data' }, { key: 'apiToken', name: 'Freeform', value: 'private-data' },
    { name: 'Hidden', private: true, value: 'private-data' }, { name: 'Empty', value: { arbitrary: 'private-data' } },
    { name: id(3), value: 'private-data' }, { name: 'Opaque', value: id(5) },
    { name: 'Location', value: '/private-data/dir' }, { name: 'Other', value: 'token=private-data' },
  ];
  const { rows } = read('properties', { properties });
  assert.deepEqual(rows, [
    { name: 'Count', value: '0' }, { name: 'Required', value: 'false' },
    { name: 'Tags', value: 'Green, Blue' }, { name: 'Priority', value: 'High' }, { name: 'Review', value: 'Reviewer' },
  ]);
  assert.deepEqual(facts({ properties }, directory).properties, rows);
});

test('timeline is newest first, uses compatible actor directories and excludes discussion and description bodies', () => {
  const { rows, partial } = read('activity', { timeline: [
    { type: 'activity', created_at: day(1), action: 'status_changed', actor_type: 'member', actor_id: id(3),
      details: { from: 'todo', to: 'in_progress', secret: 'private-data' } },
    { type: 'comment', content: 'private-data' },
    { type: 'activity', created_at: day(3), action: 'assignee_changed', actor_type: 'agent', actor_id: id(4),
      details: { from_type: 'member', from_id: id(3), to_type: 'agent', to_id: id(4) } },
    { type: 'activity', created_at: day(2), action: 'property_changed',
      details: { property_name: 'Count', property_type: 'number', op: 'set', value: 2 } },
    { type: 'activity', created_at: day(4), action: 'description_changed', details: { from: 'private-data' } },
  ] });
  assert.equal(partial, false);
  assert.deepEqual(rows.map(r => r.action), ['description_changed', 'assignee_changed', 'property_changed', 'status_changed']);
  assert.equal(rows[1].actor, 'Assistant');
  assert.equal(rows[1].before, 'Reviewer');
  assert.equal(rows[1].after, 'Assistant');
  assert.equal(rows[2].name, 'Count');
  assert.equal(rows[2].value, '2');
  assert.equal(rows[3].actor, 'Reviewer');
  assert.equal(rows[3].before, 'todo');
  assert.equal(rows[3].after, 'in_progress');
  assert.doesNotMatch(JSON.stringify(rows), /private-data|00000000-/);
  assert.equal(read('activity', [{ type: 'future' }]).partial, true);
  assert.equal(read('activity', [{ type: 'activity', action: 'future' }]).partial, true);
  assert.equal(read('activity', [{ type: 'comment' }]).partial, false);
});

test('runs, pull requests and wakeups retain short summaries and discard URLs, logs, payloads and foreign references in opaque output', () => {
  const run = read('runs', [{ ...scope, agent_id: id(4), attempt: 2, status: 'done', created_at: day(1), started_at: day(2),
    result: { issue_id: id(8), body: 'private-data' }, log: 'private-data' }]);
  assert.equal(run.rows[0].actor, 'Assistant');
  assert.equal(run.rows[0].state, 'done');
  assert.equal(run.rows[0].value, '2');
  const pulls = read('pulls', { pull_requests: [{ ...scope, provider: 'git', title: 'Fix', number: 5, state: 'merged',
    merged_at: day(3), html_url: 'private-data' }] });
  assert.deepEqual(pulls.rows, [{ name: 'git #5', value: 'Fix', state: 'merged', when: day(3) }]);
  // A row is dated by its merge, else its creation, which some servers call the pull request's own.
  const dated = read('pulls', [{ number: 1, merged_at: null, created_at: day(1), pr_created_at: day(2) }, { number: 2, pr_created_at: day(2), pr_updated_at: day(4) },
    { number: 3, merged_at: day(3), pr_created_at: day(2) }, { number: 4, pr_created_at: 'yesterday' }]);
  assert.deepEqual(dated.rows.map(row => row.when), [day(1), day(2), day(3), undefined]);
  const wakeups = read('wakeups', { items: [{ ...scope, type: 'schedule', status: 'ready', scheduled_at: day(2),
    payload: 'private-data', message: 'private-data' }], has_more: true });
  assert.equal(wakeups.partial, true);
  assert.equal(wakeups.rows[0].when, day(2));
  assert.doesNotMatch(JSON.stringify([run, pulls, wakeups]), /private-data|00000000-/);
});

test('reject cross-scope envelopes, hidden rows, nested activity records and invalid response shapes', () => {
  for (const section of ['activity', 'properties', 'runs', 'pulls', 'wakeups']) {
    const mismatch = { code: 'SCOPE_MISMATCH' };
    assert.throws(() => read(section, { items: [], workspace_id: id(8) }), mismatch);
    assert.throws(() => read(section, [...Array(41).fill(scope), { issue_id: id(8) }]), mismatch);
    assert.throws(() => read(section, [{ workspace_id: null }]), mismatch);
    for (const bad of [null, {}, { items: {} }, { items: [], data: [] }, [null]]) {
      assert.throws(() => read(section, bad), { code: 'SCHEMA_UNKNOWN' });
    }
  }
  assert.throws(() => read('activity', [{ type: 'activity', activity: { issue_id: id(9) } }]), { code: 'SCOPE_MISMATCH' });
  assert.throws(() => read('other', []), { code: 'UNSUPPORTED' });
});

test('bounded output includes the most recent activity even when it was received last', () => {
  const entries = Array.from({ length: 45 }, (_, n) => ({
    type: 'activity', action: 'title_changed', created_at: new Date(1000 * (n + 1)).toISOString(),
    actor_name: '测'.repeat(120), details: { from: '前'.repeat(400), to: '后'.repeat(400) },
  }));
  const { rows, partial } = read('activity', entries);
  assert.equal(rows.length, 40);
  assert.equal(partial, true);
  assert.equal(rows[0].when, entries.at(-1).created_at);
  assert.equal(rows[0].actor.length, 96);
  assert.equal(rows[0].before.length, 200);
  assert.equal(rows[0].after.length, 200);
  const { rows: [prop] } = read('properties', [{ name: '名'.repeat(250), value: '值'.repeat(350) }]);
  assert.equal(prop.name.length, 120);
  assert.equal(prop.value.length, 300);
});

test('external references require named sources, exclude unrelated and private rows and never use an internal row ID', () => {
  const f = facts({ id: id(2), workspace_id: id(1), bindings: [
    { source: 'Sample', id: 900, external_id: 47, external_key: 'LAB-12', source_url: 'https://example.org/i/47', metadata: 'private-data' },
    { provider: 'other', source_id: '005', source_url: 'https://example.org/?token=abc' },
    { source: 'wrong', source_id: 20, workspace_id: id(4) }, { source: 'wrong', external_id: 21, issue_id: id(5) },
    { source: 'hidden', external_id: 22, is_private: true }, { source: 'internal', id: 33, key: 'LAB-99' },
    { source: 'bad', source_key: 'file:///tmp/key', external_id: id(3) },
  ], completed_at: day(5), closed_at: day(6), cycle: { name: 'Sprint' }, milestone_name: 'Preview' });
  assert.deepEqual(f.references, [
    { source: 'Sample', id: '47', key: 'LAB-12', url: 'https://example.org/i/47' },
    { source: 'other', id: '005', key: '' },
  ]);
  assert.deepEqual([f.completed, f.closed, f.cycle, f.milestone], [day(5), day(6), 'Sprint', 'Preview']);
  assert.equal(facts({ bindings: [{ source: 'internal', id: '4', external_id: id(5) }] }).references, undefined);
});
