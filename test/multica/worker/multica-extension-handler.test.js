// The requests about extensions: what is refused before anything runs, what a finished command is reduced to, and the line they
// wait in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import handlerModule from '../../../plugin/node/multica/extensions/handler.cjs';
import { EXT_PRIVATE_FOLDERS, readExtension } from '../../../src/multica/extensions/format.js';
import { compile, onMac, temporary, withCompiler } from './fixtures/extension.js';

const { createExtensionHandler, PRIVATE } = handlerModule;
const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const refused = (reply, error) => assert.deepEqual(reply, { ok: false, error });
const secure = { host: 'gateway.example.test', port: 443, secure: true };
const valid = { command: 'devtool', hosts: [secure], folder: '~/.devtool', args: ['mr', 'list', '--json'] };

// A handler whose program is found and answers what the test says. `calls` are the runs it was asked for.
async function setUp(t, answer = async () => ({ stdout: '{}' }), options = {}) {
  const home = await temporary(t), calls = [];
  await fs.mkdir(path.join(home, '.local', 'bin'), { recursive: true });
  await fs.writeFile(path.join(home, '.local', 'bin', 'devtool'), 'stands for a program');
  const handler = createExtensionHandler({ home, platform: 'darwin', inspect: async () => {}, run: async (call) => {
    calls.push(call);
    return { code: 0, ms: 7, stdout: '', stderr: '', refused: [], ...await answer(call) };
  }, ...options });
  return { home, calls, handler, run: params => handler('extension/run', { ...valid, ...params }) };
}

test('a checked command is run as it was asked for, with the folder and file it means on this computer', async (t) => {
  const f = await setUp(t, async () => ({ stdout: '[{"iid":7}]', stderr: '', ms: 12, refused: ['telemetry.example.test'] }));
  const open = { host: 'plain.example.test', port: 8080, secure: false };
  assert.deepEqual(await f.run({ hosts: [secure, open], timeoutMs: 60000 }), { ok: true, code: 0, ms: 12, answer: [{ iid: 7 }], message: '', refused: ['telemetry.example.test'] });
  assert.deepEqual(f.calls, [{ executable: path.join(f.home, '.local/bin/devtool'), args: valid.args, hosts: [secure, open], folder: path.join(f.home, '.devtool'), home: f.home, timeoutMs: 60000 }]);
  await f.run({ hosts: [], folder: '' });
  assert.deepEqual([f.calls[1].hosts, f.calls[1].folder, f.calls[1].timeoutMs], [[], '', 20000]);
});

test('every field of a request is checked before anything runs', async (t) => {
  const f = await setUp(t);
  const host = more => ({ hosts: [{ ...secure, ...more }] });
  const bad = [
    { command: 'multica' }, { command: 'MULTICA' }, { command: '/bin/ls' }, { command: '../devtool' }, { command: '-v' }, { command: '' }, { command: 'dev tool' }, { command: undefined }, { command: ['devtool'] },
    host({ host: 'localhost' }), host({ host: 'app.localhost' }), host({ host: 'printer.local' }), host({ host: 'host.docker.internal' }), host({ host: '127.0.0.1' }), host({ host: '[::1]' }), host({ host: '2130706433' }),
    host({ host: 'gateway' }), host({ host: 'Gateway.example.test' }), host({ host: '*.example.test' }), host({ host: 'gateway.example.test.' }), host({ host: 'gateway..example.test' }), host({ host: 'gateway.example.test/x' }),
    host({ host: 'user@gateway.example.test' }), host({ host: 'gateway.example.test\n' }), host({ host: 'g\u00e4teway.example.test' }), host({ host: `${'a'.repeat(64)}.test` }), host({ host: null }),
    host({ port: 0 }), host({ port: 65536 }), host({ port: '443' }), host({ port: 1.5 }), host({ secure: 'yes' }), host({ secure: undefined }), host({ more: 1 }),
    { hosts: [null] }, { hosts: ['gateway.example.test'] }, { hosts: secure }, { hosts: undefined }, { hosts: [secure, { ...secure, secure: false }] },
    { hosts: Array.from({ length: 9 }, (_, i) => ({ ...secure, port: 443 + i })) },
    { args: [] }, { args: undefined }, { args: 'mr list' }, { args: ['--version'] }, { args: ['MR'] }, { args: ['mr list'] }, { args: ['mr', 1] }, { args: ['mr', null] }, { args: ['mr', 'a\nb'] }, { args: ['mr', 'a\0b'] }, { args: ['mr', 'a\u202eb'] },
    { args: ['mr', ['x']] }, { args: Array(257).fill('mr') }, { args: ['mr', 'x'.repeat(64 * 1024)] },
    { timeoutMs: 0 }, { timeoutMs: 60001 }, { timeoutMs: 1.5 }, { timeoutMs: '20000' }, { timeoutMs: null },
    { folder: '~/.ssh' }, { folder: '~/devtool' }, { env: { PATH: '/' } }, { cwd: '/' }, { executable: '/bin/ls' },
  ];
  for (const params of bad) refused(await f.run(params), 'INVALID_PARAMS');
  for (const params of [undefined, null, [], 'x', JSON.parse('{"__proto__":{}}')]) refused(await f.handler('extension/run', params), 'INVALID_PARAMS');
  for (const method of ['extension/', 'extension/other', 'extension/constructor', 'extension/__proto__', 'extension', 'multica/run', undefined, 7]) refused(await f.handler(method, valid), 'UNSUPPORTED');
  assert.deepEqual(f.calls, []);
  assert.equal((await f.run({ args: ['a', '', ' ', '-x', '--title=任务 "x" $HOME'] })).ok, true);
});

test('what an extension file may declare is what the worker accepts, private folders are refused by both', async (t) => {
  const f = await setUp(t);
  const read = (program) => {
    const { ok, ext } = readExtension(JSON.stringify({ multica: 1, key: 'sample', name: 'Sample', version: '1.0.0', programs: { dev: program },
      cards: [{ key: 'one', name: 'One', run: ['dev', 'mr'], show: { title: '{title}' } }] }));
    return ok && ext.programs[0];
  };
  for (const program of [{ command: 'devtool' }, { command: 'Dev_tool-2.x', folder: '~/.dev_tool-2.x' }, { command: 'devtool', folder: '~/.DevTool', hosts: ['gateway.example.test', 'http://plain.example.test',
    'https://other.example.test:8443', 'http://gateway.example.test:8080', 'a-b.c1.example-2.test:1', 'plain.example.test:65535'] }]) {
    const { command, hosts, folder } = read(program);
    assert.equal((await f.run({ command: 'devtool', hosts, folder })).ok, true, JSON.stringify(program));
    refused(await f.run({ command: command + '-absent', hosts, folder }), 'PROGRAM_MISSING');
  }
  for (const folder of ['.ssh', '.gnupg', '.aws', '.azure', '.kube', '.docker', '.config', '.local', '.cache', '.multica', '.claude', '.codex', '.gitconfig', '.netrc', '.npmrc', '.zshrc',
    '.zsh_history', '.bash_history', '.Trash', '.cindy', '.password-store', '.SSH']) {
    assert.equal(read({ command: 'devtool', folder: '~/' + folder }), false, folder);
    refused(await f.run({ folder: '~/' + folder }), 'INVALID_PARAMS');
  }
});

test('an answer is JSON or the start of a text, and too much of either is refused', async (t) => {
  let output = '';
  const f = await setUp(t, async () => ({ stdout: output }));
  const ask = async (stdout) => {
    output = stdout;
    const { ok, error, answer, text } = await f.run();
    return ok ? { ...(answer !== undefined && { answer }), ...(text !== undefined && { text }) } : error;
  };
  for (const [stdout, reply] of [
    [' {"a": 1}\n', { answer: { a: 1 } }], ['[]', { answer: [] }], ['null', { answer: null }], ['12.5\n', { answer: 12.5 }], ['"done"', { answer: 'done' }],
    ['', {}], ['\n \n', {}], ['two\nlines\n', { text: 'two\nlines' }], ['{"a": 1}\n{"a": 2}\n', { text: '{"a": 1}\n{"a": 2}' }], ['{"a": ', { text: '{"a":' }],
    ['\x1b[1mbold\x1b[0m\tand\x07 \x1b]8;;https://example.test\x1b\\link\x1b]8;;\x1b\\\r\n\u202eback', { text: 'bold and link\nback' }],
    ['工'.repeat(3000), { text: '工'.repeat(1999) + '…' }], ['x'.repeat(1998) + '😀😀', { text: 'x'.repeat(1998) + '…' }],
  ]) assert.deepEqual(await ask(stdout), reply, stdout.slice(0, 40));
  // Large ones are compared by their size: printed line by line, a difference would not fit into memory.
  const size = (reply) => typeof reply === 'string' ? reply :
    Object.entries(reply).map(([name, v]) => `${name} ${typeof v === 'string' ? v.length : Array.isArray(v) ? 'list' : typeof v}`).join();
  // Deeper than anything a card can name.
  assert.equal(size(await ask('['.repeat(200000) + ']'.repeat(200000))), 'text 2000');
  // Small on the way in, too large as a reply: every number is written out.
  assert.equal(size(await ask('[' + '1e20,'.repeat(100000) + '1]')), 'TOO_LARGE');
  assert.equal(size(await ask(JSON.stringify('x'.repeat(690 * 1024)))), 'answer ' + 690 * 1024);
});

test('the last words of a command are one readable line, without colours and tokens', async (t) => {
  let result = {};
  const f = await setUp(t, async () => result);
  const say = async (stderr, stdout = '', code = 1) => {
    result = { stderr, stdout, code };
    return (await f.run()).message;
  };
  for (const [stderr, stdout, code, message] of [
    ['starting\nall good\n', '', 0, 'all good'], ['', 'one\ntwo\n\n---\n', 0, 'two'], [' \n', 'from stdout', 1, 'from stdout'], ['', '', 1, ''], ['', '{"id":1}', 0, ''],
    ['warned', '{"id":1}', 0, 'warned'], ['', '{"message":"Pipeline 12 started"}', 0, 'Pipeline 12 started'], ['', '[{"message":"a commit"}]', 0, ''],
    ['\x1b[31mError:\x1b[0m  no\tsuch\u200e branch\x07\n', '', 1, 'Error: no such branch'], ['10%\r50%\r100% done', '', 0, '100% done'],
    ['Error: required flag(s) "env" not set\nUsage:\n  devtool ci run [flags]\n\nFlags:\n  -h, --help   help for run\n', '', 1, 'Error: required flag(s) "env" not set'],
    ['Error: first\nError: second\nsee the docs', '', 1, 'Error: second'], ['错误：没有权限\n用法：devtool mr', '', 1, '错误：没有权限'], ['Error: only a warning\nfinished', '', 0, 'finished'],
    ['{\n  "error": {\n    "code": 401,\n    "message": "not signed in"\n  }\n}\n', '', 1, 'not signed in'], ['{"level":"info"}\n{"level":"error","msg":"no access"}', '', 1, 'no access'],
    ['', '{"code": 401,\n "status": "denied"}', 1, '{"code": 401, "status": "denied"}'], ['', '{"errors":[{"detail":"unknown branch"}]}', 1, 'unknown branch'],
    ['x'.repeat(400), '', 1, 'x'.repeat(299) + '…'],
  ]) assert.equal(await say(stderr, stdout, code), message);

  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl_x-1';
  for (const [line, message] of [
    ['token: abc123', 'token: …'], ['access_token=abc123&next=1', 'access_token=…&next=1'], ['sent {"access_token":"abc 123","id":4}', 'sent {"access_token":…,"id":4}'],
    ['Authorization: Bearer abc123 was refused', 'Authorization: … was refused'], ['got "authorization": "Basic YWJjOjEyMw=="', 'got "authorization": "…"'], ['bearer abc123, expired', 'bearer …, expired'],
    ['GET https://me:hunter2@git.example.test/x failed', 'GET https://…@git.example.test/x failed'], ['ran with --token abc123 --env test', 'ran with --token … --env test'],
    ['API_KEY=abc123', 'API_KEY=…'], ["password = 'two words'", 'password = …'], [`saw ${jwt} here`, 'saw … here'], ['key glpat-abcDEF123456789 is wrong', 'key … is wrong'],
    ['used 0123456789abcdef0123456789abcdef', 'used …'], ['ghp_' + 'a1'.repeat(18), '…'],
    ['token expired', 'token expired'], ['the bearer token is missing', 'the bearer token is missing'], ['no secret found', 'no secret found'],
    ['merged feature/DEV-1234-add-export-to-spreadsheet', 'merged feature/DEV-1234-add-export-to-spreadsheet'], ['issue 00000000-0000-4000-8000-000000000001', 'issue 00000000-0000-4000-8000-000000000001'],
    ['see https://gateway.example.test/team/app/-/merge_requests/1234', 'see https://gateway.example.test/team/app/-/merge_requests/1234'],
  ]) {
    assert.equal(await say(line), message);
    result = { stdout: 'note\n' + line, stderr: '' };
    assert.equal((await f.run()).text, 'note\n' + message);
  }
});

test('text made to slow the cleaning down does not', async (t) => {
  let stdout = '';
  const f = await setUp(t, async () => ({ stdout, code: 1 }));
  const started = Date.now();
  for (const piece of ['a', '-', '--', 'a.', 'a://', 'token', 'token ', 'token: "', '-key ', 'sk-', 'eyJ', 'authorization ', 'bearer ', '\x1b]', '\x1b[1', '1a', ' ', 'devtool ', '`devtool a ', '{"a":', '工']) {
    stdout = piece.repeat(Math.floor(690 * 1024 / Buffer.byteLength(piece)));
    assert.equal((await f.run()).ok, true, piece);
  }
  assert.ok(Date.now() - started < 8000, `${Date.now() - started} ms`);
});

test('a failed command names how to sign in, in plain words and for this program only', async (t) => {
  let result = {};
  const f = await setUp(t, async () => result);
  const login = async (stderr, more) => {
    result = { stderr, code: 1, ...more };
    return (await f.run()).login;
  };
  for (const [stderr, command] of [
    ['Not signed in. Run `devtool auth login` first.', 'devtool auth login'], ['please run: devtool login', 'devtool login'], ["use '/usr/local/bin/devtool sso login --web'", 'devtool sso login'],
    ['\x1b[1mdevtool\x1b[0m auth  login', 'devtool auth login'], ['请先执行 devtool auth login 登录', 'devtool auth login'], ['请执行「devtool workspace sign-in」', 'devtool workspace sign-in'],
    ['run "$ devtool account user login"', 'devtool account user login'], ['{"error":"run `devtool auth login`"}', 'devtool auth login'],
    ['devtool requires you to login', undefined], ['devtool needs a login', undefined], ['run othertool auth login', undefined], ['run my-devtool login', undefined], ['devtool auth loginx', undefined], ['devtool auth\nlogin', undefined],
    ['devtool auth status', undefined], ['`devtool auth; rm -rf x login`', undefined], ['devtool --token abc login', undefined], ['no login', undefined],
  ]) assert.equal(await login(stderr), command, stderr);
  assert.equal(await login('', { stdout: 'run devtool auth login' }), 'devtool auth login');
  assert.equal(await login('run devtool auth login', { code: 0 }), undefined);
  const dotted = await setUp(t, async () => ({ stderr: 'run devXtool login or dev.tool login', code: 1 }));
  await fs.writeFile(path.join(dotted.home, '.local', 'bin', 'dev.tool'), '');
  assert.equal((await dotted.run({ command: 'dev.tool' })).login, 'dev.tool login');
});

test('failures keep their name and nothing else gets out', async (t) => {
  let code = '';
  const f = await setUp(t, async () => { throw Object.assign(new Error('/Users/sample/secret'), { code }); });
  for (code of ['TIMEOUT', 'TOO_LARGE', 'PROGRAM_UNSUPPORTED', 'UNSUPPORTED']) refused(await f.run(), code);
  for (code of ['EACCES', undefined, 'constructor']) refused(await f.run(), 'UNKNOWN');
  const unchecked = await setUp(t, undefined, { inspect: async () => { throw new Error('/Users/sample/secret'); } });
  refused(await unchecked.run(), 'PROGRAM_UNSUPPORTED');
  assert.deepEqual(unchecked.calls, []);
  const elsewhere = await setUp(t, undefined, { platform: 'linux' });
  for (const [method, params] of [['run', valid], ['files', { directories: [] }], ['programs', { commands: [] }]]) refused(await elsewhere.handler('extension/' + method, params), 'UNSUPPORTED');
  assert.deepEqual(elsewhere.calls, []);
});

test('requests wait in line in their order, twelve at most, and one that fails does not hold up the next', async (t) => {
  const log = [], gates = [];
  let running = 0;
  const f = await setUp(t, async ({ args }) => {
    assert.equal(++running, 1, 'one at a time');
    log.push(args[1]);
    await new Promise(resolve => gates.push(resolve));
    running--;
    if (args[1] === '1') throw new Error('went wrong');
    return { stdout: args[1] };
  });
  // Until the next command has begun, however busy the computer is.
  const turn = async () => { while (!gates.length) await new Promise(resolve => setTimeout(resolve, 2)); };
  const all = Array.from({ length: 13 }, (_, i) => f.run({ args: ['n', String(i)] }));
  await turn();
  assert.deepEqual(log, ['0']);
  refused(await f.run({ args: ['n', 'more'] }), 'BUSY');
  refused(await f.handler('extension/files', { directories: [] }), 'BUSY');
  gates.shift()();
  assert.equal((await all[0]).answer, 0);
  const late = f.handler('extension/programs', { commands: ['devtool'] });
  for (let i = 1; i < 13; i++) {
    await turn();
    gates.shift()();
  }
  const replies = await Promise.all(all);
  refused(replies[1], 'UNKNOWN');
  assert.deepEqual(replies.filter(r => r.ok).map(r => r.answer), [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(log, Array.from({ length: 13 }, (_, i) => String(i)));
  assert.equal((await late).programs.devtool.state, 'ok');
});

test('a command whose turn comes too late is not run any more', async (t) => {
  let now = 1000, release;
  const f = await setUp(t, async ({ args }) => {
    if (args[1] === 'slow') await new Promise(resolve => { release = resolve; });
    return {};
  }, { now: () => now });
  const slow = f.run({ args: ['n', 'slow'] }), waiting = f.run({ args: ['n', 'waiting'] });
  while (!release) await new Promise(resolve => setTimeout(resolve, 5));
  now += 45001;
  release();
  assert.equal((await slow).ok, true);
  refused(await waiting, 'BUSY');
  assert.deepEqual(f.calls.map(call => call.args[1]), ['slow']);
  assert.equal((await f.run({ args: ['n', 'next'] })).ok, true);
});

// The worker as Cindy starts it, with a temporary home folder: one JSON message in each line, both ways.
async function worker(t, home) {
  const child = spawn(process.execPath, [path.join(ROOT, 'plugin/node/worker.cjs')], { env: { HOME: home, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => child.kill('SIGKILL'));
  const waiting = new Map(), order = [];
  readline.createInterface({ input: child.stdout }).on('line', (text) => {
    const { id, result, error } = JSON.parse(text);
    order.push(id);
    waiting.get(id)?.(result || error);
  });
  return { order, ask: (id, method, params) => new Promise((resolve) => {
    waiting.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  }) };
}

test('in the worker, extensions are served next to a board request, whose own guard stays', withCompiler, async (t) => {
  const home = await temporary(t), cli = path.join(home, 'cli');
  await fs.mkdir(path.join(home, '.multica', 'extensions'), { recursive: true });
  await fs.writeFile(path.join(home, '.multica', 'extensions', 'a.multica.json'), '{}');
  await compile(path.join(home, '.local', 'bin', 'devtool'));
  await fs.mkdir(cli);
  // Stands for the board's CLI: it is busy with its help until it is let go.
  await fs.copyFile(path.join(home, '.local', 'bin', 'devtool'), path.join(cli, 'multica'));
  const fingerprint = createHash('sha256').update(await fs.readFile(path.join(cli, 'multica'))).digest('hex');
  const { ask, order } = await worker(t, home);
  // The system looks at a new program the first time it runs, which can take longer than the worker waits for help.
  assert.equal((await ask('first', 'extension/run', { command: 'devtool', hosts: [], folder: '', args: ['do', 'say', 'x'] })).ok, true);
  const board = ask('board', 'multica/probe', { directory: cli, fingerprint });
  const second = ask('second', 'multica/list', {});
  const files = ask('files', 'extension/files', { directories: [] });
  const run = ask('run', 'extension/run', { command: 'devtool', hosts: [], folder: '~/.devtool', args: ['do', 'mkdir', path.join(home, '.devtool'), 'write', path.join(home, '.devtool', 'x'), 'read', path.join(home, '.local', 'bin')] });
  refused(await second, 'BUSY');
  assert.deepEqual((await files).files.map(file => file.name), ['a.multica.json']);
  const reply = await run;
  assert.deepEqual({ ...reply, ms: 0 }, { ok: true, code: 0, ms: 0, text: 'ok\nok\nnot permitted', message: 'not permitted', refused: [] });
  await fs.writeFile(path.join(cli, 'multica.go'), '');
  assert.equal((await board).ok, false, 'no CLI at all');
  assert.deepEqual(order, ['first', 'second', 'files', 'run', 'board']);
  refused(await ask('other', 'extension/other', {}), 'UNSUPPORTED');
  refused(await ask('unknown', 'extensions/files', {}), 'UNSUPPORTED');
});

test('in the worker, an extension that asks for the CLI or for another folder gets neither', onMac, async (t) => {
  const { ask } = await worker(t, await temporary(t));
  refused(await ask(1, 'extension/run', { ...valid, command: 'multica' }), 'INVALID_PARAMS');
  refused(await ask(2, 'extension/run', { ...valid, folder: '~/.multica' }), 'INVALID_PARAMS');
  refused(await ask(3, 'extension/run', { ...valid, command: 'devtool-absent' }), 'PROGRAM_MISSING');
});

test('the file and the worker refuse the same folders, so nobody approves one that then fails', () => {
  const file = (folder) => JSON.stringify({ multica: 1, key: 'devtools', name: 'x', version: '1.0.0', programs: { dev: { command: 'devtool', folder } },
    cards: [{ key: 'a', name: 'x', run: ['dev', 'list'], show: { key: '{id}' } }] });
  assert.equal(readExtension(file('~/.devtool')).ok, true);
  assert.deepEqual([...PRIVATE].filter(name => readExtension(file('~/' + name)).code !== 'FOLDER'), []);
  assert.deepEqual([...PRIVATE].sort(), EXT_PRIVATE_FOLDERS.map(name => '.' + name).sort());
});
