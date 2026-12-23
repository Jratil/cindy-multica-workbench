const TIP_MARGIN = 8; // px between a tip and the edge of the window

/**
 * Where a tip goes (viewport px): below the switch when it fits, else above (the other way round with prefer: 'above'),
 * slid sideways to stay inside the window. { x, y, side: 'below' | 'above', arrow (x of the pointer inside the tip) }.
 */
export function placeTip({ anchor, tip, view, gap = 8, prefer = 'below' }) {
  const below = anchor.y + anchor.h + gap;
  const above = anchor.y - gap - tip.h;
  const fitsBelow = below + tip.h <= view.h - TIP_MARGIN;
  const fitsAbove = above >= TIP_MARGIN;
  const side = prefer === 'above' ? (fitsAbove || !fitsBelow ? 'above' : 'below') : fitsBelow || !fitsAbove ? 'below' : 'above';
  const cx = anchor.x + anchor.w / 2;
  const maxX = Math.max(TIP_MARGIN, view.w - TIP_MARGIN - tip.w);
  const x = Math.round(Math.min(maxX, Math.max(TIP_MARGIN, cx - tip.w / 2)));
  const arrow = Math.round(Math.min(Math.max(12, tip.w - 12), Math.max(12, cx - x)));
  return { x, y: Math.round(side === 'below' ? below : above), side, arrow };
}
