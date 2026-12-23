// Only local branch names are accepted. The Node boundary checks these
// independently, then verifies both Git refs and the actual checkout paths.
const bytes = value => new TextEncoder().encode(value).length;
const hexKey = key => typeof key === 'string' && /^[0-9a-f]{6}$/.test(key) && /[a-f]/.test(key);

export function worktreeName(name) {
  return typeof name === 'string' && name.length <= 160 && /^[\p{L}\p{N}_+][\p{L}\p{N}._/+-]*$/u.test(name) &&
    !/^HEAD$/i.test(name) && !name.includes('..') && name.split('/').every(part =>
      part && !part.startsWith('.') && !/\.(?:lock)?$/i.test(part) && bytes(part) <= 240);
}

// The editable prefix stays separate from the immutable part of the preview.
export function generatedBranch(prefix, suffix) {
  if (!hexKey(suffix) || !worktreeName(prefix) || prefix.length > 96) return '';
  const name = prefix + '-' + suffix;
  return worktreeName(name) && bytes(name) <= 255 ? name : '';
}

export function checkoutName(prefix, suffix) {
  return generatedBranch(prefix, suffix).replaceAll('/', '-');
}

// The folder of a checkout. A new branch ends with the key, an existing one (`attach`) keeps its name.
export function projectCheckout(key, branch, attach = false) {
  if (!hexKey(key) || !worktreeName(branch) || (!attach && !branch.endsWith('-' + key))) return '';
  const name = branch.replaceAll('/', '-') + (attach ? '-' + key : '');
  return bytes(name) <= 255 ? '.worktrees/' + name : '';
}
