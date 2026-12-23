// The issues of the preview's made-up board: a list, one issue with everything the window can show, and what a change does to
// it, in the shapes of the service (src/multica/service/service.js). The records of the other pages come from the board of the
// tests (test/multica/areas/fixtures). Every name, address and number is invented.
const DAY = 864e5;

/** `areas`: the board of the other pages, asked for what is not known here. */
export function issueBoard(areas, { lang = 'zh', now = Date.now() } = {}) {
  const w = (zh, en) => (lang === 'zh' ? zh : en);
  const at = (days, h, m = 0) => { const d = new Date(now - days * DAY); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const day = (days) => new Date(now + days * DAY).toISOString().slice(0, 10);
  const id = areas.known;
  const [LIN, XING, XIA, SU, ZHOU, CHEN] = [w('林橙', 'Lena'), w('阿杏', 'Amy'), w('夏天', 'Summer'), w('苏木', 'Sam'), w('周舟', 'Zoe'), w('陈默', 'Chen')];
  const [HELPER, PATROL] = [w('小岛助手', 'Island Helper'), w('巡检员', 'Patrol')];
  const [APP, ORDERS, ACCOUNT] = [w('应用体验', 'App experience'), w('订单', 'Orders'), w('账户', 'Account')];
  const person = (name) => (name === HELPER || name === PATROL ? { kind: 'agent', id: id(name), name } : { kind: 'member', id: id(name), name, ...(name === LIN && { me: true }) });

  const row = (key, title, status, priority, project, assignee = LIN, commentCount = 0) => ({ id: id(key), key, title, status, priority, project, assignee,
    ...(person(assignee).kind === 'agent' && { assigneeKind: 'agent' }), mine: assignee === LIN, updated: at(0, 9), commentCount });
  const rows = [
    row('LAB-226', w('首页卡片骨架屏', 'Skeletons for the cards of the start page'), 'in_review', 'medium', APP, LIN, 3),
    row('LAB-230', w('支付回调超时后的重试', 'Retry a payment callback that timed out'), 'blocked', 'urgent', ORDERS, LIN, 5),
    row('LAB-237', w('修正详情页返回时的滚动位置', 'Keep the scroll position on the way back from the details'), 'in_progress', 'high', APP, LIN, 7),
    row('LAB-241', w('收藏夹同步失败时的重试提示', 'Offer a retry when favourites cannot sync'), 'in_progress', 'medium', APP, LIN, 2),
    row('LAB-236', w('补全首页订单状态筛选', 'Add the missing order filters'), 'todo', 'medium', ORDERS),
    row('LAB-235', w('调整批量选择的键盘操作', 'Select several with the keyboard'), 'todo', 'low', APP, LIN, 1),
    row('LAB-233', w('头像上传前先压缩', 'Shrink a picture before it is uploaded'), 'todo', 'medium', ACCOUNT),
    row('LAB-229', w('订单列表分页加载闪烁', 'The order list flickers as it loads'), 'in_progress', 'high', ORDERS, HELPER, 4),
    row('LAB-224', w('退款进度的空状态', 'An empty state for refunds'), 'todo', 'low', ORDERS, XIA),
    row('LAB-221', w('登录页文案统一', 'One tone for the words of the sign-in page'), 'done', 'low', ACCOUNT, HELPER, 2),
    row('LAB-218', w('图片懒加载回归', 'Pictures load late again'), 'done', 'medium', APP, SU, 6),
  ];
  const others = [[{ id: id('LAB-238'), key: 'LAB-238', title: w('记录离开列表时的滚动位置', 'Note the position on leaving the list'), status: 'done', assignee: LIN },
    { id: id('LAB-239'), key: 'LAB-239', title: w('返回时恢复选中项高亮', 'Mark the same row on the way back'), status: 'todo', assignee: HELPER, assigneeKind: 'agent' }]].flat();
  const find = (n) => [...rows, ...others].find((x) => x.id === n);

  const capabilities = Object.fromEntries(['list', 'browse', 'search', 'get', 'comments', 'commentStdin', 'directory', 'reply', 'resolve', 'deleteComment', 'labels', 'assign', 'create',
    'cliScan', 'cliRun', 'subscribe', 'blockers', 'properties', 'description', 'runs', 'rerun', 'cancelRun', 'usage'].map((key) => [key, true]));
  const connection = { id: 'c1', name: w('小岛工作室', 'Island Studio'), user: LIN, workspace: w('小岛工作室', 'Island Studio'), web: 'https://board.example.test', api: 'https://api.example.test', profile: 'island', capabilities };
  const link = (n, alias, key, project) => ({ id: 'b' + n, alias, taskId: 'desk-' + n, connectionId: 'c1', issueId: id(key), key, project });
  let bindings = [link(1, w('滚动位置', 'Scroll position'), 'LAB-237', APP), link(2, w('骨架屏', 'Skeletons'), 'LAB-226', APP), link(3, w('回调重试', 'Callback retry'), 'LAB-230', ORDERS)];

  const labels = [[w('体验', 'UX'), '#5b7fd6'], ['Web', '#3f8f6b'], [w('性能', 'Speed'), '#d9822b'], [w('回归', 'Regression'), '#b0567a']].map(([name, color]) => ({ id: id('label ' + name), name, color }));
  const option = (name) => ({ id: id('option ' + name), name });
  const [STAGE, PLATFORM, TESTER, POINTS, REVIEWED] = [w('环境', 'Stage'), w('平台', 'Platform'), w('验收人', 'Tester'), w('点数', 'Points'), w('已评审', 'Reviewed')];
  const [STAGING, LIVE] = [w('预发', 'Staging'), w('线上', 'Live')];
  const definitions = [
    { name: STAGE, type: 'select', options: [STAGING, LIVE].map(option) }, { name: PLATFORM, type: 'multi_select', options: ['iOS', 'Web', w('安卓', 'Android')].map(option) },
    { name: TESTER, type: 'actor' }, { name: POINTS, type: 'number' }, { name: REVIEWED, type: 'checkbox' },
  ].map((x) => ({ id: id('property ' + x.name), ...x }));
  const value = (name, v, display) => { const { id: n, type } = definitions.find((x) => x.name === name); return { id: n, name, type, value: v, display }; };
  let properties = [value(STAGE, option(STAGING).id, STAGING), value(PLATFORM, [option('iOS').id, option('Web').id], 'iOS, Web'), value(TESTER, id(XIA), XIA), value(REVIEWED, true, '')];
  let subscribers = [LIN, XING, XIA, HELPER].map(person);
  let dependencies = { blockedBy: [find(id('LAB-230'))], blocking: [find(id('LAB-241'))] };

  const said = (name) => `[@${name}](mention://${person(name).kind}/${id(name)})`;
  const comment = (n, author, body, days, h, m, { reply = 0, resolved = false } = {}) => ({ id: id('comment ' + n), author, kind: person(author).kind, body, created: at(days, h, m),
    parentId: reply ? id('comment ' + reply) : null, resolved, mine: author === LIN });
  let comments = [
    comment(1, XING, w(`返回后位置丢了，${said(LIN)} 帮忙看下是不是虚拟列表复用导致的？`, `The position is lost on the way back. ${said(LIN)}, is it the reuse of rows in the list?`), 6, 10, 20),
    comment(2, LIN, w(`是的，复用时 key 变了。先让 ${said(HELPER)} 试着修一下。`, `Yes, their keys change. ${said(HELPER)}, please have a try.`), 6, 10, 41, { reply: 1 }),
    comment(3, HELPER, w('已提交 PR #412：离开路由时记下 `scrollTop`，返回时恢复，并补了 2 个用例。', 'PR #412 is up: it notes `scrollTop` on leaving the route and puts it back, with two tests.'), 0, 11, 8, { reply: 1 }),
    comment(4, XIA, w('平板横屏也要兼容吗？', 'Does it have to work on a tablet as well?'), 0, 11, 12, { resolved: true }),
    comment(5, LIN, w('要，已经一起处理。', 'It does, and it is in there.'), 0, 11, 15, { reply: 4 }),
    comment(6, CHEN, w('PR 里的 `restoreScroll` 在 Safari 上要放进 `requestAnimationFrame`，不然会被布局覆盖。', 'In Safari `restoreScroll` has to wait for `requestAnimationFrame`, or the layout undoes it.'), 0, 11, 30),
  ];
  const run = (n, agent, status, days, h, m, minutes, more = {}) => ({ id: id('own run ' + n), agent, agentId: id(agent), status, started: at(days, h, m), finished: at(days, h, m + minutes), ms: minutes * 6e4, ...more });
  let runs = [run(1, HELPER, 'done', 0, 11, 2, 6), run(2, PATROL, 'failed', 1, 16, 10, 2, { error: w('用例超时', 'A test took too long') })];
  const steps = [['text', w('先看列表组件和返回时的路由守卫。', 'First the list and the guard of the route.')], ['tool', 'Read · VirtualList.tsx'], ['tool', 'Bash · npm test -- list'],
    ['text', w('离开路由时记下 scrollTop，返回后在下一帧恢复。', 'Note scrollTop on leaving, put it back in the next frame.')], ['result', w('已提交 PR #412，新增 2 个用例，全部通过。', 'PR #412 is up, two more tests, all pass.')]];

  const issue = { ...find(id('LAB-237')), creator: XING, updated: at(0, 11, 30), labels: labels.slice(0, 2),
    body: w(`从订单列表进入详情再返回时，列表会跳回顶部，选中项的高亮也丢了。\n\n1. 在订单列表滚动到第 3 屏\n2. 打开任意一张订单\n3. 点「返回」\n\n**期望：**回到原来的位置，选中项保持高亮。[LAB-230](mention://issue/${id('LAB-230')}) 的分页改动可能有关。`,
      `Open an order from the list and go back: the list is at its top again, and no row is marked.\n\n1. Scroll the order list down three screens\n2. Open any order\n3. Press **Back**\n\n**Expected:** the same position, the same row marked. The change in [LAB-230](mention://issue/${id('LAB-230')}) may have to do with it.`),
    references: [{ source: 'Tracker', key: 'DEV-10482', id: '5271', url: 'https://tracker.example.test/i/5271' }],
    facts: { assigneeKind: 'member', creatorKind: 'member', created: at(7, 17), start: day(0), due: day(5), hasProject: true } };
  const EDITABLE = ['title', 'status', 'priority', 'assignee', 'project', 'start', 'due'];
  const detail = (n) => (n === issue.id ? { issue, comments, commentCount: comments.length, workspaceSlug: 'island', editable: EDITABLE, available: ['activity', 'pulls', 'runs'], children: others,
    revision: 3, subscribers, dependencies, properties } : find(n) && { issue: { ...find(n), body: w('先看清楚现象，再决定怎么改。', 'See what happens first, then decide what to change.'), facts: {} }, comments: [], editable: EDITABLE, available: [] });

  const command = (path, summary, kind, uses = []) => ({ path, summary, group: 'core', leaf: true, kind, uses });
  const group = (path, summary) => ({ path, summary, group: 'core', leaf: false, kind: '' });
  const nodes = [group('agent', 'Work with agents'), command('agent list', 'List agents', 'read'), group('issue', 'Work with issues'), command('issue assign', 'Assign an issue', 'change', ['issue']),
    command('issue create', 'Create a new issue', 'change', ['issue']), command('issue get', 'Get issue details', 'read', ['issue']), command('issue list', 'List issues', 'read', ['issue']),
    command('issue timeline', 'Chronological history', 'read', ['issue']), group('issue comment', 'Work with issue comments'), command('issue comment add', 'Add a comment', 'change', ['comment']),
    command('issue comment list', 'List comments', 'read', ['comment']), group('project', 'Work with projects'), command('project list', 'List projects', 'read'), group('workspace', 'Work with workspaces'), command('workspace list', 'List workspaces', 'read')];
  const HELP = { 'issue list': [['--status', 'string', 'Only issues with this status'], ['--limit', 'int', 'At most this many issues'], ['--output', 'string', 'Output format']] };

  const answers = {
    state: () => ({ enabled: true, active: 'c1', connections: [connection], bindings }),
    list: (p) => { const items = p.scope ? rows : rows.filter((x) => x.mine); return { items, hasMore: false, nextOffset: items.length, cachedAt: now - 12e4 }; },
    search: (p) => ({ items: rows.filter((x) => (x.key + x.title).toLowerCase().includes(p.query.toLowerCase())) }),
    glance: () => ({ create: true, at: now, total: 7, waiting: 2, rows: [] }),
    detail: (p) => detail(p.issueId),
    section: (p) => ({ activity: { rows: [{ action: 'status_changed', actor: LIN, after: 'in_progress', when: at(6, 10, 2) }, { action: 'task_completed', actor: HELPER, value: w('6 分钟', '6 min'), when: at(0, 11, 8) }] },
      pulls: { rows: [{ name: 'PR #412', value: w('恢复列表滚动位置', 'Put the scroll position back'), state: 'open', when: at(0, 11, 8) }] } })[p.section] || { rows: [] },
    directory: () => ({ members: [LIN, XING, XIA, SU, ZHOU, CHEN].map(person), agents: [HELPER, PATROL].map(person), squads: [{ id: id(w('体验小队', 'UX squad')), name: w('体验小队', 'UX squad'), count: 4 }], labels,
      projects: [APP, ORDERS, ACCOUNT].map((name) => ({ id: id(name), name })), properties: definitions, cachedAt: now }),
    edit(p) {
      for (const { field, value: v } of p.changes) (field === 'start' || field === 'due' ? issue.facts : issue)[field] = v;
      Object.assign(find(issue.id), { status: issue.status, priority: issue.priority, title: issue.title });
      return { issue: { ...find(issue.id), updated: new Date().toISOString() } };
    },
    comment(p) {
      const made = { id: id('comment new ' + comments.length), author: LIN, kind: 'member', body: p.body, created: new Date().toISOString(), parentId: p.parentId || null, resolved: false, mine: true };
      comments = [...comments, made];
      return { issueId: p.issueId, key: issue.key, commentId: made.id, comment: made };
    },
    commentState(p) {
      comments = p.action === 'delete' ? comments.filter((c) => c.id !== p.commentId) : comments.map((c) => (c.id === p.commentId ? { ...c, resolved: p.action === 'resolve' } : c));
      return {};
    },
    labels: (p) => ({ labels: issue.labels = labels.filter((l) => (issue.labels.includes(l) || p.add.includes(l.id)) && !p.remove.includes(l.id)) }),
    subscribe(p) {
      const who = p.userId ? [XING, XIA, SU, ZHOU, CHEN, LIN, HELPER, PATROL].map(person).find((x) => x.id === p.userId) : person(LIN);
      subscribers = [...subscribers.filter((x) => x.id !== who.id), ...(p.action === 'add' ? [who] : [])];
      return { changed: true, subscribers };
    },
    blocker(p) {
      dependencies = { ...dependencies, blockedBy: [...dependencies.blockedBy.filter((x) => x.id !== p.blockerId), ...(p.action === 'add' ? [find(p.blockerId)] : [])] };
      return { changed: true, dependencies };
    },
    property(p) {
      const { name } = definitions.find((x) => x.id === p.propertyId);
      properties = [...properties.filter((x) => x.name !== name), ...(p.value === null ? [] : [value(name, p.value, String(p.value))])];
      return { changed: true, properties };
    },
    runs: () => ({ runs }),
    runMessages: () => ({ messages: steps.map(([kind, text], i) => ({ seq: i + 1, kind, text, at: at(0, 11, 2 + i) })) }),
    usage: () => ({ usage: { input: 182000, output: 9400, cacheRead: 640000, total: 191400, cost: 1.27 } }),
    rerun: () => ({ changed: true, runs: runs = [{ id: id('own run new ' + runs.length), agent: HELPER, agentId: id(HELPER), status: 'queued', started: new Date().toISOString() }, ...runs] }),
    cancelRun: (p) => ({ changed: true, runs: runs = runs.map((r) => (r.id === p.runId ? { ...r, status: 'cancelled' } : r)) }),
    create(p) {
      const made = { ...row('LAB-24' + (2 + rows.length % 8), p.title, p.status || 'todo', p.priority || 'none', APP), updated: new Date().toISOString() };
      rows.unshift(made);
      return { issue: made };
    },
    unbind(p) { bindings = bindings.filter((b) => b.id !== p.id); return answers.state(); },
    extensionIssue: () => ({ items: [] }),
    cliScan: () => ({ version: '2.6.1', built: '2026-12-03', fingerprint: 'a'.repeat(64), scannedAt: now - 3e5, partial: false, nodes, features: [], location: '~/.multica/bin/multica' }),
    cliHelp: ({ path }) => ({ path, summary: nodes.find((x) => x.path === path)?.summary || '', usage: `multica ${path} [flags]`, kind: nodes.find((x) => x.path === path)?.kind || 'read', args: [], flags: (HELP[path] || []).map(([name, type, desc]) => ({ name, type, desc })) }),
    cliRun: () => ({ code: 0, ms: 412, stdout: '', stderr: '', json: rows.slice(0, 5).map(({ key, title, status, priority }) => ({ key, title, status, priority })) }),
  };
  return {
    tasks: { 'desk-1': 'running', 'desk-2': 'done', 'desk-3': 'awaiting' },
    async request(op, payload) {
      if (!answers[op]) return areas.request(op, payload);
      await new Promise((resolve) => setTimeout(resolve, 40));
      const answer = answers[op](payload);
      return answer ? { ok: true, ...structuredClone(answer) } : areas.request(op, payload);
    },
  };
}
