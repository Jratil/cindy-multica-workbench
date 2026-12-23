import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import project from '../../../plugin/node/project/project.cjs';
import multica from '../../../plugin/node/multica/handler.cjs';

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

test('local project inspection reads a clean fixture, detects changes, and refuses an unfinished operation', { skip: process.platform !== 'darwin' }, async (t) => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sample project ')));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const git = ['/Library/Developer/CommandLineTools/usr/bin/git', '/Applications/Xcode.app/Contents/Developer/usr/bin/git'].find((file) => {
    try { return execFileSync(file, ['--version'], { env: {}, encoding: 'utf8' }).startsWith('git version'); } catch { return false; }
  });
  if (!git) return t.skip('No system Git');
  const fixture = (args) => execFileSync(git, args, { cwd: root, env: { HOME: root, GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' } });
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

async function checkoutFixture(t) {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sample checkout ')));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const git = ['/Library/Developer/CommandLineTools/usr/bin/git', '/Applications/Xcode.app/Contents/Developer/usr/bin/git'].find((program) => {
    try { return execFileSync(program, ['--version'], { env: {}, encoding: 'utf8' }).startsWith('git version'); } catch { return false; }
  });
  if (!git) return t.skip('No system Git');
  const directory = path.join(tmp, 'project');
  const checkoutKey = 'a1b2c3';
  const parent = path.join(directory, '.worktrees');
  const ignore = path.join(parent, '.gitignore');
  const destination = path.join(parent, 'feature-DEMO-23-' + checkoutKey);
  await fs.mkdir(directory, { mode: 0o700 });
  const file = path.join(directory, 'demo.txt');
  const fixture = (...args) => execFileSync(git, args, { cwd: directory, encoding: 'utf8', env: { HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C' } }).trim();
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

test('a new worktree starts at the inspected commit and leaves pending edits, the index and hooks alone', { skip: process.platform !== 'darwin' }, async (t) => {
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
  assert.equal((await fs.stat(destination)).mode & 0o777, 0o700);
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

test('checkout suffixes and branch names are single path components and existing slots cannot be reused', { skip: process.platform !== 'darwin' }, async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const { tmp, parent, ignore, destination, create, fixture, checkoutKey, worktreeBranch, preview } = c;
  const outside = path.join(tmp, 'outside');
  await fs.mkdir(outside, { mode: 0o700 });
  const refused = async (error = 'WORKTREE_SETUP') => assert.deepEqual(await create(), { ok: false, error });
  await fs.symlink(outside, parent);
  await refused();
  await fs.unlink(parent);
  await fs.mkdir(parent);
  await fs.chmod(parent, 0o777);
  await refused();
  await fs.chmod(parent, 0o755);
  const original = path.join(tmp, 'sentinel');
  await fs.writeFile(original, '*\n', { mode: 0o600 });
  await fs.symlink(original, ignore);
  await refused();
  await fs.unlink(ignore);
  await fs.link(original, ignore);
  await refused();
  await fs.unlink(ignore);
  await fs.writeFile(ignore, '*\n', { mode: 0o600 });
  await fs.chmod(ignore, 0o666);
  await refused();
  await fs.chmod(ignore, 0o600);
  await fs.symlink(outside, destination);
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

test('tracked slot reservations block a specific checkout even when staged for deletion', { skip: process.platform !== 'darwin' }, async t => {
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

test('an already ignored shared parent keeps other worktrees and needs no private directory or extra files', { skip: process.platform !== 'darwin' }, async t => {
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

test('a pre-existing ignore file can cover the new leaf without being rewritten', { skip: process.platform !== 'darwin' }, async t => {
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

test('a flattened name including the suffix must fit a single directory component', { skip: process.platform !== 'darwin' }, async t => {
  const c = await checkoutFixture(t);
  if (!c) return;
  const long = '日'.repeat(42) + '/' + '期'.repeat(41) + '-' + c.checkoutKey;
  assert.equal(Buffer.byteLength(long), 257);
  assert.equal((await c.preview(long, c.checkoutKey)).error, 'BRANCH_INVALID');
  assert.equal((await c.create({ worktreeBranch: long })).error, 'BRANCH_INVALID');
  await assert.rejects(fs.lstat(c.parent), { code: 'ENOENT' });
});

test('a clean checkout stays clean and linked verification requires both back references', { skip: process.platform !== 'darwin' }, async t => {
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

test('checkout previews are opt-in, do not write and keep the current branch available on unsafe sites', { skip: process.platform !== 'darwin' }, async t => {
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
  await fs.symlink(tmp, parent);
  await unavailable();
  await fs.unlink(parent);
  await fs.mkdir(parent, { mode: 0o700 });
  await fs.chmod(parent, 0o500);
  await unavailable();
  await fs.chmod(parent, 0o700);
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

test('conventional and managed worktree paths cannot contain nested checkouts', { skip: process.platform !== 'darwin' }, async t => {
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

test('new branches and directories use exactly one matching suffix and reject forged keys', { skip: process.platform !== 'darwin' }, async t => {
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

test('existing local branches resolve their own commit and create a worktree without touching the branch or main checkout', { skip: process.platform !== 'darwin' }, async t => {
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
  assert.ok(!JSON.stringify(preview).includes(directory));
  const existing = (existingBranch, extra = {}) => call('multica/project', { directory, existingBranch, ...extra });
  assert.deepEqual(await existing('sample'), { ok: true, branch: 'sample', head: current, clean: false, worktreeDir: directory });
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
  assert.deepEqual(await existing(branch), { ...c.expected, branch, worktreeDir: destination });
  assert.equal((await create({ ...args, checkoutKey: 'ffffff' })).ok, false);
  assert.equal(fixture('for-each-ref', '--format=%(refname) %(objectname)'), beforeRefs);
  assert.equal(await fs.readFile(path.join(directory, '.git/logs/refs/heads', branch), 'utf8'), beforeLog);
  assert.equal(fixture('rev-parse', 'HEAD'), current);
  assert.equal(fixture('branch', '--show-current'), 'sample');
});

test('the selected worktree can be outside the project with a different admin ID and uncommitted changes', { skip: process.platform !== 'darwin' }, async t => {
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
  assert.deepEqual(await info(), { ...expected, branch: 'topic/legacy', worktreeDir: b });
  await fs.writeFile(path.join(b, 'demo.txt'), 'staged');
  fixture('-C', b, 'add', 'demo.txt');
  await fs.writeFile(path.join(b, 'demo.txt'), 'local only');
  await fs.writeFile(path.join(b, 'new.txt'), 'untracked');
  const before = fixture('-C', b, 'status', '--porcelain');
  const treeList = fixture('worktree', 'list', '--porcelain');
  assert.deepEqual(await info(), { ...expected, branch: 'topic/legacy', worktreeDir: b, clean: false });
  assert.equal(fixture('-C', b, 'status', '--porcelain'), before);
  assert.equal(fixture('-C', b, 'show', ':demo.txt'), 'staged');
  assert.equal(await fs.readFile(path.join(b, 'demo.txt'), 'utf8'), 'local only');
  assert.equal(fixture('worktree', 'list', '--porcelain'), treeList);
  await fs.writeFile(marker, expected.head);
  assert.equal((await info()).ok, false);
  await fs.unlink(marker);
  await fs.chmod(b, 0o777);
  assert.equal((await info()).ok, false);
  await fs.chmod(b, 0o700);
  const mirror = b + '-mirror';
  await fs.rename(b, mirror);
  await fs.symlink(mirror, b);
  assert.equal((await info()).ok, false);
  await fs.unlink(b);
  assert.equal((await info()).ok, false);
  await fs.rename(mirror, b);
  assert.equal((await info()).ok, true);
  await assert.rejects(fs.lstat(c.parent), { code: 'ENOENT' });
});

test('existing checkout verification rejects stale registrations, duplicate occupancy and cross-repository pointers', { skip: process.platform !== 'darwin' }, async t => {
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
  await fs.writeFile(path.join(admin, 'gitdir'), path.join(other, '.git') + '\n');
  assert.equal((await info()).ok, false);
  await fs.writeFile(path.join(admin, 'gitdir'), path.join(external, '.git') + '\n');
  const forward = path.join(external, '.git');
  const original = await fs.readFile(forward, 'utf8');
  await fs.writeFile(forward, 'gitdir: ' + path.join(other, '.git') + '\n');
  assert.equal((await info()).ok, false);
  await fs.writeFile(forward, original);
  assert.ok((await info()).ok);
});

test('an ignore file that does not cover the checkout is never written to, and none is made where Git tracks one', { skip: process.platform !== 'darwin' }, async t => {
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
