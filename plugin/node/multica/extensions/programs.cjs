'use strict';

// Where the program an extension names is on this computer: in the folders people install their own tools in, never by PATH.
const fs = require('node:fs/promises');
const path = require('node:path');
const { inspectProgram } = require('../../shared/executable.cjs');

const places = home => [path.join(home, '.multica', 'bin'), path.join(home, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'];

// The first folder that has the program decides, as in a shell. A link is followed, and the file it leads to is checked and
// run: `executable`, only there when it passed. `location` is where it was found, for the owner to read.
async function findProgram(name, { home, inspect = inspectProgram, folders = places(home) }) {
  for (const folder of folders) {
    const found = path.join(folder, name);
    let executable;
    try {
      executable = await fs.realpath(found);
      if (!(await fs.stat(executable)).isFile()) continue;
    } catch { continue; }
    const location = found.startsWith(home + '/') ? '~' + found.slice(home.length) : found;
    try { await inspect(executable); }
    catch { return { state: 'unsupported', location }; }
    return { state: 'ok', location, executable };
  }
  return { state: 'missing' };
}

module.exports = { findProgram, places };
