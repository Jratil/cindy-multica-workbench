import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issueMarkdown, boardHref, syncedReferences, issueReferences } from '../../../src/multica/shared/markdown.js';

function render(text) {
  const links = [];
  const html = issueMarkdown(text, url => links.push(url) - 1);
  return { html, links };
}

test('headings, paragraphs, task lists, quotes and inline marks render in bodies and replies', () => {
  const { html } = render([
    '## 目标', '一行 **重点**', '另一行 _说明_、~~删除~~', '', '- [x] 验证', '- [ ] 交付',
    '3. 第一项', '4. 第二项', '', '> *保留*', '> issue_key_demo', '---',
  ].join('\r\n'));
  assert.equal(html, '<h2>目标</h2><p>一行 <strong>重点</strong><br>另一行 <em>说明</em>、<del>删除</del></p>' +
    '<ul><li>☑ 验证</li><li>☐ 交付</li></ul><ol start="3"><li>第一项</li><li>第二项</li></ol>' +
    '<blockquote><em>保留</em><br>issue_key_demo</blockquote><hr>');
});

test('mentions in replies are inert names, not author declarations or exposed resource ids', () => {
  const { html, links } = render('请 [@伙伴](mention://agent/1234-5678) 和 [小甲](mention://member/user42) 核对 [@<b>](mention://user/abcd)。');
  assert.deepEqual(links, []);
  assert.match(html, /<span class="mc-mention mc-mention-agent"><svg class="mc-mention-bot"[^>]*>.*?<\/svg>@伙伴<\/span>/);
  assert.match(html, /<span class="mc-mention">@小甲<\/span>/);
  assert.match(html, /核对 @&lt;b&gt;。/, 'an unknown kind is its label as text');
  assert.doesNotMatch(html, /<b>|mention:|1234-5678|user42|abcd/);
});

const UUID = '0f3c5a2e-8b1d-4c6f-9a7e-2d4b6c8e0a13';

test('mention links become chips by kind; only an issue chip has an action, addressed by its UUID', () => {
  const { html, links } = render(`[@阿杏](mention://member/${UUID}) [小岛助手](mention://agent/${UUID}) ` +
    `[@体验小队](mention://squad/${UUID}) [@所有人](mention://all/all) [LAB-230](mention://issue/${UUID}) ` +
    `[@夏天](mention://Member/${UUID.toUpperCase()}) [@全员](mention://ALL/All)`);
  assert.deepEqual(links, []);
  const chips = html.match(/<(span|button)[^>]* class="mc-mention[^"]*"[^>]*>.*?<\/\1>/g);
  assert.deepEqual(chips.map(chip => chip.replace(/<svg[^>]*>.*?<\/svg>/, '<svg/>')), [
    '<span class="mc-mention">@阿杏</span>',
    '<span class="mc-mention mc-mention-agent"><svg/>@小岛助手</span>',
    '<span class="mc-mention mc-mention-squad">@体验小队</span>',
    '<span class="mc-mention mc-mention-all">@所有人</span>',
    `<button type="button" class="mc-mention mc-mention-issue" data-mc="open-mention-issue" data-id="${UUID}">LAB-230</button>`,
    '<span class="mc-mention">@夏天</span>',
    '<span class="mc-mention mc-mention-all">@全员</span>',
  ]);
  assert.equal(html.split(UUID).length, 2, 'the issue chip is the only place an id appears');
  assert.doesNotMatch(html, /mention:/);
  assert.match(issueMarkdown(`- [ ] 跟进 [LAB-7](mention://issue/${UUID})\n| 负责 |\n| --- |\n| [@阿杏](mention://member/${UUID}) |`),
    /<li>☐ 跟进 <button[^>]*data-id="[^"]+">LAB-7<\/button><\/li>.*<td><span class="mc-mention">@阿杏<\/span><\/td>/);
});

test('unknown kinds, ids that do not fit their kind and empty labels keep only their visible text', () => {
  const { html, links } = render(`[@阿杏](mention://user/${UUID}) [@陈默](mention://team/12) [LAB-1](mention://issue/LAB-1) ` +
    `[@所有人](mention://all/everyone) [@](mention://member/${UUID}) [](mention://agent/a1) ` +
    `[mention://member/x](mention://bot/x) [<img src=x>](mention://robot/1) [@夏天](mention://member/a/b)`);
  assert.deepEqual(links, []);
  assert.doesNotMatch(html, /mc-mention|<button|<img|data-id/);
  assert.equal(html, '<p>@阿杏 @陈默 LAB-1 @所有人 @ … … &lt;img src=x&gt; @夏天</p>');
});

test('mention labels may escape brackets and backslashes, as the composer writes them', () => {
  const { html } = render(`见 [@小岛助手\\[测试\\]](mention://agent/${UUID}) 和 [@a\\\\b](mention://member/${UUID}) ` +
    `与 [@\\[组\\]](mention://squad/${UUID})。`);
  assert.match(html, /<\/svg>@小岛助手\[测试\]<\/span> 和 <span class="mc-mention">@a\\b<\/span> 与 <span class="mc-mention mc-mention-squad">@\[组\]<\/span>。/);
  const other = render('[a\\[b\\]](https://example.org/x) [@a[b]](mention://member/x)');
  assert.doesNotMatch(other.html, /mc-mention|data-mc="external" data-i="\d+" title="example.org">a\[b\]/, 'other links keep their rules');
  const started = Date.now();
  const hostile = '[' + 'x\\['.repeat(20000) + '](mention://member/' + '\\'.repeat(5000);
  assert.equal(issueMarkdown(hostile).length > 0, true);
  assert.ok(Date.now() - started < 1000, 'long escaped labels stay linear');
});

test('Markdown destinations and bare links have inert indices, preserve fragments and trim punctuation', () => {
  const { html, links } = render('[文档](https://docs.example.org/a(b)?x=1&y=2#section "注释")，' +
    'https://docs.example.org/wiki/42。参见 (https://example.org/a(b)). <https://example.org/t>。');
  assert.deepEqual(links, ['https://docs.example.org/a(b)?x=1&y=2#section', 'https://docs.example.org/wiki/42',
    'https://example.org/a(b)', 'https://example.org/t']);
  assert.match(html, /data-mc="external" data-i="0" title="docs.example.org">文档<\/button>，/);
  assert.match(html, /<\/button>\)\./);
  assert.doesNotMatch(html, /href=|src=|<a |<img |window\.|#section/);
  assert.equal(issueMarkdown('[打开](https://example.org/x)', () => '" data-mc="start'), '<p>打开</p>');
});

test('tables support inline marks and escaped pipes, code stays literal and images never load', () => {
  const { html, links } = render([
    '| 项目 | 状态 |', '| :--- | ---: |', '| 一\\|二 | **完成** |', '',
    '`[文本](https://example.org)`', '```html', '<img src=x>', '[点击](https://example.org)', '```',
    '![设计图](https://docs.example.org/demo.png) [附件](attachment://a1)',
  ].join('\n'));
  assert.deepEqual(links, ['https://docs.example.org/demo.png']);
  assert.match(html, /class="mc-md-table"><table><thead><tr><th>项目/);
  assert.ok(html.includes('<td>一|二</td><td><strong>完成</strong></td>'));
  assert.ok(html.includes('<code>[文本](https://example.org)</code>'));
  assert.ok(html.includes('<pre><code>&lt;img src=x&gt;\n[点击](https://example.org)</code></pre>'));
  assert.doesNotMatch(html, /<img|attachment:|<a /);
  assert.ok(html.includes('设计图') && html.includes('附件'));
});

test('untrusted markup cannot create elements or actions and non-web links stay plain text', () => {
  const { html, links } = render('<script>alert(1)</script><img onerror=x><button data-mc="start">x</button>\n' +
    '[跳过](javascript:alert(1)) [脚本](data:text/html,x) [本机](file:///tmp/x) [应用](cindy://session/123) [相对](//evil.example.org)');
  assert.deepEqual(links, []);
  assert.doesNotMatch(html, /<script|<button|<img|<a |javascript:|file:|data:text|cindy:/);
  assert.match(html, /&lt;button data-mc=&quot;start&quot;&gt;/);
  assert.ok(html.includes('跳过 脚本 本机 应用 相对'));
});

test('browser URLs reject opaque hosts, loopback aliases, disguised credentials and secrets', () => {
  for (const value of [null, 23, 'http://example.org', 'https:///evil', 'https://user:pwd@example.org', 'https://@example.org',
    'https://localhost:3000', 'https://sub.localhost./', 'https://127.1', 'https://0x7f000001', 'https://[::1]',
    'https://[::ffff:127.0.0.1]', 'https://example.org/a\\x', 'https://example.org/\npath', 'https://example.org/%0D',
    'https://example.org/%e2%80%ae', 'https://example.org/a…', 'https://example.org/path?access_token=abc',
    'https://example.org/file?X-Amz-Signature=abc', 'https://example.org/#apiKey=abc', 'https://example.org/?%74oken=abc',
    'https://example.org/path?sig=abc', 'https://example.org/?redirect=x%3Ftoken%3Dabc']) {
    assert.equal(boardHref(value), '', String(value));
  }
  assert.equal(boardHref('HTTPS://Docs.Example.org:443/详情#a'), 'https://docs.example.org/%E8%AF%A6%E6%83%85#a');
  const url = 'https://docs.example.org/file?token=hide-me';
  const { html, links } = render('[附件.pdf](' + url + ') [' + url + '](' + url + ') ' + url +
    '\n`' + url + '`\n~~~\n' + url + '\n~~~\nhttps://docs.example.org/truncated...');
  assert.deepEqual(links, []);
  assert.ok(html.includes('附件.pdf'));
  assert.doesNotMatch(html, /hide-me|docs.example.org/);
});

test('long unmatched content and unterminated fences are bounded and do not eat the following text', () => {
  const long = '['.repeat(10000) + 'x'.repeat(4000) + ']'.repeat(9000);
  assert.equal(issueMarkdown(long), '<p>' + long + '</p>');
  assert.equal(issueMarkdown('~~~\n<b>最后一行'), '<pre><code>&lt;b&gt;最后一行</code></pre>');
  assert.equal(issueMarkdown(null), '');
});

test('paired synchronization comments form external task cards without creating links or actions from IDs', () => {
  const start = '<!-- sync:sample:234:start -->';
  const end = '<!-- sync:sample:234:end -->';
  const source = ['Intro', start, '## External', '- **State** Active', '- [Notes](https://example.org/doc)', end,
    'Between', start.replace(':234:', ':other-ref:'), 'Second', end.replace(':234:', ':other-ref:'), 'Tail'].join('\r\n');
  const { html, links } = render(source);
  assert.equal(html.match(/<section class="mc-synced">/g).length, 2);
  assert.match(html, /外部关联任务.*sample · ID 234/);
  assert.match(html, /<h2>External<\/h2><ul><li><strong>State<\/strong> Active/);
  assert.match(html, /<\/section><p>Between<\/p><section/);
  assert.ok(html.endsWith('</section><p>Tail</p>'));
  assert.doesNotMatch(html, /sync:|&lt;!--|other-ref/);
  assert.deepEqual(links, ['https://example.org/doc']);
  assert.match(issueMarkdown(source, null, 'en'), /External task/);
});

test('whatever a connector calls its marks they are recognised, and other comments are not', () => {
  const part = (mark) => [`<!-- ${mark}:start -->`, 'Key: REF-7', `<!-- ${mark}:end -->`].join('\n');
  for (const mark of ['sync:sample:7', 'board:synced:sample:7', 'one:two:three:sample:7']) {
    assert.deepEqual(syncedReferences(part(mark)), [{ source: 'sample', id: '7', key: 'REF-7' }], mark);
    assert.match(issueMarkdown(part(mark)), /sample · ID 7/, mark);
  }
  for (const mark of ['contributors', 'sample:7', 'a:b:c:d:sample:7', 'sync sample:7']) assert.deepEqual(syncedReferences(part(mark)), [], mark);
});

test('incomplete boundaries keep the text, never join mismatched records and stay literal in code', () => {
  const start = '<!-- sync:tracker:17:start -->';
  const end = '<!-- sync:tracker:18:end -->';
  const broken = issueMarkdown([start, 'Some text', end, 'Tail', start, 'Clipped'].join('\n'));
  assert.equal(broken, '<p>Some text</p><p>Tail</p><p>Clipped</p>');
  const code = issueMarkdown(['~~~html',start,'Example',end,'~~~','`' + start + '`'].join('\n'));
  assert.equal(code.match(/&lt;!--/g).length, 3);
  assert.doesNotMatch(code, /<section/);
  const hostile = issueMarkdown('<!-- sync:<img onerror=x>:17:start -->\nSafe');
  assert.doesNotMatch(hostile, /<img|<section/);
  assert.ok(hostile.includes('Safe'));
});

const marker = (id, side, source = 'sample') => '<!-- sync:' + source + ':' + id + ':' + side + ' -->';
const block = (id, content, source) => [marker(id, 'start', source), content, marker(id, 'end', source)].join('\r\n');

test('binding references keep comment IDs separate from explicitly labelled overview keys', () => {
  const body = [
    'Key: IGNORE-1', block('007', '## 示例 · 标题\n\n- 编号：REF-278\n- 标题：其他 REF-90'),
    '外部编号：OUT-434', block('other_1', '## Example\n### Overview\n- **Key:** [**TASK-2**](#another)', 'board.demo'),
    block('003', '- 负责人：待定\n- 编码：`01234`'), block('ext-4', '## REF-56\n[Notes](#REF-83)'),
  ].join('\n');
  assert.deepEqual(syncedReferences(body), [
    { source: 'sample', id: '007', key: 'REF-278' },
    { source: 'board.demo', id: 'other_1', key: 'TASK-2' },
    { source: 'sample', id: '003', key: '01234' },
    { source: 'sample', id: 'ext-4', key: '' },
  ]);
});

test('explicit overview fields accept formatted, escaped and encoded values without using the link target', () => {
  for (const field of [
    '- **任务编号**：[`REF-278`](#unrelated)', '1. Key: **REF-278**',
    '| 编号 | REF&#45;278 |', '* 编码：REF\\-278', 'Issue key: REF%2D278',
    'Key: [REF-278](https://example.org/item/999)', '**编号：REF-278**', '__Key：__REF-278',
  ]) {
    assert.deepEqual(syncedReferences(block('77', field)), [{ source: 'sample', id: '77', key: 'REF-278' }]);
  }
});

test('fences, prose, mismatched, truncated and inline markers cannot leak keys across sections', () => {
  const fenced = ['````txt', '```', block('inside', '- 编号：BAD-2'), '````'].join('\n');
  const body = [fenced, marker('1', 'start'), 'Key: BAD-1', marker('1', 'end', 'other'),
    marker('2', 'start'), 'Key: BAD-2', marker('3', 'end'), 'prefix ' + block('inline', '- 编号：BAD-3'),
    block('valid', '~~~md\nKey: BAD-4\n~~~\n- Key: GOOD-5'),
    marker('4', 'start'), 'Key: BAD-6', marker('4', 'end').slice(0, -2),
  ].join('\n');
  assert.deepEqual(syncedReferences(body), [{ source: 'sample', id: 'valid', key: 'GOOD-5' }]);
  assert.deepEqual(syncedReferences('~~~\n' + block('1', '编号：BAD-7')), []);
  assert.deepEqual(syncedReferences('Key: BAD-8'), []);
  assert.deepEqual(syncedReferences(null), []);
});

test('missing or unsafe keys remain empty and output count is bounded', () => {
  for (const line of [
    '正文\n- 编号：DEMO-2', '## Heading\n### Details\n- Key: DEMO-2', '- Key: [Link](#DEMO-2)',
    '- Key: DEMO-2 and DEMO-3', '- Key: [DEMO-2](#a) [DEMO-3](#b)', '- Key: %0AABC-3',
    '- Key: %zz', '- Key: <button>', '- Key: ' + 'a'.repeat(200) + '-1', '- Key: /private/path',
    Array(17).fill('- Other').join('\n') + '\n- Key: DEMO-2',
  ]) {
    assert.deepEqual(syncedReferences(block('9', line)), [{ source: 'sample', id: '9', key: '' }]);
  }
  assert.deepEqual(syncedReferences(block('x y', 'Key: BAD-2')), []);
  assert.equal(syncedReferences(Array.from({ length: 10 }, (_, i) => block(i, 'Key: 123')).join('\n')).length, 6);
});

test('explicit linked issue numbers combine provider fields and paired references without inventing URLs', () => {
  const url = 'https://tracker.example.org/items/7';
  const body = [
    block('07', '- Tracker 编号：**LAB-41**\n- 链接：[打开](' + url + ')', 'Tracker'),
    block('18', '| 编号 | [R-4](https://example.org/r/4) |'),
    block('22', '## Notes\n- Key: ALT-8\n## Details\n- Link: https://example.org/unrelated'),
    block('28', '- 说明：已归档'),
  ].join('\n');
  const refs = issueReferences({ body, references: [{ source: 'Tracker', id: '07' }], facts: {
    properties: [{ name: 'Tracker 号', value: 'LAB-41' }, { name: 'Desk issue key', value: 'LINK-6' }],
  } });
  assert.deepEqual(refs, [
    { source: 'Tracker', key: 'LAB-41', id: '07', url },
    { source: 'sample', key: 'R-4', id: '18', url: 'https://example.org/r/4' },
    { source: 'sample', key: 'ALT-8', id: '22' },
    { source: 'sample', key: '', id: '28' },
    { source: 'Desk', key: 'LINK-6', id: '' },
  ]);
});

test('external references reject opaque identifiers, credentials and destinations outside the overview', () => {
  const body = [
    block('opaque_id', '## No ID\nKey: not-a-number'),
    block('4', 'Key: [REF-4](https://example.org/a?token=abc)'),
    block('17', '- 编号：[Y-42](file:///tmp/item)'),
    block('11', '- 编号：[版本](https://example.org/11)'),
    'Key: BAD-8',
  ].join('\n');
  const refs = issueReferences({ body, references: [
    { source: 'evil<svg>', id: '211' }, { source: 'tracker', id: 'opaque', key: 'no-key' },
  ] });
  assert.deepEqual(refs, [
    { source: 'sample', id: '4', key: 'REF-4' },
    { source: 'sample', id: '17', key: 'Y-42' },
    { source: 'sample', id: '11', key: '' },
  ]);
});
