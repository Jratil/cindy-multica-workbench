// Which folder a task belongs to, from the one its agent works in.

/** A worktree, or a folder in one, by the folders Cindy and the agents keep them in. */
const WORKTREE = /^(.+?)[\\/]+(?:\.(?:cindy-|xdt-)?worktrees|\.claude[\\/]+worktrees)[\\/]+[^\\/]/;

/** The folder a session's project is looked for from: its working folder, a worktree as its repository. */
export function projectRootOf(workingDir) {
  if (typeof workingDir !== 'string' || !workingDir) return '';
  const m = WORKTREE.exec(workingDir);
  return (m ? m[1] : workingDir).replace(/[\\/]+$/, '');
}
