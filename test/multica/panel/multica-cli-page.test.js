// The command page (src/multica/panel/commands.js): what an update of the CLI changed, the scanned CLI as a tree,
// search, the command line a run would use, every state of the page, a command with its form and the bar that runs it
// and asks first, the output, and escaping of whatever the CLI or the board sends. Markup is parsed with the minimal DOM
// to look at it as a page. The page at work in the panel is in multica-command-run.test.js.
import { test, beforeEach, afterEach, mock } from 'node:test';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openPage } from '../../helpers/minidom.js';
import { cliTree, cliSearch, cliCommandLine, cliRunInput, cliOptions, cliFootHtml, cliOutputHtml, cliBarHtml, cliPageHtml, cliKind } from '../../../src/multica/panel/commands.js';
import { APP_PAGE, styles } from '../../../scripts/build.mjs';

const NOW = Date.parse('2026-12-21T10:00:00Z');
const { doc } = openPage();
beforeEach(() => mock.timers.enable({ apis: ['Date'], now: NOW }));
afterEach(() => mock.timers.reset());
const dom = (html) => {
  const el = doc.createElement('div');
  el.innerHTML = html;
  return el;
};
const all = (el, sel) => el.querySelectorAll(sel);
const one = (el, sel) => el.querySelector(sel);
// Text as read: each run of text apart from the next, the way the page shows separate elements.
const text = (el) => {
  const parts = [];
  const walk = (n) => (n.childNodes ? n.childNodes.forEach(walk) : parts.push(n.data));
  walk(el);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
};
const zh = (a) => a;
const en = (a, b) => b;

// A scan as the service answers it: each group stands before its commands.
const NODES = [
  { path: 'version', summary: 'Print version information', group: 'other', leaf: true, kind: 'read' },
  { path: 'issue', summary: 'Work with issues', group: 'core', leaf: false, kind: 'blocked' },
  { path: 'issue list', summary: 'List issues in the workspace', leaf: true, kind: 'read', uses: ['mine', 'workspace'] },
  { path: 'issue get', summary: 'Get issue details', leaf: true, kind: 'read', uses: ['detail'] },
  { path: 'issue status', summary: 'Change issue status', leaf: true, kind: 'change', uses: ['status'] },
  { path: 'issue comment', summary: 'Work with issue comments', leaf: false, kind: 'blocked' },
  { path: 'issue comment list', summary: 'List comments on an issue', leaf: true, kind: 'read', uses: ['discussion'] },
  { path: 'issue comment add', summary: 'Add a comment to an issue', leaf: true, kind: 'change', uses: ['comment', 'mention', 'reply'] },
  { path: 'issue comment resolve', summary: 'Resolve a comment thread', leaf: true, kind: 'change', uses: ['resolve'] },
  { path: 'issue batch', summary: 'Work with several issues at once', leaf: false, kind: 'blocked' },
  { path: 'issue batch move', summary: 'Move issues to a project', leaf: true, kind: 'change' },
  { path: 'agent', summary: 'Work with agents', group: 'core', leaf: false, kind: 'blocked' },
  { path: 'agent list', summary: 'List agents in the workspace', leaf: true, kind: 'read', uses: ['mention'] },
  { path: 'agent create', summary: 'Create a new agent', leaf: true, kind: 'change' },
  { path: 'daemon', summary: 'Control the local agent runtime daemon', group: 'runtime', leaf: false, kind: 'blocked' },
  { path: 'daemon start', summary: 'Start the daemon process', leaf: true, kind: 'blocked' },
  { path: 'daemon status', summary: 'Show daemon status', leaf: true, kind: 'read' },
  { path: 'doctor', summary: 'Look at this computer', group: 'runtime', leaf: true, kind: 'read' },
  { path: 'login', summary: 'Authenticate and set up workspaces', group: 'other', leaf: true, kind: 'blocked' },
];
const FEATURES = [
  { key: 'mine', group: 'read', ok: true, uses: ['issue list --assignee-id'], missing: [] },
  { key: 'workspace', group: 'read', ok: true, uses: ['issue list'], missing: [] },
  { key: 'pulls', group: 'read', ok: false, uses: [], missing: ['issue pull-requests'] },
  { key: 'comment', group: 'discuss', ok: true, uses: ['issue comment add'], missing: [] },
  { key: 'mention', group: 'discuss', ok: true, uses: ['workspace member list', 'agent list', 'squad list'], missing: [] },
  { key: 'idempotency', group: 'discuss', ok: false, uses: [], missing: ['issue comment add --idempotency-key'] },
  { key: 'status', group: 'edit', ok: true, uses: ['issue status --no-start'], missing: [] },
  { key: 'listFields', group: 'agent', ok: false, uses: [], missing: ['issue list --fields'] },
];
const SCAN = { ok: true, version: '2.6.1', built: '2026-12-03T09:30:00Z', fingerprint: '3f9a12bc77de0a41', scannedAt: NOW - 5 * 60000, partial: false, nodes: NODES, features: FEATURES };
const HELP = {
  'issue list': { ok: true, path: 'issue list', summary: 'List issues in the workspace', usage: 'multica issue list [flags]', kind: 'read', args: [], flags: [
    { name: 'assignee-id', type: 'string', desc: 'Filter by assignee UUID' },
    { name: 'blocked', type: 'bool', desc: 'Only issues still waiting on unfinished blockers' },
    { name: 'limit', type: 'int', desc: 'Maximum number of issues to return in one page (default 50)' },
    { name: 'metadata', type: 'strings', desc: 'Filter by metadata key=value' },
    { name: 'output', type: 'string', desc: 'Output format: table or json (default "table")', blocked: true },
    { name: 'status', type: 'string', desc: 'Filter by status' },
  ] },
  'issue comment add': { ok: true, path: 'issue comment add', summary: 'Add a comment to an issue', usage: 'multica issue comment add <issue-id> [flags]', kind: 'change',
    args: [{ name: 'issue-id', required: true }], flags: [
      { name: 'attachment', type: 'strings', desc: 'Files to send along', blocked: true },
      { name: 'content', type: 'string', desc: 'Comment content' },
      { name: 'content-stdin', type: 'bool', desc: 'Read comment content from stdin', blocked: true },
      { name: 'output', type: 'string', desc: 'Output format: table or json (default "json")', blocked: true },
      { name: 'parent', type: 'string', desc: 'Parent comment ID to reply under' },
    ] },
  'issue status': { ok: true, path: 'issue status', summary: 'Change issue status', usage: 'multica issue status <id> <status> [flags]', kind: 'change',
    args: [{ name: 'id', required: true }, { name: 'status', required: true }], flags: [{ name: 'no-start', type: 'bool', desc: 'Change status without starting an agent run' }] },
  'issue batch move': { ok: true, path: 'issue batch move', summary: 'Move issues to a project', usage: 'multica issue batch move <project-id> <issue-id>... [flags]', kind: 'change',
    args: [{ name: 'project-id', required: true }, { name: 'issue-id', required: true, variadic: true }], flags: [] },
  'daemon start': { ok: true, path: 'daemon start', summary: 'Start the daemon process', usage: 'multica daemon start [flags]', kind: 'blocked', args: [],
    flags: [{ name: 'foreground', type: 'bool', desc: 'Run in the foreground', blocked: true }, { name: 'poll-interval', type: 'duration', desc: 'Poll interval' }] },
};
// What the panel gives to draw with: the window's two columns and the search in its bar, the connection, and the extensions.
const OPTIONS = { split: (list, record, open) => `<div class="mc-split${open ? ' mc-selected' : ''}"><div class="mc-master">${list}</div><div class="mc-detail">${record}</div></div>`,
  search: (label) => `<input data-field="cli-query" placeholder="${label}">`, connection: { profile: 'CLI 默认配置', workspace: '小岛工作室' },
  scannable: true, goes: () => false, away: false, extensions: { count: '', bar: '', body: '' } };
const VIEW = { tab: 'commands', query: '', selected: null, open: false, expanded: new Set(), help: HELP, run: null };
const EXT = ['extensions', 'false', '扩展'];
const page = (view, t = zh, scan = SCAN, more = {}) => dom(cliPageHtml(scan, { ...VIEW, ...view }, t, { ...OPTIONS, ...more }));
const bar = (view, t = zh, scan = SCAN) => dom(cliBarHtml(scan, { ...VIEW, ...view }, t, OPTIONS));
const RUN = { args: [], flags: {} };
const treeRows = (el) => all(el, '.cli-row').map((r) => one(r, '[data-mc="cli-node"]').getAttribute('data-path'));

test('the tree sorts by name, counts the commands below a group and marks what the window uses', () => {
  const tree = cliTree(NODES);
  assert.deepEqual(tree.children.map((n) => n.name), ['agent', 'daemon', 'doctor', 'issue', 'login', 'version']);
  const issue = tree.children[3], [batch, comment] = issue.children, add = comment.children[0];
  assert.deepEqual(issue.children.map((n) => n.path), ['issue batch', 'issue comment', 'issue get', 'issue list', 'issue status']);
  assert.deepEqual([add.path, add.name, add.depth, add.leaf, add.kind, add.uses], ['issue comment add', 'add', 3, true, 'change', ['comment', 'mention', 'reply']]);
  assert.deepEqual([tree.count, issue.count, comment.count, add.count], [NODES.filter((n) => n.leaf).length, 7, 3, 0]);
  assert.deepEqual([issue, comment, batch, add].map((n) => n.used), [true, true, false, true], 'a group with a used command below is marked');
  assert.deepEqual([issue.kind, tree.children[1].kind], ['', ''], 'a group has no kind');
  assert.equal(tree.index.get('issue comment add') === add, true);
  const shut = cliTree([{ path: 'checkin', summary: '', leaf: false, kind: 'blocked', why: 'run' }]).children[0];
  assert.deepEqual([shut.kind, shut.count], ['blocked', 0], 'but for one that is not offered and shows no commands');
});

test('search matches the path or summary, keeps ancestors and what is below a match, and reads a pasted command line', () => {
  const tree = cliTree(NODES);
  const paths = (q) => [...cliSearch(tree, q)].sort();
  assert.deepEqual(paths('resolve'), ['issue', 'issue comment', 'issue comment resolve']);
  assert.deepEqual(paths('THREAD'), ['issue', 'issue comment', 'issue comment resolve'], 'summary, any case');
  assert.deepEqual(paths('comment list'), ['issue', 'issue comment', 'issue comment list'], 'every word, path or summary');
  assert.deepEqual(paths('several'), ['issue', 'issue batch', 'issue batch move'], 'a matching branch brings what is below it');
  assert.deepEqual(paths('multica issue list --status todo'), ['issue', 'issue comment', 'issue comment list', 'issue list'], 'every word of the path, flags left out');
  assert.deepEqual(paths('multica issue get <id> [flags]'), ['issue', 'issue get']);
  assert.deepEqual(paths('nothing-like-this'), []);
  assert.equal(cliSearch(tree, '  ').size, NODES.length, 'a blank query shows every node');
});

test('the command line quotes for a shell and keeps positional values from reading as flags', () => {
  assert.equal(cliCommandLine('issue list', [], { status: 'todo', limit: '20', blocked: true }), 'multica issue list --status todo --limit 20 --blocked');
  assert.equal(cliCommandLine('issue comment add', ['LAB-237'], { content: "it's done; see $HOME `now`" }),
    "multica issue comment add LAB-237 --content 'it'\\''s done; see $HOME `now`'");
  assert.equal(cliCommandLine('issue comment add', ['LAB-237'], { content: '好的' }), 'multica issue comment add LAB-237 --content 好的');
  assert.equal(cliCommandLine('issue comment add', ['LAB-237'], { content: '好的，已处理' }), "multica issue comment add LAB-237 --content '好的，已处理'");
  assert.equal(cliCommandLine('issue update', ['LAB-237'], { title: '修正 详情页' }), "multica issue update LAB-237 --title '修正 详情页'");
  assert.equal(cliCommandLine('issue metadata set', ['-x', 'a b'], { json: true }), "multica issue metadata set --json -- -x 'a b'");
});

test('run input: required arguments, hidden flags, lists, numbers and switches become the cliRun request and its line', () => {
  const add = NODES.find((n) => n.path === 'issue comment add'), list = NODES.find((n) => n.path === 'issue list');
  const empty = cliRunInput(add, HELP['issue comment add'], RUN);
  assert.equal(empty.ready, false);
  assert.deepEqual([empty.missing, empty.at], [['<issue-id>'], '[data-field="cli-arg"][data-i="0"]'], 'with the field to go to');
  assert.equal(empty.line, 'multica issue comment add');
  const filled = cliRunInput(add, HELP['issue comment add'], {
    args: [' LAB-237 '], flags: { content: ' 好的 ', attachment: 'a.png', output: 'table', 'content-stdin': true, parent: '' },
  });
  assert.equal(filled.ready, true);
  assert.deepEqual(filled.args, ['LAB-237']);
  assert.deepEqual(filled.flags, { content: '好的' }, 'what a run from here is refused is left out');
  assert.equal(filled.line, 'multica issue comment add LAB-237 --content 好的');

  const bad = cliRunInput(list, HELP['issue list'], { args: [], flags: { status: 'todo', limit: '2x' } });
  assert.equal(bad.ready, false);
  assert.deepEqual([bad.invalid, bad.at], [['--limit'], '[data-flag="limit"]']);
  const good = cliRunInput(list, HELP['issue list'], { args: [], flags: { status: 'todo', limit: '20', metadata: 'a=1, , b=2 ', blocked: true, 'assignee-id': 'u-1' } });
  assert.deepEqual(Object.keys(good.flags), ['assignee-id', 'blocked', 'limit', 'metadata', 'status'], 'in the order of the help');
  assert.equal(good.line, 'multica issue list --assignee-id u-1 --blocked --limit 20 --metadata a=1,b=2 --status todo');
  assert.equal(cliRunInput(list, HELP['issue list'], { args: [], flags: { status: 'to\ndo' } }).ready, false, 'no control characters');
  assert.equal(cliRunInput(list, null, RUN).ready, false, 'nothing runs before the help is read');
});

test('run input: several values of one argument, and optional ones', () => {
  const move = NODES.find((n) => n.path === 'issue batch move');
  const several = cliRunInput(move, HELP['issue batch move'], { args: ['app', 'LAB-230  LAB-231'], flags: {} });
  assert.deepEqual(several.args, ['app', 'LAB-230', 'LAB-231']);
  assert.equal(several.ready, true);
  const node = { path: 'workspace switch', leaf: true, kind: 'change' }, arg = (name, required = false) => ({ name, required });
  const last = cliRunInput(node, { args: [arg('server-id', true), arg('workspace')], flags: [], kind: 'change' }, { args: ['s1', ''], flags: {} });
  assert.deepEqual([last.ready, last.line], [true, 'multica workspace switch s1'], 'an empty optional one at the end is left out');
  const gap = cliRunInput(node, { args: [arg('first'), arg('second')], flags: [], kind: 'change' }, { args: ['', 'b'], flags: {} });
  assert.deepEqual([gap.ready, gap.missing], [false, ['<first>']], 'a later argument cannot skip an earlier one');
});

test('before the first scan: the header shows the connection and one button starts the scan', () => {
  const el = page({}, zh, null);
  assert.equal(text(one(el, '.cli-name')), 'multica');
  assert.equal(text(one(el, '.cli-facts')), '配置 CLI 默认配置 工作区 小岛工作室');
  assert.match(text(one(el, '.cli-empty')), /还没扫描这台电脑的 CLI.*只读取帮助/);
  assert.equal(all(el, '[data-mc="cli-rescan"]').length, 1);
  assert.deepEqual(all(bar({}, zh, null), '[data-mc="cli-tab"]').map(text), ['功能', '命令', '扩展'], 'without numbers yet');
  assert.match(text(page({}, en, null)), /Not scanned yet.*Reads its help only/);
  const withPath = page({}, zh, SCAN, { connection: { profile: 'desktop', workspace: '体验小队', path: '~/.multica/bin/multica' } });
  assert.match(text(one(withPath, '.cli-facts')), /位置 ~\/\.multica\/bin\/multica 配置 desktop 工作区 体验小队/);
  assert.equal(one(withPath, '.cli-facts [data-mc="cli-copy"]').getAttribute('data-copy'), '~/.multica/bin/multica');
});

test('the header card: version, build day, count, scan time, rescan, fingerprint; a partial scan is noted', () => {
  const el = page({ tab: 'features' });
  assert.equal(text(one(el, '.cli-name')), 'multica 2.6.1 2026-12-03 构建');
  assert.equal(text(one(el, '.cli-act')), `${SCAN.nodes.filter((n) => n.leaf).length} 个命令 5 分钟前扫描 重新扫描`);
  assert.equal(one(el, '.cli-facts code[title]').getAttribute('title'), '3f9a12bc77de0a41');
  assert.equal(text(one(el, '.cli-facts code[title]')), '3f9a12bc77de');
  const { built, ...undated } = SCAN, english = page({ tab: 'features' }, en, { ...undated, version: '' });
  assert.equal(text(one(english, '.cli-name')), 'multica', 'a program need not tell its version');
  assert.match(text(one(english, '.cli-act')), /14 commands Scanned 5 min ago Rescan/);
  const partial = page({}, zh, { ...SCAN, partial: true });
  assert.match(text(partial), /只读到部分命令/);
  assert.ok(one(partial, '.cli-tree'));
  // Beside the commands the foot of the list says when they were read, and of which program.
  const foot = one(page({ tab: 'commands' }), '.mc-listfoot');
  assert.equal(text(foot), '5 分钟前扫描 multica 2.6.1');
  assert.equal(one(foot, '[data-mc="cli-rescan"]').getAttribute('aria-label'), '重新扫描');
});

test('the command tab: groups, collapsed branches, counts, marks of what the window uses, kinds and the selected row', () => {
  const el = page({ tab: 'commands' });
  assert.deepEqual(all(el, '.cli-tg').map(text), ['核心', '运行时', '其他']);
  assert.deepEqual(treeRows(el), ['agent', 'issue', 'daemon', 'doctor', 'login', 'version']);
  const issue = all(el, '.cli-row')[1];
  const toggle = one(issue, '[data-mc="cli-toggle"]');
  assert.deepEqual([toggle.getAttribute('data-path'), toggle.getAttribute('aria-expanded'), toggle.getAttribute('aria-label')], ['issue', 'false', '展开 issue']);
  assert.equal(text(one(issue, '.cli-cnt')), '7');
  assert.ok(one(issue, '.cli-dot'), 'issue has commands the window uses');
  assert.equal(one(all(el, '.cli-row')[2], '.cli-dot'), null);
  assert.equal(one(all(el, '.cli-row')[3], '[data-mc="cli-toggle"]'), null, 'a leaf has nothing to toggle');
  assert.equal(one(all(el, '.cli-row')[4], '.cli-sym').getAttribute('aria-label'), '不能在这里运行');
  for (const tabs of [bar({ tab: 'commands' }), one(el, '.mc-list-head .cli-bar')]) {
    assert.deepEqual(all(tabs, '[data-mc="cli-tab"]').map((b) => [b.getAttribute('data-tab'), b.getAttribute('aria-pressed'), text(b)]),
      [['features', 'false', '功能 5/8'], ['commands', 'true', '命令 14'], EXT], 'in the bar of the window, and over the list for one without room');
  }
  assert.match(text(one(el, '.cli-legend')), /这里在用 会修改 不可运行/);
  assert.equal(text(one(el, '.cli-hint')), '选一个命令，填好它要的内容，在这里就能运行。');

  const open = page({ tab: 'commands', expanded: new Set(['issue', 'issue comment']), selected: 'issue comment add' });
  assert.deepEqual(treeRows(open).slice(1, 11), ['issue', 'issue batch', 'issue comment', 'issue comment add', 'issue comment list',
    'issue comment resolve', 'issue get', 'issue list', 'issue status', 'daemon']);
  const add = all(open, '.cli-row')[4];
  assert.equal(add.getAttribute('data-depth'), '2');
  assert.ok(add.classList.contains('cli-sel'));
  assert.equal(one(add, '[data-mc="cli-node"]').getAttribute('aria-pressed'), 'true');
  assert.equal(one(add, '.cli-sym').getAttribute('aria-label'), '会修改数据');
  assert.equal(one(all(open, '.cli-row')[5], '.cli-sym'), null, 'read-only commands carry no mark');
  assert.equal(one(open, '.mc-split.mc-selected'), null, 'a narrow window shows the list');
  assert.ok(one(page({ selected: 'issue get', open: true }), '.mc-split.mc-selected'), 'until a command is opened, which covers it');
  assert.equal(one(page({ open: true }), '.mc-split.mc-selected'), null, 'with none there is nothing to show instead');
});

test('searching filters the tree, opens the way to every match and says when nothing matches', () => {
  const el = page({ query: 'resolve' });
  assert.deepEqual(treeRows(el), ['issue', 'issue comment', 'issue comment resolve']);
  assert.deepEqual(all(el, '.cli-tg').map(text), ['核心']);
  assert.equal(one(el, '[data-mc="cli-toggle"]'), null, 'while searching everything on the way is open');
  const none = page({ query: '"><b>x' });
  assert.equal(text(one(none, '.cli-none')), '没有匹配的命令');
  assert.equal(text(one(page({}, en, { ...SCAN, nodes: [] }), '.cli-none')), 'No commands found');
});

test('the selected command: its name with what it does, its help folded at the end, and the help still loading or failed', () => {
  const blank = page({ selected: null });
  assert.equal(text(one(blank, '.cli-blank')), '选一个命令，填好它要的内容，在这里就能运行。', 'what to do here');
  assert.match(text(one(blank, '.mc-detail .cli-head')), /^multica 2\.6\.1 2026-12-03 构建 配置 CLI 默认配置 工作区 小岛工作室 指纹 3f9a12bc77de$/, 'and which program it is');
  const loading = page({ selected: 'issue get', help: {} });
  assert.equal(text(one(loading, '.cli-dh')), 'issue get 只读 Get issue details');
  assert.equal(text(one(loading, '.cli-detail')), '正在读取用法…');
  assert.deepEqual([text(one(loading, '[data-cli-line]')), one(loading, '[data-mc="cli-run"]').hasAttribute('disabled'), one(loading, '.cli-need')], ['multica issue get', true, null], 'the bar is there already');
  const failed = page({ selected: 'issue get', help: { 'issue get': { ok: false, error: 'TIMEOUT' } } });
  assert.match(text(one(failed, '.cli-alert')), /读取用法失败：等待超时，请重试。 重试/);
  assert.equal(one(failed, '[data-mc="cli-help-retry"]').getAttribute('data-path'), 'issue get');
  assert.deepEqual([one(failed, '.cli-form'), one(failed, '[data-mc="cli-run"]').hasAttribute('disabled')], [null, true]);
  const little = page({ selected: 'issue get', about: true, help: { 'issue get': { ok: true, usage: '', summary: '', flags: [], args: [], kind: 'read' } } });
  assert.deepEqual([text(one(little, '.cli-desc')), one(little, '.cli-usage'), one(little, '.cli-flags')], ['Get issue details', null, null], 'help that says little');

  const view = { selected: 'issue comment add', expanded: new Set(['issue', 'issue comment']) };
  const shut = one(one(page(view), '.mc-detail'), '[data-mc="cli-about"]');
  assert.deepEqual([text(shut), shut.getAttribute('aria-expanded'), one(page(view), '.cli-about')], ['用法和说明', 'false', null]);
  const long = 'Add a comment to an issue\n\nExamples:\nmultica issue comment add LAB-1 --content Hello';
  const detail = one(page({ ...view, about: true, help: { 'issue comment add': { ...HELP['issue comment add'], description: long } } }), '.mc-detail');
  assert.equal(one(detail, '[data-mc="cli-about"]').getAttribute('aria-expanded'), 'true');
  assert.equal(text(one(detail, 'h2')), 'issue comment add');
  assert.equal(text(one(detail, '.cli-usage code')), 'multica issue comment add <issue-id> [flags]');
  assert.deepEqual(all(detail, '.cli-usage .cli-arg').map(text), ['<issue-id>'], 'placeholders stand out');
  assert.equal(one(detail, '.cli-usage [data-mc="cli-copy"]').getAttribute('data-copy'), 'multica issue comment add <issue-id> [flags]');
  assert.equal(one(detail, '.cli-long').textContent, long, 'the long text with its examples, line by line');
  assert.deepEqual(all(detail, '.cli-tag').map(text), ['发评论', '@ 提及', '回复']);
  assert.deepEqual(all(detail, '.cli-flags tbody tr').map((r) => text(r.querySelector('td'))),
    ['--attachment', '--content', '--content-stdin', '--output', '--parent']);
  assert.deepEqual(all(page({ selected: 'issue comment add', about: true }, en), '.cli-tag').map(text), ['Post comment', '@ mentions', 'Reply']);
  assert.equal(one(page({ selected: 'issue list', about: true, help: { 'issue list': { ...HELP['issue list'], description: 'List issues in the workspace' } } }), '.cli-long'), null, 'no text that says the same');

  const branch = page({ selected: 'issue comment' });
  assert.equal(text(one(branch, '.cli-subs h3')), '3 个子命令');
  assert.deepEqual(all(branch, '.cli-subs [data-mc="cli-node"]').map((b) => b.getAttribute('data-path')),
    ['issue comment add', 'issue comment list', 'issue comment resolve']);
  assert.deepEqual([one(branch, '.cli-form'), one(branch, '.cli-foot'), one(branch, '.cli-kind')], [null, null, null], 'only commands without subcommands run');
});

test('the way back from a command: to the list in a narrow window, and to the page it was opened from in every one', () => {
  const back = (more) => {
    const button = one(page({ selected: 'issue get', open: true }, zh, SCAN, more), '.cli-dh [data-mc="cli-back"]');
    return [button.getAttribute('aria-label'), button.classList.contains('mc-back-on')];
  };
  assert.deepEqual(back({}), ['返回列表', false]);
  assert.deepEqual(back({ away: true }), ['返回', true]);
});

// A command with as many options as the board's own list has.
const option = (name, type = 'string', more = {}) => ({ name, type, desc: 'About ' + name, ...more });
const MANY = { ok: true, path: 'issue list', summary: 'List issues', usage: 'multica issue list <view> [flags]', kind: 'read', args: [{ name: 'view', required: true }], flags: [
  option('assignee'), option('blocked', 'bool'), option('direction'), option('file', 'string', { blocked: true }), option('full-id', 'bool'), option('limit', 'int'), option('metadata', 'strings'),
  option('offset', 'int'), option('output', 'string', { blocked: true }), option('status'), option('team', 'string', { required: true }), option('title')] };
const names = (list) => list.map((f) => f.name);

test('what a command needs comes first, then the options people use; the others are folded, and few never are', () => {
  const list = NODES.find((n) => n.path === 'issue list');
  const { first, rest } = cliOptions(list, MANY);
  assert.deepEqual([names(first), names(rest)], [['team', 'title', 'status', 'assignee', 'limit'], ['blocked', 'direction', 'full-id', 'metadata', 'offset']]);
  assert.ok(!names([...first, ...rest]).some((n) => ['file', 'output'].includes(n)), 'what a run from here is refused has no field');
  assert.deepEqual(names(cliOptions({ ...list, kind: 'blocked' }, MANY).rest), ['blocked', 'direction', 'file', 'full-id', 'metadata', 'offset'], 'but for a line that is only copied');
  const few = cliOptions(list, { ...MANY, flags: MANY.flags.slice(1, 5) });
  assert.deepEqual([names(few.first), few.rest], [['blocked', 'direction', 'full-id'], []], 'three options stand there whatever they are');
  const nearly = cliOptions(list, { ...MANY, flags: MANY.flags.filter((f) => !['blocked', 'direction', 'metadata'].includes(f.name)) });
  assert.deepEqual([names(nearly.first), nearly.rest], [['team', 'title', 'status', 'assignee', 'limit', 'full-id', 'offset'], []], 'nothing is folded for two');
});

test('the form: fields by type with what the help says of each, required ones marked, and the fold with its number', () => {
  const values = { args: ['mine'], flags: { status: 'todo', limit: '20', blocked: true, metadata: 'a=1' } };
  const form = (more, t = zh) => one(page({ selected: 'issue list', more, help: { 'issue list': MANY }, run: { path: 'issue list', values } }, t), '.cli-form');
  const shut = form(false);
  assert.deepEqual(all(shut, '.cli-field').map(text), ['<view> *', '--team * About team', '--title About title', '--status About status', '--assignee About assignee', '--limit About limit']);
  assert.deepEqual(all(shut, 'input').map((i) => [i.getAttribute('data-field'), i.getAttribute('data-flag') || i.getAttribute('data-i'), i.getAttribute('type'), i.getAttribute('value'), i.getAttribute('aria-required')]), [
    ['cli-arg', '0', 'text', 'mine', 'true'], ['cli-flag', 'team', 'text', '', 'true'], ['cli-flag', 'title', 'text', '', null],
    ['cli-flag', 'status', 'text', 'todo', null], ['cli-flag', 'assignee', 'text', '', null], ['cli-flag', 'limit', 'number', '20', null]]);
  assert.equal(one(shut, '[data-flag="limit"]').getAttribute('step'), '1');
  const several = one(page({ selected: 'issue batch move' }), '.cli-form');
  assert.deepEqual(all(several, '.cli-field').map(text), ['<project-id> *', '<issue-id>… *']);
  assert.deepEqual(all(several, 'input').map((i) => i.getAttribute('placeholder')), [null, '多个用空格分开'], 'what stands in an empty field does not repeat its name');
  const more = one(shut, '[data-mc="cli-more"]');
  assert.deepEqual([text(more), more.getAttribute('aria-expanded')], ['其他参数 5 填了 2 个', 'false'], 'what is filled in inside is not forgotten');
  const open = form(true);
  assert.deepEqual([text(one(open, '[data-mc="cli-more"]')), one(open, '[data-mc="cli-more"]').getAttribute('aria-expanded')], ['其他参数 5', 'true']);
  assert.deepEqual(all(open, '.cli-rest .cli-field input').map((i) => [i.getAttribute('data-flag'), i.getAttribute('value'), i.getAttribute('placeholder')]), [['direction', '', null], ['metadata', 'a=1', 'a,b'], ['offset', '', null]]);
  assert.deepEqual(all(open, '.cli-rest .cli-check input').map((i) => [i.getAttribute('data-flag'), i.getAttribute('type'), i.hasAttribute('checked')]), [['blocked', 'checkbox', true], ['full-id', 'checkbox', false]]);
  assert.equal(text(one(form(false, en), '[data-mc="cli-more"]')), 'Other options 5 2 set');
  // Of nothing but options nobody uses much there is only the fold, and nothing at all is said.
  const rare = { ...MANY, args: [], flags: ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => option(n)) };
  assert.equal(text(one(page({ selected: 'issue list', help: { 'issue list': rare } }), '.cli-form')), '参数 6');
  const none = { ...MANY, args: [], flags: [option('output', 'string', { blocked: true })] };
  assert.equal(text(one(page({ selected: 'issue list', help: { 'issue list': none } }), '.cli-form')), '不用填什么，直接运行就行。');
  assert.match(text(one(page({ selected: 'issue list', about: true, help: { 'issue list': MANY } }), '.cli-flags')), /--file string About file 不能在这里填/, 'it is in the list of all of them');
});

test('the bar of a command that only reads: the exact line with copy, and 运行 once it is complete', () => {
  const view = (values) => ({ selected: 'issue list', run: { path: 'issue list', values: { ...RUN, ...values } } });
  const el = page(view({ flags: { status: 'todo', limit: '20', blocked: true } }));
  assert.equal(text(one(el, '.cli-dh .cli-kind')), '只读');
  assert.equal(one(el, '[data-flag="output"]'), null, 'the window sets the output format itself');
  const foot = one(el, '.cli-foot'), line = one(foot, '[data-cli-line]');
  assert.equal(line.textContent, 'multica issue list --blocked --limit 20 --status todo');
  assert.deepEqual([line.getAttribute('tabindex'), line.getAttribute('role'), line.getAttribute('aria-readonly'), line.getAttribute('aria-label')], ['0', 'textbox', 'true', '要运行的命令'], 'read whole with the focus on it');
  assert.equal(one(foot, '[data-mc="cli-copy"]').getAttribute('data-copy'), 'multica issue list --blocked --limit 20 --status todo');
  const run = one(foot, '[data-mc="cli-run"]');
  assert.deepEqual([run.getAttribute('aria-label'), run.getAttribute('data-kind'), run.getAttribute('data-path'), run.hasAttribute('disabled')], ['运行', 'read', 'issue list', false]);
  assert.equal(all(foot, 'button').length, 2, 'nothing else');
  assert.equal(all(el, '[data-mc="cli-run"]').length, 1, 'one button that runs');
  const wrong = one(page(view({ flags: { limit: 'many' } })), '.cli-foot');
  assert.ok(one(wrong, '[data-mc="cli-run"]').hasAttribute('disabled'));
  assert.equal(text(one(wrong, 'button[data-mc="cli-need"]')), '请检查 --limit');
  const fresh = one(page({ selected: 'issue list', run: { path: 'issue get', values: { args: [], flags: { status: 'done' } } } }), '.cli-foot');
  assert.equal(text(one(fresh, '[data-cli-line]')), 'multica issue list', 'values of another command are not carried over');
  // Words with a dash in them stay in one piece when the line has to break.
  assert.deepEqual(all(one(page(view({ flags: { status: 'in-review' } })), '.cli-foot'), '.cli-w').map(text), ['--status', 'in-review']);
});

test('a command that changes data asks first: 确认后运行… then the question with the whole line, in the same bar', () => {
  const values = { args: ['LAB-237', 'done'], flags: {} };
  const el = page({ selected: 'issue status', run: { path: 'issue status', values } });
  const ask = one(el, '.cli-foot [data-mc="cli-run"]');
  assert.deepEqual([ask.getAttribute('aria-label'), ask.getAttribute('data-kind')], ['确认后运行…', 'change']);
  assert.equal(text(one(el, '.cli-kind')), '会修改数据');
  assert.equal(one(el, '.cli-confirm'), null);
  const missing = page({ selected: 'issue status', run: { path: 'issue status', values: RUN } });
  assert.equal(text(one(missing, 'button[data-mc="cli-need"]')), '还需填写 <id>、<status>');
  assert.ok(one(missing, '[data-mc="cli-run"]').hasAttribute('disabled'));

  const confirm = page({ selected: 'issue status', run: { path: 'issue status', values, confirm: true } });
  const row = one(confirm, '.cli-foot .cli-confirm');
  assert.match(text(row), /^可能修改「小岛工作室」的数据，确认运行？ multica issue status LAB-237 done 取消 运行/);
  assert.equal(one(row, '[data-mc="cli-run-confirm"]').getAttribute('data-path'), 'issue status');
  assert.ok(one(row, '[data-mc="cli-run-cancel"]'));
  assert.deepEqual([one(confirm, '[data-mc="cli-run"]'), one(confirm, '[data-mc="cli-need"]')], [null, null]);
  assert.ok(all(confirm, '.cli-form input').length === 3 && all(confirm, '.cli-form input').every((i) => i.hasAttribute('disabled')), 'what is confirmed is what runs');
  const english = dom(cliFootHtml({ path: 'issue status', kind: 'change' }, HELP['issue status'], { path: 'issue status', values, confirm: true }, en, OPTIONS));
  assert.equal(text(one(english, '.cli-confirm p')), 'May change data in 小岛工作室. Run it?');
  assert.equal(one(english, '[data-mc="cli-run-confirm"]').getAttribute('aria-label'), 'Run');
});

test('a blocked command cannot run here: the bar says why in the place of the button, and the line can still be copied', () => {
  const el = page({ selected: 'daemon start', run: { path: 'daemon start', values: { args: [], flags: { foreground: true, 'poll-interval': '30s' } } } });
  const foot = one(el, '.cli-foot');
  assert.deepEqual([one(el, '[data-mc="cli-run"]'), one(el, '[data-mc="cli-run-confirm"]')], [null, null]);
  assert.equal(text(one(el, '.cli-kind')), '不能在这里运行');
  assert.equal(text(one(foot, '.cli-why')), '请在终端里运行。', 'without a reason in the scan');
  assert.equal(all(el, '.cli-why').length, 1, 'said once');
  assert.equal(one(el, '[data-flag="poll-interval"]').getAttribute('placeholder'), '30s');
  assert.equal(one(foot, '[data-mc="cli-copy"]').getAttribute('data-copy'), 'multica daemon start --foreground --poll-interval 30s');
  // Nothing to fill in, and nothing to run either.
  assert.equal(text(one(page({ selected: 'daemon start', help: { 'daemon start': { ...HELP['daemon start'], flags: [] } } }), '.cli-form')), '');
});

test('a command that only reads and needs nothing runs from its row', () => {
  const scan = { ...SCAN, nodes: NODES.map((n) => ({ ...n, ...(['agent list', 'issue list', 'version', 'issue status', 'issue'].includes(n.path) && { bare: true }) })) };
  const el = page({ expanded: new Set(['issue', 'agent']) }, zh, scan);
  assert.deepEqual(all(el, '[data-mc="cli-now"]').map((b) => [b.getAttribute('data-path'), b.getAttribute('aria-label')]), [['agent list', '运行 agent list'], ['issue list', '运行 issue list'], ['version', '运行 version']], 'never a group, nor one that changes something');
  for (const button of all(el, '[data-mc="cli-now"]')) assert.ok(button.parentNode.classList.contains('cli-row') && button.closest('[data-mc="cli-node"]') === null, 'a button of its own on the row');
  assert.deepEqual(all(page({ expanded: new Set(['issue']) }), '[data-mc="cli-now"]'), [], 'a scan that does not say it offers none');
});

test('a command that is not offered says why in words, also as a group and without a help page', () => {
  const away = (path, why, leaf = true) => ({ path, summary: 'Work with ' + path, leaf, kind: 'blocked', place: 'none', why });
  const scan = { ...SCAN, nodes: [...NODES.filter((n) => !/^(daemon|login)/.test(n.path)), away('daemon', 'processes', false), away('daemon start', 'processes'), away('login', 'signIn'),
    away('serve', 'terminal'), away('config', 'files'), away('checkin', 'run', false)] };
  const why = (selected, t = zh, help = HELP) => all(page({ selected, help }, t, scan), '.cli-why').map(text);
  assert.deepEqual(['daemon', 'login', 'serve', 'config', 'checkin'].map((p) => why(p, zh, {})), [['它管理这台电脑上的后台程序，请在终端里运行。'], ['登录和退出要在终端里完成。'],
    ['它要一直在终端里运行。'], ['它要读写本机文件，请在终端里运行。'], ['它只在智能体运行时有效。']], 'at once, while the help is still read');
  assert.deepEqual(why('daemon start'), ['它管理这台电脑上的后台程序，请在终端里运行。'], 'once, beside the line to copy');
  assert.deepEqual(why('daemon', en), ['It manages background processes on this computer. Run it in a terminal.']);
  // The list marks it like any command that does not run here. The group is no command, and lists its own as ever.
  const mark = (path) => one(all(page({ tab: 'commands' }, zh, scan), '.cli-row').find((r) => one(r, `[data-path="${path}"]`)), '.cli-sym')?.getAttribute('aria-label');
  assert.deepEqual([mark('checkin'), mark('login'), mark('daemon')], ['不能在这里运行', '不能在这里运行', undefined]);
  assert.equal(text(one(page({ selected: 'daemon' }, zh, scan), '.cli-subs h3')), '1 个子命令');
  // Its help cannot be read: the reason and the line take the place of an error nobody can do anything about.
  const bare = one(page({ selected: 'checkin', help: { checkin: { ok: false, error: 'CLI_ERROR' } } }, zh, scan), '.mc-detail');
  assert.equal(text(bare), 'checkin 不能在这里运行 Work with checkin 它只在智能体运行时有效。 multica checkin 复制');
  assert.equal(one(bare, '[data-mc="cli-copy"]').getAttribute('data-copy'), 'multica checkin');
  assert.deepEqual([one(bare, '.cli-alert'), one(bare, '.cli-subs')], [null, null]);
  assert.match(text(one(page({ selected: 'checkin', help: {} }, zh, scan), '.cli-detail')), /正在读取用法…/);
  const group = page({ selected: 'daemon', help: { daemon: { ok: false, error: 'TIMEOUT' } } }, zh, scan);
  assert.ok(one(group, '.cli-subs') && one(group, '[data-mc="cli-help-retry"]'), 'a group can be read again');
  const failed = page({ selected: 'login', help: { login: { ok: false, error: 'TIMEOUT' } } }, zh, scan);
  assert.deepEqual([text(one(failed, '.cli-why')), one(failed, '[data-mc="cli-help-retry"]')], ['登录和退出要在终端里完成。', null]);
});

test('a command names the page it lives on, as a link once the window has that page', () => {
  const place = { 'issue comment add': 'issues', 'issue get': 'issues', 'agent list': 'agents', version: 'commands', doctor: 'none', 'issue status': 'squads' };
  const scan = { ...SCAN, nodes: NODES.map((n) => ({ ...n, ...(place[n.path] && { place: place[n.path] }) })) };
  const link = (selected, goes, t = zh) => {
    const el = one(page({ selected }, t, scan, { goes }), '.cli-dh [data-mc="cli-go"]');
    return el && [el.getAttribute('data-place'), text(el)];
  };
  const some = (key) => key !== 'agents';
  assert.deepEqual(link('issue get', some), ['issues', '任务 › 详情'], 'with the feature when just one runs it');
  assert.deepEqual(link('issue comment add', some), ['issues', '任务']);
  assert.deepEqual(link('issue status', some, en), ['squads', 'Agents › Squads › Status']);
  assert.equal(link('agent list', some), null, 'no such page yet');
  assert.deepEqual(link('agent list', () => true), ['agents', '智能体 › @ 提及']);
  assert.deepEqual([link('version', () => true), link('doctor', () => true), link('issue list', () => true)], [null, null, null], 'here already, nowhere, and unknown');
});

test('a result stands under the name of its own command, before the form', () => {
  const run = { path: 'issue list', values: RUN, result: { code: 0, ms: 12, stdout: 'done', stderr: '' } };
  const done = page({ selected: 'issue list', run });
  assert.equal(text(one(done, '.cli-out .cli-pre')), 'done');
  assert.deepEqual(one(done, '.cli-detail').children.map((n) => n.className), ['cli-out', 'cli-form', 'mc-group-h']);
  assert.equal(one(page({ selected: 'issue get', help: { 'issue get': HELP['issue status'] }, run }), '.cli-out'), null);
});

test('every feature of the program and its groups have a name', () => {
  const { rows } = createRequire(import.meta.url)('../../../plugin/node/multica/features/index.cjs').evaluate(new Map());
  const el = page({ tab: 'features' }, zh, { ...SCAN, features: rows });
  assert.equal(all(el, '.cli-frow').length, rows.length);
  assert.deepEqual(all(el, '.cli-frow, .cli-fg h3').map((x) => text(x).split(' 缺少')[0]).filter((name) => !/[\u4e00-\u9fff]/.test(name)), []);
});

test('the feature tab: groups, available and missing commands, links into the tree, and search', () => {
  const el = page({ tab: 'features' });
  assert.deepEqual(all(el, '.cli-fg h3').map(text), ['查看', '讨论', '修改', '智能体与新建']);
  const rows = all(el, '.cli-frow');
  assert.deepEqual(rows.map((r) => [one(r, 'span[role="img"]').getAttribute('aria-label'), text(r)]), [
    ['可用', '我的任务 issue list --assignee-id'], ['可用', '全部任务 issue list'], ['不可用', '关联 PR 缺少 issue pull-requests'],
    ['可用', '发评论 issue comment add'], ['可用', '@ 提及 workspace member list · agent list · squad list'],
    ['不可用', '防重复提交 缺少 issue comment add --idempotency-key'], ['可用', '状态 issue status --no-start'], ['不可用', '按字段拉列表 缺少 issue list --fields'],
  ]);
  assert.ok(rows[2].classList.contains('cli-off'));
  assert.ok(one(rows[2], '.cli-miss'));
  assert.deepEqual(all(rows[0], '[data-mc="cli-node"]').map((b) => b.getAttribute('data-path')), ['issue list'], 'flags are not part of the path');
  assert.deepEqual(all(rows[4], '[data-mc="cli-node"]').map((b) => b.getAttribute('data-path')), ['agent list'], 'only scanned commands link');
  assert.equal(one(el, '.cli-legend'), null);
  assert.equal(one(bar({ tab: 'features' }), '[data-field="cli-query"]').getAttribute('placeholder'), '搜索功能');
  assert.deepEqual(all(page({ tab: 'features', query: 'idempotency' }), '.cli-frow').map((r) => text(r).split(' ')[0]), ['防重复提交']);
  assert.deepEqual(all(page({ tab: 'features', query: '提及' }), '.cli-frow').length, 1);
  assert.equal(text(one(page({ tab: 'features', query: 'zzz' }), '.cli-none')), '没有匹配的功能');
  assert.deepEqual(all(page({ tab: 'features' }, en), '.cli-fg h3').map(text), ['Read', 'Discuss', 'Edit', 'Agents & new']);
});

const CHANGES = {
  from: '2.5.0', to: '2.6.1',
  added: [{ path: 'issue comment resolve', kind: 'change', place: 'issues' }, { path: 'agent create', kind: 'change', place: 'agents' }, { path: 'version', kind: 'read', place: 'commands' },
    { path: 'daemon start', kind: 'blocked', place: 'none' }],
  changed: [{ path: 'issue list', place: 'issues', added: ['blocked'], removed: ['fields'] }, { path: 'issue get', place: 'issues', added: ['with-runs', 'full'], removed: [] }],
  removed: ['issue pull-requests'],
};
const NEWS = { ...SCAN, changes: CHANGES, nodes: NODES.map((n) => ({ ...n, place: { issue: 'issues', agent: 'agents', version: 'commands' }[n.path.split(' ')[0]] || 'none' })) };
const newsPage = (changes, t = zh, more = {}, goes = (place) => place === 'issues') => page({ tab: '' }, t, { ...NEWS, changes, ...more }, { goes });

test('what an update changed is the first tab, and the one on show until another is chosen or the owner has seen it', () => {
  const tabs = (el) => all(el, '[data-mc="cli-tab"]').map((b) => [b.getAttribute('data-tab'), b.getAttribute('aria-pressed'), text(b)]);
  const el = newsPage(CHANGES);
  assert.deepEqual(tabs(el), [['news', 'true', '新变化 6'], ['features', 'false', '功能 5/8'], ['commands', 'false', '命令 14'], EXT]);
  assert.deepEqual(tabs(bar({ tab: '' }, zh, NEWS)), tabs(el), 'the same in the bar of the window');
  assert.equal(one(el, '.mc-cli').getAttribute('data-tab'), 'news');
  assert.equal(one(el, '[data-mc="cli-rescan"]'), null, 'its own title takes the place of the header');
  assert.deepEqual(tabs(page({ tab: 'news' }, en, NEWS))[0], ['news', 'true', "What's new 6"]);
  assert.deepEqual(tabs(page({ tab: 'commands' }, zh, NEWS)).map((x) => x[1]), ['false', 'false', 'true', 'false']);
  for (const tab of ['', 'news']) assert.deepEqual(tabs(page({ tab })), [['features', 'true', '功能 5/8'], ['commands', 'false', '命令 14'], EXT], 'nothing new');
  assert.equal(one(bar({ tab: '' }, zh, NEWS), '[data-field="cli-query"]').getAttribute('placeholder'), '搜索命令');
  // A window without room in its bar has them on the page, first of all. The list has its own, so that a command covers them.
  for (const tab of ['news', 'features']) assert.ok(one(page({ tab }, zh, NEWS), '.mc-cli').childNodes[0].classList.contains('cli-bar'), tab);
  assert.equal(all(page({ tab: 'commands' }, zh, NEWS), '.mc-master .cli-bar').length, 1);
  assert.equal(all(page({ tab: 'commands' }, zh, NEWS), '.cli-bar').length, 1);
});

test('new commands with their page, options that came and went, what is gone, and one button for all of it', () => {
  const el = newsPage(CHANGES, zh, { installed: NOW - 26 * 36e5 });
  assert.equal(text(one(el, '.cli-nh')), 'multica 2.6.1 昨天从 2.5.0 更新 都看过了');
  assert.ok(one(el, '.cli-nh [data-mc="cli-seen"]'));
  assert.deepEqual(all(el, '.cli-ns h3').map(text), ['新命令，已经能用 3', '有变化 2', '不能用了 1']);
  assert.deepEqual(all(el, '.cli-nr').map(text), [
    'issue comment resolve Resolve a comment thread 任务 › 解决讨论', 'agent create Create a new agent 命令', 'version Print version information 命令',
    'issue list 多了一个参数 --blocked ，少了一个参数 --fields ， 影响：按字段拉列表 任务', 'issue get 多了 2 个参数 --with-runs --full 任务 › 详情',
    'issue pull-requests 影响：关联 PR',
  ]);
  assert.equal(text(one(el, '.cli-ns .cli-note')), '另有 1 条不能在这里运行： daemon start');
  assert.deepEqual(all(el, '[data-mc="cli-go"]').map((b) => b.getAttribute('data-place')), ['issues', 'issues', 'issues']);
  assert.deepEqual(all(el, '[data-mc="cli-node"]').map((b) => b.getAttribute('data-path')),
    ['issue comment resolve', 'agent create', 'agent create', 'version', 'version', 'daemon start', 'issue list', 'issue get'], 'each opens in the list, but for the one that is gone');
  assert.deepEqual(all(newsPage(CHANGES, zh, {}, () => false), '.cli-nr .mc-link').map(text), Array(5).fill('命令'), 'without pages every command is used from the list');
  const english = newsPage(CHANGES, en, { installed: NOW });
  assert.equal(text(one(english, '.cli-nh')), 'multica 2.6.1 Updated from 2.5.0 today Got it');
  assert.deepEqual(all(english, '.cli-ns h3').map(text), ['New commands, ready to use 3', 'Changed 2', 'No longer there 1']);
  assert.match(text(all(english, '.cli-nr')[3]), /^issue list New flag --blocked , Flag gone --fields , Affects: List by fields Issues$/);
});

test('sections without anything stay away, but for what is gone', () => {
  const only = (more) => newsPage({ from: '2.5.0', to: '2.6.1', added: [], changed: [], removed: [], ...more });
  const heads = (el) => all(el, '.cli-ns').map(text);
  assert.deepEqual(heads(only({ changed: CHANGES.changed.slice(1) })), ['有变化 1 issue get 多了 2 个参数 --with-runs --full 任务 › 详情', '不能用了 0 没有']);
  assert.deepEqual(heads(only({ removed: ['agent list'] })), ['不能用了 1 agent list']);
  // Nothing of the new can be used here: it is named, and counts for nothing.
  const away = only({ added: [CHANGES.added[3]], removed: ['agent list'] });
  assert.deepEqual(heads(away), ['新命令 0 不能在这里运行： daemon start', '不能用了 1 agent list']);
  assert.equal(text(one(away, '[data-tab="news"][aria-pressed]')), '新变化 1');
});

test('the day of the update is told in days of the calendar, as far as it is known', () => {
  const at = (day, hour) => new Date(2026, 11, day, hour).getTime();
  mock.timers.setTime(at(21, 1));
  const said = (installed, changes = CHANGES, t = zh) => text(one(newsPage(changes, t, { installed }), '.cli-nh small') || dom(''));
  assert.equal(said(at(21, 0)), '今天从 2.5.0 更新');
  assert.equal(said(at(20, 23)), '昨天从 2.5.0 更新', 'two hours ago, and yesterday');
  assert.equal(said(at(20, 0)), '昨天从 2.5.0 更新');
  assert.equal(said(at(9, 12)), '12 天前从 2.5.0 更新');
  assert.equal(said(at(9, 12), CHANGES, en), 'Updated from 2.5.0 12 days ago');
  assert.equal(said(undefined), '从 2.5.0 更新');
  assert.equal(said(at(22, 0)), '从 2.5.0 更新', 'a clock that was set back');
  assert.equal(said(at(20, 12), { ...CHANGES, from: '2.6.1' }), '昨天更新', 'another build of the same version');
  assert.equal(said(undefined, { ...CHANGES, from: '' }), '');
});

test('output: exit code and time, arrays of objects as a table within limits, other JSON pretty, text, stderr and cuts', () => {
  const show = (result, t = zh) => dom(cliOutputHtml({ code: 0, ms: 5, stdout: '', stderr: '', json: undefined, truncated: undefined, ...result }, t));
  const ok = show({ ms: 320, stdout: '[]', json: [{ id: 'a1', title: '修正详情页', assignee: { name: '林橙' }, due: null }, { id: 'a2', extra: true }] });
  assert.equal(text(one(ok, '.cli-out-h')), '退出码 0 320 ms 复制输出');
  assert.deepEqual([one(ok, '.cli-out').getAttribute('tabindex'), one(ok, '.cli-out').getAttribute('aria-label')], ['-1', '输出，退出码 0，320 ms'], 'it can take the focus, and says how it went');
  assert.ok(!one(ok, '.cli-exit').classList.contains('cli-bad'));
  assert.deepEqual(all(ok, 'th').map(text), ['id', 'title', 'assignee', 'due', 'extra']);
  assert.deepEqual(all(ok, 'tbody tr').map((r) => all(r, 'td').map(text)), [['a1', '修正详情页', '林橙', '—', '—'], ['a2', '—', '—', '—', 'true']]);
  // Nested records read as their names; a record without one stays JSON.
  const nested = show({ stdout: '[]', json: [{ labels: [{ name: '体验' }, { name: 'Web' }], parent: { identifier: 'LAB-230' }, meta: { a: 1 }, tags: ['x', 'y'] }] });
  assert.deepEqual(all(nested, 'tbody td').map(text), ['体验, Web', 'LAB-230', '{"a":1}', 'x, y']);
  assert.equal(text(one(ok, '.cli-note')), '2 行');

  const wide = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['c' + i, i]));
  const many = show({ ms: 1234, json: Array.from({ length: 250 }, () => wide), stdout: 'x' }, en);
  assert.equal(all(many, 'th').length, 8);
  assert.equal(all(many, 'tbody tr').length, 200);
  assert.equal(text(one(many, '.cli-note')), '250 rows · First 200 shown · 2 more columns hidden');
  assert.match(text(one(many, '.cli-out-h')), /^Exit code 0 1\.2 s Copy output$/);

  const wrapped = show({ json: { issues: [{ key: 'LAB-237' }, { key: 'LAB-238' }], total: 2, next: null }, stdout: '{}' });
  assert.equal(text(one(wrapped, '.cli-note')), 'issues · 2 行 · total 2 · next null');
  const record = { id: 'a1', labels: [{ name: '体验' }], nested: { a: 1 } }, pretty = show({ json: record, stdout: '{}' });
  assert.equal(one(pretty, 'table'), null);
  assert.equal(one(pretty, '.cli-pre').textContent, JSON.stringify(record, null, 2));
  assert.equal(text(show({ json: [], stdout: '[]' })), '退出码 0 5 ms 复制输出 结果为空');

  const failed = show({ code: 2, ms: 61000, stdout: 'first line\nnext\n\n', stderr: 'Error: issue LAB-999 not found\n', truncated: true });
  assert.ok(one(failed, '.cli-exit').classList.contains('cli-bad'));
  assert.equal(text(one(failed, '.cli-out-h')), '退出码 2 61.0 秒 输出过长，已截断 复制输出');
  assert.equal(one(failed, '.cli-pre').textContent, 'first line\nnext');
  assert.equal(one(failed, '.cli-err').textContent, 'Error: issue LAB-999 not found');
  const quiet = show({});
  assert.equal(text(quiet), '退出码 0 5 ms 没有输出');
  assert.equal(one(quiet, '[data-mc="cli-copy-output"]'), null, 'nothing to copy');
});

test('nothing the CLI or the board sends becomes markup or an action', () => {
  const evil = '<img src=x onerror=alert(1)><b data-mc="evil">x</b>';
  const scan = {
    ...SCAN, version: '<i>1</i>', built: '<svg onload=1>', fingerprint: '"><script>1</script>',
    nodes: [
      { path: 'issue', summary: evil, group: 'core', leaf: false, kind: 'blocked' },
      { path: 'issue "><b>x', summary: evil, leaf: true, kind: 'change', uses: ['<b data-mc="evil">use</b>'], place: 'issues', why: evil },
    ],
    features: [{ key: '<b>k</b>', group: 'read', ok: false, uses: [evil], missing: [evil] }],
  };
  const help = { 'issue "><b>x': { ok: true, summary: evil, usage: `multica issue <${evil}> [flags]`, description: evil, kind: 'change', args: [{ name: evil, required: true }],
    flags: [{ name: 'x" data-mc="evil', type: 'string', desc: evil }, { name: 'note', type: '<b>t</b>', desc: evil }] } };
  const view = { tab: 'commands', expanded: new Set(['issue']), selected: 'issue "><b>x', about: true, more: true, help,
    run: { path: 'issue "><b>x', values: { args: [evil], flags: { note: evil } }, confirm: true, result: { code: 1, ms: 5, stdout: evil, stderr: evil, json: [{ [evil]: evil }] } } };
  const more = { connection: { profile: '"><script>', workspace: '<svg onload=1>', path: evil }, goes: () => true };
  for (const el of [
    page(view, zh, scan, more),
    page({ ...view, run: { ...view.run, confirm: false } }, zh, scan, more),
    page({ ...view, tab: 'features', query: '<b>' }, en, scan, more),
    page({ tab: '' }, zh, null, more),
    page({ tab: '' }, en, { ...scan, changes: { from: evil, to: '1', added: [{ path: 'issue "><b>x', place: 'issues' }, { path: evil, place: 'none' }],
      changed: [{ path: evil, place: evil, added: [evil], removed: [evil, 'x'] }], removed: [evil] } }, more),
  ]) {
    assert.deepEqual(all(el, 'script, img, a'), []);
    assert.ok(all(el, 'svg').every((n) => n.classList.contains('mc-icon')), 'only the page icons');
    assert.ok(all(el, 'i').every((n) => ['co-wait-ring', 'cli-dot', 'cli-sep'].some((c) => n.classList.contains(c))), 'only the page marks');
    assert.deepEqual(all(el, 'b').map(text).filter((s) => ['x', 'k', 'use', 't'].includes(s)), [], 'no element made from the text');
    assert.equal(one(el, '[data-mc="evil"]'), null);
    assert.equal(one(el, '[onerror]'), null);
    assert.equal(one(el, '[onload]'), null);
    assert.ok(el.textContent.includes('<img src=x onerror=alert(1)>'), 'shown as text');
  }
  const detail = page(view, zh, scan, more);
  assert.equal(one(detail, '.cli-sel [data-mc="cli-node"]').getAttribute('data-path'), 'issue "><b>x');
  assert.equal(one(detail, '.cli-confirm code').textContent, `multica issue "><b>x '${evil}' --note '${evil}'`);
});

test('the module is built into the view before the panel, with its stylesheet, light and dark tokens and a narrow layout', () => {
  const at = APP_PAGE.indexOf('multica/panel/commands');
  assert.ok(at > APP_PAGE.indexOf('shared/util') && at < APP_PAGE.indexOf('multica/panel/panel'));
  const css = fs.readFileSync(new URL('../../../src/multica/panel/commands.css', import.meta.url), 'utf8');
  assert.ok(styles().includes(css), 'in the built stylesheet');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, 'colours come from the tokens of the page, which have dark values');
  // The list and the command stand in the columns every page has, one of them at a time in a narrow window.
  const panel = fs.readFileSync(new URL('../../../src/multica/panel/panel.css', import.meta.url), 'utf8');
  assert.match(panel, /@container mc \(width < 720px\)[^@]*\.mc-split:not\(\.mc-selected\) \.mc-detail, \.mc-panel:not\(\.mc-finding\) \.mc-selected \.mc-master, \.mc-finding \.mc-detail \{ display: none; \}/);
  assert.match(css, /@container cli \(width < 720px\)[^@]*\.cli-hint \{ display: block; \}/, 'which has what to do here over the list then');
  assert.match(css, /\.cli-foot \{ flex: none;/, 'the bar does not scroll with the page');
  for (const token of css.match(/var\(--[\w-]+/g)) assert.match(token, /var\(--(co|cli|wait)-/, token);
});

test('the run follows the stricter of the scan and the help: blocked over change over read', () => {
  const k = (scan, help) => cliKind({ path: 'x', kind: scan }, help && { kind: help });
  assert.deepEqual([k('read', 'read'), k('read', null), k('read', 'change'), k('change', 'read'), k('change', 'blocked'), k('blocked', 'read'), k('change', null)],
    ['read', 'read', 'change', 'change', 'blocked', 'blocked', 'change']);
});
