// The plain values agents and integrations keep with an issue, under names of their own: one section of its side column
// (../issue.js). How a view is written: ../page.js.

// A yes or no is a switch. A value that is not shown as it is stored can only go: saving what is shown would spoil it.
function entry(m) {
  const { key, kind, value, hidden } = m, set = { act: 'set', names: ['value'], with: { key, kind }, row: m }, flips = kind === 'bool', edits = !hidden && !flips;
  return { key, text: flips ? '' : value, small: [hidden && (value ? ['没有显示全', 'Not all of it'] : ['已隐藏', 'Hidden'])], title: hidden ? ['可能有密钥，或者太长，所以没有全部显示。', 'It may hold a key, or be too long, so not all of it is shown.'] : value,
    go: edits && set, by: [/^https?:\/\/\S+$/i.test(value) && { url: value, label: ['打开', 'Open'], link: true }],
    // The switch says itself that it was changed.
    flip: flips && [value === 'true', { act: 'set', with: { key, kind, value: String(value !== 'true') }, done: '' }], menu: [edits && { ...set, label: ['改值', 'Change'] }, { act: 'remove', with: { key } }] };
}

export const metadataView = {
  key: 'metadata', page: 'issue', name: ['附加信息', 'Metadata'], list: 'none', whole: true,
  main: (x, o) => [{ id: 'metadata', part: 'list', title: metadataView.name, count: o.part('list').data?.rows.length || undefined, few: 8, rows: (p) => p.rows, row: entry,
    help: ['智能体和集成记在任务上的值，接着干活时会用到。', 'What agents and integrations keep with the issue for the next run.'],
    links: [[['添加', 'Add'], { act: 'set', names: ['key', 'value', 'kind'], title: ['添加附加信息', 'Add metadata'], go: ['添加', 'Add'], done: ['已添加。', 'Added.'], start: () => ({ kind: 'string' }) }]] }],
  fields: {
    key: { label: ['名称', 'Name'], help: ['用字母、数字、点、横线或下划线，例如 waiting_on。', 'Letters, digits, dots, dashes and underscores, as in waiting_on.'] },
    value: { label: ['值', 'Value'] },
    kind: { label: ['种类', 'Kind'], words: { string: ['文字', 'Text'], number: ['数字', 'Number'], bool: ['是或否', 'Yes or no'] } },
  },
  acts: { remove: { ask: ['移除后智能体就读不到它了。', 'Agents can no longer read it then.'] } },
};
