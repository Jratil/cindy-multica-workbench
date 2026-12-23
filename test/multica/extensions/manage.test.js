// The extension tab of the command page: what it draws (src/multica/extensions/page.js), and the tab at work in the real panel
// (manage.js). Synthetic files and answers in the service's shapes only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { openPage } from '../../helpers/minidom.js';
import { next, text } from '../areas/fixtures/window.js';
import { MulticaPanel } from '../../../src/multica/panel/panel.js';
import { framed } from '../panel/framed.js';
import { MulticaService } from '../../../src/multica/service/service.js';
import { cliBarHtml, cliPageHtml } from '../../../src/multica/panel/commands.js';
import { styles } from '../../../scripts/build.mjs';
import { readExtension, extensionChanges } from '../../../src/multica/extensions/format.js';
import { mcxParts, mcxMarkup } from '../../../src/multica/extensions/section.js';
import { extensionErrors, extensionProblem, extensionHanded, extensionReachFirst, extensionSample, extensionTabParts, extensionWaits } from '../../../src/multica/extensions/page.js';

const zh = (a) => a;
const en = (a, b) => b;
const NOW = Date.parse('2026-12-21T10:00:00Z');
// A day as a row shows it: with the year when it is not the current one.
const dayText = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(new Date(ms).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
const { doc } = openPage();
const dom = (html) => {
  const el = doc.createElement('div');
  el.innerHTML = html;
  return el;
};
const all = (el, sel) => el.querySelectorAll(sel);
const one = (el, sel) => el.querySelector(sel);

// Elements are compared by identity and named in a few words: a failure that prints a whole page takes minutes.
const nameOf = (el) => (el ? [el.tagName, el.dataset?.mc || el.dataset?.field || el.className, el.dataset?.key || el.dataset?.i || el.dataset?.tab].filter(Boolean).join(' ') : String(el));
const same = (a, b, why = '') => assert.ok(a === b, `${nameOf(a)} instead of ${nameOf(b)}${why ? ': ' + why : ''}`);
const absent = (el, why = '') => assert.ok(el === null, `${nameOf(el)} is there${why ? ': ' + why : ''}`);

const file = (version = '1.2.0', change = (f) => f) => change({
  multica: 1, key: 'devtools', name: 'Dev tools', version, author: 'Platform', about: 'Plans, reviews and pipelines',
  programs: { dev: { command: 'devtool', hosts: ['gateway.example.test'], folder: '~/.devtool', help: 'https://docs.example.test/devtool' } },
  settings: { repo: { label: 'Repository', example: 'team/app' } },
  values: { req: { label: 'Plan', find: ['external:dev', 'text:DEV-#'], ask: 'DEV-…' }, branch: { label: 'Branch', find: ['branch'] }, unused: { label: 'Unused', find: ['metadata:x'] } },
  cards: [
    { key: 'req', name: 'Plan', run: ['dev', 'plan', 'get', '{req}'], show: { status: '{status.name}', key: '{key}', note: '{owner.name} · {due|date}' }, tones: { run: ['Active', 'Testing'], done: ['Live'] } },
    { key: 'mrs', name: 'Reviews', run: ['dev', 'mr', 'list', '--search', '{req}'], show: { list: '', status: '{state}', key: '!{iid}', title: '{title}', link: '{web_url}' }, tones: { wait: ['opened'], done: ['merged'] }, rows: 2 },
    { key: 'pipes', name: 'Pipelines', run: ['dev', 'ci', 'list', '--repo', '{repo}', ['--branch', '{branch}']], show: { list: 'data.items', status: '{status}', key: '#{id}', time: '{at}' }, tones: { bad: ['failed'] }, rows: 1 },
  ],
  buttons: [
    { key: 'run', name: 'Run pipeline', run: ['dev', 'ci', 'run', '--branch', '{branch}'], after: ['pipes'] },
    { key: 'deploy', name: 'Deploy', run: ['dev', 'release', 'create', '--title', '{issue.title}', '--env', '{env}'], ask: { env: { label: 'Environment', options: ['test1', 'test2'] } } },
  ],
});
const plainFile = (over = {}) => ({ multica: 1, key: 'notes', name: 'Notes', version: '0.1.0', programs: { note: { command: 'notetool' } },
  cards: [{ key: 'list', name: 'Notes', run: ['note', 'list'], show: { list: '', title: '{title}' } }], ...over });
const read = (f) => {
  const r = readExtension(JSON.stringify(f));
  assert.ok(r.ok, JSON.stringify(r));
  return r.ext;
};
const ok = { devtool: { state: 'ok', location: '~/.local/bin/devtool' } };
const mine = (over = {}) => ({ key: 'devtools', on: true, ext: read(file()), source: '~/work/devtools.multica.json', settings: { repo: 'team/app' }, programs: ok, ...over });
const notes = (over = {}) => ({ key: 'notes', on: true, ext: read(plainFile()), source: '~/.multica/extensions/notes.multica.json', settings: {}, programs: { notetool: { state: 'ok', location: '~/.local/bin/notetool' } }, ...over });
// An approved file that this version refuses, as the service lists it: an empty one in its place, and why.
const unreadable = (over = {}) => mine({ on: false, settings: {}, programs: {}, problem: { code: 'UNKNOWN_FIELD', at: 'cards[0].colour' },
  ext: { key: 'devtools', name: 'devtools', version: '', author: '', about: '', programs: [], settings: [], values: [], cards: [], buttons: [] }, ...over });
const offered = (f, source = '~/.multica/extensions/' + f.key + '.multica.json', programs = ok) => ({ id: 'offer ' + source + f.version, source, ext: read(f), programs });
const refused = (code, at, source = '~/.multica/extensions/bad.multica.json') => ({ id: 'bad ' + source, source, problem: { code, at } });
const parts = (data, view = {}, t = zh, o = {}) => extensionTabParts(data && { items: [], offers: [], ...data }, { sel: '', ...view }, t, { now: NOW, ...o });
const page = (data, view, t, o) => dom(parts(data, view, t, o).body);
const sections = (el) => all(el, '.mc-xp-sec').map((s) => text(one(s, 'h4')));

test('every reason a file is refused for has its own words in both languages, with the place in the file', () => {
  const source = fs.readFileSync(new URL('../../../src/multica/extensions/format.js', import.meta.url), 'utf8');
  const codes = new Set([...source.matchAll(/\b[A-Z]+(?:_[A-Z]+)*(?=')/g)].map((m) => m[0]).filter((code) => source.includes(`'${code}'`)));
  assert.ok(codes.size >= 11, [...codes].join(' '));
  const general = [zh, en].map((t) => extensionProblem({ code: 'NEVER_SEEN', at: '' }, t).text);
  const said = new Set();
  for (const code of [...codes, 'UNREADABLE', 'TOO_LONG']) {
    [zh, en].forEach((t, i) => assert.notEqual(extensionProblem({ code, at: '' }, t).text, general[i], code));
    said.add(extensionProblem({ code, at: '' }, zh).text);
  }
  assert.equal(said.size, new Set([...codes, 'UNREADABLE', 'TOO_LONG']).size, 'no two reasons read the same');
  // Real files with one mistake each: the reason and where it is.
  const wrong = {
    NOT_JSON: ['{', ''], TOO_LONG: ['x'.repeat(70000), ''], VERSION: [{ ...file(), multica: 2 }, 'multica'],
    UNKNOWN_FIELD: [{ ...file(), script: 'x' }, 'script'], MISSING: [{ ...file(), name: undefined }, 'name'], BAD_VALUE: [{ ...file(), version: 'one' }, 'version'],
    TOO_MANY: [{ ...file(), cards: Array(9).fill({}) }, 'cards'], DUPLICATE: [file('1.0.0', (f) => { f.cards[1].key = 'req'; return f; }), 'cards[1].key'],
    HOST: [file('1.0.0', (f) => { f.programs.dev.hosts = ['127.0.0.1']; return f; }), 'programs.dev.hosts[0]'],
    FOLDER: [file('1.0.0', (f) => { f.programs.dev.folder = '~/.ssh'; return f; }), 'programs.dev.folder'],
    UNKNOWN_NAME: [file('1.0.0', (f) => { f.cards[0].run[3] = '{nobody}'; return f; }), 'cards[0].run[3]'],
  };
  assert.deepEqual([...codes].sort(), Object.keys(wrong).sort());
  for (const [code, [content, at]] of Object.entries(wrong)) {
    const r = readExtension(typeof content === 'string' ? content : JSON.stringify(content));
    assert.deepEqual([r.code, r.at], [code, at]);
    const row = one(page({ offers: [{ id: 'x', source: '~/work/tools/bad.multica.json', problem: r }] }), '.mc-xp-refused');
    assert.equal(text(row), ['bad.multica.json ~/work/tools', extensionProblem(r, zh).text, at].filter(Boolean).join(' '));
    absent(one(row, '[data-mc]'), 'nothing to turn on');
  }
  assert.equal(extensionProblem({ code: 'DUPLICATE', at: 'key' }, zh).text, '和另一个扩展重复', 'two files with one key');
  assert.equal(extensionProblem({ code: 'toString', at: '' }, zh).text, general[0]);
  const odd = extensionProblem({ code: 'UNKNOWN_FIELD', at: 'cards[0].\u202e' + 'x'.repeat(200) + '\n' }, zh).at;
  assert.ok(odd.length <= 120 && !/[\u202e\n]/.test(odd), 'the place is one short line');
});

test('failed operations have their own words, which the panel says for the issue page too', () => {
  const codes = ['EXT_NEEDS', 'EXT_MISSING', 'EXT_UNSUPPORTED', 'EXT_FAILED', 'EXT_ANSWER', 'EXT_LARGE', 'EXT_FILE', 'EXT_FULL', 'EXT_NONE'];
  for (const lang of ['zh', 'en']) {
    const panel = new MulticaPanel({ root: doc.createElement('div'), lang });
    const general = panel.errorText('UNKNOWN');
    const said = codes.map((code) => panel.errorText(code));
    assert.equal(new Set(said).size, codes.length);
    assert.ok(!said.includes(general));
    assert.deepEqual(said, codes.map((code) => extensionErrors[code][lang === 'zh' ? 0 : 1]));
    assert.match(panel.errorText('RUN_UNCERTAIN'), /可能已经执行|may have run/);
    assert.equal(panel.errorText('EXT_SOMETHING_NEW'), general);
    assert.equal(panel.errorText('toString'), general);
  }
});

test('commands show as they run, with chips for values, issue fields, settings and what is asked', () => {
  const el = page({ items: [mine()] });
  const rows = all(el, '.mc-xp-it').map((r) => [text(one(r, 'b')), one(r, 'code').textContent]);
  assert.deepEqual(rows, [
    ['Plan', 'devtool plan get Plan'], ['Reviews', 'devtool mr list --search Plan'], ['Pipelines', 'devtool ci list --repo Repository --branch Branch'],
    ['Run pipeline', 'devtool ci run --branch Branch'], ['Deploy', 'devtool release create --title 标题 --env 运行时填'],
  ]);
  const chips = all(el, '.mc-xp-it .mc-xp-v').map((c) => [text(c), c.classList.contains('mc-xp-own') ? 'setting' : c.classList.contains('mc-xp-ask') ? 'asked' : 'issue']);
  assert.deepEqual(chips, [['Plan', 'issue'], ['Plan', 'issue'], ['Repository', 'setting'], ['Branch', 'issue'], ['Branch', 'issue'], ['标题', 'issue'], ['运行时填', 'asked']]);
  assert.equal(one(el, '.mc-xp-ask').getAttribute('title'), 'Environment');
  // More than one asked value: each names itself.
  const two = read(plainFile({ buttons: [{ key: 'new', name: 'New', run: ['note', 'new', '--kind={kind}', '{text}'], ask: { kind: { label: 'Kind' }, text: { label: 'Text' } } }] }));
  assert.deepEqual(all(page({ items: [notes({ ext: two })] }, {}, en), '.mc-xp-ask').map(text), ['asked: Kind', 'asked: Text']);
  assert.deepEqual(['issue.id', 'issue.key', 'issue.title', 'issue.url', 'issue.project'].map((name) => {
    const ext = read(plainFile({ cards: [{ key: 'x', name: 'X', run: ['multica', 'issue', 'get', `{${name}}`], show: { title: '{t}' } }] }));
    return text(one(page({ items: [notes({ ext })] }, {}, en), '.mc-xp-v'));
  }), ['Issue ID', 'Issue key', 'Title', 'Issue link', 'Project']);
});

test('an extension in full: list, switch, programs with their reach, settings and the file; empty parts are left out', () => {
  const el = page({ items: [mine(), notes({ on: false })] });
  assert.deepEqual(all(el, '[data-mc="extm-item"]').map((b) => [b.getAttribute('data-key'), text(b), b.getAttribute('aria-current')]),
    [['devtools', 'Dev tools 3 张卡片 · 2 个按钮', 'true'], ['notes', 'Notes 已关闭 · 1 张卡片', null]]);
  assert.equal(text(one(el, '.mc-xp-head')), 'Dev tools 1.2.0 · Platform');
  assert.equal(text(one(el, '.mc-xp-about')), 'Plans, reviews and pipelines');
  assert.deepEqual(sections(el), ['卡片 打开任务就查', '按钮 每次先确认', '程序 ?', 'Repository', '文件']);
  const sw = one(el, '[data-mc="extm-switch"]');
  assert.deepEqual(['role', 'aria-checked', 'aria-label'].map((a) => sw.getAttribute(a)), ['switch', 'true', '在当前连接启用']);
  assert.equal(text(one(el, '.mc-xp-prog')), 'devtool ~/.local/bin/devtool 已安装 只能连 gateway.example.test 只能读写 ~/.devtool');
  const field = one(el, '[data-field="extm-setting"]');
  assert.deepEqual(['data-key', 'value', 'placeholder', 'aria-required'].map((a) => field.getAttribute(a)), ['devtools/repo', 'team/app', 'team/app', 'true']);
  assert.equal(one(el, 'label').getAttribute('for'), field.id, 'the field has its name');
  assert.equal(text(all(el, '.mc-xp-sec').at(-1)), '文件 ~/work/devtools.multica.json');
  assert.equal(all(el, '.help-q').length, 1, 'the panel explains one thing at a time');
  assert.match(one(el, '.help-q').getAttribute('data-explain'), /沙箱.*~\/\.multica\/bin/);

  const small = page({ items: [notes()] }, {}, en);
  assert.deepEqual(sections(small), ['Cards Read when an issue opens', 'Programs ?', 'File']);
  assert.equal(text(one(small, '.mc-xp-prog')), 'notetool ~/.local/bin/notetool Installed No network', 'what it cannot do is said too');
  absent(one(small, '.mc-xp-about'));
  assert.deepEqual(sections(page({ items: [notes({ ext: read(plainFile({ programs: undefined, cards: [{ key: 'x', name: 'X', run: ['multica', 'issue', 'list'], show: { title: '{t}' } }] })) })] })),
    ['卡片 打开任务就查', '程序 ?', '文件']);
});

test('what is missing, a script, or not encrypted is said beside the program, and enabling stays possible', () => {
  const urls = [];
  const link = (url) => (url.startsWith('https:') ? urls.push(url) - 1 : -1);
  const gone = page({ offers: [{ ...offered(file()), programs: { devtool: { state: 'missing' } } }] }, { offer: '~/.multica/extensions/devtools.multica.json' }, zh, { link });
  assert.match(text(one(gone, '.mc-xp-prog')), /^devtool 没找到 安装说明 重新找 只能连/);
  assert.equal(one(gone, '[data-mc="external"]').getAttribute('data-i'), '0');
  assert.deepEqual(urls, ['https://docs.example.test/devtool']);
  assert.ok(one(gone, '[data-mc="extm-refresh"]'));
  assert.ok(!one(gone, '[data-mc="extm-approve"]').hasAttribute('disabled'));
  const plainHelp = page({ items: [mine({ programs: { devtool: { state: 'missing' } } })] }, {}, zh, { link: () => -1 });
  absent(one(plainHelp, '[data-mc="external"]'));
  assert.match(text(one(plainHelp, '.mc-xp-prog')), /没找到 https:\/\/docs\.example\.test\/devtool 重新找/, 'an address the panel does not open can be copied');
  assert.match(text(one(page({ items: [mine({ programs: { devtool: { state: 'unsupported', location: '~/.local/bin/devtool' } } })] }), '.mc-xp-prog')), /^devtool ~\/\.local\/bin\/devtool 这里不能运行，可能是脚本 只能连/);
  assert.match(text(one(page({ items: [mine({ programs: null })] }), '.mc-xp-prog')), /^devtool 只能连/, 'nothing is claimed before anybody looked');

  const open = read(file('1.0.0', (f) => { f.programs.dev.hosts = ['http://old.example.test', 'gateway.example.test:8443', 'http://plain.example.test:8080']; return f; }));
  assert.deepEqual(all(page({ items: [mine({ ext: open })] }, {}, en), '.mc-xp-host').map(text),
    ['http://old.example.test not encrypted', 'gateway.example.test:8443', 'http://plain.example.test:8080 not encrypted']);
});

test('a file before it is added: what runs, when, with what of the issue, which settings, and nothing is on yet', () => {
  const el = page({ items: [notes()], offers: [offered(file())] }, { offer: '~/.multica/extensions/devtools.multica.json' });
  assert.deepEqual(sections(el), ['会运行 ?', '自动查 打开任务时', '点了才运行 每次先确认', '交给它的 任务里的内容', '要填的设置 启用后填']);
  assert.deepEqual(all(all(el, '.mc-xp-sec')[3], '.mc-xp-v').map(text), ['Plan', 'Branch', '标题'], 'every value and issue field the commands use, no other');
  assert.deepEqual(extensionHanded(read(file())), [{ name: 'req', label: 'Plan', kind: 'value' }, { name: 'branch', label: 'Branch', kind: 'value' }, { name: 'issue.title', label: '', kind: 'issue' }]);
  assert.deepEqual(all(all(el, '.mc-xp-sec')[4], '.mc-xp-v').map(text), ['Repository']);
  assert.equal(text(one(el, '.mc-xp-foot')), '~/.multica/extensions/devtools.multica.json 取消 启用');
  absent(one(el, '[data-mc="extm-item"]'), 'the decision has the page for itself');
  absent(one(el, '[data-mc="extm-switch"]'));
  const optional = read(plainFile({ settings: { a: { label: 'Space' }, b: { label: 'Language', optional: true } } }));
  const offer = { id: 'n', source: 'n', ext: optional, programs: null };
  assert.deepEqual(all(page({ offers: [offer] }, { offer: 'n' }, en), '.mc-xp-own').map(text), ['Space', 'Language (optional)']);
  assert.deepEqual(sections(page({ offers: [offered(plainFile(), 'n', null)] }, { offer: 'n' })), ['会运行 ?', '自动查 打开任务时']);
});

test('the preview: made-up rows in the words and forms of the file, read the way a real answer is', () => {
  const ext = read(file());
  const [plan, reviews, pipes] = ext.cards.map((card) => extensionSample(ext, card, en, NOW));
  assert.deepEqual(plan.map((r) => [r.status, r.tone, r.key, r.note]), [['active', 'run', 'DEV-10482', 'sample · ' + dayText(NOW + 3 * 864e5)]], 'a single record; the number has the form the value looks for');
  assert.deepEqual(reviews.map((r) => [r.status, r.tone, r.key, r.title]), [['opened', 'wait', '!318', 'Sample Reviews 1'], ['merged', 'done', '!309', 'Sample Reviews 2']]);
  assert.deepEqual(pipes.map((r) => [r.status, r.tone, r.key, r.time]), [['failed', 'bad', '#4823', new Date(NOW - 60000).toISOString()]]);
  const el = page({ offers: [offered(file())] }, { offer: '~/.multica/extensions/devtools.multica.json' }, en);
  const paper = one(el, '.mc-xp-paper');
  assert.ok(paper.hasAttribute('inert'), 'made-up content is not read out, clicked or reached by Tab');
  assert.equal(text(one(el, '.mc-xp-side')), `Preview · made-up rows Dev tools Plan active DEV-10482 sample · ${dayText(NOW + 3 * 864e5)} Reviews opened !318 Sample Reviews 1 merged !309 Sample Reviews 2 ` +
    'Pipelines failed #4823 1 min ago Show all 12 Run pipeline Deploy');
  assert.deepEqual(all(paper, '.mc-x-dot').map((x) => x.className), ['mc-x-dot mc-x-run', 'mc-x-dot mc-x-wait', 'mc-x-dot mc-x-done', 'mc-x-dot mc-x-bad']);
  absent(one(paper, '[data-mc="ext-link"]'), 'a made-up row leads nowhere');
  const single = plainFile({ cards: [{ key: 'a', name: 'A', run: ['note', 'a'], show: { title: '{t}', note: '{n}' }, rows: 1 }] });
  assert.equal(text(one(page({ offers: [offered(single, 'n')] }, { offer: 'n' }, en), '.mc-x-card')), 'A Sample A sample', 'a record is alone');
  // The same markup as on an issue that has these rows.
  const entries = new Map(ext.cards.map((card, i) => ['devtools/' + card.key, { rows: [plan, reviews, pipes][i], total: i === 2 ? 12 : [plan, reviews, pipes][i].length, at: 0 }]));
  const issuePart = mcxMarkup(mcxParts({ key: 'devtools', name: 'Dev tools', asks: [], kept: [], settings: [], cards: ext.cards.map((x) => ({ ...x, missing: [] })), buttons: ext.buttons.map((x) => ({ ...x, missing: [] })) },
    { entries, drafts: new Map(), wrong: new Map(), editing: '', run: null, unsure: new Set() }, { t: en, lang: 'en', now: NOW, off: false, wait: false }));
  assert.ok(paper.innerHTML === dom(issuePart).innerHTML);
  // A state the file only colours shows its dot, one it names anew shows that word.
  const named = read(plainFile({ cards: [{ key: 'a', name: 'A', run: ['note', 'a'], show: { list: '', status: '{state}', key: '{id}' }, tones: { done: { merged: '' }, bad: { failed: 'Broken' } } }] }));
  const rows = all(page({ offers: [offered(plainFile(), 'n', null)].map((x) => ({ ...x, ext: named })) }, { offer: 'n' }, en), '.mc-x-row');
  assert.deepEqual(rows.map(text), ['10482', 'Broken 10473', '10464']);
  assert.equal(rows[0].querySelector('.mc-x-dot').className, 'mc-x-dot mc-x-done');
  // No states, no list, odd paths: still a row, and nothing outside the made-up answer is touched.
  const odd = read(plainFile({ cards: [
    { key: 'a', name: 'A', run: ['note', 'a'], show: { title: '{__proto__.x} {deep.__proto__.y}', status: '{deep.constructor.prototype.z}', key: '{a}', note: '{a.b}' }, rows: 5 },
    { key: 'b', name: 'B', run: ['note', 'b'], show: { list: '__proto__.rows', status: '{state}' }, rows: 5 }] }));
  const [a, b] = odd.cards.map((card) => extensionSample(odd, card, zh, NOW));
  assert.equal(a[0].title, '示例A 示例A');
  assert.deepEqual(b.map((r) => r.status), ['状态', '状态', '状态'], 'at most three rows');
  assert.equal({}.x, undefined);
  assert.equal({}.y, undefined);
  assert.equal({}.z, undefined);
  assert.equal({}.rows, undefined);
});

test('an update lists what changes, new reach first, and tells an unchanged command from a changed one', () => {
  const before = read(file());
  const after = read(file('1.3.0', (f) => {
    f.programs.dev.hosts = ['http://plain.example.test'];
    f.programs.extra = { command: 'other', folder: '~/.other' };
    f.settings.team = { label: 'Team' };
    f.values.unused.label = 'Still unused';
    f.cards[0].rows = 2;
    f.cards[2].run.push('--limit', '5');
    f.cards.push({ key: 'rel', name: 'Releases', run: ['extra', 'list'], show: { list: '', title: '{t}' } });
    f.buttons.shift();
    return f;
  }));
  const offer = { id: 'u', version: '1.3.0', changes: extensionChanges(before, after), ext: after };
  const el = page({ items: [mine({ offer })] });
  assert.equal(text(one(el, '.mc-xp-up b')), '有新版本 1.3.0');
  assert.deepEqual(all(el, '.mc-xp-diff li').map((li) => [text(one(li, 'em')), text(one(li, 'b')), li.children.at(-1).textContent]), [
    ['新增', '会运行的程序', 'other'], ['新增', '能连的地址', 'http://plain.example.test未加密'], ['新增', '能读写的文件夹', '~/.other'],
    ['移除', '能连的地址', 'gateway.example.test'], ['改动', 'Plan', '命令没变'], ['改动', 'Pipelines', 'devtool ci list --repo Repository --branch Branch --limit 5'],
    ['新增', 'Releases', 'other list'], ['移除', 'Run pipeline', 'devtool ci run --branch Branch'], ['改动', 'Still unused', '从任务里找的内容'], ['新增', 'Team', '设置'],
  ]);
  assert.ok(one(el, '[data-mc="extm-update"]') && one(el, '[data-mc="extm-later"]'));
  assert.equal(one(el, '.mc-xp-new').getAttribute('aria-label'), '有新版本', 'the list says what waits');
  assert.equal(extensionWaits(mine({ offer }), en), 'New version');
  assert.equal(extensionWaits(mine({ settings: {} }), en), 'A setting is empty');
  assert.equal(extensionWaits(mine({ settings: {}, on: false }), en), '', 'one that is off needs nothing yet');
  assert.equal(extensionWaits(mine({ ext: read(file('1.2.0', (f) => { f.settings.team = { label: 'Team', optional: true }; return f; })) }), en), '', 'an optional one may stay empty');
  assert.equal(text(one(el, '.mc-xp-head small')), '1.2.0 · Platform', 'the approved version stays in use');
  const kept = extensionReachFirst(offer.changes);
  assert.equal(kept.length, offer.changes.length);
  // Another address for the instructions of a program lets it reach nothing new.
  const moved = read(file('1.3.0', (f) => {
    f.programs.dev.help = 'https://docs.example.test/new';
    f.programs.dev.hosts.push('more.example.test');
    return f;
  }));
  assert.deepEqual(all(page({ items: [mine({ offer: { ...offer, changes: extensionChanges(before, moved), ext: moved } })] }), '.mc-xp-diff li').map(text),
    ['新增 能连的地址 more.example.test', '改动 会运行的程序 devtool 安装说明换了地址']);
  // What goes is shown as it was approved, also when its program goes with it.
  const less = read(plainFile({ version: '0.2.0' }));
  const more = read(plainFile({ programs: { note: { command: 'notetool' }, old: { command: 'oldtool' } }, cards: [...plainFile().cards, { key: 'old', name: 'Old', run: ['old', 'list'], show: { title: '{t}' } }] }));
  assert.deepEqual(all(page({ items: [notes({ ext: more, offer: { id: 'v', version: '0.2.0', changes: extensionChanges(more, less), ext: less } })] }), '.mc-xp-diff li').map(text),
    ['移除 会运行的程序 oldtool', '移除 Old oldtool list']);
  const title = (version, t = zh) => text(one(page({ items: [mine({ offer: { ...offer, version, changes: [] } })] }, {}, t), '.mc-xp-up'));
  assert.match(title('1.2.0'), /^文件有改动 .*命令、地址和文件夹都没变$/);
  assert.match(title('1.10.0'), /^有新版本 1\.10\.0/);
  assert.match(title('1.1.9'), /^文件换成了 1\.1\.9/);
  assert.match(title('1.1.9', en), /^The file is now 1\.1\.9/);
});

test('the tab before anything is added: where files go, the files found, loading and failure', () => {
  const empty = page({});
  assert.equal(text(empty), '还没有扩展 ? 把 *.multica.json 放进 ~/.multica/extensions 选文件夹 重新找');
  assert.equal(one(empty, '[data-mc="extm-copy"]').getAttribute('data-copy'), '~/.multica/extensions');
  assert.equal(parts({}).bar, '', 'the page has the button already');
  assert.equal(parts({}).count, '');
  const found = page({ offers: [offered(file()), refused('NOT_JSON', '')] }, {}, en);
  assert.deepEqual(all(found, '.mc-xp-file').map(text), ['Dev tools 1.2.0 · Platform ~/.multica/extensions/devtools.multica.json', 'bad.multica.json Not valid JSON']);
  absent(one(found, '.mc-xp-list'));
  const beside = parts({ items: [mine()], offers: [offered(plainFile()), refused('HOST', 'x')] });
  assert.equal(beside.count, 1);
  assert.equal(text(dom(beside.bar)), '添加扩展 1', 'usable files only');
  assert.equal(one(dom(beside.bar), 'button').getAttribute('aria-label'), '添加扩展，找到 1 个');
  assert.equal(parts({ items: [mine()] }, { adding: true }).bar, '');
  assert.equal(one(page(null), '[role="status"]').textContent, '正在读取扩展…');
  assert.equal(text(page(null, { error: 'No access.' }, en)), 'Extensions not loaded No access. Retry');
  // The file of an added extension was edited and has a mistake: the approved copy stays, and says so.
  const edited = page({ items: [mine()], offers: [refused('UNKNOWN_FIELD', 'cards[0].rowz', '~/work/devtools.multica.json')] });
  assert.equal(text(all(edited, '.mc-xp-sec').at(-1)), '文件 ~/work/devtools.multica.json 改过，但读不了：有不认识的字段 cards[0].rowz');
  // One this version cannot read any more is kept and can still be removed.
  const old = page({ items: [unreadable()] });
  assert.equal(text(old), 'devtools 已关闭 · 读不了 devtools 这个版本读不了它：有不认识的字段 cards[0].colour 文件 ~/work/devtools.multica.json');
  assert.ok(one(old, '[data-mc="extm-more"]') && !one(old, '[data-mc="extm-switch"]'));
});

test('nothing a file says becomes markup or an action', () => {
  const evil = '<img src=x onerror=1>';
  const bold = '"><b data-mc="evil">';
  const ext = read(plainFile({
    name: evil, author: bold, about: evil + bold, programs: { note: { command: 'notetool', help: 'https://docs.example.test/?a="><b>' } },
    settings: { s: { label: evil, example: bold } }, values: { v: { label: evil, find: ['branch'] } },
    cards: [{ key: 'a', name: evil, run: ['note', 'a', evil, '{v}', '{s}', bold], show: { list: '', status: '{s}', key: evil + '{k}', title: '{t}', note: bold + '{n}' }, tones: { run: [evil] } }],
    buttons: [{ key: 'b', name: evil, run: ['note', 'b', '{q}'], ask: { q: { label: bold } } }],
  }));
  const item = notes({ ext, settings: { s: bold }, source: '~/' + evil + '.multica.json', programs: { notetool: { state: 'missing', location: evil } } });
  const offer = { id: evil, source: item.source, ext, programs: item.programs };
  for (const el of [
    page({ items: [{ ...item, offer: { id: 'u', version: evil, ext, changes: [{ change: 'added', what: 'host', name: evil }, { change: 'added', what: 'card', name: evil, item: ext.cards[0] }, { change: 'odd', what: 'odd', name: evil }] } }] }),
    page({ offers: [offer] }, { offer: item.source }), page({ offers: [offer] }, { offer: item.source }, en), page({ offers: [offer, refused(evil, evil, evil)] }),
    page(null, { error: evil }), page({ items: [unreadable({ key: 'x', source: evil, problem: { code: evil, at: evil } })] }),
  ]) {
    absent(one(el, 'img'));
    absent(one(el, '[data-mc="evil"]'));
    assert.ok(all(el, '[onerror]').length === 0);
    assert.ok(el.textContent.includes(evil), 'shown as text');
  }
});

test('the command page takes the third tab with or without a scan, and shows it alone for a CLI that cannot be scanned', () => {
  const third = { count: 2, bar: '<i class="own-bar"></i>', body: '<i class="own-body"></i>' };
  const tabs = (el) => all(el, '[data-mc="cli-tab"]').map((b) => [b.getAttribute('data-tab'), b.getAttribute('aria-pressed'), text(b)]);
  const options = (more = {}) => ({ extensions: third, scannable: true, connection: { profile: 'island', workspace: 'Coast' }, search: () => '<i class="own-search"></i>', ...more });
  const before = dom(cliPageHtml(null, { tab: 'extensions' }, zh, options()));
  assert.deepEqual(tabs(before), [['features', 'false', '功能'], ['commands', 'false', '命令'], ['extensions', 'true', '扩展 2']]);
  assert.ok(one(before, '.own-bar') && one(before, '.own-body') && !one(before, '[data-mc="cli-rescan"]'));
  const waiting = dom(cliPageHtml(null, { tab: 'features' }, zh, options()));
  assert.ok(one(waiting, '[data-mc="cli-rescan"]') && !one(waiting, '.own-body') && !one(waiting, '.own-bar'));
  const after = dom(cliPageHtml(scan, { tab: 'extensions', query: 'x' }, zh, options({ extensions: { ...third, count: '' } })));
  assert.deepEqual(tabs(after).map((x) => x[2]), ['功能 0/0', '命令 1', '扩展']);
  // The window's bar has what belongs to the tab: here the extensions' own control, on the others the search.
  const bar = (tab) => dom(cliBarHtml(scan, { tab }, zh, options()));
  assert.deepEqual(['extensions', 'features'].map((tab) => [!!one(bar(tab), '.own-bar'), !!one(bar(tab), '.own-search'), tabs(bar(tab)).length]), [[true, false, 3], [false, true, 3]]);
  const alone = dom(cliPageHtml(null, { tab: 'features' }, zh, options({ scannable: false })));
  assert.deepEqual(tabs(alone), [['extensions', 'true', '扩展 2']]);
  assert.ok(one(alone, '.own-body'));
});

test('the style sheet is part of the build, takes the colours of the page and stacks in a narrow window', () => {
  const css = fs.readFileSync(new URL('../../../src/multica/extensions/page.css', import.meta.url), 'utf8');
  assert.ok(styles().includes(css));
  assert.deepEqual([...css.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0]), ['#fff'], 'but for the knob of the switch');
  for (const token of css.match(/var\(--[\w-]+/g)) assert.match(token, /var\(--(co|cli)-/, token);
  assert.match(css, /@container cli \(width < 720px\)[^@]*\.mc-xp \{ display: flex; flex-direction: column; \}/);
  // Every class the markup uses is drawn, and nothing is drawn that the markup never has.
  const markup = fs.readFileSync(new URL('../../../src/multica/extensions/page.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../../../src/multica/extensions/manage.js', import.meta.url), 'utf8');
  const drawn = new Set([...css.matchAll(/\.(mc-xp(?:-[\w]+)*)/g)].map((m) => m[1]));
  for (const name of drawn) if (!/^mc-xp-(dot-\w+|added|changed|removed)$/.test(name)) assert.ok(new RegExp(name + '(?![\\w-])').test(markup), name);
  for (const [, name] of markup.matchAll(/class="(mc-xp(?:-\w+)*)/g)) assert.ok(drawn.has(name) || ['mc-xp-it'].includes(name), name);
});

// ── In the panel ─────────────────────────────────────────────────────────────────────────────────

const caps = { list: true, get: true, comments: true, directory: false, cliScan: true, cliRun: true };
const connection = { id: 'a', name: 'Island', workspace: 'Coast', user: 'Lee', api: 'https://api.test', web: 'https://board.test', profile: 'island', capabilities: caps };
const issue = { id: 'i', key: 'DEMO-2', title: 'Round hikes', mine: true, project: 'Web', status: 'todo', priority: 'high' };
const scan = { version: '2.6.1', fingerprint: 'f'.repeat(64), scannedAt: 1, partial: false, nodes: [{ path: 'doctor', summary: 'Look at this computer', leaf: true, kind: 'read' }], features: [] };

// The service as the contract has it: every operation answers with the whole list.
function shelf(items = [], offers = []) {
  const s = { items, offers, fail: {}, wait: {} };
  const list = () => ({ ok: true, items: structuredClone(s.items), offers: structuredClone(s.offers) });
  s.answer = async (op, p) => {
    if (s.wait[op]) await s.wait[op];
    if (s.fail[op]) return { ok: false, error: s.fail[op] };
    const item = s.items.find((x) => x.key === p.key);
    if (op === 'extensionAdd') {
      const update = s.items.find((x) => x.offer?.id === p.offer), offer = s.offers.find((x) => x.id === p.offer);
      if (update) { update.ext = update.offer.ext; delete update.offer; }
      else if (offer) {
        s.offers = s.offers.filter((x) => x !== offer);
        s.items.push({ key: offer.ext.key, on: true, ext: offer.ext, source: offer.source, settings: {}, programs: null });
      } else return { ok: false, error: 'EXT_FILE' };
    }
    if (op === 'extensionLater') delete s.items.find((x) => x.offer?.id === p.offer).offer;
    if (op === 'extensionSwitch') item.on = p.on;
    if (op === 'extensionRemove') s.items = s.items.filter((x) => x !== item);
    if (op === 'extensionSettings') item.settings = Object.fromEntries(Object.entries(p.values).filter(([, v]) => v));
    if (op === 'extensionPick' && s.pick) s.pick();
    return list();
  };
  return s;
}

async function mount({ items = [], offers = [], routes: extra = {}, capabilities = caps, service = shelf(items, offers), ...options } = {}) {
  const ui = openPage();
  const requests = [];
  const routes = service.whole ? extra : {
    state: { enabled: true, active: 'a', connections: [{ ...connection, capabilities }], bindings: [], areas: [] }, list: { items: [issue] },
    detail: { issue: { ...issue, body: 'Details' } }, cliScan: scan, ...extra,
  };
  const { root, panel } = framed(ui.doc, { request: async (op, p) => {
    requests.push([op, structuredClone(p)]);
    const route = routes[op];
    if (typeof route === 'function') return route(p);
    if (route) return { ok: true, ...route };
    return service.whole || op.startsWith('extension') ? service.answer(op, p) : { ok: false, error: 'UNSUPPORTED' };
  }, ...options });
  const find = (s) => root.querySelector(s);
  const btn = (name, key) => find(`[data-mc="${name}"]` + (key === undefined ? '' : typeof key === 'number' ? `[data-i="${key}"]` : `[data-key="${key}"]`));
  const tap = async (name, key) => {
    const el = btn(name, key);
    assert.ok(el, `missing ${name} ${key ?? ''}`);
    ui.click(el);
    await next();
    await next();
  };
  const field = (at) => find(`[data-field="extm-setting"][data-key="${at}"]`);
  const type = (at, value) => {
    const el = field(at);
    el.focus();
    el.select();
    ui.put(el, value);
    return el;
  };
  await panel.open();
  await next();
  const ops = (name) => requests.filter(([op]) => (name ? op === name : op.startsWith('extension'))).map(([op, p]) => (name ? p : op));
  const open = async () => { await tap('more'); await tap('extm-open'); };
  return { ...ui, root, panel, service, requests, routes, find, btn, tap, field, type, ops, open, at: () => ui.doc.activeElement };
}

test('the ⋯ menu opens the tab before any scan; it asks for the files and programs at once, and only the other tabs scan', async () => {
  const ui = await mount({ items: [mine()] });
  await ui.tap('more');
  assert.deepEqual([...ui.root.querySelectorAll('.mc-pop [role="menuitem"]')].map((el) => [el.dataset.mc, text(el)]).slice(0, 2), [['cli', '命令行'], ['extm-open', '扩展']]);
  await ui.tap('extm-open');
  assert.equal(ui.panel.page, 'cli');
  assert.deepEqual(ui.requests.slice(2), [['extensions', { connectionId: 'a', check: true }]]);
  assert.equal(text(ui.find('.mc-xp-name')), 'Dev tools');
  assert.deepEqual([ui.at().dataset.mc, ui.at().dataset.tab], ['cli-tab', 'extensions'], 'focus is on the tab, as for the others');
  await ui.tap('cli-tab');
  assert.deepEqual(ui.requests.at(-1), ['cliScan', { connectionId: 'a' }], 'the first look at another tab scans');
  assert.ok(ui.find('[data-field="cli-query"]'));
  const third = () => ui.click(ui.find('[data-mc="cli-tab"][data-tab="extensions"]'));
  third();
  await next();
  assert.equal(ui.ops('extensions').length, 2, 'opening it asks again');
  assert.equal(text(ui.find('.mc-xp-name')), 'Dev tools');
  await ui.tap('cli-tab');
  assert.equal(ui.ops('cliScan').length, 1);
  await ui.tap('more');
  await ui.tap('cli');
  assert.equal(ui.panel.cli.view.tab, 'features', 'the entry of the command page opens its own tabs');
  assert.deepEqual([ui.at().dataset.mc, ui.at().dataset.tab], ['cli-tab', 'features']);
  await ui.open();
  assert.deepEqual([ui.at().dataset.mc, ui.at().dataset.tab], ['cli-tab', 'extensions'], 'beside a scanned header too');
  ui.panel.close();
});

test('a stopped first scan is not started again by moving between the tabs', async () => {
  let finish;
  const ui = await mount({ routes: { cliScan: () => new Promise((resolve) => { finish = resolve; }) }, invalidateRead() {} });
  await ui.open();
  await ui.tap('cli-tab');
  assert.equal(ui.panel.back(), true);
  finish({ ok: false, error: 'STALE' });
  await next();
  ui.click(ui.find('[data-mc="cli-tab"][data-tab="commands"]'));
  await next();
  assert.equal(ui.ops('cliScan').length, 1);
  assert.ok(ui.btn('cli-rescan'), 'it waits for the button');
  ui.panel.close();
});

test('without a scannable CLI the menu and the page have extensions alone, and without a connection there are none', async () => {
  const ui = await mount({ capabilities: { ...caps, cliScan: false }, items: [mine()] });
  await ui.tap('more');
  absent(ui.btn('cli'));
  await ui.tap('extm-open');
  assert.deepEqual([...ui.root.querySelectorAll('.mc-bar [data-mc="cli-tab"]')].map((el) => el.dataset.tab), ['extensions']);
  assert.ok(ui.find('.mc-xp-name'));
  ui.panel.close();
  const none = await mount({ routes: { state: { enabled: true, active: '', connections: [], bindings: [] } } });
  await none.tap('more');
  absent(none.btn('extm-open'));
  none.panel.openExtensions('devtools');
  assert.equal(none.panel.page, 'issues');
  assert.deepEqual(none.ops(), []);
  none.panel.close();
});

test('where the system has no extensions the tab says so and offers nothing', async () => {
  const ui = await mount({ routes: { extensions: { items: [], offers: [], absent: true } } });
  await ui.open();
  assert.match(text(ui.root), /扩展还不能在 Windows 上用.*Windows 没有沙箱/);
  assert.deepEqual([ui.find('[data-mc^="extm-"]') === null, ui.ops()], [true, ['extensions']]);
  ui.panel.close();
});

test('openExtensions shows the named extension at its name or at the setting it lacks, from an open issue and back to it', async () => {
  const ui = await mount({ items: [mine(), notes()] });
  await ui.tap('detail', 0);
  ui.panel.openExtensions('notes');
  await next();
  assert.equal(text(ui.find('.mc-xp-name')), 'Notes');
  same(ui.at(), ui.find('.mc-xp-name'), 'the list came later, the name still gets focus');
  assert.ok(ui.doc.scrolled.includes(ui.btn('extm-item', 'notes')), 'its line in a long list is in sight');
  assert.equal(ui.panel.back(), true);
  assert.equal(ui.panel.page, 'issues');
  assert.equal(text(ui.find('.mc-detail .mc-title')), 'Round hikes');
  ui.panel.openExtensions('devtools');
  same(ui.at(), ui.find('.mc-xp-name'), 'known already: at once');
  assert.equal(text(ui.at()), 'Dev tools');
  await next();
  ui.service.items[0].settings = {};
  await ui.panel.extensionTab.read();
  ui.panel.openExtensions('devtools');
  same(ui.at(), ui.field('devtools/repo'));
  assert.ok(ui.doc.scrolled.includes(ui.at()), 'in sight, wherever the page was');
  await next();
  ui.panel.openExtensions('gone');
  await next();
  assert.equal(text(ui.find('.mc-xp-name')), 'Dev tools', 'one that is not there leaves the first on show');
  const more = (key) => ui.service.items.push(notes({ key, ext: read(plainFile({ key, name: key })) }));
  more('gone');
  ui.service.items[0].offer = { id: 'u', version: '1.3.0', changes: [], ext: read(file('1.3.0')) };
  await ui.panel.extensionTab.read();
  assert.equal(text(ui.find('.mc-xp-name')), 'Dev tools', 'and comes later without taking its place');
  assert.ok(ui.find('.mc-xp-up'));
  more('late');
  ui.panel.openExtensions('late');
  await next();
  assert.equal(text(ui.find('.mc-xp-name')), 'late', 'one that the list did not have yet');
  absent(ui.find('.co-feedback'), 'nothing that was to be decided on has changed');
  ui.panel.close();
});

test('clicks in the tab do not wait for a read in the background', async () => {
  let finish;
  const ui = await mount({ items: [mine(), notes()], routes: {
    detail: (p) => (p.discussion ? new Promise((resolve) => { finish = resolve; }) : { ok: true, issue: { ...issue, body: 'Details' }, deferred: true }) } });
  ui.click(ui.btn('detail', 0));
  await next();
  await next();
  assert.equal(ui.panel.busy?.op, 'discussion');
  ui.panel.openExtensions();
  await next();
  await ui.tap('extm-item', 'notes');
  assert.equal(text(ui.find('.mc-xp-name')), 'Notes');
  await ui.tap('extm-switch');
  assert.deepEqual(ui.ops('extensionSwitch'), [{ connectionId: 'a', key: 'notes', on: false }]);
  assert.equal(ui.btn('extm-switch').getAttribute('aria-checked'), 'false');
  assert.equal(ui.panel.busy?.op, 'discussion', 'the read goes on');
  finish({ ok: true, issue, comments: [] });
  await next();
  assert.equal(ui.panel.page, 'cli');
  assert.equal(text(ui.find('.mc-xp-name')), 'Notes');
  ui.panel.close();
});

test('a found file is looked at first and added only on 启用; focus goes to the setting it needs, which saves when left', async () => {
  const ui = await mount({ offers: [offered(file()), refused('NOT_JSON', '')] });
  await ui.open();
  await ui.tap('extm-offer', 0);
  same(ui.at(), ui.find('.mc-xp-name'));
  assert.ok(ui.find('.mc-xp-paper'));
  assert.deepEqual(ui.ops(), ['extensions'], 'looking at it asks for nothing');
  await ui.tap('extm-cancel');
  same(ui.at(), ui.btn('extm-offer', 0), 'back at its line');
  await ui.tap('extm-offer', 0);
  assert.equal(ui.panel.back(), true, 'Esc does the same');
  same(ui.at(), ui.btn('extm-offer', 0));
  assert.deepEqual(ui.ops(), ['extensions']);
  await ui.tap('extm-offer', 0);
  await ui.tap('extm-approve');
  assert.deepEqual(ui.ops('extensionAdd'), [{ connectionId: 'a', offer: 'offer ~/.multica/extensions/devtools.multica.json1.2.0' }]);
  assert.equal(text(ui.find('.mc-xp-name')), 'Dev tools');
  same(ui.at(), ui.field('devtools/repo'));
  assert.ok(ui.doc.scrolled.includes(ui.at()), 'in sight below all its commands');
  assert.match(ui.root.textContent, /已启用，还要填「Repository」。/);
  assert.match(text(ui.find('.mc-xp-prog')), /已安装/, 'what was found of the program is still known');
  assert.ok(!ui.find('.mc-xp-new').hidden, 'the setting waits for the owner');
  assert.equal(text(ui.find('.mc-xp-said')), '必填');

  const field = ui.type('devtools/repo', ' team/web ');
  assert.equal(ui.ops('extensionSettings').length, 0, 'not while typing');
  assert.equal(text(ui.find('.mc-xp-said')), '');
  ui.fire(field, 'change');
  await next();
  await next();
  assert.deepEqual(ui.ops('extensionSettings'), [{ connectionId: 'a', key: 'devtools', values: { repo: 'team/web' } }]);
  assert.equal(text(ui.find('.mc-xp-said')), '已保存');
  same(ui.field('devtools/repo'), field, 'the field was not taken away under the pointer');
  assert.ok(ui.find('.mc-xp-new').hidden, 'nothing waits any more');
  ui.fire(field, 'change');
  await next();
  assert.equal(ui.ops('extensionSettings').length, 1, 'nothing new, nothing sent');
  ui.panel.close();
});

test('an added extension without settings gets focus on its name; one control takes one press', async () => {
  let go;
  const ui = await mount({ items: [mine()], offers: [offered(plainFile(), undefined, { notetool: { state: 'missing' } })] });
  await ui.open();
  await ui.tap('extm-add');
  same(ui.at(), ui.btn('extm-offer', 0), 'the files found are offered at once');
  assert.ok(ui.btn('extm-folder') && !ui.btn('extm-add'));
  await ui.tap('extm-offer', 0);
  ui.service.wait.extensionAdd = new Promise((resolve) => { go = resolve; });
  await ui.tap('extm-approve');
  await ui.tap('extm-approve');
  assert.equal(ui.btn('extm-approve').getAttribute('aria-disabled'), 'true');
  go();
  await next();
  await next();
  assert.equal(ui.ops('extensionAdd').length, 1);
  same(ui.at(), ui.find('.mc-xp-name'));
  assert.equal(text(ui.at()), 'Notes');
  assert.match(ui.root.textContent, /已启用，打开任务就能看到。/);
  assert.equal(ui.btn('extm-item', 'notes').getAttribute('aria-current'), 'true');
  assert.match(text(ui.find('.mc-xp-prog')), /没找到/, 'added all the same');
  ui.panel.close();
});

test('an update is taken or put off; both end at the name, and the dot goes', async () => {
  const newer = read(file('1.3.0', (f) => { f.programs.dev.hosts.push('release.example.test'); return f; }));
  const offer = () => ({ id: 'u1', version: '1.3.0', changes: extensionChanges(read(file()), newer), ext: newer });
  const ui = await mount({ items: [notes(), mine({ offer: offer() })] });
  await ui.open();
  assert.equal(text(ui.find('.mc-xp-name')), 'Dev tools', 'the one that waits is shown first');
  assert.equal(ui.btn('extm-item', 'devtools').querySelector('.mc-xp-new').getAttribute('aria-label'), '有新版本');
  await ui.tap('extm-update');
  assert.deepEqual(ui.ops('extensionAdd'), [{ connectionId: 'a', offer: 'u1' }]);
  same(ui.at(), ui.find('.mc-xp-name'));
  assert.match(ui.root.textContent, /已更新到 1\.3\.0。/);
  assert.match(text(ui.find('.mc-xp-prog')), /release\.example\.test/);
  absent(ui.find('.mc-xp-up'));
  assert.ok(ui.btn('extm-item', 'devtools').querySelector('.mc-xp-new').hidden);
  ui.service.items[1] = mine({ offer: offer() });
  await ui.open();
  await ui.tap('extm-later');
  assert.deepEqual(ui.ops('extensionLater'), [{ connectionId: 'a', offer: 'u1' }]);
  absent(ui.find('.mc-xp-up'));
  same(ui.at(), ui.find('.mc-xp-name'));
  assert.match(text(ui.find('.mc-xp-head')), /1\.2\.0/);
  ui.panel.close();
});

test('an update that brings a program looks for it, and what was said stays while the page is drawn again', async () => {
  const more = read(file('2.0.0', (f) => { f.programs.extra = { command: 'other' }; f.cards[1].run = ['extra', 'list']; return f; }));
  const ui = await mount({ items: [mine({ offer: { id: 'u', version: '2.0.0', changes: [], ext: more } })] });
  await ui.open();
  ui.routes.extensions = () => { ui.service.items[0].programs = { ...ok, other: { state: 'missing' } }; return ui.service.answer('extensions', {}); };
  await ui.tap('extm-update');
  await next();
  assert.equal(ui.ops('extensions').length, 2);
  assert.match(text(ui.root.querySelectorAll('.mc-xp-prog')[1]), /^other 没找到/);
  assert.match(ui.root.textContent, /已更新到 2\.0\.0。/);
  same(ui.at(), ui.find('.mc-xp-name'));
  ui.panel.close();
});

test('a list that comes while a menu is open leaves the menu alone, and one that brings nothing new leaves the page alone', async () => {
  const later = [];
  const helped = read(plainFile({ programs: { note: { command: 'notetool', help: 'https://docs.example.test/notes' } } }));
  const ui = await mount({ items: [mine(), notes({ ext: helped, programs: { notetool: { state: 'missing' } } })] });
  await ui.open();
  ui.routes.extensions = () => new Promise((resolve) => { later.push(resolve); });
  await ui.open();
  const line = ui.btn('extm-item', 'notes');
  later[0](await ui.service.answer('extensions', {}));
  await next();
  same(ui.btn('extm-item', 'notes'), line, 'the same elements');
  await ui.open();
  await ui.tap('extm-more');
  ui.service.items[1].on = false;
  later[1](await ui.service.answer('extensions', {}));
  await next();
  assert.ok(ui.btn('extm-remove-ask'), 'still open');
  await ui.tap('extm-more');
  await ui.tap('extm-item', 'notes');
  assert.equal(ui.btn('extm-switch').getAttribute('aria-checked'), 'false', 'drawn with the next click');
  // The same for an address that is shown before it opens.
  ui.panel.extensionTab.read();
  await ui.tap('external');
  ui.service.items[1].on = true;
  later[2](await ui.service.answer('extensions', {}));
  await next();
  assert.ok(ui.find('.mc-url'), 'still open');
  ui.panel.close();
});

test('the switch moves at once, keeps the order of quick presses and goes back when the change fails', async () => {
  let go;
  const ui = await mount({ items: [mine()] });
  await ui.open();
  const on = () => ui.btn('extm-switch').getAttribute('aria-checked');
  ui.service.wait.extensionSwitch = new Promise((resolve) => { go = resolve; });
  ui.btn('extm-switch').focus();
  ui.press(' ');
  assert.equal(on(), 'false');
  same(ui.at(), ui.btn('extm-switch'), 'focus stays on it');
  ui.press('Enter');
  assert.equal(on(), 'true');
  await next();
  assert.equal(ui.ops('extensionSwitch').length, 1, 'the second waits for the first');
  go();
  await next();
  await next();
  await next();
  assert.deepEqual(ui.ops('extensionSwitch').map((p) => p.on), [false, true]);
  assert.equal(on(), 'true');
  assert.equal(ui.panel.extensionTab.want.size, 0);
  ui.service.fail.extensionSwitch = 'STORE_FAILED';
  await ui.tap('extm-switch');
  assert.equal(on(), 'true', 'as it was');
  assert.match(ui.root.textContent, /本机记录无法读写/);
  ui.panel.close();
});

test('removing asks in place; Esc and 取消 leave it, 移除 goes on to the neighbour and then to the empty page', async () => {
  const ui = await mount({ items: [mine(), notes()] });
  await ui.open();
  await ui.tap('extm-more');
  assert.deepEqual([...ui.root.querySelectorAll('.mc-pop [role="menuitem"]')].map(text), ['移除']);
  assert.equal(ui.at()?.dataset.mc, 'extm-remove-ask', 'the menu takes focus');
  await ui.tap('extm-more');
  absent(ui.find('.mc-pop'), 'its button closes it again');
  await ui.tap('extm-more');
  await ui.tap('extm-remove-ask');
  assert.match(text(ui.find('.mc-xp-confirm')), /^移除它？.*取消 移除$/);
  same(ui.at(), ui.btn('extm-remove-cancel'), 'the safe answer has focus');
  assert.equal(ui.panel.back(), true);
  absent(ui.find('.mc-xp-confirm'));
  same(ui.at(), ui.btn('extm-more'));
  await ui.tap('extm-more');
  await ui.tap('extm-remove-ask');
  await ui.tap('extm-remove-cancel');
  same(ui.at(), ui.btn('extm-more'));
  assert.equal(ui.ops('extensionRemove').length, 0);
  await ui.tap('extm-more');
  await ui.tap('extm-remove-ask');
  await ui.tap('extm-item', 'notes');
  absent(ui.find('.mc-xp-confirm'), 'the question belongs to one extension');
  await ui.tap('extm-item', 'devtools');
  await ui.tap('extm-more');
  await ui.tap('extm-remove-ask');
  await ui.tap('extm-remove');
  assert.deepEqual(ui.ops('extensionRemove'), [{ connectionId: 'a', key: 'devtools' }]);
  same(ui.at(), ui.btn('extm-item', 'notes'));
  assert.equal(text(ui.find('.mc-xp-name')), 'Notes');
  assert.match(ui.root.textContent, /已移除，文件没有动。/);
  await ui.tap('extm-more');
  await ui.tap('extm-remove-ask');
  await ui.tap('extm-remove');
  assert.match(text(ui.find('.mc-xp-empty')), /^还没有扩展/);
  same(ui.at(), ui.btn('extm-folder'));
  ui.panel.close();
});

test('removing one of several shows the one that takes its place, and nothing typed for the removed one is left', async () => {
  const ui = await mount({ items: [notes(), mine(), notes({ key: 'more', ext: read(plainFile({ key: 'more', name: 'More' })) })] });
  await ui.open();
  await ui.tap('extm-item', 'devtools');
  ui.service.fail.extensionSettings = 'STORE_FAILED';
  ui.fire(ui.type('devtools/repo', 'team/web'), 'change');
  await next();
  await next();
  ui.panel.extensionTab.act('extm-remove');
  await next();
  assert.equal(ui.ops('extensionRemove').length, 0, 'not without the question');
  const remove = async () => { await ui.tap('extm-more'); await ui.tap('extm-remove-ask'); await ui.tap('extm-remove'); };
  await remove();
  same(ui.at(), ui.btn('extm-item', 'more'));
  await remove();
  same(ui.at(), ui.btn('extm-item', 'notes'), 'behind the last one there is only the one before');
  delete ui.service.fail.extensionSettings;
  ui.service.items.push(mine({ settings: {} }));
  await ui.panel.extensionTab.read();
  await ui.tap('extm-item', 'devtools');
  assert.equal(ui.field('devtools/repo').getAttribute('value'), '', 'added again, it starts anew');
  assert.equal(text(ui.find('.mc-xp-said')), '必填');
  assert.equal(ui.ops('extensionSettings').length, 1);
  ui.panel.close();
});

test('a chosen folder: one new file opens, several are listed, none is said, and a dialog closed or empty changes nothing', async () => {
  const ui = await mount({ items: [mine()] });
  await ui.open();
  await ui.tap('extm-add');
  same(ui.at(), ui.btn('extm-folder'), 'nothing was found, so the folder comes first');
  ui.service.pick = () => { ui.service.offers = [offered(plainFile(), '~/a/notes.multica.json')]; };
  await ui.tap('extm-folder');
  assert.deepEqual(ui.ops('extensionPick'), [{ connectionId: 'a' }]);
  assert.equal(text(ui.find('.mc-xp-foot code')), '~/a/notes.multica.json');
  same(ui.at(), ui.find('.mc-xp-name'));
  await ui.tap('extm-cancel');
  await ui.tap('extm-folder');
  assert.match(ui.root.textContent, /没有新的扩展文件。/, 'the same folder again');
  ui.service.pick = () => { ui.service.offers = [...ui.service.offers, refused('NOT_JSON', '', '~/b/x.multica.json'), offered(plainFile({ key: 'more' }), '~/b/y.multica.json')]; };
  await ui.tap('extm-folder');
  assert.equal(ui.root.querySelectorAll('.mc-xp-file').length, 3);
  same(ui.at(), ui.btn('extm-offer', 2), 'at the first new one that can be used');
  await ui.tap('extm-offer', 0);
  ui.find('.mc-xp-offer .mc-xp-main').scrollTop = 120;
  await ui.tap('extm-cancel');
  await ui.tap('extm-offer', 2);
  assert.equal(ui.find('.mc-xp-offer .mc-xp-main').scrollTop, 0, 'another file is read from its top');
  await ui.tap('extm-cancel');
  ui.service.pick = () => { ui.service.items[0].offer = { id: 'u', version: '1.4.0', changes: [], ext: read(file('1.4.0')) }; };
  await ui.tap('extm-folder');
  assert.match(text(ui.find('.mc-xp-up')), /有新版本 1\.4\.0/, 'a newer file of an added one leads to its update');
  await ui.tap('extm-add');
  for (const [code, words] of [['EXT_NONE', /这个文件夹里没有扩展文件/], ['CANCELLED', /已取消。/], ['BUSY', /稍后再试/], ['PERMISSION_DENIED', /未获授权/]]) {
    let closed;
    ui.service.wait.extensionPick = new Promise((resolve) => { closed = resolve; });
    ui.service.fail.extensionPick = code;
    await ui.tap('extm-folder');
    ui.at().blur(); // the dialog has it
    closed();
    await next();
    await next();
    assert.match(ui.root.textContent, words, code);
    assert.equal(ui.panel.page, 'cli', 'a dialog that is not allowed takes nothing of the board away');
    assert.equal(ui.panel.board.rows.length, 1);
    same(ui.at(), ui.btn('extm-folder'));
    assert.equal(ui.root.querySelectorAll('.mc-xp-file').length, 3, 'the files found stay');
  }
  assert.equal(ui.panel.back(), true, 'Esc closes what was said');
  assert.equal(ui.panel.back(), true, 'then the files found');
  same(ui.at(), ui.btn('extm-add'));
  assert.ok(ui.find('.mc-xp-sw'));
  assert.equal(ui.panel.page, 'cli');
  ui.panel.close();
});

test('a file that changed after it was opened is shown as it is now, and the reason stays readable', async () => {
  const ui = await mount({ offers: [offered(file())] });
  await ui.open();
  await ui.tap('extm-offer', 0);
  ui.service.offers = [offered(file('1.2.1', (f) => { f.programs.dev.hosts = ['http://new.example.test']; return f; }))];
  ui.service.fail.extensionAdd = 'EXT_FILE';
  await ui.tap('extm-approve');
  await next();
  assert.match(text(ui.find('.mc-xp-prog')), /http:\/\/new\.example\.test 未加密/);
  assert.match(ui.root.textContent, /扩展文件变了或读不出来，请重新核对。/);
  assert.equal(ui.ops('extensions').length, 2, 'read once more, not again and again');
  ui.service.fail.extensions = 'STALE';
  await ui.tap('extm-approve');
  await next();
  await next();
  assert.equal(ui.ops('extensions').length, 3);
  delete ui.service.fail.extensions;
  ui.service.offers = [];
  await ui.tap('extm-approve');
  await next();
  absent(ui.find('.mc-xp-foot'), 'a file that is gone closes');
  assert.match(ui.root.textContent, /扩展文件变了或读不出来/);
  ui.panel.close();
});

test('a file that changes under an open approval is pointed out, one that stays the same is not', async () => {
  const ui = await mount({ offers: [offered(file(), undefined, { devtool: { state: 'missing' } })], items: [notes({ offer: { id: 'n1', version: '0.2.0', changes: [], ext: read(plainFile({ version: '0.2.0' })) } })] });
  await ui.open();
  const warned = () => ui.find('.co-feedback[data-kind="warn"]')?.textContent || '';
  ui.service.items[0].offer.id = 'n2';
  await ui.open();
  assert.equal(warned(), '', 'the same file under another id');
  ui.service.items[0].offer.ext = read(plainFile({ version: '0.2.1' }));
  await ui.open();
  assert.match(warned(), /扩展文件变了.*请重新核对/, 'the update on show');
  ui.panel.back();
  await ui.tap('extm-add');
  await ui.tap('extm-offer', 0);
  await ui.tap('extm-refresh');
  assert.equal(warned(), '');
  ui.service.offers = [offered(file('1.2.0', (f) => { f.buttons[0].run[2] = 'stop'; return f; }), undefined, ok)];
  await ui.tap('extm-refresh');
  assert.match(warned(), /扩展文件变了.*请重新核对/);
  assert.match(ui.root.textContent, /devtool ci stop --branch/);
  ui.panel.back();
  ui.service.offers = [];
  await ui.panel.extensionTab.read();
  absent(ui.find('.mc-xp-foot'));
  assert.match(warned(), /扩展文件变了.*请重新核对/, 'one that is gone closes with a word');
  ui.panel.close();
});

test('a setting that could not be saved keeps its text, says so and can be tried again; Esc takes the saved one back', async () => {
  const ui = await mount({ items: [mine({ ext: read(file('1.2.0', (f) => { f.settings.team = { label: 'Team', optional: true }; return f; })), settings: { repo: 'team/app', team: 'blue' } }), notes()] });
  await ui.open();
  ui.service.fail.extensionSettings = 'STORE_FAILED';
  ui.fire(ui.type('devtools/repo', 'team/web'), 'change');
  await next();
  await next();
  assert.match(ui.root.textContent, /本机记录无法读写/);
  assert.equal(text(ui.find('[data-state-of="devtools/repo"]')), '没保存 重试');
  await ui.tap('extm-item', 'notes');
  await ui.tap('extm-item', 'devtools');
  assert.equal(ui.field('devtools/repo').getAttribute('value'), 'team/web', 'kept while looking elsewhere');
  assert.equal(ui.ops('extensionSettings').length, 1, 'a failure is not sent again by itself');
  delete ui.service.fail.extensionSettings;
  await ui.tap('extm-save');
  assert.deepEqual(ui.ops('extensionSettings').at(-1).values, { repo: 'team/web', team: 'blue' }, 'every setting as it is to be');
  assert.equal(text(ui.find('[data-state-of="devtools/repo"]')), '已保存');
  // Esc in a changed field goes back to what is saved; the next one leaves the page.
  const field = ui.type('devtools/team', 'green');
  assert.equal(ui.panel.back(), true);
  assert.equal(field.value, 'blue');
  assert.equal(ui.panel.page, 'cli');
  ui.fire(field, 'change');
  await next();
  assert.equal(ui.ops('extensionSettings').length, 2);
  assert.equal(ui.panel.back(), false);
  ui.panel.close();
});

test('a setting that cannot be an argument says so and is not sent; the others are saved', async () => {
  const ui = await mount({ items: [mine({ ext: read(file('1.2.0', (f) => { f.settings.team = { label: 'Team', optional: true }; return f; })) })] });
  await ui.open();
  ui.type('devtools/repo', ' --force');
  ui.fire(ui.type('devtools/team', 'blue'), 'change');
  await next();
  await next();
  assert.deepEqual(ui.ops('extensionSettings').map((p) => p.values), [{ repo: 'team/app', team: 'blue' }]);
  const said = () => text(ui.find('[data-state-of="devtools/repo"]'));
  assert.equal(said(), '只能是一行文字，不能以 - 开头');
  assert.equal(text(ui.find('[data-state-of="devtools/team"]')), '已保存');
  await ui.tap('extm-switch');
  assert.equal(ui.field('devtools/repo').getAttribute('value'), ' --force', 'what was typed stays');
  assert.equal(said(), '只能是一行文字，不能以 - 开头');
  assert.equal(ui.ops('extensionSettings').length, 1);
  for (const odd of ['a\u202eb', 'x'.repeat(501)]) {
    ui.fire(ui.type('devtools/repo', odd), 'change');
    await next();
    await next();
    assert.equal(said(), '只能是一行文字，不能以 - 开头');
  }
  assert.equal(ui.ops('extensionSettings').length, 1);
  ui.type('devtools/repo', 'team/web-app');
  assert.equal(said(), '', 'typing again takes the word back');
  ui.fire(ui.field('devtools/repo'), 'change');
  await next();
  await next();
  assert.deepEqual(ui.ops('extensionSettings').at(-1).values, { repo: 'team/web-app', team: 'blue' });
  assert.equal(said(), '已保存');
  ui.panel.close();
});

test('what was typed is saved before the page is drawn anew, and two fields in a row are both saved', async () => {
  let go;
  const ui = await mount({ items: [mine({ ext: read(file('1.2.0', (f) => { f.settings.team = { label: 'Team', optional: true }; return f; })) }), notes()] });
  await ui.open();
  ui.service.wait.extensionSettings = new Promise((resolve) => { go = resolve; });
  ui.fire(ui.type('devtools/repo', 'team/web'), 'change');
  ui.fire(ui.type('devtools/team', 'green'), 'change');
  await next();
  go();
  delete ui.service.wait.extensionSettings;
  await next();
  await next();
  await next();
  assert.deepEqual(ui.ops('extensionSettings').map((p) => p.values), [{ repo: 'team/web', team: 'green' }], 'typed in time, they go together');
  ui.service.wait.extensionSettings = new Promise((resolve) => { go = resolve; });
  ui.fire(ui.type('devtools/team', 'blue'), 'change');
  await next();
  ui.type('devtools/team', 'blue-green');
  go();
  delete ui.service.wait.extensionSettings;
  await next();
  await next();
  assert.equal(ui.ops('extensionSettings').at(-1).values.team, 'blue');
  assert.equal(text(ui.find('[data-state-of="devtools/team"]')), '', 'typed on meanwhile, it is not saved yet');
  ui.type('devtools/team', 'red');
  ui.panel.render('keep', false);
  await next();
  await next();
  assert.deepEqual(ui.ops('extensionSettings').at(-1).values, { repo: 'team/web', team: 'red' }, 'a field drawn anew never tells that it was left');
  assert.equal(ui.field('devtools/team').getAttribute('value'), 'red');
  ui.type('devtools/repo', '');
  ui.fire(ui.field('devtools/repo'), 'change');
  await next();
  await next();
  assert.equal(ui.ops('extensionSettings').at(-1).values.repo, '', 'emptying it is a change too');
  assert.ok(!ui.btn('extm-item', 'devtools').querySelector('.mc-xp-new').hidden);
  assert.equal(ui.btn('extm-item', 'devtools').querySelector('.mc-xp-new').getAttribute('aria-label'), '有设置没填');
  ui.panel.close();
});

test('a list asked for before a change was answered is not taken, and a late one after closing is dropped', async () => {
  const ui = await mount({ items: [mine(), notes()] });
  await ui.open();
  const old = await ui.service.answer('extensions', {});
  const later = [];
  ui.routes.extensions = () => new Promise((resolve) => { later.push(resolve); });
  await ui.open();
  await ui.tap('extm-switch');
  assert.equal(ui.btn('extm-switch').getAttribute('aria-checked'), 'false');
  later[0](old);
  await next();
  assert.equal(ui.btn('extm-switch').getAttribute('aria-checked'), 'false', 'the older list does not turn it on again');
  assert.equal(later.length, 2, 'it is asked for once more');
  later[1](await ui.service.answer('extensions', {}));
  await next();
  assert.equal(later.length, 2);
  await ui.tap('extm-item', 'notes');
  ui.click(ui.find('[data-mc="cli-tab"][data-tab="extensions"]'));
  await next();
  ui.panel.close();
  later[2](old);
  await next();
  assert.equal(text(ui.root), '');
  assert.equal(ui.panel.extensionTab.data, null);
});

test('while the files are looked at for long, the approved extensions are on show and can be used', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slow = async (options) => {
    const ui = await mount(options);
    ui.looks = [];
    ui.routes.extensions = (p) => (p.check ? new Promise((resolve) => { ui.looks.push(async () => resolve(await ui.service.answer('extensions', {}))); }) : ui.service.answer('extensions', {}));
    return ui;
  };
  const wait = async (ms) => { t.mock.timers.tick(ms); await next(); await next(); };
  const ui = await slow({ items: [mine({ programs: null }), notes({ programs: null })] });
  ui.panel.openExtensions('notes');
  await wait(399);
  assert.deepEqual(ui.ops('extensions'), [{ connectionId: 'a', check: true }]);
  assert.ok(ui.find('.mc-xp-wait'));
  await wait(1);
  assert.deepEqual(ui.ops('extensions').slice(1), [{ connectionId: 'a' }]);
  assert.equal(text(ui.find('.mc-xp-name')), 'Notes', 'the one asked for');
  same(ui.at(), ui.find('.mc-xp-name'));
  assert.equal(text(ui.find('.mc-xp-prog')), 'notetool 不能联网', 'nothing is claimed before anybody looked');
  await ui.tap('extm-switch');
  assert.equal(ui.btn('extm-switch').getAttribute('aria-checked'), 'false');
  // A list asked for before that change is the older one; the next brings the programs and the new file.
  ui.service.items.forEach((item) => { item.programs = { ...ok, notetool: { state: 'missing' } }; });
  ui.service.items[0].offer = { id: 'u', version: '1.3.0', ext: read(file('1.3.0')), changes: [] };
  await ui.looks[0]();
  await next();
  assert.equal(ui.looks.length, 2);
  await ui.looks[1]();
  await next();
  assert.equal(text(ui.find('.mc-xp-name')), 'Notes');
  assert.match(text(ui.find('.mc-xp-prog')), /^notetool 没找到/);
  assert.equal(ui.btn('extm-item', 'devtools').querySelector('.mc-xp-new').getAttribute('aria-label'), '有新版本');
  await ui.open();
  await wait(400);
  assert.equal(ui.ops('extensions').length, 4, 'with a list on show nothing more is asked for');
  ui.panel.close();
  // An early list that is itself late is the older one.
  const both = await slow({ items: [mine()] });
  const early = await both.service.answer('extensions', {});
  let late;
  const look = both.routes.extensions;
  both.routes.extensions = (p) => (p.check ? look(p) : new Promise((resolve) => { late = () => resolve(early); }));
  await both.open();
  await wait(400);
  both.service.items[0].on = false;
  await both.looks[0]();
  await next();
  assert.equal(both.btn('extm-switch').getAttribute('aria-checked'), 'false');
  late();
  await next();
  assert.equal(both.btn('extm-switch').getAttribute('aria-checked'), 'false');
  assert.equal(both.panel.extensionTab.data.items[0].on, false);
  both.panel.close();

  // With nothing approved yet, only the look itself can say that there are no files.
  const none = await slow({});
  await none.open();
  await wait(400);
  assert.ok(none.find('.mc-xp-wait'));
  await none.looks[0]();
  await next();
  assert.match(text(none.find('.mc-xp-empty')), /^还没有扩展/);
  none.panel.close();
  // Tried again by its button, the list is the answer in either case.
  const retry = await slow({ items: [mine()] });
  await retry.open();
  retry.service.fail.extensions = 'STORE_FAILED';
  await retry.looks[0]();
  await next();
  assert.match(text(retry.find('.mc-xp-empty')), /^没读出扩展/);
  delete retry.service.fail.extensions;
  await retry.tap('extm-refresh');
  await wait(400);
  assert.equal(text(retry.find('.mc-xp-name')), 'Dev tools');
  await retry.looks[1]();
  await next();
  assert.doesNotMatch(retry.root.textContent, /已重新找过/);
  retry.panel.close();
  // After a quick answer, or once the panel was closed, nothing more is asked.
  const quick = await mount({ items: [mine()] });
  await quick.open();
  await wait(400);
  assert.equal(quick.ops('extensions').length, 1);
  quick.panel.close();
  const left = await slow({ items: [mine()] });
  await left.open();
  left.panel.close();
  await left.panel.open();
  await wait(400);
  assert.equal(left.ops('extensions').length, 1);
  left.panel.close();
});

test('a change answered after the panel was closed and opened again belongs to nobody', async () => {
  let go;
  const ui = await mount({ items: [mine(), notes()] });
  await ui.open();
  ui.service.wait.extensionRemove = new Promise((resolve) => { go = resolve; });
  await ui.tap('extm-more');
  await ui.tap('extm-remove-ask');
  await ui.tap('extm-remove');
  ui.panel.close();
  await ui.panel.open();
  go();
  await next();
  await next();
  assert.equal(ui.panel.extensionTab.data, null, 'nothing was read in this visit');
  assert.doesNotMatch(ui.root.textContent, /已移除/);
  await ui.open();
  assert.deepEqual([...ui.root.querySelectorAll('[data-mc="extm-item"]')].map((el) => el.dataset.key), ['notes']);
  ui.panel.close();
});

test('looking again finds an installed program, says so either way, and a failed first read offers a retry', async () => {
  const ui = await mount({ items: [mine({ programs: { devtool: { state: 'missing' } } })] });
  ui.service.fail.extensions = 'STORE_FAILED';
  await ui.open();
  assert.match(text(ui.find('.mc-xp-empty')), /^没读出扩展 本机记录无法读写.*重试$/);
  delete ui.service.fail.extensions;
  await ui.tap('extm-refresh');
  assert.match(text(ui.find('.mc-xp-prog')), /没找到/);
  assert.doesNotMatch(ui.root.textContent, /已重新找过/, 'the list itself is the answer');
  await ui.tap('extm-refresh');
  assert.match(ui.root.textContent, /已重新找过。/, 'still missing');
  same(ui.at(), ui.btn('extm-refresh'));
  ui.service.items[0].programs = ok;
  await ui.tap('extm-refresh');
  assert.match(text(ui.find('.mc-xp-prog')), /已安装/);
  ui.service.fail.extensions = 'UNSUPPORTED';
  await ui.open();
  assert.match(ui.root.textContent, /当前环境不支持这项操作/);
  assert.ok(ui.find('.mc-xp-name'), 'the last list stays');
  ui.panel.close();
});

test('the way to install a program opens like a link of an issue, the path is copied inside the click', async () => {
  const opened = [], copied = [];
  const two = read(file('1.2.0', (f) => { f.programs.old = { command: 'oldtool', help: 'http://old.example.test/oldtool' }; return f; }));
  const ui = await mount({ items: [mine({ ext: two, programs: { devtool: { state: 'missing' }, oldtool: { state: 'missing' } } })], openWeb: async (url) => { opened.push(url); return true; } });
  ui.doc.execCommand = () => { copied.push(ui.root.querySelector('textarea[aria-hidden="true"]').value); return true; };
  await ui.open();
  await ui.tap('external');
  assert.equal(text(ui.find('.mc-url')), 'https://docs.example.test/devtool');
  assert.deepEqual(opened, []);
  await ui.tap('web-go');
  assert.deepEqual(opened, ['https://docs.example.test/devtool']);
  await ui.tap('external', 1);
  await ui.tap('web-go');
  assert.equal(opened.at(-1), 'http://old.example.test/oldtool', 'one without encryption too');
  await ui.tap('extm-add');
  await ui.tap('extm-copy');
  assert.deepEqual(copied, ['~/.multica/extensions']);
  assert.match(ui.root.textContent, /已复制。/);
  ui.panel.close();
});

test('Multica turned off elsewhere closes the tab, another connection starts it afresh', async () => {
  const ui = await mount({ items: [mine()] });
  await ui.open();
  ui.service.fail.extensionSwitch = 'DISABLED';
  await ui.tap('extm-switch');
  assert.ok(ui.btn('enable'));
  assert.doesNotMatch(ui.root.textContent, /Dev tools/);
  ui.panel.close();
  const two = await mount({ items: [mine()], routes: { state: { enabled: true, active: 'a', connections: [{ ...connection, capabilities: caps }, { ...connection, id: 'b', name: 'Forest', capabilities: caps }], bindings: [] } } });
  await two.open();
  two.routes.select = { ...two.routes.state, active: 'b' };
  await two.tap('more');
  await two.tap('settings');
  await two.tap('select', 1);
  assert.equal(two.panel.extensionTab.data, null);
  await two.open();
  assert.equal(two.ops('extensions').at(-1).connectionId, 'b');
  two.panel.close();
});

test('an unconfirmed rerun is not offered again when the service itself says that it may have run', async () => {
  const runs = [{ id: '00000000-0000-4000-8000-000000000080', agent: 'Helper', status: 'done', started: '2026-12-01T10:00:00Z' }];
  const ui = await mount({ capabilities: { ...caps, runs: true, rerun: true }, routes: { runs: { runs }, rerun: { ok: false, error: 'RUN_UNCERTAIN' } } });
  await ui.tap('detail', 0);
  await next();
  await ui.tap('rerun');
  assert.match(ui.root.textContent, /未确认结果/);
  absent(ui.btn('rerun'));
  ui.panel.close();
});

// ── With the real service ────────────────────────────────────────────────────────────────────────

const HOME = '/Users/moss', SHARED = HOME + '/.multica/extensions', STORE = 'multica-extensions.json';
const sha = (s) => createHash('sha256').update(s).digest('hex');

// The service on a made-up computer: `disk` has its files, `saved` what the plugin keeps, `folder` is what the dialog gives.
function computer(files, stored) {
  const uuid = (n) => '0d0d0d0d-0000-4000-8000-' + String(n).padStart(12, '0');
  const board = { id: 'a'.repeat(32), name: 'Island', web: 'https://board.example.test', api: 'https://api.example.test', profile: null, user: 'Lee · 00000001', workspace: 'Coast',
    directory: '/sample/bin', fingerprint: 'f'.repeat(64), actorId: uuid(1), workspaceId: uuid(2), capabilities: caps };
  const row = { id: uuid(3), key: 'LAB-3', title: 'Round hikes', status: 'todo', priority: 'high', project: 'Web', mine: true, updated: '2026-12-01T10:00:00Z' };
  const c = { whole: true, ran: [], board: board.id, disk: new Map(Object.entries(files)), folder: HOME + '/work', programs: { devtool: { state: 'ok', location: HOME + '/.local/bin/devtool' } } };
  c.saved = { 'multica.json': JSON.stringify({ version: 1, enabled: true, active: board.id, connections: [board], bindings: [], protectedIds: [] }) };
  if (stored) c.saved[STORE] = JSON.stringify({ version: 1, items: stored, kept: [], declined: [] });
  const worker = {
    'extension/files': ({ directories }) => ({ files: [...c.disk].filter(([at]) => [...directories, SHARED].includes(path.dirname(at)))
      .map(([at, source]) => ({ path: at, directory: path.dirname(at), name: path.basename(at), text: source, digest: sha(source) })) }),
    'extension/programs': ({ commands }) => ({ programs: Object.fromEntries(commands.map((name) => [name, c.programs[name] || { state: 'missing' }])) }),
    'extension/run': ({ args }) => {
      c.ran.push(args);
      return { code: 0, ms: 3, message: '', refused: [], answer: { data: { items: [{ id: 41, status: 'failed' }] } } };
    },
    'multica/list': () => ({ items: [row], hasMore: false, nextOffset: 1 }),
    'multica/detail': () => ({ issue: { ...row, body: 'Details', facts: {} }, editable: [], available: [], revision: 1, workspaceSlug: 'coast', comments: [] }),
  };
  const service = new MulticaService({ host: {
    fs: async ({ op, path: at, content }) => {
      if (op === 'read') return c.saved[at] === undefined ? { ok: false, errorCode: 'NOT_FOUND' } : { ok: true, content: c.saved[at] };
      c.saved[at] = content;
      return { ok: true };
    },
    pick: async () => ({ ok: true, path: c.folder }),
    node: { request: async ({ method, params }) => ({ ok: true, result: worker[method] ? { ok: true, ...worker[method](params) } : { ok: false, error: 'UNSUPPORTED' } }) },
  } });
  c.answer = (op, p) => service.run(op, p, { viewId: 'page', live: () => true, page: true });
  c.items = () => JSON.parse(c.saved[STORE]).items;
  return c;
}
const json = (f) => JSON.stringify(f, null, 2);

test('with the real service: a file is found, approved, set up, updated, put off and removed', async () => {
  const at = SHARED + '/devtools.multica.json';
  const service = computer({ [at]: json(file()), [HOME + '/work/notes.multica.json']: json(plainFile()) });
  const ui = await mount({ service });
  const head = () => text(ui.find('.mc-xp-head'));
  const again = async () => { ui.panel.openExtensions(); await next(); await next(); };
  await again();
  assert.deepEqual([...ui.root.querySelectorAll('[data-mc="extm-offer"]')].map(text), ['Dev tools 1.2.0 · Platform ~/.multica/extensions/devtools.multica.json']);
  await ui.tap('extm-offer', 0);
  assert.match(text(ui.find('.mc-xp-prog')), /^devtool ~\/\.local\/bin\/devtool 已安装 只能连 gateway\.example\.test/);
  assert.equal(service.saved[STORE], undefined, 'reading a file keeps nothing');
  await ui.tap('extm-approve');
  assert.match(ui.root.textContent, /已启用，还要填「Repository」。/);
  assert.deepEqual(service.items().map((x) => [x.key, x.on, x.path, x.settings]), [['devtools', [service.board], at, {}]]);
  same(ui.at(), ui.field('devtools/repo'));
  ui.fire(ui.type('devtools/repo', 'team/app'), 'change');
  await next();
  assert.equal(text(ui.find('.mc-xp-said')), '已保存');
  assert.deepEqual(service.items()[0].settings, { repo: 'team/app' });

  // A folder of its own: the one new file there opens at once, with a program that is not installed.
  await ui.tap('extm-add');
  await ui.tap('extm-folder');
  assert.equal(head(), 'Notes 0.1.0');
  assert.match(text(ui.find('.mc-xp-prog')), /^notetool 没找到/);
  assert.equal(text(ui.find('.mc-xp-foot code')), '~/work/notes.multica.json');
  await ui.tap('extm-approve');
  await ui.tap('extm-switch');
  assert.deepEqual(service.items().map((x) => [x.key, x.on.length]), [['devtools', 1], ['notes', 0]]);

  // The file changes: the approved text stays until 更新, which keeps the setting and the switch.
  service.disk.set(at, json(file('1.3.0', (f) => { f.programs.dev.hosts.push('http://plain.example.test'); return f; })));
  await again();
  await ui.tap('extm-item', 'devtools');
  assert.match(text(ui.find('.mc-xp-up')), /^有新版本 1\.3\.0 先用旧版 更新 新增 能连的地址 http:\/\/plain\.example\.test 未加密$/);
  assert.equal(head(), 'Dev tools 1.2.0 · Platform');
  await ui.tap('extm-update');
  assert.equal(head(), 'Dev tools 1.3.0 · Platform');
  assert.match(ui.root.textContent, /已更新到 1\.3\.0。/);
  assert.deepEqual([service.items()[0].settings, service.items()[0].on, service.items()[0].digest], [{ repo: 'team/app' }, [service.board], sha(service.disk.get(at))]);
  service.disk.set(at, json(file('1.4.0')));
  await again();
  await ui.tap('extm-later');
  await again();
  absent(ui.find('.mc-xp-up'), 'put off for good');
  assert.equal(head(), 'Dev tools 1.3.0 · Platform');
  service.disk.set(at, '{');
  await again();
  assert.match(text(ui.find('.mc-xp')), /文件 ~\/\.multica\/extensions\/devtools\.multica\.json 改过，但读不了：不是有效的 JSON$/);

  // Removed, its file is one to add again.
  await ui.tap('extm-item', 'notes');
  await ui.tap('extm-more');
  await ui.tap('extm-remove-ask');
  await ui.tap('extm-remove');
  assert.deepEqual(service.items().map((x) => x.key), ['devtools']);
  assert.equal(text(ui.btn('extm-add')), '添加扩展 1');
  ui.panel.close();
});

// An approved file as the plugin keeps it.
const approved = (source, settings = {}) => [{ key: 'devtools', text: source, digest: sha(source), path: HOME + '/work/devtools.multica.json', on: ['a'.repeat(32)], settings, added: 1 }];

test('with the real service: an issue leads to the setting it lacks and has the answer on the way back', async () => {
  const service = computer({}, approved(json(file('1.2.0', (f) => { f.cards = [f.cards[2]]; f.buttons = []; return f; }))));
  const ui = await mount({ service });
  await ui.tap('detail', 0);
  await next();
  const part = () => text(ui.find('.mc-x'));
  assert.equal(part(), 'Dev tools Repository 未设置 去填写');
  await ui.tap('ext-settings');
  same(ui.at(), ui.field('devtools/repo'));
  ui.fire(ui.type('devtools/repo', 'team/app'), 'change');
  await next();
  assert.deepEqual(service.ran, []);
  assert.equal(ui.panel.back(), true);
  same(ui.at(), ui.btn('ext-settings', 'devtools'), 'back at the button that led there');
  await next();
  await next();
  assert.equal(part(), 'Dev tools 刚刚 Pipelines failed #41');
  same(ui.at(), ui.btn('ext-refresh', 'devtools'), 'it has done its work; focus stays with the extension');
  assert.deepEqual(service.ran, [['ci', 'list', '--repo', 'team/app']]);
  ui.panel.close();
});

test('with the real service: an approved file that this version refuses says why and can be removed', async () => {
  const service = computer({}, approved(json({ ...file(), colour: 'blue' })));
  const ui = await mount({ service });
  ui.panel.openExtensions();
  await next();
  await next();
  assert.equal(text(ui.find('.mc-xp-main')), 'devtools 这个版本读不了它：有不认识的字段 colour 文件 ~/work/devtools.multica.json');
  absent(ui.btn('extm-switch'));
  await ui.tap('extm-more');
  await ui.tap('extm-remove-ask');
  await ui.tap('extm-remove');
  assert.deepEqual(service.items(), []);
  assert.match(text(ui.find('.mc-xp-empty')), /^还没有扩展/);
  ui.panel.close();
});
