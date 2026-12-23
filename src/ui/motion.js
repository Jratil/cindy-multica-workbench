// Movements on the page. Nothing waits for them.
const EASE_OUT = 'cubic-bezier(.2,.8,.2,1)';
const preset = (duration, easing = EASE_OUT) => Object.freeze({ duration, easing });
export const MOTION = Object.freeze({ panelPage: preset(80, 'linear') });
const active = new Map();

// The cleanup runs at once: a cancel event that comes later must not reset the styles of the next animation.
export function stopMotion(root) {
  for (const [el, run] of active) {
    if (!root || root === el || root.contains?.(el) || root === run.owner || root.contains?.(run.owner)) run.stop();
  }
}

export function playMotion(el, frames, timing, { reduced = false, done, owner = el } = {}) {
  if (reduced || !el || typeof el.animate !== 'function') { done?.(); return null; }
  active.get(el)?.stop();
  let a;
  try { a = el.animate(frames, timing); } catch { done?.(); return null; }
  const clear = () => {
    if (active.get(el)?.animation !== a) return;
    active.delete(el);
    done?.();
  };
  active.set(el, { animation: a, owner, stop() { clear(); a.cancel?.(); } });
  a.onfinish = clear;
  a.oncancel = clear;
  return a;
}
