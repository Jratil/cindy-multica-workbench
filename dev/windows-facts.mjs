// What a Windows computer really does, for the parts of plugin/node that differ there. Only made-up data.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const say = (name, value) => console.log('## ' + name + ': ' + (typeof value === 'string' ? value : JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? String(v) : v))));
const attempt = async (name, fn) => { try { say(name, await fn()); } catch (e) { say(name, 'FAILED ' + (e.code || '') + ' ' + String(e.message).slice(0, 300)); } };

say('node', [process.version, process.arch, os.release()]);
say('getuid', typeof process.getuid);
say('homedir', [os.homedir(), await fs.realpath(os.homedir())]);
say('tmpdir', [os.tmpdir(), await fs.realpath(os.tmpdir())]);
say('env names', Object.keys(process.env).filter(k => /^(system|win|user|app|local|program|temp|tmp|home|path|com)/i.test(k)).sort());

const home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'facts home ')));
const file = path.join(home, 'a.txt');
await fs.writeFile(file, 'x');
const stat = await fs.lstat(file, { bigint: true });
say('stat', { dev: stat.dev, ino: stat.ino, mode: stat.mode.toString(8), uid: stat.uid, nlink: stat.nlink, ctimeNs: stat.ctimeNs, mtimeNs: stat.mtimeNs });
say('realpath folds case', [await fs.realpath(file.toUpperCase()), file]);
await attempt('symlink', async () => { await fs.symlink(file, file + '.link'); return await fs.realpath(file + '.link'); });
await attempt('junction', async () => { await fs.symlink(home, path.join(home, 'junction'), 'junction'); return [await fs.realpath(path.join(home, 'junction')), (await fs.lstat(path.join(home, 'junction'))).isSymbolicLink()]; });
await attempt('change time after a rewrite with the old time', async () => {
  const before = await fs.lstat(file, { bigint: true });
  await fs.writeFile(file, 'y');
  await fs.utimes(file, Number(before.atimeMs) / 1000, Number(before.mtimeMs) / 1000);
  const after = await fs.lstat(file, { bigint: true });
  return { size: before.size === after.size, mtime: before.mtimeNs === after.mtimeNs, ctime: before.ctimeNs === after.ctimeNs, ino: before.ino === after.ino };
});

// Git
await attempt('git places', async () => {
  const out = [];
  for (const base of [process.env.ProgramFiles, process.env.ProgramW6432, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')]) {
    for (const rest of ['Git\\cmd\\git.exe', 'Git\\mingw64\\bin\\git.exe', 'Git\\bin\\git.exe']) {
      try { await fs.access(path.join(base, rest)); out.push(path.join(base, rest)); } catch { /* not there */ }
    }
  }
  return out;
});
const git = path.join(process.env.ProgramFiles, 'Git\\cmd\\git.exe');
const quiet = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', SystemRoot: process.env.SystemRoot, PATH: process.env.SystemRoot + '\\System32' };
const run = (args, cwd, env = quiet) => execFileSync(git, args, { cwd, env, encoding: 'utf8', windowsHide: true });
await attempt('git version', () => run(['--version'], home));
await attempt('git settings of the computer', () => execFileSync(git, ['config', '--show-origin', '--get-regexp', '^core\\.'], { cwd: home, encoding: 'utf8' }));
const project = path.join(home, 'project one');
await attempt('git project', async () => {
  await fs.mkdir(project);
  run(['init', '-q', '-b', 'sample'], project);
  await fs.writeFile(path.join(project, 'demo.txt'), 'line\n');
  run(['add', 'demo.txt'], project);
  run(['-c', 'user.name=Sample', '-c', 'user.email=sample@example.invalid', 'commit', '-qm', 'Sample'], project);
  run(['-c', 'core.hooksPath=/dev/null', 'worktree', 'add', '--quiet', '--no-track', '-b', 'feature/x', path.join(project, '.worktrees', 'feature-x'), 'HEAD'], project);
  return [run(['worktree', 'list', '--porcelain', '-z'], project), await fs.readFile(path.join(project, '.worktrees', 'feature-x', '.git'), 'utf8'),
    await fs.readFile(path.join(project, '.git', 'worktrees', 'feature-x', 'gitdir'), 'utf8'), await fs.readFile(path.join(project, '.git', 'worktrees', 'feature-x', 'commondir'), 'utf8'),
    run(['status', '--porcelain=v2', '--branch', '-z'], project)];
});

// The official program
const version = '0.17.2', name = `multica-cli-${version}-windows-amd64.zip`, from = `https://github.com/multica-ai/multica/releases/download/v${version}/`;
const bin = path.join(home, '.multica', 'bin');
await attempt('download', async () => {
  const zip = Buffer.from(await (await fetch(from + name)).arrayBuffer()), sums = await (await fetch(from + 'checksums.txt')).text();
  const digest = createHash('sha256').update(zip).digest('hex');
  if (!sums.split('\n').some(line => line.startsWith(digest) && line.trim().endsWith(name))) throw new Error('checksum');
  await fs.mkdir(bin, { recursive: true });
  await fs.writeFile(path.join(home, name), zip);
  execFileSync('tar.exe', ['-xf', path.join(home, name), '-C', bin], { stdio: 'inherit' });
  return await fs.readdir(bin);
});
const exe = path.join(bin, 'multica.exe');
await attempt('header', async () => {
  const b = await fs.readFile(exe), at = b.readUInt32LE(0x3c);
  return { size: b.length, mz: b.toString('latin1', 0, 2), at, pe: b.toString('latin1', at, at + 4), machine: b.readUInt16LE(at + 4).toString(16), flags: b.readUInt16LE(at + 22).toString(16),
    magic: b.readUInt16LE(at + 24).toString(16), subsystem: b.readUInt16LE(at + 24 + 68) };
});
const start = (args, env, more = {}) => {
  const at = Date.now(), r = spawnSync(exe, args, { env, encoding: 'utf8', windowsHide: true, timeout: 20000, cwd: process.env.SystemRoot + '\\System32', ...more });
  return { ms: Date.now() - at, code: r.status, signal: r.signal, error: r.error?.code, out: r.stdout?.slice(0, 700), err: r.stderr?.slice(0, 700) };
};
const none = path.join(home, 'nobody'), root = { SystemRoot: process.env.SystemRoot };
await attempt('version without any environment', () => start(['--version'], {}));
await attempt('version with SystemRoot', () => start(['--version'], root));
await attempt('help with SystemRoot', () => start(['--help'], { ...root, NO_COLOR: '1' }));
await attempt('help with nobody as home', () => start(['issue', 'list', '--help'], { ...root, USERPROFILE: none, NO_COLOR: '1' }));
await attempt('what help wrote', async () => { try { return await fs.readdir(none); } catch (e) { return e.code; } });
await fs.writeFile(path.join(home, '.multica', 'config.json'), JSON.stringify({ server_url: 'https://board.example.invalid', app_url: 'https://web.example.invalid', token: 'mul_made_up' }));
const own = { ...root, USERPROFILE: home, NO_COLOR: '1' };
await attempt('config show', () => start(['config', 'show'], own));

// Whether every request goes through the address in HTTPS_PROXY.
const seen = [];
const gate = http.createServer((req, res) => { seen.push('plain ' + req.method + ' ' + req.url); res.destroy(); });
gate.on('connect', (req, socket) => { seen.push('connect ' + req.url + ' ' + Boolean(req.headers['proxy-authorization'])); socket.destroy(); });
gate.listen(0, '127.0.0.1');
await new Promise(r => gate.once('listening', r));
const proxy = 'http://multica:secret@127.0.0.1:' + gate.address().port;
const online = async (args) => {
  seen.length = 0;
  const p = spawn(exe, args, { env: { ...own, HTTPS_PROXY: proxy, HTTP_PROXY: proxy }, windowsHide: true, cwd: process.env.SystemRoot + '\\System32', stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', d => { out += d; });
  const code = await new Promise(r => { const timer = setTimeout(() => p.kill(), 20000); p.once('close', c => { clearTimeout(timer); r(c); }); });
  return { code, seen: [...seen], out: out.slice(0, 500) };
};
await attempt('auth status', () => online(['auth', 'status']));
await attempt('issue list', () => online(['issue', 'list', '--output', 'json']));
gate.close();

// How a program and what it started ends.
await attempt('ending a program with a child', async () => {
  const p = spawn(process.execPath, ['-e', "const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1e3)'],{stdio:'inherit'});console.log(c.pid);setInterval(()=>{},1e3)"], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const child = Number(await new Promise(r => p.stdout.once('data', d => r(String(d)))));
  const events = [];
  for (const e of ['exit', 'close']) p.once(e, () => events.push(e));
  p.kill('SIGKILL');
  await new Promise(r => setTimeout(r, 1500));
  const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const plain = { events: [...events], childAlive: alive(child) };
  const t = Date.now();
  spawnSync(path.join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/PID', String(child), '/T', '/F'], { windowsHide: true });
  await new Promise(r => setTimeout(r, 500));
  return { plain, killMs: Date.now() - t, after: events, childAlive: alive(child) };
});
await attempt('a long command line', () => ['a'.repeat(30000), 'a'.repeat(33000)].map(s => { const r = spawnSync(process.execPath, ['-e', 'console.log(process.argv[1].length)', s], { encoding: 'utf8' }); return r.error?.code || r.stdout.trim(); }));
await fs.rm(home, { recursive: true, force: true, maxRetries: 3 });
