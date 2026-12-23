// When a chat asks before it changes an issue: every kind of change, over whose issue it is and what the owner chose in the
// settings, through the actual entry point of the chat tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkbenchLogic } from '../../../src/app/logic.js';
import { BOARD_READ, BOARD_WRITE } from '../../../src/multica/service/agent.js';

const uuid = n => '0d0d0d0d-0000-4000-8000-' + String(n).padStart(12, '0');
const ACTOR = uuid(1), ISSUE = uuid(3), MEMBER = uuid(4), AGENT = uuid(10), WAIT = uuid(40), ROOT = uuid(50), LABEL = uuid(55), RUN = uuid(80);
const STAGE = uuid(60), NOTES = uuid(61), OWNER = uuid(62), LINK = uuid(63), PROD = uuid(71);
const caps = Object.fromEntries(['search', 'list', 'get', 'comments', 'commentStdin', 'directory', 'reply', 'resolve', 'deleteComment', 'labels', 'assign', 'create',
  'subscribe', 'blockers', 'properties', 'description', 'runs', 'rerun', 'cancelRun'].map(key => [key, true]));
const connection = { id: 'a'.repeat(32), name: 'Sample', workspace: 'Lab', user: 'Sam', profile: null,
  api: 'https://api.example', web: 'https://web.example', directory: '/sample/bin', fingerprint: 'b'.repeat(64),
  actorId: ACTOR, workspaceId: uuid(2), capabilities: caps };
const row = { id: ISSUE, key: 'LAB-12', title: 'Sample', status: 'todo', priority: 'low', project: 'Home', updated: '2026-01-02T10:00:00Z', body: 'Review this.' };
const RUNS = [{ id: RUN, agent: '小岛助手', agentId: AGENT, status: 'running', started: '2026-01-02T11:00:00.000Z' }];
const link = { id: 'c'.repeat(32), connectionId: connection.id, issueId: ISSUE, key: row.key, taskId: 'sample-task', alias: 'Case' };
const at = '[@夏天](mention://member/' + MEMBER + ')';

const HANDS = { agent: { assignee: '小岛助手', facts: { assigneeKind: 'agent' } }, member: { assignee: '夏天', facts: { assigneeKind: 'member' } } };
const OWN = {
  'assigned to the owner': { mine: true },
  'created by the owner, in nobody’s hands': { mine: false, made: true },
  'created by the owner, given to an agent': { mine: false, made: true, ...HANDS.agent },
  'linked to a task on this computer': { mine: false, ...HANDS.member, linked: link },
};
const OTHERS = {
  'somebody else’s': { mine: false, ...HANDS.member },
  'an agent’s, created by somebody else': { mine: false, ...HANDS.agent },
  'created by the owner, but in another person’s hands': { mine: false, made: true, ...HANDS.member },
  'linked on another board': { mine: false, linked: { ...link, connectionId: 'd'.repeat(32) } },
};
// What can be seen and undone at a glance; words that go out under the owner's name; what reaches others or an agent or is gone for good.
const ROUTINE = { status: { status: 'in_progress' }, priority: { priority: 'high' }, due: { due: '2026-02-03' }, labels: { addLabels: [LABEL] },
  'resolve a thread': { commentId: ROOT, commentAction: 'resolve' }, follow: { subscribe: 'add' }, 'stop following': { subscribe: 'remove' },
  'wait for an issue': { addBlocker: 'LAB-30' }, 'a choice of a property': { propertyId: STAGE, propertyValue: PROD } };
const WORDS = { comment: { comment: 'Ready for review' }, reply: { comment: 'Done', parentId: ROOT }, title: { title: 'New' }, 'title and status': { title: 'New', status: 'done' },
  description: { description: 'New text' }, 'the text of a property': { propertyId: NOTES, propertyValue: 'Look here' }, 'a link in a property': { propertyId: LINK, propertyValue: 'https://web.example/x' } };
const ALWAYS = { 'comment with a mention': { comment: at + ' please look' }, 'description with a mention': { description: at + ' please look' },
  'assign a member': { assigneeId: MEMBER, assigneeKind: 'member' }, 'start an agent': { assigneeId: AGENT, assigneeKind: 'agent', startRun: true },
  'take it from its assignee': { unassign: true }, 'delete a comment': { commentId: ROOT, commentAction: 'delete' },
  'have somebody else follow': { subscribe: 'add', subscriberId: MEMBER, subscriberKind: 'member' }, 'a person in a property': { propertyId: OWNER, propertyValue: MEMBER },
  rerun: { rerun: true }, 'cancel a run': { cancelRunId: RUN }, 'a sub-issue': { create: { title: 'Part' } } };

function board(issue, chat) {
  const { linked, ...facts } = issue, shown = { facts: {}, ...row, ...facts };
  const v = { dialogs: [], calls: [] };
  const done = p => ({ issueId: p.issueId, key: row.key, changed: true });
  const replies = {
    search: { items: [shown, { ...row, id: WAIT, key: 'LAB-30', title: '登录页', mine: false }] },
    detail: p => p.issueId === WAIT ? { issue: { ...row, id: WAIT, key: 'LAB-30', title: '登录页', mine: false, facts: {} } } :
      { issue: shown, editable: ['title', 'status', 'priority', 'due', 'assignee'], available: [], revision: 3, subscribers: [], dependencies: { blockedBy: [], blocking: [] },
        properties: [], comments: [{ id: ROOT, parentId: null, mine: true, resolved: false, body: 'Root', author: 'Sam' }] },
    directory: { members: [{ id: ACTOR, name: 'Sam', me: true }, { id: MEMBER, name: '夏天' }], agents: [{ id: AGENT, name: '小岛助手' }], squads: [], projects: [], capabilities: caps,
      labels: [{ id: LABEL, name: '体验', color: '#5b7fd6' }], properties: [{ id: STAGE, name: '环境', type: 'select', options: [{ id: PROD, name: '线上' }] },
        { id: NOTES, name: '备注', type: 'text' }, { id: OWNER, name: '验收人', type: 'actor' }, { id: LINK, name: '文档', type: 'url' }] },
    edit: p => {
      const next = Object.fromEntries((p.changes || [p]).filter(c => ['title', 'status', 'priority'].includes(c.field)).map(c => [c.field, c.value]));
      return { issue: { ...shown, ...next, updated: '2026-01-03T00:00:00Z', facts: {}, body: p.value }, revision: 4 };
    },
    comment: p => ({ issueId: p.issueId, key: row.key, commentId: uuid(51) }), commentState: p => ({ ...done(p), commentId: p.commentId }),
    labels: p => ({ ...done(p), labels: [{ id: LABEL, name: '体验', color: '#5b7fd6' }] }), subscribe: p => ({ ...done(p), subscribers: [] }),
    blocker: p => ({ ...done(p), dependencies: { blockedBy: [], blocking: [] } }), property: p => ({ ...done(p), properties: [] }),
    rerun: p => ({ ...done(p), runs: RUNS }), cancelRun: p => ({ ...done(p), runs: RUNS }), create: { issue: { ...row, id: uuid(90), key: 'LAB-13', title: 'Part', mine: true } },
  };
  const other = { ...connection, id: 'd'.repeat(32), workspaceId: uuid(9) };
  const data = { version: 1, enabled: true, chat, active: connection.id, connections: [connection, other], bindings: linked ? [linked] : [], protectedIds: [] };
  const host = {
    fs: async () => ({ ok: true, content: JSON.stringify(data) }),
    node: { request: async ({ method, params }) => {
      const op = method.split('/')[1], reply = typeof replies[op] === 'function' ? replies[op](params) : replies[op];
      v.calls.push(op);
      return { ok: true, result: { ok: true, ...reply } };
    } },
    confirm: async args => { v.dialogs.push(args.body); return { ok: true, confirmed: true }; },
    send: async reply => { v.reply = reply; },
  };
  const logic = new WorkbenchLogic(host, { postMessage() {} }, { now: () => 1000, wait: () => 0 });
  const call = async (args, tool) => {
    await logic.onHostMessage({ tool, type: 'tool-call', args, callId: 'call-id' });
    return v.reply.result.structuredContent;
  };
  /** Makes one change from a chat, and the dialogs it took. */
  v.change = async (values, lang) => {
    const { review } = await call({ action: 'issue', key: row.key }, BOARD_READ);
    v.dialogs = [];
    const out = await call({ key: row.key, review, ...values, ...(lang && { lang }) }, BOARD_WRITE);
    assert.equal(out.ok, true, JSON.stringify([values, out.error]));
    return v.dialogs;
  };
  return v;
}

const LESS = '\n可在 Multica 窗口的「设置」里改成不问。';

test('on one of the owner’s own issues the settings say when a chat asks', async () => {
  for (const [whose, issue] of Object.entries(OWN)) {
    for (const [chat, kinds] of [['all', [ROUTINE, WORDS]], ['text', [WORDS]], ['none', []]]) {
      const v = board(issue, chat);
      for (const changes of [ROUTINE, WORDS]) {
        for (const [what, values] of Object.entries(changes)) {
          const dialogs = await v.change(values);
          assert.equal(dialogs.length, kinds.includes(changes) ? 1 : 0, `${whose}, ${chat}: ${what}`);
          for (const body of dialogs) assert.ok(body.endsWith(LESS) && body.length <= 300, `${what}: ${body}`);
        }
      }
    }
  }
});

test('what reaches somebody else, starts or stops an agent, makes an issue or cannot be taken back always asks', async () => {
  for (const [whose, issue] of Object.entries(OWN)) {
    const v = board(issue, 'none');
    for (const [what, values] of Object.entries(ALWAYS)) {
      const dialogs = await v.change(values);
      assert.equal(dialogs.length, 1, `${whose}: ${what}`);
      assert.ok(!dialogs[0].includes('设置'), `${what}: no setting takes it away`);
    }
  }
});

test('every change to somebody else’s issue asks, whatever the settings say', async () => {
  for (const [whose, issue] of Object.entries(OTHERS)) {
    const v = board(issue, 'none');
    for (const [what, values] of Object.entries({ ...ROUTINE, ...WORDS, ...ALWAYS })) {
      const dialogs = await v.change(values);
      assert.equal(dialogs.length, 1, `${whose}: ${what}`);
      assert.ok(!dialogs[0].includes('设置'), what);
    }
  }
});

test('a long change keeps what it says and leaves out the hint at the settings', async () => {
  const v = board(OWN['assigned to the owner'], 'all');
  const [short] = await v.change({ title: 'New' }, 'en');
  assert.ok(short.endsWith('\nAsk less often: Settings in the Multica window.'));
  const values = { title: 'Long '.repeat(20).trim(), status: 'in_progress', priority: 'urgent', due: '2026-02-03' };
  const [long] = await v.change(values, 'en');
  assert.ok(Object.values(values).every(value => long.includes(value)) && !long.includes('Settings') && long.length <= 300, long);
});
