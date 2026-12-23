// The inbox: a row for each issue with who did what to it last. A press opens the issue, at the comment it is about, and its
// row counts as read. The tabs are lists of one area, the first two of them the same one. How a view is written: ../page.js.

// What happened, as it stands behind the name of who did it. With a third word the board says it by itself.
const KINDS = {
  agent_question: ['在等你回答', 'has a question for you'], mentioned: ['提到了你', 'mentioned you'], new_comment: ['评论了', 'commented'], reaction_added: ['回应了你', 'reacted to you'],
  issue_assigned: ['把它交给了你', 'assigned it to you'], unassigned: ['不再交给你', 'took it off your list'], assignee_changed: ['换了负责人', 'changed the assignee'], issue_created: ['新建了它', 'created it'],
  issue_subscribed: ['让你关注它', 'has you follow it'], status_changed: ['改了状态', 'changed the status'], priority_changed: ['改了优先级', 'changed the priority'], start_date_changed: ['改了开始日期', 'changed the start date'],
  due_date_changed: ['改了截止日期', 'changed the due date'], task_failed: ['没有做完', 'did not get it done'], quick_create_done: ['写好了这个任务', 'wrote this issue'], project_owner_joined: ['加入了项目', 'joined the project'],
  doc_comment: ['评论了文档', 'commented on a doc'], doc_mentioned: ['在文档里提到了你', 'mentioned you in a doc'], app_action_requested: ['要用应用做一件事，等你同意', 'asks you to allow something in an app'],
  app_action_reminder: ['还在等你同意', 'still waits for you to allow it'], app_connect_requested: ['需要你先连上应用', 'needs you to connect an app'],
  issue_snoozed: ['推迟的时间到了', 'Back from later', 1], children_done: ['子任务都结束了', 'All its sub-issues are done', 1], blockers_done: ['它等的任务都结束了', 'Nothing it waited for is open any more', 1],
  autopilot_paused: ['自动化停下了', 'The automation was paused', 1], autopilot_quota_exceeded: ['自动化的次数用完了', 'The automations have used up their runs', 1], quick_create_failed: ['没能写成任务', 'The issue was not written', 1],
  quick_create_unconfirmed: ['不确定任务有没有建成', 'It is not certain that the issue was made', 1], app_action_result: ['应用做完了', 'The app has finished', 1], app_tool_calls_quota_exceeded: ['应用的次数用完了', 'The apps have used up their calls', 1],
};
const NEW = (x) => x.read === false, BACK = { label: ['移回收件箱', 'Back to the inbox'], done: ['已移回收件箱。', 'It is back in the inbox.'], gone: true, after: ['inbox', 'inboxAll'] };

function happened(x, o) {
  const [zh, en, alone] = KINDS[x.kind] || ['有新消息', 'has news'], text = o.plain(x.text);
  return (x.by && !alone ? o.name(x.by) + ' ' : '') + o.t(zh, en) + (text && o.t('：', ': ') + text);
}

// Nine in the morning so many days from now, by the clock of this computer.
const nine = (days, now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 9);

// Until when it can be put aside: for three hours if that is still today, until tomorrow or Monday morning, or until any moment.
// The full hour is that of this computer's clock: some zones are half an hour off the others.
function laters(o) {
  const now = new Date(), soon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + (now.getMinutes() ? 4 : 3)), monday = (8 - now.getDay()) % 7 || 7;
  const until = (at, zh, en) => { const iso = at.toISOString(), clock = o.time(iso, true).split(' ').at(-1); return { act: 'snooze', with: { until: iso }, label: [`推迟到${zh} ${clock}`, `Snooze until ${en} ${clock}`] }; };
  return [soon.getDate() === now.getDate() && until(soon, '今天', 'today'), until(nine(1), '明天', 'tomorrow'), monday > 1 && until(nine(monday), '下周一', 'Monday'), { act: 'snooze', names: ['until'], label: ['推迟到别的时间…', 'Snooze until another time…'] }];
}

const row = (x, o) => {
  const key = 'text ' + x.id, open = o.opt(key), fresh = NEW(x), also = fresh && { act: 'read', id: x.id };
  return {
    mark: (fresh ? `<b class="sr-only">${o.t('未读', 'Unread')}</b>` : '') + (x.by ? o.face(x.by, fresh && 'blue') : o.tile('inbox', fresh ? 'blue' : 'plain')),
    key: x.issue?.key, text: x.issue?.title || x.title, small: [x.count > 1 && [`${x.count} 条`, `${x.count} updates`], o.time(x.at)], why: happened(open ? { ...x, text: '' } : x, o),
    // One without an issue has no other place for its text, so that opens below it.
    go: x.issue ? { issue: x.issue, comment: x.comment, also } : { opt: [key, !open], also }, html: open && o.markdown(x.text),
    acts: [{ act: 'archive', icon: 'archive', bare: true, label: ['归档', 'Archive'] }], menu: [{ act: fresh ? 'read' : 'unread' }, { act: 'archive' }, { sep: true }, ...(x.issue ? laters(o) : [])],
  };
};

const tab = (key, read, icon, name, none, more) => ({
  key, page: 'inbox', area: 'inbox', read, list: 'flat', icon, name, none, find: ['搜索收件箱', 'Search the inbox'], line: row, add: [], adding: ['全部标为已读', 'Mark all as read'], ...more,
  fields: { until: { label: ['什么时候再出现', 'When it comes back'], as: 'moment' } },
  acts: {
    read: { label: ['标为已读', 'Mark as read'], done: '', turns: { read: true } }, unread: { label: ['标为未读', 'Mark as unread'], done: '', turns: { read: false } },
    archive: { gone: true, after: ['inboxArchived'], undo: 'restore' }, restore: BACK, wake: BACK,
    snooze: { go: ['推迟', 'Snooze'], done: ['已推迟。', 'Snoozed.'], gone: true, after: ['inboxSnoozed'], undo: 'wake', start: (x) => ({ until: x.until || nine(1).toISOString() }) },
    allRead: { ask: ['收件箱里的都标为已读？', 'Mark everything in the inbox as read?'], go: ['标为已读', 'Mark as read'], done: ['都标为已读了。', 'Everything is read.'], turns: { read: true } },
  },
});
const add = (rows) => (rows.some(NEW) ? [{ act: 'allRead', icon: 'tick' }] : []);

export const inboxViews = [
  // One that was read here stays where it is until the list is read again.
  tab('inbox', 'list', 'inbox', ['未读', 'Unread'], ['都看过了', 'Nothing new'], { called: ['收件箱', 'Inbox'], only: NEW, counts: NEW, waits: NEW, add }),
  tab('inboxAll', 'list', 'issues', ['全部', 'All'], ['收件箱是空的', 'The inbox is empty'], { add }),
  tab('inboxSnoozed', 'snoozed', 'auto', ['已推迟', 'Snoozed'], ['没有推迟的', 'Nothing is snoozed'], { line: (x, o) => ({ mark: o.tile('auto'), key: x.issue?.key, text: x.issue?.title, small: [o.time(x.until, true)],
    why: x.count ? o.t(`这期间有 ${x.count} 条新消息`, `${x.count} updates since`) : '', go: x.issue && { issue: x.issue }, acts: [{ act: 'wake', ...BACK }], menu: [{ act: 'wake', ...BACK }, { sep: true }, ...laters(o)] }) }),
  tab('inboxArchived', 'archived', 'archive', ['归档', 'Archived'], ['最近 30 天没有归档的', 'Nothing archived in the last 30 days'], { end: ['只有最近 30 天的', 'Of the last 30 days only'],
    line: (x, o) => ({ ...row({ ...x, read: true }, o), acts: [{ act: 'restore', ...BACK }], menu: [{ act: 'restore', ...BACK }] }) }),
];
