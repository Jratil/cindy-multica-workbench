// The inbox: one row for an issue however many notifications it has, and every way an act can end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stand, said, id, OTHER, WORKSPACE, GONE } from './fixtures/area-cli.js';
import { INBOX } from './fixtures/area-help.js';

const [NEWEST, OLDER, PAUSED, SECOND, HELPER, ISSUE, TASK, COMMENT] = [10, 11, 12, 13, 20, 30, 31, 50].map(id);
const at = '2026-03-01T08:00:00.123456Z', iso = '2026-03-01T08:00:00.123Z', title = '订单列表分页加载闪烁';
const fail = (error, reason) => ({ ok: false, error, ...(reason && { reason }) });
const note = (n, more = {}) => ({ id: n, type: 'new_comment', title, issue_id: ISSUE, issue_identifier: 'LAB-229', comment_id: COMMENT, issue_project_id: null, actor_type: 'agent', actor_id: HELPER,
  actor: 'agent:小岛助手', summary: '改好了，截图在评论里。', read: false, created_at: at, ...more });
const alone = { issue_id: null, issue_identifier: undefined, comment_id: undefined, actor_type: null, actor_id: null, actor: undefined };
const board = (answers = {}, more = {}) => stand({ commands: INBOX, ...more, answers: { 'inbox list': [note(NEWEST)], ...answers } });
const sent = f => { const { online } = f.took(); return online.map(args => args.slice(0, -2)); };
const without = (path, option) => ({ ...INBOX, [path]: INBOX[path].filter(x => !x.startsWith(option)) });

test('an issue is one row made of its newest notification, which says who did what without a list for names', async () => {
  const f = board({ 'inbox list': [note(NEWEST), note(PAUSED, { ...alone, type: 'autopilot_paused', title: '每天整理任务', summary: '连续失败 3 次，已暂停。', read: true }),
    note(OLDER, { type: 'mentioned', actor_type: 'member', actor_id: OTHER, actor: 'member:夏天', read: true }), note(SECOND, { issue_id: TASK, issue_identifier: 'LAB-12', title: '补列表空状态', actor_type: 'member', actor_id: OTHER, actor: 'member:' + OTHER }),
    note(id(14), { type: 'status_changed', read: true })] });
  const { rows, total, cut } = await f.read('inbox', 'list');
  assert.deepEqual(rows[0], { id: NEWEST, kind: 'new_comment', issue: { id: ISSUE, key: 'LAB-229', title }, title, by: { kind: 'agent', id: HELPER, name: '小岛助手' }, text: '改好了，截图在评论里。', comment: COMMENT,
    read: false, count: 3, at: iso });
  assert.deepEqual(rows[1], { id: PAUSED, kind: 'autopilot_paused', issue: null, title: '每天整理任务', by: null, text: '连续失败 3 次，已暂停。', comment: '', read: true, count: 1, at: iso });
  assert.deepEqual([total, cut, rows.map(x => [x.issue?.key, x.count])], [3, undefined, [['LAB-229', 3], [undefined, 1], ['LAB-12', 1]]]);
  assert.deepEqual(rows[2].by, { kind: 'member', id: OTHER, name: '夏天' }, 'the program knows only the ID, the members came with the account checks');
  assert.deepEqual(sent(f), [['inbox', 'list']]);
});

test('somebody and an issue that nobody names any more stay without a name, and a kind nobody knows stays as it is', async () => {
  const f = board({ 'inbox list': [note(NEWEST, { actor_id: GONE, actor: 'agent:' + GONE, issue_identifier: '', type: 'lamp_lit', summary: undefined, comment_id: null, created_at: 'soon' }),
    note(SECOND, { ...alone, actor_type: 'system', actor_id: GONE, actor: 'system:' + GONE }), { type: 'mentioned' }, null, 'x'] });
  const { rows, total } = await f.read('inbox', 'list');
  assert.deepEqual([rows[0].by, rows[0].issue, rows[0].kind, rows[0].text, rows[0].comment, rows[0].at], [{ kind: 'agent', id: GONE, name: '' }, { id: ISSUE, key: '', title }, 'lamp_lit', '', '', '']);
  assert.deepEqual([rows[1].by, total, sent(f).length], [null, 2, 1]);
  f.answers['inbox list'] = { items: 'x' };
  assert.deepEqual(await f.read('inbox', 'list'), fail('SCHEMA_UNKNOWN'));
});

test('a long inbox is cut by issues and not by notifications, and a text is as long as it has to be', async () => {
  const many = Array.from({ length: 1400 }, (_, i) => note(id(2000 + i), { issue_id: id(5000 + i % 700), summary: '长'.repeat(3000) }));
  const f = board({ 'inbox list': [note(PAUSED, { ...alone, summary: '长'.repeat(3000) }), ...many] }), { rows, total, cut } = await f.read('inbox', 'list');
  assert.deepEqual([total, cut, rows[0].text.length, rows[1].text.length, rows[1].count], [701, true, 2000, 500, 2]);
  assert.ok(rows.length > 300 && rows.length <= 500);
});

test('the unread, archived and snoozed ones are lists of their own, the archive for a month unless asked for more', async () => {
  const snoozed = { id: NEWEST, issue_id: ISSUE, issue_identifier: 'LAB-229', title, snoozed_until: '2026-03-02T01:00:00Z', snoozed_at: at, updates: 2 };
  const f = board(), read = async (name, more) => { const out = await f.read('inbox', name, more); assert.equal(out.ok, true, name); return [out, sent(f)[0].slice(2)]; };
  assert.deepEqual((await read('unread'))[1], ['--unread']);
  assert.deepEqual((await read('archived'))[1], ['--archived', '--since=30d']);
  assert.deepEqual((await read('archived', { days: 180 }))[1], ['--archived', '--since=180d']);
  // It is read to its end, page by page, and gets more time for that than the inbox.
  const patience = async name => { await f.read('inbox', name); return f.calls.splice(0).find(call => call.args.includes('inbox')).timeoutMs; };
  assert.deepEqual([await patience('list'), await patience('archived')], [20000, 45000]);
  assert.deepEqual(await f.read('inbox', 'list', { days: 7 }), fail('INVALID_PARAMS'));
  f.answers['inbox list'] = [snoozed, { ...snoozed, id: SECOND, issue_identifier: undefined, title: undefined, updates: 0 }];
  const [{ rows }, options] = await read('snoozed');
  assert.deepEqual([options, rows[0]], [['--snoozed'], { id: NEWEST, issue: { id: ISSUE, key: 'LAB-229', title }, until: '2026-03-02T01:00:00.000Z', since: iso, count: 2 }]);
  assert.deepEqual([rows[1].issue, rows[1].count], [{ id: ISSUE, key: '', title: '' }, 0]);
});

test('a program that cannot tell them apart has no such list, instead of showing the inbox in its place', async () => {
  for (const [option, name] of [['unread', 'unread'], ['archived', 'archived'], ['snoozed', 'snoozed']]) {
    const f = board({}, { commands: without('inbox list', option) }), { reads } = await f.info('inbox');
    assert.deepEqual(reads, ['list', 'unread', 'archived', 'snoozed', 'count'].filter(x => x !== name));
    f.took();
    assert.deepEqual([await f.read('inbox', name), f.took().online], [fail('CLI_UNSUPPORTED'), []]);
  }
  // One without a span reads the whole archive, and is not asked for another one.
  const f = board({}, { commands: without('inbox list', 'since') });
  assert.equal((await f.read('inbox', 'archived')).ok, true);
  assert.deepEqual([sent(f)[0], await f.read('inbox', 'archived', { days: 7 })], [['inbox', 'list', '--archived'], fail('CLI_UNSUPPORTED')]);
});

test('the number of unread ones counts rows as the list shows them, and tells about other workspaces without their names', async () => {
  const f = board(), count = async answer => { f.answers['inbox count'] = answer; const { record, error } = await f.read('inbox', 'count'); return record || error; };
  assert.deepEqual(await count({ workspace_id: WORKSPACE, unread: 9, workspaces: [{ workspace_id: GONE, count: 4 }, { workspace_id: WORKSPACE, count: 2 }, { workspace_id: OTHER, count: 1 }] }), { unread: 2, elsewhere: 5 });
  assert.deepEqual(sent(f), [['inbox', 'count']]);
  // A workspace without an unread row is not in the summary, and an older program has none.
  assert.deepEqual(await count({ workspace_id: WORKSPACE, unread: 3, workspaces: [] }), { unread: 0, elsewhere: 0 });
  assert.deepEqual(await count({ workspace_id: WORKSPACE, unread: 3 }), { unread: 3, elsewhere: 0 });
  assert.deepEqual([await count({ workspace_id: GONE, unread: 3 }), await count({ workspace_id: WORKSPACE, unread: 1, rows: [{ workspace_id: GONE }] })], ['SCOPE_MISMATCH', 'SCOPE_MISMATCH']);
});

test('what the official program offers for the inbox: one act for each press, none for the whole inbox but one', async () => {
  const f = board(), { reads, acts, more } = await f.info('inbox');
  assert.deepEqual([reads, more], [['list', 'unread', 'archived', 'snoozed', 'count'], []]);
  assert.deepEqual(Object.entries(acts).map(([name, x]) => [name, x.fields.map(field => field.name).join(), x.extra.map(o => o.flag).join(), !!x.danger]),
    [['read', '', '', false], ['unread', '', '', false], ['archive', '', '', false], ['restore', '', '', false], ['snooze', 'until', '', false], ['wake', '', '--discard', false], ['allRead', '', '', true]]);
  assert.deepEqual(acts.snooze.fields, [{ name: 'until', kind: 'line', required: true, max: 40 }]);
  const areas = async commands => { const g = stand({ commands }); return (await g.run('areaInfo', { directory: '/trusted/sample cli', fingerprint: g.fingerprint })).areas; };
  assert.deepEqual([(await areas(INBOX)).includes('inbox'), (await areas({ 'issue list': INBOX['issue list'] })).includes('inbox')], [true, false]);
  // Without the option for all of them the command would want IDs.
  assert.equal((await board({}, { commands: without('inbox read', 'all') }).info('inbox')).acts.allRead, undefined);
  const { 'inbox snooze': _, ...older } = INBOX;
  assert.deepEqual(Object.keys((await board({}, { commands: older }).info('inbox')).acts), ['read', 'unread', 'archive', 'restore', 'wake', 'allRead']);
});

test('each act is one command with the ID of the notification, and nothing is read after it', async () => {
  const f = board(), done = { action: 'read', count: 3, items: [{ id: NEWEST, issue_id: ISSUE, count: 3 }] };
  const act = async (name, values, sub = { id: NEWEST }) => { const out = await f.act('inbox', name, { ...sub, ...(values && { values }) }); assert.deepEqual(out, { ok: true, ...sub }, name); return sent(f); };
  for (const verb of ['read', 'unread', 'archive', 'unarchive', 'snooze', 'unsnooze']) f.answers['inbox ' + verb] = done;
  assert.deepEqual(await act('read'), [['inbox', 'read', NEWEST]]);
  assert.deepEqual(await act('unread'), [['inbox', 'unread', NEWEST]]);
  assert.deepEqual(await act('archive'), [['inbox', 'archive', NEWEST]]);
  assert.deepEqual(await act('restore'), [['inbox', 'unarchive', NEWEST]]);
  assert.deepEqual(await act('snooze', { until: '2026-03-02T09:00:00+08:00' }), [['inbox', 'snooze', NEWEST, '--until=2026-03-02T09:00:00+08:00']]);
  assert.deepEqual(await act('snooze', { until: ' 3h ' }), [['inbox', 'snooze', NEWEST, '--until=3h']]);
  assert.deepEqual(await act('wake'), [['inbox', 'unsnooze', NEWEST]]);
  assert.deepEqual(await act('wake', { '--discard': true }), [['inbox', 'unsnooze', NEWEST, '--discard']]);
  assert.deepEqual(await act('allRead', undefined, {}), [['inbox', 'read', '--all', '--yes']]);
  // Nothing already read or archived is an error: the board counts 0.
  f.answers['inbox read'] = { action: 'read', count: 0, items: [{ id: NEWEST, issue_id: ISSUE, count: 0 }] };
  await act('read');
  for (const [name, p] of [['read', {}], ['read', { id: 'LAB-229' }], ['allRead', { id: NEWEST }], ['snooze', { id: NEWEST }], ['snooze', { id: NEWEST, values: { until: '' } }], ['snooze', { id: NEWEST, values: { until: 'x'.repeat(41) } }],
    ['read', { id: NEWEST, values: { '--all': true } }], ['archive', { id: NEWEST, values: { '--read': true } }], ['snooze', { id: NEWEST, values: { until: '1d', '--issue': 'LAB-1' } }]]) {
    assert.deepEqual(await f.act('inbox', name, p), fail('INVALID_PARAMS'), name + JSON.stringify(p));
  }
  assert.equal(f.took().online.length, 0);
});

test('an act the board turned down says why, and one with a lost connection may have been made', async () => {
  const f = board(), failed = error => said(1, '1 of 1 notifications could not be snoozed', JSON.stringify({ action: 'snooze', count: 0, failed: [{ id: NEWEST, error }] }));
  const snooze = async answer => { f.answers['inbox snooze'] = answer; const out = await f.act('inbox', 'snooze', { id: NEWEST, values: { until: '1d' } }); assert.equal(sent(f).length, 1, 'sent once'); return out; };
  for (const reason of ['inbox item not found', 'only notifications on an issue can be snoozed', 'an archived notification cannot be snoozed', 'until must be within a year']) {
    assert.deepEqual(await snooze(failed(reason)), fail('REFUSED', reason));
  }
  assert.deepEqual(await snooze(said(1, '--until: "soon" is not an RFC 3339 time, a duration such as 3h or a day')), fail('REFUSED', '--until: "soon" is not an RFC 3339 time, a duration such as 3h or a day'));
  assert.deepEqual(await snooze(said(1, '--until must be in the future')), fail('REFUSED', '--until must be in the future'));
  for (const answer of [failed('POST /api/inbox/x/snooze: context deadline exceeded'), failed('POST /api/inbox/x/snooze returned 502: bad gateway'), failed('failed to snooze'), failed("invalid character '<' looking for beginning of value"),
    failed(undefined), said(1, '1 of 1 notifications could not be snoozed'), said(2, 'Request timed out: the server did not respond in time.'), Object.assign(new Error(), { code: 'TIMEOUT' })]) {
    assert.deepEqual(await snooze(answer), fail('EDIT_UNCERTAIN'), answer.stdout ?? answer.code);
  }
  f.answers['inbox read'] = said(3, 'You do not have permission to access this resource.');
  assert.deepEqual(await f.act('inbox', 'allRead'), fail('NOT_ALLOWED'));
  f.answers['inbox read'] = said(2, 'Could not reach the server. Check your network connection.');
  assert.deepEqual(await f.act('inbox', 'allRead'), fail('EDIT_UNCERTAIN'));
});
