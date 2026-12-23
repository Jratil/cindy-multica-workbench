// Runs in the preview page (preview.mjs): the page of the sidebar with a made-up board behind it instead of Cindy.
//   ?dark ?en        its colours and language
//   ?at=agents       another page of the board, ?issue=LAB-237 an issue
import { areaBoard } from '../test/multica/areas/fixtures/board.js';
import { addProjects } from '../test/multica/areas/fixtures/work.js';
import { addSkills } from '../test/multica/areas/fixtures/skills.js';
import { addMachines } from '../test/multica/areas/fixtures/machines.js';
import { addWorkspace } from '../test/multica/areas/fixtures/workspace.js';
import { addDocs, addInbox } from '../test/multica/areas/fixtures/reading.js';
import { issueBoard } from './issues.js';

export async function startPreview() {
  const given = new URLSearchParams(location.search), lang = given.has('en') ? 'en' : 'zh';
  const areas = areaBoard();
  for (const add of [addProjects, addSkills, addMachines, addWorkspace, addInbox, addDocs]) add(areas);
  const board = issueBoard(areas, { lang });
  const said = (data) => ({ structuredContent: data });
  const page = MulticaWorkbench.boot({
    getHostContext: () => ({ theme: given.has('dark') ? 'dark' : 'light', locale: lang === 'en' ? 'en-US' : 'zh-CN', styles: { variables: {} } }),
    openLink: async ({ url }) => { console.log('open', url); return {}; },
    async callServerTool({ name, arguments: args }) {
      if (name === 'workbench_page') return said({ ok: true, news: { rev: 0, boardRevision: 0, source: '', tasks: board.tasks } });
      return said(['begin', 'end'].includes(args.op) ? { ok: true } : await board.request(args.op, args.payload));
    },
  });
  const ready = async (is) => { for (let i = 0; i < 200 && !is(); i++) await new Promise((resolve) => setTimeout(resolve, 20)); };
  await ready(() => page.visit?.panel.board.rows);
  const { panel } = page.visit, key = given.get('issue');
  await ready(() => panel.areas.asked);
  if (given.has('at')) panel.goTo(given.get('at'));
  else if (key) panel.goTo('issues', panel.board.rows.find((x) => x.key === key));
  await ready(() => !panel.busy);
  document.body.dataset.ready = '';
}
