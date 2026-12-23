'use strict';

// Whether a program may be run: a native file that nobody but the user, the system or an administrator could have put or
// changed there.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

const FILE = 'multica';
// Everyone in this group administers the computer anyway. Homebrew lets it write the folders its programs are in.
const ADMIN = 80n;
const options = { bigint: true };

function stamp(stat) {
  return [stat.dev, stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size, stat.mode, stat.uid].join(':');
}

function check(condition) {
  if (!condition) throw new Error();
}

// Folders on a removable or network volume and inside an app are not looked into.
function checkDirectory(directory) {
  check(typeof directory === 'string' && path.isAbsolute(directory) && path.resolve(directory) === directory);
  check(directory.length <= 4096 && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(directory));
  check(!/^\/(?:Volumes|Network|net)(?:\/|$)|\.app(?:\/|$)/i.test(directory));
}

// `group` may write the folders on the way to the file, never the file itself.
async function executableStamp(file, group) {
  check(await fs.realpath(file) === file);
  const uid = BigInt(process.getuid());
  let identity;
  for (let current = file; ; current = path.dirname(current)) {
    const stat = await fs.lstat(current, options);
    const writable = current !== file && group !== undefined && stat.gid === group ? 0o002n : 0o022n;
    check((stat.uid === 0n || stat.uid === uid) && !(stat.mode & writable));
    if (current === file) {
      check(stat.isFile() && stat.nlink === 1n && !(stat.mode & 0o6000n));
      check(stat.size >= 32n && stat.size <= 256n * 1024n * 1024n);
      await fs.access(file, fs.constants.X_OK);
      identity = stamp(stat);
    } else check(stat.isDirectory());
    if (current === path.dirname(current)) return identity;
  }
}

// Only native, 64-bit Mach-O executables, including universal binaries.
async function machO(handle, size) {
  async function read(at, n) {
    const buf = Buffer.alloc(n);
    check(at >= 0 && at + n <= size && (await handle.read(buf, 0, n, at)).bytesRead === n);
    return buf;
  }
  const header = await read(0, 32);
  const magic = header.readUInt32BE(0);
  const cpu = process.arch === 'arm64' ? 0x0100000c : 0x01000007;
  const native = buf => buf.readUInt32LE(0) === 0xfeedfacf && buf.readUInt32LE(4) === cpu && buf.readUInt32LE(12) === 2;
  if (native(header)) return;
  check(magic === 0xcafebabe || magic === 0xcafebabf);
  const count = header.readUInt32BE(4), width = magic === 0xcafebabe ? 20 : 32;
  check(count <= 16);
  const slices = await read(8, count * width);
  for (let i = 0; i < slices.length; i += width) {
    if (slices.readUInt32BE(i) !== cpu) continue;
    const offset = width === 20 ? slices.readUInt32BE(i + 8) : Number(slices.readBigUInt64BE(i + 8));
    if (native(await read(offset, 32))) return;
  }
  throw new Error();
}

// The opened file itself is checked, so that what is read belongs to the path that was checked.
async function openNative(executable, { group, read } = {}) {
  const initial = await executableStamp(executable, group);
  const handle = await fs.open(executable, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const opened = await handle.stat(options);
    check(stamp(opened) === initial);
    await machO(handle, Number(opened.size));
    await read?.(handle, opened);
    check(stamp(await handle.stat(options)) === initial);
  } finally {
    await handle.close();
  }
  return initial;
}

// The CLI in a folder, with its digest. That proves nothing about where it came from: the page shows it, and the owner
// approves the program before it runs for the first time.
async function inspect(directory, fingerprint) {
  if (process.platform !== 'darwin') throw Object.assign(new Error(), { code: 'UNSUPPORTED' });
  try {
    checkDirectory(directory);
    const executable = path.join(directory, FILE);
    const hash = createHash('sha256');
    let installed;
    const initial = await openNative(executable, { read: async (handle, opened) => {
      // When the file was put here. Its content may carry an earlier date.
      installed = Number(opened.ctimeMs);
      const chunk = Buffer.alloc(256 * 1024);
      for (let at = 0; at < opened.size; ) {
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, at);
        check(bytesRead > 0);
        hash.update(chunk.subarray(0, bytesRead));
        at += bytesRead;
      }
    } });
    const digest = hash.digest('hex');
    check(!fingerprint || digest === fingerprint);
    async function verify() {
      try { check(await executableStamp(executable) === initial); }
      catch { throw Object.assign(new Error(), { code: 'CLI_CHANGED' }); }
    }
    await verify();
    return { executable, file: FILE, fingerprint: digest, installed, verify };
  } catch {
    throw Object.assign(new Error(), { code: fingerprint ? 'CLI_CHANGED' : 'UNTRUSTED_BINARY' });
  }
}

// A program an extension names, at its real path. It is not pinned to one build and may come from Homebrew; everything
// else is as strict as for the CLI. Throws when it does not pass.
async function inspectProgram(executable) {
  checkDirectory(path.dirname(executable));
  check(path.basename(executable).toLowerCase() !== FILE);
  await openNative(executable, { group: ADMIN });
}

module.exports = { inspect, inspectProgram, checkDirectory };
