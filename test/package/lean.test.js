// The code and the styles without comments and layout (scripts/lean.mjs): the awkward cases one by one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { leanScript, leanStyle, readsAs } from '../../scripts/lean.mjs';

/** What a script makes of `names`, as text. */
const run = (code, names) => vm.runInNewContext(`${code}\n;JSON.stringify([${names}].map((v) => (typeof v === 'function' ? v() : v) ?? 'nothing'))`);

test('comments, indentation, blank lines and the blanks beside brackets go; each line stays a line', () => {
  const code = [
    '// a note',
    'const a = 1; // a note after code',
    '',
    '  /** a block',
    '   * over lines',
    '   */',
    'function f(x , { y = 2, z } = {}) {',
    '  // inside a function',
    '  if (x > a) {',
    "    return { x, sum: x + y, kind: z ? 'z' : 'none', list: [x, -y] };  ",
    '  } else if (!x) return (y);',
    '  for (let i = 0; i < 2; i++) x += i;',
    '\treturn x +',
    '    // between operands',
    '    y; /* a block after code,',
    '    its end on the next line */',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(leanScript(code).split('\n'), [
    'const a = 1;',
    'function f(x,{y = 2,z} = {}){',
    'if(x > a){',
    "return {x,sum:x + y,kind:z ? 'z' : 'none',list:[x,-y]};",
    '} else if(!x) return (y);',
    'for(let i = 0; i < 2; i++) x += i;',
    'return x +',
    'y;',
    '}',
  ]);
});

test('strings, templates and regular expressions keep every character, whatever they look like', () => {
  const kept = [
    '`first\n    // not a comment\n  /* nor this */\n\n  last  `',
    'String.raw`\n    // \\x  ${1}\n`',
    '`$ {  } \\` \\${ // no  $`',
    "'one \\\n    // in a continued string  \\\n  two'",
    "'https://a.b//c  , d'",
    '"/* no */  it\'s ` ${x}"',
    "'it\\'s  \"two\" \\\\'",
    '/[/"\'`]  +\\/\\/ [\\]/ ] {2}/g',
    "/it's  `${/",
  ];
  const lean = leanScript(`const all = [\n  ${kept.join(',\n  ')},\n];`);
  assert.equal(lean, `const all = [\n${kept.join(',\n')},\n];`);
});

test('the reading follows templates into their expressions, and tells a division from a regular expression', () => {
  const code = [
    "const list = [ { n: 1, s: '}' }, { n: 2, s: '`' } ];",
    'const nested = `<ul>${ list.map((x) => `',
    '    <li title="${ x.s /* the text */ }">${ `  ${ { a: { n: x.n } }.a.n }  ` }</li>',
    "    // ${ x.n > 1 ? `it's` : \"`\" }`).join(' , ') }",
    '  </ul>`;',
    'let n = 8, g = 2, 数 = 4, it = { return: 16 };',
    "const divided = [ n / 2 / g, 数 / g, (n) / g, list.length / g, [n][0] / g, { valueOf() { return 6 } } / g, `${n}` / g, n++ / g, it.return / g ]; // '",
    "const matched = [ /a /g, 'a b/ c'.split(/ b\\/ /), typeof /[`'\"/]/, `x`.replace(/`|'|x/g, '\"'), .../ '/.source ].map(String);",
    "const sides = ((a, b) => a / b)(6, 3) / 1 + (() => /'/)().source.length;",
    "function f(s) { return /[ ']/.test(s) / 1; }",
    'class K { #in = 8; get half() { return this.#in / (1 , g) / 1; } }',
    'n /= 3 / 1; // `',
  ].join('\n');
  const lean = leanScript(code);
  const names = 'nested, divided, matched, sides, f("a b"), f("ab"), new K().half, n';
  assert.equal(run(lean, names), run(code, names));
  assert.equal(JSON.parse(run(lean, 'nested'))[0], '<ul>\n    <li title="}">  1  </li>\n    // ` , \n    <li title="`">  2  </li>\n    // it\'s\n  </ul>');
  assert.ok(lean.includes('const divided = [n / 2 / g,数 / g,(n) / g,list.length / g,[n][0] / g,{valueOf(){return 6}} / g,`${n}` / g,n++ / g,it.return / g];'));
  assert.ok(lean.includes('return this.#in / (1,g) / 1;'));
  assert.doesNotMatch(lean, /the text|\/\/ ['`]$/m);
});

test('a line break stays where there is one, with or without a comment, so automatic semicolons do not move', () => {
  const code = ['let x = 1', 'let z = 5', 'let y = x', '/* note */', 'y++', 'x', '// note', '', '++z', 'function g() {', '  return /* why', '  */ 1', '}', 'function h() {', '  return', '  // why', '  1', '}', 'const s = x /* a', 'b */ - 1'].join('\n');
  const lean = leanScript(code);
  assert.deepEqual(lean.split('\n'), ['let x = 1', 'let z = 5', 'let y = x', 'y++', 'x', '++z', 'function g(){', 'return', '1', '}', 'function h(){', 'return', '1', '}', 'const s = x', '- 1']);
  assert.equal(run(lean, 'y, z, g, h, s'), run(code, 'y, z, g, h, s'));
  assert.equal(run(lean, 'y, z, g, h, s'), '[2,6,"nothing","nothing",0]');
});

test('a blank stays where two signs or words would run together', () => {
  const code = 'let a = 3, b = 2; const all = [ a + +b, a - -b, a + ++b, a - --b, a+ + +b, 1 .toFixed( 1 ), typeof a, a in [ 0, 1, 2, 3 ], a < !b, a / /1/.source, a/**/in/**/{ 3: 1 } ];';
  const lean = leanScript(code);
  assert.equal(lean, 'let a = 3,b = 2; const all = [a + +b,a - -b,a + ++b,a - --b,a+ + +b,1 .toFixed(1),typeof a,a in [0,1,2,3],a < !b,a / /1/.source,a in {3:1}];');
  assert.equal(run(lean, 'all'), run(code, 'all'));
});

test('the compiler confirms a reading: no part of a string, template or regular expression passes for a blank, and no regular expression for a division', () => {
  const split = (text) => text.split('|'); // a blank, a token, a blank, a token …
  for (const right of ["|a| |=| /* c */ |b|\n  // d\n|++||c|", '|a| |=| |`x  ${| |b| |}  ${|| 1||} y`', "|a| |=| |'b  c'|\t|/| |/[d  e]/|", '|(||a||)| |/| |2| |/| |/3/|']) assert.ok(readsAs(split(right)), right);
  for (const wrong of ["|'a| |b'", '|"a| |b"', "|'a\\|\n|b'", '|`a| |b`', '|`a|\n  |b`', '|String.raw`a| |b`', '|`${1} a| |b`', '|x = /a| |b/', '|x = /[a| |b]/', '|x = /[ -| |]/u', '|if (a) ||/||b||/||.test(c)', '|{ }|\n|/||b||/||g']) {
    new vm.Script(wrong.replaceAll('|', '')); // the code is fine
    assert.ok(!readsAs(split(wrong)), wrong);
  }
});

test('code that does not compile is refused, and so is code it cannot be sure of', () => {
  assert.throws(() => leanScript('const = ;\n// note', 'a.js'), /^Error: a\.js: does not compile: /);
  assert.throws(() => leanScript("const a = 'no end;", 'a.js'), /does not compile/);
  assert.throws(() => leanScript('const a = `${1', 'a.js'), /does not compile/);
  // After a bracket or a name only the meaning of the code tells what "/" is.
  for (const code of ["if (a) /it's  /.test(b);", 'if (a) /x  y/.test(b);', 'if (a) { }\n/[ `]/.test(b);', 'function* g() { yield /a  b/; }']) {
    new vm.Script(code); // it is fine
    assert.throws(() => leanScript(code, 'a.js'), /^Error: a\.js: a regular expression in it reads like a division; write it as \(\/…\/\)$/, code);
  }
  assert.equal(leanScript("if (a) (/it's  /).test(b);"), "if(a) (/it's  /).test(b);");
});

test('styles: strings, url(), calc() and custom properties stay whole; a blank goes only where the grammar skips it', () => {
  const css = [
    '/* a note with "quotes", { and } */',
    ':root {',
    '  --gap:  calc(1px  +  2px);   /* a script may read this value: it stays as it is */',
    '  --font: "A; B",  serif;',
    '}',
    '',
    '.a  .b > .c, .a :hover, .d:not(.e) .f,',
    '.k   ~  .l {',
    '    color: red;',
    "    content: \"/* no */  ; } // 'x'\";",
    '    width: calc( 100%  -  (2 * 8px) );   margin: -1px  0 ;',
    '    background: url(data:image/png;base64,a//b/*c*/), url("a  b.png");',
    '    transition: color 1s,',
    '      /* and then */',
    '      top 2s',
    '}',
    '@media screen and (min-width: 10px)  and (max-width: 20px) { .g { top: 0; } .h { left: 0 } }',
    '.i/**/.j { top: 0 }  .k/* a */ .l { top: 0 } /* the',
    'end */',
    ".m::before { content: '\\'  \\\\'; } .p\\:q[data-x=\"a  b\"] { font: 12px/1.5 var(--font, serif) !important }",
  ].join('\n');
  assert.deepEqual(leanStyle(css).split('\n'), [
    ':root{',
    '--gap:calc(1px  +  2px);',
    '--font:"A; B",  serif;',
    '}',
    '.a .b > .c, .a :hover, .d:not(.e) .f,',
    '.k ~ .l{',
    'color:red;',
    "content:\"/* no */  ; } // 'x'\";",
    'width:calc( 100% - (2 * 8px) );margin:-1px 0;',
    'background:url(data:image/png;base64,a//b/*c*/), url("a  b.png");',
    'transition:color 1s,',
    'top 2s',
    '}',
    '@media screen and (min-width: 10px) and (max-width: 20px){.g{top:0;}.h{left:0}}',
    '.i/**/.j{top:0}.k .l{top:0}',
    ".m::before{content:'\\'  \\\\';}.p\\:q[data-x=\"a  b\"]{font:12px/1.5 var(--font, serif) !important}",
  ]);
  assert.equal(leanStyle(leanStyle(css)), leanStyle(css), 'there is nothing left to take out');
  assert.throws(() => leanStyle('.a { content: "no end; }'), /styles: no end to "no end/);
});
