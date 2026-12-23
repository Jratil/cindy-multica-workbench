// Synthetic responses only. Drive the same markup and event delegation used by the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage } from '../../helpers/minidom.js';
import { framed } from './framed.js';

// A CLI that cannot list people: no @, pickers or background name reads.
const caps = { list: true, browse: true, search: true, get: true, comments: true, directory: false };
const first = { id: 'a', name: 'Island', workspace: 'Coast', user: 'Lee', api: 'https://api.test', web: 'https://board.test', profile: 'island', capabilities: caps };
const second = { ...first, name: 'Forest', id: 'b', user: 'Kai' };
const issue = { id: 'i', key: 'DEMO-2', title: 'Round hikes', mine: true, project: 'Web', status: 'Open', priority: 'High' };
const other = { ...issue, id: 'j', key: 'DEMO-3', project: 'Hike', status: 'In_Review', priority: 'Low', title: 'Ticket', mine: false };
const binding = { id: 'b1', alias: 'Hike', taskId: 'desk-1', project: 'Outer' };
const targets = { projects: [{ id: 'target-p', label: 'Project' }], tasks: [{ id: 'target-t', label: 'Task', project: 'Project' }] };
const state = { enabled: true, active: 'a', connections: [first], bindings: [], areas: [] };
const linked = { ...state, bindings: [binding], binding };
const candidate = { name: first.name, web: first.web, api: first.api, profile: first.profile, probeId: 'named-handle' };
const defaultCandidate = { ...candidate, name: second.name, profile: null, probeId: 'default-handle' };
const detected = {
  pickId: 'folder-handle', file: 'multica', candidates: [candidate], version: '1.2.3', fingerprint: 'a'.repeat(64),
  capabilities: caps, extraCommands: 3, missing: ['issue list --fields'],
};
const freshPage = ['list', { connectionId: first.id, offset: 0 }];
const searched = (query, more = {}) => ['search', { connectionId: first.id, query, closed: true, preferCache: true, ...more }];
const assignedPage = ['list', { ...freshPage[1], preferCache: true }];
const next = () => new Promise(resolve => setImmediate(resolve));

async function mount(answers = {}, options = {}) {
  const page = openPage();
  const { doc, click, put, fire } = page;
  const requests = [], changes = []; // the desks linked each time the frame was told of a change
  const routes = { state, targets, list: { items: [], hasMore: false }, areaInfo: { areas: [] }, ...answers };
  const { root, panel } = framed(doc, {
    changed: () => changes.push(panel.links.map(b => b.taskId)),
    request: async (op, payload) => {
      // Which areas the program has and what the extensions have for an issue is asked besides; this list is the board's own requests.
      if (!['extensionIssue', 'areaInfo'].includes(op)) requests.push([op, payload]);
      const response = routes[op], answer = typeof response === 'function' ? await response(payload) : response ? { ok: true, ...response } : { ok: false, error: 'UNSUPPORTED' };
      // A state always names the connections and the links, as the service's does.
      return answer?.enabled ? { active: '', connections: [], bindings: [], ...answer } : answer;
    },
    ...options,
  });
  const find = s => root.querySelector(s);
  const field = name => find(`[data-field="${name}"]`);
  const btn = (name, i) => find(`[data-mc="${name}"]` + (i === undefined ? '' : `[data-i="${i}"]`));
  const tap = async (name, i) => {
    const el = btn(name, i);
    assert.ok(el, `missing ${name}`);
    click(el);
    await next();
  };
  const fill = (name, value) => {
    const el = field(name);
    assert.ok(el, name);
    el.focus();
    el.select();
    put(el, value);
  };
  const choose = async (name, value) => {
    const el = field(name);
    el.focus();
    el.value = String(value);
    fire(el, 'change');
    await next();
  };
  // Connection settings, manual entry, refresh and the command page sit behind the top bar's ⋯ menu.
  const menu = async (name, opener = 'more') => {
    if (!btn(name)) await tap(opener);
    await tap(name);
  };
  const keyed = (name, key) => find(`[data-mc="${name}"][data-key="${key}"]`);
  // Search runs from the top bar's field on Enter.
  const search = async (text) => {
    if (text !== undefined) fill('query', text);
    field('query').focus();
    page.press('Enter');
    await next();
  };
  await panel.open();
  await next();
  return { ...page, root, requests, changes, panel, find, field, btn, tap, fill, choose, routes, menu, keyed, search };
}

test('opening is idempotent and disabled means no CLI, targets, saved identities or stale replies', async () => {
  const ui = await mount({ state: { ...linked, enabled: false }, toggle: state });
  const { root, requests, changes, panel, tap, btn, menu } = ui;
  await panel.open();
  panel.update();
  assert.ok(btn('enable'));
  assert.ok(!btn('more'), 'a closed board has no menu');
  assert.doesNotMatch(root.textContent, /Island|Hike|Coast/);
  assert.deepEqual(requests, [['state', {}]]);
  assert.deepEqual(changes, [[]], 'no link of a closed board');
  await tap('enable');
  await menu('settings');
  ui.routes.toggle = { enabled: false };
  await tap('disable');
  assert.deepEqual(requests, [['state', {}], ['toggle', { enabled: true }], assignedPage, ['toggle', { enabled: false }]]);
  assert.ok(btn('enable'));
  panel.close();
  assert.equal(root.children.map(el => el.innerHTML).join(''), '');
  panel.update();
  assert.equal(panel.back(), false);
});

test('first enable discovers locally, presents the complete destination, and waits for test and workspace confirmation', async () => {
  const ui = await mount({
    state: { enabled: false }, toggle: { enabled: true, connections: [] }, detect: detected,
    test: { user: 'Lee', workspaces: [{ id: 'w', name: 'Coast' }] }, save: state,
  });
  const { requests, tap, btn, root, field, choose, find, doc } = ui;
  assert.match(root.textContent, /自动查找/);
  assert.match(root.textContent, /不会自动登录或领任务/);
  await tap('enable');
  assert.deepEqual(requests, [['state', {}], ['toggle', { enabled: true }], ['detect', {}]]);
  assert.equal(doc.activeElement, find('.mc-title'));
  assert.match(root.textContent, /2 \/ 3/);
  for (const value of [first.name, first.web, first.api, first.profile, detected.fingerprint, detected.version, '--fields']) {
    assert.ok(root.textContent.includes(value));
  }
  assert.doesNotMatch(root.innerHTML, /named-handle|folder-handle/);
  assert.ok(btn('configure') && btn('test') && btn('manual'));
  assert.ok(!field('web') && !btn('save') && !btn('pick'));
  await tap('test');
  assert.deepEqual(requests.at(-1), ['test', { probeId: candidate.probeId }]);
  await tap('save');
  assert.equal(requests.length, 4);
  await choose('workspace', 0);
  await tap('save');
  assert.deepEqual(requests.slice(-2), [['save', { probeId: candidate.probeId, workspaceId: 'w' }], assignedPage]);
  assert.ok(btn('list'));
  assert.equal(ui.panel.setup, null);
  assert.equal(requests.length, 6);
});

test('visits and unsuccessful toggles do not scan, and an explicit search asks which executable before choosing a profile', async () => {
  const sources = [
    { id: 'source-handle-1', label: 'Multica', fingerprint: 'a'.repeat(64) },
    { id: 'source-handle-2', label: 'Homebrew', fingerprint: 'b'.repeat(64) },
  ];
  const ui = await mount({
    state: { enabled: false }, toggle: { ok: false, error: 'PERMISSION_DENIED' },
    detect: { sources }, test: { ok: false, error: 'ACTOR_CHANGED' },
  }, { lang: 'en' });
  const { tap, root, requests, routes, panel, btn, doc } = ui;
  await tap('enable');
  assert.ok(btn('enable'));
  routes.state = { enabled: true };
  panel.close();
  await panel.open();
  assert.deepEqual(requests.map(r => r[0]), ['state', 'toggle', 'state']);
  await tap('connect');
  assert.equal(requests.length, 4);
  assert.match(btn('source', 1).textContent, /Homebrew/);
  assert.match(btn('source', 1).textContent, /bbbbbbbb/);
  assert.doesNotMatch(root.innerHTML, /source-handle/);
  assert.ok(!btn('test') && btn('configure'));
  routes.detect = { ...detected, candidates: [candidate, defaultCandidate] };
  await tap('source', 1);
  assert.deepEqual(requests.at(-1), ['detect', { sourceId: sources[1].id }]);
  assert.ok(!btn('test') && !btn('save'));
  assert.match(btn('candidate', 0).textContent, /island/);
  assert.match(btn('candidate', 1).textContent, /CLI default/);
  assert.ok(btn('candidate', 1).textContent.includes(first.api));
  assert.ok(btn('candidate', 1).textContent.includes(first.web));
  assert.doesNotMatch(root.innerHTML, /null|named-handle|default-handle|folder-handle/);
  await tap('candidate', 0);
  await tap('back');
  assert.equal(doc.activeElement, btn('candidate', 0));
  await tap('candidate', 1);
  assert.equal(requests.length, 5);
  assert.match(root.textContent, /CLI default/);
  await tap('test');
  assert.deepEqual(requests.slice(3), [
    ['detect', {}], ['detect', { sourceId: sources[1].id }], ['test', { probeId: defaultCandidate.probeId }],
  ]);
  assert.match(root.textContent, /Account changed/);
  assert.ok(!btn('save') && btn('test'));
});

test('a partial scan preserves the executable and known origins, and an empty named profile never selects the default', async () => {
  const ui = await mount({
    state: { enabled: true }, detect: { ...detected, candidates: [{ ...candidate, api: '', probeId: undefined }] },
    probe: { ...detected, probeId: 'new-probe' },
  });
  const { tap, btn, requests, field, fill, root, doc } = ui;
  await tap('connect');
  assert.equal(doc.activeElement, field('api'));
  assert.equal(field('name').value, candidate.name);
  assert.equal(field('web').value, candidate.web);
  assert.equal(field('profile').value, first.profile);
  fill('profile', '');
  assert.equal(btn('default-profile').hasAttribute('checked'), false);
  assert.equal(btn('test'), null);
  assert.match(root.textContent, /补全/);
  fill('api', first.api);
  await tap('probe');
  assert.equal(requests.length, 2);
  assert.equal(doc.activeElement, field('profile'));
  fill('profile', first.profile);
  await tap('default-profile');
  assert.ok(btn('default-profile').hasAttribute('checked'));
  assert.equal(field('profile'), null);
  await tap('default-profile');
  assert.equal(field('profile').value, first.profile);
  await tap('default-profile');
  await tap('probe');
  assert.deepEqual(requests.slice(2), [
    ['probe', { pickId: detected.pickId, name: first.name, web: first.web, api: first.api, profile: null }],
  ]);
  assert.match(root.textContent, /CLI 默认配置/);
  assert.ok(btn('test'));
});

test('an interrupted search revokes its visit once, ignores late replies, and never retries a declined native confirmation', async () => {
  let finish, revoked = 0;
  const ui = await mount({
    state: { enabled: false }, toggle: { enabled: true },
    detect: () => new Promise(resolve => { finish = resolve; }),
  }, { invalidateRead: () => { revoked++; } });
  const { tap, panel, root, requests, routes, doc, btn } = ui;
  await tap('enable');
  assert.equal(doc.activeElement, btn('stop'));
  assert.match(root.textContent, /正在查找/);
  await tap('stop');
  assert.equal(revoked, 1);
  assert.equal(doc.activeElement, btn('connect'));
  assert.equal(panel.setup, null);
  finish({ ok: true, ...detected });
  await next();
  assert.equal(btn('test'), null);
  await tap('connect');
  assert.equal(panel.back(), true);
  assert.equal(revoked, 2);
  finish({ ok: true, ...detected });
  await next();
  routes.detect = { ok: false, error: 'CANCELLED' };
  await tap('connect');
  assert.match(root.textContent, /已停止查找/);
  assert.ok(btn('configure') && btn('manual') && !btn('test'));
  await ui.menu('settings');
  await tap('issues');
  panel.update();
  assert.deepEqual(requests.map(r => r[0]), ['state', 'toggle', 'detect', 'detect', 'detect']);
  assert.equal(revoked, 2);
  await tap('manual');
  assert.equal(requests.at(-1)[0], 'targets');
});

test('a scan ending after the panel closes cannot populate the next visit or affect an existing connection', async () => {
  let finish;
  const ui = await mount({ detect: () => new Promise(resolve => { finish = resolve; }) });
  const { tap, panel, btn, requests, routes, menu } = ui;
  await menu('settings');
  await tap('connect');
  panel.close();
  await panel.open();
  finish({ ok: true, ...detected });
  await next();
  assert.ok(btn('list') && !btn('test'));
  assert.deepEqual(requests, [['state', {}], assignedPage, ['detect', {}], ['state', {}], assignedPage]);
  routes.detect = { ...detected, candidates: [defaultCandidate, candidate] };
  await menu('settings');
  await tap('connect');
  await tap('candidate', 1);
  await tap('back');
  await tap('back');
  assert.equal(panel.setup, null);
  assert.equal(panel.active.id, first.id);
  assert.ok(btn('disable'));
  routes.toggle = { enabled: false };
  await tap('disable');
  assert.doesNotMatch(ui.root.textContent, /Island|Forest|board\.test|默认配置/);
  routes.toggle = state;
  await tap('enable');
  assert.deepEqual(requests.slice(5), [['detect', {}], ['toggle', { enabled: false }], ['toggle', { enabled: true }], assignedPage]);
  assert.ok(btn('list') && !btn('test'));
});

test('missing program, missing settings and failed discovery allow explicit setup or a separate local task', async () => {
  const ui = await mount({ state: { enabled: true }, detect: { reason: 'NOT_FOUND', candidates: [] } });
  const { tap, requests, routes, panel, btn, field, root } = ui;
  await tap('connect');
  assert.match(root.textContent, /未找到本机/);
  assert.ok(btn('pick') && field('name') && btn('manual') && !btn('test'));
  routes.detect = { ...detected, candidates: [] };
  await tap('connect');
  assert.match(root.textContent, /已找到程序/);
  assert.equal(panel.setup.pickId, detected.pickId);
  assert.ok(!btn('default-profile').hasAttribute('checked'));
  routes.detect = { ok: false, error: '/private/program failed' };
  await tap('connect');
  assert.doesNotMatch(root.innerHTML, /private|folder-handle/);
  assert.equal(panel.setup.pickId, undefined);
  assert.match(root.textContent, /未能完成/);
  await tap('manual');
  assert.equal(panel.setup, null);
  assert.ok(field('alias') && !field('profile'));
  await tap('back');
  assert.equal(ui.doc.activeElement, btn('manual'));
  assert.deepEqual(requests.map(r => r[0]), ['state', 'detect', 'detect', 'detect', 'targets']);
});

test('same-origin choices distinguish the default from named profiles, and manual edits require a new probe', async () => {
  const same = { ...candidate, profile: null, probeId: defaultCandidate.probeId };
  const ui = await mount({
    state: { enabled: true }, detect: { ...detected, candidates: [same, candidate, { ...candidate, profile: 'team' }] },
    probe: { ...detected, probeId: 'edited-probe' }, test: { user: 'Kai', workspaces: [] },
  });
  const { tap, btn, requests, field, fill, panel } = ui;
  await tap('connect');
  assert.match(btn('candidate', 0).querySelector('b').textContent, /CLI 默认配置/);
  assert.equal(btn('candidate', 1).querySelector('b').textContent, candidate.profile);
  assert.equal(btn('candidate', 2).querySelector('b').textContent, 'team');
  await tap('candidate', 0);
  await tap('configure');
  assert.ok(btn('default-profile').hasAttribute('checked'));
  assert.equal(field('name').value, candidate.name);
  assert.equal(field('web').value, candidate.web);
  assert.equal(field('api').value, candidate.api);
  assert.ok(!btn('test') && !panel.setup.probe && !panel.setup.choices);
  fill('name', 'Other');
  await tap('probe');
  await tap('test');
  assert.deepEqual(requests.slice(2), [
    ['probe', { name: 'Other', api: first.api, web: first.web, profile: null, pickId: detected.pickId }],
    ['test', { probeId: 'edited-probe' }],
  ]);
  assert.ok(!btn('save'));
});

test('rechecking saved profiles preserves the choice, requires a fresh directory and bypasses discovery', async () => {
  const ui = await mount({
    state: { ...state, connections: [{ ...first, profile: null }, { ...second, name: first.name }] },
    pick: { file: 'multica', pickId: 'new-folder' }, probe: { ...detected, probeId: 'probe' },
  });
  const { tap, btn, requests, field, root, doc } = ui;
  assert.match(field('connection').textContent, /CLI 默认配置/);
  assert.match(field('connection').textContent, /island/);
  await ui.menu('settings');
  assert.match(root.textContent, /CLI 默认配置/);
  await tap('recheck', 0);
  assert.ok(btn('default-profile').hasAttribute('checked'));
  assert.ok(!field('profile') && !btn('connect'));
  await tap('probe');
  assert.deepEqual(requests, [['state', {}], assignedPage]);
  await tap('pick');
  await tap('probe');
  assert.deepEqual(requests.slice(2), [
    ['pick', {}], ['probe', { pickId: 'new-folder', web: first.web, api: first.api, profile: null, name: first.name }],
  ]);
  await tap('back');
  await tap('back');
  assert.equal(doc.activeElement, btn('recheck', 0));
  await tap('recheck', 1);
  assert.equal(field('profile').value, first.profile);
  assert.equal(requests.length, 4);
});

test('replacing the detected executable discards its handles even when folder selection is cancelled', async () => {
  const ui = await mount({
    state: { enabled: true }, detect: detected, pick: { ok: false, error: 'CANCELLED' },
  });
  await ui.tap('connect');
  await ui.tap('configure');
  await ui.tap('pick');
  await ui.tap('probe');
  assert.ok(!ui.panel.setup.pickId && !ui.panel.setup.probe);
  assert.equal(ui.field('name').value, candidate.name);
  assert.match(ui.root.textContent, /请先选择 CLI/);
  assert.deepEqual(ui.requests, [['state', {}], ['detect', {}], ['pick', {}]]);
});

test('expired checks preserve visible settings but discard every candidate and do not switch profiles', async () => {
  const ui = await mount({
    state: { enabled: true }, detect: { ...detected, candidates: [candidate, defaultCandidate] },
    test: { ok: false, error: 'STALE' },
  });
  const { tap, panel, field, btn, requests, doc } = ui;
  await tap('connect');
  await tap('candidate', 1);
  await tap('test');
  assert.ok(doc.activeElement === btn('pick'), 'focus returns to the CLI picker after an expired check');
  assert.equal(field('name').value, defaultCandidate.name);
  assert.ok(btn('default-profile').hasAttribute('checked'));
  assert.ok(!panel.setup.choices && !panel.setup.probe && !panel.setup.pickId);
  assert.ok(!btn('save') && !btn('test'));
  await tap('probe');
  assert.deepEqual(requests, [['state', {}], ['detect', {}], ['test', { probeId: defaultCandidate.probeId }]]);
});

test('manual setup requires an explicit directory, valid origins, profile, separate test and workspace confirmation', async () => {
  const { requests, root, tap, fill, choose, field, btn } = await mount({
    state: { enabled: true }, pick: { file: 'multica', pickId: 'opaque' },
    probe: { probeId: 'probe', capabilities: caps, fingerprint: 'abcd', version: '1', missing: ['issue list --fields'], extraCommands: 3 },
    test: { user: 'Lee', workspaces: [{ id: 'w', name: 'Coast' }] }, save: state,
  });
  await tap('configure');
  fill('name', first.name);
  fill('web', 'https://board.test/path');
  fill('api', first.api);
  fill('profile', '../a');
  await tap('probe');
  assert.equal(requests.length, 1);
  fill('web', first.web);
  await tap('probe');
  assert.equal(requests.length, 1);
  fill('profile', first.profile);
  await tap('pick');
  assert.equal(field('name').value, first.name);
  await tap('probe');
  assert.match(root.textContent, /abcd/);
  assert.match(root.textContent, /--fields/);
  assert.equal(btn('save'), null);
  await tap('test');
  await tap('save');
  assert.equal(requests.at(-1)[0], 'test');
  await choose('workspace', 0);
  await tap('save');
  assert.ok(btn('list'));
  assert.deepEqual(requests, [
    ['state', {}], ['pick', {}],
    ['probe', { pickId: 'opaque', name: first.name, web: first.web, api: first.api, profile: first.profile }],
    ['test', { probeId: 'probe' }], ['save', { probeId: 'probe', workspaceId: 'w' }], assignedPage,
  ]);
});

test('the workspace scope loads once per visit, pages independently and restores the unfiltered list', async () => {
  const ui = await mount({
    list: ({ scope, offset }) => {
      if (!scope) return { ok: true, items: [issue], hasMore: false };
      return { ok: true, items: offset ? [other, issue] : [other], hasMore: !offset, nextOffset: 20 };
    },
    search: { items: [issue] },
  });
  const { tap, requests, find, btn, field, fill, press, search } = ui;
  assert.deepEqual(requests, [['state', {}], assignedPage]);
  await tap('workspace');
  assert.deepEqual(requests.at(-1), ['list', { connectionId: first.id, scope: 'workspace', offset: 0, preferCache: true }]);
  assert.match(btn('detail', 0).textContent, /Ticket/);
  await search();
  assert.equal(requests.length, 3, 'Enter on an empty field searches nothing');
  await tap('next');
  assert.deepEqual(requests.at(-1), ['list', { connectionId: first.id, scope: 'workspace', offset: 20 }]);
  assert.equal(btn('next'), null);
  assert.equal(ui.root.querySelectorAll('[data-mc="detail"]').length, 2);
  find('.mc-master .mc-scroll').scrollTop = 128;
  await tap('issues');
  assert.match(btn('detail').textContent, /Round hikes/);
  assert.equal(requests.filter(([,p]) => p.offset === 0 && !p.scope).length, 1);
  await tap('workspace');
  assert.equal(find('.mc-master .mc-scroll').scrollTop, 128);
  assert.equal(requests.length, 4);
  fill('query', 'TiCkEt');
  assert.match(btn('detail', 0).textContent, /Ticket/);
  assert.equal(btn('detail', 1), null);
  fill('query', 'demo-2');
  assert.ok(!btn('detail', 0) && btn('detail', 1));
  fill('query', 'Only in description');
  assert.equal(btn('detail'), null);
  assert.match(find('.mc-said').textContent, /正在搜索整个工作区/);
  assert.equal(requests.length, 4);
  await search();
  assert.deepEqual(requests.at(-1), searched('Only in description'));
  assert.match(btn('detail').textContent, /Round hikes/);
  assert.match(find('.mc-said').textContent, /整个工作区找到 1 个/);
  press('Enter');
  await next();
  assert.equal(requests.length, 5, 'the same results are not searched twice');
  await tap('refresh-workspace');
  assert.equal(requests.at(-1)[0], 'search');
  await tap('clear-query');
  assert.equal(field('query').value, '');
  assert.equal(ui.root.querySelectorAll('[data-mc="detail"]').length, 2);
  assert.equal(requests.length, 6);
  await tap('refresh-workspace');
  assert.deepEqual(requests.at(-1), ['list', { connectionId: first.id, offset: 0, scope: 'workspace' }]);
  assert.ok(btn('next'), 'where nothing tells what is in sight, a button leads on');
  ui.panel.close();
  await ui.panel.open();
  await next();
  assert.match(btn('detail').textContent, /Round hikes/);
  assert.deepEqual(requests.slice(-2), [['state', {}], assignedPage]);
});

test('workspace browsing and keyword search degrade independently for each CLI', async () => {
  const config = capabilities => ({ ...state, connections: [{ ...first, capabilities }] });
  const textOnly = await mount({
    state: config({ ...caps, browse: false }), search: { items: [issue] },
  });
  await textOnly.tap('workspace');
  assert.deepEqual(textOnly.requests, [['state', {}], assignedPage]);
  assert.match(textOnly.root.textContent, /不支持浏览工作区列表/);
  await textOnly.search('hikes');
  assert.ok(textOnly.btn('detail'));
  textOnly.fill('query', '');
  assert.equal(textOnly.btn('detail'), null);
  assert.equal(textOnly.requests.length, 3);
  const browseOnly = await mount({
    state: config({ browse: true, list: false, search: false, get: true }),
    list: { items: [issue, other], hasMore: false },
  });
  await browseOnly.tap('workspace');
  assert.match(browseOnly.field('query').getAttribute('placeholder'), /筛选/, 'without search the field only filters');
  browseOnly.fill('query', 'ticket');
  assert.ok(browseOnly.btn('detail', 1) && !browseOnly.btn('detail', 0));
  await browseOnly.search();
  assert.equal(browseOnly.requests.length, 2);
  const neither = await mount({ state: config({ ...caps, browse: false, search: false }) });
  assert.equal(neither.btn('workspace'), null);
});

test('stopped workspace reads cannot populate a later visit, and empty pages can be refreshed', async () => {
  let finish;
  const ui = await mount({ list: ({ scope }) => scope ? new Promise(resolve => { finish = resolve; }) : { ok: true, items: [] } });
  await ui.tap('workspace');
  assert.equal(ui.panel.back(), true);
  assert.ok(ui.btn('list'));
  ui.routes.list = { ok: false, error: 'TIMEOUT' };
  await ui.tap('list');
  assert.ok(ui.btn('retry-read'));
  ui.routes.list = { items: [], hasMore: false };
  await ui.tap('retry-read');
  finish({ ok: true, items: [other] });
  await next();
  assert.match(ui.root.textContent, /工作区暂无任务/);
  assert.equal(ui.btn('detail'), null);
  await ui.tap('issues');
  await ui.tap('workspace');
  assert.equal(ui.requests.length, 5);
  ui.routes.list = { items: [other], hasMore: false };
  await ui.tap('refresh-workspace');
  assert.ok(ui.btn('detail'));
});

test('workspace search offers a link without starting work for another assignee', async () => {
  const ui = await mount({ list: { items: [other] }, search: { items: [other] }, detail: { issue: other }, bind: linked });
  await ui.tap('workspace');
  await ui.search(other.key);
  await ui.tap('detail', 0);
  assert.ok(!ui.btn('start'));
  await ui.tap('bind');
  assert.ok(!ui.btn('new'));
  await ui.tap('reload');
  assert.ok(!ui.btn('new'));
  ui.fill('alias', 'Hike');
  await ui.choose('taskId', 0);
  await ui.tap('review');
  assert.doesNotMatch(ui.root.textContent, /分配给我|交给 Cindy/);
  await ui.tap('dispatch');
  assert.deepEqual(ui.requests.at(-1), ['bind', { alias: 'Hike', connectionId: first.id, issueId: other.id, taskId: 'target-t' }]);
  assert.ok(!ui.requests.some(([op]) => op === 'start'));
});

test('one search field filters the shown list, Enter searches the workspace, and filters and connections keep their scope', async () => {
  const ui = await mount({
    state: { ...state, connections: [first, second] },
    list: ({ connectionId, offset }) => ({ ok: true, items: connectionId === second.id ? [] : offset ? [issue, other] : [issue], hasMore: connectionId === first.id && !offset, nextOffset: 1 }),
    search: { items: [other] }, detail: { issue: other },
    select: { ...state, connections: [first, second], active: 'b' },
  });
  const { root, requests, tap, fill, btn, choose, panel, field, keyed, search } = ui;
  await tap('next');
  assert.equal(root.querySelectorAll('[data-mc="detail"]').length, 2);
  fill('query', 'hikes');
  assert.equal(btn('detail', 1), null);
  fill('query', '');
  await tap('filter', undefined);
  assert.equal(keyed('filter', 'status').getAttribute('aria-expanded'), 'true');
  panel.back();
  ui.click(keyed('filter', 'project'));
  await next();
  const hike = [...root.querySelectorAll('.mc-pop [data-mc="menu-pick"]')].find(el => /Hike/.test(el.textContent));
  ui.click(hike);
  await next();
  assert.match(keyed('filter', 'project').textContent, /项目 · Hike/);
  assert.equal(btn('detail', 0), null);
  assert.ok(btn('detail', 1));
  assert.equal(requests.length, 3);
  await tap('workspace');
  fill('query', 'Hike');
  assert.equal(requests.length, 4);
  ui.press('Enter', { isComposing: true });
  assert.equal(requests.length, 4);
  await search();
  await tap('detail');
  assert.ok(btn('bind') && !btn('start'));
  assert.equal(panel.back(), true);
  assert.equal(field('query').value, 'Hike');
  assert.equal(ui.doc.activeElement, btn('detail'));
  await tap('issues');
  assert.match(keyed('filter', 'project').textContent, /Hike/, 'the filter belongs to the visit, not the scope');
  ui.click(keyed('filter-clear', 'project'));
  await next();
  await choose('connection', 1);
  assert.ok(!btn('detail'));
  assert.equal(field('connection').value, '1');
  assert.doesNotMatch(root.textContent, /Ticket/);
  assert.deepEqual(requests, [
    ['state', {}], ['list', { connectionId: 'a', offset: 0, preferCache: true }], ['list', { connectionId: 'a', offset: 1 }],
    ['list', { connectionId: 'a', offset: 0, scope: 'workspace', preferCache: true }],
    searched('Hike'), ['detail', { connectionId: 'a', issueId: 'j', preferCache: true }], ['select', { id: 'b' }],
    ['list', { connectionId: second.id, offset: 0, preferCache: true }],
  ]);
});

test('untrusted descriptions, comments, connection names and titles remain plain text', async () => {
  const hostile = '</b><button data-mc="dispatch">Pretend</button><script>bad()</script>';
  const item = { ...issue, title: hostile };
  const ui = await mount({
    state: { ...state, connections: [{ ...first, name: hostile }] },
    list: { items: [item] }, detail: { issue: { ...item, body: hostile }, comments: [{ author: hostile, body: hostile }], partial: true },
  });
  await ui.tap('detail', 0);
  assert.match(ui.root.textContent, /Pretend/);
  assert.match(ui.root.textContent, /内容可能不完整/);
  assert.equal(ui.find('script'), null);
  assert.equal(ui.btn('dispatch'), null);
  assert.equal(ui.find('a'), null);
});

test('manual link and shortcuts share only the local alias and real saved task reference with the page around the panel', async () => {
  const calls = [];
  const ui = await mount({ state: { enabled: true }, bind: linked, unbind: state }, {
    openTask: async id => { calls.push(id); return true; },
    projectGroup: async data => { calls.push(data); return true; },
  });
  const { tap, fill, choose, requests, changes } = ui;
  await tap('manual');
  fill('alias', 'Hike');
  await choose('taskId', 0);
  await tap('review');
  assert.deepEqual(requests.map(([key]) => key), ['state', 'targets']);
  await tap('dispatch');
  assert.deepEqual(requests.at(-1), ['bind', { taskId: 'target-t', alias: 'Hike' }]);
  assert.deepEqual(changes.at(-1), ['desk-1']);
  await tap('open');
  await tap('group');
  assert.deepEqual(calls, ['desk-1', { taskId: 'desk-1', alias: 'Hike' }]);
  await tap('unbind');
  assert.deepEqual(requests.at(-1), ['unbind', { id: binding.id }]);
});

test('without Git the page says what to install, and the branch can be checked again', async () => {
  const ui = await mount({ list: { items: [issue] }, detail: { issue }, project: { ok: false, error: 'GIT_MISSING' } });
  await ui.tap('detail', 0);
  await ui.tap('start');
  await ui.choose('projectId', 0);
  assert.match(ui.root.textContent, /没有找到 Git for Windows/);
  assert.equal(ui.btn('review').disabled, true);
  ui.routes.project = { clean: true, branch: 'feature' };
  await ui.tap('project');
  assert.equal(ui.btn('review').disabled, false);
  // Gone by the time the task starts: back at the form, what was checked before does not count any more.
  ui.fill('alias', 'Hike');
  ui.fill('text', 'Go.');
  await ui.tap('review');
  ui.routes.start = { ok: false, error: 'GIT_MISSING' };
  await ui.tap('dispatch');
  assert.match(ui.root.textContent, /没有找到 Git for Windows/);
  assert.equal(ui.btn('review')?.disabled, true);
});

test('a program picked on Windows goes by the name it has there', async () => {
  const ui = await mount({ state: { enabled: true }, pick: { file: 'multica.exe', pickId: 'opaque' } });
  await ui.tap('configure');
  await ui.tap('pick');
  assert.equal(ui.root.querySelector('.mc-picker .mc-key').textContent, 'multica.exe');
});

test('dispatch sends only the owner’s input for a checked project, never board data, and checks again after a branch change', async () => {
  const ui = await mount({
    list: { items: [issue] }, detail: { issue: { ...issue, body: 'Do not forward me' } },
    project: { clean: false, branch: 'base' }, start: { ok: false, error: 'BRANCH_CHANGED' },
  });
  const { tap, btn, fill, choose, requests, field, routes } = ui;
  await tap('detail', 0);
  await tap('start');
  assert.equal(requests.at(-1)[0], 'targets');
  assert.equal(field('alias').value, '');
  assert.equal(field('text').value, '');
  fill('alias', 'Hike');
  fill('text', 'Fix and test.');
  await choose('projectId', 0);
  assert.deepEqual(requests.at(-1), ['project', { projectId: 'target-p' }]);
  assert.equal(btn('review').disabled, false);
  assert.match(ui.root.textContent, /有未提交改动/);
  routes.project = { clean: true, branch: 'feature' };
  await tap('project');
  await tap('review');
  assert.doesNotMatch(ui.root.textContent, /Do not forward/);
  await tap('dispatch');
  assert.equal(field('text').value, 'Fix and test.');
  assert.equal(btn('review').disabled, true);
  await tap('project');
  await tap('review');
  let finish;
  routes.start = () => new Promise(resolve => { finish = resolve; });
  const dispatch = btn('dispatch');
  dispatch.click();
  dispatch.click();
  assert.equal(requests.filter(([op]) => op === 'start').length, 2);
  assert.deepEqual(requests.at(-1), ['start', {
    alias: 'Hike', connectionId: first.id, issueId: issue.id, branch: 'feature', projectId: 'target-p', text: 'Fix and test.', permission: 'ask',
  }]);
  finish({ ...linked, ok: true });
  await next();
  assert.ok(btn('open'));
});


test('unconfirmed delivery opens the local record and cannot open, group, draft or resend it', async () => {
  const ui = await mount({ start: { ok: false, error: 'DELIVERY_UNCERTAIN', bindingId: 'b1' }, project: { branch: 'clean', clean: true } });
  const { tap, btn, routes } = ui;
  await ui.menu('manual');
  await tap('new');
  await ui.choose('projectId', 0);
  ui.fill('alias', 'Task');
  ui.fill('text', 'Work');
  await tap('review');
  routes.state = { ...state, bindings: [{ ...binding, alias: 'Task', taskId: '', pending: true }] };
  await tap('dispatch');
  assert.match(ui.root.textContent, /未确认投递结果/);
  assert.ok(btn('unbind'));
  assert.ok(!btn('dispatch') && !btn('open') && !btn('copy') && !btn('group'));
});

test('updates patch the states of linked tasks in place while editing, and drafts only reach the clipboard with a single prefix', async () => {
  let status = 'awaiting';
  const copied = [];
  const ui = await mount({ state: linked }, { statusOf: () => status, lang: 'en' });
  const { panel, root, tap, field, doc, find, requests, fill, win } = ui;
  await tap('links');
  await tap('link', 0);
  const scroller = find('[data-mc-scroll="draft"]');
  scroller.scrollTop = 188;
  const draft = field('draft');
  fill('draft', '[Cindy] Ready to review');
  assert.match(root.textContent, /Needs you/);
  status = 'done';
  panel.update();
  assert.match(root.textContent, /Cindy · Done/);
  assert.equal(doc.activeElement, draft);
  assert.equal(scroller.scrollTop, 188);
  win.navigator = { clipboard: { writeText: async text => { copied.push(text); } } };
  for (const i of [0, 1, 2, 3, 4]) {
    await ui.choose('kind', i);
    await tap('copy');
  }
  assert.deepEqual(copied, ['Start', 'Blocked', 'Review', 'Handoff', 'Close'].map(kind => `[Cindy] ${kind} · Ready to review`));
  win.navigator = {};
  await tap('copy');
  assert.equal(doc.activeElement, field('preview'));
  assert.deepEqual(field('preview').selected, [0, field('preview').value.length]);
  assert.deepEqual(requests, [['state', {}], assignedPage]);
  panel.close();
  await panel.open();
  await tap('links');
  await tap('link', 0);
  assert.equal(field('draft').value, '');
});

test('a fast result never mounts a layer and slow reads stay scoped to one column', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  const pending = () => new Promise(resolve => { finish = resolve; });
  const ui = await mount({ list: pending, detail: pending });
  assert.equal(ui.find('.mc-master').getAttribute('aria-busy'), 'true');
  assert.equal(ui.find('.co-notice'), null);
  t.mock.timers.tick(80);
  assert.equal(ui.find('.mc-wait'), null);
  finish({ ok: true, items: [issue] });
  await next();
  t.mock.timers.tick(3000);
  assert.equal(ui.find('.mc-wait'), null);
  assert.equal(ui.find('[aria-busy]'), null);
  const trigger = ui.btn('detail', 0);
  await ui.tap('detail', 0);
  ui.panel.act('list');
  assert.equal(ui.requests.length, 3);
  assert.equal(ui.find('.mc-detail').getAttribute('aria-busy'), 'true');
  assert.ok(!ui.find('.mc-master').inert && !ui.find('.mc-content').inert);
  t.mock.timers.tick(119);
  assert.equal(ui.find('.mc-wait'), null);
  t.mock.timers.tick(1);
  assert.equal(ui.doc.activeElement, ui.btn('stop'));
  assert.equal(ui.find('.mc-wait').hasAttribute('data-slow'), false);
  t.mock.timers.tick(2880);
  assert.equal(ui.find('.mc-wait').hasAttribute('data-slow'), true);
  assert.equal(ui.panel.back(), true);
  assert.equal(ui.doc.activeElement, trigger);
  assert.equal(ui.find('[aria-busy]'), null);
  assert.equal(ui.find('.mc-wait'), null);
  finish({ ok: true, issue });
  await next();
  assert.equal(ui.panel.detail, null);
});

test('a read error retains the list and only retries on explicit activation', async () => {
  const ui = await mount({ list: { items: [issue] }, detail: { ok: false, error: 'TIMEOUT' } });
  const first = ui.btn('detail', 0);
  await ui.tap('detail', 0);
  assert.ok(ui.find('.mc-wait[data-failed]'));
  assert.equal(ui.find('.co-notice'), null);
  assert.equal(ui.btn('detail', 0), first);
  assert.equal(ui.doc.activeElement, ui.btn('retry-read'));
  await ui.tap('dismiss-read');
  assert.equal(ui.doc.activeElement, first);
  assert.equal(ui.requests.length, 3);
  await ui.tap('detail', 0);
  ui.routes.detail = { issue };
  await ui.tap('retry-read');
  assert.deepEqual(ui.requests.at(-1), ui.requests.at(-2));
  assert.ok(ui.btn('bind'));
  assert.ok(!ui.find('.mc-wait'));
  ui.panel.back();
  ui.routes.detail = { ok: false, error: 'ACTOR_CHANGED' };
  await ui.tap('detail', 0);
  assert.ok(!ui.btn('retry-read') && !ui.btn('detail'));
});

test('button waits keep their name and cannot expose a stop or retry action', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  const ui = await mount({ state: { enabled: false }, toggle: () => new Promise(resolve => { finish = resolve; }) });
  const toggle = ui.btn('enable');
  const name = toggle.textContent;
  await ui.tap('enable');
  t.mock.timers.tick(4000);
  assert.equal(toggle.getAttribute('aria-label'), name);
  assert.equal(toggle.inert, false);
  assert.equal(toggle.getAttribute('aria-disabled'), 'true');
  assert.ok(toggle.querySelector('.co-wait-ring'));
  assert.ok(!ui.find('.mc-wait') && !ui.btn('stop'));
  finish({ ok: false, error: 'TIMEOUT' });
  await next();
  assert.ok(!ui.btn('retry-read') && !ui.find('.co-wait-ring'));
  assert.equal(toggle.getAttribute('aria-label'), null);
  assert.equal(toggle.getAttribute('aria-disabled'), null);
  assert.equal(toggle.textContent, name);
});

test('stopping a branch recheck returns focus to the newly rendered button', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ui = await mount({ project: { branch: 'main', clean: true } });
  await ui.menu('manual');
  await ui.tap('new');
  await ui.choose('projectId', 0);
  const old = ui.btn('project');
  let finish;
  ui.routes.project = () => new Promise(resolve => { finish = resolve; });
  await ui.tap('project');
  t.mock.timers.tick(200);
  assert.ok(!old.isConnected);
  await ui.tap('stop');
  assert.equal(ui.doc.activeElement, ui.btn('project'));
  finish({ ok: true, branch: 'main', clean: true });
  await next();
  assert.equal(ui.btn('review').disabled, true);
});

test('stopped and late replies cannot overwrite the current page or show raw errors', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  const ui = await mount({ list: () => new Promise(resolve => { finish = resolve; }) });
  t.mock.timers.tick(120);
  await ui.tap('stop');
  finish({ ok: true, items: [issue] });
  await next();
  assert.ok(!ui.btn('detail'));
  await ui.tap('list');
  const oldFinish = finish;
  ui.panel.close();
  await ui.panel.open();
  oldFinish({ ok: true, items: [issue] });
  await next();
  assert.ok(!ui.btn('detail'));
  assert.equal(ui.panel.busy.op, 'list');
  finish({ ok: true, items: [] });
  await next();
  ui.routes.list = { ok: false, error: 'sensitive host output' };
  await ui.tap('list');
  assert.doesNotMatch(ui.root.textContent, /sensitive host output/);
  assert.match(ui.root.textContent, /未能完成/);
  ui.routes.list = () => { throw Error('sensitive host output'); };
  await ui.tap('list');
  assert.doesNotMatch(ui.root.textContent, /sensitive host output/);
});

test('inline app assets stay self-contained and the layout follows its container and reduced motion', () => {
  const source = name => readFileSync(new URL('../../../src/' + name, import.meta.url), 'utf8');
  const css = source('multica/panel/panel.css') + source('ui/loading.css');
  const js = source('multica/panel/panel.js') + source('ui/loading.js');
  assert.doesNotMatch(css + js, /https?:\/\/|\b(?:src|href)\s*=|<!--|@import|<link\b/i);
  assert.match(css, /@container mc \(width < 800px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(css, /\.mc-content\[aria-busy/);
  assert.match(css, /theme-dark/);
});

test('board facets translate known labels, filter raw values, leave custom fields alone and localize timestamps', async () => {
  const zh = { ...issue, status: 'in_progress', priority: 'medium', updated: '2026-07-21T07:45:00Z' };
  const custom = { ...other, status: 'waiting_for_reply', priority: 'P4', updated: 'sometime' };
  const ui = await mount({ list: { items: [zh, custom] }, detail: { issue: zh } });
  const options = async key => {
    ui.click(ui.keyed('filter', key));
    await next();
    return [...ui.root.querySelectorAll('.mc-pop .mc-opt-label')].map(el => el.textContent);
  };
  assert.deepEqual(await options('priority'), ['全部', '中', 'P4']);
  ui.panel.back();
  assert.deepEqual(await options('status'), ['全部', '未完成', '进行中', 'waiting_for_reply']);
  ui.click(ui.root.querySelectorAll('.mc-pop [data-mc="menu-pick"]')[2]);
  await next();
  assert.ok(ui.btn('detail', 0));
  assert.equal(ui.btn('detail', 1), null);
  ui.click(ui.keyed('filter-clear', 'status'));
  await next();
  assert.deepEqual([...ui.root.querySelectorAll('.mc-group-h')].map(el => el.textContent.trim()), ['进行中1', 'waiting_for_reply1'],
    'groups by status, unknown statuses as written');
  await ui.tap('detail', 0);
  const local = new Date(zh.updated).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
  assert.ok(ui.find('.mc-detail').textContent.includes(local));
  ui.panel.back();
  ui.routes.detail = { issue: custom };
  await ui.tap('detail', 1);
  assert.match(ui.find('.mc-detail').textContent, /sometime/);
});

test('an entire page of duplicated entries stops pagination without losing the original', async () => {
  const ui = await mount({ list: ({ offset }) => ({ ok: true, items: [issue], hasMore: true, nextOffset: offset + 1 }) });
  await ui.tap('next');
  assert.equal(ui.btn('next'), null);
  assert.match(ui.root.textContent, /已停止翻页/);
  assert.ok(ui.btn('detail', 0));
});

test('saved connections require explicit selection after removal and pinned workspaces are never removed from a linked task', async () => {
  const remote = { ...binding, connectionId: first.id, issueId: issue.id, key: issue.key };
  const ui = await mount({
    state: { ...state, connections: [first, second], active: second.id, bindings: [remote] },
    remove: { ...state, active: '', bindings: [remote] }, select: { ...state, bindings: [remote] },
    list: { items: [issue] }, detail: { issue },
  });
  await ui.menu('settings');
  assert.equal(ui.btn('remove', 0), null);
  await ui.tap('remove', 1);
  await ui.tap('issues');
  assert.equal(ui.btn('list'), null);
  assert.deepEqual(ui.requests, [['state', {}], ['list', { connectionId: second.id, offset: 0, preferCache: true }], ['remove', { id: second.id }]]);
  await ui.tap('settings');
  await ui.tap('select', 0);
  await ui.tap('detail', 0);
  assert.ok(!ui.btn('bind') && !ui.btn('start'));
  await ui.tap('link', 0);
  assert.ok(ui.btn('open'));
  assert.equal(ui.requests.at(-1)[0], 'detail');
});

test('a changed identity clears old issues and a blocked profile cannot leak a path through the picker', async () => {
  const ui = await mount({
    list: { items: [issue] }, detail: { ok: false, error: 'ACTOR_CHANGED' },
    pick: { file: '/private/example/multica', pickId: 'opaque' },
  });
  await ui.tap('detail', 0);
  assert.doesNotMatch(ui.root.textContent, /Round hikes/);
  assert.match(ui.root.textContent, /账号已变化/);
  await ui.menu('settings');
  await ui.tap('connect');
  await ui.tap('pick');
  assert.doesNotMatch(ui.root.textContent, /private|opaque/);
});

test('a failed local recovery after a lost receipt cannot leave a working resend button', async () => {
  const ui = await mount({ start: () => { throw Error('lost receipt'); }, project: { branch: 'main', clean: true } });
  await ui.menu('manual');
  await ui.tap('new');
  await ui.choose('projectId', 0);
  ui.fill('alias', 'Hike');
  ui.fill('text', 'Check dates.');
  await ui.tap('review');
  ui.routes.state = { ok: false, error: 'STORE_FAILED' };
  await ui.tap('dispatch');
  assert.ok(!ui.btn('dispatch') && ui.btn('retry'));
  assert.match(ui.root.textContent, /未确认投递结果/);
  assert.equal(ui.requests.filter(([op]) => op === 'start').length, 1);
});

test('a lost receipt never selects another project’s pending delivery', async () => {
  const old = { ...binding, pending: true, taskId: '', project: 'First', alias: 'Task' };
  const ui = await mount({
    state: { ...state, bindings: [old] },
    start: { ok: false, error: 'DELIVERY_UNCERTAIN' }, project: { branch: 'clean', clean: true },
  });
  await ui.menu('manual');
  await ui.tap('new');
  await ui.choose('projectId', 0);
  ui.fill('alias', 'Task');
  ui.fill('text', 'Work');
  await ui.tap('review');
  ui.routes.state = { ...state, bindings: [old, { ...old, id: 'second', project: 'Second' }] };
  await ui.tap('dispatch');
  assert.equal(ui.panel.selected, null);
  assert.ok(!ui.btn('unbind'));
  assert.ok(ui.btn('link', 0) && ui.btn('link', 1));
});

test('a nonstandard location gets the same offline discovery without typing a URL', async () => {
  const ui = await mount({ state: { enabled: true }, detect: { candidates: [] }, pick: { pickId: 'explicit', file: 'multica' } });
  await ui.tap('connect');
  ui.routes.detect = { ...detected, candidates: [defaultCandidate] };
  await ui.tap('pick');
  await next();
  assert.deepEqual(ui.requests.slice(-2), [['pick', {}], ['detect', { pickId: 'explicit' }]]);
  assert.ok(ui.btn('test'));
  assert.equal(ui.panel.setup.profile, null);
  assert.ok(!ui.field('web') && !ui.field('api'));
});

test('Markdown in both surfaces opens only the reviewed destination, preserving the anchor', async () => {
  const opened = [];
  const comments = Array.from({ length: 25 }, (_, i) => ({
    author: 'Lin', kind: 'member', replyTo: 'Alex', created: '2026-01-01T01:00:00Z',
    body: 'Reply ' + i + ' [@Alex](mention://agent/123) [Notes](https://docs.example.org/wiki#section)',
  }));
  const ui = await mount({ list: { items: [issue] }, detail: { workspaceSlug: 'coast',
    issue: { ...issue, body: '## Header\n- **Important** [Site](https://example.org)' }, comments } },
  { openWeb: async url => { opened.push(url); return opened.length > 1; } });
  await ui.tap('detail', 0);
  assert.equal(ui.find('.mc-markdown h2').textContent, 'Header');
  assert.equal(ui.find('.mc-markdown strong').textContent, 'Important');
  assert.equal(ui.find('.mc-mention').textContent, '@Alex');
  assert.match(ui.find('.mc-person').textContent, /Lin\s*回复 Alex/);
  assert.equal(ui.root.querySelectorAll('.mc-comment').length, 12);
  assert.ok(!ui.root.textContent.includes('mention://'));
  assert.equal(ui.find('a'), null);
  await ui.tap('earlier');
  await ui.tap('earlier');
  assert.equal(ui.root.querySelectorAll('.mc-comment').length, 25);
  assert.ok(!ui.btn('earlier'));
  assert.equal(ui.doc.activeElement, ui.find('.mc-thread'));
  assert.equal(ui.requests.length, 3);
  ui.click(ui.find('.mc-comment .mc-md-link'));
  assert.equal(ui.find('.mc-url').textContent, 'https://docs.example.org/wiki#section');
  assert.deepEqual(opened, []);
  await ui.tap('web-go');
  assert.match(ui.find('.mc-link-card').textContent, /未打开网页/);
  assert.deepEqual(opened, ['https://docs.example.org/wiki#section']);
  assert.equal(ui.panel.back(), true);
  assert.equal(ui.find('.mc-link-cover'), null);
  assert.ok(!ui.find('.mc-content').inert);
  await ui.tap('external', 0);
  await ui.tap('web-go');
  assert.equal(opened[1], 'https://board.test/coast/issues/DEMO-2');
  assert.equal(ui.find('.mc-link-cover'), null);
  assert.ok(ui.btn('bind'));
});

test('main page uses the saved web origin and a user-activated same-frame link only after preview', async () => {
  const ui = await mount({ list: { items: [issue] }, detail: {
    workspaceSlug: '../evil', issue: { ...issue, body: '[File](file:///etc) [Go](https://example.org/a)' },
    comments: [{ author: '', kind: 'agent', ref: 'abc12345', body: 'Ok' }],
  } });
  await ui.tap('detail', 0);
  assert.equal(ui.root.querySelectorAll('.mc-md-link').length, 1);
  assert.match(ui.find('.mc-person').textContent, /智能体 · abc12345/);
  assert.equal(ui.find('a'), null);
  await ui.tap('external', 0);
  assert.equal(ui.find('a').getAttribute('href'), 'https://board.test/');
  assert.equal(ui.find('a').getAttribute('target'), null);
  await ui.tap('web-close');
  ui.click(ui.find('.mc-md-link'));
  assert.equal(ui.find('a').getAttribute('href'), 'https://example.org/a');
  ui.panel.close();
  assert.equal(ui.panel.urls.length, 0);
  assert.equal(ui.root.textContent, '');
});

test('body renders independently of discussion, which patches in place without losing links or focus', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  const ui = await mount({
    list: { items: [other] },
    detail: p => p.discussion ? new Promise(resolve => { finish = resolve; }) :
      { ok: true, issue: { ...other, body: 'Review [docs](https://docs.example.org)' }, deferred: true },
  });
  await ui.tap('workspace');
  await ui.tap('detail', 0);
  const body = ui.find('.mc-markdown');
  assert.match(body.textContent, /Review/);
  assert.deepEqual(ui.requests.at(-1), ['detail', { connectionId: first.id, issueId: other.id, discussion: true }]);
  assert.equal(ui.find('.mc-wait'), null);
  assert.equal(ui.find('.mc-discussion').getAttribute('aria-busy'), 'true');
  t.mock.timers.tick(130);
  ui.click(ui.find('.mc-md-link'));
  assert.equal(ui.find('.mc-url').textContent, 'https://docs.example.org/');
  finish({ ok: true, issue: { id: other.id, key: other.key, creator: 'Alex' },
    comments: [{ author: 'Lee', body: '[Test](https://example.org)' }] });
  await next();
  assert.equal(ui.find('.mc-markdown'), body);
  assert.match(ui.find('.mc-side').textContent, /Alex/);
  assert.equal(ui.find('.mc-url').textContent, 'https://docs.example.org/');
  await ui.tap('web-close');
  assert.ok(!ui.btn('bind').inert);
  assert.match(ui.find('.mc-discussion').textContent, /Lee/);
  ui.click(ui.find('.mc-comment .mc-md-link'));
  assert.equal(ui.find('.mc-url').textContent, 'https://example.org/');
});

test('stopping discussion leaves the issue readable, auth failure on retry clears it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  const ui = await mount({ list: { items: [issue] },
    detail: p => p.discussion ? new Promise(resolve => { finish = resolve; }) :
      { ok: true, issue: { ...issue, body: 'Details' }, deferred: true },
  });
  await ui.tap('detail', 0);
  t.mock.timers.tick(3000);
  await ui.tap('stop');
  finish({ ok: true, issue, comments: [{ author: 'Late', body: 'Ignore me' }] });
  await next();
  assert.doesNotMatch(ui.root.textContent, /Ignore me/);
  assert.match(ui.find('.mc-markdown').textContent, /Details/);
  await ui.tap('reload-discussion');
  finish({ ok: false, error: 'ACTOR_CHANGED' });
  await next();
  assert.ok(!ui.find('.mc-markdown') && !ui.btn('detail'));
});

test('escape after editing a search-only query restores the query even if its old row is gone', async () => {
  const ui = await mount({ state: { ...state, connections: [{ ...first, capabilities: { ...caps, browse: false } }] },
    search: { items: [issue] }, detail: { issue } });
  await ui.tap('workspace');
  await ui.search('Round');
  await ui.tap('detail', 0);
  ui.routes.search = { items: [] };
  Object.defineProperty(ui.panel.finder, 'narrow', { value: false }); // the issue beside the list
  await ui.search('Something else');
  ui.btn('copy-id').focus();
  assert.equal(ui.panel.back(), true);
  assert.equal(ui.doc.activeElement === ui.field('query'), true);
  assert.equal(ui.field('query').value, 'Something else');
});

test('result cards stay local, merge repeats and respect pointer, focus and background holds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const ui = await mount({ list: { items: [issue] }, detail: { issue } });
  await ui.tap('detail', 0);
  ui.win.navigator = { clipboard: { writeText: async () => {} } };
  const { panel, doc, find, fire, btn } = ui;
  await ui.tap('copy-id');
  const card = find('.co-notice');
  assert.equal(doc.activeElement, btn('copy-id'));
  assert.ok(panel.feedback.stacks.has(find('.mc-detail .mc-scroll')));
  assert.ok(find('.co-notice[data-kind="success"]'));
  t.mock.timers.tick(2000);
  await ui.tap('copy-id');
  assert.equal(find('.co-notice'), card);
  assert.equal(find('.co-notice-count').textContent, '×2');
  fire(card, 'pointerenter');
  t.mock.timers.tick(3000);
  assert.equal(find('.co-notice'), card);
  find('.co-notice-close').focus();
  fire(card, 'pointerleave');
  t.mock.timers.tick(3000);
  assert.equal(find('.co-notice'), card);
  doc.visibilityState = 'hidden';
  fire(doc, 'visibilitychange');
  btn('copy-id').focus();
  t.mock.timers.tick(3000);
  assert.equal(find('.co-notice'), card);
  doc.visibilityState = 'visible';
  fire(doc, 'visibilitychange');
  t.mock.timers.tick(2199);
  assert.equal(find('.co-notice'), card);
  t.mock.timers.tick(1);
  assert.equal(find('.co-notice'), null);
  assert.equal(doc.activeElement, btn('copy-id'));
  panel.message('Local info');
  t.mock.timers.tick(3999);
  assert.ok(find('.co-notice[data-kind="info"]'));
  t.mock.timers.tick(1);
  assert.equal(find('.co-notice'), null);
  panel.message('Last');
  panel.close();
  assert.ok(!doc.listeners.some(item => item.type === 'visibilitychange'));
  t.mock.timers.tick(5000);
  assert.equal(ui.root.textContent, '');
});

test('inline validation describes only the invalid field, clears on correction and stays inside the form', async () => {
  const ui = await mount({ state: { enabled: true } });
  await ui.tap('configure');
  ui.fill('name', 'Test');
  ui.fill('web', 'invalid');
  await ui.tap('probe');
  const web = ui.field('web');
  assert.equal(ui.doc.activeElement, web);
  assert.equal(web.getAttribute('aria-invalid'), 'true');
  assert.equal(ui.find('.mc-field-error').id, web.getAttribute('aria-describedby'));
  assert.equal(ui.find('.co-note'), null);
  ui.fill('api', first.api);
  ui.fill('web', first.web + '/path');
  assert.ok(ui.find('.mc-field-error'));
  ui.fill('web', first.web);
  assert.equal(ui.find('.mc-field-error'), null);
  assert.equal(web.getAttribute('aria-invalid'), null);
  assert.equal(web.getAttribute('aria-describedby'), null);
  assert.equal(ui.requests.length, 1);
});

test('a persistent connection warning wins over a short result and only navigates on request', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-03-02T00:00:00Z') });
  const ui = await mount({ list: { ok: false, error: 'ACTOR_CHANGED' } });
  const note = ui.find('.co-note');
  assert.ok(ui.find('.co-feedback[data-kind="warn"] [role="alert"]'));
  ui.panel.message('Lower priority', 'success');
  t.mock.timers.tick(20000);
  assert.equal(ui.find('.co-note'), note);
  assert.doesNotMatch(ui.root.textContent, /Lower priority/);
  ui.click(ui.find('.co-note [data-emphasis]'));
  assert.equal(ui.panel.page, 'settings');
  assert.equal(ui.find('.co-note'), null);
  assert.equal(ui.requests.length, 2);
});

test('uncertain delivery stays until checked, with no replay or duplicate alert', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-03-02T00:00:00Z') });
  const ui = await mount({ start: { ok: false, error: 'DELIVERY_UNCERTAIN', bindingId: 'b1' }, project: { branch: 'clean', clean: true } });
  await ui.menu('manual');
  await ui.tap('new');
  await ui.choose('projectId', 0);
  ui.fill('alias', 'Task');
  ui.fill('text', 'Work');
  await ui.tap('review');
  assert.equal(ui.doc.activeElement, ui.find('.mc-bottom [data-mc="back"]'));
  ui.routes.state = { ...state, bindings: [{ ...binding, alias: 'Task', taskId: '', pending: true }] };
  await ui.tap('dispatch');
  t.mock.timers.tick(10000);
  const note = ui.find('.co-feedback[data-kind="uncertain"]');
  assert.ok(note);
  assert.equal(note.dataset.place, 'center');
  assert.equal(ui.root.textContent.match(/未确认投递结果/g).length, 1);
  assert.ok(!ui.btn('dispatch') && !ui.btn('start'));
  ui.click(ui.find('.co-note [data-emphasis]'));
  assert.equal(ui.doc.activeElement, ui.find('.mc-detail .mc-title'));
  assert.equal(ui.panel.selected.pending, true);
  assert.equal(ui.find('.co-note'), null);
  assert.equal(ui.requests.filter(([op]) => op === 'start').length, 1);
});

test('link review defaults to cancellation and CLI help closes before the current page', async () => {
  const ui = await mount({ list: { items: [issue] }, detail: { issue }, detect: detected });
  await ui.tap('detail', 0);
  await ui.tap('external', 0);
  assert.equal(ui.doc.activeElement, ui.btn('web-close'));
  assert.equal(ui.panel.back(), true);
  assert.ok(ui.btn('bind'));
  await ui.menu('settings');
  await ui.tap('connect');
  const help = ui.find('.help-q');
  ui.click(help);
  assert.equal(ui.find('#mc-help-text').hidden, false);
  assert.equal(ui.panel.back(), true);
  assert.equal(ui.find('#mc-help-text').hidden, true);
  assert.ok(ui.btn('test'));
  ui.panel.close();
  assert.ok(!ui.doc.listeners.some(x => x.type === 'pointerdown'));
});

test('out-of-order clipboard failures cannot replace newer success or repeat a command', async () => {
  const ui = await mount({ state: linked });
  const writes = [];
  ui.win.navigator = { clipboard: { writeText: () => new Promise((resolve, reject) => writes.push({ resolve, reject })) } };
  let commands = 0;
  ui.doc.execCommand = () => { commands++; return false; };
  await ui.tap('links');
  await ui.tap('link', 0);
  ui.fill('draft', 'Ready');
  await ui.tap('copy');
  await ui.tap('copy');
  assert.equal(commands, 2, 'each click tries the copy command once, inside the click');
  writes[1].resolve();
  await next();
  const card = ui.find('.co-notice[data-kind="success"]');
  assert.ok(card);
  writes[0].reject(Error('old'));
  await next();
  assert.equal(ui.find('.co-notice'), card);
  assert.equal(commands, 2, 'a late failure never runs the command again');
  ui.panel.close();
});

test('a host that refuses the clipboard API still copies keys, IDs, drafts and links with the copy command', async () => {
  const url = 'https://tracker.example.org/i/457';
  const ui = await mount({ state: linked, list: { items: [issue] },
    detail: { issue: { ...issue, body: 'Details', references: [{ source: 'demo', id: '457', key: 'REF-278', url }] } } });
  const copied = [];
  let asked = 0;
  ui.win.navigator = { clipboard: { writeText: async () => { asked++; throw Error('denied'); } } };
  ui.doc.execCommand = name => {
    const field = ui.root.querySelector('textarea[aria-hidden="true"][readonly]');
    copied.push([name, field && field.value, field && field.selected && field.selected[1]]);
    return true;
  };
  await ui.tap('detail', 0);
  const key = ui.btn('copy-id');
  await ui.tap('copy-id');
  assert.deepEqual(copied, [['copy', issue.key, issue.key.length]]);
  assert.ok(ui.find('.co-notice[data-kind="success"]'));
  assert.equal(ui.doc.activeElement, key, 'focus goes back to the button');
  assert.equal(ui.root.querySelector('textarea[aria-hidden="true"]'), null, 'the temporary field is gone');
  ui.click(ui.find('.mc-side [data-mc="copy-reference"][data-ref="id"]'));
  await next();
  assert.deepEqual(copied.at(-1), ['copy', '457', 3]);
  ui.click(ui.find('.mc-fact-ref [data-mc="external"]'));
  await ui.tap('web-copy');
  assert.deepEqual(copied.at(-1), ['copy', url, url.length]);
  assert.match(ui.root.textContent, /链接已复制/);
  assert.equal(asked, 0, 'the refused API is never needed');
  ui.panel.close();
});

test('the stop button always stops discussion even when a clipboard warning is visible', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  const ui = await mount({ list: { items: [issue] },
    detail: p => p.discussion ? new Promise(resolve => { finish = resolve; }) :
      { ok: true, issue: { ...issue, body: 'Details' }, deferred: true } });
  await ui.tap('detail', 0);
  t.mock.timers.tick(300);
  ui.win.navigator = {};
  await ui.tap('copy-id');
  assert.ok(ui.find('.co-feedback[data-kind="warn"]'));
  await ui.tap('stop');
  assert.equal(ui.panel.busy, null);
  assert.ok(ui.btn('reload-discussion'));
  finish({ ok: true, issue, comments: [{ author: 'Late', body: 'Late result' }] });
  await next();
  assert.doesNotMatch(ui.root.textContent, /Late result/);
});

test('a missing delivery receipt cannot be promoted to success or select an unrelated record', async () => {
  const ui = await mount({ start: { ok: true }, project: { branch: 'demo', clean: true } });
  await ui.menu('manual');
  await ui.tap('new');
  await ui.choose('projectId', 0);
  ui.fill('alias', 'Example');
  ui.fill('text', 'Check');
  await ui.tap('review');
  ui.routes.state = linked;
  await ui.tap('dispatch');
  assert.ok(ui.find('.co-feedback[data-kind="uncertain"]'));
  assert.equal(ui.btn('dispatch'), null);
  ui.click(ui.find('.co-note [data-emphasis]'));
  assert.equal(ui.doc.activeElement, ui.btn('links'));
  assert.equal(ui.panel.selected, null);
  assert.equal(ui.requests.filter(([op]) => op === 'start').length, 1);
});

test('copy and grouping share a stack, and a warning takes focus without replaying suppressed results', async () => {
  const ui = await mount({ state: linked }, { projectGroup: async () => true });
  ui.win.navigator = { clipboard: { writeText: async () => {} } };
  await ui.tap('links');
  await ui.tap('link', 0);
  ui.fill('draft', 'A');
  await ui.tap('copy');
  await ui.tap('group');
  await ui.tap('copy');
  assert.equal(ui.root.querySelectorAll('.co-notices-live').length, 1);
  assert.equal(ui.root.querySelectorAll('.co-notice').length, 2);
  assert.equal(ui.find('.co-notice-count').textContent, '×2');
  const close = ui.find('.co-notice-close');
  close.focus();
  ui.panel.message('Confirm connection', 'warn', 'detail', { label: 'Check', run() {} });
  assert.equal(ui.doc.activeElement, ui.find('.co-note-actions button'));
  assert.ok(!ui.find('.co-notice'));
  ui.panel.message('Suppressed', 'info');
  assert.doesNotMatch(ui.root.textContent, /Suppressed/);
  ui.click(ui.find('.co-note-actions button'));
  assert.equal(ui.doc.activeElement, ui.btn('copy'));
  assert.equal(ui.find('.co-notice'), null);
  ui.panel.close();
});

test('new scene receives focused notices only after the successor is mounted', async () => {
  const ui = await mount({ list: { items: [issue] }, detail: { issue } });
  await ui.tap('detail', 0);
  ui.panel.message('From detail', 'success', 'detail');
  ui.panel.message('From list', 'info', 'list');
  assert.equal(ui.root.querySelectorAll('.co-notices').length, 2);
  const stacks = [...ui.panel.feedback.stacks.values()];
  ui.find('.co-notice-close').focus();
  ui.panel.act('settings');
  assert.equal(ui.doc.activeElement, ui.find('.mc-title'));
  assert.ok(stacks.every(s => s.disposed));
  assert.equal(ui.root.querySelectorAll('.co-notices-live').length, 0);
  assert.equal(ui.root.querySelectorAll('.co-notice').length, 0);
  ui.panel.close();
});

test('close disposes without restoring local focus and invalidates a pending clipboard write on reopen', async () => {
  let finish;
  const ui = await mount({ list: { items: [issue] }, detail: { issue } });
  await ui.tap('detail', 0);
  ui.win.navigator = { clipboard: { writeText: () => new Promise(resolve => { finish = resolve; }) } };
  await ui.tap('copy-id');
  const old = ui.panel.feedback;
  ui.panel.message('Previous');
  const oldStack = [...old.stacks.values()][0];
  ui.find('.co-notice-close').focus();
  let restored = 0;
  ui.panel.restoreFocus = () => { restored++; };
  ui.panel.close();
  assert.equal(restored, 0);
  assert.ok(old.disposed && oldStack.disposed);
  await ui.panel.open();
  ui.panel.message('Reopened');
  finish();
  await next();
  old.show({ kind: 'success', title: 'Late', targets: [ui.root] });
  assert.equal(ui.root.querySelectorAll('.co-notice').length, 1);
  assert.equal(ui.find('.co-notice-title').textContent, 'Reopened');
  assert.ok(!ui.root.textContent.includes('编号已复制'));
  ui.panel.close();
});

test('inline validation and link confirmation clear the stack and hold keyboard focus', async () => {
  const ui = await mount({ list: { items: [issue] }, detail: { issue } });
  await ui.tap('detail', 0);
  ui.panel.message('Previous');
  ui.find('.co-notice-close').focus();
  ui.panel.act('external', ui.btn('external', 0));
  assert.equal(ui.doc.activeElement, ui.btn('web-close'));
  assert.ok(!ui.find('.co-notice'));
  ui.panel.back();
  await ui.menu('manual');
  ui.panel.message('Now');
  ui.find('.co-notice-close').focus();
  ui.panel.act('review');
  assert.equal(ui.doc.activeElement, ui.field('alias'));
  assert.ok(ui.find('.mc-field-error') && !ui.find('.co-notice'));
  ui.panel.message('Later', 'success');
  assert.ok(!ui.find('.co-notice'));
  ui.panel.close();
});

test('return and linked tabs start on the live destination and cancel the prior transition', async t => {
  const ui = await mount({ list: { items: [issue] }, detail: { issue } });
  const proto = Object.getPrototypeOf(ui.root);
  const frames = [];
  t.after(() => { delete proto.animate; });
  proto.animate = function (steps, timing) {
    const frame = { el: this, steps, timing, cancelled: false };
    frames.push(frame);
    return { cancel: () => { frame.cancelled = true; } };
  };
  await ui.tap('workspace');
  await ui.tap('detail', 0);
  const detail = frames.at(-1);
  assert.ok(detail.el.classList.contains('mc-detail'));
  await ui.tap('back');
  assert.equal(detail.cancelled, true);
  assert.equal(ui.doc.activeElement, ui.btn('detail', 0));
  const list = frames.at(-1);
  assert.ok(list.el.classList.contains('mc-split'));
  await ui.tap('links');
  assert.equal(list.cancelled, true);
  const links = frames.at(-1);
  assert.ok(links.el.classList.contains('mc-empty') && links.el.isConnected);
  assert.ok(!ui.doc.querySelector('.co-copy'));
  assert.ok(frames.every(x => !x.timing.delay && x.steps.every(f => f.opacity >= .9)));
  ui.panel.close();
  assert.ok(links.cancelled);
});

const wtCheck = { branch: 'main', clean: false, worktree: true, commit: '3210abc987',
  worktreeRoot: '/sample/Calendar/.worktrees', worktreeSuffix: '5831ab' };
const referenceBody = [
  '<!-- sync:demo:457:start -->', '## Demo · Calendar', '', '- 编号：REF-278',
  '<!-- sync:demo:457:end -->',
  '<!-- sync:sample:987:start -->', '## Sample', '- Key: ABC-8',
  '<!-- sync:sample:987:end -->',
].join('\n');

async function worktreeForm(project = wtCheck, body = referenceBody) {
  const ui = await mount({ list: { items: [issue] }, detail: { issue: { ...issue, body } }, project, start: linked }, { projectGroup: async () => true });
  await ui.tap('detail', 0);
  await ui.tap('start');
  ui.fill('alias', 'Demo');
  ui.fill('text', 'Check dates.');
  await ui.choose('projectId', 0);
  return ui;
}

test('worktree UI offers explicit reference shortcuts beside the editable branch and preserves local drafts', async () => {
  const { panel, requests, btn, field, root, tap, fill, doc } = await worktreeForm();
  assert.equal(btn('isolated').getAttribute('aria-pressed'), 'true');
  assert.equal(btn('review').disabled, false);
  assert.match(root.textContent, /不带入未提交改动/);
  assert.equal(field('worktreeBranch').value, '');
  assert.ok(root.textContent.includes('REF-278') && root.textContent.includes('ID 457') && root.textContent.includes('ABC-8'));
  assert.doesNotMatch(root.textContent, /sync:/);
  await tap('review');
  assert.equal(doc.activeElement, field('worktreeBranch'));
  await tap('branch-ref', 0);
  assert.equal(field('worktreeBranch').value, 'feature/REF-278');
  assert.ok(root.textContent.includes('/sample/Calendar/.worktrees/feature-REF-278-5831ab'));
  assert.equal(field('worktreeBranch').getAttribute('aria-invalid'), null);
  await tap('branch-ref', 1);
  assert.equal(field('worktreeBranch').value, 'feature/ABC-8');
  fill('worktreeBranch', 'fix/ABC-8-calendar');
  assert.ok(root.textContent.includes('/sample/Calendar/.worktrees/fix-ABC-8-calendar-5831ab'));
  await tap('current');
  assert.equal(field('worktreeBranch'), null);
  assert.equal(btn('review').disabled, false);
  assert.match(root.textContent, /有未提交改动/);
  await tap('isolated');
  assert.equal(field('worktreeBranch').value, 'fix/ABC-8-calendar');
  await tap('review');
  assert.equal(panel.page, 'confirm');
  assert.match(root.textContent, /main · 3210abc987/);
  assert.ok(root.textContent.includes('/sample/Calendar/.worktrees/fix-ABC-8-calendar-5831ab'));
  assert.ok(root.textContent.includes('fix/ABC-8-calendar-5831ab') && root.textContent.includes('ABC-8'));
  await tap('back');
  assert.equal(field('text').value, 'Check dates.');
  assert.equal(field('worktreeBranch').value, 'fix/ABC-8-calendar');
  assert.equal(requests.some(([op]) => op === 'start'), false);
  await tap('review');
  await tap('dispatch');
  assert.deepEqual(requests.at(-1), ['start', { projectId: 'target-p', connectionId: 'a', issueId: 'i',
    alias: 'Demo', text: 'Check dates.', branch: 'main', worktreeBranch: 'fix/ABC-8-calendar', permission: 'ask' }]);
});

test('worktree UI never infers a reference from plain text and a clean direct start drops the branch draft', async () => {
  const ui = await worktreeForm({ ...wtCheck, clean: true }, 'REF-456\n- 编号：REF-999');
  const { btn, field, root, requests, tap } = ui;
  assert.equal(btn('current').getAttribute('aria-pressed'), 'true');
  assert.equal(field('worktreeBranch'), null);
  await tap('isolated');
  assert.doesNotMatch(root.textContent, /REF-456|REF-999/);
  await tap('branch-ref', 0);
  assert.equal(field('worktreeBranch').value, 'feature/DEMO-2');
  await tap('current');
  await tap('review');
  await tap('dispatch');
  assert.equal(requests.at(-1)[0], 'start');
  assert.ok(!Object.hasOwn(requests.at(-1)[1], 'worktreeBranch'));
});

test('invalid and conflicting branch names stay in the form and cannot be resubmitted unchanged', async () => {
  const { tap, field, fill, doc, routes, panel, requests } = await worktreeForm();
  for (const name of ['HEAD', 'feature/../x', 'bad branch', 'new.lock', 'bad;task']) {
    fill('worktreeBranch', name);
    await tap('review');
    assert.equal(doc.activeElement, field('worktreeBranch'));
    assert.equal(field('worktreeBranch').getAttribute('aria-invalid'), 'true');
    assert.equal(panel.page, 'prepare');
  }
  routes.start = { ok: false, error: 'BRANCH_EXISTS' };
  await tap('branch-ref', 0);
  await tap('review');
  await tap('dispatch');
  assert.equal(field('worktreeBranch').value, 'feature/REF-278');
  assert.equal(field('worktreeBranch').getAttribute('aria-invalid'), 'true');
  await tap('branch-ref', 0);
  assert.equal(field('worktreeBranch').getAttribute('aria-invalid'), 'true');
  await tap('review');
  assert.equal(panel.page, 'prepare');
  await tap('branch-ref', 1);
  assert.equal(field('worktreeBranch').getAttribute('aria-invalid'), null);
  await tap('review');
  assert.equal(panel.page, 'confirm');
  assert.equal(requests.filter(([op]) => op === 'start').length, 1);
});

test('a changed issue returns to a locked detail, restoring only the local draft after refresh', async () => {
  const { tap, routes, field, btn, choose, requests } = await worktreeForm();
  routes.start = { ok: false, error: 'STALE' };
  await tap('branch-ref', 0);
  await tap('review');
  await tap('dispatch');
  assert.ok(!btn('dispatch') && !btn('start') && btn('reload-issue'));
  await tap('reload-issue');
  await tap('start');
  assert.equal(field('alias').value, 'Demo');
  assert.equal(field('text').value, 'Check dates.');
  assert.equal(field('projectId').value, '');
  await choose('projectId', 0);
  assert.equal(field('worktreeBranch').value, 'feature/REF-278');
  assert.equal(requests.filter(([op]) => op === 'start').length, 1);
});

test('an isolated task with an incomplete checkout is inspectable without sending or grouping', async () => {
  const ui = await worktreeForm();
  ui.routes.start = { ok: false, error: 'WORKTREE_SETUP', bindingId: binding.id };
  ui.routes.state = { ...state, bindings: [{ ...binding, taskId: '', connectionId: first.id, issueId: issue.id, alias: 'Demo',
    kind: 'task', worktreeBranch: 'feature/REF-278', pending: true, preparing: true }] };
  await ui.tap('branch-ref', 0);
  await ui.tap('review');
  await ui.tap('dispatch');
  assert.ok(ui.btn('unbind') && !ui.btn('open') && !ui.btn('dispatch') && !ui.btn('group') && !ui.btn('copy'));
  assert.equal(ui.root.textContent.match(/未发送指令/g).length, 1);
});

const projectWorktree = '.worktrees/feature-REF-278-5831ab';

test('a worktree review shows the full local path and the receipt keeps only the project-relative location', async () => {
  const ui = await worktreeForm();
  const { tap, btn, root, requests } = ui;
  const accepted = { ...binding, alias: 'Demo', project: 'Project', connectionId: first.id, issueId: issue.id, kind: 'task',
    worktreeDir: projectWorktree, worktreeBranch: 'feature/REF-278', taskId: 'project-desk', pending: true, preparing: false };
  await tap('branch-ref', 0);
  await tap('review');
  assert.ok(root.textContent.includes('/sample/Calendar/' + projectWorktree));
  assert.match(root.textContent, /所选项目的根目录启动/);
  assert.doesNotMatch(root.textContent, /独立对话目录/);
  ui.routes.state = { ...state, bindings: [accepted] };
  ui.routes.start = { ok: false, error: 'PROJECT_UNVERIFIED', bindingId: binding.id };
  await tap('dispatch');
  assert.ok(btn('verify-project') && btn('open') && !btn('group') && !btn('dispatch'));
  assert.match(root.textContent, /项目待核实/);
  assert.ok(!root.textContent.includes('投递结果待核实'));
  assert.equal(requests.filter(([op]) => op === 'start').length, 1);
  assert.ok(!Object.hasOwn(requests.find(([op]) => op === 'start')[1], 'worktreeDir'));
  assert.doesNotMatch(JSON.stringify(requests), /5831ab|\/sample\//);
  const done = { ...accepted, pending: undefined, preparing: undefined };
  ui.routes.verifyProject = { ...state, bindings: [done], binding: done };
  await tap('verify-project');
  assert.deepEqual(requests.at(-1), ['verifyProject', { id: accepted.id }]);
  assert.ok(!btn('verify-project') && btn('open') && btn('group'));
  assert.ok(root.textContent.includes(projectWorktree));
  assert.equal(requests.filter(([op]) => op === 'start').length, 1);
});

test('a missing worktree receipt can be looked up but cannot be resubmitted', async () => {
  const row = { ...binding, taskId: '', kind: 'task', worktreeBranch: 'topic', worktreeDir: projectWorktree, pending: true, preparing: false };
  const ui = await mount({ state: { ...state, bindings: [row] }, verifyProject: { ok: false, error: 'PROJECT_UNVERIFIED' } });
  await ui.tap('links');
  await ui.tap('link', 0);
  assert.match(ui.btn('verify-project').textContent, /回执/);
  assert.ok(!ui.btn('open') && !ui.btn('group') && !ui.btn('dispatch'));
  ui.routes.state = { ...state, bindings: [{ ...row, taskId: 'project-desk' }] };
  await ui.tap('verify-project');
  assert.ok(ui.btn('open') && !ui.btn('group'));
  assert.match(ui.btn('verify-project').textContent, /核对项目/);
  assert.deepEqual(ui.requests.map(([op]) => op), ['state', 'list', 'verifyProject', 'state']);
});

test('the path preview follows the selected root and branch without trusting a supplied path or submitting one', async () => {
  const ui = await worktreeForm();
  const preview = () => ui.find('.mc-checkout-path')?.textContent;
  const { tap, fill, btn } = ui;
  assert.equal(preview(), '');
  fill('worktreeBranch', 'feature/日期/REF-42');
  const location = '/sample/Calendar/.worktrees/feature-日期-REF-42-5831ab';
  assert.equal(preview(), location);
  await tap('review');
  assert.ok(ui.root.textContent.includes(location));
  await tap('back');
  assert.equal(preview(), location);
  fill('worktreeBranch', 'feature/../invalid');
  assert.equal(preview(), '');
  fill('worktreeBranch', '日'.repeat(42) + '/' + '期'.repeat(41));
  await tap('review');
  assert.ok(!btn('dispatch'));
  assert.match(ui.root.textContent, /缩短分支名/);
  fill('worktreeBranch', 'fix/date');
  await tap('review');
  ui.routes.start = { ok: false, error: 'WORKTREE_CONFLICT' };
  await tap('dispatch');
  assert.equal(btn('review').disabled, true);
  assert.match(ui.root.textContent, /已被占用/);
  ui.routes.project = { ...wtCheck, worktreeSuffix: '91234e' };
  await tap('project');
  assert.equal(preview(), '/sample/Calendar/.worktrees/fix-date-91234e');
  assert.equal(ui.requests.filter(([op]) => op === 'start').length, 1);
  assert.ok(!JSON.stringify(ui.requests).includes('/sample/'));
});

test('opening a connected board loads only the first assigned page once, with explicit refresh and no polling', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-03-02T00:00:00Z') });
  const ui = await mount({ list: { items: [issue], hasMore: true, nextOffset: 20 } });
  assert.deepEqual(ui.requests, [['state', {}], assignedPage]);
  assert.ok(ui.btn('detail') && ui.btn('next'));
  assert.equal(ui.doc.activeElement, ui.btn('issues'));
  assert.equal(ui.btn('list').getAttribute('aria-label'), '刷新');
  assert.doesNotMatch(ui.root.textContent, /尚未读取看板|读取我的任务/);
  ui.fill('query', 'Round');
  await ui.panel.open();
  ui.panel.update();
  await ui.tap('links');
  await ui.tap('issues');
  await ui.menu('settings');
  ui.panel.back();
  t.mock.timers.tick(120000);
  assert.equal(ui.field('query').value, 'Round');
  assert.deepEqual(ui.requests.slice(2), [searched('Round')], 'what was typed is searched for, once');
  await next();
  await ui.tap('clear-query');
  ui.routes.list = { items: [], hasMore: false };
  await ui.tap('list');
  assert.match(ui.root.textContent, /还没有分配给你的任务/);
  await ui.tap('links');
  await ui.tap('issues');
  t.mock.timers.tick(120000);
  assert.equal(ui.requests.length, 4);
  ui.panel.close();
  await ui.panel.open();
  await next();
  assert.deepEqual(ui.requests.slice(-2), [['state', {}], assignedPage]);
  assert.equal(ui.requests.length, 6);
  ui.panel.close();
});

test('a cancelled initial load never retries itself and a failed load offers an explicit retry', async () => {
  let finish;
  const ui = await mount({ list: () => new Promise(resolve => { finish = resolve; }) });
  assert.equal(ui.panel.busy.op, 'list');
  assert.equal(ui.panel.back(), true);
  finish({ ok: true, items: [issue] });
  await next();
  await ui.menu('settings');
  await ui.tap('issues');
  assert.ok(!ui.btn('detail'));
  assert.equal(ui.requests.length, 2);
  ui.routes.list = { ok: false, error: 'TIMEOUT' };
  await ui.tap('list');
  assert.ok(ui.btn('retry-read'));
  ui.routes.list = { items: [issue] };
  await ui.tap('retry-read');
  assert.ok(ui.btn('detail'));
  assert.deepEqual(ui.requests, [['state', {}], assignedPage, freshPage, freshPage]);
  ui.panel.close();
});

test('no automatic query without an active verified connection and list capability', async () => {
  for (const initial of [{ ...state, enabled: false }, { ...state, active: '' }, { ...state, active: 'missing' },
    { ...state, connections: [{ ...first, capabilities: { browse: true, search: true, list: false } }] }]) {
    const ui = await mount({ state: initial });
    assert.deepEqual(ui.requests, [['state', {}]]);
    ui.panel.close();
  }
});

test('a local unlink keeps the assigned list, filter and scroll without restarting a stopped load', async () => {
  for (const stop of [false, true]) {
    let finish;
    const ui = await mount({
      state: linked, unbind: state,
      list: stop ? () => new Promise(resolve => { finish = resolve; }) : { items: [issue] },
    });
    if (stop) {
      assert.ok(ui.panel.back());
      finish({ ok: true, items: [issue] });
      await next();
    } else {
      ui.fill('query', 'hikes');
      ui.find('.mc-master .mc-scroll').scrollTop = 72;
    }
    await ui.tap('links');
    await ui.tap('link', 0);
    await ui.tap('unbind');
    await ui.tap('issues');
    assert.deepEqual(ui.requests, [['state', {}], assignedPage, ['unbind', { id: binding.id }]]);
    if (stop) {
      assert.ok(!ui.btn('detail') && ui.btn('list'));
    } else {
      assert.equal(ui.field('query').value, 'hikes');
      assert.equal(ui.find('.mc-master .mc-scroll').scrollTop, 72);
      assert.ok(ui.btn('detail'));
    }
    ui.panel.close();
  }
});

const localOptions = [
  { id: 'root-ref', branch: 'main', checkedOut: true },
  { id: 'calendar-ref', branch: 'feature/REF-278', checkedOut: true },
  { id: 'other-ref', branch: 'fix/issue', checkedOut: false },
  ...Array.from({ length: 6 }, (_, i) => ({ id: 'choice-' + i, branch: 'topic/' + i, checkedOut: false })),
];
const chooseLocal = ({ branchId }) => {
  const { branch, checkedOut } = localOptions.find(b => b.id === branchId);
  return { ok: true, branch, checkedOut, clean: !checkedOut, commit: 'ba98fe1032',
    worktreeDir: checkedOut ? '/sample/old location/calendar' : '/sample/Calendar/.worktrees/fix-issue-5831ab' };
};

test('dirty current checkout only warns and never creates a new branch', async () => {
  const ui = await worktreeForm({ branch: 'main', clean: false });
  assert.equal(ui.btn('review').disabled, false);
  assert.match(ui.root.textContent, /未提交改动/);
  await ui.tap('review');
  assert.ok(ui.btn('dispatch'));
  assert.match(ui.root.textContent, /未提交改动/);
  await ui.tap('dispatch');
  assert.deepEqual(ui.requests.at(-1), ['start', { projectId: 'target-p', branch: 'main', alias: 'Demo', text: 'Check dates.',
    connectionId: first.id, issueId: issue.id, permission: 'ask' }]);
});

test('an existing base name offers both a distinct new branch and reuse of a dirty checked-out branch', async () => {
  const ui = await worktreeForm({ ...wtCheck, branches: localOptions });
  await ui.tap('branch-ref', 0);
  assert.ok(!ui.btn('use-branch').hidden);
  await ui.tap('review');
  assert.match(ui.root.textContent, /feature\/REF-278-5831ab/);
  assert.match(ui.root.textContent, /\.worktrees\/feature-REF-278-5831ab/);
  await ui.tap('back');
  ui.routes.project = chooseLocal;
  await ui.tap('use-branch');
  assert.deepEqual(ui.requests.at(-1), ['project', { projectId: 'target-p', branchId: 'calendar-ref' }]);
  assert.ok(!ui.btn('review').disabled);
  assert.ok(ui.root.textContent.includes('/sample/old location/calendar'));
  await ui.tap('review');
  assert.match(ui.root.textContent, /复用已有工作树/);
  assert.match(ui.root.textContent, /有未提交改动/);
  assert.doesNotMatch(ui.root.textContent, /5831ab/);
  assert.ok(!ui.requests.some(([op]) => op === 'start'));
  await ui.tap('dispatch');
  assert.deepEqual(ui.requests.at(-1), ['start', { projectId: 'target-p', branchId: 'calendar-ref', branch: 'feature/REF-278',
    alias: 'Demo', text: 'Check dates.', connectionId: first.id, issueId: issue.id, permission: 'ask' }]);
  assert.doesNotMatch(JSON.stringify(ui.requests), /old location|worktreeDir/);
});

test('a worktree on a drive of Windows is as good as any other, one without a place is not', async () => {
  for (const [worktreeDir, taken] of [['D:/trees/calendar', true], ['trees/calendar', false]]) {
    const ui = await worktreeForm({ ...wtCheck, branches: localOptions });
    ui.routes.project = (p) => ({ ...chooseLocal(p), worktreeDir });
    await ui.tap('branch-ref', 0);
    await ui.tap('use-branch');
    assert.deepEqual([!ui.btn('review').disabled, ui.root.textContent.includes(worktreeDir)], [taken, taken], worktreeDir);
  }
});

test('existing branch filters retain the server-issued choice and a fresh tree never renames it', async () => {
  const ui = await worktreeForm({ ...wtCheck, branches: localOptions });
  ui.routes.project = chooseLocal;
  await ui.tap('reuse');
  assert.ok(ui.btn('review').disabled);
  ui.fill('branchFilter', 'issue');
  assert.doesNotMatch(ui.field('branchIndex').textContent, /topic\/1/);
  await ui.choose('branchIndex', 2);
  assert.equal(ui.btn('review').disabled, false);
  assert.match(ui.root.textContent, /将新建工作树/);
  assert.ok(ui.root.textContent.includes('/sample/Calendar/.worktrees/fix-issue-5831ab'));
  ui.fill('branchFilter', 'other');
  assert.ok(ui.btn('review').disabled);
  assert.doesNotMatch(ui.root.textContent, /5831ab/);
  ui.fill('branchFilter', '');
  await ui.choose('branchIndex', 2);
  await ui.tap('review');
  assert.match(ui.root.textContent, /检出已有分支/);
  assert.doesNotMatch(ui.root.textContent, /fix\/issue-5831ab/);
  await ui.tap('dispatch');
  const payload = ui.requests.at(-1)[1];
  assert.equal(payload.branchId, 'other-ref');
  assert.equal(payload.branch, 'fix/issue');
  assert.equal(payload.worktreeBranch, undefined);
});

test('a stopped or rejected branch inspection cannot leave the old selection ready for dispatch', async () => {
  const ui = await worktreeForm({ ...wtCheck, branches: localOptions });
  await ui.tap('reuse');
  ui.routes.project = chooseLocal;
  await ui.choose('branchIndex', 1);
  let finish;
  ui.routes.project = () => new Promise(resolve => { finish = resolve; });
  await ui.choose('branchIndex', 2);
  ui.panel.back();
  finish(chooseLocal({ branchId: 'other-ref' }));
  await next();
  assert.equal(ui.btn('review').disabled, true);
  assert.doesNotMatch(ui.root.textContent, /old location|fix-issue-5831ab/);
  assert.equal(ui.field('branchIndex').value, '');
  ui.routes.project = chooseLocal;
  await ui.choose('branchIndex', 2);
  assert.equal(ui.btn('review').disabled, false);
  ui.routes.project = { ok: false, error: 'WORKTREE_UNAVAILABLE' };
  await ui.choose('branchIndex', 1);
  assert.equal(ui.btn('review').disabled, true);
  assert.ok(ui.field('branchIndex'));
  assert.ok(!ui.requests.some(([op]) => op === 'start'));
});

test('searching by checkout folder shows the associated branch without ever sending the folder to the service', async () => {
  const branches = localOptions.map(b => b.checkedOut && b.branch !== 'main' ? { ...b, treeName: 'Calendar-local' } : b);
  const ui = await worktreeForm({ ...wtCheck, branches });
  await ui.tap('reuse');
  ui.fill('branchFilter', 'calendar-LOCAL');
  assert.match(ui.field('branchIndex').textContent, /feature\/REF-278/);
  assert.doesNotMatch(ui.field('branchIndex').textContent, /topic\/1/);
  ui.routes.project = chooseLocal;
  await ui.choose('branchIndex', 1);
  assert.deepEqual(ui.requests.at(-1), ['project', { projectId: 'target-p', branchId: 'calendar-ref' }]);
  assert.ok(!ui.btn('review').disabled);
});

test('a failed post-checkout identity check keeps the local record but never restores old board rows', async () => {
  const ui = await worktreeForm();
  await ui.tap('branch-ref', 0);
  await ui.tap('review');
  const pending = { ...binding, kind: 'task', pending: true, preparing: true, taskId: '', alias: 'Demo',
    issueId: issue.id, connectionId: first.id, worktreeBranch: 'topic-a7c03b' };
  ui.routes.start = { ok: false, error: 'WORKTREE_SETUP', boardError: 'ACTOR_CHANGED', bindingId: pending.id };
  ui.routes.state = { ...state, bindings: [pending] };
  await ui.tap('dispatch');
  assert.ok(ui.panel.selected?.preparing);
  assert.match(ui.root.textContent, /未发送指令/);
  await ui.tap('issues');
  assert.ok(!ui.btn('detail'));
  assert.doesNotMatch(ui.root.textContent, /Round hikes/);
  assert.equal(ui.requests.filter(([op]) => op === 'list').length, 1);
});

test('switching projects discards the last checked-out branch, folder and preview suffix', async () => {
  const ui = await mount({ targets: { tasks: [], projects: [
    { id:'first-project', label:'Calendar #1' }, { id:'second-project', label:'Calendar #2' }
  ] }, project: { ...wtCheck, branches: localOptions } });
  await ui.menu('manual');
  ui.fill('alias', 'Sample');
  ui.fill('text', 'Check dates.');
  await ui.choose('projectId', 0);
  await ui.tap('reuse');
  ui.routes.project = chooseLocal;
  await ui.choose('branchIndex', 1);
  assert.ok(!ui.btn('review').disabled && ui.root.textContent.includes('old location'));
  ui.routes.project = { ...wtCheck, worktreeRoot: '/sample/other/.worktrees', worktreeSuffix: 'ca082d',
    branches: [{ id: 'other', branch: 'release', checkedOut: true }] };
  await ui.choose('projectId', 1);
  assert.equal(ui.panel.entry.selectedBranch, null);
  assert.equal(ui.panel.entry.branchIndex, '');
  ui.fill('worktreeBranch', 'feature/demo');
  await ui.tap('review');
  assert.match(ui.root.textContent, /Calendar #2/);
  assert.ok(ui.root.textContent.includes('/sample/other/.worktrees/feature-demo-ca082d'));
  assert.doesNotMatch(ui.root.textContent, /old location|5831ab|Calendar #1/);
  assert.ok(!ui.requests.some(([op]) => op === 'start'));
});

test('losing identity clears local comment drafts and selections without removing saved links', async () => {
  const ui = await mount({state:linked,list:{items:[issue]},detail:{ok:false,error:'ACTOR_CHANGED'}});
  await ui.tap('links');
  await ui.tap('link',0);
  ui.fill('draft','Local draft');
  assert.ok(ui.panel.notes.size);
  await ui.tap('issues');
  await ui.tap('detail',0);
  assert.equal(ui.panel.notes.size,0);
  assert.equal(ui.panel.selected,null);
  await ui.tap('links');
  await ui.tap('link',0);
  assert.equal(ui.field('draft').value,'');
  assert.equal(ui.panel.selected.taskId,binding.taskId);
  assert.ok(!ui.requests.some(([op]) => op === 'unbind'));
});

test('linked receipts show independent project and startup evidence, including a second partial check', async () => {
  for (const mode of ['current', 'new', 'attach', 'reuse']) {
    const opens = [];
    const received = { ...binding, kind:'task', pending:true, preparing:false,
      ...(mode === 'current' ? {} : {worktreeBranch:'feature/dates', worktreeMode:mode === 'new' ? undefined : mode}) };
    const result = (project, cwd) => ({...received,placement:{project,cwd}});
    const ui = await mount({state:{...state,bindings:[result('waiting','root')]}, verifyProject:{ok:false,error:'PROJECT_UNVERIFIED'}},
      {openTask:async id => {opens.push(id);return true}, projectGroup:async () => true});
    const {root,btn,tap,requests} = ui;
    await tap('links');
    await tap('link',0);
    const status = () => ui.find('.mc-placement').textContent;
    assert.match(status(),/Cindy 已接收/);
    assert.match(status(),/列表中暂未找到/);
    assert.match(status(),/已核实 · 项目根目录/);
    assert.equal(status().includes('按指令进入，执行目录未核实'),mode!=='current');
    assert.ok(!btn('group')&&!btn('dispatch'));
    for (const [project,cwd,message] of [
      ['unsupported','denied','当前宿主不支持核对'],['denied','unknown','无查看权限'],
      ['mismatch','root','与所选项目不符'],['verified','mismatch','与项目根目录不符'],
      ['verified','unsupported','当前宿主不支持核对'],
    ]) {
      ui.routes.state = {...state,bindings:[result(project,cwd)]};
      await tap('verify-project');
      assert.ok(status().includes(message));
      assert.ok(btn('open')&&!btn('group')&&!btn('dispatch'));
      assert.equal(btn('verify-project').textContent.includes('核对目录'),project === 'verified');
      await tap('open');
      assert.equal(opens.at(-1),received.taskId);
    }
    const done={ ...received,pending:undefined,preparing:undefined,placement:{project:'verified',cwd:'root'} };
    ui.routes.verifyProject={...state,bindings:[done],binding:done};
    await tap('verify-project');
    assert.ok(btn('group')&&btn('open')&&!btn('verify-project'));
    assert.ok(status().includes('已核实 · ' + received.project)&&status().includes('已核实 · 项目根目录'));
    assert.equal(status().includes('执行目录未核实'),mode !== 'current');
    assert.ok(!root.innerHTML.includes(received.taskId));
    assert.ok(!requests.some(([op]) => ['start','bind','edit'].includes(op)));
    ui.panel.close();
  }
});

test('a link that was not checked yet never claims that a startup directory was verified', async () => {
  const fresh = {...binding,kind:'task',worktreeBranch:'topic/old',pending:true,preparing:false};
  const ui = await mount({state:{...state,bindings:[fresh]}});
  await ui.tap('links');
  await ui.tap('link',0);
  assert.match(ui.find('.mc-placement').textContent,/未提供核验信息/);
  assert.doesNotMatch(ui.find('.mc-placement').textContent,/已核实/);
  assert.ok(ui.btn('open')&&!ui.btn('dispatch'));
});

test('review discloses missing observation and distinguishes instruction-based worktrees from the host start folder', async () => {
  const ui = await worktreeForm({...wtCheck,observationMissing:true});
  await ui.tap('branch-ref',0);
  await ui.tap('review');
  assert.match(ui.root.textContent,/当前宿主不支持核对项目列表/);
  assert.match(ui.root.textContent,/宿主未指定工作树为启动目录/);
  assert.ok(ui.btn('dispatch')&&!ui.requests.some(([op])=>op==='start'));
});

test('a host without a task opener offers a user-initiated copy of the original ID only', async () => {
  const pending = {...binding,kind:'task',pending:true,preparing:false,placement:{project:'unsupported',cwd:'unsupported'}};
  const ui = await mount({state:{...state,bindings:[pending]}},{openTask:async()=>false});
  const copied=[];
  ui.win.navigator={clipboard:{writeText:async id=>{copied.push(id)}}};
  await ui.tap('links');
  await ui.tap('link',0);
  await ui.tap('open');
  assert.equal(copied.length,0);
  assert.match(ui.root.textContent,/复制会话 ID/);
  assert.ok(!ui.root.innerHTML.includes(pending.taskId));
  ui.click(ui.find('.co-note-actions [data-emphasis]'));
  await next();
  assert.deepEqual(copied,[pending.taskId]);
  assert.ok(!ui.requests.some(([op])=>op==='start'||op==='bind'));
  ui.panel.close();
});

test('an unsaved receipt is distinct from a verified root and can be manually copied only on request', async () => {
  const b = {...binding, kind:'task', pending:true, preparing:false, receiptUnsaved:true, placement:{project:'verified',cwd:'root'}};
  const ui=await mount({state:{...state,bindings:[b]}},{openTask:async()=>false});
  ui.win.navigator={clipboard:{writeText:async()=>{throw Error('unavailable')}}};
  await ui.tap('links');
  await ui.tap('link',0);
  assert.match(ui.root.textContent,/回执待保存/);
  assert.match(ui.find('.mc-placement').textContent,/已核实 · 项目根目录/);
  assert.match(ui.btn('verify-project').textContent,/核对并保存/);
  assert.equal(ui.find('.mc-task-id input'),null);
  await ui.tap('open');
  assert.equal(ui.find('.mc-task-id input'),null);
  ui.click(ui.find('.co-note-actions [data-emphasis]'));
  await next();
  const input=ui.find('.mc-task-id input');
  assert.equal(input.value,b.taskId);
  assert.ok(input.hasAttribute('readonly'));
  assert.equal(ui.doc.activeElement,input);
  await ui.tap('back');
  assert.equal(ui.find('.mc-task-id input'),null);
  assert.ok(!ui.requests.some(([op])=>['start','bind','edit'].includes(op)));
  ui.panel.close();
});

test('connection discovery names its source and marks profile and workspace boundaries before account reads',async()=>{
  const ui=await mount({state:{enabled:false},toggle:{enabled:true,connections:[]},
    detect:{...detected,candidates:[candidate,defaultCandidate]}});
  await ui.tap('enable');
  assert.match(ui.root.textContent,/来自本机 CLI/);
  assert.match(ui.root.textContent,/核对账号和工作区/);
  assert.ok(ui.btn('candidate',0).textContent.includes(first.profile));
  assert.ok(ui.btn('candidate',1).textContent.includes('CLI 默认配置'));
  assert.deepEqual(ui.requests.map(([op])=>op),['state','toggle','detect']);
  ui.panel.close();
});

test('list-only clients explain disabled issue rows, and a cleared branch selection announces the next action',async()=>{
  const ui=await mount({state:{...state,connections:[{...first,capabilities:{list:true,get:false}}]},list:{items:[issue]}});
  assert.ok(ui.btn('detail',0).disabled);
  assert.equal(ui.btn('detail',0).getAttribute('aria-describedby'),'mc-detail-unavailable');
  assert.match(ui.find('.mc-master #mc-detail-unavailable').textContent,/不支持详情/);
  ui.panel.close();
  const form=await worktreeForm({...wtCheck,branches:localOptions});
  await form.tap('reuse');
  assert.match(form.find('#mc-review-reason').textContent,/请选择已有分支或工作树/);
  form.routes.project=chooseLocal;
  await form.choose('branchIndex',1);
  assert.equal(form.btn('review').getAttribute('aria-describedby'),null);
  form.fill('branchFilter','elsewhere');
  assert.ok(form.btn('review').disabled&&!form.find('#mc-review-reason').hidden);
  form.panel.close();
});

test('external attributes, click-to-copy, confirmed web preview and branch naming share the same reference', async () => {
  const copied = [], opened = [];
  const url = 'https://tracker.example.org/i/457';
  const ui = await mount({ list: { items: [issue] }, project: wtCheck,
    detail: { issue: { ...issue, body: referenceBody, references: [{ source: 'demo', id: '457', key: '', url }] } } },
    { openWeb: async address => { opened.push(address); return true; } });
  ui.win.navigator = { clipboard: { writeText: async value => copied.push(value) } };
  await ui.tap('detail', 0);
  assert.equal(ui.root.querySelectorAll('.mc-fact-ref').length, 2);
  assert.match(ui.find('.mc-fact-ref').textContent, /demoREF-278ID457/);
  assert.match(ui.find('.mc-ids').textContent, /REF-278/, 'the first reference also sits beside the key');
  const buttons = ui.root.querySelectorAll('.mc-side [data-mc="copy-reference"]');
  ui.click(buttons[0]);
  await next();
  ui.click(buttons[1]);
  await next();
  assert.deepEqual(copied, ['REF-278', '457']);
  ui.click(ui.find('.mc-fact-ref [data-mc="external"]'));
  assert.equal(ui.find('.mc-url').textContent, url);
  assert.deepEqual(opened, []);
  await ui.tap('web-go');
  assert.deepEqual(opened, [url]);
  await ui.tap('start');
  await ui.choose('projectId', 0);
  await ui.tap('branch-ref', 0);
  assert.equal(ui.field('worktreeBranch').value, 'feature/REF-278');
  assert.equal(ui.requests.filter(([op]) => op === 'start').length, 0);
  ui.panel.close();
});

const commentState = { ...state, connections: [{ ...first, capabilities: { ...caps, commentStdin: true } }] };
const postReceipt = { ok: true, issueId: issue.id, commentId: 'comment-1', key: issue.key };
test('discussion posts preserve exact text, wait for confirmation and render a single verified comment', async () => {
  let finish;
  const ui = await mount({ state: commentState, list: { items: [issue] }, detail: { issue, comments: [] },
    comment: () => new Promise(resolve => { finish = resolve; }) });
  await ui.tap('detail');
  assert.ok(ui.btn('comment').disabled);
  ui.fill('comment-body', 'Initial\n**Review**');
  await ui.tap('issues');
  await ui.tap('detail', 0);
  assert.equal(ui.field('comment-body').value, 'Initial\n**Review**', 'the draft stays with its issue for the visit');
  const post = ui.btn('comment');
  post.click(); post.click();
  assert.deepEqual(ui.requests.filter(([op]) => op === 'comment'), [
    ['comment', { connectionId: first.id, issueId: issue.id, body: 'Initial\n**Review**' }],
  ]);
  finish(postReceipt);
  await next();
  assert.equal(ui.field('comment-body').value, '');
  assert.equal(ui.find('.mc-comment').querySelector('strong').textContent, 'Review');
  assert.ok(ui.btn('comment').disabled);
  ui.panel.close();
});

test('an unconfirmed post keeps its draft, locks sending, and refreshes only by explicit read', async () => {
  const ui = await mount({ state: commentState, list: { items: [issue] }, detail: { issue, comments: [] },
    comment: { ok: false, error: 'CANCELLED' } });
  await ui.tap('detail');
  ui.fill('comment-body', 'Keep this comment');
  await ui.tap('comment');
  assert.equal(ui.field('comment-body').value, 'Keep this comment');
  ui.routes.comment = { ok: false, error: 'TIMEOUT' };
  await ui.tap('comment');
  assert.ok(!ui.btn('comment') && !ui.btn('retry-read'));
  assert.match(ui.root.textContent, /评论可能已发送/);
  assert.equal(ui.field('comment-body').value, 'Keep this comment');
  await ui.menu('refresh-issue', 'detail-more');
  assert.equal(ui.field('comment-body').value, 'Keep this comment');
  assert.equal(ui.requests.filter(([op]) => op === 'comment').length, 2);
  assert.ok(ui.btn('comment'));
  ui.panel.close();
});

test('linked comments publish the exact preview, preserve copy, and never use another connection or manual binding', async () => {
  const remote = { ...binding, connectionId: first.id, issueId: issue.id, key: issue.key };
  const ui = await mount({ state: { ...commentState, bindings: [remote, { ...remote, id: 'b2', connectionId: 'b' },
    { ...binding, id: 'b3' }] }, comment: postReceipt });
  await ui.tap('links');
  await ui.tap('link', 0);
  assert.ok(ui.btn('copy') && ui.btn('comment').disabled);
  ui.fill('draft', 'Updated');
  const preview = ui.field('preview').value;
  await ui.tap('comment');
  assert.deepEqual(ui.requests.at(-1), ['comment', { connectionId: first.id, issueId: issue.id, body: preview }]);
  assert.match(preview, /^\[Cindy\].*Updated$/);
  assert.equal(ui.field('draft').value, '');
  for (const i of [1, 2]) {
    await ui.tap('link', i);
    assert.ok(!ui.btn('comment') && ui.btn('copy'));
  }
  ui.panel.close();
});

test('board row shortcuts open the exact conversation without changing the selected task or exposing IDs', async () => {
  const firstDesk = {...binding,connectionId:first.id,issueId:issue.id,key:issue.key};
  const secondDesk = {...firstDesk,id:'b2',issueId:other.id,key:other.key,taskId:'desk-2',alias:'Two'};
  const pending = {id:'b3',alias:'Unconfirmed',pending:true,kind:'task',taskId:''};
  const opened = [];
  const ui = await mount({state:{...state,bindings:[firstDesk,secondDesk,pending]},list:{items:[issue]},detail:{issue}},
    {openTask:async id=>{opened.push(id);return true;}});
  await ui.tap('detail',0);
  await ui.tap('open-link',0);
  await ui.tap('links');
  assert.ok(!ui.btn('open-link',2));
  await ui.tap('link',0);
  await ui.tap('open-link',1);
  assert.equal(ui.panel.selected.id,'b1');
  await ui.tap('open');
  assert.deepEqual(opened,['desk-1','desk-2','desk-1']);
  assert.doesNotMatch(ui.root.innerHTML,/desk-1|desk-2/);
  ui.panel.close();
});

test('a failed direct jump offers a manual ID only for the requested row after explicit copy', async () => {
  const ui = await mount({state:linked}, {openTask:async()=>false});
  ui.win.navigator={clipboard:{writeText:async()=>{throw Error('unavailable')}}};
  await ui.tap('links');
  await ui.tap('open-link',0);
  assert.equal(ui.find('.mc-task-id input'), null);
  ui.click(ui.find('.co-note-actions [data-emphasis]'));
  await next();
  assert.equal(ui.find('.mc-task-id input').value,binding.taskId);
  assert.equal(ui.panel.selected,null);
  ui.panel.close();
});

// ── The redesigned window: fields that change in place, threads, @, new issues and the command page. ──

const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const people = {
  properties: [],
  members: [{ id: U(1), name: 'Lee', me: true }, { id: U(2), name: 'Member' }, { id: U(9), name: 'Editor' }],
  agents: [{ id: U(3), name: 'Helper' }], squads: [{ id: U(4), name: 'Crew', count: 3 }],
  labels: [{ id: U(5), name: 'Web', color: '#3f8f6b' }, { id: U(6), name: 'Docs', color: '#5b7fd6' }],
  projects: [{ id: U(7), name: 'Calendar' }, { id: U(8), name: 'Journal' }],
};
const fullCaps = { ...caps, commentStdin: true, directory: true, reply: true, resolve: true, deleteComment: true, labels: true, assign: true, create: true, cliScan: true, cliRun: true };
const fullState = { ...state, connections: [{ ...first, capabilities: fullCaps }] };
const inlineIssue = {
  ...issue, title: 'Calendar', project: '', priority: 'medium', status: 'todo', assignee: 'Editor',
  updated: '2026-09-15T11:00:00Z', creator: 'Author', labels: [people.labels[1]], facts: {
    assigneeKind: 'member', hasProject: false, statusName: 'Queue', created: '2026-09-01T08:00:00Z',
    start: '2026-12-01T23:15:00-08:00', due: '2026-12-03', knownDependencies: true,
  },
};
const editKeys = ['title', 'priority', 'status', 'assignee', 'project', 'start', 'due'];

// A board that applies each change and reads back like the service: one revision per write.
function boardRoutes(extra = {}, editable = editKeys) {
  const board = { issue: structuredClone(inlineIssue), revision: 0 };
  const named = list => Object.fromEntries(list.map(x => [x.id, x.name]));
  const names = { ...named(people.members), ...named(people.agents), ...named(people.squads) };
  return {
    board,
    state: fullState,
    list: { items: [{ ...inlineIssue }, { ...other, mine: true }] },
    detail: () => ({ ok: true, issue: structuredClone(board.issue), editable }),
    directory: people,
    edit: ({ changes }) => {
      for (const { field, value, kind } of changes) {
        if (['title', 'status', 'priority'].includes(field)) board.issue[field] = value;
        if (field === 'start' || field === 'due') board.issue.facts[field] = value;
        if (field === 'assignee') Object.assign(board.issue, { assignee: value ? names[value] : '' }) && (board.issue.facts.assigneeKind = kind || '');
        if (field === 'project') board.issue.project = named(people.projects)[value];
      }
      delete board.issue.facts.statusName;
      board.issue.updated = `2026-09-15T12:00:0${++board.revision}Z`;
      const { id, key, title, status, priority, project, mine, updated } = board.issue;
      return { ok: true, issue: { id, key, title, status, priority, project, mine, updated } };
    },
    labels: ({ add, remove }) => {
      board.issue.labels = people.labels.filter(l => (board.issue.labels.some(x => x.id === l.id) || add.includes(l.id)) && !remove.includes(l.id));
      return { ok: true, labels: board.issue.labels };
    },
    ...extra,
  };
}

async function inlineEditor(extra = {}, editable = editKeys) {
  const routes = boardRoutes(extra, editable);
  const ui = await mount(routes);
  ui.board = routes.board;
  ui.pill = key => ui.keyed('prop', key);
  ui.open = async key => { ui.click(ui.pill(key)); await next(); };
  ui.options = () => [...ui.root.querySelectorAll('.mc-pop [data-mc="menu-pick"]')];
  ui.labels = () => ui.options().map(el => el.querySelector('.mc-opt-label').textContent);
  ui.option = async text => {
    const el = ui.options().find(o => o.querySelector('.mc-opt-label').textContent === text);
    assert.ok(el, text);
    ui.click(el);
    await next();
  };
  ui.edits = () => ui.requests.filter(([op]) => op === 'edit').map(([, p]) => p.changes);
  await ui.tap('detail', 0);
  return ui;
}

test('fields change in place from their pills: one write each, read back before the next, and the old value can be restored', async () => {
  const ui = await inlineEditor({}, ['status', 'priority', 'start', 'due']);
  const { requests, find, press, doc } = ui;
  assert.deepEqual(requests.map(([op]) => op), ['state', 'list', 'detail', 'directory']);
  assert.ok(ui.pill('status') && ui.pill('priority') && !ui.pill('assignee') && !ui.pill('project') && !ui.btn('title-edit'));
  assert.match(find('.mc-pill-assignee').textContent, /Editor/, 'read-only values keep their place');
  assert.match(find('.mc-pill-status').textContent, /Queue/, 'the board’s own status name');
  assert.match(find('.mc-side').textContent, /Author/);
  assert.match(find('.mc-side').textContent, /暂无依赖/);
  await ui.open('status');
  assert.equal(doc.activeElement, ui.field('menu-filter'));
  assert.equal(ui.pill('status').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(ui.labels(), ['待排期', '待办', '进行中', '待验收', '阻塞', '已完成', '已取消']);
  assert.equal(ui.options().find(o => o.getAttribute('aria-selected') === 'true').textContent.includes('待办'), true);
  press('3');
  await next();
  assert.deepEqual(requests.slice(-2), [
    ['edit', { connectionId: first.id, issueId: issue.id, updated: inlineIssue.updated, changes: [{ field: 'status', value: 'in_progress' }] }],
    ['detail', { connectionId: first.id, issueId: issue.id }],
  ], 'no confirmation step, then the issue is read again');
  assert.equal(ui.panel.board.rows[0].status, 'in_progress');
  assert.equal(inlineIssue.status, 'todo', 'the fixture is never edited in place');
  assert.match(find('.mc-pill-status').textContent, /进行中/);
  assert.match(find('.mc-undo').textContent, /状态已改为 进行中/);
  await ui.tap('undo');
  assert.deepEqual(ui.edits().at(-1), [{ field: 'status', value: 'todo' }]);
  assert.equal(requests.filter(([op]) => op === 'edit')[1][1].updated, ui.board.issue.updated.replace(/2Z$/, '1Z'), 'the undo uses the revision read back');
  assert.match(find('.mc-undo').textContent, /已撤销/);
  assert.equal(ui.btn('undo'), null, 'an undo is not undone again');
  await ui.open('priority');
  ui.fill('menu-filter', '紧');
  assert.deepEqual(ui.labels(), ['紧急']);
  press('Enter');
  await next();
  assert.deepEqual(ui.edits().at(-1), [{ field: 'priority', value: 'urgent' }]);
  const due = ui.field('date-due');
  due.value = '2026-12-15';
  ui.fire(due, 'change');
  await next();
  assert.deepEqual(ui.edits().at(-1), [{ field: 'due', value: '2026-12-15' }]);
  assert.match(find('.mc-undo').textContent, /截止日期已改为 2026年12月15日|截止日期已改为 12月15日/);
  await ui.tap('undo-close');
  assert.equal(find('.mc-undo'), null);
  assert.equal(ui.edits().length, 4);
  ui.panel.close();
});

test('people, projects and labels come from the directory: agents ask whether to start, and an unknown old value offers no undo', async () => {
  const ui = await inlineEditor();
  const { press } = ui;
  await ui.open('assignee');
  assert.deepEqual(ui.labels(), ['未分配', 'Lee', 'Member', 'Editor', 'Helper', 'Crew']);
  assert.match(ui.root.querySelector('.mc-pop').textContent, /成员.*智能体.*小队/s);
  ui.fill('menu-filter', 'mem');
  assert.deepEqual(ui.labels(), ['Member']);
  press('Enter');
  await next();
  assert.deepEqual(ui.edits().at(-1), [{ field: 'assignee', value: U(2), kind: 'member', start: false }]);
  assert.ok(ui.btn('undo'), 'Editor is one directory entry, so the old assignee can be restored');
  await ui.open('assignee');
  await ui.option('Helper');
  assert.equal(ui.edits().length, 1, 'an agent waits for a choice');
  assert.ok(ui.btn('assign-start') && ui.btn('assign-only'));
  await ui.tap('assign-start');
  assert.deepEqual(ui.edits().at(-1), [{ field: 'assignee', value: U(3), kind: 'agent', start: true }]);
  await ui.open('assignee');
  await ui.option('Helper');
  assert.ok(!ui.btn('assign-start'), 'the current choice closes the menu');
  await ui.open('assignee');
  await ui.option('未分配');
  assert.deepEqual(ui.edits().at(-1), [{ field: 'assignee', value: null }]);
  await ui.open('project');
  assert.deepEqual(ui.labels(), ['Calendar', 'Journal']);
  await ui.option('Journal');
  assert.deepEqual(ui.edits().at(-1), [{ field: 'project', value: U(8) }]);
  assert.equal(ui.btn('undo'), null, '“No project” has no directory entry to go back to');
  await ui.open('labels');
  assert.equal(ui.options().find(o => o.textContent.includes('Docs')).getAttribute('aria-checked'), 'true');
  await ui.option('Web');
  assert.deepEqual(ui.requests.filter(([op]) => op === 'labels').at(-1), ['labels', { connectionId: first.id, issueId: issue.id, add: [U(5)], remove: [] }]);
  assert.match(ui.find('.mc-side').textContent, /Web.*Docs|Docs.*Web/s);
  assert.match(ui.find('.mc-undo').textContent, /已添加标签 Web/);
  assert.equal(ui.requests.filter(([op]) => op === 'directory').length, 1, 'the directory is read once per visit');
  ui.panel.close();
});

test('the title edits in place and a value the board does not echo locks the issue until it is read again', async () => {
  const ui = await inlineEditor();
  await ui.tap('title-edit');
  assert.equal(ui.doc.activeElement, ui.field('title-input'));
  assert.equal(ui.field('title-input').value, 'Calendar');
  ui.fill('title-input', '   ');
  ui.press('Enter');
  await next();
  assert.equal(ui.field('title-input').getAttribute('aria-invalid'), 'true');
  assert.equal(ui.edits().length, 0);
  ui.fill('title-input', 'Calendar sync');
  ui.press('Enter');
  await next();
  assert.deepEqual(ui.edits().at(-1), [{ field: 'title', value: 'Calendar sync' }]);
  assert.match(ui.find('.mc-title').textContent, /Calendar sync/);
  ui.routes.edit = { issue: { ...inlineIssue } };
  await ui.open('priority');
  await ui.option('低');
  assert.ok(ui.btn('reload-issue') && !ui.pill('status') && !ui.btn('start'), 'unconfirmed: no further change, link or start');
  assert.match(ui.root.textContent, /不要重复提交/);
  assert.equal(ui.panel.board.rows, null, 'rows that may be wrong are dropped');
  await ui.tap('reload-issue');
  assert.ok(ui.pill('status'));
  ui.panel.close();
});

test('a stale, declined or unchecked change sends nothing more and says why', async () => {
  for (const [error, text, reload] of [['STALE', /任务已变化或已过期/, true], ['CANCELLED', /已取消，未修改/, false],
    ['EDIT_CHECK_FAILED', /修改前无法复核任务/, false], ['BUSY', /稍后再试/, false]]) {
    const ui = await inlineEditor({ edit: { ok: false, error } });
    await ui.open('status');
    await ui.option('阻塞');
    assert.match(ui.root.textContent, text, error);
    assert.equal(!!ui.btn('reload-issue'), reload, error);
    assert.equal(!!ui.pill('status'), !reload, error);
    assert.equal(ui.requests.filter(([op]) => op === 'edit').length, 1);
    assert.ok(!ui.find('.mc-undo'));
    ui.panel.close();
  }
});

test('a pending change holds its pill, other controls wait, and an unknown outcome locks the issue', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  const ui = await inlineEditor({ edit: () => new Promise(resolve => { finish = resolve; }) });
  await ui.open('status');
  await ui.option('待验收');
  t.mock.timers.tick(200);
  assert.equal(ui.pill('status').getAttribute('aria-disabled'), 'true');
  assert.ok(ui.pill('status').querySelector('.co-wait-ring'));
  assert.ok(ui.pill('priority').inert);
  ui.panel.act('prop', ui.pill('priority'));
  assert.equal(ui.find('.mc-pop'), null);
  assert.equal(ui.requests.filter(([op]) => op === 'edit').length, 1);
  finish({ ok: false, error: 'EDIT_UNCERTAIN' });
  await next();
  assert.ok(ui.btn('reload-issue') && !ui.pill('status'));
  assert.ok(ui.find('.co-feedback[data-kind="uncertain"]'));
  ui.panel.close();
});

test('threads nest replies, keep resolved ones folded, and reply, resolve and delete act on one comment', async () => {
  const thread = [
    { id: U(21), author: 'Member', kind: 'member', body: 'Root **question**', created: '2026-09-15T10:00:00Z', parentId: null },
    { id: U(22), author: 'Lee', kind: 'member', body: 'My answer', created: '2026-09-15T10:05:00Z', parentId: U(21), mine: true },
    { id: U(23), author: 'Helper', kind: 'agent', body: 'Agent note', created: '2026-09-15T10:06:00Z', parentId: U(22) },
    { id: U(24), author: 'Editor', kind: 'member', body: 'Done already', created: '2026-09-15T09:00:00Z', parentId: null, resolved: true },
    { id: U(25), author: 'Lee', kind: 'member', body: 'Reply to done', created: '2026-09-15T09:10:00Z', parentId: U(24), mine: true },
  ];
  const copied = [];
  const ui = await inlineEditor({
    detail: { issue: structuredClone(inlineIssue), comments: thread, commentCount: 5 },
    comment: p => ({ ok: true, issueId: p.issueId, key: issue.key, commentId: U(26), comment: { id: U(26), author: 'Lee', kind: 'member', body: p.body, parentId: p.parentId, mine: true } }),
    commentState: { ok: true },
  });
  ui.win.navigator = { clipboard: { writeText: async text => copied.push(text) } };
  const { find, root } = ui;
  assert.equal(root.querySelectorAll('.mc-tcard').length, 1);
  assert.equal(root.querySelectorAll('.mc-tcard .mc-replies .mc-comment').length, 2, 'a reply to a reply sits under the same root');
  assert.match(find('.mc-resolved').textContent, /已解决.*Editor.*Done already.*1 条回复/s);
  assert.match(find('.mc-tcard .mc-kind').textContent, /智能体/);
  assert.equal(root.querySelectorAll('[data-mc="comment-more"]').length, 1, 'only the own visible comment can be deleted');
  await ui.tap('thread-open', 3);
  assert.equal(root.querySelectorAll('.mc-tcard').length, 2);
  assert.ok(ui.btn('thread-close', 3) && find('[data-mc="comment-state"][data-action="unresolve"]'));
  await ui.tap('comment-copy', 0);
  assert.deepEqual(copied, ['Root **question**']);
  await ui.tap('reply', 0);
  assert.match(find('.mc-dock').textContent, /回复 Member/);
  ui.fill('comment-body', 'Thanks');
  await ui.tap('comment');
  assert.deepEqual(ui.requests.filter(([op]) => op === 'comment').at(-1),
    ['comment', { connectionId: first.id, issueId: issue.id, body: 'Thanks', parentId: U(21) }]);
  assert.equal(root.querySelectorAll('.mc-tcard')[1].querySelectorAll('.mc-replies .mc-comment').length, 3, 'the new reply joins its thread');
  assert.doesNotMatch(find('.mc-dock').textContent, /回复 Member/);
  ui.click(find('[data-mc="comment-state"][data-action="resolve"]'));
  await next();
  assert.deepEqual(ui.requests.at(-1), ['commentState', { connectionId: first.id, issueId: issue.id, commentId: U(21), action: 'resolve' }]);
  assert.equal(root.querySelectorAll('.mc-resolved').length, 1, 'the resolved thread folds');
  ui.click(find('[data-mc="comment-state"][data-action="unresolve"]'));
  await next();
  assert.equal(ui.requests.at(-1)[1].action, 'unresolve');
  await ui.tap('comment-more', 4);
  await ui.tap('comment-delete-ask', 4);
  assert.match(find('.mc-confirm').textContent, /删除这条评论/);
  assert.equal(ui.requests.filter(([op]) => op === 'commentState').length, 2, 'asking sends nothing');
  await ui.tap('comment-delete-cancel');
  assert.equal(find('.mc-confirm'), null);
  await ui.tap('comment-more', 4);
  await ui.tap('comment-delete-ask', 4);
  await ui.tap('comment-delete', 4);
  assert.deepEqual(ui.requests.at(-1), ['commentState', { connectionId: first.id, issueId: issue.id, commentId: U(25), action: 'delete' }]);
  assert.doesNotMatch(root.textContent, /Reply to done/);
  ui.panel.close();
});

test('typing @ opens the people list above the box, keys pick, and the post carries mention links', async () => {
  const ui = await inlineEditor({ comment: p => ({ ok: true, issueId: p.issueId, key: issue.key, commentId: U(30) }) });
  const box = () => ui.field('comment-body');
  box().focus();
  ui.fill('comment-body', '@');
  const pop = () => ui.find('.mc-pop [role="listbox"]');
  assert.ok(pop(), 'the list opens');
  const names = () => [...ui.root.querySelectorAll('.mc-pop [data-mc="mention-pick"]')].map(el => el.textContent);
  assert.ok(!names().some(n => n.includes('Lee')), 'never offers yourself');
  ui.fill('comment-body', '@mem');
  assert.equal(names().length >= 1 && names()[0].includes('Member'), true);
  ui.press('ArrowDown');
  ui.press('ArrowUp');
  ui.press('Enter');
  await next();
  assert.equal(pop(), null);
  assert.equal(box().value, '@Member ');
  assert.equal(ui.doc.activeElement, box(), 'the caret stays in the box');
  assert.match(ui.find('.mc-dock').textContent, /会通知/);
  ui.fill('comment-body', box().value + 'please check');
  await ui.tap('comment');
  assert.deepEqual(ui.requests.at(-1), ['comment', { connectionId: first.id, issueId: issue.id, body: `[@Member](mention://member/${U(2)}) please check` }]);
  await ui.tap('mention-open');
  assert.ok(pop(), 'the @ button opens the same list');
  ui.panel.back();
  assert.equal(pop(), null);
  assert.equal(ui.doc.activeElement, box());
  ui.panel.close();
});

test('the people list waits for the directory without taking the box away', async () => {
  let finish;
  const ui = await inlineEditor({ directory: () => new Promise(resolve => { finish = resolve; }) });
  assert.equal(ui.panel.busy.op, 'directory');
  assert.equal(ui.panel.busy.quiet, true);
  ui.fill('comment-body', 'Hi @');
  assert.ok(!ui.field('comment-body').inert, 'typing goes on while names load');
  ui.click(ui.btn('comment'));
  assert.ok(!ui.requests.some(([op]) => op === 'comment'), 'sending waits for the names');
  assert.ok(ui.btn('comment').classList.contains('mc-queued'));
  finish({ ok: true, ...people });
  await next();
  await next();
  assert.ok(ui.requests.some(([op]) => op === 'comment'), 'and goes out right after');
  ui.fill('comment-body', 'Hi @He');
  assert.match(ui.find('.mc-pop').textContent, /Helper.*会开始干活/s);
  ui.panel.close();
});

test('a new issue sheet keeps its draft for the visit, sends ids from the directory and opens the created issue', async () => {
  const created = { id: U(40), key: 'DEMO-9', title: 'New thing', status: 'todo', priority: 'high', project: 'Calendar', mine: true };
  const ui = await inlineEditor({ create: { issue: created } });
  ui.routes.detail = p => p.issueId === U(40) ? { ok: true, issue: { ...created, body: 'Body' } } : { ok: true, issue: structuredClone(inlineIssue), editable: editKeys };
  await ui.tap('create');
  assert.equal(ui.doc.activeElement, ui.field('create-title'));
  assert.ok(ui.btn('create-submit').disabled);
  ui.fill('create-title', 'Draft title');
  await ui.tap('create-cancel');
  assert.equal(ui.find('.mc-create'), null);
  await ui.tap('create');
  assert.equal(ui.field('create-title').value, 'Draft title', 'closing keeps the draft');
  ui.fill('create-title', 'New thing');
  ui.fill('create-body', 'Ask @Hel');
  ui.press('Enter');
  await next();
  ui.fill('create-body', ui.field('create-body').value + 'to look');
  ui.click(ui.keyed('create-prop', 'priority'));
  await next();
  await ui.option('高');
  ui.click(ui.keyed('create-prop', 'assignee'));
  await next();
  await ui.option('Helper');
  await ui.tap('assign-only');
  ui.click(ui.keyed('create-prop', 'project'));
  await next();
  await ui.option('Calendar');
  ui.click(ui.keyed('create-prop', 'labels'));
  await next();
  await ui.option('Web');
  ui.panel.back();
  const due = ui.field('create-due');
  due.value = '2026-12-24';
  ui.fire(due, 'change');
  await ui.tap('create-submit');
  assert.deepEqual(ui.requests.filter(([op]) => op === 'create').at(-1), ['create', {
    connectionId: first.id, title: 'New thing', description: `Ask [@Helper](mention://agent/${U(3)}) to look`, status: 'todo', priority: 'high',
    assignee: { kind: 'agent', id: U(3) }, start: false, project: U(7), due: '2026-12-24', labels: [U(5)],
  }]);
  assert.equal(ui.find('.mc-create'), null);
  assert.equal(ui.panel.detail.issue.id, U(40));
  assert.equal(ui.panel.board.rows[0].id, U(40));
  assert.match(ui.root.textContent, /已创建 DEMO-9/);
  ui.panel.close();
});

test('a sub-issue names its parent, joins its list, and an unconfirmed creation is never sent again', async () => {
  const kid = { id: U(41), key: 'DEMO-10', title: 'Part', status: 'todo', priority: 'none', project: '', mine: true };
  const ui = await inlineEditor({
    detail: { issue: structuredClone(inlineIssue), children: [{ id: U(42), key: 'DEMO-8', title: 'Earlier part', status: 'done' }], editable: editKeys },
    create: { issue: kid },
  });
  assert.match(ui.find('.mc-sect').textContent, /子任务.*1 \/ 1.*DEMO-8/s);
  await ui.tap('create-sub');
  assert.match(ui.find('.mc-create').textContent, /父任务 DEMO-2/);
  ui.fill('create-title', 'Part');
  ui.press('Enter', { meta: true });
  await next();
  assert.equal(ui.requests.filter(([op]) => op === 'create').at(-1)[1].parentId, issue.id);
  assert.match(ui.find('.mc-sect').textContent, /1 \/ 2.*DEMO-10/s);
  assert.equal(ui.panel.detail.issue.id, issue.id, 'stays on the parent');
  ui.routes.create = { ok: false, error: 'TIMEOUT' };
  await ui.tap('create-sub');
  ui.fill('create-title', 'Another');
  await ui.tap('create-submit');
  assert.match(ui.root.textContent, /新建结果未确认/);
  assert.equal(ui.find('.mc-create'), null);
  assert.equal(ui.requests.filter(([op]) => op === 'create').length, 2);
  ui.panel.close();
});

test('leaving the window with an unsent new issue asks first and only an explicit discard drops it', async () => {
  const ui = await inlineEditor();
  let left = 0;
  assert.equal(ui.panel.guardDraft(() => left++), false, 'nothing to keep');
  await ui.tap('create');
  ui.fill('create-title', 'Keep me');
  assert.equal(ui.panel.guardDraft(() => left++), true);
  assert.equal(ui.doc.activeElement, ui.find('.co-note-actions button'));
  ui.click(ui.find('.co-note-actions button'));
  assert.equal(ui.field('create-title').value, 'Keep me');
  assert.equal(left, 0);
  ui.panel.guardDraft(() => left++);
  ui.click(ui.find('.co-note-actions [data-emphasis]'));
  assert.equal(left, 1);
  assert.equal(ui.panel.creating, null);
  ui.panel.close();
});

// A scan as the service answers it.
const scanOf = (nodes, more = {}) => ({ ok: true, version: '2.6.1', fingerprint: 'f'.repeat(64), scannedAt: 1, partial: false, nodes, features: [], ...more });
const issueNode = { path: 'issue', summary: 'Work with issues', group: 'core', leaf: false, kind: 'blocked' };

test('the command page scans once, reads help on selection, runs reads directly and changes only after an in-panel confirmation', async () => {
  const nodes = [
    issueNode,
    { path: 'issue list', summary: 'List issues', leaf: true, kind: 'read' },
    { path: 'issue status', summary: 'Change issue status', leaf: true, kind: 'change' },
  ];
  const copied = [];
  const ui = await mount({
    state: fullState,
    cliScan: scanOf(nodes, { location: '~/.multica/bin/multica' }),
    cliHelp: p => ({ ok: true, path: p.path, summary: '', usage: 'multica ' + p.path, kind: 'read', args: p.path === 'issue status' ? [{ name: 'id', required: true }] : [],
      flags: [{ name: 'status', type: 'string', desc: 'Status' }] }),
    cliRun: p => p.path === 'issue status' && !p.confirmed ? { ok: false, error: 'CONFIRM_REQUIRED' } : { ok: true, code: 0, stdout: 'done', stderr: '', ms: 5 },
  });
  ui.win.navigator = { clipboard: { writeText: async text => copied.push(text) } };
  await ui.menu('cli');
  assert.equal(ui.panel.page, 'cli');
  assert.deepEqual(ui.requests.at(-1), ['cliScan', { connectionId: first.id }]);
  assert.ok(!ui.btn('create') && !ui.field('query'), 'the page has its own bar');
  assert.match(ui.find('.mc-cli').textContent, /~\/\.multica\/bin\/multica/, 'which program this is');
  await ui.tap('cli-tab', undefined);
  ui.click(ui.find('[data-mc="cli-tab"][data-tab="commands"]'));
  await next();
  ui.click(ui.find('[data-mc="cli-toggle"][data-path="issue"]'));
  await next();
  ui.click(ui.find('[data-mc="cli-node"][data-path="issue list"]'));
  await next();
  assert.deepEqual(ui.requests.at(-1), ['cliHelp', { connectionId: first.id, path: 'issue list' }]);
  const flag = ui.find('[data-field="cli-flag"][data-flag="status"]');
  flag.focus();
  flag.select();
  ui.put(flag, 'todo');
  assert.equal(ui.find('[data-cli-line]').textContent, 'multica issue list --status todo', 'the preview follows the form');
  await ui.tap('cli-about');
  ui.click(ui.find('.cli-usage [data-mc="cli-copy"]'));
  await next();
  ui.click(ui.find('.cli-foot [data-mc="cli-copy"]'));
  await next();
  assert.deepEqual(copied, ['multica issue list', 'multica issue list --status todo']);
  await ui.tap('cli-run');
  assert.deepEqual(ui.requests.at(-1), ['cliRun', { connectionId: first.id, path: 'issue list', args: [], flags: { status: 'todo' } }]);
  assert.match(ui.find('.mc-cli').textContent, /done/);
  ui.click(ui.find('[data-mc="cli-node"][data-path="issue status"]'));
  await next();
  ui.fill('cli-arg', 'DEMO-2');
  await ui.tap('cli-run');
  assert.ok(ui.btn('cli-run-confirm'));
  assert.equal(ui.requests.filter(([op]) => op === 'cliRun').length, 1, 'a change waits for the confirmation');
  await ui.tap('cli-run-cancel');
  assert.ok(!ui.btn('cli-run-confirm'));
  await ui.tap('cli-run');
  await ui.tap('cli-run-confirm');
  assert.deepEqual(ui.requests.at(-1), ['cliRun', { connectionId: first.id, path: 'issue status', args: ['DEMO-2'], flags: {}, confirmed: true }]);
  await ui.tap('cli-rescan');
  assert.deepEqual(ui.requests.slice(-2), [['cliScan', { connectionId: first.id, refresh: true }], ['cliHelp', { connectionId: first.id, path: 'issue status' }]], 'and the help of the command on show with it');
  assert.equal(ui.panel.back(), false, 'from here only the window leads to another page');
  ui.panel.goTo('issues');
  await ui.menu('cli');
  assert.equal(ui.requests.filter(([op]) => op === 'cliScan').length, 2, 'the scan is kept for the visit');
  ui.panel.close();
});

test('a change the CLI page did not expect asks for confirmation, and a stopped scan can be started again', async () => {
  let finish;
  const scan = scanOf([issueNode, { path: 'issue rerun', summary: 'Rerun', leaf: true, kind: 'read' }]);
  const ui = await mount({ state: fullState, cliScan: () => new Promise(resolve => { finish = resolve; }),
    cliHelp: { path: 'issue rerun', summary: '', usage: '', args: [], flags: [], kind: 'read' }, cliRun: { ok: false, error: 'CONFIRM_REQUIRED' } });
  await ui.menu('cli');
  assert.equal(ui.panel.back(), true, 'the scan can be stopped');
  finish(scan);
  await next();
  assert.ok(ui.btn('cli-rescan'));
  ui.routes.cliScan = scan;
  await ui.tap('cli-rescan');
  ui.click(ui.find('[data-mc="cli-tab"][data-tab="commands"]'));
  await next();
  ui.click(ui.find('[data-mc="cli-toggle"][data-path="issue"]'));
  await next();
  ui.click(ui.find('[data-mc="cli-node"][data-path="issue rerun"]'));
  await next();
  await ui.tap('cli-run');
  assert.ok(ui.btn('cli-run-confirm'), 'the service’s own answer shows the confirmation');
  ui.panel.close();
});

// An update of the CLI, as the service tells of it.
const updatedNodes = [
  { ...issueNode, place: 'issues' },
  { path: 'issue comment', summary: 'Work with comments', leaf: false, kind: 'blocked', place: 'issues' },
  { path: 'issue comment pin', summary: 'Pin a comment', leaf: true, kind: 'change', place: 'issues' },
  { path: 'issue list', summary: 'List issues', leaf: true, kind: 'read', place: 'issues' },
  { path: 'squad', summary: 'Work with squads', group: 'core', leaf: false, kind: 'blocked', place: 'squads' },
  { path: 'squad rest', summary: 'Let a squad rest', leaf: true, kind: 'change', place: 'squads' },
];
const updatedScan = () => scanOf(updatedNodes, { changes: {
  from: '2.5.0', to: '2.6.1', added: [{ path: 'issue comment pin', kind: 'change', place: 'issues' }, { path: 'squad rest', kind: 'change', place: 'squads' }], changed: [], removed: [],
} });
async function updatedCli({ areas = [], ...answers } = {}) {
  const ui = await mount({ state: { ...fullState, news: true, areas }, cliScan: updatedScan, cliSeen: {},
    cliHelp: p => ({ ok: true, path: p.path, summary: '', usage: 'multica ' + p.path, kind: 'change', args: [], flags: [] }), ...answers });
  ui.tab = () => ui.find('[data-mc="cli-tab"][aria-pressed="true"]')?.dataset.tab;
  ui.show = async key => { ui.click(ui.find(`[data-mc="cli-tab"][data-tab="${key}"]`)); await next(); };
  ui.goes = () => [...ui.root.querySelectorAll('[data-mc="cli-go"]')].map(el => el.dataset.place);
  return ui;
}

test('after an update of the CLI the command page opens on what changed, and one press ends it', async () => {
  const ui = await updatedCli({ cliSeen: { ok: false, error: 'STORE_FAILED' } });
  assert.equal(ui.panel.news, true, 'before the page was opened');
  await ui.menu('cli');
  assert.deepEqual([ui.tab(), ui.doc.activeElement?.dataset.tab], ['news', 'news']);
  assert.equal(ui.panel.news, true);
  await ui.tap('cli-seen');
  assert.deepEqual(ui.requests.at(-1), ['cliSeen', { connectionId: first.id }]);
  assert.deepEqual([ui.tab(), ui.panel.news], ['news', true], 'it could not be stored');
  ui.routes.cliSeen = {};
  await ui.tap('cli-seen');
  assert.deepEqual([ui.tab(), ui.panel.news, ui.doc.activeElement?.dataset.tab], ['features', false, 'features']);
  assert.equal(ui.find('[data-tab="news"]'), null);
  // A scan without anything new ends it as well.
  const quiet = await updatedCli({ cliScan: () => ({ ...updatedScan(), changes: undefined }) });
  assert.equal(quiet.panel.news, true);
  await quiet.menu('cli');
  assert.deepEqual([quiet.tab(), quiet.panel.news], ['features', false]);
  ui.panel.close();
  quiet.panel.close();
});

test('what changed leads to the command in the list, and to the page it is used on as far as there is one', async () => {
  // This program has no agents, and nothing else with a page but the projects.
  const ui = await updatedCli({ areas: ['projects'] });
  await ui.menu('cli');
  assert.deepEqual(ui.goes(), ['issues'], 'there is no page of the agents');
  ui.click(ui.find('.cli-cmd[data-path="issue comment pin"]'));
  await next();
  const at = () => [ui.tab(), ui.doc.activeElement?.dataset.path, ui.find('.cli-path')?.textContent];
  assert.deepEqual(at(), ['commands', 'issue comment pin', 'issue comment pin'], 'its groups are open, and focus stays with its help there');
  assert.deepEqual(ui.requests.at(-1), ['cliHelp', { connectionId: first.id, path: 'issue comment pin' }]);
  assert.deepEqual(ui.goes(), ['issues']);
  await ui.tap('cli-go');
  assert.equal(ui.panel.page, 'issues');
  ui.panel.close();
  // This one has them. The squads are a tab on their page.
  const all = await updatedCli({ areas: ['agents', 'squads'], areaInfo: ({ area }) => ({ ok: true, area, reads: ['list'], acts: {}, more: [] }), areaRead: { rows: [], total: 0 } });
  await all.menu('cli');
  await all.show('news');
  assert.deepEqual(all.goes(), ['issues', 'squads']);
  await all.tap('cli-go', undefined);
  assert.equal(all.panel.place, 'issues');
  await all.menu('cli');
  await all.show('news');
  all.click(all.find('[data-mc="cli-go"][data-place="squads"]'));
  await next();
  assert.deepEqual([all.panel.place, all.panel.areas.key], ['agents', 'squads']);
  all.panel.close();
});

test('a command named on the features tab opens in the list, whatever was searched for', async () => {
  const ui = await updatedCli({ cliScan: () => ({ ...updatedScan(), features: [{ key: 'mine', group: 'read', ok: true, uses: ['issue list'], missing: [] }] }) });
  await ui.menu('cli');
  await ui.show('features');
  ui.field('cli-query').focus();
  ui.put(ui.field('cli-query'), '我的');
  ui.click(ui.find('.cli-cmd[data-path="issue list"]'));
  await next();
  assert.deepEqual([ui.tab(), ui.field('cli-query').value, ui.doc.activeElement?.dataset.path], ['commands', '', 'issue list']);
  assert.ok(ui.doc.scrolled.at(-1)?.classList.contains('cli-sel'), 'its row comes in sight');
  ui.panel.close();
});

test('the search beside what changed finds commands, and waits for the word of an input method', async () => {
  const ui = await updatedCli();
  await ui.menu('cli');
  const field = () => ui.field('cli-query');
  field().focus();
  ui.put(field(), 'p', { isComposing: true });
  assert.equal(ui.tab(), 'news');
  field().value = '评';
  ui.fire(field(), 'compositionend');
  assert.deepEqual([ui.tab(), field().value, ui.panel.cli.view.query], ['commands', '评', '评']);
  assert.equal(ui.doc.activeElement, field());
  await ui.show('news');
  assert.equal(field().value, '', 'nothing is searched here');
  field().focus();
  ui.put(field(), 'pin');
  assert.deepEqual([ui.tab(), ui.doc.activeElement?.dataset.field], ['commands', 'cli-query']);
  assert.deepEqual([...ui.root.querySelectorAll('.cli-node')].map(el => el.dataset.path), ['issue', 'issue comment', 'issue comment pin']);
  ui.panel.close();
});

test('a connection that was saved again asks for the commands again', async () => {
  const ui = await updatedCli({ detect: detected, test: { user: 'Lee', workspaces: [{ id: 'w', name: 'Coast' }] }, save: { ...fullState, news: true } });
  await ui.menu('cli');
  await ui.tap('cli-seen');
  const scans = () => ui.requests.filter(([op]) => op === 'cliScan').length;
  ui.panel.back();
  await ui.menu('cli');
  assert.equal(scans(), 1);
  await ui.menu('settings');
  await ui.tap('connect');
  await ui.tap('test');
  await ui.choose('workspace', 0);
  await ui.tap('save');
  assert.equal(ui.panel.news, true, 'the program was updated');
  await ui.menu('cli');
  assert.deepEqual([scans(), ui.tab()], [2, 'news']);
  ui.panel.close();
});

test('the top bar: ⌘K finds the search, ⋯ lists the pages, the activity toggle reads once and the narrow summary opens the fields', async () => {
  const ui = await inlineEditor({ detail: { issue: structuredClone(inlineIssue), available: ['activity'], editable: editKeys },
    section: { rows: [{ action: 'status_changed', actor: 'Member', after: 'todo', when: '2026-09-15T10:00:00Z' }] } });
  assert.deepEqual(ui.requests.map(([op]) => op), ['state', 'list', 'detail', 'section', 'directory'], 'activity, then names, after the issue');
  assert.deepEqual(ui.requests[3][1], { connectionId: first.id, issueId: issue.id, section: 'activity' });
  assert.match(ui.find('.mc-discussion').textContent, /Member.*把状态改为.*待办/s);
  await ui.tap('tl-mode', undefined);
  ui.click(ui.find('[data-mc="tl-mode"][data-mode="comments"]'));
  await next();
  assert.doesNotMatch(ui.find('.mc-discussion').textContent, /把状态改为/);
  ui.click(ui.find('[data-mc="tl-mode"][data-mode="all"]'));
  await next();
  assert.match(ui.find('.mc-discussion').textContent, /把状态改为/);
  assert.equal(ui.requests.filter(([op]) => op === 'section').length, 1);
  ui.press('k', { meta: true });
  assert.equal(ui.doc.activeElement, ui.field('query'));
  await ui.tap('more');
  assert.deepEqual([...ui.root.querySelectorAll('.mc-pop [role="menuitem"]')].map(el => el.dataset.mc), ['cli', 'extm-open', 'settings', 'list', 'manual']);
  assert.equal(ui.doc.activeElement?.dataset.mc, 'cli', 'the menu takes focus on its first command');
  ui.press('ArrowDown');
  assert.equal(ui.doc.activeElement?.dataset.mc, 'extm-open');
  ui.press('ArrowUp');
  ui.press('ArrowUp');
  assert.equal(ui.doc.activeElement?.dataset.mc, 'manual', 'arrows wrap around');
  ui.panel.back();
  assert.equal(ui.doc.activeElement, ui.btn('more'));
  await ui.tap('props-toggle');
  assert.ok(ui.find('.mc-dbody.mc-props-open'));
  assert.equal(ui.btn('props-toggle').getAttribute('aria-expanded'), 'true');
  ui.panel.close();
});

test('menu commands close their menu, copy inside the click and give focus back; a refused title keeps its text', async () => {
  const copied = [];
  const ui = await inlineEditor();
  ui.doc.execCommand = () => {
    copied.push(ui.root.querySelector('textarea[aria-hidden="true"]').value);
    return true;
  };
  await ui.tap('detail-more');
  await ui.tap('copy-branch');
  assert.deepEqual(copied, ['feature/DEMO-2']);
  assert.equal(ui.find('.mc-pop'), null);
  assert.equal(ui.doc.activeElement, ui.btn('detail-more'));
  await ui.tap('detail-more');
  await ui.tap('copy-link');
  assert.equal(copied[1], 'https://board.test/');
  assert.match(ui.root.textContent, /链接已复制/);
  await ui.open('status');
  ui.press('5');
  await next();
  assert.deepEqual(ui.edits().at(-1), [{ field: 'status', value: 'blocked' }]);
  assert.equal(ui.doc.activeElement, ui.pill('status'), 'focus stays on the field that changed');
  ui.routes.edit = { ok: false, error: 'BUSY' };
  await ui.tap('title-edit');
  ui.fill('title-input', 'Kept title');
  ui.press('Enter');
  await next();
  assert.equal(ui.field('title-input').value, 'Kept title');
  assert.match(ui.root.textContent, /稍后再试/);
  ui.panel.close();
});

test('a press outside a menu closes it, and Enter in my list searches the whole workspace', async () => {
  const ui = await mount({ state: fullState, list: { items: [issue] }, search: { items: [other] } });
  await ui.tap('more');
  assert.ok(ui.find('.mc-pop'));
  ui.fire(ui.find('.mc-list'), 'pointerdown');
  assert.equal(ui.find('.mc-pop'), null);
  ui.click(ui.keyed('filter', 'status'));
  await next();
  ui.click(ui.keyed('filter', 'status'));
  await next();
  assert.equal(ui.find('.mc-pop'), null, 'the opener toggles its menu');
  await ui.search('Ticket');
  assert.deepEqual(ui.requests.at(-1), searched('Ticket'));
  assert.equal(ui.btn('issues').getAttribute('aria-pressed'), 'true', 'nobody is taken to another tab');
  assert.match(ui.find('.mc-list').textContent, /其他人的任务.*Ticket/s);
  ui.panel.close();
  assert.ok(!ui.doc.listeners.some(x => x.type === 'pointerdown'));
});

test('sub-issues that come with the discussion appear above it without redrawing the issue', async () => {
  const kids = [{ id: 'k1', key: 'DEMO-5', title: 'Child task', status: 'done' }, { id: 'k2', key: 'DEMO-6', title: 'Second', status: 'todo', assignee: 'Lee' }];
  const ui = await mount({ list: { items: [issue] },
    detail: p => p.discussion ? { ok: true, issue, comments: [], children: kids } : { ok: true, issue: { ...issue, body: 'Details' }, deferred: true } });
  await ui.tap('detail', 0);
  await next();
  await next();
  const slot = ui.find('.mc-subs-slot');
  assert.ok(slot);
  assert.match(slot.textContent, /DEMO-5.*Child task.*DEMO-6.*Second/s);
  assert.match(slot.textContent, /1 \/ 2/);
  assert.ok(ui.find('.mc-discussion'));
  ui.panel.close();
});

test('a CLI known not to list people is never asked for names', async () => {
  const ui = await mount({ list: { items: [issue] }, detail: { issue, comments: [] } });
  await ui.tap('detail', 0);
  await next();
  assert.equal(ui.requests.filter(([op]) => op === 'directory').length, 0);
  ui.panel.close();
});

test('a click during a background read waits for it, runs right after, and no further background read starts first', async () => {
  let finish;
  const second = { ...other, mine: true };
  const ui = await mount({ list: { items: [issue, second] },
    detail: p => p.discussion ? new Promise(resolve => { finish = resolve; }) :
      p.issueId === issue.id ? { ok: true, issue: { ...issue, body: 'First' }, deferred: true, available: ['activity'] } :
        { ok: true, issue: { ...second, body: 'Second' }, comments: [] },
    section: { rows: [] } });
  await ui.tap('detail', 0);
  assert.equal(ui.panel.busy?.quiet, true, 'the discussion is read in the background');
  const row = ui.find('[data-mc="detail"][data-i="1"]');
  ui.click(row);
  assert.ok(row.classList.contains('mc-queued'), 'the click is kept, not dropped');
  const before = ui.requests.length;
  finish({ ok: true, issue, comments: [] });
  await next();
  await next();
  const after = ui.requests.slice(before).map(([op, p]) => op + (p?.issueId ? ':' + p.issueId : ''));
  assert.equal(after[0], 'detail:' + second.id, 'the waiting click runs first');
  assert.ok(!after.slice(0, 1).some(x => x.startsWith('section')), 'no activity read jumps the queue');
  assert.ok(!row.classList.contains('mc-queued'));
  assert.match(ui.root.textContent, /Second/);
  ui.panel.close();
});


test('the list column starts narrow, follows a drag or the arrow keys, resets on double-click and folds beside an issue', async () => {
  const store = new Map();
  const ui = await mount({ list: { items: [issue] }, detail: { issue: { ...issue, body: 'Details' }, comments: [] } });
  ui.win.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const width = () => /--mc-list-w: (\d+)px/.exec(ui.find('.mc-split').getAttribute('style'))?.[1];
  assert.equal(width(), '260');
  await ui.tap('detail', 0);
  const handle = ui.find('.mc-splitter');
  assert.equal(handle.getAttribute('role'), 'separator');
  ui.fire(handle, 'pointerdown', { button: 0, clientX: 300, pointerId: 1 });
  ui.fire(handle, 'pointermove', { clientX: 360, pointerId: 1 });
  ui.fire(handle, 'pointerup', { clientX: 360, pointerId: 1 });
  assert.equal(ui.find('.mc-split').style['--mc-list-w'], '320px', 'the column follows the pointer');
  assert.deepEqual(JSON.parse(store.get('multica-layout')), { width: 320, hidden: false }, 'kept when let go');
  ui.fire(handle, 'pointerdown', { button: 0, clientX: 300, pointerId: 2 });
  ui.fire(handle, 'pointermove', { clientX: 2000, pointerId: 2 });
  ui.fire(handle, 'pointerup', { pointerId: 2 });
  assert.equal(handle.getAttribute('aria-valuenow'), '480', 'never wider than the bound');
  handle.focus();
  ui.press('ArrowLeft');
  assert.equal(handle.getAttribute('aria-valuenow'), '464');
  ui.press('Home');
  assert.equal(handle.getAttribute('aria-valuenow'), '200');
  ui.fire(handle, 'dblclick');
  assert.equal(handle.getAttribute('aria-valuenow'), '260', 'double-click resets');
  const toggle = ui.btn('list-toggle');
  assert.equal(toggle.getAttribute('aria-pressed'), 'true');
  await ui.tap('list-toggle');
  assert.ok(ui.find('.mc-split').classList.contains('mc-list-hidden'), 'folded beside the open issue');
  assert.equal(ui.btn('list-toggle').getAttribute('aria-pressed'), 'false');
  assert.equal(JSON.parse(store.get('multica-layout')).hidden, true);
  // Another window opens with the same layout.
  assert.deepEqual(framed(ui.doc).panel.layout, { width: 260, hidden: true });
  await ui.tap('list-toggle');
  assert.ok(!ui.find('.mc-split').classList.contains('mc-list-hidden'));
  ui.panel.close();
});

test('a list row names its project from the directory and never shows a fragment of an id', async () => {
  const projectId = '0a0a0a0a-0000-4000-8000-00000000abcd';
  const ui = await mount({ list: { items: [{ ...issue, project: '0000abcd', projectId }] } });
  assert.doesNotMatch(ui.find('.mc-list').textContent, /0000abcd/, 'a bare id fragment is left out');
  ui.panel.directory = { members: [], agents: [], squads: [], labels: [], projects: [{ id: projectId, name: 'Calendar app' }] };
  ui.panel.paintList();
  assert.match(ui.find('.mc-list').textContent, /Calendar app/);
  ui.panel.close();
});

// ── Followers, dependencies, custom properties, agent runs and the description (the second batch). ──

const listCaps = { ...fullCaps, subscribe: true, blockers: true, properties: true, description: true, runs: true, rerun: true, cancelRun: true, usage: true };
const listState = { ...state, connections: [{ ...first, capabilities: listCaps }] };
const definitions = [
  { id: U(60), name: 'Platform', type: 'select', options: [{ id: U(70), name: 'Web' }, { id: U(71), name: 'iOS' }] },
  { id: U(61), name: 'Pages', type: 'multi_select', options: [{ id: U(72), name: 'List' }, { id: U(73), name: 'Detail' }] },
  { id: U(62), name: 'Reviewer', type: 'actor' },
  { id: U(63), name: 'Estimate', type: 'number' },
  { id: U(64), name: 'Regression', type: 'checkbox' },
  { id: U(65), name: 'Launch', type: 'date' },
  { id: U(66), name: 'Design', type: 'url' },
  { id: U(67), name: 'Note', type: 'text' },
];
const issueLists = {
  subscribers: [{ id: U(1), kind: 'member', name: 'Lee', me: true }, { id: U(2), kind: 'member', name: 'Member' }, { id: U(3), kind: 'agent', name: 'Helper' }],
  dependencies: { blockedBy: [{ id: U(50), key: 'DEMO-7', title: 'Payment retry', status: 'blocked' }], blocking: [{ id: U(51), key: 'DEMO-8', title: 'Release notes', status: 'todo' }] },
  properties: [
    { id: U(60), name: 'Platform', type: 'select', value: U(70), display: 'Web' },
    { id: U(61), name: 'Pages', type: 'multi_select', value: [U(72)], display: 'List' },
    { id: U(64), name: 'Regression', type: 'checkbox', value: true, display: 'true' },
  ],
};
const runRows = [
  { id: U(80), agent: 'Helper', status: 'done', started: '2026-09-15T11:02:00Z', finished: '2026-09-15T11:08:00Z', ms: 360000 },
  { id: U(81), agent: 'Helper', status: 'failed', started: '2026-09-14T16:20:00Z', finished: '2026-09-14T16:24:00Z', ms: 240000, error: 'Two checks failed' },
];
const runLog = {
  [U(80)]: [{ seq: 1, kind: 'text', text: 'Reproduced the jump.' }, { seq: 2, kind: 'tool', text: 'grep -n scrollTop view.ts' }, { seq: 3, kind: 'result', text: '88: saved' }],
  [U(81)]: [{ seq: 1, kind: 'error', text: 'checks failed' }],
};

// The board of `boardRoutes` plus its lists, runs and messages; each write answers with the list read again.
function listRoutes(extra = {}, issueExtra = {}) {
  // A fresh connection each time: the panel notes on it what the CLI turned out to lack.
  const routes = boardRoutes({ state: () => ({ ok: true, ...structuredClone(listState) }), directory: { ...people, properties: definitions } });
  const b = routes.board;
  Object.assign(b.issue, issueExtra);
  Object.assign(b, { lists: structuredClone(issueLists), runs: structuredClone(runRows), log: structuredClone(runLog) });
  const edit = routes.edit;
  const named = { ...Object.fromEntries(people.members.map(m => [m.id, ['member', m.name]])), ...Object.fromEntries(people.agents.map(a => [a.id, ['agent', a.name]])) };
  Object.assign(routes, {
    detail: p => p.issueId === other.id ? { ok: true, issue: { ...other, mine: true, body: 'Other body', updated: '2026-09-15T09:00:00Z' }, editable: editKeys } :
      { ok: true, issue: structuredClone(b.issue), editable: editKeys, comments: [], ...structuredClone(b.lists) },
    edit: p => {
      for (const c of p.changes) if (c.field === 'description') b.issue.body = c.value;
      return edit(p);
    },
    subscribe: p => {
      const id = p.userId || U(1), [kind, name] = named[id];
      b.lists.subscribers = b.lists.subscribers.filter(s => s.id !== id);
      if (p.action === 'add') b.lists.subscribers.push({ id, kind, name, ...(id === U(1) ? { me: true } : {}) });
      return { ok: true, subscribers: structuredClone(b.lists.subscribers) };
    },
    blocker: p => {
      const row = [...b.lists.dependencies.blockedBy, { id: other.id, key: other.key, title: other.title, status: other.status },
        { id: U(52), key: 'DEMO-9', title: 'Payment page', status: 'todo' }, { id: U(50), key: 'DEMO-7', title: 'Payment retry', status: 'blocked' }].find(x => x.id === p.blockerId);
      b.lists.dependencies.blockedBy = b.lists.dependencies.blockedBy.filter(x => x.id !== p.blockerId);
      if (p.action === 'add') b.lists.dependencies.blockedBy.push(row);
      return { ok: true, dependencies: structuredClone(b.lists.dependencies) };
    },
    property: p => {
      const def = definitions.find(x => x.id === p.propertyId);
      b.lists.properties = b.lists.properties.filter(x => x.id !== def.id);
      if (p.value !== null) b.lists.properties.push({ id: def.id, name: def.name, type: def.type, value: p.value, display: '' });
      return { ok: true, properties: structuredClone(b.lists.properties) };
    },
    runs: () => ({ ok: true, runs: structuredClone(b.runs) }),
    runMessages: p => ({ ok: true, messages: (b.log[p.runId] || []).filter(m => !(p.since >= m.seq)) }),
    usage: { usage: { input: 9000, output: 3200, total: 12200 } },
    rerun: () => {
      b.runs.unshift({ id: U(82), agent: 'Helper', status: 'queued', started: '2026-09-15T11:40:00Z' });
      return { ok: true, runs: structuredClone(b.runs) };
    },
    cancelRun: p => {
      b.runs = b.runs.map(r => r.id === p.runId ? { ...r, status: 'cancelled' } : r);
      return { ok: true, runs: structuredClone(b.runs) };
    },
  }, extra);
  return routes;
}

async function listEditor(extra = {}, issueExtra = {}) {
  const routes = listRoutes(extra, issueExtra);
  const ui = await mount(routes);
  ui.board = routes.board;
  ui.side = () => ui.find('.mc-side');
  ui.ops = name => ui.requests.filter(([op]) => op === name).map(([, p]) => p);
  ui.options = () => [...ui.root.querySelectorAll('.mc-pop [data-mc="menu-pick"], .mc-pop [data-mc="dep-pick"]')];
  ui.labels = () => ui.options().map(el => [...el.querySelectorAll('.mc-key, .mc-opt-label')].map(x => x.textContent).join(''));
  ui.option = async text => {
    const el = ui.options().find(o => o.textContent.includes(text));
    assert.ok(el, text);
    ui.click(el);
    await next();
  };
  ui.pill = key => ui.keyed('prop', key);
  await ui.tap('detail', 0);
  return ui;
}

test('followers, dependencies and custom properties from a full detail fill the side column, and the narrow line counts them', async () => {
  const ui = await listEditor();
  const side = ui.side();
  assert.deepEqual(ui.requests.map(([op]) => op), ['state', 'list', 'detail', 'directory', 'runs', 'usage'], 'runs and tokens are read after the body, in the background');
  assert.match(side.textContent, /等待.*DEMO-7.*阻塞.*Payment retry/s, 'key, state and title of what the issue waits for');
  assert.match(side.textContent, /阻塞.*DEMO-8.*Release notes/s);
  assert.equal(side.querySelectorAll('[data-mc="dep-remove-ask"]').length, 1, 'only what this issue waits for can be removed here');
  assert.ok(ui.btn('dep-add'));
  assert.equal(side.querySelectorAll('.mc-subs .mc-av').length, 3);
  assert.equal(ui.btn('subscribe-me').textContent.trim(), '取消关注');
  const values = [...side.querySelectorAll('[data-mc="prop-edit"]')].map(el => el.textContent.trim());
  assert.deepEqual(values, ['Web', 'List', '未设置', '未设置', '是', '未设置', '未设置', '未设置'], 'one row per definition, with the issue’s value');
  assert.doesNotMatch(side.textContent, /暂无依赖/, 'the read-only fact gives way to the list');
  assert.match(ui.find('.mc-propsum').textContent, /依赖 2.*关注 3/s);
  assert.doesNotMatch(ui.root.innerHTML, /00000000-0000-4000-8000/, 'no opaque id reaches the page');
  ui.panel.close();
});

test('the lists that come with a deferred discussion are painted in place, never before the body', async () => {
  let finish;
  const ui = await listEditor({
    detail: p => p.discussion ? new Promise(resolve => { finish = resolve; }) :
      { ok: true, issue: { ...structuredClone(inlineIssue), body: 'Body first' }, deferred: true, editable: editKeys },
  });
  assert.match(ui.root.textContent, /Body first/);
  assert.ok(!ui.btn('subscribe-me') && !ui.btn('dep-add') && !ui.btn('prop-edit', 0), 'nothing of the lists before the discussion');
  const title = ui.find('.mc-detail .mc-title');
  finish({ ok: true, issue: { id: issue.id, key: issue.key }, comments: [], ...structuredClone(issueLists),
    subscribers: [...issueLists.subscribers, ...['Ana', 'Bo', 'Cy', 'Di'].map((name, i) => ({ id: 'x' + i, kind: 'member', name: '<b>' + name + '</b>' }))] });
  await next();
  assert.equal(ui.find('.mc-detail .mc-title'), title, 'the issue is not redrawn');
  assert.ok(ui.btn('subscribe-me') && ui.btn('dep-add'));
  assert.equal(ui.side().querySelectorAll('.mc-subs .mc-av').length, 5, 'five faces at most');
  assert.match(ui.find('.mc-subs').textContent, /\+2/);
  assert.match(ui.btn('subs-pick').getAttribute('title'), /<b>Ana<\/b>/, 'names stay text');
  assert.equal(ui.side().querySelector('.mc-subs b'), null);
  assert.match(ui.find('.mc-propsum').textContent, /关注 7/);
  ui.panel.close();
  const bare = await listEditor({ detail: { issue: structuredClone(inlineIssue), editable: editKeys } });
  assert.ok(!bare.btn('subscribe-me') && !bare.btn('dep-add'), 'a program without the lists');
  assert.match(bare.side().textContent, /暂无依赖/, 'shows the facts of the issue');
  bare.panel.close();
});

test('a dependency goes only after an inline confirmation, comes back with undo, and is added from a search picker', async () => {
  const ui = await listEditor({ search: () => ({ ok: true, items: [{ id: U(52), key: 'DEMO-9', title: 'Payment page', status: 'todo', mine: false }] }) });
  await ui.tap('dep-remove-ask', 0);
  assert.match(ui.find('.mc-confirm').textContent, /不再等待 DEMO-7/);
  assert.equal(ui.ops('blocker').length, 0, 'asking sends nothing');
  assert.equal(ui.doc.activeElement, ui.btn('dep-remove-cancel'));
  assert.equal(ui.panel.back(), true);
  assert.equal(ui.find('.mc-confirm'), null, 'Esc puts the question away');
  await ui.tap('dep-remove-ask', 0);
  await ui.tap('dep-remove', 0);
  assert.deepEqual(ui.ops('blocker').at(-1), { connectionId: first.id, issueId: issue.id, action: 'remove', blockerId: U(50) });
  assert.doesNotMatch(ui.side().textContent, /DEMO-7/);
  assert.match(ui.find('.mc-undo').textContent, /已移除依赖 DEMO-7/);
  assert.deepEqual(ui.requests.at(-1), ['detail', { connectionId: first.id, issueId: issue.id }], 'read back before the next change');
  await ui.tap('undo');
  assert.deepEqual(ui.ops('blocker').at(-1), { connectionId: first.id, issueId: issue.id, action: 'add', blockerId: U(50) });
  assert.match(ui.side().textContent, /DEMO-7/);
  await ui.tap('dep-add');
  assert.equal(ui.doc.activeElement, ui.field('dep-query'));
  assert.deepEqual(ui.labels(), ['DEMO-3Ticket'], 'loaded rows, without the issue itself or what it already waits for');
  ui.fill('dep-query', 'tick');
  ui.press('Enter');
  await next();
  assert.deepEqual(ui.ops('blocker').at(-1), { connectionId: first.id, issueId: issue.id, action: 'add', blockerId: other.id });
  assert.match(ui.find('.mc-undo').textContent, /已添加依赖 DEMO-3/);
  await ui.tap('dep-add');
  ui.fill('dep-query', 'Payment');
  assert.deepEqual(ui.labels(), ['在工作区搜索 “Payment”']);
  const searches = ui.ops('search').length;
  ui.press('Enter');
  await next();
  assert.deepEqual(ui.requests.at(-1), ['search', { connectionId: first.id, query: 'Payment' }]);
  assert.equal(ui.ops('search').length, searches + 1);
  assert.match(ui.find('.mc-pop').textContent, /搜索结果.*DEMO-9.*Payment page/s);
  ui.press('ArrowDown');
  ui.press('Enter');
  await next();
  assert.deepEqual(ui.ops('blocker').at(-1), { connectionId: first.id, issueId: issue.id, action: 'add', blockerId: U(52) });
  assert.equal(ui.panel.board.hit, null, 'the picker’s search leaves the list alone');
  ui.click(ui.find('[data-mc="dep-open"][data-key="blocking"][data-i="0"]'));
  await next();
  assert.deepEqual(ui.requests.at(-1), ['detail', { connectionId: first.id, issueId: U(51), preferCache: true }], 'a dependency opens as an issue');
  await ui.tap('detail', 0);
  // The board's own words when it declines; the issue was read back unchanged and stays editable.
  ui.routes.blocker = { ok: false, error: 'REFUSED', reason: '这两个任务不能互相等待' };
  await ui.tap('dep-remove-ask', 0);
  const before = ui.side().textContent;
  await ui.tap('dep-remove', 0);
  assert.match(ui.root.textContent, /看板没有接受：这两个任务不能互相等待/);
  assert.ok(!ui.btn('reload-issue') && ui.btn('dep-add'));
  assert.equal(ui.find('.mc-confirm'), null, 'the question is put away: the same click would be declined again');
  assert.equal(ui.doc.activeElement, ui.btn('dep-remove-ask', 0));
  assert.equal(ui.side().textContent.replace(/\s+/g, ''), before.replace(/不再等待.*?移除/s, '').replace(/\s+/g, ''));
  ui.routes.blocker = { ok: false, error: 'REFUSED' };
  await ui.tap('dep-remove-ask', 0);
  await ui.tap('dep-remove', 0);
  assert.match(ui.root.textContent, /看板没有接受这次修改，内容未变/);
  ui.routes.blocker = { ok: false, error: 'STALE' };
  await ui.tap('dep-remove-ask', 0);
  await ui.tap('dep-remove', 0);
  assert.ok(ui.btn('reload-issue'), 'a stale issue is read again before anything else');
  assert.ok(!ui.btn('dep-add') && !ui.btn('dep-remove-ask', 0));
  ui.panel.close();
});

test('a wait that follows from the stage says so and offers no removal; one that turned out to be such puts the question away', async () => {
  const staged = { id: U(53), key: 'DEMO-6', title: 'API draft', status: 'todo', derived: true };
  const lists = { ...structuredClone(issueLists), dependencies: { blockedBy: [staged, ...issueLists.dependencies.blockedBy], blocking: [{ ...issueLists.dependencies.blocking[0], derived: true }] } };
  const ui = await listEditor({ detail: () => ({ ok: true, issue: structuredClone(inlineIssue), editable: editKeys, comments: [], ...structuredClone(lists) }) });
  const rows = () => [...ui.side().querySelectorAll('.mc-deprow')];
  assert.deepEqual(rows().map(el => [/DEMO-\d/.exec(el.textContent)[0], !!el.querySelector('[data-mc="dep-remove-ask"]'), /按阶段/.test(el.textContent)]),
    [['DEMO-6', false, true], ['DEMO-7', true, false], ['DEMO-8', false, false]]);
  assert.match(rows()[0].querySelector('[data-mc="dep-open"]').getAttribute('title'), /DEMO-6 API draft · 由阶段或父任务决定，不能在这里移除/);
  // Not even a click from an older picture of the page asks or sends.
  ui.panel.act('dep-remove-ask', { dataset: { i: '0' } });
  ui.panel.detail.confirmDep = 0;
  ui.panel.act('dep-remove', { dataset: { i: '0' } });
  await next();
  delete ui.panel.detail.confirmDep;
  assert.ok(!ui.find('.mc-confirm') && !ui.ops('blocker').length);
  await ui.tap('dep-remove-ask', 1);
  assert.match(ui.find('.mc-confirm').textContent, /不再等待 DEMO-7/);
  ui.routes.blocker = { ok: false, error: 'DERIVED_WAIT' };
  await ui.tap('dep-remove', 1);
  assert.match(ui.root.textContent, /这条等待由阶段或父任务决定，不能在这里移除。/);
  assert.equal(ui.find('.mc-confirm'), null);
  assert.ok(ui.btn('dep-add') && !ui.btn('reload-issue'), 'nothing changed, so nothing is locked');
  ui.panel.close();
  const en = await listEditor({ state: () => ({ ok: true, ...structuredClone(listState) }), detail: () => ({ ok: true, issue: structuredClone(inlineIssue), editable: editKeys, comments: [],
    ...structuredClone(lists) }) });
  en.panel.lang = 'en';
  en.panel.render('keep', false);
  assert.match(en.side().querySelector('.mc-deprow').textContent, /DEMO-6.*By stage/s);
  en.panel.close();
});

test('following: a toggle for me, a picker of members and agents, the list as the board reads it, and undo', async () => {
  const ui = await listEditor();
  await ui.tap('subscribe-me');
  assert.deepEqual(ui.ops('subscribe').at(-1), { connectionId: first.id, issueId: issue.id, action: 'remove' });
  assert.equal(ui.btn('subscribe-me').textContent.trim(), '关注');
  assert.match(ui.find('.mc-undo').textContent, /已取消关注/);
  await ui.tap('undo');
  assert.deepEqual(ui.ops('subscribe').at(-1), { connectionId: first.id, issueId: issue.id, action: 'add' });
  assert.equal(ui.btn('subscribe-me').textContent.trim(), '取消关注');
  await ui.tap('subs-pick');
  assert.deepEqual(ui.labels(), ['Lee', 'Member', 'Editor', 'Helper']);
  assert.deepEqual(ui.options().filter(el => el.getAttribute('aria-checked') === 'true').map(el => el.querySelector('.mc-opt-label').textContent), ['Lee', 'Member', 'Helper']);
  assert.match(ui.find('.mc-pop').textContent, /成员.*智能体/s);
  await ui.option('Editor');
  assert.deepEqual(ui.ops('subscribe').at(-1), { connectionId: first.id, issueId: issue.id, action: 'add', userId: U(9), kind: 'member' });
  assert.match(ui.find('.mc-undo').textContent, /已添加关注 Editor/);
  await ui.tap('subs-pick');
  await ui.option('Helper');
  assert.deepEqual(ui.ops('subscribe').at(-1), { connectionId: first.id, issueId: issue.id, action: 'remove', userId: U(3), kind: 'agent' });
  await ui.tap('undo');
  assert.deepEqual(ui.ops('subscribe').at(-1), { connectionId: first.id, issueId: issue.id, action: 'add', userId: U(3), kind: 'agent' });
  assert.equal(ui.side().querySelectorAll('.mc-subs .mc-av').length, 4);
  ui.panel.close();
});

test('custom properties edit in place by type, clearing unsets, and undo puts the previous value back', async () => {
  const ui = await listEditor();
  const property = () => ui.ops('property').at(-1);
  const base = { connectionId: first.id, issueId: issue.id };
  await ui.tap('prop-edit', 0);
  assert.deepEqual(ui.labels(), ['Web', 'iOS', '清除']);
  await ui.option('iOS');
  assert.deepEqual(property(), { ...base, propertyId: U(60), value: U(71) });
  assert.match(ui.find('.mc-undo').textContent, /Platform已改为 iOS/);
  assert.equal(ui.btn('prop-edit', 0).textContent.trim(), 'iOS');
  await ui.tap('undo');
  assert.deepEqual(property(), { ...base, propertyId: U(60), value: U(70) }, 'the option that was there');
  await ui.tap('prop-edit', 1);
  assert.equal(ui.options().find(el => el.textContent.includes('List')).getAttribute('aria-checked'), 'true');
  await ui.option('Detail');
  assert.deepEqual(property(), { ...base, propertyId: U(61), value: [U(72), U(73)] });
  await ui.tap('prop-edit', 1);
  await ui.option('全部清除');
  assert.deepEqual(property(), { ...base, propertyId: U(61), value: null });
  await ui.tap('undo');
  assert.deepEqual(property(), { ...base, propertyId: U(61), value: [U(72), U(73)] });
  await ui.tap('prop-edit', 2);
  assert.deepEqual(ui.labels(), ['Lee', 'Member', 'Editor'], 'members only, nothing to clear yet');
  await ui.option('Member');
  assert.deepEqual(property(), { ...base, propertyId: U(62), value: U(2) });
  await ui.tap('prop-edit', 4);
  assert.deepEqual(property(), { ...base, propertyId: U(64), value: false }, 'a checkbox flips without a menu');
  assert.equal(ui.btn('prop-edit', 4).getAttribute('aria-pressed'), 'false');
  const writes = ui.ops('property').length;
  await ui.tap('prop-edit', 3);
  assert.equal(ui.doc.activeElement, ui.field('prop-input'));
  ui.fill('prop-input', 'two');
  ui.press('Enter');
  await next();
  assert.match(ui.find('.mc-propform .mc-field-error').textContent, /数字/);
  assert.equal(ui.field('prop-input').getAttribute('aria-invalid'), 'true');
  assert.equal(ui.ops('property').length, writes, 'nothing sent');
  ui.fill('prop-input', '2.5');
  assert.equal(ui.find('.mc-propform .mc-field-error').hidden, true);
  ui.press('Enter');
  await next();
  assert.deepEqual(property(), { ...base, propertyId: U(63), value: 2.5 });
  assert.equal(ui.btn('prop-edit', 3).textContent.trim(), '2.5');
  await ui.tap('prop-edit', 3);
  assert.equal(ui.field('prop-input').value, '2.5');
  await ui.tap('prop-clear');
  assert.deepEqual(property(), { ...base, propertyId: U(63), value: null });
  assert.match(ui.find('.mc-undo').textContent, /已清除 Estimate/);
  await ui.tap('undo');
  assert.deepEqual(property(), { ...base, propertyId: U(63), value: 2.5 });
  await ui.tap('prop-edit', 5);
  const launch = ui.field('prop-input');
  assert.equal(launch.getAttribute('type'), 'date');
  launch.value = '2026-12-24';
  ui.press('Enter');
  await next();
  assert.deepEqual(property(), { ...base, propertyId: U(65), value: '2026-12-24' });
  await ui.tap('prop-edit', 6);
  ui.fill('prop-input', 'design board');
  await ui.tap('prop-save');
  assert.match(ui.find('.mc-propform .mc-field-error').textContent, /网址/);
  ui.fill('prop-input', 'https://design.example/frame');
  await ui.tap('prop-save');
  assert.deepEqual(property(), { ...base, propertyId: U(66), value: 'https://design.example/frame' });
  assert.ok(ui.side().querySelector('[data-mc="external"].mc-prop-link'), 'a web address opens through the link preview');
  await ui.tap('prop-edit', 7);
  ui.fill('prop-input', 'one\u0007two');
  await ui.tap('prop-save');
  assert.match(ui.find('.mc-propform .mc-field-error').textContent, /500/);
  ui.panel.back();
  assert.equal(ui.find('.mc-pop'), null);
  assert.equal(ui.doc.activeElement, ui.btn('prop-edit', 7), 'Esc gives focus back to the value');
  ui.routes.property = { ok: false, error: 'TIMEOUT' };
  await ui.tap('prop-edit', 0);
  await ui.option('iOS');
  assert.match(ui.root.textContent, /未确认修改结果/);
  assert.ok(ui.btn('reload-issue') && !ui.btn('prop-edit', 0), 'an unconfirmed write is read back before anything else changes');
  ui.panel.close();
});

test('a long list of custom properties keeps the set ones and folds the rest behind one line', async () => {
  const many = [...definitions, ...['Alpha', 'Beta', 'Gamma'].map((name, i) => ({ id: U(90 + i), name, type: 'text' }))];
  const ui = await listEditor({ directory: { ...people, properties: many } });
  const shown = () => [...ui.side().querySelectorAll('[data-mc="prop-edit"]')].map(el => Number(el.dataset.i));
  assert.deepEqual(shown(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.match(ui.btn('props-more').textContent, /还有 3 项未设置/);
  await ui.tap('props-more');
  assert.equal(shown().length, 11);
  assert.match(ui.btn('props-more').textContent, /收起/);
  ui.panel.close();
});

test('the runs card shows the latest run and its tokens; rerun and stop act on request, stop after asking', async () => {
  const ui = await listEditor();
  const card = () => ui.find('.mc-runcard');
  assert.match(card().textContent, /Helper.*已完成/s);
  assert.match(card().textContent, /6 分钟/);
  assert.match(card().textContent, /1\.2 万 token/);
  assert.ok(ui.btn('rerun') && ui.btn('runs-open') && !ui.btn('run-cancel-ask'));
  assert.deepEqual(ui.ops('runs'), [{ connectionId: first.id, issueId: issue.id }]);
  assert.deepEqual(ui.ops('usage'), [{ connectionId: first.id, issueId: issue.id }]);
  await ui.tap('rerun');
  assert.deepEqual(ui.ops('rerun'), [{ connectionId: first.id, issueId: issue.id }]);
  assert.match(card().textContent, /排队中/);
  assert.ok(!ui.btn('rerun') && ui.btn('run-cancel-ask'), 'no second run while one waits');
  assert.match(ui.root.textContent, /已重新排队运行/);
  assert.equal(ui.ops('runs').length, 1, 'the runs came back with the rerun');
  await ui.tap('run-cancel-ask');
  assert.match(card().textContent, /停止这次运行/);
  assert.equal(ui.doc.activeElement, ui.btn('run-cancel-keep'));
  await ui.tap('run-cancel-keep');
  assert.equal(ui.btn('run-cancel'), null);
  await ui.tap('run-cancel-ask');
  ui.panel.back();
  assert.equal(ui.btn('run-cancel'), null, 'Esc keeps the run going');
  const stop = ui.routes.cancelRun;
  ui.routes.cancelRun = { ok: false, error: 'REFUSED', reason: '运行已在收尾' };
  await ui.tap('run-cancel-ask');
  await ui.tap('run-cancel');
  assert.match(ui.root.textContent, /看板没有接受：运行已在收尾/);
  assert.equal(ui.btn('run-cancel'), null, 'a declined stop puts the question away');
  assert.equal(ui.doc.activeElement, ui.btn('run-cancel-ask'));
  assert.match(card().textContent, /排队中/);
  ui.routes.cancelRun = stop;
  await ui.tap('run-cancel-ask');
  await ui.tap('run-cancel');
  assert.deepEqual(ui.ops('cancelRun').at(-1), { connectionId: first.id, issueId: issue.id, runId: U(82) });
  assert.equal(ui.ops('cancelRun').length, 2);
  assert.match(card().textContent, /已取消/);
  ui.panel.close();
});

test('an unconfirmed rerun is not offered again before the runs are read once more', async () => {
  const ui = await listEditor({ rerun: { ok: false, error: 'TIMEOUT' } });
  await ui.tap('rerun');
  assert.match(ui.root.textContent, /未确认结果/);
  assert.equal(ui.btn('rerun'), null);
  assert.match(ui.find('.mc-runcard').textContent, /上次操作结果未确认/);
  await ui.tap('runs-open');
  await ui.tap('runs-reload');
  assert.equal(ui.ops('runs').length, 2);
  await ui.tap('runs-close');
  assert.ok(ui.btn('rerun'), 'a fresh read offers it again');
  assert.equal(ui.ops('rerun').length, 1);
  ui.panel.close();
});

test('without a run to repeat the rerun says what to do instead, and stays on offer', async () => {
  const ui = await listEditor({ rerun: { ok: false, error: 'NO_RUN' } });
  await ui.tap('rerun');
  assert.match(ui.root.textContent, /还没有可以重跑的运行，请重新指派并开始。/);
  assert.ok(ui.btn('rerun'), 'nothing was sent, so nothing has to be read again first');
  assert.doesNotMatch(ui.find('.mc-runcard').textContent, /未确认/);
  await ui.tap('rerun');
  assert.equal(ui.ops('rerun').length, 2);
  ui.panel.close();
});

test('a CLI that cannot list runs shows no card, and one that fails offers a retry in the card', async () => {
  const none = await listEditor({ runs: { ok: false, error: 'CLI_UNSUPPORTED' } });
  assert.ok(!none.find('.mc-runs-slot'), 'the card leaves the column');
  assert.equal(none.panel.caps.runs, false);
  assert.equal(none.ops('usage').length, 0, 'no tokens without runs');
  none.panel.close();
  const broken = await listEditor({ runs: { ok: false, error: 'TIMEOUT' } });
  assert.match(broken.find('.mc-runcard').textContent, /未能读取运行/);
  broken.routes.runs = () => ({ ok: true, runs: structuredClone(runRows) });
  await broken.tap('runs-refresh');
  assert.match(broken.find('.mc-runcard').textContent, /已完成/);
  broken.panel.close();
});

test('the runs drawer lists runs newest last, opens a run’s messages, refreshes only when asked, and Esc steps back', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const ui = await listEditor();
  await ui.tap('runs-open');
  const drawer = () => ui.find('.mc-drawer');
  assert.ok(drawer());
  assert.equal(ui.doc.activeElement, ui.find('.mc-drawer-title'));
  assert.deepEqual([...drawer().querySelectorAll('[data-mc="run-open"]')].map(el => el.dataset.i), ['1', '0'], 'the newest at the bottom');
  assert.match(drawer().textContent, /Two checks failed.*失败.*已完成/s);
  assert.ok(ui.find('[data-mc-scroll="issue"]').inert && ui.find('.mc-dock').inert, 'the column under the drawer takes no clicks');
  assert.ok(!ui.side().inert, 'the side column stays');
  await ui.tap('run-open', 0);
  assert.deepEqual(ui.ops('runMessages').at(-1), { connectionId: first.id, issueId: issue.id, runId: U(80) });
  assert.match(drawer().querySelector('.mc-drawer-title').textContent, /Helper.*已完成/s);
  assert.equal(drawer().querySelector('.mc-msg-text p').textContent, 'Reproduced the jump.');
  assert.equal(drawer().querySelector('.mc-msg-tool pre').textContent, 'grep -n scrollTop view.ts', 'tools and results in monospace');
  assert.equal(drawer().querySelector('.mc-msg-result pre').textContent, '88: saved');
  ui.board.log[U(80)].push({ seq: 4, kind: 'text', text: 'Opened PR #412.' });
  const before = ui.requests.length;
  t.mock.timers.tick(10 * 60 * 1000);
  await next();
  assert.equal(ui.requests.length, before, 'nothing polls');
  await ui.tap('runs-reload');
  assert.deepEqual(ui.ops('runMessages').at(-1), { connectionId: first.id, issueId: issue.id, runId: U(80), since: 3 });
  assert.equal([...drawer().querySelectorAll('.mc-msg')].at(-1).textContent.trim(), 'Opened PR #412.', 'new messages join at the bottom');
  assert.equal(drawer().querySelectorAll('.mc-msg').length, 4);
  assert.equal(ui.panel.back(), true);
  assert.ok(ui.btn('run-open', 0), 'Esc returns to the list');
  assert.equal(ui.doc.activeElement, ui.btn('run-open', 0));
  await ui.tap('run-open', 0);
  assert.equal(ui.ops('runMessages').length, 2, 'messages already read are kept for the visit');
  await ui.tap('runs-back');
  ui.panel.back();
  assert.equal(drawer(), null);
  assert.equal(ui.doc.activeElement, ui.btn('runs-open'));
  assert.ok(!ui.find('[data-mc-scroll="issue"]').inert);
  await ui.tap('detail', 1);
  await ui.tap('detail', 0);
  assert.equal(ui.ops('runs').filter(p => p.issueId === issue.id).length, 2, 'opening an issue again reads its runs again');
  ui.panel.close();
});

test('the description edits in place as Markdown with @, keeps its links, saves with ⌘↵ and can be undone', async () => {
  const body = `Steps: [@Member](mention://member/${U(2)}) saw it.\n\nSee [DEMO-3](mention://issue/${U(30)}) and https://board.test/@Member.`;
  const ui = await listEditor({}, { body });
  assert.ok(ui.btn('desc-edit'));
  await ui.tap('desc-edit');
  const box = () => ui.field('desc-body');
  assert.equal(box().value, body);
  assert.equal(ui.doc.activeElement, box());
  ui.fill('desc-body', body + '\nAsk @Mem');
  assert.ok(ui.find('.mc-pop.mc-pop-below [role="listbox"]'), 'the @ list opens below the editor');
  ui.press('Enter');
  await next();
  assert.equal(box().value, body + '\nAsk @Member ');
  assert.match(ui.find('.mc-desc-notify').textContent, /会通知 @Member/);
  ui.press('Enter', { meta: true });
  await next();
  const sent = ui.ops('edit').at(-1);
  assert.equal(sent.updated, inlineIssue.updated, 'the version read with the issue');
  assert.deepEqual(sent.changes, [{ field: 'description', value: body + `\nAsk [@Member](mention://member/${U(2)})` }],
    'the new @ becomes a link; links already there stay as written');
  assert.equal(ui.field('desc-body'), null);
  assert.match(ui.find('.mc-desc').textContent, /Ask/);
  assert.match(ui.find('.mc-undo').textContent, /已保存描述/);
  await ui.tap('undo');
  assert.deepEqual(ui.ops('edit').at(-1).changes, [{ field: 'description', value: body }]);
  const edits = ui.ops('edit').length;
  await ui.tap('desc-edit');
  ui.press('Enter', { meta: true });
  await next();
  assert.equal(ui.ops('edit').length, edits, 'an unchanged text sends nothing');
  assert.equal(ui.field('desc-body'), null);
  await ui.tap('desc-edit');
  ui.panel.back();
  assert.equal(ui.field('desc-body'), null, 'Esc closes an unchanged editor');
  await ui.tap('desc-edit');
  ui.fill('desc-body', 'Rewritten');
  ui.panel.back();
  assert.match(ui.find('.mc-desc-editing .mc-confirm').textContent, /放弃未保存的修改/);
  assert.equal(ui.doc.activeElement, ui.btn('desc-keep'));
  ui.panel.back();
  assert.equal(ui.find('.mc-desc-editing .mc-confirm'), null, 'Esc on the question keeps editing');
  assert.equal(ui.doc.activeElement, box());
  assert.equal(box().value, 'Rewritten');
  await ui.tap('desc-cancel');
  await ui.tap('desc-discard');
  assert.equal(ui.field('desc-body'), null);
  assert.equal(ui.ops('edit').length, edits);
  ui.panel.close();
  const partial = await listEditor({ detail: { issue: { ...structuredClone(inlineIssue), body: 'Cut short' }, partial: true, editable: editKeys } });
  assert.equal(partial.btn('desc-edit'), null, 'a description read only in part is never written back');
  partial.panel.close();
  // Shown with parts left out: the button points to the web, and a click says why.
  const hidden = await listEditor({ detail: { issue: { ...structuredClone(inlineIssue), body: 'Deploy with … then check', bodyHidden: true }, editable: editKeys } });
  assert.equal(hidden.btn('desc-edit'), null);
  const web = hidden.btn('desc-hidden');
  assert.equal(web.getAttribute('aria-disabled'), 'true');
  assert.match(web.textContent, /网页端编辑/);
  assert.match(web.getAttribute('title'), /会覆盖原文/);
  await hidden.tap('desc-hidden');
  assert.match(hidden.root.textContent, /在这里保存会覆盖原文，请到网页端编辑/);
  assert.equal(hidden.field('desc-body'), null);
  assert.equal(hidden.ops('edit').length, 0);
  hidden.panel.close();
});

test('a description saved over a newer version comes back as a reload notice, keeps the text and saves against the new one', async () => {
  const ui = await listEditor({}, { body: 'Old words' });
  await ui.tap('desc-edit');
  ui.fill('desc-body', 'New words');
  const edit = ui.routes.edit;
  ui.routes.edit = { ok: false, error: 'STALE' };
  await ui.tap('desc-save');
  assert.match(ui.root.textContent, /任务已变化或已过期/);
  assert.ok(ui.btn('reload-issue'));
  assert.equal(ui.field('desc-body').value, 'New words', 'the text stays');
  assert.ok(ui.btn('desc-save').disabled);
  Object.assign(ui.board.issue, { body: 'Changed elsewhere', updated: '2026-09-15T12:30:00Z' });
  ui.routes.edit = edit;
  await ui.tap('reload-issue');
  assert.equal(ui.field('desc-body').value, 'New words');
  assert.match(ui.find('.mc-desc-note').textContent, /看板上的描述已更新/);
  await ui.tap('desc-save');
  assert.equal(ui.ops('edit').at(-1).updated, '2026-09-15T12:30:00Z');
  assert.deepEqual(ui.ops('edit').at(-1).changes, [{ field: 'description', value: 'New words' }]);
  assert.equal(ui.field('desc-body'), null);
  ui.panel.close();
});

test('a changed description is kept while moving between issues and leaving the window asks before dropping it', async () => {
  const ui = await listEditor({}, { body: 'Kept body' });
  let left = 0;
  await ui.tap('desc-edit');
  assert.equal(ui.panel.guardDraft(() => left++), false, 'an unchanged editor holds nothing');
  ui.fill('desc-body', 'Unsaved words');
  await ui.tap('detail', 1);
  assert.match(ui.root.textContent, /Other body/);
  await ui.tap('detail', 0);
  assert.equal(ui.field('desc-body').value, 'Unsaved words', 'the draft waits for this visit');
  assert.equal(ui.panel.guardDraft(() => left++), true);
  assert.match(ui.root.textContent, /描述的修改还没有保存/);
  assert.equal(ui.doc.activeElement, ui.find('.co-note-actions button'));
  ui.click(ui.find('.co-note-actions button'));
  assert.equal(ui.field('desc-body').value, 'Unsaved words');
  assert.equal(left, 0);
  ui.panel.guardDraft(() => left++);
  ui.click(ui.find('.co-note-actions [data-emphasis]'));
  assert.equal(left, 1);
  assert.equal(ui.panel.descDrafts.size, 0);
  ui.panel.close();
});

test('a change picked from a menu while a background read finishes waits for it and goes out right after', async () => {
  const ui = await listEditor();
  ui.click(ui.pill('status'));
  await next();
  let finish;
  ui.panel.run('usage', {}, () => {}, () => new Promise(resolve => { finish = resolve; }), { quiet: true });
  ui.press('3');
  assert.equal(ui.ops('edit').length, 0, 'the change waits for the read');
  assert.ok(ui.pill('status').classList.contains('mc-queued'));
  finish({ ok: true, usage: null });
  await next();
  assert.deepEqual(ui.ops('edit').at(-1).changes, [{ field: 'status', value: 'in_progress' }]);
  assert.ok(!ui.pill('status').classList.contains('mc-queued'));
  ui.panel.close();
});

test('a click on the new controls during the background runs read waits for it like any other click', async () => {
  let finish;
  const ui = await listEditor({ runs: () => new Promise(resolve => { finish = resolve; }) });
  assert.equal(ui.panel.busy?.op, 'runs');
  assert.equal(ui.panel.busy.quiet, true, 'the runs are read in the background');
  assert.ok(!ui.btn('subscribe-me').inert, 'nothing is locked meanwhile');
  ui.click(ui.btn('subscribe-me'));
  assert.equal(ui.ops('subscribe').length, 0);
  assert.ok(ui.btn('subscribe-me').classList.contains('mc-queued'));
  finish({ ok: true, runs: [] });
  await next();
  assert.deepEqual(ui.ops('subscribe'), [{ connectionId: first.id, issueId: issue.id, action: 'remove' }]);
  assert.match(ui.find('.mc-runcard').textContent, /还没有运行/);
  assert.equal(ui.ops('usage').length, 0, 'no tokens to read for an issue without runs');
  ui.panel.close();
});

test('a description longer than the board takes says by how much and cannot be saved', async () => {
  const ui = await listEditor({}, { body: 'Short' });
  await ui.tap('desc-edit');
  assert.equal(ui.find('.mc-desc-editing .mc-over').textContent, '', 'nothing to say while it fits');
  ui.fill('desc-body', 'x'.repeat(24005));
  assert.equal(ui.find('.mc-desc-editing .mc-over').hidden, false);
  assert.match(ui.find('.mc-desc-editing .mc-over').textContent, /超出 5 字/);
  assert.ok(ui.btn('desc-save').disabled);
  ui.press('Enter', { meta: true });
  await next();
  assert.equal(ui.ops('edit').length, 0);
  ui.fill('desc-body', 'Fits again');
  assert.ok(!ui.btn('desc-save').disabled);
  assert.equal(ui.find('.mc-desc-editing .mc-over').hidden, true);
  ui.panel.close();
});

// ── What new tasks use, and when a chat asks ──

const ROUTE = { agentKind: 'codex', providerId: 'sample', model: 'one', effort: 'high', fastMode: true };
const chosen = { task: { permission: 'auto', route: ROUTE, name: 'Sample One' }, chat: 'text' };
async function taskForm(answers = {}) {
  const ui = await mount({ state: { ...state, ...chosen }, project: { branch: 'main', clean: true }, start: linked,
    taskModel: { ...chosen, task: { ...chosen.task, name: 'Sample Two' } }, taskPermission: { ...chosen, task: { ...chosen.task, permission: 'ask' } }, ...answers });
  await ui.menu('manual');
  await ui.tap('new');
  await ui.choose('projectId', 0);
  ui.fill('alias', 'Demo');
  ui.fill('text', 'Check dates.');
  ui.said = (key) => ui.btn(key).textContent.trim();
  ui.of = (op) => ui.requests.filter(([name]) => name === op).map(([, payload]) => payload);
  return ui;
}

test('the form of a new task shows its model and permission, changes them there and keeps what was typed', async () => {
  const ui = await taskForm();
  assert.deepEqual([ui.said('task-model'), ui.said('task-permission')], ['Sample One · 高 · Fast', '自动审批']);
  await ui.tap('task-permission');
  const items = [...ui.root.querySelectorAll('.mc-pop [data-mc="menu-pick"]')];
  assert.deepEqual(items.map((el) => el.textContent.trim()), ['默认权限先问你', '自动审批有风险才问✓', '完全访问不再问']);
  ui.click(items[0]);
  await next();
  assert.deepEqual(ui.of('taskPermission'), [{ permission: 'ask' }]);
  assert.equal(ui.said('task-permission'), '默认权限');
  assert.deepEqual([ui.field('alias').value, ui.field('text').value], ['Demo', 'Check dates.']);
  // The one it has already is no change.
  await ui.tap('task-permission');
  ui.click([...ui.root.querySelectorAll('.mc-pop [data-mc="menu-pick"]')][0]);
  await next();
  assert.equal(ui.of('taskPermission').length, 1);
  await ui.tap('review');
  assert.match(ui.root.textContent, /模型\s*Sample One · 高 · Fast/);
  assert.match(ui.root.textContent, /权限\s*默认权限/);
  assert.equal(ui.said('dispatch'), '确认并新建');
  await ui.tap('dispatch');
  assert.deepEqual([ui.of('start')[0].permission, ui.of('start')[0].route], ['ask', ROUTE]);
});

test('without a model yet, the form says so and the start chooses one', async () => {
  const ui = await taskForm({ state });
  assert.deepEqual([ui.said('task-model'), ui.said('task-permission')], ['选择模型', '默认权限']);
  await ui.tap('review');
  assert.match(ui.root.textContent, /模型\s*新建时选择/);
  assert.equal(ui.said('dispatch'), '选择模型并新建');
});

test('Cindy’s list of models opens beside the button; closing it changes nothing and says nothing', async (t) => {
  const asked = [], answers = [];
  globalThis.cindyUI = { pickModel: async (options) => { asked.push(options); return answers.shift(); } };
  t.after(() => { delete globalThis.cindyUI; });
  const ui = await taskForm();
  const other = { ...ROUTE, model: 'two' };
  answers.push({ ok: true, route: other });
  await ui.tap('task-model');
  await next();
  assert.deepEqual(asked, [{ anchor: { x: 0, y: 0, width: 10, height: 10 }, allowRemote: false, initial: ROUTE }]);
  assert.deepEqual(ui.of('taskModel'), [{ route: other }]);
  assert.match(ui.said('task-model'), /^Sample Two/);
  assert.equal(ui.field('text').value, 'Check dates.');
  answers.push({ ok: false, errorCode: 'CANCELLED' });
  await ui.tap('task-model');
  await next();
  assert.equal(ui.of('taskModel').length, 1);
  assert.doesNotMatch(ui.root.textContent, /取消/);
  assert.ok(!ui.panel.busy);
  // One that Cindy no longer has cannot be where the list begins.
  answers.push({ ok: false, errorCode: 'INVALID_REQUEST' }, { ok: true, route: other });
  await ui.tap('task-model');
  await next();
  assert.deepEqual(asked.slice(-2).map((x) => x.initial), [ROUTE, undefined]);
  // It cannot open here: the background opens the one in the middle of the window.
  answers.push({ ok: false, errorCode: 'UNAVAILABLE' });
  await ui.tap('task-model');
  await next();
  assert.deepEqual(ui.of('taskModel').slice(1), [{ route: other }, {}]);
});

test('a page without that list asks the background for a model', async () => {
  const ui = await taskForm();
  await ui.tap('task-model');
  assert.deepEqual(ui.of('taskModel'), [{}]);
  assert.match(ui.said('task-model'), /^Sample Two/);
});

test('a choice made in another window meanwhile comes on show before anything is sent', async () => {
  const ui = await taskForm({ start: { ok: false, error: 'TASK_CHANGED' } });
  await ui.tap('review');
  ui.routes.state = { ...state, ...chosen, task: { permission: 'bypassPermissions', route: ROUTE, name: 'Sample Three' } };
  await ui.tap('dispatch');
  await next();
  assert.equal(ui.panel.page, 'confirm');
  assert.match(ui.root.textContent, /模型\s*Sample Three[^]*权限\s*完全访问/);
  assert.match(ui.root.textContent, /在别处改过了/);
  ui.routes.start = linked;
  await ui.tap('dispatch');
  assert.equal(ui.of('start').at(-1).permission, 'bypassPermissions');
});

test('the settings hold both: what new tasks use, and when a chat asks, explained behind its question mark', async () => {
  const ui = await mount({ state: { ...state, ...chosen }, chatAsk: { ...chosen, chat: 'none' }, taskModel: { ...chosen, task: { ...chosen.task, name: 'Sample Two' } } });
  await ui.menu('settings');
  assert.deepEqual([...ui.root.querySelectorAll('.mc-sheet .mc-title')].slice(0, 3).map((el) => el.textContent), ['新建 Cindy 会话', '对话里改任务', '已保存的连接']);
  const when = () => [...ui.root.querySelectorAll('[data-mc="chat-ask"]')];
  assert.deepEqual(when().map((el) => [el.textContent, el.getAttribute('aria-pressed')]), [['每次都问', 'false'], ['发文字才问', 'true'], ['都不问', 'false']]);
  assert.match(ui.root.textContent, /状态、标签这类直接改/);
  ui.click(when()[1]);
  await next();
  assert.ok(!ui.requests.some(([op]) => op === 'chatAsk'), 'it is that already');
  ui.click(when()[2]);
  await next();
  assert.deepEqual(ui.requests.at(-1), ['chatAsk', { when: 'none' }]);
  assert.equal(when()[2].getAttribute('aria-pressed'), 'true');
  assert.match(ui.find('.help-q').dataset.explain, /^说的是你自己的任务/);
  await ui.tap('task-model');
  assert.match(ui.btn('task-model').textContent, /Sample Two/);
  assert.equal(ui.panel.page, 'settings');
});

// ── What the list says of the conversations in Cindy ──

const bound = { ...binding, connectionId: first.id, issueId: issue.id, key: issue.key };
const free = { ...issue, id: 'k', key: 'DEMO-4', title: 'Pack list' };
async function linkedList(options = {}, answers = {}) {
  const opened = [];
  const ui = await mount({ state: { ...state, bindings: [bound] }, list: { items: [issue, free, other] }, detail: { issue: { ...issue, body: 'Text' } }, ...answers },
    { statusOf: () => 'idle', openTask: async (id) => { opened.push(id); return true; }, ...options });
  ui.opened = opened;
  ui.row = (key) => [...ui.root.querySelectorAll('.mc-list .mc-item')].find((el) => el.querySelector('.mc-key').textContent === key);
  ui.strip = () => ui.find('.mc-list .mc-linked .mc-cindy-on');
  return ui;
}

test('a row says whether its issue is linked, and one that is leads to the link and to the conversation', async () => {
  const ui = await linkedList();
  assert.equal(ui.strip().parentNode, ui.row('DEMO-2').parentNode);
  assert.equal(ui.strip().querySelector('.mc-state').textContent, '已绑定Cindy ·空闲');
  assert.deepEqual(ui.strip().querySelectorAll('button').map((el) => el.textContent), ['绑定页', '打开会话']);
  assert.match(ui.row('DEMO-4').textContent, /未绑定 Cindy/);
  assert.equal(ui.row('DEMO-4').parentNode.classList.contains('mc-linked'), false);
  assert.doesNotMatch(ui.row('DEMO-3').textContent, /绑定/, 'somebody else’s says nothing');
  // To the conversation, without leaving the list.
  await ui.tap('open-link');
  assert.deepEqual([ui.opened, ui.panel.page, ui.panel.detail], [['desk-1'], 'issues', null]);
  // To the link, and back to the row.
  await ui.tap('link');
  assert.deepEqual([ui.panel.page, ui.panel.selected.id], ['links', 'b1']);
  assert.equal(ui.find('.mc-back').getAttribute('aria-label'), '返回列表');
  await ui.tap('back');
  assert.deepEqual([ui.panel.page, ui.panel.detail, ui.doc.activeElement === ui.strip().querySelector('[data-mc="link"]')], ['issues', null, true]);
});

test('from an issue the link leads back to it, from the list of links to that list', async () => {
  const ui = await linkedList();
  await ui.tap('detail', 0);
  ui.click(ui.find('.mc-statebar [data-mc="link"]'));
  await next();
  assert.equal(ui.panel.page, 'links');
  assert.equal(ui.find('.mc-back').getAttribute('aria-label'), '返回任务');
  assert.ok(ui.find('.mc-back').classList.contains('mc-back-on'), 'in a wide window as well');
  await ui.tap('back');
  assert.deepEqual([ui.panel.page, ui.panel.detail.issue.id], ['issues', issue.id]);
  await ui.tap('links');
  await ui.tap('link');
  assert.equal(ui.find('.mc-back').classList.contains('mc-back-on'), false);
  await ui.tap('back');
  assert.deepEqual([ui.panel.page, ui.panel.selected], ['links', null]);
});

test('a conversation that cannot be opened says so over the list, and its ID can be copied by hand in the row', async () => {
  const ui = await linkedList({ openTask: async () => false });
  await ui.tap('open-link');
  assert.match(ui.root.textContent, /未能打开原会话/);
  assert.equal(ui.panel.page, 'issues');
  ui.click([...ui.root.querySelectorAll('button')].find((el) => el.textContent === '复制会话 ID'));
  await next();
  assert.equal(ui.find('.mc-linked .mc-task-id input').value, 'desk-1');
});

test('an issue whose conversation is not there yet offers only the link', async () => {
  const ui = await linkedList({}, { state: { ...state, bindings: [{ ...bound, taskId: '', pending: true }] } });
  assert.deepEqual(ui.strip().querySelectorAll('button').map((el) => el.textContent), ['绑定页']);
  assert.match(ui.strip().textContent, /待核实/);
});

test('a row that is drawn anew keeps the focus on the button it was on', async () => {
  const ui = await linkedList();
  ui.btn('open-link').focus();
  ui.routes.list = { items: [{ ...issue, title: 'Longer hikes' }, free, other] };
  await ui.menu('list');
  ui.btn('open-link').focus();
  const was = ui.doc.activeElement;
  ui.panel.board.rows[0].title = 'Short hikes';
  ui.panel.paintList();
  assert.match(ui.row('DEMO-2').textContent, /Short hikes/);
  assert.deepEqual([ui.doc.activeElement === was, ui.doc.activeElement === ui.btn('open-link')], [false, true]);
});

// ── What another plugin changed ──

test('a link made elsewhere comes on show in its row, and what is typed, open and scrolled to stays', async () => {
  const connections = [{ ...first, capabilities: { ...caps, commentStdin: true } }];
  const ui = await linkedList({}, { state: { ...state, connections, bindings: [] } });
  await ui.tap('detail', 0);
  assert.equal(ui.panel.detail.issue.key, 'DEMO-2');
  const top = ui.row('DEMO-3'), number = () => [...new Set([ui.root, ui.panel.bar].flatMap((el) => [...el.querySelectorAll('[data-mc="links"] .mc-n')]).map((el) => el.textContent))].join();
  assert.equal(number(), '0');
  ui.fill('comment-body', 'Half a thought');
  const typed = ui.field('comment-body');
  ui.routes.links = { ...state, bindings: [bound] };
  const { length } = ui.requests;
  await ui.panel.renew();
  assert.deepEqual(ui.requests.slice(length), [['links', {}]], 'nothing of the board is read again');
  assert.ok(ui.strip() && ui.find('.mc-statebar .mc-cindy-on'));
  assert.deepEqual([ui.field('comment-body') === typed, typed.value, ui.row('DEMO-3') === top], [true, 'Half a thought', true]);
  assert.deepEqual(ui.changes.at(-1), ['desk-1'], 'the frame hears of it');
  assert.equal(number(), '1');
  ui.routes.links = { ...state, bindings: [] };
  await ui.panel.renew();
  assert.deepEqual([Boolean(ui.strip()), number()], [false, '0']);
});

test('it waits for what is under way, and a form for an issue that is linked by now is over', async () => {
  const ui = await linkedList({}, { state: { ...state, bindings: [] }, project: { branch: 'main', clean: true } });
  await ui.tap('detail', 0);
  await ui.tap('start');
  await ui.choose('projectId', 0);
  ui.routes.links = { ...state, bindings: [bound] };
  let finish;
  ui.routes.project = () => new Promise((resolve) => { finish = resolve; });
  ui.click(ui.btn('project'));
  await next();
  await ui.panel.renew();
  assert.equal(ui.panel.page, 'prepare');
  finish({ ok: true, branch: 'main', clean: true });
  await next();
  await next();
  assert.deepEqual([ui.panel.page, ui.panel.entry, ui.panel.detail.issue.key], ['issues', null, 'DEMO-2']);
  assert.match(ui.root.textContent, /在另一个插件里绑定了会话/);
});

test('the settings follow choices made elsewhere and say with whom they are shared', async () => {
  const shared = [{ zh: '伙伴办公室', en: 'Office Buddies' }];
  const ui = await mount({ state: { ...state, ...chosen } });
  await ui.menu('settings');
  assert.doesNotMatch(ui.root.textContent, /共用/);
  ui.routes.links = { ...state, ...chosen, chat: 'all', task: { ...chosen.task, permission: 'ask' }, shared };
  await ui.panel.renew();
  assert.match(ui.root.textContent, /跟「伙伴办公室」共用/);
  assert.equal(ui.btn('task-permission').textContent.trim(), '默认权限');
  assert.equal([...ui.root.querySelectorAll('[data-mc="chat-ask"]')].find((el) => el.getAttribute('aria-pressed') === 'true').textContent, '每次都问');
  // Another link alone does not draw the page anew, but the number at the top follows.
  const number = () => ui.panel.bar.querySelector('[data-mc="links"] .mc-n').textContent, title = ui.root.querySelector('.mc-title'), before = Number(number());
  ui.routes.links = { ...ui.routes.links, bindings: [...state.bindings, { ...bound, id: '9'.repeat(32), taskId: 'desk-9' }] };
  await ui.panel.renew();
  assert.deepEqual([Number(number()), ui.root.querySelector('.mc-title') === title], [before + 1, true]);
  // The link that is open is gone elsewhere: its page is over.
  const other = await linkedList();
  await other.tap('link');
  other.routes.links = { ...state, bindings: [] };
  await other.panel.renew();
  assert.deepEqual([other.panel.page, other.panel.selected], ['links', null]);
  // Another account is on: that is said in another way.
  other.routes.links = { ...state, active: 'b', connections: [second], bindings: [bound] };
  await other.panel.renew();
  assert.equal(other.panel.links.length, 0);
});
