// The report on a new release (scripts/cli-changes.mjs): the recorded official CLI against made-up releases of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { helpText, readRecord, recordText, standIn } from '../../../scripts/cli-facts.mjs';
import { compare, report, study } from '../../../scripts/cli-changes.mjs';
import { windows, withCompiler } from './fixtures/native.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const recorded = readRecord();
const leaf = (usage = '', flags = {}) => ({ usages: [usage], flags });

// A release: the recorded one with these edits. `more` answers what its help does not list: the words behind the
// program's name → the reply. `summaries` are the one-line texts its lists give.
function release(edit, { more = {}, summaries = {} } = {}) {
  const facts = structuredClone(recorded), asked = [];
  facts.version = '9.0.0';
  edit(facts.commands);
  const program = standIn(facts);
  return { facts, asked, execute: async args => {
    asked.push(args);
    const key = args.join(' ');
    if (Object.hasOwn(more, key)) return { code: 0, stdout: '', stderr: '', ...more[key] };
    const reply = await program(args);
    for (const [name, text] of Object.entries(summaries)) {
      const words = name.split(' '), last = words.pop();
      if ([...words, '--help'].join(' ') === key) reply.stdout = reply.stdout.replace(`  ${last}:  -`, `  ${last}:  ${text}`);
    }
    return reply;
  } };
}
const read = async ({ execute }) => report(await study(recorded, execute));
const section = (text, title) => (text.split('\n## ').find(part => part.startsWith(title + '\n')) || '').split('\n').slice(1).filter(Boolean);
const titles = text => text.split('\n').filter(line => line.startsWith('## ')).map(line => line.slice(3));
const steps = text => section(text, 'What to do').join('\n');
const remove = (commands, name) => { for (const key of Object.keys(commands)) if (key === name || key.startsWith(name + ' ')) delete commands[key]; };

test('a release without changes for the window is read in three lines', async () => {
  const quiet = await read(release(() => {}));
  assert.deepEqual(quiet.split('\n').slice(0, 5), [`# multica ${recorded.version} → 9.0.0`, '', '**Nothing in the window breaks.**', 'No command, argument or flag changed.', '']);
  assert.deepEqual(titles(quiet), ['What to do']);
  assert.match(steps(quiet), /^1\. Skim the commits .*releases\/tag\/v9\.0\.0\n2\. Record the release: .*--write`\.\n3\. Run the tests: .*\n4\. Publishing can wait/);
  const known = await read({ execute: standIn(recorded) });
  assert.equal(known, `# multica ${recorded.version}\n\n**Nothing changed.** This is the recorded release.\n`);
  // Only the words of a description changed: nobody relies on them here.
  const words = await read(release(commands => {
    commands['agent copy'].flags.name = 'string json repeatable';
    commands['issue search'].flags.limit = 'int';
  }));
  assert.match(words, /No command, argument or flag changed\./);
});

test('a new command says what it does and where it goes; one without a place comes first and is the first step', async () => {
  const text = await read(release(commands => {
    commands['agent juggle'] = leaf('<agent-id>');
    commands['daemon hum'] = leaf();
    commands['issue rerun'] = leaf('<id>');
    commands['squad tally'] = leaf('', { output: 'string json' });
    commands.lantern = { unreadable: true };
  }, { summaries: { 'agent juggle': 'Keep `several` <agents> busy', 'daemon hum': 'List what hums.', 'squad tally': 'Show how many squads there are', lantern: 'Pass on' } }));
  assert.match(text, /New: 5 commands\. Gone: nothing\. \*\*4 new commands have no place yet\.\*\*/);
  assert.deepEqual(section(text, 'New commands'), [
    '- `multica agent juggle <agent-id>`: Keep \\`several\\` \\<agents> busy. Asks first. **No place yet.** Its group suggests: page agents.',
    "- `multica daemon hum`: List what hums. **No place yet.** Its group suggests: not offered, manages this computer's own processes.",
    '- `multica lantern`: Pass on. It has no help page. **No place yet.** Its group suggests: page commands.',
    '- `multica squad tally`: Show how many squads there are. Asks first. **No place yet.** Its group suggests: page squads.',
    '- `multica issue rerun <id>`: -. Asks first. Page: issues. Features: rerun.',
  ].map(line => line.replace('`multica ', '`')));
  assert.match(steps(text), /^1\. Add each command without a place to a list in `plugin\/node\/multica\/cli\/places\.cjs`/);
  // Its words read, but the command page asks first; the one that is not offered never runs anyway.
  assert.match(steps(text), /\n2\. Check whether `squad tally` only reads, .*`readLeaves` in `plugin\/node\/multica\/variants\/official\.cjs`/);
});

test('a command that left the help is deprecated, hidden, renamed or gone, as far as the program tells', async () => {
  const page = usage => ({ stdout: `Text.\n\nUSAGE\n  multica ${usage} [flags]\n` });
  const made = release(commands => {
    for (const name of ['issue rerun-task', 'agent restore', 'project overview', 'issue comment pin', 'skill refresh', 'label get', 'squad member']) remove(commands, name);
    commands['project summary'] = structuredClone(recorded.commands['project overview']);
    commands['skill renew'] = structuredClone(recorded.commands['skill refresh']);
    // The same arguments alone make no new name: these take other flags, or other arguments.
    commands['label show'] = leaf(recorded.commands['label get'].usages[0], { lantern: 'string', tint: 'string', glow: 'bool' });
    commands['label look'] = leaf('<label-id> <other>', recorded.commands['label get'].flags);
    commands['repo list'] = { usages: ['<command>'], flags: {} };
    commands['repo list all'] = leaf();
  }, { more: {
    'issue rerun-task --help': { ...page('issue rerun-task <run-id>'), stderr: 'Command "rerun-task" is deprecated, use `multica issue runs <issue-id>` and `multica issue repeat`\n' },
    'agent restore --help': page('agent restore <id>'),
    // An alias answers with the page of its new name, a name of nothing with the page of its group.
    'project overview --help': page('project summary <id>'),
    'issue comment pin --help': { stdout: helpText(recorded, 'issue comment') },
  } });
  const text = await read(made);
  assert.deepEqual(section(text, 'Gone'), [
    '- `agent restore`: no longer listed, still runs. Page: agents.',
    '- `issue comment pin`: gone. Page: issues.',
    '- `issue rerun-task`: deprecated, still runs, `issue runs` instead. Page: issues. Features: rerun.',
    '- `project overview`: renamed to `project summary`, the old name still answers. Page: projects.',
    '- `skill refresh`: gone, perhaps renamed to `skill renew`, which takes the same. Page: skills.',
    '- `squad member add`, `squad member list`, `squad member remove`, `squad member set-role`: gone. Page: squads.',
    '- `label get`: gone. Page: workspace.',
    '- `repo list`: only groups `repo list all` now. Page: workspace.',
  ]);
  assert.match(text, /\*\*1 feature of the window stops working:\*\* rerun\.\nNew: 5 commands\. Gone: 11 commands\. \*\*5 new commands have no place yet\.\*\*/);
  assert.deepEqual(section(text, 'What stops working'), ['- `issue rerun-task` is gone, `issue runs` may do its work. Features: rerun. Files: `runs.cjs`.']);
  assert.match(steps(text), /Take `agent restore`, .*`squad member set-role` out of `plugin\/node\/multica\/cli\/places\.cjs`\./);
  assert.doesNotMatch(steps(text), /Take [^\n]*rerun-task/, 'the table never named a command a feature runs');
});

test('a changed command names its features, or its page; flags are new, required, deprecated, hidden, gone or another type', async () => {
  const made = release(commands => {
    Object.assign(commands['issue create'].flags, { lantern: 'string', team: 'string required' });
    commands['issue search'].usages = ['<query>...'];
    commands['issue timeline'].flags.output = 'string';
    Object.assign(commands['agent create'].flags, { lantern: 'bool' });
    Object.assign(commands['agent update'].flags, { lantern: 'bool' });
    commands['agent create'].flags['max-concurrent-tasks'] = 'string';
    for (const flag of ['full-id', 'archived', 'sort']) delete commands['project list'].flags[flag];
    delete commands['autopilot update'].flags.title;
    commands['label update'].deprecated = true;
    commands[''].flags.lantern = 'bool';
  }, { more: {
    'project list --full-id=true --help': { stderr: 'Flag --full-id has been deprecated, use --ids or --long instead\n', stdout: 'USAGE' },
    'project list --archived=true --help': { stdout: 'USAGE' },
    'autopilot update --title=x --help': { code: 1, stderr: 'Error: invalid argument "x" for "--title" flag' },
  } });
  const text = await read(made);
  assert.deepEqual(section(text, 'Changed commands the window uses'), [
    '- `multica`: new `--lantern`. Every command has it.',
    '- `issue create`: new `--lantern`, `--team` (required). Page: issues. Features: create, createSub.',
    '- `issue search`: `issue search <query>...` now, it was `issue search <query>`. Page: issues. Features: search.',
    '- `issue timeline`: `--output` `string` now, it was `string json`. Page: issues. Features: activity.',
    '- `project list`: `--full-id` deprecated, still accepted, `--ids` instead; no longer shown but accepted: `--archived`; gone: `--sort`. Page: issues. Features: projectDates.',
  ]);
  assert.deepEqual(section(text, 'Other changed commands'), [
    '- `agent create`: new `--lantern`; `--max-concurrent-tasks` `string` now, it was `int32`. Page: agents.',
    '- `agent update`: new `--lantern`. Page: agents.',
    '- `autopilot update`: no longer shown but accepted: `--title`. Page: automations.',
    '- `label update`: deprecated now. Page: workspace.',
  ]);
  assert.deepEqual(section(text, 'What stops working'), [
    '- `issue search` is `issue search <query>...` now, it was `issue search <query>`. Features: search. Files: `reading.cjs`.',
    '- `issue timeline --output` is `string` now, it was `string json`. Features: activity. Files: `reading.cjs`.',
    '- `issue create` requires `--team` now, which the window does not send. Features: create, createSub. Files: `create.cjs`.',
  ]);
  assert.match(steps(text), /See whether a feature should use a new flag/);
  assert.match(steps(text), /Publish the plugin soon/);
  assert.deepEqual(made.asked.filter(args => !['--help', '--version'].includes(args.at(-1)) || args.slice(0, -1).some(arg => arg.startsWith('--') && !arg.includes('='))), []);
});

test('what several features rely on is one cause, and without the account check every feature stops', async () => {
  const flag = await read(release(commands => { delete commands['issue update'].flags['no-start']; }));
  assert.match(flag, /\*\*5 features of the window stop working:\*\* status, priority, assignee, blockers, titleDescription\./);
  assert.deepEqual(section(flag, 'What stops working'), ['- `issue update --no-start` is gone. Features: status, priority, assignee, blockers, titleDescription. ' +
    'Files: `fields.cjs`, `dependencies.cjs`, `description.cjs`.']);
  for (const [edit, cause] of [
    [commands => { delete commands['workspace list'].flags.output; }, '`workspace list --output` is gone'],
    [commands => { delete commands['']['flags']['workspace-id']; }, '`--workspace-id` is gone'],
    [commands => { commands['user profile get'].flags.region = 'string required'; }, '`user profile get` requires `--region` now, which the window does not send'],
  ]) {
    const text = await read(release(edit));
    assert.match(text, /\*\*Every feature of the window stops working\.\*\*/);
    assert.deepEqual(section(text, 'What stops working'), [`- ${cause}. The account check needs it.`]);
  }
  const odd = release(() => {});
  const layout = await read({ execute: async args => args.length === 1 && args[0] === '--help' ? { code: 0, stdout: (await odd.execute(args)).stdout.replace('USAGE\n', 'USAGE\n  tool <command>\n'), stderr: '' } : odd.execute(args) })
    .catch(error => error.message);
  assert.match(layout, /another command answers for multica/, 'a page that is not this program\'s own is never recorded');
});

test('a feature that finds another complete way keeps working and says which commands it runs now', async () => {
  const before = structuredClone(recorded);
  remove(before.commands, 'issue rerun-task');
  before.commands['issue rerun'] = leaf('<id>');
  const text = report(await study(before, standIn(recorded)));
  assert.match(text, /\*\*Nothing in the window breaks\.\*\*/);
  assert.equal(section(text, 'Changed commands the window uses')[0], '- rerun runs `issue rerun-task`, `issue runs --output` now, it was `issue rerun`, `issue runs --output`.');
  assert.deepEqual(section(text, 'Gone'), ['- `issue rerun`: gone. Page: issues. Features: rerun.'], 'a command that takes something else is no new name for it');
  const older = report(await study({ ...recorded, version: '10.0.0' }, release(() => {}).execute));
  assert.match(older, /This program is older than the recorded one\./);
});

test('the comparison counts what runs, not the groups above it', () => {
  const before = { version: '1.0.0', commands: { '': leaf('<command>'), lamp: leaf('<command>'), 'lamp on': leaf('<lamp-id>'), shelf: leaf('<shelf-id>') } };
  const after = { version: '1.1.0', commands: { '': leaf('<command>'), lamp: { usages: ['', '<command>'], flags: {} }, 'lamp on': leaf('<lamp-id>'),
    shelf: { usages: ['<shelf-id>', '<command>'], flags: {} }, 'shelf dust': leaf('<shelf-id>'), wall: leaf('<command>'), 'wall paint': leaf('<wall-id>') } };
  const { added, gone, changed } = compare(before, after);
  assert.deepEqual([added, gone], [['lamp', 'shelf dust', 'wall paint'], []]);
  assert.deepEqual(changed, [{ name: 'shelf', flags: [], usages: [['<shelf-id>'], ['<shelf-id>', '<command>']] }]);
});

test('the guide for maintainers names files that exist and gives the same commands in both languages', () => {
  const [english, chinese] = fs.readFileSync(path.join(ROOT, 'docs', 'multica-updates.md'), 'utf8').split('\n---\n');
  const code = text => [...text.matchAll(/```sh\n([\s\S]*?)```/g)].map(m => m[1]), names = text => [...text.matchAll(/`((?:plugin|scripts|test)\/[^`\s]+)`/g)].map(m => m[1]);
  assert.deepEqual(code(chinese), code(english));
  assert.deepEqual([...new Set(names(chinese))].sort(), [...new Set(names(english))].sort());
  assert.ok(names(english).length > 3);
  assert.deepEqual(names(english).filter(name => !fs.existsSync(path.join(ROOT, name))), []);
  for (const script of ['cli-facts.mjs', 'cli-changes.mjs']) assert.ok(english.includes('node scripts/' + script) && chinese.includes('node scripts/' + script), script);
});

test('the script reads a real program as the worker does, prints the report and records the new facts', withCompiler, async (t) => {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sample-release-')));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));
  const root = { usages: ['<command>'], flags: { version: 'bool' } };
  const before = { version: '1.0.0', commands: { '': root, lamp: leaf('<command>'), 'lamp on': leaf('<lamp-id>') } };
  const after = { version: '1.1.0', commands: { ...before.commands, 'lamp tint': leaf('<lamp-id>', { slowly: 'bool' }) } };
  const pages = [['--version', 'multica 1.1.0 (commit: 0000000)'], ...Object.keys(after.commands).map(name => [[name, '--help'].filter(Boolean).join(' '), helpText(after, name)])];
  fs.writeFileSync(path.join(folder, 'program.c'), `#include <stdio.h>
#include <string.h>
static const char *pages[][2] = { ${pages.map(row => '{ ' + row.map(text => JSON.stringify(text)).join(', ') + ' }').join(', ')} };
int main(int argc, char **argv) {
  char asked[256] = "";
  for (int i = 1; i < argc; i++) { if (i > 1) strcat(asked, " "); strcat(asked, argv[i]); }
  for (unsigned long i = 0; i < sizeof pages / sizeof *pages; i++) if (!strcmp(asked, pages[i][0])) return puts(pages[i][1]) < 0;
  return 1;
}
`);
  execFileSync(windows ? 'gcc' : '/usr/bin/cc', ['-o', path.join(folder, windows ? 'multica.exe' : 'multica'), path.join(folder, 'program.c')]);
  const record = path.join(folder, 'record.json');
  fs.writeFileSync(record, recordText(before));
  const script = (...args) => execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'cli-changes.mjs'), ...args], { encoding: 'utf8' });
  const first = script(folder, '--record', record);
  assert.match(first, /^# multica 1\.0\.0 → 1\.1\.0\n/);
  assert.equal(fs.readFileSync(record, 'utf8') === recordText(before), true, 'reading changes nothing');
  assert.match(script('--record', record, folder, '--write'), /The new facts are recorded.*\n[\s\S]*multica 1\.1\.0: 3 commands in /);
  assert.equal(fs.readFileSync(record, 'utf8') === recordText(after), true);
  assert.match(script(folder, '--record', record), /Nothing changed/);
  assert.throws(() => execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'cli-changes.mjs')], { stdio: 'pipe' }), /usage: node scripts\/cli-changes\.mjs/);
});
