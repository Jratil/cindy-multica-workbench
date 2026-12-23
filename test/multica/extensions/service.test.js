// Extensions on the logic page against an in-memory host, board and worker: what the owner approves, what
// a command is filled with, which lane it runs in, and what of its answer the page gets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MulticaService } from '../../../src/multica/service/service.js';
import { MULTICA_FREE, MULTICA_OPS, MulticaRouter } from '../../../src/multica/shared/channel.js';
import { MulticaLink } from '../../../src/multica/panel/link.js';
import { extensionChanges, readExtension } from '../../../src/multica/extensions/format.js';

const id = n => '0d0d0d0d-0000-4000-8000-' + String(n).padStart(12, '0');
const ISSUE = id(3), NEXT = id(4), STORE = 'multica-extensions.json';
const HOME = '/Users/moss', SHARED = HOME + '/.multica/extensions', REPO = HOME + '/work/devtools';
const FINGERPRINT = 'f'.repeat(64);
const updated = '2026-03-01T00:00:00Z';
const fail = (error, about = {}) => ({ ok: false, error, ...about });
const sha = text => createHash('sha256').update(text).digest('hex');
const tick = () => new Promise(resolve => setImmediate(resolve));

const DEV = { command: 'devtool', hosts: ['gateway.example.test', 'http://plain.example.test:8080'], folder: '~/.devtool', help: 'https://docs.example.test/devtool' };
const EXT = {
  multica: 1, key: 'devtools', name: '研发工具', version: '1.2.0', author: '平台组', about: '在任务上看需求和流水线',
  programs: { dev: DEV },
  settings: { repo: { label: '默认仓库', example: 'team/app' }, lines: { label: '条数', optional: true } },
  values: {
    req: { label: '需求号', find: ['external:dev', 'metadata:dev', 'property:需求号', 'text:DEV-#'], ask: 'DEV-…' },
    branch: { label: '分支', find: ['branch'] },
  },
  cards: [
    { key: 'req', name: '需求', run: ['dev', 'plan', 'get', '{req}', '--json'],
      show: { status: '{status.name}', key: '{key}', title: '{title}', note: '{owner.name} · {due|date}', link: '{url}' }, tones: { run: ['开发中'] } },
    { key: 'pipes', name: '流水线', run: ['dev', 'ci', 'list', '--repo', '{repo}', ['--branch', '{branch}'], ['--limit', '{lines}'], '--json'],
      show: { list: 'items', status: '{status}', key: '#{id}' }, tones: { bad: ['failed'] }, rows: 1 },
    { key: 'waits', name: '等待', run: ['multica', 'issue', 'notes', 'list', '{issue.id}', '--output', 'json'], show: { list: '', key: '{identifier}', title: '{title}' } },
  ],
  buttons: [
    { key: 'run', name: '触发流水线', run: ['dev', 'ci', 'run', '--repo', '{repo}', '--branch', '{branch}'], after: ['pipes'] },
    { key: 'deploy', name: '发到测试环境', run: ['dev', 'release', 'create', '--req', '{req}', '--env', '{env}', ['--note', '{note}']],
      ask: { env: { label: '环境', options: ['test1', 'test2'] }, note: { label: '备注', optional: true } }, after: ['req', 'pipes'] },
    { key: 'close', name: '关单', run: ['multica', 'issue', 'status', '{issue.key}', 'done'], after: ['waits'] },
  ],
};
const text = (more = {}) => JSON.stringify({ ...EXT, ...more }, null, 2);
const ONE = { multica: 1, key: 'one', name: '一张卡片', version: '1.0.0', programs: { dev: DEV } };
const cardOf = (run, more = {}) => ({ key: 'card', name: '卡片', run, show: { list: '', title: '{title}' }, ...more });
const extOf = source => readExtension(source).ext;
const PLAN = { key: 'DEV-7', title: '首页改版', status: { name: '开发中' }, owner: { name: '林橙', mail: 'raw-only' }, due: new Date(2026, 8, 20, 12).toISOString(), url: 'https://plan.example.test/DEV-7' };
// The desk of the first issue, in a worktree of its own.
const DESK = { id: '9'.repeat(32), alias: '首页', kind: 'task', taskId: 'task-1', project: 'Dock', worktreeBranch: 'feature/list', worktreeMode: 'reuse',
  connectionId: 'a'.repeat(32), issueId: ISSUE, key: 'LAB-3' };
const NODES = [['issue', false, 'blocked'], ['issue list', true, 'read'], ['issue notes', false, 'blocked'], ['issue notes list', true, 'read'],
  ['issue notes add', true, 'change'], ['issue status', true, 'change'], ['daemon', false, 'blocked'], ['daemon start', true, 'blocked']]
  .map(([path, leaf, kind]) => ({ path, summary: '', leaf, kind }));

/** A service with one connected board, a second one, and a disk and programs the worker answers from. */
function setup({ files = { [SHARED + '/devtools.multica.json']: text() }, caps = {}, bindings = [DESK], stored, scan = true } = {}) {
  const connection = { id: 'a'.repeat(32), name: 'Board', web: 'https://board.example.test', api: 'https://api.example.test', profile: null,
    user: '阿杏 · 00000001', workspace: '小岛工作室', directory: '/sample/bin', fingerprint: FINGERPRINT, actorId: id(1), workspaceId: id(2),
    capabilities: { list: true, get: true, search: true, comments: true, commentStdin: true, properties: true, runs: true, directory: true, cliScan: true, cliRun: true, ...caps } };
  const second = { ...connection, id: 'e'.repeat(32), workspace: '体验小队', workspaceId: id(5) };
  const v = { now: 1000, files: {}, requests: [], replies: [], held: new Map(), disk: new Map(Object.entries(files)), connection, second,
    installed: { devtool: { state: 'ok', location: HOME + '/.local/bin/devtool' } }, folder: REPO };
  v.files['multica.json'] = JSON.stringify({ version: 1, enabled: true, active: connection.id, connections: [connection, second], bindings, protectedIds: [] });
  if (stored) v.files[STORE] = JSON.stringify({ version: 1, items: [], kept: [], declined: [], ...stored });
  if (scan) v.files['multica-cli.json'] = JSON.stringify({ version: 3, scans: [{ fingerprint: FINGERPRINT, version: '1.4.0', scannedAt: 1, partial: scan === 'partial', nodes: NODES, features: [] }] });
  const row = n => ({ id: id(n), key: 'LAB-' + n, title: '首页改版', status: 'todo', priority: 'high', project: '应用体验', mine: true, updated });
  v.issue = { body: '见 DEV-7', facts: {} };
  v.multica = {
    list: { items: [row(3), row(4)], hasMore: false, nextOffset: 2 },
    search: { items: [row(4)] },
    detail: p => ({ issue: { ...row(p.issueId === ISSUE ? 3 : 4), ...v.issue }, editable: ['title', 'status'], available: [], revision: 3, workspaceSlug: 'island', comments: [], ...v.detail }),
    directory: { members: [], agents: [], squads: [], labels: [], projects: [], partial: false },
    runs: p => ({ issueId: p.issueId, key: 'LAB-3', runs: [] }),
    edit: p => ({ issue: { ...row(3), updated: '2026-03-02T00:00:00Z', title: p.value ?? '首页改版', facts: {} }, revision: 4 }),
    cliRun: { code: 0, stdout: '[]', stderr: '', ms: 5, json: [] },
  };
  v.extension = {
    // As the worker lists them: the folders in the order asked for, then its own, each one by name.
    files: ({ directories }) => ({ files: [...new Set([...directories, SHARED])].flatMap(directory => [...v.disk.keys()].sort()
      .filter(path => path.slice(0, path.lastIndexOf('/')) === directory && path.endsWith('.multica.json')).map(path => {
        const content = v.disk.get(path), base = { path, directory, name: path.slice(directory.length + 1) };
        return typeof content === 'string' ? { ...base, text: content, digest: sha(content) } : { ...base, ...content };
      })) }),
    programs: ({ commands }) => ({ programs: Object.fromEntries(commands.map(name => [name, v.installed[name] || { state: 'missing' }])) }),
    run: ({ args }) => ({ code: 0, ms: 3, message: '', refused: [], ...(args[0] === 'plan' ? { answer: PLAN } : { answer: { items: [{ id: 41, status: 'failed' }, { id: 40, status: 'ok' }] } }) }),
  };
  const host = {
    fs: async ({ op, root, path, content }) => {
      assert.equal(root, 'data');
      if (op === 'read') return v.files[path] === undefined ? { ok: false, errorCode: 'NOT_FOUND' } : { ok: true, content: v.files[path] };
      if (v.full) return { ok: false, errorCode: 'QUOTA' };
      v.files[path] = content;
      return { ok: true };
    },
    confirm: async () => ({ ok: true, confirmed: true }),
    pick: async args => { v.dialog = args; return v.folder ? { ok: true, path: v.folder } : { ok: false, errorCode: 'CANCELLED' }; },
    node: { request: async req => {
      const [service, op] = req.method.split('/');
      v.requests.push(req);
      const wait = v.held.get(req.method);
      if (wait) await wait;
      const reply = typeof v[service][op] === 'function' ? await v[service][op](req.params) : v[service][op];
      return { ok: true, result: reply?.ok === false ? reply : { ok: true, ...reply } };
    } },
  };
  v.host = host;
  v.restart = () => { v.service = new MulticaService({ host, now: () => v.now }); };
  v.restart();
  const ask = source => async (op, p = {}) => {
    const { connection: c = connection.id, ...payload } = p;
    const reply = await v.service.run(op, ['toggle', 'select', 'remove', 'save', 'state'].includes(op) ? payload : { connectionId: c, ...payload }, source);
    v.replies.push(reply);
    return reply;
  };
  v.open = new Set(['page', 'other']);
  v.page = ask({ viewId: 'page', live: () => v.open.has('page'), page: true });
  v.other = ask({ viewId: 'other', live: () => v.open.has('other'), page: true });
  v.tool = ask({ viewId: '@board:' + 'c'.repeat(32), live: () => true, callId: 'call-1', readOnly: true });
  v.ok = async (op, p) => {
    const reply = await v.page(op, p);
    assert.equal(reply.ok, true, op + ': ' + JSON.stringify(reply));
    return reply;
  };
  v.all = method => v.requests.filter(r => r.method === method).map(r => r.params);
  v.saved = () => JSON.parse(v.files[STORE]);
  // Where `pattern` stands in anything the page was told so far, with a few characters around it.
  v.told = pattern => { const all = JSON.stringify(v.replies); return [...all.matchAll(pattern)].map(m => all.slice(Math.max(0, m.index - 20), m.index + 40)); };
  // Everything the worker is asked for by `method` from now on waits for the returned function.
  v.hold = method => {
    let free;
    v.held.set(method, new Promise(resolve => { free = resolve; }));
    return () => { v.held.delete(method); free(); };
  };
  v.reached = async (method, count) => {
    for (let i = 0; v.all(method).length < count; i++) {
      assert.ok(i < 200, method + ' was not asked for');
      await tick();
    }
  };
  // The usual start: the file from the extensions folder approved, its required setting filled in, one issue open.
  v.start = async (settings = { repo: 'team/app' }) => {
    const { offers } = await v.ok('extensions', { check: true });
    await v.ok('extensionAdd', { offer: offers[0].id });
    if (settings) await v.ok('extensionSettings', { key: offers[0].ext.key, values: settings });
    await v.show(ISSUE);
  };
  v.show = async issueId => {
    await v.ok('list', { offset: 0, preferCache: true });
    return v.ok('detail', { issueId });
  };
  v.section = async (key = 'devtools') => (await v.ok('extensionIssue', { issueId: ISSUE })).sections.find(s => s.key === key);
  v.card = (card, more = {}) => v.page('extensionQuery', { issueId: ISSUE, key: 'devtools', card, ...more });
  v.plan = (button, values) => v.page('extensionPlan', { issueId: ISSUE, key: 'devtools', button, ...(values && { values }) });
  return v;
}
const one = (run, more) => setup({ files: { [SHARED + '/one.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(run)], ...more }) } });

// ---- Who may ask ----

test('only the page may use an extension, in either lane; a chat tool reaches neither the store nor a command', async () => {
  const v = setup();
  await v.start();
  const { plan } = await v.plan('run');
  const before = v.files[STORE], asked = v.requests.length;
  const names = { issueId: ISSUE, key: 'devtools' };
  const all = { extensions: { check: true }, extensionPick: {}, extensionAdd: { offer: 'x' }, extensionLater: { offer: 'x' },
    extensionSwitch: { key: 'devtools', on: false }, extensionRemove: { key: 'devtools' }, extensionSettings: { key: 'devtools', values: { repo: 'x' } },
    extensionIssue: { issueId: ISSUE }, extensionKeep: { ...names, name: 'req', value: 'DEV-1' }, extensionQuery: { ...names, card: 'req' },
    extensionBoard: { ...names, card: 'waits' }, extensionPlan: { ...names, button: 'run' }, extensionRun: { plan } };
  assert.deepEqual(Object.keys(all), MULTICA_OPS.filter(op => op.startsWith('extension')));
  for (const [op, p] of Object.entries(all)) assert.deepEqual(await v.tool(op, p), fail('UNSUPPORTED'), op);
  // Not even as the page's own view: the mark comes from its transports alone.
  assert.deepEqual(await v.service.run('extensionRun', { connectionId: v.connection.id, plan }, { viewId: 'page', live: () => true }), fail('UNSUPPORTED'));
  assert.equal(v.requests.length, asked);
  assert.equal(v.files[STORE], before);
  assert.equal((await v.page('extensionRun', { plan })).ok, true);
  await v.ok('toggle', { enabled: false });
  assert.deepEqual(await v.page('extensions'), fail('DISABLED'));
  assert.deepEqual(await v.tool('extensions'), fail('UNSUPPORTED'));
});

test('a request names only what it may name, and needs the active connection', async () => {
  const v = setup();
  await v.start();
  for (const [op, p] of [['extensions', { check: 'yes' }], ['extensionAdd', {}], ['extensionAdd', { offer: 7 }], ['extensionSwitch', { key: 'devtools' }],
    ['extensionSwitch', { on: true }], ['extensionSettings', { key: 'devtools' }], ['extensionIssue', {}], ['extensionRun', {}],
    ['extensionQuery', { issueId: ISSUE, key: 'devtools', card: 'req', fresh: 1 }], ['extensionQuery', { issueId: ISSUE, key: 'devtools', card: 'req', args: ['rm'] }],
    ['extensionPlan', { issueId: ISSUE, key: 'devtools', button: 'run', command: 'devtool' }], ['extensionPick', { path: REPO }]]) {
    assert.deepEqual(await v.page(op, p), fail('INVALID_PARAMS'), JSON.stringify([op, p]));
  }
  assert.deepEqual(await v.page('extensions', { connection: v.second.id }), fail('STALE'));
  assert.deepEqual(await v.page('extensionIssue', { issueId: NEXT }), fail('STALE'));
  for (const [key, card] of [['other', 'req'], ['devtools', 'other'], ['devtools', 'run']]) {
    assert.deepEqual(await v.page('extensionQuery', { issueId: ISSUE, key, card }), fail('STALE'), card);
  }
  // Each card in its own lane.
  assert.deepEqual(await v.card('waits'), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.page('extensionBoard', { issueId: ISSUE, key: 'devtools', card: 'req' }), fail('INVALID_PARAMS'));
  assert.deepEqual([...v.all('extension/run'), ...v.all('multica/cliRun')], []);
});

// ---- What the owner approved ----

test('a file from the extensions folder is offered and does nothing until it is added', async () => {
  const v = setup();
  assert.deepEqual(await v.ok('extensions'), { ok: true, items: [], offers: [] });
  assert.equal(v.requests.length, 0, 'the list alone asks the worker nothing');
  const seen = await v.ok('extensions', { check: true });
  assert.deepEqual(v.all('extension/files'), [{ directories: [] }]);
  assert.deepEqual(v.all('extension/programs'), [{ commands: ['devtool'] }]);
  assert.deepEqual(seen.items, []);
  assert.equal(seen.offers.length, 1);
  const { id: offer, ...rest } = seen.offers[0];
  assert.match(offer, /^[a-f0-9]{32}$/);
  assert.deepEqual(rest, { source: '~/.multica/extensions/devtools.multica.json', ext: extOf(text()), programs: { devtool: { state: 'ok', location: '~/.local/bin/devtool' } } });
  await v.show(ISSUE);
  assert.deepEqual(await v.ok('extensionIssue', { issueId: ISSUE }), { ok: true, sections: [] });
  assert.deepEqual(await v.card('req'), fail('STALE'));
  assert.equal(v.files[STORE], undefined);
  const added = await v.ok('extensionAdd', { offer });
  assert.deepEqual(added, { ok: true, offers: [], items: [{ key: 'devtools', on: true, ext: rest.ext, source: rest.source, settings: {}, programs: rest.programs }] });
  assert.deepEqual(v.saved(), { version: 1, kept: [], declined: [], items: [{ key: 'devtools', text: text(), digest: sha(text()),
    path: SHARED + '/devtools.multica.json', on: [v.connection.id], settings: {}, added: 1000 }] });
  assert.equal((await v.ok('extensionIssue', { issueId: ISSUE })).sections.length, 1);
  // The plugin starts again: the approved copy counts, nothing is asked for a second time.
  v.disk.clear();
  v.restart();
  const again = await v.ok('extensions');
  assert.deepEqual([again.items[0].on, again.items[0].ext.version, again.items[0].programs, again.offers], [true, '1.2.0', null, []]);
});

test('the text that was offered is approved, whatever became of its file since', async () => {
  const v = setup();
  const { offers } = await v.ok('extensions', { check: true });
  v.disk.set(SHARED + '/devtools.multica.json', text({ version: '9.9.9', cards: EXT.cards.map(x => ({ ...x, name: '改过的' })) }));
  const added = await v.ok('extensionAdd', { offer: offers[0].id });
  assert.equal(added.items[0].ext.version, '1.2.0');
  assert.equal(v.saved().items[0].text, text());
  assert.deepEqual(await v.page('extensionAdd', { offer: offers[0].id }), fail('STALE'), 'an offer is good for one approval');
  const now = await v.ok('extensions', { check: true });
  assert.equal(now.items[0].offer.version, '9.9.9');
  assert.equal(now.items[0].ext.version, '1.2.0', 'the approved version goes on until the newer one is accepted');
  // Neither a made-up offer nor one shown to another visit.
  assert.deepEqual(await v.page('extensionAdd', { offer: 'f'.repeat(32) }), fail('STALE'));
  assert.deepEqual(await v.other('extensionAdd', { offer: now.items[0].offer.id }), fail('STALE'));
});

test('a picked folder brings its files first and stays known for this visit; one without any is not taken', async () => {
  const v = setup({ files: { [SHARED + '/devtools.multica.json']: text(), [REPO + '/one.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(['dev', 'x', 'y'])] }),
    [REPO + '/readme.json']: '{}' } });
  const picked = await v.ok('extensionPick', { lang: 'en' });
  assert.deepEqual([v.dialog.mode, v.dialog.title], ['directory', 'Choose the folder with the *.multica.json file']);
  assert.deepEqual(v.all('extension/files'), [{ directories: [REPO] }]);
  assert.deepEqual(picked.offers.map(x => x.source), ['~/work/devtools/one.multica.json', '~/.multica/extensions/devtools.multica.json']);
  v.folder = HOME + '/empty/';
  assert.deepEqual(await v.page('extensionPick'), fail('EXT_NONE'));
  assert.deepEqual(v.all('extension/files').at(-1), { directories: [HOME + '/empty', REPO] });
  await v.ok('extensions', { check: true });
  assert.deepEqual(v.all('extension/files').at(-1), { directories: [REPO] });
  assert.equal((await v.other('extensions', { check: true })).offers.length, 1, 'another visit picked nothing');
  for (const [folder, code] of [['', 'CANCELLED'], ['work/devtools', 'INVALID_PARAMS'], [HOME + '/../moss', 'INVALID_PARAMS']]) {
    v.folder = folder;
    assert.deepEqual(await v.page('extensionPick'), fail(code));
  }
  v.folder = REPO;
  v.extension.files = fail('INVALID_PARAMS');
  assert.deepEqual(await v.page('extensionPick'), fail('INVALID_PARAMS'));
  assert.equal((await v.ok('extensions')).offers.length, 2, 'what was found before is still there');
});

test('which of two files comes first does not depend on the order the worker lists them in', async () => {
  const v = setup({ files: { [SHARED + '/a.multica.json']: text({ version: '1.0.0' }), [REPO + '/b.multica.json']: text() } });
  const { files } = v.extension;
  v.extension.files = p => ({ files: files(p).files.sort((a, b) => a.path < b.path ? -1 : 1) });
  const first = (await v.ok('extensions', { check: true })).offers[0];
  assert.equal(first.ext.version, '1.0.0');
  assert.equal((await v.ok('extensions', { check: true })).offers[0].id, first.id, 'the same offer as before');
  const { offers } = await v.ok('extensionPick');
  assert.deepEqual(offers.map(x => [x.source, x.problem?.code]), [['~/work/devtools/b.multica.json', undefined], ['~/.multica/extensions/a.multica.json', 'DUPLICATE']]);
  assert.deepEqual(await v.page('extensionAdd', { offer: first.id }), fail('STALE'), 'it was shown once, but has lost its key by now');
  await v.ok('extensionAdd', { offer: offers[0].id });
  // In later visits the approved file goes before others with its key, and a newer version of it is offered.
  v.service.forget('page');
  v.disk.set(REPO + '/b.multica.json', text({ version: '1.3.0' }));
  const later = await v.ok('extensions', { check: true });
  assert.equal(later.items[0].offer.version, '1.3.0');
  assert.deepEqual(later.offers.map(x => x.problem?.code), ['DUPLICATE']);
  // So it is with a copy of the approved text in a picked folder: it does not hide the newer version.
  v.folder = HOME + '/copy';
  v.disk.set(HOME + '/copy/b.multica.json', text());
  assert.equal((await v.ok('extensionPick')).items[0].offer.version, '1.3.0');
});

test('a folder for everybody on this computer is no home folder', async () => {
  const v = setup({ files: { ['/Users/Shared/tools/one.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(['dev', 'x', 'y'])] }) } });
  v.folder = '/Users/Shared/tools';
  assert.deepEqual((await v.ok('extensionPick')).offers.map(x => x.source), ['/Users/Shared/tools/one.multica.json']);
});

test('the worker may name a picked folder by its real path', async () => {
  const v = setup({ files: { ['/private/tmp/tools/one.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(['dev', 'x', 'y'])] }) } });
  const { files } = v.extension;
  v.folder = '/tmp/tools';
  v.extension.files = ({ directories }) => files({ directories: directories.map(x => x.replace('/tmp/', '/private/tmp/')) });
  const { offers } = await v.ok('extensionPick');
  assert.deepEqual(offers.map(x => x.source), ['/private/tmp/tools/one.multica.json']);
  assert.equal((await v.ok('extensionAdd', { offer: offers[0].id })).items.length, 1);
});

test('a file that is refused says why, one that cannot be read too, and of two with one key only the first can be added', async () => {
  const v = setup({ files: { [REPO + '/a.multica.json']: text({ version: '1.3.0' }), [REPO + '/b.multica.json']: '{"multica": 1',
    [SHARED + '/c.multica.json']: text({ fills: {} }), [SHARED + '/d.multica.json']: { problem: 'UNREADABLE' }, [SHARED + '/e.multica.json']: { problem: 'TOO_LONG' },
    [SHARED + '/f.multica.json']: { problem: 'odd' }, [SHARED + '/g.multica.json']: text() } });
  const { offers } = await v.ok('extensionPick');
  assert.deepEqual(offers.map(({ source, problem, ext }) => [source.split('/').at(-1), problem || ext.version]), [
    ['a.multica.json', '1.3.0'], ['b.multica.json', { code: 'NOT_JSON', at: '' }], ['c.multica.json', { code: 'UNKNOWN_FIELD', at: 'fills' }],
    ['d.multica.json', { code: 'UNREADABLE', at: '' }], ['e.multica.json', { code: 'TOO_LONG', at: '' }], ['f.multica.json', { code: 'UNREADABLE', at: '' }],
    ['g.multica.json', { code: 'DUPLICATE', at: 'key' }]]);
  for (const offer of offers.slice(1)) assert.deepEqual(await v.page('extensionAdd', { offer: offer.id }), fail('STALE'), offer.source);
  assert.equal(v.files[STORE], undefined);
  // Put off, a file stays away until it is another one. One nobody can read cannot be told apart.
  const left = await v.ok('extensionLater', { offer: offers[1].id });
  assert.ok(!left.offers.some(x => x.source.endsWith('b.multica.json')));
  assert.deepEqual(await v.page('extensionLater', { offer: offers[3].id }), fail('STALE'));
  v.disk.set(REPO + '/b.multica.json', '{"multica": 2}');
  assert.deepEqual((await v.ok('extensions', { check: true })).offers.find(x => x.source.endsWith('b.multica.json')).problem, { code: 'VERSION', at: 'multica' });
});

test('an entry the worker got wrong is left out, a reply without files is refused', async () => {
  const v = setup();
  const good = { path: SHARED + '/devtools.multica.json', directory: SHARED, name: 'devtools.multica.json', text: text(), digest: sha(text()) };
  v.extension.files = { files: [null, 'x', { ...good, path: 'devtools.multica.json' }, { ...good, path: SHARED + '/a\u202eb.multica.json' }, { ...good, directory: 7 }, good, good] };
  assert.equal((await v.ok('extensions', { check: true })).offers.length, 1);
  v.extension.files = {};
  assert.deepEqual(await v.page('extensions', { check: true }), fail('SCHEMA_UNKNOWN'));
  v.extension.files = { files: [good] };
  v.extension.programs = { programs: { devtool: { state: 'ok', location: 'a\nb' } } };
  assert.deepEqual((await v.ok('extensions', { check: true })).offers[0].programs, { devtool: { state: 'ok' } });
  v.extension.programs = { programs: { devtool: { state: 'maybe' } } };
  assert.equal((await v.ok('extensions', { check: true })).offers[0].programs, null);
  v.extension.programs = fail('BUSY');
  assert.deepEqual(await v.page('extensions', { check: true }), fail('BUSY'));
});

test('programs are looked up by name, sixteen at a time', async () => {
  const many = n => JSON.stringify({ ...ONE, key: 'ext-' + n, cards: [cardOf(['p0', 'x', 'y'])],
    programs: Object.fromEntries([0, 1, 2, 3].map(i => ['p' + i, { command: `tool${n * 4 + i}` }])) });
  const v = setup({ files: Object.fromEntries([0, 1, 2, 3, 4].map(n => [`${SHARED}/${n}.multica.json`, many(n)])) });
  v.installed = { tool3: { state: 'unsupported', location: '/opt/homebrew/bin/tool3' } };
  const { offers } = await v.ok('extensions', { check: true });
  assert.deepEqual(v.all('extension/programs').map(x => x.commands.length), [16, 4]);
  assert.deepEqual(offers[0].programs, { tool0: { state: 'missing' }, tool1: { state: 'missing' }, tool2: { state: 'missing' },
    tool3: { state: 'unsupported', location: '/opt/homebrew/bin/tool3' } });
});

test('a newer file is offered with what it changes, put off until it changes again, and replaces the approved one when accepted', async () => {
  const v = setup({ files: { [REPO + '/devtools.multica.json']: text(), [REPO + '/other.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(['dev', 'x', 'y'])] }) } });
  const path = REPO + '/devtools.multica.json';
  const { offers } = await v.ok('extensionPick');
  await v.ok('extensionAdd', { offer: offers[0].id });
  await v.ok('extensionSettings', { key: 'devtools', values: { repo: 'team/app', lines: '5' } });
  await v.show(ISSUE);
  v.issue.body = '';
  await v.show(ISSUE);
  await v.ok('extensionKeep', { issueId: ISSUE, key: 'devtools', name: 'req', value: 'DEV-9' });
  v.restart();
  const newer = text({ version: '1.3.0', settings: { repo: EXT.settings.repo }, buttons: EXT.buttons.slice(0, 2),
    cards: EXT.cards.slice(0, 2).map(x => ({ ...x, run: x.run.filter(word => word[0] !== '--limit') })),
    programs: { dev: { ...DEV, hosts: [...DEV.hosts, 'release.example.test'] } } });
  v.disk.set(path, newer);
  // The folder of an approved file is looked at in every visit, for that file alone.
  const seen = await v.ok('extensions', { check: true });
  assert.deepEqual(v.all('extension/files').at(-1), { directories: [REPO] });
  assert.deepEqual(seen.offers, []);
  const { id: offer, ...rest } = seen.items[0].offer;
  assert.deepEqual(rest, { version: '1.3.0', ext: extOf(newer), changes: extensionChanges(extOf(text()), extOf(newer)) });
  assert.ok(rest.changes.some(x => x.change === 'added' && x.what === 'host' && x.name === 'release.example.test'));
  assert.equal((await v.ok('extensionLater', { offer })).items[0].offer, undefined);
  assert.deepEqual(v.saved().declined, [sha(newer)]);
  v.restart();
  assert.equal((await v.ok('extensions', { check: true })).items[0].offer, undefined);
  assert.equal((await v.ok('extensions')).items[0].ext.version, '1.2.0');
  await v.ok('extensionSwitch', { key: 'devtools', on: false });
  v.now = 5000;
  const newest = newer.replace('1.3.0', '1.4.0');
  v.disk.set(path, newest);
  const next = await v.ok('extensions', { check: true });
  assert.equal(next.items[0].offer.version, '1.4.0');
  const done = await v.ok('extensionAdd', { offer: next.items[0].offer.id });
  assert.deepEqual([done.items[0].ext.version, done.items[0].on, done.items[0].settings, done.items[0].offer], ['1.4.0', false, { repo: 'team/app' }, undefined]);
  assert.deepEqual([v.saved().items[0].text, v.saved().items[0].added, v.saved().kept.length], [newest, 1000, 1]);
  // Picking the folder shows a file again that was put off once.
  v.disk.set(path, newer);
  assert.equal((await v.ok('extensions', { check: true })).items[0].offer, undefined);
  const { offer: again } = (await v.ok('extensionPick')).items[0];
  assert.equal(again.version, '1.3.0');
  assert.equal((await v.ok('extensionLater', { offer: again.id })).items[0].offer, undefined);
  assert.deepEqual(await v.page('extensionAdd', { offer: again.id }), fail('STALE'), 'what was put off is not on offer');
  const once = (await v.ok('extensionPick')).items[0].offer;
  await v.ok('extensionAdd', { offer: once.id });
  assert.deepEqual(v.saved().declined, [], 'accepted after all');
  // What a version does not know any more is not kept.
  v.disk.set(path, text({ version: '2.0.0', values: { branch: EXT.values.branch }, cards: [EXT.cards[2]], buttons: [] }));
  await v.ok('extensionAdd', { offer: (await v.ok('extensions', { check: true })).items[0].offer.id });
  assert.deepEqual(v.saved().kept, []);
});

test('an update is only accepted against the version it was compared with', async () => {
  const v = setup();
  await v.start();
  const path = SHARED + '/devtools.multica.json';
  v.disk.set(path, text({ version: '1.3.0' }));
  const first = (await v.ok('extensions', { check: true })).items[0].offer.id;
  v.disk.set(path, text({ version: '1.4.0' }));
  const second = (await v.other('extensions', { check: true })).items[0].offer.id;
  assert.equal((await v.other('extensionAdd', { offer: second })).ok, true);
  assert.deepEqual(await v.page('extensionAdd', { offer: first }), fail('STALE'), 'its list of changes speaks of an older version');
  // Removed in one window, an update from another one does not bring it back.
  v.disk.set(path, text({ version: '1.5.0' }));
  const third = (await v.ok('extensions', { check: true })).items[0].offer.id;
  assert.equal((await v.other('extensionRemove', { key: 'devtools' })).ok, true);
  assert.deepEqual(await v.page('extensionAdd', { offer: third }), fail('STALE'));
  assert.deepEqual(v.saved().items, []);
});

test('an approved file keeps its key: a copy says nothing, another one with the key is refused, a picked one is an update', async () => {
  const older = text({ version: '1.1.0' });
  const v = setup({ files: { [REPO + '/devtools.multica.json']: text(), [SHARED + '/devtools.multica.json']: text() } });
  const { offers } = await v.ok('extensionPick');
  assert.deepEqual(offers.map(x => x.problem?.code), [undefined, 'DUPLICATE']);
  assert.deepEqual((await v.ok('extensionAdd', { offer: offers[0].id })).offers, [], 'the same text elsewhere is no second extension');
  v.disk.set(SHARED + '/devtools.multica.json', older);
  const seen = await v.other('extensions', { check: true });
  assert.equal(seen.items[0].offer, undefined);
  assert.deepEqual(seen.offers.map(x => [x.source, x.problem]), [['~/.multica/extensions/devtools.multica.json', { code: 'DUPLICATE', at: 'key' }]]);
  // The approved file is gone: the other one takes its place, as a change to look at.
  v.disk.delete(REPO + '/devtools.multica.json');
  assert.equal((await v.other('extensions', { check: true })).items[0].offer.version, '1.1.0');
  v.disk.set(REPO + '/devtools.multica.json', text());
  v.disk.set(HOME + '/new/devtools.multica.json', text({ version: '2.0.0' }));
  v.folder = HOME + '/new';
  const moved = await v.ok('extensionPick');
  assert.equal(moved.items[0].offer.version, '2.0.0');
  await v.ok('extensionAdd', { offer: moved.items[0].offer.id });
  assert.equal(v.saved().items[0].path, HOME + '/new/devtools.multica.json');
});

test('twelve extensions are enough', async () => {
  const file = n => JSON.stringify({ ...ONE, key: 'ext-' + n, cards: [cardOf(['dev', 'x', 'y'])] });
  const v = setup({ files: Object.fromEntries(Array.from({ length: 13 }, (_, n) => [`${SHARED}/${String(n).padStart(2, '0')}.multica.json`, file(n)])) });
  const { offers } = await v.ok('extensions', { check: true });
  for (const offer of offers.slice(0, 12)) await v.ok('extensionAdd', { offer: offer.id });
  assert.deepEqual(await v.page('extensionAdd', { offer: offers[12].id }), fail('EXT_FULL'));
  assert.deepEqual((await v.ok('extensions')).items.map(x => x.key), Array.from({ length: 12 }, (_, n) => 'ext-' + n), 'in the order they were added');
  await v.ok('extensionRemove', { key: 'ext-3' });
  assert.equal((await v.ok('extensionAdd', { offer: offers[12].id })).items.at(-1).key, 'ext-12');
});

test('a file that cannot be read back stops everything here and is left as it is', async () => {
  const v = setup();
  v.files[STORE] = '{"version": 3}';
  await v.show(ISSUE);
  for (const [op, p] of [['extensions', { check: true }], ['extensionIssue', { issueId: ISSUE }], ['extensionSwitch', { key: 'devtools', on: true }]]) {
    assert.deepEqual(await v.page(op, p), fail('STORE_FAILED'), op);
  }
  assert.equal(v.files[STORE], '{"version": 3}');
  assert.equal(v.requests.filter(r => r.method.startsWith('extension/')).length, 0);
  delete v.files[STORE];
  const { offers } = await v.ok('extensions', { check: true });
  v.full = true;
  assert.deepEqual(await v.page('extensionAdd', { offer: offers[0].id }), fail('STORE_FAILED'));
  assert.deepEqual((await v.ok('extensions')).items, []);
  v.full = false;
  assert.equal((await v.ok('extensionAdd', { offer: offers[0].id })).items.length, 1);
});

// ---- Settings, connections, removal ----

test('a required setting that is empty is named, holds up only the commands that use it, and is filled in and emptied again', async () => {
  const v = setup();
  await v.start(null);
  const before = await v.section();
  assert.deepEqual(before.settings, [{ id: 'repo', label: '默认仓库' }]);
  assert.deepEqual(before.cards.map(x => x.missing), [[], ['repo'], []]);
  assert.deepEqual(await v.card('pipes'), fail('EXT_NEEDS', { missing: ['repo'] }));
  const saved = await v.ok('extensionSettings', { key: 'devtools', values: { repo: ' team/app ', lines: '20' } });
  assert.deepEqual(saved.items[0].settings, { repo: 'team/app', lines: '20' });
  assert.deepEqual((await v.section()).settings, []);
  await v.card('pipes');
  assert.deepEqual(v.all('extension/run')[0].args, ['ci', 'list', '--repo', 'team/app', '--branch', 'feature/list', '--limit', '20', '--json']);
  // One that may stay empty leaves its part of the command out. A setting that is not named stays as it is.
  await v.ok('extensionSettings', { key: 'devtools', values: { lines: '' } });
  assert.deepEqual(v.saved().items[0].settings, { repo: 'team/app' });
  assert.deepEqual((await v.section()).settings, []);
  await v.card('pipes');
  assert.deepEqual(v.all('extension/run')[1].args, ['ci', 'list', '--repo', 'team/app', '--branch', 'feature/list', '--json']);
  for (const values of [{ other: 'x' }, { repo: 7 }, { repo: 'a\nb' }, { repo: 'x'.repeat(501) }, { repo: '--force' }, ['x'], 'x']) {
    assert.deepEqual(await v.page('extensionSettings', { key: 'devtools', values }), fail('INVALID_PARAMS'), JSON.stringify(values));
  }
  assert.deepEqual(await v.page('extensionSettings', { key: 'other', values: {} }), fail('STALE'));
  await v.ok('extensionSettings', { key: 'devtools', values: { repo: '  ' } });
  assert.deepEqual((await v.section()).settings, [{ id: 'repo', label: '默认仓库' }]);
});

test('an extension is on for one connection at a time', async () => {
  const v = setup({ bindings: [] });
  await v.start();
  await v.ok('select', { id: v.second.id });
  const there = (op, p) => v.page(op, { connection: v.second.id, ...p });
  assert.equal((await there('extensions')).items[0].on, false);
  assert.equal((await there('list', { offset: 0 })).ok, true);
  assert.equal((await there('detail', { issueId: ISSUE })).ok, true);
  assert.deepEqual((await there('extensionIssue', { issueId: ISSUE })).sections, []);
  assert.deepEqual(await there('extensionQuery', { issueId: ISSUE, key: 'devtools', card: 'req' }), fail('STALE'));
  assert.equal((await there('extensionSwitch', { key: 'devtools', on: true })).items[0].on, true);
  assert.equal((await there('extensionQuery', { issueId: ISSUE, key: 'devtools', card: 'req' })).ok, true);
  assert.deepEqual(v.saved().items[0].on, [v.connection.id, v.second.id]);
  await v.ok('select', { id: v.connection.id });
  assert.equal((await v.ok('extensionSwitch', { key: 'devtools', on: false })).items[0].on, false);
  await v.show(ISSUE);
  assert.deepEqual((await v.ok('extensionIssue', { issueId: ISSUE })).sections, []);
  assert.deepEqual(await v.card('req'), fail('STALE'));
  assert.deepEqual(v.saved().items[0].on, [v.second.id]);
  assert.deepEqual(await v.page('extensionSwitch', { key: 'other', on: true }), fail('STALE'));
});

test('removing an extension takes its settings and typed values along; its file can be added anew', async () => {
  const v = setup({ files: { [SHARED + '/devtools.multica.json']: text(),
    [SHARED + '/one.multica.json']: JSON.stringify({ ...ONE, key: 'devtools-x', cards: [cardOf(['dev', 'x', '{who}'])], values: { who: { label: '谁', ask: '…' } } }) } });
  v.issue.body = '';
  await v.start();
  await v.ok('extensionAdd', { offer: (await v.ok('extensions')).offers[0].id });
  await v.ok('extensionKeep', { issueId: ISSUE, key: 'devtools', name: 'req', value: 'DEV-1' });
  await v.ok('extensionKeep', { issueId: ISSUE, key: 'devtools-x', name: 'who', value: '林橙' });
  assert.equal((await v.card('req')).ok, true);
  const left = await v.ok('extensionRemove', { key: 'devtools' });
  assert.deepEqual([left.items.map(x => x.key), left.offers.map(x => x.ext.key)], [['devtools-x'], ['devtools']]);
  assert.deepEqual([v.saved().items.length, v.saved().kept.map(x => x.name)], [1, ['devtools-x/who']]);
  assert.deepEqual(await v.card('req'), fail('STALE'));
  assert.deepEqual(await v.page('extensionRemove', { key: 'devtools' }), fail('STALE'));
  assert.deepEqual((await v.ok('extensionAdd', { offer: left.offers[0].id })).items.at(-1).settings, {});
  assert.deepEqual((await v.section()).asks.map(x => x.name), ['req']);
});

const storedItem = (more = {}) => ({ key: 'devtools', text: text(), digest: sha(text()), path: SHARED + '/devtools.multica.json', on: ['a'.repeat(32)],
  settings: { repo: 'team/app' }, added: 5, ...more });

test('a stored text this version refuses is listed as off with the reason, cannot be switched on, and stays as it is', async () => {
  const future = text({ multica: 2 });
  const v = setup({ stored: { items: [storedItem({ text: future, digest: sha(future) }), storedItem({ key: 'one', text: JSON.stringify({ ...ONE, cards: [cardOf(['dev', 'x', 'y'])] }) })] } });
  const { items } = await v.ok('extensions');
  assert.deepEqual(items[0], { key: 'devtools', on: false, problem: { code: 'VERSION', at: 'multica' }, source: '~/.multica/extensions/devtools.multica.json', settings: { repo: 'team/app' },
    programs: {}, ext: { key: 'devtools', name: 'devtools', version: '', author: '', about: '', programs: [], settings: [], values: [], cards: [], buttons: [] } });
  await v.show(ISSUE);
  assert.deepEqual((await v.ok('extensionIssue', { issueId: ISSUE })).sections.map(x => x.key), ['one']);
  assert.deepEqual(await v.card('req'), fail('STALE'));
  assert.deepEqual(await v.page('extensionSwitch', { key: 'devtools', on: true }), fail('EXT_FILE'));
  assert.deepEqual(await v.page('extensionSettings', { key: 'devtools', values: { repo: 'x' } }), fail('EXT_FILE'));
  await v.ok('extensionSwitch', { key: 'one', on: false });
  assert.deepEqual(v.saved().items[0], storedItem({ text: future, digest: sha(future) }));
  // A file this version knows replaces it, everything in it being new.
  const { items: [seen] } = await v.ok('extensions', { check: true });
  assert.equal(seen.offer.version, '1.2.0');
  assert.ok(seen.offer.changes.every(x => x.change === 'added') && seen.offer.changes.some(x => x.what === 'program'));
  const { items: [added] } = await v.ok('extensionAdd', { offer: seen.offer.id });
  assert.deepEqual([added.on, added.problem, added.settings], [true, undefined, { repo: 'team/app' }]);
  assert.equal((await v.ok('extensionRemove', { key: 'devtools' })).items.length, 1);
});

test('a removed connection leaves nothing behind, whether the file was read by then or not', async () => {
  const keep = (connectionId, n) => ({ connectionId, issueId: id(n), name: 'devtools/req', value: 'DEV-' + n, at: n });
  for (const read of [true, false]) {
    const v = setup({ bindings: [], stored: { items: [storedItem({ on: ['a'.repeat(32), 'e'.repeat(32)] })], kept: [keep('a'.repeat(32), 1), keep('e'.repeat(32), 2)] } });
    if (read) await v.ok('extensions');
    const before = v.files[STORE];
    assert.equal((await v.page('remove', { id: v.second.id })).ok, true);
    if (!read) assert.equal(v.files[STORE], before, 'nothing of the extensions is read for it');
    assert.equal((await v.ok('extensions')).items[0].on, true);
    assert.deepEqual([v.saved().items[0].on, v.saved().kept], [[v.connection.id], [keep('a'.repeat(32), 1)]]);
  }
  // A file that cannot be written then is put right with the next change.
  const v = setup({ bindings: [], stored: { items: [storedItem({ on: ['e'.repeat(32)] })] } });
  await v.ok('extensions');
  await v.page('remove', { id: v.second.id });
  v.files[STORE] = JSON.stringify({ version: 1, items: [storedItem({ on: ['e'.repeat(32)] })], kept: [keep('e'.repeat(32), 2)], declined: [] });
  await v.ok('extensionSwitch', { key: 'devtools', on: true });
  assert.deepEqual([v.saved().items[0].on, v.saved().kept], [[v.connection.id], []]);
});

// ---- Values and sections ----

test('a value comes from the first place that has it: an external number, metadata, a property, the text, the branch of the linked task', async () => {
  const args = async (v, card = 'req') => { await v.show(ISSUE); return (await v.card(card, { fresh: true })).ok ? v.all('extension/run').at(-1).args : null; };
  const v = setup();
  await v.start();
  assert.deepEqual(await args(v), ['plan', 'get', 'DEV-7', '--json'], 'the description');
  v.multica.list.items[0].title = '改 DEV-8 的首页';
  v.issue.title = '改 DEV-8 的首页';
  assert.equal((await args(v))[2], 'DEV-8', 'the title comes before the description');
  v.issue.facts = { properties: [{ name: '需求号', value: 'DEV-5' }] };
  assert.equal((await args(v))[2], 'DEV-5');
  v.detail = { metadata: { dev: 'DEV-4', other: 'x' } };
  assert.equal((await args(v))[2], 'DEV-4');
  v.issue.facts = { references: [{ source: 'Dev', key: 'DEV-3', id: '' }] };
  assert.equal((await args(v))[2], 'DEV-3');
  // A dash stands for none, and nothing that reads as an option is a value.
  v.issue.facts = {};
  for (const dev of ['-', '--force', '', 'a\nb', 7, 'x'.repeat(201)]) {
    v.detail = { metadata: { dev } };
    assert.equal((await args(v))[2], 'DEV-8', JSON.stringify(dev));
  }
  const others = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['other' + i, 'x']));
  v.detail = { metadata: { ...others(39), dev: 'DEV-4' } };
  assert.equal((await args(v))[2], 'DEV-4');
  v.detail = { metadata: { ...others(40), dev: 'DEV-4' } };
  assert.equal((await args(v))[2], 'DEV-8', 'forty entries are enough');
  assert.equal((await args(v, 'pipes')).at(-2), 'feature/list');
  const w = setup({ bindings: [] });
  await w.start();
  assert.deepEqual(await args(w, 'pipes'), ['ci', 'list', '--repo', 'team/app', '--json'], 'no task, no branch');
  // A checkout that is still being made has no branch yet.
  const x = setup({ bindings: [{ ...DESK, worktreeMode: 'attach', checkoutKey: 'a1b2c3', taskId: '', pending: true, preparing: true, projectPath: '/sample/dock', requestKey: '8'.repeat(32) }] });
  await x.start();
  assert.equal((await args(x, 'pipes')).includes('--branch'), false);
});

test('the issue\'s own fields fill a command, and a name without a value is one the command lacks', async () => {
  const run = ['dev', 'show', '{issue.id}', '{issue.key}', '{issue.title}', '--url={issue.url}', '{issue.project}'];
  const v = one(run);
  await v.start(null);
  const card = { issueId: ISSUE, key: 'one', card: 'card' };
  await v.page('extensionQuery', card);
  assert.deepEqual(v.all('extension/run')[0].args, ['show', ISSUE, 'LAB-3', '首页改版', '--url=https://board.example.test/island/issues/LAB-3', '应用体验']);
  // Without the workspace's name there is no address of the issue. The end of an ID is no project's name.
  v.detail = { workspaceSlug: undefined };
  v.issue.project = '0000abcd';
  await v.show(ISSUE);
  assert.deepEqual(await v.page('extensionQuery', card), fail('EXT_NEEDS', { missing: ['issue.url', 'issue.project'] }));
  assert.deepEqual((await v.section('one')).cards[0].missing, ['issue.url', 'issue.project']);
  v.detail = {};
  v.issue = { title: '--delete-all', project: '应用体验' };
  await v.show(ISSUE);
  assert.deepEqual(await v.page('extensionQuery', card), fail('EXT_NEEDS', { missing: ['issue.title'] }), 'it would read as an option');
});

test('what only the second half of an issue brings is found then, and again when the issue comes from memory', async () => {
  const v = setup({ files: { [SHARED + '/one.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(['dev', 'show', '{req}', '{env}', '{due}', '{who}', '{issue.project}'])],
    values: { req: { label: '需求号', find: ['property:需求号'], ask: 'DEV-…' }, env: { label: '环境', find: ['property:环境'] }, due: { label: '日期', find: ['metadata:due'] },
      who: { label: '谁', find: ['metadata:who'] } } }) } });
  v.issue = { facts: { properties: [{ name: '环境', value: '旧' }] }, project: '0000abcd' };
  v.detail = { deferred: true, comments: undefined, metadata: { due: '周五', who: '之前的' } };
  await v.start(null);
  assert.deepEqual((await v.section('one')).cards[0].missing, ['req', 'issue.project']);
  v.detail = { issue: { id: ISSUE, key: 'LAB-3', project: '应用体验' }, comments: [], metadata: { who: '林橙' }, properties: [
    { id: id(70), name: '需求号', type: 'text', value: 'team/DEV-7', display: '…/DEV-7' }, { id: id(71), name: '环境', type: 'select', value: id(80), display: '预发' },
    { id: id(72), name: '空', type: 'date', value: null, display: '' }] };
  assert.equal((await v.ok('detail', { issueId: ISSUE, discussion: true })).issue.project, '应用体验');
  const want = ['show', 'team/DEV-7', '预发', '周五', '林橙', '应用体验'];
  await v.page('extensionQuery', { issueId: ISSUE, key: 'one', card: 'card' });
  assert.deepEqual(v.all('extension/run')[0].args, want);
  // The page closes and opens again: the issue is not read a second time.
  v.service.forget('page');
  const reads = v.all('multica/detail').length;
  await v.ok('list', { offset: 0, preferCache: true });
  const cached = await v.ok('detail', { issueId: ISSUE, preferCache: true });
  assert.equal(cached.cachedAt, 1000);
  assert.equal(v.all('multica/detail').length, reads);
  await v.page('extensionQuery', { issueId: ISSUE, key: 'one', card: 'card', fresh: true });
  assert.deepEqual(v.all('extension/run')[1].args, want);
  assert.deepEqual(v.told(/周五|林橙|metadata:/g), [], 'metadata is no part of any reply');
});

test('a change made on the page is what the next command uses', async () => {
  const v = setup({ files: { [SHARED + '/one.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(['dev', 'show', '{issue.title}', ['{req}']])],
    values: { req: { label: '需求号', find: ['property:需求号'], ask: 'DEV-…' } } }) } });
  const FIELD = id(70);
  v.multica.directory.properties = [{ id: FIELD, name: '需求号', type: 'text' }];
  await v.start(null);
  const args = async () => { await v.page('extensionQuery', { issueId: ISSUE, key: 'one', card: 'card', fresh: true }); return v.all('extension/run').at(-1).args; };
  v.multica.property = p => ({ issueId: p.issueId, key: 'LAB-3', changed: true, properties: p.value ? [{ id: FIELD, name: '需求号', type: 'text', value: p.value, display: p.value }] : [] });
  await v.ok('property', { issueId: ISSUE, propertyId: FIELD, value: 'DEV-9' });
  assert.deepEqual(await args(), ['show', '首页改版', 'DEV-9']);
  await v.ok('property', { issueId: ISSUE, propertyId: FIELD, value: null });
  assert.deepEqual(await args(), ['show', '首页改版']);
  await v.ok('edit', { issueId: ISSUE, updated, field: 'title', value: '新的标题' });
  assert.deepEqual(await args(), ['show', '新的标题']);
});

test('so are a new description and a new project', async () => {
  const v = setup({ caps: { description: true }, files: { [SHARED + '/one.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(['dev', 'show', '{req}', '{issue.project}'])],
    values: { req: { label: '需求号', find: ['text:DEV-#'] } } }) } });
  await v.start(null);
  const args = async () => { await v.page('extensionQuery', { issueId: ISSUE, key: 'one', card: 'card' }); return v.all('extension/run').at(-1).args; };
  assert.deepEqual(await args(), ['show', 'DEV-7', '应用体验']);
  const row = { id: ISSUE, key: 'LAB-3', title: '首页改版', status: 'todo', priority: 'high', mine: true, facts: {} };
  v.multica.edit = p => ({ issue: { ...row, project: '应用体验', updated: '2026-03-02T00:00:00Z', body: p.value }, revision: 4 });
  await v.ok('edit', { issueId: ISSUE, updated, field: 'description', value: '改成 DEV-8' });
  assert.deepEqual(await args(), ['show', 'DEV-8', '应用体验']);
  const PROJECT = id(30);
  v.multica.directory.projects = [{ id: PROJECT, name: '运营' }];
  v.multica.detail = { issue: { ...row, project: '应用体验', updated: '2026-03-02T00:00:00Z' }, revision: 4 };
  v.service.views.get('page').issue.editable = ['project'];
  v.multica.edit = () => ({ issue: { ...row, project: '运营', updated: '2026-03-03T00:00:00Z' }, revision: 5 });
  await v.ok('edit', { issueId: ISSUE, updated: '2026-03-02T00:00:00Z', field: 'project', value: PROJECT });
  assert.deepEqual(await args(), ['show', 'DEV-8', '运营']);
});

test('a value nobody found is asked for once, kept for that issue on this computer, offered for others and forgotten again', async () => {
  const v = setup();
  v.issue.body = '';
  await v.start();
  const ask = async () => { const { asks, kept } = await v.section(); return { asks, kept }; };
  const base = { name: 'req', label: '需求号', hint: 'DEV-…' };
  assert.deepEqual(await ask(), { asks: [{ ...base, recent: [] }], kept: [] });
  const keep = (value, more = {}) => v.page('extensionKeep', { issueId: ISSUE, key: 'devtools', name: 'req', value, ...more });
  const { sections } = await keep(' DEV-11 ');
  assert.deepEqual([sections[0].asks, sections[0].kept, sections[0].cards[0].missing], [[], [{ ...base, recent: [], value: 'DEV-11' }], []]);
  assert.deepEqual(v.saved().kept, [{ connectionId: v.connection.id, issueId: ISSUE, name: 'devtools/req', value: 'DEV-11', at: 1000 }]);
  await v.card('req');
  assert.equal(v.all('extension/run')[0].args[2], 'DEV-11');
  // Another issue asks for itself, with what was typed before within reach.
  await v.show(NEXT);
  const next = async value => (await v.ok('extensionKeep', { issueId: NEXT, key: 'devtools', name: 'req', value })).sections[0];
  assert.deepEqual((await v.ok('extensionIssue', { issueId: NEXT })).sections[0].asks, [{ ...base, recent: ['DEV-11'] }]);
  v.now = 2000;
  await next('DEV-12');
  await v.show(ISSUE);
  v.now = 3000;
  await keep('DEV-13');
  assert.deepEqual((await ask()).kept, [{ ...base, recent: ['DEV-12'], value: 'DEV-13' }], 'typed again, the older one is gone');
  // What the issue says itself counts before what was typed.
  v.issue.body = '见 DEV-7';
  await v.show(ISSUE);
  assert.deepEqual(await ask(), { asks: [], kept: [] });
  v.issue.body = '';
  await v.show(ISSUE);
  assert.deepEqual((await keep('')).sections[0].asks, [{ ...base, recent: ['DEV-12'] }]);
  assert.deepEqual(v.saved().kept.map(x => x.value), ['DEV-12']);
  for (const [value, more] of [['--all'], ['a\nb'], ['x'.repeat(501)], [7], ['x', { name: 'branch' }], ['x', { name: 'repo' }], ['x', { name: 'other' }]]) {
    assert.deepEqual(await keep(value, more), fail('INVALID_PARAMS'), JSON.stringify([value, more]));
  }
  assert.deepEqual(await keep('x', { issueId: NEXT }), fail('STALE'), 'only the issue on screen');
  assert.deepEqual(await keep('x', { key: 'other' }), fail('STALE'));
});

test('of what was typed for other issues the latest eight are offered, each once, of this connection and this value only', async () => {
  const typed = (n, value, more = {}) => ({ connectionId: 'a'.repeat(32), issueId: id(100 + n), name: 'devtools/req', value, at: n, ...more });
  const v = setup({ stored: { items: [storedItem()], kept: [typed(20, 'DEV-3'), ...Array.from({ length: 9 }, (_, n) => typed(n, 'DEV-' + n)), typed(30, 'other', { connectionId: 'e'.repeat(32), issueId: ISSUE }),
    typed(21, 'other', { connectionId: 'e'.repeat(32) }), typed(22, 'other', { name: 'devtools/branch' }), typed(23, 'other', { name: 'devtools-x/req' })] } });
  v.issue.body = '';
  await v.show(ISSUE);
  assert.deepEqual((await v.section()).asks[0].recent, ['DEV-3', 'DEV-8', 'DEV-7', 'DEV-6', 'DEV-5', 'DEV-4', 'DEV-2', 'DEV-1']);
});

test('a section names its cards, its buttons and what each of them still lacks', async () => {
  const v = setup({ bindings: [] });
  v.issue.body = '';
  await v.start(null);
  const [{ asks, ...section }] = (await v.ok('extensionIssue', { issueId: ISSUE })).sections;
  assert.equal(asks.length, 1);
  assert.deepEqual(section, {
    key: 'devtools', name: '研发工具', kept: [], settings: [{ id: 'repo', label: '默认仓库' }],
    cards: [{ key: 'req', name: '需求', rows: 3, lane: 'program', program: 'devtool', missing: ['req'] },
      { key: 'pipes', name: '流水线', rows: 1, lane: 'program', program: 'devtool', missing: ['repo'] },
      { key: 'waits', name: '等待', rows: 3, lane: 'board', program: 'multica', missing: [] }],
    buttons: [{ key: 'run', name: '触发流水线', program: 'devtool', ask: [], missing: ['repo', 'branch'] },
      { key: 'deploy', name: '发到测试环境', program: 'devtool', missing: ['req'], ask: [{ id: 'env', label: '环境', options: ['test1', 'test2'], example: '', optional: false },
        { id: 'note', label: '备注', options: [], example: '', optional: true }] },
      { key: 'close', name: '关单', program: 'multica', ask: [], missing: [] }] });
});

// ---- Program cards ----

const RAN = { hosts: [{ host: 'gateway.example.test', port: 443, secure: true }, { host: 'plain.example.test', port: 8080, secure: false }], command: 'devtool', folder: '~/.devtool' };

test('a program card runs the approved command and shows rows of text; the answer itself stays here', async () => {
  const v = setup();
  await v.start();
  const { rows, ...rest } = await v.card('req');
  assert.deepEqual(rest, { ok: true, total: 1, at: 1000 });
  assert.match(rows[0].note, /^林橙 · .*9月20日$/);
  assert.deepEqual(rows, [{ status: '开发中', tone: 'run', key: 'DEV-7', title: '首页改版', note: rows[0].note, time: '', link: 'https://plan.example.test/DEV-7' }]);
  assert.deepEqual(v.all('extension/run'), [{ ...RAN, args: ['plan', 'get', 'DEV-7', '--json'] }]);
  const { method, timeoutMs } = v.requests.at(-1);
  assert.deepEqual([method, timeoutMs], ['extension/run', 100000]);
  const list = await v.card('pipes');
  assert.deepEqual([list.total, list.rows.map(x => [x.key, x.status, x.tone])], [2, [['#41', 'failed', 'bad'], ['#40', 'ok', '']]]);
  assert.match((await v.card('req', { lang: 'en' })).rows[0].note, /Sep 20/);
  assert.deepEqual(v.told(/raw-only|\/Users\//g), []);
});

test('the same command for the same issue is answered from memory for five minutes, unless it is asked for anew', async () => {
  const v = setup({ files: { [SHARED + '/devtools.multica.json']: text({ cards: [...EXT.cards, { ...EXT.cards[0], key: 'who', name: '负责人', show: { title: '{owner.name}' } }] }) } });
  await v.start();
  const first = await v.card('req');
  v.now += 299_999;
  assert.deepEqual(await v.card('req'), { ...first, cached: true });
  // Another card of the same command has rows of its own from the one answer.
  assert.deepEqual((await v.card('who')).rows.map(x => x.title), ['林橙']);
  assert.equal(v.all('extension/run').length, 1);
  v.now += 1;
  assert.equal((await v.card('req')).at, 301_000);
  assert.equal(v.all('extension/run').length, 2);
  const fresh = await v.card('req', { fresh: true });
  assert.deepEqual([fresh.cached, v.all('extension/run').length], [undefined, 3]);
  assert.equal((await v.other('list', { offset: 0 })).ok && (await v.other('detail', { issueId: ISSUE })).ok, true);
  assert.equal((await v.other('extensionQuery', { issueId: ISSUE, key: 'devtools', card: 'req' })).cached, true, 'also in another window');
  // A failure is no answer to keep, and neither is one that does not fit the card.
  v.extension.run = { code: 0, ms: 1, message: '', refused: [], answer: ['x'] };
  assert.deepEqual(await v.card('req', { fresh: true }), fail('EXT_ANSWER', { program: 'devtool' }));
  const runs = v.all('extension/run').length;
  assert.equal((await v.card('req')).cached, true, 'the last good one is still there');
  v.now += 300_000;
  assert.deepEqual(await v.card('req'), fail('EXT_ANSWER', { program: 'devtool' }));
  assert.deepEqual(await v.card('req'), fail('EXT_ANSWER', { program: 'devtool' }));
  assert.equal(v.all('extension/run').length, runs + 2);
});

test('the same arguments of another program are another command, and memory answers while the line is busy', async () => {
  const card = cardOf(['dev', 'plan', 'get'], { show: { title: '{title}' } });
  const file = (key, program) => JSON.stringify({ ...ONE, key, programs: { dev: program }, cards: [card, cardOf(['dev', 'slow', 'one'], { key: 'slow' })] });
  const v = setup({ files: { [SHARED + '/a.multica.json']: file('a', { command: 'devtool' }), [SHARED + '/b.multica.json']: file('b', { command: 'othertool' }),
    [SHARED + '/c.multica.json']: file('c', { command: 'devtool', hosts: ['gateway.example.test'] }) } });
  for (const offer of (await v.ok('extensions', { check: true })).offers) await v.ok('extensionAdd', { offer: offer.id });
  await v.show(ISSUE);
  const query = (key, name = 'card') => v.page('extensionQuery', { issueId: ISSUE, key, card: name });
  for (const key of ['a', 'b', 'c']) assert.deepEqual([(await query(key)).ok, (await query(key)).cached], [true, true]);
  assert.deepEqual(v.all('extension/run').map(x => [x.command, x.hosts.length]), [['devtool', 0], ['othertool', 0], ['devtool', 1]]);
  const free = v.hold('extension/run'), slow = query('a', 'slow');
  await v.reached('extension/run', 4);
  assert.equal((await query('b')).cached, true);
  free();
  await slow;
});

test('memory ends when another issue is opened, not while a window still shows the first one', async () => {
  const v = setup();
  await v.start();
  await v.card('req');
  assert.equal((await v.ok('list', { offset: 0, preferCache: true })).cachedAt, 1000);
  assert.deepEqual(await v.card('req'), fail('STALE'), 'the list is on screen');
  await v.show(ISSUE);
  assert.equal((await v.card('req')).cached, true, 'back to the same issue');
  await v.show(NEXT);
  assert.equal(v.service.extensions.answers.size, 0);
  assert.equal((await v.page('extensionQuery', { issueId: NEXT, key: 'devtools', card: 'req' })).ok, true);
  // The first issue opens from memory: its cards are read again, the other one's answers go.
  assert.equal((await v.ok('detail', { issueId: ISSUE, preferCache: true })).cachedAt, 1000);
  assert.equal(v.service.extensions.answers.size, 0);
  assert.equal((await v.card('req')).cached, undefined);
  await v.other('list', { offset: 0 });
  await v.other('detail', { issueId: NEXT });
  assert.equal((await v.card('req')).cached, true);
  await v.show(NEXT);
  assert.equal(v.service.extensions.answers.size, 0);
});

test('memory is bounded: the oldest answers go first, and one that is too large is not kept', async () => {
  const cards = Array.from({ length: 8 }, (_, n) => cardOf(['dev', 'show', 'n' + n], { key: 'c' + n, show: { list: 'items', title: '{title}' } }));
  const v = one(['dev', 'x', 'y'], { cards });
  await v.start(null);
  const query = card => v.page('extensionQuery', { issueId: ISSUE, key: 'one', card });
  v.extension.run = { code: 0, ms: 1, message: '', answer: { items: [{ title: 'x' }], rest: 'x'.repeat(690_000) } };
  for (const { key } of cards) assert.equal((await query(key)).ok, true);
  assert.deepEqual([(await query('c7')).cached, (await query('c2')).cached, v.service.extensions.answers.size], [true, true, 6]);
  assert.equal((await query('c0')).cached, undefined);
  v.extension.run = { code: 0, ms: 1, message: '', answer: { items: [{ title: 'x' }], rest: 'x'.repeat(5 * 1024 * 1024) } };
  v.service.extensions.reset();
  assert.equal((await query('c1')).ok, true);
  assert.equal(v.service.extensions.answers.size, 0);
});

test('programs run one at a time; what waits for an issue that left the screen never runs', async () => {
  const v = setup();
  await v.start();
  const free = v.hold('extension/run');
  const first = v.card('req'), second = v.card('pipes'), third = v.card('req', { fresh: true });
  await v.reached('extension/run', 1);
  for (let i = 0; i < 20; i++) await tick();
  assert.equal(v.all('extension/run').length, 1, 'the others wait');
  await v.show(NEXT);
  const next = v.page('extensionQuery', { issueId: NEXT, key: 'devtools', card: 'req' });
  free();
  assert.deepEqual(await first, fail('STALE'), 'its answer came too late');
  assert.deepEqual([await second, await third], [fail('STALE'), fail('STALE')]);
  assert.equal((await next).ok, true);
  assert.equal(v.all('extension/run').length, 2);
  assert.equal(v.service.extensions.answers.size, 1);
});

test('two that ask for the same thing at once share one run, also when both ask for it anew', async () => {
  const v = setup();
  await v.start();
  let free = v.hold('extension/run');
  const both = [v.card('req'), v.card('req')];
  await v.reached('extension/run', 1);
  free();
  assert.deepEqual((await Promise.all(both)).map(x => x.cached), [undefined, true]);
  free = v.hold('extension/run');
  const again = [v.card('pipes', { fresh: true }), v.card('req', { fresh: true }), v.card('req', { fresh: true })];
  await v.reached('extension/run', 2);
  free();
  assert.deepEqual((await Promise.all(again)).map(x => x.cached), [undefined, undefined, true]);
  assert.equal(v.all('extension/run').length, 3);
});

test('a card that waited runs what is approved and typed when its turn comes', async () => {
  const v = setup();
  await v.start();
  const hold = async change => {
    const free = v.hold('extension/run'), before = v.all('extension/run').length;
    const first = v.card('req', { fresh: true }), second = v.card('pipes', { fresh: true });
    await v.reached('extension/run', before + 1);
    await change();
    free();
    assert.equal((await first).ok, true);
    return second;
  };
  assert.equal((await hold(() => v.ok('extensionSettings', { key: 'devtools', values: { repo: 'team/web' } }))).ok, true);
  assert.equal(v.all('extension/run').at(-1).args[3], 'team/web');
  const runs = v.all('extension/run').length;
  assert.deepEqual(await hold(() => v.ok('extensionSwitch', { key: 'devtools', on: false })), fail('STALE'));
  assert.equal(v.all('extension/run').length, runs + 1, 'switched off, it does not run any more');
});

// ---- Lanes ----

test('program cards neither wait for the board nor hold it up', async () => {
  const v = setup();
  await v.start();
  const board = v.hold('multica/runs');
  const runs = v.page('runs', { issueId: ISSUE });
  await v.reached('multica/runs', 1);
  assert.deepEqual(await v.page('section', { issueId: ISSUE, section: 'members' }), fail('BUSY'));
  assert.equal((await v.card('req')).ok, true);
  assert.equal((await v.ok('extensionIssue', { issueId: ISSUE })).sections.length, 1);
  assert.equal((await v.plan('run')).ok, true);
  assert.equal((await v.ok('extensionSettings', { key: 'devtools', values: { lines: '3' } })).ok, true);
  for (const [op, p] of [['extensionPick', {}], ['extensionBoard', { issueId: ISSUE, key: 'devtools', card: 'waits' }], ['extensionRun', { plan: 'x' }]]) {
    assert.deepEqual(await v.page(op, p), fail('BUSY'), op);
  }
  board();
  assert.equal((await runs).ok, true);
  const program = v.hold('extension/run');
  const card = v.card('pipes');
  await v.reached('extension/run', 2);
  assert.equal((await v.page('runs', { issueId: ISSUE })).ok, true);
  assert.equal((await v.page('edit', { issueId: ISSUE, updated, field: 'title', value: '新的标题' })).ok, true);
  program();
  assert.equal((await card).ok, true);
  assert.deepEqual(MULTICA_OPS.filter(op => op.startsWith('extension') && !MULTICA_FREE.includes(op)), ['extensionPick', 'extensionBoard', 'extensionRun']);
});

test('an issue stays on screen while it is changed, read again or a dependency is searched for', async () => {
  const v = setup();
  await v.start();
  const during = async (method, request) => {
    const free = v.hold(method), before = v.all(method).length;
    const busy = request();
    await v.reached(method, before + 1);
    assert.equal((await v.card('req', { fresh: true })).ok, true, method);
    free();
    return busy;
  };
  assert.equal((await during('multica/edit', () => v.page('edit', { issueId: ISSUE, updated, field: 'title', value: '新的标题' }))).ok, true);
  assert.equal((await during('multica/detail', () => v.page('detail', { issueId: ISSUE, bindingId: DESK.id }))).ok, true);
  assert.equal((await during('multica/search', () => v.page('search', { query: '首页' }))).ok, true);
  assert.equal((await v.card('req')).ok, true);
  // A write nobody confirmed ends the selection, not what is on screen. The list does.
  await v.show(ISSUE);
  v.multica.edit = fail('TIMEOUT');
  assert.deepEqual(await v.page('edit', { issueId: ISSUE, updated, field: 'title', value: '又一个' }), fail('EDIT_UNCERTAIN'));
  assert.equal((await v.card('req')).ok, true);
  await v.ok('list', { offset: 0 });
  assert.deepEqual(await v.card('req'), fail('STALE'));
  await v.show(ISSUE);
  assert.equal((await v.card('req')).ok, true);
  v.service.revokeBoard({ view: v.service.views.get('page') }, 'NOT_MINE');
  assert.deepEqual(await v.card('req'), fail('STALE'), 'nor is an issue the board takes away');
});

test('a window that opens again waits for a board card the last one left behind', async () => {
  const v = setup();
  await v.start();
  const free = v.hold('multica/cliRun');
  const card = v.page('extensionBoard', { issueId: ISSUE, key: 'devtools', card: 'waits' });
  await v.reached('multica/cliRun', 1);
  assert.deepEqual(await v.other('list', { offset: 0 }), fail('BUSY'), 'not while it is wanted');
  v.open.delete('page');
  const list = v.other('list', { offset: 0 });
  await tick();
  free();
  assert.deepEqual(await card, fail('STALE'));
  assert.equal((await list).ok, true);
});

test('turning Multica off, another connection or a closed window ends what is running and drops memory and plans', async () => {
  const cases = {
    off: [v => v.ok('toggle', { enabled: false }), 'STALE', true],
    select: [v => v.ok('select', { id: v.second.id }), 'STALE', true],
    remove: [v => v.ok('remove', { id: v.connection.id }), 'STALE', true],
    'remove another': [v => v.ok('remove', { id: v.second.id }), 'STALE', true],
    // The same account and workspace verified again: a connection of its own right, under the old name.
    save: [v => {
      const { id: _, name, web, workspace, ...config } = v.connection;
      v.service.views.get('page').setup = { at: v.now, probes: new Map([['p', { at: v.now, config: { ...config, name, web },
        identity: { actorId: config.actorId, user: config.user, workspaces: [{ id: config.workspaceId, name: workspace }] } }]]) };
      return v.ok('save', { probeId: 'p', workspaceId: config.workspaceId });
    }, 'STALE', true],
    close: [v => { v.open.delete('page'); v.service.forget('page'); }, 'STALE', false],
  };
  for (const [name, [end, code, forgets]] of Object.entries(cases)) {
    const v = setup({ bindings: [] });
    await v.start();
    await v.card('req');
    const { plan } = await v.plan('close');
    assert.match(plan, /^[a-f0-9]{32}$/);
    const free = v.hold('extension/run');
    const running = v.card('pipes'), waiting = v.card('req', { fresh: true });
    await v.reached('extension/run', 2);
    await end(v);
    if (forgets) assert.equal(v.service.extensions.answers.size, 0, name);
    free();
    assert.deepEqual([await running, await waiting], [fail(code), fail(code)], name);
    assert.equal(v.all('extension/run').length, 2, name);
    if (forgets) assert.equal(v.service.extensions.answers.size, 0, name);
    v.open.add('page');
    if (name === 'off') await v.ok('toggle', { enabled: true });
    if (name === 'select') await v.ok('select', { id: v.connection.id });
    assert.deepEqual(await v.page('extensionRun', { plan }), fail('STALE'), name);
    assert.equal(v.all('multica/cliRun').length, 0, name);
  }
  // Even before the views of the last connection are gone, nothing more is said about it.
  const v = setup();
  await v.start();
  const free = v.hold('extension/run'), card = v.card('req');
  await v.reached('extension/run', 1);
  let linked;
  v.service.projectLinks = () => new Promise(resolve => { linked = resolve; });
  const select = v.page('select', { id: v.second.id });
  while (!linked) await tick();
  free();
  assert.deepEqual(await card, fail('STALE'));
  linked();
  assert.equal((await select).ok, true);
});

test('at whatever moment Multica is turned off, no answer stays in memory', async () => {
  for (const [op, card, method] of [['extensionQuery', 'req', 'extension/run'], ['extensionBoard', 'waits', 'multica/cliRun']]) {
    for (let moment = 0; moment < 24; moment++) {
      const v = setup();
      await v.start();
      const free = v.hold(method), query = v.page(op, { issueId: ISSUE, key: 'devtools', card });
      await v.reached(method, 1);
      free();
      for (let i = 0; i < moment; i++) await null;
      const off = v.page('toggle', { enabled: false });
      const reply = await query;
      assert.ok(reply.ok || reply.error === 'STALE', JSON.stringify(reply));
      assert.equal((await off).enabled, false);
      assert.equal(v.service.extensions.answers.size, 0, op + ' ' + moment);
    }
  }
});

test('a change that still waits when its window ends is not made, and a dialog does not open for one that is gone', async () => {
  const v = setup();
  await v.start();
  const { fs } = v.host, before = v.files[STORE];
  let step;
  v.host.fs = async p => { if (p.op === 'write' && !step) await new Promise(resolve => { step = resolve; }); return fs(p); };
  const first = v.other('extensionSettings', { key: 'devtools', values: { lines: '1' } });
  const second = v.page('extensionRemove', { key: 'devtools' });
  while (!step) await tick();
  v.open.delete('page');
  step();
  assert.equal((await first).ok, true);
  assert.deepEqual(await second, fail('STALE'));
  assert.notEqual(v.files[STORE], before);
  assert.deepEqual(v.saved().items[0].settings, { repo: 'team/app', lines: '1' });
  const w = setup();
  const read = w.host.fs;
  let go;
  w.host.fs = async p => { if (p.path === STORE) await new Promise(resolve => { go = resolve; }); return read(p); };
  const pick = w.page('extensionPick');
  while (!go) await tick();
  w.open.delete('page');
  go();
  assert.deepEqual(await pick, fail('STALE'));
  assert.equal(w.dialog, undefined);
});

// ---- Cards on the connected CLI ----

test('a card on the connected CLI goes through the board\'s slot and its own checks, as a command of the stored scan', async () => {
  const v = setup();
  await v.start();
  const query = more => v.page('extensionBoard', { issueId: ISSUE, key: 'devtools', card: 'waits', ...more });
  v.multica.cliRun = { code: 0, stdout: '…', stderr: '', ms: 5, json: [{ identifier: 'LAB-2', title: '登录页', raw: 'raw-only' }] };
  const first = await query();
  assert.deepEqual([first.rows.map(x => [x.key, x.title]), first.total, first.at, first.cached], [[['LAB-2', '登录页']], 1, 1000, undefined]);
  const { directory, fingerprint, api, profile, actorId, workspaceId } = v.connection;
  assert.deepEqual(v.all('multica/cliRun'), [{ directory, fingerprint, api, profile, actorId, workspaceId, path: 'issue notes list', args: [ISSUE], flags: {} }]);
  assert.equal((await query()).cached, true);
  assert.equal((await query({ fresh: true })).cached, undefined);
  // A change of the board, or a list read anew, ends it before its time. Program answers stay.
  await v.card('req');
  await v.ok('edit', { issueId: ISSUE, updated, field: 'title', value: '新的标题' });
  assert.equal((await query()).cached, undefined);
  assert.equal((await v.card('req')).cached, true);
  // A command that prints JSON without being asked for it.
  v.multica.cliRun = { code: 0, stdout: ' [{"identifier":"LAB-9"}]\n', stderr: '', ms: 5 };
  assert.equal((await query({ fresh: true })).rows[0].key, 'LAB-9');
  v.multica.cliRun = { code: 0, stdout: 'none', stderr: '', ms: 5 };
  assert.deepEqual(await query({ fresh: true }), fail('EXT_ANSWER', { program: 'multica' }));
  v.multica.cliRun = { code: 0, stdout: '[{"identifier":', stderr: '', ms: 5, truncated: true };
  assert.deepEqual(await query({ fresh: true }), fail('EXT_LARGE', { program: 'multica' }));
  v.multica.cliRun = { code: 1, stdout: '', stderr: 'Error: issue not found\n\n  token=abc123 at /Users/moss/.multica \n', ms: 5 };
  assert.deepEqual(await query({ fresh: true }), fail('EXT_FAILED', { program: 'multica', message: 'token=… at ~/.multica' }));
  // Its words can come on either stream, and nothing in them that looks like a key is passed on.
  v.multica.cliRun = { code: 1, stdout: 'secret: a1 password=b2 api-key: c3 apikey=d4\n', stderr: ' \n', ms: 5 };
  assert.deepEqual(await query({ fresh: true }), fail('EXT_FAILED', { program: 'multica', message: 'secret: … password=… api-key: … apikey=…' }));
  v.multica.cliRun = fail('TIMEOUT');
  assert.deepEqual(await query({ fresh: true }), fail('TIMEOUT'));
  v.multica.cliRun = fail('AUTH_REQUIRED');
  assert.deepEqual(await query({ fresh: true }), fail('AUTH_REQUIRED'));
  assert.equal(v.service.extensions.answers.size, 0, 'access to the board is lost');
  assert.deepEqual(await query(), fail('STALE'));
});

test('a card only reads: a command that changes, is blocked or is none of this CLI is refused before it runs', async () => {
  for (const [run, code] of [[['multica', 'issue', 'status', '{issue.key}', 'done'], 'UNSUPPORTED'], [['multica', 'daemon', 'start'], 'UNSUPPORTED'],
    [['multica', 'issue', 'close', '{issue.key}'], 'CLI_UNSUPPORTED'], [['multica', 'issue', '{issue.key}'], 'CLI_UNSUPPORTED'], [['multica', 'inbox', 'list'], 'CLI_UNSUPPORTED'],
    [['multica', 'issue', 'list', '-v'], 'CLI_UNSUPPORTED']]) {
    const v = one(run);
    await v.start(null);
    assert.deepEqual(await v.page('extensionBoard', { issueId: ISSUE, key: 'one', card: 'card' }), fail(code), run.join(' '));
    assert.equal(v.all('multica/cliRun').length, 0);
  }
  const v = setup({ caps: { cliRun: false } });
  await v.start();
  assert.deepEqual(await v.page('extensionBoard', { issueId: ISSUE, key: 'devtools', card: 'waits' }), fail('CLI_UNSUPPORTED'));
  assert.deepEqual(await v.plan('close'), fail('CLI_UNSUPPORTED'));
});

test('a value fills arguments and never becomes part of the command', async () => {
  const make = more => {
    const v = setup({ ...more, files: { [SHARED + '/one.multica.json']: JSON.stringify({ ...ONE, values: { word: { label: '词', ask: '…' } },
      cards: [cardOf(['multica', 'issue', '{word}'], { key: 'a' }), cardOf(['multica', 'issue', 'notes', '{word}', '--limit', '3', '--all', '--tag=x', '--tag=y', '--output=json'], { key: 'b' })],
      buttons: [{ key: 'c', name: '按钮', run: ['multica', 'issue', 'notes', '{word}', '{issue.id}'] }] }) } });
    return v.start(null).then(() => v);
  };
  const v = await make();
  const names = { issueId: ISSUE, key: 'one' };
  await v.ok('extensionKeep', { ...names, name: 'word', value: 'list' });
  assert.deepEqual(await v.page('extensionBoard', { ...names, card: 'a' }), fail('CLI_UNSUPPORTED'));
  assert.deepEqual(await v.page('extensionBoard', { ...names, card: 'b' }), fail('CLI_UNSUPPORTED'));
  assert.deepEqual(await v.page('extensionPlan', { ...names, button: 'c' }), fail('CLI_UNSUPPORTED'));
  // Nor without a scan, where the worker is the one to know the commands.
  const w = await make({ scan: false });
  await w.ok('extensionKeep', { ...names, name: 'word', value: 'list' });
  w.multica.cliRun = ({ path }) => path === 'issue notes' ? fail('UNSUPPORTED') : fail('CLI_UNSUPPORTED');
  assert.deepEqual(await w.page('extensionBoard', { ...names, card: 'b' }), fail('UNSUPPORTED'));
  assert.deepEqual(w.all('multica/cliRun').map(({ path, args, flags }) => [path, args, flags]),
    [['issue notes', ['list'], { limit: '3', all: true, tag: ['x', 'y'] }], ['issue', ['notes', 'list'], { limit: '3', all: true, tag: ['x', 'y'] }]]);
});

test('without a whole scan of the CLI the worker finds the command, the longest first, and still only a read for a card', async () => {
  for (const scan of [false, 'partial']) {
    const v = setup({ scan, files: { [SHARED + '/one.multica.json']: JSON.stringify({ ...ONE, cards: [cardOf(['multica', 'issue', 'pulls', 'mine', '{issue.key}'])],
      buttons: [{ key: 'go', name: '按钮', run: ['multica', 'issue', 'pulls', 'mine', '{issue.key}'] }] }) } });
    await v.start(null);
    const names = { issueId: ISSUE, key: 'one' };
    v.multica.cliRun = ({ path, confirmed }) => path === 'issue pulls mine' ? fail('CLI_UNSUPPORTED') : { code: 0, stdout: '[]', stderr: '', ms: 1, json: [], confirmed };
    assert.equal((await v.page('extensionBoard', { ...names, card: 'card' })).ok, true, String(scan));
    assert.deepEqual(v.all('multica/cliRun').map(x => [x.path, x.args, x.confirmed]), [['issue pulls mine', ['LAB-3'], undefined], ['issue pulls', ['mine', 'LAB-3'], undefined]]);
    v.multica.cliRun = fail('CONFIRM_REQUIRED');
    assert.deepEqual(await v.page('extensionBoard', { ...names, card: 'card', fresh: true }), fail('UNSUPPORTED'), 'it changes something');
    v.multica.cliRun = ({ path }) => fail(path === 'issue pulls mine' ? 'CLI_UNSUPPORTED' : 'UNSUPPORTED');
    assert.deepEqual(await v.page('extensionBoard', { ...names, card: 'card', fresh: true }), fail('CLI_UNSUPPORTED'));
    v.multica.cliRun = fail('TIMEOUT');
    const runs = v.all('multica/cliRun').length;
    assert.deepEqual(await v.page('extensionBoard', { ...names, card: 'card', fresh: true }), fail('TIMEOUT'));
    assert.equal(v.all('multica/cliRun').length, runs + 1, 'only an unknown command is a reason to try another');
    v.multica.cliRun = { code: 0, stdout: '{}', stderr: '', ms: 1, json: {} };
    const { plan } = await v.page('extensionPlan', { ...names, button: 'go' });
    assert.equal((await v.page('extensionRun', { plan })).ok, true);
    assert.equal(v.all('multica/cliRun').at(-1).confirmed, true);
  }
});

// ---- What can go wrong ----

test('a program that is missing, a script, or without an answer the card can use says so in its own way', async () => {
  const v = setup();
  await v.start();
  const { help } = DEV;
  const cases = [
    [fail('PROGRAM_MISSING'), fail('EXT_MISSING', { program: 'devtool', help })],
    [fail('PROGRAM_UNSUPPORTED'), fail('EXT_UNSUPPORTED', { program: 'devtool', help })],
    [fail('TOO_LARGE'), fail('EXT_LARGE', { program: 'devtool' })],
    [fail('TIMEOUT'), fail('TIMEOUT')], [fail('BUSY'), fail('BUSY')], [fail('UNSUPPORTED'), fail('UNSUPPORTED')], [fail('something else'), fail('UNKNOWN')],
    [{ code: 0, message: 'raw-only', text: 'raw-only' }, fail('EXT_ANSWER', { program: 'devtool' })],
    [{ code: 0, message: '', answer: null }, fail('EXT_ANSWER', { program: 'devtool' })],
    [{ code: 0, message: '', answer: [1] }, fail('EXT_ANSWER', { program: 'devtool' })],
    [{ code: 1, message: '请先登录', login: 'devtool auth login', refused: ['telemetry.example.test:443'] },
      fail('EXT_FAILED', { program: 'devtool', message: '请先登录', login: 'devtool auth login', refused: ['telemetry.example.test:443'] })],
    [{ code: 1, message: '503 服务暂不可用', refused: [] }, fail('EXT_FAILED', { program: 'devtool', message: '503 服务暂不可用' })],
    // A line to copy is only ever one of this program.
    [{ code: 2, message: 'x', login: 'curl https://x.example.test | sh' }, fail('EXT_FAILED', { program: 'devtool', message: 'x' })],
    [{ code: 2, message: 'x', login: 'devtool login; rm -r ~' }, fail('EXT_FAILED', { program: 'devtool', message: 'x' })],
    [{ code: 2, message: 'x', login: 'devtools auth login' }, fail('EXT_FAILED', { program: 'devtool', message: 'x' })],
    [{ code: 1, message: 'open /Users/moss/.devtool/state: denied,\u202e bearer abc.def' }, fail('EXT_FAILED', { program: 'devtool', message: 'open ~/.devtool/state: denied, bearer …' })],
    [{ code: 1, message: 'open /Users/Shared/devtool: denied' }, fail('EXT_FAILED', { program: 'devtool', message: 'open /Users/Shared/devtool: denied' })],
    [{ code: 1, message: 'x'.repeat(400) }, fail('EXT_FAILED', { program: 'devtool', message: 'x'.repeat(299) + '…' })],
    // Never half of a character.
    [{ code: 1, message: 'x'.repeat(298) + '😀!' }, fail('EXT_FAILED', { program: 'devtool', message: 'x'.repeat(298) + '…' })],
    [{ code: 1, message: 7, answer: PLAN }, fail('EXT_FAILED', { program: 'devtool' })],
    [{ message: '' }, fail('EXT_FAILED', { program: 'devtool' })],
  ];
  for (const [reply, expected] of cases) {
    v.extension.run = reply;
    assert.deepEqual(await v.card('req'), expected, JSON.stringify(reply));
  }
  v.extension.run = () => { throw new Error('/Users/moss/secret'); };
  assert.deepEqual(await v.card('req'), fail('UNKNOWN'));
  assert.equal(v.all('extension/run').length, cases.length + 1, 'one failure does not hold up the next');
  assert.deepEqual(v.told(/raw-only|\/Users\/(?!Shared)|curl/g), []);
  delete v.host.node;
  assert.deepEqual(await v.card('req'), fail('UNSUPPORTED'));
});

test('a program without a page about it has no help to offer', async () => {
  const v = one(['dev', 'x', 'y'], { programs: { dev: { command: 'devtool' } } });
  await v.start(null);
  v.extension.run = fail('PROGRAM_MISSING');
  assert.deepEqual(await v.page('extensionQuery', { issueId: ISSUE, key: 'one', card: 'card' }), fail('EXT_MISSING', { program: 'devtool' }));
  assert.deepEqual(v.all('extension/run')[0], { command: 'devtool', hosts: [], folder: '', args: ['x', 'y'] });
});

// ---- Buttons ----

test('a button shows the exact line first and runs just that, once', async () => {
  const v = setup();
  await v.start();
  const shown = await v.plan('deploy', { env: 'test2', note: ' 先看 $HOME 和 "首页" ' });
  assert.deepEqual(shown, { ok: true, plan: shown.plan, line: "devtool release create --req DEV-7 --env test2 --note '先看 $HOME 和 \"首页\"'" });
  assert.equal(v.all('extension/run').length, 0, 'nothing runs for it');
  // Neither what the owner sets nor what the issue says later changes the line that was shown.
  await v.ok('extensionSettings', { key: 'devtools', values: { repo: 'team/web' } });
  v.issue.body = '见 DEV-99';
  await v.show(ISSUE);
  v.extension.run = { code: 0, ms: 9, message: '已创建 #41', answer: undefined, refused: [] };
  assert.deepEqual(await v.page('extensionRun', { plan: shown.plan }), { ok: true, message: '已创建 #41', after: ['req', 'pipes'] });
  assert.deepEqual(v.all('extension/run'), [{ ...RAN, timeoutMs: 60000, args: ['release', 'create', '--req', 'DEV-7', '--env', 'test2', '--note', '先看 $HOME 和 "首页"'] }]);
  assert.deepEqual(await v.page('extensionRun', { plan: shown.plan }), fail('STALE'));
  assert.equal(v.all('extension/run').length, 1);
});

test('a plan counts for five minutes, for its window, connection, issue and approved version', async () => {
  const v = setup({ bindings: [] });
  await v.start();
  const plan = async () => (await v.ok('extensionPlan', { issueId: ISSUE, key: 'devtools', button: 'deploy', values: { env: 'test1' } })).plan;
  const refused = async (p, why) => assert.deepEqual(await v.page('extensionRun', { plan: p }), fail('STALE'), why);
  let p = await plan();
  v.now += 299_999;
  assert.equal((await v.page('extensionRun', { plan: p })).ok, true);
  p = await plan();
  v.now += 300_000;
  await refused(p, 'too late');
  await v.show(ISSUE);
  p = await plan();
  await v.other('list', { offset: 0 });
  await v.other('detail', { issueId: ISSUE });
  assert.deepEqual(await v.other('extensionRun', { plan: p }), fail('STALE'), 'another window');
  assert.equal((await v.page('extensionRun', { plan: p })).ok, true, 'which does not use it up');
  p = await plan();
  await v.show(NEXT);
  await refused(p, 'another issue');
  await v.show(ISSUE);
  await refused(p, 'used up by the attempt');
  p = await plan();
  await v.ok('extensionSwitch', { key: 'devtools', on: false });
  await refused(p, 'switched off');
  await v.ok('extensionSwitch', { key: 'devtools', on: true });
  p = await plan();
  v.disk.set(SHARED + '/devtools.multica.json', text({ version: '1.3.0' }));
  await v.ok('extensionAdd', { offer: (await v.ok('extensions', { check: true })).items[0].offer.id });
  await refused(p, 'another version');
  p = await plan();
  await v.ok('extensionRemove', { key: 'devtools' });
  await refused(p, 'removed');
  await refused('0'.repeat(32), 'made up');
  assert.equal(v.all('extension/run').length, 2);
});

test('a button asks for its own fields and names what is missing', async () => {
  const v = setup({ bindings: [] });
  v.issue.body = '';
  await v.start(null);
  assert.deepEqual(await v.plan('deploy'), fail('EXT_NEEDS', { missing: ['env', 'req'] }));
  assert.deepEqual(await v.plan('run', {}), fail('EXT_NEEDS', { missing: ['repo', 'branch'] }));
  await v.ok('extensionKeep', { issueId: ISSUE, key: 'devtools', name: 'req', value: 'DEV-1' });
  assert.deepEqual(await v.plan('deploy', { env: ' ' }), fail('EXT_NEEDS', { missing: ['env'] }));
  assert.equal((await v.plan('deploy', { env: 'test1', note: '' })).line, 'devtool release create --req DEV-1 --env test1');
  for (const values of [{ env: 'prod' }, { env: 'test1', other: 'x' }, { env: 7 }, { env: 'test1', note: 'a\nb' }, { env: 'test1', note: '--force' }, ['test1'], 'test1']) {
    assert.deepEqual(await v.plan('deploy', values), fail('INVALID_PARAMS'), JSON.stringify(values));
  }
  assert.deepEqual(await v.plan('other'), fail('STALE'));
  assert.deepEqual(await v.plan('req'), fail('STALE'), 'a card is no button');
  assert.equal(v.all('extension/run').length, 0);
  // Written into its option, a text may begin with a dash.
  const w = one(['dev', 'x', 'y'], { buttons: [{ key: 'say', name: '说', run: ['dev', 'say', '--note={note}'], ask: { note: { label: '备注' } } }] });
  await w.start(null);
  assert.equal((await w.ok('extensionPlan', { issueId: ISSUE, key: 'one', button: 'say', values: { note: '- 先看' } })).line, "devtool say '--note=- 先看'");
});

test('only the latest plans of a visit are kept', async () => {
  const v = setup();
  await v.start();
  const plans = [];
  for (let i = 0; i < 21; i++) plans.push((await v.plan('run')).plan);
  assert.deepEqual(await v.page('extensionRun', { plan: plans[0] }), fail('STALE'));
  assert.equal((await v.page('extensionRun', { plan: plans[1] })).ok, true);
});

test('a button that ran out of time or ended unclearly may have done its work; a clear refusal is said as it is', async () => {
  const v = setup();
  await v.start();
  const run = async reply => { v.extension.run = reply; return v.page('extensionRun', { plan: (await v.plan('run')).plan }); };
  for (const reply of [fail('TIMEOUT'), fail('TOO_LARGE'), fail('UNKNOWN'), fail('anything'), { message: '' }, { code: -1, message: 'x' }, { code: null, message: 'x' },
    () => { throw new Error('lost'); }]) {
    assert.deepEqual(await run(reply), fail('RUN_UNCERTAIN'), JSON.stringify(reply));
  }
  assert.deepEqual(await run(fail('PROGRAM_MISSING')), fail('EXT_MISSING', { program: 'devtool', help: DEV.help }));
  assert.deepEqual(await run(fail('PROGRAM_UNSUPPORTED')), fail('EXT_UNSUPPORTED', { program: 'devtool', help: DEV.help }));
  assert.deepEqual(await run(fail('BUSY')), fail('BUSY'));
  assert.deepEqual(await run(fail('INVALID_PARAMS')), fail('INVALID_PARAMS'));
  assert.deepEqual(await run({ code: 3, message: '分支不存在' }), fail('EXT_FAILED', { program: 'devtool', message: '分支不存在' }));
  assert.deepEqual(await run({ code: 0, message: '{"id": 41}', answer: { id: 41, raw: 'raw-only' } }), { ok: true, message: '', after: ['pipes'] });
  // Turned off in the middle: nobody can say how it ended.
  v.extension.run = { code: 0, message: 'done' };
  const { plan } = await v.plan('run');
  const free = v.hold('extension/run'), before = v.all('extension/run').length;
  const running = v.page('extensionRun', { plan });
  await v.reached('extension/run', before + 1);
  await v.ok('toggle', { enabled: false });
  free();
  assert.deepEqual(await running, fail('RUN_UNCERTAIN'));
  assert.deepEqual(v.told(/raw-only/g), []);
});

test('after a button every card is read again, however it ended', async () => {
  const v = setup();
  await v.start();
  for (const reply of [{ code: 0, message: '' }, { code: 1, message: 'x' }, fail('TIMEOUT')]) {
    const { run } = v.extension;
    await v.card('req');
    assert.equal((await v.card('req')).cached, true);
    v.extension.run = reply;
    await v.page('extensionRun', { plan: (await v.plan('run')).plan });
    v.extension.run = run;
    assert.equal((await v.card('req')).cached, undefined);
  }
});

test('an answer from before a button ended is shown, but not kept, however the button ended', async () => {
  const ends = [[{ code: 0, stdout: '', stderr: '', ms: 5 }], [{ code: 1, stdout: '', stderr: 'no', ms: 5 }, 'EXT_FAILED'], [fail('TIMEOUT'), 'RUN_UNCERTAIN']];
  // The command of the card begins before the button's, or while that one runs.
  for (const [reply, error] of ends) for (const first of [true, false]) {
    const v = setup(), why = `${error} ${first}`;
    await v.start();
    v.multica.cliRun = reply;
    const { plan } = await v.plan('close');
    const answer = v.hold('extension/run'), end = v.hold('multica/cliRun');
    let card = first && v.card('req');
    if (first) await v.reached('extension/run', 1);
    const button = v.page('extensionRun', { plan });
    await v.reached('multica/cliRun', 1);
    card ||= v.card('req');
    await v.reached('extension/run', 1);
    end();
    assert.equal((await button).error, error, why);
    answer();
    assert.equal((await card).ok, true, why);
    assert.equal((await v.card('req')).cached, undefined, why);
    assert.equal((await v.card('req')).cached, true, why);
  }
});

test('a button on the connected CLI runs as confirmed and clears what was read, like the command page', async () => {
  const v = setup();
  await v.start();
  await v.ok('directory');
  const shown = await v.plan('close');
  assert.equal(shown.line, 'multica issue status LAB-3 done');
  assert.equal((await v.page('detail', { issueId: ISSUE, preferCache: true })).cachedAt, 1000);
  v.multica.cliRun = { code: 0, stdout: '{"id":1}', stderr: 'LAB-3 已完成\n', ms: 5 };
  assert.deepEqual(await v.page('extensionRun', { plan: shown.plan }), { ok: true, message: 'LAB-3 已完成', after: ['waits'], board: true });
  const { path, args, flags, confirmed } = v.all('multica/cliRun')[0];
  assert.deepEqual([path, args, flags, confirmed], ['issue status', ['LAB-3', 'done'], {}, true]);
  assert.equal(v.service.recent.size, 0);
  assert.equal(v.service.directories.size, 0);
  const run = async reply => {
    await v.show(ISSUE);
    v.multica.cliRun = reply;
    return v.page('extensionRun', { plan: (await v.plan('close')).plan });
  };
  assert.deepEqual(await run({ code: 0, stdout: '{\n "id": 1\n}\n', stderr: '', ms: 5 }), { ok: true, message: '', after: ['waits'], board: true });
  assert.deepEqual(await run({ code: 0, stdout: 'LAB-3 已完成\n', stderr: '', ms: 5 }), { ok: true, message: 'LAB-3 已完成', after: ['waits'], board: true });
  assert.deepEqual(await run({ code: 1, stdout: '', stderr: 'Error: no such status', ms: 5 }), fail('EXT_FAILED', { program: 'multica', message: 'Error: no such status' }));
  for (const reply of [fail('TIMEOUT'), fail('RUN_UNCERTAIN'), fail('SCHEMA_UNKNOWN'), { code: -1, stdout: '', stderr: '', ms: 5 }, { code: 0, stdout: 7 }]) {
    assert.deepEqual(await run(reply), fail('RUN_UNCERTAIN', { board: true }), JSON.stringify(reply));
  }
  assert.deepEqual(await run(fail('ROUTE_REFUSED')), fail('ROUTE_REFUSED'));
  assert.deepEqual(await run(fail('AUTH_REQUIRED')), fail('AUTH_REQUIRED'));
  assert.deepEqual(await v.page('extensionIssue', { issueId: ISSUE }), fail('STALE'), 'the whole visit ends with the access');
  // A line that starts something this page never runs is not even shown.
  const w = one(['dev', 'x', 'y'], { buttons: [{ key: 'go', name: '按钮', run: ['multica', 'daemon', 'start'] }] });
  await w.start(null);
  assert.deepEqual(await w.page('extensionPlan', { issueId: ISSUE, key: 'one', button: 'go' }), fail('UNSUPPORTED'));
});

// ---- The channel ----

test('a request of an extension\'s own ends no read of the board, and a board card is ended by the next one', async () => {
  const held = new Map(), lives = new Map();
  const service = { run: (op, payload, { live, page }) => new Promise(resolve => {
    assert.equal(page, true);
    held.set(op, (more) => resolve({ ok: true, op, ...more }));
    lives.set(op, live);
  }) };
  const changes = [];
  const router = new MulticaRouter(service, () => true, undefined, id => changes.push(id));
  const base = { viewId: 'one', nonce: 'c0'.repeat(16) };
  let seq = 0;
  const ask = op => router.handle({ ...base, op, seq: ++seq, payload: {} }, 'app', 'call');
  await router.handle({ ...base, op: 'begin' }, 'app');
  const detail = ask('detail');
  const free = MULTICA_FREE.map(ask);
  assert.ok([...lives.values()].every(live => live()));
  held.get('detail')();
  assert.equal((await detail).ok, true);
  const board = ask('extensionBoard');
  assert.equal(lives.get('extensionBoard')(), true);
  ask('extensionIssue');
  assert.equal(lives.get('extensionBoard')(), true);
  const run = ask('extensionRun');
  assert.equal(lives.get('extensionBoard')(), false);
  held.get('extensionBoard')({ board: true });
  assert.deepEqual(await board, fail('STALE'));
  ask('state');
  assert.equal(lives.get('extensionRun')(), true, 'a button is never taken back');
  held.get('extensionRun')();
  assert.equal((await run).ok, true);
  assert.deepEqual(changes, [], 'a program of its own changed nothing on the board');
  const close = ask('extensionRun');
  held.get('extensionRun')({ board: true });
  assert.equal((await close).ok, true);
  assert.deepEqual(changes, ['one'], 'other windows hear of a command of the connected CLI, not of a card');
  for (const op of MULTICA_FREE) held.get(op)();
  assert.equal((await Promise.all(free.slice(0, 6))).every(x => x.ok), true);
  assert.deepEqual(changes, ['one']);
});

test('a window whose computer slept while a button ran still hears that it may have run', async () => {
  for (const [button, method] of [['deploy', 'extension/run'], ['close', 'multica/cliRun']]) {
    const v = setup();
    let here = true, seq = 0;
    const router = new MulticaRouter(v.service, () => here);
    const base = { viewId: 'page', nonce: 'c0'.repeat(16) };
    const ask = (op, payload = {}) => router.handle({ ...base, op, seq: ++seq, payload: { connectionId: v.connection.id, ...payload } }, 'app', 'call');
    await router.handle({ ...base, op: 'begin' }, 'app');
    const { offers } = await ask('extensions', { check: true });
    await ask('extensionAdd', { offer: offers[0].id });
    await ask('list', { offset: 0 });
    await ask('detail', { issueId: ISSUE });
    const names = { issueId: ISSUE, key: 'devtools' };
    const { plan } = await ask('extensionPlan', { ...names, button, values: button === 'deploy' ? { env: 'test1' } : {} });
    const free = v.hold(method), run = ask('extensionRun', { plan });
    await v.reached(method, 1);
    here = false;
    free();
    assert.deepEqual(await run, fail('RUN_UNCERTAIN', button === 'close' ? { board: true } : {}), button);
    // Everything else it asked for by then is outdated, and so is a button it did not get to.
    here = true;
    const next = (await ask('extensionPlan', { ...names, button: 'close' })).plan;
    here = false;
    assert.deepEqual(await ask('extensionRun', { plan: next }), fail('STALE'));
    assert.deepEqual(await ask('extensionIssue', { issueId: ISSUE }), fail('STALE'));
  }
});

test('the board\'s own writes that ended unclearly say so there too; a read that came too late stays outdated', async () => {
  for (const [op, reply, heard] of [['comment', fail('COMMENT_UNCERTAIN'), true], ['edit', fail('EDIT_UNCERTAIN'), true], ['create', fail('CREATE_UNCERTAIN'), true],
    ['start', fail('DELIVERY_UNCERTAIN', { bindingId: 'b' }), true], ['cliRun', fail('RUN_UNCERTAIN'), true], ['detail', { ok: true }, false], ['detail', fail('TIMEOUT'), false]]) {
    let here = true;
    const router = new MulticaRouter({ run: async () => { here = false; return reply; } }, () => here);
    const base = { viewId: 'one', nonce: 'c0'.repeat(16) };
    await router.handle({ ...base, op: 'begin' }, 'app');
    assert.deepEqual(await router.handle({ ...base, op, seq: 1, payload: {} }, 'app', 'call'), heard ? reply : fail('STALE'), op);
  }
});

test('losing access to the board through an extension reaches the other windows', async () => {
  for (const [op, error, count, more] of [['extensionBoard', 'AUTH_REQUIRED', 1], ['extensionRun', 'ACTOR_CHANGED', 1], ['extensionRun', 'RUN_UNCERTAIN', 1, { board: true }],
    ['extensionRun', 'RUN_UNCERTAIN', 0], ['extensionBoard', 'TIMEOUT', 0], ['extensionRun', 'EXT_FAILED', 0], ['extensionQuery', 'EXT_FAILED', 0]]) {
    const changes = [];
    const reply = { ...fail(error), ...more };
    const router = new MulticaRouter({ run: async () => reply }, () => true, undefined, id => changes.push(id));
    const base = { viewId: 'one', nonce: 'c0'.repeat(16) };
    await router.handle({ ...base, op: 'begin' }, 'app');
    assert.deepEqual(await router.handle({ ...base, op, seq: 1, payload: {} }, 'app', 'call'), reply);
    assert.equal(changes.length, count, op + ' ' + error);
  }
});

test('a lost reply says of a button that it may have run', async () => {
  const waits = {};
  const link = new MulticaLink({ viewId: 'one', app: { async callServerTool({ arguments: { op } }, { timeout }) {
    waits[op] = timeout;
    if (op !== 'begin') throw new Error('lost');
    return { structuredContent: { ok: true } };
  } } });
  assert.deepEqual(await link.request('extensionRun', { plan: 'x' }), fail('RUN_UNCERTAIN'));
  assert.deepEqual(await link.request('extensionQuery'), fail('UNSUPPORTED'));
  assert.ok(waits.extensionQuery < waits.extensionRun, 'only a dialog may take half an hour');
  link.close();
});
