// npm run preview: writes dev/preview.html, the plugin's page on a made-up board. Any browser opens it, without Cindy.
import fs from 'node:fs';
import path from 'node:path';
import { bundle, outputs } from '../scripts/build.mjs';

const FIXTURES = ['board', 'work', 'skills', 'machines', 'workspace', 'reading'].map((name) => '../test/multica/areas/fixtures/' + name);

/** The preview as one document. */
export function preview() {
  const page = outputs().get('plugin/sidebar.html'), from = page.indexOf('<script type="module">');
  const script = bundle([...FIXTURES, '../dev/issues', '../dev/preview'], { tail: 'startPreview();', banner: 'The made-up board of the preview.' });
  return page.slice(0, from) + `<script>\n${script.replace(/<\/script/gi, '<\\/script')}\n</script>\n</body>\n</html>\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = path.join(import.meta.dirname, 'preview.html');
  fs.writeFileSync(file, preview());
  console.log('open ' + file);
}
