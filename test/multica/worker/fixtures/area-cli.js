// A stand-in for the CLI in the tests of the areas: help pages in the layout of the official program, answers in the shape of
// real ones, and the worker's own handler around them. Every name, ID, address and text is made up.
//
//   const f = stand({ commands: { 'label list': ['', 'List labels', OUT] }, answers: { 'label list': [{ id: id(40), name: '体验' }] } });
//   await f.read('labels', 'list');
import { createHandler } from '../../../../plugin/node/multica/handler.cjs';
import areas from '../../../../plugin/node/multica/areas/index.cjs';

export const id = n => 'c0de0000-0000-4000-8000-' + String(n).padStart(12, '0');
export const FINGERPRINT = '8'.repeat(64);
export const [ACTOR, WORKSPACE, OTHER, GONE] = [id(1), id(2), id(3), id(4)];
export const scope = { directory: '/trusted/sample cli', fingerprint: FINGERPRINT, api: 'https://api.example.test', profile: null, actorId: ACTOR, workspaceId: WORKSPACE };
export const OUT = 'output string   Output format: table or json (default "table")';

// The account checks every request passes, and the lists that names come from.
const BASE = {
  'auth status': ['', 'Show current authentication status'],
  'user profile get': ['', 'Show your current user profile', OUT],
  'workspace list': ['', 'List all workspaces you belong to', OUT],
  'workspace member list': ['[workspace-id|slug|prefix]', 'List workspace members', OUT],
};
const ROOT = ['debug   Print full error details', 'profile string   Configuration profile', 'server-url string   Server URL', 'workspace-id string   Workspace ID'];

const listOf = options => options.map(option => {
  const [, name, type, about] = /^([a-z0-9-]+)(?: ([a-zA-Z0-9]+))?(?: {3}(.*))?$/.exec(option);
  return '      --' + (name + (type ? ' ' + type : '')).padEnd(26) + '   ' + (about || 'Help here');
});

/** The help page of a command: `commands` is {path: [arguments, summary, ...options]}, groups follow from the paths. */
export function helpPage(path, commands) {
  const own = commands[path], depth = path ? path.split(' ').length : 0;
  const inside = Object.keys(commands).filter(name => !path || name.startsWith(path + ' '));
  const children = [...new Set(inside.map(name => name.split(' ')[depth]))];
  if (!own && !children.length) return null;
  const about = name => commands[(path + ' ' + name).trim()]?.[1] || 'Work with ' + name;
  const lines = [own?.[1] || 'Work with ' + (path || 'the board'), '', 'USAGE'];
  if (own) lines.push('  ' + ['multica', path, own[0], '[flags]'].filter(Boolean).join(' '));
  if (children.length) lines.push('  ' + ['multica', path, '<command>', path ? '' : '<subcommand>', '[flags]'].filter(Boolean).join(' '), '', 'COMMANDS', ...children.map(name => '  ' + name + ':  ' + about(name)));
  const options = path ? own?.slice(2) || [] : ROOT;
  if (options.length) lines.push('', 'FLAGS', ...listOf(options));
  return [...lines, '', 'LEARN MORE', '  Use `multica <command> --help` for more information.'].join('\n');
}

const ok = stdout => ({ code: 0, stdout, stderr: '' });
/** A command that ends with a code of its own and what it says about it. */
export const said = (code, stderr, stdout = '') => ({ code, stdout, stderr });

/**
 * The worker with a program that has `commands` and gives `answers`: a value printed as JSON, a result of `said`, an
 * Error to throw, or a function of the call that returns one of these. Both can be changed while a test runs, but the
 * worker reads a page of help once. `broken` names pages that end with an error of its own: {'label list': 'TIMEOUT'}.
 */
export function stand({ commands = {}, answers = {}, files, now = () => 1000 } = {}) {
  const f = { commands: { ...BASE, ...commands }, calls: [], clock: now, fingerprint: FINGERPRINT, broken: {} };
  f.answers = {
    'auth status': ok('Server: https://api.example.test\nUser: 阿杏\nToken: sample'),
    'user profile get': { id: ACTOR, name: '阿杏' },
    'workspace list': [{ id: WORKSPACE, name: '小岛工作室' }],
    'workspace member list': [{ user_id: ACTOR, name: '阿杏', workspace_id: WORKSPACE }, { user_id: OTHER, name: '夏天', workspace_id: WORKSPACE }],
    ...answers,
  };
  const time = () => f.clock();
  const handler = createHandler({
    now: time, areas: areas.createAreas({ now: time, ...(files && { files }) }),
    inspectProgram: async () => ({ executable: '/trusted/sample cli/multica', fingerprint: f.fingerprint, verify: async () => {} }),
    runProgram: async call => {
      f.calls.push(call);
      const { args, api } = call;
      if (!api) {
        const path = args.slice(0, -1).join(' '), page = helpPage(path, f.commands);
        if (Object.hasOwn(f.broken, path)) throw Object.assign(new Error(), { code: f.broken[path] });
        return page === null ? said(1, 'unknown command') : ok(page);
      }
      const rest = (args[0] === '--workspace-id' ? args.slice(2) : args).join(' ');
      const name = Object.keys(f.answers).sort((a, b) => b.length - a.length).find(path => rest === path || rest.startsWith(path + ' '));
      const answer = typeof f.answers[name] === 'function' ? await f.answers[name](call) : f.answers[name];
      if (answer instanceof Error) throw answer;
      if (name === undefined) return said(1, 'unknown command for the sample board: ' + rest);
      return Number.isInteger(answer?.code) && typeof answer.stdout === 'string' ? answer : ok(JSON.stringify(answer));
    },
  });
  f.run = (op, params) => handler('multica/' + op, params);
  f.info = area => f.run('areaInfo', { directory: scope.directory, fingerprint: f.fingerprint, area });
  f.read = (area, read, more = {}) => f.run('areaRead', { ...scope, fingerprint: f.fingerprint, area, read, ...more });
  f.act = (area, act, more = {}) => f.run('areaAct', { ...scope, fingerprint: f.fingerprint, area, act, ...more });
  const sent = call => (call.args[0] === '--workspace-id' ? call.args.slice(2) : call.args);
  // What was run for the area since the last look, without the account checks: commands as they were given, help by path.
  f.took = () => {
    const calls = f.calls.splice(0), checks = Object.keys(BASE);
    const online = calls.filter(call => call.api).map(call => sent(call));
    return {
      checks: online.filter(args => checks.some(path => args.join(' ').startsWith(path))).length,
      online: online.filter(args => !checks.some(path => args.join(' ').startsWith(path))),
      help: calls.filter(call => !call.api).map(call => call.args.slice(0, -1).join(' ')),
    };
  };
  return f;
}
