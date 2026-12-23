// The page of the squads (src/multica/areas/views/squads.js), the second tab beside the agents, in the real panel on a made-up board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mount, text } from './fixtures/window.js';

const member = async (ui, i, words) => { ui.all('[data-at="members"] [data-key="menu"]')[i].focus(); ui.click(ui.all('[data-at="members"] [data-key="menu"]')[i]); if (words) await ui.pick(words); };

test('a squad shows who is in it, what for, and what each agent in it is told', async () => {
  const ui = await mount({ page: 'squads' });
  assert.deepEqual([ui.rows(), ui.text('.mc-seg-bar button'), ui.chips()], [['体 体验小队 4 个成员 · 队长 小岛助手', '发 发布小队 2 个成员 · 队长 打包机器人'], ['智能体', '小队 2'], ['队长 小岛助手']]);
  assert.deepEqual([ui.sections(), ui.lines('members')], [['成员 4 添加', '简介 编辑', '小队说明 编辑', '每个成员收到的话 ?'], ['小岛助手 队长 前端改动', '评审员 看代码', '文档管家 补说明', '阿 阿杏 定方案']]);
  assert.deepEqual([ui.lines('briefs'), Object.keys(ui.facts()), ui.facts()['交接 ?']], [['小岛助手 查看', '评审员 查看', '文档管家 查看'], ['交接 ?', '更新', '创建'], '队长安排']);
  await ui.press('评审员', '[data-at="briefs"]');
  assert.deepEqual([text(ui.find('.ar-below')), ui.lines('briefs')[1]], ['你在「体验小队」里负责 看代码 。 先由队长拆任务。每个改动至少有一个人看过再合并。', '评审员 收起']);
  await ui.press('评审员', '[data-at="briefs"]');
  assert.equal(ui.all('.ar-below').length, 0);
});

test('members come, go, get another part and lead; the leader cannot be taken out', async () => {
  const ui = await mount({ page: 'squads' }), { known } = ui.board;
  await member(ui, 0);
  assert.deepEqual(ui.menu(), ['改分工']);
  ui.panel.closePop();
  await member(ui, 3);
  assert.deepEqual(ui.menu(), ['改分工', '移出小队'], 'only an agent leads');
  await ui.pick('移出小队');
  assert.deepEqual([ui.sent(), ui.lines('members').length, ui.message()], [[['memberRemove', { person: { kind: 'member', id: known('阿杏') } }]], 3, '已移出。']);
  await member(ui, 1, '改分工');
  assert.deepEqual([ui.find('[data-field="ar-f-role"]').value, ui.all('.mc-pop .mc-field').length], ['看代码', 1]);
  await ui.type('ar-f-role', '看代码和用例');
  await ui.key('Enter');
  assert.deepEqual([ui.sent().at(-1), ui.lines('members')[1]], [['memberRole', { person: { kind: 'agent', id: known('评审员') }, role: '看代码和用例' }], '评审员 看代码和用例']);
  await member(ui, 1, '设为队长');
  assert.deepEqual([ui.sent().at(-1), ui.chips()], [['update', { leader: { kind: 'agent', id: known('评审员') } }], ['队长 评审员']]);
  await ui.press('添加', '[data-at="members"]');
  await ui.press('添加', '.mc-create');
  assert.equal(ui.sent().length, 3, 'somebody has to be chosen');
  await ui.tap('[data-mc="ar-pick"]');
  await ui.pick('夏 夏天');
  await ui.type('ar-f-role', '验收');
  await ui.press('添加', '.mc-create');
  assert.deepEqual([ui.sent().at(-1), ui.lines('members').at(-1)], [['memberAdd', { person: { kind: 'member', id: known('夏天') }, role: '验收' }], '夏 夏天 验收']);
});

test('a change of a member has the texts of the squad read again, and nothing else', async () => {
  const ui = await mount({ page: 'squads' }), { board } = ui;
  board.took();
  await member(ui, 2, '改分工');
  await ui.type('ar-f-role', '写说明');
  await ui.key('Enter');
  assert.deepEqual(board.took(), ['do squads/memberRole 体验小队', 'squads/open 体验小队', 'squads/briefs 体验小队']);
});

test('a member that was taken out is gone also when the board did not say who is left', async () => {
  const ui = await mount({ page: 'squads' }), { board } = ui;
  board.on['areaAct squads/memberRemove'] = (p, real) => { real(); return { ok: true }; };
  await member(ui, 2, '移出小队');
  assert.deepEqual([ui.lines('members'), ui.lines('briefs').length, ui.message()], [['小岛助手 队长 前端改动', '评审员 看代码', '阿 阿杏 定方案'], 2, '已移出。']);
});

test('a squad is made, changed, given work and archived', async () => {
  const ui = await mount({ page: 'squads' }), { board } = ui;
  await ui.press('交接：队长安排');
  await ui.pick('成员直接交接');
  await ui.press('更多', '.ar-hl');
  await ui.pick('编辑资料');
  await ui.type('ar-f-name', '体验组');
  await ui.press('保存', '.mc-create');
  assert.deepEqual([ui.sent(), ui.current(), ui.facts()['交接 ?']], [[['update', { handoff: 'direct' }], ['update', { name: '体验组' }]], '体验组', '成员直接交接']);
  await ui.press('派活', '.ar-hl');
  await ui.type('create-title', '补列表空状态');
  await ui.tap('[data-mc="create-submit"]');
  assert.deepEqual(board.asked.find(([op]) => op === 'create')[1].assignee, { kind: 'squad', id: board.known('体验小队') });
  ui.areas.open('squads');
  await ui.press('更多', '.ar-hl');
  await ui.pick('归档小队');
  await ui.press('归档', '.mc-confirm');
  assert.deepEqual([ui.sent().at(-1), ui.rows(), ui.current()], [['delete', {}], ['发 发布小队 2 个成员 · 队长 打包机器人'], '发布小队']);
  await ui.tap('[data-mc="ar-new"]');
  assert.deepEqual(ui.all('.mc-create .mc-field').map((el) => text(el.querySelector('span'))), ['名称 *', '队长 *', '交接', '简介', '小队说明']);
  await ui.type('ar-f-name', '值班小队');
  await ui.tap('[data-mc="ar-pick"][data-key="leader"]');
  await ui.pick('巡检员');
  await ui.press('新建', '.mc-create');
  assert.deepEqual([ui.sent().at(-1), ui.current()], [['create', { name: '值班小队', leader: { kind: 'agent', id: board.known('巡检员') } }], '值班小队']);
});

test('in English', async () => {
  const ui = await mount({ page: 'squads', lang: 'en' });
  assert.deepEqual([ui.rows()[0], ui.chips(), ui.sections()], ['体 体验小队 4 members · led by 小岛助手', ['Led by 小岛助手'], ['Members 4 Add', 'About Edit', 'Instructions Edit', 'What each member is told ?']]);
});
