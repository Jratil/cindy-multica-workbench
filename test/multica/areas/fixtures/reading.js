// What a program with an inbox, docs, saved views and quick actions adds to the made-up board (board.js), in the shapes the
// real service answers. Every name, ID and text is invented.
//
//   const board = areaBoard();
//   addInbox(board); addDocs(board); addViews(board); addQuickActions(board);
//   board.inbox, board.snoozed, board.archived, board.docs, board.texts, board.versions, board.threads, board.views, board.quick
import { act, field } from './board.js';

const issueOf = (board, key, title) => ({ id: board.known(key), key, title });

// ── The inbox ──

export function addInbox(board) {
  const { known, who, ago, at } = board, issue = (key, title) => issueOf(board, key, title);
  const note = (n, kind, about, by, text, when, more = {}) => ({ id: known('note ' + n), kind, issue: about, title: about?.title || '', by: by && who(by), text, comment: '', read: false, count: 1, at: when, ...more });
  const inbox = [
    note(1, 'agent_question', issue('LAB-237', '修正详情页返回时的滚动位置'), '小岛助手', '返回列表时，要不要连筛选条件一起恢复？', ago(4)),
    note(2, 'new_comment', issue('LAB-229', '订单列表分页加载闪烁'), '小岛助手', '改好了，截图在评论里。闪烁来自重复请求，现在会先留着旧数据，等新的一页到了再换。', ago(12), { count: 3, comment: known('comment 2') }),
    note(3, 'mentioned', issue('LAB-226', '首页卡片骨架屏'), '阿杏', '[@林橙](mention://member/' + known('林橙') + ') 骨架屏的圆角和真实卡片对不上，看下**第二张图**。', ago(40)),
    note(4, 'autopilot_paused', null, null, '连续失败 3 次，已经停下。最近一次：翻译员没有等到词条平台的回答，等了 10 分钟后放弃。恢复之前请先确认词条平台能打开，再到「自动化」里启用它。', at(0, 8, 12), { title: '同步翻译词条' }),
    note(5, 'task_failed', issue('LAB-218', '图片懒加载回归'), '巡检员', '用例超时：lazy-image.test.js 等了 60 秒没有结果', at(1, 15, 3), { read: true, count: 2 }),
    note(6, 'status_changed', issue('LAB-214', '补列表空状态'), '夏天', '', at(1, 11, 20), { read: true }),
    note(7, 'issue_assigned', issue('LAB-233', '头像上传前先压缩'), '周舟', '', at(2, 16, 45), { read: true }),
    note(8, 'children_done', issue('LAB-190', '把颜色改成变量'), null, '', at(3, 10, 5), { read: true }),
    note(9, 'lamp_lit', issue('LAB-188', '替换旧图标'), '苏木', '', at(9, 9, 30), { read: true }),
  ];
  const later = (n, key, title, until, count) => ({ id: known('later ' + n), issue: issue(key, title), until, since: at(1, 18), count });
  const snoozed = [later(1, 'LAB-241', '收藏夹同步失败时的重试提示', at(-1, 9), 2), later(2, 'LAB-235', '调整批量选择的键盘操作', at(-6, 9), 0)];
  const archived = [note(20, 'new_comment', issue('LAB-205', '补全安装说明'), '文档管家', '已经补上，合并了。', at(4, 14, 10), { read: true }), note(21, 'mentioned', issue('LAB-199', '列表骨架屏对齐'), '夏天', '这版可以。', at(6, 9, 50), { read: true })];
  // An act names the row it is about and answers nothing more: the page knows what became of it. What is put aside comes back as it was.
  const aside = new Map(), noteOf = (x) => aside.get(x.id) || note(x.id, 'issue_snoozed', x.issue, null, '', ago(0), { id: x.id });
  const at1 = (list, id) => list.find((x) => x.id === id), move = (from, to) => ({ id }) => { const x = at1(from, id); if (x) { from.splice(from.indexOf(x), 1); to?.unshift(x); } return {}; };
  board.add('inbox', { rows: inbox,
    info: { reads: ['list', 'unread', 'archived', 'snoozed', 'count'], more: [], acts: { read: act(), unread: act(), archive: act(), restore: act(), snooze: act([field('until', 'line', { required: true, max: 40 })]), wake: act(), allRead: act([], { danger: true }) } },
    parts: { archived: () => board.rows(archived), snoozed: () => board.rows(snoozed), unread: () => board.rows(inbox.filter((x) => !x.read)) },
    acts: { read: ({ id }) => { const x = at1(inbox, id); if (x) x.read = true; return {}; }, unread: ({ id }) => { const x = at1(inbox, id); if (x) x.read = false; return {}; }, archive: move(inbox, archived), restore: move(archived, inbox),
      snooze: (p) => { const x = at1(inbox, p.id), y = at1(snoozed, p.id); if (x) aside.set(x.id, x); move(inbox)(p); move(snoozed)(p); snoozed.unshift({ id: p.id, issue: (x || y).issue, until: p.values.until, since: ago(0), count: 0 }); return {}; },
      wake: (p) => { const x = at1(snoozed, p.id); move(snoozed)(p); inbox.unshift(noteOf(x)); return {}; }, allRead: () => { for (const x of inbox) x.read = true; return {}; } } });
  return Object.assign(board, { inbox, snoozed, archived });
}

// ── The docs ──

const RULES = '发布分三步，每一步都有人看过再往下。\n\n## 发布之前\n\n- 相关测试都通过，截图贴在任务里\n- 改动说明写清楚**为什么改**\n- 数据库的改动先在预发跑一遍\n\n## 发布的时候\n\n1. 从 `main` 打标签，例如 `v2.8.0`\n2. 先放 10%，看 20 分钟错误率\n3. 没有异常再全量\n\n> 错误率超过 0.5% 就停下，按「回滚步骤」处理。\n\n## 发布之后\n\n在发布任务里写一句结论，然后关掉它。';

export function addDocs(board) {
  const { known, who, at, ago } = board;
  const folder = (title, up = '', visibility = 'workspace') => ({ id: known('folder ' + title), kind: 'folder', title, folder: up && known('folder ' + up), visibility, updated: at(20) });
  const doc = (title, up = '', { visibility = 'workspace', updated = at(3), revision = 4 } = {}) => ({ id: known('doc ' + title), kind: 'doc', title, folder: up && known('folder ' + up), visibility, updated, revision });
  const docs = [folder('团队'), folder('发布', '团队'), folder('设计'), folder('草稿', '', 'private'),
    doc('新人指南'), doc('发布约定', '发布', { updated: ago(95), revision: 7 }), doc('回滚步骤', '发布'), doc('值班安排', '团队', { updated: at(1, 9) }), doc('颜色与间距', '设计'), doc('随手记', '', { visibility: 'private', revision: 1 }), doc('列表改版想法', '草稿', { visibility: 'private' })];
  const texts = { 发布约定: RULES, 新人指南: '第一天先把应用跑起来，再领一个小任务。\n\n- 账号找阿杏开通\n- 分支按任务号命名', 回滚步骤: '1. 停掉新版本的流量\n2. 切回上一个标签\n3. 在任务里写清楚时间和影响', 值班安排: '', 随手记: '- 列表页的空状态再想想' };
  const record = (x) => ({ ...x, content: texts[x.title] ?? '还没有写完。', versions: versions[x.title]?.length || 1, by: who(x.title === '发布约定' ? '小岛助手' : '林橙'), creator: who('阿杏'), created: at(118) });
  const version = (n, by, when, more = {}) => ({ id: String(n), version: n, title: '发布约定', by: who(by), people: [who(by)], action: 'edit', from: null, message: '', at: when, ...more });
  const versions = { 发布约定: [version(5, '小岛助手', ago(95), { message: '补上灰度的比例' }), version(4, '林橙', at(2, 10, 20), { action: 'restore', from: 2 }), version(3, '夏天', at(6, 17, 5)), version(2, '阿杏', at(30, 11)), version(1, '阿杏', at(118, 9), { message: '第一版' })] };
  const old = (n) => (n < 3 ? '发布分两步。\n\n## 发布之前\n\n- 相关测试都通过' : RULES.replace('先放 10%，看 20 分钟错误率', '先放一部分'));
  const comment = (n, up, by, text, when, more = {}) => ({ id: known('talk ' + n), parent: up ? known('talk ' + up) : '', by: who(by), text, quote: '', resolved: false, at: when, ...more });
  const threads = { 发布约定: [comment(1, 0, '阿杏', '10% 是不是太少了？周末流量低，看不出问题。', at(1, 16, 20), { quote: '先放 10%，看 20 分钟错误率' }), comment(2, 1, '小岛助手', '看了最近三次发布，工作日 10% 大约每分钟 300 个请求，够看。周末可以放到 30%。', at(1, 16, 32)),
    comment(3, 0, '夏天', '回滚步骤的链接能不能放在最前面？', at(5, 10), { resolved: true })] };
  const named = (x) => docs.find((y) => y.id === x.id), inside = (p, x) => { const id = p.values.folder, up = docs.find((y) => y.id === id); Object.assign(x, { folder: id || '', visibility: p.values.visibility || up?.visibility || x.visibility }); };
  const list = () => ({ read: 'list', ...board.rows(docs) }), open = (x) => ({ read: 'open', record: structuredClone(record(x)) });
  const saved = (x, more) => { Object.assign(x, more, { revision: x.revision + 1, updated: ago(0) }); return open(x); };
  let n = 0;
  const make = (x, p) => { x.id = known('made ' + ++n); inside(p, x); return x; };
  const TITLE = field('title', 'line', { required: true, max: 300 }), CONTENT = field('content', 'text', { clear: true, max: 64000 }), FOLDER = field('folder', 'id', { clear: true }), SEEN = field('visibility', 'choice', { values: ['workspace', 'private'] });
  const REVISION = field('revision', 'number', { required: true, min: 1 }), MESSAGE = field('message', 'line', { max: 500 });
  board.add('docs', { rows: docs,
    info: { reads: ['list', 'open', 'versions', 'version', 'comments', 'find'], more: [{ path: 'doc edit', summary: 'Replace quoted text in a doc' }], acts: {
      create: act([TITLE, CONTENT, FOLDER, SEEN, MESSAGE]), edit: act([CONTENT, REVISION, field('title', 'line', { max: 300 }), MESSAGE], { needs: ['content'] }), rename: act([TITLE, REVISION, MESSAGE]), restore: act([field('version', 'number', { required: true, min: 1 }), REVISION, MESSAGE]),
      move: act([FOLDER, SEEN], { needs: ['folder'] }), comment: act([field('parent', 'id', { required: true }), field('text', 'text', { required: true, max: 12000 })]), folderCreate: act([TITLE, FOLDER, SEEN]), folderRename: act([TITLE]), folderMove: act([FOLDER, SEEN], { needs: ['folder'] }) } },
    parts: { versions: (x) => board.rows(versions[x.title] || []), version: (x, p) => ({ record: { ...versions[x.title].find((v) => v.id === p.sub), content: old(Number(p.sub)) } }), comments: (x) => board.rows(threads[x.title] || []),
      find: (x, p) => board.rows(docs.filter((y) => y.kind === 'doc' && (y.title + (texts[y.title] || '')).includes(p.query)).map((y) => { const text = (texts[y.title] || '').replace(/\s+/g, ' '), k = text.indexOf(p.query); return { ...y, match: y.title.includes(p.query) ? 'title' : 'content', snippet: k < 0 ? '' : '…' + text.slice(Math.max(0, k - 8), k + 24) + '…' }; })) },
    acts: {
      create: (p) => { const x = make(doc('', '', { revision: 1 }), p); x.title = p.values.title; texts[x.title] = p.values.content || ''; docs.push(x); return { id: x.id, ...open(x) }; },
      edit: (p, x) => { if (p.values.revision !== x.revision && board.strict) return { ok: false, error: 'CHANGED' }; texts[x.title] = p.values.content; return saved(x); }, rename: (p, x) => { texts[p.values.title] = texts[x.title]; return saved(x, { title: p.values.title }); },
      restore: (p, x) => { texts[x.title] = old(p.values.version); versions[x.title].unshift(version(versions[x.title].length + 1, '林橙', ago(0), { action: 'restore', from: p.values.version })); return saved(x); },
      move: (p, x) => { inside(p, x); return list(); }, comment: (p, x) => { threads[x.title].push(comment('new' + ++n, 0, '林橙', p.values.text, ago(0), { parent: p.values.parent })); return board.part('comments', threads[x.title]); },
      folderCreate: (p) => { const x = make(folder(p.values.title), p); docs.splice(docs.findIndex((y) => y.kind === 'doc'), 0, x); return { id: x.id, ...list() }; }, folderRename: (p, x) => { named(x).title = p.values.title; return list(); }, folderMove: (p, x) => { inside(p, x); return list(); },
    } });
  // An open doc has more than its row.
  board.on['areaRead docs/open'] = (p, answer) => { const a = answer(), x = docs.find((y) => y.id === p.id); return a.ok === false || !x || x.kind !== 'doc' ? { ok: false, error: a.error || 'GONE' } : { record: structuredClone(record(x)), at: Date.now() }; };
  return Object.assign(board, { docs, texts, versions, threads });
}

// ── The issues: saved views and quick actions ──

export function addViews(board) {
  const { known, who, at, ago } = board;
  const view = (name, scope, more = {}) => ({ id: known('view ' + name), name, scope, tab: 'all', project: null, visibility: 'private', owner: who('林橙'), updated: at(5), ...more });
  const row = (key, title, status, more = {}) => ({ ...issueOf(board, key, title), status, priority: 'medium', project: '应用体验', mine: false, updated: ago(200), ...more });
  const views = [view('没修的问题', 'workspace', { visibility: 'workspace' }), view('等我看的', 'my', { tab: 'involved' }), view('下个版本', 'project', { project: { id: known('应用体验'), name: '应用体验' }, visibility: 'workspace' })];
  const issues = { 没修的问题: [row('LAB-230', '支付回调超时后的重试', 'blocked', { priority: 'urgent', assignee: '林橙', mine: true }), row('LAB-229', '订单列表分页加载闪烁', 'in_progress', { priority: 'high', assignee: '小岛助手', assigneeKind: 'agent' }), row('LAB-218', '图片懒加载回归', 'todo', { assignee: '夏天' })],
    等我看的: [row('LAB-226', '首页卡片骨架屏', 'in_review', { assignee: '小岛助手', assigneeKind: 'agent' })], 下个版本: [] };
  board.add('views', { info: { reads: ['list', 'open', 'issues'], more: [], acts: { copy: act([field('name', 'line'), field('visibility', 'choice', { values: ['private', 'workspace'] })]), rename: act([field('name', 'line', { required: true })]), delete: act([], { danger: true }) } },
    rows: views, parts: { issues: (x) => ({ ...board.rows(issues[x.name]), ...(board.cut && { cut: true, total: 240 }) }) } });
  return Object.assign(board, { views, viewed: issues });
}

export function addQuickActions(board) {
  const { known, who, at } = board;
  const action = (name, to, prompt, more = {}) => ({ id: known('quick ' + name), name, note: '', who: to && who(to), missing: false, prompt, visibility: 'public', state: 'active', uses: 3, used: at(1), owner: who('阿杏'), updated: at(8), ...more });
  const quick = [action('看一遍改动', '评审员', '看一遍这个任务的改动，有问题直接写在评论里，没问题就说可以合并。', { note: '合并之前' }), action('写更新说明', '文档管家', '把这个改动写成一句更新说明。'), action('催一下', null, '进展怎么样？今天能给个结论吗？'), action('旧的', '小岛助手', '不用了', { state: 'archived' })];
  board.add('quickActions', { info: { reads: ['list', 'open', 'preview'], more: [], acts: { run: act(), archive: act(), restore: act(), delete: act([], { danger: true }) } }, rows: quick,
    parts: { preview: (x, p) => ({ record: { id: p.sub, text: (x.who ? `[@${x.who.name}](mention://agent/${x.who.id})\n\n` : '') + x.prompt } }) }, acts: { run: () => ({}) } });
  return Object.assign(board, { quick });
}
