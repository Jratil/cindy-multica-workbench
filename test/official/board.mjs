// A made-up board that answers the official CLI over HTTP: who is signed in, one workspace, and issues with their comments,
// which it keeps for as long as the test runs. `requests` is all it was asked, in order.

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const WHEN = '2026-12-01T03:00:00Z';

export function makeBoard() {
  const token = 'made-up-token', me = { id: id(1), name: 'Lin Cheng', email: 'lin@board.example', language: 'en' };
  const workspace = { id: id(2), name: 'Orchard', slug: 'orchard', issue_prefix: 'ORC' };
  const issues = [], comments = [], requests = [];
  const issue = (more) => {
    const number = issues.length + 1;
    issues.push({ id: id(100 + number), workspace_id: workspace.id, number, identifier: 'ORC-' + number, title: '', description: '', status: 'todo', priority: 'none',
      assignee_type: 'member', assignee_id: me.id, creator_type: 'member', creator_id: me.id, project_id: null, parent_issue_id: null, created_at: WHEN, updated_at: WHEN, ...more });
    return issues.at(-1);
  };
  issue({ title: '在 Windows 上打开看板', description: '第一行\n第二行', status: 'in_progress', priority: 'high' });
  issue({ title: 'Read the "quoted" words' });

  const routes = {
    'GET /api/me': () => me,
    'GET /api/workspaces': () => [workspace],
    ['GET /api/workspaces/' + workspace.id]: () => workspace,
    ['GET /api/workspaces/' + workspace.id + '/members']: () => [{ id: id(3), workspace_id: workspace.id, user_id: me.id, role: 'owner', name: me.name, email: me.email }],
    'GET /api/config': () => ({}),
    'GET /api/issues': () => ({ issues, total: issues.length }),
    'POST /api/issues': (body) => issue(body),
  };
  // What belongs to one issue, which may be named by its key.
  const below = {
    'GET ': (one) => one,
    'GET /comments': (one) => comments.filter((row) => row.issue_id === one.id),
    'POST /comments': (one, body) => {
      comments.push({ id: id(200 + comments.length), issue_id: one.id, workspace_id: workspace.id, author_type: 'member', author_id: me.id, parent_id: null, created_at: WHEN, updated_at: WHEN, ...body });
      return comments.at(-1);
    },
    'GET /children': () => ({ issues: [] }),
  };

  function reply(method, path, body) {
    const route = routes[method + ' ' + path];
    if (route) return route(body);
    const [, key, rest] = /^\/api\/issues\/([^/]+)(.*)$/.exec(path) ?? [], one = issues.find((row) => row.id === key || row.identifier === key);
    return one && below[method + ' ' + rest]?.(one, body);
  }

  async function answer(request, response) {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8'), { pathname } = new URL(request.url, 'https://board.example');
    const found = request.headers.authorization === 'Bearer ' + token ? reply(request.method, pathname, text ? JSON.parse(text) : undefined) : undefined;
    const status = found === undefined ? (request.headers.authorization ? 404 : 401) : 200;
    requests.push({ method: request.method, path: request.url, status, ...(text && { body: JSON.parse(text) }) });
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(found ?? { error: 'not found' }));
  }

  return { token, me, workspace, issues, comments, requests, answer };
}
