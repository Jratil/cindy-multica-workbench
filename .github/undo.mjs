// Temporary: takes the rules in undo.json away one at a time and tells which of them no test notices.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const [part, parts] = process.argv.slice(2).map(Number);
const plan = JSON.parse(readFileSync(new URL('undo.json', import.meta.url), 'utf8')).filter((_, i) => i % parts === part);
function run(tests) {
  const { status, stdout } = spawnSync(process.execPath, ['--test', ...tests], { encoding: 'utf8', timeout: 180000, windowsHide: true });
  return { passed: status === 0, first: (stdout || '').split('\n').find((line) => /^✖ (?!failing tests)/.test(line)) || '' };
}
const whole = run([...new Set(plan.flatMap((rule) => rule.tests))]);
if (!whole.passed) throw new Error('fails unchanged: ' + whole.first);
for (const { name, file, from, to, tests } of plan) {
  const text = readFileSync(file, 'utf8');
  if (text.split(from).length !== 2) { console.log('?? ' + name); continue; }
  writeFileSync(file, text.replace(from, () => to));
  const { passed, first } = run(tests);
  writeFileSync(file, text);
  console.log((passed ? 'NOT NOTICED ' : 'noticed     ') + name + (passed ? '' : ' — ' + first.slice(2, 100)));
}
