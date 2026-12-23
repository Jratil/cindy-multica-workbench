// The gate between a sandboxed program and the network. The names are made up and no request leaves the computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { Duplex } from 'node:stream';
import gateModule from '../../../plugin/node/multica/extensions/gate.cjs';
import { network } from './fixtures/extension.js';
import { listening } from './fixtures/native.js';

const { openGate, isLocal } = gateModule;
const secure = { host: 'gateway.example.test', port: 443, secure: true };
const plain = { host: 'plain.example.test', port: 80, secure: false };
const read = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
};

async function opened(t, hosts, ...rest) {
  const gate = await openGate(hosts, ...rest);
  t.after(() => gate.close());
  const { username, password } = new URL(gate.proxy);
  const auth = 'Basic ' + Buffer.from(username + ':' + password).toString('base64');
  const options = (method, target, headers) => ({ host: '127.0.0.1', port: gate.port, method, path: target, agent: false, timeout: 5000,
    headers: { 'Proxy-Authorization': auth, ...headers } });
  return {
    ...gate, auth,
    // A plain request the way a client sends one through a proxy.
    async ask(target, { method = 'GET', headers, body } = {}) {
      const request = http.request(options(method, target, headers));
      request.end(body);
      const [response] = await once(request, 'response');
      return { status: response.statusCode, headers: response.headers, body: String(await read(response)) };
    },
    // An encrypted connection's tunnel. Without one, the status it was refused with.
    async tunnel(target, headers) {
      const request = http.request(options('CONNECT', target, headers));
      request.end();
      const [response, socket] = await once(request, 'connect');
      if (response.statusCode === 200) return { status: 200, socket };
      socket.destroy();
      return { status: response.statusCode };
    },
  };
}

test('a declared address is reached through a tunnel that passes everything on unchanged', async (t) => {
  const size = 3 * 1024 * 1024, sent = randomBytes(64 * 1024), large = randomBytes(size);
  const port = await listening(t, net.createServer(socket => socket.once('data', (data) => {
    assert.deepEqual(data, sent.subarray(0, data.length));
    socket.end(large);
  }).on('error', () => {})));
  const net1 = network({ 'gateway.example.test:443': port });
  const gate = await opened(t, [secure], net1);
  const { status, socket } = await gate.tunnel('Gateway.Example.Test:443');
  assert.equal(status, 200);
  socket.write(sent.subarray(0, 1000));
  assert.ok((await read(socket)).equals(large));
  assert.deepEqual(gate.refused(), []);
  assert.deepEqual(net1.asked, ['gateway.example.test']);
  // The connection goes to the addresses that were looked at, not to whatever the name means by then.
  const { host, port: to, lookup } = net1.connected[0];
  assert.deepEqual([host, to], ['gateway.example.test', 443]);
  lookup(host, { all: true }, (error, found) => assert.deepEqual([error, found], [null, [{ address: '192.0.2.10', family: 4 }]]));
  lookup(host, {}, (error, address, family) => assert.deepEqual([error, address, family], [null, '192.0.2.10', 4]));
});

test('an answer still arrives when the server hangs up before it has read what it was sent', { timeout: 20000 }, async (t) => {
  // A server that stops reading, answers and is gone. By then the gate holds more of what the program sent than
  // it can pass on. Closing the program's connection over that would take the answer back as well.
  const server = new Duplex({ read() {}, write() {} });
  const gate = await opened(t, [secure], { ...network({}), connect: () => {
    setImmediate(() => server.emit('connect'));
    return server;
  } });
  const { socket } = await gate.tunnel('gateway.example.test:443');
  t.after(() => socket.destroy());
  // In parts: Windows takes whatever comes at once off the program's hands and lets only the next one wait.
  for (let i = 0; i < 4; i++) socket.write(Buffer.alloc(4 * 1024 * 1024));
  while (!server.writableNeedDrain) await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(socket.writableLength > 0, 'the program is still sending');
  server.on('end', () => server.destroy());
  server.push('too much');
  server.push(null);
  assert.equal(String(await read(socket)), 'too much');
});

test('a plain request is handed on with its method, path and body, under the name that was checked', async (t) => {
  const seen = [];
  const port = await listening(t, http.createServer(async (request, response) => {
    seen.push([request.method, request.url, request.headers.host, String(await read(request)), request.headers['content-length'], request.headers['transfer-encoding']]);
    response.writeHead(request.url.startsWith('/missing') ? 404 : 201, { 'x-answer': 'yes', 'set-cookie': ['a=1', 'b=2'] });
    response.end('answered');
  }));
  const other = { host: 'plain.example.test', port: 8080, secure: false };
  const gate = await opened(t, [plain, other], network({ 'plain.example.test:80': port, 'plain.example.test:8080': port }));
  const reply = await gate.ask('http://plain.example.test/a/../b//c?q=%2e&r=1', { headers: { Host: 'elsewhere.example.test' } });
  assert.deepEqual([reply.status, reply.body, reply.headers['x-answer'], reply.headers['set-cookie']], [201, 'answered', 'yes', ['a=1', 'b=2']]);
  assert.equal((await gate.ask('http://plain.example.test/missing')).status, 404);
  await gate.ask('http://plain.example.test:8080', { method: 'POST', body: 'some text', headers: { 'content-length': '9' } });
  await gate.ask('HTTP://PLAIN.example.test?x', { method: 'DELETE', body: 'chunks', headers: { 'transfer-encoding': 'chunked' } });
  await gate.ask('http://plain.example.test/', { method: 'POST', headers: { 'content-length': '0' } });
  const head = await gate.ask('http://plain.example.test/head', { method: 'HEAD' });
  assert.deepEqual([head.status, head.body], [201, '']);
  assert.deepEqual(seen, [
    ['GET', '/a/../b//c?q=%2e&r=1', 'plain.example.test', '', undefined, undefined],
    ['GET', '/missing', 'plain.example.test', '', undefined, undefined],
    ['POST', '/', 'plain.example.test:8080', 'some text', '9', undefined],
    ['DELETE', '/?x', 'plain.example.test', 'chunks', undefined, 'chunked'],
    ['POST', '/', 'plain.example.test', '', '0', undefined],
    ['HEAD', '/head', 'plain.example.test', '', undefined, undefined],
  ]);
  assert.deepEqual(gate.refused(), []);
});

test('any other address is refused, listed as a file would write it, and its name never looked up', async (t) => {
  const net1 = network({});
  const gate = await opened(t, [secure, plain], net1);
  for (const target of ['telemetry.example.test:443', 'gateway.example.test:8443', 'gateway.example.test.:443']) {
    assert.deepEqual(await gate.tunnel(target), { status: 403 }, target);
  }
  // Each address only the way it was declared: in the open or encrypted, never both.
  assert.deepEqual(await gate.tunnel('plain.example.test:80'), { status: 403 });
  assert.equal((await gate.ask('http://gateway.example.test:443/')).status, 403);
  assert.deepEqual(gate.refused(), ['telemetry.example.test', 'gateway.example.test:8443', 'gateway.example.test.', 'plain.example.test:80',
    'http://gateway.example.test:443']);
  // The list is full; these are refused all the same.
  for (const target of ['http://telemetry.example.test/', 'http://plain.example.test:81/', 'http://127.0.0.1/', 'http://[::1]:80/', 'http://localhost/',
    'https://gateway.example.test/']) {
    assert.equal((await gate.ask(target)).status, 403, target);
  }
  assert.equal(gate.refused().length, 5);
  const again = await opened(t, [secure, plain], net1);
  for (const target of ['https://gateway.example.test/', 'http://[::1]:8080/', 'http://127.0.0.1/x', 'http://127.0.0.1/y']) await again.ask(target);
  assert.deepEqual(again.refused(), ['gateway.example.test', 'http://[::1]:8080', 'http://127.0.0.1']);
  assert.deepEqual([net1.asked, net1.connected], [[], []]);
});

test('requests that name no address are turned away without being listed', async (t) => {
  const gate = await opened(t, [plain], network({}));
  for (const target of ['/path', 'ftp://plain.example.test/', 'http://user:word@plain.example.test/', 'http://plain.example.test:port/',
    'http://plain%2eexample.test/', 'http:///x', 'http://plain.example.test/x#part', '*']) {
    assert.equal((await gate.ask(target)).status, 400, target);
  }
  for (const target of ['plain.example.test:0', 'user@plain.example.test:80', 'http://plain.example.test:80']) {
    assert.deepEqual(await gate.tunnel(target), { status: 400 }, target);
  }
  assert.deepEqual(gate.refused(), []);
});

test('every request needs the key of this run, and a refused one is listed until it comes with the key', async (t) => {
  const port = await listening(t, http.createServer((request, response) => response.end('in')));
  const net1 = network({ 'plain.example.test:80': port, 'gateway.example.test:443': port });
  const gate = await opened(t, [secure, plain], net1), other = await opened(t, [secure, plain], net1);
  const wrong = ['Basic ' + Buffer.from('multica:' + '0'.repeat(48)).toString('base64'), 'Bearer x', other.auth, ''];
  for (const key of wrong) {
    assert.deepEqual(await gate.tunnel('gateway.example.test:443', { 'Proxy-Authorization': key }), { status: 407 });
    const reply = await gate.ask('http://plain.example.test/', { headers: { 'Proxy-Authorization': key } });
    assert.deepEqual([reply.status, reply.body, reply.headers['proxy-authenticate']], [407, '', 'Basic realm="multica"']);
  }
  assert.equal((await gate.ask('http://plain.example.test/', { headers: { 'Proxy-Authorization': 'none', Authorization: gate.auth } })).status, 407);
  assert.deepEqual(gate.refused(), ['gateway.example.test', 'http://plain.example.test']);
  assert.deepEqual(net1.asked, []);
  assert.equal((await gate.ask('http://plain.example.test/')).body, 'in');
  assert.deepEqual(gate.refused(), ['gateway.example.test']);
});

test('a name that stands for this computer is refused, whatever else it stands for', async (t) => {
  const own = Object.values(os.networkInterfaces()).flat().map(x => x.address);
  const local = ['127.0.0.1', '127.8.9.1', '0.0.0.0', '169.254.169.254', '::1', '::', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:169.254.1.1', '::127.0.0.1',
    'fe80::1%en0', 'not an address', '', ...own, ...own.filter(net.isIPv4).map(a => '::ffff:' + a)];
  for (const address of local) assert.equal(isLocal(address), true, address);
  // A company's private network and the ranges virtual networks use are reachable.
  for (const address of ['192.0.2.10', '10.200.0.7', '172.20.3.4', '198.18.0.9', '100.64.1.1', '2001:db8::7', 'fd12::1', '::ffff:192.0.2.1']) assert.equal(isLocal(address), false, address);

  const name = 'gateway.example.test', family = 4;
  for (const [port, found, names] of [[443, [{ address: '127.0.0.1', family }], [name, 'http://plain.example.test']],
    [443, [{ address: '192.0.2.10', family }, { address: '::1', family: 6 }], [name, 'http://plain.example.test']],
    [8443, [{ address: '169.254.3.4', family }], [name + ':8443', 'http://plain.example.test']]]) {
    const net1 = network({}, { [name]: found, 'plain.example.test': found });
    const gate = await opened(t, [{ ...secure, port }, plain], net1);
    assert.deepEqual(await gate.tunnel(name + ':' + port), { status: 403 });
    assert.equal((await gate.ask('http://plain.example.test/')).status, 403);
    assert.deepEqual(gate.refused(), names);
    assert.deepEqual(net1.connected, []);
  }
});

test('a redirect goes back to the program, and where it leads is refused when it was not declared', async (t) => {
  let visits = 0;
  const port = await listening(t, http.createServer((request, response) => {
    visits++;
    response.writeHead(302, { location: 'http://elsewhere.example.test/next' });
    response.end();
  }));
  const net1 = network({ 'plain.example.test:80': port, 'elsewhere.example.test:80': port });
  const gate = await opened(t, [plain], net1);
  const reply = await gate.ask('http://plain.example.test/old');
  assert.deepEqual([reply.status, reply.headers.location, visits], [302, 'http://elsewhere.example.test/next', 1]);
  assert.equal((await gate.ask(reply.headers.location)).status, 403);
  assert.deepEqual([gate.refused(), net1.asked, visits], [['http://elsewhere.example.test'], ['plain.example.test'], 1]);
});

test('headers about the connection end at the gate in both directions', async (t) => {
  let seen = '';
  // Both sides are written by hand: a library would not send all of these.
  const port = await listening(t, net.createServer(socket => socket.on('error', () => {}).on('data', (data) => {
    seen += data;
    if (seen.endsWith('\r\n0\r\n\r\n')) socket.end('HTTP/1.1 200 Fine\r\nConnection: close, X-Hop-Back\r\nX-Hop-Back: 1\r\nKeep-Alive: timeout=5\r\nProxy-Authenticate: Basic\r\n' +
      'Proxy-Connection: close\r\nTrailer: X-End\r\nUpgrade: other\r\nX-Kept: yes\r\nTransfer-Encoding: chunked\r\n\r\n4\r\nbody\r\n0\r\nX-End: 1\r\n\r\n');
  })));
  const gate = await opened(t, [plain], network({ 'plain.example.test:80': port }));
  const client = net.connect(gate.port, '127.0.0.1');
  client.write(`POST http://plain.example.test/ HTTP/1.1\r\nHost: x\r\nProxy-Authorization: ${gate.auth}\r\nConnection: X-Hop, close\r\nX-Hop: 1\r\n` +
    'Proxy-Connection: keep-alive\r\nKeep-Alive: x\r\nTE: trailers\r\nTrailer: X-End\r\nUpgrade: websocket\r\nExpect: 100-continue\r\nX-Kept: yes\r\n' +
    'Authorization: Bearer kept\r\nTransfer-Encoding: chunked\r\n\r\n4\r\nsent\r\n0\r\nX-End: 1\r\n\r\n');
  const reply = String(await read(client)).replace('HTTP/1.1 100 Continue\r\n\r\n', '');
  const parts = (text) => {
    const at = text.indexOf('\r\n\r\n'), [first, ...headers] = text.slice(0, at).toLowerCase().split('\r\n');
    return [first, headers.filter(line => !line.startsWith('date: ')).sort(), text.slice(at + 4)];
  };
  assert.deepEqual(parts(seen), ['post / http/1.1', ['authorization: bearer kept', 'connection: close', 'host: plain.example.test',
    'transfer-encoding: chunked', 'x-kept: yes'], '4\r\nsent\r\n0\r\n\r\n']);
  assert.deepEqual(parts(reply), ['http/1.1 200 ok', ['connection: close', 'transfer-encoding: chunked', 'x-kept: yes'], '4\r\nbody\r\n0\r\n\r\n']);
});

test('a server that is away, unknown or talks nonsense costs one answer, not the gate', { timeout: 20000 }, async (t) => {
  const nonsense = await listening(t, net.createServer(socket => socket.on('error', () => {}).once('data', () => socket.end('nonsense\r\n\r\n'))));
  const status = await listening(t, net.createServer(socket => socket.on('error', () => {}).once('data', () => socket.end('HTTP/1.1 007 Odd\r\nContent-Length: 0\r\n\r\n'))));
  const cut = await listening(t, net.createServer(socket => socket.on('error', () => {}).once('data', () => {
    socket.write('HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nhalf', () => socket.destroy());
  })));
  const on = port => ({ host: 'plain.example.test', port, secure: false });
  const net1 = network({ 'plain.example.test:81': nonsense, 'plain.example.test:82': status, 'plain.example.test:83': cut });
  const away = { ...secure, host: 'away.example.test' };
  const gate = await opened(t, [secure, away, plain, on(81), on(82), on(83), on(84)], { ...net1, resolve: async (name) => {
    if (name === 'gateway.example.test') throw Object.assign(new Error('unknown'), { code: 'ENOTFOUND' });
    return net1.resolve(name);
  } });
  assert.deepEqual(await gate.tunnel('gateway.example.test:443'), { status: 502 });
  assert.deepEqual(await gate.tunnel('away.example.test:443'), { status: 502 });
  for (const port of [80, 81, 82, 84]) assert.equal((await gate.ask(`http://plain.example.test:${port}/`)).status, 502, port);
  await assert.rejects(gate.ask('http://plain.example.test:83/'));
  assert.deepEqual(gate.refused(), []);
  const raw = net.connect(gate.port, '127.0.0.1');
  raw.end('\x16\x03\x01 not a request\r\n\r\n');
  assert.match(String(await read(raw)), /^HTTP\/1\.1 400 /);
  assert.equal((await gate.ask('/')).status, 400, 'the gate still answers');
});

test('closing the gate ends what is open and leaves nothing listening', async (t) => {
  const sockets = [];
  const port = await listening(t, net.createServer(socket => sockets.push(socket.on('error', () => {}))));
  const gate = await opened(t, [secure], network({ 'gateway.example.test:443': port }));
  const { socket } = await gate.tunnel('gateway.example.test:443');
  socket.on('error', () => {});
  const ended = [once(socket, 'close'), once(sockets[0], 'close')];
  socket.resume();
  sockets[0].resume();
  gate.close();
  await Promise.all(ended);
  await assert.rejects(once(net.connect(gate.port, '127.0.0.1'), 'connect'), { code: 'ECONNREFUSED' });
});
