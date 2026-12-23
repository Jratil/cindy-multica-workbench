// Temporary home folders, the native test program (devtool.c) where a compiler is installed, and a network of made-up names
// that leads to servers of the test itself.
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const mac = process.platform === 'darwin';
// Without developer tools `cc` itself would offer to install them, so ask for their folder first.
function compiler() {
  try { return mac && !!execFileSync('/usr/bin/xcode-select', ['-p'], { stdio: ['ignore', 'pipe', 'ignore'] }).length; }
  catch { return false; }
}
export const onMac = { skip: !mac && 'macOS only' };
export const withCompiler = { skip: onMac.skip || (!compiler() && 'no C compiler') };

export async function temporary(t, name = 'sample-extension-') {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), name)));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
}

export async function compile(file, ...options) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await promisify(execFile)('cc', ['-O1', '-o', file, ...options, path.join(import.meta.dirname, 'devtool.c')]);
  await fs.chmod(file, 0o755);
  return file;
}

// `servers` is {'name:port': local port}. Every name has an address reserved for documentation, so the gate's
// own checks stay in place; the connection then ends at the local server instead. Where there is no server the
// connection fails, at a place no computer has rather than at a port that might be in use.
export function network(servers, addresses = {}) {
  const asked = [], connected = [];
  return {
    asked, connected,
    resolve: async (name) => {
      asked.push(name);
      return addresses[name] || [{ address: '192.0.2.10', family: 4 }];
    },
    connect: ({ host, port, lookup }) => {
      connected.push({ host, port, lookup });
      const server = servers[host + ':' + port];
      return server ? net.connect(server, '127.0.0.1') : net.connect('/dev/null/nobody');
    },
  };
}

export async function listening(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections?.(); });
  return server.address().port;
}
