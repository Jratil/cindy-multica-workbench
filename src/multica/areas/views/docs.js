// The docs of the workspace: a tree of folders, and of one doc its text, what people say about it and the versions before it.
// A change goes along with the revision it was made on, so that nothing is lost of what somebody else wrote meanwhile.
// How a view is written: ../page.js.
const SEEN = { workspace: ['工作区', 'Workspace'], private: ['只有我', 'Only me'] };
const WHO = { workspace: ['工作区所有人', 'Everyone here'], private: ['只有我', 'Only me'] };
const TOP = ['最上层', 'Top level'], NAMELESS = ['没有标题', 'Untitled'], TEXT = { act: 'edit', names: ['content'], label: ['编辑', 'Edit'] };
const NAME = { label: ['改名', 'Rename'], done: ['已改名。', 'Renamed.'] }, MOVED = ['已移动。', 'Moved.'];
const known = { along: (x) => ({ revision: x.revision }), after: ['versions'] };

// The way to something: the folders it is in, the topmost first, and itself.
const way = (x, rows, n = 0) => { const up = n < 40 && rows.find((y) => y.id === x.folder); return [...(up ? way(up, rows, n + 1) : []), x]; };
const path = (list) => list.map((y) => y.title).join(' / ');
const inside = (x, o) => path(way(x, o.rows()).slice(0, -1)) || TOP;

// The folders to put something into, all of them at once and by their paths: for a new one every folder, else those that the same
// people see, without itself and what is in it. Who sees it is a choice of its own.
const places = (r, i, rows, x) => (i ? [] : rows.filter((y) => y.kind === 'folder' && !(x && (y.visibility !== x.visibility || way(y, rows).some((z) => z.id === x.id))))
  .map((y) => ({ id: y.id, name: path(way(y, rows)), meta: x || y.visibility !== 'private' ? '' : SEEN.private })).sort((a, b) => a.name.localeCompare(b.name)));

// Each discussion with the answers in it, those that are still open first.
function talks(rows) {
  const of = new Map();
  for (const c of rows) {
    const top = of.get(c.parent);
    if (top) top.answers.push(c);
    of.set(c.id, top || { ...c, answers: [] });
  }
  return [...new Set(of.values())].sort((a, b) => a.resolved - b.resolved);
}
function talk(c, o) {
  const key = 'talk ' + c.id, open = !c.resolved || !!o.opt(key), answer = { act: 'comment', names: ['text'], with: { parent: { id: c.id } } }, editor = open && o.editor(answer);
  const said = (y) => `<div class="dc-said"><p>${o.person(y.by)}<small>${o.time(y.at, true)}</small></p>${o.markdown(y.text)}</div>`;
  return { mark: o.avatar(c.by), text: o.name(c.by), small: [o.time(c.at, true)], tag: c.resolved && ['已解决', 'Resolved'], go: c.resolved && { opt: [key, !open] },
    acts: [open && !editor && { ...answer, label: ['回复', 'Reply'], icon: 'reply' }], html: open && o.markdown((c.quote && `> ${c.quote}\n\n`) + c.text) + c.answers.map(said).join('') + editor };
}

const by = (who, when, o) => (who === undefined ? undefined : `${o.name(who)} · ${when}`);
const number = (v) => [`第 ${v.version} 版`, `Version ${v.version}`];
const about = (v, o) => [by(v.by, o.time(v.at), o), v.message || (v.from && [`恢复自第 ${v.from} 版`, `Restored from version ${v.from}`])];

export const docsView = {
  key: 'docs', page: 'docs', icon: 'issues', name: ['知识库', 'Docs'], find: ['搜索文档', 'Search docs'], none: ['还没有文档', 'No docs yet'],
  groups: SEEN, group: (x) => x.visibility, tree: { up: (x) => x.folder, branch: (x) => x.kind === 'folder' }, finds: { read: 'find', hint: ['按回车搜索正文', 'Enter searches the texts'] },
  add: [{ act: 'create' }, { act: 'folderCreate' }],
  row(x, o) {
    // What is made in a folder is not an act on the folder.
    const folder = x.kind === 'folder', here = { id: '', with: { folder: { id: x.id }, visibility: x.visibility } };
    return { mark: o.icon(folder ? 'folder' : 'issues'), title: x.title || NAMELESS, sub: o.plain(x.snippet) || inside(x, o),
      menu: folder && [{ act: 'create', ...here }, { act: 'folderCreate', ...here }, { sep: true }, { act: 'folderRename', names: ['title'] }, { act: 'folderMove', names: ['folder'] }] };
  },
  head: (x, o) => ({
    title: x.title || NAMELESS,
    // Seen by others it is in another tree, and stands at the top there.
    chips: [{ icon: 'folder', text: inside(x, o), title: ['放在哪里', 'Where it is'], edit: { act: 'move', names: ['folder'] } },
      { icon: x.visibility === 'private' ? 'user' : 'people', text: WHO[x.visibility] || x.visibility, title: ['谁能看', 'Who can see it'], edit: { act: 'move', names: ['visibility'], with: { folder: null }, done: ['已改好，现在放在最上层。', 'Changed. It stands at the top level now.'] } }],
    main: !o.opt('version') && { ...TEXT, icon: 'pen', quiet: true }, menu: [{ act: 'rename', names: ['title'] }, { web: 'docs/' + x.id, label: ['在网页打开', 'Open on the web'] }],
    note: x.cut && o.t('太长了，这里只有前面一部分。全文和修改请到网页端。', 'Too long to be shown whole here. Read and change it on the web.'),
  }),
  main(x, o) {
    const sub = o.opt('version');
    // An old version takes the place of the text, and says so.
    return [sub ? { id: 'old', part: 'version', args: { sub }, rows: (p) => [p], row: (v) => ({ mark: o.avatar(v.by), text: number(v), small: about(v, o),
      html: o.markdown(v.content) + (v.cut ? `<p class="ar-none">${o.t('太长了，只显示到这里。', 'Too long to be shown whole.')}</p>` : ''),
      acts: [{ act: 'restore', with: { version: v.version }, label: ['恢复到这一版', 'Restore this version'] }, { opt: ['version', ''], label: ['回到现在的', 'Back to the present one'] }] }) } :
      { id: 'text', text: x.content, fold: false, edit: TEXT, none: ['还没有内容', 'Nothing written yet'] },
    { id: 'talk', part: 'comments', title: ['讨论', 'Discussion'], count: true, few: 6, rows: (p) => talks(p.rows), row: (c) => talk(c, o), none: ['还没有讨论', 'No discussion yet'],
      help: ['回复智能体说的话，它会接着处理。新的讨论在网页端选中一段文字开始。', 'An agent goes on working when it gets an answer. A new discussion begins on the web, with a text that is selected.'] }];
  },
  side: (x, o) => [
    [['更新', 'Updated'], { text: by(x.by, o.time(x.updated), o) }],
    // The newest one is the present text. A press shows another in its place.
    [['版本', 'Versions'], o.opt('versions') ? { id: 'versions', part: 'versions', few: 6, links: [[['收起', 'Hide'], { opt: ['versions', false] }]], rows: (p) => p.rows, row(v) {
      const id = v.i ? v.id : '', on = (o.opt('version') || '') === id;
      return { text: id ? number(v) : ['现在的', 'The present one'], small: about(v, o), on, off: !on, go: { opt: ['version', id], shut: true } };
    } } : { html: x.versions === undefined ? undefined : String(x.versions || 1), links: [[['查看', 'Show'], { opt: ['versions', true] }]] }],
    '-',
    [['创建', 'Created'], { text: by(x.creator, o.date(x.created), o) }],
  ],
  sum: (x, o) => [by(x.by, o.day(x.updated), o), x.versions && [`${x.versions} 个版本`, `${x.versions} versions`]], sumIcon: 'auto',
  fields: {
    title: { label: ['标题', 'Title'] }, folder: { label: ['放在哪里', 'Where'], from: ['docs', places], empty: TOP },
    visibility: { label: ['谁能看', 'Who can see it'], words: WHO, start: 'workspace', when: (v) => !v.folder }, content: { label: ['内容', 'Text'] }, text: { label: ['回复', 'Answer'] },
    message: { label: ['这一版的说明', 'A note on this version'], spare: true },
  },
  acts: {
    create: { label: ['新文档', 'New doc'], title: ['新文档', 'New doc'] }, folderCreate: { label: ['新文件夹', 'New folder'], title: ['新文件夹', 'New folder'] },
    edit: known, rename: { ...known, ...NAME }, folderRename: NAME, move: { done: MOVED }, folderMove: { label: ['移动到…', 'Move to…'], done: MOVED },
    restore: { ...known, opts: () => ({ version: '' }), ask: ['现在的内容会换成这一版，以后还能换回来。', 'It takes the place of the present text. You can change back later.'], go: ['恢复', 'Restore'] },
    comment: { go: ['回复', 'Answer'], done: ['已回复。', 'Answered.'] },
  },
};
