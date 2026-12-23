// The metadata of an issue, which an extension may take a value from: only what can go into a command as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import handlerModule from '../../../plugin/node/multica/handler.cjs';
import sections from '../../../plugin/node/multica/board/sections.cjs';
import { readRecord, standIn } from '../../../scripts/cli-facts.mjs';

const { metadata } = sections;
const official = standIn(readRecord());

test('plain values are kept as text, everything else is left out', () => {
  assert.deepEqual(metadata({ metadata: { dev: 'DEV-12', 'build number': 7, share: 0.5, done: true, open: false, 需求号: '任务-3', spaced: '  DEV-1 ' } }),
    { dev: 'DEV-12', 'build number': '7', share: '0.5', done: 'true', open: 'false', 需求号: '任务-3', spaced: 'DEV-1' });
  for (const value of ['', '  ', null, undefined, {}, ['DEV-1'], { name: 'DEV-1' }, NaN, Infinity, 'two\nlines', 'a\tb', 'back\u202ewards', 'x'.repeat(201),
    // A value that would be cleaned before it is shown is not the value any more.
    'token=abc', 'https://me:hunter2@git.example.test/']) assert.deepEqual(metadata({ metadata: { dev: value } }), {}, String(value));
  assert.deepEqual(metadata({ metadata: { dev: 'x'.repeat(200) } }), { dev: 'x'.repeat(200) });
  for (const row of [{}, { metadata: null }, { metadata: 'DEV-1' }, { metadata: ['DEV-1'] }]) assert.deepEqual(metadata(row), {});
});

test('private names are left out, and forty entries are the most', () => {
  const hidden = ['token', 'api_key', 'apiKey', 'password', 'session', 'userEmail', 'dev_id', 'pr url', '_dev', '密码', '__proto__', '', 'x'.repeat(81), 'two\nlines'];
  assert.deepEqual(metadata({ metadata: JSON.parse(JSON.stringify(Object.fromEntries(hidden.map(name => [name, 'DEV-1']))).replace('{', '{"__proto__":"DEV-1",')) }), {});
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['entry ' + i, i]));
  const kept = metadata({ metadata: { token: 'x', ...many } });
  assert.deepEqual([Object.keys(kept).length, kept['entry 0'], kept['entry 39']], [40, '0', '39']);
});

test('the detail of an issue brings its metadata, whole or in halves, and a check of its version does not', async () => {
  const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const scope = { directory: '/trusted/sample cli', fingerprint: '5'.repeat(64), api: 'https://api.example.test', profile: null, actorId: id(1), workspaceId: id(2) };
  const issue = { id: id(3), workspace_id: id(2), identifier: 'LAB-5', number: 5, title: '首页', status: 'todo', priority: 'high', assignee_id: id(1), assignee_type: 'member',
    updated_at: '2026-03-01T00:00:00Z', description: '', metadata: { dev: 'DEV-12', token: 'hidden', nested: { a: 1 } } };
  const answers = {
    'auth status': 'Server: https://api.example.test\nUser: 阿杏\nToken: sample', 'user profile get': { id: id(1), name: '阿杏' }, 'workspace list': [{ id: id(2), name: '小岛' }],
    'workspace member list': [{ user_id: id(1), name: '阿杏' }], 'issue get': issue, 'issue comment list': [], 'agent list': [], 'issue children': [], 'issue subscriber list': [], 'issue property list': [],
  };
  const handler = handlerModule.createHandler({
    inspectProgram: async () => ({ executable: scope.directory + '/multica', fingerprint: scope.fingerprint, verify: async () => {} }),
    runProgram: async ({ args, api }) => {
      if (!api) return official(args);
      const rest = args.slice(args[0] === '--workspace-id' ? 2 : 0).join(' ');
      const answer = answers[Object.keys(answers).find(name => rest === name || rest.startsWith(name + ' '))];
      assert.notEqual(answer, undefined, rest);
      return { code: 0, stdout: typeof answer === 'string' ? answer : JSON.stringify(answer), stderr: '' };
    },
  });
  const detail = more => handler('multica/detail', { ...scope, issueId: id(3), ...more });
  assert.deepEqual((await detail()).metadata, { dev: 'DEV-12' });
  const split = 'a'.repeat(32), first = await detail({ split });
  assert.deepEqual([first.ok, first.deferred, first.metadata], [true, true, { dev: 'DEV-12' }]);
  const second = await detail({ resume: split });
  assert.deepEqual([second.ok, second.metadata], [true, undefined]);
  const check = await detail({ comments: false });
  assert.deepEqual([check.ok, check.metadata], [true, undefined]);
  delete issue.metadata;
  assert.deepEqual((await detail()).metadata, {});
});
