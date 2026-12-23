// The skills, those that most agents have on top; and of one of them its text with its files as tabs, who has it and where it
// came from. The second tab searches public ones and brings one in. How a view is written: ../page.js.
import { mcTokens } from '../../panel/sections.js';
import { change, chipHtml } from '../draw.js';
import { plural } from '../words.js';

const MAIN = 'SKILL.md', PROSE = /\.(?:md|mdx|markdown)$/i;
const TABS = 6; // files beside each other; of more the rest stands in a menu
const PEOPLE = 6; // agents by name at once
/** How many agents use something. */
export const byAgents = (n, said) => (n ? [`${n} 个智能体在用`, `Used by ${plural(n, 'agent', said)}`] : ['没人用', 'Not used']);
const GROUPS = { used: ['在用', 'In use'], free: byAgents(0), all: ['全部', 'All'] };
// Where one came from. A site or a store goes by its own name.
const SITES = { github: 'GitHub', gitlab: 'GitLab', skills_sh: 'skills.sh', clawhub: 'ClawHub' };
const OWN = { local: ['从机器复制', 'Copied from a machine'], made: ['在这里写的', 'Written here'] };
const ACCESS = { workspace: ['工作区所有人', 'Everyone here'], members: ['指定的人', 'Chosen people'] };
const TAKEN = { fail: ['不导入', 'Do not import'], rename: ['另存一份', 'Keep both'], overwrite: ['换成新的', 'Replace it'] };

const site = ({ kind, text }) => SITES[kind] || text.split(kind === 'url' ? '/' : ' ')[0];
const from = (name) => ({ icon: 'links', text: [`来自 ${name}`, `From ${name}`] });
const has = (x) => (x.users === null ? 'all' : x.users ? 'used' : 'free');
const fileOf = (x, o) => x.files?.find((f) => f.path === o.opt('file'));
/** A large number in short: 1.2 万, 12k. */
export const countWords = (n, o) => mcTokens({ total: n }, o.t).replace(/ tokens?$/, '');
/** Names one after another. */
export const nameWords = (list, o) => list.map(o.name).join(o.t('、', ', '));
const installs = (x, o) => x.count > 0 && [`安装量 ${countWords(x.count, o)}`, `${countWords(x.count, o)} installs`];

// ── One of them ──

// The files as tabs, the text of the skill first. The one on show is always among them.
function tabs(x, at, o) {
  const all = [MAIN, ...(x.files || []).map((f) => f.path)], few = all.slice(0, all.length > TABS ? TABS - 1 : TABS);
  if (!few.includes(at)) few.push(at);
  const rest = all.filter((path) => !few.includes(path)), show = (path) => ({ opt: ['file', path], label: path });
  return `<span class="ar-files${PROSE.test(at) ? '' : ' ar-raw'}" role="group" aria-label="${o.t('文件', 'Files')}">` +
    few.map((path) => `<button type="button" aria-pressed="${path === at}"${o.deed(show(path))}>${o.esc(path)}</button>`).join('') +
    `${rest.length ? chipHtml(o, { text: [`另外 ${rest.length} 个`, `${rest.length} more`], edit: { menu: rest.map(show), at: 'content' } }) : ''}</span>`;
}

// A text as it reads: Markdown without the lines on top that repeat the name and what the skill is for, any other file as it
// is written.
function shown(path, { content: all, cut }, o) {
  const none = (...words) => `<p class="ar-none">${o.t(...words)}</p>`, prose = PROSE.test(path);
  const text = prose ? all.replace(/^---\n[\s\S]*?\n---[^\S\n]*(?:\n|$)/, '').trim() : all;
  if (cut && !all) return none('这个 CLI 不给出内容，请在网页端看。', 'This CLI does not hand out the text. See it on the web.');
  if (!text) return none('还没有内容', 'Nothing in it yet');
  return (prose ? o.markdown(text) : `<div class="mc-markdown"><pre tabindex="0" role="region" aria-label="${o.esc(path)}"><code>${o.esc(text)}</code></pre></div>`) +
    (cut ? none('内容很长，后面的没有显示。', 'It is long. The rest is not shown.') : '');
}

function content(x, o) {
  const file = fileOf(x, o), path = file?.path || MAIN, args = file && { sub: file.id };
  const data = file ? o.part('file', args).data : x.files && x;
  return { id: 'content', title: path, tabs: tabs(x, path, o), part: file && 'file', args, text: data?.content, html: data && (() => shown(path, data, o)),
    edit: file ? { act: 'fileSave', names: ['content'], sub: file.id, with: { path }, row: data } : change('content') };
}

// Who has it, each one a way to its page, and a list to tick them in. A program that takes none away leaves that to the page
// of the agent.
function people(x, o) {
  const few = x.people?.length > PEOPLE && !o.opt('people'), list = few ? x.people.slice(0, PEOPLE - 1) : x.people;
  const agent = (a) => (a.state === 'archived' ? [] : { id: a.id, name: a.name, icon: o.avatar({ ...a, kind: 'agent' }) });
  return { id: 'people', html: list?.map((p) => `<p><button type="button" class="ar-who ar-text"${o.deed({ open: ['agents', p.id] })}>${o.avatar(p)}<bdi>${o.esc(o.name(p))}</bdi></button></p>`).join(''),
    none: ['没有人', 'Nobody'], links: [few && [[`全部 ${x.people.length}`, `All ${x.people.length}`], { opt: ['people', true] }],
      x.people && [o.can({ act: 'agentRemove' }) ? ['改', 'Edit'] : ['添加', 'Add'], { pick: 'agents', label: ['给谁用', 'Used by'], have: x.people, from: ['agents', agent], add: 'agentAdd', off: ['agentRemove'] }]] };
}

// Who can see it: everybody, or only its author, the admins and the people named.
function seen(x, o) {
  const edit = change('access', 'viewers'), some = x.access === 'members';
  return some && x.viewers.length ? { html: o.faces(x.viewers), links: [[['改', 'Edit'], edit]] } : { text: some ? ['创建人和管理员', 'Its author and admins'] : ACCESS[x.access] || x.access, edit };
}

// ── What both tabs share ──

const revision = (x) => ({ revision: x.revision });
const importing = ['从网址导入', 'Import from an address'], adding = ['加一个文件', 'Add a file'];
const both = {
  page: 'skills', adding: ['添加', 'Add'], add: [{ act: 'import', label: importing }, { act: 'create', label: ['自己写一个', 'Write one'] }],
  fields: {
    name: { label: ['名称', 'Name'] },
    note: { label: ['简介', 'About'], rows: 3, help: ['智能体看它决定什么时候用这个技能。', 'Agents go by it to decide when to use the skill.'] },
    content: { label: ['内容', 'Content'] },
    access: { label: ['谁能看', 'Who can see it'], words: ACCESS, start: 'workspace' },
    viewers: { label: ['哪些人', 'Which people'], when: (v) => v.access === 'members', with: 'access' },
    url: { label: ['网址', 'Address'], empty: ['GitHub、skills.sh 或 ClawHub 上的地址', 'Its address on GitHub, skills.sh or ClawHub'] },
    conflict: { label: ['已有同名的', 'If the name is taken'], values: Object.keys(TAKEN), words: TAKEN, start: 'fail' },
    path: { label: ['文件名', 'File name'], wide: true, empty: 'examples/list.md',
      wrong: (path, x) => ([MAIN, ...(x.files || []).map((f) => f.path)].some((there) => there.toLowerCase() === path.toLowerCase()) ? ['已经有这个文件。', 'There is such a file already.'] : '') },
    text: { label: ['内容', 'Content'] },
  },
  acts: {
    import: { title: importing, go: ['导入', 'Import'], done: ['已导入。', 'Imported.'], shows: 'skills' },
    create: { title: ['写一个技能', 'Write a skill'], shows: 'skills' },
    update: { label: ['编辑资料', 'Edit details'], title: ['编辑技能', 'Edit the skill'], names: ['name', 'note'], along: revision },
    refresh: { ask: ['名称、简介、内容和文件都换成来源现在的，在这里改过的会丢。', 'Its name, text and files become those of the source. What was changed here is lost.'], go: ['更新', 'Update'],
      done: ['已是来源现在的样子。', 'It is as its source has it now.'], after: ['file'] },
    fileAdd: { label: adding, title: adding, names: ['path', 'text'], along: revision, opts: (values) => ({ file: values.path }) },
    fileSave: { along: revision, after: ['file'] },
    fileDelete: { go: ['删除', 'Delete'], along: revision },
    delete: { label: ['删除技能', 'Delete the skill'], go: ['删除', 'Delete'], gone: true },
  },
};

export const skillsView = {
  ...both, key: 'skills', icon: 'skill', name: ['已装', 'Installed'], find: ['搜索技能', 'Search skills'], none: ['还没有技能', 'No skills yet'],
  groups: GROUPS, group: has, sort: (a, b) => (b.users || 0) - (a.users || 0),
  filters: { from: [['来源', 'Source'], (x) => OWN[x.from.kind] || site(x.from)], used: [['在用', 'In use'], (x) => (x.users === null ? '' : GROUPS[has(x)])] },
  row: (x, o) => ({ mark: o.tile('skill'), title: x.name, sub: [x.note || OWN[x.from.kind] || site(x.from)] }),
  head(x, o) {
    const file = fileOf(x, o), own = OWN[x.from?.kind], n = x.users;
    return {
      mark: o.tile('skill'), title: x.name,
      chips: [x.from && (own ? { text: own } : from(site(x.from))), n >= 0 && n !== null && { icon: 'agent', text: byAgents(n) }],
      // What was written here or copied from a machine has no place to be fetched from again.
      main: x.from && !own && { act: 'refresh', label: ['更新到最新', 'Get the latest'], icon: 'refresh', quiet: true },
      // A new file is only safe beside those that are known: the board writes over one of the same name without asking.
      menu: [{ act: 'update' }, x.files && { act: 'fileAdd' }, file && { act: 'fileDelete', sub: file.id, label: [`删除 ${file.path}`, `Delete ${file.path}`], ask: [`删除 ${file.path}？不能恢复。`, `Delete ${file.path}? This cannot be undone.`] },
        { act: 'delete', ask: n ? [`${n} 个智能体在用，删除后就没有它了。不能恢复。`, `${plural(n, 'agent')} will lose it. This cannot be undone.`] : ['删除这个技能？不能恢复。', 'Delete this skill? This cannot be undone.'] }],
    };
  },
  main: (x, o) => [x.note && { id: 'note', title: ['简介', 'About'], text: x.note, edit: change('note') }, content(x, o)],
  side: (x, o) => [
    [['给谁用', 'Used by'], people(x, o)],
    [['文件', 'Files'], { text: x.files && [`${x.files.length + 1} 个`, x.files.length + 1] }],
    [['更新', 'Updated'], { text: o.day(x.updated) }],
    x.from?.text && [['来源', 'Source'], { html: `<code>${o.esc(x.from.text)}</code>` }],
    x.access && [['谁能看', 'Seen by'], seen(x, o)],
    '-',
    [['创建', 'Created'], { text: o.made(x.creator, x.created) }],
  ],
  // The names say more than their number, which stands above already.
  sum: (x, o) => [x.people && nameWords(x.people, o), x.files && [`${x.files.length + 1} 个文件`, plural(x.files.length + 1, 'file')], x.from?.text],
};

// Public ones, found by a word. A row is all there is of one until it is brought in. The form for that has its address, and
// asks what becomes of a name that is taken.
export const findSkillsView = {
  ...both, key: 'findSkills', area: 'skills', icon: 'search', name: ['找新的', 'Find new ones'], find: ['找公开的技能，按回车', 'Find public skills, then Enter'],
  read: 'find', asks: true, whole: true, id: (x) => x.url || x.name,
  row: (x, o) => ({ mark: o.tile('skill'), title: x.name, sub: [installs(x, o), x.note || SITES[x.source] || x.source] }),
  head: (x, o) => ({
    mark: o.tile('skill'), title: x.name,
    chips: [x.source && from(SITES[x.source] || x.source), installs(x, o) && { text: installs(x, o) }, x.stars > 0 && { text: `★ ${countWords(x.stars, o)}`, title: [`${x.stars} 颗星`, `${x.stars} stars`] }],
    main: x.url && [{ act: 'import', id: '', start: () => ({ url: x.url }), label: ['导入', 'Import'], icon: 'plus' }, { url: x.url, label: ['看网页', 'See its page'], icon: 'more', quiet: true }],
  }),
  main: (x) => [{ id: 'note', title: ['简介', 'About'], text: x.note, none: ['没有简介', 'No description'] }],
  side: (x, o) => [x.url && [['地址', 'Address'], { html: `<code>${o.esc(x.url.replace(/^https?:\/\//, ''))}</code>` }]],
  sum: (x) => [x.url.replace(/^https?:\/\//, '')], sumIcon: 'links',
};
