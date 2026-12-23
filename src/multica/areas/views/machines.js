// The machines agents run on: which are there and how busy they are; and of one of them its runtimes, one for each tool, what
// one of them used day by day and at which hours it worked. How a view is written: ../page.js.
import { chipHtml, errorHtml, waitHtml } from '../draw.js';
import { plural } from '../words.js';
import { byAgents, countWords, nameWords } from './skills.js';

const STATES = { online: ['在线', 'Online'], offline: ['离线', 'Offline'] };
const SPANS = [7, 30]; // days
const HIGH = 72; // the highest column, in pixels

const figure = (n) => n.toLocaleString('en');
const counted = (n, one) => plural(n, one, figure(n));
const where = (x) => (x.online ? 'online' : 'offline');
const tone = (x) => (x.online ? 'green' : 'off');
// Everybody on some of its runtimes, each one once. Unknown until the machine was opened.
const usersOf = (x) => (x.runtimes?.every((r) => r.agents) ? [...new Map(x.runtimes.flatMap((r) => r.agents).map((p) => [p.id, p])).values()] : undefined);

// ── Its runtimes ──

const rename = { act: 'rename', names: ['name'], label: ['改名', 'Rename'] };
const limit = (r) => ({ act: 'limit', names: ['limit'], sub: r.id, row: r });

// One that is there comes back by itself after it was deleted, so this is only for the others.
function remove(r, x) {
  const n = r.agents?.length;
  return !r.online && r.agents && { act: 'delete', sub: r.id, gone: x.runtimes.length === 1, ...(n && { with: { unbind: true } }),
    ask: n ? [`${n} 个智能体会没有地方跑，在它上面排着的也会取消。`, `${counted(n, 'agent')} will have nowhere to run, and what waits for it is cancelled.`] :
      ['从列表里删除？它再上线时会回来。', 'Take it off the list? It is back once it is online again.'] };
}

function runtime(r, x, o) {
  const n = r.agents?.length, several = x.runtimes.length > 1, state = !r.online ? STATES.offline : r.busy ? [`在忙 ${r.busy}`, `${r.busy} busy`] : r.busy === 0 && ['空闲', 'Idle'];
  return {
    text: r.name, tag: r.version, small: [state, several && r.limit && [`最多 ${r.limit} 件`, `Up to ${r.limit}`], n === 0 && byAgents(0)],
    acts: [n && { label: byAgents(n, figure(n)), link: true, menu: r.agents.map((p) => ({ open: ['agents', p.id], label: o.name(p) })) }],
    menu: [several && { ...rename, sub: r.id, row: r }, limit(r), remove(r, x)],
  };
}

// ── What one of them used, and when ──

// The one chosen, or else the one that is at work or that most agents have.
const chosen = (x, o) => x.runtimes?.find((r) => r.id === o.opt('runtime')) || (usersOf(x) && [...x.runtimes].sort((a, b) => b.busy - a.busy || b.agents.length - a.agents.length || b.online - a.online)[0]);

/**
 * Numbers as a table: rows `{n, name, all, more, tick}` with the words of its columns. Until it is asked for as one, its rows are
 * seen as columns side by side (page.css), as high as their `n`, with `tick` below and the number over the highest, or over all
 * of a few. Whoever hears the page has the table in both cases.
 */
function table(o, title, heads, rows) {
  const flat = o.opt('table'), most = Math.max(1, ...rows.map((r) => r.n)), few = rows.length < 8, third = rows.length / 3, w = (words) => o.esc(o.w(words));
  const row = ({ n, name, all, more = [], tick }, i) => {
    const cls = [n && (few || n === most) && 'ar-top', i < third ? 'ar-start' : i >= 2 * third && 'ar-end'].filter(Boolean).join(' ');
    return `<tr${cls && ` class="${cls}"`}${n && !flat ? ` data-tip="${[name, all, more.at(-1)].filter(Boolean).join(' · ')}"` : ''}><th scope="row"><span>${name}</span><small aria-hidden="true">${tick}</small></th>` +
      `<td><span>${all}</span><i style="height:${Math.ceil((n / most) * HIGH)}px"></i></td>${more.map((v) => `<td>${v}</td>`).join('')}</tr>`;
  };
  return `<div class="${flat ? 'mc-md-table ar-nums' : `ar-cols${few ? ' ar-few' : ''}`}"><table><caption class="sr-only">${w(title)}</caption><thead><tr>${heads.map((h) => `<th scope="col">${w(h)}</th>`).join('')}</tr></thead>` +
    `<tbody>${rows.filter((r) => r.n || !flat).map(row).join('')}</tbody></table></div>`;
}

const sum = (d) => d.input + d.output + d.cache;
const money = (n) => (n > 0 && n < 0.01 ? '&lt; $0.01' : '$' + (n < 100 ? n.toFixed(n ? 2 : 0) : Math.round(n).toLocaleString('en')));

// The last days up to today, those without any use as well. A board may count in another time zone and be a day ahead.
function lastDays(n, days) {
  // In Swedish a date is 2026-01-31. At noon no change of the clock makes it another day.
  const day = (i) => { const at = new Date(); at.setHours(12, 0, 0, 0); at.setDate(at.getDate() + i); return at; }, used = (at) => days.find((d) => d.date === at.toLocaleDateString('sv'));
  const last = used(day(1)) ? 1 : 0;
  return Array.from({ length: n }, (_, i) => { const at = day(last + 1 - n + i); return { input: 0, output: 0, cache: 0, cost: 0, ...used(at), at }; });
}

// Tokens and money of some days, and a column for each of them. Nothing when it was not used.
function use(n, { days, total }, o) {
  if (!sum(total)) return null;
  const amount = (v) => countWords(v, o), priced = total.cost !== null, { t } = o;
  const rows = lastDays(n, days).map((d, i) => ({ n: sum(d), name: o.date(d.at), all: amount(sum(d)), more: [...[d.input, d.output, d.cache].map(amount), ...(priced ? [d.cost === null ? '' : money(d.cost)] : [])],
    tick: n < 8 ? d.at.toLocaleDateString(t('zh', 'en'), { weekday: t('narrow', 'short') }) : (n - 1 - i) % 7 ? '' : `${d.at.getMonth() + 1}/${d.at.getDate()}` }));
  return `<p class="ar-use"><span><b>${amount(sum(total))}</b>${t('token', 'tokens')}</span>${priced ? `<span><b>${money(total.cost)}</b>${t('费用', 'Cost')}` +
    `${total.unpriced ? t(`，另有 ${amount(total.unpriced)} token 没有价格`, `, ${amount(total.unpriced)} more tokens have no price`) : ''}</span>` : ''}</p>` +
    table(o, ['每天用了多少 token', 'Tokens by the day'], [['日期', 'Date'], ['合计', 'All'], ['输入', 'Input'], ['输出', 'Output'], ['缓存', 'Cache'], ...(priced ? [['费用', 'Cost']] : [])], rows);
}

// The use of one runtime, with the choice of which one behind the title.
function usage(x, r, o) {
  const n = o.opt('days') || SPANS[0], read = (span) => o.part('usage', { sub: r.id, days: span });
  if (read(n).lacking) return null;
  // While another span is read the one before stays in its place.
  const other = SPANS.find((span) => span !== n), before = read(other).data, title = ['用量', 'Use'];
  const span = (d) => `<button type="button" aria-pressed="${d === n}"${o.deed({ opt: ['days', d], stay: true })}>${o.t(`${d} 天`, `${d} days`)}</button>`;
  return {
    id: 'usage', title, none: [`这 ${n} 天没有用过`, `Not used in these ${n} days`],
    tabs: x.runtimes.length > 1 && `<b aria-hidden="true">${o.w(title)}</b>${chipHtml(o, { text: r.name, edit: { menu: x.runtimes.map((y) => ({ opt: ['runtime', y.id], label: y.name, on: y === r })), at: 'usage' } })}`,
    help: ['输入、输出和读写缓存的 token。费用由模型服务报给看板，单位是美元。', 'Tokens of input, output and cache. The cost is what the model services told the board, in US dollars.'],
    right: () => `<span class="mc-mini" role="group" aria-label="${o.t('多少天', 'How many days')}">${SPANS.map(span).join('')}</span>`,
    links: [[o.opt('table') ? ['图', 'Chart'] : ['表格', 'Table'], { opt: ['table', !o.opt('table')], stay: true }]],
    html() {
      const { data, error } = read(n), old = !data && !error && before && use(other, before, o);
      return data ? use(n, data, o) : error ? errorHtml(o, error, 'usage') : old ? `<div class="ar-dim">${old}</div>` : waitHtml(o);
    },
  };
}

// How many runs began in each hour of the day, over all days.
function hours(r, o) {
  const args = { sub: r.id }, rows = o.part('activity', args).data?.rows || [], runs = (n) => o.t(`${figure(n)} 次`, counted(n, 'run')), all = rows.reduce((n, h) => n + h.count, 0);
  const hour = (_, h) => {
    const n = rows.find((x) => x.hour === h)?.count || 0, name = `${String(h).padStart(2, '0')}:00`;
    return { n, name, all: runs(n), tick: h % 6 ? '' : name };
  };
  return { id: 'activity', part: 'activity', args, title: ['几点在跑', 'When it runs'], count: all ? runs(all) : undefined, none: ['还没有跑过', 'It has not run yet'],
    help: ['这个运行环境用到现在，每个钟点开始过几次。按你在看板上设的时区算，没有设就是 UTC。', 'How many of its runs ever began in each hour of the day, in the time zone of your account on the board, UTC without one.'],
    html: () => (all ? table(o, ['每个钟点开始过几次运行', 'Runs by the hour'], [['钟点', 'Hour'], ['次数', 'Runs']], Array.from({ length: 24 }, hour)) : null) };
}

export const machinesView = {
  key: 'machines', page: 'machines', icon: 'machine', name: ['机器', 'Machines'], find: ['搜索机器', 'Search machines'], none: ['还没有机器', 'No machines yet'],
  groups: STATES, group: where,
  row(x, o) {
    // Several may have the same host name. Then their owners tell them apart.
    const twin = x.owner && o.rows().some((y) => y.name === x.name && y.id !== x.id) && o.name(x.owner);
    return { mark: `<span class="ar-face">${o.tile('machine')}${o.dot(tone(x))}</span>`, title: x.name, sub: !x.online && x.seen ? [twin, [`${o.day(x.seen)}在线过`, `seen ${o.day(x.seen)}`]] :
      [twin || [`${x.count} 个运行环境`, counted(x.count, 'runtime')], x.busy > 0 && [`在忙 ${x.busy}`, `${x.busy} busy`], x.newer && ['可更新', 'update available']] };
  },
  head(x, o) {
    const [first] = x.runtimes || [], alone = x.runtimes?.length === 1, there = x.runtimes?.find((r) => r.online), version = `multica ${x.version}`;
    const update = x.newer && there && { act: 'update', sub: there.id, with: { version: x.newer },
      ask: [`让它装上 multica ${x.newer} 并重启？${x.busy ? '它正在干活，最好等它空下来。' : ''}`, `Have it install multica ${x.newer} and start again?${x.busy ? ' It is at work now, so better wait.' : ''}`] };
    return {
      mark: o.tile('machine'), title: x.name,
      chips: [{ dot: tone(x), tone: tone(x), text: STATES[where(x)] }, x.version && { text: x.newer ? [`${version} · 可更新`, `${version} · update available`] : version, tone: x.newer && 'amber', edit: update },
        // Each of several runtimes has its own, which its card tells.
        alone && first.limit !== undefined && { text: first.limit ? [`同时最多 ${first.limit} 件`, `Up to ${first.limit} at once`] : ['同时做几件不限', 'Any number at once'], edit: limit(first) }],
      // The name of a machine is that of all its runtimes.
      main: first && { ...rename, sub: first.id, icon: 'pen', quiet: true, ...(!alone && { with: { whole: true } }) },
    };
  },
  main(x, o) {
    const r = chosen(x, o);
    return [{ id: 'runtimes', title: ['运行环境', 'Runtimes'], count: x.count, rows: () => x.runtimes || [], row: (y) => runtime(y, x, o) }, r && usage(x, r, o), r && hours(r, o)];
  },
  side(x, o) {
    const users = usersOf(x);
    return [
      !x.online && x.seen && [['最近在线', 'Last seen'], { text: o.time(x.seen) }],
      x.system && [['系统', 'System'], { text: x.system }],
      [['用它的', 'Used by'], { html: users && o.faces(users), none: ['没有人', 'Nobody'] }],
      '-',
      [['添加', 'Added'], { text: o.made(x.owner, x.created) }],
    ];
  },
  sum(x, o) {
    const users = usersOf(x);
    return [x.system, x.owner && o.name(x.owner), users && (users.length ? nameWords(users, o) : byAgents(0))];
  },
  sumIcon: 'machine',
  fields: {
    name: { label: ['名称', 'Name'], empty: ['用主机名', 'The name of its host'] },
    limit: { label: ['同时最多几件', 'Runs at once'], empty: ['不限', 'No limit'], note: ['所有智能体加起来算。', 'Counted over all agents.'] },
  },
  acts: { update: { label: ['更新', 'Update'], done: ['已经告诉它了。过几分钟刷新，看看版本。', 'It was told to. Refresh in a few minutes to see its version.'] } },
};
