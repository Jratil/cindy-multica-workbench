// Skills, machines and the parts of the workspace through the service and the real worker behind it: what each offers, reads and
// changes passes the checks of both, and what a page was shown only in part is never written back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { said, ACTOR, OTHER, WORKSPACE, id } from '../worker/fixtures/area-cli.js';
import * as help from '../worker/fixtures/area-help.js';
import { onService } from './fixtures/program.js';

const [STYLE, SHOTS, TOKENS, LONG, HELPER, KEEPER, CLAUDE, CODEX, LABEL, FIELD, HIGH, TOOL] = [40, 41, 50, 51, 10, 11, 20, 21, 60, 61, 62, 63].map(id);
const at = '2026-03-01T08:00:00Z', STUDIO = 'studio-daemon', REPO = 'https://git.example.test/lab/web';
const fail = (error, more = {}) => ({ ok: false, error, ...more });
const skill = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, name: '前端规范', description: '约定', config: {}, created_by: ACTOR, created_at: at, updated_at: at, ...more });
const files = [{ id: TOKENS, skill_id: STYLE, path: 'tokens.md', content: '颜色只用变量' }, { id: LONG, skill_id: STYLE, path: 'long.md', content: '长'.repeat(64001) }];
const runtime = (n, tool) => ({ id: n, workspace_id: WORKSPACE, daemon_id: STUDIO, name: tool + ' (moss@studio.local)', provider: tool.toLowerCase(), status: 'online', owner_id: ACTOR, metadata: { cli_version: '2.6.1' }, last_seen_at: at });
const agent = (n, name) => ({ id: n, workspace_id: WORKSPACE, name, runtime_id: CLAUDE, runtime_ids: [CLAUDE], status: 'idle', skills: [{ id: STYLE, name: '前端规范' }] });
const space = { id: WORKSPACE, name: '小岛工作室', slug: 'island', description: '', context: '说中文。', issue_prefix: 'LAB', created_at: at, features: { docs: true } };
const label = { id: LABEL, workspace_id: WORKSPACE, name: '体验', color: '#5b7fd6', usage_count: 18 }, field = { id: FIELD, name: '严重程度', type: 'select', config: { options: [{ id: HIGH, name: '高', color: '#ef4444' }] } };
const ANSWERS = {
  'skill list': [skill(STYLE), skill(SHOTS, { name: '截图对比' })], 'skill get': skill(STYLE, { content: '# 约定', files, revision: 4 }), 'skill update': skill(STYLE, { name: '新名字', content: '# 约定', files }), 'skill files list': files,
  'skill files upsert': files[0], 'skill files delete': said(0, '', 'deleted'), 'skill import': { status: 'created', skill: skill(id(42), { content: 'x', files: [] }) }, 'skill search': [{ name: 'shots', url: 'https://skills.sh/lab/shots', install_count: 3 }],
  'agent list': [agent(HELPER, '小岛助手'), agent(KEEPER, '评审员')], 'runtime list': [runtime(CLAUDE, 'Claude'), runtime(CODEX, 'Codex')], 'runtime usage': [{ date: '2026-03-01', input_tokens: 5, cost_usd_ticks: 10_000_000_000 }],
  'runtime activity': [{ hour: 9, count: 2 }], 'runtime rename': {}, 'runtime concurrency': {}, 'runtime update': { status: 'pending' }, 'label list': [label], 'label create': { ...label, id: id(64) }, 'label delete': {},
  'property list': [field], 'property update': field, 'property archive': { ...field, archived: true }, 'repo list': [{ url: REPO }], 'repo add': { added: [], repos: [{ url: REPO }, { url: 'git@git.example.test:lab/app.git' }] }, 'repo remove': { removed: [], repos: [] },
  'workspace mcp list': [{ id: TOOL, name: '设计稿', transport: 'http' }], 'workspace mcp remove': said(0, '', 'removed'), 'workspace get': space, 'workspace update': { ...space, name: '小岛' }, 'workspace member invite': {},
};

const setup = (answers) => onService({ commands: { ...help.SKILLS, ...help.MACHINES, ...help.PEOPLE, ...help.LABELS, ...help.PROPERTIES, ...help.REPOS, ...help.TOOLS, ...help.WORKSPACE }, answers: { ...ANSWERS, ...answers } });

test('a text shown in part is not written back; a whole file and a new one are, whatever was left out of their skill', async () => {
  const v = setup({ 'skill get': skill(STYLE, { content: '长'.repeat(70000), files }) }), save = (sub, more) => v.ask('areaAct', { area: 'skills', act: 'fileSave', id: STYLE, sub, values: { path: 'x.md', content: '新的', ...more } });
  await v.read('skills', 'list');
  assert.deepEqual([(await v.read('skills', 'open', { id: STYLE })).record.cut, (await v.read('skills', 'file', { id: STYLE, sub: LONG })).record.cut, (await v.read('skills', 'file', { id: STYLE, sub: TOKENS })).record.cut], [true, true, undefined]);
  await v.info('skills');
  v.ran();
  assert.deepEqual(await v.ask('areaAct', { area: 'skills', act: 'update', id: STYLE, values: { content: '新的' } }), fail('HIDDEN_TEXT'));
  assert.deepEqual(await save(LONG), fail('HIDDEN_TEXT'));
  assert.deepEqual(v.ran(), []);
  assert.equal((await save(TOKENS)).ok, true);
  assert.equal((await v.act('skills', 'fileAdd', { id: STYLE, values: { path: 'neu.md', text: '新的' } })).record.files.length, 2);
  assert.equal((await v.act('skills', 'update', { id: STYLE, values: { name: '新名字' } })).record.name, '新名字');
  assert.deepEqual(v.ran(), ['skill files upsert', 'skill get', 'skill files upsert', 'skill get', 'skill update']);
});

test('skills are listed, opened, found and brought in, each for the commands it needs', async () => {
  const v = setup();
  assert.deepEqual([(await v.info('skills')).reads, (await v.read('skills', 'list')).rows.map(x => x.users), v.ran()], [['list', 'open', 'file', 'find'], [2, 0], ['skill list', 'agent list']]);
  assert.deepEqual([(await v.read('skills', 'open', { id: STYLE })).record.people.map(x => x.name), v.ran()], [['小岛助手', '评审员'], ['skill get']]);
  assert.deepEqual([(await v.read('skills', 'find', { query: '截图' })).rows[0].count, v.ran()], [3, ['skill search']]);
  const made = await v.act('skills', 'import', { values: { url: 'https://skills.sh/lab/shots' } });
  // The new one may be opened at once and is still in memory.
  assert.deepEqual([made.id, (await v.read('skills', 'open', { id: made.id })).cached, v.ran()], [id(42), true, ['skill import']]);
  assert.equal((await v.act('skills', 'fileDelete', { id: STYLE, sub: TOKENS })).record.id, STYLE);
});

test('a machine is named by its daemon and changed by one of its runtimes, both of which the page was shown', async () => {
  const v = setup(), machine = { id: STUDIO, sub: CLAUDE };
  await v.info('machines');
  assert.deepEqual(await v.ask('areaRead', { area: 'machines', read: 'open', id: STUDIO }), fail('STALE'), 'nothing was shown yet');
  const [row] = (await v.read('machines', 'list')).rows;
  assert.deepEqual([row.id, row.name, row.mine, row.runtimes.map(x => x.name), v.ran()], [STUDIO, 'studio', true, ['Claude', 'Codex'], ['runtime list', 'agent list']]);
  assert.deepEqual([(await v.read('machines', 'open', { id: STUDIO })).record.runtimes[0].agents.length, v.ran()], [2, ['runtime list']]);
  assert.deepEqual([(await v.read('machines', 'usage', { ...machine, days: 7 })).record.total.cost, (await v.read('machines', 'usage', { ...machine, days: 7 })).cached, (await v.read('machines', 'usage', { ...machine, days: 30 })).cached, v.ran()],
    [1, true, undefined, ['runtime usage', 'runtime usage']]);
  assert.deepEqual([(await v.read('machines', 'activity', machine)).rows, v.ran()], [[{ hour: 9, count: 2 }], ['runtime activity']]);
  assert.deepEqual(await v.ask('areaAct', { area: 'machines', act: 'rename', id: STUDIO, sub: id(99), values: { name: 'x' } }), fail('STALE'));
  assert.equal((await v.act('machines', 'rename', { ...machine, values: { name: '客厅', whole: true } })).record.id, STUDIO);
  assert.equal((await v.act('machines', 'limit', { ...machine, values: { limit: null } })).ok, true);
  assert.deepEqual(await v.act('machines', 'update', { ...machine, values: { version: '2.6.2' } }), { ok: true, id: STUDIO });
});

test('members, labels, fields, repositories, tools and the workspace pass both checks as well', async () => {
  const v = setup();
  for (const area of ['people', 'labels', 'properties', 'repos', 'tools', 'workspace']) assert.equal((await v.info(area)).partial, undefined);
  assert.deepEqual([(await v.read('people', 'list')).rows.map(x => x.me), v.ran()], [[true, false], []]);
  assert.deepEqual([(await v.read('labels', 'list')).rows[0].count, (await v.act('labels', 'create', { values: { name: '回归', color: '#000000' } })).id], [18, id(64)]);
  assert.equal((await v.read('labels', 'list')).cached, undefined, 'a change ends what was read');
  assert.deepEqual(await v.act('labels', 'delete', { id: LABEL }), { ok: true, id: LABEL });
  assert.equal((await v.read('properties', 'list')).rows[0].options[0].id, HIGH);
  assert.equal((await v.act('properties', 'archive', { id: FIELD })).record.archived, true);
  assert.equal((await v.read('repos', 'list')).rows[0].id, REPO);
  assert.deepEqual([(await v.act('repos', 'add', { values: { url: 'git@git.example.test:lab/app.git' } })).rows.length, (await v.read('repos', 'list')).cached], [2, true]);
  assert.deepEqual((await v.act('repos', 'remove', { id: REPO })).rows, []);
  assert.equal((await v.read('tools', 'list')).rows[0].name, '设计稿');
  assert.deepEqual(await v.act('tools', 'remove', { id: TOOL }), { ok: true, id: TOOL });
  // The workspace has no list and no ID to ask with, and what a change brought back is what the page reads next.
  assert.equal((await v.read('workspace', 'open')).record.prefix, 'LAB');
  v.ran();
  assert.equal((await v.act('workspace', 'update', { values: { name: '小岛' } })).record.name, '小岛');
  assert.deepEqual([(await v.read('workspace', 'open')).cached, v.ran()], [true, ['workspace update']]);
  assert.deepEqual(await v.act('people', 'invite', { values: { mail: 'new@example.test' } }), { ok: true });
});

test('what only one of several people may see is said for that record and ends nothing else', async () => {
  const v = setup({ 'skill get': said(3, 'You do not have permission to access this resource.') });
  await v.read('skills', 'list');
  assert.deepEqual(await v.ask('areaRead', { area: 'skills', read: 'open', id: STYLE }), fail('NOT_ALLOWED'));
  assert.equal((await v.read('skills', 'list')).cached, true);
  // Somebody named among the viewers comes from the directory of the pickers.
  assert.equal((await v.ask('areaAct', { area: 'skills', act: 'update', id: STYLE, values: { viewers: [{ kind: 'member', id: OTHER }] } })).error, undefined);
});
