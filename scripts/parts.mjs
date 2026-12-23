// What another plugin takes of this repository to have the board in its own window (docs/embedding.md): the modules of a page and of the
// logic page in the order they are bundled in, the names it may import from them, the styles, and the worker.

/** The board's window. A module may only import from modules listed before it. */
export const PAGE_MODULES = [
  'shared/util', 'ui/clipboard', 'ui/motion', 'ui/placement', 'ui/loading', 'ui/notice-stack', 'ui/feedback',
  'ui/keys', 'ui/searchbar', 'multica/shared/channel', 'multica/shared/toolresult', 'multica/shared/places', 'multica/shared/folders', 'multica/panel/link',
  'multica/shared/markdown', 'multica/panel/composer', 'multica/shared/branch', 'multica/shared/fields',
  'multica/panel/editor', 'multica/panel/sections', 'multica/panel/commands', 'multica/extensions/format',
  'multica/extensions/section', 'multica/extensions/issueview', 'multica/extensions/page', 'multica/extensions/manage',
  'multica/areas/words', 'multica/areas/draw', 'multica/areas/views/agents', 'multica/areas/views/squads',
  'multica/areas/views/automations', 'multica/areas/views/inbox', 'multica/areas/views/docs', 'multica/areas/views/projects',
  'multica/areas/views/skills', 'multica/areas/views/machines', 'multica/areas/views/tints', 'multica/areas/views/labels',
  'multica/areas/views/properties', 'multica/areas/views/workspace', 'multica/areas/page', 'multica/areas/issues',
  'multica/areas/views/wakeups', 'multica/areas/views/metadata', 'multica/areas/issue', 'multica/panel/panel',
];
export const PAGE_EXPORTS = ['MulticaPanel', 'MulticaLink', 'PLACE_FOOT', 'issueLabel', 'issueWaits', 'mcStatusIcon', 'mcStatusKind',
  // For the page round the window, so that waiting, notices and copying are the same in both.
  'WAIT', 'waitLayer', 'waitButton', 'NoticeStack', 'copyText',
  // The search in a top bar, for a page beside the board's.
  'BarSearch', 'searchBar', 'findsKey', 'findKeyName'];

/** The service behind it. */
export const LOGIC_MODULES = [
  'shared/util', 'multica/shared/channel', 'multica/shared/folders', 'multica/shared/branch', 'multica/service/store',
  'multica/shared/fields', 'multica/shared/markdown', 'multica/extensions/format', 'multica/extensions/store',
  'multica/extensions/service', 'multica/areas/service', 'multica/service/common', 'multica/service/service', 'multica/service/agent',
];
export const LOGIC_EXPORTS = ['MulticaRouter', 'MulticaService', 'MULTICA_TOOL', 'BOARD_READ', 'BOARD_WRITE', 'runBoardTool'];

/** In the order they apply. */
export const STYLES = [
  'multica/panel/panel.css', 'multica/panel/sections.css', 'multica/panel/commands.css', 'multica/extensions/section.css', 'multica/extensions/page.css',
  'multica/areas/page.css', 'ui/loading.css', 'ui/notice-stack.css', 'ui/feedback.css',
];

/** The program Cindy runs beside the plugin; its folder goes into the plugin as it is. */
export const WORKER = 'plugin/node';
/** The tools of the board, as plugin/ghost.json declares them. */
export const TOOLS = ['multica_read', 'multica_update', 'multica_page'];
