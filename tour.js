// ملعبي — the cup: table, fixtures and results for players and the owner, score entry, a new cup
// (e.g. Ramadan) built from customers in one form, and a result picture to share as a story.
'use strict';

const tourM = id => S.tour ? S.tour.matches.find(m => m.id === id) : null;
const mBooking = m => m && m.bookingId ? S.bookings.find(b => b.id === m.bookingId) : null;
const played = m => !!m && Number.isFinite(m.ga) && Number.isFinite(m.gb);
const leagueOf = t => t.matches.filter(m => !m.final);
const finalOf = t => t.matches.find(m => m.final);
const tName = id => (team(id) || {}).name || '—';

function tourTable(t) {
  const rows = {};
  t.teams.forEach(id => { rows[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }; });
  leagueOf(t).filter(played).forEach(m => {
    const A = rows[m.a], B = rows[m.b]; if (!A || !B) return;
    A.p++; B.p++; A.gf += m.ga; A.ga += m.gb; B.gf += m.gb; B.ga += m.ga;
    if (m.ga > m.gb) { A.w++; B.l++; A.pts += 3; }
    else if (m.ga < m.gb) { B.w++; A.l++; B.pts += 3; }
    else { A.d++; B.d++; A.pts++; B.pts++; }
  });
  return Object.values(rows).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || tName(x.id).localeCompare(tName(y.id), 'ar'));
}
/** The final is first against second, set as soon as every league game has a score. */
function syncFinal(t) {
  const f = finalOf(t); if (!f) return;
  const done = leagueOf(t).every(played);
  const tbl = done ? tourTable(t) : [];
  const a = done ? tbl[0].id : null, b = done ? tbl[1].id : null;
  if (f.a === a && f.b === b) return;
  f.a = a; f.b = b;
  if (!a) { f.ga = f.gb = null; f.pen = null; f.mvp = ''; }
  const fb = mBooking(f);
  if (fb) { fb.teamId = a; fb.vs = b; }
}
/** The first round that still has a game without a score; past the last round means the final. */
function tourRound(t) {
  const lg = leagueOf(t);
  const rounds = lg.reduce((mx, m) => Math.max(mx, m.round), 0);
  for (let r = 1; r <= rounds; r++) if (lg.some(m => m.round === r && !played(m))) return { r, rounds };
  return { r: rounds + 1, rounds };
}
function champion(t) {
  const f = finalOf(t);
  if (!f || !f.a || !played(f)) return null;
  if (f.ga !== f.gb) return f.ga > f.gb ? f.a : f.b;
  return f.pen === 'a' ? f.a : f.pen === 'b' ? f.b : null;
}
function matchDay(m) {
  const b = mBooking(m); if (!b) return 'بدون موعد';
  const r = relDay(b.date);
  return r === 'اليوم' ? 'الليلة' : r ? `${r} · ${fullDate(b.date)}` : fullDate(b.date);
}
function matchWhen(m) {
  const b = mBooking(m);
  if (!b) return 'بدون موعد';
  if (b.status === 'cancelled') return 'الموعد انلغى';
  return `${matchDay(m)} · ${fmtTime(b.start)}`;
}
function matchRow(m) {
  const b = mBooking(m), pl = played(m);
  const A = m.a ? tName(m.a) : 'الأول', B = m.b ? tName(m.b) : 'الثاني';
  const myId = isPlayer() ? myTeamId() : null;
  const win = pl ? (m.ga > m.gb ? 'a' : m.gb > m.ga ? 'b' : m.pen) : null;
  return `<button class="match ${pl ? 'done' : ''} ${myId && (m.a === myId || m.b === myId) ? 'mine' : ''}" data-action="match" data-id="${m.id}">
    <span class="mt ${win === 'a' ? 'win' : ''}">${esc(A)}</span>
    <span class="ms">${pl ? `<b class="num">${m.ga}</b><i>-</i><b class="num">${m.gb}</b>` : `<small>${b && b.status !== 'cancelled' ? fmtTime(b.start) : '—'}</small>`}</span>
    <span class="mt ${win === 'b' ? 'win' : ''}">${esc(B)}</span>
  </button>`;
}

function viewTour(admin) {
  const t = S.tour;
  const back = admin ? `<button class="back-row" data-tab="more">${ICON.back} المزيد</button>` : '';
  if (!t) return back + (admin
    ? `<div class="card empty"><span class="em">🏆</span>ماكو بطولة هسه<br><small class="faint">بطولة رمضان تجيب فرق جديدة وتملي الملعب</small><br><button class="btn" style="margin-top:14px" data-action="new-tour">🏆 سوّي بطولة</button></div>`
    : `<div class="card empty"><span class="em">🏆</span>ماكو بطولة بهذا الملعب هسه<br><small class="faint">أول ما يسوي صاحب الملعب بطولة تطلع هنا</small></div>`);
  syncFinal(t);
  const tbl = tourTable(t);
  const { r, rounds } = tourRound(t);
  const champ = champion(t);
  const lg = leagueOf(t);
  const done = t.matches.filter(played).length;
  const myId = isPlayer() ? myTeamId() : null;
  const stage = champ ? `البطل: ${esc(tName(champ))}` : r > rounds ? 'وصلنا للنهائي 🔥' : `الجولة ${r} من ${rounds}`;
  const seg = ui.tseg === 'games' ? 'games' : 'table';
  let body = '';
  if (seg === 'table') {
    body = `<div class="card tbl-card"><table class="tbl">
      <thead><tr><th>#</th><th class="tn">الفريق</th><th>لعب</th><th>فاز</th><th>تعادل</th><th>خسر</th><th>+/-</th><th>نقاط</th></tr></thead>
      <tbody>${tbl.map((x, i) => `<tr class="${i < 2 ? 'top2' : ''} ${x.id === myId ? 'me' : ''}">
        <td>${i + 1}</td><td class="tn">${esc(tName(x.id))}</td><td>${x.p}</td><td>${x.w}</td><td>${x.d}</td><td>${x.l}</td>
        <td><span class="num">${x.gf - x.ga > 0 ? '+' : ''}${x.gf - x.ga}</span></td><td><b>${x.pts}</b></td></tr>`).join('')}</tbody></table>
      <p class="tbl-note"><i></i>الأول والثاني يلعبون النهائي${myId && t.teams.includes(myId) ? ' · فريقك مظلل بالأصفر' : ''}</p></div>`;
    const next = r <= rounds ? lg.filter(m => m.round === r) : [finalOf(t)].filter(Boolean);
    if (!champ && next.length) body += `<h3 class="sec"><span>${r <= rounds ? `الجولة ${r}` : '🏆 النهائي'}</span><span class="muted">${matchDay(next[0])}</span></h3><div class="list">${next.map(matchRow).join('')}</div>`;
  } else {
    for (let n = 1; n <= rounds; n++) {
      const ms = lg.filter(m => m.round === n);
      body += `<h3 class="sec"><span>الجولة ${n}</span><span class="muted">${matchDay(ms[0])}</span></h3><div class="list">${ms.map(matchRow).join('')}</div>`;
    }
    const f = finalOf(t);
    if (f) body += `<h3 class="sec"><span>🏆 النهائي</span><span class="muted">${matchDay(f)}</span></h3><div class="list">${matchRow(f)}</div>`;
  }
  return `${back}
  <div class="tour-hero">
    <div class="row between" style="gap:8px"><span class="pill lime">🏆 ${esc(t.name)}</span><span class="th-stage">${stage}</span></div>
    <h2>${esc(S.settings.venue)}</h2>
    <p>${t.teams.length} فرق · دوري جولة وحدة · الأول ضد الثاني بالنهائي</p>
    ${t.prize ? `<p>🎁 ${esc(t.prize)}</p>` : ''}
    <div class="meter"><i style="width:${Math.round(done / t.matches.length * 100)}%"></i></div>
    <small>${done} من ${mCount(t.matches.length)} انلعبت</small>
  </div>
  <div class="tabs-seg">
    <button class="${seg === 'table' ? 'on' : ''}" data-action="tseg" data-k="table">الترتيب</button>
    <button class="${seg === 'games' ? 'on' : ''}" data-action="tseg" data-k="games">كل المباريات</button>
  </div>
  ${body}
  <div class="btn-grid" style="margin-top:16px">
    <button class="btn wa ${admin ? '' : 'full'}" data-action="tour-share">${ICON.wa} شارك الترتيب</button>
    ${admin ? '<button class="btn soft" data-action="new-tour">🏆 بطولة جديدة</button>' : ''}
  </div>
  <p class="hint" style="text-align:center;margin-top:10px">${admin ? 'اضغط على أي مباراة حتى تسجل نتيجتها ونجمها.' : 'اضغط على أي نتيجة حتى تطلع صورتها وتشاركها ستوري 📸'}</p>`;
}
function tourEntryCard() {
  const t = S.tour;
  if (!t) return `<button class="card tour-entry" data-action="new-tour"><span class="te-ico">🏆</span>
    <span class="grow" style="min-width:0"><b>سوّي بطولة</b><small>بطولة رمضان تجيب فرق جديدة وتملي الساعات الهادية</small></span>${ICON.left}</button>`;
  syncFinal(t);
  const { r, rounds } = tourRound(t), c = champion(t), top = tourTable(t)[0];
  return `<button class="card tour-entry" data-action="open-tour"><span class="te-ico">🏆</span>
    <span class="grow" style="min-width:0"><b>${esc(t.name)}</b><small class="ellipsis" style="display:block">${c ? `البطل: ${esc(tName(c))}` : r > rounds ? 'وصلنا للنهائي 🔥' : `الجولة ${r} من ${rounds} · المتصدر: ${esc(tName(top.id))}`}</small></span>
    <span class="pill lime">إدارة</span></button>`;
}

function tableText(t) {
  syncFinal(t);
  const tbl = tourTable(t);
  const { r, rounds } = tourRound(t);
  const after = Math.min(r - 1, rounds);
  let s = `🏆 ${t.name} — ${S.settings.venue}\nالترتيب${after ? ` بعد الجولة ${after}` : ''}:\n`;
  s += tbl.map((x, i) => `${i + 1}. ${tName(x.id)} — ${x.pts} نقاط`).join('\n');
  const c = champion(t);
  if (c) return s + `\n\n🏆 البطل: ${tName(c)} 👏`;
  const next = r <= rounds ? leagueOf(t).filter(m => m.round === r && !played(m)) : [finalOf(t)].filter(m => m && !played(m));
  if (next.length) s += `\n\n⚽ ${r <= rounds ? `الجولة ${r}` : 'النهائي'} (${matchDay(next[0])}):\n` +
    next.map(m => { const b = mBooking(m); return `${m.a ? tName(m.a) : 'الأول'} × ${m.b ? tName(m.b) : 'الثاني'}${b ? ` · ${fmtTime(b.start)}` : ''}`; }).join('\n');
  return s;
}
function resultText(m) {
  const t = S.tour;
  const lines = [`⚽ ${t.name} · ${m.final ? 'النهائي' : `الجولة ${m.round}`}`, `${tName(m.a)} ${m.ga} - ${m.gb} ${tName(m.b)}`];
  if (m.final && m.ga === m.gb && m.pen) lines.push(`(فاز ${tName(m.pen === 'a' ? m.a : m.b)} بالترجيح)`);
  if (m.mvp) lines.push(`⭐ نجم المباراة: ${m.mvp}`);
  if (m.final) { const c = champion(t); if (c) lines.push(`🏆 بطل ${t.name}: ${tName(c)} 👏`); }
  lines.push(`📍 ${S.settings.venue}`);
  return lines.join('\n');
}

function openMatch(id) {
  const t = S.tour, m = tourM(id); if (!t || !m) return;
  const admin = !isPlayer();
  const b = mBooking(m), pl = played(m);
  const A = m.a ? tName(m.a) : 'الأول بالترتيب', B = m.b ? tName(m.b) : 'الثاني بالترتيب';
  const win = pl ? (m.ga > m.gb ? 'a' : m.gb > m.ga ? 'b' : m.pen) : null;
  const html = `
    <div class="score-board">
      <div class="sb-team ${win === 'a' ? 'win' : ''}">${esc(A)}</div>
      <div class="sb-mid">${pl ? `<b class="num">${m.ga}</b><i>-</i><b class="num">${m.gb}</b>` : `<small>${b && b.status !== 'cancelled' ? fmtTime(b.start) : '—'}</small>`}</div>
      <div class="sb-team ${win === 'b' ? 'win' : ''}">${esc(B)}</div>
    </div>
    ${pl && m.final && m.ga === m.gb && win ? `<p class="hint" style="text-align:center;margin-top:-6px">فاز ${esc(win === 'a' ? A : B)} بالترجيح</p>` : ''}
    <dl class="kv">
      <div><dt>المرحلة</dt><dd>${m.final ? 'النهائي 🏆' : `الجولة ${m.round}`}</dd></div>
      <div><dt>الموعد</dt><dd>${matchWhen(m)}</dd></div>
      <div><dt>الملعب</dt><dd>${b ? pitchName(b.pitchId) : '—'}</dd></div>
      ${m.mvp ? `<div><dt>نجم المباراة</dt><dd>⭐ ${esc(m.mvp)}</dd></div>` : ''}
    </dl>
    <div class="btn-grid">
      ${pl ? `<button class="btn lime full" data-action="s:card">📸 صورة النتيجة للستوري</button>
        <button class="btn wa full" data-action="s:text">${ICON.wa} شارك النتيجة</button>` : ''}
      ${admin && m.a && m.b ? `<button class="btn ${pl ? 'soft' : ''} full" data-action="s:score">${ICON.edit} ${pl ? 'عدّل النتيجة' : 'سجّل النتيجة'}</button>` : ''}
      ${admin && !pl && (!b || b.status === 'cancelled') ? `<button class="btn full" data-action="s:time">${ICON.cal} حدد موعد المباراة</button>` : ''}
      ${admin && b && b.status !== 'cancelled' ? `<button class="btn soft full" data-action="s:booking">${ICON.cal} حجز المباراة بالجدول</button>` : ''}
    </div>
    ${!pl && !admin ? '<p class="hint" style="text-align:center">النتيجة تطلع هنا أول ما يسجلها صاحب الملعب.</p>' : ''}
    ${admin && !(m.a && m.b) ? '<p class="hint" style="text-align:center">فرق النهائي تتحدد أول ما تخلص كل مباريات الدوري.</p>' : ''}`;
  openSheet(m.final ? '🏆 النهائي' : `الجولة ${m.round}`, html, {
    card: () => openShareCard(id),
    text: () => messageSheet('شارك النتيجة', resultText(m)),
    score: () => openScoreForm(id),
    booking: () => b && openBooking(b.id),
    time: () => openMatchTime(id)
  });
}
function openScoreForm(id) {
  const m = tourM(id); if (!m || !m.a || !m.b) return;
  const f = { ga: played(m) ? m.ga : 0, gb: played(m) ? m.gb : 0, pen: m.pen || null };
  const step = k => `<div class="stepper"><button type="button" data-action="s:inc" data-k="${k}" aria-label="زيد هدف">+</button><span class="num" id="s${k}">${f[k]}</span><button type="button" data-action="s:dec" data-k="${k}" aria-label="نقّص هدف">−</button></div>`;
  const html = `
    <div class="score-edit">
      <div class="se-team"><b>${esc(tName(m.a))}</b>${step('ga')}</div>
      <div class="se-vs">×</div>
      <div class="se-team"><b>${esc(tName(m.b))}</b>${step('gb')}</div>
    </div>
    <div class="field" id="penBox" hidden><span class="l">تعادل بالنهائي: منو فاز بالترجيح؟</span>
      <div class="seg" id="penSeg"><button type="button" data-action="s:pen" data-k="a">${esc(tName(m.a))}</button><button type="button" data-action="s:pen" data-k="b">${esc(tName(m.b))}</button></div></div>
    <label class="field"><span class="l">نجم المباراة (اختياري)</span><input class="input" id="mvp" value="${esc(m.mvp || '')}" placeholder="مثلاً: حيدر (أسود الغدير)" maxlength="40"></label>
    <div id="scErr"></div>
    <button class="btn" data-action="s:save">${ICON.check} احفظ النتيجة</button>
    ${played(m) ? '<button class="btn danger" style="margin-top:8px" data-action="s:clear">امسح النتيجة</button>' : ''}`;
  const upd = () => {
    $('#sga').textContent = f.ga; $('#sgb').textContent = f.gb;
    $('#penBox').hidden = !(m.final && f.ga === f.gb);
    $$('#penSeg button').forEach(b => b.classList.toggle('on', b.dataset.k === f.pen));
  };
  openSheet('سجّل النتيجة', html, {
    inc: el => { f[el.dataset.k] = Math.min(30, f[el.dataset.k] + 1); upd(); },
    dec: el => { f[el.dataset.k] = Math.max(0, f[el.dataset.k] - 1); upd(); },
    pen: el => { f.pen = el.dataset.k; upd(); },
    save: () => {
      if (m.final && f.ga === f.gb && !f.pen) { $('#scErr').innerHTML = '<div class="alert err shake">النهائي لازم ينتهي بفائز: اختار منو فاز بالترجيح.</div>'; return; }
      m.ga = f.ga; m.gb = f.gb; m.pen = m.final && f.ga === f.gb ? f.pen : null; m.mvp = $('#mvp').value.trim();
      syncFinal(S.tour); save(); render(); toast('انحفظت النتيجة ✓');
      openMatch(id);
    },
    clear: () => { m.ga = m.gb = null; m.pen = null; m.mvp = ''; syncFinal(S.tour); save(); render(); toast('انمسحت النتيجة'); openMatch(id); }
  }, () => upd());
}

/* ---------- A new cup in one form ---------- */
function openNewTour() {
  const stats = teamStats();
  const teams = S.teams.slice().sort((a, b) => stats[b.id].count - stats[a.id].count);
  const f = { ids: [], pitchId: (S.pitches.find(p => p.status === 'open') || S.pitches[0]).id };
  const hours = []; for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) hours.push(h);
  const html = `<form id="nt" novalidate autocomplete="off">
    <label class="field"><span class="l">اسم البطولة</span><input class="input" name="tname" value="بطولة رمضان" maxlength="30"></label>
    <label class="field"><span class="l">الجائزة</span><input class="input" name="prize" value="كأس وميداليات للبطل 🏆" maxlength="40"></label>
    <div class="field"><span class="l">الفرق: اختار من 4 إلى 8 · <b id="ntN">0</b> مختار</span>
      <div class="pick-teams" id="ntTeams">${teams.map(t => `<button type="button" data-action="s:team" data-id="${t.id}">${esc(t.name)}</button>`).join('')}</div></div>
    <div class="two">
      <label class="field"><span class="l">يوم اللعب</span><select class="input" name="dow">${DAYS.map((d, i) => `<option value="${i}" ${i === 5 ? 'selected' : ''}>كل ${d}</option>`).join('')}</select></label>
      <label class="field"><span class="l">أول مباراة الساعة</span><select class="input" name="start">${hours.map(h => `<option value="${h}" ${h === 21 ? 'selected' : ''}>${fmtTime(h)}</option>`).join('')}</select></label>
    </div>
    <div class="field"><span class="l">الملعب</span><div class="seg" id="ntPitch">${S.pitches.map(p => `<button type="button" data-action="s:pitch" data-id="${p.id}" class="${p.id === f.pitchId ? 'on' : ''}" ${p.status !== 'open' ? 'disabled' : ''}>${esc(p.name)}</button>`).join('')}</div></div>
    <div class="alert info" id="ntPlan"></div>
    <div id="ntErr"></div>
    <button class="btn" type="submit">${ICON.check} سوّي الجدول</button>
  </form>`;
  const firstDay = dow => { let d = addDays(todayKey(), 1); while (parseKey(d).getDay() !== dow) d = addDays(d, 1); return d; };
  function plan() {
    const form = $('#nt'); if (!form) return;
    $('#ntN').textContent = f.ids.length;
    $$('#ntTeams button').forEach(b => b.classList.toggle('on', f.ids.includes(b.dataset.id)));
    $$('#ntPitch button').forEach(b => b.classList.toggle('on', b.dataset.id === f.pitchId));
    const n = f.ids.length, dow = +form.dow.value, start = +form.start.value;
    if (n < 4) { $('#ntPlan').innerHTML = `اختار ${tCount(4 - n)} بعد حتى نحسب الجدول.`; return; }
    const rounds = n % 2 ? n : n - 1, per = Math.floor(n / 2), d = firstDay(dow);
    $('#ntPlan').innerHTML = `${n} فرق ← <b>${rounds} جولات</b>، ${mCount(per)} كل ${DAYS[dow]} من ${fmtTime(start)} لحد ${fmtTime(start + per)}.<br>أول جولة: ${fullDate(d)} · النهائي: ${fullDate(addDays(d, rounds * 7))}.`;
  }
  const actions = {
    team: el => {
      const id = el.dataset.id;
      if (f.ids.includes(id)) f.ids = f.ids.filter(x => x !== id);
      else if (f.ids.length >= 8) return toast('أكثر شي 8 فرق');
      else f.ids.push(id);
      plan();
    },
    pitch: el => { f.pitchId = el.dataset.id; plan(); }
  };
  openSheet('🏆 بطولة جديدة', html, actions, body => {
    const form = $('#nt', body);
    form.addEventListener('change', plan);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = form.tname.value.trim().replace(/\s+/g, ' ') || 'بطولة رمضان';
      const prize = form.prize.value.trim();
      const dow = +form.dow.value, start = +form.start.value, n = f.ids.length;
      const err = m => { $('#ntErr').innerHTML = `<div class="alert err shake">${m}</div>`; };
      if (n < 4) return err('اختار 4 فرق على الأقل.');
      const per = Math.floor(n / 2);
      if (start + per > CLOSE_HOUR) return err(`${mCount(per)} تبدي ${fmtTime(start)} تخلص بعد ما يسد الملعب. بكّر ساعة البداية.`);
      const make = () => {
        const res = buildTour({ name, prize, ids: f.ids.slice(), dow, start, pitchId: f.pitchId, first: firstDay(dow) });
        save(); ui.tseg = 'games';
        closeSheet(); go('tour');
        toast(`انسوت ${name} ✓ ${res.rounds} جولات${res.unscheduled ? ` · ${mCount(res.unscheduled)} بدون موعد (الوقت محجوز)` : ''}`);
      };
      if (S.tour) {
        confirmSheet({
          title: 'بطولة جديدة',
          text: `<b>${esc(S.tour.name)}</b> راح تنتهي، ومبارياتها الجاية تنشال من الجدول. تكمل؟`,
          ok: 'إي، سوّي البطولة الجديدة', danger: true,
          onOk: make, onCancel: () => openNewTour()
        });
      } else make();
    });
    plan();
  });
}
/** Book a cup game (or hold the final's slot before its teams are known) and tie it to the match. */
function bookMatch(m, name, pid, date, h) {
  const known = !!(m.a && m.b);
  const bk = {
    id: nid('b'), teamId: known ? m.a : null, vs: known ? m.b : null, pitchId: pid, date, start: h, dur: 1,
    price: priceFor(pitch(pid), h, 1, S.settings.nightStart),
    notes: m.final ? (known ? `نهائي ${name}` : 'الأول ضد الثاني بالترتيب') : `${name} · الجولة ${m.round}`,
    status: 'active', seriesId: null, confirmed: false, paid: false, tour: m.id, createdAt: Date.now()
  };
  if (!known) bk.label = `نهائي ${name}`;
  S.bookings.push(bk); m.bookingId = bk.id;
  return bk;
}
/** Where a cup game fits on a day: the planned hour first (the cup's pitch, then the others), else the nearest free hour that evening. */
function matchSlot(date, h, pitchId) {
  const order = [pitchId, ...S.pitches.filter(p => p.id !== pitchId).map(p => p.id)];
  const day0 = parseKey(date).getTime(), nowMs = Date.now();
  for (let d = 0; d < CLOSE_HOUR - OPEN_HOUR; d++) {
    for (const hh of d ? [h + d, h - d] : [h]) {
      if (hh < OPEN_HOUR || hh + 1 > CLOSE_HOUR || day0 + hh * 3600e3 < nowMs) continue;
      const pid = order.find(p => pitch(p) && pitch(p).status === 'open' && !findConflict({ pitchId: p, date, start: hh, dur: 1 }));
      if (pid) return { pid, h: hh };
    }
  }
  return null;
}
function buildTour({ name, prize, ids, start, pitchId, first }) {
  if (S.tour) {   // the old cup's games that have not been played leave the schedule
    const old = new Set(S.tour.matches.map(m => m.id));
    S.bookings.forEach(b => { if (b.tour && old.has(b.tour) && bStart(b) > Date.now() && b.status === 'active') b.status = 'cancelled'; });
  }
  const tid = nid('c');
  const rounds = roundRobin(ids);
  const matches = []; let unscheduled = 0;
  const place = (m, date, h) => { const s = matchSlot(date, h, pitchId); if (s) bookMatch(m, name, s.pid, date, s.h); else unscheduled++; };
  rounds.forEach((pairs, ri) => {
    const date = addDays(first, ri * 7);
    pairs.forEach(([a, b], mi) => {
      const m = { id: `${tid}-${ri + 1}-${mi + 1}`, round: ri + 1, a, b, bookingId: null, ga: null, gb: null, mvp: '', pen: null };
      matches.push(m); place(m, date, start + mi);
    });
  });
  const fm = { id: `${tid}-F`, round: 0, final: true, a: null, b: null, bookingId: null, ga: null, gb: null, mvp: '', pen: null };
  matches.push(fm); place(fm, addDays(first, rounds.length * 7), start);
  S.tour = { id: tid, name, prize, pitchId, teams: ids, matches };
  return { rounds: rounds.length, unscheduled };
}

/** A cup game without a time (the evening was full, or its booking was cancelled): the owner picks a free hour. */
function openMatchTime(id, day) {
  const t = S.tour, m = tourM(id); if (!t || !m) return;
  const tk = todayKey(), old = mBooking(m);
  if (!day) {   // start from the game's own week: its old booking, its round, or a week after the league for the final
    const dates = t.matches.filter(x => x !== m && (m.final ? !x.final : x.round === m.round))
      .map(mBooking).filter(b => b && b.status !== 'cancelled').map(b => b.date).sort();
    day = old ? old.date : m.final ? (dates.length ? addDays(dates[dates.length - 1], 7) : tk) : (dates[0] || tk);
    if (day < tk) day = tk;
  }
  const days = Array.from({ length: 7 }, (_, i) => addDays(day < tk ? tk : day, i));
  const A = m.a ? tName(m.a) : 'الأول بالترتيب', B = m.b ? tName(m.b) : 'الثاني بالترتيب';
  const html = sel => `<p class="sec-note" style="margin:0 2px 10px"><b>${esc(A)} × ${esc(B)}</b> · ${m.final ? 'النهائي' : `الجولة ${m.round}`}</p>
    <div class="day-chips">${days.map(k => `<button type="button" class="${k === sel ? 'on' : ''}" data-action="s:day" data-d="${k}"><b>${relDay(k) || DAYS[parseKey(k).getDay()]}</b><small>${parseKey(k).getDate()} ${MONTHS[parseKey(k).getMonth()]}</small></button>`).join('')}</div>
    <div class="stack">${freeHoursOn(sel).map(({ p, hours }) => `<div class="card slot-card">
      <div class="row between"><b>ملعب ${esc(p.name)}</b><span class="pill green">${esc(p.type)}</span></div>
      <div class="slots">${hours.length ? hours.map(h => `<button type="button" class="slot" data-action="s:pick" data-p="${p.id}" data-h="${h}">${fmtTime(h)}</button>`).join('') : '<span class="faint">محجوز كامل هذا اليوم</span>'}</div>
    </div>`).join('') || '<div class="card empty"><span class="em">🔧</span>كل الملاعب بالصيانة هسه</div>'}</div>
    <p class="hint" style="text-align:center;margin-top:10px">اضغط على ساعة فارغة حتى تثبت المباراة بيها.</p>`;
  let sel = day;
  openSheet('🗓️ موعد المباراة', html(sel), {
    day: el => { sel = el.dataset.d; const body = $('#sheetBody'), x = $('.day-chips', body).scrollLeft; repaint(html(sel)); $('.day-chips', body).scrollLeft = x; },
    pick: el => {
      const pid = el.dataset.p, h = +el.dataset.h;
      if (findConflict({ pitchId: pid, date: sel, start: h, dur: 1 })) { toast('هذا الوقت انحجز هسه'); repaint(html(sel)); return; }
      bookMatch(m, t.name, pid, sel, h);
      save(); render(); toast(`تثبتت المباراة: ${whenShort(sel, h)} ✓`); openMatch(id);
    }
  });
}

/* ---------- Result picture (1080×1350) for a story or the team group ---------- */
function rrect(x, X, Y, W, H, r) {
  x.beginPath(); x.moveTo(X + r, Y);
  x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r);
  x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath();
}
function drawMark(x, cx, cy, size) {   // the ملعبي pitch mark, same drawing as icons/mark.svg
  const s = size / 64;
  x.save(); x.translate(cx - 32 * s, cy - 32 * s); x.scale(s, s);
  x.strokeStyle = '#073F23'; x.lineWidth = 4; x.lineCap = 'round'; x.lineJoin = 'round';
  rrect(x, 8, 14, 48, 36, 4); x.stroke();
  x.beginPath(); x.moveTo(32, 14); x.lineTo(32, 50); x.stroke();
  x.beginPath(); x.arc(32, 32, 7, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.moveTo(8, 24); x.lineTo(15, 24); x.lineTo(15, 40); x.lineTo(8, 40); x.stroke();
  x.beginPath(); x.moveTo(56, 24); x.lineTo(49, 24); x.lineTo(49, 40); x.lineTo(56, 40); x.stroke();
  x.restore();
}
function wrapLines(x, text, maxW, max = 2) {
  const words = String(text).split(/\s+/), lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (cur && x.measureText(test).width > maxW) { lines.push(cur); cur = w; } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, max);
}
async function resultCard(m) {
  const W = 1080, H = 1350, F = 'Tajawal, "Segoe UI", Tahoma, sans-serif';
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  try { await Promise.all(['800 200px Tajawal', '700 50px Tajawal', '500 36px Tajawal'].map(f => document.fonts.load(f))); } catch (e) { /* system font */ }
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#11894B'); g.addColorStop(.55, '#0E7A43'); g.addColorStop(1, '#073F23');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(255,255,255,.09)'; x.lineWidth = 6;
  x.strokeRect(54, 54, W - 108, H - 108);
  x.beginPath(); x.moveTo(54, 700); x.lineTo(W - 54, 700); x.stroke();
  x.beginPath(); x.arc(W / 2, 700, 150, 0, Math.PI * 2); x.stroke();
  x.fillStyle = '#C6F432'; rrect(x, W / 2 - 66, 104, 132, 132, 38); x.fill();
  drawMark(x, W / 2, 170, 96);
  x.direction = 'rtl'; x.textAlign = 'center';
  x.fillStyle = '#fff'; x.font = `700 46px ${F}`; x.fillText(S.settings.venue, W / 2, 318);
  x.fillStyle = '#C6F432'; x.font = `800 64px ${F}`; x.fillText(S.tour.name, W / 2, 400);
  x.fillStyle = 'rgba(255,255,255,.78)'; x.font = `500 38px ${F}`; x.fillText(m.final ? 'النهائي' : `الجولة ${m.round}`, W / 2, 458);
  const XA = W / 2 + 250, XB = W / 2 - 250;   // right-to-left: the first team sits on the right
  x.fillStyle = '#fff'; x.font = `800 230px ${F}`;
  x.fillText(String(m.ga), XA, 760); x.fillText(String(m.gb), XB, 760);
  x.fillStyle = '#C6F432'; x.font = `800 150px ${F}`; x.fillText('-', W / 2, 735);
  const win = m.ga > m.gb ? 'a' : m.gb > m.ga ? 'b' : m.pen;
  if (win) { x.fillStyle = '#C6F432'; rrect(x, (win === 'a' ? XA : XB) - 70, 792, 140, 12, 6); x.fill(); }
  x.fillStyle = '#fff'; x.font = `800 52px ${F}`;
  [[m.a, XA], [m.b, XB]].forEach(([id, cx]) => wrapLines(x, tName(id), 420).forEach((ln, i) => x.fillText(ln, cx, 880 + i * 62)));
  let y = 1030;
  if (m.final && m.ga === m.gb && win) { x.fillStyle = 'rgba(255,255,255,.8)'; x.font = `500 36px ${F}`; x.fillText(`فاز ${tName(win === 'a' ? m.a : m.b)} بالترجيح`, W / 2, y); y += 60; }
  if (m.mvp) {
    x.font = `700 40px ${F}`;
    const label = `نجم المباراة: ${m.mvp}`;
    const w = Math.min(W - 160, x.measureText(label).width + 90);
    x.fillStyle = '#C6F432'; rrect(x, W / 2 - w / 2, y - 8, w, 82, 41); x.fill();
    x.fillStyle = '#073F23'; x.fillText(label, W / 2, y + 47, W - 220);
    y += 120;
  }
  const b = mBooking(m);
  if (b) { x.fillStyle = 'rgba(255,255,255,.72)'; x.font = `500 34px ${F}`; x.fillText(`${fullDate(b.date)} · ${pitchName(b.pitchId)}`, W / 2, Math.max(y + 20, 1190)); }
  x.fillStyle = '#C6F432'; x.font = `700 38px ${F}`; x.fillText('ملعبي · احجز ملعبك من موبايلك', W / 2, 1262);
  return new Promise(res => c.toBlob(res, 'image/png'));
}
async function openShareCard(id) {
  const m = tourM(id); if (!m || !played(m)) return;
  openSheet('📸 صورة النتيجة', '<div class="card-wait"><span class="spin"></span>دا نجهز الصورة…</div>', {});
  const blob = await resultCard(m);
  if (!sheetOpen || !blob) return;
  const url = URL.createObjectURL(blob);
  const name = `mal3abi-${S.tour.name.replace(/\s+/g, '-')}-${m.final ? 'final' : 'r' + m.round}.png`;
  let file = null;
  try { file = new File([blob], name, { type: 'image/png' }); } catch (e) { file = null; }
  const can = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
  openSheet('📸 صورة النتيجة', `<img class="card-img" src="${url}" alt="نتيجة ${esc(tName(m.a))} ${m.ga} - ${m.gb} ${esc(tName(m.b))}">
    <div class="btn-grid">
      ${can ? `<button class="btn wa full" data-action="s:share">${ICON.share} شاركها (واتساب أو ستوري)</button>` : ''}
      <button class="btn ${can ? 'soft' : ''} full" data-action="s:dl">${ICON.down2} نزّل الصورة</button>
    </div>
    <p class="hint" style="text-align:center">حطها ستوري أو بكروب الفريق، وكل من يشوفها يعرف وين تنلعب البطولة 🔥</p>`, {
    share: () => navigator.share({ files: [file], title: S.tour.name, text: resultText(m) }).catch(() => { }),
    dl: () => { download(blob, name); toast('نزلت الصورة ✓'); }
  });
}

Object.assign(ACTIONS, {
  'open-tour': () => go('tour'),
  'tseg': el => { ui.tseg = el.dataset.k; render(); },
  'match': el => openMatch(el.dataset.id),
  'new-tour': () => openNewTour(),
  'tour-share': () => { if (S.tour) messageSheet('📣 شارك الترتيب', tableText(S.tour)); }
});
