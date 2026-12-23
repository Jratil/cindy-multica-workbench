// Made-up folders and text only: a test never looks into the home folder of whoever runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { addresses, profiles, locate, detectAddresses } from '../../../plugin/node/multica/cli/locations.cjs';
import { profileFile, runProgram } from '../../../plugin/node/shared/isolation.cjs';

const mac = { skip: process.platform !== 'darwin' };
const web = 'https://board.example.org', api = 'https://api.example.org:8443';
const homeIn = async t => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sample-locations-')));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
};

test('location lookup inspects only the fixed candidates, skipping untrusted or absent binaries', async () => {
  const seen = [];
  const found = await locate(async dir => {
    seen.push(dir);
    if (dir === '/fixture/.multica/bin') return { fingerprint: 'a'.repeat(64), executable: 'private' };
    throw Error('untrusted');
  }, '/fixture');
  assert.deepEqual(seen, ['/fixture/.multica/bin', '/fixture/.local/bin', '/opt/homebrew/bin', '/usr/local/bin']);
  assert.deepEqual(found, [{ slot: 'multica', directory: seen[0], fingerprint: 'a'.repeat(64) }]);
  assert.deepEqual(await locate(async () => { throw Error('missing'); }, '/fixture'), []);
});

test('only exact HTTP(S) origin fields using HTTPS, never credentials, options or hidden extra data', () => {
  assert.deepEqual(addresses('Config: /sample/private\nserver_url:   ' + api + '\napp_url:   ' + web + '\ntoken: hidden'), { api, web });
  assert.deepEqual(addresses(JSON.stringify({ api_url: api, web_url: web, user: { email: 'hidden' } })), { api, web });
  assert.equal(addresses('Help: ' + api + '\nwebhook_url: ' + web + '\n  server_url: ' + api), null);
  assert.deepEqual(addresses('{"app_url":"","server_url":null}'), { api: '', web: '' });
  assert.deepEqual(addresses('\x1b[34mapp_url:\x1b[0m (not set)'), { api: '', web: '' });
  for (const bad of ['http://insecure.example.org', 'https://user:pw@board.example.org', web + '/path', api + '?key=value', api + '#fragment', 'https://test.invalid:0', 'https://x.example.org rest']) {
    assert.deepEqual(addresses('server_url: ' + bad + '\nweb_url: ' + web), { api: '', web });
  }
  assert.throws(() => addresses('server_url: ' + api + '\napi_url: ' + web));
  assert.throws(() => addresses('{"web_url":"a","web_url":"b"}'));
});

test('default and named configuration metadata stay separate, excluding siblings and symlinks', mac, async t => {
  const home = await homeIn(t);
  const root = path.join(home, '.multica');
  const dir = path.join(root, 'profiles');
  const add = async d => {
    await fs.mkdir(d, { recursive:true });
    await fs.writeFile(path.join(d, 'config.json'), 'not a config', { mode:0o600 });
  };
  await add(root);
  await add(path.join(dir, 'demo.dev'));
  await add(path.join(dir, '-invalid'));
  await add(path.join(root, 'profiles-disabled', 'hidden'));
  await fs.symlink(path.join(dir, 'demo.dev'), path.join(dir, 'alias'));
  await fs.mkdir(path.join(dir, 'orphan'));
  await fs.symlink(path.join(root, 'config.json'), path.join(dir, 'orphan', 'config.json'));
  assert.deepEqual(await profiles(false, home), { names:[null], partial:false });
  assert.deepEqual(await profiles(true, home), { names:[null, 'demo.dev'], partial:false });
  const session = {};
  assert.equal(await profileFile(home, null, session), path.join(root, 'config.json'));
  await assert.rejects(profileFile(home, 'demo.dev', session), { code:'ACTOR_CHANGED' });
  await fs.unlink(path.join(root, 'config.json'));
  assert.deepEqual(await profiles(true, home), { names:['demo.dev'], partial:false });
  await assert.rejects(profileFile(home, null, {}), { code:'AUTH_REQUIRED' });
});

test('the offline config mode refuses every other command, injected tail and mismatched scope', mac, async () => {
  for (const [profile, args] of [[null, ['auth','status']], [null, ['config','set']], [null, ['config','show','--debug']],
    [null, ['--profile','x','config','show']], ['named',['config','show']], ['named',['--profile','other','config','show']]]) {
    await assert.rejects(runProgram({ executable:'/unavailable', args, session:{}, profile, localConfig:true }), {code:'INVALID_PARAMS'});
  }
  await assert.rejects(runProgram({ executable:'/unavailable', args:['config','show'], session:{}, profile:null, localConfig:true, api }), {code:'INVALID_PARAMS'});
});

test('partial discovery keeps verified pairs, never merges rows, and does not swallow binary changes', async () => {
  const plan = {configShow:true, profiles:true};
  const enumerate = async () => ({ names:['first','second','unknown','ambiguous'], partial:false });
  const commands = [];
  const result = await detectAddresses(plan, async (args, timeout, maxBytes, context) => {
    assert.equal(context.localConfig, true);
    assert.equal(context.api, undefined);
    commands.push(args);
    return {code:0, stdout:{first:'app_url: '+web,second:'server_url: '+api,unknown:'extra: hidden',ambiguous:'api_url: '+web+'\nserver_url: '+api}[context.profile]};
  }, Date.now, enumerate);
  assert.equal(commands.length,4);
  assert.deepEqual(result, {partial:true,candidates:[{profile:'first',web,api:''},{profile:'second',api,web:''}]});
  await assert.rejects(detectAddresses(plan, async () => { throw Object.assign(Error(),{code:'CLI_CHANGED'}); },Date.now,enumerate), {code:'CLI_CHANGED'});
});

test('an identified profile with empty URL keys can still be completed manually', async () => {
  const scan = await detectAddresses({configShow:true, profiles:true},
    async () => ({code:0,stdout:'server_url: (not set)\napp_url: (not set)\n'}),
    Date.now, async () => ({ names: ['offline'], partial:false }));
  assert.deepEqual(scan, {partial:true, candidates:[{profile:'offline',api:'',web:''}]});
});
