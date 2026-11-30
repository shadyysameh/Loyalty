// Customer detail + actions, shared by the dashboard drawer and the scanner.
import { api } from './api.js';
import { esc, stampsHtml, fmtDate, fmtDateTime, ago, cardUrl } from './common.js';

const EVENT_LABEL = { signup: 'Registered', approve: 'Approved', reject: 'Rejected', stamp: 'Stamp added', unstamp: 'Stamp removed', redeem: 'Free GIT service redeemed' };
const STATUS = { pending: '<span class="badge warn">Waiting for approval</span>', rejected: '<span class="badge bad">Rejected</span>', active: '' };

/**
 * Renders the panel into `el`. `opts.onChange(customer|null)` runs after any change (null = deleted).
 * `opts.compact` hides editing/history (scanner).
 */
export async function renderCustomer(el, id, opts = {}) {
  let c = await api.customer(id);
  let flash = opts.flash || '', popIndex = -1, pending = '';

  const draw = () => {
    const left = c.goal - c.stamps;
    const first = c.name.split(' ')[0];
    const waText = encodeURIComponent(`Hi ${first}, here is your loyalty card for Dr. Shady Sameh's clinic. Collect ${c.goal} stamps and get a free GIT service:\n${cardUrl(c.token)}`);
    const waPhone = c.phone.replace(/\D/g, '');
    const sinceH = c.lastStampAt ? (Date.now() - Date.parse(c.lastStampAt)) / 36e5 : 0;
    const since = sinceH < 1 ? Math.max(1, Math.round(sinceH * 60)) + ' min' : Math.round(sinceH * 10) / 10 + ' h';

    let main;
    if (c.status === 'pending') {
      main = `<div class="actions"><button class="btn wide" data-a="approve">Approve registration</button><button class="btn ghost small danger" data-a="reject" style="grid-column:1/-1">Reject</button></div>`;
    } else if (c.status === 'rejected') {
      main = `<div class="actions"><button class="btn ghost wide" data-a="approve">Approve after all</button></div>`;
    } else {
      main = `<div class="actions">
          ${c.rewardReady ? `<button class="btn peach wide" data-a="redeem">Redeem free GIT service</button>` : `<button class="btn wide" data-a="stamp">Add stamp (${c.stamps + 1}/${c.goal})</button>`}
          <button class="btn ghost small" data-a="unstamp" ${c.stamps ? '' : 'disabled'}>Undo a stamp</button>
          <a class="btn ghost small" href="https://wa.me/${waPhone}?text=${waText}" target="_blank" rel="noopener">Send card on WhatsApp</a>
        </div>`;
    }

    const confirmBox = {
      cooldown: `This card already got a stamp <b>${since} ago</b>. Is this really a new visit?<div><button class="btn peach small" data-a="stamp-override">Yes, add another stamp</button> <button class="btn ghost small" data-a="cancel">Cancel</button></div>`,
      redeem: `Give ${esc(first)} the free GIT service and reset the card to 0?<div><button class="btn peach small" data-a="redeem-yes">Yes, redeem</button> <button class="btn ghost small" data-a="cancel">Cancel</button></div>`,
      unstamp: `Remove one stamp from ${esc(first)}?<div><button class="btn peach small" data-a="unstamp-yes">Yes, remove</button> <button class="btn ghost small" data-a="cancel">Cancel</button></div>`,
      reject: `Reject ${esc(first)}'s registration? Their card will show as not active.<div><button class="btn peach small" data-a="reject-yes">Yes, reject</button> <button class="btn ghost small" data-a="cancel">Cancel</button></div>`,
      delete: `Permanently delete ${esc(c.name)} (${c.memberNo}) and their stamp history? This can't be undone.<div><button class="btn small danger" data-a="delete-yes">Delete forever</button> <button class="btn ghost small" data-a="cancel">Cancel</button></div>`,
    }[pending];

    el.innerHTML = `
      <div class="cp">
        <h3>${esc(c.name)}${c.rewardReady ? '<span class="badge">Reward ready</span>' : ''}${STATUS[c.status]}</h3>
        <div class="meta">${esc(c.memberNo)} · <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a> · ${c.status === 'pending' ? `registered ${ago(c.createdAt)}` : `last visit ${ago(c.lastVisitAt)}`}</div>
        <div class="lcard">${stampsHtml(c.stamps, c.goal, popIndex)}</div>
        <p class="state">${c.status === 'pending' ? 'New registration. Check their name and phone, then approve to start giving stamps.'
          : c.status === 'rejected' ? 'This registration was rejected.'
          : c.rewardReady ? `<b>${c.goal}/${c.goal} stamps.</b> Give them their free GIT service, then tap redeem.`
          : `<b>${c.stamps}/${c.goal} stamps</b> · ${left} more ${left === 1 ? 'visit' : 'visits'} to a free GIT service.`}
          ${c.rewardsRedeemed ? ` Free services so far: ${c.rewardsRedeemed}.` : ''}</p>
        ${flash ? `<div class="ok" role="status">${flash}</div>` : ''}
        ${confirmBox ? `<div class="warn" role="alert">${confirmBox}</div>` : ''}
        ${main}
        ${opts.compact ? '' : `
        <details>
          <summary>Edit details</summary>
          <form class="edit">
            <label>Name<input name="name" value="${esc(c.name)}" maxlength="80" /></label>
            <label>Phone<input name="phone" value="${esc(c.phone)}" /></label>
            <label>Private notes<textarea name="notes" rows="3" maxlength="2000">${esc(c.notes)}</textarea></label>
            <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap">
              <button class="btn small" type="submit">Save</button>
              <button class="btn small danger" type="button" data-a="delete">Delete customer</button>
            </div>
          </form>
        </details>
        <details open>
          <summary>History · registered ${fmtDate(c.createdAt)} · ${c.totalStamps} stamps total</summary>
          <ul class="hist">${(c.events || []).map((e) => `<li><span>${EVENT_LABEL[e.type] || e.type}</span><span>${fmtDateTime(e.createdAt)}</span></li>`).join('')}</ul>
        </details>`}
      </div>`;
    popIndex = -1;
  };

  const run = async (fn, okMsg) => {
    el.querySelectorAll('button').forEach((b) => (b.disabled = true));
    const before = c.stamps;
    try {
      await fn();
      c = await api.customer(c.id);
      pending = '';
      popIndex = c.stamps > before ? c.stamps - 1 : -1;
      flash = okMsg(c);
      draw();
      opts.onChange?.(c);
    } catch (e) {
      if (e.code === 'cooldown') { pending = 'cooldown'; flash = ''; draw(); return; }
      pending = ''; flash = '';
      draw();
      el.querySelector('.cp').insertAdjacentHTML('afterbegin', `<div class="err-box" role="alert">${esc(e.message)}</div>`);
    }
  };

  el.onclick = (ev) => {
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (['redeem', 'unstamp', 'reject', 'delete'].includes(a)) { pending = a; flash = ''; return draw(); }
    if (a === 'cancel') { pending = ''; return draw(); }
    if (a === 'approve') run(() => api.approve(c.id), () => 'Approved. They can start collecting stamps now.');
    if (a === 'reject-yes') run(() => api.reject(c.id), () => 'Registration rejected.');
    if (a === 'stamp') run(() => api.addStamp(c.id), (u) => (u.rewardReady ? `Stamp ${u.stamps} added. Reward unlocked!` : `Stamp ${u.stamps} added.`));
    if (a === 'stamp-override') run(() => api.addStamp(c.id, true), (u) => `Stamp ${u.stamps} added.`);
    if (a === 'unstamp-yes') run(() => api.removeStamp(c.id), (u) => `Stamp removed. Now ${u.stamps}/${u.goal}.`);
    if (a === 'redeem-yes') run(() => api.redeem(c.id), () => 'Free GIT service redeemed. The card starts again at 0.');
    if (a === 'delete-yes') api.remove(c.id).then(() => opts.onChange?.(null)).catch((e) => { flash = ''; pending = ''; draw(); el.querySelector('.cp').insertAdjacentHTML('afterbegin', `<div class="err-box">${esc(e.message)}</div>`); });
  };
  el.onsubmit = (ev) => {
    ev.preventDefault();
    const f = ev.target;
    run(() => api.update(c.id, { name: f.elements.name.value, phone: f.elements.phone.value, notes: f.elements.notes.value }), () => 'Details saved.');
  };

  draw();
  return c;
}
