// Records what the help of a multica CLI offers, as facts only: its commands with their arguments and flags, and no sentence
// of the help. The tests run the worker on the recorded official CLI, so what a release adds, renames or removes shows up
// there by name. docs/multica-updates.md tells what to do with a new release; this script only records:
//
//   node scripts/cli-facts.mjs <folder with the multica program> [file to write]
//
// The program runs the way the worker runs it, on macOS in its sandbox, with --help and --version only: no network, no account.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { walk, LIMITS } = require('../plugin/node/multica/cli/scan.cjs');
const { runProgram } = require('../plugin/node/shared/isolation.cjs');
const { system } = require('../plugin/node/system/index.cjs');

export const FILE = path.resolve(import.meta.dirname, '..', 'test', 'multica', 'worker', 'fixtures', 'official-cli.json');
// The first start of a program that was just unpacked can take seconds.
const PATIENT = { ...LIMITS, call: 20000, ms: 300000 };
const DEPRECATED = /^\W*deprecated\b|[([]deprecated\b|\bdeprecated[:,;]|\bis deprecated\b/i;
const REPEATABLE = /\brepeat(?:able|ed)\b|\b(?:multiple|several) times\b|\bmore than once\b/i;

/** The program of a folder, run as the scan does. */
export function programIn(folder) {
  const executable = path.resolve(folder, system.program);
  return (args, timeoutMs, maxBytes) => runProgram({ executable, args, timeoutMs, maxBytes });
}

/**
 * One help page as facts: `{ usages, deprecated, flags: { name: 'type json calendar inherited required repeatable deprecated' } }`,
 * the type being `other` where the help prints something else in its place, or `{ unreadable: true }` for a command
 * that answers --help with no page.
 */
export function factsOf(node) {
  if (!node) return { unreadable: true };
  const flags = {};
  for (const [name, f] of [...node.flags].sort(([a], [b]) => (a < b ? -1 : 1))) {
    flags[name] = [f.type, f.json && 'json', f.calendar && 'calendar', f.inherited && 'inherited', f.mandatory && 'required',
      (f.kind === 'strings' || REPEATABLE.test(f.desc)) && 'repeatable', DEPRECATED.test(f.desc) && 'deprecated'].filter(Boolean).join(' ');
  }
  return { usages: [...node.usages], ...(DEPRECATED.test(node.summary) && { deprecated: true }), flags };
}

/** The names of the commands right below `command` ('' for the program itself). */
export function childrenOf({ commands }, command) {
  const above = command ? command + ' ' : '';
  return Object.keys(commands).filter((name) => name && name.startsWith(above) && !name.slice(above.length).includes(' ')).map((name) => name.slice(above.length));
}

/** The commands that run: a group of others counts only with a usage line of its own. */
export function commandsOf(facts) {
  const groups = new Set(Object.keys(facts.commands).map((name) => name.split(' ').slice(0, -1).join(' ')));
  return Object.keys(facts.commands).filter((name) => name && (!groups.has(name) || facts.commands[name].usages?.some((usage) => !/^(?:<command>|\[command\])$/.test(usage))));
}

/** The facts of a command as a help page again, with other words in place of the real ones. */
export function helpText(facts, command) {
  const { usages, deprecated, flags } = facts.commands[command];
  const words = { json: 'json', calendar: 'YYYY-MM-DD', required: '(required)', repeatable: '(repeatable)', deprecated: '(deprecated)' };
  const line = ([name, fact]) => {
    const [type, ...marks] = fact.split(' ');
    return `      --${name}${type === 'bool' ? '' : ' ' + type}   ${marks.map((mark) => words[mark]).filter(Boolean).join(' ')}`;
  };
  const rows = Object.entries(flags), inherited = ([, fact]) => fact.split(' ').includes('inherited');
  return [deprecated ? 'Deprecated' : '-', '', 'USAGE', ...usages.map((usage) => '  ' + ['multica', command, usage, '[flags]'].filter(Boolean).join(' ')),
    '', 'COMMANDS', ...childrenOf(facts, command).map((name) => `  ${name}:  -`),
    '', 'FLAGS', ...rows.filter((row) => !inherited(row)).map(line),
    '', 'INHERITED FLAGS', ...rows.filter(inherited).map(line)].join('\n');
}

/** The recorded CLI as a program that answers --help and --version. */
export function standIn(facts) {
  return async (args) => {
    if (args[0] === '--version') return { code: 0, stdout: 'multica ' + facts.version + ' (commit: 0000000)', stderr: '' };
    const command = args.slice(0, -1).join(' ');
    return args.at(-1) === '--help' && facts.commands[command]?.usages ? { code: 0, stdout: helpText(facts, command), stderr: '' } :
      { code: 1, stdout: '', stderr: 'unknown command' };
  };
}

/** The whole help of a CLI, read as the command page does; `execute(args, timeoutMs, maxBytes)` runs it. */
export const scan = (execute) => walk(execute, Date.now, PATIENT);

/** Every command of a scan as facts. */
export function collect({ tree, partial, unreadable, version = '' }) {
  const odd = [...tree].filter(([, node]) => node.usages.includes('\u0000')).map(([command]) => 'multica ' + command);
  if (partial || odd.length) throw new Error('nothing is recorded: ' + (odd.length ? 'another command answers for ' + odd.join(', ') : 'the scan was cut short'));
  const pages = [...tree, ...unreadable.map((command) => [command, null])].sort(([a], [b]) => (a < b ? -1 : 1));
  return { version, commands: Object.fromEntries(pages.map(([command, node]) => [command, factsOf(node)])) };
}

/** The record as text, one command per line, for the difference in Git. */
export function recordText({ version, commands }) {
  const lines = Object.entries(commands).map(([command, facts]) => `  ${JSON.stringify(command)}: ${JSON.stringify(facts)}`);
  return `{\n "version": ${JSON.stringify(version)},\n "commands": {\n${lines.join(',\n')}\n }\n}\n`;
}

export const readRecord = (file = FILE) => JSON.parse(fs.readFileSync(file, 'utf8'));

export function writeRecord(facts, file = FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, recordText(facts));
  return `multica ${facts.version}: ${Object.keys(facts.commands).length - 1} commands in ${path.relative(process.cwd(), path.resolve(file))}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [folder, file] = process.argv.slice(2);
  if (!folder) throw new Error('usage: node scripts/cli-facts.mjs <folder with the multica program> [file to write]');
  console.log(writeRecord(collect(await scan(programIn(folder))), file));
}
