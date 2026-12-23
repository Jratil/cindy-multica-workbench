'use strict';

// Runs one command of the CLI in the system sandbox, which lets it read one sign-in file and reach one server.
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { TextDecoder } = require('node:util');

function failure(code) {
  return Object.assign(new Error(code), { code });
}

// The sign-in file of a profile, which only the CLI reads. null is the CLI's default: a missing or an invalid name must
// never select it.
async function profileFile(home, profile, session) {
  if (!session || (profile !== null && (typeof profile !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(profile) || profile.includes('..')))) {
    throw failure('INVALID_PARAMS');
  }
  const file = profile === null ? path.join(home, '.multica', 'config.json') :
    path.join(home, '.multica', 'profiles', profile, 'config.json');
  let stat;
  try {
    if (await fs.realpath(file) !== file) throw failure('AUTH_REQUIRED');
    stat = await fs.lstat(file, { bigint: true });
    if (!stat.isFile() || stat.uid !== BigInt(process.getuid()) || (stat.mode & 0o022n) || stat.nlink !== 1n) throw failure('AUTH_REQUIRED');
  } catch {
    throw failure('AUTH_REQUIRED');
  }
  const stamp = [file, stat.dev, stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join(':');
  if (session.profileStamp && session.profileStamp !== stamp) throw failure('ACTOR_CHANGED');
  session.profileStamp = stamp;
  return file;
}

// A tunnel to the one server, open for one command. The CLI checks the certificate itself: nothing is decrypted here, plain
// requests go nowhere, and a redirect to another host needs a new CONNECT, which is refused.
async function openGate(api) {
  let url;
  try { url = new URL(api); } catch { throw failure('INVALID_PARAMS'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.href !== url.origin + '/' || !/^[a-z0-9.-]+$/.test(url.hostname)) {
    throw failure('INVALID_PARAMS');
  }
  const port = Number(url.port || 443);
  const authority = url.hostname + ':' + port;
  const nonce = randomBytes(24).toString('hex');
  const auth = 'Basic ' + Buffer.from('multica:' + nonce).toString('base64');
  const server = http.createServer({ maxHeaderSize: 4096 }, (req) => req.socket.destroy());
  const sockets = new Set();
  const track = (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
  };
  let connected = false;
  let denied = false;
  server.maxConnections = 8;
  server.on('connection', track);
  server.on('connect', (request, client, head) => {
    if (request.headers['proxy-authorization'] !== auth) return client.destroy();
    if (request.url.toLowerCase() !== authority) {
      denied = true;
      return client.destroy();
    }
    const upstream = net.connect({ host: url.hostname, port });
    track(upstream);
    client.once('close', () => upstream.destroy());
    upstream.once('close', () => client.destroy());
    upstream.once('connect', () => {
      connected = true;
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(client).pipe(upstream);
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', () => reject(failure('ROUTE_UNVERIFIED')));
    server.listen(0, '127.0.0.1', resolve);
  });
  const localPort = server.address().port;
  return {
    localPort,
    proxy: 'http://multica:' + nonce + '@127.0.0.1:' + localPort,
    // Some builds tell the login state without asking the server. The identity request that follows has to reach it.
    verified: (localStatus = false) => (connected || localStatus) && !denied,
    refused: () => denied,
    close() {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}

// `raw` is for the command page and the areas, which want the program's own words: output that is too long is cut instead
// of failing the run, and a command that never contacts the server is fine. A refused destination still fails.
function launch(executable, args, timeoutMs, maxBytes, home, config, gate, stdin, raw = false) {
  // Other processes keep their arguments and environment to themselves: tokens are passed around in both.
  // Services of apps and frameworks run outside this sandbox: one of them would send a request for a program
  // that may not send any itself.
  // Names go in as parameters, never into the text. There is no way to run without the sandbox, not even for --help.
  const policy = `(version 1)(deny default)(import "system.sb")
    (deny network*)(deny file-write*)(deny process-fork)
    (allow file-read-metadata sysctl-read)
    (deny process-info*)(allow process-info* (target self))
    (deny sysctl-read (sysctl-name-prefix "kern.proc.") (sysctl-name-prefix "kern.procargs"))
    (allow signal (target self))
    (deny mach-lookup (xpc-service-name-prefix ""))
    (allow process-exec file-read* file-map-executable (literal (param "PROGRAM")))
    ${config ? '(allow file-read-data (literal (param "PROFILE")))' : ''}
    ${gate ? `(allow network-outbound (remote tcp "localhost:${gate.localPort}"))
    (allow mach-lookup (global-name "com.apple.trustd") (global-name "com.apple.trustd.agent"))` : ''}`;
  const env = { HOME: config ? home : '/var/empty', PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8', NO_COLOR: '1' };
  const options = ['-D', 'PROGRAM=' + executable];
  if (config) options.push('-D', 'PROFILE=' + config);
  if (gate) env.HTTPS_PROXY = gate.proxy;
  const command = [...options, '-p', policy, executable, ...args];
  return new Promise((resolve, reject) => {
    const p = spawn('/usr/bin/sandbox-exec', command, { cwd: '/', env, shell: false, stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    let out = 0;
    let err = 0;
    let stopped = '';
    function stop(code) {
      if (stopped) return;
      stopped = code;
      p.kill('SIGKILL');
    }
    const timer = setTimeout(() => stop('TIMEOUT'), timeoutMs);
    if (stdin !== undefined) {
      p.stdin.on('error', () => stop('COMMENT_UNCERTAIN'));
      p.stdin.end(stdin, 'utf8');
    }
    let kept = 0;
    let truncated = false;
    const keep = (list, chunk) => {
      const room = maxBytes - kept;
      if (chunk.length > room) truncated = true;
      if (room > 0) list.push(chunk.subarray(0, room));
      kept += Math.min(room, chunk.length);
    };
    p.stdout.on('data', (chunk) => {
      if (raw) return keep(stdout, chunk);
      out += chunk.length;
      if (out > maxBytes) stop('SCHEMA_UNKNOWN');
      else stdout.push(chunk);
    });
    p.stderr.on('data', (chunk) => {
      if (raw) return keep(stderr, chunk);
      err += chunk.length;
      if (err > (gate ? 32768 : maxBytes)) stop('SCHEMA_UNKNOWN');
      else stderr.push(chunk);
    });
    p.on('error', () => { clearTimeout(timer); reject(failure('UNSUPPORTED')); });
    p.once('close', (code, signal) => {
      clearTimeout(timer);
      if (stopped) return reject(failure(stopped));
      if (raw) {
        if (gate?.refused()) return reject(failure('ROUTE_REFUSED'));
        const text = new TextDecoder('utf-8');
        return resolve({ code: code ?? -1, stdout: text.decode(Buffer.concat(stdout)), stderr: text.decode(Buffer.concat(stderr)),
          ...(truncated ? { truncated: true } : {}), ...(signal ? { signal: String(signal).slice(0, 16) } : {}) });
      }
      const localStatus = (args.length === 2 || (args.length === 4 && args[0] === '--profile')) &&
        args.at(-2) === 'auth' && args.at(-1) === 'status';
      if (code === null || (gate && !gate.verified(localStatus))) return reject(failure('ROUTE_UNVERIFIED'));
      try {
        const utf8 = new TextDecoder('utf-8', { fatal: true });
        resolve({ code, stdout: utf8.decode(Buffer.concat(stdout)), stderr: utf8.decode(Buffer.concat(stderr)) });
      } catch { reject(failure('SCHEMA_UNKNOWN')); }
    });
  });
}

// The long texts of the areas' records, by the group of their command.
const TEXTS = { agent: ['instructions'], squad: ['instructions'], autopilot: ['description'], project: ['description'], skill: ['content'],
  workspace: ['description', 'context'], doc: ['content'] };

// Whether a command may read text from stdin: a comment, the description of an issue or a long text of an area.
function stdinCommand(args, profile) {
  const start = profile === null ? 2 : 4;
  if (args.slice(start, start + 3).join(' ') === 'issue comment add') return args.includes('--content-stdin');
  if (args[start] === 'issue') return ['create', 'update'].includes(args[start + 1]) && args.includes('--description-stdin');
  return Object.hasOwn(TEXTS, args[start]) && TEXTS[args[start]].some(name => args.includes('--' + name + '-stdin'));
}

async function runProgram({ executable, args, api, profile, session, stdin, localConfig = false, raw = false, timeoutMs = 10000, maxBytes = 4 * 1024 * 1024 }) {
  if (process.platform !== 'darwin') throw failure('UNSUPPORTED');
  if (!path.isAbsolute(executable) || !Array.isArray(args) || !args.every((s) => typeof s === 'string' && !s.includes('\0'))) throw failure('INVALID_PARAMS');
  if (stdin !== undefined && (!api || localConfig || typeof stdin !== 'string' || !stdinCommand(args, profile))) {
    throw failure('INVALID_PARAMS');
  }
  if (raw && (!api || localConfig)) throw failure('INVALID_PARAMS');
  if (!api && !localConfig) {
    if (!['--version', '--help'].includes(args.at(-1))) throw failure('INVALID_PARAMS');
    return launch(executable, args, timeoutMs, maxBytes);
  }
  const offset = profile === null ? 0 : 2;
  if ((offset && (args[0] !== '--profile' || args[1] !== profile)) ||
      args.slice(offset).some(a => a === '--profile' || a.startsWith('--profile='))) throw failure('INVALID_PARAMS');
  if (localConfig && (api !== undefined || args.length !== offset + 2 ||
      args[offset] !== 'config' || args[offset + 1] !== 'show')) throw failure('INVALID_PARAMS');
  const home = await fs.realpath(os.homedir());
  const config = await profileFile(home, profile, session);
  // The address lookup runs without any network.
  const gate = localConfig ? null : await openGate(api);
  try {
    const result = await launch(executable, args, timeoutMs, maxBytes, home, config, gate, stdin, raw);
    await profileFile(home, profile, session);
    return result;
  } finally {
    gate?.close();
  }
}

module.exports = { runProgram, openGate, profileFile, launch, stdinCommand };
