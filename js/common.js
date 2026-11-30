// Shared helpers for every page.
import { kv } from './kv.js';
export const CAPSULE = `<svg viewBox="-16 -16 32 32" aria-hidden="true"><defs><linearGradient id="capg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#ffe2c8"/><stop offset=".5" stop-color="#ff5a6e"/><stop offset="1" stop-color="#b3132e"/></linearGradient></defs><g transform="rotate(-35)"><rect x="-7" y="-13" width="14" height="26" rx="7" fill="url(#capg)" stroke="#fff" stroke-width="1"/></g></svg>`;

/** The site's root URL (works on username.github.io/repo/ and on a custom domain). */
export const SITE_ROOT = new URL('../', import.meta.url).href;
export const cardUrl = (token) => `${SITE_ROOT}card.html?c=${encodeURIComponent(token)}`;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function stampsHtml(stamps, goal, popIndex = -1) {
  let h = '';
  for (let i = 0; i < goal; i++) {
    const on = i < stamps, reward = i === goal - 1;
    h += `<div class="stamp${on ? ' on' : ''}${reward && !on ? ' reward' : ''}${i === popIndex ? ' pop' : ''}" aria-hidden="true">${on ? CAPSULE : reward ? 'Free' : i + 1}</div>`;
  }
  return `<div class="stamps" role="img" aria-label="${stamps} of ${goal} stamps">${h}</div>`;
}

export const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export function ago(iso) {
  if (!iso) return 'never';
  const m = (Date.now() - Date.parse(iso)) / 6e4;
  if (m < 1) return 'just now';
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  const d = Math.round(m / 1440);
  return d < 60 ? `${d} day${d > 1 ? 's' : ''} ago` : fmtDate(iso);
}

/** Customer's own card token, remembered on their phone. */
export const myCard = {
  get() { return kv.get('gitdoc-my-card') || ''; },
  set(t) { kv.set('gitdoc-my-card', t); },
  clear() { kv.remove('gitdoc-my-card'); },
};

/** Small banner shown on every page while the site runs on sample data. */
export function demoBanner(isAdmin) {
  const el = document.createElement('div');
  el.className = 'demo-banner';
  el.innerHTML = isAdmin
    ? '<b>Demo mode</b> · sample data saved only in this browser · password: <code>demo</code> · <button type="button" id="resetDemo">Reset sample data</button>'
    : '<b>Demo mode</b> · sample data saved only in this browser. Connect Supabase to go live (see SETUP.md).';
  document.body.prepend(el);
  return el;
}
