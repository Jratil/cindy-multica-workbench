// The service and the page for a computer with Windows: how its paths are compared, shown and confirmed, for which shell a
// line is copied, and what is said where there is no sandbox. The host and the worker are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MulticaService } from '../../../src/multica/service/service.js';
import { placeKey, programIn, projectRootOf, samePlace, windowsPath } from '../../../src/multica/shared/folders.js';
import { cliCommandLine, cliRunInput } from '../../../src/multica/panel/commands.js';
import { extensionTabParts } from '../../../src/multica/extensions/page.js';

const id = n => '0e0e0e0e-0000-4000-8000-' + String(n).padStart(12, '0');
const HASH = 'c'.repeat(64), BIN = 'C:\\Users\\Lin\\.multica\\bin', PROJECT = 'C:/Users/Lin/work/dock', HEAD = 'f'.repeat(40);
const fail = error => ({ ok: false, error });
const zh = (text) => text, en = (_, text) => text;

function setup({ connected = true, directory = BIN } = {}) {
  const connection = { id: 'a'.repeat(32), name: 'Board', web: 'https://board.example.test', api: 'https://api.example.test', profile: null, user: '阿杏', workspace: '小岛工作室',
    directory, fingerprint: HASH, actorId: id(1), workspaceId: id(2), capabilities: { list: true, get: true, cliScan: true, cliRun: true } };
  const v = { now: 1000, dialogs: [], requests: [], sends: [], files: {}, projects: [{ id: PROJECT }], folder: BIN };
  v.files['multica.json'] = JSON.stringify({ version: 1, enabled: true, active: connected ? connection.id : '', connections: connected ? [connection] : [], bindings: [], protectedIds: [] });
  const target = where => ({ kind: 'project', id: where, label: 'Dock', detail: where });
  v.replies = {
    locate: { sources: [{ slot: 'multica', directory: BIN, fingerprint: HASH }] }, inspect: { file: 'multica.exe', fingerprint: HASH },
    detect: { version: '1.0.0', capabilities: { list: true }, candidates: [{ web: 'https://board.example.test', api: 'https://api.example.test', profile: null }] },
    probe: { version: '1.0.0', capabilities: { list: true } },
    cliScan: { fingerprint: HASH, version: '1.0.0', partial: false, nodes: [], features: [], capabilities: { cliScan: true, cliRun: true }, location: '~\\.multica\\bin\\multica.exe' },
    project: { branch: 'main', head: HEAD, clean: true, checkoutAvailable: true, branches: [{ branch: 'main', head: HEAD, checkedOut: true }] },
  };
  v.task = { taskId: 'task-1', status: 'active', workspaceKind: 'project', hidden: false, workingDir: PROJECT };
  const host = {
    fs: async ({ op, path, content }) => {
      if (op === 'write') v.files[path] = content;
      return op === 'read' && v.files[path] === undefined ? { ok: false, errorCode: 'NOT_FOUND' } : { ok: true, content: v.files[path] };
    },
    confirm: async (args) => { v.dialogs.push(args); return { ok: true, confirmed: true }; },
    pick: async () => ({ ok: true, path: v.folder }),
    pickModel: async () => ({ ok: true, route: { agentKind: 'codex', providerId: 'sample', model: 'local-model', effort: '', fastMode: false } }),
    node: { request: async ({ method, params }) => {
      v.requests.push([method, params]);
      const reply = v.replies[method.split('/')[1]];
      assert.ok(reply, method);
      return { ok: true, result: { ok: true, ...(typeof reply === 'function' ? reply(params) : reply) } };
    } },
    tasks: { capabilities: async () => ({ createPermissionMode: true, exactRoute: true, imProjects: true, operations: ['get'] }), get: async () => v.task,
      imProjects: async () => ({ projects: v.projects.map(p => ({ directory: p.id, ...p })) }) },
    observe: { projectTasks: async () => ({ tasks: [{ id: 'task-1', archived: false }] }) },
    targets: { list: async ({ targetKind }) => ({ targets: targetKind === 'project' ? [target(PROJECT)] : [{ kind: 'task', id: 'task-0', label: 'Design', detail: 'c:\\users\\lin\\work\\dock' }] }),
      resolve: async () => target(PROJECT), send: async (args) => { v.sends.push(args); return { accepted: true, delivery: 'queue', taskId: 'task-1' }; } },
  };
  v.start = () => { v.service = new MulticaService({ host, now: () => v.now++, models: async () => ({ models: [] }) }); };
  v.start();
  v.call = (op, payload = {}) => v.service.run(op, payload, { viewId: 'one', live: () => true, page: true });
  v.ok = async (op, payload) => { const r = await v.call(op, payload); assert.equal(r.ok, true, op + ' ' + r.error); return r; };
  v.connectionId = connection.id;
  return v;
}

test('what system a computer has shows in its paths', () => {
  assert.deepEqual(['C:\\Users\\Lin', 'd:/work', '~\\.multica\\bin'].filter(path => !windowsPath(path)), []);
  assert.deepEqual(['/Users/lin', '~/.multica/bin', 'C:', 'C:work', '\\\\server\\share', '', undefined, null, ['C:\\work']].filter(windowsPath), []);
  assert.deepEqual([BIN, BIN + '\\', 'D:/bin', '/opt/homebrew/bin', '/opt/homebrew/bin/'].map(programIn),
    [BIN + '\\multica.exe', BIN + '\\multica.exe', 'D:/bin\\multica.exe', '/opt/homebrew/bin/multica', '/opt/homebrew/bin/multica']);
  assert.ok(samePlace('C:\\Users\\Lin\\Work\\', 'c:/users/lin/work') && !samePlace('C:/work', 'C:/works') && !samePlace('/Users/Lin', '/users/lin'));
  assert.deepEqual([placeKey('/a/B/'), placeKey(undefined)], ['/a/B/', undefined], 'any other path stays as it is');
  assert.equal(projectRootOf('C:\\work\\dock\\.worktrees\\a'), 'C:\\work\\dock');
});

test('before a program runs on Windows its whole path and digest are shown, and that nothing shuts it in', async () => {
  for (const [lang, said] of [['zh', 'Windows 没有系统沙箱，它以你的账户权限运行，和在终端里一样。'], ['en', "Windows has no sandbox: it runs with your account's rights, as in a terminal."]]) {
    const found = setup({ connected: false }), scan = await found.ok('detect', { lang });
    assert.equal(scan.file, 'multica.exe');
    const picked = setup({ connected: false }), { pickId, file } = await picked.ok('pick', { lang });
    assert.equal(file, 'multica.exe');
    await picked.ok('probe', { pickId, name: 'Board', web: 'https://board.example.test', api: 'https://api.example.test', profile: null, lang });
    for (const { dialogs: [{ body, danger }] } of [found, picked]) {
      assert.ok(body.includes(said) && body.includes(BIN + '\\multica.exe') && body.endsWith(HASH), body);
      assert.ok(body.length <= 300 && danger);
    }
    // A long path keeps its end, which names the program.
    const deep = setup({ connected: false });
    deep.replies.locate = { sources: [{ slot: 'user', directory: 'C:\\' + 'deep\\'.repeat(60) + 'bin', fingerprint: HASH }] };
    await deep.ok('detect', { lang });
    assert.ok(deep.dialogs[0].body.length <= 300 && deep.dialogs[0].body.includes('deep\\bin\\multica.exe') && deep.dialogs[0].body.endsWith(HASH));
  }
  // On macOS nothing of this is said.
  const mac = setup({ connected: false });
  mac.replies.locate = { sources: [{ slot: 'multica', directory: '/sample/bin', fingerprint: HASH }] };
  await mac.ok('detect');
  assert.doesNotMatch(mac.dialogs[0].body, /Windows|沙箱/);
});

test('the program that was picked is the one of its system', async () => {
  const v = setup({ connected: false });
  v.replies.inspect = { file: 'multica', fingerprint: HASH };
  assert.deepEqual(await v.call('pick'), fail('UNTRUSTED_BINARY'));
  Object.assign(v, { folder: '/sample/bin' });
  assert.equal((await v.ok('pick')).file, 'multica');
  v.replies.inspect.file = 'multica.exe';
  assert.deepEqual(await v.call('pick'), fail('UNTRUSTED_BINARY'));
});

test('the page learns that a connection is on Windows, and not where', async () => {
  const [connection] = (await setup().ok('state')).connections;
  assert.equal(connection.windows, true);
  assert.doesNotMatch(JSON.stringify(connection), /Users|multica\\\\bin/);
  assert.equal(Object.hasOwn((await setup({ directory: '/sample/bin' }).ok('state')).connections[0], 'windows'), false);
});

test('a program on Windows is found again for the news, in a folder of its version as well', async () => {
  for (const [directory, location, same] of [[BIN, '~\\.multica\\bin\\multica.exe', true], ['c:\\users\\lin\\.multica\\bin', '~\\.multica\\bin\\multica.exe', true],
    ['D:\\store\\multica\\2.1.0\\bin', 'D:\\store\\multica\\2.0.0\\bin\\multica.exe', true], ['D:\\other\\bin', '~\\.multica\\bin\\multica.exe', false]]) {
    const v = setup({ directory });
    v.replies.cliScan = { ...v.replies.cliScan, location, nodes: [{ path: 'lamp', summary: '', leaf: true, kind: 'read', place: 'commands' }] };
    assert.equal((await v.ok('cliScan', { connectionId: v.connectionId })).location, location);
    const data = JSON.parse(v.files['multica.json']);
    data.connections[0].fingerprint = 'd'.repeat(64);
    v.files['multica.json'] = JSON.stringify(data);
    v.start();
    assert.equal((await v.ok('state')).news === true, same, directory);
  }
});

test('a computer without Git for Windows says so', async () => {
  const v = setup({ connected: false }), { projects: [{ id: projectId }] } = await v.ok('targets');
  v.replies.project = { ok: false, error: 'GIT_MISSING' };
  assert.deepEqual(await v.call('project', { projectId }), fail('GIT_MISSING'));
});

test('a project is one, however its path is spelled', async () => {
  const v = setup({ connected: false });
  v.projects = [{ id: 'c:\\users\\lin\\work\\dock' }];
  const { projects, tasks } = await v.ok('targets');
  assert.deepEqual([projects.map(p => p.label), tasks.map(t => t.project)], [['Dock'], ['Dock']]);
  const projectId = projects[0].id, seen = await v.ok('project', { projectId });
  assert.deepEqual([seen.worktreeRoot, seen.worktree], [PROJECT + '/.worktrees', true]);
  const start = { projectId, alias: 'Lamp', text: 'Go.', branch: 'main', permission: 'ask' };
  Object.assign(v.task, { workingDir: 'c:/Users/Lin/Work/Dock', projectDir: 'c:\\users\\lin\\work\\dock' });
  const { binding } = await v.ok('start', start);
  assert.deepEqual([binding.placement, binding.pending], [{ project: 'verified', cwd: 'root' }, undefined]);
  // Another folder is still another folder.
  const other = setup({ connected: false });
  other.task.workingDir = PROJECT + '/packages';
  const { projects: [again] } = await other.ok('targets');
  await other.ok('project', { projectId: again.id });
  assert.equal((await other.call('start', { ...start, projectId: again.id })).error, 'PROJECT_UNVERIFIED');
});

test('a folder that got changes meanwhile is named once, whatever its spelling', async () => {
  const v = setup({ connected: false }), main = { branch: 'main', head: HEAD };
  let clean = true;
  v.replies.project = p => p.existingBranch ? { ...main, clean, worktreeDir: 'c:/users/lin/work/dock' } : { ...main, clean: true, branches: [{ ...main, checkedOut: true, treeName: 'dock' }] };
  const projectId = (await v.ok('targets')).projects[0].id, { branches: [{ id: branchId }] } = await v.ok('project', { projectId });
  await v.ok('project', { projectId, branchId });
  clean = false;
  await v.ok('start', { projectId, branchId, alias: 'Lamp', text: 'Go.', branch: 'main', permission: 'ask' });
  assert.equal(v.dialogs[0].body.split('\n')[1], PROJECT, 'no name of a project in front, as another folder has');
});

test('a branch that is checked out somewhere on Windows can be used there', async () => {
  const v = setup({ connected: false }), topic = { branch: 'topic', head: 'e'.repeat(40) };
  v.replies.project = p => p.existingBranch ? { ...topic, clean: true, worktreeDir: 'D:/trees/topic' } :
    { branch: 'main', head: HEAD, clean: true, checkoutAvailable: true, branches: [{ ...topic, checkedOut: true, treeName: 'topic' }] };
  const projectId = (await v.ok('targets')).projects[0].id, { branches: [{ id: branchId }] } = await v.ok('project', { projectId });
  assert.equal((await v.ok('project', { projectId, branchId })).worktreeDir, 'D:/trees/topic');
});

test('while a task is on its way its project counts, whatever slashes and letters its path has', () => {
  const v = setup();
  v.service.data = { bindings: [{ pending: true, projectPath: PROJECT }] };
  assert.deepEqual([PROJECT, 'c:\\users\\lin\\work\\dock', PROJECT + '/packages/a', 'C:/Users/Lin/work', 'C:/Users/Lin/work/dock2', '/Users/lin/work/dock'].map(path => v.service.pendingProject(path)),
    [true, true, true, false, false, false]);
});

test('a line to copy is written for PowerShell where the program is on Windows', () => {
  const line = (value, windows = true) => cliCommandLine('issue create', [], { title: value }, windows).slice('multica issue create --title '.length);
  assert.deepEqual(['plain', 'LAB-237', '首页改版', 'a=b:c/d.e', 'you@example.test', "it's", 'two words', '$HOME `now`', 'a,b', '-1', '@here', '%PATH%', 'a;b', '(x)', 'a|b', '#1', 'x’; rm y'].map(value => line(value)),
    ['plain', 'LAB-237', '首页改版', 'a=b:c/d.e', 'you@example.test', "'it''s'", "'two words'", "'$HOME `now`'", "'a,b'", "'-1'", "'@here'", "'%PATH%'", "'a;b'", "'(x)'", "'a|b'", "'#1'", "'x’’; rm y'"]);
  // What Windows PowerShell hands on: double quotes behind a backslash, and backslashes doubled where they would touch one.
  assert.deepEqual(['say "hi"', 'a"b', 'a\\"b', 'C:\\dir', 'C:\\my dir\\', 'C:\\dir\\'].map(value => line(value)),
    ["'say \\\"hi\\\"'", "'a\\\"b'", "'a\\\\\\\"b'", "'C:\\dir'", "'C:\\my dir\\\\'", "'C:\\dir\\'"]);
  assert.equal(line("it's", false), "'it'\\''s'");
  assert.equal(cliCommandLine('issue metadata set', ['-x', 'a b'], { json: true }, true), "multica issue metadata set --json -- '-x' 'a b'");
  const node = { path: 'issue create', kind: 'change' }, help = { kind: 'change', args: [], flags: [{ name: 'title', type: 'string' }] }, values = { args: [], flags: { title: "it's" } };
  assert.deepEqual([true, undefined].map(windows => cliRunInput(node, help, values, windows)).map(({ line, flags }) => [line, flags.title]),
    [["multica issue create --title 'it''s'", "it's"], ["multica issue create --title 'it'\\''s'", "it's"]]);
});

test('extensions are not there on Windows: one sentence says so, and nothing is read or run for them', async () => {
  const v = setup(), { connectionId } = v;
  const list = await v.ok('extensions', { connectionId, check: true });
  assert.deepEqual(list, { ok: true, items: [], offers: [], absent: true });
  assert.deepEqual(await v.ok('extensionIssue', { connectionId, issueId: id(3) }), { ok: true, sections: [] });
  for (const [op, more] of [['extensionPick'], ['extensionAdd', { offer: 'x' }], ['extensionSwitch', { key: 'x', on: true }], ['extensionQuery', { issueId: id(3), key: 'x', card: 'y' }],
    ['extensionBoard', { issueId: id(3), key: 'x', card: 'y' }], ['extensionPlan', { issueId: id(3), key: 'x', button: 'y' }], ['extensionRun', { plan: 'x' }]]) {
    assert.deepEqual(await v.call(op, { connectionId, ...more }), fail('UNSUPPORTED'), op);
  }
  assert.deepEqual([v.requests, v.dialogs, Object.keys(v.files)], [[], [], ['multica.json']]);
  for (const [t, words] of [[zh, 'Windows 没有沙箱'], [en, 'which Windows does not have']]) {
    const { count, bar, body } = extensionTabParts(list, { sel: '' }, t);
    assert.deepEqual([count, bar, body.includes(words), /<button/.test(body)], ['', '', true, false]);
  }
});

test('a text that is too long for one line on Windows is told as such', async () => {
  const v = setup();
  v.files['multica-cli.json'] = JSON.stringify({ version: 3, scans: [{ fingerprint: HASH, version: '1.0.0', scannedAt: 1, partial: false, features: [],
    nodes: [{ path: 'issue', summary: '', leaf: false, kind: 'blocked' }, { path: 'issue create', summary: '', leaf: true, kind: 'change' }] }] });
  v.replies.cliRun = { ok: false, error: 'LINE_TOO_LONG' };
  assert.deepEqual(await v.call('cliRun', { connectionId: v.connectionId, path: 'issue create', args: [], flags: { title: 'x' }, confirmed: true }), fail('LINE_TOO_LONG'));
});
