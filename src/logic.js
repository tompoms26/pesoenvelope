// src/logic.js
// Pure logic ng PesoEnvelope: cycle (Week 1 / Week 2), Unallocated Pool, monthly bills rollover,
// at schema migration. Walang React at walang side effects dito, kaya madaling i-test.
// Ang leftover ay DISPLAY-ONLY (weekLeftover): walang transaction at walang binabago sa wallets.
//
// Unallocated Pool = Income (poolCredit) - (Paid Bills + Paid Debts + Week 1 & 2 Targets + Buffer top-ups)
// Ang bawat bill/debt transaction ay may `poolDebit` = eksaktong halagang ibinawas sa pool
// (hindi lalampas sa laman ng pool, kaya hindi nagiging negative). Ito rin ang ibinabalik ng edit/delete.
import { INITIAL_DATA } from './initialData';

// Parehong key para hindi mawala ang existing local data ng user.
export const STORAGE_KEY = 'peso_envelope_data_v3';
export const SCHEMA_VERSION = 6;
const EPS = 0.005;

/* ------------------------------------------------------------------ */
/* Number helpers                                                      */
/* ------------------------------------------------------------------ */
export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const fmt = (n) =>
  Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const num = (v, d = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : d;
};

function newId(prefix) {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return `${prefix}-${rand}`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 22nd ... */
export function ordinal(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return String(n);
  const suffix = ['th', 'st', 'nd', 'rd'];
  const m = v % 100;
  return v + (suffix[(m - 20) % 10] || suffix[m] || suffix[0]);
}

/* ------------------------------------------------------------------ */
/* Date helpers (laging LOCAL time ng user, hindi UTC)                 */
/* ------------------------------------------------------------------ */
const pad = (n) => String(n).padStart(2, '0');

export const localDateKey = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const getCurrentMonthKey = () => localDateKey().slice(0, 7);

/** 'YYYY-MM' ng isang ISO date, sa local time (iwas UTC off-by-one tuwing 1st ng buwan sa PH). */
export const monthKeyOf = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : localDateKey(d).slice(0, 7);
};

const parseKey = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m, d };
};

export const isValidDateKey = (key) => {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const { y, m, d } = parseKey(key);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

export const daysBetween = (a, b) => {
  const A = parseKey(a);
  const B = parseKey(b);
  return Math.round((Date.UTC(B.y, B.m - 1, B.d) - Date.UTC(A.y, A.m - 1, A.d)) / 86400000);
};

export const addDays = (key, n) => {
  const { y, m, d } = parseKey(key);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
};

export const formatDateKey = (key) => {
  if (!isValidDateKey(key)) return '';
  const { y, m, d } = parseKey(key);
  return new Date(y, m - 1, d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
};

/* ------------------------------------------------------------------ */
/* Payday countdown                                                    */
/* Nakadepende LAMANG sa naka-set na payday day(s) at sa petsa ngayon. */
/* Hindi ito ginagalaw ng income, transactions, o Start Week 1.        */
/* ------------------------------------------------------------------ */
export const MAX_PAYDAYS = 4;

const lastDayOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1..12

const validPaydayDays = (input) => {
  const days = new Set();
  for (const v of Array.isArray(input) ? input : []) {
    const n = typeof v === 'number' ? v : parseInt(v, 10);
    if (Number.isInteger(n) && n >= 1 && n <= 31) days.add(n);
  }
  return [...days].sort((a, b) => a - b);
};

/** Linisin ang listahan: integers 1-31, walang duplicate, pataas ang ayos, hanggang MAX_PAYDAYS. */
export const sanitizePaydayDays = (input) => validPaydayDays(input).slice(0, MAX_PAYDAYS);

/**
 * Ilang araw bago ang susunod na payday.
 * Ang payday day na lampas sa haba ng buwan ay ginagawang huling araw ng buwan:
 * min(paydayDay, lastDayOfMonth). Hal. 30 -> Feb 28/29.
 * Return null kung walang naka-set. days = 0 kapag ngayon mismo ang payday.
 */
export function daysBeforePayday(paydayDays, today = localDateKey()) {
  const days = sanitizePaydayDays(paydayDays);
  if (days.length === 0 || !isValidDateKey(today)) return null;
  const { y, m, d } = parseKey(today);
  let best = null;
  for (const day of days) {
    // Ngayong buwan, tapos susunod na buwan (sapat na ito: laging may payday sa loob ng ~31 araw)
    for (const offset of [0, 1]) {
      const mm = m + offset;
      const yy = y + Math.floor((mm - 1) / 12);
      const month = ((mm - 1) % 12) + 1;
      const effective = Math.min(day, lastDayOfMonth(yy, month));
      const key = `${yy}-${pad(month)}-${pad(effective)}`;
      if (key < today) continue;
      const diff = daysBetween(today, key);
      if (!best || diff < best.days) best = { days: diff, date: key, paydayDay: day };
      break;
    }
  }
  return best;
}

/** I-set ang payday day(s). Return { state } o { error }. */
export function setPaydayDays(prev, input) {
  const days = validPaydayDays(input);
  if (days.length === 0) return { error: 'Maglagay ng kahit isang payday (1 hanggang 31).' };
  if (days.length > MAX_PAYDAYS) return { error: `Hanggang ${MAX_PAYDAYS} payday lang kada buwan.` };
  return { state: { ...prev, paydayDays: days } };
}

/* ------------------------------------------------------------------ */
/* Cycle: Week 1 (Day 1-7) -> Week 2 (Day 8-14) -> Ended (Day 15+)      */
/* Walang auto-restart. Manual "Start Week 1" lang.                    */
/* ------------------------------------------------------------------ */
export function getCycleStatus(cycle, today = localDateKey()) {
  const startDate = cycle?.startDate;
  if (!isValidDateKey(startDate)) {
    return { phase: 'idle', activeWeek: null, dayNumber: 0, weekDay: 0, startDate: null, endDate: null };
  }
  const dayNumber = Math.max(1, daysBetween(startDate, today) + 1);
  const endDate = addDays(startDate, 13);
  if (dayNumber <= 7) return { phase: 'week1', activeWeek: 1, dayNumber, weekDay: dayNumber, startDate, endDate };
  if (dayNumber <= 14)
    return { phase: 'week2', activeWeek: 2, dayNumber, weekDay: dayNumber - 7, startDate, endDate };
  return { phase: 'ended', activeWeek: null, dayNumber, weekDay: 0, startDate, endDate, daysOver: dayNumber - 14 };
}

/** Saang week mapupunta ang bagong expense. (Ended: tuloy sa Week 2 hanggang may bagong Start.) */
export const attributionWeek = (status) =>
  status.phase === 'week2' || status.phase === 'ended' ? 2 : 1;

/** Aling week ang ipapakita sa Dashboard hero. */
export const displayWeek = attributionWeek;

export const editableWeeks = (status) =>
  status.phase === 'idle' || status.phase === 'week1' ? [1, 2] : status.phase === 'week2' ? [2] : [];

export const finishedWeeks = (status) =>
  status.phase === 'week2' ? [1] : status.phase === 'ended' ? [1, 2] : [];

export function cycleLabel(status) {
  switch (status.phase) {
    case 'week1':
      return `Week 1 • Day ${status.weekDay} of 7`;
    case 'week2':
      return `Week 2 • Day ${status.weekDay} of 7`;
    case 'ended':
      return 'Cycle Ended • Waiting for Payday';
    default:
      return 'Cycle not started';
  }
}

/* ------------------------------------------------------------------ */
/* Envelope per-week helpers                                           */
/* ------------------------------------------------------------------ */
export const envLimit = (env, week) => num(env?.limits?.[week]);
export const envSpent = (env, week) => num(env?.spentByWeek?.[week]);

/** Ang Buffer ay rollover fund (hindi weekly envelope), kaya hindi ito kasama sa weekly totals. */
export const isBufferEnv = (e) => Boolean(e?.isBuffer);
export const envCovered = (env, week) => num(env?.covered?.[week]);
/** Natitira sa envelope para sa isang week: limit - spent + ang sinalo na ng Buffer. Negatibo = over. */
export const envRemaining = (env, week) => r2(envLimit(env, week) - envSpent(env, week) + envCovered(env, week));

export function weekTotals(envelopes, week) {
  const list = envelopes.filter((e) => !isBufferEnv(e));
  const limit = r2(list.reduce((s, e) => s + envLimit(e, week), 0));
  const spent = r2(list.reduce((s, e) => s + envSpent(e, week), 0));
  const covered = r2(list.reduce((s, e) => s + envCovered(e, week), 0));
  return { limit, spent, covered, left: r2(limit - spent + covered) };
}

/** DISPLAY-ONLY: net na natirang hindi nagastos ng isang week (net ng overspend ng ibang envelope). */
export const weekLeftover = (envelopes, week) => Math.max(0, weekTotals(envelopes, week).left);

/* ------------------------------------------------------------------ */
/* Priority payments na ibinabawas sa Unallocated Pool                  */
/* ------------------------------------------------------------------ */
const PRIORITY_TYPES = new Set(['bill', 'debt', 'savings_add']);

/** Bills, Hulugan at Savings Deposit lang. (Ang savings_withdraw, transfer at expense ay hindi.) */
export const isPoolPriority = (type) => PRIORITY_TYPES.has(type);

// Ang bagong bayad ay naka-link sa pool. Ang lumang entry na may poolDebit = null ay hindi kailanman
// ibinabawas (ang perang ginamit ay hindi galing sa pool). Ang pagpapalit ng uri (hal. withdraw -> add) ay naka-link.
const poolLinked = (oldTx) => !oldTx || oldTx.poolDebit != null || !isPoolPriority(oldTx.type);

const calcPoolDebit = (amount, available) =>
  r2(Math.min(Math.max(num(amount), 0), Math.max(0, num(available))));

/**
 * Preview para sa Quick Add modal. Return null kung hindi priority payment.
 * { linked:false } = lumang entry na hindi nakakaapekto sa pool.
 */
export function previewPoolDebit(type, amount, pool, oldTx = null) {
  if (!isPoolPriority(type)) return null;
  if (!poolLinked(oldTx)) return { linked: false };
  const available = Math.max(
    0,
    r2(num(pool) + (oldTx && oldTx.poolDebit != null ? num(oldTx.poolDebit) : 0))
  );
  const amt = Math.max(0, r2(num(amount)));
  const debit = calcPoolDebit(amt, available);
  return {
    linked: true,
    before: available,
    after: r2(available - debit),
    debit,
    shortfall: r2(Math.max(0, amt - debit)),
  };
}

/** Kabuuang naibawas sa pool ngayong buwan, ayon sa uri (para sa display sa Envelopes tab). */
export function poolDeductions(transactions, monthKey) {
  const out = { bill: 0, debt: 0, savings: 0 };
  for (const t of transactions || []) {
    if (!isPoolPriority(t.type) || !(num(t.poolDebit) > 0)) continue;
    if (monthKey && monthKeyOf(t.date) !== monthKey) continue;
    const k = t.type === 'savings_add' ? 'savings' : t.type;
    out[k] = r2(out[k] + num(t.poolDebit));
  }
  return out;
}

const startOfMonthMs = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? NaN : new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};

/**
 * Migration: ang mga bayad na bills / hulugan / savings na nasa history na ay ibabawas sa pool
 * (isang beses lang). Idempotent: ang may `poolDebit` na (number o null) ay hindi na ginagalaw.
 *  - Kwalipikado: bayad na naganap simula sa unang araw ng BUWAN ng pinakaunang pool-credited income.
 *    (Ang mga bayad bago noon ay galing sa perang hindi kailanman napasok sa pool, kaya poolDebit = null.)
 *  - Pinakaluma muna. Hindi lalampas sa natitirang pool kaya HINDI ito magiging negative;
 *    ang poolDebit ay ang totoong naibawas, kaya eksakto ang pagbalik kapag na-edit/na-delete.
 */
export function migratePoolDebits(state, { reevaluateNull = false } = {}) {
  const txs = state.transactions;
  const pending = txs.filter(
    (t) => isPoolPriority(t.type) && (t.poolDebit === undefined || (reevaluateNull && t.poolDebit === null))
  );
  if (pending.length === 0) return state;

  const credited = txs
    .filter((t) => t.type === 'income' && t.poolCredit)
    .map((t) => startOfMonthMs(t.date))
    .filter((ms) => Number.isFinite(ms));
  const cutoff = credited.length ? Math.min(...credited) : Infinity;

  let remaining = Math.max(0, num(state.unallocatedPool));
  const assigned = new Map();
  [...pending]
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .forEach((t) => {
      const when = new Date(t.date).getTime();
      if (!(when >= cutoff)) {
        assigned.set(t.id, null);
        return;
      }
      const d = calcPoolDebit(t.amount, remaining);
      remaining = r2(remaining - d);
      assigned.set(t.id, d);
    });

  return {
    ...state,
    unallocatedPool: remaining,
    transactions: txs.map((t) => (assigned.has(t.id) ? { ...t, poolDebit: assigned.get(t.id) } : t)),
  };
}

/** Magkano ang nabawas sa pool dahil sa migration (para sa notice). 0 kung walang nagbago. */
export function poolMigrationDelta(raw, migrated) {
  if (!raw || typeof raw !== 'object' || raw.schemaVersion === SCHEMA_VERSION) return 0;
  const before = Math.max(0, r2(num(raw.unallocatedPool)));
  return Math.max(0, r2(before - migrated.unallocatedPool));
}

/** Para sa notice: { before, after } kung may binago ang migration sa pool, o null. */
export function poolMigrationChange(raw, migrated) {
  if (!raw || typeof raw !== 'object' || raw.schemaVersion === SCHEMA_VERSION) return null;
  const before = Math.max(0, r2(num(raw.unallocatedPool)));
  const after = migrated.unallocatedPool;
  return Math.abs(before - after) > EPS ? { before, after } : null;
}

/**
 * Migration: ang LUMANG income (na-log bago ang Unallocated Pool, kaya walang `poolCredit`) ng
 * KASALUKUYANG BUWAN ay ibinibilang na sa pool. Ang mas lumang buwan ay minamarkahang `poolCredit: false`
 * (hindi kailanman ibibilang), kaya hindi ito nauulit at hindi lumolobo ang pool.
 */
export function creditLegacyIncome(state, monthKey = getCurrentMonthKey()) {
  let pool = Math.max(0, num(state.unallocatedPool));
  let changed = false;
  const transactions = state.transactions.map((t) => {
    if (t.type !== 'income' || t.poolCredit !== undefined) return t;
    changed = true;
    if (monthKeyOf(t.date) === monthKey && num(t.amount) > 0) {
      pool = r2(pool + num(t.amount));
      return { ...t, poolCredit: true };
    }
    return { ...t, poolCredit: false };
  });
  return changed ? { ...state, unallocatedPool: pool, transactions } : state;
}

/**
 * Catch-up: ang bayad (bill / hulugan / savings) na hindi pa buong naibawas sa pool (kasi kulang ang pool
 * noong binayaran, hal. nauna ang bayad kaysa income) ay dinadagdagan ng bawas hangga't may laman ang pool.
 * Pinakaluma muna. Hindi kailanman nagiging negative ang pool at laging tugma ang equation:
 *   pool = Income(poolCredit) - sum(poolDebit) - allocations
 * Tinatawag pagkatapos ng bawat pagbabago (income, bayad, delete, allocation) at sa migration.
 */
export function rebalancePool(state) {
  let pool = Math.max(0, num(state.unallocatedPool));
  if (pool <= EPS) return state;
  const need = state.transactions
    .filter((t) => isPoolPriority(t.type) && t.poolDebit != null && r2(num(t.amount) - num(t.poolDebit)) > EPS)
    .sort((a, b) => (new Date(a.date).getTime() || 0) - (new Date(b.date).getTime() || 0));
  if (need.length === 0) return state;

  const topped = new Map();
  for (const t of need) {
    if (pool <= EPS) break;
    const d = r2(Math.min(pool, num(t.amount) - num(t.poolDebit)));
    pool = r2(pool - d);
    topped.set(t.id, r2(num(t.poolDebit) + d));
  }
  return {
    ...state,
    unallocatedPool: pool,
    transactions: state.transactions.map((t) => (topped.has(t.id) ? { ...t, poolDebit: topped.get(t.id) } : t)),
  };
}

/** Aktuwal na binayad sa buwan (hindi lang ang naibawas sa pool): para sa BILLS / HULUGAN / SAVINGS PAID. */
export function priorityPaid(transactions, monthKey) {
  const out = { bill: 0, debt: 0, savings: 0 };
  for (const t of transactions || []) {
    if (!isPoolPriority(t.type)) continue;
    if (monthKey && monthKeyOf(t.date) !== monthKey) continue;
    const k = t.type === 'savings_add' ? 'savings' : t.type;
    out[k] = r2(out[k] + Math.max(0, num(t.amount)));
  }
  return out;
}

/** Kabuuang bayad na hindi pa sakop ng pool (kusang aayusin pagdating ng income / pagbawas ng allocation). */
export function poolShortfall(transactions) {
  let total = 0;
  for (const t of transactions || []) {
    if (!isPoolPriority(t.type) || t.poolDebit == null) continue;
    const gap = r2(num(t.amount) - num(t.poolDebit));
    if (gap > EPS) total = r2(total + gap);
  }
  return total;
}

/* ------------------------------------------------------------------ */
/* Delay (overdue) bills                                                */
/* Ang bill na hindi nabayaran sa isang buwan ay hindi nawawala: nagiging */
/* "delay" ito. Bawat buwan ay HIWALAY na entry (monthKey + halaga na     */
/* snapshot ng estimated amount noon). Hindi ito nagre-reserve ng pera   */
/* sa pool: nababawasan lang ang pool kapag may aktwal na bayad.         */
/* ------------------------------------------------------------------ */
export const MAX_OVERDUE_MONTHS_PER_ROLLOVER = 24; // safety laban sa maling orasan ng device
const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const isMonthKey = (k) => typeof k === 'string' && MONTH_KEY_RE.test(k);
/** '2026-11' -> 'Nov 2026' */
export const formatMonthKey = (key) => (isMonthKey(key) ? `${MONTH_NAMES[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}` : String(key ?? ''));

export function nextMonthKey(key) {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/** Mga buwan mula `fromKey` hanggang BAGO ang `toKey`. Pinakabagong `max` lang ang ibinabalik. */
export function monthsBefore(fromKey, toKey, max = MAX_OVERDUE_MONTHS_PER_ROLLOVER) {
  const out = [];
  let k = fromKey;
  while (isMonthKey(k) && isMonthKey(toKey) && k < toKey && out.length < 2400) {
    out.push(k);
    k = nextMonthKey(k);
  }
  return out.slice(-max);
}

export const billOverdue = (bill) => (Array.isArray(bill?.overdue) ? bill.overdue : []);
const sortOverdue = (list) => [...list].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
const mergeOverdue = (a, b) => {
  const map = new Map();
  for (const o of [...a, ...b]) if (!map.has(o.monthKey)) map.set(o.monthKey, o);
  return sortOverdue([...map.values()]);
};

function migrateBill(b, currentMonthKey) {
  const seen = new Map();
  for (const o of Array.isArray(b?.overdue) ? b.overdue : []) {
    const amount = r2(num(o?.amount));
    if (isMonthKey(o?.monthKey) && amount > 0 && !seen.has(o.monthKey)) seen.set(o.monthKey, { monthKey: o.monthKey, amount });
  }
  return {
    ...b,
    estimatedAmount: num(b.estimatedAmount),
    isPaid: Boolean(b.isPaid),
    overdue: sortOverdue([...seen.values()]),
    // Mula anong buwan sinusubaybayan ang bill (para hindi ma-delay ang mga buwan bago ito idagdag).
    startMonthKey: isMonthKey(b?.startMonthKey) ? b.startMonthKey : currentMonthKey || '',
  };
}

/** Buod ng kailangang bayaran sa isang bill: kasalukuyang buwan + mga delay. */
export function billDueSummary(bill) {
  const overdue = billOverdue(bill);
  const overdueTotal = r2(overdue.reduce((sum, o) => sum + num(o.amount), 0));
  const currentDue = bill?.isPaid ? 0 : r2(num(bill?.estimatedAmount));
  return {
    currentDue,
    overdue,
    overdueTotal,
    total: r2(currentDue + overdueTotal),
    hasOverdue: overdue.length > 0,
    needsPayment: currentDue > 0 || overdue.length > 0,
  };
}

/** Lahat ng delay sa lahat ng bills: para sa babala sa Dashboard. */
export function overdueSummary(bills) {
  const items = [];
  let total = 0;
  let monthCount = 0;
  for (const b of bills || []) {
    const d = billDueSummary(b);
    if (!d.hasOverdue) continue;
    items.push({ billId: b.id, name: b.name, months: d.overdue.map((o) => o.monthKey), total: d.overdueTotal });
    total = r2(total + d.overdueTotal);
    monthCount += d.overdue.length;
  }
  return { billCount: items.length, monthCount, total, items };
}

/**
 * Plano ng isang bayad: aling mga buwan ang sasaklawin. `includeCurrent` = ang kasalukuyang buwan,
 * `months` = mga delay na buwan. Bumabalik ng { amount, payCurrent, overdueMonths } o { error }.
 * (Ang `amount` ay mungkahi lang: pwede itong baguhin ng user bago i-save.)
 */
export function planBillPayment(bill, { includeCurrent = false, months = [] } = {}) {
  if (!bill) return { error: 'Hindi mahanap ang bill.' };
  const overdue = billOverdue(bill);
  const picked = [];
  for (const m of new Set(months)) {
    const entry = overdue.find((o) => o.monthKey === m);
    if (!entry) return { error: `Walang delay na ${formatMonthKey(m)} para sa ${bill.name}.` };
    picked.push(entry);
  }
  if (includeCurrent && bill.isPaid) return { error: 'Bayad na ang bill na ito ngayong buwan.' };
  if (!includeCurrent && picked.length === 0) return { error: 'Pumili ng buwan na babayaran.' };
  const amount = r2((includeCurrent ? num(bill.estimatedAmount) : 0) + picked.reduce((sum, o) => sum + num(o.amount), 0));
  return { amount, payCurrent: includeCurrent, overdueMonths: sortOverdue(picked).map((o) => o.monthKey) };
}

/** I-ignore ang isang delay na buwan (hal. nabayaran na pala sa labas ng app). WALANG pera na gagalaw. */
export function dismissBillOverdue(prev, billId, monthKey) {
  const bill = prev.bills.find((b) => b.id === billId);
  if (!bill) return { error: 'Hindi mahanap ang bill.' };
  const entry = billOverdue(bill).find((o) => o.monthKey === monthKey);
  if (!entry) return { error: `Walang delay na ${formatMonthKey(monthKey)}.` };
  const next = { ...bill, overdue: billOverdue(bill).filter((o) => o.monthKey !== monthKey) };
  return { state: { ...prev, bills: prev.bills.map((b) => (b.id === billId ? next : b)) }, entry };
}

/* ------------------------------------------------------------------ */
/* Migration / sanitizing (ligtas para sa existing localStorage at Firestore data) */
/* ------------------------------------------------------------------ */
function migrateEnvelope(e) {
  const { limit, spent, ...rest } = e || {};
  const hasWeekly = e && typeof e.limits === 'object' && e.limits !== null;
  const limits = hasWeekly ? e.limits : { 1: limit, 2: 0 }; // legacy weekly limit -> Week 1
  const spentSrc = e && typeof e.spentByWeek === 'object' && e.spentByWeek !== null ? e.spentByWeek : { 1: spent, 2: 0 };
  const cleanSpent = { 1: Math.max(0, num(spentSrc[1])), 2: Math.max(0, num(spentSrc[2])) };

  if (rest.isBuffer) {
    // Buffer = rollover fund na may running `balance`. Ang lumang weekly Buffer ay ginawang balance:
    // ang hindi nagamit na allocation (limit - spent) ng Week 1 at 2. Isang beses lang (kapag wala pang `balance`).
    const legacy = Math.max(0, r2(num(limits[1]) - cleanSpent[1] + (num(limits[2]) - cleanSpent[2])));
    const hasBalance = typeof rest.balance === 'number' && Number.isFinite(rest.balance);
    const { covered, absorbed, ...bufRest } = rest;
    return {
      ...bufRest,
      balance: hasBalance ? Math.max(0, r2(rest.balance)) : legacy,
      limits: { 1: 0, 2: 0 }, // walang weekly target ang Buffer
      spentByWeek: cleanSpent, // direct na gastos mula sa Buffer ngayong cycle (para sa Reports)
    };
  }

  const cv = rest.covered && typeof rest.covered === 'object' ? rest.covered : {};
  return {
    ...rest,
    limits: { 1: Math.max(0, num(limits[1])), 2: Math.max(0, num(limits[2])) },
    spentByWeek: cleanSpent,
    covered: { 1: Math.max(0, num(cv[1])), 2: Math.max(0, num(cv[2])) }, // sinalo ng Buffer
  };
}

const DEFAULT_BUFFER = {
  id: 'env-buffer',
  name: 'Buffer / Oops',
  limits: { 1: 0, 2: 0 },
  spentByWeek: { 1: 0, 2: 0 },
  isBuffer: true,
  balance: 0,
  icon: 'ShieldAlert',
  accent: 'violet',
};

/** Laging may Buffer (hindi ito nade-delete). Idempotent. */
const ensureBuffer = (envelopes) =>
  envelopes.some((e) => e.isBuffer) ? envelopes : [...envelopes, { ...DEFAULT_BUFFER }];

/** Ang Buffer envelope ay laging nasa pinakababa. Stable: hindi nagbabago ang ayos ng iba. */
export const sortBufferLast = (envelopes) => [
  ...envelopes.filter((e) => !e.isBuffer),
  ...envelopes.filter((e) => e.isBuffer),
];

function migrateCycle(c) {
  // Ang dating `leftover` markers (galing sa nakaraang bersyon) ay tinatanggal: wala na itong gamit.
  return {
    id: typeof c?.id === 'string' && c.id ? c.id : 'legacy',
    startDate: isValidDateKey(c?.startDate) ? c.startDate : null,
  };
}

/** Idempotent: ligtas i-run ulit-ulit sa luma o bagong data. */
export function migrateState(raw, opts = {}) {
  const monthKey = opts.monthKey || getCurrentMonthKey();
  const src = raw && typeof raw === 'object' ? raw : {};
  // Ang bersyon ng SOURCE data (hindi ng defaults): para ma-detect ang lumang / stale na state
  const fromVersion = Number(src.schemaVersion) || 0;
  // Tinanggal na ang Total Savings: hindi na ito bahagi ng state (ang mga lumang savings entry sa history ay nananatili).
  const { totalSavings: _removedSavings, ...merged } = { ...INITIAL_DATA, ...src };
  const base = {
    ...merged,
    schemaVersion: SCHEMA_VERSION,
    leftoverPool: Math.max(0, r2(num(merged.leftoverPool))),
    unallocatedPool: Math.max(0, r2(num(merged.unallocatedPool))),
    // Neutral ang bawat card: tinatanggal ang dating fixed role / purpose label (Salary Hub, Savings Vault, atbp.)
    wallets: (Array.isArray(merged.wallets) ? merged.wallets : []).map(({ role, ...w }) => ({
      ...w,
      balance: num(w.balance),
    })),
    paydayDays: sanitizePaydayDays(merged.paydayDays),
    envelopes: sortBufferLast(ensureBuffer((Array.isArray(merged.envelopes) ? merged.envelopes : []).map(migrateEnvelope))),
    bills: (Array.isArray(merged.bills) ? merged.bills : []).map((b) => migrateBill(b, merged.currentMonthKey)),
    debts: (Array.isArray(merged.debts) ? merged.debts : []).map((d) => ({
      ...d,
      totalAmount: num(d.totalAmount),
      remainingAmount: num(d.remainingAmount),
      monthlySuggested: num(d.monthlySuggested),
    })),
    transactions: Array.isArray(merged.transactions) ? merged.transactions : [],
    cycle: migrateCycle(merged.cycle),
  };
  const upgrading = fromVersion < SCHEMA_VERSION;
  let next = base;
  if (upgrading) next = creditLegacyIncome(next, monthKey);
  next = migratePoolDebits(next, { reevaluateNull: upgrading });
  return rebalancePool(settleBuffer(next));
}

export const createFreshState = () =>
  migrateState({ ...INITIAL_DATA, currentMonthKey: getCurrentMonthKey() });

/**
 * Monthly Bills auto-spawn: kapag mas bago na ang kalendaryong buwan kaysa sa naka-save,
 * lahat ng naka-setup na bills ay babalik sa UNPAID. Mga bills lang ang nire-reset (walang bagong
 * kopya), kaya walang duplicate. Forward-only: hindi babalik kung mali ang oras ng device.
 */
export function checkMonthlyRollover(rawState, activeMonthKey = getCurrentMonthKey()) {
  const merged = migrateState(rawState);
  if (!merged.currentMonthKey) {
    return { state: { ...merged, currentMonthKey: activeMonthKey }, rolledOver: false };
  }
  if (merged.currentMonthKey < activeMonthKey) {
    // Ang bill na hindi nabayaran sa buwang lumipas ay nagiging DELAY (hiwalay na entry kada buwan, walang
    // patong-patong na halaga). Kasama ang mga buwang nalampasan nang hindi nabuksan ang app.
    const missedMonths = monthsBefore(merged.currentMonthKey, activeMonthKey);
    let newBills = 0;
    let newTotal = 0;
    const bills = merged.bills.map((b) => {
      const added = [];
      for (const m of missedMonths) {
        if (b.startMonthKey && m < b.startMonthKey) continue; // wala pa ang bill noon
        if (m === merged.currentMonthKey && b.isPaid) continue; // bayad
        if (b.overdue.some((o) => o.monthKey === m)) continue;
        added.push({ monthKey: m, amount: r2(num(b.estimatedAmount)) });
      }
      if (added.length) {
        newBills += 1;
        newTotal = r2(newTotal + added.reduce((sum, o) => sum + o.amount, 0));
      }
      return { ...b, isPaid: false, overdue: sortOverdue([...b.overdue, ...added]) };
    });
    return {
      state: { ...merged, currentMonthKey: activeMonthKey, bills },
      rolledOver: true,
      newOverdue: { billCount: newBills, total: newTotal },
    };
  }
  return { state: merged, rolledOver: false };
}

/* ------------------------------------------------------------------ */
/* Transaction effects (apply = +1, revert = -1)                        */
/* ------------------------------------------------------------------ */
export function applyTransactionEffect(state, tx, direction = 1) {
  const amt = num(tx.amount);
  let wallets = state.wallets;
  let envelopes = state.envelopes;
  let bills = state.bills;
  let debts = state.debts;
  let unallocatedPool = state.unallocatedPool || 0;
  let leftoverPool = state.leftoverPool || 0;

  const bump = (id, delta) => {
    wallets = wallets.map((w) => (w.id === id ? { ...w, balance: r2(w.balance + delta) } : w));
  };
  // Ang envelope/cycle effects ay para lang sa transaction ng KASALUKUYANG cycle.
  const sameCycle = (tx.cycleId ?? 'legacy') === state.cycle.id;

  switch (tx.type) {
    case 'expense': {
      bump(tx.walletId, -direction * amt);
      envelopes = envelopes.map((e) => {
        if (e.id !== tx.envelopeId) return e;
        const w = tx.week === 2 ? 2 : 1;
        if (e.isBuffer) {
          // Ang gastos mula sa Buffer ay bumabawas sa running balance nito (kahit anong cycle)
          return {
            ...e,
            balance: Math.max(0, r2(num(e.balance) - direction * amt)),
            spentByWeek: sameCycle
              ? { ...e.spentByWeek, [w]: Math.max(0, r2(envSpent(e, w) + direction * amt)) }
              : e.spentByWeek,
          };
        }
        // Ang envelope effects ay para lang sa transaction ng KASALUKUYANG cycle.
        if (!sameCycle) return e;
        return { ...e, spentByWeek: { ...e.spentByWeek, [w]: Math.max(0, r2(envSpent(e, w) + direction * amt)) } };
      });
      break;
    }
    case 'income': {
      bump(tx.walletId, direction * amt);
      // Bagong income lang ang may poolCredit; ang lumang income ay hindi nagagalaw ang pool.
      if (tx.poolCredit) unallocatedPool = r2(unallocatedPool + direction * amt);
      break;
    }
    case 'transfer': {
      bump(tx.fromWalletId, -direction * r2(amt + num(tx.fee)));
      bump(tx.toWalletId, direction * amt);
      break;
    }
    // Legacy: wala nang Savings feature. Nandito lang ito para maibalik ng Delete ang wallet balance
    // at pool ng mga lumang savings entry sa history.
    case 'savings_add': {
      bump(tx.walletId, -direction * amt);
      unallocatedPool = r2(unallocatedPool - direction * num(tx.poolDebit));
      break;
    }
    case 'savings_withdraw': {
      bump(tx.walletId, direction * amt);
      break;
    }
    case 'bill': {
      bump(tx.walletId, -direction * amt);
      // `settledOverdue` = mga delay na buwan na binayaran ng transaction na ito (snapshot, para reversible).
      // `payCurrent` = kasama ba ang kasalukuyang buwan (default true para sa mga lumang transaction).
      const settled = Array.isArray(tx.settledOverdue) ? tx.settledOverdue : [];
      const coversCurrent = tx.payCurrent !== false;
      // Ang bill ng nakaraang buwan ay hindi dapat makagalaw ng PAID status ng bill ngayong buwan.
      const inCurrentMonth = monthKeyOf(tx.date) === state.currentMonthKey;
      bills = bills.map((b) => {
        if (b.id !== tx.billId) return b;
        let overdue = billOverdue(b);
        if (settled.length) {
          overdue =
            direction === 1
              ? overdue.filter((o) => !settled.some((s) => s.monthKey === o.monthKey))
              : mergeOverdue(overdue, settled);
        }
        const isPaid = coversCurrent && inCurrentMonth ? direction === 1 : b.isPaid;
        return { ...b, overdue, isPaid };
      });
      unallocatedPool = r2(unallocatedPool - direction * num(tx.poolDebit));
      break;
    }
    case 'debt': {
      bump(tx.walletId, -direction * amt);
      debts = debts.map((d) =>
        d.id === tx.debtId
          ? { ...d, remainingAmount: Math.max(0, r2(d.remainingAmount - direction * amt)) }
          : d
      );
      unallocatedPool = r2(unallocatedPool - direction * num(tx.poolDebit));
      break;
    }
    case 'leftover': {
      // Hindi na nagagawa ang Leftover transaction. Nandito lang ito para maibalik ng Delete ang
      // mga lumang entry (galing sa nakaraang bersyon) at ang kaukulang wallet balance.
      if (direction === -1) {
        bump(tx.walletId, -amt);
        if (tx.source === 'legacy') leftoverPool = r2(leftoverPool + amt);
      }
      break;
    }
    default:
      break;
  }

  return {
    ...state,
    unallocatedPool,
    leftoverPool,
    wallets,
    envelopes,
    bills,
    debts,
  };
}

/* ------------------------------------------------------------------ */
/* Amount at wallet balance guards                                      */
/* ------------------------------------------------------------------ */
export const ZERO_AMOUNT_ERROR = 'Hindi pwedeng ₱0 o negatibo ang amount. Maglagay ng amount na mas mataas sa ₱0.';

/** Ang wallet at halagang kailangang mabawas para sa isang transaction (null kung walang babawasan sa wallet). */
export function walletDebitFor(tx) {
  const amt = r2(num(tx?.amount));
  switch (tx?.type) {
    case 'expense':
    case 'bill':
    case 'debt':
      return { walletId: tx.walletId, required: amt };
    case 'transfer':
      return { walletId: tx.fromWalletId, required: r2(amt + Math.max(0, num(tx.fee))) };
    default:
      return null; // income ay nagdadagdag lang sa wallet
  }
}

/** { wallet, required, available } kapag kulang ang balance ng babawasang wallet, o null kung sapat. */
export function walletShortage(wallets, tx) {
  const debit = walletDebitFor(tx);
  if (!debit) return null;
  const wallet = (wallets || []).find((w) => w.id === debit.walletId);
  if (!wallet) return null;
  const available = r2(num(wallet.balance));
  return available + EPS >= debit.required ? null : { wallet, required: debit.required, available };
}

export const insufficientMessage = ({ wallet, required, available }) =>
  `Kulang ang balance ng ${wallet.name}. Available: ₱${fmt(available)} • Kailangan: ₱${fmt(required)} ` +
  `(kulang ng ₱${fmt(r2(required - available))}). Pumili ng ibang card / wallet o i-transfer muna ang pera.`;

/** Mga balance ng wallets kung wala ang transaction na ito (para sa live check habang ine-edit). */
export function walletsWithoutTx(wallets, tx) {
  if (!tx) return wallets;
  const mini = {
    wallets,
    envelopes: [],
    bills: [],
    debts: [],
    cycle: { id: tx.cycleId ?? 'legacy' },
    currentMonthKey: '',
    unallocatedPool: 0,
    leftoverPool: 0,
  };
  return applyTransactionEffect(mini, tx, -1).wallets;
}

/**
 * Save (bago o edit) ng transaction.
 * Return: { state, tx } kapag valid, o { error } (walang binabago) kapag hindi.
 */
export function saveTransaction(prev, payload, existingId = null, ctx = {}) {
  const amount = r2(payload?.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { error: ZERO_AMOUNT_ERROR };

  if (payload?.type === 'leftover') {
    return { error: 'Hindi na sinusuportahan ang Leftover transaction: display lang na ang leftover.' };
  }
  if (payload?.type === 'savings_add' || payload?.type === 'savings_withdraw') {
    return { error: 'Wala nang Savings sa PesoEnvelope. Gamitin ang Expense, Bill, Hulugan o Transfer.' };
  }

  const status = ctx.status || getCycleStatus(prev.cycle);
  const nowIso = ctx.now || new Date().toISOString();
  const clean = { ...payload, amount };
  if (clean.type === 'transfer') clean.fee = r2(Math.max(0, num(clean.fee)));

  let base = prev;
  let oldTx = null;
  if (existingId) {
    oldTx = prev.transactions.find((t) => t.id === existingId);
    if (!oldTx) return { error: 'Hindi mahanap ang transaction.' };
    if (oldTx.type === 'savings_add' || oldTx.type === 'savings_withdraw') {
      return { error: 'Lumang Savings entry ito at hindi na pwedeng i-edit. I-delete na lang para maibalik ang balance.' };
    }
    if (oldTx.type === 'leftover') {
      return { error: 'Lumang Leftover entry ito at hindi na pwedeng i-edit. I-delete na lang para maibalik ang balance.' };
    }
    base = applyTransactionEffect(prev, oldTx, -1);
  }

  const walletIds = clean.type === 'transfer' ? [clean.fromWalletId, clean.toWalletId] : [clean.walletId];
  if (!walletIds.every((id) => id && base.wallets.some((w) => w.id === id))) {
    return { error: 'Pumili ng wallet.' };
  }

  if (clean.type === 'bill') {
    const bill = base.bills.find((b) => b.id === clean.billId);
    if (!existingId && !bill) return { error: 'Hindi mahanap ang bill.' };
    // Ano ang sinasaklawan ng bayad: kasalukuyang buwan at/o mga delay na buwan. Sa edit, ang dating
    // saklaw ang gagamitin kung walang bagong ibinigay.
    const months = Array.isArray(clean.overdueMonths)
      ? clean.overdueMonths
      : (oldTx?.settledOverdue || []).map((o) => o.monthKey);
    const payCurrent = clean.payCurrent === undefined ? (oldTx ? oldTx.payCurrent !== false : true) : Boolean(clean.payCurrent);
    delete clean.overdueMonths;
    if (bill) {
      if (!existingId && payCurrent && bill.isPaid) return { error: 'Bayad na ang bill na ito ngayong buwan.' };
      const settled = [];
      for (const m of new Set(months)) {
        const entry = billOverdue(bill).find((o) => o.monthKey === m);
        if (!entry) return { error: `Walang delay na ${formatMonthKey(m)} para sa ${bill.name}.` };
        settled.push({ monthKey: entry.monthKey, amount: entry.amount });
      }
      if (!existingId && !payCurrent && settled.length === 0) return { error: 'Pumili ng buwan na babayaran.' };
      clean.settledOverdue = sortOverdue(settled);
      clean.payCurrent = payCurrent;
    } else {
      // Tinigil na ang bill: panatilihin kung ano ang naka-record sa lumang bayad.
      clean.settledOverdue = oldTx?.settledOverdue || [];
      clean.payCurrent = payCurrent;
    }
  }

  if (!existingId && clean.type === 'debt') {
    if (!base.debts.some((d) => d.id === clean.debtId)) return { error: 'Hindi mahanap ang hulugan.' };
  }

  // Gastos mula sa Buffer: hindi pwedeng lumampas sa running balance ng Buffer
  if (clean.type === 'expense') {
    const target = base.envelopes.find((e) => e.id === clean.envelopeId);
    if (target?.isBuffer && num(target.balance) + EPS < amount) {
      return {
        error: `Kulang ang Buffer. Available: ₱${fmt(num(target.balance))} • Kailangan: ₱${fmt(amount)}. Mag-top up muna ng Buffer o pumili ng ibang envelope.`,
      };
    }
  }

  // Sapat ba ang balance ng wallet na babawasan? (Sa edit, ibinalik na ng `base` ang dating bayad.)
  const shortage = walletShortage(base.wallets, clean);
  if (shortage) return { error: insufficientMessage(shortage) };

  let tx;
  if (oldTx) {
    tx = { ...oldTx, ...clean, id: oldTx.id, date: oldTx.date };
  } else {
    tx = { id: newId('tx'), date: nowIso, ...clean };
    if (tx.type === 'expense') {
      tx.cycleId = prev.cycle.id;
      tx.week = attributionWeek(status);
    } else if (tx.type === 'income') {
      tx.poolCredit = true; // madadagdag sa Unallocated Pool
    }
  }

  // Priority payment: ibawas sa Unallocated Pool (hanggang sa kaya lang ng pool, hindi magiging negative)
  if (isPoolPriority(tx.type)) {
    tx.poolDebit = poolLinked(oldTx) ? calcPoolDebit(tx.amount, base.unallocatedPool) : null;
  } else {
    delete tx.poolDebit;
  }

  const applied = applyTransactionEffect(base, tx, 1);
  if (applied.unallocatedPool < -EPS) {
    return {
      error:
        'Hindi ma-save: nailaan na sa envelopes o nagamit na sa bills / hulugan ang perang ito. Bawasan muna ang allocations.',
    };
  }

  const transactions = oldTx
    ? prev.transactions.map((t) => (t.id === oldTx.id ? tx : t))
    : [tx, ...prev.transactions];
  return { state: rebalancePool(settleBuffer({ ...applied, transactions })), tx };
}

export function deleteTransaction(prev, txId) {
  const tx = prev.transactions.find((t) => t.id === txId);
  if (!tx) return { error: 'Hindi mahanap ang transaction.' };
  const reverted = applyTransactionEffect(prev, tx, -1);
  if (reverted.unallocatedPool < -EPS) {
    return {
      error: `Hindi ma-delete: ₱${fmt(-reverted.unallocatedPool)} ng income na ito ay nailaan na sa envelopes o nagamit na sa bills / hulugan. Bawasan muna ang allocations.`,
    };
  }
  return { state: rebalancePool(settleBuffer({ ...reverted, transactions: prev.transactions.filter((t) => t.id !== txId) })) };
}

/* ------------------------------------------------------------------ */
/* Zero-based allocation                                                */
/* ------------------------------------------------------------------ */
export function setEnvelopeLimit(prev, envId, week, value, status = getCycleStatus(prev.cycle)) {
  if (week !== 1 && week !== 2) return { error: 'Invalid na week.' };
  if (!editableWeeks(status).includes(week)) {
    return {
      error:
        status.phase === 'ended'
          ? 'Tapos na ang cycle. Pindutin ang Start Week 1 sa susunod na sahod.'
          : `Tapos na ang Week ${week}; hindi na pwedeng baguhin ang target.`,
    };
  }
  const env = prev.envelopes.find((e) => e.id === envId);
  if (!env) return { error: 'Hindi mahanap ang envelope.' };
  if (env.isBuffer) return { error: 'Ang Buffer ay rollover fund, walang weekly target. Gamitin ang Top-up.' };

  const target = r2(value);
  if (!Number.isFinite(target) || target < 0) return { error: 'Maglagay ng valid na amount (0 o higit pa).' };

  const spent = envSpent(env, week);
  if (target < spent - EPS) {
    return { error: `Hindi pwedeng mas mababa sa nagastos na ₱${fmt(spent)} ang target ng ${env.name}.` };
  }

  const delta = r2(target - envLimit(env, week));
  if (delta > prev.unallocatedPool + EPS) {
    return {
      error: `Kulang ang Unallocated Pool! Available ₱${fmt(prev.unallocatedPool)}, kulang pa ng ₱${fmt(
        delta - prev.unallocatedPool
      )} para sa dagdag na ₱${fmt(delta)}.`,
    };
  }

  return {
    state: rebalancePool(
      settleBuffer({
        ...prev,
        unallocatedPool: Math.max(0, r2(prev.unallocatedPool - delta)),
        envelopes: prev.envelopes.map((e) =>
          e.id === envId ? { ...e, limits: { ...e.limits, [week]: target } } : e
        ),
      })
    ),
  };
}

export const MAX_ENVELOPE_NAME = 30;

/**
 * Validation ng pangalan ng envelope: hindi blangko, hindi masyadong mahaba, at walang kapareho
 * (hindi case-sensitive) sa ibang envelope. Return error message, o null kung ok.
 */
export function envelopeNameError(envelopes, name, exceptId = null) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Maglagay ng pangalan ng envelope.';
  if (clean.length > MAX_ENVELOPE_NAME) return `Hanggang ${MAX_ENVELOPE_NAME} characters lang ang pangalan ng envelope.`;
  const dup = envelopes.find((e) => e.id !== exceptId && String(e.name).trim().toLowerCase() === clean.toLowerCase());
  return dup ? `May envelope na may pangalang "${dup.name}". Pumili ng ibang pangalan.` : null;
}

export function addEnvelope(prev, name, week, amount = 0, status = getCycleStatus(prev.cycle)) {
  const nameErr = envelopeNameError(prev.envelopes, name);
  if (nameErr) return { error: nameErr };
  const trimmed = String(name).replace(/\s+/g, ' ').trim();
  const target = r2(amount || 0);
  if (!Number.isFinite(target) || target < 0) return { error: 'Maglagay ng valid na amount.' };

  const env = {
    id: newId('env'),
    name: trimmed,
    limits: { 1: 0, 2: 0 },
    spentByWeek: { 1: 0, 2: 0 },
    covered: { 1: 0, 2: 0 },
    isBuffer: false,
    icon: 'Utensils',
  };
  // Papasok bago ang Buffer: laging nasa pinakababa ang Buffer
  const withEnv = { ...prev, envelopes: sortBufferLast([...prev.envelopes, env]) };
  if (target === 0) return { state: withEnv };
  return setEnvelopeLimit(withEnv, env.id, week, target, status);
}

/** I-rename ang envelope. Ang limits, spent at isBuffer ay hindi ginagalaw. */
export function renameEnvelope(prev, envId, name) {
  const env = prev.envelopes.find((e) => e.id === envId);
  if (!env) return { error: 'Hindi mahanap ang envelope.' };
  const nameErr = envelopeNameError(prev.envelopes, name, envId);
  if (nameErr) return { error: nameErr };
  const clean = String(name).replace(/\s+/g, ' ').trim();
  if (clean === env.name) return { state: prev };
  return {
    state: { ...prev, envelopes: prev.envelopes.map((e) => (e.id === envId ? { ...e, name: clean } : e)) },
  };
}

/**
 * Ang halagang babalik sa Unallocated Pool kapag dinelete ang envelope: ang HINDI PA NAGASTOS na allocation
 * (limit - spent, hindi bababa sa 0) ng mga week na pwede pang baguhin. Ang nagastos na ay wala na sa wallets,
 * at ang tapos na week ay naka-lock (hindi ibinabalik sa pool, gaya ng leftover pagkatapos ng cycle).
 */
export function envelopeRefund(env, status) {
  const weeks = editableWeeks(status);
  const part = (w) => (weeks.includes(w) ? Math.max(0, r2(envLimit(env, w) - envSpent(env, w))) : 0);
  const week1 = part(1);
  const week2 = part(2);
  return { week1, week2, total: r2(week1 + week2) };
}

/** I-delete ang envelope (hindi pwede ang Buffer). Ang refund ay babalik sa Unallocated Pool. */
export function deleteEnvelope(prev, envId, status = getCycleStatus(prev.cycle)) {
  const env = prev.envelopes.find((e) => e.id === envId);
  if (!env) return { error: 'Hindi mahanap ang envelope.' };
  if (env.isBuffer) return { error: 'Hindi pwedeng i-delete ang Buffer envelope.' };
  const refund = envelopeRefund(env, status);
  return {
    refund: refund.total,
    state: rebalancePool({
      ...prev,
      unallocatedPool: r2(num(prev.unallocatedPool) + refund.total),
      envelopes: sortBufferLast(prev.envelopes.filter((e) => e.id !== envId)),
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Buffer = isang rollover fund (hindi nagre-reset kada linggo / cycle)  */
/* ------------------------------------------------------------------ */
export const bufferOf = (state) => state.envelopes.find((e) => e.isBuffer) || null;

/** Kabuuang overspend na kusang sinalo ng Buffer ngayong cycle. */
export const bufferAbsorbed = (envelopes) =>
  r2(envelopes.filter((e) => !e.isBuffer).reduce((sum, e) => sum + envCovered(e, 1) + envCovered(e, 2), 0));

/**
 * Kusang saluhin ng Buffer ang overspend ng ibang envelopes (gamit ang running balance nito).
 * Reversible: kapag nabawasan ang overspend (na-edit / na-delete ang gastos, o tinaasan ang target),
 * ibinabalik sa Buffer ang sobrang nasalo. Kapag kulang ang balance, ang natitira ay mananatiling "over"
 * hanggang mag-top up (kusa itong sasaluhin). Tinatawag pagkatapos ng bawat pagbabago sa gastos / target.
 */
export function settleBuffer(state) {
  const buf = bufferOf(state);
  if (!buf) return state;
  let balance = Math.max(0, num(buf.balance));
  let changed = false;
  const envelopes = state.envelopes.map((e) => {
    if (e.isBuffer) return e;
    const covered = { 1: envCovered(e, 1), 2: envCovered(e, 2) };
    let touched = false;
    for (const w of [1, 2]) {
      const needed = Math.max(0, r2(envSpent(e, w) - envLimit(e, w)));
      const cur = covered[w];
      if (needed < cur - EPS) {
        balance = r2(balance + (cur - needed));
        covered[w] = needed;
        touched = true;
      } else if (needed > cur + EPS && balance > EPS) {
        const take = r2(Math.min(needed - cur, balance));
        balance = r2(balance - take);
        covered[w] = r2(cur + take);
        touched = true;
      }
    }
    if (!touched) return e;
    changed = true;
    return { ...e, covered };
  });
  if (!changed) return state;
  return { ...state, envelopes: envelopes.map((e) => (e.isBuffer ? { ...e, balance } : e)) };
}

/** Top-up ng Buffer mula sa Unallocated Pool. Hindi pwedeng lumagpas sa available na pool. */
export function topUpBuffer(prev, amount) {
  const amt = r2(amount);
  if (!Number.isFinite(amt) || amt <= 0) return { error: ZERO_AMOUNT_ERROR };
  const buf = bufferOf(prev);
  if (!buf) return { error: 'Walang Buffer.' };
  const pool = r2(num(prev.unallocatedPool));
  if (amt > pool + EPS) {
    return {
      error: `Kulang ang Unallocated Pool! Available ₱${fmt(pool)}, kulang pa ng ₱${fmt(r2(amt - pool))} para sa top-up na ₱${fmt(amt)}.`,
    };
  }
  const before = r2(num(buf.balance));
  const topped = {
    ...prev,
    unallocatedPool: Math.max(0, r2(pool - amt)),
    envelopes: prev.envelopes.map((e) => (e.id === buf.id ? { ...e, balance: r2(before + amt) } : e)),
  };
  const settled = settleBuffer(topped);
  const absorbedNow = r2(bufferAbsorbed(settled.envelopes) - bufferAbsorbed(prev.envelopes));
  return { state: rebalancePool(settled), absorbedNow: Math.max(0, absorbedNow) };
}

/** Ibalik ang bahagi ng Buffer sa Unallocated Pool (hindi lalampas sa balance ng Buffer). */
export function returnBufferToPool(prev, amount) {
  const amt = r2(amount);
  if (!Number.isFinite(amt) || amt <= 0) return { error: ZERO_AMOUNT_ERROR };
  const buf = bufferOf(prev);
  if (!buf) return { error: 'Walang Buffer.' };
  const bal = r2(num(buf.balance));
  if (amt > bal + EPS) return { error: `Kulang ang Buffer. Available ₱${fmt(bal)}, hindi kayang ibalik ang ₱${fmt(amt)}.` };
  return {
    state: rebalancePool({
      ...prev,
      unallocatedPool: r2(num(prev.unallocatedPool) + amt),
      envelopes: prev.envelopes.map((e) => (e.id === buf.id ? { ...e, balance: Math.max(0, r2(bal - amt)) } : e)),
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Start Week 1 (manual, tuwing sahod / cutoff)                         */
/* ------------------------------------------------------------------ */
/**
 * Ang halagang babalik sa Unallocated Pool kapag nag-restart ng cycle habang tumatakbo pa ito:
 * ang HINDI PA NAGAGASTOS na targets (limit - spent) ng mga week na pwede pang baguhin. Gaya ng pag-delete
 * ng envelope: ang nagastos na ay wala na sa wallets, at ang naka-lock na week ay hindi ibinabalik.
 * Kapag tapos na ang cycle ('ended') walang ibabalik (gaya ng dati).
 */
export function cycleRestartRefund(prev, status = getCycleStatus(prev.cycle)) {
  return r2(prev.envelopes.filter((e) => !e.isBuffer).reduce((sum, e) => sum + envelopeRefund(e, status).total, 0));
}

export function startCycle(prev, dateKey, today = localDateKey()) {
  if (!isValidDateKey(dateKey)) return { error: 'Pumili ng valid na petsa.' };
  if (dateKey > today) return { error: 'Hindi pwedeng future date. Pindutin ang Start Week 1 sa araw ng sahod.' };
  if (daysBetween(dateKey, today) > 13) {
    return { error: 'Lampas 14 days na ang petsang iyon, tapos na sana ang cycle. Pumili ng mas bagong petsa.' };
  }

  const status = getCycleStatus(prev.cycle, today);

  // Unang beses (o galing sa lumang data): huwag burahin ang kasalukuyang targets.
  if (status.phase === 'idle') {
    return { state: { ...prev, cycle: { ...prev.cycle, startDate: dateKey } } };
  }

  // Ulit na pindot sa parehong petsa habang tumatakbo pa ang cycle (hal. akala hindi gumana ang una):
  // walang binabago. Dati, binubura nito ang lahat ng targets at hindi ibinabalik ang pera sa pool.
  if ((status.phase === 'week1' || status.phase === 'week2') && status.startDate === dateKey) {
    return { state: prev, unchanged: true };
  }

  // Bagong sahod: bagong cycle. Targets at spent ay nagre-reset. Ang hindi pa nagagastos na targets ng
  // cycle na tumatakbo pa ay ibinabalik sa Unallocated Pool para walang nawawalang pera. Ang Buffer ay naka-carry over.
  const refund = cycleRestartRefund(prev, status);
  return {
    refund,
    state: rebalancePool({
      ...prev,
      unallocatedPool: r2(num(prev.unallocatedPool) + refund),
      cycle: {
        id: newId(`cycle-${dateKey}`),
        startDate: dateKey,
      },
      // Targets, spent at sinalo ay nagre-reset. Ang `balance` ng Buffer ay HINDI: rollover ito.
      envelopes: prev.envelopes.map((e) => ({
        ...e,
        limits: { 1: 0, 2: 0 },
        spentByWeek: { 1: 0, 2: 0 },
        ...(e.isBuffer ? {} : { covered: { 1: 0, 2: 0 } }),
      })),
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Cards / Wallets: idagdag, i-edit, i-remove (may guard)               */
/* ------------------------------------------------------------------ */
export const MAX_WALLET_NAME = 24;
export const WALLET_TYPES = [
  { id: 'bank', label: 'Bank' },
  { id: 'ewallet', label: 'E-Wallet' },
  { id: 'cash', label: 'Cash' },
];
const WALLET_STYLES = [
  { gradient: 'from-emerald-400 via-teal-600 to-slate-900', badgeColor: 'bg-emerald-400/20 text-emerald-200 border-emerald-300/30' },
  { gradient: 'from-blue-500 via-indigo-700 to-slate-950', badgeColor: 'bg-blue-400/20 text-blue-200 border-blue-300/30' },
  { gradient: 'from-violet-500 via-purple-700 to-slate-950', badgeColor: 'bg-violet-400/20 text-violet-200 border-violet-300/30' },
  { gradient: 'from-cyan-400 via-emerald-600 to-slate-950', badgeColor: 'bg-cyan-400/20 text-cyan-200 border-cyan-300/30' },
  { gradient: 'from-rose-500 via-pink-700 to-slate-950', badgeColor: 'bg-rose-400/20 text-rose-200 border-rose-300/30' },
  { gradient: 'from-amber-400 via-orange-600 to-stone-900', badgeColor: 'bg-amber-400/20 text-amber-200 border-amber-300/30' },
];

const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const cleanLast4 = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 4);

/** Error message kung blangko / masyadong mahaba / duplicate ang pangalan ng card. Null kung ok. */
export function walletNameError(wallets, name, exceptId = null) {
  const clean = cleanName(name);
  if (!clean) return 'Maglagay ng pangalan ng card.';
  if (clean.length > MAX_WALLET_NAME) return `Hanggang ${MAX_WALLET_NAME} characters lang ang pangalan ng card.`;
  const dup = wallets.find((w) => w.id !== exceptId && cleanName(w.name).toLowerCase() === clean.toLowerCase());
  return dup ? `May card na may pangalang "${dup.name}". Pumili ng ibang pangalan.` : null;
}

/** Magdagdag ng card / wallet na aktwal mong ginagamit. Ang initial balance ay hindi pwedeng negatibo. */
export function addWallet(prev, { name, balance = 0, type = 'bank', last4 = '' } = {}) {
  const nameErr = walletNameError(prev.wallets, name);
  if (nameErr) return { error: nameErr };
  const bal = r2(num(balance));
  if (!Number.isFinite(bal) || bal < 0) return { error: 'Ang initial balance ay hindi pwedeng negatibo.' };
  const kind = WALLET_TYPES.some((t) => t.id === type) ? type : 'bank';
  const style = WALLET_STYLES[prev.wallets.length % WALLET_STYLES.length];
  const wallet = {
    id: newId('w'),
    name: cleanName(name),
    type: kind,
    last4: kind === 'cash' ? 'CASH' : cleanLast4(last4),
    balance: bal,
    ...style,
  };
  return { state: { ...prev, wallets: [...prev.wallets, wallet] }, wallet };
}

/** I-edit ang pangalan, uri at last 4 digits. Hindi ginagalaw ang balance (galing lang ito sa transactions). */
export function updateWallet(prev, walletId, { name, type, last4 } = {}) {
  const w = prev.wallets.find((x) => x.id === walletId);
  if (!w) return { error: 'Hindi mahanap ang card.' };
  const nextName = name === undefined ? w.name : name;
  const nameErr = walletNameError(prev.wallets, nextName, walletId);
  if (nameErr) return { error: nameErr };
  const kind = type === undefined ? w.type : WALLET_TYPES.some((t) => t.id === type) ? type : w.type;
  const digits = last4 === undefined ? (w.last4 === 'CASH' ? '' : w.last4) : cleanLast4(last4);
  const next = { ...w, name: cleanName(nextName), type: kind, last4: kind === 'cash' ? 'CASH' : digits };
  return { state: { ...prev, wallets: prev.wallets.map((x) => (x.id === walletId ? next : x)) } };
}

/** Impormasyon bago mag-remove ng card: balance, ilang transaction ang gumamit dito, at kung huli na ito. */
export function walletRemovalInfo(state, walletId) {
  const w = state.wallets.find((x) => x.id === walletId);
  const txCount = state.transactions.filter(
    (t) => t.walletId === walletId || t.fromWalletId === walletId || t.toWalletId === walletId
  ).length;
  return { wallet: w || null, balance: r2(num(w?.balance)), txCount, isLast: state.wallets.length <= 1 };
}

/**
 * I-remove ang card. GUARD: hindi pwede kung may balance pa (i-transfer muna) o kung ito na ang huling card.
 * Kung may history pa (txCount > 0), nananatili ang mga transaction (lalabas na "Deleted card"); ang UI ang
 * nagpapakita ng warning at humihingi ng confirmation bago tawagin ito.
 */
export function removeWallet(prev, walletId) {
  const info = walletRemovalInfo(prev, walletId);
  if (!info.wallet) return { error: 'Hindi mahanap ang card.' };
  if (info.isLast) return { error: 'Kailangan ng kahit isang card. Magdagdag muna ng bago bago i-remove ito.' };
  if (Math.abs(info.balance) > EPS) {
    return {
      error: `May ₱${fmt(info.balance)} pang balance ang ${info.wallet.name}. I-transfer muna sa ibang card bago i-remove.`,
    };
  }
  return { state: { ...prev, wallets: prev.wallets.filter((w) => w.id !== walletId) }, txCount: info.txCount };
}

/* ------------------------------------------------------------------ */
/* Monthly Bills & Debts / Hulugan: add, edit, remove                   */
/*                                                                      */
/* Ang pag-remove ay NAGTITIGIL lang ng susunod na auto-spawn / hulugan. */
/* Hindi ginagalaw ang transactions (PAID history), wallet balances,    */
/* Unallocated Pool o Buffer: ang history ay laging nananatili.         */
/* ------------------------------------------------------------------ */
export const MAX_BILL_NAME = 30;
export const MAX_DEBT_NAME = 30;
export const AMOUNT_REQUIRED_ERROR = ZERO_AMOUNT_ERROR;
const DEFAULT_DUE_DAY = 15;

const normName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

function setupNameError(list, name, { max, what, exceptId = null }) {
  const clean = normName(name);
  if (!clean) return `Maglagay ng pangalan ng ${what}.`;
  if (clean.length > max) return `Hanggang ${max} characters lang ang pangalan ng ${what}.`;
  const dup = list.find((x) => x.id !== exceptId && normName(x.name).toLowerCase() === clean.toLowerCase());
  return dup ? `May ${what} na may pangalang "${dup.name}". Pumili ng ibang pangalan.` : null;
}

/** Due day: blangko = 15 (default). Kung may laman, dapat buong bilang mula 1 hanggang 31. */
function parseDueDay(v, fallback = DEFAULT_DUE_DAY) {
  if (v === undefined || v === null || String(v).trim() === '') return { value: fallback };
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 31) return { error: 'Ang due day ay dapat buong bilang mula 1 hanggang 31.' };
  return { value: n };
}

const positiveAmount = (v) => {
  const n = r2(Number(v));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const billNameError = (bills, name, exceptId = null) =>
  setupNameError(bills, name, { max: MAX_BILL_NAME, what: 'bill', exceptId });
export const debtNameError = (debts, name, exceptId = null) =>
  setupNameError(debts, name, { max: MAX_DEBT_NAME, what: 'hulugan', exceptId });

/** Bagong monthly bill. Ito ay kusang babalik (UNPAID) tuwing bagong buwan. */
export function addBill(prev, { name, estimatedAmount, dueDay } = {}) {
  const nameErr = billNameError(prev.bills, name);
  if (nameErr) return { error: nameErr };
  const amount = positiveAmount(estimatedAmount);
  if (amount === null) return { error: AMOUNT_REQUIRED_ERROR };
  const due = parseDueDay(dueDay);
  if (due.error) return { error: due.error };
  const bill = {
    id: newId('bill'),
    name: normName(name),
    estimatedAmount: amount,
    dueDay: due.value,
    isPaid: false,
    overdue: [],
    startMonthKey: prev.currentMonthKey || getCurrentMonthKey(),
  };
  return { state: { ...prev, bills: [...prev.bills, bill] }, bill };
}

/**
 * I-edit ang pangalan, estimated amount at due day. Hindi nagagalaw ang PAID status ngayong buwan at ang
 * mga nakaraang bayad (transactions). Ang duplicate check ay para lang kapag PINALITAN ang pangalan.
 */
export function updateBill(prev, billId, { name, estimatedAmount, dueDay } = {}) {
  const bill = prev.bills.find((b) => b.id === billId);
  if (!bill) return { error: 'Hindi mahanap ang bill.' };
  const changed = normName(name).toLowerCase() !== normName(bill.name).toLowerCase();
  const nameErr = changed ? billNameError(prev.bills, name, billId) : billNameError([], name, billId);
  if (nameErr) return { error: nameErr };
  const amount = positiveAmount(estimatedAmount);
  if (amount === null) return { error: AMOUNT_REQUIRED_ERROR };
  const due = parseDueDay(dueDay, bill.dueDay);
  if (due.error) return { error: due.error };
  const next = { ...bill, name: normName(name), estimatedAmount: amount, dueDay: due.value };
  return { state: { ...prev, bills: prev.bills.map((b) => (b.id === billId ? next : b)) } };
}

/** Ilang bayad na ang naka-record para sa bill na ito, at bayad na ba ngayong buwan. */
export function billRemovalInfo(state, billId) {
  const bill = state.bills.find((b) => b.id === billId) || null;
  const paid = state.transactions.filter((t) => t.type === 'bill' && t.billId === billId);
  return {
    bill,
    paidCount: paid.length,
    paidTotal: r2(paid.reduce((sum, t) => sum + num(t.amount), 0)),
    paidThisMonth: Boolean(bill?.isPaid),
    overdueCount: billOverdue(bill).length,
    overdueTotal: billDueSummary(bill).overdueTotal,
  };
}

/**
 * Itigil ang bill: hindi na ito babalik tuwing bagong buwan. WALANG ginagalaw sa transactions, wallets,
 * pool o Buffer, kaya ang PAID history ay nananatili (pwede pa ring i-edit / i-delete ang lumang bayad).
 */
export function removeBill(prev, billId) {
  const info = billRemovalInfo(prev, billId);
  if (!info.bill) return { error: 'Hindi mahanap ang bill.' };
  return { state: { ...prev, bills: prev.bills.filter((b) => b.id !== billId) }, info };
}

/** Kabuuang nabayad na sa isang hulugan (galing sa transactions, hindi sa naka-save na remaining). */
export function debtPaymentSummary(transactions, debtId) {
  const paid = transactions.filter((t) => t.type === 'debt' && t.debtId === debtId);
  return { count: paid.length, total: r2(paid.reduce((sum, t) => sum + num(t.amount), 0)) };
}

const monthlyOrDefault = (monthly, total) => positiveAmount(monthly) ?? Math.max(0.01, r2(total / 6));

/** Bagong hulugan. Kapag blangko ang hulog kada buwan, 1/6 ng total ang gagamitin. */
export function addDebt(prev, { name, totalAmount, monthlySuggested, dueDay } = {}) {
  const nameErr = debtNameError(prev.debts, name);
  if (nameErr) return { error: nameErr };
  const total = positiveAmount(totalAmount);
  if (total === null) return { error: AMOUNT_REQUIRED_ERROR };
  const due = parseDueDay(dueDay);
  if (due.error) return { error: due.error };
  const debt = {
    id: newId('debt'),
    name: normName(name),
    totalAmount: total,
    remainingAmount: total,
    monthlySuggested: monthlyOrDefault(monthlySuggested, total),
    dueDay: due.value,
  };
  return { state: { ...prev, debts: [...prev.debts, debt] }, debt };
}

/**
 * I-edit ang pangalan, total at hulog kada buwan. Ang natitirang balanse ay kinukuwenta ulit mula sa mga
 * bayad na naka-record: remaining = total - nabayad. GUARD: ang bagong total ay hindi pwedeng mas mababa
 * sa nabayad na, para hindi mag-iba ang kuwenta ng mga lumang transaction.
 */
export function updateDebt(prev, debtId, { name, totalAmount, monthlySuggested } = {}) {
  const debt = prev.debts.find((d) => d.id === debtId);
  if (!debt) return { error: 'Hindi mahanap ang hulugan.' };
  const changed = normName(name).toLowerCase() !== normName(debt.name).toLowerCase();
  const nameErr = changed ? debtNameError(prev.debts, name, debtId) : debtNameError([], name, debtId);
  if (nameErr) return { error: nameErr };
  const total = positiveAmount(totalAmount);
  if (total === null) return { error: AMOUNT_REQUIRED_ERROR };
  const paid = debtPaymentSummary(prev.transactions, debtId);
  if (total + EPS < paid.total) {
    return {
      error: `Hindi pwedeng mas mababa ang total kaysa sa ₱${fmt(paid.total)} na nabayad na (${paid.count} bayad). I-delete muna ang mga bayad kung may mali.`,
    };
  }
  const next = {
    ...debt,
    name: normName(name),
    totalAmount: total,
    remainingAmount: Math.max(0, r2(total - paid.total)),
    monthlySuggested: monthlyOrDefault(monthlySuggested, total),
  };
  return { state: { ...prev, debts: prev.debts.map((d) => (d.id === debtId ? next : d)) } };
}

export function debtRemovalInfo(state, debtId) {
  const debt = state.debts.find((d) => d.id === debtId) || null;
  const paid = debtPaymentSummary(state.transactions, debtId);
  return { debt, paymentCount: paid.count, paidTotal: paid.total, remaining: r2(num(debt?.remainingAmount)) };
}

/**
 * I-delete ang hulugan. GUARD: kapag may bayad nang naka-record, kailangan ng `acknowledgeHistory: true`
 * (kumpirmasyon ng user). Ang mga bayad (transactions), wallet balances at pool ay HINDI ginagalaw.
 */
export function removeDebt(prev, debtId, { acknowledgeHistory = false } = {}) {
  const info = debtRemovalInfo(prev, debtId);
  if (!info.debt) return { error: 'Hindi mahanap ang hulugan.' };
  if (info.paymentCount > 0 && !acknowledgeHistory) {
    return {
      code: 'HAS_PAYMENTS',
      info,
      error: `May ${info.paymentCount} bayad (₱${fmt(info.paidTotal)}) nang naka-record sa hulugan na ito. Kumpirmahin muna bago i-delete.`,
    };
  }
  return { state: { ...prev, debts: prev.debts.filter((d) => d.id !== debtId) }, info };
}
