// Small helpers for the pages and the logic page: pure functions only.

/** An object that is no array: for whatever comes from outside. */
export const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Human duration like "3 分钟" / "1 小时 5 分钟" / "3 min". */
export function formatDuration(ms, lang = 'zh') {
  if (!(ms >= 0)) return '';
  const min = Math.floor(ms / 60000);
  const zh = lang !== 'en';
  if (min < 1) return zh ? '不到 1 分钟' : 'under a minute';
  if (min < 60) return zh ? `${min} 分钟` : `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) {
    if (zh) return m ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const d = Math.floor(h / 24);
  return zh ? `${d} 天` : `${d} d`;
}

/** Relative time like "刚刚" / "5 分钟前" / "2 h ago". */
export function formatAgo(ts, now, lang = 'zh') {
  if (!ts) return '';
  const diff = Math.max(0, now - ts);
  const zh = lang !== 'en';
  if (diff < 60000) return zh ? '刚刚' : 'just now';
  const d = formatDuration(diff, lang);
  return zh ? `${d}前` : `${d} ago`;
}
