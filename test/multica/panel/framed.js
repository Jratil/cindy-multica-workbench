// The panel in a frame like the page's (src/app/page.html), without the rest of it.
import { MulticaPanel } from '../../../src/multica/panel/panel.js';

/** The page of the window: its bar, and below it the element the panel draws into. */
export function emptyWindow(doc) {
  const [root, bar, body] = ['section', 'header', 'div'].map((tag) => doc.createElement(tag));
  root.append(bar, body);
  doc.body.append(root);
  return root;
}

/** The panel with `options` in the window `root`. */
export function framed(doc, options, root = emptyWindow(doc)) {
  const [bar, body] = root.children;
  const panel = new MulticaPanel({ root: body, bar, lang: 'zh', changed() {}, invalidateRead() {}, statusOf: () => null, grouped: () => false, onPlace() {}, ...options });
  return { root, bar, panel };
}
