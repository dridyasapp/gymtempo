/* Tempo · Strength — offline-first workout tracker with live heart rate and breathing cues.
   All data stays on this device (localStorage). No network requests, no third-party code. */
(() => {
'use strict';

/* ---------- tiny DOM helpers (no innerHTML anywhere: all text goes in as text nodes) ---------- */
const SVGNS = 'http://www.w3.org/2000/svg';
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  setAttrs(el, attrs);
  append(el, kids);
  return el;
}
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  setAttrs(el, attrs);
  append(el, kids);
  return el;
}
function setAttrs(el, attrs) {
  if (!attrs) return;
  for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'ref') v(el);
    else if (k === 'value' && 'value' in el) el.value = v;
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : String(v));
  }
}
function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
const ICONS = {
  back: 'M15 18l-6-6 6-6', chev: 'M9 6l6 6-6 6',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z',
  bt: 'M7 7l10 10-5 5V2l5 5L7 17', home: 'M3 10.5L12 3l9 7.5V21h-6v-6H9v6H3z',
  cal: 'M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 9h18M8 2v4M16 2v4',
  chart: 'M3 20h18M6 16l4-5 4 3 5-7', user: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
  play: 'M6 4l14 8-14 8z', pause: 'M8 5v14M16 5v14', check: 'M20 6L9 17l-5-5',
  warn: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  down: 'M12 3v12M7 10l5 5 5-5M4 21h16', up: 'M12 15V3M7 8l5-5 5 5M4 21h16',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4',
  clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2', restart: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5', skip: 'M5 5l10 7-10 7zM19 5v14', swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  plus: 'M12 5v14M5 12h14', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', upar: 'M12 19V5M6 11l6-6 6 6', dnar: 'M12 5v14M6 13l6 6 6-6',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4', x: 'M6 6l12 12M18 6L6 18', copy: 'M9 9h11v11H9zM5 15H4V4h11v1'
};
const icon = (n, extra) => s('svg', { class: 'i', viewBox: '0 0 24 24', 'aria-hidden': 'true', ...extra }, s('path', { d: ICONS[n] }));

/* ---------- utils ---------- */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const round1 = x => Math.round(x * 10) / 10;
const fmtKg = x => (Math.round(x * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const fmtTime = sec => { sec = Math.max(0, Math.floor(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
const e1rm = (kg, reps) => reps <= 0 ? 0 : reps === 1 ? kg : kg * (1 + reps / 30);
const dayKey = d => { d = new Date(d); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fmtDate = (t, opt) => new Date(t).toLocaleDateString('en-GB', opt || { weekday: 'short', day: 'numeric', month: 'short' });
const fmtClock = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const vib = p => { try { if (S.profile.vibrate && navigator.vibrate) navigator.vibrate(p); } catch (e) {} };

/* ---------- data: exercise library, workouts, weekly programs ---------- */
// name -> [muscle group, default start kg, increment kg]
const LIB = {
  'Bench Press': ['Chest', 60, 2.5], 'Incline Bench Press': ['Chest', 50, 2.5], 'Incline DB Press': ['Chest', 20, 2], 'Dumbbell Fly': ['Chest', 12, 1], 'Cable Crossover': ['Chest', 15, 2.5], 'Machine Chest Press': ['Chest', 50, 5],
  'Deadlift': ['Back', 120, 5], 'Lat Pulldown': ['Back', 50, 2.5], 'Barbell Row': ['Back', 60, 2.5], 'Seated Cable Row': ['Back', 50, 2.5], 'One-arm DB Row': ['Back', 26, 2], 'T-Bar Row': ['Back', 40, 2.5],
  'Overhead Press': ['Shoulders', 35, 2.5], 'DB Shoulder Press': ['Shoulders', 18, 2], 'Lateral Raise': ['Shoulders', 8, 1], 'Rear Delt Fly': ['Shoulders', 8, 1], 'Face Pull': ['Shoulders', 20, 2.5],
  'Biceps Curl': ['Biceps', 12, 1], 'Barbell Curl': ['Biceps', 25, 2.5], 'Hammer Curl': ['Biceps', 12, 1], 'Preacher Curl': ['Biceps', 20, 2.5],
  'Triceps Pushdown': ['Triceps', 25, 2.5], 'Skull Crusher': ['Triceps', 20, 2.5], 'Overhead Triceps Extension': ['Triceps', 20, 2.5], 'Close-grip Bench Press': ['Triceps', 50, 2.5],
  'Squat': ['Legs', 90, 2.5], 'Front Squat': ['Legs', 60, 2.5], 'Leg Press': ['Legs', 140, 10], 'Leg Extension': ['Legs', 40, 2.5], 'Romanian Deadlift': ['Legs', 80, 5],
  'Leg Curl': ['Legs', 40, 2.5], 'Hip Thrust': ['Legs', 80, 5], 'Bulgarian Split Squat': ['Legs', 14, 2], 'Calf Raise': ['Legs', 60, 5],
  'Cable Crunch': ['Core', 30, 2.5], 'Pallof Press': ['Core', 15, 2.5]
};
const GROUPS = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Core'];
const lib = n => LIB[n] || ['Core', 20, 2.5];
const W = (id, name, short, focus, ex) => ({ id, name, short, focus, builtin: true, ex: ex.map(([n, sets, reps]) => ({ name: n, sets, reps })) });
const BUILTIN = [
  W('push', 'Push Day A', 'Push', 'Chest, shoulders, triceps', [['Bench Press', 4, 8], ['Incline DB Press', 3, 10], ['Overhead Press', 3, 8], ['Lateral Raise', 3, 15], ['Triceps Pushdown', 3, 12]]),
  W('pull', 'Pull Day A', 'Pull', 'Back, rear delts, biceps', [['Deadlift', 3, 5], ['Lat Pulldown', 3, 10], ['Barbell Row', 3, 8], ['Face Pull', 3, 15], ['Biceps Curl', 3, 12]]),
  W('legs', 'Leg Day A', 'Legs', 'Quads, hamstrings, glutes, calves', [['Squat', 4, 6], ['Romanian Deadlift', 3, 8], ['Leg Press', 3, 10], ['Leg Curl', 3, 12], ['Calf Raise', 3, 15]]),
  W('chest_tri', 'Chest & Triceps', 'Chest', 'Chest, triceps', [['Bench Press', 4, 8], ['Incline DB Press', 3, 10], ['Dumbbell Fly', 3, 12], ['Close-grip Bench Press', 3, 8], ['Triceps Pushdown', 3, 12], ['Overhead Triceps Extension', 3, 12]]),
  W('back_bi', 'Back & Biceps', 'Back', 'Back, biceps', [['Deadlift', 3, 5], ['Lat Pulldown', 3, 10], ['Seated Cable Row', 3, 10], ['One-arm DB Row', 3, 10], ['Barbell Curl', 3, 10], ['Hammer Curl', 3, 12]]),
  W('shoulders_core', 'Shoulders & Core', 'Shldr', 'Shoulders, abs', [['Overhead Press', 4, 8], ['DB Shoulder Press', 3, 10], ['Lateral Raise', 4, 15], ['Rear Delt Fly', 3, 15], ['Cable Crunch', 3, 15], ['Pallof Press', 3, 12]]),
  W('arms', 'Arms', 'Arms', 'Biceps, triceps', [['Close-grip Bench Press', 3, 8], ['Barbell Curl', 3, 10], ['Skull Crusher', 3, 10], ['Preacher Curl', 3, 12], ['Triceps Pushdown', 3, 12], ['Hammer Curl', 3, 12]]),
  W('legs_glutes', 'Legs & Glutes', 'Glutes', 'Quads, glutes, calves', [['Front Squat', 3, 8], ['Bulgarian Split Squat', 3, 10], ['Hip Thrust', 3, 10], ['Leg Extension', 3, 12], ['Leg Curl', 3, 12], ['Calf Raise', 4, 15]]),
  W('upper_a', 'Upper A', 'Upper', 'Strength focus', [['Bench Press', 4, 6], ['Barbell Row', 4, 8], ['Overhead Press', 3, 8], ['Lat Pulldown', 3, 10], ['Biceps Curl', 2, 12], ['Triceps Pushdown', 2, 12]]),
  W('lower_a', 'Lower A', 'Lower', 'Squat focus', [['Squat', 4, 6], ['Romanian Deadlift', 3, 8], ['Leg Press', 3, 10], ['Calf Raise', 3, 15], ['Cable Crunch', 3, 15]]),
  W('upper_b', 'Upper B', 'Upper', 'Volume focus', [['Incline Bench Press', 4, 8], ['Seated Cable Row', 4, 10], ['DB Shoulder Press', 3, 10], ['One-arm DB Row', 3, 10], ['Hammer Curl', 2, 12], ['Skull Crusher', 2, 12]]),
  W('lower_b', 'Lower B', 'Lower', 'Deadlift focus', [['Deadlift', 3, 5], ['Front Squat', 3, 8], ['Hip Thrust', 3, 10], ['Leg Curl', 3, 12], ['Calf Raise', 3, 15]]),
  W('full_a', 'Full Body A', 'Full', 'Whole body', [['Squat', 3, 6], ['Bench Press', 3, 8], ['Barbell Row', 3, 8], ['Lateral Raise', 2, 15], ['Biceps Curl', 2, 12]]),
  W('full_b', 'Full Body B', 'Full', 'Whole body', [['Deadlift', 3, 5], ['Overhead Press', 3, 8], ['Lat Pulldown', 3, 10], ['Leg Press', 3, 10], ['Triceps Pushdown', 2, 12]])
];
const PROGRAMS = [
  { id: 'fb3', name: 'Full Body', days: [1, 3, 5], cycle: ['full_a', 'full_b'], level: 'Beginner', note: 'Whole body every session. Best if you are new or short on time.' },
  { id: 'ppl3', name: 'Push / Pull / Legs', days: [1, 3, 5], cycle: ['push', 'pull', 'legs'], level: 'All levels', note: 'Each muscle once a week with lots of rest.' },
  { id: 'ul4', name: 'Upper / Lower', days: [1, 2, 4, 5], cycle: ['upper_a', 'lower_a', 'upper_b', 'lower_b'], level: 'Intermediate', note: 'Each muscle twice a week. Great for strength.' },
  { id: 'bro4', name: 'Classic split', days: [1, 2, 4, 5], cycle: ['chest_tri', 'back_bi', 'legs', 'shoulders_core'], level: 'Intermediate', note: 'Chest & triceps, back & biceps, legs, shoulders.' },
  { id: 'bro5', name: 'Classic split + arms', days: [1, 2, 3, 4, 5], cycle: ['chest_tri', 'back_bi', 'legs', 'shoulders_core', 'arms'], level: 'Advanced', note: 'One focus a day, Monday to Friday.' },
  { id: 'ppl6', name: 'Push / Pull / Legs × 2', days: [1, 2, 3, 4, 5, 6], cycle: ['push', 'pull', 'legs'], level: 'Advanced', note: 'Each muscle twice a week over six days.' },
  { id: 'custom', name: 'My own plan', days: [1, 3, 5], cycle: [], level: 'Custom', note: 'Pick your own workouts and order.' }
];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const DEFAULT_PROFILE = { name: '', age: 30, maxHr: 190, readyHr: 120, restMin: 60, restMax: 180, restNoHr: 90, mode: 'rhythm',
  hypertension: false, vibrate: true, notify: false, voice: 'en', voiceRest: true, tempo: 'controlled' };
const KEY = 'tempo.v1';
let storageOk = true;
const S = { profile: { ...DEFAULT_PROFILE }, sessions: [], checkins: {}, customWorkouts: [], plan: null, skips: {}, active: null, view: 'home', param: null, modal: null, toast: null };

function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { storageOk = false; }
  if (!raw) return;
  try {
    const d = validateBackup(JSON.parse(raw));
    Object.assign(S, d);
  } catch (e) { /* corrupt store: start fresh but keep the bad copy */ try { localStorage.setItem(KEY + '.corrupt', raw); } catch (e2) {} }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ v: 2, profile: S.profile, sessions: S.sessions, checkins: S.checkins, customWorkouts: S.customWorkouts, plan: S.plan, skips: S.skips, active: S.active })); storageOk = true; }
  catch (e) { storageOk = false; }
}

/* strict validation for stored data and imported backups: only known fields and types survive */
function num(x, lo, hi, dflt) { x = Number(x); return Number.isFinite(x) ? clamp(x, lo, hi) : dflt; }
function str(x, max) { return typeof x === 'string' ? x.slice(0, max) : ''; }
function validateBackup(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Not a Tempo backup');
  const p = d.profile || {};
  const profile = { ...DEFAULT_PROFILE,
    name: str(p.name, 40), age: num(p.age, 10, 100, 30), maxHr: num(p.maxHr, 120, 230, 190), readyHr: num(p.readyHr, 80, 170, 120),
    restMin: num(p.restMin, 15, 600, 60), restMax: num(p.restMax, 30, 900, 180), restNoHr: num(p.restNoHr, 15, 600, 90),
    mode: p.mode === 'brace' ? 'brace' : 'rhythm', hypertension: !!p.hypertension, vibrate: p.vibrate !== false, notify: !!p.notify,
    voice: ['en', 'id', 'off'].includes(p.voice) ? p.voice : 'en', voiceRest: p.voiceRest !== false, tempo: TEMPOS[p.tempo] ? p.tempo : 'controlled' };
  const cleanSet = x => ({ kg: num(x.kg, 0, 1000, 0), reps: Math.round(num(x.reps, 0, 100, 0)), ts: num(x.ts, 0, 9e15, 0),
    hrEnd: x.hrEnd == null ? null : num(x.hrEnd, 30, 250, null), drop60: x.drop60 == null ? null : num(x.drop60, -100, 200, null) });
  const cleanEx = x => ({ name: str(x.name, 60) || 'Exercise', targetSets: Math.round(num(x.targetSets, 1, 20, 3)), targetReps: Math.round(num(x.targetReps, 1, 100, 8)),
    kg: num(x.kg, 0, 1000, 0), inc: num(x.inc, 0, 50, 2.5), suggestUp: !!x.suggestUp, sets: Array.isArray(x.sets) ? x.sets.slice(0, 50).map(cleanSet) : [] });
  const cleanSession = x => ({ id: str(x.id, 30) || uid(), routineId: str(x.routineId, 20), routineName: str(x.routineName, 60), demo: !!x.demo,
    start: num(x.start, 0, 9e15, 0), end: num(x.end, 0, 9e15, 0), exercises: Array.isArray(x.exercises) ? x.exercises.slice(0, 30).map(cleanEx) : [],
    hr: Array.isArray(x.hr) ? x.hr.slice(0, 20000).filter(a => Array.isArray(a) && a.length === 2).map(a => [num(a[0], 0, 9e15, 0), num(a[1], 30, 250, 60)]) : [],
    easy: !!x.easy });
  const sessions = Array.isArray(d.sessions) ? d.sessions.slice(0, 5000).map(cleanSession).filter(x => x.start) : [];
  const checkins = {};
  if (d.checkins && typeof d.checkins === 'object') for (const k of Object.keys(d.checkins).slice(0, 4000)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const c = d.checkins[k] || {};
    checkins[k] = { sleep: ['good', 'ok', 'poor'].includes(c.sleep) ? c.sleep : 'ok', sore: ['low', 'med', 'high'].includes(c.sore) ? c.sore : 'low',
      rhr: c.rhr == null ? null : num(c.rhr, 30, 130, null) };
  }
  let active = null;
  if (d.active && typeof d.active === 'object') {
    const a = d.active;
    active = { ...cleanSession(a), exIdx: Math.round(num(a.exIdx, 0, 29, 0)), phase: a.phase === 'rest' ? 'rest' : 'set', rest: null, setStart: null };
    if (!active.exercises.length) active = null;
  }
  const customWorkouts = Array.isArray(d.customWorkouts) ? d.customWorkouts.slice(0, 60).filter(w => w && /^c_[a-z0-9]{1,24}$/.test(w.id)).map(w => ({
    id: w.id, name: str(w.name, 40) || 'My workout', short: str(w.short, 8), focus: str(w.focus, 60), builtin: false,
    ex: Array.isArray(w.ex) ? w.ex.slice(0, 20).filter(e => e && LIB[e.name]).map(e => ({ name: e.name, sets: Math.round(num(e.sets, 1, 10, 3)), reps: Math.round(num(e.reps, 1, 50, 10)) })) : [] }))
    .filter(w => w.ex.length) : [];
  const ok = id => typeof id === 'string' && (BUILTIN.some(w => w.id === id) || customWorkouts.some(w => w.id === id));
  let plan = null;
  if (d.plan && typeof d.plan === 'object') {
    const q = d.plan;
    const days = Array.isArray(q.days) ? [...new Set(q.days.map(x => Math.round(Number(x))).filter(x => x >= 0 && x <= 6))] : [];
    plan = { programId: PROGRAMS.some(x => x.id === q.programId) ? q.programId : 'ppl3', days: days.length ? days : [1, 3, 5],
      customCycle: Array.isArray(q.customCycle) ? q.customCycle.filter(ok).slice(0, 14) : [], queue: Array.isArray(q.queue) ? q.queue.filter(ok).slice(0, 30) : [],
      makeup: q.makeup !== false, override: q.override && /^\d{4}-\d{2}-\d{2}$/.test(q.override.date) && ok(q.override.id) ? { date: q.override.date, id: q.override.id } : null };
  }
  const skips = {};
  if (d.skips && typeof d.skips === 'object') for (const k of Object.keys(d.skips).slice(-400)) if (/^\d{4}-\d{2}-\d{2}$/.test(k)) skips[k] = true;
  return { profile, sessions, checkins, active, customWorkouts, plan, skips };
}

/* ---------- heart rate: Garmin broadcast / any BLE strap via Web Bluetooth, or simulation ---------- */
const HR = { bpm: null, ts: 0, source: null, name: '', battery: null, device: null, sim: null, status: 'off', err: '', retries: 0 };
const hrNow = () => (HR.bpm != null && Date.now() - HR.ts < 6000) ? HR.bpm : null;
function setHr(b) {
  HR.bpm = Math.round(b); HR.ts = Date.now();
  const a = S.active;
  if (a) {
    const last = a.hr[a.hr.length - 1];
    if (!last || HR.ts - last[0] >= 2000) { a.hr.push([HR.ts, HR.bpm]); if (a.hr.length > 20000) a.hr.shift(); }
    if (a.phase === 'rest' && a.rest) { a.rest.samples.push([HR.ts, HR.bpm]); if (a.rest.samples.length > 900) a.rest.samples.shift(); }
  }
  for (const el of document.querySelectorAll('[data-hr]')) el.textContent = HR.bpm;
}
const bleSupported = () => !!(navigator.bluetooth && window.isSecureContext);
async function connectBle() {
  HR.err = '';
  if (!bleSupported()) { HR.err = 'Bluetooth is not available here. Open the installed app in Chrome on Android (HTTPS) to connect your Garmin.'; render(); return; }
  try {
    stopSim();
    HR.status = 'connecting'; render();
    const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }], optionalServices: ['battery_service'] });
    HR.device = dev; HR.name = dev.name || 'Heart rate sensor';
    dev.addEventListener('gattserverdisconnected', onBleDisconnect);
    await gattStart(dev);
  } catch (e) {
    HR.status = HR.source === 'ble' ? 'on' : 'off';
    if (e && e.name !== 'NotFoundError') HR.err = 'Could not connect: ' + (e.message || e.name || 'unknown error') + '. Make sure Broadcast Heart Rate is on.';
    render();
  }
}
async function gattStart(dev) {
  const server = await dev.gatt.connect();
  const svc = await server.getPrimaryService('heart_rate');
  const ch = await svc.getCharacteristic('heart_rate_measurement');
  ch.addEventListener('characteristicvaluechanged', ev => {
    const v = ev.target.value; if (!v || v.byteLength < 2) return;
    const flags = v.getUint8(0);
    const bpm = (flags & 1) ? (v.byteLength >= 3 ? v.getUint16(1, true) : 0) : v.getUint8(1);
    if (bpm > 25 && bpm < 250) setHr(bpm);
  });
  await ch.startNotifications();
  HR.source = 'ble'; HR.status = 'on'; HR.retries = 0;
  try { const b = await server.getPrimaryService('battery_service'); const c = await b.getCharacteristic('battery_level'); HR.battery = (await c.readValue()).getUint8(0); } catch (e) { HR.battery = null; }
  render();
}
function onBleDisconnect() {
  if (HR.source !== 'ble' || !HR.device) return;
  HR.status = 'reconnecting'; render();
  if (HR.retries >= 4) { HR.status = 'lost'; render(); return; }
  const wait = 1000 * Math.pow(2, HR.retries++);
  setTimeout(() => { if (HR.device && HR.source === 'ble') gattStart(HR.device).catch(onBleDisconnect); }, wait);
}
function disconnectBle() {
  const d = HR.device; HR.device = null; HR.source = null; HR.status = 'off'; HR.bpm = null; HR.battery = null;
  try { d && d.gatt && d.gatt.connected && d.gatt.disconnect(); } catch (e) {}
  render();
}
function startSim() {
  if (HR.source === 'ble') disconnectBle();
  stopSim();
  HR.source = 'sim'; HR.status = 'on'; HR.name = 'Simulated heart rate';
  let hr = 72;
  HR.sim = setInterval(() => {
    const a = S.active; let target = 72, k = 0.06;
    if (a && a.phase === 'set' && a.setStart) { const el = (Date.now() - a.setStart) / 1000; target = 128 + Math.min(el, 45) * 0.8; k = 0.07; }
    else if (a && a.phase === 'rest') { target = 92; k = 0.035; }
    else if (a) target = 100;
    hr += (target - hr) * k + (Math.random() - 0.5) * 2.4;
    setHr(hr);
  }, 1000);
  render();
}
function stopSim() { if (HR.sim) clearInterval(HR.sim); HR.sim = null; if (HR.source === 'sim') { HR.source = null; HR.status = 'off'; HR.bpm = null; } }

/* ---------- notifications, wake lock, service worker ---------- */
let swReg = null;
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(() => {});
}
async function enableNotifications() {
  if (!('Notification' in window)) { showToast('Notifications are not supported here. You will still get vibration and an on-screen alert.'); return false; }
  try { const p = await Notification.requestPermission(); S.profile.notify = p === 'granted'; save(); render(); return S.profile.notify; }
  catch (e) { showToast('Notifications are blocked in this view.'); return false; }
}
function notify(title, body) {
  speak(VL().ready);
  vib([220, 120, 220]);
  showToast(title + ' · ' + body);
  if (!S.profile.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    if (swReg) swReg.showNotification(title, { body, tag: 'tempo-rest', renotify: true, icon: 'icons/icon-192.png', vibrate: [220, 120, 220] });
    else new Notification(title, { body, tag: 'tempo-rest' });
  } catch (e) {}
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.active) keepAwake(true); });

/* ---------- training logic ---------- */
/* ---------- workouts & weekly plan: a rotating queue, so a skipped day shifts forward instead of being lost ---------- */
const allWorkouts = () => BUILTIN.concat(S.customWorkouts);
const findWorkout = id => allWorkouts().find(w => w.id === id);
function routine(id) {
  const w = findWorkout(id) || BUILTIN[0];
  return { ...w, ex: w.ex.map(e => ({ ...e, kg: lib(e.name)[1], inc: lib(e.name)[2] })) };
}
const shortName = id => { const w = findWorkout(id); return w ? (w.short || w.name.split(/\s+/)[0].slice(0, 6)) : '—'; };
function majorsOf(names) {
  const c = {}; for (const n of names) { const g = lib(n)[0]; c[g] = (c[g] || 0) + 1; }
  const big = Object.keys(c).filter(g => c[g] >= 2 && g !== 'Core');
  return new Set(big.length ? big : Object.keys(c).filter(g => g !== 'Core'));
}
const wMajors = id => { const w = findWorkout(id); return w ? majorsOf(w.ex.map(e => e.name)) : new Set(); };
const sMajors = se => majorsOf(se.exercises.filter(e => e.sets.length).map(e => e.name));
const overlap = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };
function programOf() { return PROGRAMS.find(p => p.id === S.plan.programId) || PROGRAMS[1]; }
function cycleOf() {
  const p = programOf();
  const c = (p.id === 'custom' ? S.plan.customCycle : p.cycle).filter(id => findWorkout(id));
  return c.length ? c : ['full_a', 'full_b'];
}
function ensureQueue() {
  const cyc = cycleOf();
  S.plan.queue = S.plan.queue.filter(id => cyc.includes(id));
  if (!S.plan.queue.length) S.plan.queue = cyc.slice();
}
function defaultPlan() {
  const plan = { programId: 'ppl3', days: [1, 3, 5], customCycle: [], queue: [], makeup: true, override: null };
  const last = S.sessions[S.sessions.length - 1]; const cyc = PROGRAMS[1].cycle; const i = last ? cyc.indexOf(last.routineId) : -1;
  plan.queue = i >= 0 ? cyc.slice(i + 1).concat(cyc.slice(0, i + 1)) : cyc.slice();
  return plan;
}
function setProgram(id) {
  const p = PROGRAMS.find(x => x.id === id); if (!p) return;
  const prevCycle = cycleOf().slice();
  S.plan.programId = id; S.plan.days = p.days.slice();
  if (id === 'custom' && !S.plan.customCycle.length) S.plan.customCycle = prevCycle;
  // continue after the last workout you did, if it is part of the new rotation
  const cyc = cycleOf(); const last = S.sessions[S.sessions.length - 1]; const k = last ? cyc.lastIndexOf(last.routineId) : -1;
  S.plan.queue = k >= 0 ? cyc.slice(k + 1).concat(cyc.slice(0, k + 1)) : cyc.slice(); S.plan.override = null; ensureQueue(); save();
}
const dayStart = (t, add) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (add || 0)); };
const sessionsOn = key => S.sessions.filter(se => dayKey(se.start) === key);

function weekPlan() {
  ensureQueue();
  const today = dayStart(Date.now()); const ti = (today.getDay() + 6) % 7; // 0 = Monday
  const mon = dayStart(today, -ti); const goal = S.plan.days.length; const todayKey = dayKey(today);
  const days = []; for (let i = 0; i < 7; i++) { const d = dayStart(mon, i); const key = dayKey(d); days.push({ i, d, key, wd: d.getDay(), planned: S.plan.days.includes(d.getDay()), done: sessionsOn(key), status: 'rest', id: null }); }
  const done = days.reduce((t, x) => t + x.done.length, 0);
  let remaining = Math.max(0, goal - done);
  for (const x of days) {
    if (x.i < ti) x.status = x.done.length ? 'done' : S.skips[x.key] ? 'skipped' : x.planned ? 'missed' : 'rest';
    else if (x.i === ti && x.done.length) x.status = 'done';
    else if (x.i === ti && S.skips[x.key]) x.status = 'skipped';
  }
  const cand = days.filter(x => x.i >= ti && x.status === 'rest');
  const assigned = cand.filter(x => x.planned).slice(0, remaining);
  for (const x of cand) if (x.planned && !assigned.includes(x)) x.status = 'free';
  let need = remaining - assigned.length; const makeups = [];
  if (need > 0 && S.plan.makeup) {
    const isOn = i => days[i] && (days[i].done.length || assigned.includes(days[i]) || makeups.includes(days[i]));
    const offs = cand.filter(x => !x.planned);
    while (need > 0) {
      const pick = offs.find(x => !makeups.includes(x) && !isOn(x.i - 1) && !isOn(x.i + 1)) || offs.find(x => !makeups.includes(x) && !isOn(x.i - 1)) || offs.find(x => !makeups.includes(x));
      if (!pick) break; makeups.push(pick); need--;
    }
  }
  const atRisk = Math.max(0, need);
  const train = assigned.concat(makeups).sort((a, b) => a.i - b.i);
  for (const x of assigned) x.status = 'planned'; for (const x of makeups) x.status = 'makeup';
  const tk = days[ti];
  if (S.plan.override && S.plan.override.date === todayKey && !train.includes(tk) && (tk.status === 'rest' || tk.status === 'free')) { tk.status = 'planned'; train.unshift(tk); }
  // hand out workouts from the queue in order; avoid hitting yesterday's main muscles again
  const cyc = cycleOf(); let q = S.plan.queue.slice(); let swapNote = null;
  const prevMajors = x => { const p = days[x.i - 1]; if (p) { if (p.id) return wMajors(p.id); if (p.done.length) return sMajors(p.done[p.done.length - 1]); return null; }
    const y = sessionsOn(dayKey(dayStart(x.d, -1))); return y.length ? sMajors(y[y.length - 1]) : null; };
  for (const x of train) {
    if (q.length < 3) q = q.concat(cyc);
    if (x.key === todayKey && S.plan.override && S.plan.override.date === todayKey && findWorkout(S.plan.override.id)) {
      x.id = S.plan.override.id; x.chosen = true; const took = takeMatch(q, x.id); if (took && took !== x.id) x.countsAs = took; continue;
    }
    const pm = prevMajors(x); let k = 0;
    if (pm && pm.size) { const alt = q.findIndex(id => !overlap(wMajors(id), pm)); if (alt > 0) { k = alt; if (x.key === todayKey) swapNote = { moved: q[0], because: [...pm].join(' & ').toLowerCase() }; } }
    x.id = q[k]; q.splice(k, 1);
  }
  const t = days[ti];
  const missed = days.filter(x => x.i < ti && (x.status === 'missed' || x.status === 'skipped'));
  let msg, tone = 'ok';
  if (done >= goal) msg = 'Weekly goal reached. Anything extra is a bonus.';
  else if (atRisk) { tone = 'warn'; msg = remaining + ' workouts left but only ' + (remaining - atRisk) + ' training days remain. Aim for ' + (goal - atRisk) + ' in total this week' + (S.plan.makeup ? '.' : ', or turn on make-up days in Plan.'); }
  else if (makeups.length) { tone = 'warn'; msg = 'Make-up session on ' + makeups.slice().sort((a, b) => a.i - b.i).map(x => DOW[x.wd]).join(' & ') + ' keeps your goal of ' + goal + '.'; }
  else if (missed.length) msg = 'Missed ' + missed.map(x => DOW[x.wd]).join(', ') + ' — nothing lost, your plan picks up where you left off.';
  else msg = 'On track: ' + done + ' of ' + goal + ' done.';
  const next = train.find(x => x.i > ti) || null;
  return { days, goal, done, remaining, atRisk, today: t, msg, tone, swapNote, next, upcoming: q };
}
function nextTrainingAfterToday() {
  // first planned day after today, looking into next week if needed
  for (let i = 1; i <= 7; i++) { const d = dayStart(Date.now(), i); if (S.plan.days.includes(d.getDay())) return d; }
  return dayStart(Date.now(), 1);
}
function skipToday() {
  const wp = weekPlan(); const id = wp.today.id;
  S.skips[dayKey(Date.now())] = true; S.plan.override = null; save();
  const w2 = weekPlan(); const nx = w2.days.find(x => x.i > w2.today.i && x.id === id) || w2.next;
  showToast((id ? findWorkout(id).name : 'Today') + ' moved to ' + (nx ? fmtDate(nx.d, { weekday: 'long' }) : fmtDate(nextTrainingAfterToday(), { weekday: 'long' })) + '.');
  render();
}
function unskipToday() { delete S.skips[dayKey(Date.now())]; save(); render(); }
function takeMatch(q, id) {
  // remove the workout from the queue; if it is not in the plan, remove the queued workout that trains the most similar muscles
  let k = q.indexOf(id);
  if (k < 0) { const m = wMajors(id); let best = 0;
    q.forEach((x, i) => { const n = wMajors(x); let inter = 0; for (const g of m) if (n.has(g)) inter++; const sc = inter / (new Set([...m, ...n]).size || 1); if (sc > best) { best = sc; k = i; } }); }
  return k >= 0 ? q.splice(k, 1)[0] : null;
}
function completeInPlan(id) {
  const took = takeMatch(S.plan.queue, id);
  if (took && took !== id) S.lastCountsAs = took;
  ensureQueue();
  if (S.plan.override && S.plan.override.date === dayKey(Date.now())) S.plan.override = null;
  delete S.skips[dayKey(Date.now())];
}
function lastPerformance(name) {
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const ex = S.sessions[i].exercises.find(e => e.name === name);
    if (ex && ex.sets.length) return ex;
  }
  return null;
}
function suggestion(ex) {
  const last = lastPerformance(ex.name);
  if (!last) return { kg: ex.kg, up: false, lastKg: null };
  const top = Math.max(...last.sets.map(x => x.kg));
  const hit = last.sets.length >= last.targetSets && last.sets.every(x => x.reps >= last.targetReps);
  return hit ? { kg: top + ex.inc, up: true, lastKg: top } : { kg: top, up: false, lastKg: top };
}
function readiness() {
  const today = S.checkins[dayKey(Date.now())];
  if (!today) return null;
  const prev = Object.keys(S.checkins).filter(k => k < dayKey(Date.now())).sort().slice(-7).map(k => S.checkins[k].rhr).filter(x => x != null);
  const base = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : null;
  const delta = (today.rhr != null && base != null) ? today.rhr - base : 0;
  let level = 'good';
  if (today.sleep === 'poor' || today.sore === 'high' || delta >= 7) level = 'easy';
  else if (today.sleep === 'ok' || today.sore === 'med' || delta >= 4) level = 'moderate';
  const text = { good: 'Well rested and HR is normal. Train as planned, full volume.',
    moderate: 'A little below your best. Keep the plan, skip PR attempts today.',
    easy: 'Your body needs recovery. One set less per exercise, same weights.' }[level];
  return { level, label: { good: 'Good', moderate: 'Moderate', easy: 'Take it easy' }[level], text, rhr: today.rhr, base: base != null ? Math.round(base) : null, sleep: today.sleep };
}
function startWorkout(id) {
  const r = routine(id || weekPlan().today.id || S.plan.queue[0]);
  const rd = readiness();
  const easy = rd && rd.level === 'easy';
  S.active = { id: uid(), routineId: r.id, routineName: r.name, start: Date.now(), end: 0, easy, demo: false, hr: [], exIdx: 0, phase: 'set', rest: null, setStart: null,
    exercises: r.ex.map(e => { const sg = suggestion(e); return { name: e.name, targetSets: easy ? Math.max(2, e.sets - 1) : e.sets, targetReps: e.reps, kg: sg.kg, inc: e.inc, suggestUp: sg.up, sets: [] }; }) };
  T.reset(); save(); keepAwake(true); go('workout');
}
const curEx = () => S.active.exercises[S.active.exIdx];
function nextTarget() {
  const a = S.active; const ex = curEx();
  if (ex.sets.length < ex.targetSets) return { exIdx: a.exIdx, setNo: ex.sets.length + 1, ex };
  for (let i = 0; i < a.exercises.length; i++) { const j = (a.exIdx + 1 + i) % a.exercises.length; const e = a.exercises[j]; if (e.sets.length < e.targetSets) return { exIdx: j, setNo: e.sets.length + 1, ex: e }; }
  return null;
}
function completeSet(kg, reps) {
  const a = S.active; const ex = curEx();
  ex.sets.push({ kg, reps, ts: Date.now(), hrEnd: hrNow(), drop60: null });
  ex.kg = kg;
  T.reset(); a.setStart = null;
  const nt = nextTarget();
  if (!nt) { finishWorkout(); return; }
  a.phase = 'rest';
  a.rest = { start: Date.now(), hrAtEnd: hrNow(), samples: hrNow() != null ? [[Date.now(), hrNow()]] : [], extra: 0, notified: false, set: ex.sets[ex.sets.length - 1] };
  save(); render();
}
function startNextSet() {
  const a = S.active; const nt = nextTarget();
  if (!nt) { finishWorkout(); return; }
  a.exIdx = nt.exIdx; a.phase = 'set'; a.rest = null; a.setStart = null;
  save(); render();
}
function sessionStats(se) {
  const sets = se.exercises.flatMap(e => e.sets);
  const volume = sets.reduce((t, x) => t + x.kg * x.reps, 0);
  const hrs = se.hr.map(x => x[1]);
  const avgHr = hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null;
  const mx = S.profile.maxHr; const edges = [0.6, 0.75, 0.87].map(f => Math.round(f * mx));
  const zones = [0, 0, 0, 0];
  for (let i = 1; i < se.hr.length; i++) { const dt = Math.min(10, (se.hr[i][0] - se.hr[i - 1][0]) / 1000); const b = se.hr[i][1]; zones[b < edges[0] ? 0 : b < edges[1] ? 1 : b < edges[2] ? 2 : 3] += dt; }
  const drops = sets.map(x => x.drop60).filter(x => x != null);
  const recovery = drops.length ? Math.round(drops.reduce((a, b) => a + b, 0) / drops.length) : null;
  const prs = [];
  for (const e of se.exercises) {
    if (!e.sets.length) continue;
    const best = e.sets.reduce((b, x) => e1rm(x.kg, x.reps) > e1rm(b.kg, b.reps) ? x : b, e.sets[0]);
    let prev = 0;
    for (const o of S.sessions) { if (o.id === se.id || o.start >= se.start) continue; for (const oe of o.exercises) if (oe.name === e.name) for (const x of oe.sets) prev = Math.max(prev, e1rm(x.kg, x.reps)); }
    if (prev > 0 && e1rm(best.kg, best.reps) > prev + 0.01) prs.push({ name: e.name, kg: best.kg, reps: best.reps, e1: e1rm(best.kg, best.reps) });
  }
  return { volume, avgHr, zones, edges, recovery, prs, minutes: Math.max(1, Math.round(((se.end || Date.now()) - se.start) / 60000)), sets: sets.length };
}
function finishWorkout() {
  const a = S.active; if (!a) return;
  a.end = Date.now();
  const doneSets = a.exercises.reduce((t, e) => t + e.sets.length, 0);
  const se = { id: a.id, routineId: a.routineId, routineName: a.routineName, start: a.start, end: a.end, exercises: a.exercises, hr: a.hr, easy: a.easy, demo: false };
  S.active = null; T.reset(); keepAwake(false);
  if (doneSets) { S.lastCountsAs = null; S.sessions.push(se); completeInPlan(se.routineId); save(); go('summary', se.id); if (S.lastCountsAs) showToast('Counted as ' + findWorkout(S.lastCountsAs).name + ' in your plan. The rest of your week has been re-planned.'); }
  else { save(); go('home'); showToast('Workout discarded: no sets were logged.'); }
}

/* ---------- voice coach: the phone's own text-to-speech, no network calls from Tempo ---------- */
const VOICE = {
  en: { lower: { rhythm: 'Breathe in', brace: 'Hold your breath' }, pause: { rhythm: 'Hold', brace: 'Stay tight' }, press: { rhythm: 'Out', brace: 'Drive' }, top: { rhythm: 'Reset', brace: 'Re-brace' }, go: 'Get ready',
    setup: { rhythm: 'Breathe steady. Here we go.', brace: 'Big breath in, and brace.' }, done: 'Set complete. Well done.', last: 'Last rep', ready: 'Ready for your next set.',
    bin: 'Breathe in', bout: 'Breathe out', rest: 'Rest. Breathe slowly.', test: 'Voice coach is on. Breathe in, hold, breathe out.' },
  id: { lower: { rhythm: 'Tarik napas', brace: 'Tahan napas' }, pause: { rhythm: 'Tahan', brace: 'Tetap kunci' }, press: { rhythm: 'Buang', brace: 'Dorong' }, top: { rhythm: 'Siap', brace: 'Kunci lagi' }, go: 'Bersiap',
    setup: { rhythm: 'Napas teratur. Ayo mulai.', brace: 'Tarik napas dalam, kunci perut.' }, done: 'Set selesai. Mantap.', last: 'Rep terakhir', ready: 'Siap untuk set berikutnya.',
    bin: 'Tarik napas', bout: 'Buang napas', rest: 'Istirahat. Napas pelan.', test: 'Pelatih suara aktif. Tarik napas, tahan, buang napas.' }
};
let voices = [];
try { if ('speechSynthesis' in window) { voices = speechSynthesis.getVoices(); speechSynthesis.addEventListener('voiceschanged', () => { voices = speechSynthesis.getVoices(); }); } } catch (e) {}
const voiceOn = () => S.profile.voice !== 'off' && 'speechSynthesis' in window;
const VL = () => VOICE[S.profile.voice === 'id' ? 'id' : 'en'];
function speak(text, keep) {
  if (!voiceOn() || !text) return;
  try {
    if (!keep) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); const lang = S.profile.voice === 'id' ? 'id' : 'en';
    u.lang = lang === 'id' ? 'id-ID' : 'en-US';
    const v = voices.find(x => x.lang && x.lang.toLowerCase().startsWith(lang) && x.localService) || voices.find(x => x.lang && x.lang.toLowerCase().startsWith(lang));
    if (v) u.voice = v;
    u.rate = 1.08; u.volume = 1; speechSynthesis.speak(u);
  } catch (e) {}
}

/* ---------- breathing / tempo engine for the working set ---------- */
// seconds for: lower (eccentric) · pause at the bottom · press (concentric) · pause at the top
const TEMPOS = {
  controlled: { label: 'Controlled', t: [3, 1, 2, 1], note: 'Smooth and safe. Good default.' },
  slow: { label: 'Slow', t: [4, 1, 3, 1], note: 'More time under tension for muscle growth.' },
  strength: { label: 'Strength', t: [2, 1, 1, 1], note: 'Lower with control, press with intent.' },
  steady: { label: 'Steady', t: [2, 0, 2, 0], note: 'Even pace up and down, no pauses.' }
};
const PKEYS = ['lower', 'pause', 'press', 'top'];
const phases = () => { const tt = (TEMPOS[S.profile.tempo] || TEMPOS.controlled).t; return PKEYS.map((k, i) => ({ k, d: tt[i] * 1000 })).filter(p => p.d > 0); };
const cycleMs = () => phases().reduce((s0, p) => s0 + p.d, 0);
const LEAD_MS = 3000;
const CUES = {
  rhythm: { idle: ['READY', 'Breathe steady', '3-second countdown first'], ready: ['GET READY', '', 'unrack and set up'], lower: ['LOWER', 'Breathe in', 'slow and controlled'], pause: ['PAUSE', 'Hold', 'stay tight'], press: ['PRESS', 'Breathe out', 'as you press up'], top: ['TOP', 'Reset', 'quick breath, stay tight'] },
  brace: { idle: ['SET UP', 'Breathe in & brace', 'big breath into the belly'], ready: ['GET READY', '', 'big breath, brace'], lower: ['LOWER', 'Hold your breath', 'core braced, ribs down'], pause: ['PAUSE', 'Stay braced', 'no air out yet'], press: ['PRESS', 'Drive', 'exhale at the top'], top: ['TOP', 'Re-brace', 'exhale, breathe in, lock'] }
};
const T = {
  running: false, reps: 0, phase: -1, phaseStart: 0, timer: null,
  reset() { this.stop(); this.reps = 0; this.phase = -1; },
  start() {
    if (this.running) return; this.running = true;
    if (S.active && !S.active.setStart) S.active.setStart = Date.now();
    const L = VL(), m = breathMode();
    // 3-second countdown every time, also when resuming, so you can unrack or reset your grip
    this.phase = -2; this.phaseStart = Date.now(); vib(30); speak(this.reps === 0 ? L.setup[m] + ' ' + L.go : L.go);
    this.timer = setInterval(() => this.tick(), 100); updateSetUi();
  },
  stop() { const was = this.running; this.running = false; if (this.timer) clearInterval(this.timer); this.timer = null; if (was) { this.phase = -1; try { speechSynthesis.cancel(); } catch (e) {} } },
  restart() { this.stop(); this.reps = 0; this.phase = -1; this.start(); updateSetUi(); },
  tick() {
    if (!S.active || S.view !== 'workout' || S.active.phase !== 'set') { this.stop(); return; }
    const P = phases(), L = VL(), m = breathMode();
    if (this.phase === -2) {
      if (Date.now() - this.phaseStart >= LEAD_MS) { this.phase = 0; this.phaseStart = Date.now(); vib(40); speak(L.lower[m]); }
      updateSetUi(); return;
    }
    if (this.phase >= P.length) this.phase = P.length - 1; // tempo changed mid-set
    if (Date.now() - this.phaseStart >= P[this.phase].d) {
      this.phase++; this.phaseStart = Date.now();
      if (this.phase >= P.length) {
        this.phase = 0; this.reps++;
        if (this.reps >= curEx().targetReps) { vib([300, 100, 300]); this.stop(); this.phase = -1; speak(L.done); updateSetUi(); return; }
      }
      const k = P[this.phase].k;
      vib(k === 'press' ? 60 : 25);
      if (k === 'lower') speak((this.reps === curEx().targetReps - 1 ? L.last : String(this.reps)) + '. ' + L.lower[m]);
      else speak(L[k][m]);
    }
    updateSetUi();
  }
};
function breathMode() { return S.profile.hypertension ? 'rhythm' : S.profile.mode; }

/* ---------- UI state helpers ---------- */
let R = {}; // live node refs for the current screen
function go(view, param) { if (view === 'lift' && param !== S.param) liftState.all = false; S.view = view; S.param = param == null ? null : param; S.modal = null; window.scrollTo(0, 0); render(); }
let toastTimer = null;
function showToast(msg) { S.toast = msg; renderToast(); clearTimeout(toastTimer); toastTimer = setTimeout(() => { S.toast = null; renderToast(); }, 4500); }
function openModal(m) { S.modal = m; render(); }

/* ---------- shared pieces ---------- */
const header = (eyebrow, title, back) => h('div', { cls: 'row' },
  back ? h('button', { cls: 'icon-btn', 'aria-label': 'Back', onClick: back }, icon('back')) : null,
  h('div', { cls: 'col grow' }, h('span', { cls: 'eyebrow' }, eyebrow), h('h1', null, title)));
function hrBadge() {
  const b = hrNow();
  return h('button', { cls: 'hrbadge', 'aria-label': 'Heart rate source', onClick: () => go('devices') },
    s('svg', { width: 12, height: 12, viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'currentColor' }, s('path', { d: ICONS.heart })),
    h('span', { cls: 'num', 'data-hr': '' }, b == null ? '—' : b));
}
function tabs() {
  const t = [['home', 'Home', 'home'], ['plan', 'Plan', 'cal'], ['history', 'History', 'clock'], ['stats', 'Progress', 'chart'], ['profile', 'Profile', 'user']];
  return h('nav', { cls: 'tabs', 'aria-label': 'Main navigation' }, t.map(([v, l, i]) =>
    h('button', { 'aria-current': S.view === v ? 'page' : null, onClick: () => go(v) }, icon(i), l)));
}
function polyline(svg, pts, opt) {
  // pts: [[x,y]] in data units; draws to the svg's real pixel size
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const W = svg.clientWidth || 320, H = svg.clientHeight || 60;
  if (!pts.length) return;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]).concat(opt.extraY || []);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - (opt.pad || 2), y1 = Math.max(...ys) + (opt.pad || 2);
  const X = x => x1 === x0 ? W - 4 : 4 + (x - x0) / (x1 - x0) * (W - 8), Y = y => H - 4 - (y - y0) / Math.max(1e-6, y1 - y0) * (H - 8);
  if (opt.refY != null) svg.appendChild(s('line', { x1: 0, x2: W, y1: Y(opt.refY), y2: Y(opt.refY), stroke: '#4A463E', 'stroke-dasharray': '3 4' }));
  svg.appendChild(s('polyline', { points: pts.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' '), fill: 'none', stroke: opt.color || '#C9A96E', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  if (opt.dots) for (const p of pts) svg.appendChild(s('circle', { cx: X(p[0]), cy: Y(p[1]), r: 2.5, fill: opt.color || '#C9A96E' }));
}

/* ---------- screens ---------- */
function weekStrip(wp, big) {
  const lbl = { done: 'Done', skipped: 'Skipped', missed: 'Missed', rest: 'Rest', free: 'Free', planned: '', makeup: 'Make-up' };
  return h('div', { cls: 'week' + (big ? ' big' : ''), role: 'list', 'aria-label': 'This week' }, wp.days.map(x => {
    const isToday = x.i === wp.today.i;
    const name = x.status === 'done' ? shortName(x.done[x.done.length - 1].routineId) : x.id ? shortName(x.id) : '';
    return h('div', { cls: 'day ' + x.status + (isToday ? ' today' : ''), role: 'listitem', 'aria-label': fmtDate(x.d, { weekday: 'long' }) + ': ' + (name || lbl[x.status]) + (x.status === 'makeup' ? ' (make-up)' : '') },
      h('span', { cls: 'dn' }, DOW[x.wd].slice(0, 1) + DOW[x.wd].slice(1).toLowerCase()), h('span', { cls: 'dd' }, x.d.getDate()),
      h('span', { cls: 'dw' }, x.status === 'done' ? '✓ ' + name : name || lbl[x.status]));
  }));
}
function workoutPreview(r, rd, extra) {
  const sug = r.ex.map(e => ({ e, sg: suggestion(e) })); const ups = sug.filter(x => x.sg.up).length;
  return h('div', { cls: 'card' },
    h('div', { cls: 'row between' }, h('div', { cls: 'col' }, h('span', { style: 'font-size:16px;font-weight:500' }, r.name),
      h('span', { cls: 'small mute' }, (r.focus ? r.focus + ' · ' : '') + r.ex.length + ' exercises' + (rd && rd.level === 'easy' ? ' · 1 set less each' : ''))),
      ups ? h('span', { cls: 'pill' }, ups + ' load increase' + (ups > 1 ? 's' : '')) : null),
    h('div', { cls: 'list' }, sug.map(({ e, sg }) => h('div', null, h('span', null, e.name), h('span', { cls: 'mute', style: 'white-space:nowrap' }, sg.up ? h('span', { style: 'color:var(--sage2)' }, '↑ ') : null,
      (rd && rd.level === 'easy' ? Math.max(2, e.sets - 1) : e.sets) + ' × ' + e.reps + ' · ' + fmtKg(sg.kg) + ' kg')))),
    extra);
}
const MOODS = [['Chest', ['Chest']], ['Back', ['Back']], ['Legs', ['Legs']], ['Shoulders', ['Shoulders']], ['Arms', ['Biceps', 'Triceps']], ['Full body', null]];
const DEDICATED = { Chest: 'chest_tri', Back: 'back_bi', Legs: 'legs', Shoulders: 'shoulders_core', Arms: 'arms', 'Full body': 'full_a' };
function moodWorkout(label, groups) {
  const ids = [...new Set([...S.plan.queue, ...cycleOf(), DEDICATED[label], ...S.customWorkouts.map(w => w.id), ...BUILTIN.map(w => w.id)])].filter(findWorkout);
  const fits = id => { const m = wMajors(id); return groups ? groups.some(g => m.has(g)) : (id.startsWith('full_') || m.size >= 4); };
  return ids.find(fits) || DEDICATED[label];
}
function quickPick(todayId) {
  const y = sessionsOn(dayKey(dayStart(Date.now(), -1))); const ym = y.length ? sMajors(y[y.length - 1]) : new Set();
  const go1 = id => { S.plan.override = { date: dayKey(Date.now()), id }; delete S.skips[dayKey(Date.now())]; save(); startWorkout(id); };
  return h('div', { cls: 'card', style: 'gap:8px' },
    h('div', { cls: 'row between' }, h('span', { style: 'font-weight:500' }, 'Or train by mood'), h('span', { cls: 'tiny mute' }, 'one tap starts')),
    h('div', { cls: 'moods' }, MOODS.map(([label, groups]) => {
      const id = moodWorkout(label, groups); const tired = groups ? groups.some(g => ym.has(g)) : false;
      return h('button', { cls: 'mood' + (id === todayId ? ' on' : ''), 'aria-label': 'Start ' + findWorkout(id).name, onClick: () => go1(id) },
        h('span', { cls: 'ml' }, label), h('span', { cls: 'mw' }, tired ? 'trained yesterday' : findWorkout(id).name));
    })),
    h('span', { cls: 'tiny mute' }, 'Your week re-plans itself around whatever you pick.'));
}
function viewHome() {
  const hour = new Date().getHours();
  const greet = (hour < 11 ? 'Good morning' : hour < 15 ? 'Good afternoon' : hour < 19 ? 'Good evening' : 'Good night') + (S.profile.name ? ', ' + S.profile.name : '');
  const rd = readiness(); const b = hrNow(); const wp = weekPlan(); const t = wp.today;
  let todayBlock;
  const startBtn = id => h('button', { cls: 'btn primary', onClick: () => startWorkout(id) }, icon('play', { style: 'fill:currentColor;stroke:none;width:16px' }), 'Start workout');
  if (S.active) {
    todayBlock = [h('h2', null, 'Workout in progress'),
      h('div', { cls: 'card' }, h('div', { cls: 'col' }, h('span', { style: 'font-size:16px;font-weight:500' }, S.active.routineName), h('span', { cls: 'small mute' }, 'Started ' + fmtClock(S.active.start))),
        h('div', { cls: 'list' }, S.active.exercises.map(e => h('div', null, h('span', null, e.name), h('span', { cls: 'mute' }, e.sets.length + ' / ' + e.targetSets + ' sets'))))),
      h('button', { cls: 'btn primary', onClick: () => go('workout') }, icon('play', { style: 'fill:currentColor;stroke:none;width:16px' }), 'Resume workout')];
  } else if (t.id) {
    const r = routine(t.id);
    todayBlock = [h('div', { cls: 'row between base' }, h('h2', null, t.status === 'makeup' ? 'Make-up workout' : "Today's workout"), t.chosen ? h('span', { cls: 'pill breath' }, t.countsAs ? 'Counts as ' + shortName(t.countsAs) : 'Your pick') : null),
      h('button', { cls: 'btn primary big', onClick: () => startWorkout(t.id) }, icon('play', { style: 'fill:currentColor;stroke:none;width:18px' }), h('span', { cls: 'col', style: 'align-items:flex-start;gap:0' }, h('span', null, 'Start ' + r.name), h('span', { cls: 'tiny', style: 'letter-spacing:.04em;text-transform:none;font-weight:500;opacity:.8' }, r.ex.length + ' exercises · ' + (r.focus || '')))),
      h('div', { cls: 'grid2' }, h('button', { cls: 'btn ghost small', onClick: skipToday }, icon('skip'), 'Skip today'), h('button', { cls: 'btn ghost small', onClick: () => openModal('swap') }, icon('swap'), 'Swap')),
      wp.swapNote ? h('span', { cls: 'small ink2' }, findWorkout(wp.swapNote.moved).name + ' moves to your next day: you trained ' + wp.swapNote.because + ' yesterday.') : null,
      quickPick(t.id),
      h('details', { cls: 'card', style: 'gap:0' }, h('summary', { style: 'cursor:pointer;min-height:28px;font-weight:500' }, 'What is in ' + r.name), workoutPreview(r, rd))];
  } else {
    const nextId = wp.next ? wp.next.id : S.plan.queue[0];
    const nextDay = wp.next ? wp.next.d : nextTrainingAfterToday();
    const head = t.status === 'done' ? 'Done for today' : t.status === 'skipped' ? 'Skipped today' : t.status === 'free' ? 'Weekly goal reached' : 'Rest day';
    const sub = t.status === 'done' ? 'Nice work. Recovery is when you get stronger.' : t.status === 'skipped' ? 'No problem: ' + findWorkout(nextId).name + ' is waiting for ' + fmtDate(nextDay, { weekday: 'long' }) + '.'
      : t.status === 'free' ? 'You hit ' + wp.goal + ' sessions this week. Rest, or train for bonus volume.' : 'Next up: ' + findWorkout(nextId).name + ' on ' + fmtDate(nextDay, { weekday: 'long' }) + '.';
    todayBlock = [h('h2', null, head), h('div', { cls: 'card' }, h('span', { cls: 'small ink2' }, sub),
      t.status === 'skipped' ? h('button', { cls: 'btn ghost small', onClick: unskipToday }, 'Undo skip') : null,
      h('div', { cls: 'grid2' }, h('button', { cls: 'btn ghost small', onClick: () => startWorkout(nextId) }, 'Train anyway'), h('button', { cls: 'btn ghost small', onClick: () => openModal('swap') }, 'Pick workout'))), quickPick(null)];
  }
  return [
    h('div', { cls: 'row between' },
      h('div', { cls: 'col' }, h('span', { cls: 'eyebrow' }, fmtDate(Date.now(), { weekday: 'long', day: 'numeric', month: 'long' })), h('h1', null, greet)),
      h('button', { cls: 'icon-btn', 'aria-label': 'Devices', onClick: () => go('devices') }, icon('bt'))),
    todayBlock,
    h('button', { cls: 'card row', style: 'flex-direction:row;text-align:left', onClick: () => go('devices') },
      h('div', { cls: 'orb', style: 'width:40px;height:40px;border-color:var(--goldline);color:var(--gold)' }, icon('heart')),
      h('div', { cls: 'col grow' }, h('span', { style: 'font-weight:500' }, HR.source ? HR.name : 'No heart rate sensor'),
        h('span', { cls: 'small mute' }, HR.source === 'ble' ? 'Live via Bluetooth' + (HR.battery != null ? ' · battery ' + HR.battery + '%' : '') : HR.source === 'sim' ? 'Demo mode' : 'Tap to connect your Garmin')),
      h('span', { cls: 'row base', style: 'gap:4px' }, h('span', { cls: 'num', style: 'font-size:30px;color:var(--gold)', 'data-hr': '' }, b == null ? '—' : b), h('span', { cls: 'tiny mute' }, 'BPM'))),
    h('button', { cls: 'card', style: 'text-align:left', onClick: () => go('plan') },
      h('div', { cls: 'row between' }, h('span', { cls: 'eyebrow' }, 'This week · ' + programOf().name), h('span', { cls: 'small', style: 'color:var(--gold)' }, wp.done + ' / ' + wp.goal)),
      weekStrip(wp), h('span', { cls: 'small', style: 'color:' + (wp.tone === 'warn' ? 'var(--warn)' : 'var(--ink2)') }, wp.msg)),
    rd ? h('div', { cls: 'card ' + (rd.level === 'good' ? 'sage' : 'warn'), style: rd.level === 'good' ? null : 'flex-direction:column;align-items:stretch' },
      h('div', { cls: 'row between' }, h('span', { cls: 'eyebrow', style: 'color:inherit' }, "Today's readiness"), h('button', { cls: 'small', style: 'color:var(--gold);min-height:32px', onClick: () => openModal('checkin') }, 'Edit')),
      h('div', { cls: 'row base wrap' }, h('span', { cls: 'num it', style: 'font-size:34px;color:' + (rd.level === 'good' ? 'var(--sage2)' : 'var(--warn)') }, rd.label),
        h('span', { cls: 'small ink2' }, 'Sleep ' + rd.sleep + (rd.rhr != null ? ' · RHR ' + rd.rhr + (rd.base != null ? ' (avg ' + rd.base + ')' : '') : ''))),
      h('span', { cls: 'small ink2' }, rd.text))
      : h('button', { cls: 'card sage', style: 'text-align:left', onClick: () => openModal('checkin') },
        h('span', { cls: 'eyebrow', style: 'color:var(--sage)' }, "Today's readiness"),
        h('span', { style: 'font-weight:500' }, 'Do your 1-minute morning check-in'),
        h('span', { cls: 'small ink2' }, 'Sleep, soreness and resting heart rate decide whether to push or hold back today.')),
    !storageOk ? h('p', { cls: 'tiny mute' }, 'Storage is unavailable in this view, so workouts will not be kept after you close it.') : null
  ];
}

function viewPlan() {
  const wp = weekPlan(); const prog = programOf(); const cyc = cycleOf();
  const dayOrder = [1, 2, 3, 4, 5, 6, 0];
  const upcoming = []; { let q = wp.upcoming.slice(); while (q.length < 6) q = q.concat(cyc); for (const x of wp.days) if (x.id && x.i >= wp.today.i) upcoming.push({ id: x.id, when: x.i === wp.today.i ? 'Today' : fmtDate(x.d, { weekday: 'long' }), mk: x.status === 'makeup' });
    for (const id of q.slice(0, Math.max(0, 5 - upcoming.length))) upcoming.push({ id, when: 'Next week' }); }
  const mine = S.customWorkouts;
  return [
    header('Plan', 'Your week'),
    h('div', { cls: 'card' },
      h('div', { cls: 'row between' }, h('span', { style: 'font-weight:500' }, wp.done + ' of ' + wp.goal + ' workouts'), h('span', { cls: 'small mute' }, prog.name)),
      weekStrip(wp, true), h('span', { cls: 'small', style: 'color:' + (wp.tone === 'warn' ? 'var(--warn)' : 'var(--ink2)') }, wp.msg)),
    h('div', { cls: 'card' }, h('span', { style: 'font-weight:500' }, 'Up next'),
      h('div', { cls: 'list' }, upcoming.map(u => h('div', null, h('span', null, findWorkout(u.id).name), h('span', { cls: 'mute' }, u.when + (u.mk ? ' · make-up' : ''))))),
      h('span', { cls: 'tiny mute' }, 'Workouts run in order like a queue. Skip a day and the same workout simply waits for your next training day.')),
    h('div', { cls: 'card' }, h('span', { style: 'font-weight:500' }, 'Training days'),
      h('div', { cls: 'chips', role: 'group', 'aria-label': 'Training days' }, dayOrder.map(d => h('button', { 'aria-pressed': S.plan.days.includes(d) ? 'true' : 'false', onClick: () => {
        const on = S.plan.days.includes(d); if (on && S.plan.days.length === 1) { showToast('Keep at least one training day.'); return; }
        S.plan.days = on ? S.plan.days.filter(x => x !== d) : S.plan.days.concat(d); save(); render(); } }, DOW[d]))),
      h('span', { cls: 'small ink2' }, 'Weekly goal: ' + S.plan.days.length + ' workout' + (S.plan.days.length > 1 ? 's' : '') + '. ' + (S.plan.days.length < cyc.length ? 'Your rotation has ' + cyc.length + ' workouts, so it carries on into next week.' : '')),
      h('div', { cls: 'row between' }, h('div', { cls: 'col' }, h('span', { style: 'font-weight:500' }, 'Make-up days'), h('span', { cls: 'small mute' }, 'If you skip, suggest a rest day to catch up so the weekly goal still lands')),
        h('button', { cls: 'switch', role: 'switch', 'aria-checked': S.plan.makeup ? 'true' : 'false', 'aria-label': 'Make-up days', onClick: () => { S.plan.makeup = !S.plan.makeup; save(); render(); } }, h('span')))),
    h('h2', null, 'Program'),
    PROGRAMS.map(p => h('button', { cls: 'card' + (p.id === prog.id ? ' gold' : ''), style: 'text-align:left;gap:4px', 'aria-pressed': p.id === prog.id ? 'true' : 'false', onClick: () => { if (p.id !== prog.id) { setProgram(p.id); render(); showToast(p.name + ' selected. Training days set to ' + p.days.map(d => DOW[d]).join(', ') + '; change them any time.'); } } },
      h('div', { cls: 'row between' }, h('span', { style: 'font-weight:500' }, p.name), h('span', { cls: 'pill' + (p.id === prog.id ? '' : ' breath') }, p.id === prog.id ? 'Current' : p.id === 'custom' ? 'Custom' : p.days.length + ' days')),
      h('span', { cls: 'small ink2' }, p.note), h('span', { cls: 'tiny mute' }, p.level + (p.id === 'custom' ? '' : ' · ' + p.cycle.map(id => findWorkout(id).name).join(' → '))))),
    prog.id === 'custom' ? h('div', { cls: 'card gold' }, h('span', { style: 'font-weight:500' }, 'My rotation'),
      h('div', { cls: 'list' }, S.plan.customCycle.map((id, i) => h('div', { style: 'align-items:center' }, h('span', null, (i + 1) + '. ' + findWorkout(id).name),
        h('span', { cls: 'row', style: 'gap:4px' },
          h('button', { cls: 'icon-btn', style: 'width:36px;height:36px', 'aria-label': 'Move up', disabled: i === 0 || null, onClick: () => { const c = S.plan.customCycle; [c[i - 1], c[i]] = [c[i], c[i - 1]]; S.plan.queue = []; ensureQueue(); save(); render(); } }, icon('upar')),
          h('button', { cls: 'icon-btn', style: 'width:36px;height:36px', 'aria-label': 'Remove', onClick: () => { if (S.plan.customCycle.length === 1) { showToast('Keep at least one workout.'); return; } S.plan.customCycle.splice(i, 1); S.plan.queue = []; ensureQueue(); save(); render(); } }, icon('x')))))),
      h('label', { cls: 'field' }, 'Add a workout to the rotation', h('select', { onChange: e => { if (!e.target.value) return; S.plan.customCycle.push(e.target.value); S.plan.queue = []; ensureQueue(); save(); render(); } },
        h('option', { value: '' }, 'Choose…'), allWorkouts().map(w => h('option', { value: w.id }, w.name))))) : null,
    h('div', { cls: 'row between base' }, h('h2', null, 'Workouts'), h('button', { cls: 'small', style: 'color:var(--gold);min-height:44px', onClick: () => { wdraft = null; go('wedit', 'new'); } }, '+ Create workout')),
    mine.length ? [h('span', { cls: 'eyebrow' }, 'Mine'), mine.map(w => wRow(w))] : h('span', { cls: 'small mute' }, 'Build your own workout, or open any workout below and tap "Duplicate & edit".'),
    h('span', { cls: 'eyebrow' }, 'Built in'), BUILTIN.map(w => wRow(w)),
    h('button', { cls: 'small', style: 'color:var(--mute);min-height:44px', onClick: () => { S.plan.queue = cycleOf().slice(); S.plan.override = null; save(); render(); showToast('Rotation restarted from ' + findWorkout(S.plan.queue[0]).name + '.'); } }, 'Restart rotation from the first workout')
  ];
}
const wRow = w => h('button', { cls: 'card', style: 'flex-direction:row;align-items:center;text-align:left', onClick: () => { wdraft = null; go('wedit', w.id); } },
  h('div', { cls: 'col grow' }, h('span', { style: 'font-weight:500' }, w.name), h('span', { cls: 'small mute' }, (w.focus ? w.focus + ' · ' : '') + w.ex.length + ' exercises')), icon('chev', { style: 'color:var(--mute)' }));

let wdraft = null;
function viewWorkoutEdit() {
  const id = S.param; const src = id === 'new' ? null : findWorkout(id);
  if (id !== 'new' && !src) { S.view = 'plan'; return viewPlan(); }
  if (src && src.builtin) {
    return [header('Workout', src.name, () => go('plan')),
      h('span', { cls: 'small ink2', style: 'margin-top:-8px' }, src.focus),
      h('div', { cls: 'card' }, h('div', { cls: 'list' }, src.ex.map(e => h('div', null, h('span', null, e.name), h('span', { cls: 'mute' }, e.sets + ' × ' + e.reps + ' · ' + lib(e.name)[0]))))),
      h('button', { cls: 'btn primary', onClick: () => { S.plan.override = { date: dayKey(Date.now()), id: src.id }; delete S.skips[dayKey(Date.now())]; save(); go('home'); } }, 'Do this today'),
      h('button', { cls: 'btn ghost', onClick: () => { wdraft = { id: 'new', name: src.name + ' (mine)', ex: src.ex.map(e => ({ ...e })) }; go('wedit', 'new'); } }, 'Duplicate & edit')];
  }
  if (!wdraft || wdraft.id !== id) wdraft = src ? { id: src.id, name: src.name, ex: src.ex.map(e => ({ ...e })) } : { id: 'new', name: '', ex: [] };
  const d = wdraft;
  const numIn = (e, key, min, max, label) => h('input', { type: 'number', inputmode: 'numeric', min, max, value: e[key], 'aria-label': label, style: 'text-align:center;padding:0 4px', onChange: ev => { e[key] = Math.round(num(ev.target.value, min, max, e[key])); } });
  const groupsSel = (onPick, label) => h('select', { 'aria-label': label, onChange: ev => { if (ev.target.value) onPick(ev.target.value); } }, h('option', { value: '' }, label),
    GROUPS.map(g => h('optgroup', { label: g }, Object.keys(LIB).filter(n => LIB[n][0] === g).map(n => h('option', { value: n }, n)))));
  return [
    header(src ? 'Edit workout' : 'New workout', d.name || 'Untitled', () => go('plan')),
    h('label', { cls: 'field' }, 'Name', h('input', { type: 'text', maxlength: 40, value: d.name, placeholder: 'e.g. Chest & Triceps (mine)', onInput: ev => { d.name = ev.target.value; } })),
    d.ex.length ? null : h('span', { cls: 'small mute' }, 'Add exercises below. Weights start from sensible defaults and Tempo suggests increases as you progress.'),
    d.ex.map((e, i) => h('div', { cls: 'card', style: 'gap:8px' },
      h('div', { cls: 'row between' }, h('div', { cls: 'col' }, h('span', { style: 'font-weight:500' }, (i + 1) + '. ' + e.name), h('span', { cls: 'tiny mute' }, lib(e.name)[0])),
        h('span', { cls: 'row', style: 'gap:4px' },
          h('button', { cls: 'icon-btn', style: 'width:36px;height:36px', 'aria-label': 'Move up', disabled: i === 0 || null, onClick: () => { [d.ex[i - 1], d.ex[i]] = [d.ex[i], d.ex[i - 1]]; render(); } }, icon('upar')),
          h('button', { cls: 'icon-btn', style: 'width:36px;height:36px', 'aria-label': 'Move down', disabled: i === d.ex.length - 1 || null, onClick: () => { [d.ex[i + 1], d.ex[i]] = [d.ex[i], d.ex[i + 1]]; render(); } }, icon('dnar')),
          h('button', { cls: 'icon-btn', style: 'width:36px;height:36px', 'aria-label': 'Remove ' + e.name, onClick: () => { d.ex.splice(i, 1); render(); } }, icon('trash')))),
      h('div', { cls: 'grid2' }, h('label', { cls: 'field' }, 'Sets', numIn(e, 'sets', 1, 10, 'Sets for ' + e.name)), h('label', { cls: 'field' }, 'Reps', numIn(e, 'reps', 1, 50, 'Reps for ' + e.name))))),
    d.ex.length < 20 ? groupsSel(n => { d.ex.push({ name: n, sets: 3, reps: 10 }); render(); }, '+ Add exercise') : null,
    h('button', { cls: 'btn primary', onClick: () => {
      const name = d.name.trim().slice(0, 40); if (!name) { showToast('Give the workout a name.'); return; } if (!d.ex.length) { showToast('Add at least one exercise.'); return; }
      const focusGroups = [...majorsOf(d.ex.map(e => e.name))].join(', ');
      if (src) Object.assign(src, { name, ex: d.ex.map(e => ({ ...e })), focus: focusGroups });
      else { const w = { id: 'c_' + uid().replace(/[^a-z0-9]/g, '').slice(0, 20), name, short: name.split(/\s+/)[0].slice(0, 6), focus: focusGroups, builtin: false, ex: d.ex.map(e => ({ ...e })) }; S.customWorkouts.push(w);
        if (programOf().id === 'custom') { S.plan.customCycle.push(w.id); S.plan.queue = []; ensureQueue(); } }
      save(); wdraft = null; go('plan'); showToast('Saved ' + name + (programOf().id === 'custom' || src ? '.' : '. Add it to a plan with "My own plan", or swap it in on any day.'));
    } }, 'Save workout'),
    src ? h('button', { cls: 'btn ghost', onClick: () => { S.plan.override = { date: dayKey(Date.now()), id: src.id }; delete S.skips[dayKey(Date.now())]; save(); go('home'); } }, 'Do this today') : null,
    src ? h('button', { cls: 'btn ghost small', style: 'color:var(--red);border-color:#5A3A33', onClick: () => openModal('delw') }, 'Delete workout') : null
  ];
}

function viewWorkout() {
  const a = S.active; if (!a) { S.view = 'home'; return viewHome(); }
  const top = h('div', { cls: 'row between' },
    h('button', { cls: 'icon-btn', 'aria-label': 'Home', onClick: () => { T.stop(); go('home'); } }, icon('back')),
    h('span', { cls: 'small mute', style: 'letter-spacing:.1em;text-align:center', ref: el => R.clock = el }, a.routineName.toUpperCase() + ' · ' + fmtTime((Date.now() - a.start) / 1000)),
    hrBadge());
  return [top, a.phase === 'rest' ? viewRest() : viewSet(curEx())];
}
const chip = (label, onClick, aria) => h('button', { cls: 'chip', 'aria-label': aria || label, onClick }, label, h('span', { cls: 'caret', 'aria-hidden': 'true' }, '▾'));
function viewSet(ex) {
  const a = S.active; const mode = breathMode(); const setNo = ex.sets.length + 1; const extra = ex.sets.length >= ex.targetSets;
  const C = 2 * Math.PI * 47; const tp = TEMPOS[S.profile.tempo];
  return h('div', { cls: 'workout' },
    h('div', { cls: 'col', style: 'gap:4px' },
      h('div', { cls: 'row between' }, h('span', { cls: 'eyebrow' }, extra ? 'Extra set ' + setNo : 'Set ' + setNo + ' of ' + ex.targetSets),
        h('button', { cls: 'small', style: 'color:var(--gold);min-height:36px', onClick: () => openModal('exlist') }, 'Exercise ' + (a.exIdx + 1) + ' of ' + a.exercises.length + ' ▾')),
      h('h1', { style: 'font-size:32px' }, ex.name),
      h('button', { cls: 'target', onClick: () => openModal('target'), 'aria-label': 'Change weight or reps for this set' },
        h('span', { cls: 'num', style: 'font-size:26px' }, fmtKg(ex.kg) + ' kg × ' + ex.targetReps),
        ex.suggestUp ? h('span', { cls: 'pill sage' }, '+' + fmtKg(ex.inc) + ' kg') : null,
        h('span', { cls: 'small', style: 'color:var(--gold);margin-left:auto' }, 'Change')),
      lastLine(ex.name)),
    h('button', { cls: 'ring big', 'aria-label': 'Tap to start or pause', onClick: () => { T.running ? T.stop() : T.start(); updateSetUi(); } },
      s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, s('circle', { cx: 50, cy: 50, r: 47, fill: 'none', stroke: '#24302F', 'stroke-width': 1 }),
        s('circle', { cx: 50, cy: 50, r: 47, fill: 'none', stroke: '#9FB8C4', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-dasharray': '0 ' + C, ref: el => { R.arc = el; R.C = C; } })),
      h('span', { cls: 'core breathcore', ref: el => R.core = el, 'aria-live': 'polite' },
        h('span', { cls: 'tiny', style: 'letter-spacing:.2em;color:var(--breath)', ref: el => R.cue0 = el }),
        h('span', { cls: 'num it', style: 'font-size:30px;color:var(--breath2)', ref: el => R.cue1 = el }),
        h('span', { cls: 'small', style: 'color:#B8B1A5', ref: el => R.cue2 = el }),
        h('span', { cls: 'tiny', style: 'color:var(--mute);margin-top:4px', ref: el => R.hint = el }))),
    h('div', { cls: 'reprow' },
      h('button', { cls: 'icon-btn', 'aria-label': 'One rep less', onClick: () => { T.reps = Math.max(0, T.reps - 1); updateSetUi(); } }, '−'),
      h('span', { cls: 'row base', style: 'gap:6px' }, h('span', { cls: 'num', style: 'font-size:52px', ref: el => R.reps = el }, '0'), h('span', { cls: 'mute', style: 'letter-spacing:.1em' }, '/ ' + ex.targetReps + ' REPS')),
      h('button', { cls: 'icon-btn', 'aria-label': 'One rep more', onClick: () => { T.reps = Math.min(50, T.reps + 1); updateSetUi(); } }, '+')),
    h('div', { cls: 'tempo', ref: el => R.tempo = el, style: 'grid-template-columns:' + phases().map(p => p.d / 1000 + 'fr').join(' ') }, phases().map(() => h('i'))),
    h('div', { cls: 'chips2' },
      chip(mode === 'brace' ? 'Bracing' : 'Rhythmic', () => openModal('setopts'), 'Breathing mode'),
      chip('Tempo ' + tp.t.join('-'), () => openModal('setopts'), 'Tempo'),
      chip(S.profile.voice === 'off' ? 'Voice off' : S.profile.voice === 'id' ? 'Suara ID' : 'Voice EN', () => openModal('setopts'), 'Voice')),
    mode === 'brace' ? h('span', { cls: 'tiny', style: 'color:var(--warn);text-align:center' }, 'Breath holding spikes blood pressure. Skip it if you have hypertension.') : null,
    h('div', { cls: 'actionbar', ref: el => R.bar = el }),
    h('button', { cls: 'small', style: 'color:var(--mute);min-height:40px', onClick: () => openModal('end') }, 'End workout'));
}
function setDone() {
  const ex = curEx(); const reps = T.reps > 0 ? T.reps : ex.targetReps;
  completeSet(ex.kg, reps);
}
function updateSetUi() {
  if (!R.cue1 || !S.active || S.active.phase !== 'set') return;
  const mode = breathMode(); const P = phases(); const key = T.phase === -2 ? 'ready' : T.phase < 0 ? 'idle' : (P[T.phase] || P[0]).k; const c = CUES[mode][key].slice();
  const target = curEx().targetReps; const finished = !T.running && T.reps >= target; const paused = !T.running && T.reps > 0 && !finished;
  if (key === 'ready') c[1] = String(Math.max(1, Math.ceil((LEAD_MS - (Date.now() - T.phaseStart)) / 1000)));
  if (key === 'idle') { if (finished) { c[0] = 'SET COMPLETE'; c[1] = 'Well done'; c[2] = 'log it below'; } else if (paused) { c[0] = 'PAUSED'; c[1] = 'Take a breath'; c[2] = 'reps are kept'; } }
  R.cue0.textContent = c[0]; R.cue1.textContent = c[1]; R.cue2.textContent = c[2];
  R.hint.textContent = T.running ? 'tap to pause' : finished ? '' : paused ? 'tap to resume' : 'tap to start';
  R.reps.textContent = T.reps;
  const frac = T.phase < 0 ? T.reps / target : (T.reps + Math.min(1, (P.slice(0, T.phase).reduce((t0, p) => t0 + p.d, 0) + (Date.now() - T.phaseStart)) / cycleMs())) / target;
  R.arc.setAttribute('stroke-dasharray', (clamp(frac, 0, 1) * R.C).toFixed(1) + ' ' + R.C);
  R.core.style.transform = key === 'lower' ? 'scale(1.04)' : key === 'press' ? 'scale(0.96)' : 'scale(1)';
  [...R.tempo.children].forEach((el, i) => el.classList.toggle('on', T.phase >= 0 && i <= T.phase));
  // the action bar changes with the state of the set; it is rebuilt only when that state changes
  const st = T.running ? 'run' : finished ? 'fin' : paused ? 'pause' : 'idle';
  const nDone = T.reps > 0 ? T.reps : target; const doneLabel = 'Done · ' + nDone + (nDone === 1 ? ' rep' : ' reps');
  if (R.bar.dataset.st === st && R.bar.dataset.dl === doneLabel) return;
  R.bar.dataset.st = st; R.bar.dataset.dl = doneLabel;
  while (R.bar.firstChild) R.bar.removeChild(R.bar.firstChild);
  const restart = h('button', { cls: 'btn ghost', onClick: () => T.restart() }, icon('restart'), 'Restart');
  const done = h('button', { cls: 'btn primary', onClick: setDone }, icon('check'), doneLabel);
  if (st === 'idle') append(R.bar, [h('button', { cls: 'btn primary big2', onClick: () => { T.start(); updateSetUi(); } }, icon('play', { style: 'fill:currentColor;stroke:none;width:16px' }), 'Start set'),
    h('button', { cls: 'btn ghost small', onClick: setDone }, 'No tempo, log ' + target + ' reps')]);
  else if (st === 'run') append(R.bar, [h('div', { cls: 'grid3b' }, restart, h('button', { cls: 'btn ghost', onClick: () => { T.stop(); updateSetUi(); } }, icon('pause'), 'Pause'), done)]);
  else if (st === 'pause') append(R.bar, [h('div', { cls: 'grid3b' }, restart, h('button', { cls: 'btn ghost', onClick: () => { T.start(); updateSetUi(); } }, icon('play', { style: 'fill:currentColor;stroke:none;width:14px' }), 'Resume'), done)]);
  else append(R.bar, [h('button', { cls: 'btn primary big2', onClick: setDone }, icon('check'), 'Log ' + T.reps + (T.reps === 1 ? ' rep' : ' reps')), h('button', { cls: 'btn ghost small', onClick: () => T.restart() }, icon('restart'), 'Redo this set')]);
}

function viewRest() {
  const a = S.active; const r = a.rest; const nt = nextTarget(); const ls = r.set; const lex = a.exercises.find(e => e.sets.includes(ls)) || curEx();
  const C = 2 * Math.PI * 47;
  return h('div', { cls: 'workout' },
    h('div', { cls: 'col', style: 'gap:6px' },
      h('h1', null, 'Rest'),
      h('button', { cls: 'target', onClick: () => openModal('editset'), 'aria-label': 'Edit the set you just logged' },
        icon('check', { style: 'color:var(--sage2)' }), h('span', { cls: 'small ink2' }, 'Logged ' + lex.name + ' · '), h('span', { cls: 'num', style: 'font-size:20px' }, fmtKg(ls.kg) + ' kg × ' + ls.reps),
        h('span', { cls: 'small', style: 'color:var(--gold);margin-left:auto' }, 'Edit'))),
    h('div', { cls: 'col', style: 'align-items:center;gap:8px' },
      h('div', { cls: 'ring' },
        s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, s('circle', { cx: 50, cy: 50, r: 47, fill: 'none', stroke: '#2C2A26', 'stroke-width': 1 }),
          s('circle', { cx: 50, cy: 50, r: 47, fill: 'none', stroke: '#C9A96E', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-dasharray': '0 ' + C, ref: el => { R.arc = el; R.C = C; } })),
        h('div', { cls: 'core' },
          h('span', { cls: 'tiny mute', style: 'letter-spacing:.2em', ref: el => R.rlabel = el }, 'CURRENT HR'),
          h('span', { cls: 'num', style: 'font-size:72px;color:var(--gold)', ref: el => R.rbig = el }, '—'),
          h('span', { cls: 'small ink2', ref: el => R.rsub = el }))),
      h('div', { cls: 'row small mute', style: 'gap:18px' }, h('span', null, 'Elapsed ', h('strong', { style: 'color:var(--ink);font-weight:600', ref: el => R.el = el }, '0:00')),
        h('span', { ref: el => R.rmin = el }), h('span', { ref: el => R.rmax = el }))),
    h('div', { cls: 'card breath', style: 'flex-direction:row;align-items:center;gap:14px' },
      h('div', { cls: 'orb' }, h('span', { ref: el => R.orb = el })),
      h('div', { cls: 'col' }, h('span', { cls: 'tiny', style: 'letter-spacing:.2em;color:var(--breath)' }, 'RECOVERY BREATHING'),
        h('span', { cls: 'num it', style: 'font-size:24px;color:var(--breath2)', ref: el => R.btxt = el }, 'Breathe in… 4'),
        h('span', { cls: 'small', style: 'color:#B8B1A5' }, 'In for 4, out for 6.'))),
    h('details', { cls: 'card', style: 'gap:0' }, h('summary', { style: 'cursor:pointer;font-size:13px', ref: el => R.dropSum = el }, 'Heart rate this rest · ', h('span', { style: 'color:var(--sage2)', ref: el => R.drop = el }, '—')),
      h('div', { cls: 'fig', style: 'height:52px;margin-top:8px' }, s('svg', { role: 'img', 'aria-label': 'Heart rate during this rest', ref: el => R.chart = el })),
      h('span', { cls: 'tiny mute' }, 'Dashed line = ready threshold (' + S.profile.readyHr + ' bpm)')),
    h('div', { cls: 'actionbar' },
      nt ? h('span', { cls: 'small mute', style: 'text-align:center' }, 'Next: ' + nt.ex.name + ' · set ' + nt.setNo + ' · ' + fmtKg(nt.ex.kg) + ' kg × ' + nt.ex.targetReps) : null,
      h('div', { cls: 'grid3b', style: 'grid-template-columns:1fr 2fr' },
        h('button', { cls: 'btn ghost', onClick: () => { r.extra += 30; r.notified = false; updateRestUi(); } }, '+30 sec'),
        h('button', { cls: 'btn primary', ref: el => R.go = el, onClick: startNextSet }, icon('play', { style: 'fill:currentColor;stroke:none;width:14px' }), 'Next set'))),
    h('button', { cls: 'small', style: 'color:var(--mute);min-height:40px', onClick: () => openModal('end') }, 'End workout'));
}
function updateRestUi() {
  const a = S.active; if (!a || a.phase !== 'rest' || !R.rbig) return;
  const r = a.rest; const p = S.profile; const el = (Date.now() - r.start) / 1000; const hr = hrNow();
  const minT = p.restMin + r.extra, maxT = p.restMax + r.extra;
  let ready, frac;
  if (hr != null) {
    ready = (el >= minT && hr <= p.readyHr) || el >= maxT;
    const span = r.hrAtEnd != null ? Math.max(1, r.hrAtEnd - p.readyHr) : 1;
    frac = r.hrAtEnd != null && r.hrAtEnd > p.readyHr ? (r.hrAtEnd - hr) / span : el / minT;
    frac = Math.max(Math.min(frac, 1) * (el >= minT ? 1 : 0.999), el / maxT);
    R.rlabel.textContent = ready ? 'READY' : 'CURRENT HR'; R.rbig.textContent = hr;
    R.rsub.textContent = ready ? 'start your next set' : el < minT && hr <= p.readyHr ? 'minimum rest ' + fmtTime(minT) : 'target below ' + p.readyHr;
    R.rmin.textContent = 'Min ' + fmtTime(minT); R.rmax.textContent = 'Max ' + fmtTime(maxT);
    if (r.hrAtEnd != null) { R.drop.textContent = (r.hrAtEnd - hr >= 0 ? '−' : '+') + Math.abs(r.hrAtEnd - hr) + ' bpm'; R.drop.style.color = r.hrAtEnd - hr >= 0 ? 'var(--sage2)' : 'var(--mute)'; }
    if (el >= 60 && r.set && r.set.drop60 == null && r.hrAtEnd != null) { r.set.drop60 = r.hrAtEnd - hr; save(); }
  } else {
    const fixed = p.restNoHr + r.extra; ready = el >= fixed; frac = el / fixed;
    R.rlabel.textContent = ready ? 'READY' : 'REST LEFT'; R.rbig.textContent = ready ? '0:00' : fmtTime(fixed - el);
    R.rsub.textContent = 'no heart rate · fixed ' + fmtTime(fixed); R.rmin.textContent = ''; R.rmax.textContent = '';
  }
  R.el.textContent = fmtTime(el);
  R.arc.setAttribute('stroke-dasharray', (clamp(frac, 0, 1) * R.C).toFixed(1) + ' ' + R.C);
  R.arc.setAttribute('stroke', ready ? '#A9BFA0' : '#C9A96E'); R.rbig.style.color = ready ? 'var(--sage2)' : 'var(--gold)';
  if (ready && !r.notified) { r.notified = true; const nt = nextTarget(); notify(nt ? 'Ready for set ' + nt.setNo : 'Ready', hr != null ? 'HR ' + hr + ' bpm, you have recovered.' : 'Rest time is up.'); }
  if (R.chart && r.samples.length > 1) polyline(R.chart, r.samples.map(x => [x[0], x[1]]), { refY: p.readyHr, extraY: [p.readyHr], pad: 3 });
  // breathing guide: 4 s in, 6 s out
  const cyc = (el % 10); const inhale = cyc < 4;
  R.btxt.textContent = (inhale ? 'Breathe in… ' + Math.ceil(4 - cyc) : 'Breathe out… ' + Math.ceil(10 - cyc));
  const want = inhale ? 'in' : 'out';
  if (R.orb.dataset.p !== want) { if (S.profile.voiceRest && !ready && R.orb.dataset.p) speak(inhale ? VL().bin : VL().bout); R.orb.dataset.p = want; R.orb.style.transitionDuration = inhale ? '4s' : '6s'; R.orb.style.transform = inhale ? 'scale(1.55)' : 'scale(1)'; }
}

function viewSummary() {
  const se = S.sessions.find(x => x.id === S.param); if (!se) { S.view = 'history'; return viewHistory(); }
  const st = sessionStats(se);
  const recent = S.sessions.filter(x => x.start <= se.start).slice(-6).map(x => ({ id: x.id, rec: sessionStats(x).recovery }));
  const recVals = recent.map(x => x.rec).filter(x => x != null); const mxRec = Math.max(1, ...recVals);
  const firstRec = recVals[0];
  const zl = ['Light', 'Moderate', 'Hard', 'Max']; const zc = ['#4A463E', '#9FB8C4', '#C9A96E', '#C47A6A'];
  const zr = ['<' + st.edges[0], st.edges[0] + '–' + st.edges[1], st.edges[1] + '–' + st.edges[2], '>' + st.edges[2]];
  const ztot = st.zones.reduce((a, b) => a + b, 0);
  return [
    header('Workout complete', se.routineName, () => go('history')),
    h('span', { cls: 'small mute', style: 'margin-top:-8px' }, fmtDate(se.start, { weekday: 'long', day: 'numeric', month: 'short' }) + ' · ' + fmtClock(se.start) + '–' + fmtClock(se.end), se.easy ? ' · recovery day' : '', se.demo ? ' · sample data' : ''),
    h('div', { cls: 'grid3' }, [['Duration', st.minutes + ' min'], ['Volume', Math.round(st.volume).toLocaleString('en-US') + ' kg'], ['Avg HR', st.avgHr == null ? '—' : st.avgHr]].map(([l, v]) =>
      h('div', { cls: 'card', style: 'padding:12px;gap:2px' }, h('span', { cls: 'tiny mute', style: 'letter-spacing:.14em' }, l.toUpperCase()), h('span', { cls: 'num', style: 'font-size:24px' }, v)))),
    st.prs.length ? h('div', { cls: 'card goldbg', style: 'flex-direction:row;align-items:center;gap:12px' },
      h('div', { cls: 'orb', style: 'width:44px;height:44px;border-color:var(--gold);color:var(--gold)' }, icon('trophy')),
      h('div', { cls: 'col' }, st.prs.map(p => [h('span', { cls: 'num it', style: 'font-size:21px;color:var(--gold2)' }, 'New PR · ' + p.name),
        h('span', { cls: 'small', style: 'color:#D8CDB8' }, fmtKg(p.kg) + ' kg × ' + p.reps + ' · estimated 1RM ' + Math.round(p.e1) + ' kg')]))) : null,
    h('div', { cls: 'card' },
      h('div', { cls: 'row between base' }, h('span', { style: 'font-weight:500' }, 'HR recovery score'), h('span', { cls: 'small mute' }, 'drop within 60 sec')),
      st.recovery == null ? h('span', { cls: 'small mute' }, 'Connect a heart rate sensor and rest at least 60 seconds between sets to get this score.')
        : h('div', { cls: 'row base wrap' }, h('span', { cls: 'num', style: 'font-size:44px;color:var(--sage2)' }, '−' + st.recovery),
          h('span', { cls: 'small ink2' }, 'bpm' + (recVals.length > 1 ? ' · ' + (st.recovery >= firstRec ? 'up' : 'down') + ' from −' + firstRec + ' ' + (recent.length - 1) + ' sessions ago' : ''))),
      recVals.length > 1 ? h('div', { cls: 'bars' }, recent.map((x, i) => h('div', { cls: i === recent.length - 1 ? 'last' : null, style: 'height:' + (x.rec == null ? 3 : Math.max(6, x.rec / mxRec * 72)) + 'px', title: x.rec == null ? 'no data' : '−' + x.rec + ' bpm' }))) : null),
    ztot > 0 ? h('div', { cls: 'card' }, h('span', { style: 'font-weight:500' }, 'Time in HR zones'),
      h('div', { cls: 'zone' }, st.zones.map((z, i) => z > 0 ? h('div', { style: 'flex:' + z + ';background:' + zc[i] }) : null)),
      h('div', { cls: 'grid2 small ink2', style: 'gap:6px 12px' }, zl.map((l, i) => h('span', null, h('span', { style: 'display:inline-block;width:8px;height:8px;border-radius:4px;margin-right:6px;background:' + zc[i] }), l + ' ' + zr[i] + ' · ' + Math.round(st.zones[i] / 60) + ' min')))) : null,
    h('div', { cls: 'card' }, h('span', { style: 'font-weight:500' }, 'Sets'),
      h('div', { cls: 'list' }, se.exercises.filter(e => e.sets.length).map(e => h('div', null, h('span', null, e.name), h('span', { cls: 'mute', style: 'text-align:right' }, e.sets.map(x => fmtKg(x.kg) + '×' + x.reps).join('  ')))))),
    h('p', { cls: 'tiny mute', style: 'text-align:center;margin:0' }, 'Heart rate figures are training guidance only, not a medical device.'),
    h('button', { cls: 'btn primary', onClick: () => go('home') }, 'Back to home')
  ];
}

function viewHistory() {
  const list = S.sessions.slice().reverse();
  return [
    header('History', 'Your workouts'),
    list.length ? null : h('div', { cls: 'card' }, h('span', { style: 'font-weight:500' }, 'No workouts yet'),
      h('span', { cls: 'small ink2' }, 'Finish your first session and it will appear here. Want to look around first? Load 12 weeks of sample workouts.'),
      h('button', { cls: 'btn ghost small', onClick: loadDemo }, 'Load sample data')),
    list.map(se => { const st = sessionStats(se); return h('button', { cls: 'card', style: 'flex-direction:row;align-items:center;text-align:left', onClick: () => go('summary', se.id) },
      h('div', { cls: 'col grow' }, h('span', { style: 'font-weight:500' }, se.routineName), h('span', { cls: 'small mute' }, fmtDate(se.start) + ' · ' + st.minutes + ' min · ' + Math.round(st.volume).toLocaleString('en-US') + ' kg' + (se.demo ? ' · sample' : ''))),
      st.prs.length ? h('span', { cls: 'pill' }, st.prs.length + ' PR') : null, icon('chev', { style: 'color:var(--mute)' })); })
  ];
}

const PERIODS = { '4w': 28, '12w': 84, all: 1e5 };
let statsState = { period: '12w', lift: null, fmt: 'pdf' };
function viewStats() {
  const since = Date.now() - PERIODS[statsState.period] * 864e5;
  const sess = S.sessions.filter(x => x.start >= since);
  const lifts = {};
  for (const se of sess) for (const e of se.exercises) for (const x of e.sets) {
    const v = e1rm(x.kg, x.reps); (lifts[e.name] = lifts[e.name] || { pts: [], count: 0 }).count++;
    const pts = lifts[e.name].pts; const last = pts[pts.length - 1];
    if (last && last[2] === se.id) last[1] = Math.max(last[1], v); else pts.push([se.start, v, se.id]);
  }
  const names = Object.keys(lifts).sort((a, b) => lifts[b].count - lifts[a].count);
  if (!statsState.lift || !lifts[statsState.lift]) statsState.lift = names.find(n => /Bench|Squat|Deadlift/.test(n)) || names[0] || null;
  const L = statsState.lift && lifts[statsState.lift];
  const cur = L ? L.pts[L.pts.length - 1][1] : 0, first = L ? L.pts[0][1] : 0;
  const main = ['Squat', 'Deadlift', 'Bench Press', 'Overhead Press'].filter(n => lifts[n]).concat(names.filter(n => !['Squat', 'Deadlift', 'Bench Press', 'Overhead Press'].includes(n)));
  // weekly volume, last 8 weeks
  const wk = []; const now = Date.now();
  for (let i = 7; i >= 0; i--) { const a0 = now - (i + 1) * 7 * 864e5, a1 = now - i * 7 * 864e5; wk.push(S.sessions.filter(x => x.start >= a0 && x.start < a1).reduce((t, x) => t + sessionStats(x).volume, 0)); }
  const wmx = Math.max(1, ...wk);
  // HR insight: sleep vs recovery
  const withSleep = sess.map(se => ({ c: S.checkins[dayKey(se.start)], rec: sessionStats(se).recovery })).filter(x => x.c && x.rec != null);
  const good = withSleep.filter(x => x.c.sleep === 'good').map(x => x.rec), other = withSleep.filter(x => x.c.sleep !== 'good').map(x => x.rec);
  const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
  let insight = 'Do the morning check-in and train with a heart rate sensor. After a few weeks, Tempo shows how sleep changes your recovery between sets.';
  if (good.length >= 3 && other.length >= 3) { const d = Math.round(avg(good) - avg(other)); insight = d > 0 ? 'After good sleep your HR drops ' + d + ' bpm more in the first minute of rest than on other days.' : 'Your recovery between sets is about the same whatever your sleep (' + Math.abs(d) + ' bpm difference).'; }
  const fmtNote = { pdf: 'Report with charts, PRs and lifts. Save as PDF from the print dialog.', csv: 'Every set: date, workout, exercise, kg, reps, est. 1RM, HR. Opens in Excel or Google Sheets.', json: 'Full backup of all workouts and settings. Restore it on a new phone from Profile.' };
  return [
    header('Progress', 'Strength statistics'),
    h('div', { cls: 'seg', role: 'group', 'aria-label': 'Period' }, [['4w', '4 weeks'], ['12w', '12 weeks'], ['all', 'All time']].map(([k, l]) =>
      h('button', { 'aria-pressed': statsState.period === k ? 'true' : 'false', onClick: () => { statsState.period = k; render(); } }, l))),
    !names.length ? h('div', { cls: 'card' }, h('span', { style: 'font-weight:500' }, 'No lifts in this period'), h('span', { cls: 'small ink2' }, 'Log a workout, or load sample data to see how this screen works.'),
      S.sessions.length ? null : h('button', { cls: 'btn ghost small', onClick: loadDemo }, 'Load sample data')) : [
      h('div', { cls: 'card' },
        h('label', { cls: 'field' }, 'Lift', h('select', { onChange: e => { statsState.lift = e.target.value; render(); } }, names.map(n => h('option', { value: n, selected: n === statsState.lift || null }, n)))),
        h('div', { cls: 'row between base' }, h('span', { style: 'font-weight:500' }, 'Estimated 1RM'), h('span', { cls: 'small', style: 'color:' + (cur >= first ? 'var(--sage2)' : 'var(--red)') }, (cur >= first ? '+' : '−') + fmtKg(Math.abs(round1(cur - first))) + ' kg')),
        h('div', { cls: 'row base', style: 'gap:6px' }, h('span', { cls: 'num', style: 'font-size:40px;color:var(--gold)' }, fmtKg(round1(cur))), h('span', { cls: 'small mute' }, 'kg · from ' + fmtKg(round1(first)) + ' kg')),
        h('div', { cls: 'fig' }, s('svg', { role: 'img', 'aria-label': 'Estimated 1RM over time for ' + statsState.lift, ref: el => { R.liftChart = el; R.liftPts = L.pts; } })),
        h('button', { cls: 'btn ghost small', onClick: () => go('lift', statsState.lift) }, 'Load history for ' + statsState.lift)),
      h('div', { cls: 'card', style: 'padding:6px 16px 12px' }, h('span', { cls: 'tiny mute', style: 'padding-top:8px' }, 'Tap a lift to see its full load history'), h('table', null, h('thead', null, h('tr', null, h('th', null, 'LIFT'), h('th', { cls: 'r' }, 'EST. 1RM'), h('th', { cls: 'r' }, 'CHANGE'))),
        h('tbody', null, main.map(n => { const p = lifts[n].pts; const c = p[p.length - 1][1] - p[0][1];
          return h('tr', null, h('td', null, h('button', { style: 'min-height:32px;text-align:left;color:var(--ink);text-decoration:underline;text-decoration-color:#4A463E;text-underline-offset:4px', onClick: () => go('lift', n) }, n)), h('td', { cls: 'r' }, fmtKg(Math.round(p[p.length - 1][1])) + ' kg'), h('td', { cls: 'r', style: 'color:' + (c >= 0 ? 'var(--sage2)' : 'var(--red)') }, (c >= 0 ? '+' : '−') + fmtKg(Math.abs(Math.round(c))))); })))),
      h('div', { cls: 'card' }, h('div', { cls: 'row between base' }, h('span', { style: 'font-weight:500' }, 'Weekly volume'), h('span', { cls: 'small mute' }, 'last 8 weeks')),
        h('div', { cls: 'bars' }, wk.map((v, i) => h('div', { cls: i === 7 ? 'last' : null, style: 'height:' + Math.max(3, v / wmx * 72) + 'px', title: Math.round(v).toLocaleString('en-US') + ' kg' }))),
        h('span', { cls: 'tiny mute' }, 'This week ' + Math.round(wk[7]).toLocaleString('en-US') + ' kg'))],
    h('div', { cls: 'card breath', style: 'gap:4px' }, h('span', { cls: 'tiny', style: 'letter-spacing:.2em;color:var(--breath)' }, 'HEART RATE INSIGHT'), h('span', { cls: 'small ink2' }, insight)),
    h('div', { cls: 'card gold' }, h('span', { style: 'font-weight:500' }, 'Export my statistics'),
      h('div', { cls: 'seg', role: 'group', 'aria-label': 'Export format' }, [['pdf', 'PDF report'], ['csv', 'CSV'], ['json', 'Backup']].map(([k, l]) =>
        h('button', { 'aria-pressed': statsState.fmt === k ? 'true' : 'false', onClick: () => { statsState.fmt = k; render(); } }, l))),
      h('span', { cls: 'small mute' }, fmtNote[statsState.fmt]),
      h('div', { cls: 'grid2' },
        h('button', { cls: 'btn primary', disabled: !S.sessions.length || null, onClick: () => doExport(statsState.fmt) }, icon('down'), 'Export'),
        h('button', { cls: 'btn ghost', disabled: !S.sessions.length || statsState.fmt === 'pdf' || null, onClick: () => copyExport(statsState.fmt) }, icon('copy'), 'Copy')))
  ];
}

function liftHistory(name) {
  const out = [];
  for (const se of S.sessions) {
    const e = se.exercises.find(x => x.name === name);
    if (!e || !e.sets.length) continue;
    const top = e.sets.reduce((b, x) => (x.kg > b.kg || (x.kg === b.kg && x.reps > b.reps)) ? x : b, e.sets[0]);
    out.push({ id: se.id, start: se.start, routine: se.routineName, sets: e.sets, top, e1: Math.max(...e.sets.map(x => e1rm(x.kg, x.reps))), vol: e.sets.reduce((v, x) => v + x.kg * x.reps, 0), demo: se.demo });
  }
  let bestTop = 0, bestE1 = 0;
  for (const r of out) { r.prTop = out.length > 1 && r !== out[0] && r.top.kg > bestTop; r.prE1 = r !== out[0] && r.e1 > bestE1 + 0.01; bestTop = Math.max(bestTop, r.top.kg); bestE1 = Math.max(bestE1, r.e1); }
  return out;
}
const setsText = sets => {
  // "60 × 8, 8, 7 · 62.5 × 6": group consecutive sets at the same weight
  const g = [];
  for (const x of sets) { const l = g[g.length - 1]; if (l && l.kg === x.kg) l.reps.push(x.reps); else g.push({ kg: x.kg, reps: [x.reps] }); }
  return g.map(x => fmtKg(x.kg) + ' kg × ' + x.reps.join(', ')).join(' · ');
};
function lastLine(name) {
  const hist = liftHistory(name); const last = hist[hist.length - 1];
  return h('button', { cls: 'row small', style: 'min-height:36px;text-align:left;gap:6px;color:var(--mute)', onClick: () => { T.stop(); go('lift', name); } },
    h('span', { cls: 'grow' }, last ? 'Last time (' + fmtDate(last.start, { day: 'numeric', month: 'short' }) + '): ' + setsText(last.sets) : 'First time logging this lift'),
    last ? h('span', { style: 'color:var(--gold);white-space:nowrap' }, 'History ›') : null);
}
let liftState = { metric: 'top', all: false };
function viewLift() {
  const name = S.param; const hist = liftHistory(name);
  const back = () => go(S.active ? 'workout' : 'stats');
  if (!hist.length) return [header('Load history', name, back), h('div', { cls: 'card' }, h('span', { cls: 'small ink2' }, 'No sets logged for this lift yet.'))];
  const since = Date.now() - PERIODS[statsState.period] * 864e5;
  const inP = hist.filter(r => r.start >= since); const series = inP.length ? inP : hist.slice(-1);
  const M = { top: ['Top weight', r => r.top.kg], e1: ['Estimated 1RM', r => r.e1], vol: ['Volume', r => r.vol] }[liftState.metric];
  const pts = series.map(r => [r.start, M[1](r)]);
  const cur = pts[pts.length - 1][1], first = pts[0][1], diff = cur - first;
  const heaviest = hist.reduce((b, r) => r.top.kg > b.top.kg ? r : b, hist[0]);
  const bestE = hist.reduce((b, r) => r.e1 > b.e1 ? r : b, hist[0]);
  const totalSets = hist.reduce((t, r) => t + r.sets.length, 0);
  const rows = hist.slice().reverse(); const shown = liftState.all ? rows : rows.slice(0, 15);
  return [
    header('Load history', name, back),
    h('div', { cls: 'seg', role: 'group', 'aria-label': 'Period' }, [['4w', '4 weeks'], ['12w', '12 weeks'], ['all', 'All time']].map(([k, l]) =>
      h('button', { 'aria-pressed': statsState.period === k ? 'true' : 'false', onClick: () => { statsState.period = k; render(); } }, l))),
    h('div', { cls: 'card' },
      h('div', { cls: 'seg', role: 'group', 'aria-label': 'Measure' }, [['top', 'Top weight'], ['e1', 'Est. 1RM'], ['vol', 'Volume']].map(([k, l]) =>
        h('button', { 'aria-pressed': liftState.metric === k ? 'true' : 'false', onClick: () => { liftState.metric = k; render(); } }, l))),
      h('div', { cls: 'row between base' }, h('span', { style: 'font-weight:500' }, M[0] + (liftState.metric === 'vol' ? ' per session' : '')),
        h('span', { cls: 'small', style: 'color:' + (diff >= 0 ? 'var(--sage2)' : 'var(--red)') }, (diff >= 0 ? '+' : '−') + fmtKg(Math.abs(Math.round(diff * 10) / 10)) + ' kg')),
      h('div', { cls: 'row base', style: 'gap:6px' }, h('span', { cls: 'num', style: 'font-size:40px;color:var(--gold)' }, liftState.metric === 'vol' ? Math.round(cur).toLocaleString('en-US') : fmtKg(Math.round(cur * 10) / 10)),
        h('span', { cls: 'small mute' }, 'kg · from ' + fmtKg(Math.round(first * 10) / 10) + ' kg in ' + series.length + ' session' + (series.length > 1 ? 's' : ''))),
      h('div', { cls: 'fig' }, s('svg', { role: 'img', 'aria-label': M[0] + ' over time for ' + name, ref: el => { R.liftChart = el; R.liftPts = pts; } }))),
    h('div', { cls: 'grid3' },
      [['Heaviest', fmtKg(heaviest.top.kg) + ' kg', '× ' + heaviest.top.reps + ' · ' + fmtDate(heaviest.start, { day: 'numeric', month: 'short' })],
       ['Best 1RM', Math.round(bestE.e1) + ' kg', 'est. · ' + fmtDate(bestE.start, { day: 'numeric', month: 'short' })],
       ['Logged', String(totalSets), 'sets in ' + hist.length + ' sessions']].map(([l, v, sub]) =>
        h('div', { cls: 'card', style: 'padding:12px;gap:2px' }, h('span', { cls: 'tiny mute', style: 'letter-spacing:.14em' }, l.toUpperCase()), h('span', { cls: 'num', style: 'font-size:22px' }, v), h('span', { cls: 'tiny mute' }, sub)))),
    h('div', { cls: 'card', style: 'gap:0;padding-bottom:6px' },
      h('div', { cls: 'row between', style: 'padding-bottom:6px' }, h('span', { style: 'font-weight:500' }, 'Every session'), h('span', { cls: 'tiny mute' }, 'newest first')),
      shown.map(r => h('div', { style: 'display:flex;flex-direction:column;gap:2px;padding:10px 0;border-top:1px solid var(--line2)' },
        h('div', { cls: 'row between' }, h('span', { cls: 'small', style: 'font-weight:500' }, fmtDate(r.start, { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' })),
          h('span', { cls: 'row', style: 'gap:6px' }, r.prTop ? h('span', { cls: 'pill' }, 'Heaviest') : r.prE1 ? h('span', { cls: 'pill sage' }, '1RM PR') : null,
            h('span', { cls: 'small mute' }, 'top ' + fmtKg(r.top.kg) + ' kg'))),
        h('span', { cls: 'ink2', style: 'font-size:14px' }, setsText(r.sets)),
        h('span', { cls: 'tiny mute' }, r.routine + ' · ' + r.sets.length + ' sets · ' + Math.round(r.vol).toLocaleString('en-US') + ' kg volume' + (r.demo ? ' · sample' : '')))),
      rows.length > shown.length ? h('button', { cls: 'btn ghost small', style: 'margin-top:8px', onClick: () => { liftState.all = true; render(); } }, 'Show all ' + rows.length + ' sessions') : null)
  ];
}

function viewDevices() {
  const st = { on: 'Connected', connecting: 'Connecting…', reconnecting: 'Reconnecting…', lost: 'Connection lost', off: 'Not connected' }[HR.status];
  const b = hrNow();
  return [
    header('Devices', 'Heart rate', () => go(S.active ? 'workout' : 'home')),
    h('div', { cls: 'card gold' },
      h('div', { cls: 'row between', style: 'align-items:flex-start' },
        h('div', { cls: 'col' }, h('span', { cls: 'tiny', style: 'letter-spacing:.2em;color:var(--gold)' }, 'LIVE HEART RATE'),
          h('span', { style: 'font-size:16px;font-weight:500' }, HR.source ? HR.name : 'Garmin watch or HR strap'), h('span', { cls: 'small mute' }, HR.source === 'sim' ? 'Demo mode · simulated values' : st)),
        h('span', { cls: 'row base', style: 'gap:4px' }, h('span', { cls: 'num', style: 'font-size:40px;color:var(--gold)', 'data-hr': '' }, b == null ? '—' : b), h('span', { cls: 'tiny mute' }, 'BPM'))),
      HR.err ? h('span', { cls: 'small', style: 'color:var(--warn)' }, HR.err) : null,
      HR.source === 'ble' ? h('button', { cls: 'btn ghost small', onClick: disconnectBle }, 'Disconnect')
        : h('button', { cls: 'btn primary', disabled: HR.status === 'connecting' || null, onClick: connectBle }, icon('bt'), 'Connect Garmin / HR sensor'),
      h('div', { cls: 'col', style: 'gap:6px;border-top:1px solid var(--line);padding-top:12px' },
        h('span', { cls: 'small', style: 'font-weight:500' }, 'On your Garmin watch'),
        h('span', { cls: 'small ink2' }, 'Hold UP (or MENU) › Health & Wellness or Sensors › Wrist Heart Rate › Broadcast Heart Rate, then press START. Tip: in activity settings you can turn on broadcasting automatically when an activity starts.'),
        h('span', { cls: 'tiny mute' }, 'Menu names differ slightly by model. Broadcasting uses more watch battery. Polar, Wahoo, Coospo and other Bluetooth HR straps work too.'))),
    h('div', { cls: 'card' },
      h('div', { cls: 'row between' }, h('div', { cls: 'col' }, h('span', { style: 'font-weight:500' }, 'Demo mode'), h('span', { cls: 'small mute' }, 'Simulated heart rate to try the app without a sensor')),
        h('button', { cls: 'switch', role: 'switch', 'aria-checked': HR.source === 'sim' ? 'true' : 'false', 'aria-label': 'Demo mode', onClick: () => HR.source === 'sim' ? (stopSim(), render()) : startSim() }, h('span')))),
    h('div', { cls: 'card sage' },
      h('span', { cls: 'tiny', style: 'letter-spacing:.2em;color:var(--sage)' }, 'GARMIN CONNECT SYNC'),
      h('span', { style: 'font-weight:500' }, 'Sleep, HRV and Body Battery'),
      h('span', { cls: 'small ink2' }, 'Garmin has paused new access to its Connect API, so cloud sync is not available yet. Until then, the 1-minute morning check-in uses your watch’s resting heart rate (live) plus how you slept.'),
      h('button', { cls: 'btn ghost small', onClick: () => openModal('checkin') }, 'Morning check-in')),
    bleSupported() ? null : h('p', { cls: 'tiny mute' }, 'This view cannot use Bluetooth. Install the app from its HTTPS address in Chrome on Android to connect a real device.')
  ];
}

function viewProfile() {
  const p = S.profile;
  const field = (label, key, min, max, step, unit) => h('label', { cls: 'field' }, label + (unit ? ' (' + unit + ')' : ''),
    h('input', { type: 'number', inputmode: 'numeric', min, max, step: step || 1, value: p[key], onChange: e => { p[key] = num(e.target.value, min, max, p[key]); if (key === 'age') p.maxHr = 220 - p.age; save(); render(); } }));
  const sw = (label, sub, val, fn) => h('div', { cls: 'row between' }, h('div', { cls: 'col' }, h('span', { style: 'font-weight:500' }, label), h('span', { cls: 'small mute' }, sub)),
    h('button', { cls: 'switch', role: 'switch', 'aria-checked': val ? 'true' : 'false', 'aria-label': label, onClick: fn }, h('span')));
  return [
    header('Profile', 'Settings'),
    h('div', { cls: 'card' }, h('label', { cls: 'field' }, 'Name', h('input', { type: 'text', maxlength: 40, value: p.name, autocomplete: 'given-name', onChange: e => { p.name = str(e.target.value.trim(), 40); save(); } })),
      h('div', { cls: 'grid2' }, field('Age', 'age', 10, 100), field('Max HR', 'maxHr', 120, 230, 1, 'bpm'))),
    h('div', { cls: 'card' }, h('span', { style: 'font-weight:500' }, 'Heart-rate-based rest'),
      h('div', { cls: 'grid2' }, field('Ready below', 'readyHr', 80, 170, 1, 'bpm'), field('Rest without HR', 'restNoHr', 15, 600, 5, 'sec'), field('Minimum rest', 'restMin', 15, 600, 5, 'sec'), field('Maximum rest', 'restMax', 30, 900, 5, 'sec'))),
    h('div', { cls: 'card', style: 'gap:14px' },
      sw('Hypertension mode', 'Always rhythmic breathing, no breath holding', p.hypertension, () => { p.hypertension = !p.hypertension; save(); render(); }),
      h('div', { cls: 'col', style: 'gap:6px' }, h('span', { style: 'font-weight:500' }, 'Voice coach'), h('span', { cls: 'small mute' }, 'Speaks breathing cues, reps and rest alerts. Uses your phone’s built-in voice.'),
        h('div', { cls: 'seg', role: 'group', 'aria-label': 'Voice coach' }, [['en', 'English'], ['id', 'Indonesia'], ['off', 'Off']].map(([k, l]) =>
          h('button', { 'aria-pressed': p.voice === k ? 'true' : 'false', onClick: () => { p.voice = k; save(); render(); if (k !== 'off') speak(VL().test); } }, l))),
        'speechSynthesis' in window ? null : h('span', { cls: 'tiny', style: 'color:var(--warn)' }, 'This browser has no text-to-speech. Use Chrome on Android.')),
      h('div', { cls: 'col', style: 'gap:6px' }, h('span', { style: 'font-weight:500' }, 'Lifting tempo'), h('span', { cls: 'small mute' }, 'Seconds to lower · pause · press · pause at the top. A 3-second countdown comes first so you can unrack.'),
        h('div', { cls: 'seg', role: 'group', 'aria-label': 'Lifting tempo' }, Object.keys(TEMPOS).map(k => h('button', { 'aria-pressed': p.tempo === k ? 'true' : 'false', onClick: () => { p.tempo = k; save(); render(); } }, TEMPOS[k].label))),
        h('span', { cls: 'small ink2' }, TEMPOS[p.tempo].t.join('-') + ': ' + TEMPOS[p.tempo].note)),
      sw('Voice during rest', 'Guides “breathe in / breathe out” while your HR comes down', p.voiceRest, () => { p.voiceRest = !p.voiceRest; save(); render(); }),
      sw('Vibration', 'Haptic tempo cues and rest alerts', p.vibrate, () => { p.vibrate = !p.vibrate; save(); render(); }),
      sw('Rest notifications', 'Alert when your HR says you are ready', p.notify, () => { if (p.notify) { p.notify = false; save(); render(); } else enableNotifications(); })),
    h('div', { cls: 'card' }, h('span', { style: 'font-weight:500' }, 'Your data'),
      h('span', { cls: 'small ink2' }, S.sessions.length + ' workouts, ' + S.customWorkouts.length + ' custom workouts and your plan are stored on this phone only. Back up saves them all to one file.'),
      h('div', { cls: 'grid2' }, h('button', { cls: 'btn ghost small', onClick: () => doExport('json') }, 'Back up'),
        h('label', { cls: 'btn ghost small', style: 'cursor:pointer' }, 'Restore', h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none', onChange: importBackup }))),
      S.sessions.some(x => x.demo) ? null : h('button', { cls: 'btn ghost small', onClick: loadDemo }, 'Load sample data'),
      S.sessions.some(x => x.demo) ? h('button', { cls: 'btn ghost small', onClick: () => { S.sessions = S.sessions.filter(x => !x.demo); for (const k in S.checkins) if (S.checkins[k].demo) delete S.checkins[k]; save(); render(); } }, 'Remove sample data') : null,
      h('button', { cls: 'btn ghost small', style: 'color:var(--red);border-color:#5A3A33', onClick: () => openModal('wipe') }, 'Delete all data')),
    h('div', { cls: 'card sage', style: 'flex-direction:row;gap:12px;align-items:flex-start' }, icon('shield', { style: 'color:var(--sage);margin-top:2px' }),
      h('div', { cls: 'col', style: 'gap:4px' }, h('span', { style: 'font-weight:500' }, 'Privacy & security'),
        h('span', { cls: 'small ink2' }, 'Everything stays on this phone. Tempo has no account, no ads, no trackers and makes no network requests. It loads no third-party code, and a strict content security policy blocks any outside scripts.'),
        h('span', { cls: 'tiny mute' }, 'Tempo v1.5 · Bluetooth is used only for heart rate.'))),
    h('p', { cls: 'tiny mute', style: 'text-align:center' }, 'Heart rate figures are training guidance only, not a medical device. Ask your doctor before hard training if you have a heart condition.')
  ];
}

/* ---------- modals ---------- */
function modalView() {
  const m = S.modal; if (!m) return null;
  const close = () => { S.modal = null; render(); };
  let body;
  if (m === 'swap') {
    const cyc = cycleOf(); const others = allWorkouts().filter(w => !cyc.includes(w.id));
    const pick = id => { S.plan.override = { date: dayKey(Date.now()), id }; delete S.skips[dayKey(Date.now())]; save(); close(); showToast(findWorkout(id).name + ' today. The rest of your plan shifts around it.'); };
    const row = w => h('button', { cls: 'card', style: 'text-align:left;gap:2px', onClick: () => pick(w.id) }, h('span', { style: 'font-weight:500' }, w.name), h('span', { cls: 'small mute' }, w.focus || w.ex.map(e => e.name).join(' · ')));
    body = [h('h2', null, 'Do a different workout today'), h('span', { cls: 'small ink2' }, 'Nothing is lost: the workout you swap out stays first in line for your next training day.'),
      h('span', { cls: 'eyebrow' }, 'In your plan'), cyc.filter((x, i, a) => a.indexOf(x) === i).map(id => row(findWorkout(id))),
      h('span', { cls: 'eyebrow' }, 'Other workouts'), others.map(row)];
  } else if (m === 'delw') {
    const w = findWorkout(S.param);
    body = [h('h2', null, 'Delete ' + (w ? w.name : 'workout') + '?'), h('span', { cls: 'small ink2' }, 'Past sessions stay in your history. It is removed from your plan.'),
      h('div', { cls: 'grid2' }, h('button', { cls: 'btn ghost', onClick: close }, 'Cancel'), h('button', { cls: 'btn primary', style: 'background:var(--red)', onClick: () => {
        S.customWorkouts = S.customWorkouts.filter(x => x.id !== S.param); S.plan.customCycle = S.plan.customCycle.filter(x => x !== S.param); S.plan.queue = S.plan.queue.filter(x => x !== S.param);
        if (S.plan.override && S.plan.override.id === S.param) S.plan.override = null; ensureQueue(); save(); S.modal = null; wdraft = null; go('plan'); } }, 'Delete'))];
  } else if (m === 'target' || m === 'editset') {
    const a = S.active; if (!a) { S.modal = null; return null; }
    const isEdit = m === 'editset'; const set = isEdit && a.rest ? a.rest.set : null; const ex = isEdit ? (a.exercises.find(e => e.sets.includes(set)) || curEx()) : curEx();
    let kg = isEdit ? set.kg : ex.kg; let reps = isEdit ? set.reps : ex.targetReps;
    const kgOut = h('span', { cls: 'num', style: 'font-size:34px' }, fmtKg(kg)); const repsOut = h('span', { cls: 'num', style: 'font-size:34px' }, reps);
    const stp = (label, out, dec, inc) => h('div', { cls: 'col', style: 'gap:6px;align-items:center' }, h('span', { cls: 'small mute' }, label),
      h('div', { cls: 'row', style: 'gap:14px' }, h('button', { cls: 'icon-btn', style: 'width:52px;height:52px;font-size:22px', 'aria-label': 'Less ' + label, onClick: dec }, '−'), out,
        h('button', { cls: 'icon-btn', style: 'width:52px;height:52px;font-size:22px', 'aria-label': 'More ' + label, onClick: inc }, '+')));
    body = [h('h2', null, isEdit ? 'Edit logged set' : 'This set'), h('span', { cls: 'small ink2' }, ex.name),
      h('div', { cls: 'grid2' },
        stp('kg', kgOut, () => { kg = Math.max(0, Math.round((kg - ex.inc) * 100) / 100); kgOut.textContent = fmtKg(kg); }, () => { kg = Math.round((kg + ex.inc) * 100) / 100; kgOut.textContent = fmtKg(kg); }),
        stp(isEdit ? 'reps done' : 'target reps', repsOut, () => { reps = Math.max(1, reps - 1); repsOut.textContent = reps; }, () => { reps = Math.min(50, reps + 1); repsOut.textContent = reps; })),
      h('div', { cls: 'grid2' }, h('button', { cls: 'btn ghost', onClick: close }, 'Cancel'), h('button', { cls: 'btn primary', onClick: () => {
        if (isEdit) { set.kg = kg; set.reps = reps; ex.kg = kg; } else { ex.kg = kg; ex.targetReps = reps; if (T.reps > reps) T.reps = reps; }
        save(); close(); } }, 'Save'))];
  } else if (m === 'setopts') {
    const p = S.profile; const re = () => { save(); render(); };
    body = [h('h2', null, 'Set options'),
      h('span', { cls: 'field' }, 'Breathing'), h('div', { cls: 'seg' },
        h('button', { 'aria-pressed': breathMode() === 'rhythm' ? 'true' : 'false', onClick: () => { p.mode = 'rhythm'; re(); } }, 'Rhythmic'),
        h('button', { 'aria-pressed': breathMode() === 'brace' ? 'true' : 'false', disabled: p.hypertension || null, onClick: () => { p.mode = 'brace'; re(); } }, 'Bracing (heavy)')),
      h('span', { cls: 'tiny mute' }, p.hypertension ? 'Bracing is off because Hypertension mode is on (Profile).' : 'Rhythmic: breathe with each rep. Bracing: hold your breath for heavy sets of 1 to 5.'),
      h('span', { cls: 'field' }, 'Tempo (lower · pause · press · top)'), h('div', { cls: 'seg' }, Object.keys(TEMPOS).map(k => h('button', { 'aria-pressed': p.tempo === k ? 'true' : 'false', onClick: () => { p.tempo = k; T.stop(); re(); } }, TEMPOS[k].label))),
      h('span', { cls: 'tiny mute' }, TEMPOS[p.tempo].t.join('-') + ': ' + TEMPOS[p.tempo].note),
      h('span', { cls: 'field' }, 'Voice coach'), h('div', { cls: 'seg' }, [['en', 'English'], ['id', 'Indonesia'], ['off', 'Off']].map(([k, l]) => h('button', { 'aria-pressed': p.voice === k ? 'true' : 'false', onClick: () => { p.voice = k; re(); if (k !== 'off') speak(VL().test); } }, l))),
      h('button', { cls: 'btn primary', onClick: close }, 'Done')];
  } else if (m === 'exlist') {
    const a = S.active;
    body = [h('h2', null, 'Exercises'), h('span', { cls: 'small ink2' }, 'Do them in any order. Machine taken? Pick another one and come back later.'),
      a.exercises.map((e, i) => h('button', { cls: 'card' + (i === a.exIdx ? ' gold' : ''), style: 'flex-direction:row;align-items:center;text-align:left', onClick: () => { T.reset(); a.exIdx = i; a.phase = 'set'; a.rest = null; a.setStart = null; save(); close(); } },
        h('div', { cls: 'col grow' }, h('span', { style: 'font-weight:500' }, (i + 1) + '. ' + e.name), h('span', { cls: 'small mute' }, fmtKg(e.kg) + ' kg × ' + e.targetReps)),
        h('span', { cls: 'pill' + (e.sets.length >= e.targetSets ? ' sage' : '') }, e.sets.length + ' / ' + e.targetSets)))];
  } else if (m === 'end') {
    body = [h('h2', null, 'End this workout?'), h('span', { cls: 'small ink2' }, 'Logged sets are saved. Sets you have not done yet are skipped.'),
      h('div', { cls: 'grid2' }, h('button', { cls: 'btn ghost', onClick: close }, 'Keep going'), h('button', { cls: 'btn primary', onClick: () => { S.modal = null; finishWorkout(); } }, 'End workout'))];
  } else if (m === 'wipe') {
    body = [h('h2', null, 'Delete all data?'), h('span', { cls: 'small ink2' }, 'This permanently removes every workout, check-in and setting from this phone. It cannot be undone. Make a backup first if you might want it later.'),
      h('div', { cls: 'grid2' }, h('button', { cls: 'btn ghost', onClick: close }, 'Cancel'), h('button', { cls: 'btn primary', style: 'background:var(--red)', onClick: () => {
        S.sessions = []; S.checkins = {}; S.active = null; S.profile = { ...DEFAULT_PROFILE }; S.customWorkouts = []; S.skips = {}; S.plan = defaultPlan(); save(); S.modal = null; go('home'); showToast('All data deleted.'); } }, 'Delete'))];
  } else if (m === 'checkin') {
    const k = dayKey(Date.now()); const c = { ...(S.checkins[k] || { sleep: 'good', sore: 'low', rhr: null }) };
    let measuring = null;
    const seg = (key, opts) => h('div', { cls: 'seg', role: 'group' }, opts.map(([v, l]) => h('button', { 'aria-pressed': c[key] === v ? 'true' : 'false', onClick: ev => { c[key] = v; for (const b of ev.target.parentNode.children) b.setAttribute('aria-pressed', b === ev.target ? 'true' : 'false'); } }, l)));
    const rhrIn = h('input', { type: 'number', inputmode: 'numeric', min: 30, max: 130, placeholder: 'e.g. 58', value: c.rhr == null ? '' : c.rhr, 'aria-label': 'Resting heart rate' });
    const mBtn = h('button', { cls: 'btn ghost small', onClick: () => {
      if (hrNow() == null) { showToast('Connect your Garmin first (Devices), or type the resting HR your watch shows.'); return; }
      if (measuring) return; const vals = []; let t = 60; mBtn.textContent = 'Sit still… 60';
      measuring = setInterval(() => { const b = hrNow(); if (b != null) vals.push(b); t--; mBtn.textContent = 'Sit still… ' + t;
        if (t <= 0 || !document.body.contains(mBtn)) { clearInterval(measuring); measuring = null; if (vals.length) { vals.sort((a, b2) => a - b2); rhrIn.value = vals[Math.floor(vals.length * 0.2)]; } mBtn.textContent = 'Measure again'; } }, 1000);
    } }, 'Measure 60 sec');
    body = [h('h2', null, 'Morning check-in'),
      h('span', { cls: 'field' }, 'How did you sleep?'), seg('sleep', [['good', 'Well'], ['ok', 'OK'], ['poor', 'Badly']]),
      h('span', { cls: 'field' }, 'Muscle soreness'), seg('sore', [['low', 'Low'], ['med', 'Some'], ['high', 'A lot']]),
      h('label', { cls: 'field' }, 'Resting heart rate (bpm)', h('div', { cls: 'grid2' }, rhrIn, mBtn)),
      h('span', { cls: 'tiny mute' }, 'Best measured right after waking, sitting still. Your Garmin also shows resting HR on its heart rate widget.'),
      h('div', { cls: 'grid2' }, h('button', { cls: 'btn ghost', onClick: () => { if (measuring) clearInterval(measuring); close(); } }, 'Cancel'),
        h('button', { cls: 'btn primary', onClick: () => { if (measuring) clearInterval(measuring); const v = rhrIn.value === '' ? null : num(rhrIn.value, 30, 130, null); S.checkins[k] = { sleep: c.sleep, sore: c.sore, rhr: v }; save(); close(); } }, 'Save'))];
  }
  return h('div', { cls: 'modal', role: 'dialog', 'aria-modal': 'true', onClick: e => { if (e.target.classList.contains('modal')) close(); } }, h('div', { cls: 'card', style: 'gap:12px' }, body));
}

/* ---------- export / import ---------- */
function csvCell(v) {
  let t = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = "'" + t; // block spreadsheet formula injection
  return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}
function buildCsv() {
  const rows = [['date', 'time', 'workout', 'exercise', 'set', 'kg', 'reps', 'est_1rm_kg', 'hr_end_bpm', 'hr_drop_60s_bpm']];
  for (const se of S.sessions) for (const e of se.exercises) e.sets.forEach((x, i) => rows.push([dayKey(x.ts || se.start), fmtClock(x.ts || se.start), se.routineName, e.name, i + 1, x.kg, x.reps, round1(e1rm(x.kg, x.reps)), x.hrEnd == null ? '' : x.hrEnd, x.drop60 == null ? '' : x.drop60]));
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n');
}
const buildJson = () => JSON.stringify({ app: 'tempo', v: 2, exported: new Date().toISOString(), profile: S.profile, sessions: S.sessions, checkins: S.checkins, customWorkouts: S.customWorkouts, plan: S.plan, skips: S.skips }, null, 1);
function download(text, name, type) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h('a', { href: url, download: name, style: 'display:none' }); document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
    showToast('Saved ' + name + '. If nothing downloaded, use Copy instead.');
  } catch (e) { showToast('Download is blocked here. Use Copy instead.'); }
}
function doExport(fmt) {
  const stamp = dayKey(Date.now()).replace(/-/g, '');
  if (fmt === 'csv') download(buildCsv(), 'tempo-sets-' + stamp + '.csv', 'text/csv');
  else if (fmt === 'json') download(buildJson(), 'tempo-backup-' + stamp + '.json', 'application/json');
  else printReport();
}
async function copyExport(fmt) {
  try { await navigator.clipboard.writeText(fmt === 'csv' ? buildCsv() : buildJson()); showToast('Copied to clipboard.'); }
  catch (e) { openModal(null); showToast('Copy is blocked here.'); }
}
function printReport() {
  const old = document.querySelector('.print'); if (old) old.remove();
  const best = {};
  for (const se of S.sessions) for (const e of se.exercises) for (const x of e.sets) { const v = e1rm(x.kg, x.reps); const b = best[e.name] || (best[e.name] = { first: v, max: v, kg: x.kg, reps: x.reps }); if (v > b.max) { b.max = v; b.kg = x.kg; b.reps = x.reps; } }
  const recs = S.sessions.map(x => sessionStats(x).recovery).filter(x => x != null);
  const rep = h('div', { cls: 'print' },
    h('h1', null, 'Tempo · Strength report'), h('p', null, (S.profile.name ? S.profile.name + ' · ' : '') + S.sessions.length + ' workouts · ' + fmtDate(S.sessions[0].start, { day: 'numeric', month: 'short', year: 'numeric' }) + ' to ' + fmtDate(S.sessions[S.sessions.length - 1].start, { day: 'numeric', month: 'short', year: 'numeric' })),
    recs.length ? h('p', null, 'Average HR recovery (60 s): −' + Math.round(recs.reduce((a, b) => a + b, 0) / recs.length) + ' bpm') : null,
    h('h2', null, 'Best estimated 1RM per lift'),
    h('table', null, h('thead', null, h('tr', null, h('th', null, 'Lift'), h('th', { cls: 'r' }, 'Best set'), h('th', { cls: 'r' }, 'Est. 1RM'), h('th', { cls: 'r' }, 'Since first'))),
      h('tbody', null, Object.keys(best).map(n => h('tr', null, h('td', null, n), h('td', { cls: 'r' }, fmtKg(best[n].kg) + ' × ' + best[n].reps), h('td', { cls: 'r' }, Math.round(best[n].max) + ' kg'), h('td', { cls: 'r' }, '+' + Math.round(best[n].max - best[n].first) + ' kg'))))),
    h('h2', null, 'Recent workouts'),
    h('table', null, h('tbody', null, S.sessions.slice(-12).reverse().map(se => { const st = sessionStats(se); return h('tr', null, h('td', null, fmtDate(se.start)), h('td', null, se.routineName), h('td', { cls: 'r' }, Math.round(st.volume) + ' kg'), h('td', { cls: 'r' }, st.avgHr ? st.avgHr + ' bpm' : '')); }))));
  document.getElementById('app').appendChild(rep);
  try { window.print(); } catch (e) { showToast('Printing is blocked here. Use CSV or open the installed app.'); }
}
function importBackup(ev) {
  const f = ev.target.files && ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  if (f.size > 8 * 1024 * 1024) { showToast('That file is too large to be a Tempo backup.'); return; }
  const rd = new FileReader();
  rd.onload = () => {
    try { const d = JSON.parse(rd.result); if (d.app !== 'tempo') throw new Error('x'); const v = validateBackup(d); S.profile = v.profile; S.sessions = v.sessions; S.checkins = v.checkins; S.customWorkouts = v.customWorkouts; S.skips = v.skips; S.plan = v.plan || defaultPlan(); ensureQueue(); save(); render(); showToast('Restored ' + v.sessions.length + ' workouts.'); }
    catch (e) { showToast('This is not a valid Tempo backup. Nothing was changed.'); }
  };
  rd.readAsText(f);
}

/* ---------- sample data (clearly marked, removable) ---------- */
function loadDemo() {
  const out = []; const now = Date.now(); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const days = [];
  for (let d = 84; d >= 1; d--) { const t = new Date(now - d * 864e5); if ([1, 3, 5].includes(t.getDay())) days.push(t); }
  days.forEach((t, i) => {
    t.setHours(17, 5, 0, 0); const r = routine(['push', 'pull', 'legs'][i % 3]); const prog = i / days.length; const start = t.getTime(); let ts = start; const hr = [];
    const sleep = rnd() < 0.6 ? 'good' : rnd() < 0.7 ? 'ok' : 'poor';
    S.checkins[dayKey(start)] = { sleep, sore: rnd() < 0.7 ? 'low' : 'med', rhr: Math.round(60 + rnd() * 5 + (sleep === 'poor' ? 4 : 0)), demo: true };
    const exs = r.ex.map(e => {
      const kg = Math.round((e.kg * (0.9 + prog * 0.18)) / e.inc) * e.inc; const sets = [];
      for (let k = 0; k < e.sets; k++) {
        const peak = 135 + rnd() * 25 + (e.reps <= 6 ? 8 : 0); for (let q = 0; q < 20; q++) { hr.push([ts, Math.round(110 + q * (peak - 110) / 20)]); ts += 2000; }
        const fast = sleep === 'good' ? 6 : 0; const drop = Math.round(20 + prog * 8 + fast + rnd() * 4);
        for (let q = 0; q < 45; q++) { hr.push([ts, Math.round(peak - drop * Math.min(1, q / 30) - q * 0.2)]); ts += 2000; }
        sets.push({ kg, reps: e.reps - (rnd() < 0.15 ? 1 : 0), ts, hrEnd: Math.round(peak), drop60: drop });
      }
      return { name: e.name, targetSets: e.sets, targetReps: e.reps, kg, inc: e.inc, suggestUp: false, sets };
    });
    out.push({ id: 'demo' + i, routineId: r.id, routineName: r.name, start, end: ts, exercises: exs, hr, easy: false, demo: true });
  });
  S.sessions = out.concat(S.sessions.filter(x => !x.demo)).sort((a, b) => a.start - b.start);
  save(); render(); showToast('Loaded 12 weeks of sample workouts. Remove them any time in Profile.');
}

/* ---------- render ---------- */
function renderToast() {
  let t = document.querySelector('.toast'); if (t) t.remove();
  if (!S.toast) return;
  document.body.appendChild(h('div', { cls: 'toast', role: 'status' }, icon('bell', { style: 'color:var(--gold)' }), h('span', { cls: 'small grow' }, S.toast),
    h('button', { 'aria-label': 'Dismiss', style: 'min-width:44px;min-height:44px', onClick: () => { S.toast = null; renderToast(); } }, icon('x'))));
}
function render() {
  R = {};
  const app = document.getElementById('app');
  const views = { home: viewHome, workout: viewWorkout, summary: viewSummary, history: viewHistory, stats: viewStats, devices: viewDevices, profile: viewProfile, lift: viewLift, plan: viewPlan, wedit: viewWorkoutEdit };
  let content;
  try { content = (views[S.view] || viewHome)(); } catch (e) { console.error(e); S.view = 'home'; content = [h('p', null, 'Something went wrong on that screen.'), h('button', { cls: 'btn ghost', onClick: () => go('home') }, 'Go home')]; }
  const main = h('main', null, content);
  const showTabs = ['home', 'plan', 'history', 'stats', 'profile'].includes(S.view);
  while (app.firstChild) app.removeChild(app.firstChild);
  append(app, [main, showTabs ? tabs() : null, modalView()]);
  if (R.liftChart) polyline(R.liftChart, R.liftPts.map(p => [p[0], p[1]]), { dots: R.liftPts.length < 40, pad: 1 });
  if (S.view === 'workout' && S.active) { if (S.active.phase === 'set') updateSetUi(); else updateRestUi(); }
}
setInterval(() => {
  if (S.view !== 'workout' || !S.active) return;
  if (R.clock) R.clock.textContent = S.active.routineName.toUpperCase() + ' · ' + fmtTime((Date.now() - S.active.start) / 1000);
  if (S.active.phase === 'rest') updateRestUi();
}, 500);
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (R.liftChart) polyline(R.liftChart, R.liftPts.map(p => [p[0], p[1]]), { dots: R.liftPts.length < 40, pad: 1 }); }, 150); });

load();
if (!S.plan) S.plan = defaultPlan();
ensureQueue();
if (S.active) { S.active.phase = S.active.phase === 'rest' ? 'set' : S.active.phase; S.active.rest = null; S.active.setStart = null; }
render();
})();
