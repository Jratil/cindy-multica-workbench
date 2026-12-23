// One command of an extension in the real macOS sandbox, with a small native program compiled for these tests
// (fixtures/devtool.c), a temporary home folder and servers of the test itself.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import handlerModule from '../../../plugin/node/multica/extensions/handler.cjs';
import box from '../../../plugin/node/multica/extensions/box.cjs';
import { compile, listening, network, withCompiler } from './fixtures/extension.js';

const { createExtensionHandler } = handlerModule;
const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const secure = { host: 'gateway.example.test', port: 443, secure: true };
const plain = { host: 'plain.example.test', port: 80, secure: false };
const refused = (reply, error) => assert.deepEqual(reply, { ok: false, error });

let home, folder, other, program;
// One home for all: a new copy of a program is looked over by the system before it first starts.
before(async () => {
  if (withCompiler.skip) return;
  home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sample-extension-')));
  folder = path.join(home, '.devtool');
  other = path.join(home, '.other');
  program = await compile(path.join(home, '.local', 'bin', 'devtool'));
  await fs.mkdir(folder);
  await fs.mkdir(other);
  await fs.writeFile(path.join(folder, 'login'), 'own sign-in');
  await fs.writeFile(path.join(other, 'login'), 'other sign-in');
});
after(() => home && fs.rm(home, { recursive: true, force: true }));

// The steps of the test program, one line of output for each.
async function run(steps, { net: through, command = 'devtool', at = home, ...options } = {}) {
  const handler = createExtensionHandler({ home: at, run: o => box.runBoxed(o, through) });
  return handler('extension/run', { command, hosts: [], folder: '~/.devtool', args: ['do', ...steps.flat().map(String)], ...options });
}
async function lines(steps, options) {
  const reply = await run(steps, options);
  assert.equal(reply.ok, true, reply.error);
  assert.equal(reply.code, 0);
  return { ...reply, lines: reply.text.split('\n') };
}

test('a declared address is reached both ways, every other one is refused and listed', withCompiler, async (t) => {
  const web = await listening(t, http.createServer((request, response) => {
    if (request.url !== '/moved') return response.end(`${request.method} ${request.url} for ${request.headers.host}`);
    response.writeHead(302, { location: 'http://elsewhere.example.test/', 'content-length': 0 });
    response.end();
  }));
  const tunnel = await listening(t, net.createServer(socket => socket.on('error', () => {}).end('through the tunnel')));
  const through = network({ 'plain.example.test:80': web, 'gateway.example.test:443': tunnel }, { 'inside.example.test': [{ address: '127.0.0.1', family: 4 }] });
  const inside = { host: 'inside.example.test', port: 80, secure: false };
  const reply = await lines([['ask', 'GET', 'http://plain.example.test/a?b=c'], ['ask', 'CONNECT', 'gateway.example.test:443'], ['ask', 'GET', 'http://plain.example.test/moved'],
    ['ask', 'GET', 'http://elsewhere.example.test/'], ['ask', 'CONNECT', 'gateway.example.test:8443'], ['ask', 'GET', 'http://inside.example.test/'],
    // Without the gate there is no way out, not even to a server on this computer.
    ['dial', '127.0.0.1', web], ['dial', '192.0.2.10', 80], ['unix', '/private/var/run/mDNSResponder'], ['unix', '/private/var/run/syslog'],
  ], { net: through, hosts: [secure, plain, inside] });
  assert.deepEqual(reply.lines, ['200 GET /a?b=c for plain.example.test', '200 through the tunnel', '302', '403', '403', '403', ...Array(4).fill('not permitted')]);
  assert.deepEqual(reply.refused, ['http://elsewhere.example.test', 'gateway.example.test:8443', 'http://inside.example.test']);
  assert.deepEqual(through.asked, ['plain.example.test', 'gateway.example.test', 'plain.example.test', 'inside.example.test']);
});

test('without declared addresses there is no network at all', withCompiler, async (t) => {
  const web = await listening(t, http.createServer((request, response) => response.end('in')));
  const reply = await lines([['ask', 'GET', 'http://plain.example.test/'], ['ask', 'CONNECT', 'gateway.example.test:443'], ['dial', '127.0.0.1', web], ['dial', '192.0.2.10', 443],
    ['unix', '/private/var/run/mDNSResponder']], { net: { resolve: () => assert.fail('nothing to look up'), connect: () => assert.fail('nothing to connect to') } });
  assert.deepEqual(reply.lines, ['no proxy', 'no proxy', 'not permitted', 'not permitted', 'not permitted']);
  assert.deepEqual(reply.refused, []);
});

test('a program reads and writes in its own folder and nowhere else', withCompiler, async () => {
  const own = name => path.join(folder, name), outside = path.join(other, 'login');
  const reply = await lines([['read', own('login')], ['write', own('new')], ['rename', own('new'), own('renewed')], ['read', own('renewed')], ['mkdir', own('deeper')], ['write', own('deeper/x')],
    ['read', outside], ['write', outside], ['write', path.join(other, 'new')], ['remove', outside], ['names', other],
    ['write', path.join(home, '.zshrc')], ['mkdir', path.join(home, '.made')], ['read', '/private/etc/hosts'], ['write', '/private/tmp/sample-extension-test'],
    ['read', path.join(ROOT, 'plugin/node/worker.cjs')], ['names', path.join(ROOT, 'plugin/node')], ['write', path.join(ROOT, 'plugin/node/new.cjs')], ['write', program],
    // Another name for a file outside does not bring it in, nor take one out.
    ['symlink', outside, own('link')], ['read', own('link')], ['write', own('link')], ['link', outside, own('hard')], ['clone', outside, own('copy')],
    ['rename', outside, own('taken')], ['rename', own('renewed'), path.join(other, 'given')], ['read', own('../.other/login')]]);
  const no = 'not permitted';
  assert.deepEqual(reply.lines, ['ok own sign-in', 'ok', 'ok', 'ok written', 'ok', 'ok', no, no, no, no, no, no, no, no, no, no, no, no, no, 'ok', no, no, no, no, no, no, no]);
  assert.equal(await fs.readFile(outside, 'utf8'), 'other sign-in');
  assert.deepEqual((await fs.readdir(folder)).sort(), ['deeper', 'link', 'login', 'renewed']);
});

test('the folders above its own show it their names, and none when it has no folder', withCompiler, async () => {
  const seen = await lines([['names', home], ['names', '/']]);
  assert.deepEqual(seen.lines[0].split(' ').sort(), ['.devtool', '.local', '.other', 'ok']);
  assert.match(seen.lines[1], /^ok .*\bUsers\b/);
  const without = await lines([['names', home], ['names', folder], ['read', path.join(folder, 'login')], ['write', path.join(folder, 'x')]], { folder: '' });
  assert.deepEqual(without.lines, Array(4).fill('not permitted'));
});

test('its folder may be made, but is never a file or a link and never moved, and a program in there is never replaced', withCompiler, async () => {
  const made = path.join(home, '.fresh'), inside = path.join(made, 'bin', 'devtool');
  const options = { folder: '~/.fresh' };
  assert.deepEqual((await lines([['write', made], ['symlink', other, made], ['link', program, made], ['mkdir', made], ['write', path.join(made, 'x')], ['remove', path.join(made, 'x')],
    ['remove', made], ['rename', made, path.join(home, '.gone')]], options)).lines, ['not permitted', 'not permitted', 'not permitted', 'ok', 'ok', 'ok', 'not permitted', 'not permitted']);
  assert.ok((await fs.stat(made)).isDirectory());
  // The usual place of a tool that brings its own folder: a link in the search folder leads into it.
  await fs.mkdir(path.dirname(inside));
  await fs.copyFile(program, inside);
  await fs.symlink(inside, path.join(home, '.local', 'bin', 'devtool-own'));
  const reply = await lines([['write', path.join(made, 'state')], ['read', path.join(made, 'state')], ['write', inside], ['remove', inside], ['rename', path.join(made, 'state'), inside],
    ['rename', inside, path.join(made, 'old')], ['rename', path.dirname(inside), path.join(made, 'old')]], { ...options, command: 'devtool-own' });
  assert.deepEqual(reply.lines, ['ok', 'ok written', ...Array(5).fill('not permitted')]);
});

test('private folders, links and anything that is no folder of the owner are refused', withCompiler, async (t) => {
  for (const name of ['~/.ssh', '~/.SSH', '~/.aws', '~/.config', '~/.multica', '~/.Local', '~/.cindy', '~/.oh-my-zsh', '~', '~/', '~/.', '~/..', '~/devtool', '~/.devtool/x', '~/.devtool/../.ssh',
    '/Users/sample/.devtool', '.devtool', '~root/.x', '~/.dev tool', '~/.devtool\n', undefined, null, 1]) {
    refused(await run(['say', 'x'], { folder: name }), 'INVALID_PARAMS');
  }
  await fs.symlink(other, path.join(home, '.linked'));
  await fs.symlink(path.join(home, '.nowhere'), path.join(home, '.dangling'));
  await fs.writeFile(path.join(home, '.file'), '');
  for (const name of ['~/.linked', '~/.dangling', '~/.file']) refused(await run(['say', 'x'], { folder: name }), 'INVALID_PARAMS');
  // The disk decides how a name is spelled, and the sandbox compares it that way.
  assert.deepEqual((await lines([['read', path.join(folder, 'login')]], { folder: '~/.DevTool' })).lines, ['ok own sign-in']);
  const uid = process.getuid();
  t.mock.method(process, 'getuid', () => uid + 1);
  refused(await run(['say', 'x']), 'INVALID_PARAMS');
});

test('no other program is started, not even another copy of its own', withCompiler, async () => {
  const reply = await lines([['fork'], ['spawn', program], ['spawn', '/bin/ls'], ['exec', '/bin/ls'], ['exec', '/bin/sh']]);
  assert.deepEqual(reply.lines, Array(5).fill('not permitted'));
});

test('arguments and environment of other processes stay closed', withCompiler, async (t) => {
  // Not a system program: the system hides the environment of its own from everybody.
  const secret = spawn(program, ['do', 'sleep', '20000'], { env: { SAMPLE_TOKEN: 'in the environment' }, stdio: 'ignore' });
  t.after(() => secret.kill('SIGKILL'));
  await once(secret, 'spawn');
  assert.deepEqual((await lines([['process', secret.pid], ['process', process.pid], ['processes']])).lines, Array(3).fill('not permitted'));
});

test('services of the computer are closed, the trust service opens for an encrypted address only', withCompiler, async () => {
  // The keychain, the clipboard, starting apps, downloads in the background and names on the network.
  const closed = ['com.apple.SecurityServer', 'com.apple.securityd.xpc', 'com.apple.pasteboard.1', 'com.apple.coreservices.launchservicesd', 'com.apple.nsurlsessiond', 'com.apple.dnssd.service'];
  const trust = ['com.apple.trustd', 'com.apple.trustd.agent'];
  const look = async hosts => (await lines([...closed, ...trust].map(name => ['service', name]), { hosts })).lines;
  const no = Array(closed.length).fill('not permitted');
  for (const hosts of [[], [plain]]) assert.deepEqual(await look(hosts), [...no, 'not permitted', 'not permitted']);
  const open = await look([plain, secure]);
  assert.deepEqual(open.slice(0, closed.length), no);
  assert.ok(open.slice(closed.length).every(line => line !== 'not permitted'));
});

test('a service that comes with a system framework sends no request for a program in the sandbox', withCompiler, async (t) => {
  // Without this service the test would pass and prove nothing.
  const bundle = '/System/Library/Frameworks/Security.framework/Versions/A/XPCServices/XPCTimeStampingService.xpc';
  await fs.access(bundle).catch(() => t.diagnostic('this macOS has no such service any more, another one is needed here'));
  let requests = 0;
  const port = await listening(t, http.createServer((request, response) => {
    requests++;
    request.resume();
    response.end('x');
  }));
  for (const hosts of [[], [secure]]) {
    assert.deepEqual((await lines([['stamp', `http://127.0.0.1:${port}/`]], { hosts })).lines, ['no service']);
  }
  assert.equal(requests, 0);
});

test('the environment holds what a program needs and nothing of the worker', withCompiler, async (t) => {
  process.env.BOARD_SAMPLE_TOKEN = 'secret';
  t.after(() => { delete process.env.BOARD_SAMPLE_TOKEN; });
  // The answer is masked before it is shown, so the raw output is looked at here.
  const env = async (options) => {
    const { stdout } = await box.runBoxed({ executable: program, args: ['do', 'env'], hosts: [], folder: '', home, timeoutMs: 20000, ...options });
    return stdout.trim().split('\n').sort();
  };
  const always = ['LANG=en_US.UTF-8', 'LC_ALL=en_US.UTF-8', 'NO_COLOR=1', 'PATH=/usr/bin:/bin'];
  assert.deepEqual(await env(), ['HOME=/var/empty', ...always]);
  const [own, encrypted, open, ...rest] = await env({ hosts: [secure], folder });
  const proxy = open.slice('HTTP_PROXY='.length);
  assert.deepEqual([own, ...rest], ['HOME=' + home, ...always, 'http_proxy=' + proxy, 'https_proxy=' + proxy]);
  assert.match(open, /^HTTP_PROXY=http:\/\/multica:[0-9a-f]{48}@127\.0\.0\.1:\d+$/);
  assert.equal(encrypted, open.replace('HTTP_', 'HTTPS_'));
});

test('arguments arrive one by one, never through a shell', withCompiler, async () => {
  const reply = await run(['args', 'two words', '$HOME', '`id`', '; ls', '--flag=a "b"', '', '*', '任务']);
  assert.equal(reply.text, '[two words][$HOME][`id`][; ls][--flag=a "b"][][*][任务]');
});

test('a program that takes too long is ended', withCompiler, async () => {
  const note = path.join(folder, 'pid');
  const started = Date.now();
  refused(await run(['pid', note, 'sleep', 30000], { timeoutMs: 700 }), 'TIMEOUT');
  assert.ok(Date.now() - started < 10000);
  const pid = Number(await fs.readFile(note, 'utf8'));
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});

test('output is limited, and answers are told from text', withCompiler, async () => {
  refused(await run(['flood', 'out', 700 * 1024 + 1]), 'TOO_LARGE');
  refused(await run(['flood', 'err', 9 * 1024 * 1024]), 'TOO_LARGE');
  const full = await run(['flood', 'out', 700 * 1024]);
  assert.deepEqual([full.ok, full.code, full.text.length, full.message.length], [true, 0, 2000, 300]);
  // Much on stderr is only shortened: its end is what counts.
  const noisy = await run(['say', '{"a":[1]}', 'flood', 'err', 500000, 'err', '|last words|']);
  assert.deepEqual([noisy.answer, noisy.text, noisy.message], [{ a: [1] }, undefined, 'last words']);
  const failed = await run(['say', 'half', 'err', 'Error: not signed in|Run `devtool auth login` first.|', 'exit', 3]);
  assert.ok(failed.ms >= 0 && failed.ms < 20000);
  assert.deepEqual({ ...failed, ms: 0 }, { ok: true, code: 3, ms: 0, text: 'half', message: 'Error: not signed in', login: 'devtool auth login', refused: [] });
  const crashed = await run(['err', 'going down', 'crash']);
  assert.deepEqual([crashed.ok, crashed.code, crashed.message], [true, -1, 'going down']);
});

test('a program that cannot run in the sandbox is told from one that is missing', withCompiler, async () => {
  refused(await run(['say', 'x'], { command: 'devtool-absent' }), 'PROGRAM_MISSING');
  await fs.writeFile(path.join(home, '.local', 'bin', 'devtool-script'), '#!/bin/sh\necho hello\n' + '#'.repeat(80), { mode: 0o755 });
  refused(await run(['say', 'x'], { command: 'devtool-script' }), 'PROGRAM_UNSUPPORTED');
  // One with a library of its own, which is a file it may not read.
  const library = path.join(home, 'lib', 'libsample.dylib');
  await compile(library, '-dynamiclib', '-install_name', library);
  await compile(path.join(home, '.local', 'bin', 'devtool-linked'), library);
  refused(await run(['say', 'x'], { command: 'devtool-linked' }), 'PROGRAM_UNSUPPORTED');
});
