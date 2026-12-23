// How many processes an operation takes, each a start of a program of some twenty megabytes in the sandbox. Besides its own
// commands there are the account check, four of them, and the help of the commands it is about to use, which a worker that
// has just started has to learn: it does so after every pause of two minutes (ghost.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { helpText, readRecord } from '../../../scripts/cli-facts.mjs';

const require = createRequire(import.meta.url);
const { createHandler } = require('../../../plugin/node/multica/handler.cjs');
const registry = require('../../../plugin/node/multica/features/index.cjs');
const { profileFile } = require('../../../plugin/node/shared/isolation.cjs');
const facts = readRecord(), recorded = facts.commands;

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const api = 'https://api.example.test', actorId = id(1), someoneElse = id(2), workspaceId = id(10), elsewhere = id(11);
const issueId = id(20), agentId = id(30), runId = id(40), split = 'ab'.repeat(16);
const scope = { directory: '/trusted/sample', fingerprint: 'a'.repeat(64), api, profile: 'island', actorId, workspaceId };
const issue = { ...scope, issueId, key: 'LAB-237' };
const CHECK = ['auth status', 'user profile get', 'workspace list', 'workspace member list'];

// A computer with the recorded CLI and real sign-in files, compared around every command as the real runner does
// (`stamped: false`: a runner that does not). `features`: the operations it serves instead of the worker's.
async function computer(t, { stamped = true, ...options } = {}) {
  const home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sample-check-')));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const world = { now: 1e6, user: actorId, members: [actorId, someoneElse], ran: [], learned: [], failing: {}, during: null };
  let written = 0;
  world.signIn = async (user = world.user, profile = 'island') => {
    const folder = path.join(home, '.multica', 'profiles', profile);
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'config.json'), 'x'.repeat(++written), { mode: 0o600 });
    world.user = user;
  };
  await world.signIn();
  await world.signIn(actorId, 'other');
  const at = '2026-03-01T00:00:00Z', row = () => ({ id: issueId, workspace_id: workspaceId, identifier: 'LAB-237', number: 237, title: '首页改版', status: 'todo',
    priority: 'high', assignee_id: agentId, assignee_type: 'agent', creator_id: actorId, creator_type: 'member', updated_at: at, description: '正文', blocked_by: [], blocked_count: 0, blocking: [] });
  const said = {
    'auth status': () => `Server: ${api}\nUser: 林橙\nToken: sample`,
    'user profile get': () => ({ id: world.user, name: '林橙' }),
    'workspace list': () => [{ id: workspaceId, name: '小岛工作室', slug: 'island' }, { id: elsewhere, name: '另一间', slug: 'other' }],
    'workspace member list': space => world.members.map(user_id => ({ user_id, name: '成员', workspace_id: space })),
    'issue list': space => ({ issues: [{ ...row(), workspace_id: space, assignee_id: actorId, assignee_type: 'member' }], total: 1, has_more: false }),
    'issue search': () => [row()], 'issue get': row, 'issue children': () => [], 'issue property list': () => [], 'property list': () => [],
    'issue comment list': () => [], 'issue subscriber list': () => [], 'agent list': () => [{ id: agentId, name: '小岛助手' }], 'squad list': () => [], 'label list': () => [], 'project list': () => [],
    'issue timeline': () => [{ type: 'activity', action: 'status_changed', actor_type: 'agent', actor_id: agentId, created_at: at, details: { from: 'todo', to: 'done' } }],
    'issue runs': () => [{ id: runId, issue_id: issueId, workspace_id: workspaceId, agent_id: agentId, status: 'completed', created_at: at }],
    'issue usage': () => ({ issue_id: issueId, total_input_tokens: 1000, total_output_tokens: 100 }),
  };
  const names = Object.keys(said);
  const runProgram = async ({ args, api: online, profile, session }) => {
    if (!online) {
      const command = args.slice(0, -1).join(' ');
      world.learned.push(command);
      return args[0] === '--version' ? { code: 0, stdout: 'multica 0.17.1', stderr: '' } : recorded[command]
        ? { code: 0, stdout: helpText(facts, command), stderr: '' } : { code: 1, stdout: '', stderr: 'unknown command' };
    }
    const compare = async () => { if (stamped) await profileFile(home, profile, session); };
    await compare();
    const space = args[2] === '--workspace-id' ? args[3] : '', words = args.slice(space ? 4 : 2).join(' ');
    const name = names.find(n => words === n || words.startsWith(n + ' ')) || words.replace(/ -.*/, '');
    world.ran.push(name);
    await world.during?.(name);
    await compare();
    if (world.failing[name] || !said[name]) return { code: 1, stdout: '', stderr: world.failing[name] || 'server error' };
    const answer = said[name](space);
    return { code: 0, stdout: typeof answer === 'string' ? answer : JSON.stringify(answer), stderr: '' };
  };
  const handle = createHandler({ ...options, runProgram, now: () => world.now, inspectProgram: async (directory, fingerprint) => ({ executable: directory + '/multica', file: 'multica', fingerprint, verify: async () => {} }) });
  // What an operation answered, and the commands of its own it ran after the account check.
  world.ask = async (op, params) => {
    world.ran = [];
    const reply = await handle('multica/' + op, params);
    const checks = CHECK.every((name, i) => world.ran[i] === name);
    return { ok: reply.ok, error: reply.error, checks, own: world.ran.slice(checks ? CHECK.length : 0), reply };
  };
  world.list = (more = {}) => world.ask('list', { ...scope, offset: 0, ...more });
  return world;
}

const READS = {
  list: { ...scope, offset: 0 }, search: { ...scope, query: '首页' }, detail: { ...scope, issueId }, section: { ...scope, issueId, section: 'activity' },
  runs: issue, runMessages: { ...issue, runId }, usage: issue,
};
const WRITES = {
  comment: { ...issue, body: '好的', requestKey: 'c'.repeat(32) }, commentState: { ...issue, commentId: id(50), action: 'resolve' }, labels: { ...issue, add: [id(60)], remove: [] },
  edit: { ...issue, field: 'title', value: '新的', updated: '2026-03-01T00:00:00Z' }, create: { title: '新的一张' }, subscribe: { ...issue, action: 'add' },
  blocker: { ...issue, action: 'add', blockerId: id(21) }, property: { ...issue, propertyId: id(70), value: 'x' }, rerun: issue, cancelRun: { ...issue, runId },
  cliRun: { ...scope, path: 'issue create', args: [], flags: { title: 'x' }, confirmed: true },
};

// What the window asks for when an issue is opened.
const OPENED = [['detail', { ...scope, issueId, split }], ['detail', { ...scope, issueId, resume: split }], ['section', READS.section], ['runs', issue], ['usage', issue]];

test('reads that follow a passed check leave it out: one more issue takes eleven processes instead of thirty', async t => {
  const pc = await computer(t);
  assert.deepEqual([(await pc.list()).checks, (await pc.list()).own], [true, ['issue list']]);
  let ran = 0;
  for (const [op, params] of OPENED) {
    const r = await pc.ask(op, params);
    assert.deepEqual([op, r.ok, r.checks], [op, true, false]);
    assert.ok(r.own.length <= 5, op);
    ran += pc.ran.length;
  }
  // The names of agents, once for all reads that share a check, are among them.
  assert.ok(ran <= 12, String(ran));
  for (const [op, most] of [['list', 1], ['search', 2], ['section', 2], ['runs', 2], ['usage', 2]]) {
    const r = await pc.ask(op, READS[op]);
    assert.ok(r.ok && !r.checks && r.own.length <= most, op + ': ' + r.own.join(', '));
  }
});

test('every write checks the account, however soon after a passed check, and so does what shows the lists it reads', async t => {
  const pc = await computer(t);
  for (const [op, params] of Object.entries(WRITES)) {
    assert.ok(op === 'cliRun' || !registry.ops[op].read, op);
    await pc.list();
    assert.equal((await pc.list()).checks, false);
    assert.equal((await pc.ask(op, op === 'create' ? { ...scope, ...params } : params)).checks, true, op);
  }
  for (const [op, params] of [['directory', scope], ['section', { ...scope, issueId, section: 'members' }]]) {
    await pc.list();
    const r = await pc.ask(op, params);
    assert.deepEqual([op, r.ok, r.checks], [op, true, true]);
  }
  await pc.list();
  const { directory, fingerprint, profile } = scope;
  assert.deepEqual((await pc.ask('identity', { directory, fingerprint, profile, api })).own, CHECK.slice(0, 3));
});

test('an operation marked as a read is handed nothing to write with', async t => {
  let handed;
  const run = async ctx => { handed = Object.keys(ctx); return {}; };
  const { runs, rerun } = registry.ops;
  const pc = await computer(t, { features: { ...registry, ops: { ...registry.ops, runs: { ...runs, run }, rerun: { ...rerun, run } } } });
  const ways = async op => (await pc.ask(op, issue)).ok && ['submit', 'execute', 'online'].filter(k => handed.includes(k));
  assert.deepEqual([await ways('runs'), await ways('rerun')], [[], ['submit', 'execute', 'online']]);
});

test('another account signed in meanwhile stops the next read before anything is asked for it', async t => {
  const pc = await computer(t);
  await pc.list();
  await pc.signIn(someoneElse);
  for (const op of ['list', 'detail', 'runs', 'usage', 'section']) {
    const r = await pc.ask(op, READS[op]);
    // Settled by a whole check, which ends at the question who is signed in.
    assert.deepEqual([op, r.error, pc.ran], [op, 'ACTOR_CHANGED', CHECK.slice(0, 2)]);
  }
  await pc.signIn(actorId);
  assert.deepEqual([(await pc.list()).checks, (await pc.list()).checks], [true, false]);
});

test('the same account signed in again is checked once more and served', async t => {
  const pc = await computer(t);
  await pc.list();
  await pc.signIn();
  const r = await pc.list();
  assert.deepEqual([r.ok, r.checks, r.own], [true, true, ['issue list']]);
  assert.equal((await pc.list()).checks, false);
});

test('a sign-in in the middle of a read that left the check out: what it read is dropped and the account checked', async t => {
  const pc = await computer(t);
  await pc.list();
  pc.during = async name => { if (name === 'issue list') { pc.during = null; await pc.signIn(someoneElse); } };
  const r = await pc.list();
  assert.deepEqual([r.ok, r.error, pc.ran], [false, 'ACTOR_CHANGED', ['issue list', ...CHECK.slice(0, 2)]]);
  // Between the two halves of an issue too.
  await pc.signIn(actorId);
  assert.equal((await pc.ask('detail', { ...scope, issueId, split })).ok, true);
  await pc.signIn(someoneElse);
  assert.deepEqual([(await pc.ask('detail', { ...scope, issueId, resume: split })).error, pc.ran], ['ACTOR_CHANGED', []]);
});

test('a check stands for a minute, and only for the program, address, profile, account and workspace it was for', async t => {
  const pc = await computer(t);
  await pc.list();
  pc.now += 59999;
  assert.equal((await pc.list()).checks, false);
  pc.now += 1; // the minute counts from the check, not from the last read
  assert.equal((await pc.list()).checks, true);
  pc.now -= 10; // the clock was set back
  assert.equal((await pc.list()).checks, true);
  for (const other of [{ workspaceId: elsewhere }, { profile: 'other' }, { directory: '/trusted/another' }, { fingerprint: 'b'.repeat(64) }, { api: 'https://api.example.org' }, { actorId: someoneElse }]) {
    assert.equal((await pc.list()).ok, true);
    assert.equal((await pc.list()).checks, false);
    await pc.list(other);
    assert.equal(pc.ran[0], CHECK[0], Object.keys(other)[0]);
  }
});

test('a read that fails without the check is settled by a whole one, a slow or refused one is not repeated', async t => {
  const pc = await computer(t);
  await pc.list();
  pc.members = [someoneElse]; // taken out of the workspace: the board refuses, the check says why
  pc.failing = { 'issue list': '403 forbidden' };
  const r = await pc.list();
  assert.deepEqual([r.error, pc.ran], ['SCOPE_MISMATCH', ['issue list', ...CHECK]]);
  pc.members = [actorId];
  pc.failing = {};
  assert.equal((await pc.list()).checks, true, 'the earlier check is worth nothing after a failure');
  pc.failing = { 'issue list': '429 too many requests' };
  assert.deepEqual([(await pc.list()).error, pc.ran], ['BUSY', ['issue list']]);
  pc.failing = {};
  assert.equal((await pc.list()).checks, true);
});

test('a runner that does not say which sign-in file it used gets the whole check every time', async t => {
  const pc = await computer(t, { stamped: false });
  assert.deepEqual([(await pc.list()).checks, (await pc.list()).checks], [true, true]);
});

test('a worker that has just started learns what it is asked for and no more, and no page twice', async t => {
  const pages = async (...asked) => {
    const pc = await computer(t);
    for (const [op, params] of asked) assert.equal((await pc.ask(op, params)).ok, true, op);
    assert.equal(new Set(pc.learned).size, pc.learned.length);
    return pc.learned;
  };
  const list = await pages(['list', READS.list]), opened = await pages(...OPENED), whole = await pages(...OPENED, ['directory', scope]);
  assert.ok(list.length <= 19 && opened.length <= 37, `${list.length} for the list, ${opened.length} for an issue`);
  // Showing an issue needs no command that changes one of its parts, but the directory says which there are.
  const writing = ['issue rerun-task', 'issue cancel-task', 'issue label add', 'issue create'];
  assert.deepEqual([writing.filter(x => opened.includes(x)), writing.filter(x => !whole.includes(x))], [[], []]);
  // The same in another order.
  assert.deepEqual((await pages(['list', READS.list], ['usage', issue], ['section', READS.section], ...OPENED)).sort(), [...new Set([...list, ...opened])].sort());
  // Every read finds what it needs by itself, and after it a write learns the rest.
  for (const op of ['runs', 'runMessages', 'usage']) {
    const pc = await computer(t);
    assert.notEqual((await pc.ask(op, READS[op])).error, 'CLI_UNSUPPORTED', op);
    assert.notEqual((await pc.ask('rerun', issue)).error, 'CLI_UNSUPPORTED', op);
    assert.equal(new Set(pc.learned).size, pc.learned.length, op);
  }
});

test('an operation can only name rows of the feature table to learn', () => {
  const table = discovery => registry.build([...registry.FILES.slice(0, -1), { ops: { odd: { params: [], validate() {}, capability: 'get', run() {}, discovery } } }]);
  assert.ok(table(['runs']).ops.odd);
  for (const wrong of [['nothing like it'], [], 'runs', true]) assert.throws(() => table(wrong), /odd/);
});
