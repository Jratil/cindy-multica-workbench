import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcThreads, mcActivity, mcTimeline, mcFacts, mcExtras, mcSubscribers, mcDependencies, mcPropertyValues, mcPropertyDefs, mcRuns, mcRunMessages,
  mcUsage, mcTokens, mcDuration, mcRunCard, mcRunList, mcRunLog } from '../../../src/multica/panel/sections.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tools = {
  t: zh => zh, esc,
  button: (key, text, cls, icon, attrs) => `<button data-mc="${key}" ${attrs}>${esc(text)}</button>`,
  row: (label, html) => `<div>${esc(label)} · ${html}</div>`,
  issueLabel: (t, field, value) => ({ todo: '待办', done: '已完成', in_progress: '进行中', high: '高', low: '低' })[value] || value,
  time: value => 'local ' + value.slice(0, 19),
  icon: (action, value) => `<i data-a="${esc(action)}" data-v="${esc(value)}"></i>`,
};
const facts = f => mcFacts({ facts: f }, tools);
const lines = rows => mcActivity(rows, tools).map(x => x.html).join('');

test('side facts distinguish missing fields, confirmed empty values and opaque IDs', () => {
  assert.equal(facts({}), '');
  assert.match(facts({ knownDependencies: true }), /暂无依赖/);
  const html = facts({ parent: 'LAB-1 · 上级', blockedBy: ['LAB-2 · 前置'], blocking: ['LAB-3 · 后续'], blockedCount: 1,
    milestone: '本周', stage: '准备', metadata: 'sensitive', properties: [{ name: '口味', value: '清淡' }, { name: 'metadata', value: 'hidden' }] });
  for (const token of ['父任务', '上级', '等待', '前置', '阻塞了', '后续', '里程碑', '本周', '阶段', '准备', '口味', '清淡']) assert.ok(html.includes(token), token);
  assert.doesNotMatch(html, /sensitive|hidden|暂无依赖|阻塞数量/);
  assert.match(facts({ blockedBy: ['LAB-2'], blockedCount: 3 }), /阻塞数量 · .*3/);
  assert.doesNotMatch(facts({ parent: '11111111-2222-4333-8444-555555555555' }), /11111111|父任务/);
});

test('activity lines skip comments, localize changes and never infer the actor from an author', () => {
  const rows = [
    { action: 'created', when: '2026-02-02T00:00:01Z', author: 'not-actor' },
    { action: 'status_changed', actor: '测试助手', before: 'todo', after: 'done', when: '2026-02-02T00:00:05Z' },
    { action: 'priority_changed', before: 'low', after: 'high', when: '2026-02-02T00:00:03Z' },
    { action: 'comment_added', actor: '测试助手', when: '2026-02-02T00:00:04Z' },
    { action: 'title_changed', before: '旧', after: '新', kind: 'agent', when: '2026-02-02T00:00:02Z' },
    { action: 'property_changed', name: '口味', value: '清淡' },
  ];
  const items = mcActivity(Object.freeze(rows), tools);
  assert.equal(items.length, 5, 'comments are already in the threads');
  const html = items.map(x => x.html).join('');
  assert.match(html, /测试助手.*把状态改为.*已完成/s);
  assert.match(html, /把优先级改为.*高/s);
  assert.match(html, /智能体.*修改了标题.*旧.*→.*新/s);
  assert.match(html, /修改了字段.*口味.*清淡/s);
  assert.match(html, /data-a="status_changed" data-v="done"/);
  assert.doesNotMatch(html, /not-actor|comment_added/);
  assert.match(html, /local 2026-02-02T00:00:05/);
});

test('the timeline orders by time, keeps undated lines first and ties in their order', () => {
  const ordered = mcTimeline([{ when: '2026-01-02T00:00:00Z', html: 'b' }, { when: '', html: 'x' },
    { when: '2026-01-01T00:00:00Z', html: 'a' }, { when: '2026-01-02T00:00:00Z', html: 'c' }]);
  assert.deepEqual(ordered.map(x => x.html), ['x', 'a', 'b', 'c']);
});

test('threads keep replies under the root of their chain, orphans as roots, and survive a loop', () => {
  const c = (id, parentId, extra = {}) => ({ id, parentId, body: id, created: '2026-01-01T00:00:0' + id.length + 'Z', ...extra });
  const threads = mcThreads([c('a', null), c('b', 'a'), c('c', 'b'), c('d', 'missing'), c('e', null, { resolved: true }), c('f', 'e'),
    { body: 'no id' }, c('g', 'h'), c('h', 'g')]);
  assert.deepEqual(threads.map(t => [t.root, t.replies, t.resolved]), [
    [0, [1, 2], false], [3, [], false], [4, [5], true], [6, [], false], [7, [8], false],
  ]);
  assert.deepEqual(mcThreads([]), []);
});

test('records read on request are allowlisted and only the loaded kind lists its rows', () => {
  const d = {
    available: ['properties', 'wakeups', 'runs', 'pulls', 'activity', 'bad" data-mc="start', 'constructor'],
    sections: {
      runs: { rows: [{ name: 'run', actor: '测试助手', value: '2', state: 'running', when: '2026-01-01T00:00:00Z' }] },
      pulls: { rows: [], partial: true },
    },
  };
  const html = mcExtras(d, tools);
  for (const key of ['properties', 'pulls', 'runs']) assert.ok(html.includes(`data-extra="${key}"`), key);
  // Wakeups have a section of their own (../areas/issue.test.js).
  assert.doesNotMatch(html, /data-extra="(activity|wakeups)"|data-mc="start"|constructor/);
  assert.match(html, /运行中/);
  assert.match(html, /第 2 次尝试/);
  assert.match(html, /测试助手/);
  assert.match(html, /仅显示部分记录/);
  assert.match(html, /刷新/);
  assert.equal(mcExtras({ available: [] }, tools), '');
});

test('hostile values and internal identifiers never turn into markup, links or actions', () => {
  const unsafe = '<a href="bad">x</a><button data-mc="start">go</button>';
  const id = '11111111-2222-4333-8444-555555555555';
  const html = facts({ blockedBy: [unsafe], properties: [{ name: unsafe, value: id }] }) +
    lines([{ action: 'title_changed', actor: unsafe, before: unsafe, after: id }]) +
    mcExtras({ available: ['runs'], sections: { runs: { rows: [{ name: unsafe, value: unsafe, state: unsafe }] } } }, tools);
  assert.doesNotMatch(html, /<a |data-mc="start"|11111111-2222/);
  assert.match(html, /&lt;a/);
});

// ── Lists that come with the discussion, and the agent runs. ──

const en = (zh, en2) => en2;
const zh = zh2 => zh2;
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('the names of followers and dependencies become text for the page, and a follower without one is left out', () => {
  assert.deepEqual(mcSubscribers([
    { id: uuid(1), kind: 'agent', name: 'Helper' }, { id: uuid(3), kind: 'member', name: ' <b>Lee</b>  Ann ', me: true }, { id: uuid(4), kind: 'member', name: uuid(4) },
  ]), [{ id: uuid(1), kind: 'agent', name: 'Helper' }, { id: uuid(3), kind: 'member', name: '<b>Lee</b> Ann', me: true }]);
  assert.deepEqual(mcDependencies({ blockedBy: [{ id: uuid(5), key: 'DEMO-1', title: 'First', status: 'todo', derived: true }], blocking: [{ id: uuid(6), key: 'DEMO-2', title: 'See ' + uuid(6), status: '' }] }),
    { blockedBy: [{ id: uuid(5), key: 'DEMO-1', title: 'First', status: 'todo', derived: true }], blocking: [{ id: uuid(6), key: 'DEMO-2', title: 'See', status: '' }] });
});

test('custom properties keep the type, the raw value and readable text, never an opaque id as text', () => {
  assert.deepEqual(mcPropertyValues([
    { id: 'p1', name: 'Platform', type: 'select', value: uuid(70), display: 'Web' },
    { id: 'p2', name: 'Pages', type: 'multi_select', value: [uuid(72)], display: '' },
    { id: 'p3', name: 'Done', type: 'checkbox', value: false, display: '' },
    { id: 'p4', name: 'Estimate', type: 'number', value: 2.5, display: '' },
    { id: 'p5', name: 'Owner', type: 'actor', value: uuid(2), display: uuid(2) },
    { id: 'p6', name: 'metadata', type: 'text', value: 'hidden', display: '' },
    { id: 'p7', name: 'Due', type: 'date', value: null, display: '' },
  ]), [
    { id: 'p1', name: 'Platform', type: 'select', value: uuid(70), display: 'Web' },
    { id: 'p2', name: 'Pages', type: 'multi_select', value: [uuid(72)], display: '' },
    { id: 'p3', name: 'Done', type: 'checkbox', value: false, display: 'false' },
    { id: 'p4', name: 'Estimate', type: 'number', value: 2.5, display: '2.5' },
    { id: 'p5', name: 'Owner', type: 'actor', value: uuid(2), display: '' },
    { id: 'p7', name: 'Due', type: 'date', value: null, display: '' },
  ]);
  assert.deepEqual(mcPropertyDefs([{ id: 'd1', name: 'Platform', type: 'select', options: [{ id: 'o1', name: 'Web' }] }, { id: 'd2', name: 'Pages', type: 'number' }]),
    [{ id: 'd1', name: 'Platform', type: 'select', options: [{ id: 'o1', name: 'Web' }] }, { id: 'd2', name: 'Pages', type: 'number', options: [] }]);
});

test('an agent or an error of a run is shown as text on one line, and its messages in order', () => {
  assert.deepEqual(mcRuns([
    { id: 'r1', agent: 'Helper', status: 'running', started: '2026-09-15T11:02:00Z' }, { id: 'r2', agent: uuid(3), status: 'failed', ms: 1200, error: 'Two checks\nfailed' },
  ]), [
    { id: 'r1', agent: 'Helper', status: 'running', started: '2026-09-15T11:02:00Z', error: '' }, { id: 'r2', agent: '', status: 'failed', ms: 1200, error: 'Two checks failed' },
  ]);
  const messages = [{ seq: 3, kind: 'result', text: 'ok' }, { seq: 1, kind: 'text', text: 'line one\nline two', at: '2026-09-15T11:02:00Z' }];
  assert.deepEqual(mcRunMessages(messages), [messages[1], messages[0]]);
});

test('usage and durations read the way the card shows them', () => {
  assert.equal(mcUsage({}), null);
  assert.deepEqual(mcUsage({ input: 9800, cost: 0.42 }), { input: 9800, cost: 0.42 });
  assert.equal(mcTokens({ total: 12200 }, zh), '1.2 万 token');
  assert.equal(mcTokens({ input: 800, output: 400 }, zh), '1,200 token');
  assert.equal(mcTokens({ total: 12200 }, en), '12.2k tokens');
  assert.equal(mcTokens({ total: 2500000 }, en), '2.5M tokens');
  assert.deepEqual([mcTokens({ total: 123456789 }, zh), mcTokens({ total: 2500000000 }, en)], ['1.2 亿 token', '2.5B tokens']);
  assert.deepEqual([mcTokens({ total: 96031000 }, zh), mcTokens({ total: 995000 }, zh), mcTokens({ total: 96031000 }, en), mcTokens({ total: 960310000 }, en)], ['9,603 万 token', '99.5 万 token', '96M tokens', '960M tokens'], 'a large number needs no digit behind the point');
  assert.equal(mcTokens({ cost: 1 }, zh), '', 'a cost alone is not a token count');
  assert.equal(mcDuration(45000, zh), '45 秒');
  assert.equal(mcDuration(372000, zh), '6 分钟');
  assert.equal(mcDuration(3900000, en), '1 h 5 min');
  assert.equal(mcDuration(NaN, zh), '');
});

test('the runs card and drawer show board text as text and offer only what the CLI allows', () => {
  const card = state => mcRunCard(state, { ...tools, avatar: name => `<i class="av">${esc(name)}</i>`, clock: raw => raw.slice(11, 16), time: raw => 'at ' + raw.slice(11, 16) });
  const unsafe = '<img src=x onerror=alert(1)>';
  const done = { id: 'r1', agent: unsafe, status: 'done', started: '2026-09-15T11:02:00Z', finished: '2026-09-15T11:08:00Z', ms: 360000, error: unsafe };
  let html = card({ runs: [done], usage: { total: 12200, input: 9000 }, can: { rerun: true, cancel: true, log: true } });
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
  assert.match(html, /已完成/);
  assert.match(html, /at 11:02 – 11:08/);
  assert.match(html, /6 分钟/);
  assert.match(html, /1\.2 万 token/);
  assert.match(html, /data-mc="rerun"/);
  assert.match(html, /data-mc="runs-open"/);
  assert.doesNotMatch(html, /run-cancel-ask/, 'nothing to stop when the run is over');
  html = card({ runs: [{ ...done, status: 'running', finished: undefined, ms: undefined }], can: { rerun: true, cancel: true, log: true } });
  assert.match(html, /运行中/);
  assert.match(html, /data-mc="run-cancel-ask"/);
  assert.doesNotMatch(html, /data-mc="rerun"/, 'no second run while one is going');
  html = card({ runs: [{ ...done, status: 'running' }], confirm: true, can: { cancel: true } });
  assert.match(html, /停止这次运行/);
  assert.match(html, /data-mc="run-cancel"/);
  assert.match(card({ runs: [done], uncertain: true, can: { rerun: true } }), /未确认/);
  assert.doesNotMatch(card({ runs: [done], uncertain: true, can: { rerun: true } }), /data-mc="rerun"/);
  assert.match(card({ runs: [], can: {} }), /还没有运行/);
  assert.match(card({ runs: null, can: {} }), /读取中/);
  assert.match(card({ runs: null, error: 'Runs unavailable.', can: {} }), /Runs unavailable.*data-mc="runs-refresh"/s);
  const list = mcRunList([done, { id: 'r0', agent: 'Older', status: 'failed' }], { ...tools, avatar: () => '', clock: raw => raw, time: raw => raw });
  assert.ok(list.indexOf('Older') < list.indexOf('&lt;img'), 'the newest sits at the bottom');
  assert.match(list, /data-mc="run-open" data-i="1"[\s\S]*data-mc="run-open" data-i="0"/);
  const log = mcRunLog({ messages: [{ seq: 1, kind: 'text', text: unsafe }, { seq: 2, kind: 'tool', text: 'grep -n <x>' }, { seq: 3, kind: 'error', text: 'failed' }] },
    { ...tools, time: raw => raw });
  assert.match(log, /<p>&lt;img/);
  assert.match(log, /工具.*<pre>grep -n &lt;x&gt;<\/pre>/s);
  assert.match(log, /mc-msg-error.*错误.*<pre>failed<\/pre>/s);
  assert.match(mcRunLog({ messages: [] }, tools), /还没有消息/);
});
