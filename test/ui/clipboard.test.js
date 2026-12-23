// The copy helper: the copy command runs first and synchronously; the clipboard API is the fallback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../helpers/minidom.js';
import { copyText, copyByCommand } from '../../src/ui/clipboard.js';

function page({ command, api } = {}) {
  const { doc } = openPage();
  const box = doc.createElement('div');
  doc.body.append(box);
  const commands = [];
  if (command !== undefined) {
    doc.execCommand = (name) => {
      const field = box.childNodes.find((n) => n.tagName === 'TEXTAREA');
      commands.push({ name, value: field && field.value, selected: field && field.selected, inBox: !!field });
      if (command instanceof Error) throw command;
      return command;
    };
  }
  const writes = [];
  if (api) doc.defaultView.navigator = { clipboard: { writeText: async (text) => { writes.push(text); if (api instanceof Error) throw api; } } };
  return { doc, box, commands, writes };
}

test('the copy command runs inside the call, on a selected field placed in the container', () => {
  const { doc, box, commands } = page({ command: true });
  assert.equal(copyByCommand(doc, 'LAB-237', box), true);
  assert.deepEqual(commands, [{ name: 'copy', value: 'LAB-237', selected: [0, 7], inBox: true }]);
  assert.equal(box.childNodes.length, 0, 'the temporary field is removed');
});

test('copyText uses the command and never asks the clipboard API when the command copies', async () => {
  const { doc, box, commands, writes } = page({ command: true, api: true });
  const pending = copyText(doc, 'LAB-10482', box);
  assert.equal(commands.length, 1, 'the command ran before the first await');
  assert.equal(await pending, true);
  assert.deepEqual(writes, []);
});

test('a refused command falls back to the clipboard API', async () => {
  const { doc, box, commands, writes } = page({ command: false, api: true });
  assert.equal(await copyText(doc, 'ID 5271', box), true);
  assert.equal(commands.length, 1);
  assert.deepEqual(writes, ['ID 5271']);
});

test('a page without the copy command goes straight to the clipboard API', async () => {
  const { doc, box, writes } = page({ api: true });
  assert.equal(await copyText(doc, 'x', box), true);
  assert.deepEqual(writes, ['x']);
});

test('nothing copied when both ways fail, and a throwing command counts as a failure', async () => {
  const { doc, box, writes } = page({ command: new Error('denied'), api: new Error('denied') });
  assert.equal(await copyText(doc, 'x', box), false);
  assert.deepEqual(writes, ['x']);
  assert.equal(box.childNodes.length, 0);
  const bare = page({ command: false });
  assert.equal(await copyText(bare.doc, 'x', bare.box), false, 'no clipboard API at all');
});

test('focus and the focused field\'s selection come back after the copy', () => {
  const { doc, box } = page({ command: true });
  const input = doc.createElement('textarea');
  box.append(input);
  input.value = 'draft text';
  input.selectionStart = 2;
  input.selectionEnd = 5;
  input.selectionDirection = 'forward';
  const set = [];
  input.setSelectionRange = (a, b, dir) => set.push([a, b, dir]);
  input.focus();
  assert.equal(doc.activeElement, input);
  assert.equal(copyByCommand(doc, 'LAB-1', box), true);
  assert.equal(doc.activeElement, input);
  assert.deepEqual(set, [[2, 5, 'forward']]);
});

test('empty text and a missing document copy nothing', async () => {
  const { doc, box, commands } = page({ command: true, api: true });
  assert.equal(await copyText(doc, '', box), false);
  assert.equal(commands.length, 0);
  assert.equal(copyByCommand(null, 'x'), false);
  assert.equal(await copyText(null, 'x'), false);
});

test('a detached container falls back to the page body', () => {
  const { doc, commands } = page({ command: true });
  const loose = doc.createElement('div');
  doc.execCommand = (name) => {
    const field = doc.body.childNodes.find((n) => n.tagName === 'TEXTAREA');
    commands.push({ name, inBody: !!field });
    return true;
  };
  assert.equal(copyByCommand(doc, 'x', loose), true);
  assert.deepEqual(commands, [{ name: 'copy', inBody: true }]);
});
