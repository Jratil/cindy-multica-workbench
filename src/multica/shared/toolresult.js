// What a page in Cindy's sidebar gets back from a tool of the plugin (the MCP Apps SDK's callServerTool).

import { isObj } from '../../shared/util.js';

/** The text of a tool result: its first text item (else the first item's text), or ''. */
function textOf(result) {
  const content = Array.isArray(result && result.content) ? result.content : [];
  const item = content.find((c) => c && c.type === 'text' && typeof c.text === 'string') || content[0];
  return item && typeof item.text === 'string' ? item.text : '';
}

/** A failed call as an Error whose code is the error code in its message where there is one. */
function callError(message) {
  const text = String(message || '').slice(0, 300);
  const m = text.match(/\b[A-Z][A-Z_]{4,}\b/);
  const code = m ? m[0] : /\btimed?\s*out\b/i.test(text) ? 'TIMEOUT' : 'TOOL_FAILED';
  return Object.assign(new Error(text || code), { code });
}

/**
 * The data of a tool result; throws (err.code) when the tool failed. A host may wrap the plugin's result once more: an
 * object structuredContent inside it is then the data.
 */
export function viewToolData(result) {
  if (!isObj(result)) throw callError('TOOL_FAILED: no result');
  if (result.isError) throw callError(textOf(result) || 'TOOL_FAILED');
  let data = isObj(result.structuredContent) ? result.structuredContent : null;
  if (!data) {
    try {
      data = JSON.parse(textOf(result));
    } catch (_) {
      data = null;
    }
  }
  if (isObj(data) && data.isError === true) throw callError(textOf(data) || 'TOOL_FAILED');
  if (isObj(data) && isObj(data.structuredContent)) data = data.structuredContent;
  if (!isObj(data)) throw callError('TOOL_FAILED: unreadable result');
  return data;
}
