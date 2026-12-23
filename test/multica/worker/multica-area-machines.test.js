// The area of machines: how the runtimes of a board become one record per machine, what it is called and what it used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { MACHINES, AGENTS } from './fixtures/area-help.js';

const [CLAUDE, CODEX, GEMINI, CLOUD, IMAC] = [20, 21, 22, 23, 24].map(id), [HELPER, KEEPER, PACKER, OLD] = [10, 11, 12, 13].map(id);
const STUDIO = id(90), HOME = 'home-imac-01';
const at = '2026-03-01T08:00:00Z', iso = '2026-03-01T08:00:00.000Z';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
// A runtime as a board tells of it: one tool on one machine, named after both, with the login of a person in the host.
const runtime = (n, daemon, tool, more = {}) => ({ id: n, workspace_id: WORKSPACE, daemon_id: daemon, name: tool + ' (moss@studio.local)', custom_name: null, runtime_mode: 'local', provider: tool.toLowerCase(),
  launch_header: tool + ' Code', status: 'online', device_info: 'moss@studio.local · 2.1.40 (' + tool + ' Code)', metadata: { version: '2.1.40 (' + tool + ' Code)', cli_version: '2.6.1', launched_by: 'desktop', capabilities: ['x'] },
  owner_id: ACTOR, visibility: 'private', profile_id: null, max_concurrent_tasks: null, last_seen_at: at, created_at: at, updated_at: at, ...more });
const LIST = [runtime(IMAC, HOME, 'Claude', { name: 'Claude (home-imac.lan)', device_info: 'home-imac.lan · 2.0.1 (Claude Code)', status: 'offline', owner_id: OTHER, last_seen_at: '2026-02-11T08:00:00Z', metadata: { cli_version: '2.4.0' } }),
  runtime(CLAUDE, STUDIO, 'Claude', { custom_name: '工作室 Mac', max_concurrent_tasks: 3 }), runtime(CLOUD, null, 'Codex', { name: 'Codex (云端 1 号)', runtime_mode: 'cloud', device_info: '', owner_id: null, visibility: 'public', last_seen_at: '2026-02-28T08:00:00Z' }),
  runtime(CODEX, STUDIO.toUpperCase(), 'Codex', { custom_name: '工作室 Mac', status: 'offline', metadata: { version: 'codex-cli 0.92.0', cli_version: '2.5.0' }, last_seen_at: '2026-02-20T08:00:00Z', created_at: '2026-02-01T08:00:00Z' })];
const agent = (n, name, machines, more = {}) => ({ id: n, workspace_id: WORKSPACE, name, runtime_id: machines[0], runtime_ids: machines, status: 'idle', skills: [], ...more });
const PEOPLE = [agent(HELPER, '小岛助手', [CLAUDE], { status: 'working' }), agent(KEEPER, '评审员', [CLAUDE, CODEX], { status: 'working' }), agent(PACKER, '打包机器人', [IMAC]), agent(OLD, '旧助手', [CODEX], { status: 'working', archived_at: at })];
const board = (answers = {}, commands = MACHINES) => stand({ commands, answers: { 'runtime list': LIST, 'agent list': PEOPLE, ...answers } });
const rows = async (list, agents = PEOPLE) => { const out = await board({ 'runtime list': list, 'agent list': agents }).read('machines', 'list'); assert.equal(out.ok, true, JSON.stringify(out)); return out.rows; };
const sent = f => f.took().online.map(args => args.slice(0, -2));

test('a machine is one record made of its runtimes, those that are there first and then those seen last', async () => {
  const f = board(), { rows, total } = await f.read('machines', 'list');
  assert.deepEqual(rows[0], { id: STUDIO, name: '工作室 Mac', online: true, system: '', version: '2.6.1', count: 2, busy: 2, seen: iso, mine: true, owner: { kind: 'member', id: ACTOR, name: '阿杏' },
    runtimes: [{ id: CLAUDE, name: 'Claude', provider: 'claude', online: true }, { id: CODEX, name: 'Codex', provider: 'codex', online: false }] });
  assert.deepEqual([total, rows.map(x => [x.id, x.name, x.online, x.mine, x.busy, x.version, x.newer])], [3, [[STUDIO, '工作室 Mac', true, true, 2, '2.6.1', undefined],
    [CLOUD, '云端 1 号', true, false, 0, '2.6.1', undefined], [HOME, 'home-imac', false, false, 0, '2.4.0', '2.6.1']]]);
  assert.deepEqual(sent(f), [['runtime', 'list'], ['agent', 'list', '--include-archived']]);
  assert.equal(/moss|\.local|\.lan|launched|capabilities/.test(JSON.stringify(rows)), false, 'no login, no domain, nothing about the program');
});

test('a machine goes by the name it was given, or else by the part of its host that people know', async () => {
  const name = async (...list) => (await rows(list.map((more, i) => runtime(id(30 + i), STUDIO, 'Claude', more))))[0].name;
  const host = value => ({ name: 'Claude (' + value + ')', device_info: value + ' · 2.1.40 (Claude Code)' });
  for (const [given, shown] of [['moss@studio.local', 'studio'], ['moss.rowan@studio-7.dev.example.com', 'studio-7'], ['LAB\\moss@studio', 'studio'], ['10.0.0.5', '10.0.0.5'], ['moss@10.0.0.5', '10.0.0.5'], ['10-0-0-5.lab.example.com', '10-0-0-5'],
    ['小岛的 Mac', '小岛的 Mac'], ['studio 1.2', 'studio 1.2']]) assert.equal(await name(host(given)), shown, given);
  assert.equal(await name({ name: 'Claude', device_info: 'moss@studio.local · 2.1.40 (Claude Code)' }), 'studio', 'out of what it says about itself');
  assert.equal(await name({ name: 'Claude', device_info: '2.1.40 (Claude Code)' }), 'Claude', 'a version is no host');
  assert.equal(await name({ name: 'Claude', device_info: null, metadata: null }), 'Claude');
  // Naming a machine names all of its runtimes. A name that only one of several has is that one's own.
  assert.equal(await name({ custom_name: '客厅' }), '客厅');
  assert.equal(await name({ custom_name: '客厅' }, { custom_name: '客厅' }, { custom_name: null }), '客厅', 'a tool that came later');
  assert.equal(await name({ custom_name: '我的 Claude' }, { custom_name: null }), 'studio');
  assert.equal(await name({ custom_name: '我的' }, { custom_name: '你的' }), 'studio');
  assert.equal(await name({ custom_name: 'moss@客厅' }), '客厅');
  const [machine] = await rows([runtime(CLAUDE, STUDIO, 'Claude', { custom_name: '我的 Claude' }), runtime(CODEX, STUDIO, 'Codex')]);
  assert.deepEqual(machine.runtimes.map(x => x.name), ['我的 Claude', 'Codex']);
});

test('an agent calls its machine by the same name', async () => {
  const f = board({}, { ...AGENTS, ...MACHINES }), { rows: machines } = await f.read('machines', 'list'), { rows } = await f.read('agents', 'list');
  const nameOf = runtime => machines.find(x => x.runtimes.some(r => r.id === runtime)).name;
  assert.deepEqual(rows.map(x => x.machine.name), rows.map(x => nameOf(x.machine.id)));
  assert.deepEqual(rows.map(x => x.machine.name), ['工作室 Mac', '工作室 Mac', 'home-imac', '工作室 Mac']);
});

test('a runtime without a daemon is a machine by itself, an odd one is left out and one of another workspace refuses the list', async () => {
  const list = await rows([runtime(CLOUD, null, 'Codex'), runtime(CODEX, '', 'Codex'), runtime(GEMINI, '-x', 'Gemini'), runtime(CLAUDE, 'a\nb', 'Claude'), { name: 'no ID' }, null]);
  assert.deepEqual(list.map(x => x.id).sort(), [CLAUDE, CODEX, GEMINI, CLOUD]);
  assert.deepEqual(await board({ 'runtime list': [runtime(CLAUDE, STUDIO, 'Claude'), runtime(CODEX, STUDIO, 'Codex', { workspace_id: GONE })] }).read('machines', 'list'), fail('SCOPE_MISMATCH'));
  assert.deepEqual(await board({ 'runtime list': { rows: 1 } }).read('machines', 'list'), fail('SCHEMA_UNKNOWN'));
  const many = await board({ 'runtime list': Array.from({ length: 1240 }, (_, i) => runtime(id(1000 + i), 'm' + (i >> 1), 'Claude')) }).read('machines', 'list');
  assert.deepEqual([many.rows.length, many.total, many.cut, many.rows[0].count], [500, 620, true, 2]);
});

test('a machine tells its version of multica and which newer one there is among the machines', async () => {
  const versions = async (...list) => (await rows(list.map((version, i) => runtime(id(30 + i), 'm' + i, 'Claude', { metadata: { cli_version: version } })))).map(x => [x.version, x.newer]);
  assert.deepEqual(await versions('2.4.9', '2.4.10', 'v2.4.10', '0.17.1'), [['2.4.9', '2.4.10'], ['2.4.10', undefined], ['v2.4.10', undefined], ['0.17.1', '2.4.10']]);
  // A build in between is newer for nobody else, and what is no version is not compared.
  assert.deepEqual(await versions('2.4.9', '2.5.0-rc.1', '2.4.8-3-gabc1234', 'dev', undefined), [['2.4.9', undefined], ['2.5.0-rc.1', undefined], ['2.4.8-3-gabc1234', '2.4.9'], ['dev', undefined], ['', undefined]]);
  // The runtime heard from last tells it: one that was taken off keeps the version of its last day.
  const [machine] = await rows([runtime(CODEX, STUDIO, 'Codex', { status: 'offline', metadata: { cli_version: '1.2.0' } }), runtime(CLAUDE, STUDIO, 'Claude', { metadata: { cli_version: '2.6.1' }, last_seen_at: '2026-02-01T08:00:00Z' })]);
  assert.deepEqual([machine.version, machine.seen], ['2.6.1', iso]);
});

test('the system of a machine shows where a runtime names one, and never the version of a tool in its place', async () => {
  const system = async (device_info, version = '2.1.40 (Claude Code)') => (await rows([runtime(CLAUDE, STUDIO, 'Claude', { device_info, metadata: { version } })]))[0].system;
  assert.deepEqual([await system('moss@studio · macOS 26.1'), await system('studio · 2.1.40 (Claude Code)'), await system('studio · macOS 26.1 · 2.1.40 (Claude Code)'), await system('studio · claude 2.1.40', '2.1.40'), await system('studio · v3.1', ''), await system('studio')],
    ['macOS 26.1', '', 'macOS 26.1', '', '', '']);
});

test('how many agents are at work on a machine is only told when they cannot be elsewhere', async () => {
  const list = [runtime(CLAUDE, STUDIO, 'Claude'), runtime(CODEX, STUDIO, 'Codex'), runtime(IMAC, HOME, 'Claude')], busy = async (...agents) => Object.fromEntries((await rows(list, agents)).map(x => [x.id, x.busy]));
  const at = (n, machines) => agent(n, '助手', machines, { status: 'working' });
  assert.deepEqual(await busy(at(HELPER, [CLAUDE, CODEX]), at(KEEPER, [CODEX])), { [STUDIO]: 2, [HOME]: 0 }, 'on two tools of one machine');
  assert.deepEqual(await busy(at(HELPER, [CLAUDE, IMAC])), { [STUDIO]: null, [HOME]: null });
  assert.deepEqual(await busy(at(HELPER, [CLAUDE, IMAC]), at(KEEPER, [CLAUDE])), { [STUDIO]: 1, [HOME]: null });
  const f = board({ 'runtime list': list, 'agent list': said(3, 'You do not have permission to access this resource.') });
  assert.deepEqual((await f.read('machines', 'list')).rows.map(x => x.busy), [null, null], 'nobody knows the agents');
});

test('an open machine adds each of its runtimes with its tool, limit and agents, whose it is and since when', async () => {
  const f = board(), { record } = await f.read('machines', 'open', { id: STUDIO.toUpperCase() });
  assert.deepEqual(record.runtimes, [{ id: CLAUDE, name: 'Claude', provider: 'claude', online: true, version: '2.1.40', limit: 3, busy: 1, shared: false, agents: [{ kind: 'agent', id: HELPER, name: '小岛助手' }, { kind: 'agent', id: KEEPER, name: '评审员' }] },
    { id: CODEX, name: 'Codex', provider: 'codex', online: false, version: '0.92.0', limit: null, busy: null, shared: false, agents: [{ kind: 'agent', id: KEEPER, name: '评审员' }] }]);
  assert.deepEqual([record.id, record.busy, record.owner, record.created, record.more], [STUDIO, 2, { kind: 'member', id: ACTOR, name: '阿杏' }, '2026-02-01T08:00:00.000Z', undefined]);
  assert.deepEqual(sent(f), [['runtime', 'list'], ['agent', 'list', '--include-archived']]);
  const cloud = (await f.read('machines', 'open', { id: CLOUD })).record;
  assert.deepEqual([cloud.owner, cloud.runtimes[0].shared, cloud.runtimes[0].agents], [null, true, []]);
  assert.deepEqual(sent(f), [['runtime', 'list']], 'the agents are known');
  assert.deepEqual((await f.read('machines', 'open', { id: HOME })).record.newer, '2.6.1', 'the other machines tell');
  assert.deepEqual(await f.read('machines', 'open', { id: 'gone-1' }), fail('GONE'));
  // Somebody may use it who is named, and a version that is only a word stays one.
  f.answers['runtime list'] = [runtime(CLAUDE, STUDIO, 'Claude', { shared_with: [OTHER], metadata: { version: 'nightly' } })];
  const { runtimes } = (await f.read('machines', 'open', { id: STUDIO })).record;
  assert.deepEqual([runtimes[0].shared, runtimes[0].version], [true, 'nightly']);
});

const used = (date, more = {}) => ({ runtime_id: CLAUDE, date, provider: 'claude', model: 'claude-opus', input_tokens: 100, output_tokens: 20, cache_read_tokens: 1000, cache_write_tokens: 50, cost_usd_ticks: 0,
  uncosted_input_tokens: 0, uncosted_output_tokens: 0, uncosted_cache_read_tokens: 0, uncosted_cache_write_tokens: 0, ...more });

test('the use of one runtime is told by the day, over all its models, with the money as far as anybody named it', async () => {
  const f = board({ 'runtime usage': [used('2026-03-02', { cost_usd_ticks: 12_345_600_000 }), used('2026-03-01', { cost_usd_ticks: 5_000_000_000 }), used('2026-03-02', { model: 'claude-sonnet', uncosted_input_tokens: 100, uncosted_output_tokens: 20 }),
    used('2026-02-28', { uncosted_input_tokens: 100, uncosted_output_tokens: 20, uncosted_cache_read_tokens: 1000, uncosted_cache_write_tokens: 50 }), used('yesterday'), null] });
  const { record } = await f.read('machines', 'usage', { id: STUDIO, sub: CLAUDE, days: 7 });
  assert.deepEqual(record, { id: CLAUDE, days: [{ date: '2026-02-28', input: 100, output: 20, cache: 1050, cost: null, unpriced: 1170 }, { date: '2026-03-01', input: 100, output: 20, cache: 1050, cost: 0.5, unpriced: 0 },
    { date: '2026-03-02', input: 200, output: 40, cache: 2100, cost: 1.2346, unpriced: 120 }], total: { input: 400, output: 80, cache: 4200, cost: 1.7346, unpriced: 1290 } });
  // Seven days with today among them: the board counts today besides the days it is asked for.
  assert.deepEqual(sent(f), [['runtime', 'usage', CLAUDE, '--days=6']]);
  await f.read('machines', 'usage', { id: STUDIO, sub: CLAUDE, days: 1 });
  assert.deepEqual(sent(f), [['runtime', 'usage', CLAUDE, '--days=1']], 'none is no number of days');
  // Paid for in another way it costs nothing, and without any word about money nobody knows.
  f.answers['runtime usage'] = [used('2026-03-01')];
  assert.equal((await f.read('machines', 'usage', { id: STUDIO, sub: CLAUDE })).record.total.cost, 0);
  f.answers['runtime usage'] = [used('2026-03-01', { cost_usd_ticks: undefined })];
  assert.equal((await f.read('machines', 'usage', { id: STUDIO, sub: CLAUDE })).record.total.cost, null);
  f.answers['runtime usage'] = [];
  assert.deepEqual((await f.read('machines', 'usage', { id: STUDIO, sub: CLAUDE })).record, { id: CLAUDE, days: [], total: { input: 0, output: 0, cache: 0, cost: null, unpriced: 0 } });
  assert.deepEqual(sent(f)[0], ['runtime', 'usage', CLAUDE]);
  for (const p of [{ sub: CLAUDE }, { id: STUDIO }, { id: STUDIO, sub: 'x' }, { id: '--all', sub: CLAUDE }, { id: STUDIO, sub: CLAUDE, days: 366 }]) assert.deepEqual(await f.read('machines', 'usage', p), fail('INVALID_PARAMS'), JSON.stringify(p));
  const g = board({ 'runtime usage': [] }, { ...MACHINES, 'runtime usage': MACHINES['runtime usage'].filter(x => !x.startsWith('days')) });
  assert.deepEqual([await g.read('machines', 'usage', { id: STUDIO, sub: CLAUDE, days: 7 }), (await g.read('machines', 'usage', { id: STUDIO, sub: CLAUDE })).ok], [fail('CLI_UNSUPPORTED'), true]);
});

test('the runs of a runtime by the hour of the day', async () => {
  const f = board({ 'runtime activity': [{ hour: 9, count: 12 }, { hour: 0, count: 1 }, { hour: 24, count: 1 }, { hour: 'x', count: 1 }] });
  assert.deepEqual((await f.read('machines', 'activity', { id: HOME, sub: IMAC })).rows, [{ hour: 9, count: 12 }, { hour: 0, count: 1 }]);
  assert.deepEqual(sent(f), [['runtime', 'activity', IMAC]]);
});

test('what the official program offers for machines, and an older one', async () => {
  const f = board(), { reads, acts, more } = await f.info('machines');
  assert.deepEqual([reads, Object.keys(acts), more], [['list', 'open', 'usage', 'activity'], ['rename', 'limit', 'update', 'delete'], []], 'custom runtimes are left to the command page');
  assert.deepEqual([acts.rename.fields, acts.limit.fields], [[{ name: 'name', kind: 'line', clear: true, max: 100 }, { name: 'whole', kind: 'bool' }], [{ name: 'limit', kind: 'number', clear: true, min: 1 }]]);
  assert.deepEqual([acts.update, acts.delete], [{ fields: [{ name: 'version', kind: 'line', required: true, max: 60 }], extra: [], wakes: true }, { fields: [{ name: 'unbind', kind: 'bool' }], extra: [], danger: true }]);
  assert.equal(f.took().help.some(page => page.startsWith('runtime profile ')), false);
  const { ['runtime concurrency']: _, ...older } = { ...MACHINES, 'runtime rename': ['<runtime-id> <name>', 'Name a runtime'] };
  const less = (await board({}, older).info('machines')).acts;
  assert.deepEqual([Object.keys(less), less.rename.fields.map(x => x.name)], [['rename', 'update', 'delete'], ['name']]);
});

test('each change is one command for a runtime, after which the machine is read again', async () => {
  const f = board({ 'runtime rename': LIST[1], 'runtime concurrency': LIST[1], 'runtime delete': { id: CODEX, deleted: true }, 'runtime update': { id: id(99), runtime_id: CLAUDE, status: 'pending', target_version: '2.6.1' } });
  await f.read('machines', 'list');
  f.took();
  const act = async (name, values) => { const out = await f.act('machines', name, { id: STUDIO, sub: CLAUDE, values }); assert.deepEqual([out.ok, out.id], [true, STUDIO], name + JSON.stringify(out)); return { ...out, sent: sent(f) }; };
  const renamed = await act('rename', { name: '客厅', whole: true });
  assert.deepEqual([renamed.read, renamed.record.id, renamed.sent], ['open', STUDIO, [['runtime', 'rename', CLAUDE, '客厅', '--machine'], ['runtime', 'list']]]);
  assert.deepEqual((await act('rename', { name: '' })).sent[0], ['runtime', 'rename', CLAUDE, '']);
  assert.deepEqual((await act('limit', { limit: 4 })).sent[0], ['runtime', 'concurrency', CLAUDE, '4']);
  assert.deepEqual((await act('limit', { limit: null })).sent[0], ['runtime', 'concurrency', CLAUDE, 'none']);
  assert.deepEqual((await act('delete', { unbind: true })).sent[0], ['runtime', 'delete', CLAUDE, '--cascade']);
  assert.deepEqual((await act('delete')).sent, [['runtime', 'delete', CLAUDE], ['runtime', 'list']]);
  // The machine fetches it by itself later on, so there is nothing new to read.
  assert.deepEqual(await act('update', { version: '2.6.1' }), { ok: true, id: STUDIO, sent: [['runtime', 'update', CLAUDE, '--target-version=2.6.1']] });
  // With its last runtime the machine is gone. The change stands.
  f.answers['runtime list'] = [];
  assert.deepEqual((await act('delete')).record, undefined);
});

test('the board says no in its own words, and an end nobody knows is no refusal', async () => {
  const f = board(), end = async (path, answer, act, values) => { f.answers[path] = answer; return f.act('machines', act, { id: STUDIO, sub: CLAUDE, values }); };
  assert.deepEqual(await end('runtime delete', said(1, 'delete runtime: runtime has active agents bound to it (小岛助手 (' + HELPER + '), 评审员 (' + KEEPER + ')); rebind them to another runtime first, or rerun with --cascade to unbind them'), 'delete'),
    fail('REFUSED', 'runtime has active agents bound to it (小岛助手 (…), 评审员 (…))'));
  assert.deepEqual(await end('runtime delete', said(1, 'delete runtime: incomplete active-agent snapshot; no agents were unbound'), 'delete', { unbind: true }), fail('REFUSED', 'delete runtime: incomplete active-agent snapshot; no agents were unbound'));
  assert.deepEqual(await end('runtime concurrency', said(1, 'limit must be "none" or an integer between 1 and 50'), 'limit', { limit: 99 }), fail('REFUSED', 'limit must be "none" or an integer between 1 and 50'));
  assert.deepEqual(await end('runtime update', said(1, 'Request conflict: a CLI restart is active'), 'update', { version: '2.6.2' }), fail('REFUSED', 'a CLI restart is active'));
  assert.deepEqual(await end('runtime rename', said(3, 'You do not have permission to access this resource.'), 'rename', { name: '客厅' }), fail('NOT_ALLOWED'));
  for (const answer of [Object.assign(new Error(), { code: 'TIMEOUT' }), said(1, 'cascade delete runtime: server refused confirmation'), said(1, 'odd')]) {
    assert.deepEqual(await end('runtime delete', answer, 'delete', { unbind: true }), fail('EDIT_UNCERTAIN'));
  }
  f.took();
  for (const [act, p] of [['rename', { id: STUDIO, sub: CLAUDE }], ['rename', { id: STUDIO, sub: CLAUDE, values: { name: '--machine' } }], ['rename', { id: STUDIO, values: { name: 'x' } }], ['limit', { id: STUDIO, sub: CLAUDE, values: { limit: 0 } }],
    ['limit', { id: STUDIO, sub: CLAUDE, values: { limit: 'none' } }], ['update', { id: STUDIO, sub: CLAUDE, values: {} }], ['delete', { sub: CLAUDE }], ['delete', { id: STUDIO, sub: HOME }]]) {
    assert.deepEqual(await f.act('machines', act, p), fail('INVALID_PARAMS'), act + JSON.stringify(p));
  }
  assert.equal(f.took().online.length, 0);
});
