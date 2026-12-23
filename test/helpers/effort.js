// How much work something is, measured against a fixed piece of work done right before it. A limit in these units holds on a
// slow or busy computer as well; one is about a tenth of a second on a fast one.
const TEXT = 'word -x {a.b} 研发 · 工具 '.repeat(400);

function piece() {
  let n = 0;
  for (let i = 0; i < 700; i++) {
    n += TEXT.replace(/\{([a-z.]+)\}/g, (_, name) => name.toUpperCase()).split(' ').filter((word) => /^[\p{L}-]+$/u.test(word)).length;
    n += JSON.stringify(JSON.parse(JSON.stringify({ TEXT, i }))).length;
  }
  return n;
}

/** Starts to measure. What it returns says how many units were used since. */
export function effort() {
  const user = (since) => process.cpuUsage(since).user;
  const before = process.cpuUsage();
  piece();
  const unit = user(before), started = process.cpuUsage();
  return () => user(started) / unit;
}
