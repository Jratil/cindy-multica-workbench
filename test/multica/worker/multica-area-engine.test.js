// The engine behind the areas, on one that nobody has: the lamps of a workspace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import areas from '../../../plugin/node/multica/areas/index.cjs';
import support from '../../../plugin/node/multica/areas/support.cjs';
import runs from '../../../plugin/node/multica/areas/engine/run.cjs';
import isolation from '../../../plugin/node/shared/isolation.cjs';
import { limits } from '../../../plugin/node/system/index.cjs';
import { stand, said, id, OUT, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import * as help from './fixtures/area-help.js';

const require = createRequire(import.meta.url);
const { idOf, line, prose, texts, rowsOf } = support;
const [LAMP, SECOND, AGENT, SQUAD, PROJECT, ROOM, BULB] = [id(10), id(11), id(20), id(21), id(22), id(23), id(24)];
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });

const lamp = (x, names) => idOf(x.id) && { id: idOf(x.id), name: line(x.name), owner: names.person(x.owner_type, x.owner_id) };
const FIELDS = {
  name: { flag: 'name', kind: 'line', max: 20 }, note: { flag: 'note', kind: 'text', clear: true }, room: { flag: 'room-id', kind: 'id', clear: 'clear-room' },
  parts: { flag: 'part-ids', kind: 'ids', clear: true }, keeper: { flag: 'keeper-id', type: 'keeper-type', kind: 'person', of: ['agent', 'member'] },
  maker: { flag: { agent: 'agent', squad: 'squad-id' }, kind: 'person' }, friends: { flag: 'friend', kind: 'people', of: ['member'] },
  since: { flag: 'since', kind: 'date', clear: true }, watts: { flag: 'watts', kind: 'number', min: 1, max: 60 }, on: { flag: 'on', kind: 'bool' },
  shape: { flag: 'shape', kind: 'choice', values: { round: 'ROUND', square: 'SQUARE' } }, tint: { flag: 'tint', kind: 'color' },
  shop: { flag: 'shop', kind: 'url' }, marks: { flag: 'mark', kind: 'lines' },
  light: { kind: 'choice', values: { off: { mode: 'off' }, all: { mode: 'shared', everybody: true } } },
};
const LAMPS = {
  key: 'lamps', groups: ['lamp'], skip: ['lamp paint'],
  reads: {
    list: { run: ['lamp', 'list'], options: { limit: 4, 'with-old': true, sort: 'name' }, names: ['agents', 'squads', 'projects'],
      rows: answer => rowsOf(answer, 'lamps'), row: (x, names) => { const out = lamp(x, names); return out && x.project_id ? { ...out, project: names.project(x.project_id) } : out; } },
    open: { run: ['lamp', 'get', '{id}'], known: ['workspace_id'], row: (x, names) => ({ ...lamp(x, names), ...texts({ note: x.note }) }) },
    find: { run: ['lamp', 'search', '{query}'], rows: answer => rowsOf(answer, 'lamps'), row: x => ({ name: line(x.name) }) },
    glow: { run: ['lamp', 'glow', '{id}', '{sub}'], days: 'days', rows: answer => rowsOf(answer, 'days'), row: x => ({ hours: x.hours }) },
    near: { run: ['lamp', 'list'], options: { 'room-id': '{id}', limit: 4 }, rows: answer => rowsOf(answer, 'lamps'), row: lamp },
    bulb: { run: ['lamp', 'bulbs', '{id}'], sub: 'uuid', pick: (answer, { sub }) => rowsOf(answer, 'bulbs').find(x => x.id === sub), row: x => ({ id: idOf(x.id), kind: line(x.kind) }) },
    room: { run: ['lamp', 'list'], id: 'any', pick: (answer, { id }) => rowsOf(answer, 'lamps').find(x => x.room === id), row: x => ({ id: x.room, name: line(x.name) }) },
  },
  acts: {
    create: { run: ['lamp', 'create'], makes: true, gives: 'open', fields: { name: { ...FIELDS.name, required: true } } },
    update: { run: ['lamp', 'update', '{id}'], some: true, gives: 'open', known: ['legacy-name'], fields: FIELDS },
    rename: { run: ['lamp', 'rename', '{id}'], fields: { name: { place: true, kind: 'line', clear: true, max: 20 }, times: { place: true, kind: 'number', clear: 'none' } } },
    swap: { run: ['lamp', 'swap', '{id}', '{sub}'], after: 'list', wakes: true },
    tune: { run: ['lamp', 'tune', '{id}'], fields: { mood: { place: true, kind: 'choice', values: { calm: 'CALM', bright: 'BRIGHT' }, required: true } } },
    hang: { run: ['lamp', 'hang'], makes: answer => answer.lamp?.id, after: 'open' },
    screwIn: { run: ['lamp', 'screw', '{id}'], options: { 'room-id': '{id}' }, makes: true, gives: 'bulb' },
    remove: { run: ['lamp', 'delete', '{id}'], danger: true, options: { yes: true } },
    blink: { run: ['lamp', 'blink', '{id}'], nothing: /^lamp did not blink\b[^\n]*/m, note: answer => 'Blinked ' + answer.times },
  },
};
const JSON_OUT = OUT, SET = ['name string   New name', 'note string   New note', 'room-id string   Room', 'clear-room   No room', 'part-ids strings   Parts',
  'keeper-id string   Who keeps it', 'keeper-type string   agent or member', 'agent string   Made by an agent', 'squad-id string   Made by a squad', 'friend strings   Friends',
  'since string   Since when', 'watts int32   Power', 'on   Switched on', 'shape string   ROUND or SQUARE', 'tint string   Tint', 'shop string   Shop', 'mark strings   Marks',
  'mode string   off or shared', 'everybody   For everybody', 'legacy-name string   An older word for the name'];
const COMMANDS = {
  'lamp list': ['', 'List lamps', 'limit int   How many', 'with-old   Old ones too', 'room-id string   Only in this room', JSON_OUT],
  'lamp bulbs': ['<lamp-id>', 'List bulbs of a lamp', JSON_OUT],
  'lamp tune': ['<lamp-id> <CALM|BRIGHT>', 'Tune a lamp', JSON_OUT],
  'lamp hang': ['', 'Hang a lamp', JSON_OUT],
  'lamp screw': ['<lamp-id>', 'Screw a bulb in', 'room-id string   Where', JSON_OUT],
  'lamp get': ['<lamp-id>', 'Get a lamp', JSON_OUT],
  'lamp search': ['<query>', 'Search lamps', JSON_OUT],
  'lamp glow': ['<lamp-id> <bulb-id>', 'Get hours', 'days int   How many days', JSON_OUT],
  'lamp create': ['', 'Create a lamp', 'name string   Name (required)', JSON_OUT],
  'lamp update': ['<lamp-id>', 'Update a lamp', ...SET, JSON_OUT],
  'lamp rename': ['<lamp-id> <name> <times|none>', 'Rename a lamp', JSON_OUT],
  'lamp swap': ['<lamp-id> <other-id>', 'Swap two lamps'],
  'lamp delete': ['<lamp-id>', 'Delete a lamp', 'yes   Do not ask', JSON_OUT],
  'lamp blink': ['<lamp-id>', 'Blink a lamp', JSON_OUT],
  'agent list': ['', 'List agents', JSON_OUT], 'squad list': ['', 'List squads', JSON_OUT], 'project list': ['', 'List projects', JSON_OUT],
};
const row = (n, more = {}) => ({ id: id(n), workspace_id: WORKSPACE, name: '灯 ' + n, owner_type: 'member', owner_id: ACTOR, ...more });
const ANSWERS = {
  'lamp list': [row(10), row(11, { owner_id: OTHER })], 'lamp get': { ...row(10), note: '客厅' }, 'lamp search': [{ name: '台灯' }], 'lamp glow': [{ hours: 3 }],
  'lamp update': { ...row(10), note: '客厅' }, 'lamp create': row(12), 'lamp rename': row(10), 'lamp swap': said(0, '', 'Swapped.'), 'lamp delete': { id: id(10), deleted: true },
  'lamp blink': { times: 3 }, 'lamp tune': row(10),
  'agent list': [{ id: AGENT, name: '小岛助手' }], 'squad list': [{ id: SQUAD, name: '体验小队' }], 'project list': [{ id: PROJECT, title: '应用体验' }],
};
const READS = Object.keys(LAMPS.reads), ACTS = Object.keys(LAMPS.acts), but = (all, ...names) => all.filter(name => !names.includes(name));
const lamps = ({ commands = {}, answers = {}, ...more } = {}) => stand({ files: [LAMPS], commands: { ...COMMANDS, ...commands }, answers: { ...ANSWERS, ...answers }, ...more });
const update = (f, values) => f.act('lamps', 'update', { id: LAMP, values });
const args = f => f.took().online[0]?.slice(3, -2);
const names = fields => fields.map(x => x.name);

// ---- What a program offers ----

test('the reads, acts and fields of an area are what the help of the connected program shows', async () => {
  const f = lamps(), info = await f.info('lamps');
  assert.deepEqual([info.ok, info.area, info.reads, Object.keys(info.acts), info.more, info.partial], [true, 'lamps', READS, ACTS, [], undefined]);
  assert.deepEqual(info.acts.create, { fields: [{ name: 'name', kind: 'line', required: true, max: 20 }], extra: [] });
  assert.deepEqual(names(info.acts.update.fields), Object.keys(FIELDS));
  assert.deepEqual([info.acts.update.some, info.acts.remove.danger, info.acts.swap.wakes], [true, true, true]);
  const field = name => info.acts.update.fields.find(x => x.name === name);
  assert.deepEqual([field('shape').values, field('light').values, field('keeper').of, field('maker').of, field('room').clear, field('watts').min, field('watts').max],
    [['round', 'square'], ['off', 'all'], ['agent', 'member'], ['agent', 'squad'], true, 1, 60]);
  assert.equal(f.took().online.length, 0, 'offline');
});

test('what a program lacks is not offered: a command, its arguments, JSON, an option, a needed one', async () => {
  const offer = async edit => {
    const commands = structuredClone(COMMANDS);
    edit(commands);
    const f = stand({ files: [LAMPS], commands, answers: ANSWERS });
    return { f, ...await f.info('lamps') };
  };
  const without = (path, option) => commands => { commands[path] = commands[path].filter(x => !x.startsWith(option)); };
  assert.deepEqual((await offer(commands => { delete commands['lamp list']; })).reads, but(READS, 'list', 'near', 'room'));
  for (const [edit, why] of [[commands => { commands['lamp get'][0] = ''; }, 'takes no ID'], [commands => { commands['lamp get'][0] = '<name>'; }, 'takes something else'],
    [commands => { commands['lamp get'][0] = '<lamp-id> <more-id>'; }, 'wants more'], [without('lamp get', 'output'), 'answers in no JSON'],
    [commands => { commands['lamp get'][2] = 'output string   table or yaml'; }, 'in another format'], [commands => { commands['lamp get'].push('color string   Color (required)'); }, 'needs an option nobody sends']]) {
    assert.deepEqual((await offer(edit)).reads, but(READS, 'open'), why);
  }
  // Without the option for the room it would list every lamp there is.
  assert.deepEqual((await offer(without('lamp list', 'room-id'))).reads, but(READS, 'near'));
  const acts = async edit => Object.keys((await offer(edit)).acts);
  assert.deepEqual(await acts(commands => { delete commands['lamp blink']; }), but(ACTS, 'blink'));
  assert.deepEqual(await acts(without('lamp create', 'name')), but(ACTS, 'create'), 'a required field without its option');
  assert.deepEqual(await acts(commands => { commands['lamp swap'][0] = '<lamp-id>'; }), but(ACTS, 'swap'));
  assert.deepEqual(await acts(without('lamp screw', 'room-id')), but(ACTS, 'screwIn'), 'an option that names the record');
  const fields = async edit => { const { acts: { update: x } } = await offer(edit); return Object.keys(FIELDS).filter(name => !names(x.fields).includes(name)); };
  assert.deepEqual(await fields(without('lamp update', 'note')), ['note']);
  assert.deepEqual(await fields(commands => { without('lamp update', 'watts')(commands); commands['lamp update'].push('watts   Power'); }), ['watts'], 'a switch now');
  assert.deepEqual(await fields(without('lamp update', 'keeper-type')), ['keeper']);
  assert.deepEqual(await fields(without('lamp update', 'mode')), ['light']);
  const less = (await offer(commands => { without('lamp update', 'everybody')(commands); without('lamp update', 'squad-id')(commands); without('lamp update', 'clear-room')(commands); })).acts.update.fields;
  assert.deepEqual(['light', 'maker', 'room'].map(name => less.find(x => x.name === name)).map(x => x.values || x.of || x.clear), [['off'], ['agent'], undefined]);
});

test('what a newer program has on top shows by itself: options, a needed one, commands of its groups at any depth', async () => {
  const commands = { 'lamp update': [...COMMANDS['lamp update'], 'fuse string   Fuse as text', 'dim   Dim it', 'steps ints   Steps', 'every duration   Interval',
    'reason string   Why (required)', 'room-id-file string   Read from a file'],
  'lamp pause': ['<lamp-id>', 'Pause a lamp', 'until string   Until when', OUT], 'lamp shade list': ['<lamp-id>', 'List shades of a lamp', OUT],
  'lamp shade drop': ['<shade-id>', 'Drop a shade'], 'lamp paint': ['<lamp-id>', 'Paint a lamp'], 'lamp print': ['<lamp-id>', 'Print a lamp', 'file string   Where to (required)'] };
  const f = lamps({ commands }), info = await f.info('lamps');
  assert.deepEqual(info.acts.update.extra, [{ flag: '--fuse', type: 'string', desc: 'Fuse as text' }, { flag: '--dim', type: 'bool', desc: 'Dim it' },
    { flag: '--steps', type: 'string', desc: 'Steps' }, { flag: '--every', type: 'duration', desc: 'Interval' }, { flag: '--reason', type: 'string', desc: 'Why (required)', required: true }]);
  // Neither what the file leaves out nor what cannot be given what it needs, nor the groups of another area.
  assert.deepEqual(info.more, [{ path: 'lamp pause', summary: 'Pause a lamp', kind: 'change' }, { path: 'lamp shade list', summary: 'List shades of a lamp', kind: 'read' },
    { path: 'lamp shade drop', summary: 'Drop a shade', kind: 'change' }]);
  f.took();
  assert.deepEqual(await update(f, { name: '落地灯' }), fail('INVALID_PARAMS'), 'the needed option is missing');
  assert.equal((await update(f, { name: '落地灯', '--reason': '太暗', '--dim': true, '--every': '15m' })).ok, true);
  assert.deepEqual(args(f), ['--name=落地灯', '--reason=太暗', '--dim', '--every=15m']);
});

test('options that read files, take secrets, change the output or do nothing are never offered, commands with secrets not even looked at', async () => {
  const options = ['shade-file string   A file', 'note-stdin   Read the note', 'dir string   A folder', 'out string   Where to', 'api-token string   Token', 'custom-env string   Settings',
    'mcp-config string   Servers', 'signing-key string   Key', 'login string   Treated as secret material', 'extra string   Environment variables as JSON', 'full-id   Long IDs',
    'fields string   Which fields', 'wait   Wait for it', 'dry-run   Only show it', 'workspace-id string   Workspace', 'debug   Details'];
  const f = lamps({ commands: { 'lamp blink': [...COMMANDS['lamp blink'], ...options, 'softly   Softly'], 'lamp env get': ['<lamp-id>', 'Get settings', OUT], 'lamp token': ['', 'Print a token'] } });
  const info = await f.info('lamps');
  assert.deepEqual(info.acts.blink.extra.map(x => x.flag), ['--softly']);
  assert.deepEqual(info.more, []);
  assert.deepEqual([...new Set(f.calls.map(call => call.timeoutMs))], [limits.page]);
  assert.deepEqual(f.took().help.filter(page => /env|token/.test(page)), []);
  for (const option of options.map(x => '--' + x.split(' ')[0])) assert.deepEqual(await f.act('lamps', 'blink', { id: LAMP, values: { [option]: 'x' } }), fail('INVALID_PARAMS'), option);
  assert.equal(f.took().online.length, 0);
});

test('an option its help calls required is needed, whatever the file says', async () => {
  const f = lamps({ commands: { 'lamp update': COMMANDS['lamp update'].map(x => x.startsWith('note ') ? 'note string   New note (required)' : x) } });
  assert.equal((await f.info('lamps')).acts.update.fields.find(x => x.name === 'note').required, true);
  assert.deepEqual(await update(f, { name: '灯' }), fail('INVALID_PARAMS'));
  // One the file leaves out on purpose cannot be given: the act is not there.
  const g = lamps({ commands: { 'lamp update': [...COMMANDS['lamp update'].filter(x => !x.startsWith('legacy')), 'legacy-name string   Old (required)'] } });
  assert.equal((await g.info('lamps')).acts.update, undefined);
});

test('the areas a program may have are told by its first page of help alone', async () => {
  const parts = { key: 'parts', groups: ['lamp part', 'bulb'], reads: { list: { run: ['bulb', 'list'], row: x => x } } };
  const f = lamps({ files: [LAMPS, parts, { ...parts, key: 'shops', groups: ['shop'] }] }), list = () => f.run('areaInfo', { directory: '/trusted/sample cli', fingerprint: f.fingerprint });
  assert.deepEqual(await list(), { ok: true, areas: ['lamps', 'parts'] });
  assert.deepEqual(f.took(), { checks: 0, online: [], help: [''] });
  await list();
  assert.deepEqual(f.took().help, []);
  f.fingerprint = '9'.repeat(64);
  f.commands = { 'shop list': ['', 'List shops', OUT] };
  assert.deepEqual([await list(), f.took().help], [{ ok: true, areas: ['shops'] }, ['']]);
  for (const [broken, code] of [['TIMEOUT', 'TIMEOUT'], ['SCHEMA_UNKNOWN', 'CLI_UNSUPPORTED']]) {
    const g = lamps();
    g.broken = { '': broken };
    assert.deepEqual(await g.run('areaInfo', { directory: '/trusted/sample cli', fingerprint: g.fingerprint }), fail(code));
  }
});

test('a group within the group of an area belongs to the area that names it', async () => {
  const shades = { key: 'shades', groups: ['lamp shade'], reads: { list: { run: ['lamp', 'shade', 'list', '{id}'], row: x => x } } };
  const commands = { ...COMMANDS, 'lamp shade list': ['<lamp-id>', 'List shades of a lamp', OUT], 'lamp shade drop': ['<shade-id>', 'Drop a shade'], 'lamp pause': ['<lamp-id>', 'Pause a lamp'] };
  const f = stand({ files: [LAMPS, shades], commands });
  assert.deepEqual([(await f.info('lamps')).more.map(x => x.path), (await f.info('shades')).more.map(x => x.path)], [['lamp pause'], ['lamp shade drop']]);
});

test('a command that would do something else without one of its options is only used with it', async () => {
  const dark = { ...LAMPS.reads.list, options: { limit: 4, dark: true }, needs: ['dark'] }, trial = { run: ['lamp', 'blink', '{id}'], options: { 'only-show': true, softly: true }, needs: ['only-show'] };
  const files = [{ ...LAMPS, reads: { ...LAMPS.reads, dark }, acts: { ...LAMPS.acts, trial } }], [list, blink] = [COMMANDS['lamp list'], COMMANDS['lamp blink']];
  for (const [more, there] of [[{ 'lamp list': [...list, 'dark   Dark ones'], 'lamp blink': [...blink, 'only-show   Do nothing'] }, true], [{}, false], [{ 'lamp list': [...list, 'dark string   How dark'], 'lamp blink': [...blink, 'only-show string   A word'] }, false]]) {
    const f = lamps({ files, commands: more }), { reads, acts } = await f.info('lamps');
    assert.deepEqual([reads.includes('dark'), 'trial' in acts], [there, there]);
    f.took();
    assert.deepEqual([await f.read('lamps', 'dark'), await f.act('lamps', 'trial', { id: LAMP })].map(x => x.error), there ? [undefined, undefined] : ['CLI_UNSUPPORTED', 'CLI_UNSUPPORTED']);
    assert.deepEqual(f.took().online.map(x => x.slice(1, -2)), there ? [['list', '--limit=4', '--dark'], ['blink', LAMP, '--only-show']] : []);
  }
});

test('an ID goes where the usage names one or the record of the group, and nowhere else', async () => {
  const opens = async usage => (await lamps({ commands: { 'lamp get': [usage, 'Get a lamp', OUT] } }).info('lamps')).reads.includes('open');
  assert.deepEqual([await opens('<lamp-id>'), await opens('<id-or-name>'), await opens('<lamp>'), await opens('[<lamp>...]'), await opens('<get>'), await opens('<name>'), await opens('<bulb>')], [true, true, true, true, false, false, false]);
  // An option that may stand for the ID, and one that has to be given, are no arguments.
  const f = lamps({ commands: { 'lamp blink': ['[<id>... | --room <room>] --until <time>', 'Blink a lamp', 'room string   All in this room', 'until string   Until when', OUT] } });
  assert.deepEqual((await f.info('lamps')).acts.blink.extra.map(x => x.flag), ['--room', '--until']);
  assert.equal((await f.act('lamps', 'blink', { id: LAMP })).ok, true);
});

test('a part of a record that is a number goes into the option for it', async () => {
  const bulb = { run: ['lamp', 'glow', '{id}'], options: { bulb: '{sub}' }, sub: 'any', row: x => ({ id: String(x.bulb), watts: x.watts }) }, files = [{ ...LAMPS, reads: { ...LAMPS.reads, bulb } }];
  const usage = option => ({ 'lamp glow': ['<lamp-id>', 'Get a bulb', option, OUT] }), answers = { 'lamp glow': { bulb: 3, watts: 40 } };
  const f = lamps({ files, answers, commands: usage('bulb int   Which one') });
  assert.deepEqual([(await f.read('lamps', 'bulb', { id: LAMP, sub: '3' })).record, args(f)], [{ id: '3', watts: 40 }, ['--bulb=3']]);
  for (const sub of ['3 --all', '-3', 'first', '3.5']) assert.equal((await f.read('lamps', 'bulb', { id: LAMP, sub })).ok, false, sub);
  assert.deepEqual([f.took().online.length, (await f.info('lamps')).reads.includes('bulb')], [0, true]);
  assert.equal((await lamps({ files, commands: usage('bulb   Bulbs too') }).info('lamps')).reads.includes('bulb'), false, 'a switch names none');
});


test('a page of help is read once for a program and only for what is asked for, a new program is read again', async () => {
  const f = lamps();
  await f.read('lamps', 'open', { id: LAMP });
  const cold = f.took();
  assert.deepEqual([cold.checks, cold.online], [4, [['lamp', 'get', LAMP, '--output', 'json']]]);
  assert.deepEqual(cold.help, ['', 'auth', 'auth status', 'user', 'user profile', 'user profile get', 'workspace', 'workspace list', 'workspace member', 'workspace member list',
    '', 'lamp', 'lamp get']);
  await f.read('lamps', 'open', { id: LAMP });
  assert.deepEqual([f.took().help, (await f.info('lamps')).ok], [[], true]);
  const rest = f.took().help;
  assert.equal(rest.includes('lamp get') || rest.includes('lamp paint') || rest.some(page => /issue|agent/.test(page)), false, rest.join(', '));
  await f.info('lamps');
  assert.deepEqual(f.took().help, []);
  f.fingerprint = '9'.repeat(64);
  delete f.commands['lamp get'];
  assert.deepEqual(await f.read('lamps', 'open', { id: LAMP }), fail('CLI_UNSUPPORTED'));
  assert.deepEqual(f.took().help.slice(-3), ['workspace member list', '', 'lamp']);
});

test('an area on a fresh worker leaves the commands of issues for later, and those are read once', async () => {
  const f = lamps({ commands: { 'issue list': ['', 'List issues', 'assignee-id string   Whose', 'limit int   How many', 'offset int   From', OUT] }, answers: { 'issue list': [] } });
  await f.read('lamps', 'list');
  assert.equal(f.took().help.some(page => page.startsWith('issue')), false);
  const scope = { directory: '/trusted/sample cli', fingerprint: f.fingerprint, api: 'https://api.example.test', profile: null, actorId: ACTOR, workspaceId: WORKSPACE };
  assert.equal((await f.run('list', { ...scope, offset: 0 })).ok, true);
  assert.deepEqual(f.took().help, ['issue', 'issue list', 'agent', 'agent list']);
  await f.read('lamps', 'list');
  assert.deepEqual(f.took().help, []);
});

test('a page of help that does not come in time is asked for again, and the offer says that it is not whole', async () => {
  const f = lamps();
  f.broken = { 'lamp blink': 'TIMEOUT' };
  const some = await f.info('lamps');
  assert.deepEqual([some.partial, Object.keys(some.acts).includes('blink')], [true, false]);
  assert.deepEqual(await f.act('lamps', 'blink', { id: LAMP }), fail('TIMEOUT'));
  f.broken = {};
  const whole = await f.info('lamps');
  assert.deepEqual([whole.partial, Object.keys(whole.acts).includes('blink')], [undefined, true]);
  const g = lamps();
  g.broken = { '': 'TIMEOUT' };
  assert.deepEqual(await g.info('lamps'), fail('TIMEOUT'), 'not even the first page');
  // Any other end says something about the program itself.
  g.broken = { 'lamp get': 'CLI_CHANGED' };
  assert.deepEqual(await g.info('lamps'), fail('CLI_CHANGED'));
});

test('the account, the workspace and the membership are checked before a command of an area runs', async () => {
  for (const [path, answer, code] of [['auth status', said(1, 'Not logged in'), 'AUTH_REQUIRED'], ['user profile get', { id: GONE, name: '别人' }, 'ACTOR_CHANGED'],
    ['workspace list', [{ id: GONE, name: '别处' }], 'SCOPE_MISMATCH'], ['workspace member list', [{ user_id: OTHER, name: '夏天' }], 'SCOPE_MISMATCH']]) {
    const f = lamps({ answers: { [path]: answer } });
    assert.deepEqual(await f.read('lamps', 'list'), fail(code), path);
    assert.deepEqual(await update(f, { name: '灯' }), fail(code), path);
    assert.deepEqual(f.took().online, []);
  }
});

test('commands run for this account and workspace at its address, and their own words come back whatever happened', async () => {
  const f = lamps();
  await f.read('lamps', 'list');
  await update(f, { name: '灯' });
  const ran = f.calls.filter(call => call.api && call.args[2] === 'lamp');
  assert.deepEqual(ran.map(call => [call.args.slice(0, 2), call.api, call.profile, call.raw]), Array(2).fill([['--workspace-id', WORKSPACE], 'https://api.example.test', null, true]));
});

test('names cost a list only when a row asks for one it would tell, once a minute, and one read never runs more than three commands', async () => {
  let now = 1000;
  const f = lamps({ now: () => now }), list = () => f.read('lamps', 'list');
  const ran = () => f.took().online.map(x => x.slice(0, 2).join(' '));
  assert.deepEqual((await list()).rows.map(x => x.owner), [{ kind: 'member', id: ACTOR, name: '阿杏' }, { kind: 'member', id: OTHER, name: '夏天' }]);
  assert.deepEqual(ran(), ['lamp list'], 'members come with the account checks');
  f.answers['lamp list'] = [row(10, { owner_type: 'agent', owner_id: AGENT }), row(11, { owner_type: 'squad', owner_id: SQUAD, project_id: PROJECT }), row(12, { owner_type: 'agent', owner_id: GONE }),
    row(13, { owner_type: 'system', owner_id: GONE }), row(14, { owner_id: null })];
  const first = await list();
  assert.deepEqual(ran(), ['lamp list', 'agent list', 'squad list'], 'three at most, the most needed first');
  assert.deepEqual(first.rows.map(x => x.owner?.name), ['小岛助手', '体验小队', '', undefined, undefined]);
  assert.deepEqual(first.rows[1].project, { id: PROJECT, name: '' });
  const second = await list();
  assert.deepEqual([ran(), second.rows[1].project.name], [['lamp list', 'project list'], '应用体验'], 'what was left out comes with the next one');
  now += 59_999;
  await list();
  assert.deepEqual(ran(), ['lamp list']);
  now += 1;
  await list();
  assert.deepEqual(ran(), ['lamp list', 'agent list', 'squad list']);
  // A read that names no list never starts one for a name.
  await f.read('lamps', 'open', { id: LAMP });
  assert.deepEqual(ran(), ['lamp get']);
});

test('a row may ask who is signed in and what is known of all agents', async () => {
  const files = [{ ...LAMPS, reads: { ...LAMPS.reads, list: { ...LAMPS.reads.list, row: (x, names) => ({ id: idOf(x.id), mine: x.owner_id === names.me,
    agents: names.all('agents').map(({ id: n, name, machines, busy, archived }) => [n === AGENT, name, machines, busy, archived]) }) } } }];
  const f = lamps({ files, answers: { 'agent list': [{ id: AGENT, name: '小岛助手', runtime_id: ROOM, runtime_ids: [BULB, ROOM], status: 'working' }, { id: SQUAD, name: '旧助手', runtime_id: '', status: 'idle', archived_at: '2026-03-01T00:00:00Z' }] } });
  const agents = [[true, '小岛助手', [ROOM, BULB], true, undefined], [false, '旧助手', [], undefined, true]];
  assert.deepEqual((await f.read('lamps', 'list')).rows, [{ id: LAMP, mine: true, agents }, { id: SECOND, mine: false, agents }]);
  assert.equal(f.took().online.length, 2);
});

test('a list for names that cannot be read leaves them out and nothing else; one that took too long is tried again', async () => {
  const owned = [row(10, { owner_type: 'agent', owner_id: AGENT })];
  for (const [answer, again] of [[said(3, 'You do not have permission to access this resource.'), false], [said(1, 'odd'), false], [{ rows: 1 }, false],
    [Object.assign(new Error(), { code: 'TIMEOUT' }), true]]) {
    const f = lamps({ answers: { 'lamp list': owned, 'agent list': answer } });
    for (const runs of [2, again ? 2 : 1]) {
      const out = await f.read('lamps', 'list');
      assert.deepEqual([out.rows?.[0].owner, f.took().online.length], [{ kind: 'agent', id: AGENT, name: '' }, runs], JSON.stringify(answer));
    }
  }
  const lost = lamps({ answers: { 'lamp list': owned, 'agent list': [{ id: AGENT, name: '小岛助手', workspace_id: GONE }] } });
  assert.deepEqual(await lost.read('lamps', 'list'), fail('SCOPE_MISMATCH'), 'another workspace is no missing name');
});

test('names belong to one account and workspace, and a change makes its own list be read again', async () => {
  const f = lamps({ answers: { 'lamp list': [row(10, { owner_type: 'agent', owner_id: AGENT })] }, commands: { 'lamp list': COMMANDS['lamp list'] } });
  await f.read('lamps', 'list');
  f.took();
  await update(f, { name: '灯' });
  await f.read('lamps', 'list');
  assert.deepEqual(f.took().online.map(x => x[0]), ['lamp', 'lamp'], 'lamps name no agents');
  const moved = { workspaceId: GONE };
  f.answers['workspace list'] = [{ id: GONE, name: '别处' }];
  f.answers['workspace member list'] = [{ user_id: ACTOR, name: '阿杏' }];
  f.answers['lamp list'] = [row(10, { workspace_id: GONE, owner_type: 'agent', owner_id: AGENT })];
  await f.read('lamps', 'list', moved);
  assert.deepEqual(f.took().online.map(x => x[0]), ['lamp', 'agent']);
});

// ---- Requests ----

test('a request names an area, a read or an act and the IDs it takes, and nothing else; no process starts for any other', async () => {
  const f = lamps();
  const bad = [['read', 'nowhere', 'list', {}], ['read', '__proto__', 'list', {}], ['read', 'constructor', 'list', {}], ['read', 'lamps', 'toString', {}], ['read', 'lamps', '', {}],
    ['read', 'lamps', 'list', { id: LAMP }], ['read', 'lamps', 'list', { query: 'x' }], ['read', 'lamps', 'list', { days: 7 }], ['read', 'lamps', 'open', {}],
    ['read', 'lamps', 'open', { id: 'LAB-1' }], ['read', 'lamps', 'open', { id: '--help' }], ['read', 'lamps', 'open', { id: LAMP, sub: SECOND }], ['read', 'lamps', 'glow', { id: LAMP }],
    ['read', 'lamps', 'glow', { id: LAMP, sub: SECOND, days: 0 }], ['read', 'lamps', 'glow', { id: LAMP, sub: SECOND, days: 366 }], ['read', 'lamps', 'glow', { id: LAMP, sub: SECOND, days: '7' }],
    ['read', 'lamps', 'find', {}], ['read', 'lamps', 'find', { query: ' ' }], ['read', 'lamps', 'find', { query: '--all' }], ['read', 'lamps', 'find', { query: ' -x' }],
    ['read', 'lamps', 'find', { query: 'x'.repeat(201) }], ['read', 'lamps', 'find', { query: 'a\nb' }], ['read', 'lamps', 'room', {}], ['read', 'lamps', 'room', { id: '-x' }], ['read', 'lamps', 'list', { args: [] }],
    ['act', 'lamps', 'open', { id: LAMP }], ['act', 'lamps', 'update', { values: { name: 'x' } }], ['act', 'lamps', 'update', { id: LAMP }], ['act', 'lamps', 'update', { id: LAMP, values: {} }],
    ['act', 'lamps', 'update', { id: LAMP, values: [] }], ['act', 'lamps', 'update', { id: LAMP, values: { command: 'x' } }], ['act', 'lamps', 'update', { id: LAMP, values: { '-x': 'y' } }],
    ['act', 'lamps', 'update', { id: LAMP, values: { '--fuse': { a: 1 } } }], ['act', 'lamps', 'update', { id: LAMP, values: { toString: 'x' } }], ['act', 'lamps', 'swap', { id: LAMP }],
    ['act', 'lamps', 'create', { values: {} }], ['act', 'lamps', 'create', { id: LAMP, values: { name: 'x' } }], ['act', 'lamps', 'remove', { id: LAMP, flags: { all: true } }]];
  for (const [op, area, name, more] of bad) assert.deepEqual(await f[op](area, name, more), fail('INVALID_PARAMS'), JSON.stringify([op, area, name, more]));
  assert.equal(f.calls.length, 0);
  assert.deepEqual(await f.info('nowhere'), fail('INVALID_PARAMS'));
  assert.deepEqual(await f.info('__proto__'), fail('INVALID_PARAMS'));
  assert.equal(f.calls.length, 0);
});

test('IDs, words and days reach the command as single arguments in their places', async () => {
  const f = lamps(), took = async (read, more) => { assert.equal((await f.read('lamps', read, more)).ok, true, read); return f.took().online[0].slice(1, -2); };
  assert.deepEqual(await took('open', { id: LAMP.toUpperCase() }), ['get', LAMP]);
  assert.deepEqual(await took('find', { query: ' 台灯; echo "x" ' }), ['search', '台灯; echo "x"']);
  assert.deepEqual(await took('glow', { id: LAMP, sub: SECOND.toUpperCase(), days: 30 }), ['glow', LAMP, SECOND, '--days=30']);
  assert.deepEqual(await took('glow', { id: LAMP, sub: SECOND }), ['glow', LAMP, SECOND]);
  // Fixed options are sent where the command has them, and nothing is guessed where it has not.
  assert.deepEqual(await took('list'), ['list', '--limit=4', '--with-old']);
  const g = lamps({ commands: { 'lamp list': ['', 'List lamps', 'limit string   How many', OUT] } });
  await g.read('lamps', 'list');
  assert.deepEqual(g.took().online[0], ['lamp', 'list', '--output', 'json']);
  assert.deepEqual(await took('near', { id: ROOM.toUpperCase() }), ['list', '--room-id=' + ROOM, '--limit=4']);
  // Another span than the one asked for would look like an answer.
  const h = lamps({ commands: { 'lamp glow': ['<lamp-id> <bulb-id>', 'Get hours', OUT] } });
  assert.deepEqual(await h.read('lamps', 'glow', { id: LAMP, sub: SECOND, days: 30 }), fail('CLI_UNSUPPORTED'));
  assert.equal((await h.read('lamps', 'glow', { id: LAMP, sub: SECOND })).ok, true);
});

test('a part of a record is the one asked for, in the record it was asked in', async () => {
  const f = lamps({ answers: { 'lamp bulbs': { bulbs: [{ id: BULB, kind: 'E27' }, { id: SECOND, kind: 'E14' }] } } });
  assert.deepEqual((await f.read('lamps', 'bulb', { id: LAMP, sub: SECOND })).record, { id: SECOND, kind: 'E14' });
  assert.deepEqual(f.took().online, [['lamp', 'bulbs', LAMP, '--output', 'json']]);
  assert.deepEqual(await f.read('lamps', 'bulb', { id: LAMP, sub: GONE }), fail('GONE'));
  for (const p of [{ id: LAMP }, { sub: BULB }, { id: LAMP, sub: 'E27' }]) assert.deepEqual(await f.read('lamps', 'bulb', p), fail('INVALID_PARAMS'));
});

test('a list of some records is never taken for the list of all of them', async () => {
  const files = [{ ...LAMPS, reads: { ...LAMPS.reads, list: { ...LAMPS.reads.list, run: ['agent', 'list'] }, near: { run: ['agent', 'list'], options: { room: '{id}' }, names: ['agents'], rows: a => a, row: x => ({ id: idOf(x.id) }) } } }];
  const f = lamps({ files, commands: { 'agent list': ['', 'List agents', 'room string   Only there', OUT] }, answers: { 'agent list': [{ id: AGENT, name: '小岛助手' }] } });
  const owned = { ...row(10, { owner_type: 'agent', owner_id: AGENT }), note: '' };
  await f.read('lamps', 'near', { id: ROOM });
  f.answers['lamp get'] = owned;
  assert.equal((await f.read('lamps', 'open', { id: LAMP })).record.owner.name, '', 'nothing was learned from it');
  await f.read('lamps', 'list');
  assert.equal((await f.read('lamps', 'open', { id: LAMP })).record.owner.name, '小岛助手');
});

test('days are a number or a span, as the option takes them, and stand in for the usual ones', async () => {
  const old = { ...LAMPS.reads.list, options: { 'with-old': true, since: '30d' }, days: 'since' }, files = [{ ...LAMPS, reads: { ...LAMPS.reads, old } }];
  const f = lamps({ files, commands: { 'lamp list': [...COMMANDS['lamp list'], 'since string   Since a time or a span'] } }), took = async days => { assert.equal((await f.read('lamps', 'old', { days })).ok, true); return f.took().online[0].slice(2, -2); };
  assert.deepEqual([await took(), await took(7)], [['--with-old', '--since=30d'], ['--with-old', '--since=7d']]);
  assert.deepEqual(await lamps({ files }).read('lamps', 'old', { days: 7 }), fail('CLI_UNSUPPORTED'));
});

test('a record picked out of a list is the one asked for, and one that left the list is gone', async () => {
  const f = lamps({ answers: { 'lamp list': [row(10, { room: '厨房 1' }), row(11, { room: '书房' })] } });
  const { record } = await f.read('lamps', 'room', { id: '书房' });
  assert.deepEqual([record.id, record.name], ['书房', '灯 11']);
  assert.deepEqual(await f.read('lamps', 'room', { id: '客厅' }), fail('GONE'));
  f.answers['lamp get'] = { ...row(11), note: '' };
  assert.deepEqual(await f.read('lamps', 'open', { id: LAMP }), fail('GONE'), 'another record is none');
  f.answers['lamp get'] = [];
  assert.deepEqual(await f.read('lamps', 'open', { id: LAMP }), fail('SCHEMA_UNKNOWN'));
  f.answers['lamp get'] = row(10, { workspace_id: GONE });
  assert.deepEqual(await f.read('lamps', 'open', { id: LAMP }), fail('SCOPE_MISMATCH'), 'of another workspace');
});

// ---- Values ----

test('each kind of field takes its values and turns them into arguments', async () => {
  const f = lamps();
  for (const [values, sent] of [
    [{ name: ' 台灯 ' }, ['--name=台灯']], [{ name: '-x' }, ['--name=-x']], [{ note: '第一行\r\n第二行 $(x)' }, ['--note=第一行\n第二行 $(x)']], [{ note: '' }, ['--note=']], [{ note: null }, ['--note=']],
    [{ room: ROOM.toUpperCase() }, ['--room-id=' + ROOM]], [{ room: '' }, ['--clear-room']], [{ parts: [LAMP, SECOND] }, ['--part-ids=' + LAMP, '--part-ids=' + SECOND]], [{ parts: [] }, ['--part-ids=']],
    [{ keeper: { kind: 'member', id: OTHER } }, ['--keeper-id=' + OTHER, '--keeper-type=member']], [{ maker: { kind: 'squad', id: SQUAD } }, ['--squad-id=' + SQUAD]],
    [{ maker: { kind: 'agent', id: AGENT } }, ['--agent=' + AGENT]], [{ friends: [{ kind: 'member', id: OTHER }] }, ['--friend=' + OTHER]],
    [{ since: '2026-02-28' }, ['--since=2026-02-28']], [{ since: '' }, ['--since=']], [{ watts: 40 }, ['--watts=40']], [{ on: true }, ['--on']], [{ on: false }, ['--on=false']],
    [{ shape: 'round' }, ['--shape=ROUND']], [{ tint: '#FFaa00' }, ['--tint=#ffaa00']], [{ shop: 'https://shop.example.test/a?b=1' }, ['--shop=https://shop.example.test/a?b=1']],
    [{ marks: ['a', 'b,c', 'say "x"'] }, ['--mark=a', '--mark="b,c"', '--mark="say ""x"""']], [{ light: 'all' }, ['--mode=shared', '--everybody']], [{ light: 'off' }, ['--mode=off']],
    [{ watts: 5, name: '灯' }, ['--name=灯', '--watts=5']],
  ]) {
    assert.equal((await update(f, values)).ok, true, JSON.stringify(values));
    assert.deepEqual(args(f), sent, JSON.stringify(values));
  }
});

test('a value of another shape is refused before anything runs', async () => {
  const f = lamps();
  for (const values of [{ name: '' }, { name: 'x'.repeat(21) }, { name: 'a\nb' }, { name: 7 }, { name: 'a\u202eb' }, { note: 'a\u0007b' }, { note: 'x'.repeat(24001) }, { note: { text: 'x' } },
    { room: 'R1' }, { room: [ROOM] }, { parts: LAMP }, { parts: [LAMP, LAMP] }, { parts: ['x'] }, { parts: Array.from({ length: 101 }, (_, i) => id(1000 + i)) },
    { keeper: OTHER }, { keeper: { kind: 'squad', id: SQUAD } }, { keeper: { kind: 'member', id: 'x' } }, { keeper: { kind: 'member', id: OTHER, name: 'x' } }, { keeper: null },
    { friends: [{ kind: 'agent', id: AGENT }] }, { friends: OTHER }, { since: '2026-02-30' }, { since: '28.02.2026' }, { watts: 0 }, { watts: 61 }, { watts: 1.5 }, { watts: '40' }, { watts: NaN },
    { on: 'true' }, { on: 1 }, { shape: 'ROUND' }, { shape: 'toString' }, { tint: 'red' }, { tint: '#fa0' }, { shop: 'javascript:alert(1)' }, { shop: 'https://me:key@shop.example.test' },
    { shop: 'file:///etc/hosts' }, { marks: ['a', ''] }, { marks: 'a' }, { marks: ['a\nb'] }, { light: 'shared' }, { light: { mode: 'off' } }]) {
    assert.deepEqual(await update(f, values), fail('INVALID_PARAMS'), JSON.stringify(values).slice(0, 90));
  }
  assert.equal(f.calls.length, 0);
});

test('a field or an option this program lacks is refused, never sent and never dropped in silence', async () => {
  const f = lamps({ commands: { 'lamp update': COMMANDS['lamp update'].filter(x => !/^(?:note|clear-room|everybody)\b/.test(x)).concat('dim   Dim it', 'level int   Level', 'tag stringArray   Tags') } });
  for (const [values, code] of [[{ name: '灯', note: '新的' }, 'CLI_UNSUPPORTED'], [{ room: '' }, 'INVALID_PARAMS'], [{ light: 'all' }, 'INVALID_PARAMS'], [{ '--fuse': 'x' }, 'INVALID_PARAMS'],
    [{ '--note': 'x' }, 'INVALID_PARAMS'], [{ '--name': 'x' }, 'INVALID_PARAMS'], [{ '--legacy-name': 'x' }, 'INVALID_PARAMS'], [{ '--output': 'table' }, 'INVALID_PARAMS'],
    [{ '--dim': 'yes' }, 'INVALID_PARAMS'], [{ '--level': 'high' }, 'INVALID_PARAMS'], [{ '--level': '3 --yes' }, 'INVALID_PARAMS'], [{ '--tag': 'a\nb' }, 'INVALID_PARAMS']]) {
    assert.deepEqual(await update(f, values), fail(code), JSON.stringify(values));
  }
  assert.equal(f.took().online.length, 0);
  assert.equal((await update(f, { '--dim': true, '--level': '3', '--tag': ['a', 'b c'] })).ok, true);
  assert.deepEqual(args(f), ['--dim', '--level=3', '--tag=a', '--tag=b c']);
});

test('a field is emptied by the words its command has for nothing, and one that has to be named may be empty then', async () => {
  const files = [{ ...LAMPS, acts: { hang: { run: ['lamp', 'update', '{id}'], fields: { room: { ...FIELDS.room, required: true, clear: { 'room-id': 'none', everybody: true } }, name: FIELDS.name } } } }];
  const f = lamps({ files }), hang = values => f.act('lamps', 'hang', { id: LAMP, values });
  assert.deepEqual((await f.info('lamps')).acts.hang.fields[0], { name: 'room', kind: 'id', required: true, clear: true });
  for (const [values, sent] of [[{ room: ROOM }, ['--room-id=' + ROOM]], [{ room: '' }, ['--room-id=none', '--everybody']], [{ room: null }, ['--room-id=none', '--everybody']]]) {
    assert.equal((await hang(values)).ok, true);
    assert.deepEqual(args(f), sent);
  }
  assert.deepEqual([await hang({}), await hang({ name: '灯' }), await hang({ room: 'none' }), f.took().online], [fail('INVALID_PARAMS'), fail('INVALID_PARAMS'), fail('INVALID_PARAMS'), []]);
  // A program without one of the words can only fill it.
  const g = lamps({ files, commands: { 'lamp update': COMMANDS['lamp update'].filter(x => !x.startsWith('everybody')) } });
  assert.deepEqual([(await g.info('lamps')).acts.hang.fields[0].clear, await g.act('lamps', 'hang', { id: LAMP, values: { room: '' } })], [undefined, fail('INVALID_PARAMS')]);
  assert.equal((await g.act('lamps', 'hang', { id: LAMP, values: { room: ROOM } })).ok, true);
});

test('values among the arguments keep their order and are never taken for an option', async () => {
  const f = lamps(), rename = values => f.act('lamps', 'rename', { id: LAMP, values });
  assert.equal((await rename({ times: 3, name: '台灯' })).ok, true);
  assert.deepEqual(f.took().online[0].slice(1, -2), ['rename', LAMP, '台灯', '3']);
  assert.equal((await rename({ times: null, name: '' })).ok, true);
  assert.deepEqual(f.took().online[0].slice(1, -2), ['rename', LAMP, '', 'none']);
  assert.deepEqual(await rename({ times: 3, name: '--yes' }), fail('INVALID_PARAMS'));
  assert.equal(f.took().online.length, 0);
  // A choice among them is sent in the program's word.
  assert.equal((await f.act('lamps', 'tune', { id: LAMP, values: { mood: 'bright' } })).ok, true);
  assert.deepEqual(f.took().online[0].slice(1, -2), ['tune', LAMP, 'BRIGHT']);
  assert.deepEqual(await f.act('lamps', 'tune', { id: LAMP, values: { mood: 'BRIGHT' } }), fail('INVALID_PARAMS'));
  // The program may want both; how many it takes is in its usage.
  const less = lamps({ commands: { 'lamp rename': ['<lamp-id> [name]', 'Rename a lamp', OUT] } });
  assert.equal((await less.info('lamps')).acts.rename.fields.length, 2);
});

test('a long text goes to standard input where the command reads it from there, and an empty one still clears', async () => {
  const f = lamps({ commands: { 'lamp update': [...COMMANDS['lamp update'], 'note-stdin   Read the note from stdin'] } });
  const text = '很长的说明\n'.repeat(4000).slice(0, 24000).trimEnd();
  assert.equal((await update(f, { note: text, name: '灯' })).ok, true);
  const [sent] = f.calls.filter(call => call.stdin !== undefined);
  assert.equal(sent.stdin === text, true);
  assert.deepEqual(args(f), ['--name=灯', '--note-stdin']);
  await update(f, { note: '' });
  assert.deepEqual([f.calls.some(call => call.stdin !== undefined), args(f)], [false, ['--note=']]);
  // The runner lets only the long texts of these groups through.
  const { stdinCommand } = isolation, told = (...words) => stdinCommand(['--workspace-id', WORKSPACE, ...words], null);
  assert.deepEqual([told('agent', 'update', LAMP, '--instructions-stdin'), told('squad', 'create', '--instructions-stdin'), told('skill', 'files', 'upsert', LAMP, '--content-stdin'),
    told('workspace', 'update', '--context-stdin')], [true, true, true, true]);
  assert.deepEqual([told('agent', 'create', '--custom-env-stdin'), told('agent', 'env', 'set', LAMP, '--custom-env-stdin'), told('agent', 'update', LAMP, '--name=x'),
    told('workspace', 'mcp', 'add', 'x', '--server-config-stdin'), told('label', 'create', '--description-stdin'), told('constructor', '--content-stdin')], [false, false, false, false, false, false]);
});

// ---- Answers ----

test('fields the file never looked at close a record: plain ones, twenty at most, nothing private', async () => {
  const odd = Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['fact_' + i, i]));
  const f = lamps({ answers: { 'lamp get': { ...row(10), note: 'x', queue_order: 'fifo', dimmed: false, bulbs: ['E27', 'E14'], fuse: null, empty: '', list: [], nested: { a: 1 }, 'odd name': 'x',
    page_url: 'https://x.example.test', room_id: ROOM, api_key: 'k', webhook_token: 't', local: '/Users/sample/lamp', mail: 'sample@example.test', long: 'a'.repeat(40) } } });
  const { record } = await f.read('lamps', 'open', { id: LAMP });
  assert.deepEqual(record.more, [{ name: 'queue_order', value: 'fifo' }, { name: 'dimmed', value: false }, { name: 'bulbs', value: 'E27, E14' }]);
  assert.equal(JSON.stringify(record).includes(WORKSPACE), false);
  f.answers['lamp get'] = { ...row(10), ...odd };
  assert.equal((await f.read('lamps', 'open', { id: LAMP })).record.more.length, 20);
  f.answers['lamp get'] = row(10);
  assert.equal((await f.read('lamps', 'open', { id: LAMP })).record.more, undefined);
});

test('a text that is not shown whole is named, so that nobody saves it back', async () => {
  const f = lamps(), note = async text => { f.answers['lamp get'] = { ...row(10), note: text }; const { record } = await f.read('lamps', 'open', { id: LAMP }); return [record.note, record.hidden]; };
  assert.deepEqual(await note(' 第一行\r\n第二行\t完 '), ['第一行\n第二行\t完', undefined]);
  assert.deepEqual(await note('登录用 password: hunter2 就行'), ['登录用 … 就行', ['note']]);
  assert.deepEqual(await note('a\u202eb'), ['ab', ['note']]);
  const [long, hidden] = await note('长'.repeat(24001));
  assert.deepEqual([long.length, long.at(-1), hidden], [24000, '…', ['note']]);
  assert.deepEqual(await note(7), ['', undefined]);
  assert.equal(prose('x'.repeat(2000), 100).length, 100);
});

test('rows are bounded by number and by size, and a list that goes on says so', async () => {
  const f = lamps(), list = async rows => { f.answers['lamp list'] = rows; return f.read('lamps', 'list'); };
  const many = Array.from({ length: 3 }, (_, i) => row(100 + i));
  assert.deepEqual([(await list(many)).cut, (await list([...many, row(200)])).cut], [undefined, true], 'the limit it was asked with');
  const page = await list({ lamps: many, total: 41, has_more: true });
  assert.deepEqual([page.rows.length, page.total, page.cut], [3, 41, true]);
  assert.deepEqual([(await list({ lamps: many, has_more: true })).cut, (await list({ lamps: many, next_cursor: 'c2' })).cut, (await list({ lamps: many, has_more: false, next_cursor: '' })).cut], [true, true, undefined]);
  assert.deepEqual(await list({ lamps: 1 }), fail('SCHEMA_UNKNOWN'));
  assert.deepEqual(await list({ message: 'x' }), fail('SCHEMA_UNKNOWN'));
  assert.deepEqual((await list([row(10), null, 'x', { name: 'no ID' }])).total, 1, 'rows of another shape are left out');
  assert.deepEqual(await list([row(10), row(11, { workspace_id: GONE })]), fail('SCOPE_MISMATCH'));
  assert.deepEqual(await list({ lamps: [row(11, { workspace_id: GONE })] }), fail('SCOPE_MISMATCH'), 'inside an answer as well');
  const g = lamps({ commands: { 'lamp list': ['', 'List lamps', OUT] }, answers: { 'lamp list': Array.from({ length: 620 }, (_, i) => row(1000 + i)) } });
  const big = await g.read('lamps', 'list');
  assert.deepEqual([big.rows.length, big.total, big.cut], [500, 620, true]);
  g.answers['lamp search'] = Array.from({ length: 400 }, (_, i) => ({ name: '灯'.repeat(5) + i, more: 'x' }));
  assert.equal((await g.read('lamps', 'find', { query: '灯' })).rows.length, 400);
});

test('an answer that is a record of its own words is neither a list with a length nor of another workspace', async () => {
  const files = [{ ...LAMPS, reads: { ...LAMPS.reads, find: { run: ['lamp', 'search', '{query}'], rows: answer => Object.entries(answer).map(([key, value]) => ({ key, value })), row: x => ({ id: x.key, value: x.value }) } } }];
  const f = lamps({ files, answers: { 'lamp search': { total: 7, has_more: true, workspace_id: 'E27' } } });
  assert.deepEqual(await f.read('lamps', 'find', { query: '灯' }), { ok: true, rows: [{ id: 'total', value: 7 }, { id: 'has_more', value: true }, { id: 'workspace_id', value: 'E27' }], total: 3 });
});

test('a row of another workspace spoils an answer, except in a list that is about all of them', async () => {
  const sum = { run: ['lamp', 'list'], others: ['places'], row: x => ({ here: x.places.length }) }, f = lamps({ files: [{ ...LAMPS, reads: { ...LAMPS.reads, sum } }] });
  const read = async (name, answer) => { f.answers['lamp list'] = answer; const out = await f.read('lamps', name); return out.error || out.record?.here || out.rows.length; };
  const places = [{ workspace_id: WORKSPACE }, { workspace_id: GONE }];
  assert.deepEqual([await read('sum', { places }), await read('sum', { places, rooms: [{ workspace_id: GONE }] }), await read('sum', { places, workspace_id: GONE }), await read('list', { lamps: [], places })], [2, 'SCOPE_MISMATCH', 'SCOPE_MISMATCH', 'SCOPE_MISMATCH']);
});

test('a reply stays under its size, and an answer that is too long for the program is no answer', async () => {
  const files = [{ ...LAMPS, reads: { ...LAMPS.reads, find: { run: ['lamp', 'search', '{query}'], rows: a => a, row: x => ({ text: prose(x.text) }) } } }];
  const f = lamps({ files, answers: { 'lamp search': Array.from({ length: 60 }, () => ({ text: '长'.repeat(20000) })) } });
  const out = await f.read('lamps', 'find', { query: '灯' });
  assert.deepEqual([out.ok, out.cut, out.total], [true, true, 60]);
  assert.ok(out.rows.length >= 10 && Buffer.byteLength(JSON.stringify(out)) <= 700 * 1024);
  for (const text of ['[{"text":"x', '[]']) {
    f.answers['lamp search'] = { ...said(0, '', text), truncated: true };
    assert.deepEqual(await f.read('lamps', 'find', { query: '灯' }), fail('SCHEMA_UNKNOWN'), text);
  }
  f.answers['lamp search'] = said(0, '', '[{"text":"a","text":"b"}]');
  assert.deepEqual(await f.read('lamps', 'find', { query: '灯' }), fail('SCHEMA_UNKNOWN'), 'a field twice');
});

// ---- How a command ends ----

test('a read that fails says why, in codes that tell a missing right from a lost connection', async () => {
  const f = lamps();
  for (const [answer, code, reason] of [[said(3, 'You do not have permission to access this resource. Check the workspace.'), 'NOT_ALLOWED'], [said(1, 'HTTP 403 LAB-401'), 'NOT_ALLOWED'], [said(1, 'odd state of LAB-403'), 'UNKNOWN'],
    [said(3, 'Your session has expired or you are not signed in.'), 'AUTH_REQUIRED'], [said(3, 'Please run the login first.'), 'AUTH_REQUIRED'], [said(1, "Not authenticated. Run 'multica login'."), 'AUTH_REQUIRED'], [said(1, 'Token is invalid or expired.'), 'AUTH_REQUIRED'], [said(4, 'The requested resource was not found.'), 'GONE'], [said(1, '404 page'), 'GONE'],
    [said(5, 'Invalid request: the lamp is broken, see https://x.example.test'), 'REFUSED', 'the lamp is broken, see …'], [said(1, 'Too many requests. Please wait.'), 'BUSY'],
    [said(2, 'Request timed out: the server did not respond in time.'), 'TIMEOUT'], [said(1, 'unknown flag: --with-old'), 'CLI_UNSUPPORTED'], [said(1, 'The service is unavailable.'), 'UNKNOWN'],
    [said(-1, ''), 'UNKNOWN'], [Object.assign(new Error(), { code: 'TIMEOUT' }), 'TIMEOUT'], [Object.assign(new Error(), { code: 'CLI_CHANGED' }), 'CLI_CHANGED']]) {
    f.answers['lamp list'] = answer;
    assert.deepEqual(await f.read('lamps', 'list'), fail(code, reason), answer.stderr ?? code);
  }
});

test('a change that was turned down is told apart from one that may have been made', async () => {
  const f = lamps(), end = async answer => { f.answers['lamp update'] = answer; const out = await update(f, { name: '灯' }); assert.equal(f.took().online.length, 1, 'sent once'); return out; };
  for (const [answer, code, reason] of [[said(1, 'Request conflict: a lamp with this name exists'), 'REFUSED', 'a lamp with this name exists'],
    [said(5, 'The request was invalid. Check the values you provided.'), 'REFUSED'], [said(3, 'You do not have permission to access this resource.'), 'NOT_ALLOWED'], [said(4, 'not found'), 'GONE'],
    [said(1, '429'), 'BUSY'],
    [said(1, '--watts must be between 1 and 40 (got 60)'), 'REFUSED', '--watts must be between 1 and 40 (got 60)'], [said(1, 'invalid argument "x" for "--watts" flag'), 'REFUSED', 'invalid argument "x" for "--watts" flag'],
    ...['UNSUPPORTED', 'LINE_TOO_LONG'].map(code => [Object.assign(new Error(), { code }), code])]) assert.deepEqual(await end(answer), fail(code, reason), answer.stderr ?? code);
  for (const answer of [said(2, 'Request timed out'), said(1, 'The service is unavailable (server error).'), said(1, 'something odd'), said(-1, ''), said(3, 'Your session has expired'),
    ...['TIMEOUT', 'ROUTE_REFUSED', 'CLI_CHANGED', 'ACTOR_CHANGED', 'SCHEMA_UNKNOWN'].map(code => Object.assign(new Error(), { code }))]) {
    assert.deepEqual(await end(answer), fail('EDIT_UNCERTAIN'), answer.stderr ?? answer.code);
  }
  assert.equal(runs.outcome({ code: 1, stdout: '{"error":"x"}', stderr: '' }).code, 'UNKNOWN');
});

test('a command that ran and did nothing says so in its own words where the file knows them', async () => {
  const f = lamps(), blink = answer => { f.answers['lamp blink'] = answer; return f.act('lamps', 'blink', { id: LAMP }); };
  assert.deepEqual(await blink({ times: 3 }), { ok: true, id: LAMP, note: 'Blinked 3' });
  assert.deepEqual(await blink(said(1, 'lamp did not blink (status: skipped): no power', '{"times":0}')), fail('REFUSED', 'lamp did not blink (status: skipped): no power'));
  assert.deepEqual(await blink(said(1, 'odd', '{"times":0}')), fail('EDIT_UNCERTAIN'));
});

test('a command may say in its JSON that it did nothing, and what its file knows counts before any other words', async () => {
  const idle = LAMPS.acts.blink.nothing, act = nothing => { const f = lamps({ files: [{ ...LAMPS, acts: { blink: { ...LAMPS.acts.blink, nothing } } }] }); return answer => { f.answers['lamp blink'] = answer; return f.act('lamps', 'blink', { id: LAMP }); }; };
  const read = act((answer, code) => code === 1 && answer.failed ? answer.failed[0].error : '');
  assert.deepEqual(await read(said(1, '1 of 1 lamps failed', '{"failed":[{"error":"no power"}]}')), fail('REFUSED', 'no power'));
  assert.deepEqual([await read(said(1, '1 of 1 lamps failed', '{"failed":[{}]}')), await read(said(1, '1 of 1 lamps failed', '[1]')), await read(said(1, '1 of 1 lamps failed'))], Array(3).fill(fail('EDIT_UNCERTAIN')));
  assert.deepEqual(await read(said(0, '', '{"times":2,"failed":[{"error":"x"}]}')), { ok: true, id: LAMP, note: 'Blinked 2' });
  assert.deepEqual(await act(idle)(said(1, 'lamp did not blink: no power (Invalid request: 403)')), fail('REFUSED', 'lamp did not blink: no power (Invalid request: 403)'));
  assert.deepEqual(await act(idle)(said(1, 'Invalid request: no lamp\nlamp did not blink')), fail('REFUSED', 'lamp did not blink'));
  // Its own refusal of a value may name the option in front.
  assert.deepEqual(await act(idle)(said(1, '--times: "x" is not a number')), fail('REFUSED', '--times: "x" is not a number'));
  assert.deepEqual(await act(idle)(said(1, 'odd --times: x')), fail('EDIT_UNCERTAIN'));
});

test('a change brings back what its page shows next, and stands without it', async () => {
  const f = lamps();
  const changed = await update(f, { name: '灯' });
  assert.deepEqual([changed.id, changed.read, changed.record.note], [LAMP, 'open', '客厅']);
  assert.equal(f.took().online.length, 1, 'the command answered with the record');
  const made = await f.act('lamps', 'create', { values: { name: '灯' } });
  assert.deepEqual([made.id, made.record.id, made.record.owner.name], [id(12), id(12), '阿杏']);
  f.took();
  const swapped = await f.act('lamps', 'swap', { id: LAMP, sub: SECOND });
  assert.deepEqual([swapped.id, swapped.read, swapped.asked, swapped.rows.length, f.took().online.map(x => x[1])], [LAMP, 'list', {}, 2, ['swap', 'list']]);
  assert.deepEqual(await f.act('lamps', 'remove', { id: LAMP }), { ok: true, id: LAMP });
  assert.deepEqual(f.took().online[0].slice(1), ['delete', LAMP, '--yes', '--output', 'json']);
  for (const answer of [said(0, '', 'Updated.'), said(0, ''), { odd: true }, { ...row(11) }, { ...said(0, '', '{"id'), truncated: true }]) {
    f.answers['lamp update'] = answer;
    assert.deepEqual(await update(f, { name: '灯' }), { ok: true, id: LAMP }, JSON.stringify(answer));
  }
  // A new record whose ID stands somewhere else, and one that is a part of another record.
  f.answers['lamp get'] = { ...row(13), note: '' };
  f.answers['lamp hang'] = { lamp: { id: id(13).toUpperCase() } };
  const hung = await f.act('lamps', 'hang');
  assert.deepEqual([hung.id, hung.read, hung.asked, hung.record.id], [id(13), 'open', { id: id(13) }, id(13)]);
  f.answers['lamp screw'] = { bulbs: [{ id: BULB, kind: 'E27' }], id: BULB };
  const screwed = await f.act('lamps', 'screwIn', { id: LAMP });
  assert.deepEqual([screwed.id, screwed.asked, screwed.record], [BULB, { id: LAMP, sub: BULB }, { id: BULB, kind: 'E27' }]);
  f.answers['lamp create'] = said(0, '', 'Created.');
  assert.deepEqual(await f.act('lamps', 'create', { values: { name: '灯' } }), { ok: true });
  f.answers['lamp list'] = said(2, 'timed out');
  assert.deepEqual(await f.act('lamps', 'swap', { id: LAMP, sub: SECOND }), { ok: true, id: LAMP });
});

// ---- The files ----

test('each area finds all of its commands and options in the official program', async () => {
  // All of area-help.js. Of a command that several areas need, the page with the most options counts.
  const commands = {};
  for (const [path, page] of Object.values(help).flatMap(Object.entries)) if (page.length > (commands[path] || []).length) commands[path] = page;
  const f = stand({ commands }), { areas: listed } = await f.run('areaInfo', { directory: '/trusted/sample cli', fingerprint: f.fingerprint });
  assert.deepEqual(listed, areas.FILES.map(area => area.key));
  for (const { key, reads, acts = {} } of areas.FILES) {
    const info = await f.info(key);
    assert.deepEqual([info.reads, Object.keys(info.acts)], [Object.keys(reads), Object.keys(acts)], key + ': its commands belong into area-help.js');
    for (const [name, act] of Object.entries(acts)) assert.deepEqual(names(info.acts[name].fields), Object.keys(act.fields || {}), key + ' ' + name);
  }
});

test('each area file is listed once, and one with a mistake never loads', () => {
  const root = path.resolve(import.meta.dirname, '../../../plugin/node/multica/areas');
  const files = fs.readdirSync(root).filter(name => name.endsWith('.cjs') && !['index.cjs', 'support.cjs'].includes(name));
  for (const name of files) {
    const file = require(path.join(root, name));
    assert.equal(areas.FILES.filter(listed => listed === file).length, 1, name);
    assert.equal(file.key + '.cjs', name);
  }
  assert.equal(areas.FILES.length, files.length);
  const load = edit => () => { const file = { ...LAMPS, reads: { ...LAMPS.reads }, acts: { ...LAMPS.acts } }; edit(file); areas.createAreas({ files: [file] }); };
  load(() => {})();
  for (const [edit, message] of [[x => { x.key = 'Lamps'; }, /key/], [x => { x.colour = 1; }, /colour/], [x => { x.groups = ['lamp; rm']; }, /groups/], [x => { x.reads.list = { ...x.reads.list, run: ['lamp', '--all'] }; }, /list/],
    [x => { x.reads.list = { ...x.reads.list, run: ['{id}'] }; }, /list/], [x => { x.reads.list = { ...x.reads.list, run: ['lamp', '{id}', 'list'] }; }, /list/],
    [x => { x.reads.list = { ...x.reads.list, names: ['lamps'] }; }, /list/], [x => { x.reads.list = { ...x.reads.list, limit: 3 }; }, /limit/], [x => { x.reads.list = { ...x.reads.list, id: true }; }, /list/], [x => { x.acts.swap = { ...x.acts.swap, after: 'nothing' }; }, /swap/],
    [x => { x.acts.create = { run: ['lamp', 'create'], fields: { name: { flag: 'name', kind: 'word' } } }; }, /name/], [x => { x.acts.create = { run: ['lamp', 'create'], fields: { name: { kind: 'line' } } }; }, /name/],
    [x => { x.acts.create = { run: ['lamp', 'create'], fields: { name: { flag: 'name', kind: 'line', optional: true } } }; }, /optional/], [x => { x.reads.list = { ...x.reads.list, needs: ['dark'] }; }, /list needs/]]) {
    assert.throws(load(edit), message);
  }
  assert.throws(() => areas.createAreas({ files: [LAMPS, { ...LAMPS }] }), /lamps/);
});
