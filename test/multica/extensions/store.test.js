// The file with the approved extensions: what it keeps, what it refuses, and that neither a second writer
// nor a file nobody can read ever loses what the owner approved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExtensionStore, EXT_LIMITS } from '../../../src/multica/extensions/store.js';

const FILE = 'multica-extensions.json';
const FAILED = { code: 'STORE_FAILED' };
const CONNECTION = 'a'.repeat(32), OTHER = 'b'.repeat(32), DIGEST = 'd'.repeat(64);
const issue = n => '0f0f0f0f-0000-4000-8000-' + String(n).padStart(12, '0');
const item = (key, more = {}) => ({ key, text: '{"multica":1}', digest: DIGEST, path: `/Users/moss/tools/${key}.multica.json`,
  on: [CONNECTION], settings: { repo: 'team/app' }, added: 1000, ...more });
const kept = (n, more = {}) => ({ connectionId: CONNECTION, issueId: issue(n), name: 'devtools/req', value: 'DEV-' + n, at: n, ...more });
const empty = { version: 1, items: [], kept: [], declined: [] };

function setup(content) {
  const v = { files: content === undefined ? {} : { [FILE]: typeof content === 'string' ? content : JSON.stringify(content) }, log: [] };
  v.host = { fs: async ({ op, root, path, content: text }) => {
    assert.deepEqual([root, path], ['data', FILE]);
    v.log.push(op);
    const before = v.files[path];
    await v.wait?.(op);
    if (op === 'write') {
      if (v.full) return { ok: false, errorCode: 'QUOTA' };
      v.files[path] = text;
      return { ok: true };
    }
    if (v.broken) return { ok: false, errorCode: 'IO' };
    return before === undefined ? { ok: false, errorCode: 'NOT_FOUND' } : { ok: true, content: before };
  } };
  v.saved = () => JSON.parse(v.files[FILE]);
  v.store = new ExtensionStore(v.host);
  return v;
}

test('a missing file is an empty store, read once and written only by a change', async () => {
  const v = setup();
  await Promise.all([v.store.load(), v.store.load()]);
  await v.store.load();
  assert.deepEqual(v.store.data, empty);
  assert.deepEqual(v.log, ['read']);
  await v.store.update(data => ({ ...data, items: [item('devtools')], kept: [kept(1)], declined: [DIGEST] }));
  assert.deepEqual(v.saved(), { version: 1, items: [item('devtools')], kept: [kept(1)], declined: [DIGEST] });
  assert.deepEqual(v.store.data, v.saved());
  const again = new ExtensionStore(v.host);
  await again.load();
  assert.deepEqual(again.data, v.saved());
});

test('the approved text is kept to the letter, also one that is no extension for this version; unknown fields are not', async () => {
  const text = '{\n  "multica": 2,\t"key": "devtools", "note": "\\u4f60 \\"x\\""\r\n}\n';
  const v = setup({ ...empty, items: [{ ...item('devtools', { text }), secret: 'no' }], other: 'no' });
  await v.store.load();
  assert.equal(v.store.data.items[0].text, text);
  await v.store.update(data => ({ ...data, declined: [DIGEST] }));
  assert.equal(v.saved().items[0].text, text);
  assert.doesNotMatch(v.files[FILE], /secret|other/);
});

test('a file that cannot be read fails every request and is never overwritten; it is read again once it can be', async () => {
  const bad = ['', '{', '[]', '{"version":2,"items":[],"kept":[],"declined":[]}', { ...empty, items: {} }, { ...empty, kept: null }, { version: 1, items: [], kept: [] },
    { ...empty, items: [item('devtools'), item('devtools')] }, { ...empty, items: [item('Dev Tools')] }, { ...empty, items: [item('devtools', { digest: 'x' })] },
    { ...empty, items: [item('devtools', { path: 'devtools.multica.json' })] }, { ...empty, items: [item('devtools', { on: ['all'] })] },
    { ...empty, items: [item('devtools', { settings: { repo: 'a\nb' } })] }, { ...empty, items: [item('devtools', { settings: { 'Repo name': 'x' } })] },
    { ...empty, items: [item('devtools', { settings: ['x'] })] }, { ...empty, items: [item('devtools', { added: 'today' })] },
    { ...empty, items: [item('devtools', { text: 'x'.repeat(64 * 1024 + 1) })] }, { ...empty, kept: [kept(1, { issueId: 'LAB-1' })] },
    { ...empty, kept: [kept(1, { name: 'devtools' })] }, { ...empty, kept: [kept(1, { value: '' })] }, { ...empty, declined: ['x'] },
    { ...empty, items: Array.from({ length: 13 }, (_, i) => item('ext' + i)) }];
  for (const content of bad) {
    const v = setup(content), before = v.files[FILE];
    await assert.rejects(v.store.load(), FAILED, JSON.stringify(content)?.slice(0, 80));
    await assert.rejects(v.store.update(data => data), FAILED);
    assert.equal(v.store.data, undefined);
    assert.ok(v.files[FILE] === before);
    assert.ok(!v.log.includes('write'));
  }
  const v = setup({ ...empty, items: [item('devtools')] });
  v.broken = true;
  await assert.rejects(v.store.load(), FAILED);
  await assert.rejects(v.store.update(data => ({ ...data, items: [] })), FAILED);
  v.broken = false;
  await v.store.load();
  assert.equal(v.store.data.items.length, 1);
  // It can also become unreadable later: what is in memory does not replace it.
  v.files[FILE] = '{"version":7}';
  await assert.rejects(v.store.update(data => data), FAILED);
  assert.equal(v.files[FILE], '{"version":7}');
});

test('changes wait for each other and apply to what the file holds by then', async () => {
  const v = setup();
  await v.store.load();
  const add = key => v.store.update(data => ({ ...data, items: [...data.items, item(key)] }));
  let step;
  v.wait = op => op === 'write' && v.log.filter(x => x === 'write').length === 1 ? new Promise(resolve => { step = resolve; }) : undefined;
  const first = add('one'), second = add('two');
  while (!step) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(v.log, ['read', 'read', 'write'], 'the second change has not begun');
  step();
  await Promise.all([first, second]);
  assert.deepEqual(v.saved().items.map(x => x.key), ['one', 'two']);
  // Another page of the plugin wrote in between: its change stays.
  v.files[FILE] = JSON.stringify({ ...v.saved(), items: [...v.saved().items, item('three')] });
  await add('four');
  assert.deepEqual(v.saved().items.map(x => x.key), ['one', 'two', 'three', 'four']);
  assert.deepEqual(v.store.data, v.saved());
});

test('a first read that comes back late does not undo a change', async () => {
  const v = setup();
  let step;
  v.wait = () => step ? undefined : new Promise(resolve => { step = resolve; });
  const load = v.store.load();
  await v.store.update(data => ({ ...data, items: [item('devtools')] }));
  step();
  await load;
  assert.equal(v.store.data.items.length, 1);
});

test('a change that is called off, refused or cannot be written changes nothing and holds up nobody', async () => {
  const v = setup({ ...empty, items: [item('devtools')] });
  await v.store.load();
  const before = v.files[FILE], stale = Object.assign(new Error('STALE'), { code: 'STALE' });
  await assert.rejects(v.store.update(() => assert.fail('not reached'), () => { throw stale; }), stale);
  await assert.rejects(v.store.update(() => { throw stale; }), stale);
  await assert.rejects(v.store.update(data => ({ ...data, items: [item('devtools', { digest: 'short' })] })), FAILED);
  await assert.rejects(v.store.update(data => ({ ...data, items: Array.from({ length: 13 }, (_, i) => item('ext' + i)) })), FAILED);
  v.full = true;
  await assert.rejects(v.store.update(data => ({ ...data, items: [] })), FAILED);
  v.full = false;
  assert.equal(v.files[FILE], before);
  assert.equal(v.store.data.items[0].key, 'devtools');
  await v.store.update(data => ({ ...data, items: [item('devtools', { on: [OTHER, OTHER] })] }));
  assert.deepEqual(v.saved().items[0].on, [OTHER]);
});

test('typed values and files put off are bounded: the oldest go first, and all of the largest size still fit', async () => {
  assert.deepEqual({ ...EXT_LIMITS }, { items: 12, kept: 2000, declined: 100 });
  const v = setup();
  await v.store.load();
  const digests = Array.from({ length: 101 }, (_, i) => i.toString(16).padStart(64, '0'));
  await v.store.update(data => ({ ...data, kept: Array.from({ length: 2001 }, (_, i) => kept(i)), declined: digests }));
  assert.deepEqual([v.saved().kept.length, v.saved().kept[0].at, v.saved().kept.at(-1).at], [2000, 1, 2000]);
  assert.deepEqual([v.saved().declined.length, v.saved().declined[0]], [100, digests[1]]);
  // Every character escaped, in every text and value there is room for.
  const name = 'x'.repeat(40), long = '"'.repeat(500);
  const settings = Object.fromEntries('abcdefgh'.split('').map(c => [c.repeat(24), long]));
  await v.store.update(data => ({ ...data,
    items: Array.from({ length: 12 }, (_, i) => item('e'.repeat(38) + String(i).padStart(2, '0'), { text: '"\\'.repeat(32 * 1024), settings })),
    kept: Array.from({ length: 2000 }, (_, i) => kept(i, { name: name + '/' + 'v'.repeat(24), value: long })) }));
  const again = new ExtensionStore(v.host);
  await again.load();
  assert.deepEqual([again.data.items.length, again.data.kept.length], [12, 2000]);
});
