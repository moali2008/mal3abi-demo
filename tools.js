// ملعبي — owner tools: requests from players, the counter taps, waitlist, ready WhatsApp messages,
// the daily summary and the one-tap backup. No server: every message is sent by a person, from their own WhatsApp.
'use strict';

/* ============================== Sharing ============================== */
const canShare = () => typeof navigator.share === 'function';
async function shareText(text) {
  if (canShare()) {
    try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  copyText(text);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('انسخت ✓ الصقها وين ما تريد'); return; } catch (e) { /* fall back below */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  toast(ok ? 'انسخت ✓ الصقها وين ما تريد' : 'ما گدرنا ننسخ، استعمل زر الواتساب');
}
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const msgHtml = text => `<div class="msg-preview">${esc(text).replace(/\n/g, '<br>')}</div>`;
/** Send a ready message: WhatsApp, the phone's own share menu (where it exists), or copy. */
function sendButtons(text, waHref) {
  return `<div class="btn-grid send-btns">
    <a class="btn wa full" href="${waHref || waOpen(text)}" target="_blank" rel="noopener">${ICON.wa} ابعث بالواتساب</a>
    ${canShare() ? `<button class="btn soft" data-action="s:share">${ICON.share} مشاركة</button>` : ''}
    <button class="btn soft ${canShare() ? '' : 'full'}" data-action="s:copy">${ICON.copy} نسخ</button>
  </div>`;
}
function messageSheet(title, text, opts = {}) {
  openSheet(title, `${opts.top || ''}${msgHtml(text)}${opts.note ? `<p class="hint" style="margin:-4px 2px 12px;text-align:center">${opts.note}</p>` : ''}${sendButtons(text, opts.wa)}${opts.bottom || ''}`,
    Object.assign({ share: () => shareText(text), copy: () => copyText(text) }, opts.actions || {}));
}
const DEMO_NOTE = 'رقم تجريبي: الواتساب ينفتح والرسالة جاهزة، وانت تختار لمن ترسلها';

/** Find a customer by name, or add them; a new valid number replaces a made-up one. */
function teamFor(name, phone) {
  let t = S.teams.find(x => x.name === name);
  const p = normPhone(phone || '');
  if (!t) { t = { id: nid('t'), name, phone: phoneOk(p) ? p : '' }; S.teams.push(t); }
  else if (phoneOk(p) && t.phone !== p) { t.phone = p; delete t.demo; }
  return t;
}

/* ============================== Tools row ============================== */
function toolsRow() {
  const tk = todayKey();
  const waitN = S.waitlist.filter(w => w.date >= tk).length;
  const freeN = freeHoursOn(tk).reduce((s, x) => s + x.hours.length, 0);
  return `<div class="tools">
    <button data-action="free-hours"><span class="ti">📣</span><b>الأوقات الفارغة</b><small>${freeN ? `${freeN} ساعة فارغة` : 'رسالة للكروبات'}</small></button>
    <button data-action="day-summary"><span class="ti">🧾</span><b>ملخص اليوم</b><small>بالواتساب</small></button>
    <button data-action="waitlist"><span class="ti">⏳</span><b>الانتظار</b><small>${waitN ? tCount(waitN) : 'فارغة'}</small></button>
  </div>`;
}

/* ============================== Counter ============================== */
function markPaid(b) { b.paid = true; b.paidAt = Date.now(); b.confirmed = true; }
/** Confirm-or-release: a team that never confirmed loses the time once the deadline has passed. */
function releaseBooking(b, back) {
  confirmSheet({
    title: 'تحرير الوقت',
    text: `<b>${esc(bName(b))}</b> ما أكدوا حجز الساعة ${fmtTime(b.start)}، ووقت التأكيد (${fmtTime(b.start - CONFIRM_LEAD)}) فات. تلغي حجزهم وترجّع الوقت فارغ للفرق المنتظرة؟`,
    ok: 'إي، حرّر الوقت', danger: true,
    onOk: () => { b.status = 'cancelled'; b.released = true; save(); afterFreed(b, `انحرر وقت ${fmtTime(b.start)}`); },
    onCancel: back || (() => closeSheet())
  });
}
/** A time just opened up: if teams wait for it, show them straight away so the owner can tell them. */
function afterFreed(b, msg) {
  render();
  const hits = bStart(b) > Date.now() ? S.waitlist.filter(w => w.date === b.date && w.from < b.start + b.dur && b.start < w.to && (!w.pitchId || w.pitchId === b.pitchId)) : [];
  if (!hits.length) { closeSheet(); toast(msg); return; }
  openWaitlist({ freed: b, msg });
}

/* ============================== Requests from players ============================== */
function reqCard(q) {
  return `<div class="card req-card">
    <div class="row">
      ${avatar({ name: q.teamName })}
      <div class="grow" style="min-width:0">
        <b class="ellipsis" style="display:block">${esc(q.teamName)}</b>
        <span class="t2">${relDay(q.date) === 'اليوم' ? 'الليلة' : relDay(q.date) || fullDate(q.date)} · ${fmtTime(q.start)} · ${durLabel(q.dur)} · ${pitchName(q.pitchId)}</span>
      </div>
      <span class="faint req-ago">${agoText(q.createdAt)}</span>
    </div>
    ${q.note ? `<p class="req-note">«${esc(q.note)}»</p>` : ''}
    <div class="ccard-acts">
      <button class="act" data-action="req-decline" data-id="${q.id}">اعتذر</button>
      <button class="act ok" data-action="req-accept" data-id="${q.id}">✓ اقبل الحجز</button>
    </div>
  </div>`;
}
function acceptRequest(id) {
  const q = S.requests.find(x => x.id === id); if (!q || q.status !== 'new') return;
  const p = pitch(q.pitchId);
  const c = findConflict(q);
  const past = bStart(q) <= Date.now();
  if (!p || p.status !== 'open' || c || past) {
    const why = !p || p.status !== 'open' ? `ملعب ${p ? esc(p.name) : ''} بالصيانة.` : past ? 'الوقت المطلوب فات.' : `الوقت انحجز لـ <b>${esc(bName(c))}</b> من شوية.`;
    openSheet('ما يصير ينقبل', `<div class="alert err">${why}</div><p style="margin:0 2px 14px">اعتذر من الكابتن واقترح عليه الأوقات الفارغة.</p>
      <button class="btn" data-action="s:decline">اعتذر واقترح أوقات</button>`, { decline: () => declineRequest(id) });
    return;
  }
  const t = teamFor(q.teamName, q.phone);
  const b = { id: nid('b'), teamId: t.id, pitchId: q.pitchId, date: q.date, start: q.start, dur: q.dur,
    price: priceFor(p, q.start, q.dur, S.settings.nightStart), notes: q.note || '', status: 'active', seriesId: null,
    confirmed: true, paid: false, fromApp: true, createdAt: Date.now() };
  S.bookings.push(b);
  Object.assign(q, { status: 'accepted', bookingId: b.id, answeredAt: Date.now() });
  save(); render();
  const r = relDay(b.date);
  const text = `أهلاً كابتن ${t.name} 👋\nتم تأكيد حجزكم في ${S.settings.venue} ✅\n📅 ${r ? r + ' ' : ''}${fullDate(b.date)}\n⏰ ${fmtTime(b.start)} · ${durLabel(b.dur)}\n🏟️ ${pitchName(b.pitchId)}\n💵 ${moneyT(b.price)} يندفع كامل بالملعب قبل اللعب.\nنشوفكم 👍`;
  messageSheet('انقبل الطلب ✓', text, {
    top: `<div class="alert ok">انحجز <b>${esc(t.name)}</b> ${niceDate(b.date)} الساعة ${fmtTime(b.start)}. بلّغ الكابتن:</div>`,
    wa: waLink(t, text), note: t.demo ? DEMO_NOTE : ''
  });
}
function declineRequest(id) {
  const q = S.requests.find(x => x.id === id); if (!q) return;
  Object.assign(q, { status: 'declined', answeredAt: Date.now() });
  save(); render();
  // The declined slot is never offered back; a team only waits for a slot that someone else holds.
  const taken = !!findConflict({ pitchId: q.pitchId, date: q.date, start: q.start, dur: q.dur });
  const free = freeHoursOn(q.date)
    .map(x => x.p.id === q.pitchId ? { p: x.p, hours: x.hours.filter(h => h + 1 <= q.start || h >= q.start + q.dur) } : x)
    .filter(x => x.hours.length);
  const when = `${fmtTime(q.start)} ${relDay(q.date) || fullDate(q.date)} بـ${pitchName(q.pitchId)}`;
  const text = `أهلاً كابتن ${q.teamName} 👋\n${taken ? `نعتذر، وقت ${when} انحجز 🙏` : `نعتذر، ما نگدر نثبتلكم ${when} 🙏`}` +
    (free.length ? `\nالأوقات الفارغة:\n${free.map(x => `🟢 ملعب ${x.p.name}: ${x.hours.map(h => fmtTime(h)).join('، ')}`).join('\n')}\nإذا يناسبك وقت منها رد علينا ونحجزه إلك.`
      : '\nكل الأوقات محجوزة هذا اليوم، ونبلغك أول ما ينفتح وقت.');
  const t = S.teams.find(x => x.name === q.teamName);
  messageSheet('اعتذار للكابتن', text, {
    top: '<div class="alert info">الطلب انرفض. ابعث اعتذار ويا الأوقات الفارغة:</div>',
    wa: t ? waLink(t, text) : waOpen(text), note: !t || t.demo ? DEMO_NOTE : '',
    bottom: taken ? `<button class="btn soft" style="margin-top:8px" data-action="s:wait">⏳ خليه بقائمة الانتظار</button>` : '',
    actions: {
      wait: () => {
        addToWaitlist({ teamName: q.teamName, phone: q.phone, date: q.date, from: q.start, to: q.start + q.dur, pitchId: null, note: 'طلب من التطبيق' });
        render(); closeSheet(); toast(`${q.teamName} صار بالانتظار ⏳`);
      }
    }
  });
}

/* ============================== Waitlist ============================== */
function addToWaitlist({ teamName, phone, date, from, to, pitchId, note }) {
  const t = teamFor(teamName, phone);
  S.waitlist.push({ id: nid('w'), teamId: t.id, date, from, to: Math.max(to, from + 1), pitchId: pitchId || null, note: note || '', createdAt: Date.now() });
  save();
  return t;
}
/** The first free hour inside a waiting team's window, on a pitch it accepts; null when nothing is free. */
function waitSlot(w) {
  const nowMs = Date.now();
  for (let h = w.from; h + 1 <= w.to; h += 0.5) {
    if (parseKey(w.date).getTime() + h * 3600e3 < nowMs + 10 * 60e3) continue;
    for (const p of S.pitches) {
      if (p.status !== 'open' || (w.pitchId && p.id !== w.pitchId)) continue;
      if (!findConflict({ pitchId: p.id, date: w.date, start: h, dur: 1 })) return { p, h };
    }
  }
  return null;
}
function waitText(w, slot) {
  const t = team(w.teamId), r = relDay(w.date);
  return `أهلاً كابتن ${t ? t.name : ''} 👋\nانفتح وقت في ${S.settings.venue} ⚽\n📅 ${r ? r + ' ' : ''}${fullDate(w.date)} · ⏰ ${fmtTime(slot.h)}\n🏟️ ملعب ${slot.p.name}\nإذا تريده رد بكلمة «أريده» خلال نص ساعة، وبعدها ينطي للفريق اللي بعدك 🙏`;
}
function openWaitlist(opts = {}) {
  const tk = todayKey();
  S.waitlist = S.waitlist.filter(w => w.date >= tk);
  const list = S.waitlist.slice().sort((a, b) => a.date.localeCompare(b.date) || a.from - b.from || a.createdAt - b.createdAt);
  const rows = list.map(w => {
    const t = team(w.teamId), slot = waitSlot(w);
    const day = relDay(w.date) === 'اليوم' ? 'الليلة' : relDay(w.date) || fullDate(w.date);
    const msg = slot ? waitText(w, slot) : '';
    return `<div class="card wait-card">
      <div class="row">${avatar(t || { name: '؟' })}
        <div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(t ? t.name : '—')}</b>
          <span class="t2">${day} بين ${fmtTime(w.from)} و${fmtTime(w.to)} · ${w.pitchId ? pitchName(w.pitchId) : 'أي ملعب'}</span></div>
        <button class="icon-btn ghost sm" data-action="s:del" data-id="${w.id}" aria-label="شيل ${esc(t ? t.name : '')} من الانتظار">${ICON.trash}</button>
      </div>
      ${w.note ? `<p class="req-note">${esc(w.note)}</p>` : ''}
      ${slot ? `<div class="wait-hit">✅ فارغ هسه: ${fmtTime(slot.h)} · ملعب ${esc(slot.p.name)}</div>
        <div class="ccard-acts">
          <a class="act wa-i" href="${t ? waLink(t, msg) : waOpen(msg)}" target="_blank" rel="noopener" aria-label="بلّغه بالواتساب">${ICON.wa}</a>
          <button class="act ok" data-action="s:book" data-id="${w.id}">احجزله ${fmtTime(slot.h)}</button>
        </div>` : '<div class="wait-miss">⏳ ماكو وقت فارغ بوقتهم بعد</div>'}
    </div>`;
  }).join('');
  openSheet('⏳ قائمة الانتظار', `
    ${opts.freed ? `<div class="alert ok">${esc(opts.msg)} · ${pitchName(opts.freed.pitchId)}. بلّغ الفرق المنتظرة 👇</div>`
      : '<p class="sec-note" style="margin-top:0">فرق تريد وقت محجوز. أول ما ينفتح وقت بوقتهم يطلعلك هنا ✅</p>'}
    <div class="list">${rows || '<div class="card empty"><span class="em">⏳</span>القائمة فارغة</div>'}</div>
    <button class="btn soft" style="margin-top:12px" data-action="s:add">${ICON.plus} ضيف فريق للانتظار</button>`, {
    del: el => { S.waitlist = S.waitlist.filter(x => x.id !== el.dataset.id); save(); render(); toast('انشال من الانتظار'); openWaitlist(); },
    add: () => openWaitForm(),
    book: el => {
      const w = S.waitlist.find(x => x.id === el.dataset.id), slot = w && waitSlot(w);
      if (!slot) return toast('الوقت انحجز، ماكو فارغ هسه');
      openBookingForm({ teamId: w.teamId, date: w.date, start: slot.h, pitchId: slot.p.id, confirmed: true,
        onSaved: () => { S.waitlist = S.waitlist.filter(x => x.id !== w.id); save(); return false; } });
    }
  });
}
function openWaitForm() {
  const tk = todayKey();
  const f = { date: tk };
  const hours = []; for (let h = OPEN_HOUR; h <= CLOSE_HOUR; h++) hours.push(h);
  const d2 = addDays(tk, 2);
  const html = `<form id="wf" novalidate autocomplete="off">
    <label class="field"><span class="l">اسم الفريق</span><input class="input" name="team" list="wTeams" placeholder="مثلاً: صقور حي الحسين">
      <datalist id="wTeams">${S.teams.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist></label>
    <label class="field"><span class="l">موبايل الكابتن (اختياري)</span><input class="input ltr" name="phone" type="tel" inputmode="tel" placeholder="07xx xxx xxxx"></label>
    <div class="field"><span class="l">اليوم</span><div class="seg" id="wDay">
      <button type="button" class="on" data-action="s:day" data-d="${tk}">الليلة</button>
      <button type="button" data-action="s:day" data-d="${addDays(tk, 1)}">باچر</button>
      <button type="button" data-action="s:day" data-d="${d2}">${DAYS[parseKey(d2).getDay()]}</button></div></div>
    <div class="two">
      <label class="field"><span class="l">من الساعة</span><select class="input" name="from">${hours.slice(0, -1).map(h => `<option value="${h}" ${h === 21 ? 'selected' : ''}>${fmtTime(h)}</option>`).join('')}</select></label>
      <label class="field"><span class="l">لحد الساعة</span><select class="input" name="to">${hours.slice(1).map(h => `<option value="${h}" ${h === 24 ? 'selected' : ''}>${fmtTime(h)}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span class="l">الملعب</span><select class="input" name="pitch"><option value="">أي ملعب</option>${S.pitches.map(p => `<option value="${p.id}">ملعب ${esc(p.name)}</option>`).join('')}</select></label>
    <div id="wfErr"></div>
    <button class="btn" type="submit">${ICON.check} ضيفه للانتظار</button>
  </form>`;
  openSheet('ضيف فريق للانتظار', html, {
    day: el => { f.date = el.dataset.d; $$('#wDay button').forEach(b => b.classList.toggle('on', b.dataset.d === f.date)); }
  }, body => {
    const form = $('#wf', body);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = form.team.value.trim().replace(/\s+/g, ' ');
      const phone = normPhone(form.phone.value);
      const from = +form.from.value, to = +form.to.value;
      const err = m => { $('#wfErr').innerHTML = `<div class="alert err shake">${m}</div>`; };
      if (!name) return err('اكتب اسم الفريق.');
      if (phone && !phoneOk(phone)) return err('رقم الموبايل لازم يكون 11 رقم ويبدي بـ 07');
      if (to <= from) return err('ساعة «لحد» لازم تكون بعد ساعة «من».');
      addToWaitlist({ teamName: name, phone, date: f.date, from, to, pitchId: form.pitch.value, note: '' });
      render(); toast(`${name} صار بالانتظار ⏳`); openWaitlist();
    });
  });
}

/* ============================== Free hours message ============================== */
/** Free one-hour starts per open pitch on a day, only those still ahead of now. */
function freeHoursOn(date) {
  const nowMs = Date.now();
  return S.pitches.filter(p => p.status === 'open').map(p => {
    const hours = [];
    for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
      if (parseKey(date).getTime() + h * 3600e3 < nowMs + 10 * 60e3) continue;
      if (!findConflict({ pitchId: p.id, date, start: h, dur: 1 })) hours.push(h);
    }
    return { p, hours };
  });
}
function freeHoursText(date, offer) {
  const rows = freeHoursOn(date).filter(x => x.hours.length);
  if (!rows.length) return '';
  const r = relDay(date);
  const when = r === 'اليوم' ? 'الليلة' : r || fullDate(date);
  const base = Math.max(...rows.map(x => x.p.nightPrice));
  let t = `⚽ ${S.settings.venue}\nأوقات فارغة ${when} (${fullDate(date)}):\n`;
  t += rows.map(x => `🟢 ملعب ${x.p.name}: ${x.hours.map(h => fmtTime(h)).join('، ')}`).join('\n');
  if (offer && offer < base) t += `\n💸 سعر خاص لهالأوقات: ${moneyT(offer)} للساعة بدل ${moneyT(base)}`;
  t += '\n📲 احجز برسالة واتساب، وأول واحد يأكد ياخذ الوقت 👍';
  return t;
}
function openFreeHours() {
  const tk = todayKey();
  const st = { date: tk, offer: false, price: S.settings.offPrice || 15000 };
  const text = () => freeHoursText(st.date, st.offer ? st.price : 0);
  openSheet('📣 الأوقات الفارغة', `
    <div class="seg" id="fhDay"><button type="button" class="on" data-action="s:day" data-d="${tk}">الليلة</button><button type="button" data-action="s:day" data-d="${addDays(tk, 1)}">باچر</button></div>
    <div id="fhList" class="fh-list"></div>
    <label class="switch-row"><span><b>سعر خاص للأوقات الفارغة 💸</b><small>حتى تملي الساعات الهادية</small></span><span class="switch"><input type="checkbox" id="fhOffer"><i></i></span></label>
    <div class="field" id="fhPriceBox" hidden><span class="l">السعر الخاص للساعة</span><div class="money-in"><input class="input" id="fhPrice" inputmode="numeric" value="${fmtNum(st.price)}"><em>د.ع</em></div></div>
    <div id="fhMsg"></div>`, {
    day: el => { st.date = el.dataset.d; $$('#fhDay button').forEach(b => b.classList.toggle('on', b.dataset.d === st.date)); refresh(); },
    share: () => shareText(text()),
    copy: () => copyText(text())
  }, body => {
    $('#fhOffer', body).addEventListener('change', e => { st.offer = e.target.checked; $('#fhPriceBox').hidden = !st.offer; refresh(); });
    $('#fhPrice', body).addEventListener('input', e => {
      const v = parseMoney(e.target.value); e.target.value = v ? fmtNum(v) : '';
      st.price = v; if (v) { S.settings.offPrice = v; save(); }
      refresh();
    });
    refresh();
  });
  function refresh() {
    const rows = freeHoursOn(st.date);
    const n = rows.reduce((s, x) => s + x.hours.length, 0);
    $('#fhList').innerHTML = n ? rows.map(x => `<div class="fh-row"><b>ملعب ${esc(x.p.name)}</b><span>${x.hours.length ? x.hours.map(h => `<i>${fmtTime(h)}</i>`).join('') : '<em>محجوز كامل</em>'}</span></div>`).join('')
      : `<div class="alert ok">ماكو ساعات فارغة ${st.date === todayKey() ? 'الليلة' : 'باچر'} 👏 كل الملاعب محجوزة.</div>`;
    const t = text();
    $('#fhMsg').innerHTML = t ? msgHtml(t) + sendButtons(t) : '';
  }
}

/* ============================== Daily summary ============================== */
function summaryText(date) {
  const nowMs = Date.now();
  const all = S.bookings.filter(b => b.date === date);
  const act = all.filter(b => b.status !== 'cancelled');
  const active = act.filter(b => b.status === 'active');
  const noshow = act.filter(b => b.status === 'noshow');
  const cancelled = all.filter(b => b.status === 'cancelled');
  const got = act.reduce((s, b) => s + paidOf(b), 0);
  const expected = active.reduce((s, b) => s + b.price, 0);
  const left = active.filter(b => !b.paid && bStart(b) > nowMs);
  const hours = active.reduce((s, b) => s + b.dur, 0);
  const open = S.pitches.filter(p => p.status === 'open');
  const cap = open.length * (CLOSE_HOUR - OPEN_HOUR);
  const occ = cap ? Math.min(100, Math.round(hours / cap * 100)) : 0;
  const emptyBy = open.map(p => {
    let n = 0;
    for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) if (!findConflict({ pitchId: p.id, date, start: h, dur: 1 })) n++;
    return { p, n };
  });
  const empty = emptyBy.reduce((s, x) => s + x.n, 0);
  const exp = S.expenses.filter(e => e.date === date).reduce((s, e) => s + e.amount, 0);
  const r = relDay(date);
  const lines = [
    `🧾 ملخص ${r || fullDate(date)} — ${S.settings.venue}`,
    `📅 ${fullDate(date)}`,
    `⚽ الحجوزات: ${active.length + noshow.length} (${fmtNum(hours)} ساعة لعب)`,
    `💵 المستلم: ${moneyT(got)}${left.length ? ` من أصل ${moneyT(expected)}` : ''}`
  ];
  if (left.length) lines.push(`⏳ باقي يندفع قبل اللعب: ${moneyT(left.reduce((s, b) => s + b.price, 0))} (${left.length === 1 ? 'حجز واحد جاي' : `${bkCount(left.length)} جاية`})`);
  lines.push(`🚫 ما حضر: ${noshow.length ? `${noshow.length} (${noshow.map(bName).join('، ')})` : 'ولا فريق 👏'}`);
  if (cancelled.length) lines.push(`✕ إلغاء: ${cancelled.length}`);
  lines.push(`🕳️ ساعات فارغة: ${empty}${empty ? ` (${emptyBy.filter(x => x.n).map(x => `${x.p.name} ${x.n}`).join('، ')})` : ''}`);
  lines.push(`📊 الإشغال: ${occ}%`);
  if (exp) lines.push(`💸 مصاريف اليوم: ${moneyT(exp)}`);
  lines.push(`✅ الصافي: ${moneyT(got - exp)}`);
  return lines.join('\n');
}
function openSummary() {
  const tk = todayKey();
  const st = { date: tk };
  const text = () => summaryText(st.date);
  openSheet('🧾 ملخص اليوم', `
    <div class="seg" id="smDay"><button type="button" class="on" data-action="s:day" data-d="${tk}">اليوم</button><button type="button" data-action="s:day" data-d="${addDays(tk, -1)}">البارحة</button></div>
    <p class="hint" style="margin:10px 2px">ابعثه لنفسك أو لشريكك آخر الليل، حتى تطابق الفلوس اللي بالجرار.</p>
    <div id="smMsg"></div>`, {
    day: el => { st.date = el.dataset.d; $$('#smDay button').forEach(b => b.classList.toggle('on', b.dataset.d === st.date)); refresh(); },
    share: () => shareText(text()),
    copy: () => copyText(text())
  }, () => refresh());
  function refresh() { const t = text(); $('#smMsg').innerHTML = msgHtml(t) + sendButtons(t); }
}

/* ============================== Backup ============================== */
// A plain-text file (JSON inside) so phones let you send it on WhatsApp like any document.
function doBackup() {
  const data = JSON.stringify({ app: 'mal3abi', v: STORE_VERSION, savedAt: Date.now(), state: S });
  const name = `mal3abi-backup-${todayKey()}.txt`;
  const blob = new Blob([data], { type: 'text/plain' });
  const done = msg => { S.settings.lastBackup = Date.now(); save(); render(); toast(msg); };
  let file = null;
  try { file = new File([blob], name, { type: 'text/plain' }); } catch (e) { file = null; }
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'نسخة ملعبي الاحتياطية' })
      .then(() => done('انحفظت النسخة ✓'))
      .catch(e => { if (!e || e.name !== 'AbortError') { download(blob, name); done('نزلت النسخة ✓ دزها لنفسك بالواتساب'); } });
    return;
  }
  download(blob, name);
  done('نزلت النسخة ✓ دزها لنفسك بالواتساب');
}
function doRestore() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.txt,.json,text/plain,application/json';
  inp.addEventListener('change', () => {
    const file = inp.files && inp.files[0]; if (!file) return;
    if (file.size > 5e6) { toast('هذا الملف كبير، مو نسخة من ملعبي'); return; }
    const rd = new FileReader();
    rd.onload = () => {
      let obj = null;
      try { obj = JSON.parse(rd.result); } catch (e) { obj = null; }
      const st = obj && obj.app === 'mal3abi' ? obj.state : null;
      if (!st || !Array.isArray(st.bookings) || !Array.isArray(st.teams) || !Array.isArray(st.pitches) || !st.settings) { toast('هذا الملف مو نسخة من ملعبي'); return; }
      if (st.v !== STORE_VERSION) { toast('هاي النسخة من إصدار ثاني للبرنامج، ما تنفع هنا'); return; }
      ['expenses', 'requests', 'waitlist', 'posts'].forEach(k => { if (!Array.isArray(st[k])) st[k] = []; });
      if (!st.rosters || typeof st.rosters !== 'object') st.rosters = {};
      if (!st.me) st.me = { teamId: null, name: '' };
      if (st.tour === undefined) st.tour = null;
      const n = st.bookings.filter(b => b.status !== 'cancelled').length;
      confirmSheet({
        title: 'رجّع من نسخة',
        text: `نسخة <b>${esc(st.settings.venue || '')}</b> محفوظة ${obj.savedAt ? fullDate(keyOf(new Date(obj.savedAt))) : ''}، وبيها <b>${n}</b> حجز و<b>${st.teams.length}</b> فريق. البيانات الحالية راح تتبدل بيها. تكمل؟`,
        ok: 'إي، رجّعها', danger: true,
        onOk: () => {
          S = st; S.settings.mode = 'owner'; S.settings.welcomed = true;
          if (obj.savedAt) S.settings.lastBackup = obj.savedAt;   // the file just used is the latest backup
          save();
          Object.assign(ui, { tab: 'home', ptab: 'book', pday: null, date: null, finSel: null, tf: 'all', tq: '' });
          closeSheet(); render(true); window.scrollTo(0, 0); toast('رجعت البيانات من النسخة ✓');
        }
      });
    };
    rd.readAsText(file);
  });
  inp.click();
}

Object.assign(ACTIONS, {
  'req-accept': el => acceptRequest(el.dataset.id),
  'req-decline': el => declineRequest(el.dataset.id),
  'free-hours': () => openFreeHours(),
  'day-summary': () => openSummary(),
  'waitlist': () => openWaitlist(),
  'backup': () => doBackup(),
  'restore': () => doRestore()
});
