// The area of people: the members of the workspace, and inviting one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { PEOPLE } from './fixtures/area-help.js';

const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const member = (n, name, role, more = {}) => ({ id: id(500 + Number(n.slice(-3))), workspace_id: WORKSPACE, user_id: n, name, email: 'user' + Number(n.slice(-3)) + '@example.test', role, avatar_url: null, created_at: '2026-03-01T08:00:00Z', ...more });
const MEMBERS = [member(ACTOR, '阿杏', 'owner'), member(OTHER, '夏天', 'admin'), member(id(5), '', 'guest', { name: undefined, email: undefined, user: { name: '苏木', email: 'sumu@example.test' } })];
const board = (answers = {}, commands = PEOPLE) => stand({ commands, answers: { 'workspace member list': MEMBERS, ...answers } });

test('the members are read for one command, each by the ID of the person', async () => {
  const f = board(), { rows, total } = await f.read('people', 'list');
  assert.deepEqual(rows[0], { id: ACTOR, name: '阿杏', mail: 'user1@example.test', role: 'owner', me: true, joined: '2026-03-01T08:00:00.000Z' });
  assert.deepEqual([total, rows.slice(1).map(x => [x.id, x.name, x.mail, x.role, x.me])], [3, [[OTHER, '夏天', 'user3@example.test', 'admin', false], [id(5), '苏木', 'sumu@example.test', 'guest', false]]]);
  // The account check reads this list as well, and may have done so a while ago: the page gets it as it is now.
  let asked = 0;
  f.answers['workspace member list'] = () => { asked++; return asked === 1 ? MEMBERS : [...MEMBERS, member(id(6), '周舟', 'member'), { name: '没有 ID' }]; };
  f.took();
  assert.deepEqual((await f.read('people', 'list')).rows.map(x => x.name), ['阿杏', '夏天', '苏木', '周舟']);
  assert.deepEqual([asked, f.took().online], [2, []], 'nothing else');
  f.answers['workspace member list'] = [MEMBERS[0], { ...MEMBERS[1], workspace_id: GONE }];
  assert.deepEqual(await f.read('people', 'list'), fail('SCOPE_MISMATCH'));
});

test('a very large workspace shows the first five hundred and says that there are more', async () => {
  const many = [MEMBERS[0], ...Array.from({ length: 700 }, (_, i) => ({ user_id: id(1000 + i), name: '成员 ' + i, role: 'member', workspace_id: WORKSPACE }))];
  const out = await board({ 'workspace member list': many }).read('people', 'list');
  assert.deepEqual([out.rows.length, out.total, out.cut], [500, 701, true]);
});

test('somebody is invited by address, for this workspace, and is no member yet', async () => {
  const f = board({ 'workspace member invite': { id: id(70), email: 'new@example.test', role: 'admin', status: 'pending' } });
  const { reads, acts, more } = await f.info('people');
  assert.deepEqual([reads, acts, more], [['list'], { invite: { fields: [{ name: 'mail', kind: 'line', required: true, max: 254 }, { name: 'role', kind: 'choice', values: ['member', 'admin'] }], extra: [] } }, []]);
  f.took();
  assert.deepEqual(await f.act('people', 'invite', { values: { mail: 'new@example.test', role: 'admin' } }), { ok: true });
  const [ran] = f.calls.filter(call => call.api && call.args.includes('invite'));
  assert.deepEqual(ran.args, ['--workspace-id', WORKSPACE, 'workspace', 'member', 'invite', 'new@example.test', '--role=admin', '--output', 'json']);
  f.took();
  for (const values of [{}, { mail: '' }, { mail: '--role=admin' }, { mail: 'a@example.test\nb@example.test' }, { mail: 'a@example.test', role: 'owner' }, { mail: 'x'.repeat(255) }]) {
    assert.deepEqual(await f.act('people', 'invite', { values }), fail('INVALID_PARAMS'), JSON.stringify(values).slice(0, 60));
  }
  assert.equal(f.took().online.length, 0);
  const end = async answer => { f.answers['workspace member invite'] = answer; return f.act('people', 'invite', { values: { mail: 'new@example.test' } }); };
  assert.deepEqual(await end(said(1, 'Request conflict: user is already a member')), fail('REFUSED', 'user is already a member'));
  assert.deepEqual(await end(said(3, 'You do not have permission to access this resource.')), fail('NOT_ALLOWED'));
  assert.deepEqual(await end(said(2, 'Request timed out')), fail('EDIT_UNCERTAIN'), 'the letter may have been sent');
});

test('a program that cannot invite offers the list alone, and shows a new command by itself', async () => {
  const { acts, more } = await board({}, { 'workspace member remove': ['<user-id>', 'Remove a member'] }).info('people');
  assert.deepEqual([acts, more], [{}, [{ path: 'workspace member remove', summary: 'Remove a member', kind: 'change' }]]);
});
