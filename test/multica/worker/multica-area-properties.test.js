// The area of custom fields.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, WORKSPACE } from './fixtures/area-cli.js';
import { PROPERTIES } from './fixtures/area-help.js';

const [LEVEL, LINKS, OLD, HIGH, LOW] = [40, 41, 42, 50, 51].map(id);
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const property = (n, more = {}) => ({ id: n, name: '严重程度', type: 'select', description: '有多急', icon: 'flag', config: { options: [{ id: HIGH, name: '高', color: '#EF4444' }, { id: LOW, name: '低', color: '' }] }, position: 1, archived: false, usage_count: 7,
  created_at: '2026-03-01T08:00:00Z', updated_at: '2026-03-01T08:00:00Z', ...more });
const LIST = [property(OLD, { name: '旧字段', type: 'text', config: {}, archived: true }), property(LEVEL), property(LINKS, { name: '链接', type: 'multi_url', description: '', icon: '', config: { options: null }, usage_count: 0 })];
const board = (answers = {}, commands = PROPERTIES) => stand({ commands, answers: { 'property list': LIST, 'property get': LIST[1], ...answers } });
const sent = f => f.took().online.map(args => args.slice(0, -2));
const SHOWN = { id: LEVEL, name: '严重程度', kind: 'select', note: '有多急', icon: 'flag', options: [{ id: HIGH, name: '高', color: '#ef4444' }, { id: LOW, name: '低', color: '' }], archived: false, count: 7 };

test('each field says what it holds and what there is to choose from, archived ones last', async () => {
  const f = board(), { rows, total } = await f.read('properties', 'list');
  assert.deepEqual([total, rows[0], rows.map(x => [x.name, x.kind, x.options.length, x.archived, x.count])], [3, SHOWN, [['严重程度', 'select', 2, false, 7], ['链接', 'multi_url', 0, false, 0], ['旧字段', 'text', 0, true, 7]]]);
  assert.deepEqual(sent(f), [['property', 'list', '--include-archived']]);
  assert.deepEqual((await f.read('properties', 'open', { id: LEVEL })).record, SHOWN);
  // Another spelling of being archived, a kind nobody knows here, and a board that does not count.
  f.answers['property list'] = { properties: [property(LEVEL, { type: 'rating', archived: undefined, archived_at: '2026-03-01T08:00:00Z', usage_count: undefined, workspace_id: WORKSPACE })] };
  const [row] = (await f.read('properties', 'list')).rows;
  assert.deepEqual([row.kind, row.archived, row.count], ['rating', true, null]);
});

test('what the official program offers for custom fields', async () => {
  const { reads, acts, more } = await board().info('properties'), names = act => act.fields.map(x => x.name + (x.required ? '!' : ''));
  assert.deepEqual([reads, Object.keys(acts), more], [['list', 'open'], ['create', 'update', 'archive', 'restore'], []]);
  assert.deepEqual([names(acts.create), names(acts.update)], [['name!', 'note', 'icon', 'options', 'kind!'], ['name', 'note', 'icon', 'options']], 'what a field holds is said once');
  assert.deepEqual(acts.create.fields.at(-1).values.length, 11);
  const { ['property unarchive']: _, ...older } = PROPERTIES;
  assert.deepEqual(Object.keys((await board({}, older).info('properties')).acts), ['create', 'update', 'archive']);
});

test('each change of a custom field is one command; options go one by one, with commas and colors as they are', async () => {
  const f = board({ 'property create': property(LEVEL), 'property update': property(LEVEL, { name: '急不急' }), 'property archive': property(LEVEL, { archived: true }), 'property unarchive': property(LEVEL) });
  const act = async (name, p) => { const out = await f.act('properties', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); return { ...out, sent: sent(f) }; };
  const made = await act('create', { values: { name: '严重程度', kind: 'select', note: '有多急', icon: 'flag', options: ['高:#ef4444', '中，低, 都行', '说 "不"'] } });
  assert.deepEqual([made.id, made.record, made.sent], [LEVEL, SHOWN,
    [['property', 'create', '--name=严重程度', '--description=有多急', '--icon=flag', '--option=高:#ef4444', '--option=中，低, 都行', '--option=说 "不"', '--type=select']]]);
  const updated = await act('update', { id: LEVEL, values: { name: '急不急', icon: '', options: ['高:#ef4444'] } });
  assert.deepEqual([updated.record.name, updated.sent], ['急不急', [['property', 'update', LEVEL, '--name=急不急', '--icon=', '--option=高:#ef4444']]]);
  assert.deepEqual([(await act('archive', { id: LEVEL })).record.archived, (await act('restore', { id: LEVEL })).sent], [true, [['property', 'unarchive', LEVEL]]]);
  for (const [name, p] of [['create', { values: { name: 'x' } }], ['create', { values: { name: 'x', kind: 'rating' } }], ['update', { id: LEVEL, values: { kind: 'text' } }], ['update', { id: LEVEL, values: { options: [] } }], ['update', { id: LEVEL, values: { options: ['高', '高'] } }],
    ['update', { id: LEVEL, values: { options: ['a\nb'] } }], ['archive', { id: '严重程度' }]]) assert.deepEqual(await f.act('properties', name, p), fail('INVALID_PARAMS'), name + JSON.stringify(p));
  assert.equal(f.took().online.length, 0);
  f.answers['property update'] = said(1, 'Request conflict: option "低" is in use by 3 issues');
  assert.deepEqual(await f.act('properties', 'update', { id: LEVEL, values: { options: ['高'] } }), fail('REFUSED', 'option "低" is in use by 3 issues'));
  f.answers['property archive'] = said(1, 'odd');
  assert.deepEqual(await f.act('properties', 'archive', { id: LEVEL }), fail('EDIT_UNCERTAIN'));
});
