// The projects by their state, with how far each one is; and of one of them what it is for, how its issues stand, who leads
// it, its dates, and the repositories and folders its agents work in. How a view is written: ../page.js.
import { issueLabels } from '../../shared/fields.js';
import { change } from '../draw.js';

const { status, priority } = issueLabels, { in_progress, completed, cancelled } = status;
const STATES = { in_progress, planned: ['计划中', 'Planned'], paused: ['已暂停', 'Paused'], completed, cancelled };
// The state of an issue whose mark stands for that of a project.
const MARKS = { planned: 'todo', paused: 'backlog' };
const PRIORITIES = { ...priority, none: ['无', 'None'] };
const ACCESS = { workspace: ['工作区所有人', 'Everyone here'], private: ['仅项目成员', 'Its members'] };
// The parts of the bar from left to right, at last whatever is left.
const BAR = [['done', 'green'], ['in_review', 'violet'], ['in_progress', 'blue'], ['blocked', 'red'], ['', 'rest']];

// A day without a time is one of this computer.
const date = (day, o) => (day ? o.date(day + 'T00:00') : '');
const late = (x) => !!x.due && !['completed', 'cancelled'].includes(x.state) && Date.parse(x.due + 'T23:59:59') < Date.now();
const repo = (v) => v.kind !== 'local_directory', folder = (v) => v.kind !== 'github_repo';

// Its emoji, of a text only the first sign, or a folder.
function tile(x, o) {
  const [first] = x.icon ? new Intl.Segmenter().segment(x.icon) : [];
  return first ? `<span class="ar-tile ar-emoji" aria-hidden="true">${o.esc(first.segment)}</span>` : o.tile('folder');
}

// How its issues stand, without the cancelled ones: by those of the part `p`, else by the two numbers of the project.
function bar(x, p, o) {
  const all = p && !p.cut ? p.rows.map((r) => r.status).filter((s) => s !== 'cancelled') : Array.from({ length: x.total }, (_, i) => i < x.done && 'done');
  let left = all.length;
  const parts = BAR.map(([key, tone]) => {
    const n = key ? all.filter((s) => s === key).length : left;
    left -= n;
    return [n, tone, o.w(status[key] || ['其他', 'Others'])];
  }).filter(([n]) => n);
  const said = o.esc(parts.map(([n, , word]) => word + ' ' + n).join(' · '));
  return said && `<span class="ar-stack" role="img" aria-label="${said}" title="${said}">${parts.map(([n, tone]) => `<i class="ar-${tone}" style="flex: ${n}"></i>`).join('')}</span>`;
}

// A repository goes by the end of its address, a folder by its name. The whole of it is said when somebody points at it.
function resource(r, o) {
  const own = !repo(r), full = own ? r.path : r.url, short = full.replace(/\.git$/, '').split(/[\\/:]/).filter(Boolean).slice(own ? -1 : -2).join('/');
  return { mark: o.icon(own ? 'folder' : 'repo'), text: r.label || short || r.kind, title: full, small: [r.ref], go: /^https?:/i.test(r.url) && { url: r.url },
    menu: [{ act: 'resourceUpdate', sub: r.id, names: own ? ['path', 'label'] : ['url', 'ref', 'label'], row: r }, { act: 'resourceRemove', sub: r.id }] };
}

export const projectsView = {
  key: 'projects', page: 'projects', icon: 'folder', name: ['项目', 'Projects'], find: ['搜索项目', 'Search projects'], none: ['还没有项目', 'No projects yet'],
  groups: STATES, group: (x) => x.state, folded: ['cancelled'],
  filters: { lead: [['负责人', 'Lead'], (x) => x.lead?.name] },
  row: (x, o) => ({ mark: tile(x, o), title: x.title, alert: late(x) && ['过了截止日期', 'Past its due date'],
    // Not every board says how far a project is.
    html: x.total == null || x.done == null ? '' : `${bar(x, null, o) || '<i class="ar-stack"></i>'}${x.done}/${x.total}` }),
  head: (x, o) => ({
    mark: tile(x, o), title: x.title,
    chips: [{ mark: o.status(MARKS[x.state] || x.state, 14), tone: { in_progress: 'blue', completed: 'green' }[x.state], text: STATES[x.state] || x.state, edit: { act: 'state', names: ['state'] } },
      { ...(x.lead ? { mark: o.avatar(x.lead, ' ar-small'), text: o.name(x.lead) } : { icon: 'people', text: ['没有负责人', 'No lead'] }), edit: change('lead') },
      { icon: 'cal', tone: late(x) && 'red', text: x.due ? [`${date(x.due, o)} 截止`, `Due ${date(x.due, o)}`] : ['没有截止日期', 'No due date'], edit: change('due') }],
    main: { give: { kind: 'project', id: x.id, name: x.title }, label: ['任务', 'Issue'], icon: 'plus' },
    menu: [change('title', 'icon'), { web: 'projects/' + x.id, label: ['在网页打开', 'Open on the web'] }, { act: 'delete' }],
  }),
  main(x, o) {
    const { data } = o.part('issues');
    return [
      { id: 'about', title: ['描述', 'Description'], text: x.description, edit: change('description'), none: ['还没有描述', 'No description yet'] },
      x.total > 0 && { id: 'bar', html: bar(x, data, o) },
      // Those that are over are there once all are asked for.
      { id: 'issues', part: 'issues', title: ['任务', 'Issues'], count: 'total', none: ['还没有任务', 'No issues yet'], few: data?.rows.filter((r) => !['done', 'cancelled'].includes(r.status)).length,
        help: data?.cut && ['这里是最新的 100 张。', 'These are the newest 100.'], groups: status, group: (r) => r.status, rows: (p) => p.rows,
        row: (r) => ({ mark: o.status(r.status), key: r.key, text: r.title, go: { issue: r }, small: [date(r.due, o)], who: r.assignee && { kind: r.assigneeKind, name: r.assignee } }) },
    ];
  },
  side: (x, o) => [
    [['优先级', 'Priority'], { text: PRIORITIES[x.priority] || x.priority, help: ['在这里只能看，要改请到网页端。', 'Only shown here. Change it on the web.'] }],
    ...['start', 'due'].map((key) => [projectsView.fields[key].label, { text: date(x[key], o) || ['未设置', 'Not set'], edit: change(key) }]),
    [['资源', 'Resources'], { id: 'resources', part: 'resources', rows: (p) => p.rows, row: (r) => resource(r, o), links: [[['添加', 'Add'], { act: 'resourceAdd' }]] }],
    [['可见', 'Seen by'], { text: x.visibility && (ACCESS[x.visibility] || x.visibility), edit: { ...change('visibility', 'members'), title: ['谁能看到', 'Who sees it'] } }],
    '-',
    [['创建', 'Created'], { text: o.made(x.creator, x.created) }],
  ],
  // Who sees a project can be said of every one.
  sumIcon: 'folder',
  sum: (x, o) => [x.priority !== 'none' && PRIORITIES[x.priority] && [`优先级 ${PRIORITIES[x.priority][0]}`, `${PRIORITIES[x.priority][1]} priority`], x.start && [`${date(x.start, o)} 开始`, `From ${date(x.start, o)}`],
    x.resources > 0 && [`${x.resources} 个资源`, `${x.resources} resources`], ACCESS[x.visibility || 'workspace']],
  fields: {
    title: { label: ['名称', 'Name'] },
    icon: { label: ['图标', 'Icon'], help: ['一个表情，放在名称前面。', 'An emoji that stands before the name.'] },
    lead: { label: ['负责人', 'Lead'] },
    state: { label: ['状态', 'State'], words: STATES, start: 'planned' },
    start: { label: ['开始', 'Start'] },
    due: { label: ['截止', 'Due'] },
    description: { label: ['描述', 'Description'] },
    visibility: { label: ['谁能看到', 'Who sees it'], words: ACCESS, start: 'workspace' },
    members: { label: ['添加成员', 'Add members'], when: (v) => v.visibility === 'private', with: 'visibility', help: ['在这里只能添加，要移除请到网页端。', 'People are only added here. Take them out on the web.'] },
    // Of a resource: a repository by its address, or a folder on one of the machines.
    kind: { label: ['种类', 'Kind'], words: { github_repo: ['仓库', 'Repository'], local_directory: ['文件夹', 'Folder'] }, start: 'github_repo',
      help: ['智能体做这个项目时，就在这些仓库和文件夹里干活。', 'Agents work in these repositories and folders for the project.'] },
    url: { label: ['地址', 'Address'], when: repo, required: true },
    ref: { label: ['分支', 'Branch'], when: repo, empty: ['默认分支', 'The default branch'], help: ['也可以是标签或提交。', 'A tag or a commit will do as well.'] },
    machine: { label: ['在哪台机器上', 'On which machine'], when: folder, required: true, from: ['machines', (m) => ({ id: m.id, name: m.name, meta: m.online ? '' : ['不在线', 'offline'] })] },
    path: { label: ['文件夹', 'Folder'], when: folder, required: true, help: ['在那台机器上的完整路径。', 'Its whole path on that machine.'] },
    label: { label: ['显示的名称', 'Shown as'] },
  },
  acts: {
    create: { title: ['新建项目', 'New project'] },
    update: { label: ['编辑资料', 'Edit details'], title: ['编辑项目', 'Edit the project'] },
    delete: { label: ['删除项目', 'Delete the project'], ask: ['删除后不能恢复。里面的任务会留下，不再属于它。', 'It cannot be brought back. Its issues stay, without a project.'], go: ['删除', 'Delete'], gone: true },
    resourceAdd: { title: ['添加资源', 'Add a resource'] },
    resourceUpdate: { label: ['编辑', 'Edit'], title: ['编辑资源', 'Edit the resource'] },
  },
};
