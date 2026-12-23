// The extension files in a folder and the programs they name, in temporary folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import handlerModule from '../../../plugin/node/multica/extensions/handler.cjs';
import programs from '../../../plugin/node/multica/extensions/programs.cjs';
import executable from '../../../plugin/node/shared/executable.cjs';
import { onMac, temporary } from './fixtures/extension.js';

const { createExtensionHandler } = handlerModule;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const refused = (reply, error) => assert.deepEqual(reply, { ok: false, error });

async function setUp(t) {
  const root = await temporary(t), home = path.join(root, 'home'), kept = path.join(home, '.multica', 'extensions'), team = path.join(root, 'team');
  await fs.mkdir(kept, { recursive: true });
  await fs.mkdir(team);
  const handler = createExtensionHandler({ home });
  const files = async (...directories) => {
    const reply = await handler('extension/files', { directories });
    assert.equal(reply.ok, true);
    return reply.files;
  };
  return { root, home, kept, team, handler, files };
}

test('the extension files of each folder are listed by name, those kept with the CLI always', onMac, async (t) => {
  const { kept, team, files } = await setUp(t);
  await fs.writeFile(path.join(team, 'b.multica.json'), '{"multica":1}');
  await fs.writeFile(path.join(team, 'a.multica.json'), '任务 "x"\n');
  await fs.writeFile(path.join(kept, 'own.multica.json'), '');
  for (const name of ['notes.json', 'a.multica.json.bak', '.hidden.multica.json', '._b.multica.json', 'line\nbreak.multica.json', 'multica.json']) await fs.writeFile(path.join(team, name), '{}');
  await fs.mkdir(path.join(team, 'deeper'));
  await fs.writeFile(path.join(team, 'deeper', 'c.multica.json'), '{}');
  const own = { path: path.join(kept, 'own.multica.json'), directory: kept, name: 'own.multica.json', text: '', digest: sha('') };
  assert.deepEqual(await files(team), [
    { path: path.join(team, 'a.multica.json'), directory: team, name: 'a.multica.json', text: '任务 "x"\n', digest: sha('任务 "x"\n') },
    { path: path.join(team, 'b.multica.json'), directory: team, name: 'b.multica.json', text: '{"multica":1}', digest: sha('{"multica":1}') },
    own,
  ]);
  assert.deepEqual(await files(), [own]);
  // A folder that is not there has nothing in it, and neither has a file. One asked for twice is read once.
  assert.deepEqual(await files(path.join(team, 'gone'), path.join(team, 'notes.json'), kept, kept), [own]);
  await fs.rm(kept, { recursive: true });
  assert.deepEqual(await files(), []);
});

test('only readable files of the owner give their text; anything else says what is wrong with it', onMac, async (t) => {
  const { root, team, files } = await setUp(t);
  const at = name => path.join(team, name + '.multica.json');
  const large = 'x'.repeat(64 * 1024);
  await fs.writeFile(at('a-full'), large);
  await fs.writeFile(at('b-over'), large + 'x');
  await fs.writeFile(at('c-bytes'), Buffer.from([0x7b, 0xff, 0x7d]));
  await fs.writeFile(path.join(root, 'elsewhere.json'), '{"multica":1}');
  await fs.symlink(path.join(root, 'elsewhere.json'), at('d-link'));
  await fs.symlink(path.join(root, 'nothing'), at('e-dangling'));
  await fs.mkdir(at('f-folder'));
  // Opening a pipe waits for whoever writes into it.
  execFileSync('/usr/bin/mkfifo', [at('g-pipe')]);
  await fs.writeFile(at('h-closed'), '{}', { mode: 0 });
  await fs.writeFile(at('i-marked'), '\ufeff{"multica":1}');
  const seen = Object.fromEntries((await files(team)).map(file => [file.name[0], file.problem || (file.text === large ? 'whole' : file.text.slice(0, 40))]));
  assert.deepEqual(seen, { a: 'whole', b: 'TOO_LONG', c: 'UNREADABLE', d: 'UNREADABLE', e: 'UNREADABLE', f: 'UNREADABLE', g: 'UNREADABLE', h: 'UNREADABLE', i: '{"multica":1}' });
  assert.deepEqual((await files(team))[1], { path: at('b-over'), directory: team, name: 'b-over.multica.json', problem: 'TOO_LONG' });
  // Files of somebody else.
  t.mock.method(process, 'getuid', () => 4242);
  assert.deepEqual([...new Set((await files(team)).map(file => file.problem))], ['UNREADABLE']);
});

test('a listing ends at forty files and stays small enough for one reply', onMac, async (t) => {
  const { team, kept, handler, files } = await setUp(t);
  for (let i = 10; i < 55; i++) await fs.writeFile(path.join(team, i + '.multica.json'), '{}');
  await fs.writeFile(path.join(kept, 'last.multica.json'), '{}');
  const listed = await files(team);
  assert.deepEqual([listed.length, listed[0].name, listed[39].name], [40, '10.multica.json', '49.multica.json']);
  // Quotes and line breaks take more room in a reply than in a file.
  for (let i = 10; i < 55; i++) await fs.writeFile(path.join(team, i + '.multica.json'), '"\n'.repeat(16 * 1024));
  const reply = await handler('extension/files', { directories: [team] });
  assert.equal(reply.files.length, 40);
  assert.ok(Buffer.byteLength(JSON.stringify(reply)) < 900 * 1024);
  const fits = reply.files.filter(file => file.text);
  assert.ok(fits.length >= 10 && fits.every((file, i) => file === reply.files[i]), `${fits.length} whole files, the first ones`);
  assert.ok(reply.files.slice(fits.length).every(file => file.problem === 'TOO_LONG'));
});

test('folders that are no plain path are refused, those on volumes and in apps are not looked into', onMac, async (t) => {
  const { root, team, handler, files } = await setUp(t);
  for (const bad of ['team', './team', team + '/', team + '/../team', '/a\nb', '/a\u202eb', '', '/' + 'x'.repeat(4096), 7, null]) {
    refused(await handler('extension/files', { directories: [bad] }), 'INVALID_PARAMS');
  }
  for (const params of [{ directories: Array(17).fill(team) }, { directories: team }, {}, { directories: [], more: 1 }, null, []]) {
    refused(await handler('extension/files', params), 'INVALID_PARAMS');
  }
  const app = path.join(root, 'Sample.app', 'data');
  await fs.mkdir(app, { recursive: true });
  await fs.writeFile(path.join(app, 'in.multica.json'), '{}');
  await fs.symlink(app, path.join(root, 'shortcut'));
  await fs.writeFile(path.join(team, 'a.multica.json'), '{}');
  await fs.symlink(team, path.join(root, 'team-link'));
  const listed = await files('/Volumes/Sample', '/Network/Sample', '/net/sample', app, path.join(root, 'shortcut'), path.join(root, 'team-link'));
  // A folder may be reached through a link; its files are named by the path that was asked for.
  assert.deepEqual(listed.map(file => file.path), [path.join(root, 'team-link', 'a.multica.json')]);
});

// A header like a native program's, enough for the file checks. Nothing here is run.
function image() {
  const bytes = Buffer.alloc(80);
  bytes.writeUInt32LE(0xfeedfacf, 0);
  bytes.writeUInt32LE(process.arch === 'arm64' ? 0x0100000c : 0x01000007, 4);
  bytes.writeUInt32LE(2, 12);
  return bytes;
}

async function put(file, { bytes = image(), mode = 0o755 } = {}) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, bytes);
  await fs.chmod(file, mode);
  return file;
}

test('a program is looked for by name in four folders, and the first one that has it decides', onMac, async (t) => {
  const { root, home } = await setUp(t);
  assert.deepEqual(programs.places(home), [home + '/.multica/bin', home + '/.local/bin', '/opt/homebrew/bin', '/usr/local/bin']);
  const folders = ['one', 'two', 'three'].map(name => path.join(root, name));
  const find = async (name) => {
    const seen = [];
    const { state, location, executable: file } = await programs.findProgram(name, { home, folders, inspect: async (real) => {
      seen.push(real);
      await executable.inspectProgram(real);
    } });
    return { state, location, file, seen };
  };
  const first = path.join(folders[0], 'devtool'), second = path.join(folders[1], 'devtool'), third = path.join(folders[2], 'devtool');
  await put(third);
  assert.deepEqual(await find('devtool'), { state: 'ok', location: third, file: third, seen: [third] });
  await put(second);
  assert.equal((await find('devtool')).location, second);
  // What a shell would pass over: a link to nothing, a folder with that name.
  await fs.mkdir(folders[0]);
  await fs.symlink(path.join(root, 'removed'), first);
  assert.equal((await find('devtool')).location, second);
  await fs.rm(first);
  await fs.mkdir(first);
  assert.equal((await find('devtool')).location, second);
  // A script in front hides the program behind it, as it does in a shell.
  await fs.rmdir(first);
  await put(first, { bytes: '#!/bin/sh\nexec devtool "$@"\n' + ' '.repeat(80) });
  assert.deepEqual(await find('devtool'), { state: 'unsupported', location: first, file: undefined, seen: [first] });
  assert.deepEqual(await find('other'), { state: 'missing', location: undefined, file: undefined, seen: [] });
});

test('a program passes with an owner, mode and format like the CLI, a link by the file it leads to', onMac, async (t) => {
  const { root, home, handler } = await setUp(t);
  const bin = path.join(home, '.local', 'bin');
  const state = async (name) => {
    const reply = await handler('extension/programs', { commands: [name] });
    assert.deepEqual(Object.keys(reply.programs), [name]);
    return reply.programs[name];
  };
  const real = await put(path.join(root, 'versions', '1.2', 'devtool-real'));
  await fs.mkdir(bin, { recursive: true });
  await fs.symlink('../../../versions/1.2/devtool-real', path.join(bin, 'devtool'));
  const found = { state: 'ok', location: '~/.local/bin/devtool' }, unsuited = { state: 'unsupported', location: '~/.local/bin/devtool' };
  assert.deepEqual(await state('devtool'), found);
  for (const mode of [0o775, 0o757, 0o644, 0o4755, 0o2755]) {
    await fs.chmod(real, mode);
    assert.deepEqual(await state('devtool'), unsuited, mode.toString(8));
  }
  await fs.chmod(real, 0o755);
  // A folder on the way that others may write into.
  await fs.chmod(path.dirname(real), 0o777);
  assert.deepEqual(await state('devtool'), unsuited);
  await fs.chmod(path.dirname(real), 0o755);
  await fs.link(real, path.join(root, 'second-name'));
  assert.deepEqual(await state('devtool'), unsuited, 'a second name for the same file');
  await fs.rm(path.join(root, 'second-name'));
  assert.deepEqual(await state('devtool'), found);
  const uid = process.getuid();
  const getuid = t.mock.method(process, 'getuid', () => uid + 1);
  assert.deepEqual(await state('devtool'), unsuited, 'somebody else\'s file');
  getuid.mock.restore();
  // Another processor, and a text that is no program at all.
  const foreign = image();
  foreign.writeUInt32LE(process.arch === 'arm64' ? 0x01000007 : 0x0100000c, 4);
  for (const bytes of [foreign, '#!/usr/bin/env node\n' + ' '.repeat(80), 'short']) {
    await put(real, { bytes });
    assert.deepEqual(await state('devtool'), unsuited);
  }
  // In an app, and the CLI itself under another name.
  for (const file of [path.join(root, 'Sample.app', 'devtool'), path.join(root, 'cli', 'multica')]) {
    await put(file);
    await fs.rm(path.join(bin, 'devtool'));
    await fs.symlink(file, path.join(bin, 'devtool'));
    assert.deepEqual(await state('devtool'), unsuited, file);
  }
});

test('folders that administrators may write into are fine, as Homebrew keeps them', onMac, async (t) => {
  const { root, home, handler } = await setUp(t);
  const cellar = path.join(root, 'Cellar'), file = await put(path.join(cellar, 'devtool', 'bin', 'devtool'));
  await fs.mkdir(path.join(home, '.local', 'bin'), { recursive: true });
  await fs.symlink(file, path.join(home, '.local', 'bin', 'devtool'));
  const state = async () => (await handler('extension/programs', { commands: ['devtool'] })).programs.devtool.state;
  await fs.chmod(cellar, 0o775);
  const ADMIN = 80, uid = process.getuid();
  if ((await fs.stat(cellar)).gid !== ADMIN) assert.equal(await state(), 'unsupported');
  try { await fs.chown(cellar, uid, ADMIN); } catch { return t.diagnostic('the account running the tests is no administrator'); }
  assert.equal(await state(), 'ok');
  // Everybody is still too many, and the program itself is only the owner's to write.
  await fs.chmod(cellar, 0o777);
  assert.equal(await state(), 'unsupported');
  await fs.chmod(cellar, 0o775);
  await fs.chown(file, uid, ADMIN);
  await fs.chmod(file, 0o775);
  assert.equal(await state(), 'unsupported');
});

test('only plain names are looked for, and never the connected CLI', onMac, async (t) => {
  const { handler } = await setUp(t);
  for (const name of ['multica', 'Multica', 'MULTICA', '../devtool', '/bin/ls', 'a/b', '-x', '.devtool', '', 'a b', 'a\n', 'ä', 'x'.repeat(65), 1, null]) {
    refused(await handler('extension/programs', { commands: [name] }), 'INVALID_PARAMS');
  }
  refused(await handler('extension/programs', { commands: Array(17).fill('devtool-absent') }), 'INVALID_PARAMS');
  refused(await handler('extension/programs', { commands: 'devtool-absent' }), 'INVALID_PARAMS');
  assert.deepEqual(await handler('extension/programs', { commands: [] }), { ok: true, programs: {} });
  // Names every object has are names like any other.
  assert.deepEqual(await handler('extension/programs', { commands: ['constructor-absent', 'toString'] }),
    { ok: true, programs: { 'constructor-absent': { state: 'missing' }, toString: { state: 'missing' } } });
});
