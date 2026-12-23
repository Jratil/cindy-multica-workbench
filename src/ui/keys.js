// What keys are called on the keyboard in front of the page. That is the business of the device that shows it, wherever the
// board's program runs.
const apple = (platform) => /^(mac|iphone|ipad)|darwin/i.test(platform || '');

/** The search. */
export const findKeyName = (platform = globalThis.navigator?.platform) => (apple(platform) ? '⌘F' : 'Ctrl+F');
/** Sending what was written. `alone`: it stands on a key of its own and not in a sentence. */
export const sendKeyName = (alone = false, platform = globalThis.navigator?.platform) => (!apple(platform) ? 'Ctrl+↵' : alone ? '⌘ ↵' : '⌘↵');
/** Copying what is selected. */
export const copyKeyName = (platform = globalThis.navigator?.platform) => (apple(platform) ? '⌘C' : 'Ctrl+C');
