// The table of places against the recorded official CLI: every command lives somewhere in the window, or a reason says why it is
// not offered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { commandsOf, readRecord, scan, standIn } from '../../../scripts/cli-facts.mjs';

const require = createRequire(import.meta.url);
const places = require('../../../plugin/node/multica/cli/places.cjs');
const { blockedFlag, classify, scanResult } = require('../../../plugin/node/multica/cli/scan.cjs');
const { FEATURES } = require('../../../plugin/node/multica/features/index.cjs');
const { PAGES, REASONS, TABLE, GROUPS, SECTIONS, listed, users, placeOf, placeOfGroup, arrange } = places;
const recorded = readRecord(), commands = commandsOf(recorded);
const FILE = 'plugin/node/multica/cli/places.cjs';

test('every command of the recorded CLI has one place, and the table names none that is gone', () => {
  const homeless = commands.filter(path => !listed.has(path) && !users.has(path));
  assert.ok(!homeless.length, `Give these a place in ${FILE}: ${homeless.map(path => `${path} (its group: ${placeOfGroup(path).reason || placeOfGroup(path).page})`).join(', ')}`);
  const gone = [...listed.keys()].filter(path => !commands.includes(path));
  assert.ok(!gone.length, `These are gone from the CLI, take them out of ${FILE}: ${gone.join(', ')}`);
  const run = [...listed.keys()].filter(path => users.has(path));
  assert.ok(!run.length, `The window runs these, so their place follows from that. Take them out of ${FILE}: ${run.join(', ')}`);
  const all = Object.values(TABLE).flat();
  assert.deepEqual(all.filter((path, i) => all.indexOf(path) !== i), [], 'named twice');
});

test('the table knows its pages and reasons, and every section of the feature table has a page', () => {
  assert.deepEqual(Object.keys(TABLE).filter(name => !PAGES.includes(name) && !Object.hasOwn(REASONS, name)), []);
  assert.deepEqual(Object.values(GROUPS).filter(name => !PAGES.includes(name) && !Object.hasOwn(REASONS, name)), []);
  assert.deepEqual(PAGES.filter(name => Object.hasOwn(REASONS, name) || name === 'none'), []);
  const sections = [...new Set(FEATURES.map(row => row.group))].filter(name => !PAGES.includes(SECTIONS[name] || name));
  assert.ok(!sections.length, `Name the page of these sections in SECTIONS of ${FILE}: ${sections.join(', ')}`);
});

test('a command a feature runs lives on the page of the feature, any other where the table says', () => {
  assert.deepEqual(['issue update', 'issue runs', 'project list'].map(path => placeOf(path)), [{ page: 'issues' }, { page: 'issues' }, { page: 'issues' }]);
  assert.deepEqual(users.get('issue update').find(user => user.name === 'status'), { name: 'status', page: 'issues', flags: ['status', 'no-start'] });
  // Another spelling and another way of a feature count as well: no official command has them.
  assert.deepEqual([placeOf('issue history'), placeOf('issue rerun')], [{ page: 'issues' }, { page: 'issues' }]);
  assert.deepEqual([placeOf('agent archive'), placeOf('label create'), placeOf('doc list'), placeOf('version')],
    [{ page: 'agents' }, { page: 'workspace' }, { page: 'docs' }, { page: 'commands' }]);
  assert.deepEqual([placeOf('login'), placeOf('daemon stop'), placeOf('mcp'), placeOf('squad export'), placeOf('chat history')],
    ['signIn', 'processes', 'terminal', 'files', 'run'].map(reason => ({ page: 'none', reason })));
});

test('a command an area passed on here runs lives on the page of the area, with the options its file sends', () => {
  const paths = ['inbox snooze', 'doc folder move', 'view issues', 'quick-action run'];
  assert.deepEqual(paths.map(path => [placeOf(path), listed.has(path)]), ['inbox', 'docs', 'issues', 'issues'].map(page => [{ page }, false]));
  assert.deepEqual(users.get('inbox read'), [{ name: 'inbox', page: 'inbox', flags: ['output', 'all', 'yes'] }]);
  assert.deepEqual(users.get('doc update'), [{ name: 'docs', page: 'docs', flags: ['output', 'content', 'base-revision', 'title', 'message'] }]);
  assert.deepEqual([placeOf('quick-action create'), users.has('quick-action create')], [{ page: 'issues' }, false], 'one that only the menu has stays in the table');
});

test('a command several pages run lives on the page of its own group, if that is one of them', () => {
  const row = (key, group, ...uses) => ({ key, group, uses });
  const { placeOf: at } = arrange([row('picker', 'edit', 'project list --output'), row('board', 'projects', 'project list --output', 'agent list'),
    row('odd', 'elsewhere', 'squad list')]);
  assert.deepEqual([at('project list'), at('agent list')], [{ page: 'projects' }, { page: 'projects' }]);
  assert.deepEqual(at('squad list'), { page: 'squads' }, 'a section without a page leaves it where the table says');
});

test('what a build has beyond the official commands takes the place of its group', () => {
  for (const [path, page, reason] of [
    ['agent juggle', 'agents'], ['agent skills polish', 'agents'], ['issue lantern', 'issues'], ['issue lantern light', 'issues'], ['view lantern', 'issues'],
    ['autopilot nap', 'automations'], ['runtime hum', 'machines'], ['workflow bend', 'workspace'], ['chat whisper', 'commands'], ['lantern', 'commands'],
    ['lantern light', 'commands'], ['daemon hum', 'none', 'processes'], ['login twice', 'none', 'signIn'], ['chat wakeup nap', 'none', 'run'],
    ['runtime profile set-path twice', 'none', 'files'],
  ]) {
    assert.ok(!listed.has(path) && !users.has(path), path);
    assert.deepEqual(placeOf(path), { page, ...(reason && { reason }) }, path);
  }
  const words = [...new Set(commands.map(path => path.split(' ')[0]))].filter(word => !Object.hasOwn(GROUPS, word));
  assert.ok(!words.length, `Say in GROUPS of ${FILE} where the commands go that a build adds to these: ${words.join(', ')}`);
});

test('the scan says where each command lives, and what is not offered never runs from the command page', async () => {
  const { nodes } = scanResult(await scan(standIn(recorded)));
  assert.equal(nodes.length, Object.keys(recorded.commands).length - 1);
  assert.deepEqual(nodes.filter(n => !PAGES.includes(n.place) && n.place !== 'none').map(n => n.path), []);
  // A stand-in summary reads nothing, so an offered command is one that asks first.
  assert.deepEqual(nodes.filter(n => n.leaf && (n.kind === 'blocked') !== (n.place === 'none')).map(n => n.path), []);
  assert.deepEqual([classify('squad export', 'Show a squad', true), classify('agent list', 'List agents', true)], ['blocked', 'read']);
});

test('the scan says why a command is not offered, and names the options of one with a page of its own', async () => {
  const { nodes } = scanResult(await scan(standIn(recorded)));
  assert.deepEqual(nodes.filter(n => (n.place === 'none') !== Object.hasOwn(REASONS, n.why ?? '')).map(n => n.path), []);
  const own = nodes.filter(n => !['none', 'commands'].includes(n.place) && commands.includes(n.path));
  assert.ok(own.some(n => !n.leaf), 'a group that is a command as well');
  assert.deepEqual(nodes.filter(n => !!n.flags !== own.includes(n)).map(n => n.path), []);
  // Those the page can pass: neither fixed ones, nor what the command takes from the one above it.
  const passed = n => Object.entries(recorded.commands[n.path].flags).filter(([name, type]) => !blockedFlag(name) && !/\binherited\b/.test(type)).map(([name]) => name);
  assert.deepEqual(own.filter(n => n.flags.join() !== passed(n).join()).map(n => n.path), []);
});
