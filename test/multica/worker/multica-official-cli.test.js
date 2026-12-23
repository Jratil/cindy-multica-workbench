// The worker on the official CLI as it was last recorded (scripts/cli-facts.mjs): what a newer release renames shows up here
// once that release is recorded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { collect, commandsOf, factsOf, helpText, readRecord, recordText, scan, standIn, FILE } from '../../../scripts/cli-facts.mjs';

const require = createRequire(import.meta.url);
const root = '../../../plugin/node/multica/';
const { discover, parseHelp, PATHS } = require(root + 'cli/discovery.cjs');
const { parseNode, scanResult } = require(root + 'cli/scan.cjs');
const registry = require(root + 'features/index.cjs');
const recorded = readRecord();

const probe = facts => discover(standIn(facts), Date.now);
const table = async facts => scanResult(await scan(standIn(facts))).features;
const missing = rows => rows.filter(row => !row.ok).map(row => row.key + ': ' + row.missing.join(', '));

test('the official CLI serves every feature of the window, linked pull requests included', async () => {
  const rows = await table(recorded);
  assert.equal(rows.length, registry.FEATURES.length);
  assert.deepEqual(missing(rows), []);
  const plan = await probe(recorded);
  assert.equal(plan.version, recorded.version);
  assert.equal(plan.partial, false, 'the strict parser reads every page the window asks for');
  assert.deepEqual(registry.CAPABILITIES.filter(name => !plan.capabilities[name]), []);
  assert.deepEqual(plan.ways, { rerun: 'run' });
  assert.deepEqual(Object.fromEntries(Object.entries(plan.extras.reads).map(([section, read]) => [section, read.path.join(' ')])), {
    activity: 'issue timeline', properties: 'issue property list', pulls: 'issue pull-requests', wakeups: 'issue wakeup list',
    runs: 'issue runs', projects: 'project list', projectName: 'project get',
  });
  assert.deepEqual(plan.extras.editable, ['title', 'status', 'priority', 'start', 'due', 'assignee', 'project']);
  // The commands of the ways it does not need are not reported as missing.
  assert.ok(!plan.missing.some(item => /rerun/.test(item)), plan.missing.join(', '));
});

test('the feature table and the strict parser agree on every feature, so none is offered that cannot run', async () => {
  const strict = registry.evaluate((await probe(recorded)).tree).rows;
  const shown = new Map((await table(recorded)).map(row => [row.key, row]));
  for (const row of strict) assert.deepEqual(row, shown.get(row.key), row.key);
});

test('the official CLI serves every read, act and field of the areas nobody else has', async () => {
  const { createAreas, FILES } = require(root + 'areas/index.cjs'), areas = createAreas(), lacks = [];
  for (const { key, reads, acts } of FILES.filter(({ key }) => ['inbox', 'docs', 'views', 'quickActions'].includes(key))) {
    const found = await areas.info(key, standIn(recorded), recorded.version);
    lacks.push(...Object.keys(reads).filter(name => !found.reads.includes(name)).map(name => key + ' ' + name));
    for (const [name, { fields = {} }] of Object.entries(acts)) {
      if (!found.acts[name]) lacks.push(key + ' ' + name);
      else lacks.push(...Object.keys(fields).filter(field => !found.acts[name].fields.some(x => x.name === field)).map(field => [key, name, field].join(' ')));
    }
  }
  assert.deepEqual(lacks, []);
});

test('a command, argument or flag changed by a release turns its feature off, by name', async () => {
  const changed = edit => {
    const facts = structuredClone(recorded);
    edit(facts.commands);
    return facts;
  };
  const rename = (from, to) => commands => {
    commands[to] = commands[from];
    delete commands[from];
  };
  for (const [edit, off] of [
    [rename('issue rerun-task', 'issue repeat'), ['rerun: issue rerun-task']],
    [commands => { commands['issue rerun-task'].usages = ['<issue-id> <run-id>']; }, ['rerun: issue rerun-task']],
    [commands => { commands['issue pull-requests'].usages = ['<command>']; }, ['pulls: issue pull-requests --output']],
    [commands => { delete commands['issue update'].flags['remove-blocked-by']; },
      ['dependencies: issue update --remove-blocked-by', 'blockers: issue update --remove-blocked-by']],
    [commands => { commands['issue update'].flags['blocked-by'] = 'bool'; }, ['dependencies: issue update --blocked-by', 'blockers: issue update --blocked-by']],
    // Words of the description in place of the type tell no type, in either parser.
    [commands => { commands['issue update'].flags['blocked-by'] = 'other'; }, ['dependencies: issue update --blocked-by', 'blockers: issue update --blocked-by']],
    [commands => { delete commands['issue cancel-task'].flags.issue; }, ['cancelRun: issue cancel-task --issue']],
  ]) {
    const facts = changed(edit);
    assert.deepEqual(missing(await table(facts)), off);
    assert.deepEqual(missing(registry.evaluate((await probe(facts)).tree).rows), off);
  }
  // A flag that becomes required is one the window does not send: the strict parser refuses the command.
  const strict = await probe(changed(commands => { commands['issue rerun-task'].flags.reason = 'string required'; }));
  assert.deepEqual([strict.partial, strict.capabilities.rerun], [true, false]);
});

test('the record holds every command, with names, arguments and types only', () => {
  assert.match(recorded.version, /^\d+\.\d+\.\d+$/);
  const paths = Object.keys(recorded.commands);
  assert.ok(commandsOf(recorded).length > 200);
  assert.deepEqual(paths.filter(path => path && !Object.hasOwn(recorded.commands, path.split(' ').slice(0, -1).join(' '))), [], 'the commands above each one are there');
  // A usage is made of <name>, [name], with alternatives and several of them, and of flags.
  const name = /^[a-z][a-z0-9_-]*$/, usage = /^(?:(?:<[a-z|-]+>(?:\.\.\.)?|\[[a-z<>|. -]+\](?:\.\.\.)?|--[a-z-]+)(?: |$))*$/;
  const fact = /^(?:bool|string|strings|stringArray|int|int32|float|duration|other)(?: json)?(?: calendar)?(?: inherited)?(?: required)?(?: repeatable)?(?: deprecated)?$/;
  const odd = [];
  for (const [path, facts] of Object.entries(recorded.commands)) {
    if (!path.split(' ').every(token => !path || name.test(token))) odd.push(path);
    if (facts.unreadable) {
      if (Object.keys(facts).length > 1) odd.push(path + ' (no page)');
      continue;
    }
    if (Object.keys(facts).some(key => !['usages', 'deprecated', 'flags'].includes(key))) odd.push(path + ' (fields)');
    for (const args of facts.usages) if (!usage.test(args)) odd.push(path + ' ' + args);
    for (const [flag, value] of Object.entries(facts.flags)) if (!name.test(flag) || !fact.test(value)) odd.push(path + ' --' + flag + ' ' + value);
  }
  assert.deepEqual(odd, []);
});

test('the record has one command per line, in order, and recording the recorded program gives the same file', async () => {
  const text = readFileSync(FILE, 'utf8');
  assert.equal(recordText(recorded) === text, true);
  assert.equal(recordText(collect(await scan(standIn(recorded)))) === text, true);
  const lines = text.split('\n').filter(line => /^ {2}"/.test(line)).map(line => JSON.parse(line.slice(0, line.indexOf('":') + 1)));
  assert.equal(lines.length, Object.keys(recorded.commands).length);
  assert.deepEqual(lines.filter((path, i) => i && !(lines[i - 1] < path)), []);
});

test('each recorded page reads the same in the scan, and in the strict parser where the window asks for it', () => {
  const odd = [];
  for (const [path, facts] of Object.entries(recorded.commands)) {
    if (facts.unreadable) continue;
    const page = helpText(recorded, path), again = factsOf(parseNode(page, path));
    if (JSON.stringify(again) !== JSON.stringify(facts)) odd.push(path);
    if ((!path || PATHS.includes(path)) && !parseHelp(page, path)) odd.push(path + ' (strict)');
  }
  assert.deepEqual(odd, []);
});

test('facts say of a flag what the help says: JSON, a calendar day, several values, required, inherited, deprecated', () => {
  const node = parseNode(['Deprecated: use lamp set.', '', 'USAGE', '  multica lamp turn <lamp-id> [flags]', '', 'FLAGS',
    '      --day string        Day as YYYY-MM-DD', '      --hue strings       Hue (comma-separated)', '      --kind word         One of the kinds (may be repeated)',
    '      --max int           Stop after this many repeating rounds', '      --note string       Note (required, one line)', '      --old               Deprecated, use --note',
    '      --output string     Output format: table or json', '      --when string       Time (required for --kind day)', '',
    'GLOBAL FLAGS', '      --profile string    Profile'].join('\n'), 'lamp turn');
  assert.deepEqual(factsOf(node), { usages: ['<lamp-id>'], deprecated: true, flags: {
    day: 'string calendar', hue: 'strings repeatable', kind: 'other repeatable', max: 'int', note: 'string required', old: 'bool deprecated',
    output: 'string json', profile: 'string inherited', when: 'string' } });
  assert.deepEqual(factsOf(null), { unreadable: true });
});

test('nothing is recorded from a scan that was cut short or whose page answers for another command', async () => {
  const facts = { version: '3.1.0', commands: { '': { usages: ['<command>'], flags: { version: 'bool' } }, lamp: { usages: ['<command>'], flags: {} },
    'lamp on': { usages: ['<lamp-id>'], flags: {} }, 'lamp relay': { unreadable: true } } };
  assert.deepEqual(collect(await scan(standIn(facts))), facts);
  assert.deepEqual(commandsOf(facts), ['lamp on', 'lamp relay']);
  const slow = async (args, ...limits) => {
    if (args[1] === 'on') throw Object.assign(new Error(), { code: 'TIMEOUT' });
    return standIn(facts)(args, ...limits);
  };
  const cut = await scan(slow);
  assert.throws(() => collect(cut), /cut short/);
  const other = await scan(async args => args[1] === 'on' ? { code: 0, stdout: 'USAGE\n  multica lamp off', stderr: '' } : standIn(facts)(args));
  assert.throws(() => collect(other), /another command answers for multica lamp on/);
});
