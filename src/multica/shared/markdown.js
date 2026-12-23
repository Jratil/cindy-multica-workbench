// Markdown from issues is untrusted. Only this module supplies markup. Link
// destinations live in the current view, never in a browser navigation attribute.
// Board mentions are chips (mentionMarkup): names only, and an issue chip whose UUID the panel opens in place. A
// mention label may escape brackets, as names can hold them; another kind, an `all` not addressed to all or an issue
// id that is not a UUID keeps only its visible label. BOT_GLYPH is the robot before an agent's name.
const escape = value => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const secret = /(?:token|signature|credential|password|passwd|secret|api[-_]?key|access[-_]?key|private[-_]?key|(?:^|[-_])(?:auth|sign?|key|jwt|policy|session(?:id)?|authorization)(?:$|[-_]))/i;
const invalid = /[\s\p{Cc}\p{Cf}\p{Cs}\\"<>…]|\.\.\.|%(?:0[\da-f]|1[\da-f]|7f|5c|e2%80%a6)/iu;

function sensitive(url) {
  if (url.username || url.password) return true;
  const decoded = decodeURIComponent(url.pathname + url.search + url.hash);
  if (/[\p{Cc}\p{Cf}\\…]|\.\.\./u.test(decoded)) return true;
  for (const match of decoded.matchAll(/(?:^|[?&#;])([^=?&#;]+)=/g)) if (secret.test(match[1])) return true;
  return false;
}

// Code and custom captions are still visible text, including any embedded URLs.
function literal(value) {
  return escape(value.replace(/https?:\/\/[^\s<>"']+/gi, raw => {
    try { return sensitive(new URL(raw)) ? '…' : raw; }
    catch { return '…'; }
  }));
}

export function boardHref(value) {
  if (typeof value !== 'string' || value.length > 4096 || !/^https:\/\/[^/?#]/i.test(value) || invalid.test(value)) return '';
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.+$/, '');
    if (url.protocol !== 'https:' || !host || sensitive(url) || /^https:\/\/[^/?#]*@/i.test(value)) return '';
    if (/(^|\.)localhost$|^(0|127)\.|^\[::(?:1|ffff:7f[0-9a-f]{2}:[0-9a-f]+)?\]$/i.test(host)) return '';
    return url.href.length <= 4096 ? url.href : '';
  } catch { return ''; }
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const BOT_GLYPH = '<svg class="mc-mention-bot" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="5" width="10" height="8" rx="2.5"/>' +
  '<path d="M8 2.5V5"/><circle cx="6.2" cy="9" r="1"/><circle cx="9.8" cy="9" r="1"/></svg>';

export function mentionMarkup(kind, label, id) {
  const text = literal(typeof label === 'string' ? label.trim() : '');
  if (kind === 'issue') {
    return uuid.test(id) ? '<button type="button" class="mc-mention mc-mention-issue" data-mc="open-mention-issue" data-id="' + id + '">' + text + '</button>' :
      '<span class="mc-mention mc-mention-issue">' + text + '</span>';
  }
  if (!['member', 'agent', 'squad', 'all'].includes(kind)) return text;
  return '<span class="mc-mention' + (kind === 'member' ? '' : ' mc-mention-' + kind) + '">' + (kind === 'agent' ? BOT_GLYPH : '') +
    (text[0] === '@' ? '' : '@') + text + '</span>';
}

function mention(label, raw) {
  const [, kind = '', id] = /^mention:\/\/([a-z]+)\/([\w.-]+)$/i.exec(raw) || [];
  const name = label.replace(/\\([!-/:-@[-`{-~])/g, '$1').trim(), k = kind.toLowerCase();
  const known = ['member', 'agent', 'squad'].includes(k) || k === 'all' && /^all$/i.test(id) || k === 'issue' && uuid.test(id);
  return kind && { name, chip: known && name.replace(/^@/, '') ? mentionMarkup(k, name, id) : '' };
}

function link(label, raw, addLink) {
  const named = mention(label, raw);
  if (named?.chip) return named.chip;
  if (named) label = named.name;
  const url = boardHref(raw);
  if (!url) {
    // A URL can itself be the caption. Do not repeat a failed destination.
    return literal(label && !/^(?:[a-z][\w+.-]*:|\/\/)/i.test(label) ? label : '…');
  }
  const host = new URL(url).host;
  const name = literal(!label || (/^https?:\/\//i.test(label) && boardHref(label) !== url) ? host : label);
  const index = addLink?.(url);
  if (!Number.isSafeInteger(index) || index < 0) return name;
  return '<button type="button" class="mc-md-link" data-mc="external" data-i="' + index + '" title="' + escape(host) + '">' + name + '</button>';
}

// Delimiters are paired in one pass. Never reparse generated text as Markdown.
function inline(text, addLink) {
  const tokens = /\\[\\*_[\]~`|!()]|(`{1,3})([^`]+)\1|!?\[([^[\]]*)\]\([ \t]*(<[^<>]+>|(?:[^()\s<>\\]|\\.|\([^()]*\))+)(?:[ \t]+(?:"[^"]*"|'[^']*'))?[ \t]*\)|\[((?:[^[\]\\]|\\.)*)\]\((mention:\/\/[a-z]+\/[\w.-]+)\)|<https?:\/\/[^<>\s]+>|https?:\/\/[^\s<>"'，。！？、；：（）【】《》“”‘’`]+|\*\*|__|~~|\*|_/gi;
  const out = [], open = [];
  let offset = 0;
  for (const m of text.matchAll(tokens)) {
    const [item, ticks, code, label, raw, escaped, target] = m;
    out.push(escape(text.slice(offset, m.index)));
    offset = m.index + item.length;
    if (item[0] === '\\') out.push(escape(item.slice(1)));
    else if (ticks) out.push('<code>' + literal(code) + '</code>');
    else if (raw) {
      const dest = raw[0] === '<' ? raw.slice(1, -1) : raw.replace(/\\([()])/g, '$1');
      out.push(link(label.trim(), dest, addLink));
    } else if (target) out.push(link(escaped.trim(), target, addLink));
    else if (item[0] === '<') out.push(link(item.slice(1, -1), item.slice(1, -1), addLink));
    else if (/^https?:/i.test(item)) {
      let end = item.length;
      const counts = { ')': 0, ']': 0 };
      for (const ch of item) {
        if (ch === '(' || ch === '[') counts[ch === '(' ? ')' : ']']--;
        if (ch === ')' || ch === ']') counts[ch]++;
      }
      while (end && (/[.,!?:;]/.test(item[end - 1]) || counts[item[end - 1]] > 0)) {
        if (counts[item[end - 1]]) counts[item[end - 1]]--;
        end--;
      }
      if (item.includes('...')) end = item.length;
      const dest = item.slice(0, end);
      out.push(link(dest, dest, addLink) + escape(item.slice(end)));
    } else {
      const before = text[m.index - 1] || '', after = text[offset] || '';
      const tag = item === '~~' ? 'del' : item.length === 2 ? 'strong' : 'em';
      if (item[0] === '_' && /\w/.test(before) && /\w/.test(after)) out.push(item);
      else if (open.at(-1)?.item === item && before && !/\s/.test(before)) {
        out[open.pop().at] = '<' + tag + '>';
        out.push('</' + tag + '>');
      } else {
        if (after && !/\s/.test(after) && open.length < 8) open.push({ item, at: out.length });
        out.push(item);
      }
    }
  }
  out.push(escape(text.slice(offset)));
  return out.join('');
}

const bullet = /^([-*+]|\d{1,9}[.)])\s+(.+)$/;
const cells = line => line.replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(x => x.trim());

// A connector may keep part of a text in step with another system, between two comments of its own such as
// `sync:tracker:17:start` and `sync:tracker:17:end`. The pair tells where that part is from, never where to go.
const syncMark = /^\x3c!--\s*(?:[a-z0-9][a-z0-9_.-]{0,63}:){1,3}([a-z0-9][a-z0-9_.-]{0,63}):([a-z0-9][a-z0-9_.-]{0,127}):(start|end)\s*-->$/i;

// An overview can provide a visible business key, a URL, or both. Neither
// the destination nor arbitrary text in a title is evidence of an issue key.
const businessKey = /^(?:[a-z0-9][a-z0-9_-]{0,38}[-_])?\d{1,20}$/i;
const sourceName = /^[a-z0-9][a-z0-9_.-]{0,63}$/i;
const sourceId = /^\d{1,20}$/;
function overviewField(line, current) {
  const cell = line.replace(/^(?:[-+*]|\d{1,9}[.)])\s+/, '').replace(/^\|\s*|\s*\|$/g, '')
    .replace(/^(\*\*|__|`)([^*_`]+)\1$/, '$2');
  const match = /^(\*\*|__|`)?([^:：|*`]{1,90}?)(?:\1\s*[:：|]|[:：|]\1)\s*(.+)$/.exec(cell);
  if (!match) return false;
  const name = match[2].trim().toLowerCase(), source = current.source.toLowerCase();
  const field = name.startsWith(source) ? name.slice(source.length).trim() : name;
  const number = /^(?:(?:任务|需求|工单)?(?:编号|编码|号)|(?:(?:issue|task)\s+)?(?:key|number))$/.test(field);
  const address = /^(?:原单|原始链接|关联链接|链接|地址|link|url|source url)$/.test(field);
  if (!(number || address)) return false;
  let value = match[3].trim(), url = '';
  for (let i = 0; i < 3; i++) {
    const style = /^(\*\*|__|`{1,2})(.+)\1$/.exec(value);
    const link = /^\[([^\[\]]+)\]\(((?:[^()\s<>]|\([^()]*\))+)(?:[ \t]+"[^"]*")?\)$/.exec(value);
    if (!style && !link) break;
    if (link) url = boardHref(link[2]);
    value = (style?.[2] ?? link[1]).trim();
  }
  if (address) {
    current.url ||= url || boardHref(value.replace(/^<(.+)>$/, '$1'));
    return true;
  }
  try { value = decodeURIComponent(value); }
  catch { return false; }
  value = value.replace(/&#(?:45|x2d);|\\-/gi, '-');
  if (!businessKey.test(value)) return false;
  if (!current.key) {
    current.key = value;
    if (url) current.url = url;
  }
  return true;
}

export function syncedReferences(body, links = false) {
  const refs = [];
  if (typeof body !== 'string' || !body) return refs;
  let current, fence;
  for (const raw of body.split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (fence) {
      if (line.length >= fence.length && line[0] === fence[0] && /^(`+|~+)$/.test(line)) fence = null;
      continue;
    }
    const opening = /^(```+|~~~+)/.exec(line);
    if (opening) { fence = opening[1]; continue; }
    const boundary = syncMark.exec(line);
    if (boundary) {
      const [, source, id, side] = boundary;
      if (side.toLowerCase() === 'start') current = { source, id, key: '', count: 0, done: false };
      else {
        if (current?.source === source && current.id === id) {
          refs.push({ source, id, key: current.key, ...(links && current.url ? { url: current.url } : {}) });
          if (refs.length === 6) break;
        }
        current = null;
      }
      continue;
    }
    if (!current || !line || current.done || current.count >= 16) continue;
    if (/^#{1,6}\s/.test(line)) {
      // One title may precede an optional overview. Later sections belong to the body.
      if (current.count || (current.title && !/(?:概览|基本信息|\boverview\b)/i.test(line)) ||
          /^#{1,6}\s+(?:描述|正文|详情|description|details?)\s*$/i.test(line)) current.done = true;
      current.title = true;
      continue;
    }
    if ((line.length <= 4096 && overviewField(line, current)) || bullet.test(line) || line.startsWith('|')) current.count++;
    else current.done = true;
  }
  return refs;
}

// The properties panel, branch picker and AI tool share one projection.
// Only explicit provider data and paired, visible overview fields qualify.
export function issueReferences(issue) {
  const refs = [];
  const add = raw => {
    if (!raw || typeof raw.source !== 'string' || !sourceName.test(raw.source) || refs.length >= 6) return;
    const source = raw.source;
    const id = typeof raw.id === 'string' && sourceId.test(raw.id) ? raw.id : '';
    const key = typeof raw.key === 'string' && businessKey.test(raw.key) ? raw.key : '';
    if (!id && !key) return;
    const url = boardHref(raw.url);
    const same = refs.find(ref => ref.source.toLowerCase() === source.toLowerCase() &&
      (id && ref.id === id || key && ref.key === key && (!id || !ref.id)));
    if (same) {
      if (same.key && key && same.key !== key) return;
      same.key ||= key;
      same.id ||= id;
      if (url) same.url ||= url;
    } else refs.push({ source, id, key, ...(url ? { url } : {}) });
  };
  if (Array.isArray(issue?.references)) issue.references.slice(0, 12).forEach(add);
  syncedReferences(issue?.body, true).forEach(add);
  for (const field of issue?.facts?.properties || []) {
    const match = /^([a-z][a-z0-9_.-]{1,31})\s*(?:编号|编码|号|\s+(?:issue |task )?(?:key|number))$/i.exec(field.name);
    if (match) add({ source: match[1], key: field.value });
  }
  return refs;
}

export function issueMarkdown(text, addLink, lang = 'zh') {
  if (typeof text !== 'string' || !text) return '';
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  const render = s => inline(s, addLink);
  let paragraph = [];
  function flush() {
    if (paragraph.length) out.push('<p>' + paragraph.join('<br>') + '</p>');
    paragraph = [];
  }
  let i = 0, synced = null;
  while (i < lines.length) {
    const line = lines[i++].trim();
    const boundary = syncMark.exec(line);
    if (boundary) {
      flush();
      const [, provider, ref, side] = boundary;
      if (side.toLowerCase() === 'start') {
        synced = { provider, ref, index: out.length };
        out.push('');
      } else {
        if (synced?.provider === provider && synced.ref === ref && out.length > synced.index + 1) {
          const label = lang === 'zh' ? '外部关联任务' : 'External task';
          const id = /^\d{1,20}$/.test(ref) ? ' · ID ' + ref : '';
          out[synced.index] = '<section class="mc-synced"><div class="mc-synced-from"><b>' +
            label + '</b><bdi>' + escape(provider) + id + '</bdi></div>';
          out.push('</section>');
        }
        synced = null;
      }
      continue;
    }
    const fence = /^(```+|~~~+)/.exec(line);
    const heading = /^(#{1,6})\s+(.+)/.exec(line);
    const list = bullet.exec(line);
    const sep = line.includes('|') && lines[i]?.includes('|') && cells(lines[i].trim());
    const table = sep && sep.every(s => /^:?-{2,}:?$/.test(s)) && sep.length === cells(line).length;
    if (!line || fence || heading || list || table || line.startsWith('>') || /^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) flush();
    else { paragraph.push(render(line)); continue; }
    if (!line) continue;
    if (fence) {
      const body = [];
      const close = new RegExp('^' + fence[1][0] + '{' + fence[1].length + ',}$');
      while (i < lines.length && !close.test(lines[i].trim())) body.push(lines[i++]);
      i++;
      out.push('<pre><code>' + literal(body.join('\n')) + '</code></pre>');
    } else if (heading) {
      const tag = 'h' + heading[1].length;
      out.push('<' + tag + '>' + render(heading[2]) + '</' + tag + '>');
    } else if (table) {
      i++;
      const row = (cols, tag) => '<tr>' + cols.map(s => '<' + tag + '>' + render(s) + '</' + tag + '>').join('') + '</tr>';
      out.push('<div class="mc-md-table"><table><thead>', row(cells(line), 'th'), '</thead><tbody>');
      while (i < lines.length && lines[i].includes('|')) out.push(row(cells(lines[i++].trim()), 'td'));
      out.push('</tbody></table></div>');
    } else if (list) {
      const ordered = /^\d/.test(list[1]);
      const tag = ordered ? 'ol' : 'ul', first = parseInt(list[1], 10);
      out.push(ordered && first !== 1 ? '<ol start="' + first + '">' : '<' + tag + '>');
      i--;
      while (i < lines.length) {
        const next = bullet.exec(lines[i].trim());
        if (!next || ordered !== /^\d/.test(next[1])) break;
        out.push('<li>' + render(next[2].replace(/^\[([ xX])\]\s+/, (_, x) => x === ' ' ? '☐ ' : '☑ ')) + '</li>');
        i++;
      }
      out.push('</' + tag + '>');
    } else if (line.startsWith('>')) {
      const quote = [render(line.slice(1).trim())];
      while (i < lines.length && lines[i].trim().startsWith('>')) quote.push(render(lines[i++].trim().slice(1).trim()));
      out.push('<blockquote>' + quote.join('<br>') + '</blockquote>');
    } else out.push('<hr>');
  }
  flush();
  return out.join('');
}

