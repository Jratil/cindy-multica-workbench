// An extension of the Multica window: one JSON file (`*.multica.json`) that a team keeps for its own tools. It says which
// commands to run and which fields of their answers to show. It holds no code: the page draws everything, and the
// answers are only ever text. For authors: docs/multica-extensions.md.
//
//   { "multica": 1, "key": "devtools", "name": "…", "version": "1.2.0", "author": "…", "about": "…",
//     "programs": { "dev": { "command": "devtool", "hosts": ["gateway.example.test"], "folder": "~/.devtool", "help": "https://…" } },
//     "settings": { "repo": { "label": "…", "example": "team/app", "optional": true } },
//     "values": { "req": { "label": "…", "find": ["external:dev", "metadata:dev", "property:…", "text:DEV-#", "branch"], "ask": "DEV-…" } },
//     "cards": [{ "key": "mrs", "name": "…", "run": ["dev", "mr", "list", ["--branch", "{branch}"], "--json"],
//       "show": { "list": "items", "status": "{state}", "key": "!{iid}", "title": "{title}", "note": "…", "time": "{updated_at}", "link": "{web_url}" },
//       "tones": { "done": { "merged": "…" }, "bad": ["failed"] }, "rows": 2 }],
//     "buttons": [{ "key": "run", "name": "…", "run": ["dev", "ci", "run", "--env", "{env}"],
//       "ask": { "env": { "label": "…", "options": ["a", "b"], "optional": true } }, "after": ["mrs"] }] }
//
// - `run` is a list of arguments, never a shell line. Its first word names a program of the file, or `multica` for the
//   connected CLI. `{name}` stands for a value, a setting, an answer asked for by the button, or a field of the issue
//   (`{issue.key}`). A nested list is left out as a whole when one of its names has no value.
// - `show` names fields of the JSON answer by path (`{sprints.0.name}`), `|date` turns a time into a day. `list` is where the
//   rows are, "" for the answer itself; without it the answer is one record. A part of a line that has no value goes together
//   with its separator. `|https` is for a service that writes its own addresses with `http:` and answers encrypted ones too.
// - `tones` colours a row by its status, in upper or lower case. An object in place of a list of words also says what the
//   page shows for each of them; "" leaves the coloured dot alone.
// - Anything the reader does not know or finds twice is refused, never skipped: what the owner approves is all there is.
//
// Pure functions for the page and the logic page. The worker checks what it is asked to run again.

export const EXT_FILE_LIMIT = 64 * 1024;
export const EXT_ROWS = 50;
const ISSUE_FIELDS = ['id', 'key', 'title', 'url', 'project'];
const TONES = ['run', 'wait', 'done', 'bad', 'off'];
const SHOWN = ['status', 'key', 'title', 'note', 'time', 'link'];
const ID = /^[a-z][a-zA-Z0-9]{0,23}$/;
const KEY = /^[a-z][a-z0-9-]{0,39}$/;
const COMMAND = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
const UNSAFE = /[\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u;
const NAMES = /\{([A-Za-z][A-Za-z0-9]*(?:\.[a-z]+)?)\}/g;
const PATHS = /\{([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){0,7})(?:\|(date|https))?\}/g;
// Where a line has another part: at a separator (`{owner} · {due|date}`, `{group}/{name}`) and around brackets. A dash, slash,
// colon or arrow counts only behind a field or a space, as they also stand inside words and behind labels.
const BETWEEN = /(\s*(?:[·•,，、;；–—]|\|(?!date\})|(?<=[\s}])[/:：>→-]+)+\s*|\s*(?=[(（[【])|(?<=[)）\]】])\s*)/;
// Names in the home folder that hold keys, other tools' sign-ins or this CLI's own profiles, or that a shell, an editor or a
// package manager runs by itself: never an extension's folder.
export const EXT_PRIVATE_FOLDERS = ('ssh gnupg aws azure kube docker password-store netrc pgpass vault-token subversion git gitconfig git-credentials ' +
  'config local cache trash multica cindy agents claude claude.json codex copilot gemini cursor vscode terraform.d terraformrc ' +
  'zsh zshrc zshenv zprofile zlogin zlogout zsh_history zsh_sessions oh-my-zsh bashrc bash_profile bash_login bash_logout bash_history bash_sessions ' +
  'profile inputrc tmux tmux.conf hammerspoon vim vimrc emacs emacs.d npm npmrc yarnrc yarnrc.yml pypirc nvm bun deno volta cargo rustup pyenv ' +
  'rbenv gem asdf sdkman m2 gradle').split(' ');

const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// What every object already has (`constructor`) is no name: each table would hold an entry for it that nobody made.
const isName = (v, shape = ID) => typeof v === 'string' && shape.test(v) && !(v in {});
const flat = (s) => s.replace(/[\s\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]+/gu, ' ').trim();
const clip = (s, max) => (s.length > max ? s.slice(0, max - 1).replace(/[\ud800-\udbff]$/, '') + '…' : s);

// `at` can hold any name of the file and is shown to its author: one line, not too long.
function refuse(code, at) {
  throw Object.assign(new Error(code), { refused: { code, at: clip(flat(at), 120) } });
}

function fields(o, known, at) {
  if (!record(o)) refuse('BAD_VALUE', at);
  // A name with other characters is quoted, or a space at its end would not show.
  for (const name of Object.keys(o)) if (!known.includes(name)) refuse('UNKNOWN_FIELD', (at ? at + '.' : '') + (/^[\w-]+$/.test(name) ? name : JSON.stringify(name)));
}

// JSON.parse keeps the last of two fields with one name and drops the others without a word. DUPLICATE at the top `key` is
// what the list says of a second file with that key, so here it is a bad value.
function once(source) {
  const open = [];
  const place = (o) => (o.names ? (o.at && o.at + '.') + o.name : `${o.at}[${o.n}]`);
  for (const [token, name, colon] of source.matchAll(/("[^"\\]*(?:\\.[^"\\]*)*")\s*(:?)|[[\]{},]/g)) {
    const top = open[open.length - 1];
    if (colon) {
      top.name = JSON.parse(name);
      if (top.names.has(top.name)) refuse(place(top) === 'key' ? 'BAD_VALUE' : 'DUPLICATE', place(top));
      top.names.add(top.name);
    } else if (token === '{' || token === '[') open.push({ at: top ? place(top) : '', names: token === '{' && new Set(), n: 0 });
    else if (token === '}' || token === ']') open.pop();
    else if (token === ',') top.n++;
  }
}

// Refuses the second of two equal texts; `at(i)` is where the text number i stands.
function unique(texts, at) {
  const again = texts.findIndex((s, i) => texts.indexOf(s) !== i);
  if (again >= 0) refuse('DUPLICATE', at(again));
}

function text(v, max, at, optional = false) {
  if (v === undefined) {
    if (optional) return '';
    refuse('MISSING', at);
  }
  if (typeof v !== 'string' || !v.trim() || v.length > max || UNSAFE.test(v)) refuse('BAD_VALUE', at);
  return v.trim();
}

function table(o, max, at) {
  if (o === undefined) return [];
  if (!record(o)) refuse('BAD_VALUE', at);
  const rows = Object.entries(o);
  if (rows.length > max) refuse('TOO_MANY', at);
  return rows;
}

function list(v, max, at) {
  if (v === undefined) return [];
  if (!Array.isArray(v)) refuse('BAD_VALUE', at);
  if (v.length > max) refuse('TOO_MANY', at);
  return v;
}

const webUrl = (v) => {
  // The host stands right behind the slashes: no sign-in before it, not even an empty one.
  if (typeof v !== 'string' || v.length > 2048 || !/^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(v) || /[\s\\]/.test(v) || UNSAFE.test(v)) return '';
  try {
    return new URL(v).hostname ? v : '';
  } catch (_) {
    return '';
  }
};

// `gateway.example.test`, or `http://…` for one without encryption. Names only: an address in numbers or this computer itself
// is no team's service.
function hostOf(v, at) {
  const m = typeof v === 'string' && /^(?:(https?):\/\/)?([^/:]+)(?::(\d{1,5}))?$/.exec(v.toLowerCase());
  const port = m && m[3] ? Number(m[3]) : m && m[1] === 'http' ? 80 : 443;
  if (!m || !HOST.test(m[2]) || /(?:^|\.)(?:localhost|localdomain|local|docker\.internal|internal\.docker)$/.test(m[2]) || port < 1 || port > 65535) refuse('HOST', at);
  return { host: m[2], port, secure: m[1] !== 'http' };
}

function runOf(v, names, programs, at) {
  if (list(v, 40, at).length < 2) refuse(v === undefined ? 'MISSING' : 'BAD_VALUE', at);
  const [program, ...rest] = v;
  if (typeof program !== 'string' || (program !== 'multica' && !programs.some((p) => p.id === program))) refuse('UNKNOWN_NAME', at + '[0]');
  const word = (s, where) => {
    if (typeof s !== 'string' || !s || s.length > 300 || UNSAFE.test(s)) refuse('BAD_VALUE', where);
    for (const [, name] of s.matchAll(NAMES)) if (!names.includes(name)) refuse('UNKNOWN_NAME', where);
    // Before the `=` of an option a value would choose which option it is.
    if (/[{}]/.test(s.replace(NAMES, '')) || /^-[^=]*\{/.test(s)) refuse('BAD_VALUE', where);
    return s;
  };
  const args = rest.map((item, i) => {
    const where = `${at}[${i + 1}]`;
    if (!Array.isArray(item)) return word(item, where);
    if (!list(item, 6, where).length) refuse('BAD_VALUE', where);
    return item.map((s, j) => word(s, `${where}[${j}]`));
  });
  // What runs is fixed by the file: a value fills arguments, it never picks the command.
  if (typeof args[0] !== 'string' || !/^[a-z0-9][a-zA-Z0-9_-]*$/.test(args[0])) refuse('BAD_VALUE', at + '[1]');
  return { program, run: args };
}

function showOf(v, at) {
  if (v === undefined) refuse('MISSING', at);
  fields(v, ['list', ...SHOWN], at);
  const out = {};
  if (v.list !== undefined) {
    if (typeof v.list !== 'string' || v.list.length > 200 || (v.list && !/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){0,7}$/.test(v.list))) refuse('BAD_VALUE', at + '.list');
    out.list = v.list;
  }
  for (const name of SHOWN) {
    if (v[name] === undefined) continue;
    const s = text(v[name], 300, `${at}.${name}`);
    // A time is one field, and a link starts with a field or is an address once filled: others would never show.
    if (/[{}]/.test(s.replace(PATHS, '')) || (name === 'time' && !/^\{[^{}|]+\}$/.test(s)) ||
      (name === 'link' && s[0] !== '{' && !webUrl(s.replace(PATHS, '1'))) ||
      [...s.matchAll(PATHS)].some(([, , as]) => as && (as === 'https') !== (name === 'link'))) refuse('BAD_VALUE', `${at}.${name}`);
    out[name] = s;
  }
  if (!['status', 'key', 'title', 'note'].some((name) => out[name])) refuse('MISSING', at);
  return out;
}

function parse(source) {
  if (typeof source !== 'string') refuse('NOT_JSON', '');
  if (source.length > EXT_FILE_LIMIT) refuse('TOO_LONG', '');
  let file;
  // Some editors put a byte order mark in front.
  try { file = JSON.parse(source.replace(/^\ufeff/, '')); } catch (_) { refuse('NOT_JSON', ''); }
  if (!record(file)) refuse('NOT_JSON', '');
  if (file.multica !== 1) refuse('VERSION', 'multica');
  once(source);
  fields(file, ['multica', 'key', 'name', 'version', 'author', 'about', 'programs', 'settings', 'values', 'cards', 'buttons'], '');
  if (!isName(file.key, KEY) || file.key === 'mine') refuse(file.key === undefined ? 'MISSING' : 'BAD_VALUE', 'key');
  if (typeof file.version !== 'string' || !/^\d{1,6}(?:\.\d{1,6}){1,2}(?:-[a-z0-9][a-z0-9.-]{0,23})?$/i.test(file.version)) refuse(file.version === undefined ? 'MISSING' : 'BAD_VALUE', 'version');

  const programs = table(file.programs, 4, 'programs').map(([id, p]) => {
    const at = 'programs.' + id;
    if (!isName(id) || id === 'multica') refuse('BAD_VALUE', at);
    fields(p, ['command', 'hosts', 'folder', 'help'], at);
    if (!isName(p.command, COMMAND) || p.command.toLowerCase() === 'multica') refuse(p.command === undefined ? 'MISSING' : 'BAD_VALUE', at + '.command');
    const hosts = list(p.hosts, 8, at + '.hosts').map((h, i) => hostOf(h, `${at}.hosts[${i}]`));
    unique(hosts.map((h) => h.host + ':' + h.port), (i) => `${at}.hosts[${i}]`);
    if (p.folder !== undefined && (typeof p.folder !== 'string' || !/^~\/\.[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(p.folder) ||
      EXT_PRIVATE_FOLDERS.includes(p.folder.slice(3).toLowerCase()))) refuse('FOLDER', at + '.folder');
    if (p.help !== undefined && !webUrl(p.help)) refuse('BAD_VALUE', at + '.help');
    return { id, command: p.command, hosts, folder: p.folder || '', help: p.help || '' };
  });
  // A program has one set of hosts and one folder. Split over two entries, an update could join them unseen.
  unique(programs.map((p) => p.command.toLowerCase()), (i) => `programs.${programs[i].id}.command`);
  const settings = table(file.settings, 8, 'settings').map(([id, s]) => {
    const at = 'settings.' + id;
    if (!isName(id)) refuse('BAD_VALUE', at);
    fields(s, ['label', 'example', 'optional'], at);
    if (s.optional !== undefined && typeof s.optional !== 'boolean') refuse('BAD_VALUE', at + '.optional');
    return { id, label: text(s.label, 24, at + '.label'), example: text(s.example, 80, at + '.example', true), optional: s.optional === true };
  });
  const values = table(file.values, 12, 'values').map(([id, v]) => {
    const at = 'values.' + id;
    if (!isName(id)) refuse('BAD_VALUE', at);
    fields(v, ['label', 'find', 'ask'], at);
    const find = list(v.find, 6, at + '.find').map((entry, i) => {
      const where = `${at}.find[${i}]`;
      const [, from, rest] = (typeof entry === 'string' && /^(branch|external|metadata|property|text)(?::(.{1,80}))?$/u.exec(entry)) || [];
      const arg = (rest || '').trim();
      if (!from || (from === 'branch' ? rest !== undefined : !arg) || UNSAFE.test(entry)) refuse('BAD_VALUE', where);
      // A pattern needs a few letters of its own, or it would pick up any number in the text. A digit behind
      // `#` belongs to the number that `#` stands for, so it would never be found.
      if (from === 'text' && (!arg.includes('#') || /#\d/.test(arg) || arg.replace(/[#\s]/g, '').length < 2)) refuse('BAD_VALUE', where);
      return { from, arg };
    });
    if (!find.length && v.ask === undefined) refuse('MISSING', at + '.find');
    return { id, label: text(v.label, 24, at + '.label'), find, ask: text(v.ask, 60, at + '.ask', true) };
  });
  const shared = [...settings, ...values].map((x) => x.id);
  unique(shared, (i) => 'values.' + shared[i]);
  const names = [...ISSUE_FIELDS.map((f) => 'issue.' + f), ...shared];

  const keys = new Set();
  const head = (item, at) => {
    if (!isName(item.key, KEY)) refuse(item.key === undefined ? 'MISSING' : 'BAD_VALUE', at + '.key');
    if (keys.has(item.key)) refuse('DUPLICATE', at + '.key');
    keys.add(item.key);
    return { key: item.key, name: text(item.name, 24, at + '.name') };
  };
  const cards = list(file.cards, 8, 'cards').map((card, i) => {
    const at = `cards[${i}]`;
    fields(card, ['key', 'name', 'run', 'show', 'tones', 'rows'], at);
    const tones = new Map(), words = new Map();
    if (card.tones !== undefined) fields(card.tones, TONES, at + '.tones');
    for (const [tone, given] of Object.entries(card.tones || {})) {
      const where = `${at}.tones.${tone}`;
      const rows = record(given) ? table(given, 20, where).map(([word, label]) => [word, `${where}.${word}`, label])
        : list(given, 20, where).map((word, n) => [word, `${where}[${n}]`]);
      for (const [word, place, label] of rows) {
        const key = flat(text(word, 60, place)).toLowerCase();
        if (tones.has(key)) refuse('DUPLICATE', place);
        tones.set(key, tone);
        if (label !== undefined) words.set(key, label === '' ? '' : text(label, 24, place));
      }
    }
    if (card.rows !== undefined && !(Number.isInteger(card.rows) && card.rows >= 1 && card.rows <= 5)) refuse('BAD_VALUE', at + '.rows');
    return { ...head(card, at), ...runOf(card.run, names, programs, at + '.run'), show: showOf(card.show, at + '.show'),
      tones: Object.fromEntries(tones), words: Object.fromEntries(words), rows: card.rows || 3 };
  });
  const buttons = list(file.buttons, 8, 'buttons').map((button, i) => {
    const at = `buttons[${i}]`;
    fields(button, ['key', 'name', 'run', 'ask', 'after'], at);
    const ask = table(button.ask, 6, at + '.ask').map(([id, a]) => {
      const where = `${at}.ask.${id}`;
      if (!isName(id) || shared.includes(id)) refuse(isName(id) ? 'DUPLICATE' : 'BAD_VALUE', where);
      fields(a, ['label', 'options', 'example', 'optional'], where);
      if (a.optional !== undefined && typeof a.optional !== 'boolean') refuse('BAD_VALUE', where + '.optional');
      return { id, label: text(a.label, 24, where + '.label'), options: list(a.options, 20, where + '.options').map((o, n) => text(o, 80, `${where}.options[${n}]`)),
        example: text(a.example, 80, where + '.example', true), optional: a.optional === true };
    });
    const after = list(button.after, 8, at + '.after').map((key, n) => {
      if (!cards.some((c) => c.key === key)) refuse('UNKNOWN_NAME', `${at}.after[${n}]`);
      return key;
    });
    return { ...head(button, at), ...runOf(button.run, [...names, ...ask.map((a) => a.id)], programs, at + '.run'), ask, after };
  });
  if (!cards.length && !buttons.length) refuse('MISSING', 'cards');
  return { key: file.key, name: text(file.name, 24, 'name'), version: file.version, author: text(file.author, 40, 'author', true),
    about: text(file.about, 200, 'about', true), programs, settings, values, cards, buttons };
}

/** The file as it is used: `{ok: true, ext}`, or why it is refused: `{ok: false, code, at}`. */
export function readExtension(source) {
  try {
    return { ok: true, ext: parse(source) };
  } catch (e) {
    return { ok: false, ...(e?.refused || { code: 'NOT_JSON', at: '' }) };
  }
}

/**
 * The first place of `value.find` where the issue has it, '' when none has. `issue` is
 * `{title, body, references: [{source, key, id}], metadata: {name: value}, properties: [{name, value}], branch}`.
 */
export function extensionValue(value, issue) {
  for (const { from, arg } of value.find) {
    let found = '';
    if (from === 'branch') found = issue.branch;
    else if (from === 'external') {
      const ref = (issue.references || []).find((r) => String(r.source).toLowerCase() === arg.toLowerCase());
      found = ref && (ref.key || ref.id);
    } else if (from === 'metadata') found = issue.metadata && own(issue.metadata, arg) ? issue.metadata[arg] : '';
    else if (from === 'property') found = (issue.properties || []).find((p) => p.name === arg)?.value;
    else {
      // `#` takes a whole number, so a text can be read in one way only and a long one stays quick.
      const pattern = arg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/#+/g, '\\d{1,12}(?!\\d)');
      found = new RegExp(`(?<![A-Za-z0-9])${pattern}(?![A-Za-z0-9])`, 'u').exec(`${issue.title || ''}\n${issue.body || ''}`)?.[0];
    }
    const clean = extensionText(found);
    if (clean) return clean;
  }
  return '';
}

/** A value as one argument: one line of at most 500 characters, or '' when it is none. */
export function extensionText(v) {
  const s = typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'string' ? v.trim() : '';
  return s && s.length <= 500 && !UNSAFE.test(s) ? s : '';
}

/** The names a card's or button's command uses, in the order they appear: `['req', 'issue.key']`. */
export function extensionNames(item) {
  const found = [];
  for (const s of item.run.flat()) for (const [, name] of s.matchAll(NAMES)) if (!found.includes(name)) found.push(name);
  return found;
}

/**
 * The arguments of a command: `{args}`, or `{missing: [names]}` when a name outside a nested list has no value. `data` maps
 * names to text (`{'issue.key': 'LAB-1', req: 'DEV-2'}`). A value that would read as an option makes the command unusable:
 * `{refused: name}`.
 */
export function extensionArgs(item, data) {
  const args = [], missing = [];
  const given = (name) => (own(data, name) ? extensionText(data[name]) : '');
  const lacks = (s) => [...s.matchAll(NAMES)].map((m) => m[1]).filter((name) => !given(name));
  let refused = '';
  const fill = (s) => {
    const out = s.replace(NAMES, (_, name) => given(name));
    if (out.startsWith('-') && !s.startsWith('-')) refused ||= s.match(/^\{([^}]+)\}/)?.[1] || s;
    return out;
  };
  for (const part of item.run) {
    if (Array.isArray(part)) {
      if (!part.some((s) => lacks(s).length)) args.push(...part.map(fill));
      continue;
    }
    const gone = lacks(part);
    if (gone.length) missing.push(...gone);
    else args.push(fill(part));
  }
  if (missing.length) return { missing: [...new Set(missing)] };
  return refused ? { refused } : { args };
}

// The program a card or button runs: `multica`, or the command behind the file's own word for it.
const commandOf = (ext, item) => ext.programs.find((p) => p.id === item.program)?.command ?? item.program;

/** The command in pieces for drawing: `[{text: 'devtool ci run --branch '}, {name: 'branch', label: '…', kind: 'value'}]`. */
export function extensionCommand(ext, item) {
  const pieces = [{ text: commandOf(ext, item) }];
  const say = (s) => {
    const last = pieces[pieces.length - 1];
    if (last.text !== undefined) last.text += s;
    else pieces.push({ text: s });
  };
  const named = (name) => {
    const pick = (rows, kind) => { const hit = (rows || []).find((x) => x.id === name); return hit && { name, label: hit.label, kind }; };
    return pick(ext.values, 'value') || pick(ext.settings, 'setting') || pick(item.ask, 'ask') || { name, label: '', kind: 'issue' };
  };
  for (const s of item.run.flat()) {
    say(' ');
    let at = 0;
    for (const m of s.matchAll(NAMES)) {
      if (m.index > at) say(s.slice(at, m.index));
      pieces.push(named(m[1]));
      at = m.index + m[0].length;
    }
    if (at < s.length) say(s.slice(at));
  }
  return pieces;
}

/** A command line to read or copy; words with other characters are quoted for a shell (zsh looks up a word behind `=`). */
export function extensionLine(words) {
  return words.map((w) => (/^(?!=)[A-Za-z0-9_@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`)).join(' ');
}

/**
 * `args` of a `multica` command split the way the command page sends one: the longest path that is a command (`isLeaf(path)`),
 * then arguments, then `--name value`, `--name=value` or a bare `--name`. Null when no command matches. An argument after a
 * bare `--name` would read as its value, so a file writes arguments first.
 */
export function extensionLeaf(args, isLeaf) {
  let words = 0;
  while (words < args.length && words < 8 && /^[a-z][a-z0-9_-]{0,47}$/.test(args[words])) words++;
  while (words > 0 && !isLeaf(args.slice(0, words).join(' '))) words--;
  if (!words) return null;
  const out = { path: args.slice(0, words).join(' '), args: [], flags: {} };
  for (let i = words; i < args.length; i++) {
    const m = /^--([a-z0-9][a-z0-9-]{0,63})(?:=([\s\S]*))?$/.exec(args[i]);
    if (!m) {
      if (args[i].startsWith('-')) return null;
      out.args.push(args[i]);
      continue;
    }
    const value = m[2] !== undefined ? m[2] : i + 1 < args.length && !args[i + 1].startsWith('--') ? args[++i] : true;
    if (!own(out.flags, m[1])) out.flags[m[1]] = value;
    else out.flags[m[1]] = [].concat(out.flags[m[1]], value);
  }
  return out;
}

const at = (o, path) => path.split('.').reduce((v, k) => (v !== null && typeof v === 'object' && own(v, k) ? v[k] : undefined), o);
const timeOf = (v) => {
  // Seconds or milliseconds since 1970, also as digits in a text, or a written date. A date without a time is that day here, not
  // midnight in Greenwich. Behind an offset Go writes the zone's name, which would count as another offset (`+0800 CST`).
  const n = typeof v === 'string' && /^\d{10}(?:\d{3})?$/.test(v) ? Number(v) : v;
  const ms = typeof n === 'number' ? (n > 1e11 ? n : n * 1000) : typeof n === 'string' && n.length < 80 && /^\d{4}-\d\d-\d\d/.test(n)
    ? Date.parse(n.length === 10 ? n + 'T00:00' : n.replace(/([+-]\d\d:?\d\d)\s.*$/, '$1')) : NaN;
  return ms > 0 && ms < 4102444800000 ? new Date(ms) : null;
};

/**
 * What a card shows of a JSON answer: `{rows: [{status, tone, key, title, note, time, link}], total}`, the first EXT_ROWS of them,
 * or null when the answer has no such list or record. Text only, one line each; `status` is the card's own label for the word
 * where it has one, `time` an ISO time, `link` a web address, both '' when the answer has none.
 */
export function extensionRows(card, answer, { lang = 'zh' } = {}) {
  const { show, tones, words = {} } = card;
  const found = show.list === undefined ? [answer] : show.list === '' ? answer : at(answer, show.list);
  // Programs written in Go print an empty list as null.
  const all = found === null ? [] : found;
  if (!Array.isArray(all)) return null;
  const records = all.filter(record);
  if (all.length && !records.length) return null;
  const say = (v, as) => {
    if (as === 'date') {
      const day = timeOf(v);
      return day ? day.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', ...(day.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }) : '';
    }
    // No line and no address needs more of a text.
    return typeof v === 'string' ? v.slice(0, 2049) : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
  };
  // A part without a value goes, and with it the separator that would be left alone. A value's own dashes and commas stay.
  const line = (template, row, max) => {
    let out, gap = '', any = !template.includes('{');
    template.split(BETWEEN).forEach((part, i) => {
      if (i % 2) { gap ||= part; return; }
      let shown = !part.includes('{');
      const s = part.replace(PATHS, (_, path, as) => {
        const value = flat(say(at(row, path), as));
        if (value) any = shown = true;
        return value;
      });
      if (!shown) return;
      out = out === undefined ? s : out + gap + s;
      gap = '';
    });
    return any ? clip(flat(out), max) : '';
  };
  // An address with a hole in it would lead somewhere else.
  const address = (template, row) => {
    let whole = true;
    const url = template.replace(PATHS, (_, path, as) => {
      const value = say(at(row, path));
      whole &&= !!value;
      return as ? value.replace(/^http:/i, 'https:') : value;
    });
    return whole ? webUrl(url) : '';
  };
  const rows = records.slice(0, EXT_ROWS).map((row) => {
    const out = {};
    for (const [name, max] of [['status', 60], ['key', 80], ['title', 200], ['note', 200]]) out[name] = show[name] ? line(show[name], row, max) : '';
    const time = show.time && /^\{([^}|]+)\}$/.exec(show.time);
    out.time = time ? timeOf(at(row, time[1]))?.toISOString() || '' : '';
    out.link = show.link ? address(show.link, row) : '';
    const word = out.status.toLowerCase();
    out.tone = own(tones, word) ? tones[word] : '';
    if (own(words, word)) out.status = words[word];
    return out;
  });
  return { rows, total: records.length };
}

/**
 * What a newer file changes, for the owner to read before it replaces the approved one:
 * `[{change: 'added' | 'removed' | 'changed', what: 'card' | 'button' | 'program' | 'host' | 'folder' | 'setting' | 'value', name, item}]`.
 * `item` is the card or button as it will be, or as it was when it is removed.
 */
export function extensionChanges(before, after) {
  const out = [];
  // Another program can stand behind the same word of the file, so a card counts with its command.
  const whole = (ext, x) => JSON.stringify({ ...x, program: commandOf(ext, x) });
  const compare = (what, old, next, id, name, item) => {
    for (const x of next) {
      const was = old.find((y) => id(y) === id(x));
      if (!was) out.push({ change: 'added', what, name: name(x), ...(item && { item: x }) });
      else if (whole(before, was) !== whole(after, x)) out.push({ change: 'changed', what, name: name(x), ...(item && { item: x }) });
    }
    for (const x of old) if (!next.some((y) => id(y) === id(x))) out.push({ change: 'removed', what, name: name(x), ...(item && { item: x }) });
  };
  const hosts = (ext) => ext.programs.flatMap((p) => p.hosts.map((h) => ({ id: p.command + ' ' + extensionHost(h), name: extensionHost(h) })));
  const folders = (ext) => ext.programs.filter((p) => p.folder).map((p) => ({ id: p.command + ' ' + p.folder, name: p.folder }));
  const programs = (ext) => ext.programs.map((p) => ({ command: p.command, help: p.help }));
  compare('program', programs(before), programs(after), (x) => x.command, (x) => x.command);
  compare('host', hosts(before), hosts(after), (x) => x.id, (x) => x.name);
  compare('folder', folders(before), folders(after), (x) => x.id, (x) => x.name);
  compare('card', before.cards, after.cards, (x) => x.key, (x) => x.name, true);
  compare('button', before.buttons, after.buttons, (x) => x.key, (x) => x.name, true);
  compare('value', before.values, after.values, (x) => x.id, (x) => x.label);
  compare('setting', before.settings, after.settings, (x) => x.id, (x) => x.label);
  return out;
}

/** An address as the owner reads it: `gateway.example.test`, `http://gateway.example.test`, `host.example.test:8443`. */
export function extensionHost({ host, port, secure }) {
  return (secure ? '' : 'http:' + '//') + host + (port === (secure ? 443 : 80) ? '' : ':' + port);
}
