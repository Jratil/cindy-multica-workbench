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
import { spawn } from 'node:child_process';
import { compile, listening, temporary, withCompiler } from './fixtures/extension.js';

const { openGate, profileFile, runProgram } = isolation;
const mac = { skip: process.platform !== 'darwin' };

test('profile selection rejects fallback paths, links and replacement during an operation', mac, async (t) => {
  const home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sample-profile-')));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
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
  await fs.writeFile(file, 'changed');
  await assert.rejects(profileFile(home, 'sample.local', session), { code: 'ACTOR_CHANGED' });
});

test('help runs without source files or access to a profile, and oversized output is discarded', mac, async () => {
  const run = (args, maxBytes) => runProgram({ executable: '/usr/bin/printf', args, maxBytes });
  const result = await run(['%s', '--help']);
  assert.deepEqual(result, { code: 0, stdout: '--help', stderr: '' });
  await assert.rejects(run(['anything']), { code: 'INVALID_PARAMS' });
  await assert.rejects(run(['%s', '--help'], 3), { code: 'SCHEMA_UNKNOWN' });
  await assert.rejects(runProgram({ executable: 'relative', args: ['--help'] }), { code: 'INVALID_PARAMS' });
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

test('the CLI cannot read the arguments and environment of other processes', withCompiler, async (t) => {
  const program = await compile(path.join(await temporary(t), 'devtool'));
  // Not a system program: the system hides the environment of its own from everybody.
  const secret = spawn(program, ['do', 'sleep', '20000'], { env: { SAMPLE_TOKEN: 'in the environment' }, stdio: 'ignore' });
  t.after(() => secret.kill('SIGKILL'));
  await once(secret, 'spawn');
  const { stdout } = await isolation.launch(program, ['do', 'process', String(secret.pid), 'processes'], 10000, 65536);
  assert.deepEqual(stdout.trim().split('\n'), ['not permitted', 'not permitted']);
});

test('no system service sends a request for the CLI, offline or online', withCompiler, async (t) => {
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
