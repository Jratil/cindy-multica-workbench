// Two plugins with the same board on one computer: a link or a choice made in one is there in the other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Computer, connection } from '../../helpers/plugins.js';
import { NOTHING, commonOf, join, readCommon } from '../../../src/multica/service/common.js';

const ROUTE = { agentKind: 'codex', providerId: 'sample', model: 'one', effort: 'high', fastMode: false };
async function pair(office = {}, workbench = {}) {
  const c = new Computer();
  const a = c.install('office-buddies', { connections: [connection(1)], ...office }), b = c.install('multica-workbench', { connections: [connection(2)], ...workbench });
  await a.start();
  await b.start();
  return { c, a, b };
}

test('a link made in one plugin shows in the other, under its own connection, and goes with it', async () => {
  const { c, a, b } = await pair();
  await a.link(7, 'desk-1');
  await c.settle();
  assert.deepEqual([a.links(), b.links()], [['LAB-7 desk-1'], ['LAB-7 desk-1']]);
  const [link] = b.data().bindings;
  assert.equal(link.connectionId, connection(2).id);
  assert.equal(link.id, a.data().bindings[0].id, 'the same link, so that what names it finds it in both');
  assert.ok(b.service.protectedTask('desk-1'), 'left out of summaries there too');
  assert.equal(b.heard, 1);
  await b.unlink('desk-1');
  await c.settle();
  assert.deepEqual([a.links(), b.links()], [[], []]);
  assert.ok(a.service.protectedTask('desk-1') && b.service.protectedTask('desk-1'));
});

test('the model, the permission and when a chat asks are the same in both; the later choice counts', async () => {
  const { c, a, b } = await pair();
  await a.run('taskModel', { route: ROUTE });
  await a.run('taskPermission', { permission: 'bypassPermissions' });
  await b.run('chatAsk', { when: 'none' });
  await c.settle();
  for (const p of [a, b]) assert.deepEqual([p.data().task, p.data().chat], [{ permission: 'bypassPermissions', route: ROUTE, name: 'one' }, 'none'], p.self);
  c.time += 1000;
  await b.run('taskPermission', { permission: 'auto' });
  await a.run('chatAsk', { when: 'all' });
  await c.settle();
  for (const p of [a, b]) assert.deepEqual([p.data().task.permission, p.data().chat], ['auto', 'all'], p.self);
});

test('of two links for one issue the later one stays, and so of two for one conversation', async () => {
  const { c, a, b } = await pair();
  await a.link(7, 'desk-1');
  c.time += 1000;
  await b.link(7, 'desk-2');
  await c.settle();
  assert.deepEqual([a.links(), b.links()], [['LAB-7 desk-2'], ['LAB-7 desk-2']]);
  await a.unlink('desk-2');
  await c.settle();
  assert.deepEqual([a.links(), b.links()], [[], []], 'the earlier one does not come back');
  await a.link(8, 'desk-3');
  c.time += 1000;
  await b.link(9, 'desk-3');
  await c.settle();
  assert.deepEqual([a.links(), b.links()], [['LAB-9 desk-3'], ['LAB-9 desk-3']]);
});

test('links and choices from before the plugins knew of each other stay where they are, until one is changed', async () => {
  const old = (n, taskId) => ({ task: { permission: ['ask', 'auto'][n - 1] }, chat: ['all', 'none'][n - 1], bindings: [{ id: String(n).repeat(32), alias: 'Work', taskId, connectionId: connection(n).id, issueId: '00000000-0000-4000-8000-000000001007', key: 'LAB-7' }] });
  const { c, a, b } = await pair({ data: old(1, 'desk-1') }, { data: old(2, 'desk-2') });
  await c.settle();
  const choices = () => [a, b].map((p) => [p.data().task.permission, p.data().chat]);
  assert.deepEqual([a.links(), b.links(), choices()], [['LAB-7 desk-1'], ['LAB-7 desk-2'], [['ask', 'all'], ['auto', 'none']]]);
  await a.run('chatAsk', { when: 'text' });
  await c.settle();
  assert.deepEqual(choices(), [['ask', 'text'], ['auto', 'text']]);
  await a.unlink('desk-1');
  await c.settle();
  assert.deepEqual([a.links(), b.links()], [['LAB-7 desk-2'], ['LAB-7 desk-2']]);
});

test('a clock that was set back brings nothing back', async () => {
  const { c, a, b } = await pair();
  await a.link(7, 'desk-1');
  await a.run('chatAsk', { when: 'all' });
  await c.settle();
  c.time -= 500_000;
  await b.unlink('desk-1');
  await b.run('chatAsk', { when: 'none' });
  await c.settle();
  assert.deepEqual([a, b].map((p) => [p.links(), p.data().chat]), [[[], 'none'], [[], 'none']]);
});

test('once both know everything, a round is one look for copies and nothing is handed over', async () => {
  const { c, a, b } = await pair();
  await a.link(7, 'desk-1');
  await c.settle();
  assert.ok(c.shares.length <= 6, c.shares.length + ' copies for the first time');
  const { length } = c.shares;
  a.calls = [];
  for (let i = 0; i < 11; i++) await c.round();
  assert.equal(c.shares.length, length);
  assert.deepEqual([a.calls.filter((x) => x === 'list').length, a.calls.filter((x) => x !== 'list')], [11, ['targets']], 'who is there is asked once a minute');
  await b.link(8, 'desk-2');
  await c.settle();
  assert.equal(c.shares.length, length + 1, 'one copy for one change');
  for (const p of [a, b]) assert.equal(p.files.has('multica-common.json') || p.handed.length > 0, false, 'and none is left lying about');
});

test('a link of a board without a connection here waits for one, and is passed on', async () => {
  const c = new Computer();
  const a = c.install('office-buddies', { connections: [connection(1), connection(1, 2)] }), b = c.install('multica-workbench', { connections: [connection(2)] });
  for (const p of [a, b]) await p.start();
  await a.link(7, 'desk-1', 2);
  await c.settle();
  assert.deepEqual([b.links(), b.data().common.apart.map((x) => x.key), b.heard], [[], ['LAB-7'], 0]);
  // Another office hears of it from the workbench, which cannot show it itself.
  await a.run('toggle', { enabled: false });
  const other = c.install('office-buddies', { name: 'office-buddies', connections: [connection(3, 2)] });
  await other.start();
  c.time += 60000;
  await c.settle();
  assert.deepEqual(other.links(), ['LAB-7 desk-1']);
  await b.service.update((d) => ({ ...d, connections: [...d.connections, connection(2, 2)] }));
  await c.settle();
  assert.deepEqual([b.links(), b.data().common.apart], [['LAB-7 desk-1'], []]);
});

test('a link whose conversation is not confirmed yet is told once it is', async () => {
  const { c, a, b } = await pair();
  await a.link(7, 'desk-1');
  const pending = { id: 'd'.repeat(32), alias: 'New', taskId: '', project: 'demo', kind: 'task', pending: true, preparing: false, projectPath: '/demo', requestKey: 'e'.repeat(32) };
  await a.service.update((d) => ({ ...d, bindings: [...d.bindings, pending] }));
  await b.run('chatAsk', { when: 'all' });
  await c.settle();
  assert.deepEqual([a, b].map((p) => [p.data().bindings.length, p.data().chat]), [[2, 'all'], [1, 'all']]);
  assert.doesNotMatch(JSON.stringify(b.data()), /demo/);
  const { pending: _, preparing, projectPath, requestKey, ...settled } = pending;
  await a.service.update((d) => ({ ...d, bindings: d.bindings.map((x) => (x.pending ? { ...settled, taskId: 'desk-9', placement: { project: 'verified', cwd: 'root' } } : x)) }));
  await c.settle();
  const [here, there] = [a, b].map((p) => p.data().bindings.find((x) => x.taskId === 'desk-9'));
  assert.ok(here.at > 0 && here.at === there.at);
  assert.deepEqual([here.placement, there.placement], [{ project: 'verified', cwd: 'root' }, undefined]);
  // Only the plugin that started a conversation may open it by its own right.
  assert.deepEqual([a, b].map((p) => p.service.ownsProjectTask('desk-9')), [true, false]);
  // What the other one adds to it leaves that as it is.
  c.time += 1000;
  await b.service.update((d) => ({ ...d, bindings: d.bindings.map((x) => (x.taskId === 'desk-9' ? { ...x, project: 'demo two', at: c.time } : x)) }));
  await c.settle();
  const after = a.data().bindings.find((x) => x.taskId === 'desk-9');
  assert.deepEqual([after.project, after.placement, after.elsewhere], ['demo two', { project: 'verified', cwd: 'root' }, undefined]);
});

test('a copy without the secret is not believed, whoever it says it is from, and nobody learns the secret by it', async () => {
  const { c, a, b } = await pair();
  await a.link(7, 'desk-1');
  await c.settle();
  const before = [a.data(), b.data()].map((d) => [d.bindings, d.task, d.chat]);
  const evil = { links: [], gone: a.data().bindings.map((x) => ({ id: x.id, at: c.time + 1e6, gone: true })), task: { at: c.time + 1e6, value: { permission: 'bypassPermissions' } }, chat: { at: c.time + 1e6, value: 'none' }, left: [] };
  const copies = [{}, { echo: 'f'.repeat(32) }, { from: 'office-buddies' }, { from: 'office-buddies', echo: 'f'.repeat(32), sure: true }, { v: 2 }];
  for (const more of copies) c.hand(b, 'multica-common.json', JSON.stringify({ v: 1, key: '9'.repeat(32), common: evil, ...more }));
  for (const text of ['', '{', 'null', '[]']) c.hand(b, 'multica-common.json', text);
  c.hand(b, 'notes.json', '{}');
  c.time += 20000;
  const { length } = c.shares;
  await c.round();
  assert.deepEqual(b.handed.map((f) => f.name), ['notes.json'], 'what is not for this is left alone');
  b.handed = [];
  await c.settle();
  assert.deepEqual([a.data(), b.data()].map((d) => [d.bindings, d.task, d.chat]), before);
  assert.ok(c.shares.length - length <= 4, 'the office itself is told at most once, and says so');
  assert.ok(c.shares.every(([from, to]) => [a.name, b.name].includes(from) && [a.name, b.name].includes(to)));
  // Somebody nobody knows gets no answer, and a version that is not known is not taken for this one.
  const { length: said } = c.shares;
  c.hand(b, 'multica-common.json', JSON.stringify({ v: 1, key: '9'.repeat(32), from: 'some-plugin', common: evil }));
  const real = { key: b.data().common.peers[a.name].echo, echo: b.data().common.peers[a.name].key, from: 'office-buddies', sure: true, common: { ...evil, gone: [], task: { at: 0 }, chat: { at: c.time, value: 'none' } } };
  c.hand(b, 'multica-common.json', JSON.stringify({ v: 2, ...real }));
  await c.settle();
  assert.deepEqual([b.data().chat, c.shares.length - said], ['text', 0]);
  c.hand(b, 'multica-common.json', JSON.stringify({ v: 1, ...real }));
  await c.settle();
  assert.deepEqual([a, b].map((p) => p.data().chat), ['none', 'none'], 'the same as it should be is believed');
  // It goes on as before.
  await b.link(8, 'desk-2');
  await c.settle();
  assert.deepEqual(a.links(), ['LAB-7 desk-1', 'LAB-8 desk-2']);
});

test('somebody who goes on claiming to be another plugin has it told no more often than every ten seconds', async () => {
  const { c, a, b } = await pair();
  await c.settle();
  const { length } = c.shares;
  for (let i = 0; i < 12; i++) {
    c.hand(b, 'multica-common.json', JSON.stringify({ v: 1, key: '9'.repeat(32), from: 'office-buddies', common: {} }));
    await c.round();
  }
  const told = c.shares.slice(length).filter(([from, to]) => from === b.name && to === a.name).length;
  assert.ok(told >= 1 && told <= 9, told + ' copies in a minute');
});

test('two plugins with nothing to tell know each other all the same: the first news is told at once, by either', async () => {
  for (const [i, who] of [[0, 'office'], [1, 'workbench']]) {
    const { c, a, b } = await pair(), p = [a, b][i], other = [b, a][i];
    await c.settle();
    assert.deepEqual([a, b].map((x) => x.service.state().shared?.length), [1, 1]);
    await p.link(7, 'desk-1');
    await p.service.common.meeting; // it does not wait for its next look
    await other.service.common.meet();
    assert.deepEqual(other.links(), ['LAB-7 desk-1'], who);
  }
});

test('after a month without news the next one is still told at once, and a day without takes few copies', async () => {
  const { c, a, b } = await pair();
  await c.settle();
  const { length } = c.shares;
  for (let day = 0; day < 30; day++) {
    c.time += 24 * 60 * 60000;
    for (let i = 0; i < 4; i++) await c.round();
  }
  assert.ok(c.shares.length - length <= 90, c.shares.length - length + ' copies in 30 days');
  for (const [n, p, other] of [[1, a, b], [2, b, a]]) {
    await p.link(n, 'desk-' + n);
    await c.round(p, other);
    assert.ok(other.links().includes(`LAB-${n} desk-${n}`), p.self);
    await c.round();
  }
});

test('Cindy started anew between the question and the answer: the answer is believed', async () => {
  const { c, a, b } = await pair();
  await c.round(a);
  await a.start();
  await b.link(7, 'desk-1');
  await b.service.common.meet();
  assert.equal(a.handed.length, 1);
  await c.round(a);
  assert.deepEqual(a.links(), ['LAB-7 desk-1']);
});

test('a plugin that has lost everything gets it back', async () => {
  const { c, a, b } = await pair();
  await a.link(7, 'desk-1');
  await b.run('chatAsk', { when: 'all' });
  await c.settle();
  const fresh = c.install('multica-workbench', { connections: [connection(2)] });
  await fresh.start();
  c.time += 60000;
  await c.settle();
  assert.deepEqual([fresh.links(), fresh.data().chat], [['LAB-7 desk-1'], 'all']);
});

test('copies that never arrive are made up for within a day', async () => {
  const { c, a, b } = await pair();
  await c.settle();
  c.lost = true;
  await a.link(7, 'desk-1');
  await c.settle();
  c.lost = false;
  await c.settle();
  assert.deepEqual(b.links(), [], 'nobody knows that it is missing');
  c.time += 24 * 60 * 60000;
  await c.settle();
  assert.deepEqual(b.links(), ['LAB-7 desk-1']);
});

test('a plugin that never looks is left alone after a while, and hears all of it when it does', async () => {
  const { c, a, b } = await pair();
  await c.settle();
  for (let i = 0; i < 40; i++) {
    await a.link(i, 'desk-' + i);
    await c.round(a);
  }
  const waiting = b.handed.length;
  assert.ok(waiting >= 15 && waiting <= 20, waiting + ' copies');
  for (let day = 0; day < 3; day++) {
    c.time += 24 * 60 * 60000;
    await c.round(a);
  }
  assert.equal(b.handed.length, waiting + 3, 'once a day');
  await c.settle();
  assert.equal(b.links().length, 40);
});

test('a Cindy that does not hand copies over is not asked all the time, and everything else works', async () => {
  for (const how of ['old', 'denied']) {
    const c = new Computer(), a = c.install('office-buddies', { connections: [connection(1)], old: how === 'old' });
    if (how === 'denied') c.denied.add(a.name);
    await a.start();
    let calls = 0;
    const { call } = a.service.host.host;
    a.service.host.host.call = (...args) => { calls++; return call(...args); };
    for (let i = 0; i < 20; i++) await c.round();
    await a.link(7, 'desk-1');
    assert.deepEqual([calls, a.links()], [1, ['LAB-7 desk-1']], how);
    c.time += 10 * 60000;
    await c.round();
    assert.equal(calls, 2, how);
  }
  // Not even that without anybody to share with, or while the board is off.
  const c = new Computer(), alone = c.install('some-plugin', { connections: [connection(1)] }), off = c.install('office-buddies', { connections: [connection(1)], enabled: false });
  for (const p of [alone, off]) await p.start();
  await c.round();
  assert.deepEqual([alone.calls, off.calls], [[], []]);
});

test('a board that was off catches up when it is turned on', async () => {
  const { c, a, b } = await pair({ enabled: false });
  await b.link(7, 'desk-1');
  await c.round();
  await c.round();
  assert.deepEqual([a.links(), a.handed.length], [[], 1]);
  await a.run('toggle', { enabled: true });
  await c.settle();
  assert.deepEqual(a.links(), ['LAB-7 desk-1']);
});

test('more than one piece can carry is read whole', async () => {
  const { c, a, b } = await pair();
  await a.service.update((d) => ({ ...d, bindings: Array.from({ length: 400 }, (_, i) => ({ id: i.toString(16).padStart(32, '0'), alias: '长一点的名字 ' + i, taskId: 'desk-' + i, connectionId: d.connections[0].id,
    issueId: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), key: 'LAB-' + i, project: '一个项目' })) }));
  await c.settle();
  assert.ok(JSON.stringify(commonOf(b.service.data)).length > 65536);
  assert.equal(b.links().length, 400);
  assert.deepEqual(b.links(), a.links());
});

test('a chat asks as was decided last, wherever that was; the page hears who shares, and a slow Cindy holds nobody up', async () => {
  const { runBoardTool } = await import('../../../src/multica/service/agent.js');
  const { c, a, b } = await pair();
  await c.settle();
  await a.run('chatAsk', { when: 'none' });
  await a.service.common.meet();
  assert.equal(b.data().chat, 'text');
  await runBoardTool(b.service, 'multica_update', { review: 'a'.repeat(32), key: 'LAB-1', status: 'done' }, 'call');
  assert.equal(b.data().chat, 'none');
  assert.deepEqual([a, b].map((p) => p.service.state().shared), [[{ zh: 'Multica 工作台', en: 'Multica Workbench' }], [{ zh: '伙伴办公室', en: 'Office Buddies' }]]);
  await b.link(8, 'desk-2');
  await b.service.common.meet();
  assert.deepEqual((await a.run('state')).bindings.map((x) => x.taskId), ['desk-2'], 'a page that opens has it from the start');
  a.service.host.host.call = () => new Promise(() => {});
  const from = Date.now();
  assert.equal((await a.run('state')).ok, true);
  assert.ok(Date.now() - from < 4000);
});

test('of a copy only what is well formed is taken', () => {
  const link = { id: 'a'.repeat(32), at: 5, alias: 'Work', taskId: 'desk-1', issueId: '00000000-0000-4000-8000-000000001007', key: 'LAB-7',
    board: { api: 'https://api.example', actorId: '00000000-0000-4000-8000-000000000001', workspaceId: '00000000-0000-4000-8000-000000000101' } };
  const links = (...more) => readCommon({ links: more.map((x) => ({ ...link, ...x })) }).links;
  assert.deepEqual(links({}), [link]);
  const { board } = link;
  assert.deepEqual(links({ board: undefined }, { board: { ...board, api: 'file:///etc' } }, { board: { ...board, api: board.api + '/path' } }, { board: { ...board, actorId: '1' } }, { board: { ...board, workspaceId: '../..' } },
    { id: 'short' }, { alias: '/Users/sample' }, { alias: '' }, { taskId: 'a b' }, { key: '<b>' }), []);
  assert.deepEqual(links({ at: 'x', extra: 1, kind: 'task', placement: {}, pending: true }), [{ ...link, at: 0 }], 'and nothing of it that is not known');
  for (const v of [null, 1, 'x', []]) assert.equal(readCommon(v), null);
  assert.deepEqual(readCommon({ links: {}, gone: [{ id: 'x', at: 1 }, { id: link.id }], task: { at: 3, value: { permission: 'everything' } }, chat: { at: 3, value: 'maybe' }, left: ['a b', 'desk-1', 5] }),
    { ...NOTHING, left: ['desk-1'] });
});

test('whatever two plugins say, both make the same of it', () => {
  let seed = 7;
  const any = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const state = () => {
    const links = Array.from({ length: any(6) }, () => ({ id: String(any(9)).repeat(32), at: 1 + any(5), alias: 'Work ' + any(3), taskId: 'desk-' + any(5), issueId: '00000000-0000-4000-8000-00000000000' + any(5), key: 'LAB-1',
      board: { api: 'https://api.example', actorId: '00000000-0000-4000-8000-000000000001', workspaceId: '00000000-0000-4000-8000-000000000002' } }));
    const gone = Array.from({ length: any(4) }, () => ({ id: String(any(9)).repeat(32), at: 1 + any(5), gone: true }));
    return readCommon({ links, gone, task: { at: any(3), value: { permission: ['ask', 'auto'][any(2)] } }, chat: { at: any(3), value: ['all', 'none'][any(2)] }, left: ['desk-' + any(9)] });
  };
  for (let i = 0; i < 3000; i++) {
    const [a, b] = [state(), state()], ab = join(a, b);
    assert.deepEqual(join(b, a), ab);
    assert.deepEqual(join(ab, b), ab);
    assert.deepEqual(join(ab, ab), ab);
    assert.deepEqual(join(a, NOTHING), a);
    for (const g of [...a.gone, ...b.gone]) assert.ok(!ab.links.some((x) => x.id === g.id && x.at <= g.at), 'what was taken away stays away');
    assert.equal(new Set(ab.links.map((x) => x.issueId)).size, ab.links.length);
    assert.equal(new Set(ab.links.map((x) => x.taskId)).size, ab.links.length);
  }
});

test('three plugins, changes at random and copies that get lost: in the end all know the same', async () => {
  let seed = 11;
  const any = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let game = 0; game < 12; game++) {
    const c = new Computer(), all = [c.install('office-buddies', { connections: [connection(1)] }), c.install('multica-workbench', { connections: [connection(2)] }), c.install('office-buddies', { name: 'office-buddies', connections: [connection(3)] })];
    for (const p of all) await p.start();
    for (let i = 0; i < 40; i++) {
      const p = all[any(3)], { bindings } = p.data();
      c.time += any(4) * 700;
      c.lost = any(4) === 0;
      if (any(3) && bindings.length < 5) {
        const n = any(6), taskId = 'desk-' + any(6);
        if (!bindings.some((x) => x.key === 'LAB-' + n || x.taskId === taskId)) await p.link(n, taskId);
      } else if (bindings.length) await p.unlink(bindings[any(bindings.length)].taskId);
      if (any(5) === 0) await p.run('chatAsk', { when: ['all', 'text', 'none'][any(3)] });
      if (any(2)) await c.round(...all.filter(() => any(2)));
    }
    c.lost = false;
    for (let day = 0; day < 3; day++) {
      c.time += 24 * 60 * 60000;
      await c.settle(20);
    }
    const [x, ...rest] = all.map((p) => [p.links(), p.data().chat]);
    for (const y of rest) assert.deepEqual(y, x, 'game ' + game);
  }
});

