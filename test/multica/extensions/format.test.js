// The file format of extensions. A file is somebody else's text that decides what may run on this computer, so most cases here are files
// nobody should write: each changes one place of a valid file and names the code and the place its author is shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../../helpers/random.js';
import {
  EXT_FILE_LIMIT, EXT_ROWS, readExtension, extensionValue, extensionText, extensionNames, extensionArgs, extensionCommand, extensionLine,
  extensionLeaf, extensionRows, extensionChanges, extensionHost,
} from '../../../src/multica/extensions/format.js';

const FILE = {
  multica: 1, key: 'devtools', name: '研发工具', version: '1.2.0', author: '平台组', about: '在任务上看合并请求',
  programs: { dev: { command: 'devtool', hosts: ['gateway.example.test', 'http://Logs.Example.Test:8080'], folder: '~/.devtool', help: 'https://docs.example.test/devtool' } },
  settings: { repo: { label: '默认仓库', example: 'team/app' } },
  values: { req: { label: '需求号', find: ['external:dev', 'metadata:dev', 'text:DEV-#'], ask: 'DEV-…' }, branch: { label: '分支', find: ['branch'] } },
  cards: [
    { key: 'mrs', name: '合并请求', run: ['dev', 'mr', 'list', '--search', '{req}', ['--branch', '{branch}'], '--json'],
      show: { list: 'items', status: '{state}', key: '!{iid}', title: '{title}', note: '{owner.name} · {due|date}', time: '{updated_at}', link: '{web_url}' },
      tones: { done: { Merged: '已合并', closed: '' }, wait: ['Opened'] }, rows: 2 },
    { key: 'self', name: '任务', run: ['multica', 'issue', 'get', '{issue.id}'], show: { title: '{title}' } },
  ],
  buttons: [{ key: 'deploy', name: '发到测试环境', run: ['dev', 'release', 'create', '--repo={repo}', '--env', '{env}'],
    ask: { env: { label: '环境', options: ['test1', 'test2'] } }, after: ['mrs'] }],
};

// Puts `value` at a place written the way a refusal names it (`cards[0].run[1]`); undefined takes the field away.
function put(file, place, value) {
  const names = place.match(/[^.[\]]+/g), last = names.pop();
  const target = names.reduce((o, name) => o[name], file);
  if (value === undefined) delete target[last];
  else Object.defineProperty(target, last, { value, enumerable: true, configurable: true, writable: true });
}
function file(...changes) {
  const out = structuredClone(FILE);
  for (let i = 0; i < changes.length; i += 2) put(out, changes[i], changes[i + 1]);
  return out;
}
const read = (...changes) => readExtension(JSON.stringify(file(...changes)));
const ext = (...changes) => {
  const r = read(...changes);
  assert.equal(why(r), 'ok');
  return r.ext;
};
const why = (r) => (r.ok ? 'ok' : `${r.code} ${r.at}`.trim());
const refused = (code, place, value, at = place) => assert.equal(why(read(place, value)), `${code} ${at}`, `${place}: ${JSON.stringify(value)?.slice(0, 60)}`);
const many = (n, value) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['x' + i, value]));

// ── The file ─────────────────────────────────────────────────────────────────────────────────────

test('a file as the window uses it: tables become lists, hosts are taken apart, status words lose their case', () => {
  assert.deepEqual(read(), { ok: true, ext: {
    key: 'devtools', name: '研发工具', version: '1.2.0', author: '平台组', about: '在任务上看合并请求',
    programs: [{ id: 'dev', command: 'devtool', folder: '~/.devtool', help: 'https://docs.example.test/devtool',
      hosts: [{ host: 'gateway.example.test', port: 443, secure: true }, { host: 'logs.example.test', port: 8080, secure: false }] }],
    settings: [{ id: 'repo', label: '默认仓库', example: 'team/app', optional: false }],
    values: [
      { id: 'req', label: '需求号', find: [{ from: 'external', arg: 'dev' }, { from: 'metadata', arg: 'dev' }, { from: 'text', arg: 'DEV-#' }], ask: 'DEV-…' },
      { id: 'branch', label: '分支', find: [{ from: 'branch', arg: '' }], ask: '' },
    ],
    cards: [
      { key: 'mrs', name: '合并请求', program: 'dev', run: ['mr', 'list', '--search', '{req}', ['--branch', '{branch}'], '--json'], show: FILE.cards[0].show,
        tones: { merged: 'done', closed: 'done', opened: 'wait' }, words: { merged: '已合并', closed: '' }, rows: 2 },
      { key: 'self', name: '任务', program: 'multica', run: ['issue', 'get', '{issue.id}'], show: { title: '{title}' }, tones: {}, words: {}, rows: 3 },
    ],
    buttons: [{ key: 'deploy', name: '发到测试环境', program: 'dev', run: ['release', 'create', '--repo={repo}', '--env', '{env}'],
      ask: [{ id: 'env', label: '环境', options: ['test1', 'test2'], example: '', optional: false }], after: ['mrs'] }],
  } });
  assert.equal(ext('name', '  工具 ').name, '工具', 'spaces around a text are not part of it');
  assert.deepEqual(ext('programs', undefined, 'cards', [FILE.cards[1]], 'buttons', undefined, 'author', undefined).programs, []);
});

test('text that is no such file is refused before anything in it is read', () => {
  for (const source of [undefined, null, 5, {}, '', 'multica', '[]', '5', 'null', '"multica"', '{"multica": 1,}', '// note\n{"multica": 1}', '['.repeat(60000)]) {
    assert.equal(why(readExtension(source)), 'NOT_JSON', String(source).slice(0, 30));
  }
  for (const multica of [undefined, 0, 2, '1', true, null, [1]]) refused('VERSION', 'multica', multica);
  assert.equal(why(readExtension('{"multica": 2, "later": true}')), 'VERSION multica', 'a later format is told apart from a wrong field');
  assert.equal(why(readExtension(JSON.stringify(FILE).padEnd(EXT_FILE_LIMIT))), 'ok');
  assert.equal(why(readExtension(JSON.stringify(FILE).padEnd(EXT_FILE_LIMIT + 1))), 'TOO_LONG');
  assert.equal(why(readExtension('\ufeff' + JSON.stringify(FILE, null, 2))), 'ok', 'some editors put a byte order mark in front');
  const deep = (open, close, n) => open.repeat(n) + '1' + close.repeat(n);
  assert.equal(why(readExtension(`{"multica":1,"x":${deep('[', ']', 30000)}}`)), 'UNKNOWN_FIELD x');
  assert.equal(why(readExtension(`{"multica":1,"key":${deep('{"a":', '}', 10000)}}`)), 'BAD_VALUE key');
  assert.match(why(readExtension(`{"multica":1,"key":${deep('{"a":1,"b":', '}', 5000).replace('1}', '{"c":1,"c":1}}')}}`)), /^DUPLICATE key\.b\.b\.b/);
});

test('a field that is missing is named by its own place', () => {
  for (const place of ['key', 'name', 'version', 'programs.dev.command', 'settings.repo.label', 'values.req.label', 'cards[0].key', 'cards[0].name', 'cards[0].run',
    'cards[0].show', 'buttons[0].key', 'buttons[0].name', 'buttons[0].run', 'buttons[0].ask.env.label']) refused('MISSING', place, undefined);
  refused('MISSING', 'values.branch', { label: '分支' }, 'values.branch.find');
  refused('MISSING', 'cards[1].show', { list: 'items', time: '{at}', link: '{url}' });
  assert.equal(why(readExtension(JSON.stringify({ multica: 1, key: 'a', name: 'a', version: '1.0' }))), 'MISSING cards');
});

test('a value of another kind is never read as text, a list or a table', () => {
  const texts = ['key', 'name', 'version', 'author', 'about', 'programs.dev.command', 'programs.dev.help', 'settings.repo.label', 'settings.repo.example', 'values.req.label',
    'values.req.ask', 'values.req.find[1]', 'cards[0].key', 'cards[0].name', 'cards[0].run[2]', 'cards[0].run[4]', 'cards[0].run[5][1]', 'cards[0].show.status',
    'cards[0].show.title', 'cards[0].show.time', 'cards[0].show.link', 'cards[0].tones.wait[0]', 'buttons[0].name', 'buttons[0].ask.env.label', 'buttons[0].ask.env.options[1]'];
  for (const place of texts) for (const value of [5, 0, true, false, null, {}, '']) refused('BAD_VALUE', place, value);
  for (const place of ['programs', 'programs.dev', 'settings', 'settings.repo', 'values', 'values.req', 'cards[0]', 'cards[0].show', 'cards[0].tones', 'buttons[0]', 'buttons[0].ask',
    'buttons[0].ask.env']) for (const value of [5, true, null, [], 'x']) refused('BAD_VALUE', place, value);
  for (const place of ['programs.dev.hosts', 'values.req.find', 'cards', 'cards[0].run', 'buttons', 'buttons[0].run', 'buttons[0].ask.env.options', 'buttons[0].after']) {
    for (const value of [5, true, null, {}, 'x']) refused('BAD_VALUE', place, value);
  }
  for (const value of [5, null, 'x']) refused('BAD_VALUE', 'cards[0].tones.wait', value);
  for (const value of [0, 6, 2.5, '2', true, null]) refused('BAD_VALUE', 'cards[0].rows', value);
  for (const place of ['settings.repo.optional', 'buttons[0].ask.env.optional']) for (const value of ['yes', 1, null]) refused('BAD_VALUE', place, value);
  for (const value of ['1', 'v1.0', '1.0.0.0', '1.0 beta', '1.0\n', '１.0']) refused('BAD_VALUE', 'version', value);
  for (const value of ['mine', 'Dev', 'a b', '工具', 'x'.repeat(41)]) refused('BAD_VALUE', 'key', value);
});

test('a list inside a list belongs in a command only, and one level deep', () => {
  refused('HOST', 'programs.dev.hosts[1]', ['gateway.example.test']);
  refused('UNKNOWN_NAME', 'cards[0].run[0]', ['dev']);
  refused('UNKNOWN_NAME', 'buttons[0].after[0]', ['mrs']);
  refused('BAD_VALUE', 'cards[0].run[1]', ['mr']);
  refused('BAD_VALUE', 'cards[0].run[5]', []);
  refused('BAD_VALUE', 'cards[0].run[5][1]', ['{branch}']);
  for (const place of ['values.req.find[0]', 'buttons[0].ask.env.options[0]', 'cards[0].tones.wait[0]', 'cards[0].show.title']) refused('BAD_VALUE', place, ['x']);
});

test('texts and lists have an end', () => {
  for (const [place, max] of [['name', 24], ['author', 40], ['about', 200], ['settings.repo.label', 24], ['settings.repo.example', 80],
    ['values.req.label', 24], ['values.req.ask', 60], ['cards[0].name', 24], ['cards[0].run[2]', 300], ['cards[0].show.title', 300], ['cards[0].tones.wait[0]', 60],
    ['buttons[0].name', 24], ['buttons[0].ask.env.label', 24], ['buttons[0].ask.env.options[0]', 80], ['buttons[0].ask.env.example', 80]]) {
    assert.equal(why(read(place, '长'.repeat(max))), 'ok', place);
    refused('BAD_VALUE', place, '长'.repeat(max + 1));
  }
  const program = { command: 'x' }, setting = { label: 'x' }, card = FILE.cards[1], button = FILE.buttons[0];
  const of = (n, value) => Array(n).fill(value);
  for (const [place, value] of [['programs', many(5, program)], ['settings', many(9, setting)], ['values', many(13, { label: 'x', ask: 'x' })],
    ['cards', of(9, card)], ['buttons', of(9, button)], ['programs.dev.hosts', of(9, 'a.example.test')], ['values.req.find', of(7, 'branch')],
    ['cards[0].run', ['dev', ...of(40, 'x')]], ['cards[0].run[5]', of(7, 'x')], ['cards[0].tones.wait', of(21, 'x')], ['cards[0].tones.done', many(21, '')],
    ['buttons[0].ask', many(7, setting)], ['buttons[0].ask.env.options', of(21, 'x')], ['buttons[0].after', of(9, 'mrs')]]) refused('TOO_MANY', place, value);
});

test('what the format does not know is refused at every depth, and a strange name is still readable', () => {
  refused('UNKNOWN_FIELD', 'fills', { dependencies: {} });
  for (const place of ['programs.dev', 'settings.repo', 'values.req', 'cards[0]', 'cards[0].show', 'cards[0].tones', 'buttons[0]', 'buttons[0].ask.env']) {
    for (const name of ['script', 'Command', '__proto__', 'constructor']) refused('UNKNOWN_FIELD', `${place}.${name}`, 'x');
  }
  const named = (name) => readExtension(JSON.stringify({ ...FILE, [name]: 1 })).at;
  assert.equal(named('name '), '"name "', 'a space at the end shows');
  assert.equal(named(''), '""');
  assert.equal(named('a\nb'), '"a\\nb"');
  for (const name of ['\u202egpj.exe', 'x'.repeat(9000), '\ud800', '😀'.repeat(80)]) {
    const at = named(name);
    assert.ok(at.length > 2 && at.length <= 120 && !/[\p{Cc}\p{Cs}\u202e]/u.test(at), at);
  }
});

test('control, direction and half characters are refused wherever a file has text', () => {
  for (const char of ['\u0000', '\n', '\t', '\u007f', '\u0085', '\u061c', '\u200f', '\u2028', '\u202e', '\u2066', '\ud800']) {
    for (const place of ['name', 'author', 'about', 'settings.repo.label', 'values.req.ask', 'values.req.find[1]', 'cards[0].name', 'cards[0].run[2]', 'cards[0].show.title',
      'cards[0].tones.wait[0]', 'cards[0].tones.done.Merged', 'buttons[0].ask.env.options[0]', 'programs.dev.command', 'programs.dev.help']) {
      refused('BAD_VALUE', place, `text:DEV-#${char}x`);
    }
    refused('HOST', 'programs.dev.hosts[0]', `gateway${char}.example.test`);
    refused('FOLDER', 'programs.dev.folder', `~/.dev${char}tool`);
  }
});

test('names that every object already has are no names, so no table of them finds what nobody put there', () => {
  for (const table of ['programs', 'settings', 'values', 'buttons[0].ask']) {
    for (const name of ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty', 'Dev', 'my-tool', '研发', 'x'.repeat(25)]) {
      refused('BAD_VALUE', `${table}.${name}`, { label: 'x', ask: 'x', command: 'x' });
    }
  }
  refused('BAD_VALUE', 'programs.multica', { command: 'other' });
  for (const place of ['key', 'cards[0].key', 'buttons[0].key', 'programs.dev.command']) refused('BAD_VALUE', place, 'constructor');
  // Words of a status are free text: these are only ever looked up among the file's own.
  const card = ext('cards[0].tones', { run: ['__proto__', 'constructor'], bad: { toString: '失败' } }).cards[0];
  assert.deepEqual(Object.entries(card.tones), [['__proto__', 'run'], ['constructor', 'run'], ['tostring', 'bad']]);
  const rows = extensionRows(card, { items: ['__proto__', 'Constructor', 'toString', 'valueOf'].map((state) => ({ state })) }).rows;
  assert.deepEqual(rows.map((r) => [r.tone, r.status]), [['run', '__proto__'], ['run', 'Constructor'], ['bad', '失败'], ['', 'valueOf']]);
  assert.deepEqual(extensionArgs({ run: ['get', '{constructor}'] }, {}), { missing: ['constructor'] });
});

test('nothing is said twice: a repeated field, host, program, key, name or status word', () => {
  const text = JSON.stringify(FILE);
  const twice = (old, more, place, code = 'DUPLICATE') => {
    assert.ok(text.includes(old));
    assert.equal(why(readExtension(text.replace(old, more + old))), `${code} ${place}`);
  };
  twice('"settings":', '"settings":{},', 'settings');
  twice('"command":', '"command":"other",', 'programs.dev.command');
  twice('"title":', '"title":"x",', 'cards[0].show.title');
  twice('"closed":', '"closed":"x",', 'cards[0].tones.done.closed');
  twice('"options":', '"\\u006fptions":[],', 'buttons[0].ask.env.options');
  twice('"key":', '"key":"other",', 'key', 'BAD_VALUE');
  const last = text.lastIndexOf('"title":');
  assert.equal(why(readExtension(text.slice(0, last) + '"title":"x",' + text.slice(last))), 'DUPLICATE cards[1].show.title');
  assert.equal(ext('about', '{"name": [1, "name": 2}, "a\\"b": {').about, '{"name": [1, "name": 2}, "a\\"b": {', 'text that looks like fields is text');

  refused('DUPLICATE', 'programs.dev.hosts', ['a.example.test', 'b.example.test', 'https://A.example.test:443'], 'programs.dev.hosts[2]');
  refused('DUPLICATE', 'programs.dev.hosts', ['a.example.test', 'http://a.example.test:443'], 'programs.dev.hosts[1]');
  refused('DUPLICATE', 'programs.other', { command: 'DevTool' }, 'programs.other.command');
  refused('DUPLICATE', 'values.repo', { label: 'x', ask: 'x' });
  refused('DUPLICATE', 'buttons[0].ask.repo', { label: 'x' });
  refused('DUPLICATE', 'cards[1].key', 'mrs');
  refused('DUPLICATE', 'buttons[0].key', 'mrs');
  refused('DUPLICATE', 'cards[0].tones', { done: ['merged'], bad: ['failed', 'MERGED'] }, 'cards[0].tones.bad[1]');
  refused('DUPLICATE', 'cards[0].tones', { done: { merged: 'a', Merged: 'b' } }, 'cards[0].tones.done.Merged');
});

// ── Programs: hosts, folders, help ───────────────────────────────────────────────────────────────

test('hosts are public names with an optional port, written back the way they are read', () => {
  for (const [host, shown] of [['gateway.example.test'], ['GateWay.Example.TEST', 'gateway.example.test'], ['https://gateway.example.test', 'gateway.example.test'],
    ['HTTPS://gateway.example.test:443', 'gateway.example.test'], ['gateway.example.test:8443'], ['gateway.example.test:0443', 'gateway.example.test'], ['http://gateway.example.test'],
    ['http://gateway.example.test:80', 'http://gateway.example.test'], ['http://gateway.example.test:443'], ['gateway.example.test:80'], ['xn--fsqu00a.example.test'],
    ['1.2.3.4.example.test'], ['notlocal.example.test']]) {
    const [found] = ext('programs.dev.hosts', [host]).programs[0].hosts;
    assert.equal(extensionHost(found), shown || host);
    assert.equal(found.secure, !/^http:/i.test(host));
  }
  for (const host of [
    // no name of a host
    '', ' gateway.example.test', 'gateway.example.test.', 'gateway', 'gateway..example.test', '.example.test', '-a.example.test', 'a-.example.test', 'a_b.example.test',
    '*.example.test', '例子.example.test', 'g\u0430teway.example.test', `${'a'.repeat(64)}.example.test`, `${'a.'.repeat(130)}test`, 5, null, true, {},
    // numbers, and this computer by its names
    '127.0.0.1', '10.0.0.1:443', '127.1', '0x7f.0.0.1', 'a.0x7f', '2130706433', '[::1]', '::1', 'localhost', 'LOCALHOST', 'app.localhost', 'localhost.localdomain', 'mac.local',
    'host.docker.internal', 'kubernetes.docker.internal',
    // more than a host and a port
    'gateway.example.test:0', 'gateway.example.test:65536', 'gateway.example.test:', 'gateway.example.test:80:80', 'gateway.example.test/', 'gateway.example.test/path',
    'gateway.example.test?x', 'gateway.example.test#x', 'gateway.example.test%2f', 'gateway.example.test\\@a.example.test', 'user@gateway.example.test', 'user:pw@gateway.example.test',
    'ftp://gateway.example.test', '//gateway.example.test', 'http:/gateway.example.test', 'https://https://gateway.example.test',
  ]) refused('HOST', 'programs.dev.hosts[0]', host);
});

test('a folder is one hidden folder of the home folder, never one with keys, sign-ins or start files', () => {
  for (const folder of ['~/.devtool', '~/.Dev-Tool_2', '~/.a..b', '~/.sshuttle', '~/.gitlet']) assert.equal(ext('programs.dev.folder', folder).programs[0].folder, folder);
  for (const folder of ['', '~', '~/', '~/.', '~/..', '~/devtool', '~/.devtool/', '~/.devtool/x', '~/.x/../.ssh', '~//.ssh', '~/./.ssh', '/Users/a/.devtool', '$HOME/.devtool', '~a/.devtool',
    '.devtool', '~/.%73sh', '~/.dev tool', '~/. ssh', '~/.\uff53sh', '~/.-x', `~/.${'x'.repeat(65)}`, 5, null, ['~/.devtool']]) refused('FOLDER', 'programs.dev.folder', folder);
  for (const name of ['ssh', 'SSH', 'gnupg', 'aws', 'kube', 'docker', 'config', 'local', 'multica', 'Multica', 'cindy', 'claude', 'claude.json', 'codex', 'netrc', 'git-credentials', 'npmrc',
    'npm', 'cargo', 'm2', 'terraform.d', 'zshrc', 'zshenv', 'zprofile', 'bashrc', 'bash_profile', 'profile', 'oh-my-zsh', 'vscode', 'hammerspoon']) {
    refused('FOLDER', 'programs.dev.folder', '~/.' + name);
  }
});

test('a program is a bare command name, and the connected CLI is not declared as one', () => {
  for (const command of ['devtool', 'dev-tool', 'dev_tool2', 'dev.tool', 'DevTool']) assert.equal(ext('programs.dev.command', command).programs[0].command, command);
  for (const command of ['multica', 'Multica', './devtool', '/usr/bin/env', '../devtool', 'dev tool', '-devtool', '.devtool', '~/devtool', 'dev;tool', '$(x)', 'x'.repeat(65)]) {
    refused('BAD_VALUE', 'programs.dev.command', command);
  }
});

test('an address to help or to a row is a plain web address without a sign-in', () => {
  const good = ['https://docs.example.test', 'http://docs.example.test/a?b=1#c', 'HTTPS://docs.example.test:8443/文档'];
  const bad = ['docs.example.test', '//docs.example.test', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/hosts', 'ftp://docs.example.test',
    'https://', 'https:///docs.example.test', 'https:docs.example.test', ' https://docs.example.test', 'https://docs.example.test/a b', 'https://docs.example.test:99999',
    'https://user:pw@docs.example.test', 'https://user@docs.example.test', 'https://@docs.example.test', 'https://docs.example.test\\@a.example.test',
    'https://docs.example.test/\u202ex', `https://docs.example.test/${'x'.repeat(2048)}`];
  const card = ext().cards[0];
  const link = (web_url) => extensionRows(card, { items: [{ title: 'x', web_url }] }).rows[0].link;
  for (const url of good) {
    assert.equal(ext('programs.dev.help', url).programs[0].help, url);
    assert.equal(link(url), url);
  }
  for (const url of bad) {
    refused('BAD_VALUE', 'programs.dev.help', url);
    assert.equal(link(url), '', url);
  }
  for (const value of [5, true, null, {}, ['https://docs.example.test']]) assert.equal(link(value), '');
});

// ── Commands ─────────────────────────────────────────────────────────────────────────────────────

test('the file fixes the program, the command word and every option; a name stands behind them', () => {
  for (const [place, value] of [['cards[0].run[0]', '{req}'], ['cards[0].run[0]', 'devtool'], ['cards[0].run[0]', 'constructor'], ['cards[0].run[4]', '{env}'], ['cards[0].run[4]', '{Req}'],
    ['cards[0].run[4]', '{issue.body}'], ['cards[0].run[4]', '{req.key}'], ['cards[0].run[4]', '{toString}'], ['buttons[0].run[5]', '{other}']]) refused('UNKNOWN_NAME', place, value);
  for (const word of ['{req}', '-v', '--json', 'mr list', 'Mr', '/bin/sh', 'mr{req}', '../mr', '']) refused('BAD_VALUE', 'cards[0].run[1]', word);
  for (const word of ['-{req}', '--{req}', '--{req}=1', '--a{req}=1', '-n{req}', '{', '}', '{}', '{ req }', '{{req}}', '{req', 'x}', '{req|date}', '{issue.a.b}', '{issue_key}', '{a":1}']) {
    refused('BAD_VALUE', 'cards[0].run[4]', word);
    refused('BAD_VALUE', 'cards[0].run[5][1]', word);
  }
  for (const word of ['--req={req}', '-r={req}', '--a=b={req}', 'refs/{req}/{branch}', '{req}-{branch}', '{issue.key}', '-', '--', ' ', '需求 {req}']) {
    assert.equal(why(read('cards[0].run[4]', word)), 'ok', word);
  }
  refused('BAD_VALUE', 'cards[0].run', ['dev']);
});

test('values fill arguments: one text is one argument and never an option', () => {
  const run = (words, data) => extensionArgs({ run: ['get', ...words] }, data);
  for (const [words, value, args] of [
    [['{req}'], 'DEV-1', ['DEV-1']],
    [['{req}'], 'a b', ['a b']],
    [['{req}'], '; rm -rf "$HOME" `id`', ['; rm -rf "$HOME" `id`']],
    [['{req}'], '$& $1 {branch}', ['$& $1 {branch}']],
    [['{req}'], 7, ['7']],
    [['refs/{req}/head'], '--x', ['refs/--x/head']],
    [['--flag={req}'], '--x', ['--flag=--x']],
    [['--flag={req}'], 'a=b', ['--flag=a=b']],
    [['--a', ['--b', '{req}']], 'x', ['--a', '--b', 'x']],
  ]) assert.deepEqual(run(words, { req: value }), { args: ['get', ...args] }, `${words} ${value}`);
  for (const value of ['--x', '-x', '-', '-1', ' --x', '\u00a0-x']) {
    for (const words of [['{req}'], ['{req}/x'], ['--a', '{req}'], [['--a', '{req}']]]) assert.deepEqual(run(words, { req: value }), { refused: 'req' }, `${words} ${value}`);
  }
  for (const value of [undefined, null, '', '  ', false, {}, ['x'], 'a\nb', 'a\u0000b', 'x'.repeat(501)]) {
    assert.deepEqual(run(['{req}', 'x{req}', '{issue.key}'], { req: value }), { missing: ['req', 'issue.key'] }, String(value).slice(0, 10));
    assert.deepEqual(run([['--a', '{req}'], ['--b', '{issue.key}'], '--c'], { req: value, 'issue.key': 'LAB-1' }), { args: ['get', '--b', 'LAB-1', '--c'] });
  }
  assert.deepEqual(run(['{issue.key}'], { issue: { key: 'LAB-1' } }), { missing: ['issue.key'] }, 'a name with a dot is one name');
  assert.deepEqual(extensionNames(ext().cards[0]), ['req', 'branch']);
  assert.deepEqual(extensionNames({ run: ['a', ['{b}', '--c={d}/{b}'], '{issue.key}'] }), ['b', 'd', 'issue.key']);
});

test('a command is drawn in pieces and copied as one line a shell takes apart again', () => {
  const { cards, buttons, ...rest } = ext();
  const command = (item) => extensionCommand({ cards, buttons, ...rest }, item);
  assert.deepEqual(command(cards[0]), [{ text: 'devtool mr list --search ' }, { name: 'req', label: '需求号', kind: 'value' }, { text: ' --branch ' },
    { name: 'branch', label: '分支', kind: 'value' }, { text: ' --json' }]);
  assert.deepEqual(command(cards[1]), [{ text: 'multica issue get ' }, { name: 'issue.id', label: '', kind: 'issue' }]);
  assert.deepEqual(command(buttons[0]), [{ text: 'devtool release create --repo=' }, { name: 'repo', label: '默认仓库', kind: 'setting' }, { text: ' --env ' },
    { name: 'env', label: '环境', kind: 'ask' }]);

  assert.equal(extensionLine(['devtool', 'mr', '--search=DEV-1', 'team/app', 'a@b:1,2+3%']), 'devtool mr --search=DEV-1 team/app a@b:1,2+3%');
  assert.equal(extensionLine(['devtool', '', 'a b', "it's", '$(id)', '~', '*', '=ls', '需求']), "devtool '' 'a b' 'it'\\''s' '$(id)' '~' '*' '=ls' '需求'");
});

test('a command of the connected CLI is split into its path, arguments and flags', () => {
  const leaves = ['issue list', 'issue comment list', 'issue get'];
  const split = (...args) => extensionLeaf(args, (path) => leaves.includes(path));
  assert.deepEqual(split('issue', 'get', 'LAB-1'), { path: 'issue get', args: ['LAB-1'], flags: {} });
  assert.deepEqual(split('issue', 'comment', 'list', 'abc', '--full', '--limit', '-1', '--author=a=b', '--note='),
    { path: 'issue comment list', args: ['abc'], flags: { full: true, limit: '-1', author: 'a=b', note: '' } });
  assert.deepEqual(split('issue', 'list', '--label', 'a', '--label', 'b', '--label=c', '--constructor', 'x').flags, { label: ['a', 'b', 'c'], constructor: 'x' });
  for (const args of [[], ['issue'], ['Issue', 'get'], ['issue get'], ['constructor'], ['issue', 'get', '-v'], ['issue', 'get', '--Full'], ['issue', 'get', '--']]) {
    assert.equal(split(...args), null, args.join(' '));
  }
});

// ── Values from an issue ─────────────────────────────────────────────────────────────────────────

test('a value comes from the first place that has one', () => {
  const issue = { title: '修复 DEV-7', body: null, branch: 'fix/list', references: [{ source: 'other', key: 'X-1' }, { source: 'Dev', key: '', id: '42' }],
    metadata: { dev: 12, flag: true, deep: { a: 1 }, lines: 'a\nb', toString: 'own' }, properties: [{ name: '需求号', value: ' DEV-9 ' }, { name: '空', value: '' }] };
  const find = (...entries) => extensionValue(ext('values.req.find', entries).values[0], issue);
  assert.equal(find('external:dev'), '42', 'without case, by id when there is no key');
  assert.equal(find('external: other '), 'X-1', 'spaces around a name are not part of it');
  assert.equal(find('metadata:dev'), '12');
  assert.equal(find('metadata:toString'), 'own');
  assert.equal(find('property:需求号'), 'DEV-9');
  assert.equal(find('branch'), 'fix/list');
  assert.equal(find('metadata:flag', 'metadata:deep', 'metadata:lines', 'metadata:constructor', 'metadata:none', 'text:DEV-#'), 'DEV-7');
  assert.equal(find('property:空', 'property:none', 'external:none', 'text:LAB-#', 'branch', 'text:DEV-#'), 'fix/list');
  for (const issue of [{}, { metadata: null, references: undefined, properties: undefined, title: undefined }]) {
    assert.equal(extensionValue(ext('values.req.find', ['external:dev', 'metadata:toString', 'property:a', 'text:DEV-#', 'branch']).values[0], issue), '');
  }
  for (const [value, text] of [[0, '0'], [-5, '-5'], [1.5, '1.5'], [NaN, ''], [Infinity, ''], [' a b ', 'a b'], ['x'.repeat(500), 'x'.repeat(500)], ['x'.repeat(501), ''],
    [true, ''], [null, '']]) assert.equal(extensionText(value), text);
  for (const entry of ['text:#', 'text:A#', 'text:DEV', 'text:', 'text', 'text:# #', 'text:DEV-#1', 'branch:', 'branch:x', 'external', 'external:', 'external: ', 'metadata:', 'regex:x',
    ' branch', 'Branch', `metadata:${'x'.repeat(81)}`]) refused('BAD_VALUE', 'values.req.find[1]', entry);
});

test('a text pattern is literal but for its numbers, and ends at letters of its own kind only', () => {
  const find = (pattern, body, title = '') => extensionValue(ext('values.req.find', ['text:' + pattern]).values[0], { title, body });
  for (const [pattern, body, found] of [
    ['DEV-#', '见DEV-12的说明', 'DEV-12'],
    ['DEV-#', '（DEV-12）、DEV-13', 'DEV-12'],
    ['DEV-#', 'xDEV-1 DEV-2x DEV-3_ DEV-4', 'DEV-3'],
    ['DEV-#', 'dev-1 DEV- 2 DEV-', ''],
    ['DEV-#', 'DEV-1234567890123 DEV-123456789012', 'DEV-123456789012'],
    ['DEV-#', 'https://x.example.test/DEV-5?a=1', 'DEV-5'],
    ['需求 #', '新需求 88，', '需求 88'],
    ['v#.#', 'v1.20', 'v1.20'],
    ['a.b*#', 'aXbb1 a.b*2', 'a.b*2'],
    ['[(#)]^$|?+{}\\/', '[(3)]^$|?+{}\\/', '[(3)]^$|?+{}\\/'],
    ['2026#', '202 2026 202611', '202611'],
    ['DEV##-#', 'DEV12-3', 'DEV12-3'],
  ]) assert.equal(find(pattern, body), found, `${pattern} in ${body}`);
  assert.equal(find('DEV-#', 'DEV-2', 'DEV-1'), 'DEV-1', 'the title comes first');
});

test('no pattern and no long text makes the search slow', () => {
  const started = process.cpuUsage();
  const find = (pattern, body) => extensionValue(ext('values.req.find', ['text:' + pattern]).values[0], { body });
  assert.equal(find('AB' + '#'.repeat(78), 'AB' + '1'.repeat(200000) + 'x'), '');
  assert.equal(find('AB' + '#-'.repeat(39), 'AB' + '1-'.repeat(100000) + 'x'), '');
  assert.equal(find('-'.repeat(79) + '#', '-'.repeat(200000)), '');
  assert.equal(find('AB #', 'AB '.repeat(70000) + 'AB 5'), 'AB 5');
  // A digit behind `#` is refused in a file. Should one get here all the same, there is still one way to read it.
  assert.equal(extensionValue({ find: [{ from: 'text', arg: 'AB' + '#1'.repeat(30) }] }, { body: 'AB' + '1'.repeat(300) + 'x' }), '');
  assert.ok(process.cpuUsage(started).user / 1000 < 1000, 'milliseconds of the processor');
});

// ── Rows ─────────────────────────────────────────────────────────────────────────────────────────

const shown = (show, row, options) => extensionRows({ show, tones: {} }, row, options)?.rows[0];

test('rows come from where the card says, and an answer without them is none', () => {
  const rows = (list, answer) => {
    const r = extensionRows({ show: { list, title: '{a}' }, tones: {} }, answer);
    return r && [r.rows.map((x) => x.title).join(), r.total];
  };
  assert.deepEqual(rows(undefined, { a: 'x' }), ['x', 1]);
  assert.deepEqual(rows('', [{ a: 'x' }, { a: 'y' }]), ['x,y', 2]);
  assert.deepEqual(rows('data.0.items', { data: [{ items: [{ a: 'x' }] }] }), ['x', 1]);
  assert.deepEqual(rows('items', { items: [] }), ['', 0]);
  assert.deepEqual(rows('items', { items: null }), ['', 0], 'an empty list as Go prints it');
  assert.deepEqual(rows('', null), ['', 0]);
  assert.deepEqual(rows('', [null, 5, { a: 'x' }, [], 'y']), ['x', 1], 'only records are rows');
  assert.deepEqual(rows('', Array.from({ length: 70000 }, (_, a) => ({ a }))), [Array.from({ length: EXT_ROWS }, (_, a) => a).join(), 70000]);
  for (const answer of [undefined, null, 5, 'x', true, [], [{ a: 'x' }]]) assert.equal(rows(undefined, answer), null);
  for (const answer of [undefined, 5, 'x', { a: 'x' }, ['x', 'y'], [[{ a: 'x' }]]]) assert.equal(rows('', answer), null);
  for (const answer of [undefined, null, {}, [], 'items', { items: {} }, { items: 'x' }, { items: 5 }]) assert.equal(rows('items', answer), null);
  for (const list of ['length', 'constructor', '__proto__', 'items.9', 'items.length', 'items.a.b']) assert.equal(rows(list, { items: [] }), null, list);
});

test('a line leaves out what the answer does not have, with the separator beside it; what a value says stays', () => {
  for (const [template, row, line] of [
    ['{a} · {b}', { a: '甲', b: '乙' }, '甲 · 乙'],
    ['{a} · {b}', { a: '甲' }, '甲'],
    ['{a} · {b}', { b: '乙' }, '乙'],
    ['{a} · {b} · {c}', { a: '甲', c: '丙' }, '甲 · 丙'],
    ['{a}, {b} | {c}', { a: '甲', c: '丙' }, '甲, 丙'],
    ['{a}、{b}，{c}', { b: '乙' }, '乙'],
    ['{a}/{b}', { a: 'team' }, 'team'],
    ['{a}/{b}', { b: 'app' }, 'app'],
    ['{a} -- {b}', { a: '甲' }, '甲'],
    ['{a}-{b}-{c}', { a: '1', c: '3' }, '1-3'],
    ['{a}: {b}', { a: '甲' }, '甲'],
    ['{a}: {b}', { b: '乙' }, '乙'],
    ['{a} -> {b} → {c}', { b: '乙' }, '乙'],
    ['{a} ({b})', { a: '甲' }, '甲'],
    ['{a}（{b}） · {c}', { a: '甲', c: '丙' }, '甲 · 丙'],
    ['[{a}] {b}', { b: '乙' }, '乙'],
    ['[{a}] {b} ({c}, {d}): {e}', { a: 1, b: 2, c: 3, d: 4, e: 5 }, '[1] 2 (3, 4): 5'],
    ['负责人：{a}，截止：{b}', { b: '周五' }, '截止：周五'],
    ['{k} {t} · {o}', { k: 'K', o: 'O' }, 'K · O'],
    ['负责人 {a} · 截止 {b}', { b: '周五' }, '截止 周五'],
    ['MR-{a} · {b}', { b: '乙' }, '乙'],
    ['x-ray/{a}', { a: 1 }, 'x-ray/1'],
    ['/{a}/', { a: 'docs' }, '/docs/'],
    ['{a} · 固定', {}, ''],
    ['固定 · {a}', { a: '甲' }, '固定 · 甲'],
    ['固定', {}, '固定'],
    ['#{a}', { a: '' }, ''],
    ['#{a}', { a: '  ' }, ''],
    ['{a}', { a: '- 修复 · 列表() /' }, '- 修复 · 列表() /'],
    ['{a}, {b}', { a: 'x,', b: '-' }, 'x,, -'],
    ['{a} {b} {c}', { a: 0, b: false, c: 1.5 }, '0 false 1.5'],
    ['{a}{b}{c}', { a: null, b: { x: 1 }, c: ['x'] }, ''],
    ['{a.1.b}', { a: [{ b: 'x' }, { b: 'y' }] }, 'y'],
    ['{a.2.b}{a.b}{a.0.b.c}', { a: [{ b: 'x' }] }, ''],
    ['{__proto__}{constructor.name}{toString}{a.constructor.name}', { a: 'x' }, ''],
    ['{a}', { a: '$& $1 {b}', b: 'no' }, '$& $1 {b}'],
    ['{a}', { a: ' 一行\r\n\t两行\u2028三行\u202e\u0000 ' }, '一行 两行 三行'],
  ]) assert.equal(shown({ note: template }, row).note, line, `${template} of ${JSON.stringify(row)}`);
});

test('long texts are cut to their place, whole characters only, and in no time', () => {
  const started = process.cpuUsage();
  const show = { status: '{a}', key: '{a}', title: '{a}{a}', note: '{b} · {a}' };
  for (const a of ['x'.repeat(700000), '😀'.repeat(300000), 'x' + ' -'.repeat(300000) + 'x', 'x' + ' ·'.repeat(300000), 'a\n'.repeat(300000)]) {
    const row = shown(show, { a });
    for (const [name, max] of [['status', 60], ['key', 80], ['title', 200], ['note', 200]]) {
      assert.ok(row[name].length > max - 3 && row[name].length <= max && row[name].endsWith('…'), `${name} ${row[name].length}`);
      assert.doesNotMatch(row[name], /[\p{Cc}\p{Cs}]/u);
    }
  }
  assert.equal(shown(show, { a: '字'.repeat(60) }).status, '字'.repeat(60), 'what fits is not cut');
  assert.equal(shown({ title: '{a}' }, { a: ' '.repeat(700000) }).title, '');
  assert.equal(shown({ title: '{a}'.repeat(100) }, { a: 'ab c '.repeat(140000) }).title.length, 200, 'asked for a hundred times');
  assert.ok(process.cpuUsage(started).user / 1000 < 1000, 'milliseconds of the processor');
});

test('times are read as numbers, digits or written dates, in the zone they name', () => {
  const at = '2026-09-21T14:13:20.000Z';
  for (const [value, time] of [
    [1790000000, at], [1790000000000, at], [1790000000.4, '2026-09-21T14:13:20.400Z'], ['1790000000', at], ['1790000000000', at],
    [at, at], ['2026-09-21T22:13:20+08:00', at], ['2026-09-21T22:13:20+0800', at], ['2026-09-21 22:13:20 +0800', at], ['2026-09-21T07:13:20.000000001-07:00', at],
    ['2026-09-21 22:13:20 +0800 CST', at], ['2026-09-21 22:13:20.000000001 +0800 CST m=+0.004', at], ['2026-09-21 14:13:20 +0000 UTC', at],
    ['0001-01-01T00:00:00Z', ''], [0, ''], [-5, ''], [1e18, ''], ['', ''], ['soon', ''], ['20260921', ''], ['2026-13-40', ''], ['2026-09-21 soon', ''],
    [true, ''], [null, ''], [{}, ''], [[1790000000], ''], ['2026-09-21' + ' '.repeat(700000), ''], ['2026-09-21 ' + '+0800 '.repeat(100000), ''],
  ]) assert.equal(shown({ title: '{a}', time: '{b.at}' }, { a: 'x', b: { at: value } }).time, time, String(value).slice(0, 40));
  for (const time of ['{updated_at|date}', 'at {updated_at}', '{a}{b}', 'now']) refused('BAD_VALUE', 'cards[0].show.time', time);
});

test('a day reads in the language of the page, with its year when it is another one, and is the same day in every zone', () => {
  const zone = process.env.TZ;
  const day = (value, lang) => shown({ note: '{a|date}' }, { a: value }, lang && { lang }).note;
  try {
    for (const tz of ['Asia/Shanghai', 'UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      process.env.TZ = tz;
      const year = new Date().getFullYear();
      assert.equal(day(`${year}-06-20`), '6月20日', tz);
      assert.equal(day(`${year}-06-20`, 'en'), 'Jun 20', tz);
      assert.equal(day(`${year - 1}-01-01`), `${year - 1}年1月1日`, tz);
      assert.equal(day(`${year - 1}-12-31`, 'en'), `Dec 31, ${year - 1}`, tz);
      assert.equal(new Date(shown({ title: '{a}', time: '{a}' }, { a: `${year}-06-20` }).time).getDate(), 20, tz);
    }
    process.env.TZ = 'Asia/Shanghai';
    assert.equal(day(`${new Date().getFullYear()}-06-20T20:00:00Z`), '6月21日', 'a moment is the day it is here');
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
  for (const value of ['soon', '', null, 0, {}]) assert.equal(day(value), '');
});

test('a link is whole or there is none', () => {
  const link = (template, row) => shown({ title: '{t}', link: template }, { t: 'x', ...row }).link;
  assert.equal(link('https://git.example.test/{a}/-/{b}', { a: 'team/app', b: 3 }), 'https://git.example.test/team/app/-/3');
  for (const row of [{}, { a: 'team/app' }, { a: '', b: 3 }, { a: { x: 1 }, b: 3 }, { a: 'a b', b: 3 }, { a: 'x'.repeat(700000), b: 3 }]) {
    assert.equal(link('https://git.example.test/{a}/-/{b}', row), '', Object.keys(row).join());
  }
  assert.equal(link('https://git.example.test{a}/x', { a: '@a.example.test' }), '', 'no value turns the host into a sign-in');
  assert.equal(link('https://git.example.test/all'), 'https://git.example.test/all');
  for (const template of ['git.example.test/{a}', '/{a}', 'javascript:{a}', 'https://git.example.test/a b/{a}', 'https://user@git.example.test/{a}', 'https:{a}']) {
    refused('BAD_VALUE', 'cards[0].show.link', template);
  }
  for (const template of ['{a}', '{a|https}', '{a}/{b}', 'https://{a}/b', 'http://git.example.test:{a}/b']) assert.equal(why(read('cards[0].show.link', template)), 'ok', template);
  // A service that writes its addresses without encryption, opened with it. Nothing else of an address changes.
  for (const [a, url] of [['http://git.example.test/a?b=http://c', 'https://git.example.test/a?b=http://c'], ['HTTP://git.example.test', 'https://git.example.test'],
    ['https://git.example.test/a', 'https://git.example.test/a'], ['git.example.test/a', ''], ['ftp://git.example.test', '']]) assert.equal(link('{a|https}', { a }), url, a);
  assert.equal(link('{a}', { a: 'http://git.example.test/a' }), 'http://git.example.test/a');
  refused('BAD_VALUE', 'cards[0].show.link', '{a|date}');
  refused('BAD_VALUE', 'cards[0].show.link', '{a|http}');
  for (const field of ['status', 'key', 'title', 'note', 'time']) refused('BAD_VALUE', 'cards[0].show.' + field, '{a|https}');
});

test('a status word gives the row its colour in any case, and its own text where the card has one', () => {
  const card = ext('cards[0].tones', { done: { Merged: '已合并', 'in  Prod': '' }, bad: ['Failed', '开发中'], wait: {}, run: [] }).cards[0];
  assert.deepEqual(card.tones, { merged: 'done', 'in prod': 'done', failed: 'bad', 开发中: 'bad' });
  assert.deepEqual(card.words, { merged: '已合并', 'in prod': '' });
  for (const [state, tone, status] of [['merged', 'done', '已合并'], ['MERGED', 'done', '已合并'], [' Merged\n', 'done', '已合并'], ['In\nProd', 'done', ''],
    ['FAILED', 'bad', 'FAILED'], ['开发中', 'bad', '开发中'], ['merged!', '', 'merged!'], ['', '', ''], [null, '', '']]) {
    const [row] = extensionRows(card, { items: [{ state, title: 'x' }] }).rows;
    assert.deepEqual([row.tone, row.status], [tone, status], String(state));
  }
  assert.equal(shown({ status: '{a}' }, { a: 'x' }).tone, '', 'a card without words of its own');

  refused('BAD_VALUE', 'cards[0].tones.done.Merged', '长'.repeat(25));
  assert.equal(ext('cards[0].tones.done.Merged', '长'.repeat(24)).cards[0].words.merged.length, 24);
  for (const label of [5, true, null, [], {}, ' ']) refused('BAD_VALUE', 'cards[0].tones.done.Merged', label);
  for (const word of ['', ' ', 'x'.repeat(61)]) refused('BAD_VALUE', 'cards[0].tones.done', { [word]: 'x' }, `cards[0].tones.done.${word.trim()}`);
  refused('UNKNOWN_FIELD', 'cards[0].tones.green', ['x']);
});

// ── What an update changes ───────────────────────────────────────────────────────────────────────

test('an update lists every new reach, however small the change in the file', () => {
  const changes = (...change) => extensionChanges(ext(), ext(...change)).map((c) => `${c.change} ${c.what} ${c.name}`);
  const two = { a: { command: 'one', hosts: ['a.example.test'] }, b: { command: 'two', hosts: ['b.example.test'] } };
  assert.deepEqual(changes(), []);
  assert.deepEqual(changes('programs.dev.hosts[0]', 'http://gateway.example.test'), ['added host http://gateway.example.test', 'removed host gateway.example.test']);
  assert.deepEqual(changes('programs.dev.hosts[0]', 'gateway.example.test:8443'), ['added host gateway.example.test:8443', 'removed host gateway.example.test']);
  assert.deepEqual(changes('programs.dev.hosts[2]', 'more.example.test'), ['added host more.example.test']);
  assert.deepEqual(changes('programs.dev.folder', '~/.other'), ['added folder ~/.other', 'removed folder ~/.devtool']);
  assert.deepEqual(changes('programs.dev.help', 'https://other.example.test'), ['changed program devtool']);
  assert.deepEqual(changes('programs.dev.command', 'other'), [
    'added program other', 'removed program devtool',
    'added host gateway.example.test', 'added host http://logs.example.test:8080', 'removed host gateway.example.test', 'removed host http://logs.example.test:8080',
    'added folder ~/.devtool', 'removed folder ~/.devtool', 'changed card 合并请求', 'changed button 发到测试环境',
  ]);
  assert.deepEqual(changes('values.req.find[1]', 'metadata:secret'), ['changed value 需求号']);
  assert.deepEqual(changes('settings.repo.optional', true), ['changed setting 默认仓库']);
  assert.deepEqual(changes('cards[0].run[2]', 'delete'), ['changed card 合并请求']);
  assert.deepEqual(changes('cards[0].tones.done.Merged', '完成'), ['changed card 合并请求']);
  assert.deepEqual(changes('buttons[0].ask.env.options[1]', 'prod'), ['changed button 发到测试环境']);
  assert.deepEqual(changes('name', '另一个', 'version', '2.0', 'about', undefined), [], 'the texts about the file itself are no reach');

  const before = ext('programs', two, 'cards[0].run[0]', 'a', 'buttons[0].run[0]', 'b');
  const after = (programs, card, button) => extensionChanges(before, ext('programs', programs, 'cards[0].run[0]', card, 'buttons[0].run[0]', button)).map((c) => `${c.change} ${c.what}`);
  assert.deepEqual(after({ b: two.b, a: two.a }, 'a', 'b'), [], 'the order says nothing');
  assert.deepEqual(after({ x: two.a, y: two.b }, 'x', 'y'), [], "nor the file's own word for a program");
  assert.deepEqual(after({ a: two.b, b: two.a }, 'a', 'b'), ['changed card', 'changed button'], 'but two programs that change places do');
});

test('a change carries its card or button, as it will be or as it was', () => {
  const before = ext();
  const after = ext('cards', [{ ...FILE.cards[0], key: 'other', name: '发布' }], 'buttons[0].after', undefined, 'buttons[0].name', '发布到测试',
    'settings.extra', { label: '分组' });
  assert.deepEqual(extensionChanges(before, after), [
    { change: 'added', what: 'card', name: '发布', item: after.cards[0] },
    { change: 'removed', what: 'card', name: '合并请求', item: before.cards[0] },
    { change: 'removed', what: 'card', name: '任务', item: before.cards[1] },
    { change: 'changed', what: 'button', name: '发布到测试', item: after.buttons[0] },
    { change: 'added', what: 'setting', name: '分组' },
  ]);
  const nothing = { programs: [], settings: [], values: [], cards: [], buttons: [] };
  assert.ok(extensionChanges(nothing, before).every((c) => c.change === 'added'));
  assert.equal(extensionChanges(nothing, before).length, extensionChanges(before, nothing).length);
});

// ── Anything at all ──────────────────────────────────────────────────────────────────────────────

test('random files, values and answers: nothing throws, a refusal names its code and place, no value starts an option, rows stay in their lines', () => {
  const started = process.cpuUsage();
  const random = makeRng(20260921);
  const int = (n) => Math.floor(random() * n);
  const pick = (list) => list[int(list.length)];
  const ODD = ['', ' ', 'a', 'x', '-', '-x', '--x', '--x=y', ' --x', 'a b', "it's", 'a\nb', '\u202ex', '\ud800', '😀', '研发 · 工具', 'x'.repeat(70), '· -'.repeat(200),
    '{req}', '{issue.key}', '{env}', '{nobody}', '{', '{a|date}', '{a.0.b}', '--a={req}', '-{req}', '{req}{branch}', '__proto__', 'constructor', 'toString',
    'text:DEV-#', 'text:##-#', 'metadata:x', 'property:', 'branch', 'gateway.example.test', '10.0.0.1', '~/.x', '~/.ssh', '..', 'multica', 'dev', 'mrs',
    'https://a.example.test/{id}', 'javascript:x', '2026-09-20', '1790000000', 0, 1, -1, 2.5, 1790000000, 1e15, true, false, null,
    [], {}, [[]], ['a'], ['{req}', '-x'], { a: 1 }, { merged: '' }, { x: 'y' }];
  const CODES = ['NOT_JSON', 'TOO_LONG', 'VERSION', 'UNKNOWN_FIELD', 'MISSING', 'BAD_VALUE', 'TOO_MANY', 'DUPLICATE', 'HOST', 'FOLDER', 'UNKNOWN_NAME'];
  const BENT = /[\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u;
  const oneLine = (s, max, what) => assert.ok(typeof s === 'string' && s.length <= max && s === s.trim() && !BENT.test(s), `${what}: ${JSON.stringify(s)}`);
  // Every list and table of a value, so that one of them can be changed.
  const boxes = (v) => (v && typeof v === 'object' ? [v, ...Object.values(v).flatMap(boxes)] : []);
  const change = (v) => {
    const box = pick(boxes(v)), names = Object.keys(box), name = pick(names) ?? 'x', what = int(5);
    if (what === 0) Array.isArray(box) ? box.splice(int(names.length + 1), 1) : delete box[name];
    else if (what === 1 && Array.isArray(box)) box.push(structuredClone(pick(ODD)));
    else if (what === 1) put(box, 'x' + int(3), structuredClone(pick(ODD)));
    else if (what === 2 && !Array.isArray(box)) Object.defineProperty(box, String(pick(ODD)), { value: box[name] ?? null, enumerable: true, configurable: true, writable: true });
    else if (names.length) box[name] = structuredClone(pick(ODD));
  };
  // An answer that has most of what the card asks for, and odd things in it.
  const answerFor = ({ show }) => {
    const row = () => {
      const out = {};
      for (const [, path] of JSON.stringify(show).matchAll(/\{([\w-]+(?:\.[\w-]+)*)(?:\|(?:date|https))?\}/g)) {
        const names = path.split('.');
        let o = out;
        for (const name of names.slice(0, -1)) o = o[name] = o[name] && typeof o[name] === 'object' ? o[name] : {};
        if (int(5)) o[names.at(-1)] = pick(ODD);
      }
      return out;
    };
    const rows = Array.from({ length: pick([0, 1, 3, 60]) }, () => (int(8) ? row() : pick(ODD)));
    if (show.list === undefined || !int(12)) return int(12) ? row() : pick(ODD);
    return show.list.split('.').filter(Boolean).reduceRight((v, name) => ({ [name]: v }), int(12) ? rows : pick(ODD));
  };

  let read = 0, filled = 0, drawn = 0, last = ext();
  for (let i = 0; i < 2500; i++) {
    const changed = file();
    for (let n = int(4); n > 0; n--) change(changed);
    let source = JSON.stringify(changed);
    if (!int(10)) {
      const at = int(source.length);
      source = source.slice(0, at) + pick(['', '"', '{', ',', ':', '\\', 'x']) + source.slice(at + int(3));
    }
    const r = readExtension(source);
    if (!r.ok) {
      assert.deepEqual(Object.keys(r), ['ok', 'code', 'at']);
      assert.ok(CODES.includes(r.code), r.code);
      oneLine(r.at, 120, 'place');
      continue;
    }
    read++;
    assert.deepEqual(JSON.parse(JSON.stringify(r.ext)), r.ext, 'the page gets the same file');
    const names = [...new Set([...r.ext.cards, ...r.ext.buttons].flatMap(extensionNames))];
    const data = Object.fromEntries(names.map((name) => [name, int(3) ? pick(['DEV-1', 'a b', '7']) : pick(ODD)]));
    for (const value of r.ext.values) {
      const issue = { title: pick(ODD), body: 'DEV-1 ' + pick(ODD), branch: pick(ODD), references: [{ source: 'dev', key: pick(ODD), id: pick(ODD) }],
        metadata: { dev: pick(ODD), x: pick(ODD) }, properties: [{ name: 'x', value: pick(ODD) }] };
      oneLine(extensionValue(value, issue), 500, 'value');
    }
    for (const item of [...r.ext.cards, ...r.ext.buttons]) {
      const words = item.run.flat(), program = r.ext.programs.find((p) => p.id === item.program)?.command ?? 'multica';
      assert.equal(extensionCommand(r.ext, item).map((p) => p.text ?? `{${p.name}}`).join(''), [program, ...words].join(' '), 'a command is drawn whole');
      const { args, missing, refused: turnedDown } = extensionArgs(item, data);
      assert.equal([args, missing, turnedDown].filter((x) => x !== undefined).length, 1);
      if (!args) {
        assert.ok((missing || [turnedDown]).every((name) => names.includes(name)));
        continue;
      }
      filled++;
      assert.equal(args[0], item.run[0]);
      const option = (word) => word.split('=')[0];
      for (const arg of args) if (arg.startsWith('-')) assert.ok(words.some((word) => option(word) === option(arg)), `${arg} of ${words}`);
      assert.equal(typeof extensionLine(args), 'string');
      extensionLeaf(args, (path) => path.length > int(12));
    }
    for (const card of r.ext.cards) {
      const out = extensionRows(card, answerFor(card), { lang: pick(['zh', 'en']) });
      if (!out) continue;
      assert.ok(out.rows.length <= EXT_ROWS && out.total >= out.rows.length);
      for (const row of out.rows) {
        drawn++;
        for (const [name, max] of [['status', 60], ['key', 80], ['title', 200], ['note', 200], ['link', 2048]]) oneLine(row[name], max, name);
        assert.ok(['', 'run', 'wait', 'done', 'bad', 'off'].includes(row.tone));
        assert.ok(row.time === '' || new Date(row.time).toISOString() === row.time);
        assert.ok(row.link === '' || /^https?:\/\/[^\s/@]+/i.test(row.link), row.link);
      }
    }
    assert.deepEqual(extensionChanges(r.ext, r.ext), []);
    for (const c of extensionChanges(last, r.ext)) assert.ok(['added', 'changed', 'removed'].includes(c.change) && typeof c.name === 'string');
    last = r.ext;
  }
  assert.ok(read > 500 && filled > 500 && drawn > 5000, `${read} files, ${filled} commands, ${drawn} rows`);
  assert.ok(process.cpuUsage(started).user / 1000 < 2000, 'milliseconds of the processor');
});
