// What the page and the logic page know each other by.
export const PAGE_CHANNEL = 'multica-workbench';
export const PAGE_TOOL = 'workbench_page';
/** A page on show says hello this often, a hidden one this often: the logic page forgets one that is silent for longer. */
export const HELLO_MS = Object.freeze({ visible: 2500, hidden: 60000 });
