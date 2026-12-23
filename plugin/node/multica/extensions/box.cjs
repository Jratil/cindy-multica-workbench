'use strict';

// One command of an extension's program, in the macOS sandbox: it reaches the declared addresses through the gate (gate.cjs)
// and one folder, but no other file, process or program. There is no way to run it without the sandbox.
const { spawn } = require('node:child_process');
const path = require('node:path');
const { TextDecoder } = require('node:util');
const { openGate } = require('./gate.cjs');

const STDOUT = 700 * 1024;
// Only the end of stderr says how a command went. More than FLOOD is a program that does not stop.
const STDERR = 64 * 1024;
const FLOOD = 8 * 1024 * 1024;

const failure = code => Object.assign(new Error(code), { code });

// From `folder` up to the root, and from `folder` down to a file inside it (without that file).
function above(folder) {
  const parent = path.dirname(folder);
  return parent === folder ? [folder] : [folder, ...above(parent)];
}
const between = (folder, file) => file.startsWith(folder + '/') ? above(path.dirname(file)).filter(at => (at + '/').startsWith(folder + '/')) : [folder];

// The rules of one run. Names go in as parameters, never into the text. The imported system profile allows a few single
// things, such as core dumps and a log socket. A rule for one operation outweighs a later one for its whole group
// (`file-write*`), so the refusals that take those back name the operations.
function profile({ executable, folder, home, gate, secure }) {
  const names = [];
  const param = (value) => {
    names.push(value);
    return `(param "P${names.length - 1}")`;
  };
  const literals = list => list.map(at => `(literal ${param(at)})`).join(' ');
  const program = literals([executable]);
  const own = folder && `(subpath ${param(folder)})`;
  const rules = [`(version 1)(deny default)(import "system.sb")
    (deny network* process-fork)(deny network-outbound network-inbound network-bind (subpath "/") (local ip) (remote ip))
    (deny file-write*)(deny file-write-create file-write-data file-write-unlink (require-not (require-any (subpath "/dev") ${own})))
    (allow file-read-metadata sysctl-read)(allow signal (target self))
    (allow process-exec file-read* file-map-executable ${program})`,
  // Other processes keep their arguments and environment to themselves: tokens are passed around in both.
  `(deny process-info*)(allow process-info* (target self))
    (deny sysctl-read (sysctl-name-prefix "kern.proc.") (sysctl-name-prefix "kern.procargs"))`,
  // Services of apps and frameworks run outside this sandbox and could do for a program what it may not do.
  '(deny mach-lookup (xpc-service-name-prefix ""))'];
  // A program finds its folder by opening every folder above it, which shows the names in them. The folder may be made, but it
  // is always a folder and stays where it is, and so does the program when it lives in there. Otherwise a command could
  // leave something in their place that a shell or the owner runs later, outside the sandbox.
  if (folder) rules.push(`(allow file-read* file-write* ${own})(allow file-read-data ${literals(above(home))})
    (deny file-write-create (require-all ${literals([folder])} (require-not (vnode-type DIRECTORY))))
    (deny file-write-unlink ${literals(between(folder, executable))})(deny file-write* ${program})`);
  if (gate) rules.push(`(allow network-outbound (remote tcp "localhost:${gate.port}"))`);
  // The trust service checks certificates, which only encryption needs, and may fetch a missing one by itself.
  rules.push(`(${secure ? 'allow' : 'deny'} mach-lookup (global-name "com.apple.trustd") (global-name "com.apple.trustd.agent"))`);
  return { text: rules.join('\n    '), names };
}

function launch({ executable, args, folder, home, timeoutMs, gate, secure }) {
  const { text, names } = profile({ executable, folder, home, gate, secure });
  const env = { HOME: folder ? home : '/var/empty', PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8', NO_COLOR: '1' };
  // Both spellings: some libraries read only the lower case one for plain requests.
  if (gate) env.HTTP_PROXY = env.HTTPS_PROXY = env.http_proxy = env.https_proxy = gate.proxy;
  const command = [...names.flatMap((value, i) => ['-D', `P${i}=${value}`]), '-p', text, executable, ...args];
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const p = spawn('/usr/bin/sandbox-exec', command, { cwd: '/', env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    let out = 0, err = 0, stderr = Buffer.alloc(0), stopped = '';
    const stop = (code) => {
      if (stopped) return;
      stopped = code;
      p.kill('SIGKILL');
    };
    const timer = setTimeout(() => stop('TIMEOUT'), timeoutMs);
    p.stdout.on('data', (chunk) => {
      out += chunk.length;
      if (out > STDOUT) stop('TOO_LARGE');
      else stdout.push(chunk);
    });
    p.stderr.on('data', (chunk) => {
      err += chunk.length;
      if (err > FLOOD) return stop('TOO_LARGE');
      stderr = Buffer.concat([stderr, chunk]).subarray(-STDERR);
    });
    p.on('error', (e) => { clearTimeout(timer); reject(failure(e.code === 'ENOENT' ? 'UNSUPPORTED' : 'UNKNOWN')); });
    p.once('close', (code) => {
      clearTimeout(timer);
      if (stopped) return reject(failure(stopped));
      const utf8 = bytes => new TextDecoder().decode(bytes);
      const said = utf8(stderr);
      // Nothing of the program ran: it needs libraries of its own, which it may not read, or the sandbox could not start it.
      if (!out && code === null && /^dyld\[\d+\]: /.test(said)) return reject(failure('PROGRAM_UNSUPPORTED'));
      if (!out && code >= 64 && code <= 71 && said.startsWith('sandbox-exec: ')) {
        return reject(failure(said.includes('execvp()') ? 'PROGRAM_UNSUPPORTED' : 'UNSUPPORTED'));
      }
      resolve({ code: code ?? -1, ms: Date.now() - started, stdout: utf8(Buffer.concat(stdout)), stderr: said });
    });
  });
}

// `folder` is the real path of the program's own folder in `home`, or ''. Without hosts there is no network at all.
// `network` is for tests (openGate).
async function runBoxed({ executable, args, hosts, folder, home, timeoutMs }, network) {
  const gate = hosts.length ? await openGate(hosts, network) : null;
  try {
    const result = await launch({ executable, args, folder, home, timeoutMs, gate, secure: hosts.some(h => h.secure) });
    return { ...result, refused: gate ? gate.refused() : [] };
  } finally {
    gate?.close();
  }
}

module.exports = { runBoxed };
