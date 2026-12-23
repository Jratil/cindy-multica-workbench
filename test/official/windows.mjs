// The official CLI for Windows, run by the worker as Cindy runs it: found where it installs itself, its help offline, the
// addresses in made-up sign-in files, and a made-up board (board.mjs) online. Windows has no sandbox to hold the CLI to the
// worker's gate, so Windows itself is asked where the CLI went: it notes every connection and every name looked up.
//
// Only the workflow runs this, on a computer that is thrown away afterwards: it installs a certificate and turns those notes
// on. The CLI is the release whose help is recorded (scripts/cli-facts.mjs), checked against the sums published with it.
//
//   node --test test/official/windows.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { collect, programIn, readRecord, recordText, scan } from '../../scripts/cli-facts.mjs';
import { makeBoard } from './board.mjs';

if (process.platform !== 'win32' || !process.env.CI) throw new Error('this changes the settings of the computer and is for the workflow only');

const recorded = readRecord(), RELEASE = 'https://github.com/multica-ai/multica/releases/download/v' + recorded.version + '/';
const HOST = 'board.example.test', ELSEWHERE = 'elsewhere.example.test', NOWHERE = '192.0.2.7';
const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'official-')));
const home = path.join(root, 'Lin Cheng'), bin = path.join(home, '.multica', 'bin'), exe = path.join(bin, 'multica.exe');
const system32 = path.join(process.env.SystemRoot, 'System32'), tool = (name, ...args) => execFileSync(path.join(system32, name), args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const board = makeBoard(), sockets = new Set();
let server, port, worker, scope, fingerprint, guarded;

const listed = () => fs.readdirSync(home, { recursive: true }).sort();
const signIn = (folder, address) => {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'config.json'), JSON.stringify({ server_url: address, app_url: address, token: board.token }));
};

async function install() {
  const name = `multica-cli-${recorded.version}-windows-amd64.zip`, file = path.join(root, name);
  const [zip, sums] = await Promise.all([name, 'checksums.txt'].map(async (part) => {
    const response = await fetch(RELEASE + part);
    assert.ok(response.ok, part + ' ' + response.status);
    return Buffer.from(await response.arrayBuffer());
  }));
  const sum = createHash('sha256').update(zip).digest('hex');
  assert.ok(sums.toString('utf8').split('\n').some((line) => line.trim() === sum + '  ' + name), 'the published sum of ' + name);
  fs.writeFileSync(file, zip);
  fs.mkdirSync(bin, { recursive: true });
  tool('tar.exe', '-xf', file, '-C', bin, 'multica.exe');
}

// The board has a certificate that this computer trusts, and names that only the worker can look up.
async function open() {
  const [key, cert] = ['key.pem', 'cert.pem'].map((name) => path.join(root, name));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', key, '-out', cert, '-subj', '/CN=' + HOST,
    '-addext', `subjectAltName=DNS:${HOST},DNS:${ELSEWHERE}`], { stdio: 'ignore' });
  tool('certutil.exe', '-f', '-addstore', 'Root', cert);
  server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, board.answer).listen(0, '127.0.0.1');
  server.on('connection', (socket) => sockets.add(socket));
  await once(server, 'listening');
  port = server.address().port;
}

/** The worker with the environment that Cindy gives it, and `call(operation, params)`. */
function start() {
  const names = path.join(root, 'names.cjs');
  fs.writeFileSync(names, `const dns = require('node:dns'), { lookup } = dns;
dns.lookup = (name, ...rest) => lookup(name.endsWith('.example.test') ? '127.0.0.1' : name, ...rest);`);
  const given = Object.fromEntries(['PATH', 'PATHEXT', 'ComSpec', 'SystemRoot', 'SystemDrive', 'ProgramData', 'WINDIR', 'TEMP', 'TMP'].map((name) => [name, process.env[name]]));
  const own = { USERPROFILE: home, HOME: home, HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2), APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local') };
  const child = spawn(process.execPath, ['--require', names, path.resolve(import.meta.dirname, '..', '..', 'plugin', 'node', 'worker.cjs')],
    { env: { ...given, ...own }, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const waiting = new Map();
  let last = 0;
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    const { id, result } = JSON.parse(line);
    waiting.get(id)(result);
    waiting.delete(id);
  });
  return { child, call: (operation, params = {}) => new Promise((resolve) => {
    waiting.set(++last, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: last, method: 'multica/' + operation, params }) + '\n');
  }) };
}

// The notes of Windows, by the names of what they say: the connections of programs, and the names looked up, which are noted
// `by` the very process that asks.
function notes(log, events) {
  const rows = tool('wevtutil.exe', 'qe', log, '/f:xml', `/q:*[System[(${events.map((id) => 'EventID=' + id).join(' or ')})]]`).split('</Event>');
  return rows.map((row) => ({ by: /<Execution ProcessID='(\d+)'/.exec(row)?.[1],
    ...Object.fromEntries([...row.matchAll(/<Data Name='(\w+)'>([^<]*)</g)].map(([, name, value]) => [name, value])) }));
}
const connections = () => notes('Security', [5156, 5157]).filter(({ Application }) => /\\multica\.exe$/i.test(Application));
const lookups = () => notes('Microsoft-Windows-DNS-Client/Operational', [3006]).filter(({ QueryName }) => /example\.test\.?$/i.test(QueryName));

before(async () => {
  // Most computers have the virus scanner of Windows on, which looks at a program each time it starts.
  guarded = spawnSync(path.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-Command',
    'Set-MpPreference -DisableRealtimeMonitoring $false; (Get-MpComputerStatus).RealTimeProtectionEnabled'], { encoding: 'utf8', windowsHide: true, timeout: 60000 }).stdout?.trim();
  await install();
  await open();
  signIn(path.join(home, '.multica'), `https://${HOST}:${port}`);
  signIn(path.join(home, '.multica', 'profiles', 'island'), 'https://island.example.test');
  // The connections that the filter of Windows lets through or stops.
  tool('auditpol.exe', '/set', '/subcategory:{0CCE9226-69AE-11D9-BED3-505054503030}', '/success:enable', '/failure:enable');
  tool('wevtutil.exe', 'sl', 'Microsoft-Windows-DNS-Client/Operational', '/e:true');
  worker = start();
});

after(() => {
  worker?.child.kill();
  server?.close();
  for (const socket of sockets) socket.destroy();
});

test('the CLI is found where it installs itself, and its whole help is the recorded one', async (t) => {
  const before = listed(), sum = createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
  assert.deepEqual(await worker.call('locate'), { ok: true, sources: [{ slot: 'multica', directory: bin, fingerprint: sum }] });
  fingerprint = sum;
  const started = Date.now(), found = await worker.call('cliScan', { directory: bin, fingerprint });
  t.diagnostic(`${found.nodes?.length} commands in ${Date.now() - started} ms, virus scanner on: ${guarded}`);
  assert.deepEqual([found.ok, found.version, found.platform, found.partial, found.location, found.capabilities],
    [true, recorded.version, 'windows/amd64', false, '~\\.multica\\bin\\multica.exe', { cliScan: true, cliRun: true }]);
  // Line by line, for the names of what is different.
  const [here, there] = [collect(await scan(programIn(bin))), recorded].map((facts) => recordText(facts).split('\n'));
  assert.deepEqual([here.filter((line) => !there.includes(line)), there.filter((line) => !here.includes(line))], [[], []]);
  assert.deepEqual(listed(), before, 'nothing was written');
});

test('it tells the addresses of its profiles', async () => {
  const { ok, partial, candidates } = await worker.call('detect', { directory: bin, fingerprint });
  assert.deepEqual([ok, partial], [true, false]);
  assert.deepEqual(candidates.map(({ profile, api }) => [profile, api]), [[null, `https://${HOST}:${port}`], ['island', 'https://island.example.test']]);
});

test('it signs in, reads and writes through the gate', async () => {
  const login = { directory: bin, fingerprint, profile: null, api: `https://${HOST}:${port}` };
  const who = await worker.call('identity', login);
  assert.deepEqual([who.ok, who.actorId, who.workspaces?.map(({ id }) => id)], [true, board.me.id, [board.workspace.id]]);
  scope = { ...login, actorId: board.me.id, workspaceId: board.workspace.id };
  const list = await worker.call('list', { ...scope, offset: 0 });
  assert.deepEqual(list.items?.map(({ key, title }) => [key, title]), board.issues.map(({ identifier, title }) => [identifier, title]));
  // A text goes in by stdin, a title on the command line.
  const [issue] = board.issues, body = '第一行：100% “好了” & "done"\n- [ ] C:\\Users\\Lin\\x 😀', title = '100% "真的" & ^done^ %PATH% C:\\x\\';
  const posted = await worker.call('comment', { ...scope, issueId: issue.id, key: issue.identifier, body, requestKey: '0123456789abcdef'.repeat(2) });
  assert.deepEqual([posted.ok, posted.comment?.body, board.comments.map(({ content }) => content)], [true, body, [body]]);
  const made = await worker.call('create', { ...scope, title, description: body });
  assert.deepEqual([made.ok, board.issues.at(-1).title, board.issues.at(-1).description], [true, title, body]);
  const run = await worker.call('cliRun', { ...scope, path: 'issue get', args: ['ORC-1'], flags: {} });
  assert.deepEqual([run.ok, run.code], [true, 0], JSON.stringify(run).slice(0, 500));
});

test('a server other than the expected one is not reached', async () => {
  const asked = board.requests.length;
  const { ok, error } = await worker.call('identity', { directory: bin, fingerprint, profile: null, api: `https://${ELSEWHERE}:${port}` });
  assert.deepEqual([ok, error, board.requests.length], [false, 'ROUTE_UNVERIFIED', asked]);
});

test('Windows noted no other way out, and it does note one', async (t) => {
  // Alone the CLI looks its server up itself and goes there. These notes are the last ones, so those of the worker's runs are in.
  const alone = (address) => {
    signIn(path.join(root, 'alone', '.multica'), address);
    const { SystemRoot, TEMP, TMP } = process.env, USERPROFILE = path.join(root, 'alone');
    return String(spawnSync(exe, ['auth', 'status'], { env: { SystemRoot, TEMP, TMP, USERPROFILE }, timeout: 5000, windowsHide: true }).pid);
  };
  const asks = alone('https://' + HOST), goes = alone('https://' + NOWHERE);
  let rows = [];
  for (const end = Date.now() + 30000; Date.now() < end && !rows.some((row) => row.ProcessID === goes); await new Promise((done) => setTimeout(done, 500))) rows = connections();
  assert.deepEqual([...new Set(rows.filter((row) => row.ProcessID === goes).map((row) => row.DestAddress))], [NOWHERE]);
  assert.deepEqual([...new Set(lookups().map(({ by, QueryName }) => by + ' ' + QueryName))], [asks + ' ' + HOST]);
  const worked = rows.filter((row) => ![asks, goes].includes(row.ProcessID));
  t.diagnostic(`${worked.length} connections of ${new Set(worked.map((row) => row.ProcessID)).size} commands to ${[...new Set(worked.map((row) => row.DestAddress))].join(', ')}`);
  assert.ok(worked.length > 0, 'those to the gate are noted too');
  assert.deepEqual(worked.filter((row) => row.DestAddress !== '127.0.0.1' || row.DestPort === String(port)), []);
});
