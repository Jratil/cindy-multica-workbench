// The colors of labels and of the options of a custom property: a dot in one of them, and a choice for a form, ten by name and
// any other, which is a field that draws itself (`own` and `turn`, see ../page.js).
const TINTS = [['#ef4444', '红', 'Red'], ['#f97316', '橙', 'Orange'], ['#eab308', '黄', 'Yellow'], ['#22c55e', '绿', 'Green'], ['#14b8a6', '青', 'Teal'],
  ['#3b82f6', '蓝', 'Blue'], ['#6366f1', '靛', 'Indigo'], ['#a855f7', '紫', 'Purple'], ['#ec4899', '粉', 'Pink'], ['#6b7280', '灰', 'Gray']];
const HEX = /^#[0-9a-f]{6}$/i;

/** What the board takes when no color is named. */
export const GRAY = '#6b7280';

/** A dot in a color, a ring where the board tells none. */
export const tintDot = (color, size = 10) => `<svg class="ar-tint" width="${size}" height="${size}" viewBox="0 0 10 10" aria-hidden="true">` +
  (HEX.test(color) ? `<circle cx="5" cy="5" r="5" fill="${color}"/>` : '<circle cx="5" cy="5" r="4.2" fill="none" stroke="currentColor" stroke-width="1.4"/>') + '</svg>';

/** The name of a color for whoever hears the page: a word for one of the ten, else as it is written. */
export const tintName = (color, t) => { const [, ...words] = TINTS.find(([hex]) => hex === String(color).toLowerCase()) || []; return words.length ? t(...words) : color; };

/** The first of the ten that is not among `used`, so that what is new is told apart from what is there. */
export const freeTint = (used) => (TINTS.find(([hex]) => !used.includes(hex)) || TINTS[used.length % TINTS.length])[0];

/** The ten as buttons, the one chosen marked: `data` are the attributes a press is known by. `more` stands behind them. */
export const tintRow = (o, now, label, data, more = '') => `<span class="ar-tints" role="group" aria-label="${o.esc(label)}">` + TINTS.map(([hex, ...words], i) =>
  `<button type="button" ${data} data-v="${hex}" data-i="${i}" aria-pressed="${hex === String(now).toLowerCase()}" aria-label="${o.t(...words)}" title="${o.t(...words)}">${tintDot(hex, 16)}</button>`).join('') + more + '</span>';

/** A field for one color: the ten, and the color field of the browser for any other. */
export const tintField = {
  own: (v, o) => tintRow(o, v, o.t('颜色', 'Color'), 'data-mc="ar-turn" data-key="color"',
    `<input type="color"${v && !TINTS.some(([hex]) => hex === v.toLowerCase()) ? ' class="is-own"' : ''} data-field="ar-f-color" aria-label="${o.t('别的颜色', 'Another color')}" title="${o.t('别的颜色', 'Another color')}">`),
  turn: (v, data) => data.v,
};
