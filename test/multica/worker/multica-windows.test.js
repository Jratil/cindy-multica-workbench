// The rules for Windows (plugin/node/system/windows.cjs). Those about names, headers, settings and how a program is started
// are tested on every system, with made-up files and processes. The others need a real Windows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { limits, systemOf } from '../../../plugin/node/system/index.cjs';
import windowsModule from '../../../plugin/node/system/windows.cjs';
import isolation from '../../../plugin/node/shared/isolation.cjs';
import executables from '../../../plugin/node/shared/executable.cjs';
import { alive, compile, image, onWindows, temporary, until, windowsProgram } from './fixtures/native.js';

const { create, lineLength, checkFolder, checkFormat, same, shown, gitPath, gitFolder, gitName, folders } = windowsModule;
const refuses = (fn, ...values) => values.filter(value => { try { fn(value); return true; } catch { return false; } });
const env = { SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\Lin', LOCALAPPDATA: 'C:\\Users\\Lin\\AppData\\Local', PATH: 'C:\\Windows\\System32' };

test('both systems have the same names, and only one of them can shut in the program of an extension', () => {
  const [mac, { create: _, lineLength: __, ...windows }] = ['darwin', 'win32'].map(systemOf);
  assert.deepEqual(Object.keys(windows).sort(), Object.keys(mac).sort());
  assert.deepEqual([!!mac.box, windows.box, systemOf('linux')], [true, null, null]);
});

test('only the plain name of a folder on a drive is looked into', () => {
  const good = ['C:\\', 'C:\\Users\\Lin\\.multica\\bin', 'd:\\Tools (x64)\\multica 2', 'C:\\Users\\林橙\\程序', 'C:\\console', 'C:\\a.b\\nullable', 'C:\\com10', 'C:\\~1'];
  assert.deepEqual(good.filter(folder => refuses(checkFolder, folder).length), good);
  assert.deepEqual(refuses(checkFolder,
    // On the network, a device, or a name that Windows takes as it is written.
    '\\\\server\\share\\bin', '//server/share/bin', '\\\\?\\C:\\bin', '\\\\.\\C:\\bin', '\\\\wsl$\\Ubuntu\\home', '\\??\\C:\\bin', '\\bin', 'bin', 'C:bin', 'C:', '',
    // Not as Windows writes it itself.
    'C:/Users/Lin/bin', 'C:\\Users\\Lin\\bin\\', 'C:\\Users\\..\\bin', 'C:\\Users\\.\\bin', 'C:\\Users\\\\bin',
    // Another stream of a file, a device, and names that lose their end.
    'C:\\bin:hidden', 'C:\\bin\\x:y', 'C:\\nul', 'C:\\Users\\CON\\bin', 'C:\\com1.txt\\bin', 'C:\\bin.', 'C:\\bin \\x', 'C:\\bi*n', 'C:\\bi?n', 'C:\\"bin"', 'C:\\a|b', 'C:\\a<b',
    'C:\\a\nb', 'C:\\a\u202eb', 'C:\\' + 'x'.repeat(4096), null, undefined, 7, ['C:\\bin']), []);
});

test('two spellings of one place are the same, and the home folder is written as ~', () => {
  for (const [a, b] of [['C:\\Users\\Lin', 'c:\\users\\LIN'], ['C:/Users/Lin/x', 'C:\\Users\\Lin\\x'], ['C:\\Users\\Lin\\', 'C:/Users/Lin'], ['C:\\a\\..\\b', 'C:\\b']]) assert.ok(same(a, b), a);
  for (const [a, b] of [['C:\\Users\\Lin', 'D:\\Users\\Lin'], ['C:\\Users\\Lin', 'C:\\Users\\Lin2'], ['C:\\a', 'C:\\a\\b']]) assert.ok(!same(a, b), a);
  assert.deepEqual([['C:\\Users\\Lin\\.multica\\bin\\multica.exe', 'C:\\Users\\Lin'], ['c:\\users\\lin\\bin\\x', 'C:\\Users\\Lin'], ['C:\\Users\\Linda\\x', 'C:\\Users\\Lin'],
    ['D:\\bin\\multica.exe', 'C:\\Users\\Lin'], ['D:\\bin\\multica.exe', '']].map(([file, home]) => shown(file, home)),
  ['~\\.multica\\bin\\multica.exe', '~\\bin\\x', 'C:\\Users\\Linda\\x', 'D:\\bin\\multica.exe', 'D:\\bin\\multica.exe']);
  assert.deepEqual(folders('C:\\Users\\Lin'), [['multica', 'C:\\Users\\Lin\\.multica\\bin'], ['user', 'C:\\Users\\Lin\\.local\\bin']]);
});

test('the home folder is the one the disk has, not a short name or a link that leads there', async () => {
  const home = (real) => create({ env, fs: { realpath: async (at) => real(at) } }).home();
  assert.equal(await home((at) => at === os.homedir() && 'C:\\Users\\Lin Cheng'), 'C:\\Users\\Lin Cheng');
  assert.equal(await home(() => { throw new Error('gone'); }), os.homedir());
});

test('Git gets and gives paths with slashes, and no part of a branch may be a device', () => {
  assert.equal(gitPath('C:\\Users\\Lin\\my project'), 'C:/Users/Lin/my project');
  assert.equal(gitFolder('C:/Users/Lin/my project'), 'C:\\Users\\Lin\\my project');
  for (const odd of ['C:\\Users\\Lin', '//server/share/x', '/c/Users/Lin', 'relative', 'C:/a/../b', 'C:/a/', 'C:/nul', 'C:/a:b', '']) assert.equal(gitFolder(odd), '', odd);
  assert.deepEqual(['con', 'NUL', 'aux.txt', 'Com1', 'lpt9.x'].filter(gitName), []);
  assert.deepEqual(['feature', 'console', 'com', 'com10', 'nullable', 'fix-con'].filter(name => !gitName(name)), []);
});

test('a program is a 64-bit one for the console, by its header', async (t) => {
  const folder = await temporary(t), file = path.join(folder, 'program');
  const passes = async (bytes, size = bytes.length) => {
    await fs.writeFile(file, bytes);
    const handle = await fs.open(file, 'r');
    try { return await checkFormat(handle, size).then(() => true, () => false); } finally { await handle.close(); }
  };
  const pe = (...changes) => {
    const bytes = image({ system: 'win32' });
    for (const [at, value] of changes) bytes.writeUInt16LE(value, at);
    return bytes;
  };
  const far = Buffer.concat([pe(), Buffer.alloc(4096)]);
  far.copy(far, 4000, 128, 256);
  far.fill(0, 128, 256);
  far.writeUInt32LE(4000, 60);
  assert.deepEqual([await passes(pe()), await passes(pe([132, 0xaa64])), await passes(far)], [true, true, true], 'x64, arm64, a header further in');
  const odd = {
    'no MZ': pe([0, 0]), 'no PE': pe([128, 0]), '32 bit': pe([132, 0x14c], [152, 0x10b]), 'another processor': pe([132, 0x200]), 'a library': pe([150, 0x2022]),
    'not executable': pe([150, 0]), 'short addresses': pe([152, 0x10b]), 'a window': pe([220, 2]), 'a driver': pe([220, 1]), 'cut in the header': pe().subarray(0, 200), 'cut before it': pe().subarray(0, 40),
    'a script': Buffer.from('@echo off\r\n' + ' '.repeat(600)), 'header outside': pe([60, 0xffff], [62, 0xffff]), 'a program for macOS': image({ system: 'darwin' }),
  };
  for (const [name, bytes] of Object.entries(odd)) assert.equal(await passes(bytes), false, name);
  assert.equal(await passes(pe(), 200), false, 'what came after it was measured does not count');
});

// Files that are only told of. `real` says where a path leads.
const stat = more => ({ dev: 1n, ino: 2n, ctimeNs: 3n, mtimeNs: 4n, size: 1000n, mode: 0o100666n, uid: 0n, nlink: 1n, isFile: () => true, ...more });
const disk = (found, real = {}) => ({
  realpath: async file => real[file] || (found[file] ? file : Promise.reject(Object.assign(new Error(), { code: 'ENOENT' }))),
  lstat: async file => found[file] || Promise.reject(Object.assign(new Error(), { code: 'ENOENT' })),
});

test('a program is a plain file that no link, junction or drive of the network leads to', async () => {
  const file = 'C:\\Users\\Lin\\.multica\\bin\\multica.exe';
  const passes = (found, real) => create({ env, fs: disk({ [file]: stat(found) }, real) }).checkProgram(file).then(stamp => stamp, () => false);
  assert.equal(await passes(), '1:2:3:4:1000:33206:0');
  assert.ok(await passes({}, { [file]: 'C:\\Users\\Lin\\.Multica\\Bin\\Multica.exe' }), 'the disk has the last word on upper and lower case');
  for (const [name, real] of Object.entries({ junction: 'D:\\elsewhere\\multica.exe', network: '\\\\server\\share\\multica.exe', 'short name': 'C:\\Users\\Linda\\.multica\\bin\\multica.exe' })) {
    assert.equal(await passes({}, { [file]: real }), false, name);
  }
  for (const [name, odd] of Object.entries({ link: { isFile: () => false }, 'a second name': { nlink: 2n }, small: { size: 31n }, large: { size: 256n * 1024n * 1024n + 1n } })) {
    assert.equal(await passes(odd), false, name);
  }
  // Another content has another time of change, even when its date was set back.
  assert.notEqual(await passes({ ctimeNs: 5n }), await passes());
  await assert.rejects(create({ env, fs: disk({ '\\\\server\\share\\multica.exe': stat() }) }).checkProgram('\\\\server\\share\\multica.exe'));
});

test('what is opened is the file that was looked at', async () => {
  let closed = 0;
  const opened = now => create({ env, fs: { lstat: async () => stat(), open: async () => ({ stat: async () => stat(now), close: async () => { closed++; } }) } }).open('C:\\x').then(() => true, () => false);
  assert.deepEqual([await opened(), closed], [true, 0]);
  assert.deepEqual([await opened({ ino: 9n }), await opened({ dev: 9n }), closed], [false, false, 2]);
  let asked = 0;
  await assert.rejects(create({ env, fs: { lstat: async () => stat({ isFile: () => false }), open: async () => { asked++; } } }).open('C:\\x'));
  assert.equal(asked, 0, 'a link is not opened');
});

test('help may take longer where every start of a program is scanned, and all of it still fits into one request', () => {
  const [mac, windows] = ['darwin', 'win32'].map(platform => systemOf(platform).limits);
  assert.deepEqual(mac, { page: 2000, connection: 15000, whole: 60000 });
  assert.ok(Object.keys(mac).every(name => windows[name] > mac[name]) && windows.page * 3 < windows.connection && windows.connection < windows.whole && windows.whole < 85000);
  assert.deepEqual(limits, process.platform === 'win32' ? windows : mac, 'a system without rules of its own has those of the Mac, and runs nothing');
});

test('a project is a plain folder on a drive, told by the name the disk has for it', async () => {
  const real = { 'C:\\USERS\\lin\\dock': 'C:\\Users\\Lin\\dock', 'C:\\link': 'C:\\Users\\Lin\\dock', 'Z:\\dock': '\\\\server\\share\\dock' };
  const root = (folder) => create({ env, fs: { realpath: async (file) => real[file] || file } }).gitRoot(folder);
  assert.deepEqual([await root('C:\\Users\\Lin\\dock'), await root('C:/Users/Lin/dock'), await root('C:\\USERS\\lin\\dock')], Array(3).fill('C:\\Users\\Lin\\dock'));
  for (const odd of ['C:\\link', 'Z:\\dock', 'C:\\', 'C:/', '\\\\server\\share\\dock', '\\\\?\\C:\\dock', '\\dock', 'dock', 'C:dock', 'C:\\Users\\..\\dock', 'C:\\dock\\', 'C:\\dock\\.', '']) assert.equal(await root(odd), '', odd);
});

// Processes that only say what they are told to. `calls` are the programs started, in order.
function processes(more = {}) {
  const calls = [];
  const spawn = (file, args, options) => {
    const child = Object.assign(new EventEmitter(), { pid: 4000 + calls.length, exitCode: null, signalCode: null, stdout: new PassThrough(), stderr: new PassThrough(), killed: [],
      kill(signal) { child.killed.push(signal); return true; } });
    child.finish = (code, signal = null) => {
      child.exitCode = code;
      child.signalCode = signal;
      child.emit('exit', code, signal);
    };
    calls.push({ file, args, options, child });
    more[path.win32.basename(file)]?.(child, args);
    return child;
  };
  return { calls, system: create({ env, spawn, fs: more.fs }) };
}
const turn = () => new Promise(resolve => setImmediate(resolve));

test('a command starts without a window or a shell, in a folder of the system, with no way out but the gate', () => {
  const { calls, system } = processes();
  const file = 'C:\\Users\\Lin\\.multica\\bin\\multica.exe', home = 'C:\\Users\\Lin';
  system.start({ executable: file, args: ['--help'] });
  system.start({ executable: file, args: ['config', 'show'], config: home + '\\.multica\\config.json', home, gate: null });
  system.start({ executable: file, args: ['issue', 'list'], config: home + '\\.multica\\config.json', home, gate: { proxy: 'http://multica:key@127.0.0.1:5' }, input: true });
  assert.deepEqual(calls.map(({ file, args }) => [file, args]), [[file, ['--help']], [file, ['config', 'show']], [file, ['issue', 'list']]]);
  for (const { options } of calls) assert.deepEqual([options.windowsHide, options.shell, options.cwd, options.detached], [true, false, 'C:\\Windows\\System32', undefined]);
  assert.deepEqual(calls.map(({ options }) => options.stdio[0]), ['ignore', 'ignore', 'pipe']);
  const [help, config, online] = calls.map(({ options }) => options.env);
  // Its help finds no home folder, and whatever it asks for offline goes nowhere.
  assert.deepEqual([help.USERPROFILE, help.HOMEDRIVE + help.HOMEPATH, config.USERPROFILE, online.USERPROFILE], ['C:\\Windows\\nobody', 'C:\\Windows\\nobody', home, home]);
  assert.deepEqual([help, config, online].map(({ HTTP_PROXY, HTTPS_PROXY }) => [HTTP_PROXY, HTTPS_PROXY]),
    [...Array(2).fill(['http://127.0.0.1:0', 'http://127.0.0.1:0']), Array(2).fill('http://multica:key@127.0.0.1:5')]);
  assert.deepEqual(Object.keys(online).sort(), ['HOMEDRIVE', 'HOMEPATH', 'HTTPS_PROXY', 'HTTP_PROXY', 'LANG', 'LC_ALL', 'NO_COLOR', 'PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE']);
  assert.equal(online.PATH, 'C:\\Windows\\System32');
});

test('the folder of Windows is only taken for one when it can be', () => {
  const at = SystemRoot => {
    let started;
    create({ env: { SystemRoot }, spawn: (_, __, options) => { started = options; return Object.assign(new EventEmitter(), {}); } }).start({ executable: 'C:\\x.exe', args: [] });
    return started.cwd;
  };
  assert.deepEqual(['D:\\WINNT', undefined, '\\\\server\\share', 'C:\\a:b', 'relative', 'C:\\'].map(at), ['D:\\WINNT\\System32', ...Array(5).fill('C:\\Windows\\System32')]);
});

test('a program that is over is not waited for longer than something it started has to say', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, system } = processes(), { ended } = system.start({ executable: 'C:\\x.exe', args: [] }), [{ child }] = calls;
  let result;
  ended.then(value => { result = value; });
  child.stdout.on('data', () => {});
  child.finish(3);
  t.mock.timers.tick(900);
  child.stdout.write('more');
  await turn();
  t.mock.timers.tick(900);
  await turn();
  assert.equal(result, undefined, 'it still has something to say');
  t.mock.timers.tick(100);
  await turn();
  assert.deepEqual([result, child.stdout.destroyed, child.stderr.destroyed], [{ code: 3, signal: null }, true, true]);
  // The usual end needs no waiting, and one with nothing more to say no more than that second.
  const other = system.start({ executable: 'C:\\x.exe', args: [] }), silent = system.start({ executable: 'C:\\x.exe', args: [] });
  calls[1].child.finish(0);
  calls[1].child.emit('close', 0, null);
  assert.deepEqual(await other.ended, { code: 0, signal: null });
  silent.ended.then(value => { result = value; });
  calls[2].child.finish(4);
  t.mock.timers.tick(1000);
  await turn();
  assert.deepEqual(result, { code: 4, signal: null });
});

test('ending a program ends what it started, by the tool of Windows and by its number', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, system } = processes(), run = system.start({ executable: 'C:\\x.exe', args: [] });
  run.end();
  const [{ child }, killer] = calls;
  assert.deepEqual([killer.file, killer.args, killer.options.windowsHide, killer.options.env], ['C:\\Windows\\System32\\taskkill.exe', ['/T', '/F', '/PID', '4000'], true, { SystemRoot: 'C:\\Windows' }]);
  assert.deepEqual(child.killed, [], 'alone it would leave the others behind');
  killer.child.finish(0);
  assert.deepEqual(child.killed, ['SIGKILL']);
  child.finish(null, 'SIGKILL');
  child.emit('close', null, 'SIGKILL');
  assert.deepEqual(await run.ended, { code: null, signal: 'SIGKILL' });
  // One that is over already needs no tool: its number may be somebody else's by now.
  const over = system.start({ executable: 'C:\\x.exe', args: [] });
  calls[2].child.finish(0);
  over.end();
  assert.equal(calls.length, 3);
  assert.deepEqual(await over.ended, { code: 0, signal: null });
});

test('without that tool the program ends alone, and one that will not end is given up', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, system } = processes({ 'taskkill.exe': child => queueMicrotask(() => child.emit('error', new Error('not there'))) });
  const run = system.start({ executable: 'C:\\x.exe', args: [] });
  run.end();
  await turn();
  assert.deepEqual(calls[0].child.killed, ['SIGKILL']);
  let result;
  run.ended.then(value => { result = value; });
  t.mock.timers.tick(4999);
  await turn();
  assert.equal(result, undefined);
  t.mock.timers.tick(1);
  await turn();
  assert.deepEqual(result, { code: null, signal: 'SIGKILL' });
});

test('what cannot start says so, and a line that is too long never starts', async () => {
  const { calls, system } = processes({ 'broken.exe': () => { throw Object.assign(new Error('spawn UNKNOWN'), { code: 'UNKNOWN' }); } });
  assert.throws(() => system.start({ executable: 'C:\\broken.exe', args: [] }), { code: 'UNSUPPORTED' });
  calls.length = 0;
  const room = 32767 - lineLength(['C:\\x.exe', '']) + 2;
  assert.throws(() => system.start({ executable: 'C:\\x.exe', args: ['x'.repeat(room + 1)] }), { code: 'LINE_TOO_LONG' });
  assert.equal(calls.length, 0);
  system.start({ executable: 'C:\\x.exe', args: ['x'.repeat(room)] });
  assert.equal(calls.length, 1);
});

test('the length of a line is counted with its quotes and backslashes', () => {
  for (const [args, line] of [[['x.exe'], 'x.exe'], [['x.exe', 'a', 'bc'], 'x.exe a bc'], [['x.exe', ''], 'x.exe ""'], [['x.exe', 'a b'], 'x.exe "a b"'], [['x.exe', 'a\tb'], 'x.exe "a\tb"'],
    [['x.exe', 'a\\b'], 'x.exe a\\b'], [['x.exe', 'a\\'], 'x.exe a\\'], [['x.exe', 'a b\\'], 'x.exe "a b\\\\"'], [['x.exe', 'a"b'], 'x.exe "a\\"b"'], [['x.exe', 'a\\"b'], 'x.exe "a\\\\\\"b"'],
    [['x.exe', 'a\\\\b c'], 'x.exe "a\\\\b c"'], [['x.exe', 'a\nb'], 'x.exe a\nb']]) assert.equal(lineLength(args), line.length + 1, line);
});

const layout = (...roots) => Object.fromEntries(roots.flatMap(root => [[root + '\\cmd\\git.exe', stat()], [root + '\\etc\\gitconfig', stat()]]));

test('Git is looked for where it is installed, then on the search path, and only as a whole', async () => {
  const find = (files, more, real) => create({ env: { ...env, ...more }, fs: disk(files, real) }).git().catch(({ code }) => code);
  const everybody = 'C:\\Program Files\\Git', own = 'C:\\Users\\Lin\\AppData\\Local\\Programs\\Git', other = 'D:\\开发 工具\\Git', scoop = 'C:\\Users\\Lin\\scoop\\apps\\git\\current';
  const PATH = 'C:\\Windows\\System32;"D:\\开发 工具\\Git\\cmd";relative\\cmd;\\\\server\\Git\\cmd';
  assert.equal(await find(layout(everybody, own, other), { PATH }), everybody + '\\cmd\\git.exe');
  assert.equal(await find(layout(own, other), { PATH }), own + '\\cmd\\git.exe');
  assert.equal(await find(layout(other), { PATH }), other + '\\cmd\\git.exe');
  assert.equal(await find(layout(other)), 'GIT_MISSING');
  // Scoop keeps each version in a folder of its own behind a junction.
  const version = 'C:\\Users\\Lin\\scoop\\apps\\git\\2.51.0';
  assert.equal(await find(layout(version), {}, { [scoop + '\\cmd\\git.exe']: version + '\\cmd\\git.exe' }), version + '\\cmd\\git.exe');
  // A file that only passes the call on to a Git somewhere else, one on the network and a folder of that name.
  assert.equal(await find({ 'D:\\shims\\cmd\\git.exe': stat() }, { PATH: 'D:\\shims\\cmd' }), 'GIT_MISSING');
  const share = '\\\\server\\Git';
  assert.equal(await find(layout(share), { PATH }), 'GIT_MISSING');
  assert.equal(await find(layout(share), {}, { [own + '\\cmd\\git.exe']: share + '\\cmd\\git.exe' }), 'GIT_MISSING', 'nor behind a drive or a link');
  assert.equal(await find({ ...layout(everybody), [everybody + '\\cmd\\git.exe']: stat({ isFile: () => false }) }), 'GIT_MISSING');
});

// What `git config` answers, and the options made of it.
async function settings(rows, { code = 0, err = '' } = {}) {
  const { calls, system } = processes({ 'git.exe': (child) => setImmediate(() => {
    child.stdout.write(rows.map(([scope, key, value]) => scope + '\0' + key + (value === undefined ? '' : '\n' + value) + '\0').join(''));
    child.stderr.end(err);
    setImmediate(() => {
      child.finish(code);
      child.emit('close', code, null);
    });
  }) });
  const given = await system.gitSettings({ git: 'C:\\Program Files\\Git\\cmd\\git.exe', root: 'C:\\Users\\Lin\\project' });
  return { given, calls };
}

test('the settings that decide whether a folder looks changed are the owner\'s own, the last one of each', async () => {
  const { given, calls } = await settings([['system', 'core.autocrlf', 'true'], ['system', 'core.symlinks', 'false'], ['global', 'core.autocrlf', 'input'], ['global', 'core.longpaths'],
    ['local', 'core.symlinks', 'true'], ['local', 'core.eol', 'lf; rm -rf'], ['global', 'safe.directory', 'C:/Users/Lin/project'], ['global', 'safe.directory', 'C:/somewhere/else'],
    ['local', 'safe.directory', '*'], ['system', 'safe.directory', 'D:/work/*']]);
  assert.deepEqual(given, ['-c', 'core.autocrlf=input', '-c', 'core.symlinks=true', '-c', 'core.longpaths=true', '-c', 'safe.directory=C:/Users/Lin/project', '-c', 'safe.directory=D:/work/*']);
  const [{ args, options }] = calls, asked = name => new RegExp(args.at(-1)).test(name);
  assert.deepEqual(['core.autocrlf', 'core.eol', 'core.longpaths', 'core.symlinks', 'core.fscache', 'safe.directory'].filter(name => !asked(name)), []);
  assert.deepEqual(['core.editor', 'core.fsmonitor', 'core.hookspath', 'core.sshcommand', 'core.eolx', 'filter.lfs.clean', 'alias.status', 'include.path'].filter(asked), []);
  assert.deepEqual([args.slice(0, 4), options.env.USERPROFILE, options.env.GIT_CONFIG_NOSYSTEM, options.windowsHide], [['config', '--null', '--show-scope', '--get-regexp'], 'C:\\Users\\Lin', undefined, true]);
  assert.deepEqual((await settings([['global', 'safe.directory', '*'], ['global', 'safe.directory', '']])).given, [], 'an empty one takes back those before it');
  assert.deepEqual((await settings([], { code: 1 })).given, [], 'none is set');
  await assert.rejects(settings([], { code: 1, err: 'fatal: bad config' }), { code: 1 });
  await assert.rejects(settings([], { code: 128 }), { code: 128 });
});

test('Git runs in the project, away from the settings of the computer and the network, and ends when it says too much', async () => {
  const { calls, system } = processes(), project = { git: 'C:\\Program Files\\Git\\cmd\\git.exe', root: 'C:\\Users\\Lin\\project' };
  const read = system.readGit(project, ['status'], { LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1' });
  const { child, options } = calls[0];
  assert.deepEqual([options.cwd, options.env.HOME, options.env.USERPROFILE, options.env.GIT_ALLOW_PROTOCOL, options.env.GIT_CONFIG_NOSYSTEM, options.env.PATH],
    [project.root, 'C:\\Windows\\nobody', 'C:\\Windows\\nobody', 'none', '1', 'C:\\Windows\\System32']);
  child.stdout.write('# branch');
  await turn();
  child.finish(0);
  child.emit('close', 0, null);
  assert.deepEqual(await read, { stdout: '# branch', stderr: '' });
  const large = system.readGit(project, ['status'], {});
  calls[1].child.stdout.write(Buffer.alloc(1024 * 1024 + 1));
  await turn();
  calls[1].child.stdout.write('and more');
  await turn();
  assert.deepEqual(calls.slice(2).map(({ file }) => path.win32.basename(file)), ['taskkill.exe'], 'once');
  calls[1].child.emit('close', null, 'SIGKILL');
  await assert.rejects(large, { code: 'TOO_LARGE' });
  // A checkout only says whether it went well: any word on its error output is a no.
  for (const [said, code, failed] of [['', 0, false], ['warning: x', 0, true], ['', 1, true]]) {
    const done = system.writeGit(project, ['worktree', 'add'], {}), { child } = calls.at(-1);
    child.stderr.write(said);
    await turn();
    child.finish(code);
    child.emit('close', code, null);
    assert.deepEqual(await done, { stderr: failed });
  }
});

// ---- On a real Windows ----

test('the length of a line is what Windows makes of it, and the longest one starts', windowsProgram, async (t) => {
  const program = await compile(path.join(await temporary(t, 'a folder '), 'devtool'));
  const run = (...args) => isolation.launch(program, ['do', ...args], 20000, 1 << 20);
  for (const args of [[], ['say', ''], ['say', 'two words'], ['say', 'a"b\\"c\\\\ d\\'], ['say', '任务 😀'], ['say', '\\\\']]) {
    const { stdout } = await run('line', ...args);
    assert.equal(Number.parseInt(stdout, 10) + 1, lineLength([program, 'do', 'line', ...args]), args.join());
  }
  const filler = 'x'.repeat(32767 - lineLength([program, 'do', 'line', 'say', '']) + 2);
  assert.equal(Number.parseInt((await run('line', 'say', filler)).stdout, 10), 32766);
  await assert.rejects(run('line', 'say', filler + 'x'), { code: 'LINE_TOO_LONG' });
});

test('no window comes up, and the working folder is one of the system', windowsProgram, async (t) => {
  const program = await compile(path.join(await temporary(t), 'devtool'));
  const { stdout } = await isolation.launch(program, ['do', 'window', 'cwd'], 20000, 65536);
  assert.deepEqual(stdout.trim().split('\n'), ['no window', 'ok ' + process.env.SystemRoot + '\\System32'].map(line => line));
});

test('with a program that takes too long goes everything it started', windowsProgram, async (t) => {
  const folder = await temporary(t), program = await compile(path.join(folder, 'devtool')), [own, child] = ['own', 'child'].map(name => path.join(folder, name));
  const running = isolation.launch(program, ['do', 'pid', own, 'leave', '120000', child, 'sleep', '120000'], 4000, 65536);
  const pid = async note => Number(await fs.readFile(note, 'utf8').catch(() => 0));
  running.catch(() => {});
  assert.ok(await until(async () => await pid(child) > 0, 3500), 'the other one is there');
  assert.ok(alive(await pid(own)) && alive(await pid(child)));
  await assert.rejects(running, { code: 'TIMEOUT' });
  assert.ok(await until(async () => !alive(await pid(own)) && !alive(await pid(child))));
});

test('something a program leaves behind does not keep its answer', windowsProgram, async (t) => {
  const folder = await temporary(t), program = await compile(path.join(folder, 'devtool')), note = path.join(folder, 'child');
  const child = async () => Number(await fs.readFile(note, 'utf8').catch(() => 0));
  try {
    const started = Date.now();
    const { code, stdout } = await isolation.launch(program, ['do', 'leave', '60000', note, 'say', 'done'], 30000, 65536);
    assert.ok(Date.now() - started < 10000, `${Date.now() - started} ms`);
    assert.deepEqual([code, stdout.includes('done')], [0, true]);
    assert.ok(await until(async () => alive(await child())), 'it goes on');
  } finally {
    // Its file cannot be removed before it is over.
    if (alive(await child())) process.kill(await child(), 'SIGKILL');
    await until(async () => !alive(await child()));
  }
});

test('a file that is no program for this computer does not start', onWindows, async (t) => {
  const file = path.join(await temporary(t), 'multica.exe');
  await fs.writeFile(file, image());
  await assert.rejects(isolation.runProgram({ executable: file, args: ['--help'], timeoutMs: 20000 }), { code: 'UNSUPPORTED' });
  await assert.rejects(isolation.runProgram({ executable: file + '.gone', args: ['--help'], timeoutMs: 20000 }), { code: 'UNSUPPORTED' });
});

test('the CLI is taken from its real folder only, and noticed when it is another one', onWindows, async (t) => {
  const root = await temporary(t), folder = path.join(root, 'bin'), file = path.join(folder, 'multica.exe'), bytes = image();
  await fs.mkdir(folder);
  await fs.writeFile(file, bytes);
  const fingerprint = createHash('sha256').update(bytes).digest('hex');
  const found = await executables.inspect(folder);
  assert.deepEqual([found.executable, found.file, found.fingerprint], [file, 'multica.exe', fingerprint]);
  assert.equal((await executables.inspect(folder.toUpperCase())).fingerprint, fingerprint);
  await found.verify();
  // A folder that leads there, the same place over the network, as a device and by its short name.
  await fs.symlink(folder, path.join(root, 'junction'), 'junction');
  const short = path.join(root, 'A LONG~1');
  await fs.mkdir(path.join(root, 'a long name for a folder'));
  await fs.copyFile(file, path.join(root, 'a long name for a folder', 'multica.exe'));
  for (const other of [path.join(root, 'junction'), '\\\\localhost\\' + folder.replace(':', '$'), '\\\\127.0.0.1\\' + folder.replace(':', '$'), '\\\\?\\' + folder, short, gitPath(folder), folder + '\\']) {
    await assert.rejects(executables.inspect(other), { code: 'UNTRUSTED_BINARY' }, other);
  }
  // The same bytes with their old date, but written again.
  const { atime, mtime } = await fs.stat(file);
  await fs.writeFile(file, bytes);
  await fs.utimes(file, atime, mtime);
  await assert.rejects(found.verify(), { code: 'CLI_CHANGED' });
  const now = await executables.inspect(folder, fingerprint);
  await fs.rename(file, file + '.old');
  await assert.rejects(now.verify(), { code: 'CLI_CHANGED' });
  await fs.copyFile(file + '.old', file);
  await assert.rejects(now.verify(), { code: 'CLI_CHANGED' });
  await fs.rm(file);
  await fs.symlink(file + '.old', file);
  await assert.rejects(executables.inspect(folder), { code: 'UNTRUSTED_BINARY' });
});
