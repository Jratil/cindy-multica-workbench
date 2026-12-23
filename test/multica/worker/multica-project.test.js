// The Git of a project, in repositories made for it. multica-project-gits.test.js runs this file again for every further Git
// of the computer.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import project from '../../../plugin/node/project/project.cjs';
import multica from '../../../plugin/node/multica/handler.cjs';
import { system } from '../../../plugin/node/system/index.cjs';
import { mac, onWindows, temporary, windows } from './fixtures/native.js';

const { gitPath } = system;

// Every Git the worker would take here if it had not found the ones before it. On macOS the command line tools have one, and
// Xcode has another that is often newer.
async function gitsHere() {
  const { realpath } = fs, found = [];
  const hide = mock.method(fs, 'realpath', async (file, ...rest) => {
    const real = await realpath(file, ...rest);
    if (found.includes(real)) throw new Error('found before');
    return real;
  });
  try { for (let git; (git = await system.git().catch(() => null)); ) found.push(git); } finally { hide.mock.restore(); }
  return found;
}
const [first = null, ...others] = await gitsHere(), again = import.meta.url.endsWith('?others');
const versions = again ? others.map(git => ' · ' + execFileSync(git, ['--version'], { encoding: 'utf8' }).trim()) : [''];

/** A test that needs Git: with the one the worker takes, or in the other file with each of the others, by the name of its version. */
function gitTest(name, options, fn = options) {
  for (const [i, git] of (again ? others : [first]).entries()) test(name + versions[i], fn === options ? {} : options, (t) => {
    t.mock.method(system, 'git', async () => git);
    return fn(t);
  });
}

// The system's Git, away from the settings of whoever runs the tests: only the worker reads those, from this folder.
async function gitIn(t, home, more = {}) {
  const git = await system.git();
  if (!git && process.env.CI) throw new Error('these tests need Git here');
  if (!git) return null;
  if (windows) {
    const { HOME } = process.env;
    process.env.HOME = home;
    t.after(() => { if (HOME === undefined) delete process.env.HOME; else process.env.HOME = HOME; });
  }
  const env = { HOME: home, LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', ...more };
  return cwd => (...args) => execFileSync(git, args, { cwd, encoding: 'utf8', env, windowsHide: true }).trim();
}

// Git hides `.git` on Windows, and a hidden file can only be written to where it is.
async function rewrite(file, text) {
  const handle = await fs.open(file, 'r+');
  await handle.truncate();
  await handle.write(text, 0);
  await handle.close();
}

const head = '1'.repeat(40);
const status = (extra = '') => '# branch.oid ' + head + '\0# branch.head feature/date\0' + extra;

test('only a named branch and a complete machine-readable status prove a clean checkout', () => {
  for (const value of [status().slice(0, -1), status().replace('feature/date', '(detached)'), status().replace(head, '(initial)'), status().replace('feature/date', '--arg'), '']) {
    assert.deepEqual(project.projectStatus(value), { ok: false, error: 'BRANCH_UNKNOWN' });
  }
  assert.deepEqual(project.projectStatus(status('# branch.upstream origin/main\0# branch.ab +2 -0\0')), { ok: true, branch: 'feature/date', head, clean: true });
  for (const extra of ['? hidden-text\0', '1 M. …\0', 'u U. …\0', 'unexpected\0']) {
    const r = project.projectStatus(status(extra));
    assert.equal(r.clean, false);
    assert.equal(JSON.stringify(r).includes('hidden-text'), false);
  }
});

gitTest('local project inspection reads a clean fixture, detects changes, and refuses an unfinished operation', async (t) => {
  const root = await temporary(t, 'sample project ');
  const git = await gitIn(t, await temporary(t));
  if (!git) return t.skip('No system Git');
  const fixture = args => git(root)(...args);
  const inspect = () => project.checkProject({ directory: root });
  assert.equal((await inspect()).error, 'BRANCH_UNKNOWN');
  fixture(['init', '-q', '-b', 'sample']);
  assert.equal((await inspect()).error, 'BRANCH_UNKNOWN');
  fixture(['-c', 'user.name=Sample', '-c', 'user.email=sample@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'Initial test fixture']);
  const first = await inspect();
  assert.equal(first.branch, 'sample');
  assert.equal(first.clean, true);
  await fs.writeFile(path.join(root, 'private-file'), 'dummy');
  assert.equal((await inspect()).clean, false);
  await fs.writeFile(path.join(root, '.git', 'MERGE_HEAD'), first.head);
  assert.equal((await inspect()).error, 'BRANCH_UNKNOWN');
});

test('without a Git that its owner can install, the project says just that', async (t) => {
  const directory = await temporary(t, 'sample project ');
  let code = 'GIT_MISSING';
  t.mock.method(system, 'git', async () => { throw Object.assign(new Error(code), { code }); });
  assert.deepEqual(await project.checkProject({ directory }), { ok: false, error: 'GIT_MISSING' });
  code = 'ANYTHING_ELSE';
  assert.deepEqual(await project.checkProject({ directory }), { ok: false, error: 'BRANCH_UNKNOWN' });
});

async function checkoutFixture(t, more) {
  const tmp = await temporary(t, 'sample checkout ');
  const git = await gitIn(t, tmp, more);
  if (!git) return t.skip('No system Git');
  const directory = path.join(tmp, 'project');
  const checkoutKey = 'a1b2c3';
  const parent = path.join(directory, '.worktrees');
  const ignore = path.join(parent, '.gitignore');
  const destination = path.join(parent, 'feature-DEMO-23-' + checkoutKey);
  await fs.mkdir(directory, { mode: 0o700 });
  const file = path.join(directory, 'demo.txt');
  const fixture = git(directory);
  fixture('init', '-q', '-b', 'sample');
  await fs.writeFile(file, 'base');
  await fs.writeFile(path.join(directory, '.gitignore'), 'scratch\n');
  fixture('add', 'demo.txt', '.gitignore');
  fixture('-c', 'user.name=Sample', '-c', 'user.email=sample@example.invalid', 'commit', '-qm', 'Sample');
  const worktreeBranch = 'feature/DEMO-23-' + checkoutKey;
  const expected = { ok: true, branch: 'sample', head: fixture('rev-parse', 'HEAD'), clean: true };
  const call = multica.createHandler({});
  const preview = (name, key) => call('multica/project', { directory, worktreeBranch: name, ...(key === undefined ? {} : { checkoutKey: key }) });
  const create = (overrides = {}) => call('multica/worktree', {
    directory, checkoutKey, worktreeBranch, head: expected.head, base: expected.branch, ...overrides,
  });
  return { tmp, directory, parent, ignore, destination, file, fixture, worktreeBranch, expected, call, preview, create, checkoutKey };
}

gitTest('a new worktree starts at the inspected commit and leaves pending edits, the index and hooks alone', async (t) => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { directory, file, fixture, worktreeBranch, expected, call, preview, create, destination, parent, ignore } = c;
  await fs.writeFile(file, 'staged');
  fixture('add', 'demo.txt');
  await fs.writeFile(file, 'unstaged');
  await fs.writeFile(path.join(directory, 'extra.txt'), 'untracked');
  await fs.writeFile(path.join(directory, '.git/hooks/post-checkout'), '#!/bin/sh\necho ran > hook-marker\n', { mode: 0o755 });
  const status = fixture('status', '--porcelain', '--untracked-files=all');
  const config = fixture('config', '--local', '--list');
  assert.deepEqual(await preview(worktreeBranch), { ...expected, clean: false });
  for (const name of ['sample', 'SAMPLE', 'sample/another']) assert.equal((await preview(name)).error, 'BRANCH_EXISTS');
  for (const name of ['', 'HEAD', 'bad..ref', 'bad/.hidden', 'bad.lock/ref', '-x', 'refs/../main', 'a b', 'bad//ref', 'ref;whoami', 'ref\n']) {
    assert.equal((await preview(name)).error, 'BRANCH_INVALID', JSON.stringify(name));
  }
  for (const bad of [{ taskId: 'unknown' }, { base: 'other' }, { head }, { destination }, { worktreeBranch: 'sample' },
    { directory: directory + '/../project' }, { worktreeBranch: 'a/../../main' }, { worktreeBranch: '--force' },
    { worktreeBranch: 'test.lock' }, { extra: true }]) assert.equal((await create(bad)).ok, false);
  for (const checkoutKey of ['', '012345', '12345', '1234567', '123456', 'abcdef123456', '12345g', '12345A', '1'.repeat(11), '1'.repeat(13), 'ABCDEF012345', '0'.repeat(11) + 'g', '../bad/path', '--force', null, 123456]) {
    assert.equal((await create({ checkoutKey })).error, 'INVALID_PARAMS');
    assert.equal((await preview(worktreeBranch, checkoutKey)).error, 'INVALID_PARAMS');
  }
  await assert.rejects(fs.lstat(parent), { code: 'ENOENT' });
  assert.equal(fixture('branch', '--format=%(refname:short)'), 'sample');
  assert.deepEqual(await create(), { ok: true, head: expected.head, clean: true, branch: worktreeBranch });
  assert.equal((await call('multica/project', { directory: destination, linkedFrom: directory })).clean, true);
  assert.equal((await call('multica/project', { directory: destination, linkedFrom: destination })).ok, false);
  assert.equal(await fs.readFile(path.join(destination, 'demo.txt'), 'utf8'), 'base');
  assert.deepEqual((await fs.readdir(destination)).sort(), ['.git', '.gitignore', 'demo.txt']);
  if (mac) assert.equal((await fs.stat(destination)).mode & 0o777, 0o700);
  assert.equal(path.basename(destination), 'feature-DEMO-23-a1b2c3');
  assert.equal(await fs.readFile(ignore, 'utf8'), '/.gitignore\n/*-' + '[0-9a-f]'.repeat(6) + '/\n');
  const firstIgnore = await fs.stat(ignore);
  assert.equal(await fs.readFile(file, 'utf8'), 'unstaged');
  assert.equal(fixture('show', ':demo.txt'), 'staged');
  assert.equal(fixture('branch', '--show-current'), 'sample');
  assert.equal(await fs.readFile(path.join(directory, 'extra.txt'), 'utf8'), 'untracked');
  assert.equal((await create()).ok, false);
  assert.equal((await preview('feature')).error, 'BRANCH_EXISTS');
  const other = '9876ac';
  const next = path.join(parent, 'topic-' + other);
  const followup = await create({ checkoutKey: other, worktreeBranch: 'topic-' + other });
  assert.deepEqual(followup, { ok: true, head: expected.head, clean: true, branch: 'topic-' + other });
  assert.deepEqual(await call('multica/project', { directory: next, linkedFrom: directory }), followup);
  assert.equal((await fs.stat(ignore)).ino, firstIgnore.ino);
  assert.equal((await fs.stat(ignore)).mtimeMs, firstIgnore.mtimeMs);
  assert.equal(fixture('status', '--porcelain', '--untracked-files=all'), status);
  assert.equal(fixture('config', '--local', '--list'), config);
  assert.equal(await fs.readFile(path.join(directory, '.gitignore'), 'utf8'), 'scratch\n');
  await assert.rejects(fs.lstat(path.join(directory, '.cindy-worktrees')), { code: 'ENOENT' });
});

gitTest('a new worktree has everything as it was committed, and packed branches and the settings stay as they are', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, directory, destination, worktreeBranch, fixture, create } = c, packed = path.join(directory, '.git', 'packed-refs');
  // On Windows the worker takes files out with the line endings their owner has set. The Git of the test goes by the same word.
  if (windows) await fs.writeFile(path.join(tmp, '.gitconfig'), '[core]\n\tautocrlf = true\n');
  if (mac) {
    await fs.writeFile(path.join(directory, 'run.sh'), '#!/bin/sh\n', { mode: 0o755 });
    await fs.symlink('demo.txt', path.join(directory, 'link'));
  }
  await fs.mkdir(path.join(directory, 'deep', 'er'), { recursive: true });
  await fs.writeFile(path.join(directory, 'deep', 'er', 'note.txt'), 'below');
  fixture('add', '.');
  fixture('-c', 'user.name=Sample', '-c', 'user.email=sample@example.invalid', 'commit', '-qm', 'More');
  fixture('branch', 'feature/zero');
  fixture('pack-refs', '--all');
  const head = fixture('rev-parse', 'HEAD'), before = [await fs.readFile(packed, 'utf8'), fixture('config', '--local', '--list'), (await fs.readdir(path.dirname(packed))).sort().join()];
  const { writeGit } = system, kept = [];
  t.mock.method(system, 'writeGit', (project, args, env, scope) => { kept.push(!!scope.existing); return writeGit(project, args, env, scope); });
  assert.deepEqual(await create({ head }), { ok: true, branch: worktreeBranch, head, clean: true });
  assert.deepEqual(kept, [false, true], 'the branch is made first, and nothing may write to it while the files come');
  assert.deepEqual([fixture('-C', destination, 'status', '--porcelain'), fixture('-C', destination, 'ls-files'), fixture('rev-parse', worktreeBranch)], ['', fixture('ls-files'), head]);
  // A status believes what Git noted of the files when it wrote them, so what is in each of them is compared with the commit.
  const files = ['.gitignore', 'deep/er/note.txt', 'demo.txt', ...(mac ? ['run.sh'] : [])];
  assert.equal(fixture('-C', destination, 'hash-object', ...files), fixture('rev-parse', ...files.map(file => 'HEAD:' + file)));
  assert.equal(await fs.readFile(path.join(destination, '.gitignore'), 'utf8'), windows ? 'scratch\r\n' : 'scratch\n');
  if (mac) assert.deepEqual([(await fs.stat(path.join(destination, 'run.sh'))).mode & 0o100, await fs.readlink(path.join(destination, 'link'))], [0o100, 'demo.txt']);
  // Nothing else of the repository was written to: the one new thing in it is the folder of its worktrees.
  const after = (await fs.readdir(path.dirname(packed))).filter(name => name !== 'worktrees').sort().join();
  assert.deepEqual([await fs.readFile(packed, 'utf8'), fixture('config', '--local', '--list'), after], before);
});

gitTest('checkout suffixes and branch names are single path components and existing slots cannot be reused', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, parent, ignore, destination, create, fixture, checkoutKey, worktreeBranch, preview } = c;
  const outside = path.join(tmp, 'outside');
  await fs.mkdir(outside, { mode: 0o700 });
  const refused = async (error = 'WORKTREE_SETUP') => assert.deepEqual(await create(), { ok: false, error });
  await fs.symlink(outside, parent, 'junction');
  await refused();
  await fs.unlink(parent);
  await fs.mkdir(parent);
  // Windows does not say who else may write to a folder.
  if (mac) {
    await fs.chmod(parent, 0o777);
    await refused();
    await fs.chmod(parent, 0o755);
  }
  const original = path.join(tmp, 'sentinel');
  await fs.writeFile(original, '*\n', { mode: 0o600 });
  await fs.symlink(original, ignore);
  await refused();
  await fs.unlink(ignore);
  await fs.link(original, ignore);
  await refused();
  await fs.unlink(ignore);
  await fs.writeFile(ignore, '*\n', { mode: 0o600 });
  if (mac) {
    await fs.chmod(ignore, 0o666);
    await refused();
    await fs.chmod(ignore, 0o600);
  }
  await fs.symlink(outside, destination, 'junction');
  await refused('WORKTREE_CONFLICT');
  await fs.unlink(destination);
  await fs.mkdir(destination, { mode: 0o700 });
  await refused('WORKTREE_CONFLICT');
  await fs.writeFile(path.join(destination, '.hidden'), 'keep');
  await refused('WORKTREE_CONFLICT');
  assert.equal((await preview(worktreeBranch, checkoutKey)).error, 'WORKTREE_CONFLICT');
  assert.equal(await fs.readFile(path.join(destination, '.hidden'), 'utf8'), 'keep');
  assert.deepEqual(await fs.readdir(outside), []);
  assert.equal(fixture('branch', '--format=%(refname:short)'), 'sample');
  await fs.rename(destination, path.join(parent, 'unrelated'));
  const admin = path.join(c.directory, '.git', 'worktrees', path.basename(destination));
  await fs.mkdir(admin, { recursive: true });
  assert.equal((await preview(worktreeBranch, checkoutKey)).error, 'WORKTREE_CONFLICT');
  await refused('WORKTREE_CONFLICT');
  await assert.rejects(fs.lstat(destination), { code: 'ENOENT' });
  assert.equal(fixture('branch', '--format=%(refname:short)'), 'sample');
});

gitTest('tracked slot reservations block a specific checkout even when staged for deletion', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { destination, ignore, fixture, create, preview, checkoutKey, worktreeBranch } = c;
  const relative = '.worktrees/' + path.basename(destination);
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  await fs.writeFile(ignore, '*\n', { mode: 0o600 });
  await fs.writeFile(path.join(destination, 'tracked'), 'inside');
  fixture('add', '-f', relative);
  await fs.rm(destination, { recursive: true });
  assert.equal((await preview(worktreeBranch, checkoutKey)).error, 'WORKTREE_CONFLICT');
  assert.equal((await create()).error, 'WORKTREE_CONFLICT');
  fixture('-c', 'user.name=Sample', '-c', 'user.email=sample@example.invalid', 'commit', '-qm', 'Reserve slot');
  fixture('rm', '--cached', '-r', relative);
  assert.equal((await preview(worktreeBranch, checkoutKey)).error, 'WORKTREE_CONFLICT');
  assert.equal((await create({ head: fixture('rev-parse', 'HEAD') })).error, 'WORKTREE_CONFLICT');
  await assert.rejects(fs.lstat(destination), { code: 'ENOENT' });
  assert.equal(fixture('branch', '--format=%(refname:short)'), 'sample');
});

gitTest('an already ignored shared parent keeps other worktrees and needs no private directory or extra files', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { directory, parent, ignore, call, fixture, create, expected } = c;
  await fs.appendFile(path.join(directory, '.git', 'info', 'exclude'), '\n/.worktrees/\n');
  await fs.mkdir(parent, { mode: 0o755 });
  for (const topic of ['calendar', 'dates']) {
    fixture('worktree', 'add', '--quiet', '--no-track', '-b', topic, path.join(parent, topic), expected.head);
  }
  const existing = fixture('worktree', 'list', '--porcelain');
  const old = await fs.readFile(path.join(directory, '.git', 'info', 'exclude'), 'utf8');
  const before = await fs.readdir(parent);
  const catalog = await call('multica/project', { directory, checkoutPreview: true });
  assert.equal(catalog.checkoutAvailable, true);
  assert.deepEqual(catalog.branches.map(b => b.branch).sort(), ['calendar', 'dates', 'sample']);
  assert.deepEqual(await fs.readdir(parent), before);
  const worktreeBranch = 'feature/日历/修复-42-7351af';
  const relocated = path.join(parent, 'feature-日历-修复-42-7351af');
  const result = await create({ checkoutKey: '7351af', worktreeBranch });
  assert.deepEqual(result, { ...expected, branch: worktreeBranch });
  assert.equal(fixture('-C', relocated, 'branch', '--show-current'), worktreeBranch);
  const after = fixture('worktree', 'list', '--porcelain');
  for (const entry of existing.split('\n\n')) assert.ok(after.includes(entry));
  assert.equal(await fs.readFile(path.join(directory, '.git', 'info', 'exclude'), 'utf8'), old);
  await assert.rejects(fs.lstat(ignore), { code: 'ENOENT' });
  assert.equal(fixture('status', '--porcelain', '--untracked-files=all'), '');
});

gitTest('a pre-existing ignore file can cover the new leaf without being rewritten', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { parent, ignore, fixture, create } = c;
  await fs.mkdir(parent);
  const content = '# local worktrees\n/*/\n';
  await fs.writeFile(ignore, content, { mode: 0o600 });
  fixture('add', '-f', '.worktrees/.gitignore');
  const before = fixture('status', '--porcelain', '--untracked-files=all');
  const prior = await fs.stat(ignore);
  assert.equal((await create()).ok, true);
  assert.equal((await fs.stat(ignore)).ino, prior.ino);
  assert.equal((await fs.stat(ignore)).mtimeMs, prior.mtimeMs);
  assert.equal(await fs.readFile(ignore, 'utf8'), content);
  assert.equal(fixture('status', '--porcelain', '--untracked-files=all'), before);
});

gitTest('a flattened name including the suffix must fit a single directory component', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const long = '日'.repeat(42) + '/' + '期'.repeat(41) + '-' + c.checkoutKey;
  assert.equal(Buffer.byteLength(long), 257);
  assert.equal((await c.preview(long, c.checkoutKey)).error, 'BRANCH_INVALID');
  assert.equal((await c.create({ worktreeBranch: long })).error, 'BRANCH_INVALID');
  await assert.rejects(fs.lstat(c.parent), { code: 'ENOENT' });
});

gitTest('a clean checkout stays clean and linked verification requires both back references', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { directory, destination, fixture, create, call, expected } = c;
  assert.equal((await create()).ok, true);
  assert.equal(fixture('status', '--porcelain'), '');
  assert.deepEqual(await call('multica/project', { directory }), expected);
  const verify = () => call('multica/project', { directory: destination, linkedFrom: directory });
  const nested = await call('multica/project', { directory: destination, checkoutPreview: true });
  assert.equal(nested.checkoutAvailable, false);
  assert.deepEqual(nested.branches.map(b => b.branch), [c.worktreeBranch, 'sample']);
  assert.equal((await call('multica/project', { directory: destination, worktreeBranch: 'nested' })).error, 'WORKTREE_UNAVAILABLE');
  assert.equal((await create({ directory: destination, base: c.worktreeBranch, worktreeBranch: 'nested' })).ok, false);
  await assert.rejects(fs.lstat(path.join(destination, '.worktrees')), { code: 'ENOENT' });
  const admin = path.join(directory, '.git', 'worktrees', path.basename(destination));
  for (const name of ['commondir', 'gitdir']) {
    const file = path.join(admin, name);
    const saved = await fs.readFile(file);
    await fs.writeFile(file, '../wrong\n');
    assert.equal((await verify()).ok, false);
    await fs.writeFile(file, saved);
    assert.equal((await verify()).ok, true);
  }
});

gitTest('checkout previews are opt-in, do not write and keep the current branch available on unsafe sites', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, directory, parent, ignore, call, preview, expected, worktreeBranch, checkoutKey } = c;
  const projectInfo = checkoutPreview => call('multica/project', { directory, checkoutPreview });
  assert.deepEqual(await projectInfo(false), expected);
  assert.equal((await projectInfo('true')).error, 'INVALID_PARAMS');
  assert.deepEqual(await projectInfo(true), { ...expected, checkoutAvailable: true, branches: [{ branch: 'sample', head: expected.head, checkedOut: true }] });
  assert.deepEqual(await preview(worktreeBranch), expected);
  await assert.rejects(fs.lstat(parent), { code: 'ENOENT' });
  const unavailable = async () => {
    const status = await call('multica/project', { directory });
    assert.equal(status.ok, true);
    assert.equal(status.branch, expected.branch);
    assert.deepEqual(await projectInfo(true), { ...status, checkoutAvailable: false, branches: [{ branch: 'sample', head: status.head, checkedOut: true }] });
    assert.equal((await preview(worktreeBranch)).error, 'WORKTREE_UNAVAILABLE');
  };
  await fs.symlink(tmp, parent, 'junction');
  await unavailable();
  await fs.unlink(parent);
  await fs.mkdir(parent, { mode: 0o700 });
  if (mac) {
    await fs.chmod(parent, 0o500);
    await unavailable();
    await fs.chmod(parent, 0o700);
  }
  const other = path.join(parent, 'another');
  await fs.mkdir(other, { mode: 0o700 });
  // Unknown branch-specific rules cannot be decided before the name is known.
  assert.equal((await preview(worktreeBranch, checkoutKey)).error, 'WORKTREE_UNAVAILABLE');
  assert.deepEqual(await fs.readdir(parent), ['another']);
  await fs.writeFile(ignore, 'other\n');
  assert.equal((await preview(worktreeBranch, checkoutKey)).error, 'WORKTREE_UNAVAILABLE');
  assert.equal(await fs.readFile(ignore, 'utf8'), 'other\n');
  await fs.writeFile(ignore, '/.gitignore\n/feature-*/\n', { mode: 0o600 });
  assert.equal((await projectInfo(true)).checkoutAvailable, true);
  assert.equal((await preview(worktreeBranch, checkoutKey)).ok, true);
  assert.equal((await preview('fix/other-' + checkoutKey, checkoutKey)).error, 'WORKTREE_UNAVAILABLE');
  assert.equal(await fs.readFile(ignore, 'utf8'), '/.gitignore\n/feature-*/\n');
  await assert.rejects(fs.lstat(c.destination), { code: 'ENOENT' });
  await fs.writeFile(ignore, '*\n', { mode: 0o600 });
  assert.deepEqual(await projectInfo(true), { ...expected, checkoutAvailable: true, branches: [{ branch: 'sample', head: expected.head, checkedOut: true }] });
  assert.deepEqual((await fs.readdir(parent)).sort(), ['.gitignore', 'another']);
});

gitTest('conventional and managed worktree paths cannot contain nested checkouts', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  let from = c.directory;
  for (const container of ['.worktrees', '.claude/worktrees', '.cindy-worktrees', '.xdt-worktrees']) {
    const base = path.join(c.tmp, container);
    await fs.mkdir(base, { recursive: true });
    const directory = path.join(base, 'sample');
    await fs.rename(from, directory);
    from = directory;
    const info = await c.call('multica/project', { directory, checkoutPreview: true });
    assert.deepEqual(info, { ...c.expected, checkoutAvailable: false, branches: [{ branch: 'sample', head: c.expected.head, checkedOut: true }] });
    assert.equal((await c.call('multica/project', { directory, worktreeBranch: 'next' })).error, 'WORKTREE_UNAVAILABLE');
    assert.equal((await c.create({ directory })).ok, false);
    await assert.rejects(fs.lstat(path.join(directory, '.worktrees')), { code: 'ENOENT' });
  }
});

gitTest('new branches and directories use exactly one matching suffix and reject forged keys', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { checkoutKey, worktreeBranch, preview, create, fixture } = c;
  for (const name of ['feature/no-suffix', 'feature/other-000000000000', 'x'.repeat(154) + '-' + checkoutKey, 'feature/-' + checkoutKey]) {
    assert.equal((await preview(name, checkoutKey)).error, 'BRANCH_INVALID');
    assert.equal((await create({ worktreeBranch: name })).error, 'BRANCH_INVALID');
  }
  assert.equal((await create({ existing: 'yes' })).error, 'INVALID_PARAMS');
  assert.equal((await create({ existing: true })).error, 'INVALID_PARAMS');
  assert.equal((await c.call('multica/project', { directory: c.directory, checkoutKey })).error, 'INVALID_PARAMS');
  assert.equal((await c.call('multica/project', { directory: c.directory, existingBranch: 'sample', worktreeBranch })).error, 'INVALID_PARAMS');
  assert.equal((await c.call('multica/project', { directory: c.directory, existingBranch: 'sample', linkedFrom: c.directory })).error, 'INVALID_PARAMS');
  assert.equal((await c.call('multica/project', { directory: c.directory, existingBranch: '--bad' })).error, 'BRANCH_INVALID');
  assert.equal((await preview(worktreeBranch, checkoutKey)).ok, true);
  await assert.rejects(fs.lstat(c.parent), { code: 'ENOENT' });
  assert.equal((await create()).ok, true);
  assert.equal(fixture('-C', c.destination, 'branch', '--show-current'), worktreeBranch);
  assert.equal(path.basename(c.destination), worktreeBranch.replaceAll('/', '-'));
});

gitTest('existing local branches resolve their own commit and create a worktree without touching the branch or main checkout', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { directory, parent, file, fixture, call, create, checkoutKey } = c;
  const branch = 'feature/previous';
  fixture('branch', branch);
  fixture('update-ref', 'refs/remotes/origin/other', c.expected.head);
  fixture('tag', 'a-tag');
  await fs.writeFile(file, 'next');
  fixture('add', 'demo.txt');
  fixture('-c', 'user.name=Sample', '-c', 'user.email=sample@example.invalid', 'commit', '-qm', 'Later');
  await fs.writeFile(file, 'local draft');
  const current = fixture('rev-parse', 'HEAD');
  const beforeRefs = fixture('for-each-ref', '--format=%(refname) %(objectname)');
  const beforeLog = await fs.readFile(path.join(directory, '.git/logs/refs/heads', branch), 'utf8');
  const preview = await call('multica/project', { directory, checkoutPreview: true });
  assert.deepEqual(preview.branches, [
    { branch: 'sample', head: current, checkedOut: true },
    { branch, head: c.expected.head, checkedOut: false },
  ]);
  assert.equal(preview.clean, false);
  assert.ok(!gitPath(JSON.stringify(preview)).includes(gitPath(directory)));
  const existing = (existingBranch, extra = {}) => call('multica/project', { directory, existingBranch, ...extra });
  assert.deepEqual(await existing('sample'), { ok: true, branch: 'sample', head: current, clean: false, worktreeDir: gitPath(directory) });
  assert.equal((await existing('origin/other')).error, 'BRANCH_CHANGED');
  assert.equal((await existing('a-tag')).error, 'BRANCH_CHANGED');
  assert.equal((await existing('feature/PREVIOUS')).error, 'BRANCH_CHANGED');
  assert.deepEqual(await existing(branch, { checkoutKey }), { ...c.expected, branch, worktreeDir: '' });
  await assert.rejects(fs.lstat(parent), { code: 'ENOENT' });
  const args = { existing: true, worktreeBranch: branch, base: branch };
  assert.equal((await create({ ...args, head: current })).ok, false);
  await assert.rejects(fs.lstat(parent), { code: 'ENOENT' });
  assert.deepEqual(await create(args), { ...c.expected, branch });
  const destination = path.join(parent, 'feature-previous-' + checkoutKey);
  assert.equal(fixture('-C', destination, 'branch', '--show-current'), branch);
  assert.equal(await fs.readFile(path.join(destination, 'demo.txt'), 'utf8'), 'base');
  assert.equal(await fs.readFile(file, 'utf8'), 'local draft');
  assert.deepEqual(await existing(branch), { ...c.expected, branch, worktreeDir: gitPath(destination) });
  assert.equal((await create({ ...args, checkoutKey: 'ffffff' })).ok, false);
  assert.equal(fixture('for-each-ref', '--format=%(refname) %(objectname)'), beforeRefs);
  assert.equal(await fs.readFile(path.join(directory, '.git/logs/refs/heads', branch), 'utf8'), beforeLog);
  assert.equal(fixture('rev-parse', 'HEAD'), current);
  assert.equal(fixture('branch', '--show-current'), 'sample');
});

gitTest('the selected worktree can be outside the project with a different admin ID and uncommitted changes', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, directory, fixture, call, expected, checkoutKey } = c;
  const a = path.join(tmp, 'first', 'same-leaf');
  const b = path.join(tmp, 'other workspace', '2026-01-02', 'same-leaf');
  for (const [at, name] of [[a, 'example'], [b, 'topic/legacy']]) {
    await fs.mkdir(path.dirname(at), { recursive: true });
    fixture('worktree', 'add', '--quiet', '--no-track', '-b', name, at, expected.head);
  }
  const admin = (await fs.readFile(path.join(b, '.git'), 'utf8')).slice('gitdir: '.length).trim();
  assert.notEqual(path.basename(admin), path.basename(b));
  const marker = path.join(admin, 'MERGE_HEAD');
  const info = () => call('multica/project', { directory, existingBranch: 'topic/legacy', checkoutKey });
  assert.deepEqual(await info(), { ...expected, branch: 'topic/legacy', worktreeDir: gitPath(b) });
  await fs.writeFile(path.join(b, 'demo.txt'), 'staged');
  fixture('-C', b, 'add', 'demo.txt');
  await fs.writeFile(path.join(b, 'demo.txt'), 'local only');
  await fs.writeFile(path.join(b, 'new.txt'), 'untracked');
  const before = fixture('-C', b, 'status', '--porcelain');
  const treeList = fixture('worktree', 'list', '--porcelain');
  assert.deepEqual(await info(), { ...expected, branch: 'topic/legacy', worktreeDir: gitPath(b), clean: false });
  assert.equal(fixture('-C', b, 'status', '--porcelain'), before);
  assert.equal(fixture('-C', b, 'show', ':demo.txt'), 'staged');
  assert.equal(await fs.readFile(path.join(b, 'demo.txt'), 'utf8'), 'local only');
  assert.equal(fixture('worktree', 'list', '--porcelain'), treeList);
  await fs.writeFile(marker, expected.head);
  assert.equal((await info()).ok, false);
  await fs.unlink(marker);
  if (mac) {
    await fs.chmod(b, 0o777);
    assert.equal((await info()).ok, false);
    await fs.chmod(b, 0o700);
  }
  const mirror = b + '-mirror';
  await fs.rename(b, mirror);
  await fs.symlink(mirror, b, 'junction');
  assert.equal((await info()).ok, false);
  await fs.unlink(b);
  assert.equal((await info()).ok, false);
  await fs.rename(mirror, b);
  assert.equal((await info()).ok, true);
  await assert.rejects(fs.lstat(c.parent), { code: 'ENOENT' });
});

gitTest('existing checkout verification rejects stale registrations, duplicate occupancy and cross-repository pointers', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, directory, fixture, call, expected } = c;
  const external = path.join(tmp, 'existing'), other = path.join(tmp, 'other');
  fixture('worktree', 'add', '--quiet', '--no-track', '-b', 'other', external, expected.head);
  const admin = path.join(directory, '.git/worktrees/existing');
  const info = () => call('multica/project', { directory, existingBranch: 'other' });
  const alias = path.join(directory, '.git/worktrees/duplicate');
  await fs.cp(admin, alias, { recursive: true });
  assert.equal((await info()).error, 'WORKTREE_CONFLICT');
  await fs.rm(alias, { recursive: true });
  await fs.mkdir(other);
  fixture('-C', other, 'init', '-b', 'other', '-q');
  const back = path.join(admin, 'gitdir'), forward = path.join(external, '.git');
  const [reference, original] = [await fs.readFile(back, 'utf8'), await fs.readFile(forward, 'utf8')];
  assert.equal(reference, gitPath(forward) + '\n');
  await rewrite(back, gitPath(path.join(other, '.git')) + '\n');
  assert.equal((await info()).ok, false);
  await rewrite(back, reference);
  await rewrite(forward, 'gitdir: ' + gitPath(path.join(other, '.git')) + '\n');
  assert.equal((await info()).ok, false);
  await rewrite(forward, original);
  assert.ok((await info()).ok);
});

gitTest('an ignore file that does not cover the checkout is never written to, and none is made where Git tracks one', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { parent, ignore, create, fixture, checkoutKey, worktreeBranch, preview } = c;
  const refused = async () => {
    assert.equal((await preview(worktreeBranch, checkoutKey)).error, 'WORKTREE_UNAVAILABLE');
    assert.equal((await create()).ok, false);
  };
  await fs.mkdir(parent, { mode: 0o700 });
  await fs.writeFile(ignore, '/.gitignore\n/fix-*/\n', { mode: 0o600 });
  await refused();
  assert.equal(await fs.readFile(ignore, 'utf8'), '/.gitignore\n/fix-*/\n');
  fixture('add', '-f', '.worktrees/.gitignore');
  await fs.unlink(ignore);
  await refused();
  assert.deepEqual(await fs.readdir(parent), []);
  fixture('rm', '--cached', '.worktrees/.gitignore');
  assert.equal((await create()).ok, true);
});

gitTest('a project is taken by its own name only, not through a link and not by another way to it', async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, directory, call, expected } = c;
  await fs.symlink(directory, path.join(tmp, 'link'), 'junction');
  for (const odd of [path.join(tmp, 'link'), 'project', '']) assert.equal((await call('multica/project', { directory: odd })).ok, false, odd);
  assert.deepEqual(await call('multica/project', { directory }), expected);
});

// ---- Windows ----

gitTest('on Windows a project has two spellings, and a checkout works from either', onWindows, async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { directory, expected, call, create, destination, worktreeBranch } = c;
  for (const spelled of [gitPath(directory), directory.toUpperCase(), gitPath(directory).toLowerCase()]) assert.deepEqual(await call('multica/project', { directory: spelled }), expected, spelled);
  for (const odd of ['\\\\localhost\\' + directory.replace(':', '$'), '\\\\?\\' + directory, directory + '\\', directory + '\\.', directory.slice(2)]) {
    assert.equal((await call('multica/project', { directory: odd })).ok, false, odd);
  }
  // As Cindy names it.
  assert.deepEqual(await create({ directory: gitPath(directory) }), { ...expected, branch: worktreeBranch });
  assert.equal((await call('multica/project', { directory: gitPath(directory) + '/.worktrees/' + path.basename(destination), linkedFrom: gitPath(directory) })).clean, true);
  assert.deepEqual(await call('multica/project', { directory: gitPath(directory), existingBranch: worktreeBranch }),
    { ...expected, branch: worktreeBranch, worktreeDir: gitPath(destination) });
  for (const name of ['con/x', 'x/nul', 'aux.txt']) assert.equal((await c.preview(name + '-9876ac', '9876ac')).error, 'BRANCH_INVALID', name);
  assert.equal((await c.preview('console/null-9876ac', '9876ac')).ok, true);
});

gitTest('on Windows a worktree is known by its records, however the paths in them are spelled', onWindows, async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, directory, fixture, expected, call, create, destination, worktreeBranch: branch } = c, admin = path.join(directory, '.git', 'worktrees', path.basename(destination));
  assert.ok((await create({ directory: directory.toLowerCase() })).ok);
  // As from a shell that stands in a folder with letters of its own.
  const odd = (file) => gitPath(directory).toUpperCase() + gitPath(file).slice(directory.length) + '\n';
  await rewrite(path.join(destination, '.git'), 'gitdir: ' + odd(admin));
  await rewrite(path.join(admin, 'gitdir'), odd(path.join(destination, '.git')));
  await rewrite(path.join(admin, 'commondir'), odd(path.join(directory, '.git')));
  assert.deepEqual(await call('multica/project', { directory: destination, linkedFrom: directory }), { ...expected, branch });
  assert.deepEqual(await call('multica/project', { directory, existingBranch: branch }), { ...expected, branch, worktreeDir: gitPath(destination) });
  assert.equal((await call('multica/project', { directory: destination, linkedFrom: destination })).ok, false);
  // One outside of the project is a project of its own, and gets worktrees as well.
  const outside = path.join(tmp, 'elsewhere'), record = path.join(directory, '.git', 'worktrees', 'elsewhere');
  fixture('worktree', 'add', '-q', '-b', 'topic', outside);
  await rewrite(path.join(outside, '.git'), 'gitdir: ' + odd(record));
  await rewrite(path.join(record, 'gitdir'), gitPath(outside).toUpperCase() + '/.git\n');
  const next = { directory: outside, base: 'topic', worktreeBranch: 'feature/next-9876ac', checkoutKey: '9876ac' };
  assert.deepEqual(await create(next), { ...expected, branch: next.worktreeBranch });
});

gitTest('on Windows the owner\'s line endings make no folder look changed, and a new checkout has them', onWindows, async t => {
  // Git as the owner has it: the installer turns this on for the whole computer.
  const c = await checkoutFixture(t, { GIT_CONFIG_NOSYSTEM: '0' });
  if (!c) return;
  const { tmp, directory, call, create, fixture, destination } = c;
  // A file with the endings of Windows only looks right to the last one, so that comes last.
  for (const autocrlf of ['false', 'input', 'true']) {
    await fs.writeFile(path.join(tmp, '.gitconfig'), `[core]\n\tautocrlf = ${autocrlf}\n`);
    const ending = autocrlf === 'true' ? '\r\n' : '\n', name = autocrlf + '.txt';
    await fs.writeFile(path.join(directory, name), ['one', 'two', ''].join(ending));
    fixture('add', name);
    fixture('-c', 'user.name=Sample', '-c', 'user.email=sample@example.invalid', 'commit', '-qm', autocrlf);
    assert.equal(fixture('status', '--porcelain'), '', autocrlf);
    // Git only compares the text of a file that looks touched.
    const later = new Date(Date.now() + 60000);
    await fs.utimes(path.join(directory, name), later, later);
    assert.equal((await call('multica/project', { directory })).clean, true, autocrlf);
  }
  assert.equal((await create({ head: fixture('rev-parse', 'HEAD') })).clean, true);
  assert.equal(await fs.readFile(path.join(destination, 'true.txt'), 'utf8'), 'one\r\ntwo\r\n');
  assert.equal(fixture('-C', destination, 'status', '--porcelain'), '');
});

gitTest('on Windows a folder of another account is read once its owner has called it safe', onWindows, async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, directory, call, expected } = c;
  const icacls = (...args) => execFileSync(process.env.SystemRoot + '\\System32\\icacls.exe', args, { stdio: 'ignore', windowsHide: true });
  try { icacls(directory, '/setowner', 'SYSTEM', '/T', '/C', '/Q'); } catch { return t.skip('the account running the tests may not give a folder away'); }
  const info = () => call('multica/project', { directory, checkoutPreview: true });
  // An empty entry takes back what the computer may have for everybody.
  await fs.writeFile(path.join(tmp, '.gitconfig'), '[safe]\n\tdirectory =\n');
  assert.equal((await info()).checkoutAvailable ?? false, false);
  await fs.appendFile(path.join(tmp, '.gitconfig'), `\tdirectory = ${gitPath(directory)}\n`);
  const { branches, ...rest } = await info();
  assert.deepEqual([rest, branches.length], [{ ...expected, checkoutAvailable: true }, 1]);
});
