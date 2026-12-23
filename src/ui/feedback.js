import { NoticeStack } from './notice-stack.js';
import { placeTip } from './placement.js';
import { watchVisibleCenter } from './loading.js';

const marks = {
  error: 'M6 6l8 8M6 14l8-8',
  warn: 'M10 4v7m0 4v.2', uncertain: 'M6.5 7a3.5 3.5 0 1 1 5 3.2Q10 11 10 12.4M10 16v.2',
};

// What a window has to say: short results in a stack, everything else as one note at a time.
export class Feedback {
  constructor(host, restore, closeLabel, reduced = false) {
    this.host = host;
    this.restore = restore;
    this.closeLabel = closeLabel;
    this.reduced = reduced;
    this.stacks = new Map();
  }

  setReduced(reduced) {
    this.reduced = reduced;
    for (const stack of this.stacks.values()) stack.setReduced(reduced);
  }

  short(kind, title, targets) {
    if (this.current || this.disposed) return;
    const target = targets.find(el => el.isConnected && el.getClientRects().length);
    if (!target) return;
    let stack = this.stacks.get(target);
    if (!stack) {
      stack = new NoticeStack({
        host: this.host, reduced: this.reduced, closeLabel: this.closeLabel,
        locate: layer => watchVisibleCenter(this.host, [target], layer),
      });
      this.stacks.set(target, stack);
    }
    const active = this.host.ownerDocument.activeElement;
    if (!active?.closest?.('.co-notices') && active !== this.host.ownerDocument.body) {
      stack.restore = () => this.restore(active);
    } else if (!stack.restore) stack.restore = () => this.restore();
    stack.show({ kind, title });
  }

  clearShort(restore) {
    for (const [target, stack] of this.stacks) {
      stack.clear(restore);
      if (!target.isConnected || !this.host.contains(target)) {
        stack.dispose();
        this.stacks.delete(target);
      }
    }
  }

  show({ kind, title, text, targets, action }) {
    if (this.disposed) return;
    if ((kind === 'success' || kind === 'info') && !action && !text) return this.short(kind, title, targets);
    if (!Object.hasOwn(marks, kind)) kind = 'warn';
    const previous = this.current;
    const active = this.host.ownerDocument.activeElement;
    const origin = [...this.stacks.values()].find(stack => stack.layer.contains(active));
    const restore = previous?.layer.contains(active) ? previous.restore : origin?.restore || (() => this.restore(active));
    this.fading?.remove();
    this.fading = null;
    const host = this.host, doc = host.ownerDocument;
    const create = (tag, cls, parent, value) => {
      const node = doc.createElement(tag);
      node.className = cls;
      if (value) node.textContent = value;
      parent.append(node);
      return node;
    };
    const layer = doc.createElement('div');
    layer.className = 'co-feedback';
    layer.dataset.kind = kind;
    layer.dataset.place = kind === 'uncertain' ? 'center' : 'bottom';
    const card = create('section', text ? 'co-note co-note-rich' : 'co-note', layer);
    const mark = create('span', 'co-note-mark', card);
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = `<svg viewBox="0 0 20 20"><path d="${marks[kind]}"/></svg>`;
    const message = create('div', 'co-note-message', card);
    message.setAttribute('role', 'alert');
    create('strong', '', message, title);
    if (text) create('p', '', message, text);
    const actions = create('div', 'co-note-actions', card);
    const note = { layer, restore, kind };
    const button = (label, cls, fn) => {
      const el = create('button', cls, actions, label);
      el.type = 'button';
      el.addEventListener('click', () => {
        if (this.current !== note) return;
        this.dismiss(!fn);
        fn?.();
      });
      return el;
    };
    if (action) {
      button(this.closeLabel, '');
      button(action.label, '', action.run).dataset.emphasis = '';
    } else button('×', 'co-note-x').setAttribute('aria-label', this.closeLabel);
    host.append(layer);
    note.release = watchVisibleCenter(host, targets, layer);
    // The new one first, then the focus leaves the previous one.
    const focusDismiss = () => actions.querySelector('button')?.focus({ preventScroll: true });
    this.clear(focusDismiss);
    this.current = note;
    // Only a decision takes the focus out of the form somebody types in, to its harmless button.
    const important = kind === 'uncertain' || (kind === 'warn' && action);
    if (important && !layer.contains(doc.activeElement)) focusDismiss();
  }

  dismiss(animate = true, restore = this.current?.restore) {
    const note = this.current;
    if (!note) return;
    this.current = null;
    const { layer } = note;
    const doc = layer.ownerDocument;
    const focused = layer.contains(doc.activeElement);
    note.release();
    layer.inert = true;
    layer.setAttribute('aria-hidden', 'true');
    if (focused && this.host.isConnected && !this.disposed) restore?.();
    if (animate && !layer.hidden && layer.getAnimations) {
      layer.dataset.leaving = '';
      const animation = layer.getAnimations().find(a => a.animationName === 'co-feedback-leave');
      if (animation) {
        this.fading = layer;
        const remove = () => {
          layer.remove();
          if (this.fading === layer) this.fading = null;
        };
        animation.finished.then(remove, remove);
        return;
      }
    }
    layer.remove();
  }

  clear(restore) {
    this.dismiss(false, restore);
    this.fading?.remove();
    this.fading = null;
    this.clearShort(restore);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const stack of this.stacks.values()) stack.dispose();
    this.stacks.clear();
    this.clear(null);
  }
}

// The tip of a 「?」, placed inside its own panel.
export function feedbackHelp(host, button, message) {
  const doc = host.ownerDocument;
  const tip = doc.createElement('div');
  tip.id = button.getAttribute('aria-describedby');
  tip.className = 'mc-help-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  tip.textContent = message;
  host.append(tip);
  let pinned = false;
  const show = tap => {
    if (!button.isConnected || !button.getClientRects().length) return;
    const entering = tip.hidden || tip.hasAttribute('data-leaving');
    if (entering) {
      tip.hidden = false;
      tip.removeAttribute('data-leaving');
      tip.classList.toggle('mc-help-in', tap);
    }
    const r = button.getBoundingClientRect(), b = host.getBoundingClientRect();
    const place = placeTip({
      anchor: { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height },
      tip: { w: tip.offsetWidth, h: tip.offsetHeight }, view: { w: host.clientWidth, h: host.clientHeight },
    });
    tip.style.left = place.x + 'px';
    tip.style.top = place.y + 'px';
    tip.style.setProperty('--tip-arrow', place.arrow + 'px');
    tip.dataset.side = place.side;
  };
  const hide = (immediate = false) => {
    if (tip.hidden) return false;
    const animate = pinned && !immediate && tip.getAnimations;
    pinned = false;
    if (animate) {
      tip.dataset.leaving = '';
      const exit = tip.getAnimations().find(a => a.animationName === 'co-feedback-leave');
      if (exit) {
        const finish = () => { if (tip.hasAttribute('data-leaving')) tip.hidden = true; };
        exit.finished.then(finish, finish);
        return true;
      }
    }
    tip.hidden = true;
    return true;
  };
  const outside = event => { if (!button.contains(event.target)) hide(); };
  const clear = () => hide(true);
  button.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') show(false); });
  button.addEventListener('pointerleave', () => { if (!pinned) hide(); });
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) show(false); });
  button.addEventListener('blur', () => hide());
  button.addEventListener('click', () => {
    if (pinned) hide();
    else { pinned = true; show(true); }
  });
  doc.addEventListener('pointerdown', outside, true);
  host.addEventListener('scroll', clear, true);
  doc.defaultView.addEventListener('resize', clear);
  return {
    hide,
    dispose() {
      doc.removeEventListener('pointerdown', outside, true);
      host.removeEventListener('scroll', clear, true);
      doc.defaultView.removeEventListener('resize', clear);
      tip.remove();
    },
  };
}
