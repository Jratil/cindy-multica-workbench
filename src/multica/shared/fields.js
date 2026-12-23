// Stable semantic keys for the view and logic page. A page never supplies CLI syntax.
export const issueFields = Object.freeze({
  title: ['标题', 'Title'], priority: ['优先级', 'Priority'], status: ['状态', 'Status'],
  assignee: ['负责人', 'Assignee'], project: ['项目', 'Project'],
  start: ['开始日期', 'Start date'], due: ['截止日期', 'Due date'],
});
export const issueEnums = Object.freeze({
  status: ['backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done', 'cancelled'],
  priority: ['urgent', 'high', 'medium', 'low', 'none'],
});
export const issueExtras = Object.freeze(['activity', 'properties', 'runs', 'wakeups', 'pulls']);
// The states of an issue that wait for the one who has it.
export const issueWaits = Object.freeze(['in_review', 'blocked']);
// What a list of issues can be asked for, where the program takes it, and whether a state or a priority can be named in the question.
export const listFilters = Object.freeze(['status', 'priority', 'project']);
export const filterWord = v => typeof v === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,79}$/u.test(v);
/** How many issues there are, or 「20+」 when more exist than were read. */
export const countOf = (n, more) => (more && n ? n + '+' : n);
// The words for a status, in the order of a list of issues, and for a priority. One without is shown as the board has it.
export const issueLabels = Object.freeze({
  status: {
    in_progress: ['进行中', 'In progress'], in_review: ['待验收', 'In review'], todo: ['待办', 'To do'], open: ['待处理', 'Open'],
    blocked: ['阻塞', 'Blocked'], backlog: ['待排期', 'Backlog'],
    done: ['已完成', 'Done'], completed: ['已完成', 'Completed'], closed: ['已关闭', 'Closed'],
    cancelled: ['已取消', 'Cancelled'], canceled: ['已取消', 'Canceled'],
  },
  priority: {
    urgent: ['紧急', 'Urgent'], critical: ['紧急', 'Critical'], high: ['高', 'High'],
    medium: ['中', 'Medium'], low: ['低', 'Low'], none: ['无优先级', 'No priority'],
  },
});

export function fieldValue(issue, field) {
  if (field === 'start' || field === 'due') return issue.facts?.[field]?.slice(0, 10) || '';
  return issue[field] || '';
}

export function validChange(field, value) {
  if (typeof field !== 'string' || !Object.hasOwn(issueFields, field) || typeof value !== 'string' || !value ||
      value !== value.trim() || /[\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u.test(value)) return false;
  if (field === 'title') return value.length <= 100 && !/\b(?:bearer\s|password|token|secret|api[-_]?key)\b|https?:\/\/[^/]*@/i.test(value);
  if (Object.hasOwn(issueEnums, field)) return issueEnums[field].includes(value);
  if (field === 'assignee' || field === 'project') return /^(?:0|[1-9]\d{0,2})$/.test(value);
  return /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
