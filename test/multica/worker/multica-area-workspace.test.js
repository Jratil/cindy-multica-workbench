// The area of the workspace itself, one record without a list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, WORKSPACE as SPACE, GONE } from './fixtures/area-cli.js';
import { WORKSPACE } from './fixtures/area-help.js';

const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const SHAPE = { id: SPACE, name: '小岛工作室', slug: 'island', description: '做应用的', context: '先看任务再动手。\n说中文。', issue_prefix: 'LAB', settings: { theme: 'x' }, repos: [{ url: 'https://git.example.test/lab/web' }], avatar_url: null,
  created_at: '2026-03-01T08:00:00Z', updated_at: '2026-03-02T08:00:00Z' };
const board = (answers = {}, commands = WORKSPACE) => stand({ commands, answers: { 'workspace get': SHAPE, ...answers } });
const sent = f => f.took().online.map(args => args.slice(0, -2));

test('the workspace is shown without the switches of its server, on both programs', async () => {
  const SHOWN = { id: SPACE, name: '小岛工作室', slug: 'island', prefix: 'LAB', note: '做应用的', context: '先看任务再动手。\n说中文。', created: '2026-03-01T08:00:00.000Z' };
  for (const more of [{ feature_flags: { docs: true } }, { features: { docs: true, workbench: false }, guests_welcome: true, lamp_mode: 'all', new_switch: false }]) {
    const f = board({ 'workspace get': { ...SHAPE, ...more } });
    assert.deepEqual((await f.read('workspace', 'open')).record, SHOWN);
    assert.deepEqual(sent(f), [['workspace', 'get']]);
  }
  // A field that says something about the workspace still closes the record.
  assert.deepEqual((await board({ 'workspace get': { ...SHAPE, region: '东岛' } }).read('workspace', 'open')).record.more, [{ name: 'region', value: '东岛' }]);
  const empty = (await board({ 'workspace get': { ...SHAPE, description: null, context: null } }).read('workspace', 'open')).record;
  assert.deepEqual([empty.note, empty.context], ['', '']);
});

test('another workspace than the connected one is never shown', async () => {
  assert.deepEqual(await board({ 'workspace get': { ...SHAPE, id: GONE } }).read('workspace', 'open'), fail('SCOPE_MISMATCH'));
  assert.deepEqual(await board({ 'workspace get': { ...SHAPE, id: undefined } }).read('workspace', 'open'), fail('SCOPE_MISMATCH'));
  assert.deepEqual(await board({ 'workspace get': [] }).read('workspace', 'open'), fail('GONE'));
});

test('what the official program offers for the workspace: the rest of its group has other places', async () => {
  const f = board(), { reads, acts, more } = await f.info('workspace');
  assert.deepEqual([reads, Object.keys(acts), more], [['open'], ['update'], []]);
  assert.deepEqual(acts.update, { fields: [{ name: 'name', kind: 'line', max: 120 }, { name: 'note', kind: 'text', clear: true }, { name: 'context', kind: 'text', clear: true }, { name: 'prefix', kind: 'line', max: 20 }], extra: [], some: true });
});

test('a change names the workspace it is for, sends one long text to standard input and brings the record back', async () => {
  const f = board({ 'workspace update': { ...SHAPE, name: '小岛' } });
  const act = async values => { const out = await f.act('workspace', 'update', { values }); assert.equal(out.ok, true, JSON.stringify(out)); return { ...out, call: f.calls.find(call => call.api && call.args.includes('update')), sent: sent(f) }; };
  const both = await act({ name: '小岛', note: '做应用的\n也做网页', context: '说中文。', prefix: 'ISL' });
  assert.deepEqual([both.read, both.record.name, both.call.stdin, both.call.args.slice(0, 2)], ['open', '小岛', '做应用的\n也做网页', ['--workspace-id', SPACE]]);
  assert.deepEqual(both.sent, [['workspace', 'update', '--name=小岛', '--description-stdin', '--context=说中文。', '--issue-prefix=ISL']]);
  const one = await act({ context: '说中文。' });
  assert.deepEqual([one.call.stdin, one.sent], ['说中文。', [['workspace', 'update', '--context-stdin']]]);
  assert.deepEqual((await act({ note: '' })).sent, [['workspace', 'update', '--description=']]);
  for (const p of [{}, { values: {} }, { values: { name: '' } }, { values: { prefix: '' } }, { values: { slug: 'x' } }, { id: SPACE, values: { name: 'x' } }]) assert.deepEqual(await f.act('workspace', 'update', p), fail('INVALID_PARAMS'), JSON.stringify(p));
  assert.equal(f.took().online.length, 0);
  f.answers['workspace update'] = { ...SHAPE, id: GONE };
  assert.deepEqual(await f.act('workspace', 'update', { values: { name: 'x' } }), { ok: true });
  f.answers['workspace update'] = said(3, 'You do not have permission to access this resource.');
  assert.deepEqual(await f.act('workspace', 'update', { values: { name: 'x' } }), fail('NOT_ALLOWED'));
  f.answers['workspace update'] = Object.assign(new Error(), { code: 'TIMEOUT' });
  assert.deepEqual(await f.act('workspace', 'update', { values: { name: 'x' } }), fail('EDIT_UNCERTAIN'));
});

test('a text arrives as it was written, also at a program that reads \\n in an option as a line break', async () => {
  const note = '文件在 C:\\new\\table\n第二行', decodes = 'decodes \\n, \\r, \\t, \\\\; pipe via stdin to keep them';
  const sentBy = async commands => { const f = board({ 'workspace update': SHAPE }, commands); assert.equal((await f.act('workspace', 'update', { values: { context: 'a\\tb', note } })).ok, true); return [f.calls.find(call => call.stdin !== undefined).stdin, sent(f)[0].at(-1)]; };
  assert.deepEqual(await sentBy(WORKSPACE), [note, '--context=a\\tb']);
  const older = WORKSPACE['workspace update'].map(x => /^(?:description|context) /.test(x) ? x + ' (' + decodes + ')' : x);
  assert.deepEqual(await sentBy({ ...WORKSPACE, 'workspace update': older }), [note, '--context=a\\\\tb'], 'standard input is taken as it is');
});

test('a text of the workspace that is not shown whole is named', async () => {
  const { record } = await board({ 'workspace get': { ...SHAPE, context: '登录用 password: hunter2' } }).read('workspace', 'open');
  assert.deepEqual([record.context, record.hidden], ['登录用 …', ['context']]);
});
