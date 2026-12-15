// ملعبي — shared helpers and demo sample-data generator.
// All sample dates are relative to "today", so the demo always looks current.
'use strict';

const STORE_KEY = 'mal3abi:v1';
const STORE_VERSION = 1;
const OPEN_HOUR = 17;   // 5:00 PM
const CLOSE_HOUR = 26;  // 2:00 AM (next calendar day)
const DAY_CUTOFF = 5;   // before 5 AM still belongs to the previous "business day"

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAYS_SHORT = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];

const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
const diffDays = (a, b) => Math.round((parseKey(a) - parseKey(b)) / 864e5);

/** Business "now": the date key of the current operating day and the hour within it (can be >24). */
function bizNow() {
  const n = new Date();
  let h = n.getHours() + n.getMinutes() / 60 + n.getSeconds() / 3600;
  const d = new Date(n);
  if (n.getHours() < DAY_CUTOFF) { d.setDate(d.getDate() - 1); h += 24; }
  return { key: keyOf(d), h };
}
const todayKey = () => bizNow().key;

const bStart = b => parseKey(b.date).getTime() + b.start * 3600e3;
const bEnd = b => bStart(b) + b.dur * 3600e3;

function priceFor(pitch, start, dur, nightStart) {
  if (!pitch) return 0;
  let total = 0;
  for (let t = start; t < start + dur - 1e-9; t += 0.5) {
    total += ((t >= nightStart) ? pitch.nightPrice : pitch.dayPrice) / 2;
  }
  return Math.round(total);
}

// Deterministic RNG so every reset produces the same believable demo.
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const TEAM_NAMES = [
  'شباب الحسينية', 'نجوم حي العباس', 'أسود الغدير', 'صقور حي الحسين', 'شباب حي النقيب',
  'فريق المعلمين', 'نسور سيف سعد', 'أبطال حي الحر', 'شباب باب طويريج', 'الكوثر الرياضي',
  'نجوم البلدية', 'فريق الأطباء', 'شباب حي الإسكان', 'فرسان الملحق', 'موظفي الصحة',
  'شباب حي رمضان', 'أشبال حي العامل', 'نجوم الجمعية', 'الشهداء الرياضي', 'فريق المهندسين',
  'شباب حي النصر', 'الأحرار', 'زعيم حي العسكري', 'طلاب جامعة كربلاء', 'فريق السوق الكبير'
];

const NOTES = ['يريدون كرات جديدة', 'بطولة الحي', 'مباراة ودية', 'جايين 12 لاعب', 'عيد ميلاد الكابتن', 'يدفعون بعد المباراة'];

function seedData() {
  const r = mulberry32(20261216);
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const now = bizNow();
  const today = now.key;
  const nowMs = Date.now();
  let uid = 1;
  const id = p => p + (uid++).toString(36);

  const settings = {
    venue: 'ملاعب نجوم كربلاء',
    owner: 'أبو حسين',
    nightStart: 18,
    welcomed: false
  };

  const pitches = [
    { id: 'p1', name: 'المسقف', type: 'خماسي مسقف', dayPrice: 20000, nightPrice: 20000, status: 'open' },
    { id: 'p2', name: 'العشب', type: 'خماسي عشب', dayPrice: 20000, nightPrice: 20000, status: 'open' },
    { id: 'p3', name: 'الكبير', type: 'سباعي عشب', dayPrice: 20000, nightPrice: 20000, status: 'open' }
  ];

  const prefixes = ['0770', '0771', '0780', '0781', '0750', '0751', '0790', '0772', '0782'];
  const teams = TEAM_NAMES.map((name, i) => ({
    id: 't' + (i + 1),
    name,
    phone: pick(prefixes) + String(Math.floor(r() * 9e6) + 1e6).slice(0, 7),
    demo: true // made-up number: never dial or message it directly
  }));

  const bookings = [];
  const free = (pitchId, date, start, dur) => !bookings.some(b =>
    b.pitchId === pitchId && b.date === date && b.start < start + dur && start < b.start + b.dur);

  function settle(b) {
    const end = bEnd(b), start = bStart(b);
    const x = r();
    if (end <= nowMs && nowMs - end > 4 * 864e5) {   // older games: almost all settled by now
      if (x < 0.955) { b.deposit = r() < 0.4 ? 5000 : 0; b.paid = b.price - b.deposit; }
      else if (x < 0.968) { b.deposit = 5000; b.paid = 0; }
      else if (x < 0.975) { b.deposit = 0; b.paid = 0; }
      else { b.status = 'noshow'; b.deposit = r() < 0.5 ? 5000 : 0; b.paid = 0; }
    } else if (end <= nowMs) {        // recent games
      if (x < 0.74) { b.deposit = r() < 0.4 ? 5000 : 0; b.paid = b.price - b.deposit; }
      else if (x < 0.86) { b.deposit = r() < 0.5 ? 5000 : 10000; b.paid = 0; }
      else if (x < 0.965) { b.deposit = 0; b.paid = 0; }
      else { b.status = 'noshow'; b.deposit = r() < 0.5 ? 5000 : 0; b.paid = 0; }
    } else if (start <= nowMs) {      // playing right now
      if (x < 0.5) { b.deposit = 5000; b.paid = b.price - 5000; } else { b.deposit = 10000; b.paid = 0; }
    } else {                          // upcoming
      if (x < 0.42) { b.deposit = r() < 0.6 ? 5000 : 10000; b.paid = 0; }
      else if (x < 0.5) { b.deposit = 0; b.paid = b.price; }
      else { b.deposit = 0; b.paid = 0; }
    }
  }

  function add(teamIdx, pitchId, date, start, dur, extra) {
    const pitch = pitches.find(p => p.id === pitchId);
    const b = Object.assign({
      id: id('b'), teamId: teams[teamIdx].id, pitchId, date, start, dur,
      price: priceFor(pitch, start, dur, settings.nightStart),
      deposit: 0, paid: 0, notes: '', status: 'active', seriesId: null,
      createdAt: Date.now()
    }, extra || {});
    settle(b);
    bookings.push(b);
    return b;
  }

  // Regular weekly teams (حجز ثابت). dow: 0=Sun … 6=Sat
  const series = [
    { team: 0, pitch: 'p1', dow: 4, start: 21, dur: 1 },
    { team: 1, pitch: 'p3', dow: 5, start: 20, dur: 2 },
    { team: 5, pitch: 'p2', dow: 1, start: 22, dur: 1 },
    { team: 11, pitch: 'p1', dow: 6, start: 19, dur: 1.5 },
    { team: 19, pitch: 'p2', dow: 3, start: 23, dur: 1 },
    { team: 23, pitch: 'p3', dow: 2, start: 20, dur: 1 }
  ];
  series.forEach((s, i) => {
    const sid = 's' + (i + 1);
    for (let d = -35; d <= 56; d++) {
      const k = addDays(today, d);
      if (parseKey(k).getDay() !== s.dow) continue;
      if (free(s.pitch, k, s.start, s.dur)) add(s.team, s.pitch, k, s.start, s.dur, { seriesId: sid });
    }
  });

  // Walk-in / phone bookings.
  const hourDemand = { 17: .3, 18: .45, 19: .62, 20: .78, 21: .85, 22: .85, 23: .7, 24: .5, 25: .28 };
  const pitchFactor = { p1: 1, p2: .92, p3: .68 };
  const favourites = [2, 3, 4, 6, 7, 9, 12, 14, 16, 20, 22];
  for (let d = -35; d <= 7; d++) {
    const k = addDays(today, d);
    const dow = parseKey(k).getDay();
    let dayF = d < 0 ? .88 : d === 0 ? .85 : Math.max(.22, .72 - .08 * d);
    if (dow === 4 || dow === 5) dayF *= 1.12;
    for (const p of pitches) {
      for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
        if (r() > hourDemand[h] * dayF * pitchFactor[p.id]) continue;
        const y = r();
        let dur = y < .78 ? 1 : y < .92 ? 2 : 1.5;
        if (h + dur > CLOSE_HOUR) dur = 1;
        if (!free(p.id, k, h, dur)) { if (free(p.id, k, h, 1)) dur = 1; else continue; }
        const team = r() < .6 ? pick(favourites) : Math.floor(r() * teams.length);
        add(team, p.id, k, h, dur, { notes: r() < .1 ? pick(NOTES) : '' });
        h += Math.ceil(dur) - 1;
      }
    }
  }

  // Guarantee a lively "now" for live demos during opening hours.
  if (now.h >= OPEN_HOUR && now.h < CLOSE_HOUR - 0.25) {
    const h = Math.floor(now.h);
    [['p1', 3], ['p2', 16]].forEach(([pid, t]) => {
      const busy = bookings.some(b => b.pitchId === pid && b.date === today && b.start <= now.h && now.h < b.start + b.dur);
      if (!busy && free(pid, today, h, 1)) add(t, pid, today, h, 1);
    });
  }

  // Expenses.
  const expenses = [];
  const addExp = (date, cat, amount, note) => expenses.push({ id: id('e'), date, cat, amount, note: note || '' });
  for (let d = -35; d <= 0; d++) {
    const k = addDays(today, d);
    const dt = parseKey(k);
    if (dt.getDay() === 6) addExp(k, 'electricity', 175000, 'اشتراك المولدة');
    if (dt.getDate() === 1) {
      addExp(k, 'salaries', 600000, 'راتب العامل أبو زينب');
      addExp(k, 'salaries', 550000, 'راتب العامل مصطفى');
      addExp(k, 'electricity', 90000, 'فاتورة الكهرباء الوطنية');
    }
    if (dt.getDate() === 10 || dt.getDate() === 25) addExp(k, 'water', 25000, 'تنكر ماء');
  }
  addExp(addDays(today, -9), 'maintenance', 60000, 'تبديل شبكة الهدف');
  addExp(addDays(today, -3), 'maintenance', 85000, 'تصليح إنارة الملعب الكبير');
  addExp(addDays(today, -1), 'other', 40000, 'كرتين جداد');

  bookings.sort((a, b) => bStart(a) - bStart(b));
  return { v: STORE_VERSION, settings, pitches, teams, bookings, expenses, seq: uid };
}
