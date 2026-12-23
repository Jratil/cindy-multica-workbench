// The page of the projects (src/multica/areas/views/projects.js) in the real panel on a made-up board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBoard } from './fixtures/board.js';
import { addProjects } from './fixtures/work.js';
import { mount, settle, text } from './fixtures/window.js';

const projects = (options) => addProjects(areaBoard(options));
const open = (options = {}) => mount({ board: projects(), page: 'projects', ...options });
const at = (ui, id) => ui.find(`[data-at="${id}"]`);
const lines = (ui) => [...at(ui, 'issues').querySelectorAll('.mc-group-h, .ar-line')].map((el) => (el.className === 'mc-group-h' ? '— ' : '') + text(el));
const parts = (ui) => [...(at(ui, 'bar')?.querySelectorAll('i') || [])].map((el) => [el.className, el.getAttribute('style')].join(' '));
const said = (ui) => at(ui, 'bar')?.querySelector('.ar-stack').getAttribute('aria-label');
const strips = (ui) => ui.all('.ar-list .ar-stack').map((el) => [...el.children].map((x) => x.getAttribute('style').replace('flex: ', '')).join('/'));
const resources = (ui) => [...at(ui, 'resources').querySelectorAll('.ar-card')].map(text);
const fields = (ui) => ui.all('.mc-create .mc-field').map((el) => el.dataset.of);
const day = (days) => { const d = new Date(Date.now() + days * 864e5); return `${d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '年'}${d.getMonth() + 1}月${d.getDate()}日`; };

test('the list says how far each project is, by its state, and which one is late', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  assert.deepEqual(board.took(), ['projects/list', 'projects/open 应用体验', 'info projects', 'projects/issues 应用体验', 'projects/resources 应用体验']);
  assert.deepEqual(ui.rows(), ['进行中 2', '📱 应用体验 8/12', '🧾 订单 3/9', '计划中 1', '👤 账户 0/4', '已完成 2', '🎨 暗色主题 6/6', '🔎 搜索改版 11/11', '已取消 1']);
  assert.deepEqual([strips(ui), ui.find('.ar-list .ar-stack').getAttribute('aria-label')], [['8/4', '3/6', '4', '6', '11'], '已完成 8 · 其他 4']);
  assert.deepEqual(ui.all('.ar-list .ar-red').map((el) => el.getAttribute('aria-label')), ['过了截止日期'], 'the one that is over its day; one that is done never is');
  await ui.tap('[data-mc="ar-fold"][data-key="cancelled"]');
  assert.deepEqual([ui.rows().at(-1), strips(ui).at(-1)], ['旧官网 0/0', ''], 'without an issue there is no way to go, and without an emoji a folder stands for it');
  assert.deepEqual([board.clashed, board.took()], [undefined, []]);
});

test('a board that does not say how far a project is leaves that out', async () => {
  const board = projects();
  for (const x of board.areas.projects.list) Object.assign(x, { done: null, total: null });
  const ui = await mount({ board, page: 'projects' });
  assert.deepEqual(ui.rows().slice(0, 2), ['进行中 2', '📱 应用体验']);
  assert.equal(strips(ui).length, 0);
});

test('a project shows what it is for, how its issues stand, its dates and what its agents work in', async () => {
  const ui = await open();
  assert.deepEqual([ui.chips(), text(at(ui, 'about').querySelector('.mc-markdown'))], [['进行中', '林 林橙', `${day(15)} 截止`], '让常用页面更顺：返回不丢位置、列表不闪、弱网有提示。']);
  assert.deepEqual([said(ui), parts(ui)], ['已完成 8 · 待验收 1 · 进行中 2 · 其他 1', ['ar-green flex: 8', 'ar-violet flex: 1', 'ar-blue flex: 2', 'ar-rest flex: 1']]);
  assert.deepEqual(lines(ui), ['— 进行中 2', 'LAB-241 收藏夹同步失败时的重试提示 林', `LAB-237 修正详情页返回时的滚动位置 ${day(5)} 林`, '— 待验收 1', 'LAB-226 首页卡片骨架屏 林', '— 待办 1', 'LAB-235 调整批量选择的键盘操作 夏']);
  const { 优先级: _, ...facts } = Object.fromEntries(Object.entries(ui.facts()).map(([k, v]) => [k.replace(' ?', ''), v]));
  assert.deepEqual(facts, { 开始: day(-14), 截止: day(15), 资源: 'team/app main 体验走查表 添加', 可见: '工作区所有人', 创建: `林橙 · ${day(-18)}` });
  assert.deepEqual(ui.text('.ar-sum'), [`优先级 高 · ${day(-14)} 开始 · 2 个资源 · 工作区所有人`]);
});

test('issues that are over stand behind the others, or alone when nothing else is left', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  assert.deepEqual(ui.sections(), ['描述 编辑', '任务 13 全部 13']);
  await ui.press('全部 13', '[data-at="issues"]');
  assert.deepEqual([lines(ui).length, lines(ui).filter((x) => x.startsWith('—')), ui.at()], [13 + 5, ['— 进行中 2', '— 待验收 1', '— 待办 1', '— 已完成 8', '— 已取消 1'], 'ar-do opt']);
  await ui.tap('[data-at="issues"] .mc-group-h');
  assert.deepEqual([lines(ui).slice(0, 3), ui.find('[data-at="issues"] .mc-group-h').getAttribute('aria-expanded')], [['— 进行中 2', '— 待验收 1', 'LAB-226 首页卡片骨架屏 林'], 'false']);
  // Nothing but finished ones: they are what there is to see.
  board.issues.搜索改版 = board.issues.应用体验.filter((r) => r.status === 'done').slice(0, 2);
  await ui.row('搜索改版');
  assert.deepEqual([lines(ui).length, ui.sections().at(-1), parts(ui)], [3, '任务 2', ['ar-green flex: 2']]);
  // A state of the board's own stands after those that are known here, by its name.
  board.issues.账户 = [{ ...board.issues.订单[0], status: 'qa_check' }, board.issues.订单[1]];
  await ui.row('账户');
  assert.deepEqual([lines(ui).filter((x) => x.startsWith('—')), said(ui)], [['— 阻塞 1', '— qa_check 1'], '阻塞 1 · 其他 1']);
});

test('the bar goes by the two numbers of the board as long as not all issues are known', async () => {
  const board = projects(), { rows } = board;
  board.areas.projects.parts.issues = (x) => ({ ...rows(board.issues[x.title] || []), total: 131, cut: true });
  const ui = await mount({ board, page: 'projects' });
  assert.deepEqual([said(ui), ui.sections().at(-1), at(ui, 'issues').querySelector('.help-q').getAttribute('aria-label')], ['已完成 8 · 其他 4', '任务 131 ? 全部 13+', '任务：这里是最新的 100 张。']);
  // A program that cannot list the issues of one project: no list, and the bar all the same.
  const older = projects();
  older.areas.projects.info.reads = ['list', 'open', 'resources'];
  const less = await mount({ board: older, page: 'projects' });
  assert.deepEqual([said(less), at(less, 'issues'), older.took().includes('projects/issues 应用体验')], ['已完成 8 · 其他 4', null, false]);
});

test('its state, who leads it and its dates change where they stand', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  await ui.chip(0);
  assert.deepEqual(ui.menu(), ['计划中', '进行中 ✓', '已暂停', '已完成', '已取消']);
  await ui.pick('已完成');
  assert.deepEqual([ui.sent(), ui.chips()[0], ui.message(), ui.at()], [[['state', { state: 'completed' }]], '已完成', '已保存。', 'ar-do state']);
  await ui.chip(1);
  await ui.pick('小岛助手');
  assert.deepEqual([ui.sent().at(-1)[1], ui.chips()[1]], [{ lead: { kind: 'agent', id: board.known('小岛助手') } }, '小岛助手']);
  await ui.chip(2);
  await ui.type('ar-f-due', '2027-03-01');
  await ui.press('保存', '.mc-pop');
  assert.deepEqual([ui.sent().at(-1), ui.chips()[2].includes('3月1日 截止')], [['update', { due: '2027-03-01' }], true]);
  await ui.chip(2);
  await ui.type('ar-f-due', '');
  await ui.press('保存', '.mc-pop');
  assert.deepEqual([ui.sent().at(-1), ui.chips()[2]], [['update', { due: '' }], '没有截止日期']);
});

test('its description is written in its place, and one with something left out is not', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  await ui.press('编辑', '[data-at="about"]');
  await ui.type('ar-f-description', '让常用页面更顺。\n\n- 返回不丢位置');
  await ui.press('保存', '[data-at="about"]');
  assert.deepEqual([ui.sent(), text(at(ui, 'about').querySelector('.mc-markdown'))], [[['update', { description: '让常用页面更顺。\n\n- 返回不丢位置' }]], '让常用页面更顺。 返回不丢位置']);
  Object.assign(board.projects[1], { description: '登录看 …', hidden: ['description'] });
  await ui.row('订单');
  await ui.press('网页端编辑', '[data-at="about"]');
  assert.deepEqual([ui.all('.mc-desc-editing').length, ui.sent().length, ui.message().length > 0], [0, 1, true]);
});

test('an issue opens on the page of the issues, and the way back leads to the project as it is now', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  board.took();
  await ui.tap('[data-at="issues"] .ar-text');
  assert.deepEqual([ui.panel.page, ui.panel.detail.issue.id === board.known('LAB-241'), ui.text('.mc-detail .mc-idkey')], ['issues', true, ['LAB-241']]);
  // Somebody finishes it there. Its project says so, without being asked for again by hand.
  board.issues.应用体验[0].status = 'done';
  Object.assign(board.projects[0], { done: 9 });
  assert.equal(ui.panel.back(), true);
  await settle();
  assert.deepEqual([ui.panel.page, ui.text('.ar-hl h3'), said(ui), ui.rows()[1], lines(ui)[0]], ['area', ['应用体验'], '已完成 9 · 待验收 1 · 进行中 1 · 其他 1', '📱 应用体验 9/12', '— 进行中 1']);
  assert.deepEqual([...new Set(board.took())].filter((x) => x.includes('projects/')).sort(), ['projects/issues 应用体验', 'projects/list', 'projects/open 应用体验', 'projects/resources 应用体验']);
});

test('a new issue begins with the project it is for, and leads back to it', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  board.on.create = (p) => ({ issue: { id: board.known('LAB-245'), key: 'LAB-245', title: p.title, status: 'todo', priority: 'none', project: '应用体验', mine: false } });
  await ui.press('任务', '.ar-hl');
  assert.deepEqual([ui.text('.mc-create-pills [data-key="project"]'), ui.at()], [['应用体验'], 'create-title']);
  await ui.type('create-title', '离线时也能看上次的列表');
  await ui.press('创建', '.mc-create');
  const [, sent] = board.asked.filter(([op]) => op === 'create').at(-1);
  assert.deepEqual([sent.title, sent.project, sent.assignee, ui.panel.page], ['离线时也能看上次的列表', board.known('应用体验'), undefined, 'issues']);
  ui.panel.back();
  await settle();
  assert.deepEqual([ui.panel.page, ui.text('.ar-hl h3')], ['area', ['应用体验']]);
});

test('what was filled in for somebody else does not stay in a new issue nobody has written anything into', async () => {
  const board = projects(), ui = await mount({ board, page: 'agents' });
  await ui.press('派活', '.ar-hl');
  assert.equal(ui.text('.mc-create-pills [data-key="assignee"]')[0].startsWith('小岛助手'), true);
  await ui.press('取消', '.mc-create');
  ui.areas.open('projects');
  await settle();
  await ui.press('任务', '.ar-hl');
  assert.deepEqual([ui.text('.mc-create-pills [data-key="assignee"]'), ui.text('.mc-create-pills [data-key="project"]')], [['负责人'], ['应用体验']]);
  // Something written is kept, and gets the project besides.
  await ui.type('create-title', '写到一半');
  await ui.press('取消', '.mc-create');
  await ui.row('订单');
  await ui.press('任务', '.ar-hl');
  assert.deepEqual([ui.find('[data-field="create-title"]').value, ui.text('.mc-create-pills [data-key="project"]')], ['写到一半', ['订单']]);
});

test('a resource is a repository or a folder on a machine: added, changed and taken out in the side column', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  assert.deepEqual(resources(ui), ['team/app main', '体验走查表']);
  await ui.press('添加', '[data-at="resources"]');
  assert.deepEqual(fields(ui), ['kind', 'url', 'ref', 'label']);
  await ui.press('添加', '.mc-create');
  assert.deepEqual([ui.sent(), ui.text('.mc-create .mc-field-error')], [[], ['这一项要填。']]);
  await ui.type('ar-f-url', 'git@git.example.test:team/web.git');
  await ui.press('添加', '.mc-create');
  assert.deepEqual([ui.sent(), resources(ui).at(-1)], [[['resourceAdd', { url: 'git@git.example.test:team/web.git', kind: 'github_repo' }]], 'team/web']);
  await ui.press('添加', '[data-at="resources"]');
  await ui.press('文件夹', '.mc-create');
  assert.deepEqual(fields(ui), ['kind', 'machine', 'path', 'label']);
  await ui.tap('[data-mc="ar-pick"][data-key="machine"]');
  await ui.pick('工作室 Mac');
  await ui.type('ar-f-path', '/Users/demo/lab');
  await ui.press('添加', '.mc-create');
  assert.deepEqual([ui.sent().at(-1), resources(ui).at(-1)], [['resourceAdd', { kind: 'local_directory', machine: board.known('m1'), path: '/Users/demo/lab' }], 'lab']);
  // Each one by its menu. A repository on the web is looked at in the link card first.
  await ui.press('team/app：更多', '[data-at="resources"]');
  assert.deepEqual(ui.menu(), ['编辑', '移除']);
  await ui.pick('编辑');
  await ui.type('ar-f-ref', 'next');
  await ui.press('保存', '.mc-pop');
  assert.deepEqual([ui.sent().at(-1), resources(ui)[0]], [['resourceUpdate', board.known('resource app'), { ref: 'next' }], 'team/app next']);
  await ui.press('team/app：更多', '[data-at="resources"]');
  await ui.pick('移除');
  assert.deepEqual([ui.sent().at(-1), resources(ui).length, ui.message().split(' | ').at(-1)], [['resourceRemove', board.known('resource app'), {}], 3, '已移除。']);
});

test('who may see it: everybody here, or its members, who can only be added', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  await ui.press('谁能看到：工作区所有人', '.ar-side');
  assert.deepEqual(fields(ui), ['visibility']);
  await ui.press('仅项目成员', '.mc-create');
  assert.deepEqual(fields(ui), ['visibility', 'members']);
  await ui.tap('[data-mc="ar-pick"][data-key="members"]');
  await ui.pick('阿 阿杏');
  ui.panel.closePop(true);
  await ui.press('保存', '.mc-create');
  assert.deepEqual([ui.sent(), ui.facts().可见], [[['update', { visibility: 'private', members: [{ kind: 'member', id: board.known('阿杏') }] }]], '仅项目成员']);
  // One more in a project that is private already: the program takes members only together with that.
  await ui.press('谁能看到：仅项目成员', '.ar-side');
  await ui.tap('[data-mc="ar-pick"][data-key="members"]');
  await ui.pick('夏 夏天');
  ui.panel.closePop(true);
  await ui.press('保存', '.mc-create');
  assert.deepEqual(ui.sent().at(-1), ['update', { members: [{ kind: 'member', id: board.known('夏天') }], visibility: 'private' }]);
});

test('a project is made with its name, shown at once, and deleted after a question in its place', async () => {
  const board = projects(), ui = await mount({ board, page: 'projects' });
  await ui.press('新建');
  assert.deepEqual([fields(ui).slice(0, 7), ui.text('.mc-create .ar-wide')], [['title', 'icon', 'lead', 'state', 'start', 'due', 'description'], ['其他选项 1']]);
  await ui.type('ar-f-title', '离线可用');
  await ui.type('ar-f-icon', '✈️');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent(), ui.text('.ar-hl h3'), ui.chips(), ui.message(), ui.rows().includes('✈️ 离线可用 0/0')], [[['create', { title: '离线可用', icon: '✈️', state: 'planned', visibility: 'workspace' }]], ['离线可用'], ['计划中', '没有负责人', '没有截止日期'], '已新建。', true]);
  await ui.press('更多', '.ar-hl');
  assert.deepEqual(ui.menu(), ['编辑资料', '在网页打开', '删除项目', 'project progress']);
  await ui.pick('删除项目');
  assert.deepEqual([text(ui.find('.mc-confirm span')), ui.sent().length, ui.at()], ['删除后不能恢复。里面的任务会留下，不再属于它。', 1, 'ar-no']);
  await ui.press('删除', '.mc-confirm');
  assert.deepEqual([ui.sent().at(-1), ui.rows().some((x) => x.includes('离线可用')), ui.message().split(' | ').at(-1)], [['delete', {}], false, '已删除。']);
});

test('what the program has no command for is only shown, the priority with every program', async () => {
  const board = projects(), { info } = board.areas.projects;
  info.acts = { update: { ...info.acts.update, fields: info.acts.update.fields.filter((f) => f.name === 'title') } };
  const ui = await mount({ board, page: 'projects' });
  assert.deepEqual([ui.all('.mc-statebar button').length, ui.all('.ar-side .mc-pv').filter((el) => el.tagName === 'BUTTON').length, ui.all('.ar-side .mc-link').length, ui.text('.mc-new').includes('新建')], [0, 0, 0, false]);
  const all = await open(), priority = [...all.all('.ar-fact')].find((el) => text(el).startsWith('优先级'));
  assert.deepEqual([text(priority), priority.querySelectorAll('.mc-pv')[0].tagName, priority.querySelector('.help-q').getAttribute('aria-label')], ['优先级 ? 高', 'SPAN', '优先级：在这里只能看，要改请到网页端。']);
});

test('names and icons from the board are text, of an icon only the first sign', async () => {
  const board = projects();
  Object.assign(board.projects[0], { title: '<b>粗</b>', icon: '<img src=x>' });
  Object.assign(board.projects[1], { icon: '👩‍🚀🚀' });
  const ui = await mount({ board, page: 'projects' });
  assert.deepEqual([ui.rows()[1], ui.rows()[2], ui.text('.ar-hl h3'), ui.all('.ar-hl img').length], ['< <b>粗</b> 8/12', '👩‍🚀 订单 3/9', ['<b>粗</b>'], 0]);
});

test('the page speaks English', async () => {
  const ui = await open({ lang: 'en' });
  assert.deepEqual(ui.rows().filter((x) => /^[A-Z]/.test(x)), ['In progress 2', 'Planned 1', 'Completed 2', 'Cancelled 1']);
  assert.deepEqual([said(ui), ui.chips()[0], ui.chips()[2].startsWith('Due '), Object.keys(ui.facts()), ui.sections()], ['Done 8 · In review 1 · In progress 2 · Others 1', 'In progress', true, ['Priority ?', 'Start', 'Due', 'Resources', 'Seen by', 'Created'], ['Description Edit', 'Issues 13 All 13']]);
  assert.equal(/[\u4e00-\u9fff]/.test([...ui.all('.ar-side'), ...ui.all('.ar-sum'), ui.find('.mc-listfoot .mc-ibtn')].map(text).join(' ').replace(/小岛工作室|林橙|林|体验走查表/g, '')), false);
});
