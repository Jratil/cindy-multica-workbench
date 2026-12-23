// The page of the plugin as a person uses it, with the real panel, bridge, logic page and service behind it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { binding, connection, issue, other, settle, workbench } from '../helpers/workbench.js';
import { Computer } from '../helpers/plugins.js';

const AREAS = ['agents', 'projects', 'machines'];
const withAreas = (v) => { const { areaInfo } = v.board; v.board.areaInfo = (p) => (p.area ? areaInfo(p) : { areas: AREAS }); return v; };
const kept = (more = {}) => ({ version: 1, enabled: true, active: connection.id, connections: [connection, other], bindings: [binding], protectedIds: [], ...more });

test('the first use starts nothing by itself; switched on it looks for the program and offers to set it up by hand', async (t) => {
  const v = workbench(t, { kept: null });
  const { $, button, tap } = await v.start();
  assert.deepEqual(v.calls, [], 'no program was started');
  assert.ok($('rail').hidden && $('pick').hidden, 'nothing to go to yet');
  assert.equal($('title').textContent, 'Multica');
  await tap(button('enable'));
  assert.equal(v.logic.board.enabled, true);
  assert.deepEqual(v.calls, ['locate']);
  assert.ok(button('pick'));
  await tap(button('back'));
  await tap(button('more'));
  await tap(button('settings'));
  await tap(button('disable'));
  assert.equal(v.logic.board.enabled, false);
  assert.ok(button('enable'));
});

test('a connected board opens on its issues, with the list of its pages beside it', async (t) => {
  const v = withAreas(workbench(t));
  const { $, doc, rail, place, tap, button } = await v.start();
  assert.ok($('board').textContent.includes(issue.title));
  assert.deepEqual(rail(), ['任务', '项目', '智能体', '机器', '命令行']);
  assert.equal(place('issues').getAttribute('aria-current'), 'page');
  assert.equal(place('issues').querySelector('i').textContent, '1', 'one in review waits for the owner');
  assert.equal(place('issues').getAttribute('aria-label'), '任务，1 个等你');
  assert.equal($('title').textContent, '任务');
  assert.equal($('rail').querySelectorAll('hr').length, 2, 'a line parts the groups, the last one is at the foot');
  await tap(place('agents'));
  assert.equal(place('agents').getAttribute('aria-current'), 'page');
  assert.equal(place('issues').hasAttribute('aria-current'), false);
  assert.equal($('title').textContent, '智能体');
  assert.equal(doc.activeElement.dataset.place, 'agents', 'the focus stays with the list, to go on from there');
  await tap($('rail').querySelector('.wb-space'));
  assert.equal(place('issues').getAttribute('aria-current'), 'page', 'the mark of the workspace opens the connections');
  assert.ok(button('disable'), 'where the board can be switched off');
});

test('the arrow keys go through the list of pages, and its number follows the list of issues', async (t) => {
  const v = withAreas(workbench(t));
  const { doc, place, fire, button, tap } = await v.start();
  place('issues').focus();
  const key = (k) => fire(doc.activeElement, 'keydown', { key: k });
  for (const [k, at] of [['ArrowDown', 'projects'], ['ArrowDown', 'agents'], ['End', 'cli'], ['Home', undefined], ['ArrowUp', 'cli']]) {
    key(k);
    assert.equal(doc.activeElement.dataset.place, at, k);
  }
  v.board.list = () => ({ items: [{ ...issue, status: 'todo' }], hasMore: false, nextOffset: 1 });
  await tap(button('list'));
  assert.equal(place('issues').querySelector('i'), null, 'nothing waits any more');
});

test('a narrow page has the pages behind its title, as a menu that gives the focus back', async (t) => {
  const v = withAreas(workbench(t, { width: 420 }));
  const { $, doc, tap, press, click, fire, size, page } = await v.start();
  assert.ok($('rail').hidden && $('title').hidden && !$('pick').hidden);
  assert.equal($('pick').querySelector('span').textContent, '任务');
  await tap($('pick'));
  const menu = () => $('pages');
  assert.equal($('pick').getAttribute('aria-expanded'), 'true');
  assert.deepEqual([...menu().querySelectorAll('.wb-name')].map((x) => x.textContent), ['任务', '项目', '智能体', '机器', '命令行']);
  assert.equal(doc.activeElement.dataset.place, 'issues', 'on the page on show');
  press('ArrowDown');
  press('ArrowDown');
  await tap(doc.activeElement);
  assert.equal(menu(), null);
  assert.equal(page.visit.panel.place, 'agents');
  assert.equal(doc.activeElement.id, 'pick');
  assert.equal($('pick').querySelector('span').textContent, '智能体');
  await tap($('pick'));
  press('Escape');
  assert.equal(menu(), null);
  assert.equal(doc.activeElement.id, 'pick');
  await tap($('pick'));
  click($('board'));
  assert.equal(menu(), null, 'a press beside it closes it');
  await tap($('pick'));
  await tap($('pick'));
  assert.equal(menu(), null, 'and so does its own button');
  await tap($('pick'));
  size(1100);
  assert.equal(menu(), null);
  assert.ok(!$('rail').hidden && !$('title').hidden && $('pick').hidden, 'a wide page has them beside the board again');
  fire(doc, 'keydown', { key: 'Escape' });
});

test('another connection chosen in another window opens the board anew on the same page', async (t) => {
  const v = withAreas(workbench(t, { kept: kept() }));
  const { page, place, tap, $ } = await v.start();
  await tap(place('agents'));
  const { visit } = page, second = v.second();
  assert.equal((await second.request('select', { id: other.id })).ok, true);
  await page.bridge.hello();
  await settle();
  assert.notEqual(page.visit, visit);
  assert.equal(visit.panel.live, false);
  assert.equal(page.visit.panel.active.id, other.id);
  assert.equal(page.visit.panel.place, 'agents');
  assert.equal($('rail').querySelector('.wb-space').title, 'Garden');
  second.close();
});

test('its own changes do not open it anew, and what a chat changed is only pointed out', async (t) => {
  const v = workbench(t, { kept: kept() });
  const { page, $, button, tap } = await v.start();
  const { visit } = page;
  await tap(button('list'));
  await visit.panel.request('unbind', { id: binding.id });
  await page.bridge.hello();
  await settle();
  assert.equal(v.logic.rev, 1);
  assert.equal(page.visit, visit);
  v.logic.boardRevision++;
  await page.bridge.hello();
  await settle();
  assert.equal(page.visit, visit);
  assert.match($('board').textContent, /看板可能有更新/);
});

test('while the page is on show, what another plugin links or takes away is there a few seconds later', async (t) => {
  const v = workbench(t, { kept: kept({ bindings: [] }) }), computer = new Computer();
  computer.attach('multica-workbench', v.host, v.logic.board);
  const office = computer.install('office-buddies', { connections: [{ ...connection, id: '6'.repeat(32) }] });
  await office.start();
  const { page, $, tap, button } = await v.start();
  const { visit } = page, shown = () => $('board').querySelectorAll('.mc-linked [data-mc="open-link"]').length;
  await tap(button('detail'));
  const later = async () => {
    for (let i = 0; i < 3; i++) {
      await office.service.common.meet();
      await v.later();
    }
    await page.bridge.hello();
    await settle();
  };
  await later();
  assert.equal(shown(), 0);
  await office.service.update((d) => ({ ...d, bindings: [{ ...binding, connectionId: d.connections[0].id }] }));
  await later();
  assert.deepEqual([shown(), $('board').querySelector('.mc-detail [data-mc="open-link"]') !== null], [1, true], 'in the list and on the issue');
  await office.unlink(binding.taskId);
  await later();
  assert.equal(shown(), 0);
  assert.equal(page.visit, visit, 'what is open stays open');
  assert.match($('board').textContent, /Sort by date/);
});

test('a linked task says how it is doing, follows it, and opens in Cindy', async (t) => {
  const v = workbench(t);
  v.states[binding.taskId] = 'running';
  const { page, $, button, tap } = await v.start();
  await v.later();
  await page.bridge.hello();
  await tap(button('links'));
  await tap(button('link', 0));
  const state = () => $('board').querySelector('.mc-detail [data-mc-status]').dataset.state;
  assert.equal(state(), 'running');
  v.states[binding.taskId] = 'awaiting';
  await v.later();
  await page.bridge.hello();
  assert.equal(state(), 'awaiting');
  await tap(button('open'));
  assert.deepEqual(v.opened, [binding.taskId]);
  assert.equal((await page.bridge.request('open', { id: 'desk-other' })).error, 'STALE', 'no other task');
  assert.deepEqual(v.opened, [binding.taskId]);
});

test('Cindy opens a link of the sidebar’s page; in the full view it is an ordinary link', async (t) => {
  const v = workbench(t);
  const { page } = await v.start();
  assert.equal(await page.visit.panel.openWeb('https://board.example/LAB-7'), true);
  assert.deepEqual(v.links, ['https://board.example/LAB-7']);
  const full = workbench(t, { sidebar: false });
  assert.equal((await full.start()).page.visit.panel.openWeb, null);
});

test('the full view talks over channels and wakes the logic page until it answers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const v = withAreas(workbench(t, { sidebar: false }));
  v.alive = false;
  const { $, rail, page } = await v.start();
  assert.match($('board').querySelector('.co-wait').textContent, /正在打开/);
  const pass = async (ms) => { for (let at = 0; at < ms; at += 100) { t.mock.timers.tick(100); await settle(3); } };
  await pass(8100);
  assert.match($('board').textContent, /插件后台还没有响应/);
  assert.ok(v.calls.filter((x) => x === '/wake').length > 1, 'woken again');
  v.alive = true;
  await pass(1000);
  assert.deepEqual(rail(), ['任务', '项目', '智能体', '机器', '命令行']);
  assert.equal($('board').querySelector('.co-wait'), null);
  assert.ok($('board').textContent.includes(issue.title));
  assert.equal(v.logic.views.size, 1);
  page.leave();
  page.bridge.stop();
  await settle();
  assert.equal(v.logic.views.size, 0, 'it says goodbye');
});

test('the page speaks Cindy’s language and changes with it, keeping what is open', async (t) => {
  const v = withAreas(workbench(t, { locale: 'en-US' }));
  const { page, rail, context, doc, $, place } = await v.start();
  assert.deepEqual(rail(), ['Issues', 'Projects', 'Agents', 'Machines', 'Commands']);
  assert.equal(doc.documentElement.lang, 'en');
  assert.equal(place('issues').getAttribute('aria-label'), 'Issues, 1 waiting for you');
  const { visit } = page;
  context.locale = 'zh-CN';
  await page.hostChanged();
  assert.deepEqual(rail(), ['任务', '项目', '智能体', '机器', '命令行']);
  assert.equal(page.visit, visit);
  assert.equal($('title').textContent, '任务');
});

test('the sidebar’s page wears the colours Cindy hands over and takes off what is no longer given', async (t) => {
  const v = workbench(t);
  const { page, doc, context, win } = await v.start();
  const root = doc.documentElement;
  assert.equal(root.getAttribute('data-host-theme'), 'light');
  Object.assign(context, { theme: 'dark', styles: { variables: { '--color-background-primary': ' #101010 ', '--shadow-menu': '0 0 1px', '--co-text': 'red', '--color-x': 5 } } });
  win.scheme = 'dark';
  await page.hostChanged();
  assert.equal(root.getAttribute('data-host-theme'), 'dark');
  assert.ok(root.classList.contains('theme-dark'));
  assert.equal(root.style['--color-background-primary'], '#101010');
  assert.equal(root.style['--shadow-menu'], '0 0 1px');
  assert.ok(!('--co-text' in root.style) && !('--color-x' in root.style), 'none of the page’s own, nothing odd');
  context.styles = { variables: {} };
  await page.hostChanged();
  assert.ok(!('--color-background-primary' in root.style));
});

test('Escape closes what is innermost; in the sidebar the first repeat of a held key stands for the press', async (t) => {
  const v = workbench(t);
  const { page, doc, fire, button, tap, win } = await v.start();
  await tap(button('more'));
  const { panel } = page.visit;
  assert.ok(panel.pop);
  fire(doc.body, 'keydown', { key: 'Escape', repeat: true });
  assert.equal(panel.pop, null);
  await tap(button('more'));
  fire(doc.body, 'keydown', { key: 'Escape', repeat: true });
  assert.ok(panel.pop, 'once until it is let go');
  fire(doc.body, 'keydown', { key: 'Escape', repeat: true });
  assert.ok(panel.pop);
  fire(win, 'keyup', { key: 'Escape' });
  fire(doc.body, 'keydown', { key: 'Escape', repeat: true });
  assert.equal(panel.pop, null);
});

test('leaving ends the visit: the logic page forgets it, and an answer on its way changes nothing', async (t) => {
  const v = workbench(t);
  let answer;
  v.board.list = () => new Promise((resolve) => { answer = () => resolve({ items: [issue], hasMore: false, nextOffset: 1 }); });
  const { page, $, win, fire } = await v.start();
  assert.equal(v.logic.router.pages.size, 1);
  fire(win, 'pagehide');
  await settle();
  assert.equal(v.logic.router.pages.size, 0);
  assert.equal(v.logic.views.size, 0);
  assert.equal(page.visit, null);
  answer();
  await settle();
  assert.equal($('board').textContent.includes(issue.title), false);
});

test('a page that closes before the first answer opens nothing when that comes', async (t) => {
  const v = workbench(t);
  let answer;
  v.gate = new Promise((resolve) => { answer = resolve; });
  const { page, win, fire } = await v.start();
  assert.equal(page.visit, null);
  fire(win, 'pagehide');
  answer();
  await settle();
  assert.equal(page.visit, null);
  assert.equal(v.logic.router.pages.size, 0);
});
