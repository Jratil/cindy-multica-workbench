// The real service on the real worker, whose program is played (../../worker/fixtures/area-cli.js): it gives help pages and
// answers in the shapes of the real ones, and a test looks at what each request makes of its command line.
//
//   const v = onService({ commands: SKILLS, answers: { 'skill list': […] } });
//   await v.read('skills', 'list')      as a page asks, and an answer that is not ok ends the test; v.ask() takes any
//   v.ran()                             the commands since the last look by their first words, without the account checks
//
//   const board = onProgram({ commands: SKILLS, answers, short: { [HELPER]: '<agent>' } });
//   const ui = await mount({ board, page: 'skills' });      a window on it, by the way windows ask (src/multica/shared/channel.js)
//   board.ran()                         the commands since the last look, without the words every one ends with
//   board.later(minutes)                puts the clock of service and worker forward
//
// `can` is what the connection can do. What the program answers, f.answers, can be changed while a test runs.
import assert from 'node:assert/strict';
import { MulticaRouter } from '../../../../src/multica/shared/channel.js';
import { MulticaService } from '../../../../src/multica/service/service.js';
import { stand, ACTOR, WORKSPACE, FINGERPRINT } from '../../worker/fixtures/area-cli.js';

const connection = { id: 'a'.repeat(32), name: 'Board', web: 'https://board.example.test', api: 'https://api.example.test', profile: null, user: '阿杏 · 00000001', workspace: '小岛工作室', directory: '/trusted/sample cli', fingerprint: FINGERPRINT, actorId: ACTOR, workspaceId: WORKSPACE };

function played({ commands, answers, can, now }) {
  const f = stand({ now, commands, answers });
  let content = JSON.stringify({ version: 1, enabled: true, active: connection.id, connections: [{ ...connection, capabilities: Object.fromEntries(can.map((x) => [x, true])) }], bindings: [], protectedIds: [] });
  const service = new MulticaService({ now, host: {
    fs: async (p) => { if (p.op !== 'read') content = p.content; return { ok: true, content }; }, confirm: async () => { throw new Error('a native dialog was asked for'); },
    node: { request: async ({ method, params }) => ({ ok: true, result: await f.run(method.split('/')[1], params) }) } } });
  return { f, service };
}

export function onService({ commands = {}, answers = {}, can = ['list', 'get', 'search', 'comments', 'directory'], now = () => 1000 } = {}) {
  const { f, service } = played({ commands, answers, can, now });
  const ask = (op, p) => service.run(op, { connectionId: connection.id, ...p }, { viewId: 'page', live: () => true, page: true });
  const good = async (op, p) => { const out = await ask(op, p); assert.equal(out.ok, true, JSON.stringify([op, p, out])); return out; };
  return { f, ask, info: (area) => good('areaInfo', { area }), read: (area, read, p) => good('areaRead', { area, read, ...p }), act: (area, act, p) => good('areaAct', { area, act, ...p }),
    ran: () => f.took().online.map((args) => args.slice(0, args.findIndex((x) => !/^[a-z][a-z-]*$/.test(x))).join(' ')) };
}

/** `short`: words that stand for IDs in what ran. `made`: answers to operations that the played program is not asked for. */
export function onProgram({ commands = {}, answers = {}, can = ['get', 'directory', 'cliScan', 'create'], short = {}, made = {} } = {}) {
  let ahead = 0, seq = 0;
  const { f, service } = played({ commands, answers: { 'project list': [], 'squad list': [], 'label list': [], 'property list': [], ...answers }, can, now: () => Date.now() + ahead });
  const router = new MulticaRouter(service, () => true), asked = [], ask = (op, payload) => router.handle({ op, viewId: 'window', nonce: 'n'.repeat(20), seq: ++seq, payload }, 'tool');
  return { asked, f, took: () => asked.splice(0), later: (minutes) => { ahead += minutes * 6e4; },
    request: async (op, payload) => { if (!seq) await ask('begin', {}); asked.push([op, payload]); return made[op] ? structuredClone(made[op]) : ask(op, payload); },
    ran: () => f.took().online.map((args) => Object.entries(short).reduce((line, [id, word]) => line.replaceAll(id, word), args.map((x) => (/\s/.test(x) ? JSON.stringify(x) : x)).join(' ')).replace(/ --output json.*$/, '')) };
}
