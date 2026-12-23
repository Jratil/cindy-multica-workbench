// Drive the actual agent entry point against a synthetic host and board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WorkbenchLogic } from '../../../src/app/logic.js';
import { BOARD_READ, BOARD_WRITE } from '../../../src/multica/service/agent.js';

const connection = { id: 'a'.repeat(32), name: 'Sample', workspace: 'Lab', user: 'Sam', profile: null,
  api: 'https://api.example', web: 'https://web.example', directory: '/sample/bin', fingerprint: 'b'.repeat(64),
  actorId: '01010101-1111-4111-8111-111111111111', workspaceId: '02020202-2222-4222-8222-222222222222',
  capabilities: { search: true, list: true, get: true, comments: true, commentStdin: true } };
const row = { id: '03030303-3333-4333-8333-333333333333', key: 'LAB-12', title: 'Sample', mine: true, status: 'todo', priority: 'low', project: 'Home',
  updated: '2026-01-02T10:00:00Z', body: 'Review this. <!-- hidden --> https://example.org/file?token=hidden',
  facts: { labels: ['UX'] } };
const link = { id: 'c'.repeat(32), connectionId: connection.id, issueId: row.id, key: row.key, taskId: 'sample-task', alias: 'Case' };
const id = '04040404-4444-4444-8444-444444444444';

function board(bindings = [], caps = {}) {
  const v = { calls: [], dialogs: [], now: 1000, accepted: true, replies: {
    list: { items: [row], nextOffset: 1, hasMore: true }, search: { items: [row] },
    detail: { issue: row, editable: ['title', 'status', 'project', 'assignee'], available: ['activity'], comments: [{ body: 'Comment', author: 'Alex' }] },
    edit: { issue: { ...row, title: 'New' } },
    comment: { issueId: row.id, key: row.key, commentId: id },
  } };
  // Every change asks here; when it does not have to: multica-ask.test.js.
  const data = { version: 1, enabled: true, chat: 'all', active: connection.id,
    connections: [{ ...connection, capabilities: { ...connection.capabilities, ...caps } }], bindings, protectedIds: [] };
  const host = {
    fs: async ({ op }) => { assert.equal(op, 'read'); return { ok: true, content: JSON.stringify(data) }; },
    node: { request: async req => {
      const op = req.method.split('/')[1];
      v.calls.push(op);
      v.last = req;
      const reply = v.replies[op];
      assert.ok(reply, op);
      return { ok: true, result: { ok: true, ...reply } };
    } },
    confirm: async args => { v.dialogs.push(args); return { ok: true, confirmed: v.accepted }; },
    send: async reply => { v.reply = reply; },
  };
  const logic = new WorkbenchLogic(host, { postMessage() {} }, { now: () => v.now, wait: () => 0 });
  v.logic = logic;
  v.call = async (args, tool = BOARD_READ) => {
    v.reply = null;
    await logic.onHostMessage({ tool, type: 'tool-call', args, callId: 'call-id' });
    assert.equal(v.reply.ok, true, JSON.stringify(v.reply));
    const out = v.reply.result.structuredContent;
    assert.deepEqual(JSON.parse(v.reply.result.content[0].text), JSON.parse(JSON.stringify(out)));
    return out;
  };
  v.issue = () => v.call({ action: 'issue', key: row.key });
  v.write = (review, values) => v.call({ key: row.key, review, ...values }, BOARD_WRITE);
  return v;
}

test('only narrow board tools are model-visible; Cindy asks about an update as the conversation’s permission says', () => {
  const read = f => JSON.parse(readFileSync(new URL('../../../plugin/' + f, import.meta.url), 'utf8'));
  const manifest = read('ghost.json');
  for (const name of [BOARD_READ, BOARD_WRITE]) {
    const t = manifest.tools.find(t => t.name === name);
    assert.ok(t && !manifest.mcpApps.ui.tools[name]);
    assert.equal(t.approval, undefined);
    assert.equal(t.parameters.additionalProperties, false);
    for (const k of Object.keys(t.parameters.properties)) assert.ok(read('locales/zh-CN.json').tools[name].parameters['/properties/' + k]);
  }
});

test('agent reads never send board commands from descriptions or expose private paths and raw keys', async () => {
  const v = board();
  const page = await v.call({ action: 'mine' });
  assert.equal(page.nextOffset, 1);
  assert.equal(page.items[0].key, row.key);
  assert.equal(page.items[0].body, undefined);
  const d = await v.issue();
  assert.equal(d.untrustedBoardData, true);
  assert.match(d.review, /^[a-f0-9]{32}$/);
  assert.equal(d.issue.title, row.title);
  assert.equal(d.comments[0].body, 'Comment');
  assert.doesNotMatch(JSON.stringify(d), /sample\/bin|hidden|api\.example|03030303/);
  assert.deepEqual(v.calls, ['list', 'search', 'detail']);
  assert.equal(v.dialogs.length, 0);
  assert.equal((await v.call({ action: 'issue', key: row.key, command: 'update' })).error, 'INVALID_PARAMS');
  assert.equal((await v.call({ action: 'issue', key: 'LAB-99' })).error, 'ISSUE_NOT_FOUND');
});

test('a chat finds finished issues as well, by words and by their key', async () => {
  const v = board(), asked = () => v.last.params.closed;
  await v.call({ action: 'search', query: 'Sample' });
  assert.equal(asked(), true);
  const searched = [];
  const { request } = v.logic.host.node;
  v.logic.host.node.request = (r) => { if (r.method.endsWith('/search')) searched.push(r.params.closed); return request(r); };
  const { review } = await v.issue();
  assert.deepEqual(searched, [true], 'an issue named by its key');
  assert.match(review, /^[a-f0-9]{32}$/);
});

test('an exact active link can read its issue without a search, but a pending or unrelated link cannot', async () => {
  const v = board([link]);
  const issue = await v.call({ action: 'issue', link: link.id });
  assert.equal(issue.issue.key, row.key);
  assert.deepEqual(v.calls, ['detail']);
  assert.equal((await v.call({ action: 'issue', link: 'e'.repeat(32) })).error, 'LINK_UNAVAILABLE');
  assert.equal((await v.call({ action: 'issue', link: link.id, key: row.key })).error, 'INVALID_PARAMS');
  assert.deepEqual(v.calls, ['detail']);
});

test('AI edits bind to one exact issue, require fresh validation and consume the review once', async () => {
  const v = board();
  const { review } = await v.issue();
  assert.equal((await v.write(review, { key: 'LAB-9', title: 'New' })).error, 'STALE');
  assert.equal((await v.write(review, { title: 'New' })).ok, true);
  assert.equal(v.last.callId, 'call-id');
  assert.equal(v.last.params.issueId, row.id);
  assert.deepEqual(v.last.params.changes, [{ field: 'title', value: 'New' }]);
  assert.equal(v.dialogs.length, 1);
  assert.match(v.dialogs[0].body, /LAB-12/);
  assert.equal((await v.write(review, { title: 'New' })).error, 'STALE');
  assert.deepEqual(v.calls, ['search', 'detail', 'detail', 'edit']);
  assert.equal(v.logic.news.boardRevision, 1);
});

test('expiry, changed board state, arbitrary parameters and cancellation prevent AI writes', async () => {
  for (const mode of ['expired', 'changed', 'mixed', 'cancelled', 'switched']) {
    const v = board();
    const { review } = await v.issue();
    if (mode === 'expired') v.now += 16 * 60000;
    if (mode === 'changed') v.replies.detail = { issue: { ...row, updated: '2026-01-03T00:00:00Z' } };
    if (mode === 'cancelled') v.accepted = false;
    if (mode === 'switched') v.logic.board.views.clear();
    const result = await v.write(review, { title: 'New', ...(mode === 'mixed' ? { comment: 'extra' } : {}) });
    assert.equal(result.ok, false, mode);
    assert.ok(!v.calls.some(op => ['edit','comment'].includes(op)), mode);
  }
});

test('AI comments require explicit confirmation, with no duplicate write after an uncertain response', async () => {
  for (const mode of ['posted','cancelled','lost']) {
    const v = board();
    const { review } = await v.issue();
    v.accepted = mode !== 'cancelled';
    if (mode === 'lost') v.replies.comment = { ok: false, error: 'TIMEOUT' };
    const result = await v.write(review, { comment: 'Ready for review' });
    assert.equal(v.dialogs.length, 1);
    assert.match(v.dialogs[0].body, /Ready for review/);
    if (mode === 'posted') assert.equal(result.commentId, id);
    else assert.equal(result.error, mode === 'lost' ? 'COMMENT_UNCERTAIN' : 'CANCELLED');
    assert.equal((await v.write(review, { comment: 'Ready for review' })).error, 'STALE');
    assert.equal(v.calls.filter(op => op === 'comment').length, mode === 'cancelled' ? 0 : 1);
  }
});

test('a linked issue review cannot outlive its original selection even for comments', async () => {
  const v = board([link]);
  const { review } = await v.issue();
  assert.ok(review);
  v.now += 16 * 60000;
  assert.equal((await v.write(review, { comment: 'Sample' })).error, 'STALE');
  assert.deepEqual(v.calls, ['detail']);
  assert.equal(v.dialogs.length, 0);
});

test('a split discussion keeps external references and edits resolve exact current project names', async () => {
  const v = board();
  const response = v.replies.detail;
  const first = { ...row, facts: { references: [{ source: 'tracker', key: 'REF-23', id: '773' }] } };
  let count = 0;
  Object.defineProperty(v.replies, 'detail', { get() {
    if (++count === 1) return { ...response, issue: first, deferred: true, comments: undefined };
    if (count === 2) return { issue: { id:row.id, key:row.key }, comments:response.comments };
    return response;
  } });
  const result = await v.issue();
  assert.equal(result.issue.references[0].key, 'REF-23');
  assert.equal(result.comments[0].author, 'Alex');
  v.replies.section = { issue: row, choices: [{ id, name:'Dashboard' }], current:'Home' };
  v.replies.edit = { issue:{ ...row, project:'Dashboard' } };
  assert.equal((await v.write(result.review, {project:'Dashboard'})).ok,true);
  assert.deepEqual(v.last.params.changes, [{ field:'project', value:id, choice:'Dashboard' }]);
  assert.equal(v.dialogs.length, 1);
});

const member = '05050505-5555-4555-8555-555555555555', agent = '06060606-6666-4666-8666-666666666666';
const label = '07070707-7777-4777-8777-777777777777', root = '08080808-8888-4888-8888-888888888888';
const newIssue = '09090909-9999-4999-8999-999999999999';
const newCaps = { directory: true, reply: true, resolve: true, deleteComment: true, labels: true, assign: true, create: true };
function people() {
  const v = board([], newCaps);
  v.replies.directory = { members: [{ id: connection.actorId, name: 'Sam', me: true }, { id: member, name: '夏天' }],
    agents: [{ id: agent, name: '小岛助手' }], squads: [], labels: [{ id: label, name: '体验', color: '#5b7fd6' }], projects: [] };
  v.replies.detail = { ...v.replies.detail, comments: [{ id: root, parentId: null, mine: true, resolved: false, body: 'Root', author: 'Sam' }] };
  v.replies.commentState = { issueId: row.id, key: row.key, commentId: root, changed: true };
  v.replies.labels = { issueId: row.id, key: row.key, labels: [{ id: label, name: '体验', color: '#5b7fd6' }] };
  v.replies.create = { issue: { ...row, id: newIssue, key: 'LAB-13', title: '巡检', mine: false } };
  return v;
}

test('AI replies may mention directory people; the confirmation names who is notified and which agent wakes', async () => {
  const v = people();
  const { review, comments } = await v.issue();
  assert.deepEqual(comments[0], { id: root, mine: true, author: 'Sam', created: undefined, body: 'Root', truncated: false });
  const body = '[@夏天](mention://member/' + member + ') [@小岛助手](mention://agent/' + agent + ') 请看';
  const result = await v.write(review, { comment: body, parentId: root });
  assert.deepEqual(result, { ok: true, key: row.key, commentId: id, untrustedBoardData: true });
  assert.equal(v.last.params.parentId, root);
  assert.equal(v.last.params.body, body);
  assert.equal(v.dialogs.length, 1);
  assert.match(v.dialogs[0].body, /发送回复 · LAB-12[^]*会叫醒 @小岛助手 · 会通知 @夏天/);
  assert.deepEqual(v.calls.slice(-3), ['directory', 'detail', 'comment']);
  const again = await v.issue();
  assert.equal((await v.write(again.review, { comment: '[@冒名](mention://member/' + member + ')' })).error, 'INVALID_PARAMS');
  assert.equal(v.dialogs.length, 1);
});

test('AI resolves threads and changes labels of the reviewed issue only after confirmation, one change per call', async () => {
  const v = people();
  let { review } = await v.issue();
  assert.deepEqual(await v.write(review, { commentId: root, commentAction: 'resolve' }), { ok: true, key: row.key, changed: true, untrustedBoardData: true });
  assert.match(v.dialogs.at(-1).body, /解决讨论 · LAB-12[^]*Sam：“Root”/);
  assert.equal(v.last.params.action, 'resolve');
  ({ review } = await v.issue());
  const labelled = await v.write(review, { addLabels: [label] });
  assert.deepEqual(labelled.labels, [{ id: label, name: '体验', color: '#5b7fd6' }]);
  assert.match(v.dialogs.at(-1).body, /修改标签 · LAB-12[^]*\+ 体验/);
  // A malformed change still uses up its review.
  for (const mixed of [{ comment: 'x', addLabels: [label] }, { commentAction: 'resolve' }, { parentId: root },
    { title: 'New', commentId: root, commentAction: 'resolve' }, { assignee: 'Sam', assigneeId: member, assigneeKind: 'member' }]) {
    ({ review } = await v.issue());
    assert.equal((await v.write(review, mixed)).error, 'INVALID_PARAMS', JSON.stringify(mixed));
    assert.equal((await v.write(review, { addLabels: [label] })).error, 'STALE');
  }
  assert.equal(v.dialogs.length, 2);
});

test('AI assigns an agent from the directory, and the confirmation says it starts working', async () => {
  const v = people();
  const { review } = await v.issue();
  v.replies.edit = { issue: { ...row, assignee: '小岛助手', facts: {} }, revision: 2 };
  const result = await v.write(review, { assigneeId: agent, assigneeKind: 'agent', startRun: true });
  assert.equal(result.ok, true);
  assert.deepEqual(v.last.params.changes, [{ field: 'assignee', value: agent, kind: 'agent', start: true }]);
  assert.match(v.dialogs.at(-1).body, /会叫醒 @小岛助手 开始干活/);
  const next = await v.issue();
  assert.equal((await v.write(next.review, { unassign: true })).ok, true);
  assert.deepEqual(v.last.params.changes, [{ field: 'assignee', value: null }]);
});

test('a directory read authorizes one new issue; a sub-issue goes under the reviewed issue', async () => {
  const v = people();
  const lists = await v.call({ action: 'directory' });
  assert.deepEqual(lists.members, [{ id: connection.actorId, name: 'Sam', me: true }, { id: member, name: '夏天' }]);
  assert.match(lists.review, /^[a-f0-9]{32}$/);
  assert.equal(lists.canCreate, true);
  const create = { title: '巡检', assigneeId: agent, assigneeKind: 'agent', startRun: true, labels: [label] };
  const made = await v.call({ review: lists.review, create }, BOARD_WRITE);
  assert.equal(made.issue.key, 'LAB-13');
  assert.deepEqual([v.last.params.title, v.last.params.assignee, v.last.params.start, v.last.params.labels, v.last.params.parentId],
    ['巡检', { kind: 'agent', id: agent }, true, [label], undefined]);
  assert.match(v.dialogs.at(-1).body, /新建任务[^]*巡检[^]*负责人：小岛助手[^]*会叫醒 @小岛助手/);
  assert.equal((await v.call({ review: lists.review, create }, BOARD_WRITE)).error, 'STALE');
  assert.equal((await v.call({ key: 'LAB-12', review: (await v.call({ action: 'directory' })).review, create }, BOARD_WRITE)).error, 'STALE');
  const { review } = await v.issue();
  assert.equal((await v.write(review, { create: { title: '子任务' } })).ok, true);
  assert.equal(v.last.params.parentId, row.id);
  assert.match(v.dialogs.at(-1).body, /新建子任务 · LAB-12/);
  const bad = await v.call({ action: 'directory' });
  assert.equal((await v.call({ review: bad.review, create: { title: '巡检', startRun: true } }, BOARD_WRITE)).error, 'INVALID_PARAMS');
});

test('AI reads what the CLI supports and one command\'s help, but has no way to run a command', async () => {
  const v = people();
  v.replies.cliScan = { fingerprint: connection.fingerprint, version: '2.4.0', partial: false,
    nodes: [{ path: 'issue', summary: 'Work with issues', group: 'core', leaf: false, kind: 'blocked' },
      { path: 'issue list', summary: 'List issues', leaf: true, kind: 'read', uses: ['mine'] }],
    features: [{ key: 'mine', group: 'read', ok: true, uses: ['issue list --assignee-id'], missing: [] }] };
  v.replies.cliHelp = { path: 'issue list', summary: 'List issues', usage: 'multica issue list [flags]', leaf: true, kind: 'read', flags: [], args: [] };
  const help = await v.call({ action: 'cliHelp', path: 'issue list' });
  assert.equal(help.usage, 'multica issue list [flags]');
  assert.deepEqual(v.calls, ['cliScan', 'cliHelp']);
  const scan = await v.call({ action: 'cliScan', query: 'LIST' });
  assert.deepEqual([scan.version, scan.commands, scan.features[0].key, scan.matches.map(m => m.path)], ['2.4.0', 1, 'mine', ['issue list']]);
  for (const args of [{ action: 'cliRun', path: 'issue list' }, { action: 'cliHelp', path: 'issue list', flags: {} }, { action: 'directory', key: 'LAB-12' }]) {
    assert.equal((await v.call(args)).error, 'INVALID_PARAMS');
  }
  const manifest = JSON.parse(readFileSync(new URL('../../../plugin/ghost.json', import.meta.url), 'utf8'));
  const tools = Object.fromEntries(manifest.tools.map(t => [t.name, t]));
  assert.ok(!tools[BOARD_READ].parameters.properties.action.enum.includes('cliRun'));
  for (const name of [BOARD_READ, BOARD_WRITE]) {
    assert.ok(!['args', 'flags', 'confirmed', 'command'].some(k => tools[name].parameters.properties[k]), name);
  }
  assert.equal(v.dialogs.length, 0);
});
