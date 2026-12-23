// Moments, spans and schedules in words (src/multica/areas/words.js), in both languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cronWords, dateWords, dayWords, localZone, spanWords, timeWords } from '../../../src/multica/areas/words.js';

const zh = (a) => a, en = (a, b) => b;
const now = new Date(2026, 8, 15, 11, 40).getTime(), at = (month, day, h = 9, m = 0, year = 2026) => new Date(year, month - 1, day, h, m).toISOString();

test('a moment is said by its day when it is near, else by its date, with the year when it is another one', () => {
  const rows = [[at(9, 15, 0, 1), '今天 00:01', 'today 00:01', '今天'], [at(9, 14, 23, 59), '昨天 23:59', 'yesterday 23:59', '昨天'], [at(9, 16, 9), '明天 09:00', 'tomorrow 09:00', '明天'],
    [at(9, 13), '9月13日', 'Sep 13', '2 天前'], [at(9, 9), '9月9日', 'Sep 9', '6 天前'], [at(9, 8), '9月8日', 'Sep 8', '9月8日'], [at(9, 21), '9月21日', 'Sep 21', '9月21日'], [at(12, 31, 9, 0, 2025), '2025年12月31日', 'Dec 31, 2025', '2025年12月31日']];
  for (const [iso, time, english, day] of rows) assert.deepEqual([timeWords(iso, zh, { now }), timeWords(iso, en, { now }), dayWords(iso, zh, now)], [time, english, day], iso);
  assert.deepEqual([timeWords(at(9, 13, 16, 5), zh, { now, exact: true }), dayWords(at(9, 12), en, now), dateWords(at(9, 15), zh, now)], ['9月13日 16:05', '3 days ago', '9月15日']);
  for (const bad of ['', null, undefined, 'soon']) assert.deepEqual([timeWords(bad, zh, { now }), dayWords(bad, zh, now), dateWords(bad, zh, now)], ['', '', '']);
});

test('how long something took is said to the minute, short ones to the second where that is asked for', () => {
  const s = 1000, m = 60 * s, h = 60 * m;
  assert.deepEqual([0, 41 * s, 59.4 * s, 59.6 * s, 18 * m, 134 * s, 65 * m, 2 * h].map((ms) => spanWords(ms, zh)), ['0 秒', '41 秒', '59 秒', '1 分', '18 分', '2 分', '1 小时 5 分', '2 小时']);
  assert.deepEqual([spanWords(134 * s, zh, { fine: true }), spanWords(11 * m + 5 * s, zh, { fine: true }), spanWords(12 * m, zh, { going: true }), spanWords(12 * m, en, { going: true }), spanWords(65 * m, en)], ['2 分 14 秒', '11 分', '12 分钟', '12 min', '1 h 5 min']);
  assert.deepEqual([NaN, -1, undefined].map((ms) => spanWords(ms, zh)), ['', '', '']);
});

test('a schedule is said in words, and one that takes more than a few is left to be shown as it is written', () => {
  const said = [['0 9 * * 1-5', '工作日 09:00', 'Weekdays 09:00'], ['30 17 * * *', '每天 17:30', 'Every day 17:30'], ['0 8 * * 1', '每周一 08:00', 'Mondays 08:00'], ['0 8 * * MON', '每周一 08:00', 'Mondays 08:00'], ['0 10 * * 0,6', '周末 10:00', 'Weekends 10:00'],
    ['0 10 * * 7', '每周日 10:00', 'Sundays 10:00'], ['0 9 * * 1,3,5', '每周一、三、五 09:00', 'Mon, Wed, Fri 09:00'], ['0 9 * * 0-6', '每天 09:00', 'Every day 09:00'], ['0 9,18 * * *', '每天 09:00、18:00', 'Every day 09:00, 18:00'],
    ['*/15 * * * *', '每 15 分钟', 'Every 15 minutes'], ['* * * * *', '每分钟', 'Every minute'], ['0 * * * *', '每小时', 'Every hour'], ['20 * * * *', '每小时，第 20 分', 'Every hour at :20'], ['0 */6 * * *', '每 6 小时', 'Every 6 hours'],
    ['5 */6 * * *', '每 6 小时，第 5 分', 'Every 6 hours at :05'], ['*/20 9-18 * * 1-5', '工作日 9 点到 18 点每 20 分钟', 'Weekdays from 9:00 to 18:59 every 20 minutes'], ['0 9-18 * * *', '9 点到 18 点每小时', 'From 9:00 to 18:59 every hour'],
    ['0 9 1 * *', '每月 1 日 09:00', 'Day 1 of the month 09:00'], ['0 9 1,15 * *', '每月 1、15 日 09:00', 'Day 1, 15 of the month 09:00'], ['0 9 1 1 *', '每年 1 月 1 日 09:00', 'Jan 1 every year 09:00'], ['@daily', '每天 00:00', 'Every day 00:00'], ['  0  9 * * 1-5 ', '工作日 09:00', 'Weekdays 09:00']];
  for (const [cron, chinese, english] of said) assert.deepEqual([cronWords(cron, zh), cronWords(cron, en)], [chinese, english], cron);
  for (const cron of ['', null, 'soon', '0 9 * *', '0 9 1 * 1', '0 9 * * 1#2', '61 9 * * *', '0 25 * * *', '0 9 * * 8', '0 9 1-9 * *', '0 1,2,3,4,5 * * *', '0,30 9 * * *', '*/70 * * * *', '*/45 * * * *', '0 */5 * * *', '0 0 9 * * 1', '5-1 9 * * *']) assert.equal(cronWords(cron, zh), '', String(cron));
});

test('the time zone of this computer is one the browser knows', () => {
  assert.doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone: localZone() }));
});
