// The look of waiting, laid over the visible part of what is waited for. The request itself is the caller's.
export const WAIT = Object.freeze({ showAfter: 120, slowAfter: 3000 });

export function watchVisibleCenter(host, targets, layer) {
  const win = host.ownerDocument.defaultView;
  if (!win?.getComputedStyle) return () => {};
  const vv = win.visualViewport;
  const observed = new Set();
  for (const target of targets) {
    for (let node = target; node && !observed.has(node); node = node.parentElement) observed.add(node);
  }
  let frame = 0;
  function update() {
    frame = 0;
    // The first of them on show: a narrower page can hide a column meanwhile.
    const target = targets.find(el => el.isConnected && el.getClientRects().length);
    if (!target || !host.offsetWidth || !host.offsetHeight) {
      layer.hidden = true;
      return;
    }
    const base = host.getBoundingClientRect();
    const sx = base.width / host.offsetWidth, sy = base.height / host.offsetHeight;
    const r = target.getBoundingClientRect();
    const vx = vv?.offsetLeft || 0, vy = vv?.offsetTop || 0;
    let left = Math.max(r.left, base.left, vx), top = Math.max(r.top, base.top, vy);
    let right = Math.min(r.right, base.right, vx + (vv?.width || win.innerWidth));
    let bottom = Math.min(r.bottom, base.bottom, vy + (vv?.height || win.innerHeight));
    for (let node = target.parentElement; node && node !== host.ownerDocument.documentElement; node = node.parentElement) {
      const style = win.getComputedStyle(node);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const b = node.getBoundingClientRect();
      if (style.overflowX !== 'visible') {
        const scale = b.width / (node.offsetWidth || 1);
        left = Math.max(left, b.left + node.clientLeft * scale);
        right = Math.min(right, b.left + (node.clientLeft + node.clientWidth) * scale);
      }
      if (style.overflowY !== 'visible') {
        const scale = b.height / (node.offsetHeight || 1);
        top = Math.max(top, b.top + node.clientTop * scale);
        bottom = Math.min(bottom, b.top + (node.clientTop + node.clientHeight) * scale);
      }
    }
    const width = (right - left) / sx, height = (bottom - top) / sy;
    layer.hidden = !sx || !sy || width < (layer.hasAttribute('data-failed') ? 148 : 126) || height < 44;
    if (layer.hidden) return;
    layer.toggleAttribute('data-compact', height < 172);
    layer.toggleAttribute('data-tight', height < 98 || (height < 172 && width < 212));
    Object.assign(layer.style, {
      left: (left - base.left) / sx - host.clientLeft + host.scrollLeft + 'px',
      top: (top - base.top) / sy - host.clientTop + host.scrollTop + 'px',
      width: width + 'px', height: height + 'px',
    });
  }
  const schedule = () => { if (!frame) frame = win.requestAnimationFrame(update); };
  const resize = win.ResizeObserver && new win.ResizeObserver(schedule);
  for (const node of observed) resize?.observe(node);
  const events = [[win, 'resize'], [win, 'scroll'], [vv, 'resize'], [vv, 'scroll']];
  for (const [obj, event] of events) obj?.addEventListener(event, schedule, { capture: true, passive: true });
  update();
  return () => {
    resize?.disconnect();
    for (const [obj, event] of events) obj?.removeEventListener(event, schedule, true);
    win.cancelAnimationFrame(frame);
  };
}

function ring(doc) {
  const el = doc.createElement('i');
  el.className = 'co-wait-ring';
  el.setAttribute('aria-hidden', 'true');
  return el;
}

export function waitButton(button) {
  const icon = ring(button.ownerDocument);
  const name = button.getAttribute('aria-label');
  if (name === null) button.setAttribute('aria-label', button.textContent);
  button.classList.add('co-wait-trigger');
  button.dataset.spinning = '';
  button.append(icon);
  return {
    dispose() {
      icon.remove();
      button.classList.remove('co-wait-trigger');
      delete button.dataset.spinning;
      if (name === null) button.removeAttribute('aria-label');
    },
  };
}

export function waitLayer({ host, targets, label, controls = [], size = 'panel', failed = false }) {
  const doc = host.ownerDocument;
  const layer = doc.createElement('div');
  layer.className = size === 'screen' ? 'co-wait' : 'co-wait mc-wait';
  layer.dataset.size = size;
  if (failed) layer.dataset.failed = '';
  const box = doc.createElement('div');
  box.className = 'co-wait-box';
  const line = doc.createElement('p');
  line.className = 'co-wait-line';
  line.textContent = label;
  if (size === 'screen') line.setAttribute('role', 'status');
  else line.setAttribute('aria-hidden', 'true');
  const actions = doc.createElement('div');
  actions.className = 'co-wait-actions';
  for (const [action, text] of controls) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.dataset.mc = action;
    button.textContent = text;
    actions.append(button);
  }
  box.append(ring(doc), line, actions);
  layer.append(box);
  if (size === 'panel') targets[0].dataset.waitArea = '';
  host.append(layer);
  const release = watchVisibleCenter(host, targets, layer);
  return {
    layer,
    slow() { layer.dataset.slow = ''; },
    dispose(animate = false) {
      release();
      if (size === 'panel') delete targets[0].dataset.waitArea;
      layer.inert = true;
      layer.setAttribute('aria-hidden', 'true');
      if (animate && !layer.hidden && layer.getAnimations) {
        layer.style.setProperty('--wait-current', doc.defaultView.getComputedStyle(layer).opacity);
        layer.dataset.leaving = '';
        const exit = layer.getAnimations().find(a => a.animationName === 'co-wait-out');
        if (exit) {
          exit.finished.then(() => layer.remove(), () => layer.remove());
          return;
        }
      }
      layer.remove();
    },
  };
}
