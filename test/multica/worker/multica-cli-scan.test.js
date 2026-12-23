// The scan of the command page, the help of a command and its run, against a made-up CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createHandler } from '../../../plugin/node/multica/handler.cjs';
import cliScan from '../../../plugin/node/multica/cli/scan.cjs';
import isolation from '../../../plugin/node/shared/isolation.cjs';
import { limits, system } from '../../../plugin/node/system/index.cjs';
import { compile, image, temporary, withCompiler } from './fixtures/native.js';

const { parseNode, classify, walk, scanResult, runArgs, cleanOutput, LIMITS } = cliScan;
const directory = '/trusted/sample cli', fingerprint = '3'.repeat(64);
const binary = { directory, fingerprint };
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const actorId = id(1), workspaceId = id(2), issueId = id(3);
const scope = { ...binary, api: 'https://api.example.org', profile: 'island', actorId, workspaceId };
const ok = (stdout = '', stderr = '') => ({ code: 0, stdout, stderr });
const json = data => ok(JSON.stringify(data));
const out = 'output string      Output format: table or json (default "table")';

function docs() {
  const d = {};
  const add = (name, summary, args, commands, options = [], extra = '') => {
    const lines = [summary, '', 'USAGE', '  ' + ['multica', name, args, '[flags]'].filter(Boolean).join(' ')];
    if (commands) lines.push('', 'COMMANDS', ...commands.map(([c, s]) => '  ' + c + ':  ' + s));
    lines.push('', 'FLAGS', '  -h, --help   help', ...options.map(o => '      --' + o), '', 'INHERITED FLAGS', '  --help   About the command');
    d[name] = lines.join('\n') + extra;
  };
  d[''] = ['Work with the sample board.', '', 'USAGE', '  multica <command> <subcommand> [flags]', '',
    'CORE COMMANDS', '  issue:      Work with issues', '  project:    Work with projects', '  user:       Work with your account',
    '  workspace:  Work with workspaces', '', 'RUNTIME COMMANDS', '  daemon:   Control the local daemon', '',
    'ADDITIONAL COMMANDS', '  auth:     Authenticate', '  login:    Log in to the board', '  version:  Print version information',
    '  odd:      A custom help page', '',
    'FLAGS', '      --profile string        Configuration profile', '  -v, --version               version for multica',
    '      --workspace-id string   Workspace ID', '', 'EXAMPLES', '  $ multica issue list --output json'].join('\n');
  add('auth', 'Authenticate', '<command>', [['status', 'Show current authentication status']]);
  add('auth status', 'Show current authentication status');
  add('user', 'Work with your account', '<command>', [['profile', 'Get or update your profile']]);
  add('user profile', 'Get or update your profile', '<command>', [['get', 'Show your current user profile']]);
  add('user profile get', 'Show your current user profile', '', null, [out]);
  add('workspace', 'Work with workspaces', '<command>', [['list', 'List all workspaces you belong to'], ['member', 'Manage members']]);
  add('workspace list', 'List all workspaces you belong to', '', null, [out]);
  add('workspace member', 'Manage members', '<command>', [['list', 'List workspace members']]);
  add('workspace member list', 'List workspace members', '[workspace-id|slug|prefix]', null, [out]);
  add('issue', 'Work with issues', '<command>', [['list', 'List issues in the workspace'], ['status', 'Change an issue status'],
    ['comment', 'Work with issue comments'], ['wakeup', 'Manage wakeups']]);
  add('issue list', 'List issues in the workspace', '', null, [out, 'limit int          Maximum number', 'status string      Filter',
    'assignee-id string   Assignee', 'offset int   Skip', 'metadata strings   Filter by key=value (repeatable)'], '\n  --quiet   Say less');
  add('issue status', 'Change an issue status. The argument is a KEY.', '<id> <status>', null, ['no-start           No run', out]);
  add('issue comment', 'Work with issue comments', '<command>', [['add', 'Add a comment to an issue'], ['list', 'List comments on an issue']]);
  add('issue comment add', 'Add a comment to an issue', '<issue-id>', null, ['content string     Comment content',
    'content-file string   Read from a file', 'content-stdin      Read from stdin', 'parent string      Parent comment ID', out,
    'attachment strings   File path(s) to attach', 'stage int32   Stage ordinal (>=1)', 'position issue reorder   Prefer `issue reorder`',
    'token string[="prompt"]   Token', 'title string   Issue title (required)', 'every duration   Interval']);
  add('issue comment list', 'List comments on an issue', '<issue-id>', null, [out, 'full    Every comment']);
  add('issue wakeup', 'Manage wakeups', '<command>', [['list', 'list issue wakeups'], ['events', 'List event types']]);
  add('issue wakeup list', 'list issue wakeups', '<issue-id>', null, [out]);
  add('issue wakeup events', 'List supported event types', '', null, [out]);
  add('project', 'Work with projects', '<command>', [['status', 'Change project status'], ['list', 'List projects in the workspace']]);
  add('project status', 'Change project status', '<project-id> <status>', null, [out]);
  add('project list', 'List projects in the workspace', '', null, [out]);
  add('daemon', 'Control the local daemon', '<command>', [['start', 'Start the daemon'], ['status', 'Show daemon status']]);
  add('daemon start', 'Start the daemon', '', null, ['foreground   Run in the foreground']);
  add('daemon status', 'Show daemon status', '', null, [out]);
  add('login', 'Log in to the board', '', null, ['token string[="prompt"]   A token']);
  add('version', 'Print version information', '', null, ['output string   Output format: text or json (default "text")']);
  d.odd = 'odd —— 自定义格式的帮助\n\n【分组】\n  multica odd +run   一个命令';
  return d;
}

function fixture({ now = Date.now } = {}) {
  const help = docs(), calls = [];
  let active = 0, peak = 0;
  const responses = {
    'auth status': ok('Server: https://api.example.org\nUser: 林橙\nToken: sample'),
    'user profile get': json({ id: actorId, name: '林橙' }),
    'workspace list': json([{ id: workspaceId, name: '体验小队' }]),
    'workspace member list': json([{ user_id: actorId, name: '林橙' }]),
    'issue list': json({ issues: [{ id: issueId, identifier: 'LAB-237', title: '首页' }], total: 1 }),
    'issue status': ok('Updated LAB-237'),
    'version': json({ version: '0.9.1' }),
  };
  const handler = createHandler({
    now,
    inspectProgram: async () => ({ executable: directory + '/multica', fingerprint, verify: async () => {} }),
    runProgram: async call => {
      calls.push(call);
      active++;
      peak = Math.max(peak, active);
      await new Promise(resolve => setImmediate(resolve));
      active--;
      const { args, api } = call;
      if (!api) {
        if (args[0] === '--version') return ok('multica 2.4.0 (commit: abc, built: 2026-12-01T03:00:00Z)\ngo: go1.27, os/arch: darwin/arm64');
        const doc = help[args.slice(0, -1).join(' ')];
        return typeof doc === 'string' ? ok(doc) : { code: 1, stdout: '', stderr: 'unknown command' };
      }
      const start = (call.profile === null ? 0 : 2) + (args.includes('--workspace-id') ? 2 : 0);
      const rest = args.slice(start).join(' ');
      const name = Object.keys(responses).sort((a, b) => b.length - a.length).find(n => rest === n || rest.startsWith(n + ' '));
      const value = typeof responses[name] === 'function' ? responses[name](call) : responses[name];
      if (value instanceof Error) throw value;
      return value ?? ok('');
    },
  });
  const run = (method, params) => handler('multica/' + method, params);
  return { help, calls, responses, run, peak: () => peak, online: () => calls.filter(c => c.api) };
}
const reject = (response, code) => assert.deepEqual(response, { ok: false, error: code });

test('the scan walks every help level offline, one process at a time, and keeps the names of options where a page has the command', async () => {
  const f = fixture();
  const scan = await f.run('cliScan', binary);
  assert.equal(scan.ok, true);
  assert.equal(scan.fingerprint, fingerprint);
  assert.deepEqual([scan.version, scan.built, scan.platform, scan.partial], ['2.4.0', '2026-12-01T03:00:00Z', 'darwin/arm64', false]);
  assert.deepEqual(scan.unreadable, ['odd']);
  assert.deepEqual(scan.capabilities, { cliScan: true, cliRun: true });
  assert.equal(scan.location, directory + '/multica', 'outside the home folder the path is shown as it is');
  assert.equal(f.online().length, 0);
  assert.equal(f.peak(), 1);
  assert.ok(f.calls.every(c => !c.api && !c.profile && ['--help', '--version'].includes(c.args.at(-1))));
  assert.deepEqual([Math.max(...f.calls.map(c => c.timeoutMs)), LIMITS.ms], [limits.page, limits.whole]);
  const byPath = Object.fromEntries(scan.nodes.map(n => [n.path, n]));
  assert.deepEqual(scan.nodes.slice(0, 3).map(n => n.path), ['issue', 'issue list', 'issue status']);
  assert.deepEqual(scan.nodes.filter(n => !n.path.includes(' ')).map(n => n.path),
    ['issue', 'project', 'user', 'workspace', 'daemon', 'auth', 'login', 'version', 'odd']);
  assert.deepEqual(byPath.issue, { path: 'issue', summary: 'Work with issues', group: 'core', leaf: false, kind: 'blocked', place: 'issues' });
  assert.equal(byPath.daemon.group, 'runtime');
  assert.equal(byPath.login.group, 'other');
  assert.equal(byPath['issue status'].group, undefined);
  assert.deepEqual(byPath['issue list'], { path: 'issue list', summary: 'List issues in the workspace', leaf: true, kind: 'read', place: 'issues', bare: true, uses: ['mine', 'workspace'],
    flags: ['limit', 'status', 'assignee-id', 'offset', 'metadata'] });
  assert.deepEqual(byPath['issue wakeup list'].kind, 'read');
  assert.deepEqual(byPath['issue status'].kind, 'change');
  assert.deepEqual(byPath['project status'].kind, 'change');
  assert.deepEqual(byPath['daemon start'].kind, 'blocked');
  assert.deepEqual(byPath['auth status'].kind, 'blocked');
  // Only features this CLI supports mark a command as used by the window: commenting lacks other commands here.
  assert.equal(byPath['issue comment add'].uses, undefined);
  assert.deepEqual(byPath.odd, { path: 'odd', summary: 'A custom help page', group: 'other', leaf: false, kind: 'blocked', place: 'commands' });
  assert.deepEqual([byPath['project status'].place, byPath['daemon start'].place, byPath['daemon start'].why], ['projects', 'none', 'processes']);
  // Fixed options are left out, and so are inherited ones (--quiet) and those of a command without a page of its own,
  // or that only groups others.
  assert.deepEqual([byPath['issue comment add'].flags, byPath['project status'].flags], [['content', 'parent', 'stage', 'position', 'title', 'every'], []]);
  assert.deepEqual(scan.nodes.filter(n => n.flags && (n.path === 'issue' || ['none', 'commands'].includes(n.place))), []);
  assert.doesNotMatch(JSON.stringify(scan.nodes), /--|content-file|output/);
  const rows = Object.fromEntries(scan.features.map(r => [r.key, r]));
  assert.equal(scan.features.length, 32);
  assert.deepEqual(rows.reply, { key: 'reply', group: 'discuss', ok: false, uses: ['issue comment add --parent'], missing: ['issue get --output'] });
  assert.deepEqual(rows.mine, { key: 'mine', group: 'read', ok: true,
    uses: ['issue list --output', 'issue list --limit', 'issue list --offset', 'issue list --assignee-id'], missing: [] });
  assert.deepEqual(rows.idempotency.missing, ['issue comment add --idempotency-key']);
  assert.deepEqual(rows.activity.uses, ['issue timeline --output']);
  assert.ok(Buffer.byteLength(JSON.stringify(scan)) < 192 * 1024);
});

test('the kind is conservative: reads by name and verb, sign-in, daemon and wakeups blocked, everything else a change', () => {
  for (const [path, summary, kind] of [
    ['issue list', 'List issues', 'read'], ['issue get', 'Get issue details', 'read'], ['issue timeline', 'Chronological history', 'read'],
    ['issue wakeup list', 'list issue wakeups', 'read'], ['version', 'Print version information', 'read'],
    ['issue status', 'Change an issue status', 'change'], ['project status', 'Change project status', 'change'],
    ['project activity', 'Record a note', 'change'], ['issue list', 'Delete every issue', 'change'],
    ['agent env get', 'Print an agent\'s custom_env', 'change'],
    ['daemon start', 'Start the daemon', 'blocked'], ['daemon status', 'Show daemon status', 'blocked'], ['login', 'Log in', 'blocked'],
    ['setup cloud', 'Configure', 'blocked'], ['update', 'Update the CLI', 'blocked'], ['auth status', 'Show status', 'blocked'],
    ['config show', 'Show configuration', 'blocked'], ['chat wakeup create', 'Come back later', 'blocked'],
    ['attachment download', 'Download an attachment', 'blocked'], ['repo checkout', 'Create a worktree', 'blocked'],
    ['daemon pause', 'List what pauses', 'blocked'], ['squad activity', 'Record a squad leader evaluation', 'blocked'], ['chat history', 'Show this talk', 'blocked'],
  ]) assert.equal(classify(path, summary, true), kind, path);
  assert.equal(classify('issue', 'Work with issues', false), 'blocked');
  // Commands of the official CLI that only read without being called a list. Another summary, and they ask first.
  for (const path of ['autopilot deliveries', 'autopilot trigger-list', 'inbox count', 'issue wakeup events', 'project overview', 'project progress', 'view issues']) {
    assert.deepEqual([classify(path, 'Show something', true), classify(path, 'Set something', true)], ['read', 'change'], path);
  }
});

test('help parsing reads both layouts, wrapped and odd flag types, required marks and usage arguments', () => {
  const custom = parseNode(docs()['issue comment add'], 'issue comment add');
  assert.deepEqual(custom.args, [{ name: 'issue-id', required: true }]);
  const flags = Object.fromEntries([...custom.flags].map(([name, f]) => [name, [f.kind, f.mandatory, f.inherited]]));
  assert.deepEqual(flags, { content: ['string', false, false], 'content-file': ['string', false, false], 'content-stdin': ['bool', false, false],
    parent: ['string', false, false], output: ['string', false, false], attachment: ['strings', false, false], stage: ['int', false, false],
    position: ['string', false, false], token: ['string', false, false], title: ['string', true, false], every: ['duration', false, false] });
  const cobra = parseNode(['Usage:', '  multica sample get <id> [<more>...] [flags]', '', 'Flags:', '  -o, --output string   Format (json)',
    '      --deep         Include children', '                     across all levels', '', 'Global Flags:', '      --profile string   Profile'].join('\n'), 'sample get');
  assert.deepEqual(cobra.args, [{ name: 'id', required: true }, { name: 'more', required: false, variadic: true }]);
  assert.deepEqual(parseNode('USAGE\n  multica b add <issue-id> <blocker-id>... [url]... [flags]', 'b add').args, [{ name: 'issue-id', required: true },
    { name: 'blocker-id', required: true, variadic: true }, { name: 'url', required: false, variadic: true }]);
  // An option in the usage is no argument, whether it may stand for one or has to be given.
  assert.deepEqual(['[<id>... | --issue <issue>] --until <time>', '--until <time> <id>', '--until <time>'].map(usage => parseNode('USAGE\n  multica b nap ' + usage + ' [flags]', 'b nap').args),
    [[{ name: 'id', required: false, variadic: true }], [{ name: 'id', required: true }], []]);
  assert.equal(parseNode('USAGE\n  multica b nap [<id> | <name>] [flags]', 'b nap').args, null);
  // "Required for" something is a condition; the flag itself may be left out.
  const marks = parseNode(['USAGE', '  multica x [flags]', 'FLAGS', '      --cron string   Expression (required for --kind schedule)',
    '      --name string   Name (required, at most 80 characters)', '      --kind string   Kind (required)', '      --ref string   Ref (required by the host)'].join('\n'), 'x');
  assert.deepEqual([...marks.flags].map(([name, f]) => [name, f.mandatory]), [['cron', false], ['name', true], ['kind', true], ['ref', true]]);
  assert.equal(cobra.flags.get('output').json, true);
  assert.equal(cobra.flags.get('deep').desc, 'Include children across all levels');
  assert.equal(cobra.flags.get('profile').inherited, true);
  // Where a description quotes words, the help prints them in place of the type. Then it tells no type, and the text is still the description.
  const quoted = parseNode(['USAGE', '  multica x [flags]', 'FLAGS', '      --base N             The number N to start from', '      --names thing list   Use what thing list prints',
    '      --size float         Its size', '      --tag stringArray    Its tags'].join('\n'), 'x');
  assert.deepEqual([...quoted.flags].map(([name, f]) => [name, f.type, f.kind, f.desc]), [['base', 'other', 'string', 'The number N to start from'],
    ['names', 'other', 'string', 'Use what thing list prints'], ['size', 'float', 'float', 'Its size'], ['tag', 'stringArray', 'strings', 'Its tags']]);
  assert.equal(parseNode('\u001b[1mUSAGE\u001b[0m\n  multica x [flags]', 'x').usageLine, 'multica x [flags]');
  assert.equal(parseNode('USAGE\n  multica x [flags]\nFLAGS\n  --bad\u202estring', 'x'), null);
  assert.equal(parseNode('no usage here', 'x'), null);
  assert.equal(parseNode('USAGE\n  multica other [flags]', 'x').args, null);
});

test('a scan stops at its node, time and byte limits and reports a partial tree', async () => {
  // About 1,800 nodes: well past a real CLI, with room left for the feature rows in the same reply.
  const many = { '': 'USAGE\n  multica <command>\nCOMMANDS\n' + Array.from({ length: 44 }, (_, i) => '  g' + i + ':  Group ' + i).join('\n') };
  for (let i = 0; i < 44; i++) {
    many['g' + i] = 'USAGE\n  multica g' + i + ' <command>\nCOMMANDS\n' + Array.from({ length: 40 }, (_, j) => '  c' + j + ':  List things').join('\n');
  }
  const leaf = 'USAGE\n  multica leaf [flags]';
  const execute = async args => ok(many[args.slice(0, -1).join(' ')] ?? leaf);
  const most = { nodes: 200, ms: 60000, call: 2000, bytes: 8 * 1024 * 1024, depth: 8 };
  const capped = await walk(execute, Date.now, most);
  assert.equal(capped.tree.size, 200);
  assert.equal(capped.partial, true);
  let t = 0;
  const slow = await walk(async args => { t += 1000; return execute(args); }, () => t, { ...most, nodes: 5000, ms: 10000 });
  assert.equal(slow.partial, true);
  assert.ok(slow.tree.size <= 11);
  const small = await walk(execute, Date.now, { ...most, nodes: 5000, bytes: 4000 });
  assert.equal(small.partial, true);
  const full = scanResult(await walk(execute, Date.now, { ...most, nodes: 5000 }));
  assert.equal(full.nodes.length, 44 * 41);
  assert.equal(full.partial, false);
});

test('a scan too large for one reply goes without the options first, and only then without its last commands', () => {
  // A page of the issues for each command: 40 options with long names take most of the room.
  const flags = new Map(Array.from({ length: 40 }, (_, i) => ['a-rather-long-name-of-an-option-' + i, { inherited: false }]));
  const treeOf = count => {
    const names = Array.from({ length: count }, (_, i) => 'c' + i);
    const page = (commands, own) => ({ summary: '', usages: [''], commands: new Map(commands.map(name => [name, { summary: 'Work with ' + name, group: 'core' }])), flags: own });
    return new Map([['', page(['issue'], new Map())], ['issue', page(names, new Map())], ...names.map(name => ['issue ' + name, page([], flags)])]);
  };
  const result = count => scanResult({ tree: treeOf(count), partial: false });
  const small = result(20), large = result(300), huge = result(3000);
  assert.deepEqual([small.partial, small.nodes.length, small.nodes.at(-1).flags.length], [false, 21, 40]);
  assert.deepEqual([large.partial, large.nodes.length, large.nodes.filter(n => n.flags).length], [false, 301, 0]);
  assert.deepEqual([huge.partial, huge.nodes.length < 3001, huge.nodes.filter(n => n.flags).length], [true, true, 0]);
  for (const scan of [small, large, huge]) assert.ok(Buffer.byteLength(JSON.stringify(scan)) <= 180 * 1024);
});

test('a command that answers --help with an error is listed without a page, and does not make the scan a partial one', async () => {
  const list = names => 'USAGE\n  multica <command>\nCOMMANDS\n' + names.map(name => '  ' + name + ':  Pass on to ' + name).join('\n');
  const program = names => async args => args.length === 1 ? ok(list(names)) : args[0].startsWith('pass') ? { code: 1, stdout: '', stderr: 'not here' } : ok('USAGE\n  multica ' + args[0]);
  const scan = scanResult(await walk(program(['pass', 'plain']), Date.now));
  assert.deepEqual([scan.partial, scan.unreadable], [false, ['pass']]);
  assert.deepEqual(scan.nodes.map(n => [n.path, n.leaf, n.kind]), [['pass', false, 'blocked'], ['plain', true, 'change']]);
  // Beyond what the reply names, and without the first page, commands may be missing.
  const many = await walk(program(Array.from({ length: 21 }, (_, i) => 'pass' + i)), Date.now);
  assert.deepEqual([many.partial, many.unreadable.length], [true, 20]);
  const none = await walk(async () => ({ code: 1, stdout: '', stderr: 'broken' }), Date.now);
  assert.deepEqual([none.partial, none.tree.size, none.unreadable], [true, 0, []]);
});

test('the scan marks the commands that only read and need nothing', async () => {
  const f = fixture(), bare = async () => (await f.run('cliScan', binary)).nodes.filter(n => n.bare).map(n => n.path);
  assert.deepEqual(await bare(), ['issue list', 'issue wakeup events', 'project list', 'user profile get', 'workspace list', 'workspace member list', 'version'],
    'not one with an argument, one that changes something or one that is not offered');
  // An option it cannot do without counts as well, and a usage that cannot be read may ask for something.
  f.help['project list'] = f.help['project list'].replace('      --output', '      --owner string   Whose (required)\n      --output');
  f.help['issue list'] = f.help['issue list'].replace('issue list [flags]', 'issue list <a|b [flags]');
  assert.deepEqual((await bare()).slice(0, 2), ['issue wakeup events', 'user profile get']);
});

test('help for one command comes fresh from the binary, its parent must list it, and fixed flags are marked', async () => {
  const f = fixture();
  const help = await f.run('cliHelp', { ...binary, path: 'issue comment add' });
  assert.equal(help.ok, true);
  assert.deepEqual(f.calls.map(c => c.timeoutMs), [limits.page, limits.page]);
  assert.deepEqual([help.summary, help.usage, help.kind, help.leaf], ['Add a comment to an issue', 'multica issue comment add <issue-id> [flags]', 'change', true]);
  assert.deepEqual(help.args, [{ name: 'issue-id', required: true }]);
  const flags = Object.fromEntries(help.flags.map(x => [x.name, x]));
  for (const name of ['content-file', 'content-stdin', 'output', 'attachment', 'token']) assert.equal(flags[name].blocked, true, name);
  for (const name of ['content', 'parent', 'stage']) assert.equal(flags[name].blocked, undefined, name);
  assert.equal(flags.title.required, true);
  assert.equal(flags.help, undefined);
  assert.deepEqual(f.calls.map(c => c.args), [['issue', 'comment', '--help'], ['issue', 'comment', 'add', '--help']]);
  reject(await f.run('cliHelp', { ...binary, path: 'issue secret' }), 'CLI_UNSUPPORTED');
  for (const path of ['issue --help', 'Issue', '../x', 'a b c d e f g h i', '']) reject(await f.run('cliHelp', { ...binary, path }), 'INVALID_PARAMS');
  assert.equal(f.online().length, 0);
});

test('a reading leaf runs directly after the account checks, with the connection, JSON output and no stdin', async () => {
  const f = fixture();
  const result = await f.run('cliRun', { ...scope, path: 'issue list', args: [], flags: { limit: '5', status: 'todo', metadata: ['a=1', 'b=2'] } });
  assert.equal(result.ok, true);
  assert.deepEqual(result.json, { issues: [{ id: issueId, identifier: 'LAB-237', title: '首页' }], total: 1 });
  assert.equal(result.code, 0);
  assert.ok(Number.isSafeInteger(result.ms));
  const last = f.online().at(-1);
  assert.deepEqual(last.args, ['--profile', 'island', '--workspace-id', workspaceId, 'issue', 'list', '--limit=5', '--status=todo',
    '--metadata=a=1', '--metadata=b=2', '--output', 'json']);
  assert.equal(last.stdin, undefined);
  assert.equal(last.raw, true);
  assert.ok(last.timeoutMs <= 60000 && last.timeoutMs > 10000);
  assert.deepEqual(f.online().slice(0, 4).map(c => c.args.slice(2).filter(a => /^[a-z]+$/.test(a) && a !== 'json').join(' ')),
    ['auth status', 'user profile get', 'workspace list', 'workspace member list']);
  const text = await f.run('cliRun', { ...scope, path: 'version', args: [], flags: {} });
  assert.deepEqual(text.json, { version: '0.9.1' });
});

test('a change runs only when confirmed, a blocked leaf never, and every flag and argument is checked first', async () => {
  const f = fixture();
  const run = (path, args = [], flags = {}, extra = {}) => f.run('cliRun', { ...scope, path, args, flags, ...extra });
  reject(await run('issue status', ['LAB-237', 'done']), 'CONFIRM_REQUIRED');
  assert.equal(f.online().length, 0);
  const done = await run('issue status', ['LAB-237', 'done'], { 'no-start': true }, { confirmed: true });
  assert.equal(done.stdout, 'Updated LAB-237');
  assert.deepEqual(f.online().at(-1).args.slice(4), ['issue', 'status', 'LAB-237', 'done', '--no-start', '--output', 'json']);
  const before = f.online().length;
  for (const [path, args, flags, code] of [
    ['daemon start', [], {}, 'UNSUPPORTED'], ['login', [], {}, 'UNSUPPORTED'], ['issue', [], {}, 'UNSUPPORTED'],
    ['issue list', [], { nope: 'x' }, 'INVALID_PARAMS'], ['issue list', [], { output: 'table' }, 'INVALID_PARAMS'],
    ['issue list', [], { profile: 'other' }, 'INVALID_PARAMS'], ['issue list', [], { limit: 'ten' }, 'INVALID_PARAMS'],
    ['issue list', [], { limit: '1\n2' }, 'INVALID_PARAMS'], ['issue list', ['extra'], {}, 'INVALID_PARAMS'],
    ['issue comment add', ['LAB-237'], { 'content-file': '/tmp/x' }, 'INVALID_PARAMS'],
    ['issue comment add', ['LAB-237'], { 'content-stdin': true }, 'INVALID_PARAMS'],
    ['issue comment add', ['LAB-237'], { attachment: ['a.png'] }, 'INVALID_PARAMS'],
    ['issue comment add', ['--server-url=https://elsewhere.example'], {}, 'INVALID_PARAMS'],
    ['issue comment add', [], { content: 'x' }, 'INVALID_PARAMS'], ['issue status', ['LAB-237'], {}, 'INVALID_PARAMS'],
    ['issue comment add', ['LAB-237'], { every: '1 day' }, 'INVALID_PARAMS'], ['issue comment add', ['LAB-237'], { 'no-such': true }, 'INVALID_PARAMS'],
    ['issue comment add', ['LAB-237'], { 'content-stdin': 'yes' }, 'INVALID_PARAMS'], ['issue missing', [], {}, 'CLI_UNSUPPORTED'],
  ]) reject(await run(path, args, flags, { confirmed: true }), code);
  assert.equal(f.online().length, before);
  reject(await f.run('cliRun', { ...scope, path: 'issue list', args: [], flags: {}, confirmed: false }), 'INVALID_PARAMS');
  reject(await f.run('cliRun', { ...scope, path: 'issue list', flags: {} }), 'INVALID_PARAMS');
});

test('run output is capped and cleaned; a refused route or a lost change is reported without a retry', async () => {
  const f = fixture();
  f.responses['issue list'] = { code: 3, stdout: 'a\u001b[31mred\u001b[0m\u202eb\r\n', stderr: 'warn\u0007', truncated: true };
  const shown = await f.run('cliRun', { ...scope, path: 'issue list', args: [], flags: {} });
  assert.deepEqual([shown.code, shown.stdout, shown.stderr, shown.truncated, shown.json], [3, 'ared\ufffdb\n', 'warn\ufffd', true, undefined]);
  f.responses['issue list'] = Object.assign(new Error(), { code: 'ROUTE_REFUSED' });
  reject(await f.run('cliRun', { ...scope, path: 'issue list', args: [], flags: {} }), 'ROUTE_REFUSED');
  f.responses['issue status'] = Object.assign(new Error(), { code: 'TIMEOUT' });
  reject(await f.run('cliRun', { ...scope, path: 'issue status', args: ['LAB-237', 'done'], flags: {}, confirmed: true }), 'RUN_UNCERTAIN');
  f.responses['issue status'] = Object.assign(new Error(), { code: 'ACTOR_CHANGED' });
  reject(await f.run('cliRun', { ...scope, path: 'issue status', args: ['LAB-237', 'done'], flags: {}, confirmed: true }), 'RUN_UNCERTAIN');
  // Turned away before it reached the board, or never started.
  for (const code of ['ROUTE_REFUSED', 'LINE_TOO_LONG']) {
    f.responses['issue status'] = Object.assign(new Error(), { code });
    reject(await f.run('cliRun', { ...scope, path: 'issue status', args: ['LAB-237', 'done'], flags: {}, confirmed: true }), code);
  }
  f.responses['issue list'] = Object.assign(new Error(), { code: 'TIMEOUT' });
  reject(await f.run('cliRun', { ...scope, path: 'issue list', args: [], flags: {} }), 'TIMEOUT');
  assert.equal(f.online().filter(c => c.args.includes('status') && c.args.includes('done')).length, 4, 'each of them once');
  assert.equal(cleanOutput('x\u2066y\u0000'), 'x\ufffdy\ufffd');
  f.responses['issue list'] = json({ 'na\u202eme': ['ok', 'evil\u202etxt.exe'] });
  assert.deepEqual((await f.run('cliRun', { ...scope, path: 'issue list', args: [], flags: {} })).json, { 'na\ufffdme': ['ok', 'evil\ufffdtxt.exe'] });
  assert.deepEqual(runArgs(parseNode(docs()['issue list'], 'issue list'), [], { status: '', limit: '-1' }), ['--status=', '--limit=-1']);
});

test('the runner keeps a capped start of raw output instead of failing, and still refuses stdin elsewhere', withCompiler, async (t) => {
  const program = await compile(path.join(await temporary(t), 'devtool'));
  const raw = (most, ...steps) => isolation.launch(program, ['do', ...steps], 20000, most, undefined, undefined, undefined, undefined, true);
  assert.deepEqual(await raw(10, 'say', 'x'.repeat(64)), { code: 0, stdout: 'x'.repeat(10), stderr: '', truncated: true });
  assert.deepEqual(await raw(100, 'exit', '1'), { code: 1, stdout: '', stderr: '' });
  for (const call of [
    { args: ['issue', 'create', '--description-stdin'], stdin: 'x' },
    { args: ['--workspace-id', workspaceId, 'issue', 'create', '--title=x'], stdin: 'x', api: 'https://api.example.org', profile: null },
    { args: ['--workspace-id', workspaceId, 'issue', 'list'], stdin: 'x', api: 'https://api.example.org', profile: null, raw: true },
    { args: ['issue', 'list', '--help'], raw: true },
  ]) await assert.rejects(isolation.runProgram({ executable: program, ...call }), { code: 'INVALID_PARAMS' });
});

test('the scan names where the program lives, with the home folder written as ~', async () => {
  const home = await system.home();
  const handler = createHandler({
    inspectProgram: async () => ({ executable: path.join(home, '.multica', 'bin', system.program), fingerprint, verify: async () => {} }),
    runProgram: async ({ args }) => args.length === 1 && args[0] === '--help' ?
      { code: 0, stdout: 'USAGE\n  multica <command> [flags]\n', stderr: '' } : { code: 1, stdout: '', stderr: 'unknown command' },
  });
  const scan = await handler('multica/cliScan', binary);
  assert.equal(scan.ok, true);
  assert.equal(scan.location, path.join('~', '.multica', 'bin', system.program));
  assert.ok(!JSON.stringify(scan).includes(home), 'the home folder itself never leaves the worker');
});

test('the scan says when this computer got the program, not the day its content is from', async t => {
  const dir = await temporary(t, 'work sample ');
  const bytes = image(), file = path.join(dir, system.program), day = new Date('2026-01-02T03:04:05Z');
  const before = Date.now() - 1;
  await fs.writeFile(file, bytes, { mode: 0o700 });
  await fs.utimes(file, day, day);
  const handler = createHandler({ runProgram: async () => ok('USAGE\n  multica <command> [flags]\n') });
  const scan = await handler('multica/cliScan', { directory: dir, fingerprint: createHash('sha256').update(bytes).digest('hex') });
  assert.equal(scan.ok, true);
  assert.ok(scan.installed >= before && scan.installed <= Date.now(), String(scan.installed));
});
