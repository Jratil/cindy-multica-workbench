// The area of metadata, the plain values agents keep with an issue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id } from './fixtures/area-cli.js';
import { METADATA } from './fixtures/area-help.js';

const ISSUE = id(10);
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const board = (list = {}, more = {}) => stand({ commands: METADATA, ...more, answers: { 'issue metadata list': list } });
const sent = f => f.took().online.map(args => args.slice(0, -2));

test('each value is a row under its key, as text and with its kind', async () => {
  const f = board({ checked: true, pr_number: 7, pr_url: 'https://git.example.test/lab/web/pull/7', ratio: 0.5, waiting_on: '设计稿' });
  assert.deepEqual(await f.read('metadata', 'list', { id: ISSUE }), { ok: true, total: 5, rows: [{ id: 'checked', key: 'checked', value: 'true', kind: 'bool' }, { id: 'pr_number', key: 'pr_number', value: '7', kind: 'number' },
    { id: 'pr_url', key: 'pr_url', value: 'https://git.example.test/lab/web/pull/7', kind: 'string' }, { id: 'ratio', key: 'ratio', value: '0.5', kind: 'number' }, { id: 'waiting_on', key: 'waiting_on', value: '设计稿', kind: 'string' }] });
  assert.deepEqual(sent(f), [['issue', 'metadata', 'list', ISSUE]]);
  assert.deepEqual(await board({}).read('metadata', 'list', { id: ISSUE }), { ok: true, rows: [], total: 0 });
});

test('names that mean something in other answers are only names here', async () => {
  const odd = { __proto__x: 'a', constructor: 'b', deleted: true, has_more: true, id: 'c', next_cursor: 'd', total: 41, workspace_id: 'e' };
  const { rows, total, cut } = await board(said(0, '', JSON.stringify(odd).replace('__proto__x', '__proto__'))).read('metadata', 'list', { id: ISSUE });
  assert.deepEqual([rows.map(x => x.key), total, cut], [['__proto__', 'constructor', 'deleted', 'has_more', 'id', 'next_cursor', 'total', 'workspace_id'], 8, undefined]);
  assert.deepEqual([rows[6].value, rows[2].kind], ['41', 'bool']);
});

test('a secret is named and not shown, and what is not shown as it is says so', async () => {
  const f = board({ api_token: 'sample-1', sortKey: 'd', deployKey: 'sample-5', 'signing.key': 'sample-2', dbPassword: 'sample-3', tokens_used: 1200, monkey: 'x', log: '用 password: sample-4 登录', long: 'x'.repeat(2001), steps: '一\n二', plain: ' ok ' });
  const { rows } = await f.read('metadata', 'list', { id: ISSUE }), row = key => { const { value, hidden } = rows.find(x => x.key === key); return [value, hidden]; };
  for (const key of ['api_token', 'signing.key', 'dbPassword', 'deployKey']) assert.deepEqual(row(key), ['', ['value']], key);
  assert.equal(/sample-/.test(JSON.stringify(rows)), false);
  assert.deepEqual([row('tokens_used'), row('monkey'), row('sortKey')], [['1200', undefined], ['x', undefined], ['d', undefined]]);
  assert.deepEqual([row('log'), row('steps'), row('plain'), row('long')[0].length, row('long')[1]], [['用 … 登录', ['value']], ['一 二', ['value']], ['ok', undefined], 2000, ['value']]);
  const mixed = await board({ list: [1], none: null, nested: { a: 1 }, ok: '好' }).read('metadata', 'list', { id: ISSUE });
  assert.deepEqual(mixed.rows.map(x => x.key), ['ok']);
  for (const answer of [null, [], 'x', 3]) assert.deepEqual(await board(said(0, '', JSON.stringify(answer))).read('metadata', 'list', { id: ISSUE }), fail('SCHEMA_UNKNOWN'), JSON.stringify(answer));
});

test('setting a value answers with all of them, and its kind is said where it matters', async () => {
  const f = board();
  f.answers['issue metadata set'] = { count: '42', waiting_on: 'review' };
  const set = async values => { const out = await f.act('metadata', 'set', { id: ISSUE, values }); assert.deepEqual([out.ok, out.id, out.read, out.total], [true, ISSUE, 'list', 2], JSON.stringify(out)); return sent(f); };
  assert.deepEqual(await set({ key: 'waiting_on', value: 'review' }), [['issue', 'metadata', 'set', ISSUE, '--key=waiting_on', '--value=review']]);
  assert.deepEqual(await set({ key: 'count', value: '42', kind: 'string' }), [['issue', 'metadata', 'set', ISSUE, '--key=count', '--value=42', '--type=string']]);
  assert.deepEqual(await set({ key: 'note', value: '-x --type=bool' }), [['issue', 'metadata', 'set', ISSUE, '--key=note', '--value=-x --type=bool']]);
  for (const values of [{ key: 'a' }, { value: 'b' }, { key: '', value: 'b' }, { key: 'a', value: '' }, { key: 'a', value: 7 }, { key: 'a', value: 'b\nc' }, { key: 'a', value: 'b', kind: 'boolean' }, { key: 'x'.repeat(65), value: 'b' }]) {
    assert.deepEqual(await f.act('metadata', 'set', { id: ISSUE, values }), fail('INVALID_PARAMS'), JSON.stringify(values));
  }
  assert.equal(f.took().online.length, 0);
  // The answer of a program that prints nothing of use leaves the page to ask itself.
  f.answers['issue metadata set'] = said(0, '', 'null');
  assert.deepEqual(await f.act('metadata', 'set', { id: ISSUE, values: { key: 'a', value: 'b' } }), { ok: true, id: ISSUE });
});

test('after a value is removed the others are read, whatever the command prints', async () => {
  const f = board({ waiting_on: 'review' });
  // What it prints when it cannot read the rest looks like a value named "deleted".
  for (const answer of [{ waiting_on: 'review' }, { deleted: true }]) {
    f.answers['issue metadata delete'] = answer;
    const { rows, read } = await f.act('metadata', 'remove', { id: ISSUE, values: { key: 'count' } });
    assert.deepEqual([read, rows.map(x => x.key), sent(f)], ['list', ['waiting_on'], [['issue', 'metadata', 'delete', ISSUE, '--key=count'], ['issue', 'metadata', 'list', ISSUE]]]);
  }
  assert.deepEqual(await f.act('metadata', 'remove', { id: ISSUE, values: {} }), fail('INVALID_PARAMS'));
});

test('the program and the board turn a value down in their own words', async () => {
  const f = board(), set = async answer => { f.answers['issue metadata set'] = answer; return f.act('metadata', 'set', { id: ISSUE, values: { key: 'count', value: '很多', kind: 'number' } }); };
  assert.deepEqual(await set(said(1, 'value "很多" is not a valid number')), fail('REFUSED', 'value "很多" is not a valid number'));
  assert.deepEqual(await set(said(5, 'Invalid request: metadata cannot exceed 50 keys')), fail('REFUSED', 'metadata cannot exceed 50 keys'));
  assert.deepEqual(await set(said(2, 'Request timed out')), fail('EDIT_UNCERTAIN'));
});

test('what a program offers for metadata', async () => {
  const { reads, acts, more } = await board().info('metadata');
  assert.deepEqual([reads, Object.keys(acts), acts.set.fields.map(x => x.name + (x.required ? '*' : '')), acts.set.extra, acts.remove.danger, more], [['list'], ['set', 'remove'], ['key*', 'value*', 'kind'], [], undefined, []]);
  const { ['issue metadata delete']: _, ...commands } = METADATA;
  const less = await board({}, { commands: { ...commands, 'issue metadata set': commands['issue metadata set'].filter(x => !x.startsWith('type')) } }).info('metadata');
  assert.deepEqual([Object.keys(less.acts), less.acts.set.fields.map(x => x.name)], [['set'], ['key', 'value']]);
});
