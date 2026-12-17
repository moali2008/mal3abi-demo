// ملعبي — shared helpers and demo sample-data generator.
// All sample dates are relative to "today", so the demo always looks current.
'use strict';

const STORE_KEY = 'mal3abi:v1';
const STORE_VERSION = 3;  // 3: player view, requests, waitlist, rosters, tournament; older saved demo data is reseeded
const OPEN_HOUR = 17;   // 5:00 PM
const CLOSE_HOUR = 26;  // 2:00 AM (next calendar day)
const DAY_CUTOFF = 5;   // before 5 AM still belongs to the previous "business day"
const CONFIRM_LEAD = 2; // a team confirms at least 2 hours before it plays, or the owner may free the time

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

/** Single round-robin pairings (circle method): every team meets every other team once. */
function roundRobin(ids) {
  const a = ids.slice();
  if (a.length % 2) a.push(null);
  const n = a.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const x = a[i], y = a[n - 1 - i];
      if (x && y) pairs.push(r % 2 ? [y, x] : [x, y]);
    }
    rounds.push(pairs);
    a.splice(1, 0, a.pop());
  }
  return rounds;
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

const NOTES = ['يريدون كرات جديدة', 'بطولة الحي', 'مباراة ودية', 'جايين 12 لاعب', 'عيد ميلاد الكابتن', 'يريدون حكم'];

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
    venuePhone: '',        // the pitch's own WhatsApp number; empty in the demo
    nightStart: 18,
    offPrice: 15000,       // optional lower price for empty hours
    lastBackup: null,
    mode: 'owner',         // which side of the demo is showing: owner or player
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
  const tIdx = tid => teams.findIndex(t => t.id === tid);

  const bookings = [];
  const free = (pitchId, date, start, dur) => !bookings.some(b =>
    b.pitchId === pitchId && b.date === date && b.start < start + dur && start < b.start + b.dur);

  // Every team pays in full before it plays, so the only thing left to decide is who never came.
  function settle(b) {
    const end = bEnd(b), start = bStart(b);
    const x = r();
    if (end <= nowMs && nowMs - end > 4 * 864e5) {   // older games
      if (x < 0.955) r();
      else if (x >= 0.975) { b.status = 'noshow'; r(); }
    } else if (end <= nowMs) {                        // recent games
      if (x < 0.86) r();
      else if (x >= 0.965) { b.status = 'noshow'; r(); }
    } else if (start > nowMs && x < 0.42) r();       // upcoming
  }

  function add(teamIdx, pitchId, date, start, dur, extra) {
    const pitch = pitches.find(p => p.id === pitchId);
    const b = Object.assign({
      id: id('b'), teamId: teams[teamIdx].id, pitchId, date, start, dur,
      price: priceFor(pitch, start, dur, settings.nightStart),
      notes: '', status: 'active', seriesId: null, confirmed: false, paid: false,
      createdAt: Date.now()
    }, extra || {});
    if (!b.tour) settle(b);   // cup games keep their recorded results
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

  // Winter cup: six teams, one round each Saturday on the grass pitch, then a final.
  // Three rounds are already played, so the table, results and next fixtures all have something to show.
  const tourIds = ['t1', 't2', 't3', 't4', 't8', 't24'];
  let sat0 = addDays(today, 1);
  while (parseKey(sat0).getDay() !== 6) sat0 = addDays(sat0, 1);
  const RESULTS = [
    [[4, 2, 'مرتضى (شباب الحسينية)'], [3, 3, 'حيدر (نجوم حي العباس)'], [2, 1, 'كرار (أسود الغدير)']],
    [[1, 3, 'علي (شباب الحسينية)'], [2, 2, 'سجاد (صقور حي الحسين)'], [0, 2, 'منتظر (نجوم حي العباس)']],
    [[2, 2, 'عباس (صقور حي الحسين)'], [4, 1, 'ياسر (أبطال حي الحر)'], [1, 3, 'أمير (نجوم حي العباس)']]
  ];
  const tour = {
    id: 'tour1', name: 'كأس الشتاء', prize: 'كأس وميداليات للبطل 🏆', pitchId: 'p2',
    teams: tourIds, matches: []
  };
  roundRobin(tourIds).forEach((pairs, ri) => {
    const date = addDays(sat0, (ri - 3) * 7);
    pairs.forEach(([a, b], mi) => {
      const mid = `m${ri + 1}${mi + 1}`;
      const start = 17 + mi;
      const res = RESULTS[ri] && RESULTS[ri][mi];
      let bookingId = null;
      if (free('p2', date, start, 1)) bookingId = add(tIdx(a), 'p2', date, start, 1, { vs: b, tour: mid, notes: `${tour.name} · الجولة ${ri + 1}` }).id;
      tour.matches.push({ id: mid, round: ri + 1, a, b, bookingId, ga: res ? res[0] : null, gb: res ? res[1] : null, mvp: res ? res[2] : '', pen: null });
    });
  });
  {
    const date = addDays(sat0, 14), mid = 'mF';
    const fb = { id: id('b'), teamId: null, vs: null, label: `نهائي ${tour.name}`, pitchId: 'p2', date, start: 18, dur: 1,
      price: 20000, notes: 'الأول ضد الثاني بالترتيب', status: 'active', seriesId: null, confirmed: false, paid: false, tour: mid, createdAt: Date.now() };
    if (free('p2', date, 18, 1)) bookings.push(fb);
    tour.matches.push({ id: mid, round: 0, final: true, a: null, b: null, bookingId: bookings.includes(fb) ? fb.id : null, ga: null, gb: null, mvp: '', pen: null });
  }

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

  // Confirmations for the next day and a half: most teams have answered «أكد», a few have not.
  let paidOne = false;
  for (const b of bookings) {
    const s = bStart(b);
    if (s <= nowMs) { b.confirmed = true; continue; }
    if (s - nowMs > 36 * 3600e3) continue;
    b.confirmed = r() < (b.seriesId || b.tour ? .85 : .55);
    if (!paidOne && b.confirmed && b.date === today && b.teamId && s - nowMs < 3 * 3600e3) { b.paid = true; paidOne = true; }
  }

  // Free one-hour starts on a day, soonest first (for the sample requests and waitlist).
  function freeSlots(date, minH) {
    const out = [];
    for (let h = Math.max(OPEN_HOUR, minH); h < CLOSE_HOUR; h++) {
      for (const p of ['p3', 'p2', 'p1']) if (free(p, date, h, 1)) out.push({ p, h });
    }
    return out;
  }
  const soon = Math.ceil(now.h) + 1;
  const tomorrow = addDays(today, 1);

  // Booking requests that players sent from their side of the app.
  const requests = [];
  const reqSlots = [
    { team: 20, date: today, list: freeSlots(today, Math.max(soon, 20)), note: 'إذا ممكن كرة جديدة' },
    { team: 13, date: tomorrow, list: freeSlots(tomorrow, 20), note: '' }
  ];
  reqSlots.forEach((q, i) => {
    const s = q.list[0]; if (!s) return;
    const t = teams[q.team];
    requests.push({ id: id('q'), teamId: t.id, teamName: t.name, phone: t.phone, pitchId: s.p, date: q.date, start: s.h, dur: 1,
      note: q.note, status: 'new', createdAt: nowMs - (18 + i * 35) * 60e3 });
  });

  // Teams waiting for a time that is already taken.
  const waitlist = [
    { id: id('w'), teamId: 't4', date: today, from: 21, to: 25, pitchId: null, note: 'اتصلوا الصبح، ساعة وحدة تكفيهم', createdAt: nowMs - 50 * 60e3 },
    { id: id('w'), teamId: 't7', date: tomorrow, from: 20, to: 23, pitchId: 'p1', note: 'يريدون المسقف', createdAt: nowMs - 3 * 3600e3 }
  ];

  // The captain in the player view: شباب الحسينية, with a squad list for their next game.
  const me = { teamId: 't1', name: 'حسين' };
  const rosters = {};
  const myNext = bookings.filter(b => (b.teamId === 't1' || b.vs === 't1') && b.status === 'active' && bStart(b) > nowMs && !b.tour)
    .sort((a, b) => bStart(a) - bStart(b))[0];
  if (myNext) {
    const squad = [['حسين', 'in', true, true], ['علي', 'in', true], ['مرتضى', 'in', false], ['حيدر', 'in', true], ['مصطفى', 'in', false],
      ['سجاد', 'in', false], ['كرار', 'in', true], ['منتظر', 'maybe', false], ['عباس', 'maybe', false], ['أحمد', 'out', false]];
    rosters[myNext.id] = { size: 10, players: squad.map(([name, st, paid, cap]) => ({ id: id('r'), name, st, paid: !!paid, cap: !!cap })) };
  }

  // «نحتاج لاعب / نحتاج خصم» posts from other teams.
  const posts = [];
  const upcomingOf = tid => bookings.filter(b => b.teamId === tid && b.status === 'active' && !b.tour && bStart(b) > nowMs + 3600e3)
    .sort((a, b) => bStart(a) - bStart(b))[0];
  const needFrom = (tid, need, note, ago) => {
    const b = upcomingOf(tid); if (!b) return;
    posts.push({ id: id('n'), kind: 'player', teamId: tid, teamName: teams[tIdx(tid)].name, need, bookingId: b.id,
      date: b.date, start: b.start, pitchId: b.pitchId, note, createdAt: nowMs - ago * 60e3 });
  };
  needFrom('t2', 2, 'مستوى متوسط، جيب حذاء عشب 👟', 40);
  needFrom('t6', 1, 'نحتاج حارس مرمى 🧤', 95);
  let fri = addDays(today, 1);
  while (parseKey(fri).getDay() !== 5) fri = addDays(fri, 1);
  posts.push({ id: id('n'), kind: 'team', teamId: 't3', teamName: teams[tIdx('t3')].name, need: 0, bookingId: null,
    date: fri, start: 22, pitchId: null, note: 'ندوّر فريق خصم مستواه متوسط، الحساب نص بنص', createdAt: nowMs - 150 * 60e3 });
  posts.sort((a, b) => b.createdAt - a.createdAt);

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
  return { v: STORE_VERSION, settings, pitches, teams, bookings, expenses, requests, waitlist, rosters, posts, tour, me, seq: uid };
}
