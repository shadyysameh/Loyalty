// Small key-value store that survives moving between pages, even where the browser
// blocks localStorage (private mode, some in-app browsers and embedded viewers).
// Order: localStorage → sessionStorage → window.name (kept by the tab across page loads).

const PREFIX = 'gitdoc-kv:';

function usable(name) {
  try {
    const s = window[name];
    s.setItem('__kv', '1'); s.removeItem('__kv');
    return s;
  } catch { return null; }
}
const stores = [usable('localStorage'), usable('sessionStorage')].filter(Boolean);

function readName() {
  try { return window.name.startsWith(PREFIX) ? JSON.parse(window.name.slice(PREFIX.length)) : {}; } catch { return {}; }
}
function writeName(obj) {
  try { window.name = PREFIX + JSON.stringify(obj); } catch { /* ignore */ }
}

export const kv = {
  get(key) {
    for (const s of stores) { try { const v = s.getItem(key); if (v !== null) return v; } catch { /* next */ } }
    const v = readName()[key];
    return v === undefined ? null : v;
  },
  set(key, value) {
    for (const s of stores) { try { s.setItem(key, value); } catch { /* next */ } }
    if (!stores.length) writeName({ ...readName(), [key]: String(value) });
  },
  remove(key) {
    for (const s of stores) { try { s.removeItem(key); } catch { /* next */ } }
    if (!stores.length) { const o = readName(); delete o[key]; writeName(o); }
  },
};
