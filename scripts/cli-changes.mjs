// What a new release of the multica CLI means for the window, as Markdown to read before anything is edited:
//
//   node scripts/cli-changes.mjs <folder with the new program> [--write] [--record <file>]
//
// The program is compared with the recorded facts (cli-facts.mjs). --write records the new ones afterwards, --record names
// another record than the one of the tests. It runs the way the worker runs it, with --help and --version only. A name the help
// no longer lists is asked for once more: a deprecated one still answers and names what replaces it, an alias answers with
// its new name.

import path from 'node:path';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { collect, commandsOf, programIn, readRecord, scan, standIn, writeRecord, FILE } from './cli-facts.mjs';

const require = createRequire(import.meta.url);
const { parseHelp, PATHS } = require('../plugin/node/multica/cli/discovery.cjs');
const { classify, pick } = require('../plugin/node/multica/cli/scan.cjs');
const { IDENTITY, POSITIONALS, evaluate } = require('../plugin/node/multica/features/index.cjs');
const { REASONS, listed, users, placeOf, placeOfGroup } = require('../plugin/node/multica/cli/places.cjs');

const PLACES = 'plugin/node/multica/cli/places.cjs', FEATURES = 'plugin/node/multica/features/';
const checked = new Set(IDENTITY.map((use) => use.split(' --')[0]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const code = (text) => '`' + String(text).replace(/[`\r\n]/g, '') + '`';
const list = (items) => items.map(code).join(', ');
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const total = (commands, flags) => [commands && count(commands, 'command'), flags && count(flags, 'flag')].filter(Boolean).join(', ') || 'nothing';
const usage = (name, usages) => (usages || ['']).map((args) => code([name || 'multica', args].filter(Boolean).join(' '))).join(' and ');
const pageOf = ({ page, reason }) => (page === 'none' ? `Not offered: ${REASONS[reason]}.` : `Page: ${page}.`);
const parent = (name) => name.split(' ').slice(0, -1).join(' '), last = (name) => name.split(' ').at(-1);

// Who in the window runs a command, or relies on one of its flags.
const usersOf = (name, flag) => (users.get(name) || []).filter((user) => !flag || user.flags.includes(flag)).map((user) => user.name);
const uses = (name) => !name || users.has(name) || checked.has(name) || Object.hasOwn(POSITIONALS, name);
function usedBy(name) {
  const names = usersOf(name), check = checked.has(name) ? ' The account check runs it.' : name && uses(name) ? ' The connection check reads it.' : '';
  return names.length ? ` Features: ${names.join(', ')}.` + (checked.has(name) ? check : '') : check;
}

// Whether a flag changed for the window. What only the words of its description suggest, JSON, a calendar day or
// several values, counts for a flag somebody relies on.
function matters(name, flag, from, to) {
  const plain = (fact) => fact?.split(' ').filter((word) => !['json', 'calendar', 'repeatable'].includes(word)).join(' ');
  return plain(from) !== plain(to) || (from !== to && (usersOf(name, flag).length > 0 || (checked.has(name) && flag === 'output')));
}

/** What differs between two records: `{ added, gone, changed: [{ name, usages, deprecated, flags: [{ name, from, to }] }] }`. */
export function compare(before, after) {
  const old = commandsOf(before), now = commandsOf(after), changed = [];
  for (const name of ['', ...now.filter((x) => old.includes(x))]) {
    const a = before.commands[name], b = after.commands[name];
    const flags = [...new Set([...Object.keys(a.flags || {}), ...Object.keys(b.flags || {})])].sort()
      .map((flag) => ({ name: flag, from: a.flags?.[flag], to: b.flags?.[flag] })).filter(({ name: flag, from, to }) => matters(name, flag, from, to));
    const row = { name, flags, ...(!same(a.usages, b.usages) && { usages: [a.usages, b.usages] }), ...(b.deprecated && !a.deprecated && { deprecated: true }) };
    if (flags.length || row.usages || row.deprecated) changed.push(row);
  }
  return { added: now.filter((name) => !old.includes(name)), gone: old.filter((name) => !now.includes(name)), changed };
}

// The longest command of the new release a text names behind the program's own name.
function commandIn(text, after, except) {
  for (const [, words] of text.matchAll(/\bmultica((?: [a-z][a-z0-9_-]*)+)/g)) {
    for (const tokens = words.trim().split(' '); tokens.length; tokens.pop()) {
      const name = tokens.join(' ');
      if (name !== except && Object.hasOwn(after.commands, name)) return name;
    }
  }
  return '';
}

/**
 * What became of a command the help no longer lists: `deprecated` or `hidden` when it still answers under its own
 * name, with what its notice says to use `instead`; `renamed` when it answers for another command; `like` for a new
 * command that looks the same. None of them: it is gone.
 */
export async function follow(ask, name, before, after, added) {
  if (Object.hasOwn(after.commands, name)) return { name, group: true };
  const { code: exit, stdout, stderr } = await ask([...name.split(' '), '--help']);
  const page = exit === 0 ? pick([stdout, stderr], name) : null;
  if (page && !page.usages.includes('\u0000')) {
    const notice = [stderr, page.description].join('\n').split('\n').find((line) => /\bdeprecated\b/i.test(line));
    return { name, [notice ? 'deprecated' : 'hidden']: true, instead: notice ? commandIn(notice, after, name) : '' };
  }
  // The name of nothing, below a group, answers with the page of the group.
  const answers = page ? commandIn(page.usageLine, after, name) : '';
  if (answers && !name.startsWith(answers + ' ')) return { name, renamed: answers };
  const old = before.commands[name];
  const like = added.filter((other) => {
    const facts = after.commands[other];
    if (!(parent(other) === parent(name) || last(other) === last(name)) || !same(facts.usages, old.usages)) return false;
    const all = new Set([...Object.keys(old.flags || {}), ...Object.keys(facts.flags || {})]);
    return [...all].filter((flag) => old.flags?.[flag] && facts.flags?.[flag]).length * 2 >= all.size;
  });
  return { name, ...(like.length === 1 && { like: like[0] }) };
}

/** The same for a flag its command no longer shows: `deprecated` or `hidden` while it is still accepted. */
export async function followFlag(ask, name, flag, fact) {
  const type = fact.split(' ')[0];
  // The value stands behind the "=", so that --help is never taken for it.
  const value = type === 'bool' ? 'true' : /^(?:u?int|float|count)/.test(type) ? '1' : type === 'duration' ? '1s' : 'x';
  const { code: exit, stdout, stderr } = await ask([...(name ? name.split(' ') : []), `--${flag}=${value}`, '--help']);
  if (exit !== 0 && !/\binvalid argument\b/i.test(stderr + stdout)) return {};
  const notice = stderr.split('\n').find((line) => line.includes('--' + flag) && /\bdeprecated\b/i.test(line));
  const instead = notice?.match(/--[a-z0-9][a-z0-9-]*/g).find((other) => other !== '--' + flag);
  return notice ? { deprecated: true, instead } : { hidden: true };
}

// What the window can do with a CLI: its feature rows, and the commands whose help the board's strict reader refuses.
async function abilities(ask, { tree }) {
  const { rows, ways } = evaluate(tree), refused = [];
  for (const name of ['', ...PATHS]) {
    if (!tree.has(name)) continue;
    const { stdout, stderr } = await ask([...(name ? name.split(' ') : []), '--help']);
    if (![stdout, stderr].some((text) => parseHelp(text, name))) refused.push(name);
  }
  return { rows, ways, refused };
}

/** Everything the report says, from a record and the new program; `execute(args, timeoutMs, maxBytes)` runs it offline. */
export async function study(before, execute) {
  const pages = new Map();
  // Each page is read once, however many questions it answers.
  const ask = async (args, timeoutMs = 20000, maxBytes = 256 * 1024) => {
    const key = args.join(' ');
    if (!pages.has(key)) pages.set(key, await execute(args, timeoutMs, maxBytes));
    return pages.get(key);
  };
  const found = await scan(ask), after = collect(found), { added, gone, changed } = compare(before, after);
  const was = await abilities(standIn(before), await scan(standIn(before))), is = await abilities(ask, found);
  const lost = [];
  for (const name of gone) lost.push(await follow(ask, name, before, after, added));
  for (const { name, flags } of changed) {
    for (const flag of flags) if (!flag.to) Object.assign(flag, await followFlag(ask, name, flag.name, flag.from));
  }
  const fresh = added.map((name) => {
    const { summary } = found.tree.get(parent(name)).commands.get(last(name)), kindOf = (path) => classify(path, summary, !after.commands[name].unreadable);
    // Its words only read, but the page asks before it runs: its last word is not on the list of those that read.
    const asks = kindOf(name) === 'change' && kindOf(parent(name) + ' list') === 'read';
    return { name, summary, kind: kindOf(name), asks, placed: listed.has(name) || users.has(name) };
  });
  return { before, after, added: fresh, gone: lost, changed, was, is };
}

// Why a feature cannot use a command, or one of its flags, any more.
function why(use, { before, after, gone, is }) {
  const [name, flag] = use.split(' --'), a = before.commands[name], b = after.commands[name];
  if (!b) {
    const { renamed, instead, like } = gone.find((x) => x.name === name) || {}, now = renamed || instead || like;
    return `${code(name)} is gone${now ? `, ${code(now)} may do its work` : ''}`;
  }
  const from = a?.flags?.[flag], to = b.flags?.[flag], full = code(`${name} --${flag}`.trim());
  if (flag && from !== to) return to ? `${full} is ${code(to)} now, it was ${code(from || 'missing')}` : `${full} is gone`;
  if (a && !same(a.usages, b.usages)) return `${code(name)} is ${usage(name, b.usages)} now, it was ${usage(name, a.usages)}`;
  const required = (facts) => Object.entries(facts?.flags || {}).filter(([, fact]) => / required\b/.test(fact)).map(([key]) => '--' + key);
  const needs = required(b).filter((key) => !required(a).includes(key));
  if (is.refused.includes(name)) return needs.length ? `${code(name)} requires ${list(needs)} now, which the window does not send` : `The help of ${code(name || 'multica')} has a layout the window cannot read`;
  return `${code(use.trim())} is missing`;
}

// Causes with the features each one stops: `[{ cause, features }]`. Without the account check every feature stops.
const EVERY = 'every feature';
function broken(found) {
  const { was, is } = found, causes = new Map(), refused = (name) => is.refused.includes(name) && !was.refused.includes(name);
  const stop = (use, key) => {
    const cause = why(use, found);
    if (!causes.has(cause)) causes.set(cause, new Set());
    causes.get(cause).add(key);
  };
  const account = ['--workspace-id', ...IDENTITY], missing = (rows) => account.filter((use) => rows[0].missing.includes(use));
  for (const use of missing(is.rows)) if (!missing(was.rows).includes(use)) stop(use.startsWith('--') ? ' ' + use : use, EVERY);
  for (const name of ['', ...checked]) if (refused(name)) stop(name, EVERY);
  for (const row of is.rows) {
    if (!was.rows.find(({ key }) => key === row.key).ok) continue;
    for (const use of row.missing) if (!account.includes(use)) stop(use, row.key);
    if (row.ok) for (const use of row.uses) if (refused(use.split(' --')[0])) stop(use.split(' --')[0], row.key);
  }
  return [...causes].map(([cause, features]) => ({ cause, features: [...features] }));
}

const files = readdirSync(path.resolve(import.meta.dirname, '..', FEATURES)).filter((file) => file !== 'index.cjs');
const fileOf = (key) => files.find((file) => require('../' + FEATURES + file).rows?.some((row) => row.key === key)) || 'index.cjs';

// One line per change, with every command it is the same for, sorted by page and command.
function lines(rows) {
  const found = new Map();
  for (const { name, text } of rows) {
    const page = name ? pageOf(placeOf(name)) : 'Every command has it.', about = page + usedBy(name), key = about + '\n' + text;
    if (!found.has(key)) found.set(key, { page, about, text, names: [] });
    found.get(key).names.push(name || 'multica');
  }
  return [...found.values()].sort((a, b) => a.page.localeCompare(b.page) || a.names[0].localeCompare(b.names[0]))
    .map(({ about, text, names }) => `- ${list(names)}: ${text}. ${about}`);
}

function changeText({ name, usages, deprecated, flags }) {
  const fresh = flags.filter(({ from }) => !from).map(({ name: flag, to }) => code('--' + flag) + (/ required\b/.test(to) ? ' (required)' : ''));
  const lost = flags.filter(({ to }) => !to);
  return [
    deprecated && 'deprecated now', usages && `${usage(name, usages[1])} now, it was ${usage(name, usages[0])}`, fresh.length && 'new ' + fresh.join(', '),
    ...flags.filter((flag) => flag.deprecated).map(({ name: flag, instead }) => `${code('--' + flag)} deprecated, still accepted${instead ? `, ${code(instead)} instead` : ''}`),
    ...[['no longer shown but accepted', lost.filter((flag) => flag.hidden)], ['gone', lost.filter((flag) => !flag.hidden && !flag.deprecated)]]
      .filter(([, some]) => some.length).map(([word, some]) => `${word}: ${list(some.map(({ name: flag }) => '--' + flag))}`),
    ...flags.filter(({ from, to }) => from && to).map(({ name: flag, from, to }) => `${code('--' + flag)} ${code(to)} now, it was ${code(from)}`),
  ].filter(Boolean).join('; ');
}

function goneText({ name, group, deprecated, hidden, instead, renamed, like }, after) {
  if (group) return `only groups ${list(Object.keys(after.commands).filter((other) => other.startsWith(name + ' ')))} now`;
  if (deprecated) return `deprecated, still runs${instead ? `, ${code(instead)} instead` : ''}`;
  if (hidden) return 'no longer listed, still runs';
  if (renamed) return `renamed to ${code(renamed)}, the old name still answers`;
  return like ? `gone, perhaps renamed to ${code(like)}, which takes the same` : 'gone';
}

function newLine({ name, summary, kind, placed }, { usages, unreadable }) {
  const text = summary.replace(/[`\\*_<[]/g, '\\$&').replace(/[.…]?$/, (end) => end || '.');
  const runs = unreadable ? ' It has no help page.' : { read: ' Runs at once.', change: ' Asks first.', blocked: '' }[kind];
  const { page, reason } = placeOfGroup(name);
  return `- ${usage(name, usages)}: ${text}${runs} ` + (placed ? pageOf(placeOf(name)) + usedBy(name) :
    `**No place yet.** Its group suggests: ${page === 'none' ? 'not offered, ' + REASONS[reason] : 'page ' + page}.`);
}

const older = (a, b) => !!a && a.localeCompare(b, 'en', { numeric: true }) < 0;

/** The report as Markdown. Its first lines say whether anything has to be repaired. */
export function report(found, { written = false } = {}) {
  const { before, after, added, gone, changed, was, is } = found, out = [], steps = [];
  if (same(before, after)) return `# multica ${after.version}\n\n**Nothing changed.** This is the recorded release.\n`;
  const section = (title, rows) => { if (rows.length) out.push('', '## ' + title, '', ...rows); };
  const stops = broken(found), names = [...new Set(stops.flatMap(({ features }) => features))];
  const flags = changed.flatMap((row) => row.flags), homeless = added.filter((row) => !row.placed);
  out.push(`# multica ${before.version || '?'} → ${after.version || '?'}`, '');
  if (older(after.version, before.version)) out.push('This program is older than the recorded one.', '');
  out.push(!stops.length ? '**Nothing in the window breaks.**' : names.includes(EVERY) ? '**Every feature of the window stops working.**' :
    `**${count(names.length, 'feature')} of the window ${names.length === 1 ? 'stops' : 'stop'} working:** ${names.join(', ')}.`);
  out.push(!added.length && !gone.length && !changed.length ? 'No command, argument or flag changed.' :
    `New: ${total(added.length, flags.filter(({ from }) => !from).length)}. Gone: ${total(gone.length, flags.filter(({ to }) => !to).length)}.` +
    (homeless.length ? ` **${homeless.length === 1 ? 'One new command has' : homeless.length + ' new commands have'} no place yet.**` : added.length ? ' Every new command has a place.' : ''));

  const changes = (rows) => lines(rows.map((row) => ({ name: row.name, text: changeText(row) })));
  const usesOf = ({ rows }, key) => list(rows.find((row) => row.key === key).uses);
  section('What stops working', stops.map(({ cause, features }) => `- ${cause}. ` + (features[0] === EVERY ? 'The account check needs it.' :
    `Features: ${features.join(', ')}. Files: ${list([...new Set(features.map(fileOf))])}.`)));
  section('Gone', lines(gone.map((row) => ({ name: row.name, text: goneText(row, after) }))));
  section('New commands', [...homeless, ...added.filter((row) => row.placed)].map((row) => newLine(row, after.commands[row.name])));
  section('Changed commands the window uses', [
    ...Object.keys(is.ways).filter((key) => was.ways[key] && was.ways[key] !== is.ways[key]).map((key) => `- ${key} runs ${usesOf(is, key)} now, it was ${usesOf(was, key)}.`),
    ...changes(changed.filter((row) => uses(row.name))),
  ]);
  section('Other changed commands', changes(changed.filter((row) => !uses(row.name))));

  const stale = gone.map(({ name }) => name).filter((name) => listed.has(name)), asking = added.filter((row) => row.asks).map((row) => row.name);
  if (stops.length) steps.push(`Repair the features above in ${code(FEATURES)}. Add a command that moved as another way of its row (${code('index.cjs')} explains ways), so that older CLIs keep working.`);
  if (homeless.length) steps.push(`Add each command without a place to a list in ${code(PLACES)}: the page it belongs to, or the reason why it is not offered.`);
  if (stale.length) steps.push(`Take ${list(stale)} out of ${code(PLACES)}.`);
  if (asking.length) steps.push(`Check whether ${list(asking)} only reads, as the words say. If so, add the last word to ${code('readLeaves')} in ${code('plugin/node/multica/variants/official.cjs')}: until then the command page asks first.`);
  if (changed.some((row) => uses(row.name) && row.flags.some(({ from }) => !from))) steps.push('See whether a feature should use a new flag of the commands the window uses.');
  steps.push(`Skim the commits for what the help does not show, such as changed defaults and answers: https://github.com/multica-ai/multica/releases/tag/v${after.version}`);
  steps.push(written ? 'The new facts are recorded, see the difference in Git.' : `Record the release: run this again with ${code('--write')}.`);
  steps.push(`Run the tests: ${code('node --test "test/multica/**/*.test.js"')}`);
  steps.push(stops.length ? 'Publish the plugin soon: whoever has the new CLI misses the features above.' :
    'Publishing can wait for the next version: the window finds new commands by itself.');
  section('What to do', steps.map((step, i) => `${i + 1}. ${step}`));
  return out.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), at = args.indexOf('--record');
  const [file = FILE] = at < 0 ? [] : args.splice(at, 2).slice(1), written = args.includes('--write');
  const [folder, ...rest] = args.filter((arg) => arg !== '--write');
  if (!folder || rest.length || folder.startsWith('--')) throw new Error('usage: node scripts/cli-changes.mjs <folder with the new program> [--write] [--record <file>]');
  const found = await study(readRecord(file), programIn(folder));
  console.log(report(found, { written }));
  if (written) console.log(writeRecord(found.after, file));
}
