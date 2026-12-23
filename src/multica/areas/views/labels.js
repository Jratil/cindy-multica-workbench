// The labels of issues, on the page of the workspace. How a view is written: ../page.js.
import { plural } from '../words.js';
import { tintDot, tintField, freeTint } from './tints.js';

const edit = { act: 'update' };
/** How many issues have it, '' where the board does not say. */
export const usedBy = (x) => (x.count === null ? '' : x.count ? [`${x.count} 个任务`, plural(x.count, 'issue')] : ['没有用到', 'Not used']);

/** What only the web page can do leads to that part of its settings, where the connection has one. */
export const onWeb = (part) => ({ web: 'settings?tab=' + part, label: ['在网页端管理', 'Manage on the web'] });

export const labelsView = {
  key: 'labels', page: 'workspace', icon: 'tag', name: ['标签', 'Labels'], find: ['搜索标签', 'Search labels'], none: ['还没有标签', 'No labels yet'], list: 'flat', adding: ['新建标签', 'New label'],
  line: (x) => ({ mark: tintDot(x.color), text: x.name, small: [usedBy(x), x.note], go: edit, menu: [edit, { act: 'delete',
    ask: x.count === 0 ? ['删除这个标签？没有任务在用。', 'Delete this label? No issue has it.'] : x.count ? [`${x.count} 个任务也会去掉它，不能恢复。`, `${x.count === 1 ? '1 issue loses' : x.count + ' issues lose'} it too. This cannot be undone.`] :
      ['用到它的任务也会去掉它，不能恢复。', 'Issues that have it lose it too. This cannot be undone.'] }] }),
  fields: {
    name: { label: ['名称', 'Name'] },
    color: { label: ['颜色', 'Color'], start: (o) => freeTint(o.rows().map((x) => x.color)), ...tintField },
    note: { label: ['说明', 'Description'] },
  },
  acts: {
    create: { title: ['新建标签', 'New label'] },
    update: { label: ['编辑', 'Edit'], title: ['编辑标签', 'Edit the label'] },
    delete: { gone: true },
  },
};
