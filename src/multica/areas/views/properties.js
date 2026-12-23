// The custom properties of issues, on the page of the workspace: what each one holds, how many issues have a value for it, and
// what there is to choose from. How a view is written: ../page.js.
import { mcLabel } from '../../panel/editor.js';
import { GRAY, tintDot, tintName, tintRow, freeTint } from './tints.js';
import { onWeb, usedBy } from './labels.js';

const KINDS = { text: ['文本', 'Text'], number: ['数字', 'Number'], select: ['单选', 'Select'], multi_select: ['多选', 'Multi-select'], date: ['日期', 'Date'], checkbox: ['勾选', 'Checkbox'], url: ['链接', 'Link'],
  actor: ['成员', 'Member'], multi_actor: ['多个成员', 'Members'], multi_text: ['多条文本', 'Texts'], multi_url: ['多个链接', 'Links'] };
const CHIPS = 12; // options shown with a property, the others as a number
const MOST = 100; // options one change can name
const choosing = (kind) => kind === 'select' || kind === 'multi_select';

function chips(x, o) {
  const more = x.options.length - CHIPS;
  return x.options.slice(0, more > 0 ? CHIPS : x.options.length).map(mcLabel).join('') + (more > 0 ? `<span class="mc-muted">${o.t(`还有 ${more} 个`, `${more} more`)}</span>` : '');
}

// ── The options in a form ──
// {rows: [{name, color, old}], open, at}: the row whose colors are on show, and what has the focus after a press. A change
// sends all options, each as "Name:#rrggbb", and the board knows one again by its name. So those that are there stay in
// the form, and only a new one has a field for its name.

const blank = (rows) => ({ name: '', color: freeTint(rows.map((r) => r.color)), old: false });
const named = (r) => r.name.trim();

const options = {
  get: (x) => (choosing(x.kind) && x.options.length <= MOST ? { rows: x.options.map((y) => ({ name: y.name, color: y.color || GRAY, old: true })), open: -1, at: '' } : null),
  start: () => ({ rows: [blank([])], open: -1, at: '' }),
  to: (v) => (v ? v.rows.filter(named).map((r) => `${named(r)}:${r.color}`) : []),
  text: (v, { i }) => v.rows[i].name,
  turn(v, { do: what, i, v: color, enter }, text) {
    const rows = [...v.rows], n = Number(i), now = (more) => ({ rows, open: -1, at: '', ...more });
    if (what === 'open') return now({ open: v.open === n ? -1 : n, at: 'tint' + n });
    if (what === 'tint') {
      rows[v.open] = { ...rows[v.open], color };
      return now({ at: 'tint' + v.open });
    }
    if (what === 'drop') {
      rows.splice(n, 1);
      return now({ at: 'add' });
    }
    if (what === 'name') rows[n] = { ...rows[n], name: text };
    if (what === 'name' && !enter) return { ...v, rows };
    // Enter in a name goes on to the next one, and a name that is still empty is the one to fill in.
    const empty = rows.findIndex((r) => !r.old && !named(r));
    if (empty < 0 && rows.length < MOST) rows.push(blank(rows));
    return now({ at: 'name' + (empty < 0 ? rows.length - 1 : empty) });
  },
  own(v, o) {
    const { t, esc } = o, on = (at) => (v.at === at ? ' data-on' : ''), turn = (what, i) => `data-mc="ar-turn" data-key="options" data-do="${what}"${i === undefined ? '' : ` data-i="${i}"`}`;
    const row = (r, i) => {
      const name = named(r) || t('新选项', 'New option'), tint = name + t('：', ': ') + tintName(r.color, t), drop = esc(t(`去掉 ${name}`, `Remove ${name}`));
      return `<div class="ar-opt"><button type="button" class="ar-opt-tint" ${turn('open', i)}${on('tint' + i)} aria-expanded="${v.open === i}" aria-label="${esc(tint)}" title="${t('换颜色', 'Change the color')}">${tintDot(r.color, 14)}</button>` +
        (r.old ? `<span class="ar-opt-name">${esc(r.name)}</span>` : `<input type="text" class="mc-control" data-field="ar-t-options" data-do="name" data-i="${i}"${on('name' + i)} maxlength="60" autocomplete="off" spellcheck="false" aria-label="${t('选项名称', 'Name of the option')}" placeholder="${t('选项名称', 'Name of the option')}">`) +
        `<button type="button" class="mc-ibtn mc-sm" ${turn('drop', i)} aria-label="${drop}" title="${drop}">${o.icon('close')}</button></div>` +
        (v.open === i ? tintRow(o, r.color, tint, turn('tint')) : '');
    };
    return `<div class="ar-opts" role="group" aria-label="${t('选项', 'Options')}">${v.rows.map(row).join('')}${v.rows.length < MOST ?
      `<button type="button" class="mc-btn mc-small mc-ghost" ${turn('add')}${on('add')}>${o.icon('plus')}<span>${t('加一个选项', 'Add an option')}</span></button>` : ''}</div>`;
  },
};

export const propertiesView = {
  key: 'properties', page: 'workspace', icon: 'space', name: ['自定义属性', 'Custom properties'], find: ['搜索自定义属性', 'Search custom properties'], none: ['还没有自定义属性', 'No custom properties yet'], list: 'flat',
  adding: ['新建属性', 'New'],
  groups: { on: '', archived: ['已归档', 'Archived'] }, group: (x) => (x.archived ? 'archived' : 'on'), folded: ['archived'], counts: (x) => !x.archived,
  head: () => ({ help: ['工作区给任务加的字段，在任务右侧填写。', 'Fields the workspace adds to issues. They are filled in beside an issue.'], menu: [onWeb('properties')] }),
  line(x, o) {
    const edit = { act: 'update' };
    return { text: x.name, small: [KINDS[x.kind] || x.kind, usedBy(x), x.note], off: x.archived, html: x.options.length ? chips(x, o) : '', go: !x.archived && edit, menu: x.archived ? [{ act: 'restore' }] : [edit, { act: 'archive' }] };
  },
  fields: {
    name: { label: ['名称', 'Name'] },
    kind: { label: ['类型', 'Type'], words: KINDS, start: 'select', help: ['新建后不能改。', 'It cannot be changed later.'] },
    options: { label: ['选项', 'Options'], required: true, wide: true, when: (v) => (v.kind ? choosing(v.kind) : v.options !== null), ...options,
      help: ['已有的选项要改名，去网页端：这里按名字认它们，换了名字就是另一个选项。还有任务在用的去不掉。', 'Rename an option on the web: here it is known by its name, and another name is another option. One that issues still use cannot be removed.'] },
    note: { label: ['说明', 'Description'], wide: true },
    icon: { label: ['图标', 'Icon'], spare: true, help: ['网页端显示的图标，填它的英文名，例如 flag、tag、shield。', 'The icon on the web, by its name there, such as flag, tag or shield.'] },
  },
  acts: {
    create: { title: ['新建自定义属性', 'New custom property'] },
    // All options are sent, so the form begins with those there are now.
    update: { label: ['编辑', 'Edit'], title: ['编辑自定义属性', 'Edit the custom property'], fresh: true },
    archive: { ask: ['归档后不能再选它，任务上已有的值还在。可以恢复。', 'It is no longer offered. Values on issues stay, and it can be restored.'] },
  },
};
