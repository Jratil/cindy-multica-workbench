// Made-up files and a server on this computer: no account, no network and no installed CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { once } from 'node:events';
import isolation from '../../../plugin/node/shared/isolation.cjs';
import { system } from '../../../plugin/node/system/index.cjs';
import { execFileSync, spawn } from 'node:child_process';
import { alive, compile, inSandbox, listening, temporary, until, windows, withCompiler } from './fixtures/native.js';

const { openGate, profileFile, runProgram } = isolation;

test('profile selection rejects fallback paths, links and replacement during an operation', async (t) => {
  const home = await temporary(t, 'sample-profile-');
  const dir = path.join(home, '.multica', 'profiles', 'sample.local');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'config.json');
  await fs.writeFile(file, 'synthetic');
  const session = {};
  for (const name of ['', '.', '..', '--bad', 'another/dir', 'a\nb']) {
    await assert.rejects(profileFile(home, name, session), { code: 'INVALID_PARAMS' });
  }
  assert.equal(await profileFile(home, 'sample.local', session), file);
  await fs.rename(file, file + '.old');
  await fs.symlink(file + '.old', file);
  await assert.rejects(profileFile(home, 'sample.local', session), { code: 'AUTH_REQUIRED' });
  await fs.unlink(file);
  await fs.link(file + '.old', file);
  await assert.rejects(profileFile(home, 'sample.local', session), { code: 'AUTH_REQUIRED' });
  await fs.unlink(file);
  await fs.writeFile(file, 'changed');
  await assert.rejects(profileFile(home, 'sample.local', session), { code: 'ACTOR_CHANGED' });
  // A folder on the way that leads somewhere else.
  await fs.rename(dir, dir + '.real');
  await fs.symlink(dir + '.real', dir, 'junction');
  await assert.rejects(profileFile(home, 'sample.local', {}), { code: 'AUTH_REQUIRED' });
});

test('help runs without access to a profile, and oversized output is discarded', withCompiler, async (t) => {
  const executable = await compile(path.join(await temporary(t), 'devtool'));
  const run = (args, maxBytes) => runProgram({ executable, args, maxBytes, timeoutMs: 20000 });
  assert.deepEqual(await run(['do', 'args', '--help']), { code: 0, stdout: '[--help]\n', stderr: '' });
  await assert.rejects(run(['do', 'say', 'x']), { code: 'INVALID_PARAMS' });
  await assert.rejects(run(['do', 'args', '--help'], 3), { code: 'SCHEMA_UNKNOWN' });
  await assert.rejects(runProgram({ executable: 'relative', args: ['--help'] }), { code: 'INVALID_PARAMS' });
});

test('what the system could not start is told as such', async (t) => {
  t.mock.method(system, 'start', () => ({ child: { stdout: { on() {} }, stderr: { on() {} } }, ended: Promise.reject(new Error('spawn')), end() {} }));
  await assert.rejects(isolation.launch('/x', ['--help'], 20000, 100), { code: 'UNSUPPORTED' });
});

test('on a system without rules of its own nothing is looked for, read or started', () => {
  // A process of its own, which takes itself for one of Linux.
  const from = (file) => JSON.stringify(path.resolve(import.meta.dirname, '../../../plugin/node', file));
  const answers = execFileSync(process.execPath, ['-e', `Object.defineProperty(process, 'platform', { value: 'linux' });
    const { runProgram } = require(${from('shared/isolation.cjs')}), handle = require(${from('multica/handler.cjs')}).createHandler({ runProgram });
    const extension = require(${from('multica/extensions/handler.cjs')}).createExtensionHandler(), binary = { directory: '/x', fingerprint: '1'.repeat(64) };
    (async () => {
      const said = [];
      for (const [op, params] of [['locate', {}], ['inspect', { directory: '/x' }], ['probe', binary], ['cliScan', binary], ['project', { directory: '/x' }]]) said.push((await handle('multica/' + op, params)).error);
      said.push((await extension('extension/files', { directories: [] })).error, await runProgram({ executable: '/x', args: ['--help'] }).catch(({ code }) => code));
      process.stdout.write(said.join(' '));
    })();`], { encoding: 'utf8', windowsHide: true });
  assert.equal(answers, 'UNSUPPORTED UNSUPPORTED UNSUPPORTED UNSUPPORTED BRANCH_UNKNOWN UNSUPPORTED UNSUPPORTED');
});

test('the per-command tunnel only accepts authenticated CONNECT to the expected authority', async (t) => {
  for (const bad of ['http://board.invalid', 'https://user@board.invalid', 'https://board.invalid/path', 'https://board.invalid?query']) {
    await assert.rejects(openGate(bad), { code: 'INVALID_PARAMS' });
  }
  const upstream = net.createServer((socket) => socket.end('fixture'));
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => upstream.close());
  const authority = '127.0.0.1:' + upstream.address().port;
  const gate = await openGate('https://' + authority);
  t.after(() => gate.close());
  const url = new URL(gate.proxy);
  const auth = 'Basic ' + Buffer.from(url.username + ':' + url.password).toString('base64');
  const connect = (target, credential) => new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: gate.localPort, method: 'CONNECT', path: target, headers: { 'Proxy-Authorization': credential } });
    req.once('connect', (res, socket) => { socket.destroy(); resolve(res.statusCode); });
    req.once('error', reject);
    req.setTimeout(3000, () => req.destroy());
    req.end();
  });
  await assert.rejects(connect(authority, 'bad'));
  assert.equal(gate.verified(), false);
  assert.equal(await connect(authority, auth), 200);
  assert.equal(gate.verified(), true);
  await assert.rejects(connect(authority + '.invalid', auth));
  assert.equal(gate.verified(), false);
});

// A home folder with a sign-in that is none, and one server. `run` is a command of the CLI as the worker runs it.
async function signedIn(t) {
  const home = await temporary(t, 'sample-home-');
  await fs.mkdir(path.join(home, '.multica'));
  await fs.writeFile(path.join(home, '.multica', 'config.json'), '{}');
  t.mock.method(os, 'homedir', () => home);
  const executable = await compile(path.join(home, 'bin', 'devtool'));
  const authority = '127.0.0.1:' + await listening(t, net.createServer(socket => socket.on('error', () => {}).end('the board')));
  const run = (steps, more) => runProgram({ executable, args: ['do', ...steps], api: 'https://' + authority, profile: null, session: {}, timeoutMs: 20000, ...more });
  return { home, executable, authority, run };
}

test('an answer counts only when the command went through the tunnel, and nowhere else', withCompiler, async (t) => {
  const { authority, run } = await signedIn(t);
  assert.deepEqual(await run(['ask', 'CONNECT', authority]), { code: 0, stdout: '200 the board\n', stderr: '' });
  // It has an answer without having asked anybody, or it asked somebody else as well.
  await assert.rejects(run(['say', '[]']), { code: 'ROUTE_UNVERIFIED' });
  await assert.rejects(run(['ask', 'CONNECT', 'elsewhere.example.test:443']), { code: 'ROUTE_UNVERIFIED' });
  await assert.rejects(run(['ask', 'CONNECT', authority, 'ask', 'CONNECT', 'elsewhere.example.test:443']), { code: 'ROUTE_UNVERIFIED' });
  await assert.rejects(run(['ask', 'CONNECT', authority, 'ask', 'CONNECT', 'elsewhere.example.test:443'], { raw: true }), { code: 'ROUTE_REFUSED' });
  // The command page shows what a command says that needs no board.
  assert.equal((await run(['say', 'version 1'], { raw: true })).stdout, 'version 1');
});

test('arguments arrive one by one, never through a shell, and a text on standard input as it is', withCompiler, async (t) => {
  const { run, executable } = await signedIn(t);
  const args = ['two words', '$HOME', '%PATH%', '`id`', '; ls', '& dir', '--flag=a "b"', '\\"', 'C:\\a b\\', '\\\\', '', '*', '^', 'line\nbreak', '任务', '😀'];
  assert.equal((await run(['args', ...args], { raw: true })).stdout, args.map(arg => `[${arg}]`).join('') + '\n');
  const text = '第一行\n"two" \\ %PATH%\r\n' + 'x'.repeat(100000);
  const { stdout } = await isolation.launch(executable, ['do', 'echo'], 20000, 1 << 20, undefined, undefined, undefined, text);
  assert.equal(stdout === text, true);
});

test('a command that takes too long is ended', withCompiler, async (t) => {
  const { home, run, executable } = await signedIn(t), note = path.join(home, 'note');
  // In the sandbox it could not leave a note of its own, so on macOS the end is only seen by the time it took.
  const started = Date.now();
  await assert.rejects(run(windows ? ['pid', note, 'sleep', '60000'] : ['sleep', '60000'], { timeoutMs: 1500 }), { code: 'TIMEOUT' });
  assert.ok(Date.now() - started < 15000);
  if (windows) assert.ok(await until(async () => !alive(Number(await fs.readFile(note, 'utf8')))));
  await assert.rejects(isolation.launch(executable, ['do', 'flood', 'out', '300000'], 20000, 1000), { code: 'SCHEMA_UNKNOWN' });
});

test('the environment holds what the CLI needs and nothing of the worker', withCompiler, async (t) => {
  process.env.BOARD_SAMPLE_TOKEN = 'secret';
  t.after(() => { delete process.env.BOARD_SAMPLE_TOKEN; });
  const { home, executable, run } = await signedIn(t);
  const read = ({ stdout }) => Object.fromEntries(stdout.trim().split(/\r?\n/).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  const help = read(await runProgram({ executable, args: ['do', 'env', '--help'], timeoutMs: 20000 }));
  const online = read(await run(['env'], { raw: true }));
  const always = { LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8', NO_COLOR: '1' };
  const proxy = /^http:\/\/multica:[0-9a-f]{48}@127\.0\.0\.1:\d+$/;
  if (!windows) {
    const { HTTPS_PROXY, ...rest } = online;
    assert.deepEqual([help, rest], [{ HOME: '/var/empty', PATH: '/usr/bin:/bin', ...always }, { HOME: home, PATH: '/usr/bin:/bin', ...always }]);
    return assert.match(HTTPS_PROXY, proxy);
  }
  const root = process.env.SystemRoot, own = at => ({ USERPROFILE: at, HOMEDRIVE: at.slice(0, 2), HOMEPATH: at.slice(2) });
  // Windows adds these by itself when a program is started without them.
  const added = ['LOGONSERVER', 'SYSTEMDRIVE', 'USERDOMAIN', 'USERNAME', 'WINDIR'];
  const given = env => Object.fromEntries(Object.entries(env).filter(([name]) => !added.includes(name.toUpperCase())));
  const same = { SystemRoot: root, PATH: root + '\\System32', TEMP: os.tmpdir(), TMP: os.tmpdir(), ...always };
  const nowhere = 'http://127.0.0.1:0';
  assert.deepEqual(given(help), { ...same, ...own(root + '\\nobody'), HTTP_PROXY: nowhere, HTTPS_PROXY: nowhere });
  await assert.rejects(fs.lstat(root + '\\nobody'), { code: 'ENOENT' });
  const { HTTP_PROXY, HTTPS_PROXY, ...rest } = given(online);
  assert.deepEqual(rest, { ...same, ...own(home) });
  assert.match(HTTPS_PROXY, proxy);
  assert.equal(HTTP_PROXY, HTTPS_PROXY);
});

test('the CLI cannot read the arguments and environment of other processes', inSandbox, async (t) => {
  const program = await compile(path.join(await temporary(t), 'devtool'));
  // Not a system program: the system hides the environment of its own from everybody.
  const secret = spawn(program, ['do', 'sleep', '20000'], { env: { SAMPLE_TOKEN: 'in the environment' }, stdio: 'ignore' });
  t.after(() => secret.kill('SIGKILL'));
  await once(secret, 'spawn');
  const { stdout } = await isolation.launch(program, ['do', 'process', String(secret.pid), 'processes'], 10000, 65536);
  assert.deepEqual(stdout.trim().split('\n'), ['not permitted', 'not permitted']);
});

test('no system service sends a request for the CLI, offline or online', inSandbox, async (t) => {
  let requests = 0;
  const port = await listening(t, http.createServer((_, response) => {
    requests++;
    response.end('x');
  }));
  const program = await compile(path.join(await temporary(t), 'devtool'));
  const gate = { localPort: 9, proxy: 'http://127.0.0.1:9', verified: () => true, refused: () => false };
  for (const online of [undefined, gate]) {
    const { stdout } = await isolation.launch(program, ['do', 'stamp', `http://127.0.0.1:${port}/`], 10000, 65536, undefined, undefined, online);
    assert.equal(stdout.trim(), 'no service');
  }
  assert.equal(requests, 0);
});
