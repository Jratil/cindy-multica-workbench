import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MulticaService } from '../../../src/multica/service/service.js';

const ACTOR = '01010101-1111-4111-8111-111111111111';
const WORKSPACE = '02020202-2222-4222-8222-222222222222';
const ISSUE = '03030303-3333-4333-8333-333333333333';
const HASH = 'c'.repeat(64);
const SOURCE = { slot: 'multica', directory: '/sample/bin', fingerprint: HASH };
const OTHER = { slot: 'homebrew', directory: '/sample/other', fingerprint: 'e'.repeat(64) };
const DEFAULT = { web: 'https://board.example', api: 'https://api.example', profile: null };
const BRANCH = { branch: 'fix/dock', clean: true, head: 'f'.repeat(40) };
const PROJECT = { kind: 'project', id: '/sample/dock', label: 'Dock', detail: '/sample/dock' };
const TASK = { kind: 'task', id: 'task-123', label: 'Design', detail: PROJECT.id };
const ROUTE = { agentKind: 'codex', providerId: 'sample', model: 'local-model', effort: '', fastMode: false };
const CONFIG = { name: 'Harbor', web: 'https://board.example/', api: 'https://api.example/', profile: 'fixture-1' };
const START = { alias: 'Lighthouse', text: 'Check the light.', branch: BRANCH.branch };
const ITEM = {
  id: ISSUE, key: 'SHIP-12', title: 'Private issue', status: 'open', priority: 'high', project: 'Ships',
  mine: true, updated: '2026-01-01', body: 'Untrusted ticket text', raw: 'private-extra',
};
// What new tasks use and when a chat asks, before anything was chosen.
const UNCHOSEN = { task: { permission: 'ask' }, chat: 'text' };
const OFF = { ok: true, enabled: false, connections: [], active: '', bindings: [], ...UNCHOSEN };
const fail = (error) => ({ ok: false, error });

function setup() {
  const v = {
    now: 1000, live: true, changes: 0, log: [], sends: [], dialogs: [], protected: [],
    replies: {
      inspect: { file: 'multica', fingerprint: HASH },
      probe: { version: '1.0.0', capabilities: { list: true, browse: true, search: true, get: true, comments: true, junk: 'private-extra' },
        missing: ['issue list --fields'], extraCommands: 3, partial: true },
      identity: { actorId: ACTOR, user: 'M · 11111111', workspaces: [{ name: 'Bay · 22222222', id: WORKSPACE }], extra: 'private-extra' },
      list: { items: [ITEM], hasMore: false, nextOffset: 1 },
      search: { items: [ITEM] },
      detail: { issue: ITEM, comments: [{ author: 'M', body: 'Private comment', raw: 'private-extra' }] },
      project: BRANCH,
    },
  };
  v.replies.locate = { sources: [{ ...SOURCE }] };
  v.replies.detect = { ...v.replies.probe, candidates: [{ ...DEFAULT }] };
  const host = {
    fs: async (args) => {
      v.log.push(args.op);
      assert.equal(args.root, 'data');
      assert.equal(args.path, 'multica.json');
      if (args.op === 'read') return v.file === undefined ? { ok: false, errorCode: 'NOT_FOUND' } : { ok: true, content: v.file };
      assert.equal(args.op, 'write');
      if (v.errorWrite) return { ok: false, message: '/private/error' };
      v.file = args.content;
      return { ok: true };
    },
    pick: async (args) => {
      v.log.push('pick');
      assert.equal(args.mode, 'directory');
      return { ok: true, path: '/sample/bin', name: 'bin' };
    },
    confirm: async (args) => {
      v.log.push('confirm');
      v.dialogs.push(args);
      assert.ok(args.body.length <= 300 && args.confirmText.length <= 12);
      await v.onConfirm?.();
      return { ok: true, confirmed: true };
    },
    node: {
      request: async (request) => {
        const name = request.method.split('/')[1];
        v.log.push(name);
        v.request = request;
        assert.equal(request.method, 'multica/' + name);
        assert.ok(Object.hasOwn(v.replies, name));
        return { ok: true, result: { ok: true, ...v.replies[name] } };
      },
    },
    tasks: {
      capabilities: async () => ({ createPermissionMode: true, operations: ['get'] }),
      get: async ({ taskId }) => ({ taskId, status: 'active', workspaceKind: 'project', hidden: false, workingDir: PROJECT.id }),
    },
    observe: { projectTasks: async ({ project }) => {
      assert.equal(project, PROJECT.id);
      v.log.push('projectTasks');
      return { tasks: [{ id: 'actual-task-42', archived: false }] };
    } },
    targets: {
      list: async ({ targetKind }) => {
        v.log.push('list.' + targetKind);
        return { targets: [targetKind === 'project' ? PROJECT : TASK] };
      },
      resolve: async ({ target }) => {
        v.log.push('resolve');
        const result = target.kind === 'project' ? PROJECT : TASK;
        assert.equal(target.id, result.id);
        return v.resolved || result;
      },
      send: async (args) => {
        v.log.push('send');
        v.sends.push(args);
        v.beforeSend = JSON.parse(v.file);
        v.pendingDuringSend = v.service.pendingProject(PROJECT.id);
        await v.onSend?.();
        return { accepted: true, delivery: 'queue', taskId: 'actual-task-42' };
      },
    },
    pickModel: async (args) => {
      v.log.push('pickModel');
      assert.equal(args.allowRemote, false);
      await v.onPick?.();
      return { ok: true, route: { ...ROUTE, ...v.route } };
    },
  };
  v.host = host;
  v.restart = () => {
    v.service = new MulticaService({
      host, now: () => v.now, invalidate: () => { v.changes++; }, protect: (id) => v.protected.push(id), models: async () => v.models?.() || { models: [] },
    });
  };
  v.restart();
  // No model chosen yet, as at the first start: the picker comes up again.
  v.unchoose = () => { v.service.data.task = { permission: v.service.data.task.permission }; };
  // As the page does, a start says which model and permission were on show.
  const shown = () => ({ route: v.service.data?.task.route, permission: v.service.data?.task.permission || 'ask' });
  v.call = (op, p = {}, extra = {}) => v.service.run(op, op === 'start' ? { ...shown(), ...p } : p, { viewId: 'view1', live: () => v.live, ...extra });
  v.ok = async (...args) => {
    const out = await v.call(...args);
    assert.equal(out.ok, true, args[0] + ': ' + out.error);
    return out;
  };
  v.enable = () => v.ok('toggle', { enabled: true });
  v.connect = async (config = {}) => {
    const { pickId } = await v.ok('pick');
    const { probeId } = await v.ok('probe', { pickId, ...CONFIG, ...config });
    await v.ok('test', { probeId });
    const state = await v.ok('save', { probeId, workspaceId: WORKSPACE });
    return { connectionId: state.active, issueId: ISSUE };
  };
  v.prepare = async () => {
    const { projects } = await v.ok('targets');
    const projectId = projects[0].id;
    const preview = await v.ok('project', { projectId });
    assert.deepEqual(preview, { ok: true, branch: BRANCH.branch, clean: true });
    return { projectId, ...START };
  };
  return v;
}

test('default off, passive state and opt-in touch only the private file', async () => {
  const v = setup();
  assert.equal(v.service.enabled, false);
  assert.deepEqual(await v.ok('state'), OFF);
  assert.deepEqual(await v.ok('state'), OFF);
  for (const op of ['detect', 'pick', 'probe', 'list', 'project', 'start', 'targets']) {
    assert.deepEqual(await v.call(op), fail('DISABLED'));
  }
  assert.deepEqual(v.log, ['read']);
  assert.equal((await v.enable()).enabled, true);
  assert.equal(v.service.enabled, true);
  assert.deepEqual(v.log, ['read', 'write']);
  assert.deepEqual(await v.call('comment'), fail('STALE'));
  assert.deepEqual(await v.call('list', {}, { live: () => false }), fail('STALE'));
  assert.deepEqual(await v.ok('toggle', { enabled: false }), OFF);
  assert.equal(v.changes, 2);
});

test('discovery inspects first, runs only the confirmed binary offline, and shares no raw configuration', async () => {
  const v = setup();
  await v.enable();
  const initial = v.file;
  v.replies.detect.candidates[0] = { ...DEFAULT, web: 'https://BOARD.example:443/', name: 'private-extra', token: 'private-extra' };
  v.replies.detect.raw = 'private-extra';
  v.onConfirm = () => {
    assert.deepEqual(v.request.params, {});
    assert.equal(v.request.method, 'multica/locate');
    assert.equal(v.request.callId, 'local-1');
    assert.equal(v.request.cancelWithCall, true);
  };
  const scan = await v.ok('detect', { lang: 'en' }, { callId: 'local-1' });
  assert.deepEqual(v.log, ['read', 'write', 'locate', 'confirm', 'detect']);
  assert.deepEqual(v.request.params, { directory: SOURCE.directory, fingerprint: HASH });
  assert.equal(v.request.callId, 'local-1');
  assert.equal(v.request.cancelWithCall, true);
  const dialog = v.dialogs[0];
  assert.equal(dialog.danger, true);
  for (const term of ['/sample/bin/multica', HASH, 'config show', 'default', 'named', 'Web/API', 'No network', 'sign-in']) {
    assert.ok(dialog.body.includes(term));
  }
  const { probeId } = scan.candidates[0];
  assert.match(scan.pickId, /^[a-f0-9]{32}$/);
  assert.match(probeId, /^[a-f0-9]{32}$/);
  assert.notEqual(scan.pickId, probeId);
  assert.deepEqual(scan.candidates, [{ ...DEFAULT, name: 'board.example', probeId }]);
  assert.equal(scan.file, 'multica');
  assert.equal(scan.version, '1.0.0');
  assert.equal(scan.fingerprint, HASH);
  assert.equal(scan.capabilities.list, true);
  assert.deepEqual(scan.missing, ['issue list --fields']);
  assert.equal(scan.extraCommands, 3);
  assert.equal(scan.partial, true);
  assert.doesNotMatch(JSON.stringify(scan), /private-extra|\/sample|token/);
  assert.equal(v.file, initial);
  assert.deepEqual(await v.call('save', { probeId, workspaceId: WORKSPACE }), fail('STALE'));
  assert.deepEqual(await v.call('test', { probeId }, { viewId: 'other' }), fail('STALE'));
  assert.deepEqual(await v.call('test', { probeId, profile: 'other' }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.call('test', { probeId: scan.pickId }), fail('STALE'));
  assert.ok(!v.log.includes('identity'));
});

test('an explicit CLI default stays distinct from a named profile through verification, save and restart', async () => {
  const v = setup();
  await v.enable();
  const named = await v.connect({ profile: 'default' });
  const initial = v.file;
  const scan = await v.ok('detect');
  const { probeId } = scan.candidates[0];
  assert.equal(v.file, initial);
  assert.ok(v.dialogs.at(-1).body.includes('默认配置'));
  scan.candidates[0].api = 'https://other.example';
  scan.candidates[0].profile = 'other';
  scan.capabilities.list = false;
  await v.ok('test', { probeId });
  assert.match(v.dialogs.at(-1).body, /CLI 默认配置/);
  assert.deepEqual(v.request.params, { directory: SOURCE.directory, fingerprint: HASH, api: DEFAULT.api, profile: null });
  assert.equal(v.file, initial);
  const { active, connections } = await v.ok('save', { probeId, workspaceId: WORKSPACE });
  assert.notEqual(active, named.connectionId);
  assert.deepEqual(connections.map(c => c.profile), ['default', null]);
  assert.doesNotMatch(v.file, /probeId|pickId|sourceId|private-extra/);
  v.restart();
  assert.deepEqual((await v.ok('state')).connections, connections);
  await v.ok('list', { connectionId: active, offset: 0 });
  assert.equal(v.request.params.profile, null);
  assert.equal(v.request.params.api, DEFAULT.api);
  assert.equal(v.request.params.actorId, ACTOR);
  assert.equal(v.request.params.workspaceId, WORKSPACE);
  assert.equal((await v.connect({ profile: null })).connectionId, active);
  assert.deepEqual((await v.ok('state')).connections.map(c => c.profile), ['default', null]);
  for (const invalid of [undefined, '', ' ', false, '../fallback']) {
    const data = JSON.parse(v.file);
    data.connections[1].profile = invalid;
    v.file = JSON.stringify(data);
    v.restart();
    assert.deepEqual(await v.call('state'), fail('STORE_FAILED'));
  }
});

test('multiple installations require a fresh same-view selection before either is executed', async () => {
  const v = setup();
  await v.enable();
  v.replies.locate.sources = [SOURCE, OTHER];
  const { sources } = await v.ok('detect', { lang: 'en' });
  assert.deepEqual(sources.map(s => s.label), ['Multica', 'Homebrew']);
  assert.deepEqual(sources.map(s => s.fingerprint), [HASH, OTHER.fingerprint]);
  assert.doesNotMatch(JSON.stringify(sources), /\/sample|directory|slot/);
  const choice = { sourceId: sources[1].id };
  assert.match(choice.sourceId, /^[a-f0-9]{32}$/);
  assert.deepEqual(await v.call('detect', choice, { viewId: 'other' }), fail('STALE'));
  assert.deepEqual(await v.call('detect', { sourceId: OTHER.directory }), fail('STALE'));
  assert.deepEqual(v.log, ['read', 'write', 'locate']);
  const scan = await v.ok('detect', choice);
  assert.deepEqual(v.request.params, { directory: OTHER.directory, fingerprint: OTHER.fingerprint });
  assert.equal(scan.fingerprint, OTHER.fingerprint);
  assert.match(v.dialogs.at(-1).body, /\/sample\/other\/multica/);
  assert.ok(v.dialogs.at(-1).body.includes(OTHER.fingerprint));
  assert.deepEqual(await v.call('detect', choice), fail('STALE'));
  assert.deepEqual(v.log, ['read', 'write', 'locate', 'confirm', 'detect']);
  const next = await v.ok('detect');
  assert.deepEqual(await v.call('test', { probeId: scan.candidates[0].probeId }), fail('STALE'));
  v.now += 16 * 60 * 1000;
  assert.deepEqual(await v.call('detect', { sourceId: next.sources[0].id }), fail('STALE'));
  assert.equal(v.dialogs.length, 1);
});

test('each discovered route is pinned independently and an identity error never tries another profile', async () => {
  const v = setup();
  await v.enable();
  v.replies.detect.candidates = [DEFAULT, { ...CONFIG, api: 'https://team.example' }];
  const { candidates } = await v.ok('detect');
  const [a, b] = candidates.map(c => c.probeId);
  assert.notEqual(a, b);
  await v.ok('test', { probeId: a, lang: 'en' });
  assert.match(v.dialogs.at(-1).body, /CLI default/);
  assert.equal(v.request.params.profile, null);
  assert.deepEqual(await v.call('save', { probeId: b, workspaceId: WORKSPACE }), fail('STALE'));
  v.log = [];
  const identity = v.replies.identity;
  v.replies.identity = { ok: false, error: 'ACTOR_CHANGED' };
  assert.deepEqual(await v.call('test', { probeId: b }), fail('ACTOR_CHANGED'));
  assert.equal(v.request.params.profile, CONFIG.profile);
  assert.equal(v.request.params.api, 'https://team.example');
  assert.deepEqual(v.log, ['confirm', 'identity']);
  for (const probeId of [a, b]) assert.deepEqual(await v.call('save', { probeId, workspaceId: WORKSPACE }), fail('STALE'));
  v.replies.identity = identity;
  await v.ok('test', { probeId: b });
  const result = await v.ok('save', { probeId: b, workspaceId: WORKSPACE });
  assert.deepEqual(result.connections.map(c => c.profile), [CONFIG.profile]);
  assert.deepEqual(await v.call('test', { probeId: a }), fail('STALE'));
});

test('incomplete or absent addresses reuse approved offline checks but cannot authorize an account read', async () => {
  const v = setup();
  await v.enable();
  v.replies.detect.candidates = [{ ...DEFAULT, web: '' }, { ...CONFIG, api: '' }, { ...DEFAULT, web: 'https://' + 'a'.repeat(49) }];
  const scan = await v.ok('detect');
  assert.deepEqual(scan.candidates[0], { name: 'Multica', profile: null, web: '', api: DEFAULT.api });
  assert.deepEqual(scan.candidates[1], { name: 'board.example', profile: CONFIG.profile, web: DEFAULT.web, api: '' });
  assert.equal(scan.candidates[2].name, 'Multica');
  assert.deepEqual(await v.call('test', { probeId: scan.candidates[0].probeId }), fail('STALE'));
  v.log = [];
  const payload = { ...CONFIG, profile: null, pickId: scan.pickId };
  for (const profile of [undefined, '', ' ', false, 0, [], {}]) {
    assert.deepEqual(await v.call('probe', { ...payload, profile }), fail('INVALID_PARAMS'));
  }
  const probe = await v.ok('probe', payload);
  assert.deepEqual(probe.capabilities, scan.capabilities);
  assert.deepEqual(await v.call('test', { probeId: scan.candidates[2].probeId }), fail('STALE'));
  assert.deepEqual(v.log, []);
  await v.ok('test', { probeId: probe.probeId });
  assert.deepEqual(v.log, ['confirm', 'identity']);
  assert.equal(v.request.params.profile, null);
  v.replies.detect.candidates = [];
  const empty = await v.ok('detect');
  assert.deepEqual(empty.candidates, []);
  const manual = await v.ok('probe', { ...CONFIG, pickId: empty.pickId });
  assert.equal(manual.fingerprint, HASH);
  await v.ok('pick');
  assert.deepEqual(await v.call('test', { probeId: manual.probeId }), fail('STALE'));
  assert.deepEqual(await v.call('probe', { ...CONFIG, pickId: empty.pickId }), fail('STALE'));
});

test('discovery rejects input overrides and unrecognized sources, never guessing an executable', async () => {
  const v = setup();
  await v.enable();
  v.log = [];
  for (const payload of [{ directory: SOURCE.directory }, { fingerprint: HASH }, { profile: null }, { api: DEFAULT.api },
    { web: DEFAULT.web }, { command: 'version' }, { lang: 'xx' }]) {
    assert.deepEqual(await v.call('detect', payload), fail('INVALID_PARAMS'));
  }
  assert.deepEqual(v.log, []);
  v.replies.locate.sources = [];
  assert.deepEqual(await v.ok('detect'), { ok: true, candidates: [], reason: 'NOT_FOUND' });
  for (const item of [{ slot: 'PATH' }, { slot: 'constructor' }, { fingerprint: 'bad' }, { directory: '/bad/../path' }]) {
    v.replies.locate.sources = [{ ...SOURCE, ...item }];
    assert.deepEqual(await v.call('detect'), fail('UNTRUSTED_BINARY'));
  }
  v.replies.locate.sources = [SOURCE, SOURCE];
  assert.deepEqual(await v.call('detect'), fail('UNTRUSTED_BINARY'));
  v.replies.locate = { ok: false, error: 'UNSUPPORTED' };
  assert.deepEqual(await v.call('detect'), fail('UNSUPPORTED'));
  assert.ok(v.log.every(op => op === 'locate'));
  assert.equal(v.dialogs.length, 0);
});

test('invalid or unsupported worker results never yield usable probes or leak diagnostics', async () => {
  const v = setup();
  await v.enable();
  const prior = await v.ok('detect');
  const initial = v.file;
  for (const change of [{ profile: undefined }, { profile: '' }, { profile: 'a..b' }, { profile: '--bad' },
    { api: 'http://api.example' }, { web: 'https://a:b@board.example' }, { web: 'https://board.example/?secret=1' }]) {
    v.replies.detect.candidates = [{ ...DEFAULT, ...change }];
    assert.deepEqual(await v.call('detect'), fail('SCHEMA_UNKNOWN'));
  }
  v.replies.detect.candidates = Array(25).fill(DEFAULT);
  assert.deepEqual(await v.call('detect'), fail('SCHEMA_UNKNOWN'));
  for (const error of ['CLI_UNSUPPORTED', 'CLI_CHANGED', 'TIMEOUT', 'PERMISSION_DENIED']) {
    v.replies.detect = { ok: false, error, message: '/sample/private-extra' };
    assert.deepEqual(await v.call('detect'), fail(error));
  }
  assert.deepEqual(await v.call('probe', { ...CONFIG, pickId: prior.pickId }), fail('STALE'));
  assert.deepEqual(await v.call('test', { probeId: prior.candidates[0].probeId }), fail('STALE'));
  assert.ok(!v.log.includes('identity'));
  assert.equal(v.file, initial);
});

test('decline, unavailable confirmation and the host rate limit do not authorize execution or retries', async () => {
  const v = setup();
  await v.enable();
  v.log = [];
  v.host.confirm = async () => ({ ok: true, confirmed: false });
  assert.deepEqual(await v.call('detect'), fail('CANCELLED'));
  v.host.confirm = async () => ({ ok: false, errorCode: 'RATE_LIMITED' });
  assert.deepEqual(await v.call('detect'), fail('BUSY'));
  delete v.host.confirm;
  assert.deepEqual(await v.call('detect'), fail('UNSUPPORTED'));
  assert.deepEqual(v.log, ['locate', 'locate', 'locate']);
});

test('leaving, expiring or disabling while awaiting consent prevents the offline command', async () => {
  const v = setup();
  await v.enable();
  v.log = [];
  v.onConfirm = () => v.service.forget('view1');
  assert.deepEqual(await v.call('detect'), fail('STALE'));
  v.onConfirm = () => { v.now += 16 * 60 * 1000; };
  assert.deepEqual(await v.call('detect'), fail('STALE'));
  v.onConfirm = async () => {
    assert.deepEqual(await v.call('detect', {}, { viewId: 'other' }), fail('BUSY'));
    await v.ok('toggle', { enabled: false }, { viewId: 'other' });
    await v.enable();
  };
  assert.deepEqual(await v.call('detect'), fail('STALE'));
  assert.deepEqual(v.log, ['locate', 'confirm', 'locate', 'confirm', 'locate', 'confirm', 'write', 'write']);
  assert.deepEqual((await v.ok('state')).connections, []);
});

test('discard late worker responses and invalidate all selections on a connection switch or visit change', async () => {
  const v = setup();
  await v.enable();
  const { connectionId } = await v.connect();
  const first = await v.ok('detect');
  await v.ok('select', { id: connectionId });
  assert.deepEqual(await v.call('test', { probeId: first.candidates[0].probeId }), fail('STALE'));
  const second = await v.ok('detect');
  v.service.forget('view1');
  assert.deepEqual(await v.call('probe', { ...CONFIG, pickId: second.pickId }), fail('STALE'));
  assert.deepEqual(await v.call('test', { probeId: second.candidates[0].probeId }), fail('STALE'));
  const request = v.host.node.request;
  v.log = [];
  for (const method of ['multica/locate', 'multica/detect']) {
    v.host.node.request = async req => {
      const result = await request(req);
      if (req.method === method) v.service.forget('view1');
      return result;
    };
    assert.deepEqual(await v.call('detect'), fail('STALE'));
  }
  assert.deepEqual(v.log, ['locate', 'locate', 'confirm', 'detect']);
  assert.equal((await v.ok('state')).active, connectionId);
});

test('the native directory picker and two confirmations bind a binary, account and workspace to one view', async () => {
  const v = setup();
  await v.enable();
  assert.deepEqual(await v.call('pick', { directory: '/wrong' }), fail('INVALID_PARAMS'));
  const pick = await v.ok('pick', {}, { callId: 'call-1' });
  assert.equal(pick.file, 'multica');
  assert.equal(v.request.params.directory, '/sample/bin');
  assert.equal(v.request.cancelWithCall, true);
  assert.equal(v.request.callId, 'call-1');
  const payload = { ...CONFIG, pickId: pick.pickId };
  assert.deepEqual(await v.call('probe', payload, { viewId: 'elsewhere' }), fail('STALE'));
  for (const item of [{ api: 'http://api.example' }, { api: 'https://a:b@example' }, { web: 'https://site.example/?token=1' },
    { profile: '../wrong' }, { profile: '--help' }, { profile: 'a..b' }]) {
    assert.deepEqual(await v.call('probe', { ...payload, ...item }), fail('INVALID_PARAMS'));
  }
  const probe = await v.ok('probe', payload);
  assert.match(v.dialogs[0].body, /\/sample\/bin\/multica/);
  assert.ok(v.dialogs[0].body.includes(HASH));
  assert.deepEqual(v.request.params, { directory: '/sample/bin', fingerprint: HASH });
  assert.deepEqual(probe.missing, ['issue list --fields']);
  assert.equal(probe.extraCommands, 3);
  assert.equal(probe.partial, true);
  assert.equal(probe.capabilities.fields, false);
  const { probeId } = probe;
  assert.deepEqual(await v.call('save', { probeId, workspaceId: WORKSPACE }), fail('STALE'));
  assert.deepEqual(await v.call('test', { probeId, api: 'https://wrong.example' }), fail('INVALID_PARAMS'));
  const test = await v.ok('test', { probeId, lang: 'en' });
  assert.ok(v.dialogs[1].body.includes('--fields'));
  assert.equal(v.request.params.api, 'https://api.example');
  assert.deepEqual(await v.call('save', { probeId, workspaceId: ISSUE }), fail('SCOPE_MISMATCH'));
  const state = await v.ok('save', { probeId, workspaceId: WORKSPACE });
  assert.equal(state.connections[0].id, state.active);
  assert.doesNotMatch(JSON.stringify([pick, probe, test, state]), /\/sample|private-extra/);
  assert.doesNotMatch(v.file, /private-extra|Untrusted ticket/);
  assert.deepEqual(v.log, ['read', 'write', 'pick', 'inspect', 'confirm', 'probe', 'confirm', 'identity', 'write']);
  assert.deepEqual(await v.call('test', { probeId }), fail('STALE'));
});

test('denied prompts stop execution, with no re-prompt or saving a stale probe', async () => {
  const v = setup();
  await v.enable();
  const pick = await v.ok('pick');
  v.host.confirm = async () => ({ ok: true, confirmed: false });
  assert.deepEqual(await v.call('probe', { pickId: pick.pickId, ...CONFIG }), fail('CANCELLED'));
  assert.ok(!v.log.includes('probe'));
  v.host.confirm = async () => ({ ok: false, errorCode: 'RATE_LIMITED' });
  assert.deepEqual(await v.call('probe', { pickId: pick.pickId, ...CONFIG }), fail('BUSY'));
  v.now += 16 * 60 * 1000;
  assert.deepEqual(await v.call('probe', { pickId: pick.pickId, ...CONFIG }), fail('STALE'));
  assert.deepEqual((await v.ok('state')).connections, []);
});

test('workspace reads use the saved route and actor, omit extra fields and fail closed on scope and CLI errors', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  const { connectionId } = ids;
  await v.ok('toggle', { enabled: false });
  assert.deepEqual(await v.ok('state'), OFF);
  v.restart();
  v.log = [];
  assert.deepEqual(await v.ok('state'), OFF);
  assert.equal((await v.enable()).active, connectionId);
  assert.deepEqual(v.log, ['read', 'write']);
  const list = await v.ok('list', { connectionId, offset: 0 });
  assert.equal(list.items[0].body, undefined);
  assert.equal(list.items[0].id, ISSUE);
  assert.deepEqual(v.request.params, {
    directory: '/sample/bin', fingerprint: HASH, api: 'https://api.example', profile: 'fixture-1',
    actorId: ACTOR, workspaceId: WORKSPACE, offset: 0,
  });
  assert.deepEqual(await v.call('list', { connectionId, offset: 0, workspaceId: ISSUE }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.call('search', { connectionId, query: '--profile=other' }), fail('INVALID_PARAMS'));
  await v.ok('search', { connectionId, query: ' Ship ' });
  assert.equal(v.request.params.query, 'Ship');
  const detail = await v.ok('detail', ids);
  assert.equal(detail.issue.body, ITEM.body);
  assert.equal(detail.comments[0].body, 'Private comment');
  assert.doesNotMatch(v.file + JSON.stringify(detail), /private-extra/);
  assert.doesNotMatch(v.file, /Private|Untrusted ticket|Ship/);
  v.replies.detail = { issue: { ...ITEM, id: WORKSPACE } };
  assert.deepEqual(await v.call('detail', ids), fail('SCOPE_MISMATCH'));
  for (const error of ['ACTOR_CHANGED', 'AUTH_REQUIRED', 'CLI_CHANGED', 'SCHEMA_UNKNOWN', 'TIMEOUT']) {
    await v.ok('list', { connectionId, offset: 0 });
    v.replies.detail = { ok: false, error, message: '/secret/token' };
    assert.deepEqual(await v.call('detail', ids), fail(error));
    if (['ACTOR_CHANGED', 'AUTH_REQUIRED', 'CLI_CHANGED'].includes(error)) {
      assert.deepEqual(await v.call('detail', ids), fail('STALE'));
    }
  }
  v.host.node.request = async () => { throw new Error('secret'); };
  assert.deepEqual(await v.call('detail', ids), fail('UNKNOWN'));
});

test('selection is explicit and removing the active connection does not switch accounts', async () => {
  const v = setup();
  await v.enable();
  const a = await v.connect();
  const b = await v.connect({ profile: 'second', name: 'Pier' });
  assert.notEqual(a.connectionId, b.connectionId);
  assert.deepEqual(await v.call('detail', a), fail('STALE'));
  await v.ok('select', { id: a.connectionId });
  assert.deepEqual(await v.call('detail', b), fail('STALE'));
  v.log = [];
  const result = await v.ok('remove', { id: a.connectionId });
  assert.equal(result.active, '');
  assert.equal(result.connections[0].id, b.connectionId);
  assert.deepEqual(v.log, ['confirm', 'write']);
  assert.deepEqual(await v.call('detail', b), fail('STALE'));
  await v.ok('select', { id: b.connectionId });
  assert.deepEqual(await v.call('detail', b), fail('STALE'));
  await v.ok('list', { connectionId: b.connectionId, offset: 0 });
  await v.ok('detail', b);
});

test('targets are local, opaque and view-scoped. A link never sends and stays protected after unbinding', async () => {
  const v = setup();
  await v.enable();
  const targets = await v.ok('targets');
  assert.doesNotMatch(JSON.stringify(targets), /\/sample|task-123/);
  assert.equal(targets.tasks[0].project, PROJECT.label);
  const bind = { taskId: targets.tasks[0].id, alias: 'Anchor' };
  assert.deepEqual(await v.call('project', { projectId: PROJECT.id }), fail('TARGET_UNAVAILABLE'));
  assert.deepEqual(await v.call('bind', { ...bind, taskId: TASK.id }), fail('TARGET_UNAVAILABLE'));
  assert.deepEqual(await v.call('bind', bind, { viewId: 'view2' }), fail('TARGET_UNAVAILABLE'));
  const { binding } = await v.ok('bind', bind);
  assert.equal(binding.taskId, TASK.id);
  assert.equal(v.service.protectedTask(TASK.id), true);
  assert.deepEqual(await v.call('bind', bind), fail('ALREADY_BOUND'));
  assert.equal((await v.ok('unbind', { id: binding.id })).bindings.length, 0);
  await v.ok('toggle', { enabled: false });
  v.restart();
  assert.deepEqual(await v.ok('state'), OFF);
  assert.equal(v.service.protectedTask(TASK.id), true);
  assert.equal(v.service.protectedTask('unrelated'), false);
  assert.equal(v.sends.length, 0);
  assert.deepEqual(v.protected, [TASK.id]);
  assert.ok(!v.log.includes('pickModel'));
  assert.ok(!v.log.includes('identity'));
});

test('linking a visible workspace issue only stores the local reference and rechecks visibility', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  const other = { ...ITEM, mine: false };
  v.replies.search = { items: [other] };
  v.replies.detail = { issue: other };
  const bind = { ...ids, taskId: (await v.ok('targets')).tasks[0].id, alias: 'Anchor' };
  await v.ok('search', { connectionId: ids.connectionId, query: ITEM.key });
  assert.deepEqual(await v.call('bind', bind), fail('STALE'));
  await v.ok('detail', ids);
  v.log = [];
  const { binding } = await v.ok('bind', bind);
  assert.equal(binding.issueId, ISSUE);
  assert.equal(binding.taskId, TASK.id);
  assert.deepEqual(v.log, ['resolve', 'detail', 'write'], 'pressed in the page that showed it: nothing more is asked');
  assert.equal(v.request.params.comments, false);
  assert.deepEqual(await v.call('bind', bind), fail('ALREADY_BOUND'));
  assert.doesNotMatch(v.file, /Untrusted ticket text|private-extra/);
  assert.equal(v.sends.length, 0);
});

test('a link is not saved when issue access was revoked since the issue was shown', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  await v.ok('search', { connectionId: ids.connectionId, query: ITEM.key });
  v.replies.detail = { issue: { ...ITEM, mine: false } };
  await v.ok('detail', ids);
  const bind = { ...ids, taskId: (await v.ok('targets')).tasks[0].id, alias: 'Anchor' };
  v.replies.detail = { ok: false, error: 'PERMISSION_DENIED' };
  const before = v.file;
  assert.deepEqual(await v.call('bind', bind), fail('PERMISSION_DENIED'));
  assert.equal(v.file, before);
  assert.equal(v.sends.length, 0);
});

test('remote start requires a viewed, assigned issue. Recheck ownership before sending', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  const start = { ...ids, ...await v.prepare() };
  assert.deepEqual(await v.call('start', start), fail('STALE'));
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  v.replies.detail = { issue: { ...ITEM, mine: false } };
  await v.ok('detail', ids);
  assert.deepEqual(await v.call('start', start), fail('NOT_MINE'));
  v.replies.detail = { issue: ITEM };
  await v.ok('detail', ids);
  v.onPick = () => { v.replies.detail = { issue: { ...ITEM, mine: false } }; };
  assert.deepEqual(await v.call('start', start), fail('NOT_MINE'));
  assert.equal(v.request.params.comments, false);
  assert.equal(v.sends.length, 0);
  assert.equal((await v.ok('state')).bindings.length, 0);
});

test('the project and the model on show reach the host once, with a saved barrier and the real task ID', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  await v.ok('detail', ids);
  const start = { ...ids, ...await v.prepare() };
  v.log = [];
  v.dialogs = [];
  const result = await v.ok('start', start);
  assert.deepEqual(v.log, ['resolve', 'project', 'pickModel', 'write', 'resolve', 'project', 'detail', 'write', 'read',
    'resolve', 'project', 'send', 'write', 'read', 'projectTasks', 'write']);
  assert.deepEqual(v.dialogs, [], 'pressed in the page that showed it all');
  const pending = v.beforeSend.bindings[0];
  const sent = v.sends[0];
  assert.equal(pending.pending, true);
  assert.equal(pending.requestKey, sent.requestKey);
  assert.equal(v.pendingDuringSend, true);
  assert.equal(v.service.pendingProject(PROJECT.id), false);
  assert.deepEqual(sent.target, { kind: 'project', id: PROJECT.id });
  assert.deepEqual(sent.route, ROUTE);
  assert.equal(sent.permissionMode, 'ask');
  assert.equal(sent.delivery, 'queue');
  assert.ok(sent.text.endsWith(START.text));
  assert.ok(sent.text.includes('multica_read') && sent.text.includes('link=' + result.binding.id));
  assert.ok(sent.text.includes('multica_update'));
  assert.ok(sent.text.includes(BRANCH.head));
  assert.doesNotMatch(JSON.stringify(sent), /Private|Untrusted ticket|SHIP-12|api\.example|private-extra/);
  assert.doesNotMatch(v.file, /Check the light|Untrusted ticket|Private|\/sample\/dock/);
  assert.equal(result.binding.taskId, 'actual-task-42');
  assert.equal(result.binding.key, ITEM.key);
  assert.equal(result.binding.issueId, ISSUE);
  assert.deepEqual(v.protected, ['actual-task-42']);
  assert.deepEqual(await v.call('start', start), fail('ALREADY_BOUND'));
  assert.deepEqual(await v.call('remove', { id: ids.connectionId }), fail('ALREADY_BOUND'));
  assert.equal(v.sends.length, 1);
});

test('no blind start after a changed branch or head, wrong target, or remote / grouped model', async () => {
  const v = setup();
  await v.enable();
  const { projects } = await v.ok('targets');
  const start = { ...START, projectId: projects[0].id };
  assert.deepEqual(await v.call('start', start), fail('BRANCH_UNKNOWN'));
  await v.ok('project', { projectId: start.projectId });
  for (const override of [{ agentDeviceId: 'share:other' }, { modelGroup: 'dynamic' }]) {
    v.route = override;
    assert.deepEqual(await v.call('start', start), fail('MODEL_UNVERIFIED'));
  }
  v.route = null;
  v.resolved = { ...PROJECT, id: '/wrong' };
  assert.deepEqual(await v.call('start', start), fail('TARGET_UNAVAILABLE'));
  v.resolved = null;
  for (const [change, error] of [[{ head: 'a'.repeat(40) }, 'BRANCH_CHANGED'], [{ branch: 'other' }, 'BRANCH_CHANGED']]) {
    v.replies.project = BRANCH;
    v.unchoose();
    v.onPick = () => { v.replies.project = { ...BRANCH, ...change }; };
    assert.deepEqual(await v.call('start', start), fail(error));
  }
  assert.equal(v.sends.length, 0);
});

test('uncommitted changes do not block a task on the same branch and commit; only those the page did not show are asked about', async () => {
  for (const initiallyClean of [false, true]) {
    const v = setup();
    await v.enable();
    v.replies.project = { ...BRANCH, clean: initiallyClean };
    const { projects } = await v.ok('targets');
    const projectId = projects[0].id;
    const preview = await v.ok('project', { projectId });
    assert.equal(preview.clean, initiallyClean);
    v.onPick = () => { v.replies.project = { ...BRANCH, clean: false }; };
    await v.ok('start', { ...START, projectId });
    assert.equal(v.dialogs.length, initiallyClean ? 1 : 0);
    if (initiallyClean) assert.match(v.dialogs[0].body, /未提交/);
    assert.equal(v.sends.length, 1);
    assert.equal(v.log.includes('worktree'), false);
    const [sent] = v.sends;
    assert.deepEqual(sent.target, { kind: 'project', id: PROJECT.id });
    assert.ok(sent.text.includes(BRANCH.branch) && sent.text.includes(BRANCH.head));
    assert.match(sent.text, /保留|preserve/i);
    assert.doesNotMatch(sent.text, /工作区干净|clean working tree/i);
  }
});

test('uncertain delivery persists across restart and blocks a second send even from a new view', async () => {
  const v = setup();
  await v.enable();
  const start = await v.prepare();
  v.onSend = () => { throw Object.assign(new Error('/private/lost'), { code: 'TIMEOUT' }); };
  const uncertain = await v.call('start', start);
  assert.deepEqual(uncertain, { ...fail('DELIVERY_UNCERTAIN'), bindingId: v.beforeSend.bindings.at(-1).id });
  v.restart();
  const state = await v.ok('state');
  assert.doesNotMatch(JSON.stringify(state), /\/sample|requestKey|Check the light|head/);
  assert.equal(state.bindings[0].pending, true);
  assert.equal(state.bindings[0].taskId, '');
  assert.equal(v.service.pendingProject(PROJECT.id + '/.cindy-worktrees/sub'), true);
  assert.equal(v.service.pendingProject(PROJECT.id + 's'), false);
  assert.deepEqual(await v.call('start', await v.prepare()), fail('DELIVERY_UNCERTAIN'));
  assert.equal(v.sends.length, 1);
  await v.ok('unbind', { id: state.bindings[0].id });
  assert.equal(v.service.pendingProject(PROJECT.id), false);
  assert.equal(v.dialogs.at(-1).danger, true);
});

test('preflight storage failure never sends. A failure recording an accepted task keeps its privacy barrier', async () => {
  const v = setup();
  await v.enable();
  const start = await v.prepare();
  v.errorWrite = true;
  assert.deepEqual(await v.call('start', start), fail('STORE_FAILED'));
  assert.equal(v.sends.length, 0);
  v.errorWrite = false;
  v.onSend = () => { v.errorWrite = true; };
  const uncertain = await v.call('start', start);
  assert.deepEqual(uncertain, { ...fail('PROJECT_UNVERIFIED'), bindingId: v.beforeSend.bindings.at(-1).id });
  const live = (await v.ok('state')).bindings[0];
  assert.equal(live.taskId, 'actual-task-42');
  assert.ok(live.receiptUnsaved && v.service.ownsProjectTask(live.taskId));
  assert.equal(v.service.protectedTask('actual-task-42'), true);
  assert.equal(v.service.pendingProject(PROJECT.id), true);
  v.restart();
  const disk = (await v.ok('state')).bindings[0];
  assert.ok(disk.pending && !disk.taskId && !disk.receiptUnsaved);
  assert.equal(v.service.pendingProject(PROJECT.id), true);
  v.errorWrite = false;
  v.host.targets.capabilities = async () => ({ delegation: { execution:true, receiptQuery:true, settled:true } });
  v.host.targets.get = async ({requestKey}) => {
    assert.equal(requestKey, v.sends[0].requestKey);
    return {requestKey, found:true, status:'accepted', delivery:'queue', taskId:live.taskId, target:v.sends[0].target};
  };
  assert.equal((await v.ok('verifyProject', {id:live.id})).binding.taskId, live.taskId);
  assert.equal(v.sends.length, 1);
});

test('a closed view cannot dispatch. A late successful receipt is still recorded after the view closes', async () => {
  const v = setup();
  await v.enable();
  const start = await v.prepare();
  v.onPick = () => { v.live = false; };
  assert.deepEqual(await v.call('start', start), fail('STALE'));
  assert.equal(v.sends.length, 0);
  v.live = true;
  v.onPick = null;
  v.onSend = () => { v.live = false; };
  assert.deepEqual(await v.call('start', start), fail('STALE'));
  v.live = true;
  v.restart();
  assert.equal((await v.ok('state')).bindings[0].taskId, 'actual-task-42');
  assert.equal(v.sends.length, 1);
});

test('opting out during a native prompt invalidates the attempt and preserves old data', async () => {
  const v = setup();
  await v.enable();
  await v.connect();
  const start = await v.prepare();
  v.onPick = () => v.ok('toggle', { enabled: false }, { viewId: 'view2' });
  assert.deepEqual(await v.call('start', start), fail('STALE'));
  assert.deepEqual(await v.ok('state'), OFF);
  assert.equal(v.sends.length, 0);
  assert.equal((await v.enable()).connections.length, 1);
});

test('a broken file is never treated as an empty one and never overwritten', async () => {
  const v = setup();
  v.file = '{';
  assert.deepEqual(await v.call('state'), fail('STORE_FAILED'));
  assert.equal(v.service.protectedTask('unknown'), true);
  assert.deepEqual(await v.call('toggle', { enabled: true }), fail('STORE_FAILED'));
  assert.equal(v.file, '{');
  assert.ok(!v.log.includes('write'));
});

test('closing the panel discards both CLI and project selections, even if the ID of the page is reused', async () => {
  const v = setup();
  await v.enable();
  const { pickId } = await v.ok('pick');
  const start = await v.prepare();
  v.service.forget('view1');
  assert.deepEqual(await v.call('probe', { ...CONFIG, pickId }), fail('STALE'));
  assert.deepEqual(await v.call('start', start), fail('TARGET_UNAVAILABLE'));
  assert.equal(v.sends.length, 0);
});

test('an acknowledged but missing write is caught before sending', async () => {
  const v = setup();
  await v.enable();
  const start = await v.prepare();
  const fs = v.host.fs;
  v.host.fs = async (a) => a.op === 'write' ? { ok: true } : fs(a);
  assert.deepEqual(await v.call('start', start), fail('STORE_FAILED'));
  assert.equal(v.sends.length, 0);
});

test('literal rejection is distinct from an unknown receipt and never triggers an automatic retry', async () => {
  const v = setup();
  await v.enable();
  v.onSend = () => { throw Object.assign(new Error(), { code: 'DELIVERY_REJECTED' }); };
  const prepared = await v.prepare();
  assert.deepEqual(await v.call('start', prepared), fail('DELIVERY_REJECTED'));
  assert.deepEqual(await v.ok('project', { projectId: prepared.projectId }), { branch: BRANCH.branch, clean: true, ok: true });
  assert.equal(v.sends.length, 1);
  assert.deepEqual((await v.ok('state')).bindings, []);
  assert.equal(v.service.pendingProject(PROJECT.id), false);
});

test('detail IDs are scoped to rows returned to the current visit, including exact issue keys', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  v.log = [];
  assert.deepEqual(await v.call('detail', ids), fail('STALE'));
  assert.deepEqual(v.log, []);
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  assert.deepEqual(await v.call('detail', ids, { viewId: 'other-view' }), fail('STALE'));
  v.replies.detail.issue = { ...ITEM, key: 'OTHER-12' };
  assert.deepEqual(await v.call('detail', ids), fail('SCOPE_MISMATCH'));
});

test('an inactive connection never supplies another workspace’s bindings or lets them be removed', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  await v.ok('detail', ids);
  const { tasks } = await v.ok('targets');
  const result = await v.ok('bind', { ...ids, alias: 'One', taskId: tasks[0].id });
  assert.equal(result.bindings.length, 1);
  await v.connect({ profile: 'sample-2', name: 'Another' });
  const next = await v.ok('state');
  assert.deepEqual(next.bindings, []);
  assert.equal(next.connections.find(c => c.id === ids.connectionId).hasBindings, true);
  assert.deepEqual(await v.call('unbind', { id: result.binding.id }), fail('STALE'));
  assert.equal((await v.ok('select', { id: ids.connectionId })).bindings[0].alias, 'One');
});

test('the origin and binary fingerprint remain visible in long native prompts', async () => {
  const v = setup();
  await v.enable();
  const api = 'https://' + ('a'.repeat(62) + '.').repeat(3) + 'b'.repeat(60);
  v.host.pick = async () => ({ ok: true, path: '/example/' + 'deep/'.repeat(75) + 'bin' });
  const { pickId } = await v.ok('pick');
  const { probeId } = await v.ok('probe', { ...CONFIG, api, profile: 'x'.repeat(126), pickId, lang: 'en' });
  await v.ok('test', { probeId, lang: 'en' });
  assert.ok(v.dialogs[0].body.includes(HASH));
  assert.ok(v.dialogs[1].body.includes(api));
});

test('long discovery prompts preserve the binary name, complete digest, default profile and API origin', async () => {
  const v = setup();
  await v.enable();
  const api = 'https://' + ('a'.repeat(62) + '.').repeat(4) + 'b'.repeat(20);
  v.replies.locate.sources = [{ ...SOURCE, directory: '/sample/' + 'deep/'.repeat(50) + 'bin' }];
  v.replies.detect.candidates = [{ ...DEFAULT, api }];
  const { candidates } = await v.ok('detect', { lang: 'en' });
  assert.ok(v.dialogs[0].body.includes('/bin/multica'));
  assert.ok(v.dialogs[0].body.includes(HASH));
  await v.ok('test', { probeId: candidates[0].probeId, lang: 'en' });
  assert.ok(v.dialogs[1].body.includes(api));
  assert.ok(v.dialogs[1].body.includes('CLI default'));
});

test('an expired or declined verification cannot dispatch identity or persist a previous account', async () => {
  const v = setup();
  await v.enable();
  const { candidates } = await v.ok('detect');
  const { probeId } = candidates[0];
  await v.ok('test', { probeId });
  v.log = [];
  const confirm = v.host.confirm;
  v.host.confirm = async () => ({ ok: true, confirmed: false });
  assert.deepEqual(await v.call('test', { probeId }), fail('CANCELLED'));
  assert.deepEqual(await v.call('save', { probeId, workspaceId: WORKSPACE }), fail('STALE'));
  v.host.confirm = confirm;
  v.onConfirm = () => { v.now += 16 * 60 * 1000; };
  assert.deepEqual(await v.call('test', { probeId }), fail('STALE'));
  assert.deepEqual(v.log, ['confirm']);
  assert.deepEqual((await v.ok('state')).connections, []);
});

test('a manually located executable can be probed for origins only in the selecting visit, after approval', async () => {
  const v = setup();
  await v.enable();
  const { pickId } = await v.ok('pick');
  v.log = [];
  assert.deepEqual(await v.call('detect', { pickId, sourceId:'other' }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.call('detect', { pickId }, {viewId:'other'}), fail('STALE'));
  const result = await v.ok('detect', { pickId });
  assert.deepEqual(v.log, ['confirm', 'detect']);
  assert.ok(result.candidates[0].probeId);
  assert.deepEqual(await v.call('detect', { pickId }), fail('STALE'));
});

test('a cancelled lookup cannot block local targets or prompt after late completion', async () => {
  const v = setup();
  await v.enable();
  let live = true, finish;
  v.host.node.request = async () => new Promise(resolve => { finish = resolve; });
  const old = v.call('detect', {}, {live: () => live});
  await new Promise(resolve => setImmediate(resolve));
  live = false;
  assert.ok((await v.ok('targets')).projects.length);
  finish({ok:true, result:{ok:true, sources:[SOURCE]}});
  assert.deepEqual(await old, fail('STALE'));
  assert.equal(v.dialogs.length, 0);
});

test('detail projects only readable metadata and keeps long discussions out of storage', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  const before = v.file;
  v.replies.detail = {
    workspaceSlug: 'harbor', issue: { ...ITEM, creator: 'Lin', attachments: 3 }, commentCount: 31,
    comments: Array.from({ length: 31 }, () => ({ author: 'Alex', body: 'Example', kind: 'agent', replyTo: 'Lin',
      created: '2026-01-01T09:00:00Z', attachments: 1, private: 'private-extra', download_url: 'private-extra',
    })),
  };
  const result = await v.ok('detail', ids);
  assert.equal(result.workspaceSlug, 'harbor');
  assert.equal(result.issue.creator, 'Lin');
  assert.equal(result.issue.attachments, 3);
  assert.equal(result.comments.length, 31);
  assert.equal(result.comments[0].kind, 'agent');
  assert.equal(result.comments[0].replyTo, 'Lin');
  assert.equal(result.comments[0].created, '2026-01-01T09:00:00.000Z');
  assert.doesNotMatch(JSON.stringify(result), /private-extra|download_url/);
  assert.equal(v.file, before);
});

test('workspace lists remain scoped, and split details never expose continuation identifiers', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  const workspace = { connectionId: ids.connectionId, scope: 'workspace', offset: 0 };
  const discussion = { ...ids, discussion: true };
  assert.deepEqual(await v.call('list', { ...workspace, scope: 'all' }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.call('detail', discussion), fail('STALE'));
  await v.ok('list', workspace);
  assert.equal(v.request.params.scope, 'workspace');
  assert.equal(v.request.params.workspaceId, WORKSPACE);
  v.replies.detail = { issue: ITEM, deferred: true };
  const body = await v.ok('detail', ids);
  const token = v.request.params.split;
  assert.match(token, /^[0-9a-f]{32}$/);
  assert.equal(JSON.stringify(body).includes(token), false);
  assert.equal(body.deferred, true);
  assert.deepEqual(await v.call('detail', discussion, { viewId: 'other' }), fail('STALE'));
  v.replies.detail = { issue: { id: ISSUE, key: ITEM.key }, comments: [{ author: 'Test', body: 'note' }] };
  const thread = await v.ok('detail', discussion);
  assert.equal(v.request.params.resume, token);
  assert.equal(thread.comments[0].body, 'note');
  assert.deepEqual(await v.call('detail', discussion), fail('STALE'));
  assert.ok(!v.file.includes(token));
});

test('a failed refresh does not discard the visible issue needed by local links', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  await v.ok('detail', ids);
  v.replies.search = { ok: false, error: 'TIMEOUT' };
  assert.deepEqual(await v.call('search', { connectionId: ids.connectionId, query: 'another' }), fail('TIMEOUT'));
  const bind = { ...ids, taskId: (await v.ok('targets')).tasks[0].id, alias: 'Anchor' };
  assert.equal((await v.ok('bind', bind)).binding.issueId, ISSUE);
  assert.equal(v.sends.length, 0);
});

const editTime = '2026-01-01T00:00:00Z';
async function editVisit() {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  v.replies.detail = { issue: { ...ITEM, updated:editTime, facts:{ created:ITEM.updated, unknown:'private-extra' } },
    available: ['activity','unknown'], editable: ['title','assignee','unsafe'] };
  const shown = await v.ok('detail', ids);
  assert.deepEqual(shown.editable, ['title', 'assignee']);
  assert.deepEqual(shown.available, ['activity']);
  assert.doesNotMatch(JSON.stringify(shown), /private-extra/);
  v.replies.edit = { issue: { ...ITEM, title:'New title' } };
  v.log = [];
  return { v, ids, change: { ...ids, field:'title', value:'New title', updated: editTime } };
}

test('field editing always confirms a bound issue, destination and value and consumes the approval', async () => {
  const { v, change } = await editVisit();
  assert.deepEqual(await v.call('edit', change, { viewId:'another' }), fail('STALE'));
  assert.deepEqual(await v.call('edit', { ...change, updated:'2026-03-04' }), fail('STALE'));
  assert.deepEqual(await v.call('edit', { ...change, field:'status', value:'done' }), fail('STALE'));
  assert.deepEqual(await v.call('edit', { ...change, flags:[] }), fail('INVALID_PARAMS'));
  assert.deepEqual(v.log, []);
  const saved = await v.ok('edit', change);
  assert.equal(saved.issue.title, change.value);
  assert.deepEqual(v.log, ['detail', 'confirm', 'edit']);
  for (const x of [ITEM.key, ITEM.title, 'New title', 'https://api.example']) assert.ok(v.dialogs.at(-1).body.includes(x));
  assert.equal(v.dialogs.at(-1).danger, true);
  assert.equal(v.request.params.actorId, ACTOR);
  assert.equal(v.request.params.workspaceId, WORKSPACE);
  assert.equal(v.request.params.issueId, ISSUE);
  assert.deepEqual(await v.call('edit', change), fail('STALE'));
  assert.doesNotMatch(v.file, /New title|Private issue/);
});

test('cancelled, expired and abandoned edits never reach the write operation', async () => {
  for (const scenario of ['cancel','expiry','leave']) {
    const { v, change } = await editVisit();
    if (scenario === 'cancel') v.host.confirm = async () => ({ok:true,confirmed:false});
    if (scenario === 'expiry') v.onConfirm = () => { v.now += 1_000_000; };
    if (scenario === 'leave') v.onConfirm = () => { v.live = false; };
    assert.deepEqual(await v.call('edit', change), fail(scenario === 'cancel' ? 'CANCELLED' : 'STALE'));
    assert.ok(!v.log.includes('edit'));
  }
});

test('only a verified choice index may resolve a member and an unknown receipt requires another read', async () => {
  const { v, ids, change } = await editVisit();
  const member = { id: WORKSPACE, name: 'Pat · 22222222' };
  v.replies.section = { issue:{ ...ITEM, updated:editTime }, choices:[member], current:'Lee' };
  const result = await v.ok('section',{...ids, section:'members'});
  assert.deepEqual(result.choices, [member.name]);
  assert.ok(!JSON.stringify(result).includes(member.id));
  const patch = { ...change, field:'assignee', value:'0', choice:member.name };
  assert.deepEqual(await v.call('edit', { ...patch, choice:'Wrong' }), fail('STALE'));
  assert.deepEqual(await v.call('edit', { ...patch, value:member.id }), fail('INVALID_PARAMS'));
  v.replies.edit = { ok:false, error:'TIMEOUT' };
  assert.deepEqual(await v.call('edit', patch), fail('EDIT_UNCERTAIN'));
  assert.equal(v.request.params.value, member.id);
  assert.deepEqual(await v.call('edit', patch), fail('STALE'));
  assert.equal(v.log.filter(x => x === 'edit').length, 1);
});

// All reads, approvals and writes in these tests use setup()'s in-memory host.
const batchFields = ['title', 'priority', 'status', 'assignee', 'project', 'start', 'due'];
const memberOption = { id: '04040404-4444-4444-8444-444444444444', name: 'Reviewer · 44444444' };
const projectOption = { id: '05050505-5555-4555-8555-555555555555', name: 'Launch · 55555555' };
async function batchVisit(editable = batchFields, issue = {}) {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  const current = {
    ...ITEM, updated: editTime, status: 'todo', assignee: 'Owner',
    facts: { start: '2026-01-10T08:00:00Z', due: '2026-01-20' }, ...issue,
  };
  v.replies.detail = { issue: current, editable, revision: 7 };
  await v.ok('detail', ids);
  v.replies.edit = { issue: { ...current, updated: '2026-01-02T00:00:00Z' } };
  v.dialogs = [];
  v.log = [];
  const batch = changes => ({ ...ids, updated: current.updated, changes });
  const options = async (section, entry, overrides = {}) => {
    v.replies.section = {
      issue: current, revision: 7, choices: [entry], current: section === 'members' ? 'Owner' : ITEM.project,
      ...overrides,
    };
    return v.call('section', { ...ids, section });
  };
  return { v, ids, current, batch, options };
}

test('one reviewed batch produces exactly one scoped worker request with the values shown to the owner', async () => {
  const { v, batch } = await batchVisit();
  const changes = [
    { field: 'title', value: 'Updated draft' },
    { field: 'status', value: 'in_review' },
    { field: 'priority', value: 'low' },
  ];
  const original = changes.map(row => ({ ...row }));
  Object.assign(v.replies.edit.issue, { title: 'Updated draft', status: 'in_review', priority: 'low' });
  const before = v.file;
  v.onConfirm = () => {
    changes[0].value = 'Unreviewed title';
    changes.pop();
  };
  const result = await v.ok('edit', { ...batch(changes), lang: 'en' }, { callId: 'sample-call' });
  assert.deepEqual(v.log, ['detail', 'confirm', 'edit']);
  assert.equal(v.dialogs.length, 1);
  const dialog = v.dialogs[0];
  assert.equal(dialog.danger, true);
  for (const term of [CONFIG.api.replace(/\/$/, ''), ITEM.key, ITEM.title, 'Updated draft', 'in_review', 'low']) {
    assert.ok(dialog.body.includes(term), term);
  }
  assert.equal(v.request.method, 'multica/edit');
  assert.equal(v.request.callId, 'sample-call');
  assert.deepEqual(v.request.params, {
    directory: SOURCE.directory, fingerprint: HASH, api: 'https://api.example', profile: CONFIG.profile,
    actorId: ACTOR, workspaceId: WORKSPACE, issueId: ISSUE, key: ITEM.key, updated: editTime,
    revision: 7, changes: original,
  });
  assert.equal(result.issue.title, 'Updated draft');
  assert.doesNotMatch(JSON.stringify(result) + dialog.body, /Unreviewed title|private-extra|Untrusted ticket text/);
  assert.equal(v.file, before);
  assert.deepEqual(v.sends, []);
  assert.deepEqual(await v.call('edit', batch(original)), fail('STALE'));
  assert.deepEqual(v.log, ['detail', 'confirm', 'edit']);
});

test('project and assignee index zero resolve independently in either loading order', async () => {
  for (const order of [['members', 'projects'], ['projects', 'members']]) {
    const { v, batch, options } = await batchVisit();
    const changes = [
      { field: 'assignee', value: '0', choice: memberOption.name },
      { field: 'project', value: '0', choice: projectOption.name },
    ];
    for (const section of order) {
      const entry = section === 'members' ? memberOption : projectOption;
      const selection = await options(section, entry);
      assert.deepEqual(selection.choices, [entry.name]);
      assert.ok(!JSON.stringify(selection).includes(entry.id));
      if (section === order[0]) assert.deepEqual(await v.call('edit', batch(changes)), fail('STALE'));
    }
    assert.deepEqual(await v.call('edit', batch([{ ...changes[0], choice: projectOption.name }, changes[1]])), fail('STALE'));
    assert.deepEqual(await v.call('edit', batch([changes[0], { ...changes[1], value: '1' }])), fail('STALE'));
    assert.deepEqual(await v.call('edit', batch([changes[0], { ...changes[1], value: projectOption.id }])), fail('INVALID_PARAMS'));
    assert.equal(v.dialogs.length, 0);
    Object.assign(v.replies.edit.issue, { project: projectOption.name, assignee: memberOption.name, mine: false });
    await v.ok('edit', batch(changes));
    assert.deepEqual(v.log, ['section', 'section', 'detail', 'confirm', 'edit']);
    assert.deepEqual(v.request.params.changes, [
      { ...changes[0], value: memberOption.id }, { ...changes[1], value: projectOption.id },
    ]);
    for (const entry of [memberOption, projectOption]) {
      assert.ok(v.dialogs[0].body.includes(entry.name));
      assert.ok(!v.dialogs[0].body.includes(entry.id));
      assert.ok(!v.file.includes(entry.id));
    }
  }
});

test('date edits validate the final pair, including the unchanged boundary when only one field is editable', async () => {
  for (const [field, value] of [['due', '2026-01-09'], ['start', '2026-01-21'], ['due', '2026-02-30']]) {
    const { v, batch } = await batchVisit([field]);
    assert.deepEqual(await v.call('edit', batch([{ field, value }])), fail('INVALID_PARAMS'));
    assert.deepEqual(v.log, []);
  }
  for (const order of [['start', 'due'], ['due', 'start']]) {
    const { v, batch } = await batchVisit();
    const invalid = order.map(field => ({ field, value: field === 'start' ? '2026-03-02' : '2026-03-01' }));
    assert.deepEqual(await v.call('edit', batch(invalid)), fail('INVALID_PARAMS'));
    const valid = order.map(field => ({ field, value: '2026-03-03' }));
    v.replies.edit.issue.facts = { start: valid[0].value, due: valid[1].value };
    await v.ok('edit', batch(valid));
    assert.deepEqual(v.log, ['detail', 'edit'], 'dates of one of the owner’s own issues');
    assert.deepEqual(v.request.params.changes, valid);
  }
});

test('no malformed, duplicate, unchanged, extra or mixed changes reach confirmation', async () => {
  const { v, batch } = await batchVisit();
  const title = { field: 'title', value: 'Revised' };
  for (const changes of [
    [], null, {}, [null], [[]], [title, { ...title, value: 'Different' }], Array(8).fill(title),
    [title, { field: 'unknown', value: 'done' }], [title, { field: '__proto__', value: 'x' }],
    [{ ...title, choice: 'unexpected' }], [title, { field: 'priority', value: 'high' }],
    [{ ...title, value: ' ' }], [{ ...title, value: 'First\nSecond' }], [{ ...title, flags: [] }],
    [title, { field: 'assignee', value: '01' }], [title, { field: 'status', value: 'invalid' }],
  ]) assert.deepEqual(await v.call('edit', batch(changes)), fail('INVALID_PARAMS'));
  for (const legacy of [{ field: 'title' }, { value: 'Old' }, { choice: 'Old' }, title, { revision: 7 }]) {
    assert.deepEqual(await v.call('edit', { ...batch([title]), ...legacy }), fail('INVALID_PARAMS'));
  }
  assert.deepEqual(v.log, []);
});

test('the entire batch requires the current view, identity, editable fields, choice revision and issue version', async () => {
  const { v, batch, current, options } = await batchVisit(['title', 'project']);
  const changes = [{ field: 'title', value: 'Revised' }];
  const edit = batch(changes);
  for (const fields of [{ issueId: ACTOR }, { connectionId: 'other' }, { updated: undefined }, { updated: '2026-01-02T00:00:00Z' }]) {
    assert.deepEqual(await v.call('edit', { ...edit, ...fields }), fail('STALE'));
  }
  assert.deepEqual(await v.call('edit', edit, { viewId: 'another' }), fail('STALE'));
  assert.deepEqual(await v.call('edit', batch([...changes, { field: 'status', value: 'done' }])), fail('STALE'));
  assert.deepEqual(await options('members', memberOption), fail('CLI_UNSUPPORTED'));
  assert.deepEqual(await options('projects', projectOption, { revision: 8 }), fail('STALE'));
  assert.deepEqual(await options('projects', projectOption, { issue: { ...current, updated: '2026-01-02T00:00:00Z' } }), fail('STALE'));
  assert.deepEqual(await v.call('edit', batch([...changes, { field: 'project', value: '0', choice: projectOption.name }])), fail('STALE'));
  assert.deepEqual(v.log, ['section', 'section']);
  v.host.confirm = async () => ({ ok: false, errorCode: 'PERMISSION_DENIED' });
  assert.deepEqual(await v.call('edit', edit), fail('PERMISSION_DENIED'));
  assert.deepEqual(await v.call('edit', edit), fail('STALE'));
  assert.ok(!v.log.includes('edit'));
});

test('long approval drops only the old values and never truncates a proposed change', async () => {
  const { v, batch, options } = await batchVisit(batchFields, { title: 'O'.repeat(300) });
  const member = { ...memberOption, name: 'M'.repeat(80) };
  const project = { ...projectOption, name: 'P'.repeat(80) };
  await options('members', member);
  await options('projects', project);
  const next = { field: 'title', value: 'T'.repeat(100) };
  const large = batch([next, { field: 'assignee', value: '0', choice: member.name },
    { field: 'project', value: '0', choice: project.name }]);
  assert.deepEqual(await v.call('edit', large), fail('EDIT_TOO_LONG'));
  assert.deepEqual(v.log, ['section', 'section']);
  v.replies.edit.issue.title = next.value;
  v.replies.edit.issue.priority = 'urgent';
  await v.ok('edit', batch([next, { field: 'priority', value: 'urgent' }]));
  assert.deepEqual(v.log, ['section', 'section', 'detail', 'confirm', 'edit']);
  const { body } = v.dialogs[0];
  assert.ok(body.includes(next.value) && body.includes('urgent') && body.includes(ITEM.key));
  assert.ok(!body.includes('O'.repeat(20)));
});

test('cancellation before consent never submits, cancellation after consent consumes the selection', async () => {
  const { v, batch } = await batchVisit();
  const edit = batch([{ field: 'title', value: 'New' }, { field: 'priority', value: 'medium' }]);
  const original = v.host.confirm;
  v.host.confirm = async () => ({ ok: true, confirmed: false });
  assert.deepEqual(await v.call('edit', edit), fail('CANCELLED'));
  assert.deepEqual(v.log, ['detail']);
  v.log = [];
  v.host.confirm = original;
  v.replies.edit = fail('CANCELLED');
  assert.deepEqual(await v.call('edit', edit), fail('EDIT_UNCERTAIN'));
  assert.deepEqual(await v.call('edit', edit), fail('STALE'));
  assert.deepEqual(v.log, ['detail', 'confirm', 'edit']);
  assert.deepEqual(v.sends, []);
});

test('one mismatched field, issue or malformed receipt leaves a batch uncertain without replay', async () => {
  for (const override of [{ id: WORKSPACE }, { key: 'SHIP-88' }, { title: ITEM.title },
    { priority: ITEM.priority }, { status: 'todo' }, { mine: 'invalid' }]) {
    const { v, batch } = await batchVisit();
    const expected = { title: 'Updated', priority: 'low', status: 'done' };
    const edit = batch(Object.entries(expected).map(([field, value]) => ({ field, value })));
    Object.assign(v.replies.edit.issue, expected, override);
    const before = v.file;
    assert.deepEqual(await v.call('edit', edit), fail('EDIT_UNCERTAIN'));
    assert.deepEqual(await v.call('edit', edit), fail('STALE'));
    assert.deepEqual(v.log, ['detail', 'confirm', 'edit']);
    assert.equal(v.file, before);
    assert.deepEqual(v.sends, []);
  }
});

async function checkoutFixture() {
  const v = setup();
  const worktreeBranch = 'feature/REF-278';
  v.host.tasks.capabilities = async () => ({ createPermissionMode: true, exactRoute: true, operations: ['get'] });
  v.observations = [];
  v.projectTasks = [{ id: 'actual-task-42', archived: false }];
  v.host.observe = {
    projectTasks: async args => {
      v.log.push('projectTasks');
      v.observations.push(args);
      await v.onObserve?.();
      return { tasks: v.projectTasks };
    },
  };
  const send = v.host.targets.send;
  v.host.targets.send = async args => ({ ...await send(args), ...v.ack });
  v.replies.project = { ...BRANCH, clean: false, checkoutAvailable: true };
  v.replies.worktree = { head: BRANCH.head, clean: true };
  const run = v.host.node.request;
  v.host.node.request = async request => {
    if (request.method === 'multica/project' && request.params.linkedFrom) {
      v.log.push('linkedProject');
      v.linkedProject = request.params;
      return { ok: true, result: { ok: true, ...v.replies.worktree, ...v.finalCheckout } };
    }
    if (request.method === 'multica/worktree') {
      v.checkout = request.params;
      v.atCheckout = JSON.parse(v.file);
      await v.onCheckout?.();
    }
    return run(request);
  };
  await v.enable();
  const ids = await v.connect();
  await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
  await v.ok('detail', ids);
  const projectId = (await v.ok('targets')).projects[0].id;
  const { worktreeRoot, worktreeSuffix, ...preview } = await v.ok('project', { projectId });
  assert.deepEqual(preview, { ok: true, branch: BRANCH.branch, clean: false, worktree: true, commit: BRANCH.head.slice(0, 10) });
  assert.equal(worktreeRoot, PROJECT.id + '/.worktrees');
  assert.match(worktreeSuffix, /^[0-9a-f]{6}$/);
  assert.match(worktreeSuffix, /[a-f]/);
  v.suffix = worktreeSuffix;
  v.replies.worktree.branch = worktreeBranch + '-' + worktreeSuffix;
  v.worktreeDir = '.worktrees/feature-REF-278-' + worktreeSuffix;
  v.start = { ...ids, projectId, ...START, worktreeBranch };
  v.log = [];
  v.dialogs = [];
  return v;
}

test('a separate worktree stays under the chosen project and queues one verified project task', async () => {
  const v = await checkoutFixture();
  const worktreeBranch = v.start.worktreeBranch + '-' + v.suffix;
  const result = await v.ok('start', v.start);
  assert.equal(v.dialogs.length, 0);
  assert.deepEqual(v.checkout, {
    directory: PROJECT.id, checkoutKey: v.suffix, base: BRANCH.branch, head: BRANCH.head, worktreeBranch,
  });
  assert.deepEqual(v.linkedProject, { directory: PROJECT.id + '/' + v.worktreeDir, linkedFrom: PROJECT.id });
  const pending = v.atCheckout.bindings[0];
  assert.ok(pending.pending && pending.preparing);
  assert.equal(pending.checkoutKey, v.checkout.checkoutKey);
  assert.equal(pending.worktreeBranch, worktreeBranch);
  assert.equal(pending.worktreeDir, undefined);
  assert.equal(v.beforeSend.bindings[0].preparing, false);
  assert.equal(v.beforeSend.bindings[0].pending, true);
  assert.equal(v.pendingDuringSend, true);
  assert.deepEqual(v.log.filter(x => ['pickModel', 'confirm', 'worktree', 'linkedProject', 'send', 'projectTasks'].includes(x)),
    ['pickModel', 'worktree', 'linkedProject', 'send', 'projectTasks']);
  assert.deepEqual(v.observations, [{ project: PROJECT.id }]);
  assert.equal(v.sends.length, 1);
  const { text, ...delivery } = v.sends[0];
  assert.deepEqual(delivery, {
    target: { kind: 'project', id: PROJECT.id }, requestKey: pending.requestKey,
    title: START.alias, route: ROUTE, permissionMode: 'ask', delivery: 'queue',
  });
  for (const part of [v.worktreeDir, worktreeBranch, BRANCH.head, START.text]) assert.ok(text.includes(part));
  assert.doesNotMatch(text, /Private|Untrusted ticket|SHIP-12|api\.example|private-extra|\/sample\//);
  assert.doesNotMatch(JSON.stringify(result), /\/sample\/|createKey|requestKey|checkoutKey|workingDir|projectPath/);
  assert.doesNotMatch(v.file, /Check the light|Untrusted ticket|private-extra/);
  assert.equal(result.binding.kind, 'task');
  assert.equal(result.binding.taskId, 'actual-task-42');
  assert.equal(result.binding.worktreeBranch, worktreeBranch);
  assert.equal(result.binding.worktreeDir, v.worktreeDir);
  assert.equal(result.binding.issueId, ISSUE);
  assert.ok(!result.binding.pending && !result.binding.preparing);
  assert.equal(v.service.pendingProject(PROJECT.id), false);
  v.restart();
  assert.deepEqual((await v.ok('state')).bindings[0], result.binding);
  await v.ok('unbind', { id: result.binding.id });
  assert.ok(v.service.protectedTask(result.binding.taskId));
  assert.equal(v.sends.length, 1);
});

test('preview only offers a project worktree with an exact route, permission choice and project send', async () => {
  for (const missing of ['createPermissionMode', 'exactRoute', 'send', 'checkout']) {
    const v = setup();
    v.replies.project = { ...BRANCH, checkoutAvailable: missing !== 'checkout' };
    v.host.tasks.capabilities = async () => ({
      createPermissionMode: missing !== 'createPermissionMode', exactRoute: missing !== 'exactRoute',
    });
    if (missing === 'send') delete v.host.targets.send;
    await v.enable();
    const { projects } = await v.ok('targets');
    const preview = await v.ok('project', { projectId: projects[0].id });
    assert.ok(!preview.worktree && !preview.worktreeRoot && !preview.worktreeSuffix);
    assert.equal(v.sends.length, 0);
    assert.ok(!v.log.includes('worktree'));
  }
});

test('invalid names, collisions, supplied paths and missing capabilities fail before checkout', async () => {
  const v = await checkoutFixture();
  for (const name of ['', ' ', '.branch', 'abc/..', 'bad/sub.lock', 'abc/../root', 'x;bad', 'x//y', '--force', 'HEAD', null]) {
    assert.deepEqual(await v.call('start', { ...v.start, worktreeBranch: name }), fail('BRANCH_INVALID'));
  }
  for (const extra of [{ destination: '/sample/t' }, { worktreeDir: v.worktreeDir }, { checkoutKey: v.suffix }, { worktreeSuffix: v.suffix }]) {
    assert.deepEqual(await v.call('start', { ...v.start, ...extra }), fail('INVALID_PARAMS'));
  }
  v.replies.project = fail('BRANCH_EXISTS');
  assert.deepEqual(await v.call('start', v.start), fail('BRANCH_EXISTS'));
  assert.equal(v.request.params.worktreeBranch, v.start.worktreeBranch + '-' + v.suffix);
  v.replies.project = BRANCH;
  v.host.tasks.capabilities = async () => ({ createPermissionMode: true, exactRoute: false });
  assert.deepEqual(await v.call('start', v.start), fail('WORKTREE_UNAVAILABLE'));
  assert.equal(v.log.includes('pickModel'), false);
  assert.equal(v.checkout, undefined);
  assert.equal(v.sends.length, 0);
});

test('worktree starts stop on cancellation or changes to ownership, base or available name while the model is picked', async () => {
  const v = await checkoutFixture();
  for (const [change, error] of [[{ head: '0'.repeat(40) }, 'BRANCH_CHANGED'], [{ branch: 'next' }, 'BRANCH_CHANGED'], [fail('BRANCH_EXISTS'), 'BRANCH_EXISTS']]) {
    v.replies.project = BRANCH;
    v.unchoose();
    v.onPick = () => { v.replies.project = { ...BRANCH, ...change }; };
    assert.deepEqual(await v.call('start', v.start), fail(error));
  }
  v.replies.project = BRANCH;
  v.unchoose();
  v.onPick = () => { v.replies.detail = { issue: { ...ITEM, mine: false } }; };
  assert.deepEqual(await v.call('start', v.start), fail('NOT_MINE'));
  assert.deepEqual(await v.call('start', v.start), fail('STALE'));
  v.replies.detail = { issue: ITEM };
  await v.ok('list', { connectionId: v.start.connectionId, offset: 0 });
  await v.ok('detail', { connectionId: v.start.connectionId, issueId: v.start.issueId });
  v.unchoose();
  v.host.pickModel = async () => ({ ok: false, errorCode: 'CANCELLED' });
  assert.deepEqual(await v.call('start', v.start), fail('CANCELLED'));
  assert.equal(v.checkout, undefined);
  assert.equal(v.sends.length, 0);
  assert.equal((await v.ok('state')).bindings.length, 0);
});

test('failed checkout or a changed issue, target or worktree keeps a preparation record without sending', async () => {
  for (const change of [
    v => { v.onCheckout = () => { v.replies.detail = { issue: { ...ITEM, mine: false } }; }; },
    v => { v.onCheckout = () => { v.resolved = { ...PROJECT, id: '/sample/other' }; }; },
    v => { v.finalCheckout = { clean: false }; }, v => { v.finalCheckout = { branch: 'wrong' }; },
    v => { v.finalCheckout = { head: '0'.repeat(40) }; },
    v => { v.replies.worktree.branch = 'wrong'; }, v => { v.replies.worktree.clean = false; },
    v => { v.replies.worktree = fail('WORKTREE_SETUP'); }, v => { v.replies.worktree.head = 'a'.repeat(40); },
    v => { v.onCheckout = () => { throw Error('unknown'); }; },
  ]) {
    const v = await checkoutFixture();
    change(v);
    const r = await v.call('start', v.start);
    assert.equal(r.error, 'WORKTREE_SETUP');
    v.restart();
    const record = (await v.ok('state')).bindings[0];
    assert.ok(record.pending && record.preparing && record.id === r.bindingId);
    assert.equal(record.taskId, '');
    assert.equal(record.worktreeDir, v.worktreeDir);
    assert.deepEqual(await v.call('verifyProject', { id: record.id }), fail('STALE'));
    assert.equal(v.observations.length, 0);
    assert.equal(v.sends.length, 0);
    assert.equal(v.service.pendingProject(PROJECT.id), true);
    assert.doesNotMatch(JSON.stringify(record), /\/sample\/|requestKey|createKey|projectPath/);
    await v.ok('unbind', { id: record.id });
    assert.equal(v.service.pendingProject(PROJECT.id), false);
  }
});

test('an accepted receipt needs a matching, unarchived project task and can be verified without a second delivery', async () => {
  for (const missing of ['other', 'archived', 'absent', 'unavailable']) {
    const v = await checkoutFixture();
    v.projectTasks = missing === 'other' ? [{ id: 'unrelated' }] :
      missing === 'archived' ? [{ id: 'actual-task-42', archived: true }] : [];
    if (missing === 'unavailable') v.onObserve = () => { throw Error('offline'); };
    const result = await v.call('start', v.start);
    assert.equal(result.error, 'PROJECT_UNVERIFIED');
    assert.equal(v.sends.length, 1);
    v.restart();
    const record = (await v.ok('state')).bindings[0];
    assert.equal(record.id, result.bindingId);
    assert.equal(record.kind, 'task');
    assert.equal(record.taskId, 'actual-task-42');
    assert.equal(record.worktreeDir, v.worktreeDir);
    assert.equal(record.pending, true);
    assert.equal(record.preparing, false);
    assert.ok(v.service.pendingProject(PROJECT.id));
    assert.ok(v.service.protectedTask(record.taskId));
    assert.doesNotMatch(JSON.stringify(record), /\/sample\/|requestKey|projectPath/);
    const before = v.log.length;
    assert.deepEqual(await v.call('verifyProject', { id: record.id }), fail('PROJECT_UNVERIFIED'));
    assert.deepEqual((await v.ok('state')).bindings[0], record);
    v.onObserve = null;
    v.projectTasks = [{ id: record.taskId, archived: false }];
    await v.ok('verifyProject', { id: record.id });
    const verified = (await v.ok('state')).bindings[0];
    assert.equal(verified.kind, 'task');
    assert.equal(verified.taskId, record.taskId);
    assert.equal(verified.worktreeDir, record.worktreeDir);
    assert.ok(!verified.pending && !verified.preparing);
    assert.ok(!v.service.pendingProject(PROJECT.id));
    assert.deepEqual(await v.call('verifyProject', { id: record.id }), fail('STALE'));
    assert.equal(v.sends.length, 1);
    assert.ok(!v.log.slice(before).some(x => ['worktree', 'pickModel', 'confirm', 'send'].includes(x)));
    assert.deepEqual(v.observations, Array(3).fill({ project: PROJECT.id }));
  }
});

test('unknown project delivery remains pending without falling back to another workspace or replaying checkout', async () => {
  for (const ack of [{ accepted: false }, { delivery: 'unknown' }, { taskId: '' }, null]) {
    const v = await checkoutFixture();
    if (ack) v.ack = ack;
    else v.onSend = () => { throw Error('timeout'); };
    assert.equal((await v.call('start', v.start)).error, 'DELIVERY_UNCERTAIN');
    v.restart();
    const record = (await v.ok('state')).bindings[0];
    assert.ok(record.pending && !record.preparing);
    assert.deepEqual(await v.call('verifyProject', { id: record.id }), fail('DELIVERY_UNCERTAIN'));
    assert.ok(v.service.pendingProject(PROJECT.id));
    const projectId = (await v.ok('targets')).projects[0].id;
    await v.ok('project', { projectId });
    assert.deepEqual(await v.call('start', { ...START, projectId, worktreeBranch: 'new-option' }), fail('DELIVERY_UNCERTAIN'));
    assert.equal(v.sends.length, 1);
    assert.equal(v.log.filter(x => x === 'worktree').length, 1);
  }
});

test('a definite rejection after checkout keeps the preparation barrier and cannot trigger a fallback send', async () => {
  const v = await checkoutFixture();
  v.onSend = () => { throw Object.assign(Error('declined'), { code: 'DELIVERY_REJECTED' }); };
  const failed = await v.call('start', v.start);
  assert.equal(failed.error, 'WORKTREE_SETUP');
  v.restart();
  const { bindings: [record] } = await v.ok('state');
  assert.equal(record.id, failed.bindingId);
  assert.ok(record.pending && record.preparing && !record.taskId);
  assert.equal(record.worktreeDir, v.worktreeDir);
  assert.ok(v.service.pendingProject(PROJECT.id));
  assert.equal(v.sends.length, 1);
  assert.equal(v.observations.length, 0);
});

test('project selection excludes hidden or nested roots and rechecks visibility before dispatch', async () => {
  const v = setup();
  const hidden = { ...PROJECT, id: '/sample/hidden', detail: '/sample/hidden' };
  const nested = { ...PROJECT, id: '/sample/dock/.worktrees/wt-a', detail: '/sample/dock/.worktrees/wt-a' };
  const item = t => ({ id: t.id, directory: t.id, label: 'Dock' });
  let catalog = [item(PROJECT), item(nested), { id: 'chat', label: 'Chat' }];
  v.host.tasks.capabilities = async () => ({ createPermissionMode: true, imProjects: true });
  v.host.tasks.imProjects = async () => ({ projects: catalog });
  v.host.targets.list = async ({ targetKind }) => ({ targets: targetKind === 'project' ? [hidden, nested, PROJECT] : [TASK] });
  await v.enable();
  const options = await v.ok('targets');
  assert.equal(options.projects.length, 1);
  assert.equal(options.projects[0].label, 'Dock');
  const projectId = options.projects[0].id;
  await v.ok('project', { projectId });
  v.onPick = () => { catalog = [item(hidden)]; };
  assert.deepEqual(await v.call('start', { projectId, ...START }), fail('TARGET_UNAVAILABLE'));
  assert.equal(v.sends.length, 0);
  assert.equal((await v.ok('state')).bindings.length, 0);
  v.host.tasks.imProjects = async () => { throw Error('not available'); };
  const retry = await v.ok('targets');
  assert.equal(retry.projects.length, 0);
  assert.equal(retry.tasks.length, 1);
});

test('recovery looks up the exact accepted project receipt and never recreates a task or branch', async () => {
  const v = await checkoutFixture();
  v.onSend = () => { throw Error('dropped receipt'); };
  const start = await v.call('start', v.start);
  assert.equal(start.error, 'DELIVERY_UNCERTAIN');
  const key = v.sends[0].requestKey;
  const confirmed = { found: true, status: 'accepted', requestKey: key, delivery: 'queue',
    target: { kind: 'project', id: PROJECT.id }, taskId: 'actual-task-42' };
  let receipt = confirmed;
  v.host.targets.capabilities = async () => ({ delegation: { execution: true, receiptQuery: true, settled: true } });
  v.host.targets.get = async args => {
    assert.deepEqual(args, { requestKey: key });
    return receipt;
  };
  v.restart();
  const verify = () => v.call('verifyProject', { id: start.bindingId });
  for (const change of [{ status: 'pending' }, { found: false }, { status: 'cancelled' }, { requestKey: 'other' },
    { target: { kind: 'task', id: PROJECT.id } }, { delivery: 'steer' }, { target: { kind: 'project', id: '/sample/other' } }]) {
    receipt = { ...confirmed, ...change };
    assert.deepEqual(await verify(), fail('DELIVERY_UNCERTAIN'));
    assert.equal((await v.ok('state')).bindings[0].taskId, '');
  }
  receipt = confirmed;
  v.projectTasks = [];
  assert.deepEqual(await verify(), fail('PROJECT_UNVERIFIED'));
  assert.equal((await v.ok('state')).bindings[0].taskId, confirmed.taskId);
  assert.ok(v.service.protectedTask(confirmed.taskId));
  v.projectTasks = [{ id: confirmed.taskId, archived: false }];
  const result = await verify();
  assert.ok(result.ok && !result.binding.pending);
  assert.equal(result.binding.taskId, confirmed.taskId);
  assert.equal(v.sends.length, 1);
  assert.equal(v.log.filter(k => k === 'worktree').length, 1);
});

test('a checkout path conflict before any write clears only the new reservation and requires another preview', async () => {
  for (const stage of ['project', 'worktree']) {
    const v = await checkoutFixture();
    const original = v.replies[stage];
    v.replies[stage] = fail('WORKTREE_CONFLICT');
    assert.deepEqual(await v.call('start', v.start), fail('WORKTREE_CONFLICT'));
    assert.equal(v.sends.length, 0);
    assert.equal(v.dialogs.length, 0);
    assert.deepEqual((await v.ok('state')).bindings, []);
    assert.equal(v.service.pendingProject(PROJECT.id), false);
    v.replies[stage] = original;
    const preview = await v.ok('project', { projectId: v.start.projectId });
    assert.equal(preview.worktreeRoot, PROJECT.id + '/.worktrees');
    assert.notEqual(preview.worktreeSuffix, v.suffix);
    v.replies.worktree.branch = v.start.worktreeBranch + '-' + preview.worktreeSuffix;
    const response = await v.ok('start', v.start);
    assert.equal(response.binding.worktreeDir, '.worktrees/feature-REF-278-' + preview.worktreeSuffix);
    assert.equal(v.sends.length, 1);
  }
});

test('a single hexadecimal suffix reaches both preflights, the Git branch and the flattened worktree name', async () => {
  const v = await checkoutFixture();
  const request = v.host.node.request;
  const names = [];
  v.host.node.request = async args => {
    if (args.params.worktreeBranch) names.push([args.params.worktreeBranch, args.params.checkoutKey]);
    return request(args);
  };
  const input = 'feature/日历/REF-278';
  const full = input + '-' + v.suffix;
  v.replies.worktree.branch = full;
  const result = await v.ok('start', { ...v.start, worktreeBranch: input });
  assert.deepEqual(names, Array(3).fill([full, v.suffix]));
  assert.equal(result.binding.worktreeDir, '.worktrees/feature-日历-REF-278-' + v.suffix);
  assert.equal(result.binding.worktreeBranch, full);
  assert.ok(v.sends[0].text.includes(result.binding.worktreeDir));
  assert.ok(v.sends[0].text.includes(full));
  assert.ok(!v.file.includes(PROJECT.id));
});

test('an existing base name is not itself the branch reserved for a new worktree', async () => {
  for (const base of ['main', BRANCH.branch]) {
    const v = await checkoutFixture();
    const root = { ...BRANCH, branch: base, checkoutAvailable: true };
    v.replies.project = root;
    const preview = await v.ok('project', { projectId: v.start.projectId });
    const full = base + '-' + preview.worktreeSuffix;
    v.replies.worktree.branch = full;
    const result = await v.ok('start', { ...v.start, branch: base, worktreeBranch: base });
    assert.equal(v.checkout.base, base);
    assert.equal(v.checkout.worktreeBranch, full);
    assert.equal(result.binding.worktreeBranch, full);
    assert.equal(result.binding.worktreeDir, '.worktrees/' + full.replaceAll('/', '-'));
    assert.equal(v.sends.length, 1);
  }
});

const existingTopic = { branch: 'feature/week-view', head: '3'.repeat(40) };
const externalDir = '/sample/independent calendar/week-view';

async function branchPicker(checkedOut, clean = false) {
  const v = await checkoutFixture();
  const { projectId, connectionId, issueId } = v.start;
  v.replies.project.branches = [
    { ...existingTopic, checkedOut },
    { branch: 'other-topic', head: '4'.repeat(40), checkedOut: false },
  ];
  const preview = await v.ok('project', { projectId });
  assert.equal(preview.branches.length, 2);
  const topic = preview.branches.find(item => item.branch === existingTopic.branch);
  assert.ok(topic?.id && typeof topic.id === 'string' && topic.id !== topic.branch);
  assert.deepEqual(topic, { id: topic.id, branch: existingTopic.branch, checkedOut });
  assert.equal(new Set(preview.branches.map(item => item.id)).size, 2);
  assert.ok(!JSON.stringify(preview.branches).includes(existingTopic.head));
  v.branchRequest = { projectId, branchId: topic.id };
  v.branchStart = { ...START, connectionId, issueId, ...v.branchRequest, branch: topic.branch };
  v.existing = { ...existingTopic, clean, worktreeDir: checkedOut ? externalDir : '' };
  v.branchReads = [];
  v.replies.worktree = { ...existingTopic, clean: true };
  const run = v.host.node.request;
  v.host.node.request = async request => {
    if (request.method === 'multica/project' && request.params.existingBranch !== undefined) {
      v.branchReads.push(request.params);
      return { ok: true, result: { ok: true, ...v.existing } };
    }
    const response = await run(request);
    if (request.method === 'multica/worktree' && response.result.ok) {
      v.existing = { ...existingTopic, clean: true, worktreeDir: v.selection.worktreeDir };
    }
    return response;
  };
  v.selectTopic = async () => {
    const selected = await v.ok('project', v.branchRequest);
    v.selection = selected;
    assert.equal(selected.branch, topic.branch);
    assert.equal(selected.commit, existingTopic.head.slice(0, 10));
    assert.equal(selected.clean, clean);
    assert.equal(selected.checkedOut, checkedOut);
    if (checkedOut) assert.equal(selected.worktreeDir, externalDir);
    else assert.match(selected.worktreeDir, /^\/sample\/dock\/\.worktrees\/feature-week-view-[a-f0-9]{6}$/);
    assert.ok(!JSON.stringify(selected).includes(existingTopic.head));
    return selected;
  };
  return v;
}

test('an already checked out branch stays in its original folder, including a dirty external worktree', async () => {
  for (const clean of [false, true]) {
    const v = await branchPicker(true, clean);
    await v.selectTopic();
    const result = await v.ok('start', v.branchStart);
    assert.equal(v.dialogs.length, 0, 'the page showed whether it has uncommitted changes');
    assert.equal(v.checkout, undefined);
    assert.equal(v.log.includes('worktree'), false);
    assert.ok(v.branchReads.length >= 3);
    for (const request of v.branchReads) {
      assert.equal(request.directory, PROJECT.id);
      assert.equal(request.existingBranch, existingTopic.branch);
      assert.ok(!Object.hasOwn(request, 'worktreeBranch'));
    }
    assert.equal(v.sends.length, 1);
    const [sent] = v.sends;
    assert.deepEqual(sent.target, { kind: 'project', id: PROJECT.id });
    assert.deepEqual(v.observations, [{ project: PROJECT.id }]);
    assert.match(sent.text, /git worktree list/i);
    assert.match(sent.text, /保留|preserve/i);
    for (const value of [existingTopic.branch, existingTopic.head, START.text]) assert.ok(sent.text.includes(value));
    assert.doesNotMatch(sent.text, /\/sample\/|independent calendar|Untrusted ticket|private-extra|SHIP-12/);
    assert.doesNotMatch(v.file, /independent calendar|\/sample\/dock|Check the light/);
    assert.equal(result.binding.kind, 'task');
    assert.equal(result.binding.worktreeMode, 'reuse');
    assert.equal(result.binding.worktreeBranch, existingTopic.branch);
    assert.ok(!result.binding.pending && !result.binding.worktreeDir);
    v.restart();
    assert.deepEqual((await v.ok('state')).bindings[0], result.binding);
  }
});

test('an unoccupied branch is checked out once at its own pinned commit without renaming the branch', async () => {
  const v = await branchPicker(false, true);
  const selected = await v.selectTopic();
  const key = selected.worktreeDir.slice(-6);
  const result = await v.ok('start', v.branchStart);
  assert.deepEqual(v.checkout, {
    directory: PROJECT.id, base: existingTopic.branch, head: existingTopic.head,
    worktreeBranch: existingTopic.branch, checkoutKey: key, existing: true,
  });
  assert.equal(v.log.filter(op => op === 'worktree').length, 1);
  assert.equal(v.sends.length, 1);
  assert.deepEqual(v.sends[0].target, { kind: 'project', id: PROJECT.id });
  assert.deepEqual(v.observations, [{ project: PROJECT.id }]);
  const relative = selected.worktreeDir.slice(PROJECT.id.length + 1);
  assert.equal(result.binding.worktreeDir, relative);
  assert.equal(result.binding.kind, 'task');
  assert.equal(result.binding.worktreeMode, 'attach');
  assert.equal(result.binding.worktreeBranch, existingTopic.branch);
  assert.ok(v.sends[0].text.includes(existingTopic.head) && v.sends[0].text.includes(relative));
  assert.ok(v.sends[0].text.includes(existingTopic.branch));
  assert.ok(!v.sends[0].text.includes(existingTopic.branch + '-' + key));
  assert.doesNotMatch(v.sends[0].text, /\/sample\/|Untrusted ticket/);
  v.restart();
  assert.deepEqual((await v.ok('state')).bindings[0], result.binding);
});

test('only the selected opaque branch may be used, with no injected checkout key, path or new branch field', async () => {
  const v = await branchPicker(true);
  const reject = async (op, params, source) => assert.equal((await v.call(op, params, source)).ok, false);
  await reject('project', { ...v.branchRequest, branchId: existingTopic.branch });
  await reject('project', v.branchRequest, { viewId: 'other' });
  await reject('start', v.branchStart);
  assert.equal(v.sends.length, 0);
  await v.selectTopic();
  for (const patch of [
    { branchId: 'missing' }, { branchId: '' }, { branch: 'other-topic' },
    { worktreeBranch: 'new-topic' }, { worktreeBranch: '' },
    { checkoutKey: '012345abcdef' }, { worktreeDir: externalDir }, { existingBranch: existingTopic.branch },
  ]) await reject('start', { ...v.branchStart, ...patch });
  await reject('start', v.branchStart, { viewId: 'other' });
  await v.ok('project', { projectId: v.start.projectId });
  await reject('project', v.branchRequest);
  await reject('start', v.branchStart);
  await v.ok('targets');
  await reject('project', v.branchRequest);
  await reject('start', v.branchStart);
  assert.equal(v.dialogs.length + v.sends.length, 0);
  assert.equal(v.checkout, undefined);
});

test('only a checked-out branch can be reused if creating a new directory is unavailable', async () => {
  const v = await branchPicker(true);
  v.replies.project.checkoutAvailable = false;
  const preview = await v.ok('project', { projectId: v.start.projectId });
  assert.ok(!preview.worktree && !preview.worktreeSuffix);
  assert.deepEqual(preview.branches.map(({ branch }) => branch), [existingTopic.branch]);
  const branchId = preview.branches[0].id;
  const selected = await v.ok('project', { projectId: v.start.projectId, branchId });
  assert.equal(selected.worktreeDir, externalDir);
  const result = await v.ok('start', { ...v.branchStart, branchId });
  assert.equal(result.binding.worktreeMode, 'reuse');
  assert.equal(v.checkout, undefined);
  assert.equal(v.sends.length, 1);
});

test('a reused branch keeps its task ID across restart and a project placement check never replays the send', async () => {
  const v = await branchPicker(true);
  await v.selectTopic();
  v.projectTasks = [];
  assert.equal((await v.call('start', v.branchStart)).error, 'PROJECT_UNVERIFIED');
  v.restart();
  const { bindings: [pending] } = await v.ok('state');
  assert.equal(pending.taskId, 'actual-task-42');
  assert.equal(pending.worktreeMode, 'reuse');
  assert.ok(pending.pending && !pending.preparing);
  assert.ok(!JSON.stringify(pending).includes(externalDir));
  v.projectTasks = [{ id: pending.taskId, archived: false }];
  const verified = await v.ok('verifyProject', { id: pending.id });
  assert.ok(!verified.binding.pending);
  assert.equal(verified.binding.worktreeBranch, existingTopic.branch);
  assert.equal(v.sends.length, 1);
  assert.equal(v.checkout, undefined);
});

test('a selected branch cannot silently migrate to another path or change commit or occupancy while the model is picked', async () => {
  for (const [checkedOut, change] of [
    [true, { branch: 'another-topic' }], [true, { head: 'a'.repeat(40) }],
    [true, { worktreeDir: '/sample/other' }], [true, { worktreeDir: '' }],
    [false, { worktreeDir: externalDir }], [false, { head: 'a'.repeat(40) }],
  ]) {
    const v = await branchPicker(checkedOut, true);
    await v.selectTopic();
    v.onPick = () => { Object.assign(v.existing, change); };
    const r = await v.call('start', v.branchStart);
    assert.equal(r.ok, false);
    assert.equal(v.dialogs.length, 0);
    assert.equal(v.sends.length, 0);
    assert.equal(v.checkout, undefined);
    assert.deepEqual((await v.ok('state')).bindings, []);
  }
});

test('removing an inactive connection preserves the active visible issue list without reloading it', async () => {
  const v = setup();
  await v.enable();
  const old = await v.connect();
  const active = await v.connect({ name: 'Desk', profile: 'fixture-2' });
  assert.notEqual(old.connectionId, active.connectionId);
  await v.ok('list', { connectionId: active.connectionId, offset: 0 });
  const state = await v.ok('remove', { id: old.connectionId });
  assert.equal(state.active, active.connectionId);
  const issue = await v.ok('detail', active);
  assert.equal(issue.issue.id, active.issueId);
  assert.equal(v.log.filter(x => x === 'list').length, 1);
});

test('every project start verifies the final session kind and directory, preserving a recoverable receipt on a mismatch', async () => {
  for (const variant of ['current', 'new', 'reuse', 'attach']) {
    const v = variant === 'current' ? setup() : variant === 'new' ? await checkoutFixture() : await branchPicker(variant === 'reuse', true);
    if (variant === 'current') { await v.enable(); v.start = await v.prepare(); }
    if (variant === 'reuse' || variant === 'attach') { await v.selectTopic(); v.start = v.branchStart; }
    let returned = { taskId: 'actual-task-42', status: 'active', workspaceKind: 'dialogue', workingDir: PROJECT.id, hidden: false };
    v.host.tasks.capabilities = async () => ({ createPermissionMode: true, exactRoute: true, operations: ['get'] });
    v.host.tasks.get = async ({ taskId }) => { assert.equal(taskId, 'actual-task-42'); return returned; };
    v.host.observe = { projectTasks: async ({ project }) => {
      assert.equal(project, PROJECT.id);
      return { tasks: [{ id: 'actual-task-42', archived: false }] };
    } };
    const r = await v.call('start', v.start);
    assert.equal(r.error, 'PROJECT_UNVERIFIED', variant);
    v.restart();
    const { bindings: [saved] } = await v.ok('state');
    assert.equal(saved.taskId, returned.taskId);
    assert.equal(saved.pending, true);
    assert.ok(v.service.protectedTask(returned.taskId));
    const verify = () => v.call('verifyProject', { id: r.bindingId });
    returned = { ...returned, workspaceKind: 'project', workingDir: '/sample/elsewhere' };
    assert.equal((await verify()).error, 'PROJECT_UNVERIFIED');
    returned = { ...returned, workingDir: PROJECT.id, projectDir: '/sample/elsewhere' };
    assert.equal((await verify()).error, 'PROJECT_UNVERIFIED');
    returned = { ...returned, projectDir: PROJECT.id };
    const result = await verify();
    assert.ok(result.ok && !result.binding.pending);
    assert.equal(v.sends.length, 1);
    assert.equal(v.log.filter(s => s === 'worktree').length, ['new','attach'].includes(variant) ? 1 : 0);
  }
});

test('current-folder sends recover by read-only receipt lookup', async () => {
  const v = setup();
  await v.enable();
  const start = await v.prepare();
  v.onSend = () => { throw Error('receipt unavailable'); };
  const unknown = await v.call('start', start);
  assert.equal(unknown.error, 'DELIVERY_UNCERTAIN');
  v.restart();
  const state = await v.ok('state');
  const b = state.bindings[0];
  assert.equal(b.kind, 'task');
  assert.equal(b.taskId, '');
  assert.doesNotMatch(JSON.stringify(b), /requestKey|projectPath|sample/);
  const key = v.sends[0].requestKey;
  const receipt = { found: true, requestKey: key, status: 'accepted', delivery: 'queue',
    target: { kind: 'project', id: PROJECT.id }, taskId: 'actual-task-42' };
  v.host.targets.capabilities = async () => ({ delegation: { execution: true, receiptQuery: true, settled: true } });
  v.host.targets.get = async p => { assert.deepEqual(p, { requestKey: key }); return receipt; };
  v.host.observe = { projectTasks: async () => ({ tasks: [{ id: receipt.taskId, archived: false }] }) };
  assert.equal((await v.call('start', await v.prepare())).error, 'DELIVERY_UNCERTAIN');
  const result = await v.ok('verifyProject', { id: unknown.bindingId });
  assert.equal(result.binding.taskId, receipt.taskId);
  assert.equal(result.binding.pending, undefined);
  assert.equal(v.sends.length, 1);
  assert.equal(v.log.filter(x => x === 'worktree').length, 0);
});

test('short suffixes skip plain numbers, registered branches and previous previews', async t => {
  const v = await checkoutFixture();
  v.replies.project.branches = [{ branch: 'topic/old-A1B2C3', checkedOut: false, head: BRANCH.head }];
  const next = v.suffix === '00cafe' ? '0b0012' : '00cafe';
  const values = ['012abc', '123456', 'a1b2c3', v.suffix, next];
  t.mock.method(globalThis.crypto, 'getRandomValues', bytes => {
    bytes.set(Buffer.from(values.shift() || 'a1b2c3', 'hex'));
    return bytes;
  });
  const refresh = () => v.call('project', { projectId: v.start.projectId });
  const preview = await refresh();
  assert.equal(preview.worktreeSuffix, next);
  assert.equal((await refresh()).error, 'WORKTREE_CONFLICT');
  assert.equal(v.sends.length, 0);
  assert.equal(v.checkout, undefined);
});

test('current-folder delivery checks the branch after persisting the barrier, without leaving a false pending send', async () => {
  const v = setup();
  await v.enable();
  const start = await v.prepare();
  const write = v.host.fs;
  v.host.fs = async p => {
    const response = await write(p);
    if (p.op === 'write') v.replies.project = { ...BRANCH, head: '9'.repeat(40) };
    return response;
  };
  assert.deepEqual(await v.call('start', start), fail('BRANCH_CHANGED'));
  assert.equal(v.sends.length, 0);
  assert.equal(v.service.pendingProject(PROJECT.id), false);
  v.restart();
  assert.equal((await v.ok('state')).bindings.length, 0);
});

test('a project hidden during delivery remains unverified even if a directory-based observation still lists the task', async () => {
  const v = setup();
  const project = { id: PROJECT.id, directory: PROJECT.id };
  let projects = [project];
  v.host.tasks.capabilities = async () => ({ createPermissionMode: true, imProjects: true, operations: ['get'] });
  v.host.tasks.imProjects = async () => ({ projects });
  v.host.tasks.get = async ({ taskId }) => ({ taskId, status: 'active', workspaceKind: 'project', workingDir: PROJECT.id, hidden: false });
  await v.enable();
  const start = await v.prepare();
  v.onSend = () => { projects = []; };
  const result = await v.call('start', start);
  assert.equal(result.error, 'PROJECT_UNVERIFIED');
  v.restart();
  assert.equal((await v.ok('state')).bindings[0].taskId, 'actual-task-42');
  assert.equal((await v.call('verifyProject', { id: result.bindingId })).error, 'PROJECT_UNVERIFIED');
  projects = [project];
  const confirmed = await v.ok('verifyProject', { id: result.bindingId });
  assert.ok(!confirmed.binding.pending);
  assert.equal(v.sends.length, 1);
});

test('a missing project list warns before delivery and does not prevent checkout selection or linking', async () => {
  const v = setup();
  delete v.host.observe;
  v.host.tasks.capabilities = async () => ({ createPermissionMode: true, exactRoute: true });
  v.replies.project = { ...BRANCH, checkoutAvailable: true };
  await v.enable();
  const { projects } = await v.ok('targets');
  const preview = await v.ok('project', { projectId: projects[0].id });
  assert.equal(preview.observationMissing, true);
  assert.ok(preview.worktree);
  assert.equal(v.sends.length, 0);
  assert.equal(v.dialogs.length, 0);
  const { tasks } = await v.ok('targets');
  assert.equal((await v.ok('bind', { alias: 'Local', taskId: tasks[0].id })).binding.taskId, TASK.id);
});

test('an identity change while checking a link or a start revokes the original issue and row handles', async () => {
  for (const mode of ['bind', 'current', 'new']) {
    const v = mode === 'new' ? await checkoutFixture() : setup();
    if (mode !== 'new') {
      await v.enable();
      const ids = await v.connect();
      await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
      await v.ok('detail', ids);
      v.start = mode === 'current' ? { ...ids, ...await v.prepare() } :
        { ...ids, taskId: (await v.ok('targets')).tasks[0].id, alias: 'Local' };
    }
    const { connectionId, issueId } = v.start;
    const changed = () => { v.replies.detail = fail('ACTOR_CHANGED'); };
    if (mode === 'new') v.onCheckout = changed;
    else changed();
    const result = await v.call(mode === 'bind' ? 'bind' : 'start', v.start);
    assert.equal(result.error, mode === 'new' ? 'WORKTREE_SETUP' : 'ACTOR_CHANGED');
    v.replies.detail = { issue: ITEM };
    const reads = v.log.filter(x => x === 'detail').length;
    assert.deepEqual(await v.call('detail', { connectionId, issueId }), fail('STALE'), mode);
    assert.equal(v.log.filter(x => x === 'detail').length, reads);
    assert.equal(v.sends.length, 0);
    if (mode === 'new') {
      assert.equal(result.boardError, 'ACTOR_CHANGED');
      assert.ok((await v.ok('state')).bindings[0].preparing);
    }
  }
});

test('identity loss clears the active account across the full view and the sidebar, including after checkout', async () => {
  for (const step of ['list','detail','bind','after-checkout']) {
    const v = await checkoutFixture();
    const { connectionId, issueId } = v.start;
    const ids = { connectionId, issueId };
    const sidebar = (op,p) => v.call(op,p,{viewId:'side'});
    assert.ok((await sidebar('list',{connectionId,offset:0})).ok);
    assert.ok((await sidebar('detail',ids)).ok);
    const target = (await sidebar('targets')).tasks[0].id;
    const lost = () => { v.replies.detail = fail('ACTOR_CHANGED'); };
    let r;
    if (step === 'list') {
      v.replies.list = fail('AUTH_REQUIRED');
      r = await v.call('list',{connectionId,offset:0});
    } else if (step === 'after-checkout') {
      v.onCheckout = lost;
      r = await v.call('start',v.start);
    } else if (step === 'bind') {
      const taskId = (await v.ok('targets')).tasks[0].id;
      lost();
      r = await v.call('bind',{...ids,alias:'Sample',taskId});
    } else {
      lost();
      r = await v.call('detail',ids);
    }
    assert.equal(r.boardError || r.error,step === 'list' ? 'AUTH_REQUIRED':'ACTOR_CHANGED');
    v.replies.detail = { issue: ITEM };
    const oldReads = v.log.filter(x => x === 'detail').length;
    assert.deepEqual(await sidebar('detail',ids),fail('STALE'),step);
    assert.deepEqual(await sidebar('bind',{...ids,alias:'Sample',taskId:target}),fail('STALE'));
    assert.equal(v.log.filter(x=>x==='detail').length,oldReads);
    assert.equal(v.sends.length,0);
  }
});

async function placementStart(mode) {
  if (mode === 'current') {
    const v = setup();
    await v.enable();
    const ids = await v.connect();
    await v.ok('list', { connectionId: ids.connectionId, offset: 0 });
    await v.ok('detail', ids);
    v.start = { ...ids, ...await v.prepare() };
    return v;
  }
  if (mode === 'new') return checkoutFixture();
  const v = await branchPicker(mode === 'reuse', true);
  await v.selectTopic();
  v.start = v.branchStart;
  return v;
}

const projectModes = ['current', 'new', 'reuse', 'attach'];
for (const mode of projectModes) {
  test('accepted project task retains separate placement evidence after restart: ' + mode, async () => {
    const v = await placementStart(mode);
    const id = 'actual-task-42';
    let checks = 0, inspections = 0;
    const listed = () => { checks++; return { tasks: [{ id, archived: false }] }; };
    const own = ({ taskId }) => {
      inspections++;
      assert.equal(taskId, id);
      return { taskId, workspaceKind: 'project', workingDir: PROJECT.id, hidden: false, status: 'active' };
    };
    const denied = () => { throw Object.assign(new Error('private'), { code: 'PERMISSION_DENIED' }); };
    const caps = (get = true) => ({ createPermissionMode: true, exactRoute: true, operations: get ? ['get'] : [] });
    v.host.tasks = { capabilities: async () => caps(), get: own };
    v.host.observe = { projectTasks: () => { checks++; return { tasks: [] }; } };
    const sent = await v.call('start', v.start);
    assert.equal(sent.error, 'PROJECT_UNVERIFIED');
    assert.equal(checks, 1);
    assert.equal(inspections, 1);
    const original = v.sends[0].requestKey;
    const restart = async (project, cwd) => {
      v.restart();
      const b = (await v.ok('state')).bindings[0];
      assert.equal(b.id, sent.bindingId);
      assert.equal(b.taskId, id);
      assert.ok(b.pending && !b.preparing);
      assert.deepEqual(b.placement, { project, cwd });
      assert.equal(JSON.parse(v.file).bindings[0].requestKey, original);
      assert.ok(v.service.protectedTask(id));
      assert.doesNotMatch(JSON.stringify(b), /sample\/dock|private|requestKey|projectPath/);
      assert.equal(v.sends.length, 1);
      assert.equal(v.log.filter(k => k === 'worktree').length, ['new','attach'].includes(mode) ? 1 : 0);
    };
    await restart('waiting','root');
    const verify = () => v.call('verifyProject', { id: sent.bindingId });
    const pending = async (project, cwd) => {
      assert.equal((await verify()).error, 'PROJECT_UNVERIFIED');
      await restart(project, cwd);
    };
    v.host.observe.projectTasks = denied;
    await pending('denied','root');
    delete v.host.observe;
    await pending('unsupported','root');
    v.host.tasks.get = denied;
    await pending('unsupported','denied');
    v.host.observe = { projectTasks: listed };
    await pending('verified','denied');
    v.host.tasks.capabilities = async () => caps(false);
    await pending('verified','unsupported');
    v.host.tasks.capabilities = async () => caps();
    v.host.tasks.get = p => ({ ...own(p), workingDir: undefined });
    await pending('verified','unknown');
    v.host.tasks.get = p => ({ ...own(p), workingDir: '/sample/different' });
    await pending('verified','mismatch');
    v.host.tasks.get = p => ({ ...own(p), workspaceKind: 'dialogue' });
    await pending('mismatch','root');
    v.host.tasks.get = p => ({ ...own(p), taskId: 'unrelated-id' });
    await pending('verified','unavailable');
    v.host.tasks.get = own;
    v.host.observe.projectTasks = () => ({tasks: [{ id, archived: true }]});
    await pending('inactive','root');
    v.host.observe.projectTasks = () => { throw Error('offline'); };
    await pending('unavailable','root');
    v.host.observe.projectTasks = listed;
    const result = await verify();
    assert.ok(result.ok && !result.binding.pending);
    assert.deepEqual(result.binding.placement, {project:'verified',cwd:'root'});
    v.restart();
    const saved = (await v.ok('state')).bindings[0];
    assert.deepEqual(saved, result.binding);
    assert.equal((await verify()).error, 'STALE');
    assert.equal(v.sends.length, 1);
    assert.equal(v.log.filter(k => k === 'worktree').length, ['new','attach'].includes(mode) ? 1 : 0);
    assert.equal(v.log.filter(k => k === 'pickModel').length, 1);
    assert.ok(!v.file.includes(PROJECT.id));
  });

  test('missing observation at dispatch retains the accepted ID and does not force a second send: ' + mode, async () => {
    const v = await placementStart(mode);
    const oldObserve = v.host.observe;
    delete v.host.observe;
    const r = await v.call('start', v.start);
    assert.equal(r.error,'PROJECT_UNVERIFIED');
    assert.equal(v.sends.length,1);
    v.restart();
    const link = (await v.ok('state')).bindings[0];
    assert.equal(link.taskId,'actual-task-42');
    assert.deepEqual(link.placement,{project:'unsupported',cwd:'root'});
    assert.ok(link.pending);
    v.host.observe = oldObserve;
    const checked = await v.ok('verifyProject',{id:link.id});
    assert.equal(checked.binding.taskId,link.taskId);
    assert.ok(!checked.binding.pending);
    assert.equal(v.sends.length,1);
    assert.equal(v.log.filter(k=>k==='worktree').length,['new','attach'].includes(mode)?1:0);
  });
}

for (const mode of projectModes) {
  test('lost acknowledgement is recovered once by key then by ID across restarts: ' + mode, async () => {
    const v = await placementStart(mode);
    const id = 'actual-task-42';
    let queries = 0, visible = false;
    v.onSend = () => { throw Object.assign(Error('lost reply'), { code:'TIMEOUT' }); };
    v.host.targets.capabilities = async () => ({ delegation: { execution:true, receiptQuery:true, settled:true } });
    v.host.targets.get = async ({ requestKey }) => {
      queries++;
      assert.equal(requestKey,v.sends[0].requestKey);
      return { found:true, requestKey, target:{kind:'project',id:PROJECT.id}, status:queries === 1 ? 'pending':'accepted',
        delivery:'queue',taskId:id };
    };
    v.host.observe.projectTasks = async () => ({tasks:visible?[{id,archived:false}]:[]});
    const start = await v.call('start', v.start);
    assert.equal(start.error,'DELIVERY_UNCERTAIN');
    const verify = () => v.call('verifyProject', {id:start.bindingId});
    v.restart();
    assert.equal((await verify()).error,'DELIVERY_UNCERTAIN');
    assert.equal((await v.ok('state')).bindings[0].taskId,'');
    v.restart();
    assert.equal((await verify()).error,'PROJECT_UNVERIFIED');
    v.restart();
    const b = (await v.ok('state')).bindings[0];
    assert.equal(b.taskId,id);
    assert.deepEqual(b.placement,{project:'waiting',cwd:'root'});
    assert.equal(queries,2);
    assert.equal((await verify()).error,'PROJECT_UNVERIFIED');
    v.restart();
    visible=true;
    assert.equal((await verify()).binding.taskId,id);
    assert.equal((await verify()).error,'STALE');
    assert.equal(queries,2);
    assert.equal(v.sends.length,1);
    assert.equal(v.log.filter(x=>x==='worktree').length,['new','attach'].includes(mode)?1:0);
  });
}

test('a failed placement write preserves the received ID and rechecking cannot repeat a send', async () => {
  const v = await placementStart('current');
  const notifications = [];
  v.service.protect = (id,project) => notifications.push({id,project});
  const observer=v.host.observe.projectTasks;
  v.host.observe.projectTasks = async () => {v.errorWrite=true;return {tasks:[]}};
  const r = await v.call('start',v.start);
  assert.equal(r.error,'PROJECT_UNVERIFIED');
  assert.deepEqual(notifications,[{id:'actual-task-42',project:undefined}]);
  v.restart();
  const b=(await v.ok('state')).bindings[0];
  assert.ok(b.pending&&!b.placement);
  assert.equal(b.taskId,'actual-task-42');
  v.errorWrite=false;
  v.host.observe.projectTasks=observer;
  assert.equal((await v.ok('verifyProject',{id:b.id})).binding.taskId,b.taskId);
  assert.equal(v.sends.length,1);
});

test('an accepted ID protects only that task while locking retries of the same issue', async () => {
  const v=await placementStart('current');
  v.host.observe.projectTasks=async()=>({tasks:[]});
  const r=await v.call('start',v.start);
  assert.equal(r.error,'PROJECT_UNVERIFIED');
  v.restart();
  await v.ok('state');
  assert.equal(v.service.protectedTask('actual-task-42'),true);
  assert.equal(v.service.pendingProject(PROJECT.id,{unidentifiedOnly:true}),false);
  const {connectionId,issueId}=v.start;
  await v.ok('list',{connectionId,offset:0});
  await v.ok('detail',{connectionId,issueId});
  const fresh=await v.prepare();
  assert.equal((await v.call('start',{...fresh,connectionId,issueId})).error,'DELIVERY_UNCERTAIN');
  assert.equal((await v.call('start',fresh)).error,'DELIVERY_UNCERTAIN');
  assert.equal(v.sends.length,1);
  const other={...ITEM,id:'abababab-4444-4444-8444-454545454545',key:'SHIP-55'};
  v.replies.list.items=[other];
  v.replies.detail={issue:other};
  await v.ok('list',{connectionId,offset:0});
  await v.ok('detail',{connectionId,issueId:other.id});
  v.unchoose();
  v.host.pickModel=async()=>({ok:false,errorCode:'CANCELLED'});
  assert.equal((await v.call('start',{...fresh,connectionId,issueId:other.id})).error,'CANCELLED');
  assert.equal(v.sends.length,1);
});

test('retrying local receipt storage uses the in-memory ID when receipt lookup is unavailable', async () => {
  for (const mode of projectModes) {
    const v=await placementStart(mode);
    v.onSend=()=>{v.errorWrite=true};
    const result=await v.call('start',v.start);
    assert.equal(result.error,'PROJECT_UNVERIFIED');
    const lookup=()=>v.call('verifyProject',{id:result.bindingId});
    const b=(await v.ok('state')).bindings[0];
    assert.ok(b.receiptUnsaved&&b.pending&&v.service.ownsProjectTask(b.taskId));
    assert.deepEqual(b.placement, { project: 'verified', cwd: 'root' });
    assert.equal((await lookup()).error,'PROJECT_UNVERIFIED');
    assert.ok((await v.ok('state')).bindings[0].receiptUnsaved);
    v.errorWrite=false;
    const restored=await lookup();
    assert.equal(restored.binding.taskId,b.taskId);
    assert.ok(!restored.binding.receiptUnsaved&&!restored.binding.pending);
    assert.equal(v.service.unsavedReceipts.size,0);
    v.restart();
    assert.deepEqual((await v.ok('state')).bindings[0],restored.binding);
    assert.equal(v.sends.length,1);
    assert.equal(v.log.filter(x=>x==='worktree').length,['new','attach'].includes(mode)?1:0);
  }
});

test('later local writes can rescue exact pending receipts without a host lookup or permission escalation', async () => {
  for (const missing of [false, true]) {
    const v = await placementStart('current');
    if (missing) delete v.host.observe;
    v.onSend = () => { v.errorWrite = true; };
    const r = await v.call('start', v.start);
    assert.equal(r.error, 'PROJECT_UNVERIFIED');
    const memory = (await v.ok('state')).bindings[0];
    assert.equal(memory.receiptUnsaved, true);
    assert.deepEqual(memory.placement, { project: missing ? 'unsupported' : 'verified', cwd: 'root' });
    assert.ok(v.service.ownsProjectTask(memory.taskId));
    assert.equal(v.service.pendingProject(PROJECT.id, { unidentifiedOnly: true }), false);
    const before = v.log.length;
    v.errorWrite = false;
    await v.ok('toggle', { enabled: false });
    assert.equal(v.service.unsavedReceipts.size, 0);
    assert.ok(!v.service.ownsProjectTask(memory.taskId));
    v.restart();
    const saved = (await v.enable()).bindings[0];
    assert.deepEqual(saved.placement, memory.placement);
    assert.equal(saved.taskId, memory.taskId);
    assert.equal(saved.receiptUnsaved, undefined);
    assert.equal(!!saved.pending, missing);
    assert.ok(!v.log.slice(before).some(s => ['worktree','projectTasks','confirm','send'].includes(s)));
    assert.equal(v.sends.length, 1);
  }
});

test('an unsaved receipt cannot overwrite a replacement reservation with a different path or request key', async () => {
  for (const replacement of [{ projectPath: '/sample/next' }, { requestKey: 'd'.repeat(32) }]) {
    const v = await placementStart('current');
    v.onSend = () => { v.errorWrite = true; };
    await v.call('start', v.start);
    const live = (await v.ok('state')).bindings[0];
    assert.ok(live.receiptUnsaved);
    const b = v.service.data.bindings[0];
    Object.assign(b, replacement);
    assert.equal(v.service.ownsProjectTask(live.taskId), false);
    v.errorWrite = false;
    await v.ok('toggle', { enabled: false });
    const persisted = JSON.parse(v.file).bindings[0];
    assert.equal(persisted.taskId, '');
    assert.equal(persisted.placement, undefined);
    assert.equal(v.sends.length, 1);
  }
});

test('editing rechecks identity and version before native consent, including revision-only changes', async () => {
  for (const reason of ['revision','timestamp','title','actor','scope','timeout','changed-cli']) {
    const {v, batch, current}=await batchVisit();
    const update=batch([{field:'priority',value:'low'}]);
    const expected={'actor':'ACTOR_CHANGED','scope':'SCOPE_MISMATCH','changed-cli':'CLI_CHANGED','timeout':'EDIT_CHECK_FAILED'}[reason]||'STALE';
    if (reason==='revision') v.replies.detail.revision++;
    else if (reason==='timestamp') v.replies.detail.issue={...current,updated:'2026-01-14T00:00:00Z'};
    else if (reason==='title') v.replies.detail.issue={...current,title:'Renamed'};
    else v.replies.detail=fail(reason==='timeout'?'TIMEOUT':expected);
    const result=await v.call('edit',update);
    assert.equal(result.error,expected,reason);
    assert.equal(v.dialogs.length,0);
    assert.deepEqual(v.log,['detail']);
    assert.equal(v.request.params.comments,false);
    assert.equal(v.sends.length,0);
  }
});

test('switching workspaces on the same API and account invalidates previous list, detail, branch and edit handles', async () => {
  const { v, batch, ids } = await batchVisit();
  const first = ids.connectionId;
  const old = await v.prepare();
  const otherSpace = '09090909-9999-4999-8999-999999999999';
  v.replies.identity.workspaces = [{ id: WORKSPACE, name: 'Lab' }, { id: otherSpace, name: 'Lab' }];
  const { pickId } = await v.ok('pick');
  const { probeId } = await v.ok('probe', {pickId, ...CONFIG});
  await v.ok('test', {probeId});
  const second = (await v.ok('save', {probeId, workspaceId:otherSpace})).active;
  assert.notEqual(first,second);
  assert.equal(v.service.data.connections.length,2);
  v.log=[];
  assert.equal((await v.call('detail',ids)).error,'STALE');
  assert.equal((await v.call('project',{projectId:old.projectId})).error,'TARGET_UNAVAILABLE');
  assert.equal((await v.call('edit',batch([{field:'title',value:'Do not apply'}]))).error,'STALE');
  assert.equal((await v.call('detail',{...ids,connectionId:second})).error,'STALE');
  assert.deepEqual(v.log,[]);
  await v.ok('list',{connectionId:second,offset:0});
  assert.equal(v.request.params.workspaceId,otherSpace);
  assert.equal(v.request.params.actorId,ACTOR);
  await v.ok('select',{id:first});
  assert.equal((await v.call('detail',ids)).error,'STALE');
  await v.ok('list',{connectionId:first,offset:0});
  assert.equal(v.request.params.workspaceId,WORKSPACE);
  assert.ok(!v.log.some(x=>['edit','send','worktree','confirm'].includes(x)));
});

test('reopening the panel and a split issue restores a read-only snapshot without another worker request', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  const list = { connectionId: ids.connectionId, offset: 0, preferCache: true };
  const issue = { ...ids, preferCache: true };
  v.log = [];
  await v.ok('list', list);
  v.replies.detail = { issue: ITEM, deferred: true, available: ['activity'] };
  const initial = await v.ok('detail', issue);
  const split = v.request.params.split;
  initial.issue.title = 'draft';
  v.replies.detail = { issue: { id: ISSUE, key: ITEM.key, creator: 'Owner' }, comments: [{ author: 'M', body: 'Private comment' }] };
  await v.ok('detail', { ...ids, discussion: true });
  assert.deepEqual(v.log, ['list', 'detail', 'detail']);
  v.log = [];
  v.service.forget('view1');
  v.now += 30000;
  assert.deepEqual(await v.call('detail', issue), fail('STALE'));
  await v.ok('list', list);
  await v.ok('detail', issue);
  v.service.forget('view1');
  v.log = [];
  const rows = await v.ok('list', list);
  const result = await v.ok('detail', issue);
  assert.equal(rows.cachedAt, 1000);
  assert.equal(result.issue.creator, 'Owner');
  assert.equal(result.issue.title, ITEM.title);
  assert.equal(result.comments[0].body, 'Private comment');
  assert.ok(!result.deferred && !JSON.stringify(result).includes(split));
  result.comments.length = 0;
  assert.equal((await v.ok('detail', issue)).comments.length, 1);
  assert.deepEqual(v.log, []);
  assert.doesNotMatch(v.file, /Private issue|Private comment|Untrusted ticket/);
});

test('read snapshots have fixed expiry and keep workspace, assigned, search, pagination and explicit refresh separate', async () => {
  const v = setup();
  await v.enable();
  const { connectionId } = await v.connect();
  const mine = { connectionId, offset: 0, preferCache: true };
  const workspace = { ...mine, scope: 'workspace' };
  v.log = [];
  await v.ok('list', mine);
  v.replies.list = { items: [], hasMore: false, nextOffset: 0 };
  await v.ok('list', workspace);
  assert.deepEqual((await v.ok('list', workspace)).items, []);
  v.now += 299999;
  assert.equal((await v.ok('list', mine)).items.length, 1);
  assert.deepEqual(v.log, ['list', 'list']);
  v.now++;
  assert.deepEqual((await v.ok('list', mine)).items, []);
  v.replies.list.nextOffset = 20;
  await v.ok('list', { connectionId, offset: 20 });
  await v.ok('search', { connectionId, query: 'Sample' });
  await v.ok('list', { connectionId, offset: 0 });
  assert.deepEqual(v.log, ['list', 'list', 'list', 'list', 'search', 'list']);
  assert.equal((await v.ok('list', mine)).cachedAt, v.now);
  v.now--;
  assert.equal((await v.ok('list', mine)).cachedAt, undefined);
});

test('cached content cannot bypass a fresh edit check and is purged on change or access loss', async () => {
  const { v, ids, change } = await editVisit();
  const issue = { ...ids, preferCache: true };
  const list = { connectionId: ids.connectionId, offset: 0, preferCache: true };
  const reopen = async () => {
    v.service.forget('view1');
    await v.ok('list', list);
    return v.ok('detail', issue);
  };
  assert.equal((await reopen()).cachedAt, v.now);
  assert.deepEqual(v.log, []);
  await v.ok('edit', change);
  assert.deepEqual(v.log, ['detail', 'confirm', 'edit']);
  assert.equal((await reopen()).cachedAt, undefined);
  v.replies.detail = fail('ACTOR_CHANGED');
  assert.deepEqual(await v.call('detail', ids), fail('ACTOR_CHANGED'));
  assert.equal(v.service.recent.size, 0);
  v.replies.detail = { issue: ITEM };
  assert.equal((await reopen()).cachedAt, undefined);
  await v.ok('select', { id: ids.connectionId });
  assert.equal(v.service.recent.size, 0);
  await reopen();
  await v.ok('toggle', { enabled: false });
  assert.equal(v.service.recent.size, 0);
});

test('manual detail refresh replaces the snapshot and a failed split read is never reused as complete', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  const issue = { ...ids, preferCache: true };
  await v.ok('list', { connectionId: ids.connectionId, offset: 0, preferCache: true });
  await v.ok('detail', issue);
  v.replies.detail = { issue: { ...ITEM, body: 'Updated description' } };
  await v.ok('detail', ids);
  assert.equal((await v.ok('detail', issue)).issue.body, 'Updated description');
  v.replies.detail = { issue: ITEM, deferred: true };
  await v.ok('detail', ids);
  v.replies.detail = fail('TIMEOUT');
  assert.deepEqual(await v.call('detail', { ...ids, discussion: true }), fail('TIMEOUT'));
  assert.deepEqual(await v.call('detail', issue), fail('TIMEOUT'));
});

test('a newer detail updates first-page titles without extending the page lifetime or caching edit choices', async () => {
  const { v, ids } = await editVisit();
  const page = { connectionId: ids.connectionId, offset: 0, preferCache: true };
  v.now += 20000;
  v.replies.detail.issue.title = 'Updated summary';
  await v.ok('detail', ids);
  v.replies.section = { issue: { id: ISSUE, key: ITEM.key, updated: editTime }, rows: [{ actor: 'Team', action: 'updated' }] };
  await v.ok('section', { ...ids, section: 'activity' });
  v.service.forget('view1');
  const latest = await v.ok('list', page);
  assert.equal(latest.items[0].title, 'Updated summary');
  assert.equal(latest.cachedAt, 1000);
  assert.equal(latest.items[0].body, undefined);
  assert.equal((await v.ok('detail', { ...ids, preferCache: true })).activity.rows[0].actor, 'Team');
  v.now = 301000;
  assert.equal((await v.ok('list', page)).cachedAt, undefined);
  assert.equal((await v.ok('detail', { ...ids, preferCache: true })).cachedAt, undefined);
});

test('only detail reads project external references and split discussions preserve them through cached visits', async () => {
  const v = setup();
  await v.enable();
  const ids = await v.connect();
  const list = { connectionId: ids.connectionId, offset: 0, preferCache: true };
  const issue = { ...ITEM, body: ['<!-- sync:Tracker:45:start -->', '- 编号：LAB-17',
    '<!-- sync:Tracker:45:end -->'].join('\n'),
    facts: { references: [{ source: 'Tracker', id: '45', key: '', url: 'https://tracker.example.org/t/45' }] } };
  v.replies.list.items = [issue];
  const rows = await v.ok('list', list);
  assert.equal(rows.items[0].references, undefined);
  const ref = [{ source: 'Tracker', id: '45', key: 'LAB-17', url: 'https://tracker.example.org/t/45' }];
  v.replies.detail = { issue, deferred: true };
  assert.deepEqual((await v.ok('detail', ids)).issue.references, ref);
  v.replies.detail = { issue: ITEM, comments: [] };
  await v.ok('detail', { ...ids, discussion: true });
  v.service.forget('view1');
  assert.equal((await v.ok('list', list)).items[0].references, undefined);
  const cached = await v.ok('detail', { ...ids, preferCache: true });
  assert.deepEqual(cached.issue.references, ref);
  assert.equal(cached.cachedAt, v.now);
  assert.doesNotMatch(v.file, /LAB-17|tracker\.example/);
});

async function commentVisit() {
  const v = setup();
  await v.enable();
  v.replies.probe.capabilities.commentStdin = true;
  const ids = await v.connect();
  const write = { ...ids, body: 'Roadmap\nReview sprint' };
  const read = async () => {
    await v.ok('list', { connectionId: ids.connectionId, offset: 0, preferCache: true });
    await v.ok('detail', { ...ids, preferCache: true });
  };
  v.replies.comment = { issueId: ISSUE, key: ITEM.key, commentId: ACTOR };
  v.log = [];
  return { v, ids, write, read };
}

test('comments require the displayed issue or a confirmed binding, with confirmation, verified receipt and cache eviction', async () => {
  const { v, ids, write, read } = await commentVisit();
  assert.deepEqual(await v.call('comment', write), fail('STALE'));
  await read();
  assert.deepEqual(await v.call('comment', write, { viewId: 'foreign' }), fail('STALE'));
  v.log = [];
  assert.deepEqual(await v.ok('comment', write), { ok: true, ...v.replies.comment });
  assert.deepEqual(v.log, ['detail', 'confirm', 'comment']);
  const confirm = v.dialogs.at(-1);
  assert.equal(confirm.danger, true);
  for (const value of [ITEM.key, 'Bay', 'api.example', write.body, '自动化']) assert.ok(confirm.body.includes(value));
  assert.equal(v.request.params.actorId, ACTOR);
  assert.equal(v.request.params.workspaceId, WORKSPACE);
  assert.equal(v.request.params.body, write.body);
  assert.match(v.request.params.requestKey, /^[a-f0-9]{32}$/);
  assert.equal(v.service.recent.size, 0);
  assert.doesNotMatch(v.file, /Roadmap|Review sprint/);
  await v.ok('bind', { ...ids, taskId: (await v.ok('targets')).tasks[0].id, alias: 'Sample' });
  v.service.forget('view1');
  v.log = [];
  await v.ok('comment', { ...write, body: 'Test another comment' });
  assert.deepEqual(v.log, ['detail', 'confirm', 'comment']);
});

test('comment verification and cancelled confirmation cannot publish, and invalid text never reaches the worker', async () => {
  const { v, write, read } = await commentVisit();
  await read();
  v.log = [];
  for (const body of ['', ' \t', 'a\u0000b', 'a\u202eb', 'a'.repeat(10001), 'see mention://member/' + ACTOR,
    '[@M](mention://member/not-an-id)']) {
    assert.deepEqual(await v.call('comment', { ...write, body }), fail('INVALID_PARAMS'));
  }
  assert.deepEqual(v.log, []);
  v.host.confirm = async () => ({ ok: true, confirmed: false });
  assert.deepEqual(await v.call('comment', write), fail('CANCELLED'));
  v.replies.detail = fail('TIMEOUT');
  assert.deepEqual(await v.call('comment', write), fail('COMMENT_CHECK_FAILED'));
  v.replies.detail = { issue: { ...ITEM, key: 'SAMPLE-94' } };
  assert.deepEqual(await v.call('comment', write), fail('SCOPE_MISMATCH'));
  assert.ok(!v.log.includes('comment'));
});

test('lost comment receipts lock both transports until a fresh discussion is read, with no retry on the read itself', async () => {
  const { v, write, read } = await commentVisit();
  await read();
  let finish;
  v.onConfirm = () => new Promise(resolve => { finish = resolve; });
  v.replies.comment = fail('TIMEOUT');
  const first = v.call('comment', write);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await v.call('comment', write), fail('BUSY'));
  delete v.onConfirm;
  finish();
  assert.deepEqual(await first, fail('COMMENT_UNCERTAIN'));
  assert.deepEqual(await v.call('comment', write), fail('COMMENT_UNCERTAIN'));
  assert.equal(v.log.filter(x => x === 'comment').length, 1);
  await read();
  assert.equal(v.log.filter(x => x === 'comment').length, 1);
  v.replies.comment = { issueId: ISSUE, key: ITEM.key, commentId: ACTOR };
  await v.ok('comment', { ...write, body: 'Reviewed' });
  assert.equal(v.log.filter(x => x === 'comment').length, 2);
});

// ── What new tasks use ──

const CHOSEN = { ...ROUTE, effort: 'high' };
const KNOWN = { models: [{ id: 'local-model', providerId: 'sample', agent: 'codex', name: 'Sample One' }] };
const page = { page: true };

test('a model picked in the page is kept with the name Cindy has for it, and tasks start with it at once', async () => {
  const v = setup();
  await v.enable();
  v.models = () => KNOWN;
  const { task } = await v.ok('taskModel', { route: CHOSEN }, page);
  assert.deepEqual(task, { permission: 'ask', route: CHOSEN, name: 'Sample One' });
  assert.ok(!v.log.includes('pickModel'), 'picked beside its button already');
  v.restart();
  assert.deepEqual((await v.ok('state')).task, task);
  for (let i = 0; i < 2; i++) {
    if (i) await v.ok('unbind', { id: (await v.ok('state')).bindings[0].id });
    v.log = [];
    v.dialogs = [];
    await v.ok('start', await v.prepare());
    assert.deepEqual([v.dialogs.length, v.log.includes('pickModel')], [0, false], 'nothing more is asked');
    assert.deepEqual(v.sends[i].route, CHOSEN);
  }
});

test('only one model on this computer can be kept; a refused one leaves the last', async () => {
  const v = setup();
  await v.enable();
  await v.ok('taskModel', { route: CHOSEN }, page);
  const before = v.file;
  for (const route of [null, {}, 'local-model', { ...CHOSEN, agentDeviceId: 'laptop' }, { ...CHOSEN, modelGroup: 'smart' }, { ...CHOSEN, agentKind: 'other' },
    { ...CHOSEN, model: '' }, { ...CHOSEN, fastMode: 'yes' }, { ...CHOSEN, effort: 'x'.repeat(33) }]) {
    assert.deepEqual(await v.call('taskModel', { route }, page), fail('MODEL_UNVERIFIED'), JSON.stringify(route));
  }
  assert.equal(v.file, before);
  const { task } = await v.ok('taskModel', { route: { ...CHOSEN, model: 'other', secret: 'extra' } }, page);
  assert.deepEqual(task, { permission: 'ask', route: { ...CHOSEN, model: 'other' }, name: 'other' }, 'without a name in Cindy’s list it goes by its own');
  assert.doesNotMatch(v.file, /extra/);
});

test('where the page has no picker the background opens Cindy’s, beginning at what is kept', async () => {
  const v = setup(), begun = [];
  await v.enable();
  const { pickModel } = v.host;
  v.host.pickModel = async (args) => {
    begun.push(args.initial);
    return args.initial?.model === 'gone' ? { ok: false, errorCode: 'INVALID_REQUEST' } : pickModel(args);
  };
  await v.ok('taskModel', {}, page);
  await v.ok('taskModel', {}, page);
  v.service.data.task.route = { ...ROUTE, model: 'gone' };
  assert.deepEqual((await v.ok('taskModel', {}, page)).task.route, ROUTE);
  assert.deepEqual(begun, [undefined, ROUTE, { ...ROUTE, model: 'gone' }, undefined]);
  v.host.pickModel = async () => ({ ok: false, errorCode: 'CANCELLED' });
  const before = v.file;
  assert.deepEqual(await v.call('taskModel', {}, page), fail('CANCELLED'));
  assert.equal(v.file, before);
});

test('a start asks for a model only when none is kept or Cindy says it has that one no more', async () => {
  const gone = { models: [{ ...KNOWN.models[0], id: 'another' }] }, elsewhere = { models: [{ ...KNOWN.models[0], agent: 'claude-code' }, { ...KNOWN.models[0], providerId: 'second' }] };
  for (const [models, asks] of [[() => KNOWN, false], [() => gone, true], [() => elsewhere, true], [() => { throw new Error('offline'); }, false], [() => ({ ok: false }), false]]) {
    const v = setup();
    await v.enable();
    v.models = models;
    await v.ok('taskModel', { route: ROUTE }, page);
    v.log = [];
    await v.ok('start', await v.prepare());
    assert.equal(v.log.includes('pickModel'), asks, String(models));
    assert.equal(v.sends.length, 1);
  }
});

test('the permission of new tasks: full access is agreed to once, the others at once, and a task gets the one kept', async () => {
  const v = setup();
  await v.enable();
  await v.ok('taskModel', { route: ROUTE }, page);
  v.models = () => KNOWN;
  v.dialogs = [];
  assert.equal((await v.ok('taskPermission', { permission: 'auto' }, page)).task.permission, 'auto');
  assert.equal(v.dialogs.length, 0);
  const { confirm } = v.host, before = v.file;
  v.host.confirm = async () => ({ ok: true, confirmed: false });
  assert.deepEqual(await v.call('taskPermission', { permission: 'bypassPermissions' }, page), fail('CANCELLED'));
  assert.equal(v.file, before);
  v.host.confirm = confirm;
  await v.ok('taskPermission', { permission: 'bypassPermissions' }, page);
  await v.ok('taskPermission', { permission: 'bypassPermissions' }, page);
  assert.deepEqual(v.dialogs.map((d) => d.danger), [true]);
  await v.ok('start', await v.prepare());
  assert.equal(v.dialogs.length, 1, 'not asked again at the start');
  assert.equal(v.sends[0].permissionMode, 'bypassPermissions');
  for (const permission of ['full', '', null, undefined]) assert.deepEqual(await v.call('taskPermission', { permission }, page), fail('INVALID_PARAMS'));
});

test('a start is refused when the model or the permission is not the one that was on show', async () => {
  const v = setup();
  await v.enable();
  await v.ok('taskModel', { route: ROUTE }, page);
  const start = await v.prepare();
  for (const shown of [{ route: undefined }, { route: { ...ROUTE, model: 'other' } }, { route: CHOSEN }, { permission: 'auto' }, { permission: undefined }]) {
    assert.deepEqual(await v.call('start', { ...start, ...shown }), fail('TASK_CHANGED'), JSON.stringify(shown));
  }
  assert.equal(v.sends.length, 0);
  assert.equal((await v.ok('state')).bindings.length, 0);
  const { agentKind, ...rest } = ROUTE;
  await v.ok('start', { ...start, route: { ...rest, agentKind } });
});

test('when a chat asks is chosen in the page too, and nobody else may choose any of it', async () => {
  const v = setup();
  await v.enable();
  assert.equal((await v.ok('state')).chat, 'text');
  for (const when of ['none', 'all', 'text']) assert.equal((await v.ok('chatAsk', { when }, page)).chat, when);
  assert.deepEqual(await v.call('chatAsk', { when: 'never' }, page), fail('INVALID_PARAMS'));
  const before = v.file;
  for (const [op, p] of [['chatAsk', { when: 'none' }], ['taskPermission', { permission: 'auto' }], ['taskModel', { route: ROUTE }]]) {
    assert.deepEqual(await v.call(op, p), fail('UNSUPPORTED'), op);
  }
  assert.equal(v.file, before);
});

test('a choice that cannot be read is left out, and the connections and links stay', async () => {
  const v = setup();
  await v.enable();
  await v.connect();
  await v.ok('taskModel', { route: ROUTE }, page);
  const kept = JSON.parse(v.file);
  for (const [bad, task, chat] of [
    [{ task: { ...kept.task, route: { ...ROUTE, agentDeviceId: 'laptop' } } }, { permission: 'ask' }, 'text'],
    [{ task: { ...kept.task, permission: 'root', name: 7 } }, { permission: 'ask', route: ROUTE, name: ROUTE.model }, 'text'],
    [{ task: 'all', chat: 'never' }, { permission: 'ask' }, 'text'],
    [{ task: undefined, chat: undefined }, { permission: 'ask' }, 'text'],
  ]) {
    v.file = JSON.stringify({ ...kept, ...bad });
    v.restart();
    const state = await v.ok('state');
    assert.deepEqual([state.task, state.chat, state.connections.length], [task, chat, 1], JSON.stringify(bad));
  }
});
