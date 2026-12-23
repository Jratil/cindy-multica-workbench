// The end of a sentence that wraps onto a line of its own, such as "flags:", is no heading, for neither of the two readers of
// the help: an example under it would hide the real flag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import cliScan from '../../../plugin/node/multica/cli/scan.cjs';
import discovery from '../../../plugin/node/multica/cli/discovery.cjs';

const { parseNode, runArgs } = cliScan;
const { parseHelp } = discovery;

const propertyCreate = [
  'Create a property. One that offers a choice takes each of its values with',
  'flags:',
  '  multica property create --name Size --type select \\',
  '      --option "Large:#d94848" --option "Small:#6a7b8c"',
  'The color may be left out.',
  '',
  'USAGE',
  '  multica property create [flags]',
  '',
  'FLAGS',
  '      --description string   Property description',
  '  -h, --help                 help for create',
  '      --name string          Property name (required)',
  '      --option stringArray   Select option as "Name" or "Name:#rrggbb" (repeatable; select types only)',
  '      --output string        Output format: table or json (default "table")',
  '      --type string          Property type: text, number, select, ... (required)',
].join('\n');

test('the command page keeps a wrapped "flags:" line in the description and reads the real repeatable flag', () => {
  const node = parseNode(propertyCreate, 'property create');
  const option = node.flags.get('option');
  assert.deepEqual([option.type, option.kind, option.inherited], ['stringArray', 'strings', false]);
  assert.deepEqual([...node.flags.keys()], ['description', 'name', 'option', 'output', 'type']);
  const lines = node.description.split('\n');
  assert.ok(lines.includes('flags:'), node.description);
  assert.ok(lines.includes('--option "Large:#d94848" --option "Small:#6a7b8c"'));
  assert.equal(node.usageLine, 'multica property create [flags]');
  assert.deepEqual(node.args, []);
  // Two options become two argv entries; a select definition with options can be created.
  assert.deepEqual(runArgs(node, [], { name: 'Size', type: 'select', option: ['Large:#d94848', 'Small'] }),
    ['--name=Size', '--type=select', '--option=Large:#d94848', '--option=Small']);
  const plain = parseNode('Create a label.\n\nUSAGE\n  multica label create [flags]\nFLAGS\n      --color string   Hex color', 'label create');
  assert.deepEqual([plain.description, plain.flags.get('color').type], ['Create a label.', 'string']);
  assert.equal(parseNode('USAGE\n  multica x [flags]', 'x').usageLine, 'multica x [flags]');
});

test('discovery never takes a flag from a description example, so it neither grants nor hides one', () => {
  const comment = description => [...description, '', 'USAGE', '  multica issue comment add <issue-id> [flags]', '', 'FLAGS',
    '      --output string   Output format: table or json', '      --parent string   Parent comment ID'].join('\n');
  // An example flag the command itself does not declare is not a flag of the command.
  const shown = parseHelp(comment(['Add a comment to an issue. Longer text can be piped in with one of these', 'flags:',
    '      --content-stdin   Read the comment from standard input']), 'issue comment add');
  assert.ok(shown, 'the command stays readable');
  assert.deepEqual([...shown.flags.keys()], ['output', 'parent']);
  // An example spelling of a declared flag no longer shadows the real row or rejects the command.
  const reply = parseHelp(comment(['Add a comment to an issue. Reply under another comment with', 'flags:',
    '      --parent <comment-id>']), 'issue comment add');
  assert.equal(reply.flags.get('parent').type, 'string');
  const first = parseHelp('USAGE\n  multica issue comment add <issue-id> [flags]\nFLAGS\n      --content-stdin   From stdin', 'issue comment add');
  assert.equal(first.flags.get('content-stdin').type, 'bool');
});
