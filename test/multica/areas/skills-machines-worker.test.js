// The pages of skills and machines on the real service and worker, from the press to the command line (fixtures/program.js).
// Every name, ID, address and text is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { said, id, ACTOR, OTHER, WORKSPACE } from '../worker/fixtures/area-cli.js';
import { MACHINES, SKILLS } from '../worker/fixtures/area-help.js';
import { onProgram } from './fixtures/program.js';
import { mount, settle, text } from './fixtures/window.js';

const [HELPER, KEEPER, STUDIO, CLAUDE, CODEX, STYLE, SHOTS, TOKENS, NEW] = [10, 11, 90, 20, 21, 40, 41, 50, 60].map(id);
// Machines stand in the order they were seen in, so all of them were at one moment.
const seen = new Date().toISOString(), at = new Date(Date.now() - 86400e3).toISOString(), day = new Date(Date.now() - 86400e3).toLocaleDateString('sv');
const agent = (n, name, more = {}) => ({ id: n, workspace_id: WORKSPACE, runtime_id: CLAUDE, runtime_ids: [CLAUDE], name, status: 'idle', owner_id: ACTOR, archived_at: null, skills: [], created_at: at, updated_at: at, ...more });
const has = (...list) => list.map((n) => ({ id: n, name: 'x', enabled: true }));
const skill = (n, name, more = {}) => ({ id: n, workspace_id: WORKSPACE, name, description: name + '的用法', config: { origin: { type: 'github', source_url: 'https://github.com/lab/skills/tree/main/frontend' } }, created_by: OTHER, created_at: at, updated_at: at, visibility: 'workspace', visible_to: [], ...more });
const file = { id: TOKENS, skill_id: STYLE, path: 'tokens.md', content: '# 颜色\n\n只用变量。', size: 21, created_at: at, updated_at: at };
const whole = (more = {}) => ({ ...skill(STYLE, '前端规范'), revision: 4, content: '---\nname: 前端规范\n---\n\n# 什么时候用\n\n改页面之前先读。', files: [file], ...more });
const runtime = (n, tool, more = {}) => ({ id: n, workspace_id: WORKSPACE, daemon_id: STUDIO, name: tool + ' (studio.local)', custom_name: '工作室 Mac', provider: tool.toLowerCase(), status: 'online', device_info: 'studio.local · 2.1.40', metadata: { version: '2.1.40', cli_version: '2.5.0' },
  owner_id: ACTOR, max_concurrent_tasks: null, last_seen_at: seen, created_at: at, updated_at: at, ...more });
const used = (more = {}) => ({ runtime_id: CLAUDE, date: day, provider: 'claude', model: 'claude-opus', input_tokens: 1200000, output_tokens: 300000, cache_read_tokens: 4000000, cache_write_tokens: 500000, cost_usd_ticks: 25_000_000_000, ...more });

const skills = (answers = {}) => {
  // Who has it is told by the agents: a change of theirs shows on the page of the skill.
  const agents = [agent(HELPER, '小岛助手', { skills: has(STYLE) }), agent(KEEPER, '评审员')];
  return onProgram({ commands: SKILLS, answers: { 'agent list': () => agents, 'skill list': [skill(STYLE, '前端规范'), skill(SHOTS, '截图对比')], 'skill get': whole(), 'skill files list': [file], 'skill files upsert': file, 'skill update': whole({ revision: 5 }),
    'agent skills add': () => { agents[1].skills = has(STYLE); return {}; }, 'agent skills remove': () => { agents[0].skills = []; return {}; }, ...answers } });
};
const machines = (answers = {}) => onProgram({ commands: MACHINES, answers: { 'agent list': [agent(HELPER, '小岛助手', { status: 'working' }), agent(KEEPER, '评审员', { runtime_id: CODEX, runtime_ids: [CODEX] })],
  'runtime list': [runtime(CLAUDE, 'Claude', { max_concurrent_tasks: 3 }), runtime(CODEX, 'Codex'), runtime(id(22), 'Claude', { daemon_id: id(91), name: 'Claude (home.local)', custom_name: null, metadata: { cli_version: '2.6.1' } })],
  'runtime usage': [used()], 'runtime activity': [{ hour: 9, count: 3 }], 'runtime rename': {}, 'runtime concurrency': {}, 'runtime update': {}, 'runtime delete': {}, ...answers } });
const only = (list, word) => list.filter((x) => x.startsWith(word));

test('a skill as the program has it: in the list by who uses it, with its text, files, agents and source', async () => {
  const board = skills(), ui = await mount({ board, page: 'skills' });
  assert.deepEqual([ui.rows(), ui.chips(), ui.text('.ar-files button')], [['在用 1', '前端规范 前端规范的用法', '没人用 1', '截图对比 截图对比的用法'], ['来自 GitHub', '1 个智能体在用'], ['SKILL.md', 'tokens.md']]);
  assert.deepEqual([ui.text('[data-at="content"] .mc-markdown'), ui.facts().给谁用, ui.facts().来源, ui.facts().谁能看], [['什么时候用 改页面之前先读。'], '小岛助手 改', 'lab/skills', '工作区所有人']);
  await ui.press('tokens.md', '.ar-files');
  assert.deepEqual([ui.text('[data-at="content"] .mc-markdown'), only(board.ran(), 'skill')], [['颜色 只用变量。'], ['skill list', `skill get ${STYLE} --with-content`, `skill files list ${STYLE} --with-content`]]);
});

test('a change of a skill is one command, made from the version that was shown', async () => {
  const board = skills(), ui = await mount({ board, page: 'skills' }), one = () => only(board.ran(), 'skill').filter((x) => !/^skill (get|list|files list)/.test(x));
  board.ran();
  await ui.press('编辑', '[data-at="note"]');
  await ui.type('ar-f-note', '约定');
  await ui.press('保存', '[data-at="note"]');
  assert.deepEqual([one(), ui.message()], [[`skill update ${STYLE} --description=约定 --base-revision=4`], '已保存。']);
  await ui.press('更多', '.ar-hl');
  await ui.pick('加一个文件');
  await ui.type('ar-f-path', 'names.md');
  await ui.type('ar-f-text', '# 命名');
  await ui.press('添加', '.mc-create');
  assert.deepEqual(one(), [`skill files upsert ${STYLE} --path=names.md --content-stdin --base-revision=5`]);
  // Somebody else was faster: nothing was written, and the text is still there.
  board.f.answers['skill update'] = said(1, 'skill update: the skill changed since revision 4, so nothing was updated');
  await ui.press('编辑', '[data-at="note"]');
  await ui.type('ar-f-note', '我的说法');
  await ui.press('保存', '[data-at="note"]');
  assert.deepEqual([ui.find('[data-field="ar-f-note"]').value, ui.all('[data-at="note"] .mc-warn').length], ['我的说法', 1]);
});

test('giving a skill to an agent and taking it away are commands of the agent, and its page and its group follow', async () => {
  const board = skills(), ui = await mount({ board, page: 'skills' }), tick = async (name) => { await ui.press('改', '[data-at="people"]'); await ui.pick(name); };
  board.ran();
  await tick('评审员');
  assert.deepEqual([only(board.ran(), 'agent skills'), ui.facts().给谁用, ui.chips()[1]], [[`agent skills add ${KEEPER} --skill-ids=${STYLE}`], '小岛助手 评审员 改', '2 个智能体在用']);
  await tick('小岛助手');
  assert.deepEqual([only(board.ran(), 'agent skills'), ui.facts().给谁用], [[`agent skills remove ${HELPER} --skill-ids=${STYLE}`], '评审员 改']);
});

test('a public skill is found, and brought in from its address; a taken name is told as one', async () => {
  const address = 'https://github.com/lab/tools/tree/main/shots', board = skills({ 'skill search': [{ name: 'shots', description: '截图', source: 'github', url: address, install_count: 12400, github_stars: 8 }],
    'skill import': said(1, 'Skill import failed: a skill named "shots" already exists; use --on-conflict rename') }), ui = await mount({ board, page: 'skills' });
  await ui.press('找新的');
  await ui.type('ar-query', '截图');
  await ui.key('Enter');
  assert.deepEqual([ui.rows(), ui.chips()], [['shots 安装量 1.2 万 · 截图'], ['来自 GitHub', '安装量 1.2 万', '★ 8']]);
  board.ran();
  await ui.press('导入', '.ar-hl');
  await ui.press('导入', '.mc-propform');
  assert.deepEqual([only(board.ran(), 'skill import'), ui.message()], [[`skill import --url=${address} --on-conflict=fail`], '操作未完成 已经有同名的，没有保存。']);
  board.f.answers['skill import'] = () => { const made = { ...whole(), id: NEW, name: 'shots 2', files: [] }; board.f.answers['skill list'].push(made); return { status: 'created', skill: made }; };
  await ui.press('另存一份', '.mc-propform');
  await ui.press('导入', '.mc-propform');
  assert.deepEqual([only(board.ran(), 'skill import'), ui.areas.key, ui.text('.ar-hl h3')], [[`skill import --url=${address} --on-conflict=rename`], 'skills', ['shots 2']]);
});

test('a machine as the program has it: its runtimes, who uses them, and the use of the one at work', async () => {
  const board = machines(), ui = await mount({ board, page: 'machines' });
  assert.deepEqual([ui.rows(), ui.chips()], [['在线 2', '工作室 Mac 2 个运行环境 · 在忙 1 · 可更新', 'home 1 个运行环境'], ['在线', 'multica 2.5.0 · 可更新']]);
  assert.deepEqual(ui.all('[data-at="runtimes"] .ar-line').map(text), ['Claude 2.1.40 在忙 1 最多 3 件 1 个智能体在用', 'Codex 2.1.40 空闲 1 个智能体在用']);
  assert.deepEqual([ui.text('.ar-use b'), ui.all('[data-at="usage"] .ar-top').length, ui.sections()[2].startsWith('几点在跑 3 次')], [['600 万', '$2.50'], 1, true]);
  assert.deepEqual(only(board.ran(), 'runtime'), ['runtime list', 'runtime list', `runtime usage ${CLAUDE} --days=6`, `runtime activity ${CLAUDE}`], 'no command gives one machine, and only one runtime is asked for its use');
  await ui.press('30 天', '[data-at="usage"]');
  assert.deepEqual(only(board.ran(), 'runtime'), [`runtime usage ${CLAUDE} --days=29`]);
});

test('a change of a machine is one command for a runtime of it', async () => {
  const board = machines(), ui = await mount({ board, page: 'machines' }), one = () => only(board.ran(), 'runtime').filter((x) => !/^runtime (list|usage|activity)/.test(x));
  const dots = async (n) => { ui.all('[data-at="runtimes"] .ar-dots')[n].click(); await settle(); };
  board.ran();
  await ui.press('改名', '.ar-hl');
  await ui.type('ar-f-name', '客厅');
  await ui.key('Enter');
  assert.deepEqual(one(), [`runtime rename ${CLAUDE} 客厅 --machine`]);
  await dots(1);
  await ui.pick('同时最多几件');
  await ui.type('ar-f-limit', '2');
  await ui.key('Enter');
  assert.deepEqual(one(), [`runtime concurrency ${CODEX} 2`]);
  await dots(0);
  await ui.pick('同时最多几件');
  await ui.type('ar-f-limit', '');
  await ui.key('Enter');
  assert.deepEqual(one(), [`runtime concurrency ${CLAUDE} none`]);
  await ui.press('更新：multica 2.5.0 · 可更新', '.mc-statebar');
  await ui.press('更新', '.mc-confirm');
  assert.deepEqual(one(), [`runtime update ${CLAUDE} --target-version=2.6.1`]);
  // One that is away can go, and its agents are freed with it.
  board.f.answers['runtime list'] = board.f.answers['runtime list'].map((r) => (r.id === CODEX ? { ...r, status: 'offline' } : r));
  await ui.tap('.mc-listfoot [data-mc="ar-refresh"]');
  await dots(1);
  await ui.pick('删除');
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual(one(), [`runtime delete ${CODEX} --cascade`]);
});
