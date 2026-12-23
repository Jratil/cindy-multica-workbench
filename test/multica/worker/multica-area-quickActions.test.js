// The quick actions: what one would write on an issue without writing it, and what became of a run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { QUICK_ACTIONS } from './fixtures/area-help.js';

const [REVIEW, NUDGE, OLD, HELPER, TEAM, ISSUE] = [10, 11, 12, 40, 41, 30].map(id);
const at = '2026-03-01T08:00:00Z', iso = '2026-03-01T08:00:00.000Z';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const action = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, name: '评审', description: '看一遍改动', assignee_type: 'agent', assignee_id: HELPER, prompt: '看一遍改动，\n有问题直接写在评论里。', visibility: 'public', status: 'active', last_used_at: at, use_count: 7,
  created_by_id: ACTOR, created_at: at, updated_at: at, target_name: '小岛助手', target_public: true, target_missing: false, ...more });
const board = (answers = {}, more = {}) => stand({ commands: QUICK_ACTIONS, ...more, answers: { 'quick-action list': [action(REVIEW)], 'quick-action get': action(REVIEW), ...answers } });
const sent = f => { const { online } = f.took(); return online.map(args => args.slice(0, -2)); };

test('the list says what each action writes and to whom, archived ones last, for one command', async () => {
  const f = board({ 'quick-action list': [action(OLD, { status: 'archived', target_missing: true, target_name: undefined, assignee_type: 'squad', assignee_id: TEAM, created_by_id: OTHER }), action(REVIEW),
    action(NUDGE, { name: '催一下', description: '', assignee_type: '', assignee_id: '', target_name: undefined, prompt: '进展怎么样？', visibility: 'private', last_used_at: null, use_count: 0 })] });
  const { rows, total } = await f.read('quickActions', 'list');
  assert.deepEqual(rows[0], { id: REVIEW, name: '评审', note: '看一遍改动', who: { kind: 'agent', id: HELPER, name: '小岛助手' }, missing: false, prompt: '看一遍改动，\n有问题直接写在评论里。', visibility: 'public', state: 'active', uses: 7, used: iso,
    owner: { kind: 'member', id: ACTOR, name: '阿杏' }, updated: iso });
  assert.deepEqual([total, rows[1].who, rows[1].used, rows[1].uses], [3, null, '', 0]);
  assert.deepEqual([rows[2].state, rows[2].missing, rows[2].who, rows[2].owner.name], ['archived', true, { kind: 'squad', id: TEAM, name: '' }, '夏天']);
  assert.deepEqual(sent(f), [['quick-action', 'list', '--include-archived']]);
  const { record } = await f.read('quickActions', 'open', { id: REVIEW });
  assert.deepEqual([record, sent(f)], [rows[0], [['quick-action', 'get', REVIEW]]]);
});

test('what an action would write is shown without writing it, and never by a program that cannot', async () => {
  const f = board({ 'quick-action run': ({ args }) => { assert.ok(args.includes('--dry-run'), 'nothing is written'); return { content: '[@小岛助手](mention://agent/' + HELPER + ')\n\n看一遍改动' }; } });
  const { record } = await f.read('quickActions', 'preview', { id: REVIEW, sub: ISSUE });
  assert.deepEqual([record, sent(f)], [{ id: ISSUE, text: '[@小岛助手](mention://agent/' + HELPER + ')\n\n看一遍改动' }, [['quick-action', 'run', REVIEW, ISSUE, '--dry-run']]]);
  for (const option of [[], ['dry-run string   A word'], ['dry-run-only   Something else']]) {
    const g = board({}, { commands: { ...QUICK_ACTIONS, 'quick-action run': [...QUICK_ACTIONS['quick-action run'].filter(x => !x.startsWith('dry-run')), ...option] } });
    assert.deepEqual((await g.info('quickActions')).reads, ['list', 'open']);
    g.took();
    assert.deepEqual([await g.read('quickActions', 'preview', { id: REVIEW, sub: ISSUE }), g.took().online], [fail('CLI_UNSUPPORTED'), []]);
  }
  for (const p of [{ id: REVIEW }, { sub: ISSUE }, { id: REVIEW, sub: 'LAB-229' }, { id: '评审', sub: ISSUE }]) assert.deepEqual(await f.read('quickActions', 'preview', p), fail('INVALID_PARAMS'), JSON.stringify(p));
});

test('what the official program offers for quick actions', async () => {
  const { reads, acts, more } = await board().info('quickActions');
  assert.deepEqual(reads, ['list', 'open', 'preview']);
  assert.deepEqual(acts, { run: { fields: [], extra: [], wakes: true }, archive: { fields: [], extra: [] }, restore: { fields: [], extra: [] }, delete: { fields: [], extra: [], danger: true } });
  assert.deepEqual(more, [{ path: 'quick-action create', summary: 'Create a quick action', kind: 'change' }, { path: 'quick-action update', summary: 'Update a quick action', kind: 'change' }]);
});

test('a run writes the comment and says when nobody started for it, and why', async () => {
  const f = board(), run = async outcomes => { f.answers['quick-action run'] = { id: id(60), issue_id: ISSUE, content: 'x', trigger_outcomes: outcomes }; const out = await f.act('quickActions', 'run', { id: REVIEW, sub: ISSUE }); assert.deepEqual(sent(f), [['quick-action', 'run', REVIEW, ISSUE]]); return out; };
  const outcome = (status, reason_code) => ({ target_type: 'agent', target_id: HELPER, status, reason_code });
  assert.deepEqual(await run([outcome('queued', 'queued')]), { ok: true, id: REVIEW });
  assert.deepEqual(await run(undefined), { ok: true, id: REVIEW }, 'for nobody, or an older program');
  assert.deepEqual(await run([outcome('blocked', 'runtime_offline')]), { ok: true, id: REVIEW, note: 'blocked: runtime_offline' });
  assert.deepEqual((await run([outcome('coalesced', 'coalesced'), outcome('deferred')])).note, 'coalesced, deferred');
  const end = async answer => { f.answers['quick-action run'] = answer; const out = await f.act('quickActions', 'run', { id: REVIEW, sub: ISSUE }); assert.equal(sent(f).length, 1, 'sent once'); return out; };
  assert.deepEqual(await end(said(5, 'Invalid request: quick action is archived')), fail('REFUSED', 'quick action is archived'));
  assert.deepEqual(await end(said(3, 'You do not have permission to access this resource.')), fail('NOT_ALLOWED'));
  assert.deepEqual(await end(said(1, 'quick action "' + REVIEW + '" not found; run `multica quick-action list`')), fail('GONE'));
  assert.deepEqual([await end(said(2, 'Request timed out')), await end(said(1, 'The service is temporarily unavailable (server error).'))], [fail('EDIT_UNCERTAIN'), fail('EDIT_UNCERTAIN')]);
});

test('archiving and restoring answer with the action as it is now, deleting is for good', async () => {
  const f = board({ 'quick-action archive': action(REVIEW, { status: 'archived' }), 'quick-action restore': action(REVIEW), 'quick-action delete': { id: REVIEW, name: '评审', deleted: true } });
  const act = async name => { const out = await f.act('quickActions', name, { id: REVIEW }); return [out.ok, out.record?.state, sent(f)]; };
  assert.deepEqual(await act('archive'), [true, 'archived', [['quick-action', 'archive', REVIEW]]]);
  assert.deepEqual(await act('restore'), [true, 'active', [['quick-action', 'restore', REVIEW]]]);
  assert.deepEqual(await act('delete'), [true, undefined, [['quick-action', 'delete', REVIEW]]]);
  f.answers['quick-action restore'] = said(5, 'Invalid request: a workspace can have at most 30 active quick actions');
  assert.deepEqual(await f.act('quickActions', 'restore', { id: REVIEW }), fail('REFUSED', 'a workspace can have at most 30 active quick actions'));
  assert.deepEqual(await f.read('quickActions', 'open', { id: GONE }), fail('GONE'), 'another one than asked for');
});
