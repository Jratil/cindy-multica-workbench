// The page of the workspace and the order of its parts: who is in it, its labels and custom properties (in files of their own), the
// repositories and tools its agents may use, and what it is called and tells every agent. How a view is written: ../page.js.
import { change } from '../draw.js';
import { labelsView, onWeb } from './labels.js';
import { propertiesView } from './properties.js';

const ROLES = { owner: ['所有者', 'Owner'], admin: ['管理员', 'Admin'], member: ['成员', 'Member'], guest: ['访客', 'Guest'] };
const rank = (x) => Object.keys(ROLES).indexOf(x.role) + 1 || 9;
const WIRES = { http: ['HTTP 服务', 'HTTP service'], sse: ['SSE 服务', 'SSE service'], stdio: ['本机程序', 'Local program'] };
// An address of a repository as host and path: https://host/team/app.git and git@host:team/app.git.
const ADDRESS = /^(?:[a-z][a-z+]*:\/\/)?(?:[^@/]*@)?([\w.-]+)(?::\d+)?[/:](.+?)(?:\.git)?\/?$/i;

const page = 'workspace';

const peopleView = {
  key: 'people', page, called: ['工作区', 'Workspace'], icon: 'user', name: ['成员', 'Members'], find: ['搜索成员', 'Search members'], none: ['没有成员', 'No members'], list: 'flat',
  add: [{ act: 'invite' }], adding: ['邀请成员', 'Invite'], sort: (a, b) => rank(a) - rank(b),
  head: () => ({ help: ['改角色和移出成员要在网页端做。', 'Roles are changed and members removed on the web.'], menu: [onWeb('members')] }),
  line: (x, o) => ({ mark: o.avatar({ ...x, kind: 'member' }), text: x.name || x.mail, tag: x.me && ['我', 'You'], small: [ROLES[x.role] || x.role, x.name && x.mail] }),
  fields: { mail: { label: ['邮箱', 'Email'], empty: 'name@example.com' }, role: { label: ['角色', 'Role'], words: ROLES, start: 'member' } },
  acts: { invite: { title: ['邀请成员', 'Invite a member'], go: ['发邀请', 'Send'], done: ['邀请已发出，对方接受后会出现在这里。', 'Invited. They appear here once they accept.'] } },
};

function repo(x, o) {
  const [, host, path] = ADDRESS.exec(x.url) || [], mark = o.icon('repo');
  // One that holds a sign-in cannot be named here.
  if (!x.id) return { mark, text: path || x.url, title: x.url, small: [host, x.note], why: o.t('地址里有登录信息，要在网页端改。', 'Its address holds a sign-in. It is changed on the web.'), menu: [onWeb('repositories')] };
  // The board takes the note of an address it knows already as the new one.
  const note = { act: 'add', id: '', names: ['note'], with: { url: x.url }, row: x, label: ['改说明', 'Edit the note'], go: ['保存', 'Save'], done: ['已保存。', 'Saved.'] };
  return { mark, text: path || x.url, title: x.url, small: [host, x.note], menu: [note, { act: 'remove' }] };
}

const reposView = {
  key: 'repos', page, icon: 'repo', name: ['仓库', 'Repositories'], find: ['搜索仓库', 'Search repositories'], none: ['还没有仓库', 'No repositories yet'], list: 'flat', adding: ['添加仓库', 'Add'],
  add: [{ act: 'add' }],
  head: () => ({ help: ['智能体干活时可以从这些仓库取代码。', 'Agents may check out these repositories for their work.'] }),
  line: repo,
  fields: { url: { label: ['地址', 'Address'], empty: ['https 或 ssh 地址', 'https or ssh'] }, note: { label: ['说明', 'Note'] } },
  acts: {
    add: { title: ['添加仓库', 'Add a repository'] },
    remove: { label: ['移除', 'Remove'], ask: ['智能体不能再从这里取代码，仓库本身不受影响。', 'Agents can no longer check it out. The repository itself stays.'], done: ['已移除。', 'Removed.'] },
  },
};

const toolsView = {
  key: 'tools', page, icon: 'tool', name: ['工具', 'Tools'], find: ['搜索工具', 'Search tools'], none: ['还没有工具', 'No tools yet'], list: 'flat', add: [],
  head: () => ({ help: ['MCP 服务器，在智能体页分给谁用。配置里有密钥，所以添加和修改要在网页端做。', 'MCP servers, given to agents on their page. Their settings hold keys, so they are added and changed on the web.'], menu: [onWeb('mcp')] }),
  line: (x, o) => ({ mark: o.icon('tool'), text: x.name, small: [WIRES[x.transport] || x.transport], menu: [{ act: 'remove' }] }),
  acts: { remove: { label: ['移除', 'Remove'], ask: ['所有智能体从下一次运行起都不能再用它。', 'No agent can use it any more from its next run on.'], done: ['已移除。', 'Removed.'], gone: true } },
};

const basicsView = {
  key: 'basics', area: 'workspace', page, icon: 'pen', name: ['基本信息', 'General'], list: 'none',
  head: () => ({ title: ['基本信息', 'General'], menu: [onWeb('workspace')] }),
  main: (x) => [
    { id: 'note', title: ['简介', 'About'], text: x.note, edit: change('note'), none: ['还没有简介', 'Nothing yet'] },
    { id: 'context', title: ['给每个智能体的背景', 'What every agent is told'], text: x.context, edit: change('context'), none: ['还没写', 'Nothing yet'],
      help: ['工作区里的每个智能体，每次运行都会先读到这段话。适合写大家都要知道的：在做什么、有哪些约定。', 'Every agent of the workspace reads this at the start of every run. Say what all of them have to know: what you work on, and what you agreed on.'] },
  ],
  side: (x, o) => [
    [['名称', 'Name'], { text: x.name, edit: change('name') }],
    [['任务前缀', 'Prefix'], { text: x.prefix, edit: { ...change('prefix'), go: ['改前缀', 'Change it'] } }],
    [['标识', 'Slug'], { text: x.slug, help: ['网址里代表这个工作区的名字，不能改。', 'Stands for the workspace in web addresses. It cannot be changed.'] }],
    '-',
    [['创建', 'Created'], { text: x.created === undefined ? undefined : o.date(x.created) }],
  ],
  sumIcon: 'space', sum: (x) => [x.name, x.prefix && [`任务前缀 ${x.prefix}`, `prefix ${x.prefix}`]],
  fields: {
    name: { label: ['名称', 'Name'] },
    note: { label: ['简介', 'About'] },
    context: { label: ['给每个智能体的背景', 'What every agent is told'] },
    prefix: { label: ['任务前缀', 'Issue prefix'], note: ['所有任务都会重新编号，用旧编号的链接会失效。', 'Every issue gets a new key, and links with the old ones stop working.'] },
  },
};

export const workspaceViews = [peopleView, labelsView, propertiesView, reposView, toolsView, basicsView];
