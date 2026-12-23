// The page in Cindy's colours and language. In the full view Cindy puts its colours into the page; in the sidebar it hands
// them over with the host context of the MCP Apps SDK.
import { isObj } from '../shared/util.js';

/** Light or dark as Cindy means it: the color-scheme it gives the page, and the system's until that is there. */
export function isDark() {
  const scheme = getComputedStyle(document.documentElement).colorScheme.trim();
  if (scheme === 'dark' || scheme === 'light') return scheme === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** The host context of the sidebar's page, {} when there is none. */
export function hostContext(app) {
  const context = app?.getHostContext?.();
  return isObj(context) ? context : {};
}

/** Colours, fonts and so on as [name, value]: only names of the MCP Apps families, so that none of the page's own is set. */
export function hostVariables(context) {
  const given = isObj(context.styles) && isObj(context.styles.variables) ? context.styles.variables : {};
  return Object.entries(given).filter(([name, value]) => /^--(?:color|font|border|shadow)-[a-z0-9-]{1,60}$/.test(name) &&
    typeof value === 'string' && value.trim() && value.length <= 400);
}

/** Puts the host's theme and variables on the page (page.css reads them); one the host no longer gives goes. */
export function wearHost(context) {
  const root = document.documentElement;
  const theme = context.theme === 'dark' || context.theme === 'light' ? context.theme : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  root.setAttribute('data-host-theme', theme);
  const given = new Map(hostVariables(context));
  for (const name of [...root.style]) if (name.startsWith('--') && !given.has(name)) root.style.removeProperty(name);
  for (const [name, value] of given) root.style.setProperty(name, value.trim());
}

export const langOf = (locale) => (String(locale || '').toLowerCase().startsWith('zh') ? 'zh' : 'en');
