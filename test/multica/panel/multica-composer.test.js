// The comment composer's pure parts: the @word at the caret, the picker's options, inserting and keeping
// mentions, the Markdown that is posted, who is notified or woken, and the markup of the box and the popup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../helpers/minidom.js';
import { mentionQuery, mentionOptions, insertMention, syncMentions, composeBody, heardHtml, pickerHtml, composerHtml, COMMENT_MAX } from '../../../src/multica/panel/composer.js';
import { issueMarkdown } from '../../../src/multica/shared/markdown.js';
import { sendKeyName } from '../../../src/ui/keys.js';

const id = (c) => `${c.repeat(8)}-${c.repeat(4)}-4${c.repeat(3)}-8${c.repeat(3)}-${c.repeat(12)}`;
const ME = id('1'), XING = id('2'), SUMMER = id('3'), CHEN = id('4'), SUMU = id('5'), ZHOU = id('6');
const BOT = id('a'), PATROL = id('b'), SQUAD = id('c'), LIN = id('d'), ADA = id('e');
const directory = {
  members: [
    { id: ME, name: '林橙', me: true }, { id: XING, name: '阿杏' }, { id: SUMMER, name: '夏天' },
    { id: CHEN, name: '陈默' }, { id: SUMU, name: '苏木' }, { id: ZHOU, name: '周舟' },
  ],
  agents: [{ id: BOT, name: '小岛助手' }, { id: PATROL, name: '巡检员' }],
  squads: [{ id: SQUAD, name: '体验小队', count: 4 }],
};
const member = (mid, name) => ({ kind: 'member', id: mid, name });
const agent = (aid, name) => ({ kind: 'agent', id: aid, name });
const zh = (z) => z;
const en = (z, e) => e;
const names = (options) => options.map(o => o.kind + ':' + o.name);
// The box as the panel draws it.
const box = (state, t = zh, options = {}) => composerHtml({ text: '', mentions: [], replyTo: null, ...state }, t, { placeholder: '写评论', ...options });

function dom(html) {
  const { doc } = openPage();
  const root = doc.createElement('div');
  doc.body.append(root);
  root.innerHTML = html;
  return root;
}

test('the @word at the caret: at the start, after spaces, punctuation or CJK text, never inside an address', () => {
  assert.deepEqual(mentionQuery('@', 1), { start: 0, query: '' });
  assert.deepEqual(mentionQuery('@阿', 2), { start: 0, query: '阿' });
  assert.deepEqual(mentionQuery('请 @陈', 4), { start: 2, query: '陈' });
  assert.deepEqual(mentionQuery('第一行\n@夏', 6), { start: 4, query: '夏' });
  assert.deepEqual(mentionQuery('好的\u3000@苏', 5), { start: 3, query: '苏' });
  for (const before of ['，', '（', '(', '"', '“', '、', '.', '@']) {
    assert.deepEqual(mentionQuery(before + '@周', 3), { start: 1, query: '周' }, before);
  }
  assert.deepEqual(mentionQuery('补完请@阿杏', 6), { start: 3, query: '阿杏' }, 'Chinese runs straight into the @');
  assert.deepEqual(mentionQuery('ありがとう@阿', 7), { start: 5, query: '阿' });
  for (const text of ['lin@example', 'a1@b', 'x_@y', 'Ünal@z']) assert.equal(mentionQuery(text, text.length), null, text);
  assert.equal(mentionQuery('@阿杏 你好', 7), null, 'a space ends the word');
  assert.equal(mentionQuery('没有提及', 4), null);
});

test('the caret decides the word, which has at most 24 characters', () => {
  assert.deepEqual(mentionQuery('@阿杏 你好', 2), { start: 0, query: '阿' });
  assert.equal(mentionQuery('@阿杏 你好', 0), null, 'before the @');
  const at24 = '@' + 'a'.repeat(24), at25 = '@' + 'a'.repeat(25);
  assert.deepEqual(mentionQuery(at24, at24.length), { start: 0, query: 'a'.repeat(24) });
  assert.equal(mentionQuery(at25, at25.length), null);
  const wide = '@' + '😀'.repeat(24);
  assert.deepEqual(mentionQuery(wide, wide.length), { start: 0, query: '😀'.repeat(24) }, 'characters, not code units');
  assert.equal(mentionQuery('@' + '林'.repeat(25), 26), null);
  assert.deepEqual(mentionQuery('@@阿', 3), { start: 1, query: '阿' });
});

test('options list members, agents, squads and everyone in that order, without oneself, and each group gets a turn', () => {
  const options = mentionOptions(directory, '');
  assert.deepEqual(names(options), ['member:阿杏', 'member:夏天', 'member:陈默', 'member:苏木', 'agent:小岛助手', 'agent:巡检员', 'squad:体验小队', 'all:所有人'], 'eight at most');
  assert.deepEqual([options[0], options[6], options[7]], [{ kind: 'member', id: XING, name: '阿杏' }, { kind: 'squad', id: SQUAD, name: '体验小队', count: 4 }, { kind: 'all', id: 'all', name: '所有人' }]);
  assert.deepEqual(names(mentionOptions(directory, '林')), []);
  const none = { members: [], agents: [], squads: [] };
  assert.deepEqual([names(mentionOptions(none, '')), mentionOptions(none, 'x')], [['all:所有人'], []]);
  const spaced = { ...none, members: [{ id: CHEN, name: ' 陈  默\u200b ' }] };
  assert.deepEqual(names(mentionOptions(spaced, '陈')), ['member:陈 默'], 'a name comes out as it is written in a text');
});

test('matching ignores case and width, ranks whole and leading matches first, and finds everyone by its words', () => {
  const people = { ...directory, members: [
    { id: ADA, name: 'Ada Lin' }, { id: SUMU, name: 'Berlin' }, { id: LIN, name: 'Lin Cheng' }, { id: ZHOU, name: 'lin' },
  ] };
  assert.deepEqual(names(mentionOptions(people, 'LIN')), ['member:lin', 'member:Lin Cheng', 'member:Ada Lin', 'member:Berlin']);
  assert.deepEqual(names(mentionOptions(people, 'ＬＩＮ')), names(mentionOptions(people, 'lin')));
  assert.deepEqual(names(mentionOptions(directory, '杏')), ['member:阿杏']);
  assert.deepEqual(names(mentionOptions(directory, '小')), ['agent:小岛助手', 'squad:体验小队']);
  for (const q of ['所', '所有人', 'ALL', 'a', 'Every', 'everyone']) {
    assert.ok(names(mentionOptions(directory, q)).includes('all:所有人'), q);
  }
  for (const q of ['人', 'll', 'one', 'everyones']) assert.ok(!names(mentionOptions(directory, q)).includes('all:所有人'), q);
});

test('inserting replaces the @word with the name and one space, and records it', () => {
  const text = '@陈默 好的，补完请 @阿';
  const state = { text, caret: text.length, mentions: [member(CHEN, '陈默')], replyTo: { id: 'r1', author: '陈默', excerpt: 'x' } };
  const frozen = JSON.parse(JSON.stringify(state));
  const next = insertMention(state, { kind: 'member', id: XING, name: '阿杏' });
  assert.deepEqual(state, frozen, 'the given state is left alone');
  assert.equal(next.text, '@陈默 好的，补完请 @阿杏 ');
  assert.equal(next.caret, next.text.length);
  assert.deepEqual(next.mentions, [member(CHEN, '陈默'), member(XING, '阿杏')]);
  assert.equal(next.replyTo, state.replyTo, 'the reply target stays');

  const cjk = insertMention({ text: '补完请@阿', caret: 5, mentions: [] }, { kind: 'member', id: XING, name: '阿杏' });
  assert.equal(cjk.text, '补完请@阿杏 ');
  const middle = insertMention({ text: '@阿 看一下', caret: 2, mentions: [] }, { kind: 'member', id: XING, name: '阿杏' });
  assert.deepEqual([middle.text, middle.caret], ['@阿杏 看一下', 4], 'a space already there is reused');
  const ahead = insertMention({ text: '@阿看一下', caret: 2, mentions: [] }, { kind: 'member', id: XING, name: '阿杏' });
  assert.deepEqual([ahead.text, ahead.caret], ['@阿杏 看一下', 4], 'only the typed part is replaced, never the text after the caret');
  const gone = { text: '看 @夏天 好', caret: 7, mentions: [] };
  assert.ok(insertMention(gone, { kind: 'member', id: SUMMER, name: '夏天' }) === gone, 'without an @word at the caret nothing goes in');
});

test('the same person is recorded once, two people of one name twice, and everyone as all/all', () => {
  let s = { text: '@阿', caret: 2, mentions: [] };
  s = insertMention(s, { kind: 'member', id: XING, name: '阿杏' });
  s = insertMention({ ...s, text: s.text + '和 @阿', caret: s.text.length + 4 }, { kind: 'member', id: XING, name: '阿杏' });
  assert.equal(s.text, '@阿杏 和 @阿杏 ');
  assert.deepEqual(s.mentions, [member(XING, '阿杏')]);
  const other = id('f');
  s = insertMention({ ...s, text: s.text + '@阿', caret: s.text.length + 2 }, { kind: 'member', id: other, name: '阿杏' });
  assert.deepEqual(s.mentions, [member(XING, '阿杏'), member(other, '阿杏')]);
  const all = insertMention({ text: '@所', caret: 2, mentions: [] }, { kind: 'all', id: 'all', name: '所有人' });
  assert.equal(all.text, '@所有人 ');
  assert.deepEqual(all.mentions, [{ kind: 'all', id: 'all', name: '所有人' }]);
});

test('picking someone else over a finished name drops the name it replaced', () => {
  const s = insertMention({ text: '@阿杏', caret: 3, mentions: [member(XING, '阿杏')] }, { kind: 'member', id: SUMMER, name: '夏天' });
  assert.equal(s.text, '@夏天 ');
  assert.deepEqual(s.mentions, [member(SUMMER, '夏天')]);
});

test('names with spaces and brackets go in whole and come out escaped in the Markdown', () => {
  let s = insertMention({ text: '请 @Lin', caret: 6, mentions: [] }, { kind: 'member', id: LIN, name: 'Lin Cheng' });
  assert.equal(s.text, '请 @Lin Cheng ');
  s = insertMention({ ...s, text: s.text + '和 @小', caret: s.text.length + 4 }, { kind: 'agent', id: BOT, name: '小岛助手[测试]' });
  assert.equal(s.text, '请 @Lin Cheng 和 @小岛助手[测试] ');
  const body = composeBody(s.text, s.mentions);
  assert.equal(body, `请 [@Lin Cheng](mention://member/${LIN}) 和 [@小岛助手\\[测试\\]](mention://agent/${BOT}) `);
  const html = issueMarkdown(body);
  assert.match(html, /<span class="mc-mention">@Lin Cheng<\/span>/);
  assert.match(html, /<\/svg>@小岛助手\[测试\]<\/span>/);
  assert.equal(composeBody('@a\\b', [member(XING, 'a\\b')]), `[@a\\\\b](mention://member/${XING})`);
});

test('mentions whose name left the text, was cut short or ran into a word are dropped', () => {
  const both = [member(XING, '阿杏'), agent(BOT, '小岛助手')];
  const s = { text: '@阿杏 请 @小岛助手 看看', caret: 0, mentions: both };
  assert.equal(syncMentions(s), s, 'nothing to drop: the same state');
  assert.deepEqual(syncMentions({ ...s, text: '请 @小岛助手 看看' }).mentions, [both[1]]);
  assert.deepEqual(syncMentions({ ...s, text: '@阿 请 @小岛 看看' }).mentions, []);
  assert.deepEqual(syncMentions({ text: '@Linda', mentions: [member(LIN, 'Lin')] }).mentions, []);
  assert.deepEqual(syncMentions({ text: '@Lin.', mentions: [member(LIN, 'Lin')] }).mentions, [member(LIN, 'Lin')]);
  assert.deepEqual(syncMentions({ text: '@Lin你好', mentions: [member(LIN, 'Lin')] }).mentions, [member(LIN, 'Lin')]);
  assert.deepEqual(syncMentions({ text: '@阿杏你看下', mentions: [both[0]] }).mentions, [both[0]], 'Chinese runs on after a name');
  assert.deepEqual(syncMentions({ text: 'x@阿杏', mentions: [both[0]] }).mentions, []);
});

test('the body links each mention at its first whole @Name and leaves every other character as typed', () => {
  const mentions = [member(XING, '阿杏'), { kind: 'squad', id: SQUAD, name: '体验小队' }, { kind: 'all', id: 'all', name: '所有人' }];
  const text = '**注意** @阿杏 <b>和</b> @体验小队，@所有人 看 [文档](https://docs.example.org/a) 再 @阿杏 一次';
  assert.equal(composeBody(text, mentions), `**注意** [@阿杏](mention://member/${XING}) <b>和</b> ` +
    `[@体验小队](mention://squad/${SQUAD})，[@所有人](mention://all/all) 看 [文档](https://docs.example.org/a) 再 @阿杏 一次`);
  assert.equal(composeBody('没有提及', mentions), '没有提及');
  assert.equal(composeBody('@阿杏', []), '@阿杏');
  assert.equal(composeBody('请@阿杏看下', mentions), `请[@阿杏](mention://member/${XING})看下`);
  assert.equal(composeBody('mail@阿杏 @Lindsay', [...mentions, member(LIN, 'Lin')]), 'mail@阿杏 @Lindsay');
});

test('two people of one name take the first and second @Name; a longer name keeps its own @Name', () => {
  const other = id('f');
  assert.equal(composeBody('@阿杏 和 @阿杏', [member(XING, '阿杏'), member(other, '阿杏')]),
    `[@阿杏](mention://member/${XING}) 和 [@阿杏](mention://member/${other})`);
  const longer = member(other, '阿杏子');
  assert.equal(composeBody('@阿杏子 和 @阿杏', [member(XING, '阿杏'), longer]),
    `[@阿杏子](mention://member/${other}) 和 [@阿杏](mention://member/${XING})`);
  assert.deepEqual(syncMentions({ text: '@阿杏子', mentions: [member(XING, '阿杏'), longer] }).mentions, [longer]);
  assert.equal(composeBody('@Lin Cheng 与 @Lin', [member(LIN, 'Lin'), member(ADA, 'Lin Cheng')]),
    `[@Lin Cheng](mention://member/${ADA}) 与 [@Lin](mention://member/${LIN})`);
});

test('members, squads and everyone are notified; agents are woken', () => {
  const said = (mentions, t = zh) => dom(heardHtml(mentions, t)).textContent;
  assert.equal(said([member(XING, '阿杏'), agent(BOT, '小岛助手'), { kind: 'squad', id: SQUAD, name: '体验小队' }, { kind: 'all', id: 'all', name: '所有人' }, agent(PATROL, '巡检员')]),
    '会通知 @阿杏 @体验小队 @所有人·会叫醒 @小岛助手 @巡检员');
  assert.equal(said([agent(BOT, '小岛助手')], en), 'Wakes @小岛助手');
  assert.equal(heardHtml([], zh), '');
});

test('the picker groups options under headers, marks the active one and numbers options by their index', () => {
  const options = mentionOptions(directory, '');
  const root = dom(pickerHtml(options, 1, zh));
  const list = root.querySelector('[role="listbox"]');
  assert.equal(list.id, 'mc-mention-list');
  assert.deepEqual(root.querySelectorAll('.mc-pick-head').map(h => h.textContent), ['成员', '智能体', '小队']);
  assert.ok(root.querySelectorAll('.mc-pick-head').every(h => h.getAttribute('aria-hidden') === 'true'), 'headers are for the eye');
  const opts = root.querySelectorAll('[role="option"]');
  assert.deepEqual(opts.map(o => o.dataset.i), ['0', '1', '2', '3', '4', '5', '6', '7']);
  assert.ok(opts.every(o => o.dataset.mc === 'mention-pick' && o.id === 'mc-mention-opt-' + o.dataset.i));
  assert.deepEqual(opts.map(o => o.getAttribute('aria-selected')), ['false', 'true', 'false', 'false', 'false', 'false', 'false', 'false']);
  assert.equal(opts[0].querySelector('.mc-pick-av').textContent, '阿');
  assert.ok(opts[4].querySelector('.mc-pick-agent svg.mc-mention-bot'), 'agents get the robot');
  assert.equal(opts[4].querySelector('.mc-pick-meta').textContent, '会开始干活');
  assert.equal(opts[6].querySelector('.mc-pick-squad').textContent, '体');
  assert.equal(opts[6].querySelector('.mc-pick-meta').textContent, '4 人');
  assert.equal(opts[7].querySelector('.mc-pick-all').textContent, '@');
  assert.equal(opts[7].querySelector('.mc-pick-meta').textContent, '通知全员');
  assert.ok(opts.every(o => o.parentNode === list));
  assert.equal(list.children[list.children.indexOf(opts[7]) - 1].className, 'mc-pick-sep', 'everyone sits below a rule');
  assert.equal(root.querySelector('.mc-pick-foot').textContent, '↑↓ 选择 · ↵ 插入 · esc 关闭');
  assert.equal(root.querySelectorAll('[aria-selected="true"]').length, 1);
});

test('the picker speaks English, escapes names and is nothing without options', () => {
  const options = [{ kind: 'member', id: XING, name: '<img src=x onerror=alert(1)>' }, { kind: 'agent', id: BOT, name: 'Bot "one"' }, { kind: 'squad', id: SQUAD, name: 'Crew', count: 1 }, { kind: 'squad', id: PATROL, name: 'Night' }];
  const html = pickerHtml(options, 2, en);
  assert.doesNotMatch(html, /<img|"one"/);
  const root = dom(html);
  assert.equal(root.querySelector('[aria-selected="true"]').dataset.i, '2');
  assert.equal(root.querySelector('bdi').textContent, '<img src=x onerror=alert(1)>');
  assert.match(root.querySelector('[data-i="1"]').textContent, /Starts working/);
  assert.match(root.querySelector('[data-i="2"]').textContent, /Crew1 member$/);
  assert.match(root.querySelector('[data-i="3"]').textContent, /Night$/, 'a squad of which nobody knows how many it is');
  assert.deepEqual(root.querySelectorAll('.mc-pick-head').map(h => h.textContent), ['Members', 'Agents', 'Squads']);
  assert.equal(root.querySelector('.mc-pick-foot').textContent, '↑↓ select · ↵ insert · esc close');
  assert.equal(dom(pickerHtml([{ kind: 'all', id: 'all', name: '所有人' }], 0, zh)).querySelector('.mc-pick-sep'), null);
  assert.equal(pickerHtml([], 0, zh), '');
});

test('the composer box: text field, @ button, ⌘↵ and send, which stays off while blank, busy or disabled', () => {
  const empty = dom(box({}));
  const area = empty.querySelector('textarea');
  assert.equal(area.dataset.field, 'comment-body');
  assert.equal(area.getAttribute('placeholder'), '写评论');
  assert.ok(empty.querySelector('[data-mc="mention-open"]'));
  assert.equal(empty.querySelector('kbd').textContent, sendKeyName(true));
  assert.equal(empty.querySelector('[data-mc="comment"]').textContent, '发送');
  assert.ok(empty.querySelector('[data-mc="comment"]').disabled);
  assert.equal(empty.querySelector('.mc-notify'), null);
  assert.equal(empty.querySelector('.mc-reply'), null);
  const state = { text: '可以发了' };
  assert.ok(!dom(box(state)).querySelector('[data-mc="comment"]').disabled);
  assert.ok(dom(box({ text: ' \n\t ' })).querySelector('[data-mc="comment"]').disabled);
  const busy = dom(box(state, zh, { busy: true }));
  assert.ok(busy.querySelector('[data-mc="comment"]').disabled);
  assert.equal(busy.querySelector('[data-mc="comment"]').textContent, '发送中…');
  assert.ok(busy.querySelector('textarea').hasAttribute('readonly'));
  assert.equal(busy.querySelector('.mc-composer').getAttribute('aria-busy'), 'true');
  const off = dom(box(state, zh, { disabled: true }));
  assert.ok(off.querySelector('textarea').disabled);
  for (const key of ['comment', 'mention-open']) assert.ok(off.querySelector(`[data-mc="${key}"]`).disabled, key);
});

test('the notify line shows who hears of it, only for mentions still in the text', () => {
  const mentions = [member(CHEN, '陈默'), agent(BOT, '小岛助手'), { kind: 'squad', id: SQUAD, name: '体验小队' }, { kind: 'all', id: 'all', name: '所有人' }];
  const root = dom(box({ text: '@陈默 @体验小队 @所有人 请 @小岛助手 先跑一遍', mentions }));
  const line = root.querySelector('.mc-notify');
  assert.equal(line.textContent.replace(/\s+/g, ' '), '会通知 @陈默 @体验小队 @所有人·会叫醒 @小岛助手');
  assert.deepEqual(line.querySelectorAll('.mc-mention').map(c => c.className),
    ['mc-mention', 'mc-mention mc-mention-squad', 'mc-mention mc-mention-all', 'mc-mention mc-mention-agent']);
  const left = dom(box({ text: '请 @小岛助手 看', mentions }, en)).querySelector('.mc-notify');
  assert.equal(left.textContent.replace(/\s+/g, ' '), 'Wakes @小岛助手');
  assert.equal(dom(box({ text: '没人', mentions })).querySelector('.mc-notify'), null);
});

test('replying shows who and what is answered, with a cancel button; the reply excerpt is plain text', () => {
  const replyTo = { id: 'c1', author: '陈默', excerpt: '## 标题\n> PR 里的 `restoreScroll` 要放进 **rAF**，' +
    `[@阿杏](mention://member/${XING}) 看 [文档](https://docs.example.org/x) <script>x</script>` };
  const root = dom(box({ replyTo }));
  const row = root.querySelector('.mc-reply');
  assert.equal(row.querySelector('b').textContent, '陈默');
  assert.equal(row.querySelector('.mc-reply-q').textContent, '“标题 PR 里的 restoreScroll 要放进 rAF，@阿杏 看 文档 <script>x</script>”');
  assert.equal(row.querySelector('[data-mc="reply-cancel"]').getAttribute('aria-label'), '取消回复');
  assert.match(row.textContent, /^回复 陈默/);
  assert.equal(root.querySelector('textarea').getAttribute('aria-label'), '回复');
  assert.doesNotMatch(box({ replyTo }), /<script>|docs\.example|mention:/);
  const bare = dom(box({ replyTo: { id: 'c2', author: 'Ada', excerpt: '' } }, en));
  assert.match(bare.querySelector('.mc-reply').textContent, /^Replying to Ada/);
  assert.equal(bare.querySelector('.mc-reply-q').textContent, '');
});

test('the composer escapes the text and the placeholder, and keeps a leading line break', () => {
  const html = box({ text: '\n</textarea><img src=x onerror=alert(1)> & "引号"' }, zh, { placeholder: '"><b>' });
  assert.doesNotMatch(html, /<img|<\/textarea><img|<b>/);
  assert.ok(html.includes('>\n\n&lt;/textarea&gt;&lt;img src=x onerror=alert(1)&gt; &amp; &quot;引号&quot;</textarea>'),
    'a parser drops the first line break after <textarea>, so one more is written');
  assert.doesNotMatch(box({ text: 'abc' }), />\n/, 'no extra line break otherwise');
});

test('a whole round: type, pick, keep typing, remove one, and post', () => {
  let s = { text: '', caret: 0, mentions: [], replyTo: null };
  const type = (more) => {
    s = syncMentions({ ...s, text: s.text.slice(0, s.caret) + more + s.text.slice(s.caret), caret: s.caret + more.length });
    return mentionOptions(directory, mentionQuery(s.text, s.caret)?.query || '');
  };
  const pick = (more) => {
    const [first] = type(more);
    s = insertMention(s, first);
  };
  pick('@小');
  pick('先跑一遍，@陈');
  type('看结果');
  assert.equal(s.text, '@小岛助手 先跑一遍，@陈默 看结果');
  assert.deepEqual(s.mentions.map(m => m.name), ['小岛助手', '陈默']);
  s = syncMentions({ ...s, text: s.text.replace('@陈默 ', ''), caret: s.caret - 4 });
  assert.deepEqual(s.mentions.map(m => m.name), ['小岛助手']);
  assert.deepEqual(type(' @nobody'), []);
  assert.equal(composeBody(s.text, s.mentions), `[@小岛助手](mention://agent/${BOT}) 先跑一遍，看结果 @nobody`);
});

test('an @Name inside inline code or a fenced block stays as typed and is no longer a mention', () => {
  const xing = member(XING, '阿杏');
  const link = `[@阿杏](mention://member/${XING})`;
  assert.equal(composeBody('看 `@阿杏` 再问 @阿杏', [xing]), '看 `@阿杏` 再问 ' + link);
  assert.equal(composeBody('``a `@阿杏` b`` @阿杏', [xing]), '``a `@阿杏` b`` ' + link);
  assert.equal(composeBody('```js\n@阿杏 in code\n```\n@阿杏 out', [xing]), '```js\n@阿杏 in code\n```\n' + link + ' out');
  assert.equal(composeBody('~~~\n@阿杏\n~~~', [xing]), '~~~\n@阿杏\n~~~');
  assert.equal(composeBody('```\nnever closed @阿杏', [xing]), '```\nnever closed @阿杏');
  assert.equal(composeBody('a lone ` then @阿杏', [xing]), 'a lone ` then ' + link, 'an unmatched backtick opens no span');
  const kept = syncMentions({ text: '只在 `@阿杏` 里', mentions: [xing] });
  assert.deepEqual(kept.mentions, []);
  assert.doesNotMatch(box({ text: '`@阿杏`', mentions: [xing] }), /会通知/);
});

test('a body over the board limit cannot be sent and says by how much', () => {
  const html = box({ text: 'x'.repeat(COMMENT_MAX + 3) });
  assert.match(html, /超出 3 字/);
  assert.match(html, /data-mc="comment"[^>]*disabled/);
  assert.match(box({ text: 'x'.repeat(COMMENT_MAX + 3) }, en), /3 characters over/);
  const exact = box({ text: 'x'.repeat(COMMENT_MAX) });
  assert.doesNotMatch(exact, /超出/);
  assert.doesNotMatch(exact, /data-mc="comment"[^>]*disabled/);
  // Mention links count: the posted body is longer than the typed text.
  const xing = member(XING, '阿杏');
  const near = 'y'.repeat(COMMENT_MAX - 10) + ' @阿杏';
  assert.ok(near.length <= COMMENT_MAX);
  assert.match(box({ text: near, mentions: [xing] }), /超出 \d+ 字/);
});

