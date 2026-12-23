// Copying text from a click. Cindy refuses every permission request from a plugin page, so the clipboard API always fails
// there, while the copy command works as long as the click's user activation lasts: it runs first, inside the click. The
// API is for an ordinary browser tab.

/** `container`: the open dialog or panel; outside a modal dialog the field would be inert and could not be selected. */
export function copyByCommand(doc, text, container) {
  if (!doc || typeof doc.execCommand !== 'function' || typeof text !== 'string' || !text) return false;
  const host = container && container.isConnected !== false ? container : doc.body;
  if (!host || typeof doc.createElement !== 'function') return false;
  const back = doc.activeElement;
  const range = back && typeof back.selectionStart === 'number' && typeof back.setSelectionRange === 'function'
    ? [back.selectionStart, back.selectionEnd, back.selectionDirection] : null;
  const field = doc.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.setAttribute('aria-hidden', 'true');
  field.tabIndex = -1;
  if (field.style) field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;margin:0;padding:0;border:0;opacity:0;pointer-events:none;';
  host.appendChild(field);
  let ok = false;
  try {
    field.select();
    ok = doc.execCommand('copy') === true;
  } catch { ok = false; }
  field.remove();
  if (back && back !== doc.body && back.isConnected !== false && typeof back.focus === 'function') {
    try { back.focus({ preventScroll: true }); } catch { /* The page keeps its current focus. */ }
    if (range) {
      try { back.setSelectionRange(range[0], range[1], range[2] || 'none'); } catch { /* Not a text field any more. */ }
    }
  }
  return ok;
}

/** Whether `text` could be copied. To be called from the click itself, before any await. */
export async function copyText(doc, text, container) {
  if (copyByCommand(doc, text, container)) return true;
  const api = doc && doc.defaultView && doc.defaultView.navigator && doc.defaultView.navigator.clipboard;
  if (!api || typeof api.writeText !== 'function' || typeof text !== 'string' || !text) return false;
  try {
    await api.writeText(text);
    return true;
  } catch {
    return false;
  }
}
