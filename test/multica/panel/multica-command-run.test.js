// The command page at work in the real panel (src/multica/panel/panel.js, commands.js): choosing a command, filling it in
// and running it from the bar at its foot or from its row, one column at a time in a narrow window with the way back, the
// focus, the keys, and the tabs in the bar of the window. The program and its answers are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../helpers/minidom.js';
import { columns } from '../areas/fixtures/window.js';
import { framed } from './framed.js';

const next = () => new Promise((resolve) => setImmediate(resolve));
const connection = { id: 'a', name: 'Island', workspace: 'Coast', user: 'Lee', api: 'https://api.test', web: 'https://board.test', profile: 'island',
  capabilities: { list: true, search: true, get: true, cliScan: true, cliRun: true, directory: false } };
const NODES = [
  { path: 'issue', summary: 'Work with issues', group: 'core', leaf: false, kind: 'blocked' },
  { path: 'issue find', summary: 'Find issues', leaf: true, kind: 'read' },
  { path: 'issue list', summary: 'List issues', leaf: true, kind: 'read', bare: true },
  { path: 'issue status', summary: 'Change issue status', leaf: true, kind: 'change' },
  { path: 'daemon', summary: 'Control the daemon', group: 'runtime', leaf: false, kind: 'blocked' },
  { path: 'daemon start', summary: 'Start the daemon', leaf: true, kind: 'blocked', place: 'none', why: 'processes' },
  { path: 'version', summary: 'Print the version', group: 'other', leaf: true, kind: 'read', bare: true },
];
const option = (name, type = 'string', more = {}) => ({ name, type, desc: 'About ' + name, ...more });
const HELP = {
  'issue list': { kind: 'read', args: [], flags: ['status', 'assignee', 'limit:int', 'blocked:bool', 'direction', 'metadata', 'offset:int', 'sort'].map((x) => option(...x.split(':'))) },
  'issue find': { kind: 'read', args: [{ name: 'words', required: true }], flags: [option('limit', 'int')] },
  'issue status': { kind: 'change', args: [{ name: 'id', required: true }, { name: 'status', required: true }], flags: [] },
  'daemon start': { kind: 'blocked', args: [], flags: [] }, version: { kind: 'read', args: [], flags: [] },
  issue: { kind: 'blocked', args: [], flags: [] },
};
const scan = (more = {}) => ({ ok: true, version: '2.6.1', fingerprint: 'f'.repeat(64), scannedAt: 1, partial: false, nodes: NODES, features: [], ...more });

async function mount(answers = {}, options = {}) {
  const page = openPage(), { doc, click, put } = page;
  const requests = [];
  const routes = { state: { enabled: true, active: 'a', connections: [connection], bindings: [] }, list: { items: [], hasMore: false }, areaInfo: { areas: [] },
    cliScan: scan(), cliHelp: (p) => ({ ok: true, path: p.path, summary: '', usage: 'multica ' + p.path, ...HELP[p.path] }), cliRun: { code: 0, stdout: 'done', stderr: '', ms: 5 }, ...answers };
  const { root, bar, panel } = framed(doc, { request: async (op, payload) => {
    requests.push([op, payload]);
    const answer = routes[op];
    if (typeof answer === 'function') return answer(payload);
    return answer ? { ok: true, ...answer } : { ok: false, error: 'UNSUPPORTED' };
  }, ...options });
  const all = (sel) => root.querySelectorAll(sel);
  const find = (sel) => all(sel).find((el) => el.shows) || all(sel)[0] || null;
  const tap = async (sel) => {
    const el = find(sel);
    assert.ok(el, 'missing ' + sel);
    click(el);
    await next();
    await next();
  };
  const ui = { ...page, panel, root, bar, requests, routes, all, find, tap, at: () => doc.activeElement,
    asked: (op) => requests.filter(([x]) => x === op).map(([, p]) => p), line: () => find('[data-cli-line]').textContent,
    node: (path) => find(`[data-mc="cli-node"][data-path="${path}"]`), choose: (path) => tap(`[data-mc="cli-node"][data-path="${path}"]`),
    type: (flag, text) => { const el = find(/^\d$/.test(flag) ? `[data-field="cli-arg"][data-i="${flag}"]` : `[data-flag="${flag}"]`); el.focus(); el.select(); put(el, text); return el; },
    open: async (...groups) => {
      panel.goTo('cli');
      await next();
      await next();
      await tap('[data-mc="cli-tab"][data-tab="commands"]');
      for (const g of groups) await tap(`[data-mc="cli-toggle"][data-path="${g}"]`);
    } };
  await panel.open();
  await next();
  return ui;
}

// The command whose row was last brought into sight in the list.
const seen = (ui) => ui.doc.scrolled.at(-1)?.querySelector('.cli-node')?.dataset.path;

// A window with room for one column, whose bar has none for the tabs, or with `field` has it for them and for the search.
const narrow = (ui, t, { field = false } = {}) => columns(ui, t, { field, without: field ? '' : '.mc-seg-bar' });
const name = (el) => el?.dataset?.path || el?.dataset?.flag || el?.dataset?.key || el?.dataset?.tab || el?.dataset?.mc || el?.dataset?.field || el?.tagName;

test('a command is filled in and run from the bar at its foot, whose line follows the form', async () => {
  const ui = await mount();
  await ui.open('issue');
  await ui.choose('issue list');
  assert.deepEqual(ui.asked('cliHelp'), [{ connectionId: 'a', path: 'issue list' }]);
  assert.equal(ui.asked('cliRun').length, 0, 'nothing runs before it is asked for');
  assert.equal(ui.line(), 'multica issue list');
  ui.type('status', 'todo');
  assert.equal(ui.line(), 'multica issue list --status todo');
  assert.equal(ui.find('.cli-foot [data-mc="cli-copy"]').dataset.copy, 'multica issue list --status todo');
  assert.equal(name(ui.at()), 'status', 'typing goes on');
  ui.type('limit', 'x');
  assert.deepEqual([ui.find('[data-mc="cli-need"]').textContent, ui.find('[data-mc="cli-run"]').disabled], ['请检查 --limit', true]);
  ui.type('limit', '5');
  assert.deepEqual([ui.find('[data-mc="cli-need"]'), ui.find('[data-mc="cli-run"]').disabled], [null, false]);
  await ui.tap('[data-mc="cli-run"]');
  assert.deepEqual(ui.asked('cliRun'), [{ connectionId: 'a', path: 'issue list', args: [], flags: { status: 'todo', limit: '5' } }]);
  ui.panel.close();
});

test('the line is written for the shell of the computer the program is on', async () => {
  for (const [windows, line] of [[true, "multica issue list --status 'it''s'"], [undefined, "multica issue list --status 'it'\\''s'"]]) {
    const ui = await mount({ state: { enabled: true, active: 'a', connections: [{ ...connection, ...(windows && { windows }) }], bindings: [] } });
    await ui.open('issue');
    await ui.choose('issue list');
    ui.type('status', "it's");
    assert.deepEqual([ui.line(), ui.find('.cli-foot [data-mc="cli-copy"]').dataset.copy], [line, line], 'as it is typed');
    await ui.choose('issue list');
    ui.panel.render();
    assert.equal(ui.line(), line, 'and as it is drawn');
    ui.panel.close();
  }
});

test('what was typed survives folding and unfolding, and runs from inside the fold too', async () => {
  const ui = await mount();
  await ui.open('issue');
  await ui.choose('issue list');
  assert.equal(ui.find('[data-flag="metadata"]'), null, 'the options few people use are folded');
  await ui.tap('[data-mc="cli-more"]');
  assert.equal(name(ui.at()), 'cli-more', 'the focus stays on the button');
  assert.ok(ui.doc.scrolled.some((el) => el.classList.contains('cli-rest')), 'what is in it comes into sight');
  ui.type('metadata', 'a=1');
  ui.type('status', 'todo');
  const blocked = ui.find('[data-flag="blocked"]');
  blocked.checked = true;
  ui.fire(blocked, 'change');
  await ui.tap('[data-mc="cli-more"]');
  assert.deepEqual([ui.find('[data-flag="metadata"]'), ui.line()], [null, 'multica issue list --status todo --blocked --metadata a=1']);
  assert.match(ui.find('[data-mc="cli-more"]').textContent, /填了 2 个/);
  ui.type('status', 'done');
  assert.equal(ui.line(), 'multica issue list --status done --blocked --metadata a=1', 'typing outside of it leaves it alone');
  await ui.tap('[data-mc="cli-run"]');
  assert.deepEqual(ui.asked('cliRun').at(-1).flags, { status: 'done', blocked: true, metadata: 'a=1' });
  await ui.tap('[data-mc="cli-more"]');
  assert.deepEqual([ui.find('[data-flag="metadata"]').value, ui.find('[data-flag="blocked"]').checked], ['a=1', true]);
  ui.type('metadata', '');
  assert.equal(ui.line(), 'multica issue list --status done --blocked', 'an emptied field is left out');
  await ui.choose('issue find');
  await ui.choose('issue list');
  assert.equal(ui.find('[data-flag="metadata"]'), null, 'another command begins folded');
  ui.panel.close();
});

test('the bar leads to what is missing or wrong, also inside the fold', async () => {
  const ui = await mount();
  await ui.open('issue');
  await ui.choose('issue status');
  assert.equal(ui.find('[data-mc="cli-need"]').textContent, '还需填写 <id>、<status>');
  await ui.tap('[data-mc="cli-need"]');
  assert.deepEqual([ui.at().dataset.field, ui.at().dataset.i], ['cli-arg', '0']);
  assert.ok(ui.doc.scrolled.at(-1) === ui.at(), 'and brings it into sight');
  ui.type('0', 'DEMO-2');
  assert.equal(ui.find('[data-mc="cli-need"]').textContent, '还需填写 <status>');
  await ui.tap('[data-mc="cli-need"]');
  assert.equal(ui.at().dataset.i, '1');
  await ui.choose('issue list');
  await ui.tap('[data-mc="cli-more"]');
  ui.type('offset', 'x');
  await ui.tap('[data-mc="cli-more"]');
  assert.deepEqual([ui.find('[data-flag="offset"]'), ui.find('[data-mc="cli-need"]').textContent], [null, '请检查 --offset']);
  await ui.tap('[data-mc="cli-need"]');
  assert.deepEqual([name(ui.at()), ui.at().value], ['offset', 'x']);
  assert.equal(ui.asked('cliRun').length, 0);
  ui.panel.close();
});

test('a change is asked about in the bar with the whole line; no and Esc go back to the form as it was', async () => {
  const ui = await mount();
  await ui.open('issue');
  await ui.choose('issue status');
  ui.type('0', 'DEMO-2');
  ui.type('1', 'done');
  await ui.tap('[data-mc="cli-run"]');
  assert.equal(ui.find('.cli-foot .cli-confirm [data-cli-line]').textContent, 'multica issue status DEMO-2 done');
  assert.equal(name(ui.at()), 'issue status', 'the focus is on the answer');
  assert.equal(ui.at().dataset.mc, 'cli-run-confirm');
  assert.ok(ui.all('.cli-form input').every((el) => el.disabled));
  assert.equal(ui.panel.back(), true);
  assert.deepEqual([ui.find('.cli-confirm'), ui.at().dataset.mc, ui.find('[data-field="cli-arg"]').value], [null, 'cli-run', 'DEMO-2']);
  await ui.tap('[data-mc="cli-run"]');
  await ui.tap('[data-mc="cli-run-cancel"]');
  assert.deepEqual([ui.find('.cli-confirm'), ui.at().dataset.mc], [null, 'cli-run']);
  assert.equal(ui.asked('cliRun').length, 0);
  await ui.tap('[data-mc="cli-run"]');
  await ui.tap('[data-mc="cli-run-confirm"]');
  assert.deepEqual(ui.asked('cliRun'), [{ connectionId: 'a', path: 'issue status', args: ['DEMO-2', 'done'], flags: {}, confirmed: true }]);
  assert.equal(ui.find('.cli-confirm'), null);
  assert.equal(ui.panel.back(), false, 'with nothing open the window has Esc');
  ui.panel.close();
});

test('while a command runs its button is busy and nothing else can be pressed', async () => {
  let finish;
  const ui = await mount({ cliRun: () => new Promise((resolve) => { finish = resolve; }) });
  await ui.open('issue');
  await ui.choose('issue list');
  await ui.tap('[data-mc="cli-run"]');
  const button = ui.find('[data-mc="cli-run"]');
  assert.deepEqual([button.getAttribute('aria-busy'), button.getAttribute('aria-disabled')], ['true', 'true']);
  assert.ok(ui.all('.cli-form input, [data-mc="cli-node"], [data-mc="cli-copy"], [data-mc="cli-tab"]').every((el) => el.inert));
  assert.equal(ui.root.querySelector('.co-wait-announcement').textContent, '正在运行命令…');
  button.click();
  await next();
  assert.equal(ui.asked('cliRun').length, 1, 'a second press starts nothing');
  assert.equal(ui.panel.goTo('issues'), false, 'and the page stays until the answer is here');
  finish({ ok: true, code: 0, stdout: 'done', stderr: '', ms: 5 });
  await next();
  assert.ok(ui.find('.cli-out') && !ui.find('[data-mc="cli-run"]').hasAttribute('aria-busy'));
  assert.ok(ui.all('.cli-form input').every((el) => !el.inert));
  ui.panel.close();
});

test('the result comes into sight and takes the focus, unless the person has moved on', async () => {
  let finish;
  const ui = await mount({ cliRun: () => new Promise((resolve) => { finish = resolve; }) });
  const done = async () => { finish({ ok: true, code: 0, stdout: 'done', stderr: '', ms: 5 }); await next(); };
  await ui.open('issue');
  await ui.choose('issue list');
  ui.find('.cli-detail').scrollTop = 300;
  await ui.tap('[data-mc="cli-run"]');
  await done();
  assert.equal(name(ui.at()), 'cli-out');
  assert.equal(ui.find('.cli-detail').scrollTop, 0);
  // The line can be read while the command runs.
  ui.find('.cli-detail').scrollTop = 300;
  await ui.tap('[data-mc="cli-run"]');
  ui.find('[data-cli-line]').focus();
  await done();
  assert.equal(name(ui.at()), 'cli-line', 'it stays where it is now');
  assert.equal(ui.find('.cli-detail').scrollTop, 0, 'the result is in sight all the same');
  // Outside of the panel somebody else is at work.
  const desk = ui.doc.createElement('button');
  ui.doc.body.append(desk);
  await ui.tap('[data-mc="cli-run"]');
  desk.focus();
  await done();
  assert.ok(ui.at() === desk);
  ui.panel.close();
});

test('a command that fails, and a request that does, say so and leave the form as it is', async () => {
  const ui = await mount({ cliRun: { code: 1, stdout: '', stderr: 'Error: no such status', ms: 5 } });
  await ui.open('issue');
  await ui.choose('issue list');
  ui.type('status', 'odd');
  await ui.tap('[data-mc="cli-run"]');
  assert.match(ui.find('.cli-out').textContent, /退出码 1.*Error: no such status/);
  ui.routes.cliRun = { ok: false, error: 'TIMEOUT' };
  await ui.tap('[data-mc="cli-run"]');
  assert.match(ui.root.textContent, /等待超时，请稍后再试。/);
  assert.deepEqual([ui.find('[data-flag="status"]').value, ui.at().dataset.mc], ['odd', 'cli-run']);
  ui.routes.cliRun = { ok: false, error: 'LINE_TOO_LONG' };
  await ui.tap('[data-mc="cli-run"]');
  assert.match(ui.root.textContent, /内容太长，这台 Windows 电脑一次传不过去/);
  // The service may judge a command more strictly than its help.
  ui.routes.cliRun = (p) => (p.confirmed ? { ok: true, code: 0, stdout: 'done', stderr: '', ms: 5 } : { ok: false, error: 'CONFIRM_REQUIRED' });
  await ui.tap('[data-mc="cli-run"]');
  await ui.tap('[data-mc="cli-run-confirm"]');
  assert.equal(ui.asked('cliRun').at(-1).confirmed, true);
  assert.match(ui.find('.cli-out').textContent, /done/);
  // A change without an answer may have been made. It is not one press away from being made again.
  ui.routes.cliRun = { ok: false, error: 'RUN_UNCERTAIN' };
  await ui.choose('issue status');
  ui.type('0', 'DEMO-2');
  ui.type('1', 'done');
  await ui.tap('[data-mc="cli-run"]');
  await ui.tap('[data-mc="cli-run-confirm"]');
  assert.match(ui.root.textContent, /可能已经执行了/);
  assert.deepEqual([ui.find('.cli-confirm'), ui.line(), ui.at().dataset.mc], [null, 'multica issue status DEMO-2 done', 'cli-run']);
  ui.panel.close();
});

test('a command that does not run here has no way to run it, not even by a key', async () => {
  const ui = await mount();
  await ui.open('daemon');
  await ui.choose('daemon start');
  assert.deepEqual([ui.find('[data-mc="cli-run"]'), ui.find('.cli-foot .cli-why').textContent], [null, '它管理这台电脑上的后台程序，请在终端里运行。']);
  assert.equal(ui.line(), 'multica daemon start');
  ui.panel.runCli();
  ui.panel.runCli(true);
  await next();
  assert.equal(ui.asked('cliRun').length, 0);
  ui.panel.close();
});

// ── From the list ──

test('a command that needs nothing opens and runs with one press on its row', async () => {
  const ui = await mount();
  await ui.open('issue');
  await ui.tap('[data-mc="cli-now"][data-path="issue list"]');
  assert.deepEqual(ui.requests.slice(-2), [['cliHelp', { connectionId: 'a', path: 'issue list' }], ['cliRun', { connectionId: 'a', path: 'issue list', args: [], flags: {} }]]);
  assert.deepEqual([ui.find('.cli-path').textContent, ui.at()?.dataset?.key], ['issue list', 'cli-out'], 'the command is on show, with the focus on its result');
  await ui.tap('[data-mc="cli-now"][data-path="version"]');
  await ui.tap('[data-mc="cli-now"][data-path="issue list"]');
  assert.deepEqual([ui.asked('cliHelp').length, ui.asked('cliRun').length], [2, 3], 'its help is not read twice');
  // Values that stand in its form run along: it is what the bar shows.
  ui.type('status', 'todo');
  await ui.tap('[data-mc="cli-now"][data-path="issue list"]');
  assert.deepEqual(ui.asked('cliRun').at(-1).flags, { status: 'todo' });
  ui.panel.close();
});

test('a row never runs more than the help of its command allows', async () => {
  const ui = await mount({ cliHelp: (p) => ({ ok: true, path: p.path, usage: '', flags: [], args: p.path === 'version' ? [{ name: 'part', required: true }] : [], kind: p.path === 'issue list' ? 'change' : 'read' }) });
  await ui.open('issue');
  await ui.tap('[data-mc="cli-now"][data-path="issue list"]');
  assert.ok(ui.find('.cli-confirm'), 'one that may change something after all is asked about');
  await ui.tap('[data-mc="cli-now"][data-path="version"]');
  assert.deepEqual([ui.at().dataset.field, ui.find('[data-mc="cli-need"]').textContent], ['cli-arg', '还需填写 <part>'], 'one that needs something after all is filled in first');
  ui.routes.cliHelp = { ok: false, error: 'TIMEOUT' };
  ui.panel.cli.view.help = {};
  await ui.tap('[data-mc="cli-now"][data-path="issue list"]');
  assert.ok(ui.find('[data-mc="cli-help-retry"]'));
  assert.equal(ui.asked('cliRun').length, 0);
  ui.panel.close();
});

test('a help page that could not be read is read again with its button, and after a new scan by itself', async () => {
  const ui = await mount({ cliHelp: { ok: false, error: 'TIMEOUT' } });
  await ui.open('issue');
  await ui.choose('issue list');
  assert.ok(ui.find('[data-mc="cli-help-retry"]'));
  ui.routes.cliHelp = { path: 'issue list', args: [], flags: [], kind: 'read' };
  await ui.tap('[data-mc="cli-help-retry"]');
  assert.ok(ui.find('.cli-form'));
  await ui.tap('.mc-listfoot [data-mc="cli-rescan"]');
  assert.deepEqual([ui.asked('cliScan').length, ui.asked('cliHelp').length], [2, 3]);
  assert.ok(ui.find('.cli-form'), 'the command on show has its form back');
  // Out of sight it waits until the commands are on show.
  await ui.tap('[data-mc="cli-tab"][data-tab="features"]');
  await ui.tap('.cli-act [data-mc="cli-rescan"]');
  assert.equal(ui.asked('cliHelp').length, 3);
  await ui.tap('[data-mc="cli-tab"][data-tab="commands"]');
  assert.equal(ui.asked('cliHelp').length, 4);
  ui.panel.close();
});

test('a help page nobody waited for is read when it is asked for again, or when the person comes back', async () => {
  const ui = await mount({ cliHelp: () => new Promise(() => {}) });
  await ui.open('issue');
  await ui.choose('issue list');
  assert.match(ui.find('.cli-wait').textContent, /正在读取用法/);
  assert.equal(ui.panel.back(), true, 'Esc stops the wait');
  assert.equal(ui.find('.cli-wait'), null, 'and nothing goes on loading');
  assert.match(ui.find('.cli-alert').textContent, /已停止等待/);
  assert.equal(ui.at().dataset.mc, 'cli-help-retry');
  await ui.tap('[data-mc="cli-help-retry"]');
  ui.panel.goTo('issues');
  ui.routes.cliHelp = { path: 'issue list', args: [], flags: [], kind: 'read' };
  ui.panel.goTo('cli');
  await next();
  assert.ok(ui.find('.cli-form'), 'left while it was being read, it is read on the way back');
  assert.equal(ui.asked('cliHelp').length, 3);
  ui.panel.goTo('issues');
  ui.panel.goTo('cli');
  await next();
  assert.equal(ui.asked('cliHelp').length, 3, 'once');
  ui.panel.close();
});

// ── One column at a time ──

test('a narrow window shows the list or the command, and gives the list back where it was left', async (t) => {
  const ui = narrow(await mount(), t);
  await ui.open('issue');
  assert.ok(ui.find('.cli-tree').shows && !ui.find('.mc-detail').shows, 'it begins with the list');
  ui.find('.cli-tree').scrollTop = 420;
  await ui.choose('issue list');
  assert.ok(!ui.find('.cli-tree').shows && ui.find('.cli-foot').shows, 'the command covers it');
  assert.equal(name(ui.at()), 'cli-path', 'its name has the focus, also after its help came');
  ui.type('status', 'todo');
  await ui.tap('[data-mc="cli-back"]');
  assert.ok(ui.find('.cli-tree').shows && !ui.find('.mc-detail').shows);
  assert.deepEqual([ui.find('.cli-tree').scrollTop, ui.at().dataset.mc, ui.at().dataset.path], [420, 'cli-node', 'issue list']);
  await ui.choose('issue list');
  assert.equal(ui.find('[data-flag="status"]').value, 'todo', 'and the command is as it was left too');
  assert.equal(ui.panel.back(), true, 'Esc goes the same way');
  assert.ok(ui.find('.cli-tree').shows);
  assert.equal(ui.panel.back(), false, 'and from the list out of the page');
  // An open question takes Esc first. The way back goes to the list at once, and nothing is asked there any more.
  await ui.choose('issue status');
  ui.type('0', 'DEMO-2');
  ui.type('1', 'done');
  await ui.tap('[data-mc="cli-run"]');
  await ui.tap('[data-mc="cli-back"]');
  assert.ok(ui.find('.cli-tree').shows);
  await ui.choose('issue status');
  assert.deepEqual([ui.find('.cli-confirm'), ui.line()], [null, 'multica issue status DEMO-2 done']);
  // What was said about the command does not stay over the list.
  ui.routes.cliRun = { ok: false, error: 'TIMEOUT' };
  await ui.tap('[data-mc="cli-run"]');
  await ui.tap('[data-mc="cli-run-confirm"]');
  assert.match(ui.root.textContent, /等待超时，请稍后再试。/);
  await ui.tap('[data-mc="cli-back"]');
  assert.doesNotMatch(ui.root.textContent, /等待超时，请稍后再试。/);
  ui.panel.close();
});

test('the commands found begin at the first one, and afterwards the list is where it was left', async () => {
  const ui = await mount(), top = () => ui.find('.cli-tree').scrollTop;
  const search = (words) => { const el = ui.find('[data-field="cli-query"]'); el.focus(); el.select(); ui.put(el, words); };
  await ui.open('issue');
  for (const end of [() => search(''), () => ui.tap('[data-mc="cli-clear-query"]')]) {
    ui.find('.cli-tree').scrollTop = 420;
    search('issue');
    assert.equal(top(), 0);
    ui.find('.cli-tree').scrollTop = 70;
    search('status');
    assert.equal(top(), 0, 'other words, another beginning');
    ui.find('.cli-tree').scrollTop = 30;
    await end();
    assert.equal(top(), 420);
  }
  ui.panel.close();
});

test('so do the features, also in a search that begins after one of the commands was looked at', async () => {
  const features = [{ key: 'mine', group: 'read', ok: true, uses: ['issue list'], missing: [] }, { key: 'search', group: 'read', ok: true, uses: ['issue find'], missing: [] }];
  const ui = await mount({ cliScan: scan({ features }) }), page = () => ui.find('.cli-feat');
  const search = (words) => { const el = ui.find('[data-field="cli-query"]'); el.focus(); el.select(); ui.put(el, words); };
  await ui.open();
  await ui.tap('[data-mc="cli-tab"][data-tab="features"]');
  page().scrollTop = 200;
  search('issue');
  assert.equal(page().scrollTop, 0);
  page().scrollTop = 30;
  search('');
  assert.equal(page().scrollTop, 200);
  search('issue');
  page().scrollTop = 30;
  await ui.tap('.cli-cmd');
  await ui.tap('[data-mc="cli-tab"][data-tab="features"]');
  assert.equal(page().scrollTop, 200, 'the search ended with it');
  search('issue');
  assert.equal(page().scrollTop, 0);
  ui.panel.close();
});

test('in a narrow window the entry of the page leads from a command to the list, and another page and back to the command', async (t) => {
  const ui = narrow(await mount(), t);
  await ui.open('issue');
  await ui.choose('issue find');
  ui.panel.goTo('issues');
  ui.panel.goTo('cli');
  assert.ok(ui.find('.cli-foot').shows, 'every page is found as it was left');
  assert.equal(name(ui.at()), 'cli-path');
  ui.panel.goTo('cli');
  assert.ok(ui.find('.cli-tree').shows, 'pressed on its own page it goes back to the list');
  ui.panel.close();
});

test('a wide window has both at once, where the way back leads nowhere', async () => {
  const ui = await mount();
  await ui.open('issue');
  await ui.choose('issue list');
  assert.ok(ui.find('.cli-tree').shows && ui.find('.cli-foot').shows);
  assert.equal(name(ui.at()), 'issue list', 'the focus stays in the list, to go on from there');
  assert.equal(ui.panel.back(), false);
  ui.panel.goTo('cli');
  assert.equal(ui.find('.cli-path').textContent, 'issue list', 'and the entry of the page changes nothing');
  ui.panel.close();
});

test('opened from a record with its ID, a command leads back there, in a wide window as well', async (t) => {
  for (const size of ['wide', 'narrow']) {
    const ui = size === 'wide' ? await mount() : narrow(await mount(), t), opened = [];
    ui.panel.areas.open = (...to) => { opened.push(to); ui.panel.page = 'area'; return true; };
    ui.panel.areas.renew = () => {};
    ui.panel.openCommand('issue find', ['DEMO-2'], ['agents', 'r1', '[data-i="3"]']);
    await next();
    await next();
    assert.deepEqual([ui.find('.cli-path').textContent, ui.line(), name(ui.at())], ['issue find', 'multica issue find DEMO-2', size === 'wide' ? 'commands' : 'cli-path'], size);
    assert.equal(seen(ui), 'issue find', 'its row is in sight, as far as the list is');
    ui.type('limit', '5');
    const back = ui.find('[data-mc="cli-back"]');
    assert.deepEqual([back.getAttribute('aria-label'), back.classList.contains('mc-back-on')], ['返回', true]);
    await ui.tap('[data-mc="cli-back"]');
    assert.deepEqual(opened, [['agents', 'r1', '[data-i="3"]']], size);
    // Opened again for another record it has nothing left of the first one.
    ui.panel.page = 'issues';
    ui.panel.openCommand('issue find', ['DEMO-3'], ['agents', 'r2', '']);
    await next();
    assert.equal(ui.line(), 'multica issue find DEMO-3');
    assert.equal(ui.panel.back(), true, 'Esc goes the same way');
    assert.equal(opened.length, 2);
    if (size === 'narrow') {
      // Once the person went to the list instead, it is where the next command leads back to.
      ui.panel.page = 'issues';
      ui.panel.openCommand('issue find', ['DEMO-3'], ['agents', 'r2', '']);
      ui.panel.goTo('cli');
      await ui.choose('issue list');
      await ui.tap('[data-mc="cli-back"]');
      assert.deepEqual([ui.panel.page, ui.find('.cli-tree').shows, opened.length], ['cli', true, 2]);
    }
    ui.panel.close();
  }
});

test('opened from an issue, a command leads back to the issue, whatever is asked at that moment', async (t) => {
  for (const size of ['wide', 'narrow']) {
    const ui = size === 'wide' ? await mount() : narrow(await mount(), t);
    const open = async () => { ui.panel.openCommand('issue status', ['DEMO-2', 'done'], null, '[data-mc="more"]'); await next(); await next(); };
    await open();
    const back = ui.find('[data-mc="cli-back"]');
    assert.deepEqual([ui.line(), back.getAttribute('aria-label'), back.classList.contains('mc-back-on')], ['multica issue status DEMO-2 done', '返回', true], size);
    await ui.tap('[data-mc="cli-run"]');
    await ui.tap('[data-mc="cli-back"]');
    assert.deepEqual([ui.panel.page, ui.at().dataset.mc], ['issues', 'more'], size);
    await open();
    assert.equal(ui.panel.back(), true, 'Esc goes the same way');
    assert.equal(ui.panel.page, 'issues', size);
    // Opened by its own entry the page has the command as it was, and the list is where it leads back to.
    ui.panel.goTo('cli');
    assert.deepEqual([ui.line(), ui.find('[data-mc="cli-back"]').getAttribute('aria-label')], ['multica issue status DEMO-2 done', '返回列表'], size);
    if (size === 'narrow') {
      await ui.tap('[data-mc="cli-back"]');
      assert.deepEqual([ui.panel.page, ui.find('.cli-tree').shows], ['cli', true]);
    }
    assert.equal(ui.asked('cliRun').length, 0);
    ui.panel.close();
  }
});

test('opened from a record before the program was ever scanned, the page waits for the scan and then has the command', async () => {
  let finish;
  const ui = await mount({ cliScan: () => new Promise((resolve) => { finish = resolve; }) });
  ui.panel.openCommand('issue find', ['DEMO-2'], ['agents', 'r1', '']);
  assert.equal(ui.find('.mc-cli').getAttribute('aria-busy'), 'true', 'the wait stands over the page that is there');
  await next();
  finish(scan());
  await next();
  await next();
  assert.deepEqual([ui.find('.cli-path').textContent, ui.line(), ui.find('[data-mc="cli-back"]').getAttribute('aria-label')], ['issue find', 'multica issue find DEMO-2', '返回']);
  assert.deepEqual([ui.asked('cliScan').length, ui.asked('cliHelp').length, seen(ui)], [1, 1, 'issue find']);
  ui.panel.close();
});

// ── Keys ──

test('Enter in a field does what the button of the bar does, and held down it answers no question', async () => {
  const ui = await mount();
  await ui.open('issue');
  await ui.choose('issue find');
  ui.type('0', '');
  ui.press('Enter');
  assert.deepEqual([ui.at().dataset.field, ui.asked('cliRun').length], ['cli-arg', 0], 'what is missing keeps the focus');
  ui.type('0', 'scroll');
  ui.press('Enter', { repeat: true });
  assert.equal(ui.asked('cliRun').length, 0, 'one press runs it, not a key held down');
  ui.press('Enter');
  await next();
  assert.deepEqual(ui.asked('cliRun'), [{ connectionId: 'a', path: 'issue find', args: ['scroll'], flags: {} }]);
  // ⌘↵ does the same. It waits for what is being read in the background, as a press of the button does.
  let read;
  ui.routes.directory = () => new Promise((resolve) => { read = resolve; });
  ui.panel.run('directory', { connectionId: 'a' }, () => {}, undefined, { quiet: true });
  ui.type('0', 'menu');
  ui.press('Enter', { meta: true });
  assert.equal(ui.asked('cliRun').length, 1);
  read({ ok: true });
  await next();
  await next();
  assert.deepEqual(ui.asked('cliRun').slice(1).map((p) => p.args), [['menu']]);
  await ui.choose('issue status');
  ui.type('0', 'DEMO-2');
  ui.type('1', 'done');
  ui.press('Enter');
  assert.equal(ui.at().dataset.mc, 'cli-run-confirm');
  ui.press('Enter', { repeat: true });
  await next();
  assert.equal(ui.asked('cliRun').length, 2, 'the key was not let go of');
  ui.press('Enter');
  await next();
  assert.equal(ui.asked('cliRun').at(-1).confirmed, true);
  ui.panel.close();
});

test('the arrow keys go along the list from the search on, open a group and close it', async () => {
  const ui = await mount();
  await ui.open();
  const field = () => ui.find('[data-field="cli-query"]');
  ui.press('k', { meta: true });
  assert.ok(ui.at() === field(), '⌘K finds the search');
  ui.press('ArrowDown');
  assert.equal(name(ui.at()), 'issue');
  ui.press('ArrowRight');
  assert.deepEqual([name(ui.at()), ui.node('issue list') !== null], ['issue', true]);
  ui.press('ArrowRight');
  assert.equal(name(ui.at()), 'issue find', 'into it');
  ui.press('End');
  assert.equal(name(ui.at()), 'version');
  ui.press('ArrowDown');
  assert.equal(name(ui.at()), 'version');
  ui.press('Home');
  ui.press('ArrowDown');
  ui.press('ArrowDown');
  assert.equal(name(ui.at()), 'issue list');
  ui.press('ArrowLeft');
  assert.equal(name(ui.at()), 'issue', 'out of it');
  ui.press('ArrowLeft');
  assert.equal(ui.node('issue list'), null);
  ui.press('ArrowUp');
  assert.equal(name(ui.at()), 'issue');
  // The commands on the page of a group are buttons of their own: a key does there what a click does.
  await ui.choose('issue');
  ui.find('.cli-sub[data-path="issue list"]').focus();
  ui.press('Enter');
  await next();
  assert.equal(ui.find('.cli-path').textContent, 'issue list');
  // Enter in the search goes to the first of what was found.
  field().focus();
  ui.put(field(), 'status');
  ui.press('Enter');
  assert.equal(name(ui.at()), 'issue');
  ui.panel.close();
});

// ── The bar of the window ──

test('the tabs and the search stand in the bar of the window, with what the extensions have there instead on theirs', async () => {
  const extensions = { items: [{ key: 'notes', on: true, source: '~/notes.multica.json', settings: {}, programs: {},
    ext: { key: 'notes', name: 'Notes', version: '1.0.0', author: '', about: '', programs: [], settings: [], values: [], cards: [], buttons: [] } }], offers: [] };
  const ui = await mount({ extensions });
  await ui.open();
  const tabs = () => ui.bar.querySelectorAll('[data-mc="cli-tab"]').map((el) => [el.dataset.tab, el.getAttribute('aria-pressed')]);
  assert.deepEqual(tabs(), [['features', 'false'], ['commands', 'true'], ['extensions', 'false']]);
  const field = () => ui.bar.querySelector('[data-field="cli-query"]');
  field().focus();
  ui.put(field(), 'status');
  assert.deepEqual([ui.at() === field(), field().value, ui.all('.cli-node').map((el) => el.dataset.path)], [true, 'status', ['issue', 'issue status']]);
  assert.equal(ui.bar.querySelector('[data-mc="cli-clear-query"]').hidden, false);
  await ui.tap('[data-mc="cli-clear-query"]');
  assert.deepEqual([ui.at() === field(), field().value, ui.all('.cli-node').length], [true, '', 3]);
  await ui.tap('[data-mc="cli-tab"][data-tab="extensions"]');
  assert.deepEqual([field(), ui.bar.querySelectorAll('[data-mc="extm-add"]').length], [null, 1]);
  assert.ok(ui.at() === ui.bar.querySelector('[data-tab="extensions"]'), 'the tab that was pressed has the focus');
  await ui.tap('.mc-bar [data-mc="extm-add"]');
  assert.equal(ui.panel.extensionTab.view.adding, true);
  // What the pages of the program are may come later, and draws the bar anew.
  ui.bar.querySelector('[data-tab="extensions"]').focus();
  ui.panel.renderBar();
  assert.equal(name(ui.at()), 'extensions', 'the focus stays on the tab');
  await ui.tap('[data-mc="cli-tab"][data-tab="commands"]');
  assert.ok(field());
  ui.panel.close();
});

for (const [where, look] of [['in its box', {}], ['in the bar', { field: true }]]) {
  test(`what is searched for ${where} is not hidden behind a command, which is there again afterwards`, async (t) => {
    const ui = narrow(await mount(), t, look), { panel } = ui, tree = () => ui.find('.cli-tree'), command = () => ui.find('.cli-detail');
    await ui.open('issue');
    const { field } = panel.finder, type = (words) => { field.focus(); field.select(); ui.put(field, words); };
    const seen = () => [tree().shows, command().shows && command().scrollTop, ui.find('.cli-path').textContent, field.value];
    tree().scrollTop = 30;
    await ui.choose('issue list');
    command().scrollTop = 40;
    const ends = [['by Escape', () => panel.back()], ['by its button', async () => { await ui.tap('[data-mc="cli-clear-query"]'); panel.back(); }], ['emptied by hand', () => { type(''); panel.back(); }]];
    for (const [way, end] of ends) {
      type('statu');
      assert.deepEqual([...seen(), tree().scrollTop], [true, false, 'issue list', 'statu', 0], way);
      type('status');
      assert.deepEqual([ui.at() === field, field.value], [true, 'status']);
      await end();
      assert.deepEqual([seen(), panel.finder.on], [[false, 40, 'issue list', ''], false], way);
    }
    type('status');
    type('');
    assert.equal(tree().shows, !look.field, 'without a box the command is there as soon as the words are gone');
    type('status');
    await ui.tap('[data-mc="cli-node"][data-path="issue status"]');
    assert.deepEqual(seen(), [false, 0, 'issue status', 'status'], 'one that was found takes its place');
    type('');
    panel.back();
    await ui.tap('[data-mc="cli-back"]');
    assert.deepEqual([tree().shows, tree().scrollTop], [true, 30], 'and the list is where it was left');
    assert.ok([...panel.late.keys()].every((el) => el.isConnected), 'nothing is kept of what was drawn before');
    panel.close();
  });
}

test('what is searched for beside the news is found in the list, in front of a command that was open there', async (t) => {
  const changes = { from: '2.5.0', to: '2.6.1', added: [{ path: 'issue find', kind: 'read', place: 'issues' }], changed: [], removed: [] };
  const ui = narrow(await mount({ cliScan: scan({ changes }) }), t, { field: true }), { panel } = ui;
  await ui.open('issue');
  await ui.choose('issue list');
  await ui.tap('[data-mc="cli-tab"][data-tab="news"]');
  assert.ok(ui.find('.cli-news').shows);
  const { field } = panel.finder;
  field.focus();
  ui.put(field, 'status');
  assert.deepEqual([ui.find('.cli-tree').shows, ui.find('.cli-path').textContent, field.value], [true, 'issue list', 'status']);
  panel.back();
  assert.deepEqual([ui.find('.cli-tree').shows, ui.find('.cli-detail').shows], [false, true]);
  panel.close();
});
