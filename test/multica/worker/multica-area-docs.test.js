// The knowledge base: the tree, a doc with its versions and discussions, and changes that come too late.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import isolation from '../../../plugin/node/shared/isolation.cjs';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { DOCS } from './fixtures/area-help.js';

const [RULES, NOTES, TEAM, OLD, HELPER, ROOT_NOTE, REPLY, ISSUE] = [10, 11, 20, 21, 40, 50, 51, 30].map(id);
const at = '2026-03-01T08:00:00.5Z', iso = '2026-03-01T08:00:00.500Z', later = '2026-03-02T08:00:00Z';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const [me, helper] = [{ kind: 'member', id: ACTOR, name: '阿杏' }, { kind: 'agent', id: HELPER, name: '小岛助手' }];
// A doc and a folder as the official program gives them; the text only comes with a single doc.
const doc = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, folder_id: TEAM, title: '发布约定', position: null, revision: 4, version_count: 2, visibility: 'workspace', owner_id: null, created_by_type: 'member', created_by_id: ACTOR,
  updated_by_type: 'member', updated_by_id: ACTOR, created_at: at, updated_at: at, ...more });
const folder = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, parent_id: null, title: '团队', position: 1, visibility: 'workspace', owner_id: null, created_by_type: 'member', created_by_id: ACTOR, created_at: at, updated_at: at, ...more });
const TREE = { folders: [folder(TEAM), folder(OLD, { parent_id: TEAM, title: '旧的', visibility: 'private' })], docs: [doc(RULES), doc(NOTES, { folder_id: null, title: '随手记', visibility: 'private', revision: 1 })] };
const whole = (more = {}) => doc(RULES, { content: '## 发布前\n\n先跑测试。', ...more });
const board = (answers = {}, more = {}) => stand({ commands: DOCS, ...more, answers: { 'doc list': TREE, 'doc get': whole(), 'agent list': [{ id: HELPER, name: '小岛助手' }], 'doc history': [], 'doc comment list': [], ...answers } });
const sent = f => { const { online } = f.took(); return online.map(args => args.slice(0, -2)); };

test('the tree is one list, folders first, each entry with the folder it is in', async () => {
  const f = board(), { rows, total } = await f.read('docs', 'list');
  assert.deepEqual(rows, [{ id: TEAM, kind: 'folder', title: '团队', folder: '', visibility: 'workspace', updated: iso }, { id: OLD, kind: 'folder', title: '旧的', folder: TEAM, visibility: 'private', updated: iso },
    { id: RULES, kind: 'doc', title: '发布约定', folder: TEAM, visibility: 'workspace', updated: iso, revision: 4 }, { id: NOTES, kind: 'doc', title: '随手记', folder: '', visibility: 'private', updated: iso, revision: 1 }]);
  assert.deepEqual([total, sent(f)], [4, [['doc', 'list']]]);
  // A long one loses docs and no folder. An older program knows neither folders nor who may see a doc.
  f.answers['doc list'] = { folders: TREE.folders, docs: Array.from({ length: 700 }, (_, i) => doc(id(1000 + i))) };
  const long = await f.read('docs', 'list');
  assert.deepEqual([long.rows.length, long.total, long.cut, long.rows.filter(x => x.kind === 'folder').length], [500, 702, true, 2]);
  f.answers['doc list'] = { docs: [doc(RULES, { visibility: undefined, folder_id: undefined })] };
  assert.deepEqual((await f.read('docs', 'list')).rows.map(x => [x.visibility, x.folder]), [['workspace', '']]);
  for (const [answer, code] of [[[], 'SCHEMA_UNKNOWN'], [{ folders: [] }, 'SCHEMA_UNKNOWN'], [{ folders: [folder(TEAM, { workspace_id: GONE })], docs: [] }, 'SCOPE_MISMATCH']]) {
    f.answers['doc list'] = answer;
    assert.deepEqual(await f.read('docs', 'list'), fail(code));
  }
});

test('an open doc has its text, the revision a change has to name, and who wrote it last', async () => {
  const f = board(), { record } = await f.read('docs', 'open', { id: RULES });
  assert.deepEqual(record, { id: RULES, kind: 'doc', title: '发布约定', folder: TEAM, visibility: 'workspace', updated: iso, revision: 4, content: '## 发布前\n\n先跑测试。', versions: 2, by: me, creator: me, created: iso });
  assert.deepEqual(sent(f), [['doc', 'get', RULES]], 'members need no list');
  f.answers['doc get'] = whole({ updated_by_type: 'agent', updated_by_id: HELPER, locked: true });
  const other = (await f.read('docs', 'open', { id: RULES })).record;
  assert.deepEqual([other.by, other.more, sent(f)], [helper, [{ name: 'locked', value: true }], [['doc', 'get', RULES], ['agent', 'list', '--include-archived']]]);
  await f.read('docs', 'open', { id: RULES });
  assert.equal(sent(f).length, 1, 'names are kept for a minute');
});

test('a text that is not shown whole says so, and an answer without one is no empty doc', async () => {
  const f = board(), open = async content => { f.answers['doc get'] = whole({ content }); const { record } = await f.read('docs', 'open', { id: RULES }); return [record.content.length, record.cut, record.hidden]; };
  assert.deepEqual(await open('长'.repeat(64000)), [64000, undefined, undefined]);
  assert.deepEqual(await open('长'.repeat(64001)), [64000, true, ['content']]);
  assert.deepEqual(await open('行\r\n'.repeat(32000)), [63999, undefined, undefined], 'line ends count once');
  assert.deepEqual(await open('登录用 password: hunter2 就行'), [8, undefined, ['content']]);
  assert.deepEqual([await open(''), await open(undefined)], [[0, undefined, undefined], [0, true, ['content']]]);
});

test('the versions of a doc, and one of them with its text', async () => {
  const saved = (number, more = {}) => ({ doc_id: RULES, number, title: '发布约定', author_type: 'member', author_id: ACTOR, message: '', action: 'edit', action_ref: null, task_id: null, issue_id: null, doc_thread_id: null, doc_thread_quote: null,
    contributors: [], created_at: at, updated_at: at, ...more });
  const f = board({ 'doc history': [saved(3, { action: 'restore', action_ref: 1, message: '回到第一版', updated_at: later }), saved(2, { author_type: 'agent', author_id: HELPER, issue_id: ISSUE, contributors: [{ type: 'agent', id: HELPER }, { type: 'member', id: OTHER }] }), saved(1), saved(0), { title: 'x' }] });
  const { rows, total } = await f.read('docs', 'versions', { id: RULES });
  assert.deepEqual(rows[0], { id: '3', version: 3, title: '发布约定', by: me, people: [], action: 'restore', from: 1, message: '回到第一版', at: '2026-03-02T08:00:00.000Z' });
  assert.deepEqual([total, rows[1].by, rows[1].people.map(x => x.name), rows[1].from], [3, helper, ['小岛助手', '夏天'], null]);
  assert.deepEqual(sent(f), [['doc', 'history', RULES], ['agent', 'list', '--include-archived']]);
  f.answers['doc history'] = saved(2, { content: '## 旧的\n\n先问一声。' });
  const { record } = await f.read('docs', 'version', { id: RULES, sub: '2' });
  assert.deepEqual([record.id, record.version, record.content, record.more], ['2', 2, '## 旧的\n\n先问一声。', undefined]);
  assert.deepEqual(sent(f), [['doc', 'history', RULES, '--version=2']]);
  assert.deepEqual([await f.read('docs', 'version', { id: RULES, sub: '3' }), await f.read('docs', 'version', { id: RULES }), await f.read('docs', 'version', { id: RULES, sub: '--all' })], [fail('GONE'), fail('INVALID_PARAMS'), fail('INVALID_PARAMS')]);
  f.took();
  assert.deepEqual([await f.read('docs', 'version', { id: RULES, sub: 'latest' }), f.took().online], [fail('CLI_UNSUPPORTED'), []]);
  // A program that only lists them has no such read, or the list would pass for a version.
  const g = board({}, { commands: { ...DOCS, 'doc history': DOCS['doc history'].filter(x => !x.startsWith('version')) } });
  assert.deepEqual((await g.info('docs')).reads, ['list', 'open', 'versions', 'comments', 'find']);
});

test('the discussions on a doc and what a search finds', async () => {
  const comment = (n, more = {}) => ({ id: n, doc_id: RULES, parent_id: null, author_type: 'member', author_id: OTHER, content: '这里要不要写回滚？', anchor_quote: '先跑测试。', anchor_prefix: '', anchor_suffix: '', resolved_at: null, resolved_by_type: null,
    resolved_by_id: null, created_at: at, updated_at: at, ...more });
  const f = board({ 'doc comment list': [comment(ROOT_NOTE, { resolved_at: later }), comment(REPLY, { parent_id: ROOT_NOTE, author_type: 'agent', author_id: HELPER, content: '要，\n我来补。', anchor_quote: '' })],
    'doc search': { docs: [doc(RULES, { match_source: 'content', matched_snippet: '…先跑测试。…' }), doc(NOTES, { folder_id: null, match_source: 'title' })] } });
  assert.deepEqual((await f.read('docs', 'comments', { id: RULES })).rows, [{ id: ROOT_NOTE, parent: '', by: { kind: 'member', id: OTHER, name: '夏天' }, text: '这里要不要写回滚？', quote: '先跑测试。', resolved: true, at: iso },
    { id: REPLY, parent: ROOT_NOTE, by: helper, text: '要，\n我来补。', quote: '', resolved: false, at: iso }]);
  assert.deepEqual(sent(f)[0], ['doc', 'comment', 'list', RULES, '--include-resolved']);
  const { rows, cut } = await f.read('docs', 'find', { query: '测试' });
  assert.deepEqual([rows.map(x => [x.id, x.folder, x.match, x.snippet]), cut], [[[RULES, TEAM, 'content', '…先跑测试。…'], [NOTES, '', 'title', '']], undefined]);
  assert.deepEqual(sent(f), [['doc', 'search', '测试', '--limit=50']]);
  f.answers['doc search'] = { docs: Array.from({ length: 50 }, (_, i) => doc(id(1000 + i))) };
  assert.equal((await f.read('docs', 'find', { query: '测试' })).cut, true);
});

test('what the official program offers for docs: no act that deletes, and a second way to change a text in the menu', async () => {
  const f = board(), { reads, acts, more } = await f.info('docs');
  assert.deepEqual(reads, ['list', 'open', 'versions', 'version', 'comments', 'find']);
  assert.deepEqual(Object.entries(acts).map(([name, x]) => [name, x.fields.map(field => field.name + (field.required ? '*' : '') + (field.clear ? '?' : '')).join(' '), x.extra.length]), [
    ['create', 'title* content? folder? visibility message', 0], ['edit', 'content*? revision* title message', 0], ['rename', 'title* revision* message', 0], ['restore', 'version* revision* message', 0], ['move', 'folder*? visibility', 0],
    ['comment', 'parent* text*', 0], ['folderCreate', 'title* folder? visibility', 0], ['folderRename', 'title*', 0], ['folderMove', 'folder*? visibility', 0]]);
  assert.deepEqual([more, acts.edit.fields[0].max], [[{ path: 'doc edit', summary: 'Replace quoted text in a doc', kind: 'change' }], 64000]);
  // Without the option for the revision nobody could tell a change that comes too late.
  const g = board({}, { commands: { ...DOCS, 'doc update': DOCS['doc update'].filter(x => !x.startsWith('base-revision')) } });
  assert.deepEqual(Object.keys((await g.info('docs')).acts), ['create', 'restore', 'move', 'comment', 'folderCreate', 'folderRename', 'folderMove']);
  assert.deepEqual(await g.act('docs', 'edit', { id: RULES, values: { content: 'x', revision: 4 } }), fail('CLI_UNSUPPORTED'));
  const silent = Object.fromEntries(Object.entries(DOCS).map(([path, x]) => [path, x.map(option => option.replace(' (required)', ''))]));
  assert.deepEqual((await board({}, { commands: silent }).info('docs')).acts, acts);
});

test('a change names the revision it was made on, sends its text on standard input and comes back with the doc as it is now', async () => {
  const { content: _, ...short } = whole({ revision: 5, merged: true }), f = board({ 'doc update': short, 'doc create': doc(NOTES, { title: '新的', content: '一\n二' }), 'doc restore': short, 'doc move': doc(RULES, { folder_id: null }), 'doc comment add': { id: REPLY } });
  const act = async (name, p) => { const out = await f.act('docs', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); const [call] = f.calls.filter(x => x.stdin !== undefined); return { ...out, stdin: call?.stdin, sent: sent(f) }; };
  // What somebody else wrote meanwhile was merged in, so the text is read again.
  f.answers['doc get'] = whole({ revision: 5, content: '## 发布前\n\n先跑测试，再问一声。' });
  const edited = await act('edit', { id: RULES, values: { revision: 4, content: '## 发布前\n\n先跑测试。', message: '写清楚' } });
  assert.deepEqual([edited.record.content, edited.record.revision, edited.stdin], ['## 发布前\n\n先跑测试，再问一声。', 5, '## 发布前\n\n先跑测试。']);
  assert.deepEqual(edited.sent, [['doc', 'update', RULES, '--content-stdin', '--base-revision=4', '--message=写清楚'], ['doc', 'get', RULES]]);
  assert.deepEqual((await act('edit', { id: RULES, values: { revision: 5, content: '' } })).sent[0], ['doc', 'update', RULES, '--content=', '--base-revision=5'], 'an empty doc is one');
  assert.deepEqual((await act('rename', { id: RULES, values: { title: '发布', revision: 5 } })).sent, [['doc', 'update', RULES, '--title=发布', '--base-revision=5'], ['doc', 'get', RULES]]);
  assert.deepEqual((await act('restore', { id: RULES, values: { version: 1, revision: 5 } })).sent, [['doc', 'restore', RULES, '--version=1', '--base-revision=5'], ['doc', 'get', RULES]]);
  const made = await act('create', { values: { title: '新的', content: '一\n二', folder: TEAM, visibility: 'workspace' } });
  assert.deepEqual([made.id, made.record.content, made.sent], [NOTES, '一\n二', [['doc', 'create', '--title=新的', '--content-stdin', '--folder=' + TEAM, '--visibility=workspace']]]);
  assert.deepEqual((await act('comment', { id: RULES, values: { parent: ROOT_NOTE, text: '好的' } })).sent, [['doc', 'comment', 'add', RULES, '--parent=' + ROOT_NOTE, '--content-stdin'], ['doc', 'comment', 'list', RULES, '--include-resolved']]);
  // The runner lets the text through, and no other option that reads something in.
  const told = (...words) => isolation.stdinCommand(['--workspace-id', WORKSPACE, ...words], null);
  assert.deepEqual([told('doc', 'update', RULES, '--content-stdin'), told('doc', 'comment', 'add', RULES, '--content-stdin'), told('doc', 'edit', RULES, '--old=x')], [true, true, false]);
});

test('a doc and a folder move into a folder or to the top, and the tree comes back', async () => {
  const f = board({ 'doc move': doc(RULES, { folder_id: null }), 'doc folder create': folder(id(22)), 'doc folder update': folder(OLD), 'doc folder move': folder(OLD) });
  const act = async (name, p) => { const out = await f.act('docs', name, p); assert.deepEqual([out.ok, out.read, out.rows?.length], [true, 'list', 4], name + JSON.stringify(out)); const [one, two] = sent(f); assert.deepEqual(two, ['doc', 'list']); return [out.id, one]; };
  assert.deepEqual(await act('move', { id: RULES, values: { folder: OLD, visibility: 'private' } }), [RULES, ['doc', 'move', RULES, '--folder=' + OLD, '--visibility=private']]);
  assert.deepEqual(await act('move', { id: RULES, values: { folder: '' } }), [RULES, ['doc', 'move', RULES, '--folder=root']]);
  assert.deepEqual(await act('folderCreate', { values: { title: '新的' } }), [id(22), ['doc', 'folder', 'create', '--title=新的']]);
  assert.deepEqual(await act('folderCreate', { values: { title: '新的', folder: TEAM } }), [id(22), ['doc', 'folder', 'create', '--title=新的', '--parent=' + TEAM]]);
  assert.deepEqual(await act('folderRename', { id: OLD, values: { title: '以前的' } }), [OLD, ['doc', 'folder', 'update', OLD, '--title=以前的']]);
  assert.deepEqual(await act('folderMove', { id: OLD, values: { folder: null } }), [OLD, ['doc', 'folder', 'move', OLD, '--parent=root']]);
  for (const [name, p] of [['move', { id: RULES, values: {} }], ['move', { id: RULES, values: { visibility: 'private' } }], ['move', { id: RULES, values: { folder: 'root' } }], ['move', { id: RULES, values: { folder: TEAM, visibility: 'public' } }],
    ['create', { values: { content: 'x' } }], ['create', { values: { title: ' ' } }], ['edit', { id: RULES, values: { content: 'x' } }], ['edit', { id: RULES, values: { revision: 4 } }], ['edit', { id: RULES, values: { content: 'x', revision: 0 } }],
    ['edit', { id: RULES, values: { content: 'x', revision: '4' } }], ['edit', { id: RULES, values: { content: 'x'.repeat(64001), revision: 4 } }], ['rename', { id: RULES, values: { title: '发布', revision: 4, '--content': 'x' } }], ['restore', { id: RULES, values: { revision: 4 } }],
    ['comment', { id: RULES, values: { text: '好的' } }], ['comment', { id: RULES, values: { parent: ROOT_NOTE, text: '' } }], ['folderMove', { values: { folder: TEAM } }]]) {
    assert.deepEqual(await f.act('docs', name, p), fail('INVALID_PARAMS'), name + JSON.stringify(p).slice(0, 90));
  }
  assert.equal(f.took().online.length, 0);
});

test('a revision that moved on is a clear no in the words of the program, whatever the doc says behind them', async () => {
  const f = board(), end = async (name, path, answer, values) => { f.answers[path] = answer; const out = await f.act('docs', name, { id: RULES, values }); assert.equal(sent(f).length, 1, 'nothing is read after a no'); return out; };
  const edit = answer => end('edit', 'doc update', answer, { content: 'x', revision: 4 });
  const body = '{"code":"doc_merge_conflict","conflicts":[{"base":"404 not found"}],"content":"Invalid request: 401 unauthorized, permission denied"}';
  assert.deepEqual(await edit(said(1, 'update doc: the doc changed since revision 4, so nothing was written. Run `multica doc get` for the latest content, merge your change into it, and retry ({"code":"revision_conflict"})')),
    fail('CHANGED'));
  assert.deepEqual(await edit(said(1, 'update doc: someone changed the same paragraphs since revision 4, so nothing was written. The conflicts list both versions (' + body + ')')),
    fail('CHANGED'));
  assert.deepEqual(await end('restore', 'doc restore', said(1, 'restore doc: the doc changed since revision 4, so nothing was restored. A restore replaces the whole doc'), { version: 1, revision: 4 }),
    fail('CHANGED'));
  assert.deepEqual(await end('restore', 'doc restore', said(5, 'Invalid request: version not found'), { version: 9, revision: 4 }), fail('REFUSED', 'version not found'));
  assert.deepEqual(await end('folderMove', 'doc folder move', said(5, 'Invalid request: a folder cannot be moved into itself or one of its subfolders'), { folder: OLD }), fail('REFUSED', 'a folder cannot be moved into itself or one of its subfolders'));
  assert.deepEqual(await edit(said(1, 'Request too large: content must be at most 262144 characters')), fail('REFUSED', 'content must be at most 262144 characters'));
  assert.deepEqual(await edit(said(4, 'The requested resource was not found.')), fail('GONE'));
  for (const answer of [said(2, 'Request timed out: the server did not respond in time.'), said(1, 'The service is temporarily unavailable (server error).'), Object.assign(new Error(), { code: 'TIMEOUT' })]) assert.deepEqual(await edit(answer), fail('EDIT_UNCERTAIN'));
});
