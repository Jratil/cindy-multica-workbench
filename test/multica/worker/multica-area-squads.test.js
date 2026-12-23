// The area of squads: who is in one, who leads it and what each agent is told.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { SQUADS } from './fixtures/area-help.js';

const [SQUAD, SECOND, LEAD, HAND, LEFT] = [10, 11, 20, 21, 22].map(id);
const at = '2026-03-01T08:00:00Z', iso = '2026-03-01T08:00:00.000Z';
const [lead, hand, person] = [{ kind: 'agent', id: LEAD, name: '小岛助手' }, { kind: 'agent', id: HAND, name: '评审员' }, { kind: 'member', id: OTHER, name: '夏天' }];
const squad = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, name: '体验小队', description: '管首页和列表', instructions: '先拆任务，再分给人。', handoff_mode: 'direct', avatar_url: null, leader_id: LEAD,
  creator_id: ACTOR, created_at: at, updated_at: at, archived_at: null, archived_by: null, member_count: 3,
  member_preview: [{ member_type: 'agent', member_id: LEAD, role: 'leader' }, { member_type: 'member', member_id: OTHER, role: '验收' }], ...more });
const MEMBERS = [{ id: id(30), squad_id: SQUAD, member_type: 'agent', member_id: LEAD, role: 'leader', created_at: at }, { id: id(31), squad_id: SQUAD, member_type: 'agent', member_id: HAND, role: '写代码', created_at: at },
  { id: id(32), squad_id: SQUAD, member_type: 'member', member_id: OTHER, role: '验收', created_at: at }, { id: id(33), squad_id: SQUAD, member_type: 'agent', member_id: LEFT, role: '', created_at: at }];
const board = (answers = {}, more = {}) => stand({ commands: SQUADS, ...more, answers: { 'squad list': [squad(SQUAD)], 'squad get': squad(SQUAD), 'squad member list': MEMBERS,
  'agent list': [{ id: LEAD, name: '小岛助手' }, { id: HAND, name: '评审员' }], ...answers } });
const sent = f => { const { online } = f.took(); return online.map(args => args.slice(0, -2)); };

test('the list names the leader and the first members of each squad', async () => {
  const f = board({ 'squad list': [squad(SQUAD), squad(SECOND, { name: '新小队', leader_id: GONE, member_count: undefined, member_preview: undefined })] });
  const { rows, total } = await f.read('squads', 'list');
  assert.deepEqual(rows[0], { id: SQUAD, name: '体验小队', note: '管首页和列表', count: 3, leader: lead, people: [lead, person], updated: iso });
  assert.deepEqual([total, rows[1].leader, rows[1].people, rows[1].count], [2, { kind: 'agent', id: GONE, name: '' }, [], null]);
  assert.deepEqual(sent(f), [['squad', 'list'], ['agent', 'list', '--include-archived']]);
  assert.equal(JSON.stringify(rows).includes('先拆任务'), false, 'what a squad is told is not in a list');
});

test('an open squad adds what it is told and who hands on', async () => {
  const f = board(), { record } = await f.read('squads', 'open', { id: SQUAD });
  assert.deepEqual([record.name, record.instructions, record.handoff, record.creator, record.created, record.more], ['体验小队', '先拆任务，再分给人。', 'direct', { kind: 'member', id: ACTOR, name: '阿杏' }, iso, undefined]);
  f.answers['squad get'] = squad(SQUAD, { handoff_mode: undefined, badge: '🚀' });
  const older = (await f.read('squads', 'open', { id: SQUAD })).record;
  assert.deepEqual([older.handoff, older.more], ['leader', [{ name: 'badge', value: '🚀' }]]);
});

test('members come with their names and the mark of the leader, for one command when the list was read before', async () => {
  const f = board();
  await f.read('squads', 'list');
  f.took();
  const { rows } = await f.read('squads', 'members', { id: SQUAD });
  assert.deepEqual(rows, [{ id: id(30), person: lead, role: 'leader', leader: true }, { id: id(31), person: hand, role: '写代码', leader: false },
    { id: id(32), person, role: '验收', leader: false }, { id: id(33), person: { kind: 'agent', id: LEFT, name: '' }, role: '', leader: false }]);
  assert.deepEqual(sent(f), [['squad', 'member', 'list', SQUAD]]);
  // Without it, three: the members, the agents' names and who leads.
  const g = board();
  assert.equal((await g.read('squads', 'members', { id: SQUAD })).rows[0].leader, true);
  assert.deepEqual(sent(g).map(x => x.slice(0, 2).join(' ')), ['squad member', 'agent list', 'squad list']);
});

test('what each agent of a squad is told', async () => {
  const f = board({ 'squad briefs': { handoff_mode: 'direct', briefs: [{ member_type: 'agent', member_id: LEAD, is_leader: true, brief: '你带队。\n先分工。' }, { member_type: 'agent', member_id: HAND, is_leader: false, brief: '你写代码。' }] } });
  assert.deepEqual((await f.read('squads', 'briefs', { id: SQUAD })).rows, [{ person: lead, leader: true, text: '你带队。\n先分工。' }, { person: hand, leader: false, text: '你写代码。' }]);
  // Only who manages the squad may see it: that is no lost connection.
  f.answers['squad briefs'] = said(3, 'You do not have permission to access this resource.');
  assert.deepEqual(await f.read('squads', 'briefs', { id: SQUAD }), { ok: false, error: 'NOT_ALLOWED' });
});

test('what the official program offers for squads', async () => {
  const f = board(), { reads, acts, more } = await f.info('squads');
  assert.deepEqual([reads, Object.keys(acts), more], [['list', 'open', 'members', 'briefs'], ['create', 'update', 'delete', 'memberAdd', 'memberRemove', 'memberRole'], []]);
  assert.deepEqual(acts.create.fields, [{ name: 'name', kind: 'line', required: true, max: 120 }, { name: 'leader', kind: 'person', required: true, of: ['agent'] },
    { name: 'note', kind: 'text', clear: true, max: 2000 }, { name: 'instructions', kind: 'text', clear: true }, { name: 'handoff', kind: 'choice', values: ['leader', 'direct'] }]);
  assert.deepEqual([acts.create.extra.map(x => x.flag), acts.delete.danger, acts.memberAdd.fields[0]], [['--avatar-url'], true, { name: 'person', kind: 'person', required: true, of: ['agent', 'member'] }]);
});

test('each change of a squad says who by ID and kind, under the option its command has for the kind', async () => {
  const f = board({ 'squad update': squad(SQUAD, { name: '首页小队' }), 'squad create': squad(SECOND), 'squad delete': { id: SQUAD, deleted: true }, 'squad member add': MEMBERS[1], 'squad member remove': { squad_id: SQUAD, member_id: OTHER, removed: true },
    'squad member set-role': MEMBERS[1] });
  await f.read('squads', 'list');
  f.took();
  const act = async (name, p) => { const out = await f.act('squads', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); return { ...out, sent: sent(f) }; };
  const updated = await act('update', { id: SQUAD, values: { name: '首页小队', leader: { kind: 'agent', id: HAND }, handoff: 'leader', note: '' } });
  assert.deepEqual([updated.record.name, updated.sent], ['首页小队', [['squad', 'update', SQUAD, '--name=首页小队', '--leader=' + HAND, '--description=', '--handoff-mode=leader']]]);
  const made = await act('create', { values: { name: '新小队', leader: { kind: 'agent', id: LEAD }, instructions: '先看任务' } });
  assert.deepEqual([made.id, made.sent], [SECOND, [['squad', 'create', '--name=新小队', '--leader=' + LEAD, '--instructions=先看任务']]]);
  assert.deepEqual(await act('delete', { id: SQUAD }), { ok: true, id: SQUAD, sent: [['squad', 'delete', SQUAD]] });
  const added = await act('memberAdd', { id: SQUAD, values: { person: { kind: 'member', id: OTHER }, role: '验收' } });
  // The members as they are now, and who leads, which the change before made read again.
  assert.deepEqual([added.read, added.rows.length, added.sent], ['members', 4, [['squad', 'member', 'add', SQUAD, '--member-id=' + OTHER, '--type=member', '--role=验收'], ['squad', 'member', 'list', SQUAD], ['squad', 'list']]]);
  assert.equal((await act('memberAdd', { id: SQUAD, values: { person: { kind: 'agent', id: HAND } } })).sent.length, 2, 'who is in a squad changes no names');
  assert.deepEqual((await act('memberRemove', { id: SQUAD, values: { person: { kind: 'member', id: OTHER } } })).sent[0], ['squad', 'member', 'remove', SQUAD, '--member-id=' + OTHER, '--type=member']);
  assert.deepEqual((await act('memberRole', { id: SQUAD, values: { person: { kind: 'agent', id: HAND }, role: '评审' } })).sent[0], ['squad', 'member', 'set-role', SQUAD, '--member-id=' + HAND, '--member-type=agent', '--role=评审']);
  for (const [name, p] of [['create', { values: { name: 'x', leader: { kind: 'member', id: OTHER } } }], ['create', { values: { name: 'x' } }], ['memberAdd', { id: SQUAD, values: { person: { kind: 'squad', id: SECOND } } }],
    ['memberRole', { id: SQUAD, values: { person: { kind: 'agent', id: HAND } } }], ['memberRole', { id: SQUAD, values: { person: { kind: 'agent', id: HAND }, role: '' } }], ['update', { id: SQUAD, values: { handoff: 'nobody' } }]]) {
    assert.deepEqual(await f.act('squads', name, p), { ok: false, error: 'INVALID_PARAMS' }, name + JSON.stringify(p));
  }
  assert.equal(f.calls.length, 0);
  f.answers['squad member remove'] = said(5, 'Invalid request: cannot remove the squad leader; change leader first');
  assert.deepEqual(await f.act('squads', 'memberRemove', { id: SQUAD, values: { person: { kind: 'agent', id: LEAD } } }), { ok: false, error: 'REFUSED', reason: 'cannot remove the squad leader; change leader first' });
});

test('a program that cannot say whether somebody is a person offers no change of members', async () => {
  const commands = { ...SQUADS, 'squad member add': SQUADS['squad member add'].filter(x => !x.startsWith('type')), 'squad member set-role': SQUADS['squad member set-role'].map(x => x.replace('member-type', 'type')) };
  const { acts } = await board({}, { commands }).info('squads');
  assert.deepEqual(Object.keys(acts), ['create', 'update', 'delete', 'memberRemove']);
});
