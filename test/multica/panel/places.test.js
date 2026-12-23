// The board's panel as the frame round it sees it (multica/panel/panel.js places(), place, goTo(), onPlace()), on synthetic answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../helpers/minidom.js';
import { MulticaPanel } from '../../../src/multica/panel/panel.js';
import { AREA_VIEWS } from '../../../src/multica/areas/page.js';
import { PLACE_FOOT } from '../../../src/multica/shared/places.js';

const caps = { list: true, get: true, comments: true, create: true, description: true, directory: false, cliScan: true };
const connection = { id: 'a', name: 'Island', workspace: 'Coast', user: 'Lee', api: 'https://api.test', web: 'https://board.test', profile: null, capabilities: caps };
const row = (n, status, extra = {}) => ({ id: 'i' + n, key: 'DEMO-' + n, title: 'Round walks ' + n, mine: true, project: 'Web', status, priority: 'high', updated: '2026-01-02T10:00:00Z', ...extra });
const rows = [row(1, 'in_review'), row(2, 'blocked'), row(3, 'in_progress'), row(4, 'blocked', { mine: false })];
const state = { enabled: true, active: 'a', connections: [connection], bindings: [{ id: 'b1', alias: 'Walk', taskId: 'desk-1', connectionId: 'a', issueId: 'i1', key: 'DEMO-1' }] };
const scan = { version: '1.2.3', fingerprint: 'f'.repeat(64), scannedAt: 1, partial: false, nodes: [], features: [] };
const next = async () => { for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve)); };

async function mount(answers = {}, { shown = true } = {}) {
  const page = openPage();
  const { doc } = page;
  const [root, bar] = ['div', 'div'].map((tag) => { const el = doc.createElement(tag); doc.body.append(el); return el; });
  const requests = [], told = [];
  const routes = { state, areaInfo: { areas: [] }, list: { items: rows, hasMore: false }, detail: (p) => ({ ok: true, issue: { ...rows.find((x) => x.id === p.issueId), body: 'Text of ' + p.issueId, facts: {} }, editable: ['status'], comments: [] }), cliScan: scan, ...answers };
  const panel = new MulticaPanel({
    root, bar, lang: 'zh', reduced: true, changed() {}, invalidateRead() {}, statusOf() {}, grouped() {},
    onPlace: () => told.push([panel.place, ...panel.places().map((x) => x.key + (x.badge ? ':' + x.badge : ''))].join(' ')),
    request: async (op, payload) => {
      if (op !== 'extensionIssue') requests.push(op);
      const answer = routes[op];
      if (typeof answer === 'function') return answer(payload);
      return answer ? { ok: true, ...answer } : { ok: false, error: 'UNSUPPORTED' };
    },
  });
  panel.shown = shown;
  await panel.open();
  await next();
  const find = (s) => root.querySelector(s) || bar.querySelector(s);
  return { ...page, root, bar, panel, requests, told, find };
}

test('the issues always, the other pages with a connection; the issues with how many there are and how many wait for the owner', async () => {
  const off = await mount({ state: { enabled: false, connections: [], bindings: [] } });
  assert.deepEqual(off.panel.places().map((x) => x.key), ['issues']);
  assert.equal(off.panel.place, 'issues');
  assert.equal(off.panel.goTo('cli'), false, 'none that is not listed');
  assert.deepEqual(off.requests, ['state'], 'without a connection nobody is asked for its pages');
  const { panel, told } = await mount();
  assert.deepEqual(panel.places().map(({ key, n, badge }) => [key, n, badge]), [['issues', 4, 2], ['cli', undefined, undefined]], 'the other owner\'s blocked one does not wait here');
  for (const { name, icon, group } of panel.places()) assert.ok(/[\u4e00-\u9fff]/.test(name) && /^M[\d.]/.test(icon) && group >= 0 && group <= PLACE_FOOT);
  assert.equal(told.at(-1), 'issues issues:2 cli');
});

test('the pages of the areas stand in the rail\'s order, as far as the program has commands for them', async () => {
  const all = [...AREA_VIEWS.map((v) => v.area || v.key)].reverse();
  const { panel, requests } = await mount({ areaInfo: { areas: all }, areaRead: { rows: [], total: 0 } });
  const order = ['inbox', 'issues', 'projects', 'agents', 'automations', 'skills', 'docs', 'machines', 'workspace', 'cli'];
  const keys = panel.places().map((x) => x.key);
  assert.deepEqual(keys, order.filter((key) => keys.includes(key)));
  for (const { page } of AREA_VIEWS) assert.ok(keys.includes(page), page + ' has no place in the rail');
  assert.equal(requests.filter((op) => op === 'areaInfo').length, 1, 'asked once');
  // One that has the squads alone still has the page they are on; without them there is none.
  const few = await mount({ areaInfo: { areas: ['squads'] } });
  assert.deepEqual(few.panel.places().map((x) => x.key), ['issues', 'agents', 'cli']);
  // The service knew them already: nobody is asked.
  const known = await mount({ state: { ...state, areas: ['automations'] } });
  assert.deepEqual([known.panel.places().map((x) => x.key), known.requests], [['issues', 'automations', 'cli'], ['state', 'list']]);
  // Nobody answered: the pages most programs have are there.
  const mute = await mount({ areaInfo: { ok: false, error: 'TIMEOUT' } });
  const shown = mute.panel.places().map((x) => x.key);
  assert.ok(shown.includes('agents') && !shown.includes('inbox') && !shown.includes('docs'), String(shown));
});

test('the page of an area opens at a tab by its name, and at one of its records; chosen again it stays', async () => {
  const people = [{ id: 'p1', name: 'Ann' }, { id: 'p2', name: 'Ben' }];
  const { panel, told, requests } = await mount({ areaInfo: (p) => ({ ok: true, ...(p.area ? { area: p.area, reads: ['list', 'open'], acts: {}, more: [] } : { areas: ['agents', 'squads', 'automations'] }) }),
    areaRead: (p) => ({ ok: true, at: 1, ...(p.read === 'open' ? { record: people.find((x) => x.id === p.id) } : { rows: people, total: 2 }) }) });
  assert.equal(panel.goTo('squads'), true);
  await next();
  assert.deepEqual([panel.place, panel.areas.key, told.at(-1).split(' ')[0]], ['agents', 'squads', 'agents']);
  assert.equal(panel.goTo('agents', { id: 'p2' }), true);
  await next();
  assert.deepEqual([panel.place, ...panel.areas.place], ['agents', 'agents', 'p2']);
  const reads = requests.filter((op) => op === 'areaRead').length;
  assert.equal(panel.goTo('agents'), true);
  await next();
  assert.deepEqual([panel.areas.key, requests.filter((op) => op === 'areaRead').length], ['agents', reads], 'nothing is read for that');
  panel.goTo('issues');
  await next();
  assert.deepEqual([panel.place, panel.page], ['issues', 'issues']);
  assert.equal(panel.goTo('machines'), false, 'this program has none');
  assert.equal(panel.place, 'issues');
});

test('news of the program mark the page of its commands', async () => {
  const { panel, told } = await mount({ state: { ...state, news: true } });
  const last = () => { const { key, dot } = panel.places().at(-1); return [key, dot]; };
  assert.deepEqual(last(), ['cli', true]);
  panel.state.news = false;
  panel.render('keep', false);
  assert.deepEqual(last(), ['cli', undefined]);
  assert.ok(told.length > 1, 'and the frame hears of it');
});

test('the frame is told of another page, other pages or other numbers, not of every draw', async () => {
  const { panel, told } = await mount();
  const before = told.length;
  for (let i = 0; i < 3; i++) panel.render('keep', false);
  panel.update();
  assert.equal(told.length, before);
  panel.goTo('cli');
  await next();
  assert.equal(told.length, before + 1);
  assert.equal(told.at(-1), 'cli issues:2 cli');
  panel.goTo('issues');
  panel.board.rows = rows.slice(1);
  panel.render('keep', false);
  assert.deepEqual(told.slice(before + 1), ['issues issues:2 cli', 'issues issues:1 cli']);
});

test('out of sight it asks only what it is; in sight, the list once', async () => {
  const { panel, requests } = await mount({}, { shown: false });
  assert.deepEqual(requests, ['state']);
  assert.ok(panel.places().length > 2, 'known without a command');
  assert.equal(panel.goTo('issues'), true);
  await next();
  assert.deepEqual(requests, ['state', 'list', 'areaInfo'], 'its other pages after what is on show');
  panel.goTo('cli');
  await next();
  panel.goTo('issues');
  await next();
  assert.equal(requests.filter((op) => op === 'list').length, 1);
});

test('a page is found again as it was left, with what was typed on it', async () => {
  const { panel, find, click, put, root } = await mount();
  click(find('[data-mc="links"]'));
  click(find('[data-mc="link"]'));
  put(find('[data-field="draft"]'), 'Half a line');
  assert.equal(panel.unsaved, true);
  panel.goTo('cli');
  await next();
  assert.equal(find('[data-field="draft"]'), null);
  panel.goTo('issues');
  assert.equal(panel.selected?.id, 'b1');
  assert.equal(find('[data-field="draft"]').value, 'Half a line');
  // Its own entry pressed while it is on show leads to its list; the draft is still there.
  panel.goTo('issues');
  assert.equal(panel.selected, null);
  assert.ok(root.querySelector('[data-mc="detail"]'));
  assert.equal(panel.unsaved, true);
});

test('at one of its records, by its id; back from one opened by another page leads there', async () => {
  const { panel, root, requests } = await mount();
  panel.goTo('issues', { id: 'i2' });
  await next();
  assert.match(root.textContent, /Text of i2/);
  assert.equal(panel.back(), true);
  assert.equal(panel.detail, null);
  let left = 0;
  panel.goTo('cli');
  await next();
  panel.goTo('issues', { id: 'i1', key: 'DEMO-1', bindingId: 'b1', leave: () => { left++; } });
  await next();
  assert.match(root.textContent, /Text of i1/);
  assert.equal(panel.back(), true);
  assert.deepEqual([left, panel.detail], [1, null]);
  assert.equal(requests.filter((op) => op === 'list').length, 1);
});

test('a read gives way to another page, a change on its way holds its own', async () => {
  let finish;
  const { panel } = await mount({ edit: () => new Promise((resolve) => { finish = resolve; }) });
  let answer;
  panel.request = ((was) => (op, p) => (op === 'list' ? new Promise((resolve) => { answer = resolve; }) : was(op, p)))(panel.request);
  panel.read('list');
  assert.equal(panel.busy.op, 'list');
  assert.equal(panel.goTo('cli'), true);
  await next();
  answer({ ok: true, items: [], hasMore: false });
  await next();
  assert.deepEqual([panel.place, panel.places()[0].n], ['cli', 4], 'the answer that came too late changes nothing');
  panel.goTo('issues');
  panel.run('edit', { connectionId: 'a', issueId: 'i1' }, () => {});
  assert.equal(panel.goTo('cli'), false);
  assert.deepEqual([panel.place, panel.busy.op], ['issues', 'edit']);
  finish({ ok: true });
  await next();
  assert.equal(panel.goTo('cli'), true);
});

test('an answer takes the focus from nobody who is elsewhere on the page, a failed one neither; from in here it moves it as ever', async () => {
  let finish;
  const { panel, doc, find, click } = await mount({ detail: (p) => new Promise((resolve) => {
    finish = (error) => resolve(error ? { ok: false, error } : { ok: true, issue: { ...rows.find((x) => x.id === p.issueId), body: 'Text', facts: {} }, editable: [], comments: [] });
  }) });
  const field = doc.createElement('input');
  doc.body.append(field);
  const open = async (then) => {
    click(find('[data-mc="detail"]'));
    then();
    const answer = finish;
    await next();
    return answer;
  };
  (await open(() => field.focus()))('TIMEOUT');
  await next();
  assert.ok(find('[data-mc="retry-read"]'), 'it failed, and says so');
  assert.equal(doc.activeElement, field);
  panel.dismissFailure(true);
  assert.equal(doc.activeElement, field);
  (await open(() => field.focus()))();
  await next();
  assert.ok(panel.detail);
  assert.equal(doc.activeElement, field);
  panel.back();
  (await open(() => {}))();
  await next();
  assert.ok(doc.activeElement.classList.contains('mc-title'));
});

test('in a frame the CLI\'s page is one of its own: Esc closes nothing there, and no crumb says where one is', async () => {
  const { panel, bar } = await mount();
  panel.goTo('cli');
  await next();
  assert.equal(panel.back(), false);
  assert.equal(panel.place, 'cli');
  assert.equal(bar.querySelector('.mc-crumb'), null);
});

test('the notice of a failed read stays until it is put away; what was still to be asked comes after that', async () => {
  const { panel, find, requests } = await mount({ areaInfo: { areas: ['agents'] }, detail: { ok: false, error: 'TIMEOUT' } }, { shown: false });
  panel.places(); // out of sight the program is not asked for its pages yet
  panel.goTo('issues', { id: 'i2' });
  await next();
  assert.ok(find('[data-mc="retry-read"]'), 'it can be tried again');
  const asked = requests.filter((op) => op === 'areaInfo').length;
  await next();
  assert.deepEqual([!!panel.failure, requests.filter((op) => op === 'areaInfo').length], [true, asked]);
  panel.dismissFailure(true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await next();
  assert.equal(requests.filter((op) => op === 'areaInfo').length, 1);
});
