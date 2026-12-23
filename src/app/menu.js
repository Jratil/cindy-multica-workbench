// The one small menu of the page, under the button that opened it.
export class PageMenu {
  constructor(root) {
    Object.assign(this, { root, el: null, button: null });
    this.away = (ev) => {
      if (!this.el.contains(ev.target) && !this.button.contains(ev.target)) this.close(false);
    };
  }

  /** `pick(item)` gets the button that was pressed. Asked for while it is open, it closes. */
  toggle(button, { html, label, pick }) {
    if (this.el) return this.close();
    const el = document.createElement('div');
    el.className = 'wb-pop';
    el.id = 'pages';
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', label);
    el.innerHTML = html;
    Object.assign(this, { el, button });
    this.root.append(el);
    button.setAttribute('aria-expanded', 'true');
    el.addEventListener('click', (ev) => {
      const item = ev.target.closest('button');
      if (!item) return;
      this.close(false);
      pick(item);
    });
    el.addEventListener('keydown', (ev) => this.move(ev));
    document.addEventListener('pointerdown', this.away, true);
    (el.querySelector('[aria-current="page"]') || el.querySelector('button')).focus({ preventScroll: true });
  }

  draw(html) {
    if (!this.el || this.el.innerHTML === html) return;
    const at = [...this.el.querySelectorAll('button')].indexOf(document.activeElement);
    this.el.innerHTML = html;
    if (at >= 0) this.el.querySelectorAll('button')[at]?.focus({ preventScroll: true });
  }

  move(ev) {
    if (ev.key === 'Tab') return this.close();
    const all = [...this.el.querySelectorAll('button')], at = all.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    all[(to + all.length) % all.length].focus({ preventScroll: true });
  }

  close(refocus = true) {
    const { el, button } = this;
    if (!el) return;
    Object.assign(this, { el: null, button: null });
    document.removeEventListener('pointerdown', this.away, true);
    el.remove();
    button.setAttribute('aria-expanded', 'false');
    if (refocus) button.focus({ preventScroll: true });
  }
}
