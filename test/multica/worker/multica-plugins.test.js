// How the registry merges the features and the variants of the CLI, and what a CLI that spells or lacks a command turns on or off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '../../../plugin/node/multica');
const registry = require(path.join(root, 'features/index.cjs'));
const variants = require(path.join(root, 'variants/index.cjs'));
const official = require(path.join(root, 'variants/official.cjs'));
const labels = require(path.join(root, 'features/labels.cjs'));
const discovery = require(path.join(root, 'cli/discovery.cjs'));
const { createHandler } = require(path.join(root, 'handler.cjs'));
const { build, FILES, FEATURES, CAPABILITIES, ops } = registry;

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const actorId = id(1), workspaceId = id(2), issueId = id(3);
const binary = { directory: '/trusted/sample cli', fingerprint: '5'.repeat(64) };
const scope = { ...binary, api: 'https://api.example.org', profile: 'sample-D', actorId, workspaceId };

// A help tree with every command and flag the official spellings name, each declared
// the way its rule asks, plus the account checks and the root's --workspace-id.
function fullTree(table = registry) {
  const tree = new Map();
  const node = p => {
    const tokens = p ? p.split(' ') : [];
    tokens.forEach((_, i) => {
      const at = tokens.slice(0, i + 1).join(' '), parent = tokens.slice(0, i).join(' ');
      if (!tree.has(parent)) tree.set(parent, { commands: new Set(), flags: new Map() });
      tree.get(parent).commands.add(tokens[i]);
      if (!tree.has(at)) tree.set(at, { commands: new Set(), flags: new Map() });
    });
    if (!tree.has(p)) tree.set(p, { commands: new Set(), flags: new Map() });
    return tree.get(p);
  };
  node('').flags.set('workspace-id', { type: 'string', inherited: false });
  node('auth status');
  for (const use of ['user profile get --output', 'workspace list --output', 'workspace member list --output',
    ...table.FEATURES.flatMap(spec => spec.uses.map(u => Array.isArray(u) ? u[0] : u))]) {
    const [p, name] = use.split(' --');
    const at = node(p);
    if (!name) continue;
    const rule = table.FLAGS[name];
    at.flags.set(name, { type: rule.types[0], inherited: false, json: !!rule.json, calendar: !!rule.calendar });
  }
  return tree;
}

const without = (tree, p) => {
  const copy = new Map(tree);
  const tokens = p.split(' ');
  const parent = copy.get(tokens.slice(0, -1).join(' '));
  copy.set(tokens.slice(0, -1).join(' '), { ...parent, commands: new Set([...parent.commands].filter(c => c !== tokens.at(-1))) });
  for (const key of [...copy.keys()]) if (key === p || key.startsWith(p + ' ')) copy.delete(key);
  return copy;
};
const okRows = tree => new Set(registry.evaluate(tree).rows.filter(row => row.ok).map(row => row.key));

test('each feature file is listed once, in an explicit list', () => {
  const files = fs.readdirSync(path.join(root, 'features')).filter(f => f.endsWith('.cjs') && !['index.cjs', 'support.cjs'].includes(f));
  assert.ok(files.length >= 10);
  for (const file of files) {
    const module = require(path.join(root, 'features', file));
    assert.equal(FILES.filter(listed => listed === module).length, 1, file);
  }
  assert.equal(FILES.length, files.length, 'nothing listed that is not a feature file');
  assert.equal(new Set(FILES).size, FILES.length);
});

test('row keys, capabilities and operation names are unique, and the capabilities keep their stored order', () => {
  assert.equal(new Set(FEATURES.map(row => row.key)).size, FEATURES.length);
  const caps = FEATURES.filter(row => row.cap).map(row => row.cap);
  assert.equal(new Set(caps).size, caps.length);
  const names = FILES.flatMap(file => Object.keys(file.ops || {}));
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(Object.keys(ops).sort(), [...names].sort());
  assert.deepEqual(CAPABILITIES, ['directory', 'reply', 'resolve', 'deleteComment', 'labels', 'assign', 'create', 'cliScan', 'cliRun',
    'subscribe', 'blockers', 'properties', 'description', 'runs', 'rerun', 'cancelRun', 'usage']);
  assert.equal(FEATURES.length, 32);
  assert.throws(() => build([...FILES, { rows: [{ key: 'labels', group: 'edit', uses: ['sample list'] }] }]), /labels/);
  assert.throws(() => build([...FILES, { ops: { subscribe: ops.subscribe } }]), /subscribe/);
  assert.throws(() => build([{ rows: [{ key: 'early', group: 'read', needs: ['detail'], uses: ['sample list'] }] }, ...FILES]), /early/);
  assert.throws(() => build([...FILES, { rows: [{ key: 'other', group: 'edit', cap: 'labels', uses: ['sample list'] }] }]), /capability/);
  assert.throws(() => build([...FILES, { rows: [{ key: 'spelled', group: 'read', uses: [['sample list', 'sample ls']] }] }]), /spelled/);
  assert.throws(() => build([...FILES, { extra: true }]), /extra/);
  assert.throws(() => build([...FILES, { ops: { sample: { ...ops.usage, plan: 'all' } } }]), /sample/);
});

test('two files may name a flag or a usage only with the same rule, so leaving one out loosens nothing', () => {
  const same = build([...FILES, { flags: { 'no-start': { types: ['bool'] } }, positionals: { 'issue get': /^<(?:issue-)?id>$/ } }]);
  assert.deepEqual(same.CAPABILITIES, CAPABILITIES);
  assert.throws(() => build([...FILES, { flags: { 'no-start': { types: ['string'] } } }]), /no-start/);
  assert.throws(() => build([...FILES, { positionals: { 'issue get': /^<id> <more>$/ } }]), /issue get/);
  // Each feature declares the rules it relies on: a table without labels still checks the flags of creation.
  const less = build(FILES.filter(file => file !== labels));
  for (const name of ['title', 'parent', 'due-date', 'no-start']) assert.deepEqual(less.FLAGS[name], registry.FLAGS[name], name);
  assert.equal(less.CAPABILITIES.includes('labels'), false);
  assert.equal(less.POSITIONALS['issue label add'].source, registry.POSITIONALS['issue label add'].source, 'creation adds labels too');
});

test('a CLI missing one command turns off only the features that use it', () => {
  const full = fullTree();
  const all = okRows(full);
  assert.equal(all.size, FEATURES.length, 'the full sample CLI offers every feature');
  const caps = registry.capabilities(full, true);
  assert.ok(CAPABILITIES.every(name => caps[name] === true));
  const users = p => {
    const direct = FEATURES.filter(spec => spec.uses.flat().some(use => use.split(' --')[0] === p)).map(spec => spec.key);
    const out = new Set(direct);
    for (let grew = true; grew;) {
      grew = false;
      for (const spec of FEATURES) if (!out.has(spec.key) && (spec.needs || []).some(need => out.has(need))) { out.add(spec.key); grew = true; }
    }
    return out;
  };
  const account = ['auth status', 'user profile get', 'workspace list', 'workspace member list'];
  for (const p of account) assert.equal(okRows(without(full, p)).size, 0, p);
  const paths = [...new Set(FEATURES.flatMap(spec => spec.uses.map(u => (Array.isArray(u) ? u[0] : u).split(' --')[0])))]
    .filter(p => !account.includes(p));
  assert.ok(paths.length > 30);
  for (const p of paths) {
    const off = [...all].filter(key => !okRows(without(full, p)).has(key));
    assert.deepEqual(off.sort(), [...users(p)].sort(), p);
  }
  // The labels switch alone goes off with one label command; everything else stays on.
  const less = registry.capabilities(without(full, 'issue label add'), true);
  assert.deepEqual(CAPABILITIES.filter(name => !less[name]), ['labels']);
  const row = registry.evaluate(without(full, 'issue label add')).rows.find(r => r.key === 'labels');
  assert.deepEqual(row.missing, ['issue label add']);
});

test('a CLI that only has another spelling of a command still turns its feature on', () => {
  const tree = without(without(fullTree(), 'issue timeline'), 'issue pull-requests');
  for (const [p, alt] of [['issue', 'history'], ['issue', 'prs']]) {
    tree.get(p).commands.add(alt);
    tree.set(p + ' ' + alt, { commands: new Set(), flags: new Map([['output', { type: 'string', inherited: false, json: true }]]) });
  }
  const rows = Object.fromEntries(registry.evaluate(tree).rows.map(row => [row.key, row]));
  assert.deepEqual([rows.activity.ok, rows.activity.uses], [true, ['issue history --output']]);
  assert.deepEqual([rows.pulls.ok, rows.pulls.uses], [true, ['issue prs --output']]);
  assert.deepEqual(registry.usesByPath().get('issue history'), ['activity']);
  // The same CLI read with the official spellings alone lacks both features, and names what is missing.
  const plain = Object.fromEntries(build(FILES, [official]).evaluate(tree).rows.map(row => [row.key, row]));
  assert.deepEqual([plain.activity.ok, plain.activity.missing], [false, ['issue timeline --output']]);
  assert.deepEqual([plain.pulls.ok, plain.pulls.missing], [false, ['issue pull-requests --output']]);
  assert.equal(registry.POSITIONALS['issue history'].source, registry.POSITIONALS['issue timeline'].source);
});

test('a feature with several ways takes the first complete one and names what the preferred one lacks', () => {
  const flag = { type: 'string', inherited: false, json: true };
  const node = (...flags) => ({ commands: new Set(), flags: new Map(flags.map(name => [name, flag])) });
  const row = { key: 'lights', group: 'edit', cap: 'lights', needs: ['detail'], ways: {
    panel: ['sample panel --output', 'sample panel --issue'], lamp: ['sample lamp --output'], candle: ['sample candle'],
  } };
  const table = build([...FILES, { rows: [row, { key: 'glow', group: 'read', needs: ['lights'], uses: ['issue get --output'] }],
    positionals: { 'sample lamp': /^<id>$/ } }]);
  const spec = table.FEATURES.find(x => x.key === 'lights');
  assert.deepEqual([spec.uses, spec.ways.map(way => way.name)], [row.ways.panel, ['panel', 'lamp', 'candle']]);
  assert.deepEqual(registry.everyUse(spec), Object.values(row.ways).flat());
  const base = fullTree();
  const look = commands => {
    const tree = new Map([...base, ...Object.entries(commands)]), { rows, ways } = table.evaluate(tree);
    const { ok, uses, missing } = rows.find(x => x.key === 'lights');
    return { ok, uses, missing, way: ways.lights, cap: table.capabilities(tree, true).lights, glow: rows.find(x => x.key === 'glow').ok };
  };
  const panel = node('output', 'issue'), lamp = node('output'), candle = node();
  assert.deepEqual(look({ 'sample panel': panel, 'sample lamp': lamp }), { ok: true, uses: row.ways.panel, missing: [], way: 'panel', cap: true, glow: true });
  // An incomplete preferred way gives way to the next complete one, in order.
  assert.deepEqual(look({ 'sample panel': node('output'), 'sample lamp': lamp, 'sample candle': candle }),
    { ok: true, uses: row.ways.lamp, missing: [], way: 'lamp', cap: true, glow: true });
  assert.equal(look({ 'sample lamp': node(), 'sample candle': candle }).way, 'candle');
  // Parts of two ways make no way: the table names what the preferred one lacks, and rows that need it are off.
  assert.deepEqual(look({ 'sample panel': node('output'), 'sample lamp': node() }),
    { ok: false, uses: row.ways.panel, missing: ['sample panel --issue'], way: undefined, cap: false, glow: false });
  assert.deepEqual(look({}).missing, row.ways.panel);
  // The way is known from its own commands, also while the row waits for one it needs.
  const bare = table.evaluate(new Map([['sample lamp', lamp]]));
  assert.deepEqual([bare.ways, bare.rows.find(x => x.key === 'lights').ok], [{ lights: 'lamp' }, false]);
  // Every way's commands are known to the command tree, and only the ones not taken are idle.
  for (const p of ['sample panel', 'sample lamp', 'sample candle']) assert.deepEqual(table.usesByPath().get(p), ['lights']);
  const idle = ways => [...table.idlePaths({ rerun: 'run', ...ways })].filter(p => p.startsWith('sample'));
  assert.deepEqual(idle({ lights: 'lamp' }), ['sample panel', 'sample candle']);
  assert.deepEqual(idle({}), ['sample lamp', 'sample candle'], 'without a way the preferred one is asked for');
  assert.ok(table.idlePaths({ rerun: 'assignment' }).has('issue rerun-task') && !table.idlePaths({ rerun: 'assignment' }).has('issue runs'));
  // One way is plain `uses`; a row has one or the other, and each way is a list of its own.
  for (const bad of [{ ways: { only: ['sample panel'] } }, { ways: [['sample panel'], ['sample lamp']] }, { ways: {} }, { ways: null }, {},
    { uses: ['sample panel'], ways: row.ways }, { ways: { panel: ['sample panel'], lamp: [] } }, { ways: { panel: ['sample panel'], Lamp: ['sample lamp'] } },
    { ways: { panel: ['sample panel'], lamp: 'sample lamp' } }, { ways: { panel: ['sample panel'], lamp: ['Sample Lamp'] } }]) {
    assert.throws(() => build([...FILES, { rows: [{ key: 'broken', group: 'edit', ...bad }] }]), /features: bad/, JSON.stringify(bad));
  }
});

test('discovery learns the commands of every way, and one check decides what a usage page allows', () => {
  for (const spec of FEATURES.filter(x => x.cap)) {
    for (const use of registry.everyUse(spec)) assert.ok(discovery.PATHS.includes(use.split(' --')[0]), use);
  }
  for (const p of ['issue rerun-task', 'issue rerun', 'issue update']) assert.ok(discovery.PATHS.includes(p), p);
  const shape = /^<id>$/;
  assert.ok(registry.runnable(['<id>'], false, shape));
  for (const plain of ['<command>', '[command]']) {
    assert.ok(registry.runnable(['<id>', plain], true, shape) && registry.runnable([plain, '<id>'], true, shape), plain);
  }
  for (const [usages, grouped] of [[[], false], [['<id>', '<id>'], false], [['<id>', '<command>'], false], [['<key>'], false], [['<id>'], true],
    [['<command>'], true], [['<command>', '<command>'], true], [['<id>', '<command> <subcommand>'], true], [['<id>', '<command>', '<id>'], true]]) {
    assert.equal(registry.runnable(usages, grouped, shape), false, JSON.stringify([usages, grouped]));
  }
});

test('variants only teach spellings of commands the window reads by the spelling it finds', () => {
  assert.deepEqual(variants.alternatives('issue timeline'), ['issue history']);
  assert.deepEqual(variants.alternatives('issue label add'), []);
  assert.ok(variants.readLeaves.has('history') && variants.readLeaves.has('list'));
  // An operation composes `issue label add` in its official spelling, so no variant may respell it.
  assert.throws(() => build(FILES, [...variants.VARIANTS, { spellings: { 'issue label add': ['issue label attach'] } }]), /issue label add/);
  assert.throws(() => variants.merge([{ spellings: { 'issue timeline': ['issue log'] }, extra: [] }]), /extra/);
  assert.throws(() => variants.merge([{ spellings: { 'issue timeline': ['issue log'], 'issue pull-requests': ['issue log'] } }]), /issue log/);
  assert.throws(() => variants.merge([{ spellings: { 'issue timeline': ['issue history'], 'issue history': ['issue log'] } }]), /issue history/);
  assert.throws(() => variants.merge([{ readLeaves: ['Not A Leaf'] }]), /leaf/);
});

test('an operation left out of the registry is unsupported, before any command', async () => {
  const calls = [];
  const handler = createHandler({
    features: build(FILES.filter(file => file !== labels)),
    inspectProgram: async () => { calls.push('inspect'); return { executable: binary.directory + '/multica', fingerprint: binary.fingerprint, verify: async () => {} }; },
    runProgram: async call => { calls.push(call); return { code: 1, stdout: '', stderr: 'unknown command' }; },
  });
  const request = { ...scope, issueId, key: 'LAB-12', add: [id(20)], remove: [] };
  assert.deepEqual(await handler('multica/labels', request), { ok: false, error: 'UNSUPPORTED' });
  assert.deepEqual(calls, []);
  // The worker's own table serves it; the smaller one still serves and checks every other operation.
  const served = createHandler({ runProgram: async () => ({ code: 1, stdout: '', stderr: '' }) });
  assert.deepEqual(await served('multica/labels', { ...request, add: ['not an id'] }), { ok: false, error: 'INVALID_PARAMS' });
  assert.deepEqual(await handler('multica/subscribe', { ...scope, issueId, key: 'LAB-12', action: 'watch' }), { ok: false, error: 'INVALID_PARAMS' });
  assert.deepEqual(calls, []);
  assert.throws(() => createHandler({ runProgram: async () => ({}), features: build([...FILES, { ops: { list: ops.usage } }]) }), /list/);
});

test('a self-hosted spelling is read end to end: the activity section uses the command the CLI has', async () => {
  const docs = {
    '': 'USAGE\n  multica <command> [flags]\nCOMMANDS\n  auth:  Sign in\n  user:  You\n  workspace:  Spaces\n  issue:  Issues\n' +
      'FLAGS\n      --profile string   Profile\n      --workspace-id string   Workspace',
    auth: 'USAGE\n  multica auth <command>\nCOMMANDS\n  status:  Status', 'auth status': 'USAGE\n  multica auth status',
    user: 'USAGE\n  multica user <command>\nCOMMANDS\n  profile:  Profile', 'user profile': 'USAGE\n  multica user profile <command>\nCOMMANDS\n  get:  Get',
    'user profile get': 'USAGE\n  multica user profile get [flags]\nFLAGS\n      --output string   Format (json)',
    workspace: 'USAGE\n  multica workspace <command>\nCOMMANDS\n  list:  List\n  member:  Members',
    'workspace list': 'USAGE\n  multica workspace list [flags]\nFLAGS\n      --output string   Format (json)',
    'workspace member': 'USAGE\n  multica workspace member <command>\nCOMMANDS\n  list:  List',
    'workspace member list': 'USAGE\n  multica workspace member list [flags]\nFLAGS\n      --output string   Format (json)',
    issue: 'USAGE\n  multica issue <command>\nCOMMANDS\n  get:  Get\n  history:  What happened',
    'issue get': 'USAGE\n  multica issue get <id> [flags]\nFLAGS\n      --output string   Format (json)',
    'issue history': 'USAGE\n  multica issue history <issue-id> [flags]\nFLAGS\n      --output string   Format (json)',
  };
  const ticket = { id: issueId, workspace_id: workspaceId, identifier: 'LAB-12', number: 12, title: 'Sample', updated_at: '2026-05-01T00:00:00Z' };
  const replies = {
    'auth status': { code: 0, stdout: 'Server: https://api.example.org\nUser: Sam\nToken: sample', stderr: '' },
    'user profile get': { code: 0, stdout: JSON.stringify({ id: actorId, name: 'Sam' }), stderr: '' },
    'workspace list': { code: 0, stdout: JSON.stringify([{ id: workspaceId, name: 'Lab' }]), stderr: '' },
    'workspace member list': { code: 0, stdout: JSON.stringify([{ user_id: actorId, name: 'Sam' }]), stderr: '' },
    'issue get': { code: 0, stdout: JSON.stringify(ticket), stderr: '' },
    'issue history': { code: 0, stdout: JSON.stringify([{ type: 'activity', action: 'status_changed', actor_type: 'member', actor_id: actorId,
      created_at: '2026-05-01T00:00:00Z', details: { from: 'todo', to: 'done' } }]), stderr: '' },
  };
  const online = [];
  const handler = createHandler({
    inspectProgram: async () => ({ executable: binary.directory + '/multica', fingerprint: binary.fingerprint, verify: async () => {} }),
    runProgram: async ({ args, api }) => {
      if (!api) return docs[args.slice(0, -1).join(' ')] !== undefined ? { code: 0, stdout: docs[args.slice(0, -1).join(' ')], stderr: '' } :
        { code: 1, stdout: '', stderr: 'unknown command' };
      const rest = args.slice(args.indexOf('--workspace-id') >= 0 ? args.indexOf('--workspace-id') + 2 : 2).join(' ');
      online.push(rest);
      return replies[Object.keys(replies).find(name => rest.startsWith(name))];
    },
  });
  const detail = await handler('multica/detail', { ...scope, issueId, comments: false });
  assert.equal(detail.ok, true);
  const section = await handler('multica/section', { ...scope, issueId, section: 'activity' });
  assert.equal(section.ok, true);
  assert.deepEqual(section.rows.map(row => [row.action, row.before, row.after]), [['status_changed', 'todo', 'done']]);
  assert.equal(online.at(-1), 'issue history ' + issueId + ' --output json');
  assert.equal(online.some(call => call.startsWith('issue timeline')), false);
});
