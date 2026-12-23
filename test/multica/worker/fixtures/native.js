// What the tests need of the system they run on: temporary folders, the native test program (devtool.c) where a compiler is
// installed, the header of a program, and servers on this computer.
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

export const mac = process.platform === 'darwin', windows = process.platform === 'win32';

// Without developer tools `cc` itself would offer to install them on macOS, so ask for their folder first.
function compiler() {
  try {
    if (mac) return !!execFileSync('/usr/bin/xcode-select', ['-p'], { stdio: ['ignore', 'pipe', 'ignore'] }).length;
    return windows && !!execFileSync('gcc', ['--version'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).length;
  } catch { return false; }
}
const missing = !compiler() && 'no C compiler';
// Where the tests of every change run nothing is left out unnoticed.
if (missing && process.env.CI) throw new Error('these tests need a C compiler here');

export const onMac = { skip: !mac && 'macOS only: what its sandbox does' };
export const onWindows = { skip: !windows && 'Windows only' };
export const withCompiler = { skip: missing };
export const inSandbox = { skip: onMac.skip || missing };
export const windowsProgram = { skip: onWindows.skip || missing };

export async function temporary(t, name = 'sample-extension-') {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), name)));
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 5 }));
  return folder;
}

/** The test program as `file`, which gets the ending a program has here. */
export async function compile(file, ...options) {
  const program = windows ? file + '.exe' : file, source = path.join(import.meta.dirname, 'devtool.c');
  await fs.mkdir(path.dirname(program), { recursive: true });
  if (windows) await promisify(execFile)('gcc', ['-O1', '-static', '-o', program, ...options, source, '-lws2_32'], { windowsHide: true });
  else await promisify(execFile)('cc', ['-O1', '-o', program, ...options, source]);
  await fs.chmod(program, 0o755);
  return program;
}

/** The first bytes of a program of this system, enough for the checks of a file. It is never started. */
export function image({ system = process.platform, cpu, kind } = {}) {
  if (system === 'win32') {
    const bytes = Buffer.alloc(512);
    bytes.write('MZ', 0, 'latin1');
    bytes.writeUInt32LE(128, 60);
    bytes.write('PE\0\0', 128, 'latin1');
    bytes.writeUInt16LE(cpu ?? 0x8664, 132);
    bytes.writeUInt16LE(0x22, 150);
    bytes.writeUInt16LE(0x20b, 152);
    bytes.writeUInt16LE(kind ?? 3, 220);
    return bytes;
  }
  const bytes = Buffer.alloc(80);
  bytes.writeUInt32LE(0xfeedfacf, 0);
  bytes.writeUInt32LE(cpu ?? (process.arch === 'arm64' ? 0x0100000c : 0x01000007), 4);
  bytes.writeUInt32LE(kind ?? 2, 12);
  return bytes;
}

export async function listening(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections?.(); });
  return server.address().port;
}

/** Whether a process is still there. */
export function alive(pid) {
  try { return process.kill(pid, 0); } catch { return false; }
}

/** Waits for `is()` to be true, for a while. */
export async function until(is, ms = 10000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(resolve => setTimeout(resolve, 20))) if (await is()) return true;
  return false;
}
