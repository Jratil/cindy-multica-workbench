// What a newer build of the connected CLI changed: the reply of `cliScan` tells it until the page says that the
// owner has seen it, and the state says that there is something to tell. The host, the worker and every command are
// made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MulticaService } from '../../../src/multica/service/service.js';
import { MulticaRouter } from '../../../src/multica/shared/channel.js';
import { readRecord, scan as scanOf, standIn } from '../../../scripts/cli-facts.mjs';
import cliScan from '../../../plugin/node/multica/cli/scan.cjs';

const uuid = n => '0b0b0b0b-0000-4000-8000-' + String(n).padStart(12, '0');
const fail = error => ({ ok: false, error });
const print = letter => letter.repeat(64);
const PLACE = '~/.multica/bin/multica';

// One node per command, written with its options; groups above it are filled in. `!` marks one without a help page.
// `lamp` has a page of its own, so the scan names its options.
function nodes(...commands) {
  const all = new Map();
  for (const raw of commands) {
    const [path, ...flags] = raw.replace('!', '').split(' --'), words = path.split(' '), place = words[0] === 'lamp' ? 'machines' : 'commands';
    words.forEach((_, i) => {
      const name = words.slice(0, i + 1).join(' '), leaf = i === words.length - 1 && !raw.endsWith('!');
      if (!all.has(name) || leaf) all.set(name, { path: name, summary: '', leaf, kind: leaf ? 'change' : 'blocked', place, ...(leaf && place === 'machines' && { flags }) });
    });
  }
  return [...all.values()];
}

function setup() {
  const connection = (n, build) => ({ id: String(n).repeat(32), name: 'Board ' + n, web: 'https://board.example.test', api: 'https://api.example.test', profile: null, user: '阿杏',
    workspace: '小岛 ' + n, directory: '/sample/.multica/bin', fingerprint: print(build), actorId: uuid(1), workspaceId: uuid(n), capabilities: { list: true, cliScan: true, cliRun: true } });
  const v = { now: 1000, files: {}, scans: 0, builds: {}, broken: false, lag: 0 };
  const data = { version: 1, enabled: true, active: '1'.repeat(32), connections: [connection(1, 'a'), connection(2, 'a')], bindings: [], protectedIds: [] };
  const host = {
    fs: async ({ op, path, content }) => {
      for (let i = 0; i < v.lag; i++) await new Promise(resolve => setImmediate(resolve));
      if (op === 'read') return v.files[path] === undefined ? { ok: false, errorCode: 'NOT_FOUND' } : { ok: true, content: v.files[path] };
      if (v.broken) return { ok: false };
      v.files[path] = content;
      return { ok: true };
    },
    node: { request: async ({ method, params }) => {
      assert.equal(method, 'multica/cliScan');
      v.scans++;
      await v.held;
      const build = v.builds[params.fingerprint[0]];
      return { ok: true, result: { ok: true, fingerprint: params.fingerprint, partial: false, features: [], capabilities: { cliScan: true, cliRun: true }, location: PLACE, ...build } };
    } },
  };
  const start = () => {
    v.files['multica.json'] = JSON.stringify(data);
    v.service = new MulticaService({ host, now: () => v.now++ });
  };
  // Another build replaced the program, and these connections were checked again.
  v.update = (build, ...connections) => {
    for (const n of connections.length ? connections : [1]) data.connections[n - 1].fingerprint = print(build);
    start();
  };
  v.use = n => { data.active = String(n).repeat(32); start(); };
  v.place = directory => { data.connections[0].directory = directory; };
  v.send = (op, payload = {}, source = {}) => v.service.run(op, payload, { viewId: 'page', live: () => true, page: true, ...source });
  v.run = (op, payload, source) => v.send(op, { connectionId: data.active, ...payload }, source);
  v.news = async (op = 'state', payload, source) => {
    const reply = await v.send(op, payload, source);
    assert.equal(reply.ok, true, reply.error);
    return reply.news;
  };
  v.changes = async payload => {
    const reply = await v.run('cliScan', payload);
    assert.equal(reply.ok, true, reply.error);
    return reply.changes;
  };
  v.seen = () => v.run('cliSeen');
  start();
  return v;
}
const build = (version, ...paths) => ({ version, nodes: nodes(...paths) });
const told = (from, to, added, removed, changed = []) => ({ from, to, changed, removed,
  added: added.map(path => ({ path, kind: 'change', place: path.startsWith('lamp ') ? 'machines' : 'commands' })) });

test('a newer build tells which commands it has more and fewer, on every reply and after a restart, until the owner has seen it', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on', 'lamp off', 'shelf');
  assert.equal(await v.changes(), undefined, 'a program met for the first time has nothing to tell');
  v.update('b');
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint', 'shelf', 'shelf dust');
  const expected = told('1.0.0', '1.1.0', ['lamp tint', 'shelf dust'], ['lamp off']);
  assert.deepEqual(await v.changes(), expected);
  assert.deepEqual(await v.changes(), expected);
  assert.deepEqual(await v.changes({ refresh: true }), expected);
  v.update('b');
  assert.deepEqual(await v.changes(), expected);
  assert.equal(v.scans, 3, 'the stored scan answers, nothing is scanned unasked');
  assert.deepEqual(await v.seen(), { ok: true });
  assert.equal(await v.changes(), undefined);
  v.update('b');
  assert.equal(await v.changes(), undefined);
  assert.equal(v.scans, 3);
  // Names of commands only: no address, no name and no folder of this computer.
  assert.doesNotMatch(v.files['multica-cli.json'], /example\.test|sample|阿杏|小岛|Board/);
});

test('updates nobody has looked at add up, and one that brings nothing new is not told', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on');
  await v.changes();
  v.update('b');
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint');
  await v.changes();
  v.update('c');
  v.builds.c = build('1.2.0', 'lamp on', 'lamp tint', 'lamp dim');
  assert.deepEqual(await v.changes(), told('1.0.0', '1.2.0', ['lamp tint', 'lamp dim'], []));
  await v.seen();
  v.update('d');
  v.builds.d = build('1.2.1', 'lamp on', 'lamp tint', 'lamp dim');
  assert.equal(await v.changes(), undefined);
  v.update('e');
  v.builds.e = build('1.3.0', 'lamp on', 'lamp dim');
  assert.deepEqual(await v.changes(), told('1.2.1', '1.3.0', [], ['lamp tint']), 'the quiet build is the one before');
});

test('a partial scan never says that a command is gone, and tells the rest once a whole one was made', async () => {
  const v = setup();
  // The first scan stops early: nothing can be compared with it.
  v.builds.a = { ...build('1.0.0', 'lamp on'), partial: true };
  assert.equal(await v.changes(), undefined);
  assert.deepEqual(await v.seen(), { ok: true });
  v.builds.a = build('1.0.0', 'lamp on', 'shelf dust');
  assert.equal(await v.changes({ refresh: true }), undefined, 'what the first one missed is not new');
  v.update('b');
  // Read: lamp. Listed but not read: shelf, which is neither a command nor a new one.
  v.builds.b = { ...build('1.1.0', 'lamp on', 'lamp tint'), partial: true };
  v.builds.b.nodes.push({ path: 'wall', summary: '', leaf: false, kind: 'blocked', place: 'commands' });
  assert.deepEqual(await v.changes(), told('1.0.0', '1.1.0', ['lamp tint'], []));
  await v.seen();
  assert.equal(await v.changes(), undefined);
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint', 'wall paint');
  assert.deepEqual(await v.changes({ refresh: true }), told('1.0.0', '1.1.0', ['wall paint'], ['shelf dust']));
  await v.seen();
  assert.equal(await v.changes({ refresh: true }), undefined);
});

test('a command with a page of its own tells which options it got and lost, the others tell nothing', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on --tint --warm', 'lamp off --slow', 'lamp dim', 'shelf dust');
  await v.changes();
  v.update('b');
  v.builds.b = build('1.1.0', 'lamp on --tint --glow --for', 'lamp off --slow', 'lamp dim --by', 'shelf dust --gently', 'lamp blink --fast');
  const row = (path, added, removed) => ({ path, place: 'machines', added, removed });
  const expected = told('1.0.0', '1.1.0', ['lamp blink'], [], [row('lamp on', ['glow', 'for'], ['warm']), row('lamp dim', ['by'], [])]);
  assert.deepEqual(await v.changes(), expected);
  v.update('b');
  const reply = await v.run('cliScan');
  assert.deepEqual(reply.changes, expected, 'also from the file');
  assert.deepEqual(reply.nodes.filter(n => n.flags), [], 'the page gets what changed, not all of them');
  await v.seen();
  assert.equal(await v.changes(), undefined);
  // Options in another order are the same options. A scan that had no room for them says nothing about them, and
  // neither does the next one, which has nothing to compare with.
  v.update('c');
  v.builds.c = build('1.2.0', 'lamp on --for --glow --tint', 'lamp off --slow', 'lamp dim --by', 'shelf dust', 'lamp blink --fast');
  assert.equal(await v.changes(), undefined);
  v.update('d');
  v.builds.d = { ...v.builds.c, version: '1.3.0', nodes: v.builds.c.nodes.map(({ flags, ...node }) => node) };
  assert.equal(await v.changes(), undefined);
  v.update('e');
  v.builds.e = build('1.4.0', 'lamp on', 'lamp off', 'lamp dim', 'shelf dust', 'lamp blink');
  assert.equal(await v.changes(), undefined);
});

test('a group that is a command as well is compared like one, and an option of a command a partial scan read is told', async () => {
  const v = setup();
  // `lamp` alone lists the lamps, and takes an option for it.
  const own = (nodes, flags) => nodes.map(n => (n.path === 'lamp' ? { ...n, flags } : n));
  v.builds.a = build('1.0.0', 'lamp on', 'lamp off --slow');
  v.builds.a.nodes = own(v.builds.a.nodes, ['room']);
  await v.changes();
  v.update('b');
  v.builds.b = { ...build('1.1.0', 'lamp on --tint'), partial: true };
  v.builds.b.nodes = own(v.builds.b.nodes, ['room', 'all']);
  const row = (path, added, removed) => ({ path, place: 'machines', added, removed });
  assert.deepEqual(await v.changes(), told('1.0.0', '1.1.0', [], [], [row('lamp', ['all'], []), row('lamp on', ['tint'], [])]));
  await v.seen();
  // What the partial scan did not reach is kept, and compared once a whole scan was made.
  assert.deepEqual(JSON.parse(v.files['multica-cli.json']).seen[0].commands, { lamp: ['room', 'all'], 'lamp on': ['tint'], 'lamp off': ['slow'] });
  v.builds.b = build('1.1.0', 'lamp on --tint', 'lamp off');
  v.builds.b.nodes = own(v.builds.b.nodes, ['room', 'all']);
  assert.deepEqual(await v.changes({ refresh: true }), told('1.0.0', '1.1.0', [], [], [row('lamp off', [], ['slow'])]));
});

test('a command without a help page counts as one, and what may lie below it is never said to be gone', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on', 'shelf dust', 'shelf dust gently');
  await v.changes();
  v.update('b');
  v.builds.b = { ...build('1.1.0', 'lamp on', 'lamp tint', 'shelf!', 'relay!'), unreadable: ['shelf', 'relay'] };
  const expected = told('1.0.0', '1.1.0', ['lamp tint'], []);
  expected.added.push({ path: 'relay', kind: 'blocked', place: 'none' });
  assert.deepEqual(await v.changes(), expected, 'there is no form without help');
});

test('a command that is not offered here is named beside the news, and is none by itself', async () => {
  const v = setup();
  const made = (version, ...paths) => ({ version, nodes: nodes(...paths).map(n => (n.path.startsWith('engine ') ? { ...n, kind: 'blocked', place: 'none', why: 'processes' } : n)) });
  v.builds.a = made('1.0.0', 'lamp on', 'engine start', 'engine stop');
  await v.changes();
  v.update('b');
  // One came, one went: neither could be used here.
  v.builds.b = made('1.1.0', 'lamp on', 'engine start', 'engine tune');
  assert.equal(await v.changes(), undefined);
  v.update('c');
  v.builds.c = made('1.2.0', 'lamp on', 'lamp tint', 'engine tune', 'engine wash');
  const expected = told('1.1.0', '1.2.0', ['lamp tint'], []);
  expected.added.push({ path: 'engine wash', kind: 'blocked', place: 'none' });
  assert.deepEqual(await v.changes(), expected);
});

test('one program is compared, whichever connection uses it: another place is another program, a version folder is not', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on');
  await v.changes();
  v.use(2);
  assert.equal(await v.changes(), undefined);
  // Both connections were checked again after the update; what was seen in one is not told in the other.
  v.update('b', 1, 2);
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint');
  assert.deepEqual(await v.changes(), told('1.0.0', '1.1.0', ['lamp tint'], []));
  await v.seen();
  v.use(1);
  assert.equal(await v.changes(), undefined);
  // A connection nobody has checked since still shows its old scan. That is no step back.
  v.update('a', 2);
  v.use(2);
  assert.equal(await v.changes(), undefined);
  assert.deepEqual(await v.seen(), { ok: true });
  v.use(1);
  assert.equal(await v.changes(), undefined);
  v.use(2);
  // A program elsewhere has a list of its own.
  v.update('c', 2);
  v.builds.c = { ...build('7.0.0', 'shelf dust'), location: '/opt/shop/multica' };
  assert.equal(await v.changes(), undefined);
  v.update('d', 2);
  v.builds.d = { ...build('2.0.0', 'lamp on'), location: '/opt/store/multica/2.0.0_1/bin/multica' };
  await v.changes();
  v.update('e', 2);
  v.builds.e = { ...build('2.1.0', 'lamp on', 'lamp dim'), location: '/opt/store/multica/2.1.0/bin/multica' };
  assert.deepEqual(await v.changes(), told('2.0.0', '2.1.0', ['lamp dim'], []));
  // Without a place there is nothing to compare with.
  v.update('f', 2);
  v.builds.f = { ...build('3.0.0', 'lamp glow'), location: undefined };
  assert.equal(await v.changes(), undefined);
  assert.deepEqual(JSON.parse(v.files['multica-cli.json']).seen.map(row => row.program), ['/opt/store/multica/*/bin/multica', '/opt/shop/multica', PLACE]);
});

test('the state tells the page that there is news: an update nobody has scanned yet, and changes nobody has looked at', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on');
  assert.equal(await v.news(), undefined, 'a program that was never scanned');
  await v.changes();
  assert.equal(await v.news(), undefined);
  v.update('b');
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint');
  assert.equal(await v.news('state', {}, { page: undefined }), undefined, 'nobody but the page asks');
  assert.equal(await v.news(), true);
  assert.equal(v.scans, 1, 'the program is not started for it');
  await v.changes();
  assert.equal(await v.news(), true);
  v.update('b');
  assert.equal(await v.news(), true, 'also after a restart');
  await v.seen();
  // Other replies with the state, like this one, do not look again: they tell what is known.
  const told = () => v.news('toggle', { enabled: true });
  assert.deepEqual([await told(), await v.news()], [undefined, undefined]);
  // An update that brought nothing new is news only until it was scanned.
  v.update('c');
  v.builds.c = build('1.1.1', 'lamp on', 'lamp tint');
  assert.deepEqual([await v.news(), await told()], [true, true]);
  await v.changes();
  assert.deepEqual([await told(), await v.news()], [undefined, undefined]);
  // The other connection was not checked since: it stands at an older build, which is nothing new.
  v.use(2);
  assert.equal(await v.news(), undefined);
  v.use(1);
  v.update('d');
  assert.equal(await v.news(), true);
  assert.equal(await v.news('select', { id: '2'.repeat(32) }), undefined);
  assert.equal(await v.news('select', { id: '1'.repeat(32) }), true);
  assert.equal(await v.news('toggle', { enabled: false }), undefined);
  assert.equal(await v.news('toggle', { enabled: true }), true);
});

test('a program in a folder of its version, or named in full, is found again for the news', async () => {
  const v = setup();
  for (const [directory, location, same] of [
    ['/sample/home/.multica/bin', PLACE, true], ['/sample/bin/', '/sample/bin/multica', true], ['/other/bin', '/sample/bin/multica', false],
    ['/opt/store/multica/2.1.0/bin', '/opt/store/multica/2.0.0/bin/multica', true], ['/other/multica/bin', PLACE, false],
  ]) {
    v.files = {};
    v.place(directory);
    v.builds.a = { ...build('1.0.0', 'lamp on'), location };
    v.update('a');
    await v.changes();
    v.update('b');
    assert.equal(await v.news() === true, same, directory);
  }
});

test('the reason, the day of the update and the options reach the service in checked shapes', async () => {
  const v = setup();
  const scan = async (more, node = {}) => {
    v.builds.a = { ...build('1.0.0', 'lamp on', 'engine start'), ...more };
    Object.assign(v.builds.a.nodes.at(-1), node);
    const reply = await v.run('cliScan', { refresh: true });
    return reply.ok ? [reply.installed, reply.nodes.at(-1).why] : reply;
  };
  assert.deepEqual(await scan({ installed: 500 }, { place: 'none', why: 'files' }), [500, 'files']);
  for (const installed of [0, -1, 1.5, '500', null]) assert.deepEqual(await scan({ installed }, { why: 'no reason' }), [undefined, undefined]);
  for (const flags of ['tint', ['--tint'], [7], Array(201).fill('tint')]) assert.deepEqual(await scan({}, { flags }), fail('SCHEMA_UNKNOWN'));
});

test('only the page records it, for a scan it has shown, and the list stays when it cannot be stored', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on');
  assert.deepEqual(await v.seen(), fail('STALE'), 'no scan was shown');
  await v.changes();
  v.update('b');
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint');
  const expected = await v.changes();
  assert.equal(expected.added.length, 1);
  assert.deepEqual(await v.run('cliSeen', {}, { viewId: '@board:' + 'c'.repeat(32), page: undefined }), fail('UNSUPPORTED'));
  assert.deepEqual(await v.run('cliSeen', { path: 'lamp tint' }), fail('INVALID_PARAMS'));
  assert.deepEqual(await v.run('cliSeen', { connectionId: '2'.repeat(32) }), fail('STALE'));
  v.broken = true;
  assert.deepEqual(await v.seen(), fail('STORE_FAILED'));
  v.broken = false;
  assert.deepEqual(await v.changes(), expected);
  // An entry nobody can read is like none: the program is met anew.
  const stored = JSON.parse(v.files['multica-cli.json']);
  assert.deepEqual(stored.seen[0].commands, { 'lamp on': [] });
  for (const commands of [{ 'lamp --on': null }, { 'lamp on': ['--tint'] }, { 'lamp on': 'tint' }, ['lamp on'], null]) {
    v.files['multica-cli.json'] = JSON.stringify({ ...stored, seen: [{ ...stored.seen[0], commands }] });
    assert.equal(await v.changes(), undefined);
  }
});

test('the note is taken while the board is read, and ends no read', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on');
  await v.changes();
  v.update('b');
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint');
  await v.changes();
  const router = new MulticaRouter(v.service, () => true), base = { viewId: 'page', nonce: 'c0'.repeat(16) };
  let seq = 0, go;
  const ask = (op, payload) => router.handle({ ...base, op, seq: ++seq, payload: { connectionId: '1'.repeat(32), ...payload } }, 'app', 'call');
  await router.handle({ ...base, op: 'begin' }, 'app');
  v.held = new Promise(resolve => { go = resolve; });
  const scan = ask('cliScan', { refresh: true });
  assert.deepEqual(await ask('cliSeen'), { ok: true });
  go();
  const reply = await scan;
  assert.deepEqual([reply.ok, reply.changes], [true, undefined]);
});

test('scans of another version of the file are made again, and what the owner has seen stays', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on');
  await v.changes();
  v.update('b');
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint');
  const expected = await v.changes();
  assert.equal(v.scans, 2);
  v.files['multica-cli.json'] = JSON.stringify({ ...JSON.parse(v.files['multica-cli.json']), version: 1 });
  v.update('b');
  assert.deepEqual(await v.changes(), expected);
  assert.equal(v.scans, 3);
  await v.seen();
  v.files['multica-cli.json'] = JSON.stringify({ ...JSON.parse(v.files['multica-cli.json']), version: 1 });
  v.update('b');
  assert.equal(await v.news(), undefined, 'the build that was seen is no news without its scan');
});

test('a scan and a click that end together are both kept', async () => {
  const v = setup();
  v.builds.a = build('1.0.0', 'lamp on');
  await v.changes();
  v.update('b');
  v.builds.b = build('1.1.0', 'lamp on', 'lamp tint');
  await v.changes();
  const { scannedAt } = JSON.parse(v.files['multica-cli.json']).scans[0];
  v.lag = 5;
  const [scan, seen] = await Promise.all([v.run('cliScan', { refresh: true }), v.seen()]);
  assert.deepEqual([scan.ok, seen.ok], [true, true]);
  const stored = JSON.parse(v.files['multica-cli.json']);
  assert.equal(stored.scans[0].scannedAt > scannedAt, true);
  assert.equal(stored.seen[0].version, '1.1.0');
});

test('a whole scan by the worker goes through: the places of both sides are the same', async () => {
  const recorded = readRecord(), v = setup();
  const older = structuredClone(recorded);
  older.version = '0.1.0';
  for (const name of Object.keys(older.commands)) if (/^(?:doc|app)\b|^squad export$|^project activity$/.test(name)) delete older.commands[name];
  // The older build also lacks an option of a command with a page, one of a command without, and one no page can pass.
  for (const [name, flag] of [['issue create', 'priority'], ['issue create', 'attachment'], ['daemon start', 'foreground']]) delete older.commands[name].flags[flag];
  v.builds.a = cliScan.scanResult(await scanOf(standIn(older)));
  v.builds.b = cliScan.scanResult(await scanOf(standIn(recorded)));
  await v.changes();
  v.update('b');
  const { nodes: all, changes } = await v.run('cliScan');
  assert.deepEqual(all.filter(n => !n.place || (n.place === 'none') !== !!n.why).map(n => n.path), []);
  assert.deepEqual([changes.from, changes.to, changes.removed], ['0.1.0', recorded.version, []]);
  assert.deepEqual(changes.changed, [{ path: 'issue create', place: 'issues', added: ['priority'], removed: [] }]);
  const places = Object.fromEntries(changes.added.map(x => [x.path, x.place]));
  assert.deepEqual([places['doc create'], places['doc folder list'], places['app feishu'], places['squad export'], places['project activity'], places.doc],
    ['docs', 'docs', 'none', 'none', 'projects', undefined]);
});
