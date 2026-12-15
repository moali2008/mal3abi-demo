// ملعبي — Mal3abi demo app (vanilla JS, data in localStorage).
'use strict';

let S = null;                           // persisted state
const ui = { tab: 'home', date: null, fin: 'week', finSel: null, tf: 'all', tq: '', flash: null };
const HOUR_H = 68;                      // must match --hour-h in CSS

/* ============================== Storage ============================== */
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY));
    if (raw && raw.v === STORE_VERSION && Array.isArray(raw.bookings)) S = raw;
  } catch (e) { /* corrupted storage: reseed */ }
  if (!S) { S = seedData(); save(); }
}
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { toast('ما گدرنا نحفظ — الذاكرة ممتلئة'); } }
const nid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ============================== Formatting ============================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = n => Math.round(n || 0).toLocaleString('en-US');
const moneyT = n => `${fmtNum(n)} د.ع`;
const money = n => `<span class="money">${fmtNum(n)}</span> د.ع`;
const toLatin = s => String(s ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const parseMoney = s => parseInt(toLatin(s).replace(/[^\d]/g, ''), 10) || 0;
function normPhone(s) {
  let p = toLatin(s).replace(/[^\d+]/g, '');
  if (p.startsWith('+964')) p = '0' + p.slice(4);
  else if (p.startsWith('00964')) p = '0' + p.slice(5);
  else if (p.startsWith('964')) p = '0' + p.slice(3);
  if (/^7\d{9}$/.test(p)) p = '0' + p;
  return p;
}
const phoneOk = p => /^07\d{9}$/.test(p);
const fmtPhone = p => phoneOk(p) ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : p;

function fmtTime(h, bare) {
  const hh = Math.floor(h) % 24, m = Math.round((h - Math.floor(h)) * 60);
  const h12 = hh % 12 || 12;
  const t = m ? `${h12}:${pad(m)}` : `${h12}:00`;
  if (bare) return m ? `${h12}:${pad(m)}` : `${h12}`;
  return `${t} ${hh < 12 ? 'ص' : 'م'}`;
}
const fmtRange = b => `${fmtTime(b.start)} – ${fmtTime(b.start + b.dur)}`;
const durLabel = d => d === 1 ? 'ساعة' : d === 1.5 ? 'ساعة ونص' : d === 2 ? 'ساعتين' : `${d} ساعة`;
function relDay(k) {
  const d = diffDays(k, todayKey());
  return d === 0 ? 'اليوم' : d === 1 ? 'باچر' : d === -1 ? 'البارحة' : '';
}
function fullDate(k) { const d = parseKey(k); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; }
function niceDate(k) { const r = relDay(k); return r ? `${r} · ${fullDate(k)}` : fullDate(k); }
function fmtLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return h ? `${h}:${pad(m)}:${pad(x)}` : `${pad(m)}:${pad(x)}`;
}
function inText(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'هسه';
  if (min < 60) return `بعد ${min} دقيقة`;
  const h = Math.floor(min / 60), m = min % 60;
  const hs = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : `${h} ساعات`;
  return m ? `بعد ${hs} و${m} دقيقة` : `بعد ${hs}`;
}

/* ============================== Domain ============================== */
const team = id => S.teams.find(t => t.id === id);
const pitch = id => S.pitches.find(p => p.id === id);
const live = () => S.bookings.filter(b => b.status !== 'cancelled');
const paidOf = b => (+b.deposit || 0) + (+b.paid || 0);
const remOf = b => Math.max(0, (+b.price || 0) - paidOf(b));
function payState(b) {
  if (b.status === 'noshow') return 'noshow';
  const p = paidOf(b);
  return p >= b.price ? 'paid' : p > 0 ? 'partial' : 'unpaid';
}
const PAY_LABEL = { paid: 'مدفوع', partial: 'عربون', unpaid: 'غير مدفوع', noshow: 'ما حضر', booked: 'محجوز' };
/** What to show: an upcoming booking with nothing paid yet is simply "booked", not a debt. */
const dispState = b => { const s = payState(b); return s === 'unpaid' && bStart(b) > Date.now() ? 'booked' : s; };
const payPill = b => `<span class="pill ${dispState(b)}">${PAY_LABEL[dispState(b)]}</span>`;
const pitchName = id => { const p = pitch(id); return p ? `ملعب ${p.name}` : 'ملعب محذوف'; };
const pitchIndex = id => S.pitches.findIndex(p => p.id === id) + 1;

function findConflict(c, ignoreId) {
  return S.bookings.find(b => b.id !== ignoreId && b.status !== 'cancelled' && b.pitchId === c.pitchId &&
    b.date === c.date && b.start < c.start + c.dur && c.start < b.start + b.dur);
}
/** Bookings that already started and still owe money. */
function owedList() {
  const now = Date.now();
  return S.bookings.filter(b => b.status === 'active' && remOf(b) > 0 && bStart(b) <= now)
    .sort((a, b) => bStart(b) - bStart(a));
}
function teamStats() {
  const m = {};
  const now = Date.now(), tk = todayKey();
  for (const t of S.teams) m[t.id] = { count: 0, paid: 0, rem: 0, noshow: 0, regular: false, last: null };
  for (const b of S.bookings) {
    const s = m[b.teamId]; if (!s || b.status === 'cancelled') continue;
    s.count++; s.paid += paidOf(b);
    if (b.status === 'noshow') s.noshow++;
    else if (bStart(b) <= now) s.rem += remOf(b);
    if (b.seriesId && b.date >= tk) s.regular = true;
    if (b.date <= tk && (!s.last || b.date > s.last)) s.last = b.date;
  }
  return m;
}
function teamBadges(st) {
  let h = '';
  if (st.regular) h += '<span class="pill lime">ثابت</span>';
  if (st.noshow) h += `<span class="pill unpaid">ما حضر ×${st.noshow}</span>`;
  return h;
}
const AV_COLORS = ['#0E7A43', '#1F6FB2', '#B4572E', '#7A4BC2', '#0F8C8C', '#C0392B', '#5B6B12', '#A8327E'];
function avatar(t) {
  const n = (t.name || '?').replace(/^(فريق|شباب|نجوم)\s+/, '');
  let h = 0; for (const c of t.name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="avatar" style="background:${AV_COLORS[h % AV_COLORS.length]}">${esc(n.charAt(0))}</span>`;
}
/** WhatsApp link. Sample teams have made-up numbers that might belong to real people,
 *  so for them WhatsApp opens its chat picker with the message ready instead of a stranger's chat. */
function waLink(t, text) {
  const p = normPhone(t.phone);
  if (t.demo || !phoneOk(p)) return `https://wa.me/?text=${encodeURIComponent(text)}`;
  return `https://wa.me/964${p.slice(1)}?text=${encodeURIComponent(text)}`;
}
/** Captain phone cell: sample numbers are shown but not dialable. */
const phoneCell = t => !t.phone ? '<span class="faint">ماكو رقم</span>'
  : t.demo ? `<span class="num">${esc(fmtPhone(t.phone))}</span> <span class="pill gray">تجريبي</span>`
  : `<a class="num" href="tel:${esc(t.phone)}">${esc(fmtPhone(t.phone))}</a>`;
function reminderText(b) {
  const t = team(b.teamId), rem = remOf(b);
  const started = bStart(b) <= Date.now();
  if (started) {
    return `السلام عليكم كابتن ${t.name} 🌹\nبخصوص حجزكم يوم ${fullDate(b.date)} (${fmtRange(b)}) في ${S.settings.venue}،\nيبقى عليكم مبلغ ${moneyT(rem)}.\nنشكر تعاونكم، والله وياكم ⚽`;
  }
  const r = relDay(b.date);
  let msg = `السلام عليكم كابتن ${t.name} 👋\nنذكّركم بحجزكم في ${S.settings.venue} ⚽\n📅 ${r ? r + ' ' : ''}${fullDate(b.date)}\n⏰ من ${fmtTime(b.start)} إلى ${fmtTime(b.start + b.dur)}\n🏟️ ${pitchName(b.pitchId)}`;
  if (rem > 0) msg += `\n💵 المبلغ الباقي: ${moneyT(rem)}`;
  msg += `\nنتشرف بيكم، وإذا صار أي تغيير بلغونا قبل بوقت 🙏`;
  return msg;
}

/* ============================== UI primitives ============================== */
let toastTimer;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

let sheetOpen = false;
let sheetActions = {};
function openSheet(title, html, actions, mount) {
  $('#sheetTitle').textContent = title;
  const body = $('#sheetBody');
  body.innerHTML = html;
  sheetActions = actions || {};
  const w = $('#sheet');
  w.classList.remove('closing'); w.hidden = false;
  body.scrollTop = 0;
  if (!sheetOpen) { sheetOpen = true; history.pushState({ sheet: 1 }, ''); }
  document.body.style.overflow = 'hidden';
  if (mount) mount(body);
}
function closeSheet() {
  if (!sheetOpen) return;
  if (history.state && history.state.sheet) history.back(); else hideSheet();
}
function hideSheet() {
  if (!sheetOpen) return;
  sheetOpen = false;
  const w = $('#sheet'); w.classList.add('closing');
  document.body.style.overflow = '';
  setTimeout(() => { if (!sheetOpen) { w.hidden = true; w.classList.remove('closing'); $('#sheetBody').innerHTML = ''; } }, 200);
}
window.addEventListener('popstate', () => { if (sheetOpen) hideSheet(); });

function confirmSheet({ title, text, ok, danger, onOk, onCancel, extra }) {
  const html = `<p style="margin:2px 0 18px;font-size:15.5px;line-height:1.7">${text}</p>
    <div class="stack">
      <button class="btn ${danger ? 'danger' : ''}" data-action="s:ok">${ok}</button>
      ${extra ? `<button class="btn danger" data-action="s:extra">${extra.label}</button>` : ''}
      <button class="btn soft" data-action="s:cancel">رجوع</button>
    </div>`;
  openSheet(title, html, {
    ok: () => onOk(),
    extra: () => extra && extra.onOk(),
    cancel: () => onCancel ? onCancel() : closeSheet()
  });
}

/* ============================== Rendering ============================== */
function render(animate) {
  $('#venueName').textContent = S.settings.venue || 'ملعبي';
  $('#ownerLine').textContent = S.settings.owner ? `أهلاً ${S.settings.owner} 👋` : 'إدارة ملعبك من موبايلك';
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
  $('.fab').classList.toggle('hide', !['schedule', 'teams'].includes(ui.tab));
  const v = $('#view');
  const views = { home: viewHome, schedule: viewSchedule, teams: viewTeams, finance: viewFinance, pitches: viewPitches };
  v.innerHTML = views[ui.tab]();
  if (animate) { v.classList.remove('view-enter'); void v.offsetWidth; v.classList.add('view-enter'); }
  if (ui.tab === 'teams') bindTeamSearch();
  ui.flash = null;
}
function go(tab) {
  ui.tab = tab; render(true);
  window.scrollTo(0, 0);
  if (tab === 'schedule') scrollToNow();
}
function scrollToNow() {
  const now = bizNow();
  if ((ui.date || now.key) !== now.key || now.h < OPEN_HOUR || now.h > CLOSE_HOUR) return;
  const line = $('.now-line'); if (!line) return;
  const y = line.getBoundingClientRect().top + window.scrollY - 220;
  window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
}

/* ---------- Home ---------- */
let homeSig = '';
function computeHomeSig() {
  const now = Date.now();
  return live().filter(b => b.date === todayKey()).map(b => (bStart(b) <= now ? 1 : 0) + (bEnd(b) <= now ? 1 : 0)).join('') + todayKey();
}
function viewHome() {
  const now = bizNow(), tk = now.key, nowMs = Date.now();
  const todays = live().filter(b => b.date === tk).sort((a, b) => a.start - b.start);
  const income = todays.reduce((s, b) => s + paidOf(b), 0);
  const expected = todays.filter(b => b.status === 'active').reduce((s, b) => s + b.price, 0);
  const openP = S.pitches.filter(p => p.status === 'open');
  const hours = todays.filter(b => b.status === 'active').reduce((s, b) => s + b.dur, 0);
  const cap = openP.length * (CLOSE_HOUR - OPEN_HOUR);
  const occ = cap ? Math.min(100, Math.round(hours / cap * 100)) : 0;
  const owed = owedList();
  const owedTotal = owed.reduce((s, b) => s + remOf(b), 0);
  const isOpen = now.h >= OPEN_HOUR && now.h < CLOSE_HOUR;
  const greet = now.h >= 5 && now.h < 12 ? 'صباح الخير' : 'مساء الخير';
  homeSig = computeHomeSig();

  const nowCards = S.pitches.map((p, i) => {
    if (p.status !== 'open') {
      return `<button class="card now-card maint" data-tab="pitches"><span class="pitch-badge">${i + 1}</span>
        <span class="grow"><span class="t1 ellipsis" style="display:block">ملعب ${esc(p.name)}</span><span class="t2">🔧 بالصيانة هسه</span></span></button>`;
    }
    const playing = todays.find(b => b.pitchId === p.id && b.status === 'active' && bStart(b) <= nowMs && nowMs < bEnd(b));
    if (playing) {
      const t = team(playing.teamId);
      return `<button class="card now-card playing" data-action="open-booking" data-id="${playing.id}">
        <span class="pitch-badge">${i + 1}</span>
        <span class="grow" style="min-width:0">
          <span class="t1 ellipsis" style="display:block">${esc(t.name)}</span>
          <span class="t2">ملعب ${esc(p.name)} · لحد ${fmtTime(playing.start + playing.dur)}</span>
          <span class="progress"><i data-prog="${bStart(playing)},${bEnd(playing)}" style="width:${Math.min(100, (nowMs - bStart(playing)) / (bEnd(playing) - bStart(playing)) * 100)}%"></i></span>
        </span>
        <span class="countdown"><span class="num" data-cd="${bEnd(playing)}">${fmtLeft(bEnd(playing) - nowMs)}</span><small>باقي</small></span>
      </button>`;
    }
    const nxt = todays.find(b => b.pitchId === p.id && b.status === 'active' && bStart(b) > nowMs);
    const startH = Math.max(OPEN_HOUR, Math.ceil(now.h * 2) / 2);
    return `<button class="card now-card" data-action="quick-book" data-p="${p.id}" data-h="${startH}">
      <span class="pitch-badge">${i + 1}</span>
      <span class="grow" style="min-width:0">
        <span class="t1 ellipsis" style="display:block">ملعب ${esc(p.name)} ${isOpen ? '<span class="pill green">فارغ</span>' : ''}</span>
        <span class="t2 ellipsis" style="display:block">${nxt ? `الجاي: ${fmtTime(nxt.start)} · ${esc(team(nxt.teamId).name)}` : 'ماكو حجوزات بعد اليوم'}</span>
      </span>
      <span class="pill lime">+ احجز</span>
    </button>`;
  }).join('');

  const upcoming = live().filter(b => b.status === 'active' && bStart(b) > nowMs).sort((a, b) => bStart(a) - bStart(b));
  const next = upcoming[0];
  let nextHtml = `<div class="card empty"><span class="em">📭</span>ماكو حجوزات جاية</div>`;
  if (next) {
    const t = team(next.teamId);
    const sameDay = next.date === tk;
    nextHtml = `<div class="card next-card">
      <button class="row grow" data-action="open-booking" data-id="${next.id}" style="text-align:right">
        <span class="next-time"><b>${fmtTime(next.start)}</b><span>${sameDay ? inText(bStart(next) - nowMs) : relDay(next.date) || fullDate(next.date)}</span></span>
        <span class="grow" style="min-width:0">
          <span class="t1 ellipsis" style="display:block;font-weight:800">${esc(t.name)}</span>
          <span class="t2" style="display:block;font-size:12.5px;color:var(--ink-2)">${pitchName(next.pitchId)} · ${durLabel(next.dur)}</span>
          <span style="display:block;margin-top:4px">${payPill(next)}</span>
        </span>
      </button>
      ${t.phone ? `<a class="icon-btn" style="background:#1FAF54" href="${waLink(t, reminderText(next))}" target="_blank" rel="noopener" aria-label="تذكير بالواتساب">${ICON.wa}</a>` : ''}
    </div>`;
  }

  const list = todays.length ? todays.map(b => bookingItem(b)).join('')
    : `<div class="card empty"><span class="em">🗓️</span>ماكو حجوزات اليوم بعد<br><button class="link-btn" data-action="new-booking">ضيف أول حجز</button></div>`;

  return `
  <section class="hello">
    <div><h1>${greet} ${esc(S.settings.owner || '')}</h1><p>${fullDate(tk)}</p></div>
  </section>
  <div class="kpis">
    <button class="kpi hero" data-tab="finance">
      <span class="lbl">${ICON.cash} دخل اليوم (المستلم)</span>
      <div class="val">${money(income)}</div>
      <div class="sub">المتوقع لليوم كامل: ${money(expected)}</div>
    </button>
    <button class="kpi" data-tab="schedule">
      <span class="lbl">${ICON.cal} حجوزات اليوم</span>
      <div class="val num">${todays.filter(b => b.status === 'active').length}</div>
      <div class="sub">${fmtNum(hours)} ساعة لعب</div>
    </button>
    <button class="kpi" data-tab="schedule">
      <span class="lbl">${ICON.pie} نسبة الإشغال</span>
      <div class="val"><span class="num">${occ}%</span></div>
      <div class="meter"><i style="width:${occ}%"></i></div>
    </button>
    <button class="kpi warn" style="grid-column:1/-1" data-action="go-owed">
      <span class="row between"><span class="lbl">${ICON.alert} الباقي على الفرق (غير مدفوع)</span><span class="pill unpaid">${owed.length} حجز</span></span>
      <div class="val">${money(owedTotal)}</div>
    </button>
  </div>
  <button class="cta" data-action="new-booking">${ICON.plus} حجز جديد</button>

  <h3 class="sec"><span>${isOpen ? '<span class="live-dot"></span>هسه بالملاعب' : 'حالة الملاعب'}</span>
    <span class="muted">${isOpen ? `يسد ${fmtTime(CLOSE_HOUR)}` : now.h < OPEN_HOUR ? `يفتح ${fmtTime(OPEN_HOUR)}` : 'مسدود هسه'}</span></h3>
  <div class="now-list">${nowCards}</div>

  <h3 class="sec">الحجز الجاي</h3>
  ${nextHtml}

  <h3 class="sec"><span>جدول اليوم</span><button class="link-btn" data-tab="schedule">عرض الجدول ←</button></h3>
  <div class="list">${list}</div>`;
}
function bookingItem(b, opts = {}) {
  const t = team(b.teamId);
  return `<button class="item" data-action="open-booking" data-id="${b.id}">
    <span class="time">${fmtTime(b.start)}<small>${opts.showDate ? (relDay(b.date) || fullDate(b.date).split(' ').slice(1).join(' ')) : durLabel(b.dur)}</small></span>
    <span class="grow" style="min-width:0">
      <span class="t1 ellipsis" style="display:block">${esc(t ? t.name : '—')}${b.seriesId ? ' <span class="pill lime" style="font-size:10.5px">ثابت</span>' : ''}</span>
      <span class="t2 ellipsis" style="display:block">${pitchName(b.pitchId)}${remOf(b) > 0 && b.status === 'active' ? ` · الباقي ${moneyT(remOf(b))}` : ''}</span>
    </span>
    ${payPill(b)}
  </button>`;
}

/* ---------- Schedule ---------- */
function viewSchedule() {
  const now = bizNow();
  const d = ui.date || now.key;
  const dayB = live().filter(b => b.date === d);
  const nowMs = Date.now();
  const rows = CLOSE_HOUR - OPEN_HOUR;
  const chip = (k, label) => `<button class="chip ${d === k ? 'on' : ''}" data-action="set-date" data-date="${k}">${label}</button>`;
  const times = Array.from({ length: rows }, (_, i) =>
    `<span style="top:${i * HOUR_H + 14}px">${fmtTime(OPEN_HOUR + i, true)}<br><small style="font-weight:500">${(OPEN_HOUR + i) % 24 < 12 ? 'ص' : 'م'}</small></span>`).join('');

  const cols = S.pitches.map(p => {
    const maint = p.status !== 'open';
    const cells = Array.from({ length: rows }, (_, i) => {
      const h = OPEN_HOUR + i;
      const past = parseKey(d).getTime() + (h + 1) * 3600e3 <= nowMs;
      return `<button class="cell ${past ? 'past' : ''}" style="top:${i * HOUR_H}px" data-action="slot" data-p="${p.id}" data-h="${h}" aria-label="حجز ${fmtTime(h)} ملعب ${esc(p.name)}">+</button>`;
    }).join('');
    const blocks = dayB.filter(b => b.pitchId === p.id).map(b => {
      const st = dispState(b), t = team(b.teamId);
      return `<button class="bk ${st} ${b.dur < 1.25 ? 'short' : ''} ${ui.flash === b.id ? 'flash' : ''}" data-action="open-booking" data-id="${b.id}"
        style="top:${(b.start - OPEN_HOUR) * HOUR_H + 2}px;height:${b.dur * HOUR_H - 4}px">
        <b>${esc(t ? t.name : '—')}</b>
        <span><span class="num">${fmtTime(b.start, true)}–${fmtTime(b.start + b.dur, true)}</span>${b.seriesId ? ' <em class="fixed">ثابت</em>' : ''}</span>
        <span class="tag">${PAY_LABEL[st]}</span>
      </button>`;
    }).join('');
    return `<div class="col ${maint ? 'maint' : ''}" style="height:${rows * HOUR_H}px">${cells}${blocks}</div>`;
  }).join('');

  let nowLine = '';
  if (d === now.key && now.h >= OPEN_HOUR && now.h <= CLOSE_HOUR) {
    nowLine = `<div class="now-line" style="top:${(now.h - OPEN_HOUR) * HOUR_H}px"></div>`;
  }
  const active = dayB.filter(b => b.status === 'active');
  const dayIncome = dayB.reduce((s, b) => s + paidOf(b), 0);

  return `
  <div class="datebar">
    <button class="arrow" data-action="shift-date" data-n="-1" aria-label="اليوم السابق">${ICON.right}</button>
    <div class="chips">${chip(addDays(now.key, -1), 'البارحة')}${chip(now.key, 'اليوم')}${chip(addDays(now.key, 1), 'باچر')}</div>
    <button class="arrow" data-action="shift-date" data-n="1" aria-label="اليوم التالي">${ICON.left}</button>
    <label class="date-pick" aria-label="اختار تاريخ"><span class="arrow">${ICON.cal}</span><input type="date" id="datePick" value="${d}"></label>
  </div>
  <div class="day-head">
    <b>${niceDate(d)}</b>
    <span class="muted" style="font-size:13px">${active.length} حجز · ${money(dayIncome)}</span>
  </div>
  <div class="legend" style="margin:0 2px 10px">
    <span><i style="background:var(--booked)"></i>محجوز</span><span><i style="background:var(--paid)"></i>مدفوع</span><span><i style="background:var(--partial)"></i>عربون</span><span><i style="background:var(--unpaid)"></i>غير مدفوع</span><span><i style="background:var(--noshow)"></i>ما حضر</span>
  </div>
  <div class="sched" style="--cols:${S.pitches.length}">
    <div class="sched-head"><div></div>${S.pitches.map(p => `<div class="${p.status !== 'open' ? 'maint' : ''}">${esc(p.name)}<small>${p.status !== 'open' ? 'صيانة' : esc(p.type)}</small></div>`).join('')}</div>
    <div class="sched-body" style="position:relative">
      <div class="times" style="height:${rows * HOUR_H}px">${times}</div>
      ${cols}
      ${nowLine}
    </div>
  </div>
  <p class="faint" style="text-align:center;font-size:12.5px;margin-top:12px">اضغط على أي مربع فارغ حتى تضيف حجز</p>`;
}

/* ---------- Teams ---------- */
function viewTeams() {
  const stats = teamStats();
  const q = ui.tq.trim();
  let list = S.teams.map(t => ({ t, s: stats[t.id] }));
  const counts = {
    all: list.length,
    regular: list.filter(x => x.s.regular).length,
    owe: list.filter(x => x.s.rem > 0).length,
    noshow: list.filter(x => x.s.noshow > 0).length
  };
  if (ui.tf === 'regular') list = list.filter(x => x.s.regular);
  if (ui.tf === 'owe') list = list.filter(x => x.s.rem > 0);
  if (ui.tf === 'noshow') list = list.filter(x => x.s.noshow > 0);
  if (q) { const qq = toLatin(q); list = list.filter(x => x.t.name.includes(q) || (x.t.phone || '').includes(qq.replace(/\s/g, ''))); }
  list.sort((a, b) => ui.tf === 'owe' ? b.s.rem - a.s.rem : b.s.count - a.s.count);
  const f = (k, l) => `<button class="${ui.tf === k ? 'on' : ''}" data-action="team-filter" data-f="${k}">${l} (${counts[k]})</button>`;

  return `
  <div class="row between" style="margin:2px 2px 12px">
    <div><h1 style="font-size:21px;margin:0;font-weight:800">الزبائن</h1><p class="muted" style="margin:0;font-size:13px">الفرق اللي تلعب عدك</p></div>
    <button class="btn sm soft" data-action="new-team">${ICON.plus} فريق جديد</button>
  </div>
  <div class="search">${ICON.search}<input class="input" id="teamSearch" type="search" placeholder="دوّر باسم الفريق أو الرقم" value="${esc(ui.tq)}"></div>
  <div class="filters">${f('all', 'الكل')}${f('regular', 'ثابتين')}${f('owe', 'عليهم باقي')}${f('noshow', 'ما حضروا')}</div>
  <div class="list" id="teamList">${list.length ? list.map(({ t, s }) => `
    <button class="item" data-action="open-team" data-id="${t.id}">
      ${avatar(t)}
      <span class="grow" style="min-width:0">
        <span class="row" style="gap:6px;flex-wrap:wrap"><span class="t1">${esc(t.name)}</span><span class="badges">${teamBadges(s)}</span></span>
        <span class="t2 num" style="display:block;text-align:right">${esc(fmtPhone(t.phone || '')) || 'بدون رقم'}</span>
        <span class="team-stats"><span>الحجوزات <b>${s.count}</b></span><span>المدفوع <b>${fmtNum(s.paid)}</b></span>${s.rem ? `<span class="owe">الباقي <b>${fmtNum(s.rem)}</b></span>` : ''}</span>
      </span>
    </button>`).join('') : `<div class="card empty"><span class="em">🔍</span>ماكو فريق بهذا الاسم</div>`}
  </div>`;
}
function bindTeamSearch() {
  const inp = $('#teamSearch'); if (!inp) return;
  inp.addEventListener('input', () => {
    ui.tq = inp.value;
    const pos = inp.selectionStart;
    render();
    const n = $('#teamSearch'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { }
  });
}

/* ---------- Finance ---------- */
const EXP_CATS = {
  electricity: { l: 'كهرباء', i: '⚡' },
  salaries: { l: 'رواتب عمال', i: '👷' },
  maintenance: { l: 'صيانة', i: '🔧' },
  water: { l: 'ماء', i: '💧' },
  other: { l: 'أخرى', i: '📦' }
};
function finRange(kind, shift = 0) {
  const tk = todayKey();
  if (kind === 'week') {
    const off = (parseKey(tk).getDay() + 1) % 7; // week starts Saturday
    const start = addDays(tk, -off + shift * 7);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  const t = parseKey(tk);
  const first = new Date(t.getFullYear(), t.getMonth() + shift, 1);
  const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => keyOf(new Date(first.getFullYear(), first.getMonth(), i + 1)));
}
function incomeOn(days, upto) {
  const set = new Set(days.filter(k => k <= upto));
  return live().filter(b => set.has(b.date)).reduce((s, b) => s + paidOf(b), 0);
}
function viewFinance() {
  const tk = todayKey();
  const days = finRange(ui.fin);
  const daily = days.map(k => k > tk ? null : live().filter(b => b.date === k).reduce((s, b) => s + paidOf(b), 0));
  const income = daily.reduce((s, v) => s + (v || 0), 0);
  const exps = S.expenses.filter(e => e.date >= days[0] && e.date <= days[days.length - 1]).sort((a, b) => b.date.localeCompare(a.date));
  const expTotal = exps.reduce((s, e) => s + e.amount, 0);
  const net = income - expTotal;

  // Same period last week / month, up to the same day, for a fair comparison.
  const prevDays = finRange(ui.fin, -1);
  const elapsed = days.filter(k => k <= tk).length;
  const prevIncome = incomeOn(prevDays.slice(0, elapsed), tk);
  const change = prevIncome ? Math.round((income - prevIncome) / prevIncome * 100) : 0;

  const max = Math.max(1, ...daily.map(v => v || 0));
  const sel = ui.finSel && days.includes(ui.finSel) ? ui.finSel : (days.includes(tk) ? tk : days[days.length - 1]);
  const selIdx = days.indexOf(sel);
  const selCount = live().filter(b => b.date === sel && b.status === 'active').length;
  const isMonth = ui.fin === 'month';
  const bars = days.map((k, i) => {
    const v = daily[i];
    const cls = [k === tk ? 'today' : '', k === sel ? 'sel' : '', v === null ? 'future' : ''].join(' ');
    return `<button class="bar ${cls}" data-action="bar" data-k="${k}" aria-label="${fullDate(k)}"><i style="height:${v === null ? 3 : Math.max(3, v / max * 100)}%"></i></button>`;
  }).join('');
  const labels = days.map(k => {
    const dt = parseKey(k);
    const l = isMonth ? ([1, 5, 10, 15, 20, 25, 30].includes(dt.getDate()) ? dt.getDate() : '') : DAYS_SHORT[dt.getDay()];
    return `<span>${l}</span>`;
  }).join('');

  const catTotals = {};
  exps.forEach(e => { catTotals[e.cat] = (catTotals[e.cat] || 0) + e.amount; });
  const owed = owedList();
  const owedTotal = owed.reduce((s, b) => s + remOf(b), 0);
  const monthName = MONTHS[parseKey(days[0]).getMonth()];

  return `
  <div class="tabs-seg">
    <button class="${!isMonth ? 'on' : ''}" data-action="fin" data-k="week">هذا الأسبوع</button>
    <button class="${isMonth ? 'on' : ''}" data-action="fin" data-k="month">هذا الشهر</button>
  </div>
  <div class="kpis">
    <div class="kpi hero">
      <span class="lbl">صافي الربح ${isMonth ? `لشهر ${monthName}` : 'للأسبوع'}</span>
      <div class="val" ${net < 0 ? 'style="color:#FF9A9C"' : ''}>${money(net)}</div>
      <div class="sub">${prevIncome ? `الدخل ${change >= 0 ? '▲' : '▼'} <span class="num">${Math.abs(change)}%</span> عن ${isMonth ? 'نفس الفترة من الشهر الماضي' : 'الأسبوع الماضي'}` : 'الدخل ناقص المصاريف'}</div>
    </div>
    <div class="kpi"><span class="lbl">${ICON.up} الدخل</span><div class="val" style="font-size:18px;color:var(--paid)">${money(income)}</div></div>
    <div class="kpi"><span class="lbl">${ICON.down} المصاريف</span><div class="val" style="font-size:18px;color:var(--unpaid)">${money(expTotal)}</div></div>
  </div>

  <h3 class="sec">الدخل اليومي</h3>
  <div class="card chart">
    <div class="chart-cap"><span>${niceDate(sel)} · ${selCount} حجز</span><b>${daily[selIdx] === null ? 'بعده ما جه' : money(daily[selIdx])}</b></div>
    <div class="bars">${bars}</div>
    <div class="bar-labels">${labels}</div>
  </div>

  <h3 class="sec"><span>الحجوزات غير المدفوعة</span><span class="muted">${money(owedTotal)}</span></h3>
  <div class="list" id="owed">${owed.length ? owed.slice(0, 30).map(b => {
    const t = team(b.teamId);
    return `<div class="item" style="padding-inline-end:8px">
      <button class="grow row" style="min-width:0;flex:1 1 0;overflow:hidden;text-align:right;gap:10px" data-action="open-booking" data-id="${b.id}">
        <span class="grow" style="min-width:0">
          <span class="t1 ellipsis" style="display:block">${esc(t.name)}</span>
          <span class="t2 ellipsis" style="display:block">${relDay(b.date) || fullDate(b.date)} · ${fmtTime(b.start)} · ${esc(pitch(b.pitchId)?.name || '')}</span>
          <span style="color:var(--unpaid);font-weight:800;font-size:14px">${money(remOf(b))}</span>
        </span>
      </button>
      ${t.phone ? `<a class="icon-btn" style="background:#E8F8EE;color:#1FAF54" href="${waLink(t, reminderText(b))}" target="_blank" rel="noopener" aria-label="مطالبة بالواتساب">${ICON.wa}</a>` : ''}
      <button class="btn sm lime" data-action="quick-pay" data-id="${b.id}">تم الدفع</button>
    </div>`;
  }).join('') : `<div class="card empty"><span class="em">🎉</span>كل الفرق مسددة، ماكو باقي</div>`}
  ${owed.length > 30 ? `<p class="faint" style="text-align:center;font-size:12.5px">+ ${owed.length - 30} حجز ثاني</p>` : ''}
  </div>

  <h3 class="sec"><span>المصاريف</span><button class="btn sm soft" data-action="new-expense">${ICON.plus} مصروف</button></h3>
  ${Object.keys(catTotals).length ? `<div class="filters" style="margin-bottom:10px">${Object.entries(catTotals).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<button type="button" style="cursor:default">${EXP_CATS[c]?.i || '📦'} ${EXP_CATS[c]?.l || c}: ${fmtNum(v)}</button>`).join('')}</div>` : ''}
  <div class="list">${exps.length ? exps.map(e => `
    <button class="item" data-action="open-expense" data-id="${e.id}">
      <span class="exp-ico">${EXP_CATS[e.cat]?.i || '📦'}</span>
      <span class="grow" style="min-width:0"><span class="t1 ellipsis" style="display:block">${EXP_CATS[e.cat]?.l || 'أخرى'}${e.note ? ` · <span class="muted" style="font-weight:500">${esc(e.note)}</span>` : ''}</span><span class="t2">${relDay(e.date) || fullDate(e.date)}</span></span>
      <span class="amount-neg">−${fmtNum(e.amount)}</span>
    </button>`).join('') : `<div class="card empty"><span class="em">🧾</span>ماكو مصاريف بهالفترة</div>`}
  </div>`;
}

/* ---------- Pitches ---------- */
function viewPitches() {
  const tk = todayKey();
  const month = finRange('month');
  return `
  <div class="row between" style="margin:2px 2px 12px">
    <div><h1 style="font-size:21px;margin:0;font-weight:800">الملاعب</h1><p class="muted" style="margin:0;font-size:13px">${S.pitches.length} ملاعب · الأسعار للساعة الوحدة</p></div>
    <button class="btn sm soft" data-action="new-pitch">${ICON.plus} ملعب</button>
  </div>
  <div class="stack">${S.pitches.map(p => {
    const today = live().filter(b => b.pitchId === p.id && b.date === tk && b.status === 'active');
    const mInc = live().filter(b => b.pitchId === p.id && month.includes(b.date) && b.date <= tk).reduce((s, b) => s + paidOf(b), 0);
    const open = p.status === 'open';
    return `<div class="card pitch-card">
      <div class="pitch-top">
        <span class="pitch-art ${p.type.includes('مسقف') ? 'indoor' : ''} ${open ? '' : 'maint'}"><span></span></span>
        <div class="grow" style="min-width:0">
          <b style="font-size:16.5px;font-weight:800">ملعب ${esc(p.name)}</b>
          <div class="row" style="gap:6px;margin-top:2px"><span class="pill green">${esc(p.type)}</span><span class="pill ${open ? 'paid' : 'gray'}">${open ? 'مفتوح' : 'صيانة'}</span></div>
        </div>
        <label class="switch" aria-label="الملعب مفتوح"><input type="checkbox" data-action="toggle-pitch" data-id="${p.id}" ${open ? 'checked' : ''}><i></i></label>
      </div>
      <div class="pitch-prices">
        <div><small>${p.dayPrice === p.nightPrice ? 'سعر الساعة' : 'سعر النهار'}</small><b>${fmtNum(p.dayPrice)}</b></div>
        ${p.dayPrice === p.nightPrice ? `<div><small>حجوزات اليوم</small><b>${today.length}</b></div>` : `<div><small>سعر الليل</small><b>${fmtNum(p.nightPrice)}</b></div>`}
        <div><small>دخل الشهر</small><b>${fmtNum(mInc)}</b></div>
      </div>
      <div class="pitch-actions">
        <button class="btn sm soft" style="flex:1" data-action="edit-pitch" data-id="${p.id}">${ICON.edit} تعديل</button>
        <button class="btn sm soft" style="flex:1" data-action="pitch-schedule" data-id="${p.id}">${ICON.cal} الجدول</button>
      </div>
    </div>`;
  }).join('')}</div>`;
}

/* ============================== Sheets: booking ============================== */
function openBookingForm(o = {}) {
  const edit = o.id ? S.bookings.find(b => b.id === o.id) : null;
  const now = bizNow();
  const firstOpen = (S.pitches.find(p => p.status === 'open') || S.pitches[0] || {}).id;
  let defStart = Math.ceil(now.h * 2) / 2;
  if (defStart < OPEN_HOUR || defStart > CLOSE_HOUR - 1) defStart = 21;
  const ns = S.settings.nightStart;
  const f = edit ? {
    teamName: team(edit.teamId)?.name || '', phone: team(edit.teamId)?.phone || '',
    pitchId: edit.pitchId, date: edit.date, start: edit.start, dur: edit.dur,
    price: edit.price, deposit: edit.deposit, paid: edit.paid, notes: edit.notes || '', weekly: false
  } : {
    teamName: o.teamId ? team(o.teamId).name : '', phone: o.teamId ? team(o.teamId).phone : '',
    pitchId: o.pitchId || firstOpen, date: o.date || now.key, start: o.start ?? defStart, dur: 1,
    price: 0, deposit: 0, paid: 0, notes: '', weekly: false
  };
  let priceTouched = edit ? edit.price !== priceFor(pitch(edit.pitchId), edit.start, edit.dur, ns) : false;
  if (!edit) f.price = priceFor(pitch(f.pitchId), f.start, f.dur, ns);

  const startOpts = [];
  for (let h = OPEN_HOUR; h <= CLOSE_HOUR - 1; h += 0.5) startOpts.push(h);
  const html = `
  <form id="bf" autocomplete="off" novalidate>
    <label class="field"><span class="l">اسم الفريق</span>
      <input class="input" name="team" list="teamList" placeholder="مثلاً: شباب الحسينية" value="${esc(f.teamName)}" required>
      <datalist id="teamList">${S.teams.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist>
      <div class="hint" id="teamHint"></div>
    </label>
    <label class="field"><span class="l">موبايل الكابتن</span>
      <input class="input ltr" name="phone" type="tel" inputmode="tel" placeholder="07xx xxx xxxx" value="${esc(f.phone)}">
    </label>
    <div class="field"><span class="l">الملعب</span>
      <div class="seg" id="pitchSeg">${S.pitches.map(p => `<button type="button" data-action="s:pitch" data-id="${p.id}" class="${p.id === f.pitchId ? 'on' : ''}" ${p.status !== 'open' ? 'disabled' : ''}>${esc(p.name)}<small>${p.status !== 'open' ? 'صيانة' : esc(p.type)}</small></button>`).join('')}</div>
    </div>
    <div class="two">
      <label class="field"><span class="l">التاريخ</span><input class="input" type="date" name="date" value="${f.date}"></label>
      <label class="field"><span class="l">وقت البدء</span><select class="input" name="start">${startOpts.map(h => `<option value="${h}" ${h === f.start ? 'selected' : ''}>${fmtTime(h)}</option>`).join('')}</select></label>
    </div>
    <div class="field"><span class="l">المدة</span>
      <div class="seg" id="durSeg">${[1, 1.5, 2].map(d => `<button type="button" data-action="s:dur" data-d="${d}" class="${d === f.dur ? 'on' : ''}">${durLabel(d)}</button>`).join('')}</div>
    </div>
    <div id="conflictBox"></div>
    <label class="field"><span class="l">السعر</span>
      <div class="money-in"><input class="input" name="price" inputmode="numeric" value="${fmtNum(f.price)}"><em>د.ع</em></div>
      <div class="hint" id="priceHint"></div>
    </label>
    <div class="two">
      <label class="field"><span class="l">العربون</span><div class="money-in"><input class="input" name="deposit" inputmode="numeric" value="${fmtNum(f.deposit)}"><em>د.ع</em></div></label>
      <label class="field"><span class="l">المدفوع</span><div class="money-in"><input class="input" name="paid" inputmode="numeric" value="${fmtNum(f.paid)}"><em>د.ع</em></div></label>
    </div>
    <div class="row between" style="margin:-6px 2px 14px"><span id="remLine" class="muted" style="font-size:13.5px"></span><button type="button" class="link-btn" data-action="s:fullpay">دفع كامل ✓</button></div>
    <label class="field"><span class="l">ملاحظات</span><textarea class="input" name="notes" rows="2" placeholder="اختياري — مثلاً: يريدون كرات جديدة">${esc(f.notes)}</textarea></label>
    ${edit ? '' : `<label class="switch-row"><span><b>حجز ثابت أسبوعي 🔁</b><small id="weeklyHint"></small></span><span class="switch"><input type="checkbox" name="weekly"><i></i></span></label>`}
    <div class="sticky-actions"><button class="btn" type="submit" id="saveBtn">${ICON.check} ${edit ? 'احفظ التعديل' : 'احفظ الحجز'}</button></div>
  </form>`;

  const actions = {
    pitch: el => { f.pitchId = el.dataset.id; refresh(); },
    dur: el => { f.dur = +el.dataset.d; refresh(); },
    fullpay: () => { f.paid = Math.max(0, f.price - f.deposit); $('#bf [name=paid]').value = fmtNum(f.paid); refresh(); },
    alt: el => {
      if (el.dataset.p) f.pitchId = el.dataset.p;
      if (el.dataset.h) { f.start = +el.dataset.h; $('#bf [name=start]').value = String(f.start); }
      refresh(); toast('تم التغيير ✓');
    }
  };

  function problem() {
    const p = pitch(f.pitchId);
    if (!p) return { msg: 'اختار ملعب.' };
    if (p.status !== 'open') return { msg: `<b>ملعب ${esc(p.name)} بالصيانة</b> — اختار ملعب ثاني.` };
    if (f.start + f.dur > CLOSE_HOUR) return { msg: `الملعب يسد الساعة <b>${fmtTime(CLOSE_HOUR)}</b> — قلّل المدة أو بكّر الوقت.` };
    const c = findConflict(f, edit && edit.id);
    if (c) {
      const t = team(c.teamId);
      const alts = S.pitches.filter(x => x.id !== f.pitchId && x.status === 'open' && !findConflict({ ...f, pitchId: x.id }, edit && edit.id));
      let altTime = null;
      for (let h = OPEN_HOUR; h + f.dur <= CLOSE_HOUR; h += 0.5) {
        if (!findConflict({ ...f, start: h }, edit && edit.id) && (altTime === null || Math.abs(h - f.start) < Math.abs(altTime - f.start))) altTime = h;
      }
      return {
        conflict: true,
        msg: `⚠️ <b>هذا الوقت محجوز!</b><br>ملعب ${esc(p.name)} محجوز لـ <b>${esc(t ? t.name : '')}</b> من ${fmtTime(c.start)} إلى ${fmtTime(c.start + c.dur)}.`,
        alts: alts.map(x => `<button type="button" data-action="s:alt" data-p="${x.id}">ملعب ${esc(x.name)} فارغ</button>`).join('') +
          (altTime !== null ? `<button type="button" data-action="s:alt" data-h="${altTime}">${fmtTime(altTime)} بنفس الملعب</button>` : '')
      };
    }
    return null;
  }

  function refresh() {
    const form = $('#bf'); if (!form) return;
    $$('#pitchSeg button').forEach(b => b.classList.toggle('on', b.dataset.id === f.pitchId));
    $$('#durSeg button').forEach(b => b.classList.toggle('on', +b.dataset.d === f.dur));
    const auto = priceFor(pitch(f.pitchId), f.start, f.dur, ns);
    if (!priceTouched) { f.price = auto; form.price.value = fmtNum(f.price); }
    $('#priceHint').innerHTML = priceTouched && f.price !== auto
      ? `سعر معدّل يدوياً · السعر الأصلي ${moneyT(auto)} <button type="button" class="link-btn" data-action="s:resetPrice">رجّعه</button>`
      : `محسوب تلقائياً من سعر الملعب — تگدر تغيّره`;
    const rem = Math.max(0, f.price - f.deposit - f.paid);
    $('#remLine').innerHTML = rem > 0 ? `الباقي: <b style="color:var(--unpaid)">${money(rem)}</b>` : `<b style="color:var(--paid)">✓ مدفوع بالكامل</b>`;
    const pr = problem();
    $('#conflictBox').innerHTML = pr ? `<div class="alert err">${pr.msg}${pr.alts ? `<div class="alts">${pr.alts}</div>` : ''}</div>` : '';
    const wh = $('#weeklyHint');
    if (wh) wh.textContent = `يتكرر كل ${DAYS[parseKey(f.date).getDay()]} ${fmtTime(f.start)} لمدة 8 أسابيع`;
    const tn = f.teamName.trim();
    const ex = tn && S.teams.find(t => t.name === tn);
    $('#teamHint').innerHTML = !tn ? '' : ex
      ? `زبون قديم ✓ ${teamBadges(teamStats()[ex.id])}`
      : `فريق جديد — راح ينضاف للزبائن تلقائياً`;
  }
  actions.resetPrice = () => { priceTouched = false; refresh(); };

  openSheet(edit ? 'تعديل الحجز' : 'حجز جديد', html, actions, body => {
    const form = $('#bf', body);
    const moneyFields = ['price', 'deposit', 'paid'];
    form.addEventListener('input', e => {
      const n = e.target.name;
      if (moneyFields.includes(n)) {
        const v = parseMoney(e.target.value);
        f[n] = v; e.target.value = v ? fmtNum(v) : '';
        if (n === 'price') priceTouched = true;
      } else if (n === 'team') {
        f.teamName = e.target.value;
        const ex = S.teams.find(t => t.name === f.teamName.trim());
        if (ex && ex.phone && !form.phone.value) { form.phone.value = ex.phone; f.phone = ex.phone; }
      } else if (n === 'phone') f.phone = e.target.value;
      else if (n === 'notes') f.notes = e.target.value;
      refresh();
    });
    form.addEventListener('change', e => {
      const n = e.target.name;
      if (n === 'date' && e.target.value) f.date = e.target.value;
      if (n === 'start') f.start = +e.target.value;
      if (n === 'weekly') f.weekly = e.target.checked;
      refresh();
    });
    form.addEventListener('submit', e => { e.preventDefault(); submit(); });
    refresh();
    if (!f.teamName) setTimeout(() => form.team.focus({ preventScroll: true }), 300);
  });

  function fail(msg, field) {
    const box = $('#conflictBox');
    if (msg) box.innerHTML = `<div class="alert err">${msg}</div>`;
    box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
    (field ? $(`#bf [name=${field}]`) : box).scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (field) $(`#bf [name=${field}]`).focus({ preventScroll: true });
  }

  function submit() {
    const name = f.teamName.trim().replace(/\s+/g, ' ');
    if (!name) return fail('اكتب اسم الفريق.', 'team');
    const phone = normPhone(f.phone);
    if (phone && !phoneOk(phone)) return fail('رقم الموبايل لازم يكون 11 رقم ويبدي بـ 07', 'phone');
    const pr = problem();
    if (pr) return fail(null);
    if (f.deposit + f.paid > f.price && f.price > 0) return fail('المبلغ المدفوع أكثر من السعر.', 'paid');

    let t = S.teams.find(x => x.name === name);
    if (!t) { t = { id: nid('t'), name, phone }; S.teams.push(t); }
    else if (phone && t.phone !== phone) { t.phone = phone; delete t.demo; }

    const base = { teamId: t.id, pitchId: f.pitchId, start: f.start, dur: f.dur, price: f.price, deposit: f.deposit, paid: f.paid, notes: f.notes.trim() };
    if (edit) {
      Object.assign(edit, base, { date: f.date });
      save(); ui.flash = edit.id; closeSheet(); render(); toast('تم حفظ التعديل ✓');
      return;
    }
    let made = 0, skipped = 0, first = null;
    const sid = f.weekly ? nid('s') : null;
    const weeks = f.weekly ? 8 : 1;
    for (let w = 0; w < weeks; w++) {
      const date = addDays(f.date, w * 7);
      if (w > 0 && findConflict({ ...base, date })) { skipped++; continue; }
      // Only the first booking carries the payment; later weeks start unpaid.
      const b = { id: nid('b'), ...base, date, status: 'active', seriesId: sid, createdAt: Date.now() };
      if (w > 0) { b.deposit = 0; b.paid = 0; }
      S.bookings.push(b); made++; if (!first) first = b;
    }
    save();
    ui.flash = first.id;
    if (ui.tab === 'schedule') ui.date = f.date;
    closeSheet(); render();
    toast(f.weekly ? `تم حجز ${made} أسابيع ✓${skipped ? ` (${skipped} محجوزة مسبقاً)` : ''}` : `تم الحجز ✓ ${t.name} · ${fmtTime(f.start)}`);
  }
}

function openBooking(id) {
  const b = S.bookings.find(x => x.id === id); if (!b) return;
  const t = team(b.teamId), st = dispState(b), rem = remOf(b);
  const started = bStart(b) <= Date.now();
  const stats = teamStats()[t.id];
  const html = `
    <div class="big-rem ${st}">
      ${st === 'noshow' ? `<b>ما حضر ❌</b><span>الفريق ما إجه على الموعد</span>`
      : rem > 0 ? `<b>${money(rem)}</b><span>${st === 'booked' ? 'المبلغ المطلوب · ما واصل شي بعد' : 'الباقي على الفريق'}${st === 'partial' ? ` · واصل ${moneyT(paidOf(b))}` : ''}</span>`
        : `<b>مدفوع بالكامل ✓</b><span>${moneyT(paidOf(b))}</span>`}
    </div>
    <dl class="kv">
      <div><dt>الفريق</dt><dd><button class="link-btn" data-action="s:team" style="font-size:15px">${esc(t.name)}</button></dd></div>
      <div><dt>الملعب</dt><dd>${pitchName(b.pitchId)}</dd></div>
      <div><dt>اليوم</dt><dd>${niceDate(b.date)}</dd></div>
      <div><dt>الوقت</dt><dd>${fmtRange(b)} <span class="faint" style="font-weight:500">(${durLabel(b.dur)})</span></dd></div>
      <div><dt>السعر</dt><dd>${money(b.price)}</dd></div>
      <div><dt>العربون</dt><dd>${money(b.deposit)}</dd></div>
      <div><dt>المدفوع</dt><dd>${money(b.paid)}</dd></div>
      <div><dt>موبايل الكابتن</dt><dd>${phoneCell(t)}</dd></div>
      ${b.seriesId ? `<div><dt>النوع</dt><dd><span class="pill lime">🔁 حجز ثابت أسبوعي</span></dd></div>` : ''}
      ${stats.noshow ? `<div><dt>ملاحظة</dt><dd><span class="pill unpaid">ما حضر ${stats.noshow} مرات قبل</span></dd></div>` : ''}
      ${b.notes ? `<div><dt>ملاحظات</dt><dd style="font-weight:500">${esc(b.notes)}</dd></div>` : ''}
    </dl>
    <div class="btn-grid">
      ${rem > 0 && b.status === 'active' ? `<button class="btn lime full" data-action="s:pay">${ICON.check} تم الدفع · ${money(rem)}</button>` : ''}
      ${t.phone ? `<a class="btn wa full" href="${waLink(t, reminderText(b))}" target="_blank" rel="noopener">${ICON.wa} ${started && rem > 0 ? 'مطالبة بالباقي بالواتساب' : 'تذكير بالواتساب'}</a>${t.demo ? '<p class="hint full" style="text-align:center;margin:0 0 4px">رقم تجريبي: الواتساب يفتح والرسالة جاهزة، وانت تختار لمن ترسلها</p>' : ''}`
      : `<button class="btn wa full" data-action="s:edit">${ICON.wa} ضيف رقم حتى ترسل تذكير</button>`}
      <button class="btn soft" data-action="s:edit">${ICON.edit} تعديل</button>
      <button class="btn danger" data-action="s:cancel">${ICON.x} إلغاء</button>
      ${started && b.status === 'active' ? `<button class="btn soft full" data-action="s:noshow">ما حضر 🚫</button>` : ''}
      ${b.status === 'noshow' ? `<button class="btn soft full" data-action="s:unnoshow">رجّعه حاضر ↩</button>` : ''}
    </div>`;
  openSheet(`حجز ${t.name}`, html, {
    team: () => openTeam(t.id),
    pay: () => {
      const amt = remOf(b);
      b.paid = Math.max(0, b.price - b.deposit); save(); render();
      toast(`تم تسجيل ${moneyT(amt)} من ${t.name} ✓`); openBooking(id);
    },
    edit: () => openBookingForm({ id }),
    noshow: () => { b.status = 'noshow'; save(); render(); toast(`تم تسجيل ${t.name}: ما حضر`); openBooking(id); },
    unnoshow: () => { b.status = 'active'; save(); render(); toast('رجع الحجز طبيعي ✓'); openBooking(id); },
    cancel: () => {
      const future = b.seriesId ? S.bookings.filter(x => x.seriesId === b.seriesId && x.status !== 'cancelled' && bStart(x) >= bStart(b)) : [];
      confirmSheet({
        title: 'إلغاء الحجز',
        text: `متأكد تريد تلغي حجز <b>${esc(t.name)}</b> ${niceDate(b.date)} الساعة ${fmtTime(b.start)}؟ الوقت راح يرجع فارغ.`,
        ok: future.length > 1 ? 'إلغاء هذا الحجز بس' : 'إي، ألغِ الحجز', danger: true,
        extra: future.length > 1 ? { label: `إلغاء الثابت كله (${future.length} حجوزات جاية)`, onOk: () => { future.forEach(x => x.status = 'cancelled'); done(`تم إلغاء ${future.length} حجوزات`); } } : null,
        onOk: () => { b.status = 'cancelled'; done('تم إلغاء الحجز'); },
        onCancel: () => openBooking(id)
      });
      function done(msg) { save(); closeSheet(); render(); toast(msg); }
    }
  });
}

/* ============================== Sheets: teams ============================== */
function openTeam(id) {
  const t = team(id); if (!t) return;
  const s = teamStats()[id];
  const bs = live().filter(b => b.teamId === id).sort((a, b) => bStart(b) - bStart(a));
  const owed = owedList().filter(b => b.teamId === id);
  const upcoming = bs.filter(b => bStart(b) > Date.now() && b.status === 'active').reverse();
  const html = `
    <div class="row" style="margin-bottom:14px">${avatar(t)}<div class="grow" style="min-width:0"><b style="font-size:17px">${esc(t.name)}</b><div class="badges" style="margin-top:3px">${teamBadges(s) || '<span class="pill gray">زبون</span>'}</div></div></div>
    <div class="kpis" style="margin-bottom:14px">
      <div class="kpi"><span class="lbl">الحجوزات</span><div class="val num">${s.count}</div><div class="sub">${s.last ? 'آخر مرة: ' + (relDay(s.last) || fullDate(s.last)) : '—'}</div></div>
      <div class="kpi"><span class="lbl">مجموع المدفوع</span><div class="val" style="font-size:17px">${money(s.paid)}</div></div>
      <div class="kpi ${s.rem ? 'warn' : ''}" style="grid-column:1/-1"><span class="lbl">الباقي عليهم</span><div class="val" style="${s.rem ? '' : 'color:var(--paid)'}">${s.rem ? money(s.rem) : 'ماكو باقي ✓'}</div></div>
    </div>
    <dl class="kv"><div><dt>موبايل الكابتن</dt><dd>${phoneCell(t)}</dd></div></dl>
    <div class="btn-grid" style="margin-bottom:6px">
      ${s.rem ? `<button class="btn lime full" data-action="s:payall">${ICON.check} سدّد كل الباقي (${money(s.rem)})</button>` : ''}
      <button class="btn" data-action="s:book">${ICON.plus} حجز جديد</button>
      ${t.phone ? `<a class="btn wa" href="${waLink(t, `السلام عليكم كابتن ${t.name} 👋\nهنا ${S.settings.venue} ⚽\n`)}" target="_blank" rel="noopener">${ICON.wa} واتساب</a>` : `<button class="btn soft" data-action="s:edit">ضيف رقم</button>`}
      <button class="btn soft full" data-action="s:edit">${ICON.edit} تعديل الاسم والرقم</button>
    </div>
    ${upcoming.length ? `<h3 class="sec">الحجوزات الجاية</h3><div class="list">${upcoming.slice(0, 5).map(b => bookingItem(b, { showDate: true })).join('')}</div>` : ''}
    <h3 class="sec">آخر الحجوزات</h3>
    <div class="list">${bs.filter(b => bStart(b) <= Date.now()).slice(0, 8).map(b => bookingItem(b, { showDate: true })).join('') || '<div class="empty">ماكو حجوزات بعد</div>'}</div>`;
  openSheet(t.name, html, {
    book: () => openBookingForm({ teamId: id }),
    edit: () => openTeamForm(id),
    payall: () => {
      owed.forEach(b => { b.paid = Math.max(0, b.price - b.deposit); });
      save(); render(); toast(`تم تسديد ${moneyT(s.rem)} ✓`); openTeam(id);
    }
  });
}
function openTeamForm(id) {
  const t = id ? team(id) : null;
  const html = `<form id="tf" novalidate>
    <label class="field"><span class="l">اسم الفريق</span><input class="input" name="name" value="${esc(t ? t.name : '')}" placeholder="مثلاً: نجوم حي العباس"></label>
    <label class="field"><span class="l">موبايل الكابتن</span><input class="input ltr" name="phone" type="tel" inputmode="tel" value="${esc(t ? t.phone : '')}" placeholder="07xx xxx xxxx"></label>
    <div id="tfErr"></div>
    <button class="btn" type="submit">${ICON.check} احفظ</button>
  </form>`;
  openSheet(t ? 'تعديل الفريق' : 'فريق جديد', html, {}, body => {
    const form = $('#tf', body);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = form.name.value.trim().replace(/\s+/g, ' ');
      const phone = normPhone(form.phone.value);
      const err = m => { $('#tfErr').innerHTML = `<div class="alert err shake">${m}</div>`; };
      if (!name) return err('اكتب اسم الفريق.');
      if (phone && !phoneOk(phone)) return err('رقم الموبايل لازم يكون 11 رقم ويبدي بـ 07');
      if (S.teams.some(x => x.name === name && x.id !== id)) return err('هذا الاسم موجود من قبل.');
      if (t) { if (phone !== t.phone) delete t.demo; t.name = name; t.phone = phone; }
      else S.teams.push({ id: nid('t'), name, phone });
      save(); render();
      if (t) { openTeam(t.id); toast('تم الحفظ ✓'); } else { closeSheet(); toast(`انضاف ${name} ✓`); }
    });
    if (!t) setTimeout(() => form.name.focus({ preventScroll: true }), 300);
  });
}

/* ============================== Sheets: finance ============================== */
function openExpenseForm() {
  const f = { cat: 'electricity' };
  const html = `<form id="ef" novalidate>
    <div class="field"><span class="l">النوع</span><div class="seg" id="catSeg">${Object.entries(EXP_CATS).map(([k, c]) => `<button type="button" data-action="s:cat" data-k="${k}" class="${k === f.cat ? 'on' : ''}" style="flex-basis:30%">${c.i} ${c.l}</button>`).join('')}</div></div>
    <label class="field"><span class="l">المبلغ</span><div class="money-in"><input class="input" name="amount" inputmode="numeric" placeholder="0"><em>د.ع</em></div></label>
    <label class="field"><span class="l">التاريخ</span><input class="input" type="date" name="date" value="${todayKey()}"></label>
    <label class="field"><span class="l">ملاحظة</span><input class="input" name="note" placeholder="اختياري — مثلاً: اشتراك المولدة"></label>
    <div id="efErr"></div>
    <button class="btn" type="submit">${ICON.check} احفظ المصروف</button>
  </form>`;
  openSheet('مصروف جديد', html, {
    cat: el => { f.cat = el.dataset.k; $$('#catSeg button').forEach(b => b.classList.toggle('on', b.dataset.k === f.cat)); }
  }, body => {
    const form = $('#ef', body);
    form.amount.addEventListener('input', () => { const v = parseMoney(form.amount.value); form.amount.value = v ? fmtNum(v) : ''; });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const amount = parseMoney(form.amount.value);
      if (!amount) { $('#efErr').innerHTML = '<div class="alert err shake">اكتب المبلغ.</div>'; form.amount.focus(); return; }
      S.expenses.push({ id: nid('e'), date: form.date.value || todayKey(), cat: f.cat, amount, note: form.note.value.trim() });
      save(); closeSheet(); render(); toast(`انضاف مصروف ${moneyT(amount)} ✓`);
    });
  });
}
function openExpense(id) {
  const e = S.expenses.find(x => x.id === id); if (!e) return;
  const c = EXP_CATS[e.cat] || EXP_CATS.other;
  openSheet(`${c.i} ${c.l}`, `
    <dl class="kv">
      <div><dt>المبلغ</dt><dd style="color:var(--unpaid)">${money(e.amount)}</dd></div>
      <div><dt>التاريخ</dt><dd>${niceDate(e.date)}</dd></div>
      ${e.note ? `<div><dt>ملاحظة</dt><dd style="font-weight:500">${esc(e.note)}</dd></div>` : ''}
    </dl>
    <button class="btn danger" data-action="s:del">${ICON.x} حذف المصروف</button>`, {
    del: () => confirmSheet({
      title: 'حذف المصروف', text: `تريد تحذف مصروف ${c.l} (${moneyT(e.amount)})؟`, ok: 'إي، احذفه', danger: true,
      onOk: () => { S.expenses = S.expenses.filter(x => x.id !== id); save(); closeSheet(); render(); toast('انحذف المصروف'); },
      onCancel: () => openExpense(id)
    })
  });
}

/* ============================== Sheets: pitches & settings ============================== */
const PITCH_TYPES = ['خماسي مسقف', 'خماسي عشب', 'سباعي عشب'];
function openPitchForm(id) {
  const p = id ? pitch(id) : null;
  const f = p ? { ...p } : { name: '', type: 'خماسي عشب', dayPrice: 20000, nightPrice: 20000, status: 'open' };
  const html = `<form id="pf" novalidate>
    <label class="field"><span class="l">اسم الملعب</span><input class="input" name="name" value="${esc(f.name)}" placeholder="مثلاً: الجديد"></label>
    <div class="field"><span class="l">النوع</span><div class="seg" id="typeSeg">${PITCH_TYPES.map(t => `<button type="button" data-action="s:type" data-t="${t}" class="${t === f.type ? 'on' : ''}">${t}</button>`).join('')}</div></div>
    <div class="two">
      <label class="field"><span class="l">سعر الساعة (نهار)</span><div class="money-in"><input class="input" name="dayPrice" inputmode="numeric" value="${fmtNum(f.dayPrice)}"><em>د.ع</em></div></label>
      <label class="field"><span class="l">سعر الساعة (ليل)</span><div class="money-in"><input class="input" name="nightPrice" inputmode="numeric" value="${fmtNum(f.nightPrice)}"><em>د.ع</em></div></label>
    </div>
    <p class="hint" style="margin:-6px 2px 14px">سعر الليل يبدي من الساعة ${fmtTime(S.settings.nightStart)} (تغيّره من الإعدادات). إذا نفس السعر خليهم متساويين.</p>
    <div class="field"><span class="l">الحالة</span><div class="seg" id="stSeg">
      <button type="button" data-action="s:st" data-s="open" class="${f.status === 'open' ? 'on' : ''}">✅ مفتوح</button>
      <button type="button" data-action="s:st" data-s="maintenance" class="${f.status !== 'open' ? 'on' : ''}">🔧 صيانة</button>
    </div></div>
    <div id="pfErr"></div>
    <button class="btn" type="submit">${ICON.check} احفظ الملعب</button>
  </form>`;
  openSheet(p ? `تعديل ملعب ${p.name}` : 'ملعب جديد', html, {
    type: el => { f.type = el.dataset.t; $$('#typeSeg button').forEach(b => b.classList.toggle('on', b.dataset.t === f.type)); },
    st: el => { f.status = el.dataset.s; $$('#stSeg button').forEach(b => b.classList.toggle('on', b.dataset.s === f.status)); }
  }, body => {
    const form = $('#pf', body);
    ['dayPrice', 'nightPrice'].forEach(n => form[n].addEventListener('input', () => { const v = parseMoney(form[n].value); form[n].value = v ? fmtNum(v) : ''; }));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const name = form.name.value.trim().replace(/^ملعب\s+/, '');
      const dayPrice = parseMoney(form.dayPrice.value), nightPrice = parseMoney(form.nightPrice.value);
      if (!name) { $('#pfErr').innerHTML = '<div class="alert err shake">اكتب اسم الملعب.</div>'; return; }
      if (!dayPrice || !nightPrice) { $('#pfErr').innerHTML = '<div class="alert err shake">اكتب سعر الساعة.</div>'; return; }
      const data = { name, type: f.type, dayPrice, nightPrice, status: f.status };
      if (p) Object.assign(p, data); else S.pitches.push({ id: nid('p'), ...data });
      save(); closeSheet(); render(); toast('تم حفظ الملعب ✓');
    });
  });
}
function openSettings() {
  const s = S.settings;
  const hours = []; for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) hours.push(h);
  const html = `<form id="sf" novalidate>
    <label class="field"><span class="l">اسم الملعب (يطلع فوق)</span><input class="input" name="venue" value="${esc(s.venue)}" maxlength="40"></label>
    <label class="field"><span class="l">اسم صاحب الملعب</span><input class="input" name="owner" value="${esc(s.owner)}" maxlength="30" placeholder="مثلاً: أبو حسين"></label>
    <label class="field"><span class="l">سعر الليل يبدي من الساعة</span><select class="input" name="nightStart">${hours.map(h => `<option value="${h}" ${h === s.nightStart ? 'selected' : ''}>${fmtTime(h)}</option>`).join('')}</select></label>
    <button class="btn" type="submit">${ICON.check} احفظ</button>
  </form>
  <h3 class="sec">العرض التجريبي</h3>
  <div class="alert info">هذي نسخة تجريبية. كل التغييرات محفوظة على هذا الموبايل بس، وماكو أي بيانات حقيقية.</div>
  <div class="stack">
    <button class="btn danger" data-action="s:reset">↺ إعادة ضبط البيانات التجريبية</button>
    <button class="btn soft" data-action="s:welcome">عرض شاشة الترحيب</button>
  </div>
  <p class="faint" style="text-align:center;font-size:12px;margin-top:16px">ملعبي · نسخة تجريبية 1.0</p>`;
  openSheet('الإعدادات', html, {
    reset: () => confirmSheet({
      title: 'إعادة ضبط البيانات',
      text: 'راح ترجع كل الحجوزات والفرق والمصاريف للبيانات التجريبية الأصلية، وتنمسح أي تغييرات سويتها. تكمل؟',
      ok: 'إي، رجّع البيانات', danger: true,
      onOk: () => {
        S = seedData(); save();
        Object.assign(ui, { tab: 'home', date: null, fin: 'week', finSel: null, tf: 'all', tq: '' });
        closeSheet(); render(true); window.scrollTo(0, 0); showWelcome(); toast('رجعت البيانات التجريبية ✓');
      },
      onCancel: () => openSettings()
    }),
    welcome: () => { closeSheet(); showWelcome(); }
  }, body => {
    const form = $('#sf', body);
    form.addEventListener('submit', e => {
      e.preventDefault();
      s.venue = form.venue.value.trim() || 'ملعبي';
      s.owner = form.owner.value.trim();
      s.nightStart = +form.nightStart.value;
      save(); closeSheet(); render(); toast('تم حفظ الإعدادات ✓');
    });
  });
}

/* ============================== Welcome ============================== */
function showWelcome() {
  const w = $('#welcome');
  w.innerHTML = `
    <div class="w-lines"></div>
    <div class="w-top">
      <div class="w-logo"></div>
      <h1>ملعبي</h1>
      <p>إدارة ملعبك من موبايلك</p>
    </div>
    <ul class="w-feats">
      <li><span>🗓️</span>كل الحجوزات بمكان واحد وبلا تضارب</li>
      <li><span>💵</span>تعرف دخلك والباقي على الفرق يومياً</li>
      <li><span>💬</span>تذكير الفرق بالواتساب بضغطة وحدة</li>
    </ul>
    <div class="w-go">
      <button class="cta" data-action="start">جرّب الآن ${ICON.left}</button>
      <small>${esc(S.settings.venue)} · نسخة تجريبية</small>
    </div>`;
  w.classList.remove('out'); w.hidden = false;
}

/* ============================== Actions ============================== */
const ACTIONS = {
  'settings': () => openSettings(),
  'close-sheet': () => closeSheet(),
  'new-booking': () => openBookingForm(ui.tab === 'schedule' && ui.date ? { date: ui.date } : {}),
  'quick-book': el => openBookingForm({ pitchId: el.dataset.p, start: +el.dataset.h }),
  'open-booking': el => openBooking(el.dataset.id),
  'open-team': el => openTeam(el.dataset.id),
  'new-team': () => openTeamForm(),
  'team-filter': el => { ui.tf = el.dataset.f; render(); },
  'slot': el => {
    const p = pitch(el.dataset.p);
    if (p.status !== 'open') return toast(`ملعب ${p.name} بالصيانة`);
    openBookingForm({ date: ui.date || todayKey(), start: +el.dataset.h, pitchId: p.id });
  },
  'set-date': el => { ui.date = el.dataset.date; render(); },
  'shift-date': el => { ui.date = addDays(ui.date || todayKey(), +el.dataset.n); render(); },
  'go-owed': () => { ui.tab = 'finance'; render(true); setTimeout(() => $('#owed')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); },
  'fin': el => { ui.fin = el.dataset.k; ui.finSel = null; render(); },
  'bar': el => { ui.finSel = el.dataset.k; render(); },
  'quick-pay': el => {
    const b = S.bookings.find(x => x.id === el.dataset.id); if (!b) return;
    const amt = remOf(b); b.paid = Math.max(0, b.price - b.deposit); save(); render();
    toast(`تم تسجيل ${moneyT(amt)} من ${team(b.teamId).name} ✓`);
  },
  'new-expense': () => openExpenseForm(),
  'open-expense': el => openExpense(el.dataset.id),
  'new-pitch': () => openPitchForm(),
  'edit-pitch': el => openPitchForm(el.dataset.id),
  'pitch-schedule': () => { ui.date = todayKey(); go('schedule'); },
  'toggle-pitch': el => {
    const p = pitch(el.dataset.id);
    p.status = el.checked ? 'open' : 'maintenance';
    save(); render();
    const upcoming = live().filter(b => b.pitchId === p.id && b.status === 'active' && bStart(b) > Date.now()).length;
    toast(p.status === 'open' ? `ملعب ${p.name} رجع مفتوح ✓` : `ملعب ${p.name} صار بالصيانة${upcoming ? ` · انتبه عنده ${upcoming} حجز جاي` : ''}`);
  },
  'start': () => {
    S.settings.welcomed = true; save();
    const w = $('#welcome'); w.classList.add('out');
    setTimeout(() => { w.hidden = true; w.classList.remove('out'); }, 340);
  }
};

document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab],[data-action]');
  if (!t) return;
  if (t.dataset.tab) { if (sheetOpen) closeSheet(); go(t.dataset.tab); return; }
  const a = t.dataset.action;
  if (t.matches('input[type=checkbox]')) return; // handled on change
  if (a.startsWith('s:')) { const fn = sheetActions[a.slice(2)]; if (fn) { e.preventDefault(); fn(t, e); } return; }
  const fn = ACTIONS[a]; if (fn) fn(t, e);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'datePick' && t.value) { ui.date = t.value; render(); }
  if (t.matches('input[type=checkbox][data-action]')) { const fn = ACTIONS[t.dataset.action]; if (fn) fn(t, e); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen) closeSheet(); });

/* ============================== Live clock ============================== */
setInterval(() => {
  const nowMs = Date.now();
  $$('[data-cd]').forEach(el => { el.textContent = fmtLeft(+el.dataset.cd - nowMs); });
  $$('[data-prog]').forEach(el => { const [s, e] = el.dataset.prog.split(',').map(Number); el.style.width = Math.min(100, (nowMs - s) / (e - s) * 100) + '%'; });
  if (ui.tab === 'home' && computeHomeSig() !== homeSig && !document.activeElement?.matches('input,textarea,select')) render();
  if (ui.tab === 'schedule') {
    const line = $('.now-line'); const now = bizNow();
    if (line && (ui.date || now.key) === now.key) line.style.top = (now.h - OPEN_HOUR) * HOUR_H + 'px';
  }
}, 1000);

/* ============================== Icons ============================== */
const ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/></svg>',
  cash: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/></svg>',
  pie: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9h-9Z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15Z"/></svg>',
  alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M7 17 17 7M9 7h8v8"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M17 7 7 17M15 17H7V9"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  wa: '<svg viewBox="0 0 24 24" style="fill:currentColor;stroke:none"><path d="M12 2.2a9.7 9.7 0 0 0-8.4 14.6L2.3 21.7l5-1.3A9.7 9.7 0 1 0 12 2.2Zm0 17.7a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.9Zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 5 5 0 0 0 1 2.6 11.3 11.3 0 0 0 4.3 3.8c1.6.7 2.3.7 3.1.6.5-.1 1.4-.6 1.6-1.2.2-.6.2-1.1.1-1.2l-.6-.3Z"/></svg>'
};

/* ============================== Boot ============================== */
load();
render(true);
if (!S.settings.welcomed) showWelcome();
