// The area of tools, the MCP servers of the workspace: their names and nothing of their settings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id } from './fixtures/area-cli.js';
import { TOOLS } from './fixtures/area-help.js';

const [DESIGN, BROWSER] = [40, 41].map(id);
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const SECRETS = { url: 'https://mcp.example.test', headers: { Authorization: 'Bearer sample' }, env: { KEY: 'sample' }, config: { command: 'npx' } };
const board = (answers = {}, commands = TOOLS) => stand({ commands, answers: { 'workspace mcp list': [{ id: DESIGN, name: '设计稿', transport: 'http', ...SECRETS }, { id: BROWSER, name: '浏览器', transport: 'stdio' }], ...answers } });

test('a tool has a name and a kind, and no setting of it goes any further, whatever a board sends', async () => {
  const f = board(), out = await f.read('tools', 'list');
  assert.deepEqual(out.rows, [{ id: DESIGN, name: '设计稿', transport: 'http' }, { id: BROWSER, name: '浏览器', transport: 'stdio' }]);
  assert.equal(/sample|mcp\.example|npx/.test(JSON.stringify(out)), false);
  assert.deepEqual(f.took().online, [['workspace', 'mcp', 'list', '--output', 'json']]);
});

test('a tool can be removed. What sets one up is not offered, and its page of help not even read', async () => {
  const f = board({ 'workspace mcp remove': said(0, '', 'removed MCP server') }), { reads, acts, more } = await f.info('tools');
  assert.deepEqual([reads, acts, more], [['list'], { remove: { fields: [], extra: [], danger: true } }, []]);
  assert.deepEqual(f.took().help.filter(page => /add|update/.test(page)), []);
  assert.deepEqual(await f.act('tools', 'remove', { id: DESIGN }), { ok: true, id: DESIGN });
  assert.deepEqual(f.took().online, [['workspace', 'mcp', 'remove', DESIGN, '--output', 'json']]);
  for (const [name, p] of [['add', { values: { name: 'x' } }], ['update', { id: DESIGN, values: { name: 'x' } }], ['remove', { id: '设计稿' }], ['remove', { id: DESIGN, values: { '--server-config': '{}' } }]]) {
    assert.deepEqual(await f.act('tools', name, p), fail('INVALID_PARAMS'), name + JSON.stringify(p));
  }
  assert.equal(f.took().online.length, 0);
  f.answers['workspace mcp remove'] = said(4, 'The requested resource was not found.');
  assert.deepEqual(await f.act('tools', 'remove', { id: DESIGN }), fail('GONE'));
  f.answers['workspace mcp remove'] = Object.assign(new Error(), { code: 'TIMEOUT' });
  assert.deepEqual(await f.act('tools', 'remove', { id: DESIGN }), fail('EDIT_UNCERTAIN'));
});
