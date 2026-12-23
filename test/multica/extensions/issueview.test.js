// What extensions show on an issue: the markup from made-up sections and answers, then the part inside the real panel.
// Nothing here starts a program or reaches a board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../helpers/minidom.js';
import { next, settle } from '../areas/fixtures/window.js';
import { MulticaPanel } from '../../../src/multica/panel/panel.js';
import { mcxParts, mcxMarkup, mcxFrame, mcxNeeds, mcxProblem, mcxSaid, mcxAgo, mcxHref, mcxDrawer } from '../../../src/multica/extensions/section.js';

const zh = (text) => text;
const en = (_, text) => text;
const NOW = Date.parse('2026-09-15T11:40:00');
const tools = { t: zh, lang: 'zh', now: NOW, off: false, wait: false };
const blankView = (extra = {}) => ({ entries: new Map(), drafts: new Map(), wrong: new Map(), editing: '', run: null, unsure: new Set(), ...extra });
const card = (key, name, extra = {}) => ({ key, name, rows: 3, lane: 'program', missing: [], ...extra });
const button = (key, name, extra = {}) => ({ key, name, ask: [], missing: [], ...extra });
const section = (extra = {}) => ({ key: 'devtools', name: '研发工具', asks: [], kept: [], settings: [], cards: [], buttons: [], ...extra });
const row = (extra = {}) => ({ status: '', tone: '', key: '', title: '', note: '', time: '', link: '', ...extra });
const answer = (rows, extra = {}) => ({ rows, total: rows.length, at: NOW, error: null, busy: false, want: '', ...extra });
const failed = (code, extra = {}) => ({ rows: null, total: 0, at: 0, busy: false, want: '', error: { code, message: '', login: '', help: '', ...extra } });
const reqAsk = { name: 'req', label: '需求号', hint: 'DEV-…', recent: [] };
const draw = (s, view = blankView(), more = {}) => mcxMarkup(mcxParts(s, view, { ...tools, ...more }));
// The markup as elements, so that a test reads what a page would hold.
const dom = (html) => {
  const el = openPage().doc.createElement('div');
  el.innerHTML = html;
  return el;
};
const words = (el) => el.textContent.replace(/\s+/g, ' ').trim();

test('a relative time is short, and becomes the day after a week or for a time to come', () => {
  const ago = (minutes, more = {}) => mcxAgo(NOW - minutes * 60000, { ...tools, ...more });
  assert.equal(ago(0), '刚刚');
  assert.equal(ago(1), '1 分钟前');
  assert.equal(ago(59), '59 分钟前');
  assert.equal(ago(90), '1 小时前');
  assert.equal(ago(20 * 60), '昨天', 'yesterday evening, less than a day ago');
  assert.equal(ago(3 * 24 * 60), '3 天前');
  assert.equal(ago(10 * 24 * 60), '9月5日');
  assert.equal(ago(400 * 24 * 60), '2025年8月11日');
  assert.equal(ago(-3 * 24 * 60), '9月18日', 'a due date lies ahead');
  assert.equal(ago(20, { t: en, lang: 'en' }), '20 min ago');
  assert.equal(ago(20 * 60, { t: en, lang: 'en' }), 'yesterday');
  assert.equal(mcxAgo('2026-09-15T11:20:00', tools), '20 分钟前', 'an ISO time as well');
  for (const none of ['', null, undefined, 'soon', 0]) assert.equal(mcxAgo(none, tools), '');
});

test('a row opens web addresses with and without encryption, under the rules of the board’s own links', () => {
  assert.equal(mcxHref('https://dev.example.test/p/4823'), 'https://dev.example.test/p/4823');
  assert.equal(mcxHref('http://ci.example.test:443/p/4823?tab=log#end'), 'http://ci.example.test:443/p/4823?tab=log#end', 'the port stays the one that was written');
  assert.equal(mcxHref('HTTP://CI.example.test/p'), 'http://ci.example.test/p');
  for (const bad of ['', null, 'ftp://dev.example.test/x', 'javascript:alert(1)', 'http://localhost/x', 'http://127.0.0.1/x', 'http://lin:pw@dev.example.test/', 'http://dev.example.test/?access_token=abc',
    'http://dev.example.test/a b', 'http:///x', '//dev.example.test/x', 'dev.example.test/x']) assert.equal(mcxHref(bad), '', String(bad));
});

test('a row reads dot, status, key, title and time; any of them may be missing', () => {
  const s = section({ cards: [card('a', '一', { rows: 5 })] });
  const rows = [
    row({ status: '开发中', tone: 'run', key: 'DEV-10482', time: '2026-09-15T11:39:00', link: 'https://dev.example.test/DEV-10482' }),
    row({ tone: 'wait', key: '!318', title: '恢复列表滚动位置' }),
    row({ status: 'odd', title: '只有状态和标题' }),
    row({ title: '只有标题' }),
    row({ tone: 'none-such', key: 'K-1' }),
  ];
  const el = dom(draw(s, blankView({ entries: new Map([['devtools/a', answer(rows)]]) })));
  const [full, dotOnly, unknown, title, keyOnly] = el.querySelectorAll('.mc-x-row');
  assert.deepEqual(full.children.map(x => x.tagName + '.' + x.className), ['I.mc-x-dot mc-x-run', 'B.', 'SPAN.mc-x-id', 'TIME.']);
  assert.equal(words(full), '开发中DEV-104821 分钟前');
  assert.equal(full.tagName, 'BUTTON');
  assert.equal(full.dataset.mc, 'ext-link');
  assert.match(full.title, /开发中 DEV-10482 · dev\.example\.test/, 'where it leads');
  assert.equal(full.children[0].getAttribute('aria-hidden'), 'true', 'the word says it');
  assert.equal(dotOnly.tagName, 'DIV', 'nothing to open');
  assert.deepEqual(dotOnly.children.map(x => x.tagName + '.' + x.className), ['I.mc-x-dot mc-x-wait', 'B.', 'SPAN.mc-x-t'], 'without a status word the key takes its weight');
  assert.equal(dotOnly.children[0].getAttribute('aria-label'), '等待中', 'a dot without a word is named');
  assert.equal(unknown.children[0].className, 'mc-x-dot', 'a state without a tone has a plain dot');
  assert.deepEqual(title.children.map(x => x.className), ['mc-x-t']);
  assert.deepEqual(keyOnly.children.map(x => x.tagName), ['B'], 'an unknown tone draws nothing');
});

test('a card shows as many rows as it says, the note under a single record, and a way to all of them', () => {
  const s = section({ cards: [card('one', '需求'), card('many', '流水线', { rows: 2 }), card('none', '发布'), card('note', '备忘')] });
  const many = Array.from({ length: 5 }, (_, i) => row({ key: '#' + i, note: 'note ' + i }));
  const view = blankView({ entries: new Map([['devtools/one', answer([row({ status: '开发中', key: 'DEV-1', note: '林橙 · 9月20日' })])], ['devtools/many', answer(many, { total: 12 })],
    ['devtools/none', answer([])], ['devtools/note', answer([row({ note: '只有备注' })])]]) });
  const el = dom(draw(s, view)), cards = el.querySelectorAll('.mc-x-card');
  assert.equal(cards[0].querySelector('.mc-x-sub').textContent, '林橙 · 9月20日');
  assert.equal(cards[1].querySelectorAll('.mc-x-row').length, 2);
  assert.ok(cards[1].querySelector('.mc-x-sub') === null, 'notes of a list are in the drawer');
  assert.equal(words(cards[1].querySelector('[data-mc="ext-all"]')), '查看全部 12 条');
  assert.equal(cards[1].querySelector('[data-mc="ext-all"]').dataset.key, 'devtools/many');
  assert.equal(words(cards[2]), '发布暂无');
  assert.equal(words(cards[3]), '备忘只有备注', 'a record of nothing but a note is its own row');
  assert.ok(cards[3].querySelector('.mc-x-sub') === null);
  assert.equal(cards[0].getAttribute('role') + cards[0].getAttribute('aria-label'), 'group需求');
});

test('the heading tells the age of the oldest answer and refreshes the whole part', () => {
  const s = section({ cards: [card('a', '一'), card('b', '二')] });
  const el = dom(draw(s, blankView({ entries: new Map([['devtools/a', answer([], { at: NOW - 4 * 60000 })], ['devtools/b', answer([])]]) })));
  assert.equal(words(el.querySelector('.mc-x-top time')), '4 分钟前');
  assert.equal(el.querySelectorAll('[data-mc="ext-refresh"]').length, 1);
  assert.match(el.querySelector('[data-mc="ext-refresh"]').getAttribute('aria-label'), /刷新 研发工具/);
  const loading = dom(draw(s));
  assert.ok(loading.querySelector('.mc-x-top time') === null, 'nothing was read yet');
  assert.equal(loading.querySelectorAll('.mc-x-sk').length, 2, 'a row’s place for each card');
  assert.deepEqual(loading.querySelectorAll('.mc-x-v').map(x => x.getAttribute('aria-busy')), ['true', 'true']);
});

test('a missing value is asked for once, in the first card that needs it; what nobody can fill in is left out', () => {
  const s = section({ asks: [reqAsk], cards: [card('req', '需求', { missing: ['req'] }), card('mrs', '合并请求', { missing: ['req'] }), card('ci', '流水线', { missing: ['branch'] }), card('ok', '发布')],
    buttons: [button('run', '触发', { missing: ['branch'] }), button('tag', '打标签', { missing: ['req'] })] });
  assert.deepEqual(mcxNeeds(s, s.cards[0]), { values: [reqAsk], settings: [], lost: false });
  assert.equal(mcxNeeds(s, s.cards[2]).lost, true);
  const el = dom(draw(s, blankView({ entries: new Map([['devtools/ok', answer([])]]) })));
  const cards = el.querySelectorAll('.mc-x-card');
  assert.deepEqual(cards.map(x => x.querySelector('.mc-x-k').textContent), ['需求', '合并请求', '发布'], 'no place is kept for the card that lacks a branch');
  const input = cards[0].querySelector('[data-field="ext-value"]');
  assert.deepEqual([input.getAttribute('placeholder'), input.getAttribute('aria-label'), input.dataset.key], ['DEV-…', '需求号', 'devtools/req']);
  assert.equal(words(cards[1]), '合并请求等需求号');
  assert.equal(el.querySelectorAll('[data-field="ext-value"]').length, 1);
  assert.deepEqual(el.querySelectorAll('[data-mc="ext-plan"]').map(x => [words(x), x.disabled, x.title]), [['打标签', true, '等需求号']]);
  // While the discussion is on its way the value may still come with it: nothing is asked for yet.
  const early = dom(draw(s, blankView(), { wait: true }));
  assert.ok(early.querySelector('[data-field="ext-value"]') === null);
  assert.equal(early.querySelectorAll('.mc-x-sk').length, 3);
  assert.deepEqual(mcxParts(section({ cards: [s.cards[2]], buttons: [s.buttons[0]] }), blankView(), tools), [], 'an extension with nothing to show has no heading either');
});

test('a value only a button needs gets a row of its own, and earlier texts are offered in the field', () => {
  const recent = ['DEV-2', 'DEV-1', 'OLD-0'], s = section({ asks: [{ ...reqAsk, recent }], cards: [card('ci', '流水线')], buttons: [button('tag', '打标签', { missing: ['req'] })] });
  const el = dom(draw(s)), field = el.querySelector('[data-field="ext-value"]');
  assert.equal(field.closest('.mc-x-card').querySelector('.mc-x-k').textContent, '需求号');
  const list = el.querySelector('datalist');
  assert.equal(field.getAttribute('list'), list.id);
  assert.deepEqual(list.children.map(x => x.getAttribute('value')), recent);
  const two = dom(draw(s) + draw({ ...s, key: 'other' }));
  assert.equal(new Set(two.querySelectorAll('datalist').map(x => x.id)).size, 2, 'no two lists share an id');
  const plain = dom(draw(section({ asks: [reqAsk], cards: [card('req', '需求', { missing: ['req'] })] })));
  assert.ok(plain.querySelector('datalist') === null);
  assert.equal(plain.querySelector('input').hasAttribute('list'), false);
});

test('an empty required setting is said once, with the way to the extension tab', () => {
  const settings = [{ id: 'repo', label: '默认仓库' }, { id: 'unused', label: '没用到' }];
  const s = section({ settings, cards: [card('a', '一'), card('b', '二', { missing: ['repo'] }), card('c', '三', { missing: ['repo'] })], buttons: [button('run', '触发', { missing: ['repo'] })] });
  const el = dom(draw(s, blankView({ entries: new Map([['devtools/a', answer([])]]) })));
  assert.deepEqual(el.querySelectorAll('.mc-x-card').map(words), ['一暂无', '默认仓库未设置去填写']);
  assert.equal(el.querySelector('[data-mc="ext-settings"]').dataset.key, 'devtools');
  assert.ok(el.querySelector('[data-mc="ext-plan"]') === null);
  assert.equal(draw(section({ settings, cards: [card('b', '二', { missing: ['repo', 'branch'] })] })), '', 'filling it in would not help this card');
});

test('what a program is stuck on is said once for all its cards and stops its buttons', () => {
  const cards = [card('a', '一', { program: 'devtool' }), card('b', '二', { program: 'devtool' }), card('c', '三', { program: 'other' })];
  const buttons = [button('run', '触发', { program: 'devtool' }), button('tag', '打标签', { program: 'other' })];
  const login = failed('EXT_FAILED', { message: 'devtool: sign in first, run devtool auth login', login: 'devtool auth login' });
  const el = dom(draw(section({ cards, buttons }), blankView({ entries: new Map([['devtools/a', login], ['devtools/b', login], ['devtools/c', answer([row({ key: '#1' })])]]) })));
  assert.deepEqual(el.querySelectorAll('.mc-x-note p').map(words), ['devtool 说：sign in first, run devtool auth login'], 'its own words, without its own name twice');
  assert.equal(el.querySelector('.mc-x-note code').textContent, 'devtool auth login');
  assert.deepEqual(el.querySelectorAll('.mc-x-note button').map(x => [x.dataset.mc, words(x)]), [['ext-copy', '复制命令'], ['ext-retry', '重试']]);
  assert.deepEqual(el.querySelectorAll('.mc-x-card').map(words), ['三#1'], 'the other program’s card is there');
  assert.deepEqual(el.querySelectorAll('[data-mc="ext-plan"]').map(words), ['打标签']);
  // Without the program's name the same failure of every card is as good, and rows read before stay on show.
  const unnamed = cards.map(({ program, ...c }) => c), missing = failed('EXT_MISSING', { help: 'https://docs.example.test/devtool' });
  const gone = dom(draw(section({ cards: unnamed, buttons: [button('run', '触发')] }), blankView({ entries: new Map([['devtools/a', missing], ['devtools/b', { ...missing, rows: [row({ key: '#7' })], total: 1, at: NOW }], ['devtools/c', missing]]) })));
  assert.deepEqual(gone.querySelectorAll('.mc-x-note p').map(words), ['没找到要用的程序']);
  assert.deepEqual(gone.querySelectorAll('.mc-x-note button').map(x => [x.dataset.mc, words(x)]), [['ext-help', '安装说明'], ['ext-retry', '重新找']]);
  assert.deepEqual(gone.querySelectorAll('.mc-x-card').map(words), ['二#7']);
  assert.ok(gone.querySelector('[data-mc="ext-plan"]') === null);
});

test('addresses a failed program was kept from are named, as it cannot know the reason itself', () => {
  const refused = ['login.example.test', 'http://log.example.test'], cards = [card('a', '一', { program: 'devtool' }), card('b', '二', { program: 'devtool' })];
  const down = failed('EXT_FAILED', { message: 'check the network', refused }), ok = answer([row({ key: '#1' })]);
  const one = dom(draw(section({ cards }), blankView({ entries: new Map([['devtools/a', down], ['devtools/b', ok]]) })));
  assert.deepEqual(one.querySelectorAll('.mc-x-hosts').map(words), ['没放行：login.example.test、http://log.example.test']);
  const all = dom(draw(section({ cards }), blankView({ entries: new Map([['devtools/a', down], ['devtools/b', down]]) })));
  assert.equal(all.querySelectorAll('.mc-x-note .mc-x-hosts').length, 1, 'once for the whole program');
  const none = dom(draw(section({ cards }), blankView({ entries: new Map([['devtools/a', failed('EXT_FAILED', { message: 'x' })], ['devtools/b', ok]]) })));
  assert.equal(none.querySelectorAll('.mc-x-hosts').length, 0);
});

test('one card that failed says so in its place while the others show; the same words from every card are said once', () => {
  const cards = [card('a', '一', { program: 'devtool' }), card('b', '二', { program: 'devtool' })], down = failed('EXT_FAILED', { message: '503 服务暂不可用' });
  const one = dom(draw(section({ cards, buttons: [button('run', '触发', { program: 'devtool' })] }), blankView({ entries: new Map([['devtools/a', answer([])], ['devtools/b', down]]) })));
  assert.ok(one.querySelector('.mc-x-note') === null);
  assert.equal(words(one.querySelectorAll('.mc-x-card')[1]), '二devtool 说：503 服务暂不可用重试');
  assert.equal(one.querySelector('[data-mc="ext-retry"]').dataset.key, 'devtools/b');
  assert.ok(one.querySelector('[data-mc="ext-plan"]'));
  const all = dom(draw(section({ cards }), blankView({ entries: new Map([['devtools/a', down], ['devtools/b', down]]) })));
  assert.equal(all.querySelectorAll('.mc-x-note').length, 1);
  assert.ok(all.querySelector('.mc-x-card') === null);
  assert.equal(all.querySelector('.mc-x-note').innerHTML, one.querySelectorAll('.mc-x-v')[1].innerHTML.replace('devtools/b', 'devtools/a'), 'it looks the same in both places: a failure, not a thing to do');
  assert.equal(mcxProblem(cards[0], down.error).whole, false);
  // A failed refresh leaves the rows it could not replace.
  const kept = dom(draw(section({ cards: cards.slice(0, 1) }), blankView({ entries: new Map([['devtools/a', { ...down, rows: [row({ key: '#1' })], total: 1, at: NOW }]]) })));
  assert.match(words(kept.querySelector('.mc-x-card')), /#1.*503/);
});

test('a card whose issue the service no longer holds offers to read the issue again: asking the card again could only fail', () => {
  const cards = [card('a', '一'), card('b', '二')], stale = failed('STALE');
  const one = dom(draw(section({ cards }), blankView({ entries: new Map([['devtools/a', stale], ['devtools/b', answer([row({ key: '#1' })])]]) })));
  assert.equal(words(one.querySelector('.mc-x-card')), '一任务已过期，请刷新刷新任务');
  assert.deepEqual(one.querySelectorAll('.mc-x-more').map(x => x.dataset.mc), ['reload-issue']);
  const all = dom(draw(section({ cards }), blankView({ entries: new Map([['devtools/a', stale], ['devtools/b', stale]]) })));
  assert.deepEqual(all.querySelectorAll('.mc-x-more').map(x => x.dataset.mc), ['reload-issue'], 'once for all of them');
});

test('failures without words of their own get plain ones in both languages', () => {
  const said = (code, who = 'devtool', t = zh, extra = {}) => mcxSaid({ code, ...extra }, who, t);
  assert.equal(said('EXT_MISSING'), '没找到 devtool');
  assert.equal(said('EXT_UNSUPPORTED'), 'devtool 在这里不能运行，可能是脚本');
  assert.equal(said('TIMEOUT'), 'devtool 没有回应');
  assert.equal(said('EXT_FAILED'), 'devtool 出错了');
  assert.equal(said('EXT_FAILED', '', zh, { message: '503' }), '503');
  assert.equal(said('EXT_ANSWER'), '返回的内容认不出来');
  assert.equal(said('constructor'), '没查成', 'an unknown code is no lookup in an object');
  assert.equal(said('EXT_MISSING', '', en), 'The program was not found');
  assert.equal(said('TIMEOUT', 'devtool', en), 'devtool did not answer');
});

test('the question shows the exact line and runs nothing before there is one', () => {
  const ask = [{ id: 'env', label: '环境', options: ['test1', 'test2'], example: '', optional: false }, { id: 'note', label: '备注', options: [], example: '给测试的话', optional: true }];
  const s = section({ buttons: [button('deploy', '发到测试环境', { ask })] });
  const run = (extra) => ({ id: 'devtools/deploy', values: new Map([['env', 'test2']]), plan: '', line: '', busy: false, error: '', ...extra });
  const open = dom(draw(s, blankView({ run: run({ busy: true }) })));
  assert.equal(open.querySelector('[data-mc="ext-plan"]').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(open.querySelectorAll('.mc-x-field').map(x => x.querySelector('span').textContent), ['环境', '备注（可不填）']);
  assert.deepEqual(open.querySelectorAll('option').map(x => [x.getAttribute('value'), x.hasAttribute('selected')]), [['', false], ['test1', false], ['test2', true]]);
  assert.equal(open.querySelector('[data-mc="ext-go"]').disabled, true);
  assert.ok(open.querySelector('.mc-x-q') === null, 'no question without the line');
  const line = "devtool release create --env test2 --note 'two words'";
  const ready = dom(draw(s, blankView({ run: run({ plan: 'p1', line }) })));
  assert.equal(ready.querySelector('.mc-x-line').textContent, line);
  assert.equal(words(ready.querySelector('.mc-x-q')), '确认运行？');
  assert.equal(ready.querySelector('[data-mc="ext-go"]').disabled, false);
  assert.equal(ready.querySelector('[data-mc="ext-go"]').getAttribute('aria-describedby'), ready.querySelector('.mc-x-line').id);
  const changing = dom(draw(s, blankView({ run: run({ line, busy: true }) })));
  assert.equal(changing.querySelector('[data-mc="ext-go"]').disabled, true, 'the line is not the one for the new values');
  assert.equal(dom(draw(s, blankView({ run: run({ plan: 'p1', line }) }), { off: true })).querySelector('[data-mc="ext-go"]').disabled, true);
  const unsure = dom(draw(s, blankView({ unsure: new Set(['devtools/deploy']) })));
  assert.equal(unsure.querySelector('[data-mc="ext-plan"]').disabled, true);
  assert.match(words(unsure.querySelector('.mc-x-note')), /「发到测试环境」可能已经运行，请先核对。已核对/);
});

test('text from files, commands and typing never turns into markup or actions', () => {
  const bad = '"><img src=x onerror=alert(1)><button data-mc="start">';
  const s = section({ name: bad, asks: [{ name: 'req', label: bad, hint: bad, recent: [bad] }], kept: [{ name: 'kept', label: bad, hint: bad, value: bad, recent: [bad] }], settings: [{ id: 'repo', label: bad }],
    cards: [card('a', bad), card('b', bad, { missing: ['req'] }), card('c', bad, { missing: ['repo'] }), card('d', bad)],
    buttons: [button('run', bad, { ask: [{ id: 'env', label: bad, options: [bad], example: bad, optional: true }, { id: 'x', label: bad, options: [], example: bad, optional: false }] })] });
  const view = blankView({ entries: new Map([['devtools/a', answer([row({ status: bad, tone: bad, key: bad, title: bad, note: bad, time: bad, link: bad })])], ['devtools/d', failed('EXT_FAILED', { message: bad, login: bad, help: bad, refused: [bad] })]]),
    drafts: new Map([['devtools/req', bad]]), wrong: new Map([['devtools/req', bad]]), editing: 'devtools',
    run: { id: 'devtools/run', values: new Map([['env', bad], ['x', bad]]), plan: 'p', line: bad, busy: false, error: bad } });
  const html = draw(s, view) + mcxDrawer(s, s.cards[0], view.entries.get('devtools/a'), tools);
  assert.doesNotMatch(html, /<img/);
  const el = dom(html);
  assert.ok(el.querySelector('[data-mc="start"]') === null);
  assert.ok(el.querySelector('img') === null);
  assert.ok(el.querySelectorAll('button').every(b => /^(ext-|runs-close$)/.test(b.dataset.mc)));
});

test('frames differ only when the structure does, so a changed row paints one part', () => {
  const s = section({ cards: [card('a', '一'), card('b', '二')] });
  const parts = (entries) => mcxParts(s, blankView({ entries: new Map(entries) }), tools);
  const loading = parts([]), half = parts([['devtools/a', answer([row({ key: '#1' })])]]), broken = parts([['devtools/a', failed('EXT_MISSING')]]);
  assert.equal(mcxFrame(loading), mcxFrame(half));
  assert.deepEqual(half.filter((p, i) => p.html !== loading[i].html).map(p => p.id), ['devtools/top', 'devtools/card:a']);
  assert.notEqual(mcxFrame(loading), mcxFrame(broken), 'a note takes the place of a card');
});

test('the drawer lists every row in the command’s order, with notes, and says when some are left out', () => {
  const rows = Array.from({ length: 50 }, (_, i) => row({ status: '通过', tone: 'done', key: '#' + i, note: i === 1 ? '9 个用例' : '' }));
  const s = section({ cards: [card('ci', '流水线')] });
  const el = dom(mcxDrawer(s, s.cards[0], answer(rows, { total: 73 }), tools));
  assert.equal(words(el.querySelector('.mc-drawer-title')), '流水线73');
  assert.deepEqual(el.querySelectorAll('li').slice(0, 2).map(words), ['通过#0', '通过#19 个用例']);
  assert.match(words(el.querySelector('.mc-drawer-body')), /只显示前 50 条。$/);
  assert.equal(words(el.querySelector('.mc-drawer-foot')), '读取于 11:40');
  assert.equal(el.querySelector('[data-mc="ext-retry"]').dataset.key, 'devtools/ci');
});

// ── In the panel. ──

const later = () => {
  const x = {};
  x.promise = new Promise(resolve => { x.resolve = resolve; });
  return x;
};
const caps = { list: true, search: true, get: true, comments: true, directory: false };
const connection = { id: 'c1', name: 'Island', workspace: 'Coast', user: 'Lee', api: 'https://api.example.test', web: 'https://board.example.test', profile: 'island', capabilities: caps };
const issue = { id: 'i1', key: 'LAB-1', title: 'Scroll position', mine: true, project: 'Web', status: 'todo', priority: 'high', updated: '2026-09-15T09:00:00Z' };
const other = { ...issue, id: 'i2', key: 'LAB-2', title: 'Another one' };
const pipelines = Array.from({ length: 4 }, (_, i) => row({ status: '通过', tone: 'done', key: '#48' + i, link: (i === 1 ? 'http' : 'https') + '://ci.example.test/p/48' + i }));
const devtools = (extra = {}) => section({
  cards: [card('req', '需求'), card('mrs', '合并请求', { rows: 2 }), card('ci', '流水线', { rows: 1 })],
  buttons: [button('run', '触发流水线'), button('deploy', '发到测试环境', { ask: [{ id: 'env', label: '环境', options: ['test1', 'test2'], example: '', optional: false }, { id: 'note', label: '备注', options: [], example: '', optional: true }] })], ...extra });
const answers = {
  req: { rows: [row({ status: '开发中', tone: 'run', key: 'DEV-1', note: 'Lin', link: 'https://dev.example.test/DEV-1' })], total: 1 },
  mrs: { rows: [row({ tone: 'wait', key: '!318', title: 'Restore scroll' })], total: 1 },
  ci: { rows: pipelines, total: 4 },
};

// A page with an issue open; `routes` answer the requests by name, an object or a function of the payload.
async function mount(routes = {}, { panel: options = {}, open = true } = {}) {
  const page = openPage();
  const root = page.doc.createElement('div');
  page.doc.body.append(root);
  const requests = [];
  const all = {
    state: { enabled: true, active: 'c1', connections: [structuredClone(connection)], bindings: [], areas: [] },
    list: { items: [issue, other], hasMore: false },
    detail: p => ({ ok: true, issue: { ...(p.issueId === issue.id ? issue : other), body: 'Body', facts: {} }, comments: [], editable: ['title', 'status', 'priority'] }),
    extensionIssue: { sections: [devtools()] },
    extensionQuery: p => ({ ok: true, at: Date.now(), ...structuredClone(answers[p.card]) }),
    extensionBoard: p => ({ ok: true, at: Date.now(), ...structuredClone(answers[p.card]) }),
    extensionPlan: p => p.button === 'run' ? { ok: true, plan: 'plan-run', line: 'devtool ci run --branch list' } :
      p.values.env ? { ok: true, plan: 'plan-' + p.values.env, line: `devtool release create --env ${p.values.env}` } : { ok: false, error: 'EXT_NEEDS', missing: ['env'] },
    extensionRun: { message: 'Pipeline #485 created', after: ['ci'] },
    ...routes,
  };
  const panel = new MulticaPanel({
    root, bar: page.doc.createElement('div'), lang: 'zh', reduced: true, changed() {}, invalidateRead() {}, statusOf() {}, grouped() {}, onPlace() {},
    request: async (op, payload) => {
      requests.push([op, payload]);
      const reply = all[op];
      return typeof reply === 'function' ? reply(payload) : reply ? { ok: true, ...structuredClone(reply) } : { ok: false, error: 'UNSUPPORTED' };
    },
    ...options,
  });
  const find = (selector) => root.querySelector(selector);
  const btn = (mc, key) => find(`[data-mc="${mc}"]${key === undefined ? '' : `[data-key="${key}"]`}`);
  const ui = {
    ...page, root, panel, requests, routes: all, find, btn,
    slot: () => find('.mc-x-slot'),
    text: () => words(find('.mc-x-slot')),
    card: (name) => [...root.querySelectorAll('.mc-x-card')].find(x => x.querySelector('.mc-x-k').textContent === name),
    field: (key) => find(`[data-field="ext-value"][data-key="${key}"], [data-field="ext-ask"][data-key="${key}"]`),
    ops: (name) => requests.filter(([op]) => op === name).map(([, payload]) => payload),
    tap: async (mc, key) => {
      const el = btn(mc, key);
      assert.ok(el, `missing ${mc} ${key ?? ''}`);
      page.click(el);
      await settle();
    },
    fill: (key, value) => {
      const el = ui.field(key);
      el.focus();
      el.select();
      page.put(el, value);
    },
    choose: async (key, value) => {
      const el = ui.field(key);
      el.focus();
      el.value = value;
      page.fire(el, 'change');
      await settle();
    },
    detail: async (i) => {
      page.click(find(`[data-mc="detail"][data-i="${i}"]`));
      await settle();
    },
  };
  await panel.open();
  await settle();
  if (open) await ui.detail(0);
  return ui;
}

test('without an extension the question is asked once per opened issue, and nothing appears or moves', async () => {
  const side = async (extensionIssue) => {
    const ui = await mount({ extensionIssue });
    const out = ui.find('.mc-side').innerHTML, asked = ui.requests.filter(([op]) => op.startsWith('extension'));
    assert.equal(ui.slot().innerHTML, '');
    await ui.detail(1);
    assert.equal(ui.ops('extensionIssue').length, 2);
    ui.panel.close();
    return { out, asked };
  };
  const none = await side({ sections: [] }), unknown = await side(() => ({ ok: false, error: 'UNSUPPORTED' })), silent = await side(() => { throw new Error('gone'); });
  assert.deepEqual(none.asked, [['extensionIssue', { connectionId: 'c1', issueId: 'i1' }]]);
  assert.equal(none.out, unknown.out);
  assert.equal(none.out, silent.out);
});

test('the cards load one after another once the issue is drawn, first in the side column', async () => {
  let going = 0, most = 0;
  const waits = [];
  const ui = await mount({ extensionQuery: p => {
    const x = later();
    most = Math.max(most, ++going);
    waits.push(() => { going--; x.resolve({ ok: true, at: Date.now(), ...answers[p.card] }); });
    return x.promise;
  } });
  assert.ok(ui.find('.mc-side').children[0] === ui.slot(), 'above the properties');
  assert.equal(ui.find('.mc-detail .mc-title').textContent, 'Scroll position', 'the issue waits for nothing');
  assert.ok(ui.panel.busy === null, 'and nothing is locked');
  assert.deepEqual(ui.ops('extensionQuery'), [{ connectionId: 'c1', issueId: 'i1', key: 'devtools', card: 'req' }], 'only the first one so far');
  assert.equal(ui.slot().querySelectorAll('.mc-x-sk').length, 3);
  for (let i = 0; i < 3; i++) {
    waits[i]();
    await settle();
  }
  assert.deepEqual(ui.ops('extensionQuery').map(p => p.card), ['req', 'mrs', 'ci']);
  assert.equal(most, 1);
  assert.match(ui.text(), /研发工具刚刚需求开发中DEV-1Lin合并请求!318Restore scroll流水线通过#480查看全部 4 条触发流水线发到测试环境/);
  ui.panel.close();
});

test('an answer for an issue that was left changes nothing on the next one and is there on the way back', async () => {
  const first = later();
  const ui = await mount({ extensionIssue: p => ({ ok: true, sections: p.issueId === 'i1' ? [devtools({ buttons: [] })] : [] }), extensionQuery: p => p.card === 'req' ? first.promise : { ok: true, at: Date.now(), ...answers[p.card] } });
  await ui.detail(1);
  assert.equal(ui.slot().innerHTML, '');
  first.resolve({ ok: true, at: Date.now(), ...answers.req });
  await settle();
  assert.equal(ui.slot().innerHTML, '', 'the late answer belongs to the other issue');
  assert.deepEqual(ui.ops('extensionQuery').map(p => p.card), ['req'], 'its other cards are not asked for any more');
  ui.click(ui.find('[data-mc="detail"][data-i="0"]'));
  await next();
  await next();
  assert.match(ui.text(), /开发中DEV-1/, 'at once, before any new answer');
  await settle();
  assert.match(ui.text(), /!318/);
  ui.panel.close();
});

test('the next issue shows the known cards as loading until its own answer is here', async () => {
  const slow = later();
  const ui = await mount({ extensionIssue: p => p.issueId === 'i1' ? { ok: true, sections: [devtools({ asks: [reqAsk], cards: [card('req', '需求', { missing: ['req'] }), card('ci', '流水线', { missing: ['branch'] })] })] } : slow.promise });
  await ui.detail(1);
  assert.deepEqual(ui.slot().querySelectorAll('.mc-x-k').map(x => x.textContent), ['需求'], 'cards that were left out stay out');
  assert.equal(ui.slot().querySelectorAll('.mc-x-sk').length, 1);
  assert.ok(ui.btn('ext-plan', 'devtools/run').disabled && ui.btn('ext-refresh', 'devtools').disabled, 'nothing to click yet');
  slow.resolve({ ok: true, sections: [] });
  await settle();
  assert.equal(ui.slot().innerHTML, '');
  ui.panel.close();
});

test('cards on the connected CLI come last in the panel’s own line, one at a time, and a click in between does not strand them', async () => {
  const lists = { ...caps, runs: true, usage: true, commentStdin: true };
  const waits = [];
  const ui = await mount({
    state: { enabled: true, active: 'c1', connections: [{ ...connection, capabilities: lists }], bindings: [], areas: [] },
    runs: { runs: [{ id: 'r1', agent: 'Helper', status: 'done' }] }, usage: { usage: { total: 10 } },
    extensionIssue: { sections: [section({ key: 'board', name: '看板', cards: [card('a', '一', { lane: 'board' }), card('b', '二', { lane: 'board' })] })] },
    extensionBoard: p => { const x = later(); waits.push(() => x.resolve({ ok: true, at: Date.now(), rows: [row({ key: p.card })], total: 1 })); return x.promise; },
    comment: p => ({ ok: true, issueId: p.issueId, commentId: 'x1' }),
  });
  assert.deepEqual(ui.requests.map(([op]) => op), ['state', 'list', 'detail', 'extensionIssue', 'runs', 'usage', 'extensionBoard']);
  assert.equal(ui.panel.busy.op, 'extensionBoard');
  assert.equal(ui.panel.busy.quiet, true, 'the page stays usable');
  const box = ui.find('[data-field="comment-body"]');
  box.focus();
  ui.put(box, 'Looks good');
  ui.click(ui.btn('comment'));
  await settle();
  assert.equal(ui.ops('comment').length, 0, 'the click waits for the read');
  waits[0]();
  await settle();
  assert.equal(ui.ops('comment').length, 1);
  assert.deepEqual(ui.ops('extensionBoard').map(p => p.card), ['a', 'b'], 'the second card goes on after the click');
  waits[1]();
  await settle();
  assert.match(ui.text(), /一a二b/);
  ui.panel.close();
});

test('Esc stops a card on the connected CLI, which says so and can be asked again', async () => {
  const never = later();
  const ui = await mount({ extensionIssue: { sections: [section({ cards: [card('a', '一', { lane: 'board' }), card('b', '二', { lane: 'board' })] })] }, extensionBoard: () => never.promise });
  assert.equal(ui.panel.back(), true);
  assert.ok(ui.panel.busy === null);
  assert.match(ui.text(), /已停止重试/, 'said once: every card was stopped');
  assert.equal(ui.ops('extensionBoard').length, 1, 'the others are not asked for');
  ui.routes.extensionBoard = { rows: [], total: 0, at: Date.now() };
  await ui.tap('ext-retry');
  assert.equal(ui.ops('extensionBoard').length, 3);
  assert.match(ui.text(), /一暂无二暂无/);
  ui.panel.close();
});

test('a lost sign-in on the connected CLI is handled like everywhere else, and what was read is gone', async () => {
  const ui = await mount({ extensionIssue: { sections: [section({ cards: [card('a', '一'), card('b', '二', { lane: 'board' })] })] }, extensionQuery: { rows: [row({ key: 'private' })], total: 1, at: Date.now() },
    extensionBoard: () => ({ ok: false, error: 'AUTH_REQUIRED' }) });
  assert.ok(ui.panel.detail === null);
  assert.match(ui.root.textContent, /登录已失效/);
  assert.equal(ui.panel.extensionIssue.views.size, 0);
  ui.panel.close();
});

test('a change to the issue reads the sections again without taking the rows away', async () => {
  const again = later();
  const ui = await mount({ edit: p => ({ ok: true, issue: { ...issue, status: p.changes[0].value, updated: '2026-09-15T10:00:00Z' } }) });
  const before = ui.text();
  ui.routes.extensionQuery = () => again.promise;
  ui.click(ui.find('[data-mc="prop"][data-key="status"]'));
  await next();
  ui.click(ui.find('.mc-pop [data-mc="menu-pick"][data-i="2"]'));
  await settle();
  assert.equal(ui.ops('edit').length, 1);
  assert.equal(ui.ops('extensionIssue').length, 2);
  assert.equal(ui.text(), before, 'the rows stay while their commands are asked again');
  assert.equal(ui.ops('extensionQuery').at(-1).fresh, undefined, 'from the service’s memory when nothing changed');
  again.resolve({ ok: true, at: Date.now(), rows: [row({ key: 'DEV-9' })], total: 1 });
  await settle();
  assert.match(ui.text(), /DEV-9/);
  ui.panel.close();
});

test('a value that comes with the discussion is waited for before the page asks for it', async () => {
  const talk = later();
  let found = false;
  const ui = await mount({
    detail: p => p.discussion ? talk.promise : { ok: true, issue: { ...issue, body: 'Body', facts: {} }, deferred: true, editable: [] },
    extensionIssue: () => ({ ok: true, sections: [found ? devtools() : devtools({ asks: [reqAsk], cards: [card('req', '需求', { missing: ['req'] }), card('mrs', '合并请求')] })] }),
  });
  assert.ok(ui.field('devtools/req') === null, 'not asked for yet');
  assert.match(ui.text(), /!318/, 'cards that need nothing are there');
  found = true;
  talk.resolve({ ok: true, issue: { id: 'i1', key: 'LAB-1' }, comments: [] });
  await settle();
  assert.equal(ui.ops('extensionIssue').length, 2);
  assert.match(ui.text(), /开发中DEV-1/);
  ui.panel.close();
  // Given up or failed, the discussion no longer holds the question back.
  const gone = later();
  const alone = await mount({ detail: p => p.discussion ? gone.promise : { ok: true, issue: { ...issue, body: 'Body', facts: {} }, deferred: true, editable: [] },
    extensionIssue: { sections: [devtools({ asks: [reqAsk], cards: [card('req', '需求', { missing: ['req'] })] })] } });
  assert.ok(alone.field('devtools/req') === null);
  gone.resolve({ ok: false, error: 'TIMEOUT' });
  await settle();
  assert.ok(alone.field('devtools/req'));
  alone.panel.close();
});

// An issue whose discussion comes later than its text, at every reading; `talks` are those still on their way.
const split = () => {
  const talks = [];
  const detail = p => {
    if (!p.discussion) return { ok: true, issue: { ...issue, body: 'Body', facts: {} }, deferred: true, editable: ['status'] };
    talks.push(later());
    return talks.at(-1).promise;
  };
  return { talks, detail, arrive: async () => {
    talks.shift().resolve({ ok: true, issue: { id: 'i1', key: 'LAB-1' }, comments: [] });
    await settle();
  } };
};

test('an older answer about the sections that comes late changes nothing', async () => {
  const asks = [], board = split();
  const lacking = { ok: true, sections: [devtools({ asks: [reqAsk], cards: [card('req', '需求', { missing: ['req'] })] })] };
  const ui = await mount({ detail: board.detail, extensionIssue: () => { asks.push(later()); return asks.at(-1).promise; } });
  await board.arrive();
  assert.equal(asks.length, 2, 'asked again with what came with the discussion');
  asks[1].resolve({ ok: true, sections: [devtools()] });
  await settle();
  const now = ui.text(), queries = ui.ops('extensionQuery').length;
  assert.match(now, /开发中DEV-1/);
  asks[0].resolve(lacking);
  await settle();
  assert.equal(ui.text(), now);
  assert.ok(ui.field('devtools/req') === null);
  assert.equal(ui.ops('extensionQuery').length, queries);
  ui.panel.close();
});

test('a question about the sections that was open while a value was kept does not bring its field back', async () => {
  const s = keeper(), ui = await mount(s.routes), slow = later(), before = s.sections();
  ui.routes.extensionIssue = () => slow.promise;
  ui.panel.extensionIssue.open();
  ui.fill('devtools/req', 'DEV-1');
  await ui.tap('ext-keep', 'devtools/req');
  assert.match(ui.text(), /开发中DEV-1/);
  slow.resolve({ ok: true, sections: before });
  await settle();
  assert.ok(ui.field('devtools/req') === null);
  assert.match(ui.text(), /开发中DEV-1/);
  ui.panel.close();
});

test('a re-read after a change asks once the whole issue is here, and until then nothing on show moves', async () => {
  const board = split();
  const ui = await mount({ detail: board.detail, edit: p => ({ ok: true, issue: { ...issue, status: p.changes[0].value, updated: '2026-09-15T10:00:00Z' } }) });
  await board.arrive();
  const before = ui.text(), asked = ui.ops('extensionIssue').length;
  ui.click(ui.find('[data-mc="prop"][data-key="status"]'));
  await next();
  ui.click(ui.find('.mc-pop [data-mc="menu-pick"][data-i="2"]'));
  await settle();
  assert.equal(ui.ops('edit').length, 1);
  assert.equal(board.talks.length, 1, 'the text was read again, its discussion is on its way');
  assert.equal(ui.ops('extensionIssue').length, asked, 'the properties a value may stand in are not here yet');
  assert.equal(ui.text(), before);
  await board.arrive();
  assert.equal(ui.ops('extensionIssue').length, asked + 1);
  ui.panel.close();
});

test('a card still being asked when the discussion comes is asked again only if it gets through', async () => {
  for (const [first, times] of [[{ ok: false, error: 'TIMEOUT' }, 1], [{ ok: true, at: Date.now(), ...answers.req }, 2]]) {
    const slow = later(), board = split();
    let waits = true;
    const ui = await mount({ detail: board.detail, extensionQuery: p => {
      if (p.card !== 'req' || !waits) return { ok: true, at: Date.now(), ...answers[p.card] };
      waits = false;
      return slow.promise;
    } });
    await board.arrive();
    assert.equal(ui.ops('extensionQuery').length, 1, 'still the first card');
    slow.resolve(first);
    await settle();
    assert.equal(ui.ops('extensionQuery').filter(p => p.card === 'req').length, times, first.error || 'its value may be another one now');
    assert.match(ui.text(), first.ok ? /开发中DEV-1/ : /没有回应重试/);
    assert.match(ui.text(), /!318/);
    ui.panel.close();
  }
});

test('typing, keeping and choosing work while the board is being read', async () => {
  const slow = later(), s = keeper();
  const waiting = s.sections;
  s.sections = () => waiting().map(x => ({ ...x, cards: [...x.cards, card('b', '看板', { lane: 'board' })] }));
  const ui = await mount({ ...s.routes, extensionBoard: () => slow.promise });
  assert.equal(ui.panel.busy.op, 'extensionBoard');
  ui.fill('devtools/req', 'DEV-1');
  ui.press('Enter');
  await settle();
  assert.deepEqual(ui.ops('extensionKeep').map(p => p.value), ['DEV-1'], 'what was typed is not lost');
  assert.match(ui.text(), /开发中DEV-1/);
  await ui.tap('ext-plan', 'devtools/deploy');
  await ui.choose('env', 'test2');
  assert.equal(ui.find('.mc-x-line').textContent, 'devtool release create --env test2');
  assert.equal(ui.panel.busy.op, 'extensionBoard', 'all along');
  ui.panel.close();
});

// A service that keeps the value typed for the issue, as the sections then show.
const keeper = (start = '') => {
  const s = { value: start };
  s.sections = () => [s.value ? devtools({ kept: [{ ...reqAsk, recent: ['DEV-7'], value: s.value }] }) : devtools({ asks: [{ ...reqAsk, recent: ['DEV-7'] }], cards: [card('req', '需求', { missing: ['req'] }), card('mrs', '合并请求', { missing: ['req'] }), card('ci', '流水线', { rows: 1 })] })];
  s.routes = { extensionIssue: () => ({ ok: true, sections: s.sections() }), extensionKeep: p => { s.value = p.value; return { ok: true, sections: s.sections() }; },
    extensionQuery: p => ({ ok: true, at: Date.now(), ...(p.card === 'req' ? { rows: [row({ status: '开发中', key: s.value })], total: 1 } : answers[p.card]) }) };
  return s;
};

test('a value is typed once, kept with Enter, loads the cards that waited and can be corrected or cleared', async () => {
  const ui = await mount(keeper().routes);
  assert.deepEqual(ui.ops('extensionQuery').map(p => p.card), ['ci'], 'only the card that lacks nothing was asked for');
  assert.equal(words(ui.card('合并请求')), '合并请求等需求号');
  assert.ok(ui.btn('ext-edit') === null);
  const field = ui.field('devtools/req');
  assert.equal(ui.doc.querySelector('#' + field.getAttribute('list')).children[0].getAttribute('value'), 'DEV-7');
  ui.fill('devtools/req', ' DEV-1 ');
  ui.press('Enter');
  await settle();
  assert.deepEqual(ui.ops('extensionKeep'), [{ connectionId: 'c1', issueId: 'i1', key: 'devtools', name: 'req', value: 'DEV-1' }]);
  assert.match(ui.text(), /开发中DEV-1合并请求!318/);
  assert.ok(ui.field('devtools/req') === null);
  const pen = () => ui.btn('ext-edit', 'devtools');
  assert.ok(ui.doc.activeElement === pen(), 'the field is gone: focus goes to where the value is now');
  assert.match(pen().getAttribute('aria-label'), /修改 需求号 DEV-1/);
  // Corrected.
  await ui.tap('ext-edit', 'devtools');
  assert.ok(ui.doc.activeElement === ui.field('devtools/req'));
  assert.equal(ui.field('devtools/req').getAttribute('value'), 'DEV-1');
  const old = ui.ops('extensionQuery').length;
  ui.fill('devtools/req', 'DEV-2');
  await ui.tap('ext-keep', 'devtools/req');
  assert.equal(ui.ops('extensionKeep').at(-1).value, 'DEV-2');
  assert.ok(ui.ops('extensionQuery').length > old);
  assert.match(ui.text(), /DEV-2/);
  assert.doesNotMatch(ui.text(), /DEV-1/, 'rows of the old value are not left standing');
  // Esc puts the correction away without a change.
  await ui.tap('ext-edit', 'devtools');
  ui.fill('devtools/req', 'typo');
  assert.equal(ui.panel.back(), true);
  assert.ok(ui.field('devtools/req') === null);
  assert.ok(ui.doc.activeElement === pen());
  await ui.tap('ext-edit', 'devtools');
  assert.equal(ui.field('devtools/req').getAttribute('value'), 'DEV-2');
  // Cleared.
  await ui.tap('ext-forget', 'devtools/req');
  assert.equal(ui.ops('extensionKeep').at(-1).value, '');
  assert.ok(pen() === null);
  assert.ok(ui.doc.activeElement === ui.field('devtools/req'));
  assert.equal(words(ui.card('合并请求')), '合并请求等需求号');
  ui.panel.close();
});

test('rows of the old value are gone before the new ones are here, and stay gone when those fail', async () => {
  const s = keeper('DEV-1'), ui = await mount(s.routes), slow = later();
  assert.match(ui.text(), /开发中DEV-1/);
  ui.routes.extensionQuery = p => p.card === 'req' ? slow.promise : { ok: true, at: Date.now(), ...answers[p.card] };
  await ui.tap('ext-edit', 'devtools');
  ui.fill('devtools/req', 'DEV-2');
  await ui.tap('ext-keep', 'devtools/req');
  assert.doesNotMatch(ui.text(), /DEV-1/, 'they would pass for those of the new value');
  assert.equal(ui.card('需求').querySelectorAll('.mc-x-sk').length, 1);
  slow.resolve({ ok: false, error: 'TIMEOUT' });
  await settle();
  assert.equal(words(ui.card('需求')), '需求程序 没有回应重试');
  ui.panel.close();
});

test('a value typed on an earlier visit can still be corrected', async () => {
  const ui = await mount(keeper('DEV-5').routes);
  assert.ok(ui.field('devtools/req') === null, 'it is known: nothing asks for it');
  assert.equal(ui.btn('ext-edit', 'devtools').title, '需求号 DEV-5');
  ui.panel.close();
});

test('a refused or empty value says why at the field and keeps what was typed', async () => {
  const s = keeper(), ui = await mount(s.routes);
  await ui.tap('ext-keep', 'devtools/req');
  assert.equal(ui.ops('extensionKeep').length, 0);
  assert.match(words(ui.card('需求')), /请先填写。/);
  assert.equal(ui.field('devtools/req').getAttribute('aria-invalid'), 'true');
  assert.ok(ui.doc.activeElement === ui.field('devtools/req'));
  ui.fill('devtools/req', 'x'.repeat(501));
  assert.doesNotMatch(words(ui.card('需求')), /请先填写/, 'typing takes the reason away');
  await ui.tap('ext-keep', 'devtools/req');
  assert.match(words(ui.card('需求')), /最多 500 字/);
  for (const [error, why] of [['INVALID_PARAMS', /这个值不能用/], ['STORE_FAILED', /没能记住/]]) {
    ui.routes.extensionKeep = () => ({ ok: false, error });
    ui.fill('devtools/req', '-x');
    await ui.tap('ext-keep', 'devtools/req');
    assert.match(words(ui.card('需求')), why);
    assert.equal(ui.field('devtools/req').getAttribute('value'), '-x');
  }
  ui.panel.close();
});

test('cards that arrive while a value is typed leave the field and its caret alone; a full redraw brings both back', async () => {
  const slow = later(), s = keeper();
  const ui = await mount({ ...s.routes, extensionQuery: () => slow.promise });
  ui.fill('devtools/req', 'DEV-1');
  const field = ui.field('devtools/req');
  slow.resolve({ ok: true, at: Date.now(), ...answers.ci });
  await settle();
  assert.match(ui.text(), /#480/);
  assert.ok(ui.field('devtools/req') === field, 'the same field');
  assert.ok(ui.doc.activeElement === field);
  let caret;
  Object.assign(field, { selectionStart: 2, selectionEnd: 2 });
  const create = Object.getPrototypeOf(field);
  create.setSelectionRange = function (a, b) { caret = [a, b]; };
  try {
    ui.panel.paintSide();
  } finally { delete create.setSelectionRange; }
  assert.ok(ui.field('devtools/req') !== field);
  assert.ok(ui.doc.activeElement === ui.field('devtools/req'));
  assert.equal(ui.field('devtools/req').getAttribute('value'), 'DEV-1');
  assert.deepEqual(caret, [2, 2]);
  ui.panel.close();
});

test('refresh asks this extension’s cards again, freshly, with the rows in place', async () => {
  const two = [devtools({ buttons: [] }), section({ key: 'other', name: '别的', cards: [card('x', '其他')] })];
  const ui = await mount({ extensionIssue: { sections: two }, extensionQuery: p => ({ ok: true, at: Date.now(), ...(answers[p.card] || { rows: [], total: 0 }) }) });
  const before = ui.ops('extensionQuery').length, slow = later();
  ui.routes.extensionQuery = () => slow.promise;
  await ui.tap('ext-refresh', 'devtools');
  assert.ok(ui.doc.activeElement === ui.btn('ext-refresh', 'devtools'), 'focus stays through the redraw');
  assert.ok(ui.btn('ext-refresh', 'devtools').classList.contains('mc-x-turn'));
  assert.match(ui.text(), /开发中DEV-1/);
  ui.routes.extensionQuery = { rows: [row({ key: 'new' })], total: 1, at: Date.now() };
  slow.resolve({ ok: true, rows: [row({ key: 'new' })], total: 1, at: Date.now() });
  await settle();
  const asked = ui.ops('extensionQuery').slice(before);
  assert.deepEqual(asked.map(p => [p.key, p.card, p.fresh]), [['devtools', 'req', true], ['devtools', 'mrs', true], ['devtools', 'ci', true]]);
  assert.doesNotMatch(ui.text(), /DEV-1/);
  ui.panel.close();
});

test('reloading the issue by hand runs the commands again, opening it does not', async () => {
  const ui = await mount();
  assert.ok(ui.ops('extensionQuery').every(p => p.fresh === undefined));
  const before = ui.ops('extensionQuery').length;
  ui.panel.act('refresh-issue', { dataset: {} });
  await settle();
  assert.deepEqual(ui.ops('extensionQuery').slice(before).map(p => p.fresh), [true, true, true]);
  ui.panel.close();
});

test('a program that is not signed in is asked once; its command can be copied and everything tried again', async () => {
  const login = { ok: false, error: 'EXT_FAILED', message: '请先登录，运行 devtool auth login', login: 'devtool auth login' };
  const named = devtools();
  for (const c of [...named.cards, ...named.buttons]) c.program = 'devtool';
  const copied = [];
  const ui = await mount({ extensionIssue: { sections: [named] }, extensionQuery: () => login });
  ui.win.navigator = { clipboard: { writeText: async value => copied.push(value) } };
  assert.equal(ui.ops('extensionQuery').length, 1, 'the other cards would only hear the same');
  assert.equal(ui.text(), '研发工具devtool 说：请先登录，运行 devtool auth login复制命令重试');
  await ui.tap('ext-copy');
  assert.deepEqual(copied, ['devtool auth login']);
  assert.match(ui.root.textContent, /命令已复制/);
  ui.routes.extensionQuery = p => ({ ok: true, at: Date.now(), ...answers[p.card] });
  await ui.tap('ext-retry');
  assert.deepEqual(ui.ops('extensionQuery').slice(1).map(p => [p.card, p.fresh]), [['req', true], ['mrs', true], ['ci', true]]);
  assert.match(ui.text(), /开发中DEV-1.*触发流水线/);
  assert.ok(ui.doc.activeElement === ui.btn('ext-refresh', 'devtools'), 'the button is gone, focus stays in the part');
  ui.panel.close();
});

test('a missing program offers its page through the link preview; one failed card is tried again alone', async () => {
  const opened = [];
  const ui = await mount({ extensionQuery: () => ({ ok: false, error: 'EXT_MISSING', help: 'https://docs.example.test/devtool' }) }, { panel: { openWeb: async url => { opened.push(url); return true; } } });
  assert.equal(ui.text(), '研发工具没找到要用的程序安装说明重新找', 'without a name every card is asked, and it is still said once');
  await ui.tap('ext-help');
  assert.equal(ui.find('.mc-url').textContent, 'https://docs.example.test/devtool');
  await ui.tap('web-go');
  assert.deepEqual(opened, ['https://docs.example.test/devtool']);
  ui.routes.extensionQuery = p => p.card === 'mrs' ? { ok: false, error: 'TIMEOUT' } : { ok: true, at: Date.now(), ...answers[p.card] };
  await ui.tap('ext-retry');
  assert.match(words(ui.card('合并请求')), /程序 没有回应重试/);
  assert.match(ui.text(), /开发中DEV-1/);
  const before = ui.ops('extensionQuery').length;
  await ui.tap('ext-retry', 'devtools/mrs');
  assert.deepEqual(ui.ops('extensionQuery').slice(before).map(p => p.card), ['mrs']);
  ui.panel.close();
});

test('a value that got lost on the way leaves the card out instead of loading for ever', async () => {
  const ui = await mount({ extensionQuery: p => p.card === 'mrs' ? { ok: false, error: 'EXT_NEEDS', missing: ['branch'] } : { ok: true, at: Date.now(), ...answers[p.card] } });
  assert.deepEqual(ui.slot().querySelectorAll('.mc-x-k').map(x => x.textContent), ['需求', '流水线']);
  ui.panel.close();
});

test('an empty setting leads to the extension tab, also while the board is being read, and coming back asks again', async () => {
  const went = [], talk = later();
  let filled = false;
  const ui = await mount({
    detail: p => p.discussion ? talk.promise : { ok: true, issue: { ...issue, body: 'Body', facts: {} }, deferred: true, editable: [] },
    extensionIssue: () => ({ ok: true, sections: [filled ? devtools() : devtools({ settings: [{ id: 'repo', label: '默认仓库' }], cards: [card('req', '需求'), card('ci', '流水线', { missing: ['repo'] })], buttons: [] })] }),
  });
  assert.match(ui.text(), /默认仓库未设置去填写/);
  ui.panel.openExtensions = key => { went.push(key); ui.panel.act('settings', null); };
  await ui.tap('ext-settings', 'devtools');
  assert.deepEqual(went, [], 'the discussion is still being read');
  talk.resolve({ ok: true, issue: { id: 'i1', key: 'LAB-1' }, comments: [] });
  await settle();
  assert.deepEqual(went, ['devtools'], 'the click is not lost although the column was drawn again');
  assert.equal(ui.panel.page, 'settings');
  filled = true;
  const before = ui.ops('extensionIssue').length;
  ui.panel.back();
  await settle();
  assert.equal(ui.ops('extensionIssue').length, before + 1);
  assert.match(ui.text(), /流水线通过#480/);
  ui.panel.close();
});

test('a button shows its exact line first and runs it once after the confirmation', async () => {
  const ui = await mount();
  const queries = ui.ops('extensionQuery').length;
  await ui.tap('ext-plan', 'devtools/run');
  assert.deepEqual(ui.ops('extensionPlan'), [{ connectionId: 'c1', issueId: 'i1', key: 'devtools', button: 'run', values: {} }]);
  assert.equal(ui.find('.mc-x-line').textContent, 'devtool ci run --branch list');
  assert.ok(ui.doc.activeElement === ui.btn('ext-cancel'), 'the harmless answer comes first');
  assert.equal(ui.ops('extensionRun').length, 0);
  await ui.tap('ext-cancel');
  assert.ok(ui.find('.mc-x-ask') === null);
  assert.ok(ui.doc.activeElement === ui.btn('ext-plan', 'devtools/run'));
  await ui.tap('ext-plan', 'devtools/run');
  assert.equal(ui.panel.back(), true, 'Esc puts the question away and stays on the issue');
  assert.ok(ui.panel.detail && !ui.find('.mc-x-ask'));
  await ui.tap('ext-plan', 'devtools/run');
  await ui.tap('ext-plan', 'devtools/run');
  assert.ok(ui.find('.mc-x-ask') === null, 'the button closes what it opened');
  await ui.tap('ext-plan', 'devtools/run');
  const slow = later();
  ui.routes.extensionRun = () => slow.promise;
  await ui.tap('ext-go');
  ui.panel.act('ext-go', ui.btn('ext-go'));
  await settle();
  assert.deepEqual(ui.ops('extensionRun'), [{ connectionId: 'c1', plan: 'plan-run' }], 'one plan, one run');
  assert.equal(ui.panel.busy.op, 'extensionRun');
  slow.resolve({ ok: true, message: 'Pipeline #485 created', after: ['ci'] });
  await settle();
  assert.match(ui.root.textContent, /触发流水线：Pipeline #485 created/);
  assert.ok(ui.find('.mc-x-ask') === null);
  assert.deepEqual(ui.ops('extensionQuery').slice(queries).map(p => [p.card, p.fresh]), [['ci', true]], 'the cards it names, read afresh');
  assert.ok(ui.doc.activeElement === ui.btn('ext-plan', 'devtools/run'));
  ui.panel.close();
});

test('an open question or correction is put away when the issue is left', async () => {
  const ui = await mount(keeper('DEV-1').routes);
  await ui.tap('ext-plan', 'devtools/run');
  await ui.tap('ext-edit', 'devtools');
  assert.ok(ui.find('.mc-x-line') && ui.field('devtools/req'));
  await ui.detail(1);
  await ui.detail(0);
  assert.ok(ui.find('.mc-x-ask') === null, 'its line may be an hour old by now');
  assert.ok(ui.field('devtools/req') === null);
  assert.equal(ui.btn('ext-plan', 'devtools/run').getAttribute('aria-expanded'), 'false');
  ui.panel.close();
});

test('values are filled in place: each change asks for a new line, only the latest counts, Enter moves on to the question', async t => {
  const ui = await mount();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await ui.tap('ext-plan', 'devtools/deploy');
  assert.ok(ui.doc.activeElement === ui.field('env'));
  assert.ok(ui.btn('ext-go').disabled);
  assert.ok(ui.find('.mc-x-err') === null, 'an empty field speaks for itself');
  const first = later(), plan = ui.routes.extensionPlan;
  ui.routes.extensionPlan = p => p.values.env === 'test1' ? first.promise : plan(p);
  await ui.choose('env', 'test1');
  ui.doc.scrolled.length = 0;
  await ui.choose('env', 'test2');
  assert.deepEqual(ui.doc.scrolled.map(el => el.className), ['mc-x-ask'], 'the line makes the question longer: its buttons stay in sight');
  first.resolve({ ok: true, plan: 'plan-late', line: 'devtool release create --env test1' });
  await settle();
  assert.equal(ui.find('.mc-x-line').textContent, 'devtool release create --env test2', 'a late line for other values is ignored');
  const note = ui.field('note'), asked = ui.ops('extensionPlan').length;
  ui.fill('note', 'two');
  assert.ok(ui.btn('ext-go').disabled, 'the line on show is not the one for the new text');
  ui.fill('note', 'two words');
  assert.ok(ui.field('note') === note, 'the field is not drawn again under the typing');
  assert.equal(ui.ops('extensionPlan').length, asked);
  t.mock.timers.tick(300);
  await settle();
  assert.equal(ui.ops('extensionPlan').length, asked + 1, 'asked once the typing rests');
  assert.deepEqual(ui.ops('extensionPlan').at(-1).values, { env: 'test2', note: 'two words' });
  ui.fill('note', ' ');
  note.focus();
  ui.press('Enter');
  await settle();
  assert.deepEqual(ui.ops('extensionPlan').at(-1).values, { env: 'test2' }, 'what is left empty is left out');
  assert.ok(ui.doc.activeElement === ui.btn('ext-go'));
  assert.equal(ui.ops('extensionRun').length, 0, 'Enter in a field never runs anything');
  t.mock.timers.reset();
  ui.press('Enter');
  await settle();
  assert.equal(ui.ops('extensionRun')[0].plan, 'plan-test2');
  ui.panel.close();
});

test('a run that failed says so in the program’s words and is planned again; an expired confirmation asks once more', async () => {
  let plans = 0;
  const ui = await mount({ extensionPlan: () => ({ ok: true, plan: 'p' + ++plans, line: 'devtool ci run' }), extensionRun: () => ({ ok: false, error: 'EXT_FAILED', message: 'devtool: the branch is not pushed yet' }) });
  await ui.tap('ext-plan', 'devtools/run');
  await ui.tap('ext-go');
  assert.match(ui.root.textContent, /操作未完成devtool 说：the branch is not pushed yet/);
  assert.ok(!ui.btn('ext-go').disabled, 'it can be confirmed again');
  assert.ok(ui.doc.activeElement === ui.btn('ext-cancel'), 'focus is not lost with the button');
  ui.routes.extensionRun = () => ({ ok: false, error: 'STALE' });
  await ui.tap('ext-go');
  assert.match(ui.root.textContent, /这次确认已过期，请再核对一次。/);
  assert.deepEqual(ui.ops('extensionRun').map(p => p.plan), ['p1', 'p2'], 'never the same plan twice');
  ui.routes.extensionRun = () => ({ ok: false, error: 'EXT_MISSING' });
  await ui.tap('ext-go');
  assert.match(ui.root.textContent, /没有运行。 没找到 devtool/);
  ui.routes.extensionRun = () => ({ ok: false, error: 'EXT_FAILED', message: 'no route', refused: ['login.example.test', 7] });
  await ui.tap('ext-go');
  assert.match(ui.root.textContent, /devtool 说：no route 没放行：login\.example\.test/);
  ui.routes.extensionRun = () => ({ ok: false, error: 'EXT_FAILED', message: 'sign in first', login: 'devtool auth login' });
  const copied = [];
  ui.win.navigator = { clipboard: { writeText: async value => copied.push(value) } };
  await ui.tap('ext-go');
  ui.click(ui.find('.co-note-actions [data-emphasis]'));
  await settle();
  assert.deepEqual(copied, ['devtool auth login']);
  ui.panel.close();
});

test('a run without a certain end is not offered again before somebody says they checked', async () => {
  for (const reply of [{ ok: false, error: 'RUN_UNCERTAIN' }, { ok: false, error: 'TIMEOUT' }, { ok: false, error: 'EXT_LARGE' }, null]) {
    const ui = await mount({ extensionRun: () => { if (!reply) throw new Error('lost'); return reply; } });
    const queries = ui.ops('extensionQuery').length;
    await ui.tap('ext-plan', 'devtools/run');
    await ui.tap('ext-go');
    assert.match(ui.root.textContent, /「触发流水线」可能已经运行。请先核对结果，不要重复运行。/);
    assert.ok(ui.find('.mc-x-ask') === null);
    assert.ok(ui.btn('ext-plan', 'devtools/run').disabled);
    assert.ok(!ui.btn('ext-plan', 'devtools/deploy').disabled, 'only this one');
    assert.deepEqual(ui.ops('extensionQuery').slice(queries).map(p => p.fresh), [true, true, true], 'the cards are read again to check against');
    ui.panel.back();
    await ui.detail(1);
    await ui.detail(0);
    assert.ok(ui.btn('ext-plan', 'devtools/run').disabled, 'leaving and coming back is no check');
    await ui.tap('ext-checked', 'devtools/run');
    assert.ok(!ui.btn('ext-plan', 'devtools/run').disabled);
    assert.ok(ui.doc.activeElement === ui.btn('ext-plan', 'devtools/run'));
    assert.equal(ui.ops('extensionRun').length, 1);
    ui.panel.close();
  }
});

test('a confirmation that waits for a background read runs right after it, unless it was put away meanwhile', async () => {
  const reads = [];
  const ui = await mount({ extensionIssue: { sections: [devtools({ cards: [card('a', '一', { lane: 'board' })] })] }, extensionBoard: () => { const x = later(); reads.push(x); return x.promise; } });
  const answered = { ok: true, at: Date.now(), rows: [], total: 0 };
  assert.equal(ui.panel.busy.op, 'extensionBoard');
  await ui.tap('ext-plan', 'devtools/run');
  assert.ok(ui.find('.mc-x-line'), 'the line does not wait for the board');
  await ui.tap('ext-go');
  assert.equal(ui.ops('extensionRun').length, 0);
  await ui.tap('ext-cancel');
  reads[0].resolve(answered);
  await settle();
  assert.equal(ui.ops('extensionRun').length, 0, 'put away is put away');
  await ui.tap('ext-refresh', 'devtools');
  await ui.tap('ext-plan', 'devtools/run');
  await ui.tap('ext-go');
  assert.equal(ui.ops('extensionRun').length, 0);
  reads[1].resolve(answered);
  await settle();
  assert.equal(ui.ops('extensionRun').length, 1);
  ui.panel.close();
});

test('a button on the board’s own CLI reads the issue again, since it may have changed it', async () => {
  const ui = await mount({ extensionPlan: { plan: 'p1', line: 'multica issue status i1 done' }, extensionRun: { message: '', after: ['req'] } });
  const details = ui.ops('detail').length, queries = ui.ops('extensionQuery').length;
  await ui.tap('ext-plan', 'devtools/run');
  await ui.tap('ext-go');
  assert.equal(ui.ops('detail').length, details + 1);
  assert.match(ui.root.textContent, /已运行「触发流水线」。/, 'the note survives the redraw');
  assert.ok(ui.ops('extensionQuery').slice(queries).some(p => p.card === 'req' && p.fresh === true));
  ui.panel.close();
});

test('an issue the service no longer holds is read again before anything else is asked', async () => {
  const ui = await mount({ extensionPlan: () => ({ ok: false, error: 'STALE' }) });
  await ui.tap('ext-plan', 'devtools/run');
  assert.match(ui.root.textContent, /任务已变化或已过期/);
  assert.ok(ui.btn('reload-issue'));
  assert.ok(ui.btn('ext-plan', 'devtools/run').disabled && ui.btn('ext-refresh', 'devtools').disabled);
  assert.match(ui.text(), /开发中DEV-1/, 'what was read stays readable');
  await ui.tap('reload-issue');
  assert.ok(!ui.btn('ext-plan', 'devtools/run').disabled);
  ui.panel.close();
});

test('all rows open in the drawer, a row leads through the link preview, and focus finds its way back', async () => {
  const opened = [];
  const ui = await mount({}, { panel: { openWeb: async url => { opened.push(url); return true; } } });
  await ui.tap('ext-all', 'devtools/ci');
  assert.ok(ui.doc.activeElement === ui.find('.mc-drawer-title'));
  assert.equal(words(ui.find('.mc-drawer-title')), '流水线4');
  assert.deepEqual(ui.root.querySelectorAll('.mc-x-all .mc-x-row').map(words), ['通过#480', '通过#481', '通过#482', '通过#483']);
  assert.ok(ui.find('[data-mc-scroll="issue"]').inert, 'like the runs drawer, over the main column');
  ui.click(ui.root.querySelectorAll('.mc-x-all .mc-x-row')[1]);
  assert.equal(ui.find('.mc-url').textContent, 'http://ci.example.test/p/481');
  await ui.tap('web-go');
  assert.deepEqual(opened, ['http://ci.example.test/p/481'], 'plain http opens like https where the host takes it');
  const before = ui.ops('extensionQuery').length;
  ui.routes.extensionQuery = { rows: [row({ key: 'fresh' })], total: 1, at: Date.now() };
  ui.click(ui.find('.mc-drawer [data-mc="ext-retry"]'));
  await settle();
  assert.deepEqual(ui.ops('extensionQuery').slice(before).map(p => [p.card, p.fresh]), [['ci', true]]);
  assert.deepEqual(ui.root.querySelectorAll('.mc-x-all .mc-x-row').map(words), ['fresh']);
  assert.equal(ui.panel.back(), true, 'Esc closes the drawer');
  assert.ok(ui.find('.mc-drawer') === null);
  assert.ok(ui.panel.detail);
  ui.routes.extensionQuery = p => ({ ok: true, at: Date.now(), ...answers[p.card] });
  await ui.tap('ext-refresh', 'devtools');
  await ui.tap('ext-all', 'devtools/ci');
  await ui.tap('runs-close');
  assert.ok(ui.doc.activeElement === ui.btn('ext-all', 'devtools/ci'));
  ui.panel.close();
});

test('the full page, whose host opens https links only, offers a plain http address to copy', async () => {
  const ui = await mount();
  await ui.tap('ext-all', 'devtools/ci');
  const rows = ui.root.querySelectorAll('.mc-x-all .mc-x-row');
  ui.click(rows[0]);
  assert.equal(ui.find('.mc-link-card a').getAttribute('href'), 'https://ci.example.test/p/480');
  await ui.tap('web-close');
  assert.ok(ui.doc.activeElement === rows[0]);
  ui.click(rows[1]);
  assert.ok(ui.find('.mc-link-card a') === null, 'no button that would do nothing');
  assert.match(ui.find('.mc-link-card').textContent, /只能打开 https 链接/);
  assert.ok(ui.btn('web-copy'));
  ui.panel.close();
});

test('rows and refresh work while the board is being read, and the times on show grow older', async t => {
  const talk = later();
  const ui = await mount({ detail: p => p.discussion ? talk.promise : { ok: true, issue: { ...issue, body: 'Body', facts: {} }, deferred: true, editable: [] } });
  assert.equal(ui.panel.busy.op, 'discussion');
  const before = ui.ops('extensionQuery').length;
  await ui.tap('ext-refresh', 'devtools');
  assert.equal(ui.ops('extensionQuery').length, before + 3, 'no waiting for the board’s line');
  await ui.tap('ext-link', 'devtools/req');
  assert.equal(ui.find('.mc-url').textContent, 'https://dev.example.test/DEV-1');
  await ui.tap('web-close');
  assert.match(ui.text(), /研发工具刚刚/);
  const real = Date.now;
  t.mock.method(Date, 'now', () => real() + 5 * 60000);
  ui.panel.update();
  assert.match(ui.text(), /研发工具5 分钟前/);
  ui.panel.close();
});

test('closing the window forgets everything that was read or typed', async () => {
  const s = keeper(), ui = await mount(s.routes);
  ui.fill('devtools/req', 'DEV-1');
  ui.panel.close();
  const part = ui.panel.extensionIssue;
  assert.equal(part.views.size, 0);
  assert.equal(part.shape, null);
  await ui.panel.open();
  await settle();
  await ui.detail(0);
  assert.equal(ui.field('devtools/req').getAttribute('value'), '');
  ui.panel.close();
});
