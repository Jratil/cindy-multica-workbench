// The squads, the second tab of the agents' page: who is in one with which part, who leads it, and what each of them is told.
// How a view is written: ../page.js.
import { change } from '../draw.js';
import { plural } from '../words.js';

const HANDOFF = { leader: ['队长安排', 'The leader decides'], direct: ['成员直接交接', 'Members hand on'] };

function member(m, o) {
  const out = { person: m.person };
  // The board notes the word for the part of the leader, which the tag says already.
  return { mark: o.avatar(m.person), text: o.name(m.person), tag: m.leader && ['队长', 'Leader'], small: [m.leader && m.role === 'leader' ? '' : m.role],
    menu: [{ act: 'memberRole', names: ['role'], with: out, row: m }, !m.leader && m.person.kind === 'agent' && { act: 'update', label: ['设为队长', 'Make leader'], with: { leader: m.person } },
      !m.leader && { act: 'memberRemove', with: out }] };
}

export const squadsView = {
  key: 'squads', page: 'agents', icon: 'people', name: ['小队', 'Squads'], find: ['搜索小队', 'Search squads'], none: ['还没有小队', 'No squads yet'],
  filters: { leader: [['队长', 'Leader'], (x) => x.leader?.name] },
  row: (x, o) => ({ mark: o.avatar({ ...x, kind: 'squad' }, ' mc-av-lg'), title: x.name, sub: [x.count !== null && [`${x.count} 个成员`, plural(x.count, 'member')], x.leader && [`队长 ${o.name(x.leader)}`, `led by ${o.name(x.leader)}`]] }),
  head: (x, o) => ({
    mark: o.avatar({ ...x, kind: 'squad' }, ' mc-av-lg'), title: x.name,
    chips: [x.leader && { mark: o.avatar(x.leader, ' ar-small'), text: [`队长 ${o.name(x.leader)}`, `Led by ${o.name(x.leader)}`], edit: change('leader') }],
    main: { give: { kind: 'squad', id: x.id, name: x.name }, label: ['派活', 'Assign work'], icon: 'plus' },
    menu: [{ act: 'update' }, { act: 'delete' }],
  }),
  main: (x, o) => [
    { id: 'members', part: 'members', title: ['成员', 'Members'], count: true, rows: (p) => p.rows, row: (m) => member(m, o), none: ['还没有成员', 'No members yet'], links: [[['添加', 'Add'], { act: 'memberAdd' }]] },
    x.note && { id: 'note', title: ['简介', 'About'], text: x.note, edit: change('note') },
    { id: 'instructions', title: ['小队说明', 'Instructions'], text: x.instructions, edit: change('instructions'), none: ['还没有说明', 'None yet'] },
    { id: 'briefs', part: 'briefs', title: ['每个成员收到的话', 'What each member is told'], help: ['干活时，小队的情况、分工和说明会合成一段话交给成员。', 'At work, each member gets the squad, its parts and the instructions as one text.'],
      rows: (p) => p.rows, none: ['还没有', 'Nothing yet'],
      row: (b) => ({ mark: o.avatar(b.person), text: o.name(b.person), go: { opt: ['brief' + b.i, !o.opt('brief' + b.i)] }, small: [o.opt('brief' + b.i) ? ['收起', 'Hide'] : ['查看', 'Show']], html: o.opt('brief' + b.i) && o.markdown(b.text) }) },
  ],
  side: (x, o) => [
    [['交接', 'Handoff'], { text: x.handoff && (HANDOFF[x.handoff] || x.handoff), edit: change('handoff'),
      help: ['一个成员做完后谁来定下一步：队长安排，或成员自己交给下一个。', 'Who picks the next step when a member is done: the leader, or the members among themselves.'] }],
    '-',
    [['更新', 'Updated'], { text: o.day(x.updated) }],
    [['创建', 'Created'], { text: o.made(x.creator, x.created) }],
  ],
  sum: (x) => [x.handoff && HANDOFF[x.handoff]],
  fields: {
    name: { label: ['名称', 'Name'] },
    leader: { label: ['队长', 'Leader'] },
    person: { label: ['谁', 'Who'] },
    role: { label: ['分工', 'Part'] },
    handoff: { label: ['交接', 'Handoff'], words: HANDOFF },
    note: { label: ['简介', 'About'], rows: 2 },
    instructions: { label: ['小队说明', 'Instructions'] },
  },
  acts: {
    create: { title: ['新建小队', 'New squad'] },
    update: { label: ['编辑资料', 'Edit details'], title: ['编辑小队', 'Edit the squad'], names: ['name', 'note'] },
    memberAdd: { title: ['添加成员', 'Add a member'], after: ['briefs'] },
    memberRole: { label: ['改分工', 'Change the part'], title: ['分工', 'Part'], after: ['briefs'] },
    memberRemove: { label: ['移出小队', 'Take out'], done: ['已移出。', 'Taken out.'], after: ['briefs'] },
    delete: { label: ['归档小队', 'Archive the squad'], ask: ['归档后不能恢复，成员不受影响。', 'An archived squad cannot be brought back. Its members stay.'], go: ['归档', 'Archive'], done: ['已归档。', 'Archived.'], gone: true },
  },
};
