// The comment composer: pure functions and escaped markup; the panel owns the state and every event. The state of a text is
// { text, caret, mentions: [{ kind, id, name }] }; a comment has replyTo: null | { id, author, excerpt } besides. Kinds are
// member, agent and squad, with UUID ids, and all (id `all`).
import { mentionMarkup, BOT_GLYPH } from '../shared/markdown.js';
import { sendKeyName } from '../../ui/keys.js';

// The longest comment body (Markdown, mention links included) the board accepts from here.
export const COMMENT_MAX = 10000;
const ALL = '所有人';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fold = (s) => s.normalize('NFKC').toLowerCase();
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u;
const opens = (c) => !c || !/[\p{L}\p{N}\p{M}_]/u.test(c) || CJK.test(c);
const clean = (v) => Array.from(v.replace(/[\p{Cf}\p{Cs}]/gu, '').replace(/[\s\p{Cc}]+/gu, ' ').trim()).slice(0, 96).join('').trim();
const icon = (name, d) => `<svg class="mc-cicon mc-cicon-${name}" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;

// Index ranges [start, end) of Markdown code: fenced blocks (``` or ~~~, to the closing fence or the end) and
// inline spans on one line. An @Name typed there is code, not a mention.
function codeRanges(text) {
  const out = [];
  let open = null;
  for (const m of text.matchAll(/^ {0,3}(`{3,}|~{3,})[^\n]*$/gm)) {
    if (!open) open = [m.index, m[1]];
    else if (m[1][0] === open[1][0] && m[1].length >= open[1].length && m[0].trim() === m[1]) {
      out.push([open[0], m.index + m[0].length]);
      open = null;
    }
  }
  if (open) out.push([open[0], text.length]);
  const fenced = out.length;
  for (const m of text.matchAll(/(?<!`)(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/g)) {
    const at = m.index;
    if (!out.slice(0, fenced).some(([a, b]) => at >= a && at < b)) out.push([at, at + m[0].length]);
  }
  return out;
}

// Where each mention stands in the text: at its first whole 「@Name」 that is still free. A name is whole when nothing
// letter-like runs on after it, unless either side is CJK: 「@Lin」 is not in 「@Linda」, but 「@阿杏你看下」 has 阿杏. Longer
// names come first, as 「@阿杏子」 is 阿杏子's; two people of one name take the first and the second place.
function claims(text, mentions) {
  const taken = [], code = text.includes('`') || text.includes('~~~') ? codeRanges(text) : [];
  for (const mention of [...mentions].sort((a, b) => b.name.length - a.name.length)) {
    const { name } = mention;
    for (let start = text.indexOf('@' + name), end; start >= 0; start = text.indexOf('@' + name, start + 1)) {
      end = start + 1 + name.length;
      if (code.some(([a, b]) => start >= a && start < b)) continue;
      if (opens(text[start - 1]) && (opens(text[end]) || CJK.test(name.at(-1))) && !taken.some((x) => start < x.end && x.start < end)) {
        taken.push({ mention, start, end });
        break;
      }
    }
  }
  return taken.sort((a, b) => a.start - b.start);
}

/**
 * The @word that ends at the caret as { start (of the @), query }, or null. It has no spaces and at most 24 characters. The @
 * stands at the start, after a space or punctuation, or straight after CJK text, never after a letter (name@example.org).
 */
export function mentionQuery(text, caret) {
  for (let i = caret - 1; i >= 0 && caret - i < 50 && !/\s/.test(text[i]); i--) {
    if (text[i] === '@') return Array.from(text.slice(i + 1, caret)).length <= 24 && opens(text[i - 1]) ? { start: i, query: text.slice(i + 1, caret) } : null;
  }
  return null;
}

/**
 * Whom the query can mean: members but for oneself, agents, squads, and everyone, who is found by 所有人, all or everyone. The
 * groups take turns for eight places, so that none crowds the others out. In each a whole name comes first, then the names
 * that begin with the query, or have a word that does.
 */
export function mentionOptions(directory, query) {
  const q = fold(query);
  const group = (kind, rows) => rows.flatMap((row) => {
    const name = clean(row.name), f = fold(name), i = f.indexOf(q);
    if (!name || i < 0 || row.me) return [];
    return [{ rank: f === q ? 0 : !i ? 1 : /[\s._-]/.test(f[i - 1]) ? 2 : 3, option: { kind, id: row.id, name, ...(kind === 'squad' && { count: row.count }) } }];
  }).sort((a, b) => a.rank - b.rank).map((x) => x.option);
  const groups = [group('member', directory.members), group('agent', directory.agents), group('squad', directory.squads),
    [ALL, 'all', 'everyone'].some((w) => w.startsWith(q)) ? [{ kind: 'all', id: 'all', name: ALL }] : []];
  const take = [0, 0, 0, 0];
  for (let left = 8, i = 0, idle = 0; left && idle < 4; i = (i + 1) % 4) {
    if (take[i] < groups[i].length) take[i]++, left--, idle = 0;
    else idle++;
  }
  return groups.flatMap((g, i) => g.slice(0, take[i]));
}

/** The name takes the place of the @word at the caret, with one space and then the caret behind it, and is recorded once. */
export function insertMention(state, { kind, id, name }) {
  const { text, caret, mentions } = state, word = mentionQuery(text, caret);
  if (!word) return state;
  const head = text.slice(0, word.start) + '@' + name, tail = text.slice(caret);
  return syncMentions({ ...state, text: head + (tail[0] === ' ' ? '' : ' ') + tail, caret: head.length + 1,
    mentions: mentions.some((m) => m.kind === kind && m.id === id) ? mentions : [...mentions, { kind, id, name }] });
}

/** Keeps the mentions whose name is still in the text. It is the same state when all of them are. */
export function syncMentions(state) {
  const kept = new Set(claims(state.text, state.mentions).map((x) => x.mention));
  return kept.size === state.mentions.length ? state : { ...state, mentions: state.mentions.filter((m) => kept.has(m)) };
}

/** The text to post: the place of each mention becomes [@Name](mention://kind/id), the rest stays as typed. */
export function composeBody(text, mentions) {
  let out = '', from = 0;
  for (const { mention: { kind, id, name }, start, end } of claims(text, mentions)) {
    out += text.slice(from, start) + '[' + ('@' + name).replace(/[\\[\]]/g, '\\$&') + '](mention://' + kind + '/' + id + ')';
    from = end;
  }
  return out + text.slice(from);
}

/** Who hears of these mentions: people are told, and agents start to work. */
export function heardHtml(mentions, t) {
  return [[t('会通知', 'Notifies'), mentions.filter((m) => m.kind !== 'agent')], [t('会叫醒', 'Wakes'), mentions.filter((m) => m.kind === 'agent')]]
    .filter(([, list]) => list.length).map(([label, list]) => `<span>${label} ${list.map((m) => mentionMarkup(m.kind, '@' + m.name)).join(' ')}</span>`)
    .join('<span aria-hidden="true">·</span>');
}

/** The list under the @: the options of mentionOptions, the one at `index` selected, or nothing without any. */
export function pickerHtml(options, index, t) {
  const heads = { member: t('成员', 'Members'), agent: t('智能体', 'Agents'), squad: t('小队', 'Squads') };
  let rows = '', group = '';
  options.forEach(({ kind, id, name, count }, i) => {
    if (kind !== group) rows += kind === 'all' ? group && '<div class="mc-pick-sep"></div>' : `<div class="mc-pick-head" aria-hidden="true">${heads[kind]}</div>`;
    group = kind;
    const meta = kind === 'agent' ? t('会开始干活', 'Starts working') : kind === 'all' ? t('通知全员', 'Notifies everyone') :
      count === undefined ? '' : t(count + ' 人', count + (count === 1 ? ' member' : ' members'));
    // One person keeps one colour: it comes from the id.
    const tone = Array.from(id).reduce((h, c) => (h * 31 + c.codePointAt(0)) % 6007, 0) % 6 + 1;
    rows += `<div class="mc-pick-opt" role="option" id="mc-mention-opt-${i}" data-mc="mention-pick" data-i="${i}" aria-selected="${i === index}">` +
      `<span class="mc-pick-av mc-pick-${kind === 'member' ? tone : kind}" aria-hidden="true">${kind === 'agent' ? BOT_GLYPH : kind === 'all' ? '@' :
        esc(Array.from(name)[0].toUpperCase())}</span><bdi>${esc(name)}</bdi>${meta && `<span class="mc-pick-meta">${meta}</span>`}</div>`;
  });
  return rows && `<div class="mc-picker"><div class="mc-pick-list" role="listbox" id="mc-mention-list" aria-label="${t('提及', 'Mention')}">${rows}</div>` +
    `<div class="mc-pick-foot" aria-hidden="true">${t('↑↓ 选择 · ↵ 插入 · esc 关闭', '↑↓ select · ↵ insert · esc close')}</div></div>`;
}

/** The box: what is answered, the text, the @ button, who hears of it, how much it is over, and 发送, off while there is nothing to send. */
export function composerHtml({ text, mentions, replyTo: reply }, t, { placeholder, disabled = false, busy = false }) {
  const off = disabled || busy, heard = heardHtml(claims(text, mentions).map((x) => x.mention), t);
  const over = text.length + 400 > COMMENT_MAX ? composeBody(text, mentions).length - COMMENT_MAX : 0;
  const quote = reply && clean(reply.excerpt.replace(/\[((?:[^[\]\\]|\\.)*)\]\([^()]*\)/g, '$1').replace(/\\([[\]])/g, '$1').replace(/^[#>\s]+|`|\*\*/gm, ''));
  return `<div class="mc-composer"${busy ? ' aria-busy="true"' : ''}>` + (reply ? `<div class="mc-reply">${icon('reply', 'M6.5 4 3 7.5 6.5 11M3.5 7.5H10a3.5 3.5 0 0 1 3.5 3.5v1')}` +
    `<span class="mc-reply-to">${t('回复', 'Replying to')} <b><bdi>${esc(clean(reply.author))}</bdi></b></span><span class="mc-reply-q">${quote && `“${esc(quote)}”`}</span>` +
    `<button type="button" class="mc-cbtn" data-mc="reply-cancel" aria-label="${t('取消回复', 'Cancel reply')}">${icon('close', 'm4 4 8 8M12 4l-8 8')}</button></div>` : '') +
    '<textarea class="mc-composer-input" data-field="comment-body" rows="2" spellcheck="false" aria-autocomplete="list" ' +
    `aria-label="${reply ? t('回复', 'Reply') : t('评论', 'Comment')}" placeholder="${esc(placeholder)}"` +
    // <textarea> drops one leading line break.
    `${disabled ? ' disabled' : busy ? ' readonly' : ''}>${/^\r?\n/.test(text) ? '\n' : ''}${esc(text)}</textarea><div class="mc-ctool">` +
    `<button type="button" class="mc-cbtn" data-mc="mention-open" aria-label="${t('提及', 'Mention')}"${off ? ' disabled' : ''}>` +
    `${icon('at', 'M10.6 8a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0v1.1a1.9 1.9 0 0 0 3.8 0V8A6.4 6.4 0 1 0 11 13.4')}</button>` +
    (heard && `<span class="mc-notify">${heard}</span>`) +
    `<span class="mc-send-row">${over > 0 ? `<span class="mc-over" role="status">${t('超出 ' + over + ' 字', over + ' characters over')}</span>` : ''}` +
    `<kbd aria-hidden="true">${sendKeyName(true)}</kbd><button type="button" class="mc-send" data-mc="comment" aria-keyshortcuts="Meta+Enter Control+Enter"` +
    `${off || !text.trim() || over > 0 ? ' disabled' : ''}>${busy ? t('发送中…', 'Sending…') : t('发送', 'Send')}</button></span></div></div>`;
}
