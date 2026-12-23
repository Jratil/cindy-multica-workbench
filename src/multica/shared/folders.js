// The folders and programs of the computer the board runs on. The page may be open on another device, so what system that
// is shows in its paths and never in the browser.

/** A worktree, or a folder in one, by the folders Cindy and the agents keep them in. */
const WORKTREE = /^(.+?)[\\/]+(?:\.(?:cindy-|xdt-)?worktrees|\.claude[\\/]+worktrees)[\\/]+[^\\/]/;

/** The folder a session's project is looked for from: its working folder, a worktree as its repository. */
export function projectRootOf(workingDir) {
  if (typeof workingDir !== 'string' || !workingDir) return '';
  const m = WORKTREE.exec(workingDir);
  return (m ? m[1] : workingDir).replace(/[\\/]+$/, '');
}

/** Whether a path is one of Windows: on a drive, or in the home folder with its slashes. */
export const windowsPath = (path) => typeof path === 'string' && /^(?:[A-Za-z]:[\\/]|~\\)/.test(path);

/** The multica program in a folder. */
export const programIn = (folder) => folder.replace(/[\\/]$/, '') + (windowsPath(folder) ? '\\multica.exe' : '/multica');

/** A path as it is compared with others: Windows takes both slashes and does not tell upper from lower case. */
export const placeKey = (path) => (windowsPath(path) ? path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() : path);
export const samePlace = (a, b) => placeKey(a) === placeKey(b);
