// What is packed: the manifest, the files the build writes, and that they are the ones in plugin/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { APP_LOGIC, APP_PAGE, outputs, styles } from '../../scripts/build.mjs';
import { LOGIC_EXPORTS, LOGIC_MODULES, PAGE_EXPORTS, PAGE_MODULES, STYLES, TOOLS, WORKER } from '../../scripts/parts.mjs';
import { PAGE_CHANNEL, PAGE_TOOL } from '../../src/app/names.js';
import { native } from '../helpers/native.js';
import { channels, settle } from '../helpers/workbench.js';

const root = path.resolve(import.meta.dirname, '..', '..'), plugin = path.join(root, 'plugin');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(read(file));
const manifest = json('plugin/ghost.json');
const built = outputs();

test('in English one is one: a number of things goes through plural(), or says itself what it does with one', () => {
  // Never one there: yesterday, every minute and every hour have words of their own.
  const more = ['days ago', 'every ${minutes} ', 'every ${hours} ', '${d} days`', 'these ${n} days', "'1 person' : "];
  const things = 'issue run command member agent comment message file task skill machine project result change option page minute day hour item label row link connection step time tool'.split(' ').join('s|') + 's|replies|people';
  const many = new RegExp('.{0,16}\\$\\{[^{}]*\\}(?:</b>)? (?:' + things + ')\\b.{0,6}', 'g');
  for (const file of fs.globSync('src/**/*.js', { cwd: root })) {
    assert.deepEqual((read(file).match(many) || []).filter((text) => !more.some((x) => text.includes(x))), [], file);
  }
});

test('the files in plugin/ are what the sources build', () => {
  for (const [file, text] of built) assert.ok(read(file) === text, `${file} is out of date: npm run build`);
});

test('the manifest: what Cindy lets the plugin do, and no more', () => {
  assert.deepEqual([manifest.schemaVersion, manifest.id, manifest.entry, manifest.launch], [3, 'multica-workbench', 'main.js', 'on-demand']);
  assert.equal(manifest.version, json('package.json').version);
  assert.deepEqual(manifest.agent, { observe: true, tasks: true, targets: true, hostTools: ['history', 'storage'] });
  assert.deepEqual([manifest.fs, manifest.pick, manifest.confirm], [true, true, true]);
  assert.equal(manifest.showTaskPreferences, false, 'the model and permission of new tasks are chosen in the window');
  assert.deepEqual(manifest.node, { entry: 'node/worker.cjs', protocol: 'json-rpc-stdio', lifecycle: 'on-demand', idleTimeoutSeconds: 120 });
  for (const key of ['network', 'browser', 'shell', 'setup', 'oauth', 'secrets', 'cindy', 'panel', 'subscribe']) assert.equal(manifest[key], undefined, key);
  assert.deepEqual(manifest.tools.map((t) => [t.name, t.approval]), [['multica_read', undefined], ['multica_update', undefined], ['multica_page', undefined], [PAGE_TOOL, undefined]]);
  assert.deepEqual(manifest.tools.map((t) => t.name).filter((name) => name !== PAGE_TOOL), TOOLS);
  assert.deepEqual(manifest.mcpApps.ui.tools, { [PAGE_TOOL]: { visibility: ['app'] }, multica_page: { visibility: ['app'] } }, 'neither is one for the model');
});

test('every file the manifest names is there, and the icon keeps to the limits of the market', () => {
  const { mainView, readme, locales, icon, mcpApps, entry, node } = manifest;
  for (const file of [entry, node.entry, icon, mainView.html, mainView.navIcon, ...Object.values(readme), ...Object.values(locales), ...mcpApps.ui.resources.map((r) => r.file)]) assert.ok(fs.existsSync(path.join(plugin, file)), file);
  const png = fs.readFileSync(path.join(plugin, icon));
  assert.ok(png.length <= 180 * 1024 && png.readUInt32BE(16) === 256 && png.readUInt32BE(20) === 256, 'at most 180 KiB, 256 × 256');
  const nav = read('plugin/' + mainView.navIcon);
  assert.ok(nav.length <= 6144 && /viewBox/.test(nav) && /prefers-color-scheme: dark/.test(nav) && !/currentColor|<image|<script|https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(nav));
});

test('both languages say everything, in the lengths Cindy allows', () => {
  const { en, 'zh-CN': zh } = Object.fromEntries(Object.entries(manifest.locales).map(([lang, file]) => [lang, json('plugin/' + file)]));
  for (const key of ['name', 'description', 'whenToUse']) {
    assert.equal(en[key], manifest[key], key);
    assert.match(zh[key], /[\u4e00-\u9fff]/);
  }
  for (const text of [en, zh].flatMap((x) => [x.description, x.whenToUse])) assert.ok(text.length >= 20 && text.length <= 300, `${text.length}: ${text}`);
  // The package tells in one language what is new. The market keeps the other ones by version, and Cindy packs no language file with any.
  assert.equal(new Set(manifest.releaseNotes.split('\n').map((line) => /[\u4e00-\u9fff]/.test(line))).size, 1, manifest.releaseNotes);
  assert.deepEqual([en.releaseNotes, zh.releaseNotes, json('package.json').version], [undefined, undefined, manifest.version]);
  assert.deepEqual(Object.keys(zh.tools), manifest.tools.map((t) => t.name));
  for (const t of manifest.tools) {
    assert.ok(zh.tools[t.name].description && t.description.length <= 1024, t.name);
    for (const at of Object.keys(zh.tools[t.name].parameters || {})) assert.ok(at.split('/').slice(1).reduce((o, k) => o?.[k], t.parameters), `${t.name} ${at}`);
  }
});

test('the full view loads the plugin’s own files, the sidebar’s page is one document with everything in it', () => {
  const page = built.get('plugin/main-view.html'), one = built.get('plugin/sidebar.html');
  assert.match(page, /<link rel="stylesheet" href="page\.css">/);
  assert.match(page, /<script src="page\.js"><\/script>\n<script src="boot\.js"><\/script>/);
  assert.doesNotMatch(page, /https?:\/\/|<style|<script>/);
  assert.match(one, /^<!doctype html>\n<html lang="zh-CN" data-surface="app">/);
  assert.equal(one.match(/<script\b/gi).length, 2);
  assert.equal(one.match(/<\/script/gi).length, 2, 'no "</script" inside a script ends it early');
  assert.equal(one.match(/<\/style/gi).length, 1);
  assert.doesNotMatch(one, /<link\b|@import|<!--|<script[^>]*\bsrc=/i);
  assert.ok(Buffer.byteLength(one) < 2 * 1024 * 1024, `${Buffer.byteLength(one)} bytes`);
  const boot = one.slice(one.indexOf('<script type="module">'));
  assert.deepEqual(boot.match(/^import .*$/gm), ["import { App } from '@modelcontextprotocol/ext-apps';"], 'only the SDK Cindy gives, by its bare name');
  assert.ok(boot.indexOf('onhostcontextchanged') < boot.indexOf('app.connect()') && boot.indexOf('app.connect()') < boot.indexOf('MulticaWorkbench.boot(app)'), 'handlers first, then connected, then the page');
});

test('nothing in the package names an address of its own: the page and the logic page reach nobody', () => {
  const allowed = /^https?:\/\/(?:www\.w3\.org\/2000\/svg|[\w.-]*example(?:\.\w+)*|\$|\[|\(|\\|localhost|127\.0\.0\.1)/;
  for (const file of ['plugin/page.js', 'plugin/main.js']) {
    const text = built.get(file);
    for (const [address] of text.matchAll(/https?:\/\/[^\s'"`<>)]*/g)) assert.ok(address.length < 9 || allowed.test(address), `${file}: ${address}`);
    assert.doesNotMatch(text, /\beval\(|new Function\(|XMLHttpRequest|WebSocket\(|importScripts|sendBeacon/, file);
  }
  const called = [...built.get('plugin/page.js').matchAll(/\bfetch\(([^)]*)\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(called)].sort(), ["'/app-context'", "'/wake'"], 'its own logic page and what Cindy says of itself');
  assert.deepEqual([...built.get('plugin/main.js').matchAll(/\bfetch\(([^)]*)\)/g)].map((m) => m[1]), ["'/agent-models'"], 'the names of Cindy’s models');
});

test('in Chinese an issue is 任务 and a conversation of Cindy’s is 会话, so that no word stands for both', () => {
  for (const file of ['plugin/page.js', 'plugin/main.js']) {
    const text = built.get(file).replace('(?:任务|需求|工单)?(?:编号', ''); // what the text of a board may call a number
    assert.deepEqual(text.match(/.{0,12}(?:工单|Cindy 任务|本机任务).{0,12}/g), null, file);
  }
});

test('what a question mark explains stands on a ground of its own, above the page', () => {
  const [, look] = built.get('plugin/page.css').match(/(?:^|\})\s*\.mc-help-tip\s*\{([^}]*)\}/);
  for (const part of ['background:', 'z-index:', 'border:', 'max-width:']) assert.ok(look.includes(part), part);
});

test('comments stay in the sources', () => {
  for (const [file, modules] of [['plugin/page.js', APP_PAGE], ['plugin/main.js', APP_LOGIC]]) {
    const text = built.get(file);
    assert.deepEqual([...text.matchAll(/^\/\/ ---- (.+)\.js ----$/gm)].map((m) => m[1]), modules);
    assert.equal(text.split('\n').filter((line) => /^\s*(?:\/\/|\/\*)/.test(line)).length, modules.length + 1, file);
  }
  assert.ok(built.get('plugin/page.css').length < styles().length * 0.95);
});

test('nothing that may stay on show for hours moves without end: only what stands for something under way', () => {
  // An endless animation has the browser put the whole page together again up to 120 times a second.
  const allowed = ['.co-wait-ring', '.cli-prog:indeterminate', '.mc-x-turn'];
  const endless = [...styles().replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, , body]) => /animation[^;]*\binfinite\b/.test(body)).map(([, selector]) => selector.trim());
  assert.ok(endless.length > 1);
  assert.deepEqual(endless.filter((x) => !allowed.some((a) => x.includes(a))), []);
});

test('another plugin finds what parts.mjs promises it: the modules in an order that works, the names, the styles, the worker', () => {
  for (const [modules, names] of [[PAGE_MODULES, PAGE_EXPORTS], [LOGIC_MODULES, LOGIC_EXPORTS]]) {
    const given = new Set();
    for (const [i, name] of modules.entries()) {
      const text = read(`src/${name}.js`);
      for (const [, from] of text.matchAll(/^import [^;]* from '([^']+)';/gm)) {
        const at = modules.indexOf(path.posix.join(path.posix.dirname(name), from).replace(/\.js$/, ''));
        assert.ok(at >= 0 && at < i, `${name} takes ${from}`);
      }
      for (const [, x] of text.matchAll(/^export (?:async )?(?:function\*?|const|let|class) ([\w$]+)/gm)) given.add(x);
    }
    for (const name of names) assert.ok(given.has(name), name);
    assert.ok(!modules.some((name) => name.startsWith('app/')), 'nothing of this plugin’s own page');
  }
  for (const file of STYLES) assert.ok(fs.existsSync(path.join(root, 'src', file)), file);
  assert.ok(fs.existsSync(path.join(root, WORKER, 'worker.cjs')));
});

test('both scripts run in a page and in the logic page', () => {
  const page = vm.createContext({ self: null, console });
  vm.runInContext('self = globalThis;' + built.get('plugin/page.js'), page);
  assert.deepEqual(Object.keys(vm.runInContext('MulticaWorkbench', page)), ['boot', 'hostContextChanged']);
  const heard = [];
  class BroadcastChannel { constructor(name) { heard.push(name); } postMessage() {} }
  const logic = vm.createContext({ BroadcastChannel, setTimeout, cindy: { onHostMessage: (fn) => heard.push(typeof fn) } });
  vm.runInContext(built.get('plugin/main.js'), logic);
  assert.deepEqual(heard, ['multica-workbench', 'function']);
});

test('the packed background answers a page of either entry, again and again, with nothing but what Cindy and a browser give it', async () => {
  // Its own defaults are at work here: every other test hands it a clock. The functions are as particular as a browser's.
  const Channel = channels(), sent = [], waits = [];
  let host;
  const logic = vm.createContext({
    BroadcastChannel: Channel, clearTimeout: native(() => {}, () => home), setTimeout: native((fn, ms) => waits.push([fn, ms]), () => home),
    cindy: { onHostMessage: (fn) => { host = fn; }, send: async (m) => { sent.push(m); }, fs: async () => ({ ok: false, errorCode: 'NOT_FOUND' }) },
  });
  const home = vm.runInContext('globalThis', logic);
  vm.runInContext(built.get('plugin/main.js'), logic);

  // The full view, over the channel they share.
  const view = new Channel(PAGE_CHANNEL), heard = [];
  view.onmessage = ({ data }) => heard.push(data.type);
  for (let i = 0; i < 2; i++) view.postMessage({ type: 'hello', viewId: 'full', visible: true });
  await settle();
  assert.deepEqual(heard, ['news']);
  assert.equal(waits.length, 1, 'and it looks at the linked tasks from now on');

  // The page in the sidebar, by tool calls.
  for (const callId of ['first', 'second']) {
    await host({ type: 'tool-call', tool: PAGE_TOOL, callId, args: { op: 'hello', viewId: 'side', visible: true } });
    const { ok, result, callId: of } = sent.at(-1);
    assert.deepEqual([ok, of, result?.structuredContent.ok, Boolean(result?.structuredContent.news)], [true, callId, true, true]);
  }
});
