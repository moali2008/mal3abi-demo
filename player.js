// ملعبي — the player's side (a team captain): free hours and booking requests, the squad list for the next
// game with who paid the captain, splitting teams, «نحتاج لاعب», and the cup. No login and no player fees:
// the captain picks a team on this phone, and only the pitch owner ever sees a phone number.
'use strict';

function myTeamId() {
  const me = S.me || (S.me = { teamId: null, name: '' });
  if (me.teamId && team(me.teamId)) return me.teamId;
  if (me.teamName) { const t = S.teams.find(x => x.name === me.teamName); if (t) { me.teamId = t.id; return t.id; } }
  return null;
}
function myTeamName() { const id = myTeamId(); return id ? team(id).name : (S.me && S.me.teamName) || 'فريقي'; }
const myBookings = () => { const id = myTeamId(); return id ? live().filter(b => b.teamId === id || b.vs === id) : []; };
/** Each player's share, rounded up to 250 IQD; in a cup game each team pays half. */
const perHead = (b, size) => Math.ceil(b.price / (b.vs ? 2 : 1) / size / 250) * 250;
const whenShort = (date, h) => `${relDay(date) === 'اليوم' ? 'الليلة' : relDay(date) || DAYS[parseKey(date).getDay()]} · ${fmtTime(h)}`;
/** WhatsApp to the pitch: its own number when the owner saved one, otherwise WhatsApp asks who to send to. */
function venueWa(text) {
  const p = normPhone(S.settings.venuePhone || '');
  return phoneOk(p) ? `https://wa.me/964${p.slice(1)}?text=${encodeURIComponent(text)}` : waOpen(text);
}
/** Redraw an open sheet without jumping back to its top. */
function repaint(html) {
  const body = $('#sheetBody'); const y = body.scrollTop;
  body.innerHTML = html; body.scrollTop = y;
}

/* ============================== Book ============================== */
function viewPBook() {
  const tk = todayKey();
  const days = Array.from({ length: 7 }, (_, i) => addDays(tk, i));
  const d = ui.pday && days.includes(ui.pday) ? ui.pday : tk;
  const rows = freeHoursOn(d);
  const n = rows.reduce((s, x) => s + x.hours.length, 0);
  const myReqs = S.requests.filter(q => q.from === 'player').sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
  const pending = myReqs.some(q => q.status === 'new');
  const price = Math.min(...S.pitches.map(p => Math.min(p.dayPrice, p.nightPrice)));
  const dayName = (k, i) => i === 0 ? 'اليوم' : i === 1 ? 'باچر' : DAYS[parseKey(k).getDay()];
  return `
  <section class="hello"><div><h1>هلا كابتن ${esc(S.me && S.me.name || '')} 👋</h1><p>احجز بـ${esc(S.settings.venue)} بدون اتصالات</p></div></section>
  <button class="card venue-card" data-action="brand">
    <span class="vc-top"><span class="logo" aria-hidden="true"></span><span class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(S.settings.venue)}</b><small>كربلاء · ${S.pitches.length} ملاعب</small></span>${ICON.left}</span>
    <span class="vc-facts"><span>💵 ${fmtNum(price)} للساعة</span><span>🕔 ${fmtTime(OPEN_HOUR)} – ${fmtTime(CLOSE_HOUR)}</span><span>💳 كاش بالملعب</span></span>
  </button>
  <h3 class="sec"><span>الأوقات الفارغة</span><span class="muted">${n ? `${n} ساعة فارغة` : ''}</span></h3>
  <div class="day-chips">${days.map((k, i) => `<button class="${k === d ? 'on' : ''}" data-action="pday" data-d="${k}"><b>${dayName(k, i)}</b><small>${parseKey(k).getDate()} ${MONTHS[parseKey(k).getMonth()]}</small></button>`).join('')}</div>
  <div class="stack">${rows.map(({ p, hours }) => `<div class="card slot-card">
      <div class="row between"><b>ملعب ${esc(p.name)}</b><span class="pill green">${esc(p.type)}</span></div>
      <div class="slots">${hours.length ? hours.map(h => {
        const mine = myReqs.find(q => q.status === 'new' && q.date === d && q.pitchId === p.id && q.start === h);
        return `<button class="slot ${mine ? 'req' : ''}" data-action="pslot" data-p="${p.id}" data-d="${d}" data-h="${h}">${fmtTime(h)}${mine ? '<small>طلبك ⏳</small>' : ''}</button>`;
      }).join('') : `<span class="faint">محجوز كامل ${d === tk ? 'الليلة' : 'هذا اليوم'}</span>`}</div>
    </div>`).join('') || '<div class="card empty"><span class="em">🔧</span>كل الملاعب بالصيانة هسه</div>'}</div>
  <p class="hint" style="text-align:center;margin-top:10px">اضغط على أي ساعة فارغة حتى تطلب الحجز. صاحب الملعب يرد عليك ويأكد.</p>
  ${myReqs.length ? `<h3 class="sec">طلباتي</h3><div class="list">${myReqs.map(reqItemP).join('')}</div>` : ''}
  ${pending ? '<div class="demo-tip">💡 جرّب: حوّل فوق لـ«الملعب»، وشوف طلبك وصل لصاحب الملعب بـ«الليلة». اقبله وارجع هنا.</div>' : ''}`;
}
function reqItemP(q) {
  const st = q.status === 'new' ? '<span class="pill warn">بانتظار الرد</span>' : q.status === 'accepted' ? '<span class="pill paid">انقبل ✓</span>' : '<span class="pill gray">ما متوفر</span>';
  const inner = `<span class="time">${fmtTime(q.start)}<small>${relDay(q.date) || fullDate(q.date).split(' ').slice(1).join(' ')}</small></span>
    <span class="grow" style="min-width:0"><span class="t1 ellipsis" style="display:block">${pitchName(q.pitchId)}</span><span class="t2">${q.status === 'accepted' ? 'انحجز ✓ شوفه بـ«مبارياتي»' : `${durLabel(q.dur)} · ${agoText(q.createdAt)}`}</span></span>${st}`;
  return q.status === 'accepted' ? `<button class="item" data-tab="games">${inner}</button>` : `<div class="item">${inner}</div>`;
}
function openPRequest(pid, date, h) {
  const p = pitch(pid); if (!p) return;
  const f = { dur: 1 };
  const okDur = d => h + d <= CLOSE_HOUR && !findConflict({ pitchId: pid, date, start: h, dur: d });
  if (!okDur(1)) { toast('هذا الوقت انحجز هسه'); render(); return; }
  const myName = myTeamName() === 'فريقي' ? '' : myTeamName();
  const html = `
    <div class="req-sum"><span class="pitch-art ${p.type.includes('مسقف') ? 'indoor' : ''}"><span></span></span>
      <div class="grow"><b>ملعب ${esc(p.name)} · ${fmtTime(h)}</b><small>${niceDate(date)}</small></div></div>
    <form id="pr" novalidate autocomplete="off">
      <div class="field"><span class="l">المدة</span><div class="seg" id="prDur">${[1, 1.5, 2].map(d => `<button type="button" data-action="s:dur" data-d="${d}" class="${d === 1 ? 'on' : ''}" ${okDur(d) ? '' : 'disabled'}>${durLabel(d)}</button>`).join('')}</div></div>
      <div class="price-line" id="prPrice"></div>
      <label class="field"><span class="l">اسم فريقك</span><input class="input" name="team" value="${esc(myName)}" placeholder="مثلاً: شباب الحسينية" maxlength="30"></label>
      <label class="field"><span class="l">موبايلك (اختياري)</span><input class="input ltr" name="phone" type="tel" inputmode="tel" placeholder="07xx xxx xxxx">
        <div class="hint">رقمك يشوفه صاحب الملعب بس، حتى يرد عليك.</div></label>
      <label class="field"><span class="l">ملاحظة (اختياري)</span><input class="input" name="note" placeholder="مثلاً: نريد كرة جديدة" maxlength="60"></label>
      <div class="alert ok">💵 الدفع كاش بالملعب، كامل قبل اللعب. ماكو دفع أونلاين ولا عمولة عليك.</div>
      <div id="prErr"></div>
      <button class="btn" type="submit">${ICON.check} ابعث الطلب</button>
    </form>`;
  const priceLine = () => {
    const pr = priceFor(p, h, f.dur, S.settings.nightStart);
    $('#prPrice').innerHTML = `السعر <b>${moneyT(pr)}</b> · الحصة تقريباً <b>${fmtNum(Math.ceil(pr / 10 / 250) * 250)}</b> د.ع للاعب (إذا 10 لاعبين)`;
    $$('#prDur button').forEach(b => b.classList.toggle('on', +b.dataset.d === f.dur));
  };
  openSheet('اطلب حجز', html, { dur: el => { f.dur = +el.dataset.d; priceLine(); } }, body => {
    const form = $('#pr', body);
    priceLine();
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = form.team.value.trim().replace(/\s+/g, ' ');
      const phone = normPhone(form.phone.value);
      const err = m => { $('#prErr').innerHTML = `<div class="alert err shake">${m}</div>`; };
      if (!name) return err('اكتب اسم فريقك.');
      if (phone && !phoneOk(phone)) return err('رقم الموبايل لازم يكون 11 رقم ويبدي بـ 07');
      if (!okDur(f.dur)) return err('هذا الوقت انحجز هسه، اختار وقت ثاني.');
      const t = S.teams.find(x => x.name === name);
      if (name !== myTeamName()) S.me = { teamId: t ? t.id : null, teamName: name, name: S.me && S.me.name || '' };
      const q = { id: nid('q'), teamId: t ? t.id : null, teamName: name, phone, pitchId: pid, date, start: h, dur: f.dur,
        note: form.note.value.trim(), status: 'new', from: 'player', createdAt: Date.now() };
      S.requests.push(q); save(); render();
      const r = relDay(date);
      const text = `السلام عليكم 👋\nأريد أحجز ملعب ${p.name} ${r ? r + ' ' : ''}${fullDate(date)} الساعة ${fmtTime(h)} (${durLabel(f.dur)}).\nالفريق: ${name}${q.note ? `\nملاحظة: ${q.note}` : ''}\n(طلبته من تطبيق ملعبي)`;
      openSheet('انبعث طلبك ✓', `
        <div class="done-big">✅</div>
        <p class="done-text">طلبك وصل لـ<b>${esc(S.settings.venue)}</b>.<br>صاحب الملعب يرد عليك ويأكد الحجز.</p>
        <div class="btn-grid">
          <a class="btn wa full" href="${venueWa(text)}" target="_blank" rel="noopener">${ICON.wa} ابعثه للملعب بالواتساب هم</a>
          <button class="btn soft full" data-action="s:ok">تمام</button>
        </div>
        <div class="demo-tip">💡 نسخة تجريبية: حوّل فوق لـ«الملعب» حتى تشوف الطلب وصل عند صاحب الملعب.</div>`, { ok: () => closeSheet() });
    });
  });
}

/* ============================== My games ============================== */
function viewPGames() {
  const id = myTeamId(), nowMs = Date.now();
  const mine = myBookings().sort((a, b) => bStart(a) - bStart(b));
  const upcoming = mine.filter(b => bEnd(b) > nowMs && b.status === 'active');
  const past = mine.filter(b => bEnd(b) <= nowMs).reverse().slice(0, 6);
  const st = id ? teamStats()[id] : null;
  const head = `<div class="me-bar">
    ${avatar({ name: myTeamName() })}
    <div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(myTeamName())}</b><small>أنت الكابتن${S.me && S.me.name ? ` · ${esc(S.me.name)}` : ''}</small></div>
    <button class="btn sm soft" data-action="me-team">غيّر الفريق</button></div>`;
  if (!id || !mine.length) return head + `<div class="card empty"><span class="em">⚽</span>ماكو مباريات لفريقك بهذا الملعب بعد<br><button class="link-btn" data-tab="book">احجز أول مباراة ←</button></div>`;
  const next = upcoming[0];
  let nextHtml = '';
  if (next) {
    const R = S.rosters[next.id];
    const inN = R ? R.players.filter(p => p.st === 'in').length : 0, size = R ? R.size : 10;
    const opp = next.vs ? (next.teamId === id ? next.vs : next.teamId) : null;
    nextHtml = `<div class="next-match">
      <div class="nm-top"><span class="pill lime">${next.tour ? '🏆 مباراة البطولة' : 'مباراتك الجاية'}</span><span class="nm-in">${bStart(next) <= nowMs ? 'تلعبون هسه ⚽' : inText(bStart(next) - nowMs)}</span></div>
      <h2>${relDay(next.date) === 'اليوم' ? 'الليلة' : relDay(next.date) || fullDate(next.date)} · ${fmtTime(next.start)}</h2>
      <p>${pitchName(next.pitchId)} · ${durLabel(next.dur)}${opp ? ` · ضد ${esc(tName(opp))}` : ''}</p>
      ${next.tour ? '' : `<div class="nm-roster"><div class="row between"><span>${R ? `${inN} من ${size} جايين` : 'ماكو قائمة بعد'}</span><span>الحصة ${fmtNum(perHead(next, size))} د.ع</span></div>
        <div class="meter"><i style="width:${Math.min(100, Math.round(inN / size * 100))}%"></i></div></div>`}
      <div class="nm-acts">
        ${next.confirmed || next.paid ? `<div class="nm-ok">✓ أكدت للملعب${next.paid ? ' · مدفوع' : ''}</div>` : `<button class="btn lime" data-action="p-confirm" data-id="${next.id}">✓ أكّد حضورنا للملعب</button>`}
        ${next.tour ? `<button class="btn soft" data-action="match" data-id="${next.tour}">🏆 المباراة</button>` : `<button class="btn soft" data-action="open-roster" data-id="${next.id}">📋 قائمة اللاعبين</button>`}
      </div>
    </div>`;
  }
  return `${head}
  ${nextHtml}
  ${upcoming.length > 1 ? `<h3 class="sec">بعدها</h3><div class="list">${upcoming.slice(1, 6).map(pGameItem).join('')}</div>` : ''}
  <h3 class="sec"><span>سجلّك بهذا الملعب</span>${st.noshow ? `<span class="pill unpaid">ما حضرتوا ×${st.noshow}</span>` : '<span class="pill paid">ملتزمين ✓</span>'}</h3>
  <p class="sec-note">${mCount(st.count)}${st.noshow ? '. الفريق اللي ما يحضر يتأخر دوره بالأوقات الزحمة.' : '. الفرق الملتزمة تاخذ أولوية بالأوقات الزحمة 👌'}</p>
  <div class="list">${past.map(pGameItem).join('')}</div>`;
}
function pGameItem(b) {
  const R = S.rosters[b.id], nowMs = Date.now();
  const inN = R ? R.players.filter(p => p.st === 'in').length : 0;
  const done = bEnd(b) <= nowMs;
  const pill = b.status === 'noshow' ? '<span class="pill unpaid">ما حضرتوا</span>'
    : done ? '<span class="pill gray">انلعبت</span>'
      : b.confirmed || b.paid ? '<span class="pill booked">أكدت ✓</span>'
        : soonish(b) ? '<span class="pill warn">أكّد</span>' : '<span class="pill gray">محجوز</span>';
  const action = b.tour ? `data-action="match" data-id="${b.tour}"` : `data-action="open-roster" data-id="${b.id}"`;
  return `<button class="item" ${action}>
    <span class="time">${fmtTime(b.start)}<small>${relDay(b.date) || fullDate(b.date).split(' ').slice(1).join(' ')}</small></span>
    <span class="grow" style="min-width:0"><span class="t1 ellipsis" style="display:block">${b.tour ? `🏆 ${esc(bName(b))}` : pitchName(b.pitchId)}</span>
      <span class="t2">${b.tour ? pitchName(b.pitchId) : R ? `${inN} من ${R.size} ${done ? 'لعبوا' : 'جايين'}` : durLabel(b.dur)}</span></span>
    ${pill}
  </button>`;
}

/* ---------- Squad list for one game ---------- */
function rosterText(b, R) {
  const ins = R.players.filter(p => p.st === 'in'), maybe = R.players.filter(p => p.st === 'maybe');
  const need = R.size - ins.length, r = relDay(b.date);
  return [`⚽ مباراة ${myTeamName()} — ${r ? r + ' ' : ''}${fullDate(b.date)}`,
    `⏰ ${fmtTime(b.start)} · ${pitchName(b.pitchId)} · ${S.settings.venue}`,
    `💵 الحصة ${fmtNum(perHead(b, R.size))} د.ع للاعب`,
    `✅ جايين (${ins.length} من ${R.size}):`,
    ...ins.map((p, i) => `${i + 1}. ${p.name}`),
    maybe.length ? `❓ يمكن: ${maybe.map(p => p.name).join('، ')}` : '',
    need > 0 ? `🙋 ناقصنا ${need} — اللي جاي يكتب اسمه ✋` : 'كاملين 👌 نشوفكم بالملعب'].filter(Boolean).join('\n');
}
function openRoster(bid) {
  const b = S.bookings.find(x => x.id === bid); if (!b) return;
  if (!S.rosters[bid]) { S.rosters[bid] = { size: 10, players: [{ id: nid('r'), name: S.me && S.me.name || 'أنا', st: 'in', paid: true, cap: true }] }; save(); }
  const R = S.rosters[bid];
  const done = bEnd(b) <= Date.now();
  const build = () => {
    const ins = R.players.filter(p => p.st === 'in'), maybeN = R.players.filter(p => p.st === 'maybe').length, outN = R.players.filter(p => p.st === 'out').length;
    const share = perHead(b, R.size), need = R.size - ins.length;
    const paidN = ins.filter(p => p.paid).length;
    return `
    <div class="rost-head">
      <div class="grow"><b>${relDay(b.date) === 'اليوم' ? 'الليلة' : relDay(b.date) || fullDate(b.date)} · ${fmtTime(b.start)}</b><small>${pitchName(b.pitchId)} · ${moneyT(b.price)}</small></div>
      <div class="rost-share"><b class="num">${fmtNum(share)}</b><small>د.ع للاعب</small></div>
    </div>
    <div class="field"><span class="l">كم لاعب تحتاجون؟</span><div class="seg">${[10, 12, 14].map(n => `<button type="button" data-action="s:size" data-n="${n}" class="${R.size === n ? 'on' : ''}">${n} لاعب</button>`).join('')}</div></div>
    <div class="rost-count"><span class="rc in">✅ ${ins.length} جاي</span><span class="rc maybe">❓ ${maybeN} يمكن</span><span class="rc out">❌ ${outN} ما يجي</span>${need > 0 ? `<span class="rc need">ناقص ${need}</span>` : '<span class="rc full">كاملين 👌</span>'}</div>
    <p class="hint" style="margin:0 2px 8px">اضغط على العلامة حتى تبدّل: جاي ← يمكن ← ما يجي.</p>
    <div class="rost-list">${R.players.map(pl => `<div class="rp ${pl.st}">
      <button type="button" class="rp-st" data-action="s:st" data-id="${pl.id}" aria-label="حالة ${esc(pl.name)}: ${pl.st === 'in' ? 'جاي' : pl.st === 'maybe' ? 'يمكن' : 'ما يجي'}">${pl.st === 'in' ? '✅' : pl.st === 'maybe' ? '❓' : '❌'}</button>
      <span class="rp-name">${esc(pl.name)}${pl.cap ? ' <span class="pill lime">كابتن</span>' : ''}</span>
      ${pl.st === 'in' ? `<button type="button" class="rp-paid ${pl.paid ? 'on' : ''}" data-action="s:paid" data-id="${pl.id}">${pl.paid ? '💵 دفع' : 'ما دفع'}</button>` : ''}
      ${pl.cap ? '' : `<button type="button" class="rp-del" data-action="s:del" data-id="${pl.id}" aria-label="احذف ${esc(pl.name)}">${ICON.x}</button>`}
    </div>`).join('')}</div>
    <form id="rAdd" class="rost-add" novalidate autocomplete="off"><input class="input" name="n" placeholder="اسم لاعب جديد" maxlength="20"><button class="btn sm" type="submit">${ICON.plus} ضيف</button></form>
    <div class="rost-money">💵 جمعت <b>${fmtNum(paidN * share)}</b> من <b>${fmtNum(ins.length * share)}</b> د.ع (${paidN} من ${ins.length} دفعوا)<small>حسبة بينك وبين لاعبينك بس. الملعب ياخذ المبلغ كامل قبل اللعب.</small></div>
    <div class="btn-grid">
      <a class="btn wa full" href="${waOpen(rosterText(b, R))}" target="_blank" rel="noopener">${ICON.wa} ابعث القائمة للكروب</a>
      ${done ? '' : '<button class="btn soft" data-action="s:need">🙋 نحتاج لاعب</button>'}
      <button class="btn soft ${done ? 'full' : ''}" data-action="s:split">🎲 قسّم الفريقين</button>
      <button class="btn soft full" data-action="s:remind">💵 ذكّر اللي ما دفع</button>
    </div>`;
  };
  const paint = () => { repaint(build()); bindAdd(); save(); };
  function bindAdd() {
    const form = $('#rAdd'); if (!form) return;
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = form.n.value.trim().replace(/\s+/g, ' ');
      if (!name) { form.n.focus(); return; }
      if (R.players.length >= 24) { toast('القائمة مليانة'); return; }
      R.players.push({ id: nid('r'), name, st: 'in', paid: false });
      paint(); render();
      const n = $('#rAdd input'); if (n) n.focus({ preventScroll: true });
    });
  }
  const find = el => R.players.find(p => p.id === el.dataset.id);
  openSheet(`📋 قائمة ${myTeamName()}`, build(), {
    size: el => { R.size = +el.dataset.n; paint(); render(); },
    st: el => { const p = find(el); if (!p) return; p.st = p.st === 'in' ? 'maybe' : p.st === 'maybe' ? 'out' : 'in'; if (p.st !== 'in') p.paid = !!p.cap && p.paid; paint(); render(); },
    paid: el => { const p = find(el); if (p) { p.paid = !p.paid; paint(); } },
    del: el => { R.players = R.players.filter(p => p.id !== el.dataset.id); paint(); render(); },
    need: () => openNeedForm({ bookingId: bid, need: Math.max(1, Math.min(4, R.size - R.players.filter(p => p.st === 'in').length)), back: () => openRoster(bid) }),
    split: () => openSplit(bid),
    remind: () => messageSheet('💵 ذكّر اللي ما دفع', `💵 تذكير: حصة مباراة ${relDay(b.date) || fullDate(b.date)} ${fmtNum(perHead(b, R.size))} د.ع للاعب\nالكابتن دفع للملعب كامل، فاللي بعده ما دفع يدفعله قبل المباراة 🙏`,
      { note: 'الرسالة بدون أسماء، حتى محد ينحرج بالكروب.', bottom: '<button class="btn soft" style="margin-top:8px" data-action="s:back">↩ رجوع للقائمة</button>', actions: { back: () => openRoster(bid) } })
  }, () => bindAdd());
}
function openSplit(bid) {
  const R = S.rosters[bid]; if (!R) return;
  const ins = R.players.filter(p => p.st === 'in');
  if (ins.length < 4) { toast('تحتاج 4 لاعبين جايين على الأقل حتى تقسم'); return; }
  let A = [], B = [];
  const shuffle = () => {
    const a = ins.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    const half = Math.ceil(a.length / 2);   // an odd count plays one-up, nobody sits out
    A = a.slice(0, half); B = a.slice(half);
  };
  const text = () => `🎲 تقسيم مباراة ${myTeamName()}:\n🟢 الأخضر: ${A.map(p => p.name).join('، ')}\n🟡 الأصفر: ${B.map(p => p.name).join('، ')}`;
  const html = () => `
    <div class="split">
      <div class="team-col green"><b>🟢 الأخضر (${A.length})</b>${A.map(p => `<span>${esc(p.name)}</span>`).join('')}</div>
      <div class="team-col yellow"><b>🟡 الأصفر (${B.length})</b>${B.map(p => `<span>${esc(p.name)}</span>`).join('')}</div>
    </div>
    <p class="hint" style="text-align:center;margin-top:0">تقسيم عشوائي بين اللاعبين الجايين، حتى محد يزعل 😄</p>
    <div class="btn-grid">
      <button class="btn soft" data-action="s:again">${ICON.dice} عيد التقسيم</button>
      <a class="btn wa" href="${waOpen(text())}" target="_blank" rel="noopener">${ICON.wa} شاركه</a>
      <button class="btn soft full" data-action="s:back">↩ رجوع للقائمة</button>
    </div>`;
  shuffle();
  openSheet('🎲 تقسيم الفريقين', html(), { again: () => { shuffle(); repaint(html()); }, back: () => openRoster(bid) });
}

/* ============================== «نحتاج لاعب» board ============================== */
const postTime = p => parseKey(p.date).getTime() + p.start * 3600e3;
function postText(p) {
  const b = p.bookingId ? S.bookings.find(x => x.id === p.bookingId) : null;
  const when = whenShort(p.date, p.start);
  return p.kind === 'player'
    ? `🙋 نحتاج ${p.need === 1 ? 'لاعب واحد' : `${p.need} لاعبين`} ${when}\n📍 ${p.pitchId ? pitchName(p.pitchId) + ' — ' : ''}${S.settings.venue}${b ? `\n💵 الحصة ${fmtNum(perHead(b, 10))} د.ع` : ''}${p.note ? `\n📝 ${p.note}` : ''}\nاللي يريد يلعب يراسلني ✋`
    : `⚔️ فريق ${p.teamName} يدوّر فريق خصم ${when}\n📍 ${S.settings.venue}${p.note ? `\n📝 ${p.note}` : ''}\nاللي جاهز يراسلني 💪`;
}
function postCard(p) {
  const b = p.bookingId ? S.bookings.find(x => x.id === p.bookingId) : null;
  const when = whenShort(p.date, p.start);
  const title = p.kind === 'player' ? `🙋 نحتاج ${p.need === 1 ? 'لاعب واحد' : p.need === 2 ? 'لاعبين' : `${p.need} لاعبين`}` : '⚔️ نحتاج فريق خصم';
  const reply = p.kind === 'player'
    ? `هلا 👋 شفت إعلانكم بتطبيق ملعبي: تحتاجون لاعب ${when} بـ${p.pitchId ? pitchName(p.pitchId) : S.settings.venue}. آني جاهز ألعب ✋`
    : `هلا 👋 شفت إعلانكم بتطبيق ملعبي: تدوّرون فريق خصم ${when}. فريقنا ${myTeamName()} جاهز نلعب 💪`;
  return `<div class="card post ${p.kind}">
    <div class="row between"><b class="post-t">${title}</b><span class="faint" style="font-size:11.5px;white-space:nowrap">${agoText(p.createdAt)}</span></div>
    <div class="post-team">${avatar({ name: p.teamName })}<div class="grow" style="min-width:0"><b class="ellipsis" style="display:block">${esc(p.teamName)}</b>
      <span class="t2">${when}${p.pitchId ? ` · ${pitchName(p.pitchId)}` : ''}${b ? ` · الحصة ${fmtNum(perHead(b, 10))}` : ''}</span></div>${p.mine ? '<span class="pill lime">إعلانك</span>' : ''}</div>
    ${p.note ? `<p class="req-note">${esc(p.note)}</p>` : ''}
    <div class="ccard-acts">${p.mine
      ? `<button class="act" data-action="post-del" data-id="${p.id}">${ICON.trash} شيل الإعلان</button><a class="act wa-a" href="${waOpen(postText(p))}" target="_blank" rel="noopener">${ICON.wa} انشره بالكروبات</a>`
      : `<a class="act ok wa-a" href="${waOpen(reply)}" target="_blank" rel="noopener">${ICON.wa} ${p.kind === 'player' ? 'أنا جاهز ألعب' : 'فريقنا جاهز'}</a>`}</div>
  </div>`;
}
function viewPBoard() {
  const f = ui.bf || 'all', nowMs = Date.now();
  const posts = S.posts.filter(p => postTime(p) > nowMs - 3600e3 && (f === 'all' || p.kind === f));
  return `
  <div style="margin:2px 2px 12px"><h1 class="h1">نحتاج لاعب</h1><p class="muted" style="margin:0;font-size:13px">فرق بهذا الملعب تدوّر لاعب ناقص أو فريق خصم</p></div>
  <button class="cta" data-action="post-new">${ICON.plus} أعلن: نحتاج لاعب أو خصم</button>
  <div class="filters" style="margin-top:14px">${[['all', 'الكل'], ['player', 'نحتاج لاعب'], ['team', 'نحتاج خصم']].map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-action="bf" data-f="${k}">${l}</button>`).join('')}</div>
  <div class="list">${posts.map(postCard).join('') || '<div class="card empty"><span class="em">🙋</span>ماكو إعلانات هسه</div>'}</div>
  <p class="hint" style="text-align:center;margin-top:12px">🔒 ماكو أرقام معروضة هنا. التواصل بالواتساب، وانت تختار ترسل لمنو.</p>`;
}
function openNeedForm(o = {}) {
  const nowMs = Date.now();
  const mine = myBookings().filter(b => b.status === 'active' && !b.tour && bStart(b) > nowMs).sort((a, b) => bStart(a) - bStart(b));
  const f = { kind: o.kind || 'player', need: o.need || 1, bookingId: o.bookingId || (mine[0] ? mine[0].id : '') };
  if (!mine.length) {
    openSheet('أعلن بالملعب', `<div class="card empty" style="box-shadow:none"><span class="em">🗓️</span>الإعلان يكون لمباراة محجوزة.<br>ماكو عندك حجز جاي بهذا الملعب.</div>
      <button class="btn" data-action="s:book">احجز أول</button>`, { book: () => { closeSheet(); go('book'); } });
    return;
  }
  const html = `<form id="nf" novalidate autocomplete="off">
    <div class="field"><span class="l">شنو تحتاج؟</span><div class="seg" id="nfKind">
      <button type="button" data-action="s:kind" data-k="player" class="${f.kind === 'player' ? 'on' : ''}">🙋 لاعب ناقص</button>
      <button type="button" data-action="s:kind" data-k="team" class="${f.kind === 'team' ? 'on' : ''}">⚔️ فريق خصم</button></div></div>
    <div class="field" id="nfNeedBox" ${f.kind === 'player' ? '' : 'hidden'}><span class="l">كم لاعب؟</span><div class="seg" id="nfNeed">${[1, 2, 3, 4].map(n => `<button type="button" data-action="s:need" data-n="${n}" class="${f.need === n ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <label class="field"><span class="l">المباراة</span><select class="input" name="b">${mine.map(b => `<option value="${b.id}" ${b.id === f.bookingId ? 'selected' : ''}>${whenShort(b.date, b.start)} · ${pitchName(b.pitchId)}</option>`).join('')}</select></label>
    <label class="field"><span class="l">ملاحظة (اختياري)</span><input class="input" name="note" placeholder="مثلاً: نحتاج حارس، مستوى متوسط" maxlength="60"></label>
    <button class="btn" type="submit">${ICON.check} انشر الإعلان</button>
    ${o.back ? '<button type="button" class="btn soft" style="margin-top:8px" data-action="s:back">↩ رجوع</button>' : ''}
  </form>`;
  openSheet('🙋 إعلان جديد', html, {
    kind: el => { f.kind = el.dataset.k; $$('#nfKind button').forEach(b => b.classList.toggle('on', b.dataset.k === f.kind)); $('#nfNeedBox').hidden = f.kind !== 'player'; },
    need: el => { f.need = +el.dataset.n; $$('#nfNeed button').forEach(b => b.classList.toggle('on', +b.dataset.n === f.need)); },
    back: () => o.back && o.back()
  }, body => {
    const form = $('#nf', body);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const b = S.bookings.find(x => x.id === form.b.value); if (!b) return;
      const post = { id: nid('n'), kind: f.kind, teamId: myTeamId(), teamName: myTeamName(), need: f.kind === 'player' ? f.need : 0, bookingId: b.id,
        date: b.date, start: b.start, pitchId: b.pitchId, note: form.note.value.trim(), createdAt: Date.now(), mine: true };
      S.posts.unshift(post); save(); render();
      messageSheet('انضاف إعلانك ✓', postText(post), {
        top: '<div class="alert ok">إعلانك يطلع لكل الفرق بهذا الملعب. وابعثه لكروباتك هم 👇</div>',
        bottom: o.back ? '<button class="btn soft" style="margin-top:8px" data-action="s:back">↩ رجوع للقائمة</button>' : '',
        actions: { back: () => o.back && o.back() }
      });
    });
  });
}

/* ============================== Team on this phone, venue info ============================== */
function openMeTeam() {
  const stats = teamStats();
  const list = S.teams.slice().sort((a, b) => stats[b.id].count - stats[a.id].count);
  const cur = myTeamId();
  openSheet('اختار فريقك', `
    <p class="hint" style="margin:0 2px 12px">نسخة تجريبية بلا تسجيل دخول: اختار أي فريق حتى تشوف التطبيق من عين الكابتن.</p>
    <label class="field"><span class="l">اسمك</span><input class="input" id="meName" value="${esc(S.me && S.me.name || '')}" maxlength="20" placeholder="مثلاً: حسين"></label>
    <div class="list">${list.map(t => `<button class="item ${t.id === cur ? 'on' : ''}" data-action="s:pick" data-id="${t.id}">${avatar(t)}
      <span class="grow" style="min-width:0"><span class="t1 ellipsis" style="display:block">${esc(t.name)}</span><span class="t2">${stats[t.id].count ? `${mCount(stats[t.id].count)} بهذا الملعب` : 'فريق جديد'}</span></span>
      ${t.id === cur ? '<span class="pill lime">فريقك</span>' : ''}</button>`).join('')}</div>`, {
    pick: el => {
      const name = ($('#meName').value || '').trim() || (S.me && S.me.name) || '';
      S.me = { teamId: el.dataset.id, name };
      save(); closeSheet(); render(); toast(`هسه انت كابتن ${team(el.dataset.id).name} ⚽`);
    }
  });
}
function openVenueInfo() {
  const text = `السلام عليكم 👋\nعندي سؤال عن ${S.settings.venue}:`;
  openSheet(S.settings.venue, `
    <dl class="kv">
      <div><dt>المكان</dt><dd>كربلاء</dd></div>
      <div><dt>الدوام</dt><dd>من ${fmtTime(OPEN_HOUR)} لحد ${fmtTime(CLOSE_HOUR)}</dd></div>
      <div><dt>الدفع</dt><dd>كاش بالملعب، كامل قبل اللعب</dd></div>
    </dl>
    <div class="stack">${S.pitches.map(p => `<div class="card pad row" style="box-shadow:none;border:1.5px solid var(--line)">
      <span class="pitch-art ${p.type.includes('مسقف') ? 'indoor' : ''} ${p.status === 'open' ? '' : 'maint'}"><span></span></span>
      <div class="grow"><b>ملعب ${esc(p.name)}</b><div class="t2 muted" style="font-size:12.5px">${esc(p.type)} · ${p.status === 'open' ? `${fmtNum(p.dayPrice)} د.ع للساعة` : 'بالصيانة هسه'}</div></div></div>`).join('')}</div>
    <div class="btn-grid" style="margin-top:14px">
      <a class="btn wa full" href="${venueWa(text)}" target="_blank" rel="noopener">${ICON.wa} راسل الملعب بالواتساب</a>
      <button class="btn soft full" data-action="s:book">احجز وقت فارغ</button>
    </div>
    <p class="hint" style="text-align:center">ماكو دفع أونلاين ولا رسوم على اللاعبين.</p>`, {
    book: () => { closeSheet(); go('book'); }
  });
}

const PLAYER_VIEWS = { book: viewPBook, games: viewPGames, tour: () => viewTour(false), board: viewPBoard };

Object.assign(ACTIONS, {
  'pday': el => { ui.pday = el.dataset.d; render(); },
  'pslot': el => openPRequest(el.dataset.p, el.dataset.d, +el.dataset.h),
  'p-confirm': el => { const b = bkOf(el); b.confirmed = true; save(); render(); toast('وصل تأكيدك للملعب ✓'); },
  'open-roster': el => openRoster(el.dataset.id),
  'me-team': () => openMeTeam(),
  'bf': el => { ui.bf = el.dataset.f; render(); },
  'post-new': () => openNeedForm(),
  'post-del': el => { S.posts = S.posts.filter(p => p.id !== el.dataset.id); save(); render(); toast('انشال الإعلان'); }
});
