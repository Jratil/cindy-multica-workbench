// The area of labels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { LABELS } from './fixtures/area-help.js';

const [LOOK, SPEED, FRESH] = [40, 41, 42].map(id);
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const label = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, resource_type: 'issue', name: '体验', description: '看得见的改动', color: '#5B7FD6', usage_count: 18, created_at: '2026-03-01T08:00:00Z', updated_at: '2026-03-01T08:00:00Z', ...more });
const board = (answers = {}, commands = LABELS) => stand({ commands, answers: { 'label list': [label(LOOK), label(SPEED, { name: '性能', description: '', color: 'red', usage_count: 0 })], ...answers } });
const sent = f => f.took().online.map(args => args.slice(0, -2));

test('each label has its name, color, note and how many issues have it', async () => {
  const f = board(), { rows, total } = await f.read('labels', 'list');
  assert.deepEqual([total, rows], [2, [{ id: LOOK, name: '体验', color: '#5b7fd6', note: '看得见的改动', count: 18 }, { id: SPEED, name: '性能', color: '', note: '', count: 0 }]]);
  assert.deepEqual(sent(f), [['label', 'list']]);
  // An older board only knows the name and the color, and may put its list into a record.
  f.answers['label list'] = { labels: [{ id: LOOK, name: '体验', color: '#5b7fd6' }, { name: '没有 ID' }], total: 1 };
  assert.deepEqual((await f.read('labels', 'list')).rows, [{ id: LOOK, name: '体验', color: '#5b7fd6', note: '', count: null }]);
  f.answers['label list'] = [label(LOOK, { workspace_id: GONE })];
  assert.deepEqual(await f.read('labels', 'list'), fail('SCOPE_MISMATCH'));
});

test('what the official program offers for labels: none for skills is made here', async () => {
  const f = board(), { reads, acts, more } = await f.info('labels'), field = (name, kind, more) => ({ name, kind, ...more });
  assert.deepEqual([reads, Object.keys(acts), more], [['list', 'open'], ['create', 'update', 'delete'], []]);
  assert.deepEqual([acts.create.fields, acts.create.extra], [[field('name', 'line', { required: true, max: 60 }), field('color', 'color', { required: true }), field('note', 'line', { clear: true })], []]);
  assert.deepEqual([acts.update.fields.some(x => x.required), acts.update.some, acts.delete.danger], [false, true, true]);
  const { ['label get']: _, ...few } = LABELS;
  assert.deepEqual((await board({}, { ...few, 'label update': ['<id>', 'Update a label', 'name string   Name'] }).info('labels')).acts.update.fields.map(x => x.name), ['name']);
});

test('each change of a label is one command and brings the label back', async () => {
  const f = board({ 'label create': label(FRESH, { name: '回归', usage_count: 0 }), 'label update': label(LOOK, { color: '#000000' }), 'label delete': { id: LOOK, deleted: true } });
  const act = async (name, p) => { const out = await f.act('labels', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); return { ...out, sent: sent(f) }; };
  const made = await act('create', { values: { name: '回归', color: '#B0567A', note: '又坏了的' } });
  assert.deepEqual([made.id, made.read, made.record, made.sent], [FRESH, 'open', { id: FRESH, name: '回归', color: '#5b7fd6', note: '看得见的改动', count: 0 }, [['label', 'create', '--name=回归', '--color=#b0567a', '--description=又坏了的']]]);
  const updated = await act('update', { id: LOOK, values: { color: '#000000', note: '' } });
  assert.deepEqual([updated.id, updated.record.color, updated.sent], [LOOK, '#000000', [['label', 'update', LOOK, '--color=#000000', '--description=']]]);
  assert.deepEqual(await act('delete', { id: LOOK }), { ok: true, id: LOOK, sent: [['label', 'delete', LOOK]] });
  for (const [name, p] of [['create', { values: { name: '回归' } }], ['create', { values: { name: '回归', color: 'red' } }], ['create', { values: { name: '回归', color: '#000000', '--resource-type': 'skill' } }], ['update', { id: LOOK, values: {} }],
    ['update', { id: LOOK, values: { name: '' } }], ['delete', {}]]) assert.deepEqual(await f.act('labels', name, p), fail('INVALID_PARAMS'), name + JSON.stringify(p));
  assert.equal(f.took().online.length, 0);
  f.answers['label create'] = said(1, 'Request conflict: a label with this name already exists');
  assert.deepEqual(await f.act('labels', 'create', { values: { name: '体验', color: '#000000' } }), fail('TAKEN'));
  f.answers['label delete'] = Object.assign(new Error(), { code: 'TIMEOUT' });
  assert.deepEqual(await f.act('labels', 'delete', { id: LOOK }), fail('EDIT_UNCERTAIN'));
});
