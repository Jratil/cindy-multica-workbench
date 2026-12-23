// Moments, spans and schedules in a few words, for the pages of the areas. `t(zh, en)` picks the language. What cannot be
// read gives '', and the page then shows it as it was written or leaves it out.
const DAY = 864e5;
const WEEK = [['日', 'Sunday'], ['一', 'Monday'], ['二', 'Tuesday'], ['三', 'Wednesday'], ['四', 'Thursday'], ['五', 'Friday'], ['六', 'Saturday']];
const DAYS = WEEK.map(([, name]) => name.slice(0, 3).toUpperCase());
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NEAR = new Map([[-1, ['昨天', 'yesterday']], [0, ['今天', 'today']], [1, ['明天', 'tomorrow']]]);
const NAMED = { '@hourly': '0 * * * *', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@weekly': '0 0 * * 0', '@monthly': '0 0 1 * *',
  '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *' };

const two = (n) => String(n).padStart(2, '0');
const clock = (at) => two(at.getHours()) + ':' + two(at.getMinutes());
const midnight = (at) => new Date(at).setHours(0, 0, 0, 0);
const date = (at, now, t) => {
  const [y, m, d] = [at.getFullYear(), at.getMonth(), at.getDate()], other = y !== new Date(now).getFullYear();
  return t(`${other ? y + '年' : ''}${m + 1}月${d}日`, `${MONTHS[m]} ${d}${other ? ', ' + y : ''}`);
};
/** A date for a text or a number that is one, else null. */
export function momentOf(v) {
  const at = new Date(v || NaN);
  return Number.isFinite(at.getTime()) ? at : null;
}
// The moment and how many days it is from today: -1 is yesterday.
function moment(iso, now) {
  const at = momentOf(iso);
  return at && { at, days: Math.round((midnight(at) - midnight(now)) / DAY) };
}

/** The day something was: 今天, 昨天, 3 天前, 9月8日. */
export function dayWords(iso, t, now = Date.now()) {
  const m = moment(iso, now);
  if (!m) return '';
  return NEAR.has(m.days) ? t(...NEAR.get(m.days)) : m.days < 0 && m.days > -7 ? t(`${-m.days} 天前`, `${-m.days} days ago`) : date(m.at, now, t);
}

/** The date of a moment: 9月8日, with the year when it is another one. */
export function dateWords(iso, t, now = Date.now()) {
  const m = moment(iso, now);
  return m ? date(m.at, now, t) : '';
}

/** A moment: 今天 09:00, 昨天 17:40, 9月13日. With `exact` the time of day stands behind a date as well. */
export function timeWords(iso, t, { now = Date.now(), exact = false } = {}) {
  const m = moment(iso, now);
  if (!m) return '';
  const near = NEAR.get(m.days);
  return near ? t(...near) + ' ' + clock(m.at) : date(m.at, now, t) + (exact ? ' ' + clock(m.at) : '');
}

/** How long something took: 18 分, 1 小时 5 分. `fine` tells the seconds of a few minutes too, `going` is for what goes on: 12 分钟. */
export function spanWords(ms, t, { fine = false, going = false } = {}) {
  if (!(ms >= 0)) return '';
  const s = Math.round(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60);
  const minutes = (n) => t(n + (going ? ' 分钟' : ' 分'), n + ' min');
  if (s < 60) return t(`${s} 秒`, `${s} s`);
  if (h) return t(`${h} 小时`, `${h} h`) + (m % 60 ? ' ' + minutes(m % 60) : '');
  return minutes(m) + (fine && m < 10 && s % 60 ? t(` ${s % 60} 秒`, ` ${s % 60} s`) : '');
}

// The numbers a field of a schedule names, as in 1,3-5 or MON-FRI. null for a star, a step and anything else.
function numbers(text, from, to, names = []) {
  const out = new Set();
  for (const part of text.split(',')) {
    const ends = part.split('-').map((x) => (names.includes(x) ? names.indexOf(x) + from : /^\d{1,2}$/.test(x) ? Number(x) : NaN));
    const [a, b = a] = ends;
    if (ends.length > 2 || !(a >= from && a <= b && b <= to)) return null;
    for (let n = a; n <= b; n++) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}
// A step that comes at even distances: one that does not divide the hour or the day begins anew with each of them.
const stepOf = (text, whole) => {
  const n = Number(/^\*\/([1-9]\d?)$/.exec(text)?.[1]);
  return whole % n === 0 && n < whole ? n : 0;
};
const every = (text) => text === '*' || text === '?';

// The days of a schedule: {text, daily}, null when they take more than a few words.
function daysOf(dom, month, dow, t) {
  if (!every(dow)) {
    if (!every(dom) || !every(month)) return null; // either of the two days counts then, which reads like both
    const all = numbers(dow, 0, 7, DAYS), set = all && [...new Set(all.map((n) => n % 7))].sort((a, b) => a - b);
    if (!set) return null;
    if (set.length === 7) return { text: t('每天', 'every day'), daily: true };
    const said = set.join('');
    if (said === '12345') return { text: t('工作日', 'weekdays') };
    if (said === '06') return { text: t('周末', 'weekends') };
    return { text: set.length === 1 ? t('每周' + WEEK[set[0]][0], WEEK[set[0]][1] + 's') :
      t('每周' + set.map((n) => WEEK[n][0]).join('、'), set.map((n) => WEEK[n][1].slice(0, 3)).join(', ')) };
  }
  if (every(dom)) return every(month) ? { text: t('每天', 'every day'), daily: true } : null;
  const days = numbers(dom, 1, 31), months = every(month) ? [] : numbers(month, 1, 12, MONTHS.map((x) => x.toUpperCase()));
  if (!days || !months || days.length > 4 || months.length > 4) return null;
  return { text: months.length ? t(`每年 ${months.join('、')} 月 ${days.join('、')} 日`, `${months.map((n) => MONTHS[n - 1]).join(', ')} ${days.join(', ')} every year`) :
    t(`每月 ${days.join('、')} 日`, `day ${days.join(', ')} of the month`) };
}

// The time of day: {text, often} where `often` says that it is no fixed hour, null as above.
function hoursOf(min, hour, t) {
  const m = numbers(min, 0, 59), h = numbers(hour, 0, 23), range = /^(\d{1,2})-(\d{1,2})$/.exec(hour);
  const minutes = min === '*' ? 1 : stepOf(min, 60), hours = stepOf(hour, 24);
  const between = range && h ? t(`${range[1]} 点到 ${range[2]} 点`, `from ${range[1]}:00 to ${range[2]}:59 `) : '';
  if (minutes && (every(hour) || between)) {
    return { often: true, text: between + (minutes === 1 ? t('每分钟', 'every minute') : t(`每 ${minutes} 分钟`, `every ${minutes} minutes`)) };
  }
  if (m?.length !== 1) return null;
  const at = m[0] ? t(`，第 ${m[0]} 分`, ` at :${two(m[0])}`) : '';
  if (every(hour) || hours === 1) return { often: true, text: t('每小时', 'every hour') + at };
  if (hours) return { often: true, text: t(`每 ${hours} 小时`, `every ${hours} hours`) + at };
  if (h && h.length <= 4) return { text: h.map((n) => two(n) + ':' + two(m[0])).join(t('、', ', ')) };
  return between ? { often: true, text: between + t('每小时', 'every hour') + at } : null;
}

/** A schedule in words: `0 9 * * 1-5` is 工作日 09:00. '' for one that takes more than a few. */
export function cronWords(cron, t) {
  const fields = (NAMED[cron] || String(cron ?? '')).trim().toUpperCase().split(/\s+/);
  if (fields.length !== 5) return '';
  const day = daysOf(...fields.slice(2), t), hour = day && hoursOf(...fields.slice(0, 2), t);
  if (!hour) return '';
  const text = day.daily && hour.often ? hour.text : day.text + ' ' + hour.text;
  return text[0].toUpperCase() + text.slice(1);
}

/** A number of things in English: 1 run, 12 runs. `said` is the number as it is written. */
export const plural = (n, one, said = n) => `${said} ${one}${n === 1 ? '' : 's'}`;

/** The time zone of this computer. */
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
