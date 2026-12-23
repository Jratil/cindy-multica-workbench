// The area of skills: what its pages get from the answers of both programs, and the command line behind each change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, ACTOR, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { SKILLS } from './fixtures/area-help.js';

const [STYLE, SHOTS, UNUSED, TOKENS, LIST, HELPER, KEEPER, OLD] = [40, 41, 42, 50, 51, 10, 11, 12].map(id);
const at = '2026-03-01T08:00:00Z', iso = '2026-03-01T08:00:00.000Z';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const GITHUB = { type: 'github', source_url: 'https://github.com/lab/skills/tree/main/frontend', owner: 'lab', repo: 'skills', ref: 'main', path: 'frontend' };
const skill = (n, more = {}) => ({ id: n, workspace_id: WORKSPACE, name: '前端规范', description: '组件、样式和命名的约定', config: { origin: GITHUB }, created_by: OTHER, created_at: at, updated_at: at, visibility: 'workspace', visible_to: [], ...more });
const file = (n, path, content) => ({ id: n, skill_id: STYLE, path, content, created_at: at, updated_at: at });
const FILES = [file(TOKENS, 'tokens.md', '颜色只用变量'), file(LIST, 'examples/list.md', '# 列表\r\n一行一个')];
const whole = (n, more = {}) => ({ ...skill(n), revision: 4, content: '# 什么时候用\n\n改页面之前先读。', files: FILES, ...more });
const agent = (n, name, skills, more = {}) => ({ id: n, workspace_id: WORKSPACE, name, skills: skills.map(id => ({ id, name: 'x', enabled: true })), ...more });
const AGENTS = [agent(HELPER, '小岛助手', [STYLE, SHOTS]), agent(KEEPER, '评审员', [STYLE]), agent(OLD, '旧助手', [STYLE], { archived_at: at })];
const board = (answers = {}, commands = SKILLS) => stand({ commands, answers: { 'agent list': AGENTS, 'skill list': [skill(STYLE), skill(SHOTS, { name: '截图对比' }), skill(UNUSED, { name: '接口文档' })], 'skill get': whole(STYLE), 'skill files list': FILES, ...answers } });
const without = (...drop) => Object.fromEntries(Object.entries(SKILLS).filter(([path]) => !drop.includes(path)));
const less = (path, ...options) => ({ ...SKILLS, [path]: SKILLS[path].filter(x => !options.includes(x.split(' ')[0])) });
const sent = f => f.took().online.map(args => args.at(-1) === 'json' ? args.slice(0, -2) : args);
const open = async (more, commands) => { const f = board({ 'skill get': more }, commands), out = await f.read('skills', 'open', { id: STYLE }); assert.equal(out.ok, true, JSON.stringify(out)); return { f, ...out.record }; };

test('the list says what each skill is for, where it came from and how many agents use it, for one command more than the skills', async () => {
  const f = board(), { rows, total, cut } = await f.read('skills', 'list');
  assert.deepEqual(rows[0], { id: STYLE, name: '前端规范', note: '组件、样式和命名的约定', from: { kind: 'github', text: 'lab/skills' }, users: 2, updated: iso });
  assert.deepEqual([total, cut, rows.map(x => [x.name, x.users])], [3, undefined, [['前端规范', 2], ['截图对比', 1], ['接口文档', 0]]], 'an archived agent uses none');
  assert.deepEqual(sent(f), [['skill', 'list'], ['agent', 'list', '--include-archived']]);
  // The agents are known for a minute, so only the skills are read again.
  await f.read('skills', 'list');
  assert.deepEqual(sent(f), [['skill', 'list']]);
  const g = board({ 'agent list': said(3, 'You do not have permission to access this resource.') });
  assert.deepEqual((await g.read('skills', 'list')).rows.map(x => x.users), [null, null, null]);
});

test('where a skill came from is told in a word, never with the folder of a person or a sign-in', async () => {
  const from = async config => (await board({ 'skill list': [skill(STYLE, { config })] }).read('skills', 'list')).rows[0].from;
  for (const [origin, kind, text] of [
    [{ type: 'runtime_local', provider: 'claude', runtime_id: OTHER, source_path: '/Users/moss/.claude/skills/x' }, 'local', 'claude'],
    [{ type: 'github', source_url: 'https://github.com/lab/skills.git' }, 'github', 'lab/skills'],
    [{ type: 'gitlab', path: 'frontend', ref: 'main', source_url: 'https://git.example.test/lab/skills' }, 'gitlab', 'lab/skills'],
    [{ type: 'gitlab', source_url: 'https://git.example.test/lab/web/skills/-/tree/main/frontend' }, 'gitlab', 'lab/web/skills'],
    [{ source: 'island-store', uuid: OTHER, version: '1.2.0', digest: 'c'.repeat(64), skill_type: 'text', visibility: 'public', installed_by: 'moss' }, 'store', 'island-store 1.2.0'], [{ source: 'island-store' }, 'store', 'island-store'],
    [{ type: 'gitlab', source_url: 'https://moss:key@git.example.test/lab/skills' }, 'gitlab', ''],
    [{ type: 'clawhub', source_url: 'https://www.clawhub.ai/lab/shots', slug: 'shots' }, 'url', 'clawhub.ai/lab/shots'],
    [{ type: 'skills_sh', source_url: 'https://skills.sh/lab/skills/shots?ref=1', owner: 'lab', repo: 'skills' }, 'url', 'skills.sh/lab/skills/shots'],
    [{ type: 'github', owner: 'lab', source_url: 'https://github.com/lab/skills' }, 'github', 'lab/skills'], [{ type: 'shelf', source_url: 'https://shelf.example.test/' }, 'url', 'shelf.example.test'],
    [{ type: 'clawhub', source_url: 'lab/shots', slug: 'shots' }, 'store', 'clawhub'], [{ type: 'toString' }, 'store', 'toString'], [{ source: 7, version: '1.0.0' }, 'made', ''],
    [undefined, 'made', ''], ['x', 'made', '']]) assert.deepEqual(await from({ origin }), { kind, text }, JSON.stringify(origin));
  assert.deepEqual([await from(null), await from('x')], [{ kind: 'made', text: '' }, { kind: 'made', text: '' }]);
});

test('five hundred skills fit into one reply for two commands, and a longer list says that it goes on', async () => {
  const many = n => Array.from({ length: n }, (_, i) => skill(id(1000 + i), { name: '技能 ' + i, description: '说明'.repeat(400) }));
  const f = board({ 'skill list': many(500), 'agent list': Array.from({ length: 60 }, (_, i) => agent(id(5000 + i), '助手 ' + i, [id(1000 + i), id(1001 + i)])) });
  const out = await f.read('skills', 'list');
  assert.deepEqual([out.rows.length, out.total, out.cut, out.rows[1].users, out.rows[499].users, sent(f).length], [500, 500, undefined, 2, 0, 2]);
  assert.ok(Buffer.byteLength(JSON.stringify(out)) < 700 * 1024);
  f.answers['skill list'] = many(620);
  const more = await f.read('skills', 'list');
  assert.deepEqual([more.rows.length, more.total, more.cut], [500, 620, true]);
});

test('an open skill has its text, its files by name and size, and who uses it', async () => {
  const { f, ...record } = await open(whole(STYLE, { visibility: 'members', visible_to: [ACTOR, GONE], labels: [{ id: UNUSED, name: 'web' }], content_hash: 'a'.repeat(64) }));
  assert.deepEqual(record, { id: STYLE, name: '前端规范', note: '组件、样式和命名的约定', from: { kind: 'github', text: 'lab/skills' }, users: 2, updated: iso, content: '# 什么时候用\n\n改页面之前先读。',
    files: [{ id: TOKENS, path: 'tokens.md', size: 18 }, { id: LIST, path: 'examples/list.md', size: 22 }], people: [{ kind: 'agent', id: HELPER, name: '小岛助手' }, { kind: 'agent', id: KEEPER, name: '评审员' }],
    access: 'members', viewers: [{ kind: 'member', id: ACTOR, name: '阿杏' }, { kind: 'member', id: GONE, name: '' }], revision: 4, creator: { kind: 'member', id: OTHER, name: '夏天' }, created: iso });
  assert.deepEqual(sent(f), [['skill', 'get', STYLE, '--with-content'], ['agent', 'list', '--include-archived']]);
});

test('a program without the option for texts is asked without it, and a text that did not come is never taken for an empty one', async () => {
  // A board from before there were versions and rights.
  const older = whole(STYLE, { visibility: undefined, visible_to: undefined, revision: undefined });
  const { f, ...record } = await open(older, less('skill get', 'with-content'));
  assert.deepEqual([record.content.length, record.cut, record.hidden, record.revision, 'access' in record, record.files[0].size], [17, undefined, undefined, null, false, 18]);
  assert.deepEqual(sent(f)[0], ['skill', 'get', STYLE]);
  const { content, content_size, files, ...bare } = whole(STYLE, { content_size: 70000 });
  const lean = await open({ ...bare, content_size: 70000, files: [{ id: TOKENS, skill_id: STYLE, path: 'tokens.md', size: 1200, content_hash: 'b'.repeat(64) }] }, less('skill get', 'with-content'));
  assert.deepEqual([lean.content, lean.cut, lean.hidden, lean.files, lean.more], ['', true, ['content'], [{ id: TOKENS, path: 'tokens.md', size: 1200 }], undefined]);
});

test('a text of a skill is shown up to 64,000 characters, and one not shown whole is named so that nobody saves it back', async () => {
  const text = async content => { const out = await open(whole(STYLE, { content })); return [out.content.length, out.cut, out.hidden]; };
  assert.deepEqual(await text('长'.repeat(64000)), [64000, undefined, undefined]);
  assert.deepEqual(await text('长'.repeat(64001)), [64000, true, ['content']]);
  assert.deepEqual(await text(' a\r\n'.repeat(20000)), [59998, undefined, undefined], 'other ends of lines are not more text');
  assert.deepEqual(await text('用 token: sample 登录'), [6, undefined, ['content']], 'a credential was left out');
  const both = await open(whole(STYLE, { description: '说明 secret=x', content: undefined }));
  assert.deepEqual([both.hidden, both.cut], [['note', 'content'], true]);
});

test('one file is read at a time, and the others are not even handed on', async () => {
  const f = board(), file = (sub, more = {}) => f.read('skills', 'file', { id: STYLE, sub, ...more });
  assert.deepEqual((await file(LIST)).record, { id: LIST, path: 'examples/list.md', content: '# 列表\n一行一个' });
  assert.deepEqual(sent(f), [['skill', 'files', 'list', STYLE, '--with-content']]);
  assert.deepEqual(await file(UNUSED), fail('GONE'));
  f.answers['skill files list'] = [{ ...FILES[0], content: '长'.repeat(70000) }];
  const long = (await file(TOKENS)).record;
  assert.deepEqual([long.content.length, long.cut, long.hidden, long.more], [64000, true, ['content'], undefined]);
  f.took();
  for (const more of [{ sub: undefined }, { sub: 'tokens.md' }, { id: 'x' }]) assert.deepEqual(await file(TOKENS, more), fail('INVALID_PARAMS'), JSON.stringify(more));
  assert.equal(f.calls.length, 0);
  // Without the option the texts may be missing: then the file says so.
  const g = board({ 'skill files list': [{ id: TOKENS, path: 'tokens.md', size: 1200 }] }, less('skill files list', 'with-content'));
  assert.deepEqual((await g.read('skills', 'file', { id: STYLE, sub: TOKENS })).record, { id: TOKENS, path: 'tokens.md', content: '', hidden: ['content'], cut: true });
});

test('public skills are found by a word, with an address only when it is one of the web', async () => {
  const f = board({ 'skill search': [{ name: 'shots', url: 'https://skills.sh/lab/skills/shots', source: 'skills_sh', repo: 'lab/skills', install_count: 1200, github_stars: null, description: '比像素' },
    { name: 'odd', url: 'javascript:alert(1)', source: 'github', repo: null, install_count: null, github_stars: 7, description: '' }, { url: 'https://x.example.test' }] });
  assert.deepEqual((await f.read('skills', 'find', { query: ' 截图 对比 ' })).rows, [{ name: 'shots', note: '比像素', source: 'skills_sh', url: 'https://skills.sh/lab/skills/shots', count: 1200, stars: null },
    { name: 'odd', note: '', source: 'github', url: '', count: null, stars: 7 }]);
  assert.deepEqual(sent(f), [['skill', 'search', '截图 对比']]);
});

test('what the official program offers for skills, and that no local file is among it', async () => {
  const f = board(), { reads, acts, more } = await f.info('skills');
  assert.deepEqual(reads, ['list', 'open', 'file', 'find']);
  assert.deepEqual(Object.keys(acts), ['create', 'update', 'delete', 'import', 'refresh', 'fileAdd', 'fileSave', 'fileDelete', 'agentAdd', 'agentRemove']);
  assert.deepEqual([acts.agentAdd, acts.agentRemove], [{ fields: [], extra: [] }, { fields: [], extra: [] }]);
  assert.deepEqual(acts.create.fields, [{ name: 'name', kind: 'line', required: true, max: 120 }, { name: 'note', kind: 'text', clear: true, max: 4000 }, { name: 'content', kind: 'text', max: 64000 },
    { name: 'access', kind: 'choice', values: ['workspace', 'members'] }, { name: 'viewers', kind: 'people', of: ['member'], clear: true }]);
  assert.deepEqual(acts.import.fields, [{ name: 'url', kind: 'url', required: true }, { name: 'conflict', kind: 'choice', values: ['fail', 'rename', 'overwrite', 'skip'] }]);
  assert.deepEqual([acts.fileAdd, acts.fileSave].map(act => act.fields.map(x => x.name + (x.required ? '!' : ''))), [['path!', 'text!', 'revision'], ['path!', 'content!', 'revision']]);
  assert.deepEqual([acts.delete.danger, acts.fileDelete.danger, acts.refresh.danger], [true, true, undefined]);
  assert.deepEqual(Object.values(acts).flatMap(act => act.extra), [], 'neither files, folders nor settings as JSON');
  assert.deepEqual(more.map(x => [x.path, x.kind]), [['skill label list', 'read'], ['skill label add', 'change'], ['skill label remove', 'change']]);
});

test('a program with less offers less: options, commands and what is made of them', async () => {
  const offer = commands => board({}, commands).info('skills'), names = act => act.fields.map(x => x.name);
  const plain = await offer({ ...less('skill update', 'visibility', 'visible-to', 'base-revision'), ...{ 'skill get': less('skill get', 'with-content')['skill get'] } });
  assert.deepEqual([plain.reads.length, names(plain.acts.update)], [4, ['name', 'note', 'content']]);
  const few = await offer(without('skill refresh', 'skill search', 'skill files list', 'skill files upsert', 'skill files delete', 'skill label list', 'skill label add', 'skill label remove'));
  assert.deepEqual([few.reads, Object.keys(few.acts), few.more], [['list', 'open'], ['create', 'update', 'delete', 'import', 'agentAdd', 'agentRemove'], []]);
  // An older program gives a skill to an agent, but takes none away.
  assert.deepEqual(Object.keys((await offer(without('agent skills remove'))).acts).slice(-2), ['fileDelete', 'agentAdd']);
  // Without an address there is no import: what is left would read this computer.
  assert.equal((await offer(less('skill import', 'url'))).acts.import, undefined);
});

test('each change of a skill is one command, a long text goes to standard input, and the answer brings the record back', async () => {
  const f = board({ 'skill create': whole(SHOTS, { name: '截图对比' }), 'skill update': whole(STYLE, { name: '新名字', revision: 5 }), 'skill delete': said(0, '', 'Skill deleted.'), 'skill refresh': whole(STYLE, { revision: 9 }) });
  await f.read('skills', 'list');
  f.took();
  const act = async (name, p) => { const out = await f.act('skills', name, p); assert.equal(out.ok, true, name + JSON.stringify(out)); return { ...out, stdin: f.calls.find(call => call.stdin !== undefined)?.stdin, sent: sent(f) }; };
  const text = '# 约定\n颜色只用变量 $(x)\n'.repeat(1500).trimEnd();
  const made = await act('create', { values: { name: '截图对比', note: '比像素', content: text, access: 'members', viewers: [{ kind: 'member', id: OTHER }] } });
  assert.deepEqual([made.id, made.read, made.record.name, made.stdin === text, made.sent], [SHOTS, 'open', '截图对比', true,
    [['skill', 'create', '--name=截图对比', '--description=比像素', '--content-stdin', '--visibility=members', '--visible-to=' + OTHER]]]);
  const updated = await act('update', { id: STYLE, values: { name: '新名字', note: '', content: '短', revision: 4 } });
  assert.deepEqual([updated.id, updated.record.revision, updated.record.people.length, updated.stdin, updated.sent], [STYLE, 5, 2, '短',
    [['skill', 'update', STYLE, '--name=新名字', '--description=', '--content-stdin', '--base-revision=4']]]);
  assert.deepEqual((await act('update', { id: STYLE, values: { viewers: [] } })).sent, [['skill', 'update', STYLE, '--visible-to=']]);
  assert.deepEqual((await act('refresh', { id: STYLE })).sent, [['skill', 'refresh', STYLE]]);
  assert.deepEqual(await f.act('skills', 'delete', { id: STYLE }), { ok: true, id: STYLE });
  assert.deepEqual(sent(f), [['skill', 'delete', STYLE, '--yes']]);
});

test('a file is written and deleted by its own commands, and the skill is read again', async () => {
  const f = board({ 'skill files upsert': file(TOKENS, 'tokens.md', '新的'), 'skill files delete': said(0, '', 'Skill file deleted.') });
  await f.read('skills', 'list');
  f.took();
  const act = async (name, p) => { const out = await f.act('skills', name, p); assert.deepEqual([out.ok, out.id, out.read, out.record?.files.length], [true, STYLE, 'open', 2], JSON.stringify(out)); return sent(f); };
  const again = ['skill', 'get', STYLE, '--with-content'];
  assert.deepEqual(await act('fileAdd', { id: STYLE, values: { path: 'tokens.md', text: '新的' } }), [['skill', 'files', 'upsert', STYLE, '--path=tokens.md', '--content-stdin'], again]);
  assert.deepEqual(await act('fileSave', { id: STYLE, sub: TOKENS, values: { path: 'tokens.md', content: '新的', revision: 4 } }),
    [['skill', 'files', 'upsert', STYLE, '--path=tokens.md', '--content-stdin', '--base-revision=4'], again]);
  assert.deepEqual(await act('fileDelete', { id: STYLE, sub: TOKENS }), [['skill', 'files', 'delete', STYLE, TOKENS], again]);
});

test('an agent gets a skill or loses it by a command of its own, and the skill then tells who has it', async () => {
  const has = [STYLE, SHOTS], f = board({ 'agent list': () => [agent(HELPER, '小岛助手', [STYLE]), agent(KEEPER, '评审员', has)], 'agent skills add': [], 'agent skills remove': [] });
  await f.read('skills', 'open', { id: STYLE });
  f.took();
  const act = async name => { const out = await f.act('skills', name, { id: STYLE, sub: KEEPER }); return [out.ok, out.id, out.read, out.record.users, out.record.people.map(x => x.name), sent(f)]; };
  const again = [['skill', 'get', STYLE, '--with-content'], ['agent', 'list', '--include-archived']];
  has.shift();
  assert.deepEqual(await act('agentRemove'), [true, STYLE, 'open', 1, ['小岛助手'], [['agent', 'skills', 'remove', KEEPER, '--skill-ids=' + STYLE], ...again]], 'the agents are read again, though they were known');
  has.unshift(STYLE);
  assert.deepEqual(await act('agentAdd'), [true, STYLE, 'open', 2, ['小岛助手', '评审员'], [['agent', 'skills', 'add', KEEPER, '--skill-ids=' + STYLE], ...again]]);
  for (const p of [{ id: STYLE }, { sub: KEEPER }, { id: STYLE, sub: 'x' }, { id: STYLE, sub: KEEPER, values: { skills: [SHOTS] } }]) assert.deepEqual(await f.act('skills', 'agentAdd', p), fail('INVALID_PARAMS'), JSON.stringify(p));
});

test('an import takes an address of the web and tells what became of it', async () => {
  const report = (status, more) => ({ status, ...more });
  const f = board(), url = 'https://github.com/lab/skills/tree/main/shots';
  const go = async values => { const out = await f.act('skills', 'import', { values }); return { ...out, sent: sent(f) }; };
  await f.read('skills', 'list');
  f.took();
  let waits;
  f.answers['skill import'] = call => { waits = call.timeoutMs; return report('created', { skill: whole(SHOTS, { name: '截图对比' }) }); };
  const made = await go({ url, conflict: 'rename' });
  assert.ok(waits > 60_000, 'the program itself waits a minute for the other site');
  assert.deepEqual([made.id, made.read, made.record.name, made.note, made.sent], [SHOTS, 'open', '截图对比', undefined, [['skill', 'import', '--url=' + url, '--on-conflict=rename']]]);
  f.answers['skill import'] = whole(SHOTS);
  assert.deepEqual([(await go({ url })).id, sent(f)], [SHOTS, []]);
  f.answers['skill import'] = report('skipped', { reason: 'a skill with this name already exists', existing_skill: { id: STYLE, name: '前端规范' } });
  assert.deepEqual(await go({ url, conflict: 'skip' }), { ok: true, note: 'a skill with this name already exists', sent: [['skill', 'import', '--url=' + url, '--on-conflict=skip']] });
  for (const values of [{}, { url: '/Users/moss/skill.zip' }, { url: '~/skill' }, { url: 'file:///tmp/skill.zip' }, { url: 'skill.zip' }, { url: 'https://moss:key@git.example.test/x' }, { url, conflict: 'replace' }, { url, '--file': '/tmp/x.zip' }, { url, '--dir': '/tmp' }]) {
    assert.deepEqual(await go(values), { ...fail('INVALID_PARAMS'), sent: [] }, JSON.stringify(values));
  }
});

test('what wrote nothing is told apart from an end nobody knows', async () => {
  const f = board(), url = 'https://github.com/lab/skills', end = async (path, answer, act, p) => { f.answers[path] = answer; return f.act('skills', act, p); };
  const conflict = JSON.stringify({ status: 'conflict', existing_skill: { id: STYLE } }, null, 2);
  for (const stderr of ['a skill with this name already exists; use --on-conflict overwrite to replace it or --on-conflict rename to import a copy', 'Request conflict: a skill named "前端规范" already exists in this workspace']) {
    assert.deepEqual(await end('skill import', said(1, stderr, conflict), 'import', { values: { url } }), fail('TAKEN'));
  }
  for (const [code, stderr, reason] of [[1, 'only the skill creator can overwrite this skill'], [1, 'an update already exists'],
    [1, 'Skill import failed: the source is not available for now'], [5, 'Invalid request: SKILL.md not found at https://github.com/lab/skills', 'SKILL.md not found at …']]) {
    assert.deepEqual(await end('skill import', said(code, stderr, conflict), 'import', { values: { url } }), fail('REFUSED', reason || stderr));
  }
  const values = { content: '新的', revision: 3 }, path = 'tokens.md';
  const stale = said(1, 'update skill: the skill changed since revision 3, so nothing was written. Run `multica skill get --with-content` for the latest', '');
  assert.deepEqual(await end('skill update', stale, 'update', { id: STYLE, values }), fail('CHANGED'));
  assert.deepEqual(await end('skill files upsert', stale, 'fileSave', { id: STYLE, sub: TOKENS, values: { ...values, path } }), fail('CHANGED'));
  assert.deepEqual(await end('skill refresh', said(1, 'Skill refresh failed: SKILL.md is gone from the source'), 'refresh', { id: STYLE }), fail('REFUSED', 'Skill refresh failed: SKILL.md is gone from the source'));
  for (const answer of [Object.assign(new Error(), { code: 'TIMEOUT' }), said(2, 'Request timed out'), said(1, 'failed to overwrite skill'), said(1, 'The service is unavailable.')]) {
    assert.deepEqual(await end('skill import', answer, 'import', { values: { url } }), fail('EDIT_UNCERTAIN'));
    assert.deepEqual(await end('skill delete', answer, 'delete', { id: STYLE }), fail('EDIT_UNCERTAIN'));
  }
  assert.deepEqual(await end('skill delete', said(3, 'You do not have permission to access this resource.'), 'delete', { id: STYLE }), fail('NOT_ALLOWED'));
});

test('a value of another shape is refused before anything runs', async () => {
  const f = board();
  for (const [act, p] of [['create', { values: {} }], ['create', { values: { name: '' } }], ['update', { id: STYLE, values: {} }], ['update', { id: STYLE, values: { name: '' } }], ['update', { id: STYLE, values: { content: '' } }],
    ['update', { id: STYLE, values: { content: 'x'.repeat(64001) } }], ['update', { id: STYLE, values: { name: 'x', revision: 0 } }], ['update', { id: STYLE, values: { access: 'nobody' } }], ['update', { id: STYLE, values: { '--config': '{}' } }],
    ['update', { id: STYLE, values: { viewers: [{ kind: 'agent', id: HELPER }] } }], ['fileAdd', { id: STYLE, values: { path: 'a.md' } }], ['fileAdd', { id: STYLE, values: { path: 'a.md', text: '' } }], ['fileAdd', { id: STYLE, sub: TOKENS, values: { path: 'a.md', text: 'x' } }],
    ['fileSave', { id: STYLE, values: { path: 'a.md', content: 'x' } }], ['fileDelete', { id: STYLE }], ['refresh', {}], ['delete', { id: 'x' }]]) {
    assert.deepEqual(await f.act('skills', act, p), fail('INVALID_PARAMS'), act + JSON.stringify(p).slice(0, 80));
  }
  assert.equal(f.took().online.length, 0);
});
