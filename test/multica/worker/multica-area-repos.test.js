// The area of repositories, each named by its address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id } from './fixtures/area-cli.js';
import { REPOS } from './fixtures/area-help.js';

const WEB = 'https://git.example.test/lab/web', APP = 'git@git.example.test:lab/app.git';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const LIST = [{ url: WEB, description: '网页端' }, { url: APP, sparse_paths: ['apps/ios'] }];
const board = (answers = {}, commands = REPOS) => stand({ commands, answers: { 'repo list': LIST, ...answers } });
const sent = f => f.took().online.map(args => args.slice(0, -2));

test('each repository is named by its address, one with a sign-in in it is shown without and cannot be named', async () => {
  const f = board({ 'repo list': [...LIST, { url: 'https://moss:key@git.example.test/lab/old', description: '旧的' }, { url: 'x'.repeat(501) }, { url: '--all' }, { description: '没有地址' }] });
  const { rows } = await f.read('repos', 'list');
  assert.deepEqual(rows.slice(0, 3), [{ id: WEB, url: WEB, note: '网页端' }, { id: APP, url: APP, note: '' }, { id: '', url: 'https://…@git.example.test/lab/old', note: '旧的' }]);
  assert.deepEqual([rows.length, rows.slice(3).map(x => x.id), JSON.stringify(rows).includes('key')], [5, ['', ''], false]);
  assert.deepEqual(sent(f), [['repo', 'list']]);
});

test('what the official program offers for repositories: nothing for a folder of this computer', async () => {
  const f = board(), { reads, acts, more } = await f.info('repos');
  assert.deepEqual([reads, Object.keys(acts), more, acts.remove.danger], [['list'], ['add', 'remove'], [], true]);
  assert.deepEqual([acts.add.fields, acts.add.extra.map(x => x.flag)], [[{ name: 'url', kind: 'line', required: true }, { name: 'note', kind: 'line', clear: true }], ['--sparse-paths', '--clear-sparse-paths']]);
  assert.equal(f.took().help.includes('repo checkout'), false);
});

test('adding and removing one answers with the list as it is now', async () => {
  const f = board({ 'repo add': { workspace_id: id(2), added: [LIST[1]], updated: [], repos: LIST }, 'repo remove': { workspace_id: id(2), removed: [LIST[0]], repos: [LIST[1]] } });
  const act = async (name, p) => { const out = await f.act('repos', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); return { ...out, sent: sent(f) }; };
  const added = await act('add', { values: { url: APP, note: '手机端', '--sparse-paths': ['apps/ios'] } });
  assert.deepEqual([added.read, added.rows.length, added.total, added.sent], ['list', 2, 2, [['repo', 'add', '--url=' + APP, '--description=手机端', '--sparse-paths=apps/ios']]]);
  const removed = await act('remove', { id: WEB });
  assert.deepEqual([removed.id, removed.rows, removed.sent], [WEB, [{ id: APP, url: APP, note: '' }], [['repo', 'remove', WEB]]]);
  for (const [name, p] of [['add', { values: {} }], ['add', { values: { url: '' } }], ['add', { values: { url: 'a\nb' } }], ['remove', {}], ['remove', { id: '' }], ['remove', { id: '--url=x' }], ['remove', { id: 'x'.repeat(501) }]]) {
    assert.deepEqual(await f.act('repos', name, p), fail('INVALID_PARAMS'), name + JSON.stringify(p).slice(0, 60));
  }
  assert.equal(f.took().online.length, 0);
  f.answers['repo remove'] = said(1, 'repository not found in workspace registry: ' + WEB);
  assert.deepEqual(await f.act('repos', 'remove', { id: WEB }), fail('GONE'));
  f.answers['repo add'] = said(2, 'Request timed out');
  assert.deepEqual(await f.act('repos', 'add', { values: { url: WEB } }), fail('EDIT_UNCERTAIN'));
  f.answers['repo add'] = said(3, 'You do not have permission to access this resource.');
  assert.deepEqual(await f.act('repos', 'add', { values: { url: WEB } }), fail('NOT_ALLOWED'));
});
