// Short results that go by themselves, a few at a time, over one part of a window. Nothing with an action belongs here.
export const NOTICE_TIMING = Object.freeze({
  success: 2200, info: 4000, enter: 100, leave: 70, move: 140,
});

function capacity(layer) {
  const w = layer.clientWidth, h = layer.clientHeight;
  return h < 210 || w < 240 ? 1 : w < 420 || h < 360 ? 2 : 3;
}

export class NoticeStack {
  constructor({ host, locate, restore, closeLabel, reduced = false }) {
    const doc = host.ownerDocument;
    this.doc = doc;
    this.restore = restore;
    this.closeLabel = closeLabel;
    this.rows = [];
    this.reduced = reduced;
    this.layer = doc.createElement('div');
    this.layer.className = 'co-notices';
    this.live = doc.createElement('div');
    this.live.className = 'co-notices-live';
    this.live.setAttribute('role', 'status');
    this.live.setAttribute('aria-atomic', 'true');
    host.append(this.layer, this.live);
    this.release = locate?.(this.layer);
    this.onVisibility = () => {
      for (const row of this.rows) this.hold(row, 'hidden', doc.visibilityState === 'hidden');
    };
    doc.addEventListener('visibilitychange', this.onVisibility);
    const Observer = doc.defaultView?.ResizeObserver;
    if (Observer) {
      this.observer = new Observer(() => this.trim());
      this.observer.observe(this.layer);
    }
  }

  get still() { return this.reduced || !this.layer.animate; }

  setReduced(value) {
    this.reduced = value;
    if (this.still) this.settle();
  }

  clear(restore = this.restore) {
    const focused = this.layer.contains(this.doc.activeElement);
    this.settle();
    for (const row of [...this.rows]) this.remove(row);
    this.live.textContent = '';
    if (focused && !this.disposed && this.layer.isConnected) restore?.();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.doc.removeEventListener('visibilitychange', this.onVisibility);
    this.observer?.disconnect();
    this.release?.();
    this.clear();
    this.live.remove();
    this.layer.remove();
  }

  hold(row, reason, value) {
    if (!this.rows.includes(row) || row.holds.has(reason) === value) return;
    if (value) {
      if (!row.holds.size) row.left = Math.max(0, row.left - (Date.now() - row.since));
      row.holds.add(reason);
    } else row.holds.delete(reason);
    this.arm(row);
  }

  arm(row) {
    clearTimeout(row.timer);
    if (row.holds.size) return;
    row.since = Date.now();
    row.timer = setTimeout(() => this.dismiss(row), row.left);
    row.timer?.unref?.();
  }

  remove(row) {
    const index = this.rows.indexOf(row);
    if (index < 0) return;
    this.rows.splice(index, 1);
    clearTimeout(row.timer);
    row.animation?.cancel();
    row.node.remove();
  }

  trim() {
    const limit = capacity(this.layer);
    // A page in the background can have the focus without having sent focusin.
    const focused = r => r.holds.has('focus') || r.node.contains(this.doc.activeElement);
    while (this.rows.length > limit) {
      const old = this.rows.find(r => !focused(r) && !r.holds.has('pointer'))
        || this.rows.find(r => !focused(r));
      if (!old) break;
      this.remove(old);
    }
  }

  settle() {
    this.fading?.remove();
    this.fading = null;
    for (const row of this.rows) {
      row.animation?.cancel();
      row.animation = null;
    }
  }

  // The rows glide from where they are seen now to their new places.
  layout(change) {
    const before = new Map();
    if (!this.still) for (const r of this.rows) before.set(r, r.node.getBoundingClientRect().top);
    this.settle();
    change();
    if (this.still) return;
    const shifts = this.rows.map(r => before.get(r) - r.node.getBoundingClientRect().top);
    this.rows.forEach((row, i) => {
      const dy = shifts[i];
      if (dy === 0) return;
      const added = !before.has(row);
      const from = added ? { transform: 'translateY(3px)', opacity: 0 } : { transform: 'translateY(' + dy + 'px)' };
      row.animation = row.node.animate([from, { transform: 'none', opacity: 1 }], added
        ? { duration: NOTICE_TIMING.enter, easing: 'cubic-bezier(.2,.8,.2,1)' }
        : { duration: NOTICE_TIMING.move, easing: 'cubic-bezier(.3,0,.2,1)' });
    });
  }

  show({ kind, title }) {
    if (this.disposed || !this.layer.isConnected || (kind !== 'success' && kind !== 'info') || !title) return;
    const ms = NOTICE_TIMING[kind];
    const match = this.rows.find(row => row.kind === kind && row.title === title);
    if (match) {
      match.count++;
      match.badge.textContent = '×' + match.count;
      match.badge.hidden = false;
      match.left = ms;
      this.arm(match);
      return;
    }
    const make = (tag, cls, value) => {
      const el = this.doc.createElement(tag);
      el.className = cls;
      if (value) el.textContent = value;
      return el;
    };
    const node = make('div', 'co-notice');
    node.dataset.kind = kind;
    const icon = make('span', 'co-notice-icon', kind === 'success' ? '✓' : 'i');
    icon.setAttribute('aria-hidden', 'true');
    const message = make('span', 'co-notice-title', title);
    const badge = make('span', 'co-notice-count');
    badge.hidden = true;
    const button = make('button', 'co-notice-close', '×');
    button.type = 'button';
    button.setAttribute('aria-label', this.closeLabel + ' · ' + title);
    node.append(icon, message, badge, button);
    const row = { node, title, kind, button, badge, count: 1, left: ms, holds: new Set() };
    button.addEventListener('click', () => this.dismiss(row));
    node.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') this.hold(row, 'pointer', true); });
    node.addEventListener('pointerleave', () => this.hold(row, 'pointer', false));
    node.addEventListener('focusin', () => this.hold(row, 'focus', true));
    node.addEventListener('focusout', e => { if (!node.contains(e.relatedTarget)) this.hold(row, 'focus', false); });
    if (this.doc.visibilityState === 'hidden') row.holds.add('hidden');
    this.layout(() => {
      this.rows.push(row);
      this.layer.append(node);
      this.trim();
    });
    this.live.textContent = title;
    if (this.rows.includes(row)) this.arm(row);
  }

  dismiss(row) {
    const index = this.rows.indexOf(row);
    if (index < 0) return;
    const { node } = row;
    const focused = node.contains(this.doc.activeElement);
    const box = node.getBoundingClientRect();
    const base = this.layer.getBoundingClientRect();
    this.layout(() => this.remove(row));
    if (!this.rows.length) this.live.textContent = '';
    if (focused) {
      const next = this.rows[index] || this.rows[index - 1];
      if (next) next.button.focus({ preventScroll: true });
      else this.restore?.();
    }
    if (this.disposed || this.still || !box.height || !this.layer.isConnected) return;
    node.inert = true;
    node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, { position: 'absolute', top: box.top - base.top + 'px', left: box.left - base.left + 'px', width: box.width + 'px' });
    this.layer.append(node);
    const a = node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: NOTICE_TIMING.leave, easing: 'linear', fill: 'forwards' });
    const remove = () => {
      if (this.fading?.node !== node) return;
      this.fading = null;
      node.remove();
      a.cancel();
    };
    this.fading = { node, remove };
    a.finished.then(remove, remove);
  }
}
