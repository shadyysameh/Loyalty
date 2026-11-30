// Data layer. Real mode: Supabase (database + owner login). Demo mode: sample data in this browser.
// Every page talks to the data only through these functions.
import { SUPABASE_URL, SUPABASE_ANON_KEY, OWNER_EMAIL, DEMO } from './config.js';
import { kv } from './kv.js';

const MESSAGES = {
  exists: 'This phone number already has a loyalty card. Ask reception to send you your card link on WhatsApp.',
  bad_name: 'Please enter your full name.',
  bad_phone: 'Please enter a valid phone number, for example 01012345678.',
  busy: 'Many people are registering right now. Please try again in a few minutes.',
  not_allowed: 'Please log in again.',
  not_found: 'No card matches that code.',
  not_approved: 'This customer is waiting for approval. Approve them first.',
  rejected: 'This registration was rejected.',
  reward_ready: 'They already have 5 stamps. Redeem the free GIT service first.',
  no_stamps: 'This card has no stamps to remove.',
  not_ready: 'The card needs 5 stamps before the reward can be redeemed.',
  cooldown: 'cooldown',
};
function friendly(e) {
  const raw = e?.message || String(e);
  const key = Object.keys(MESSAGES).find((k) => raw.includes(k));
  const err = new Error(key ? MESSAGES[key] : /fetch|network/i.test(raw) ? 'No connection. Check the internet and try again.' : raw);
  err.code = key || 'error';
  return err;
}

/* ========================= Supabase mode ========================= */
let sb = null;
function client() {
  if (!sb) {
    if (!window.supabase) throw new Error('The Supabase library did not load.');
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, storageKey: 'gitdoc-owner' } });
  }
  return sb;
}
async function rpc(fn, args = {}) {
  const { data, error } = await client().rpc(fn, args);
  if (error) throw friendly(error);
  return data;
}

const real = {
  register: (name, phone) => rpc('register_customer', { p_name: name, p_phone: phone }),
  getCard: (token) => rpc('get_card', { p_token: token }),
  async login(password) {
    const { error } = await client().auth.signInWithPassword({ email: OWNER_EMAIL, password });
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Wrong password.' : error.message);
    if (!(await rpc('is_admin'))) { await client().auth.signOut(); throw new Error('This account is not set up as the clinic owner yet (see SETUP.md, step 3).'); }
  },
  logout: () => client().auth.signOut(),
  async isOwner() {
    const { data } = await client().auth.getSession();
    if (!data.session) return false;
    try { return await rpc('is_admin'); } catch { return false; }
  },
  stats: () => rpc('admin_stats'),
  customers: (q = '') => rpc('admin_customers', { p_search: q }),
  customer: (id) => rpc('admin_customer', { p_id: id }),
  lookup: (code) => rpc('admin_lookup', { p_code: code }),
  approve: (id) => rpc('admin_approve', { p_id: id }),
  reject: (id) => rpc('admin_reject', { p_id: id }),
  addStamp: (id, override = false) => rpc('admin_add_stamp', { p_id: id, p_override: override }),
  removeStamp: (id) => rpc('admin_remove_stamp', { p_id: id }),
  redeem: (id) => rpc('admin_redeem', { p_id: id }),
  update: (id, f) => rpc('admin_update', { p_id: id, p_name: f.name, p_phone: f.phone, p_notes: f.notes }),
  remove: (id) => rpc('admin_delete', { p_id: id }),
};

/* ========================= Demo mode ========================= */
const GOAL = 5, COOLDOWN_H = 12, DAY = 864e5, KEY = 'gitdoc-demo-v1';
const DEMO_PASSWORD = 'demo';
const iso = (t) => new Date(t).toISOString();
const memberNo = (id) => 'SS-' + String(id).padStart(4, '0');
const randToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

function normPhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (/^01\d{9}$/.test(d)) d = '+20' + d.slice(1);
  else if (d.startsWith('00')) d = '+' + d.slice(2);
  else if (!d.startsWith('+')) d = '+' + d;
  return /^\+\d{8,15}$/.test(d) ? d : null;
}

function seed() {
  const now = Date.now();
  const mk = (id, name, phone, status, stampDays, redeemDays = []) => {
    const first = Math.max(...stampDays, ...redeemDays, 0.5) + 1;
    const events = [{ type: 'signup', t: now - first * DAY }];
    if (status !== 'pending') events.push({ type: status === 'active' ? 'approve' : 'reject', t: now - (first - 0.1) * DAY });
    stampDays.forEach((d) => events.push({ type: 'stamp', t: now - d * DAY }));
    redeemDays.forEach((d) => events.push({ type: 'redeem', t: now - d * DAY }));
    events.sort((a, b) => b.t - a.t);
    return { id, token: randToken(), name, phone, notes: '', status, events };
  };
  return {
    nextId: 8,
    customers: [
      mk(1, 'Mona Adel', '+201011112222', 'active', [12, 9, 4]),
      mk(2, 'Karim Hassan', '+201122223333', 'active', [13, 11, 8, 5, 1.2]),
      mk(3, 'Youssef Nabil', '+201233334444', 'active', [3]),
      mk(4, 'Salma Fathy', '+201544445555', 'active', [10, 7, 6, 2]),
      mk(5, 'Omar Khaled', '+201066667777', 'active', [75, 70]),
      mk(6, 'Nour Ali', '+201099998888', 'active', [6, 2.5], [0.4]),
      mk(7, 'Hana Samir', '+201277776666', 'pending', []),
    ],
  };
}
let mem = null;
function store() {
  if (mem) return mem;
  try { mem = JSON.parse(kv.get(KEY) || 'null'); } catch { mem = null; }
  if (!mem) { mem = seed(); save(); }
  return mem;
}
function save() { kv.set(KEY, JSON.stringify(mem)); }
const wait = (v) => new Promise((r) => setTimeout(() => r(v), 120));
const fail = (code) => Promise.reject(friendly(new Error(code)));

function derive(c) {
  let stamps = 0, total = 0, redeemed = 0, lastVisit = null, lastStamp = null;
  [...c.events].reverse().forEach((e) => {
    if (e.type === 'stamp') { stamps++; total++; lastVisit = e.t; lastStamp = e.t; }
    if (e.type === 'unstamp') { stamps = Math.max(0, stamps - 1); total = Math.max(0, total - 1); }
    if (e.type === 'redeem') { stamps = 0; redeemed++; lastVisit = e.t; }
  });
  return { stamps: Math.min(stamps, GOAL), total, redeemed, lastVisit, lastStamp };
}
function view(c, withEvents) {
  const d = derive(c);
  const joined = c.events[c.events.length - 1].t;
  const approved = c.events.find((e) => e.type === 'approve');
  const v = {
    id: c.id, memberNo: memberNo(c.id), token: c.token, name: c.name, phone: c.phone, status: c.status, notes: c.notes,
    stamps: d.stamps, goal: GOAL, totalStamps: d.total, rewardsRedeemed: d.redeemed,
    rewardReady: c.status === 'active' && d.stamps >= GOAL,
    createdAt: iso(joined), approvedAt: approved ? iso(approved.t) : null,
    lastVisitAt: d.lastVisit ? iso(d.lastVisit) : null, lastStampAt: d.lastStamp ? iso(d.lastStamp) : null,
  };
  if (withEvents) v.events = c.events.map((e) => ({ type: e.type, createdAt: iso(e.t) }));
  return v;
}
const find = (id) => store().customers.find((c) => c.id === Number(id));
function act(id, fn) {
  const c = find(id);
  if (!c) return fail('not_found');
  const r = fn(c, derive(c));
  if (r) return fail(r);
  save();
  return wait(view(c));
}
let demoOwner = false;
demoOwner = kv.get('gitdoc-demo-owner') === '1';

const demo = {
  register(name, phone) {
    const n = String(name || '').trim().replace(/\s+/g, ' ');
    const p = normPhone(phone);
    if (n.length < 2) return fail('bad_name');
    if (!p) return fail('bad_phone');
    const s = store();
    if (s.customers.some((c) => c.phone === p)) return fail('exists');
    const c = { id: s.nextId++, token: randToken(), name: n, phone: p, notes: '', status: 'pending', events: [{ type: 'signup', t: Date.now() }] };
    s.customers.push(c); save();
    return wait(c.token);
  },
  getCard(token) {
    const c = store().customers.find((x) => x.token === token);
    if (!c) return wait(null);
    const d = derive(c);
    return wait({ name: c.name, memberNo: memberNo(c.id), status: c.status, stamps: d.stamps, goal: GOAL, rewardName: 'Free GIT service', rewardsRedeemed: d.redeemed });
  },
  login(password) {
    if (password !== DEMO_PASSWORD) return Promise.reject(new Error('Wrong password. In demo mode the password is "demo".'));
    demoOwner = true;
    kv.set('gitdoc-demo-owner', '1');
    return wait();
  },
  logout() { demoOwner = false; kv.remove('gitdoc-demo-owner'); return wait(); },
  isOwner: () => wait(demoOwner),
  stats() {
    const cs = store().customers, now = Date.now(), wk = now - 7 * DAY;
    const ev = cs.flatMap((c) => c.events);
    const visitsByDay = [...Array(14)].map((_, i) => {
      const d = new Date(now - (13 - i) * DAY); d.setHours(0, 0, 0, 0);
      return { date: d.toISOString().slice(0, 10), visits: ev.filter((e) => (e.type === 'stamp' || e.type === 'redeem') && e.t >= +d && e.t < +d + DAY).length };
    });
    const views = cs.map((c) => view(c));
    return wait({
      goal: GOAL, rewardName: 'Free GIT service',
      customers: views.filter((v) => v.status === 'active').length,
      pending: views.filter((v) => v.status === 'pending').length,
      newThisWeek: views.filter((v) => Date.parse(v.createdAt) > wk).length,
      stampsThisWeek: ev.filter((e) => e.type === 'stamp' && e.t > wk).length,
      rewardsReady: views.filter((v) => v.rewardReady).length,
      redeemedTotal: views.reduce((a, v) => a + v.rewardsRedeemed, 0),
      redeemedThisMonth: ev.filter((e) => e.type === 'redeem' && e.t > now - 30 * DAY).length,
      inactive: views.filter((v) => v.status === 'active' && now - Date.parse(v.lastVisitAt || v.createdAt) > 60 * DAY).length,
      visitsByDay,
    });
  },
  customers(q = '') {
    const s = q.trim().toLowerCase();
    const list = store().customers.map((c) => view(c))
      .filter((v) => !s || v.name.toLowerCase().includes(s) || v.phone.includes(s) || v.memberNo.toLowerCase().includes(s))
      .sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || Date.parse(b.lastVisitAt || b.createdAt) - Date.parse(a.lastVisitAt || a.createdAt));
    return wait(list);
  },
  customer(id) { const c = find(id); return c ? wait(view(c, true)) : fail('not_found'); },
  lookup(code) {
    let k = String(code || '').trim();
    const m = k.match(/[?&]c=([A-Za-z0-9]+)/); if (m) k = m[1];
    const cs = store().customers;
    let c = cs.find((x) => x.token === k);
    if (!c && /^(ss-?)?0*\d{1,6}$/i.test(k)) c = find(k.replace(/\D/g, ''));
    if (!c) { const p = normPhone(k); if (p) c = cs.find((x) => x.phone === p); }
    return c ? wait(view(c)) : fail('not_found');
  },
  approve: (id) => act(id, (c) => { c.status = 'active'; c.events.unshift({ type: 'approve', t: Date.now() }); }),
  reject: (id) => act(id, (c) => { c.status = 'rejected'; c.events.unshift({ type: 'reject', t: Date.now() }); }),
  addStamp: (id, override = false) => act(id, (c, d) => {
    if (c.status === 'pending') return 'not_approved';
    if (c.status === 'rejected') return 'rejected';
    if (d.stamps >= GOAL) return 'reward_ready';
    if (!override && d.lastStamp && Date.now() - d.lastStamp < COOLDOWN_H * 36e5) return 'cooldown';
    c.events.unshift({ type: 'stamp', t: Date.now() });
  }),
  removeStamp: (id) => act(id, (c, d) => {
    if (!d.stamps) return 'no_stamps';
    const i = c.events.findIndex((e) => e.type === 'stamp'); if (i >= 0) c.events.splice(i, 1);
    c.events.unshift({ type: 'unstamp', t: Date.now() });
  }),
  redeem: (id) => act(id, (c, d) => {
    if (c.status !== 'active' || d.stamps < GOAL) return 'not_ready';
    c.events.unshift({ type: 'redeem', t: Date.now() });
  }),
  update: (id, f) => act(id, (c) => {
    const p = normPhone(f.phone);
    if (!p) return 'bad_phone';
    if (String(f.name || '').trim().length < 2) return 'bad_name';
    if (store().customers.some((x) => x.phone === p && x.id !== c.id)) return 'exists';
    c.name = f.name.trim().slice(0, 80); c.phone = p; c.notes = String(f.notes || '').slice(0, 2000);
  }),
  remove(id) { const s = store(); s.customers = s.customers.filter((c) => c.id !== Number(id)); save(); return wait(); },
  resetDemo() { mem = seed(); save(); },
};

export const api = DEMO ? demo : real;
export { DEMO };
