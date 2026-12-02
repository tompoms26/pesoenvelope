// src/logic.js
// Pure logic ng PesoEnvelope: cycle (Week 1 / Week 2), Unallocated Pool, monthly bills rollover,
// at schema migration. Walang React at walang side effects dito, kaya madaling i-test.
// Ang leftover ay DISPLAY-ONLY (weekLeftover): walang transaction at walang binabago sa wallets.
//
// Unallocated Pool = Income (poolCredit) - (Paid Bills + Paid Debts + Savings Deposits + Week 1 & 2 Targets)
// Ang bawat bill/debt/savings_add transaction ay may `poolDebit` = eksaktong halagang ibinawas sa pool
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

export function weekTotals(envelopes, week) {
  const limit = r2(envelopes.reduce((s, e) => s + envLimit(e, week), 0));
  const spent = r2(envelopes.reduce((s, e) => s + envSpent(e, week), 0));
  return { limit, spent, left: r2(limit - spent) };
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
/* Migration / sanitizing (ligtas para sa existing localStorage at Firestore data) */
/* ------------------------------------------------------------------ */
function migrateEnvelope(e) {
  const { limit, spent, ...rest } = e || {};
  const hasWeekly = e && typeof e.limits === 'object' && e.limits !== null;
  const limits = hasWeekly ? e.limits : { 1: limit, 2: 0 }; // legacy weekly limit -> Week 1
  const spentSrc = e && typeof e.spentByWeek === 'object' && e.spentByWeek !== null ? e.spentByWeek : { 1: spent, 2: 0 };
  return {
    ...rest,
    limits: { 1: Math.max(0, num(limits[1])), 2: Math.max(0, num(limits[2])) },
    spentByWeek: { 1: Math.max(0, num(spentSrc[1])), 2: Math.max(0, num(spentSrc[2])) },
  };
}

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
  const merged = { ...INITIAL_DATA, ...src };
  const base = {
    ...merged,
    schemaVersion: SCHEMA_VERSION,
    leftoverPool: Math.max(0, r2(num(merged.leftoverPool))),
    totalSavings: Math.max(0, r2(num(merged.totalSavings))),
    unallocatedPool: Math.max(0, r2(num(merged.unallocatedPool))),
    // Neutral ang bawat card: tinatanggal ang dating fixed role / purpose label (Salary Hub, Savings Vault, atbp.)
    wallets: (Array.isArray(merged.wallets) ? merged.wallets : []).map(({ role, ...w }) => ({
      ...w,
      balance: num(w.balance),
    })),
    paydayDays: sanitizePaydayDays(merged.paydayDays),
    envelopes: sortBufferLast((Array.isArray(merged.envelopes) ? merged.envelopes : []).map(migrateEnvelope)),
    bills: (Array.isArray(merged.bills) ? merged.bills : []).map((b) => ({
      ...b,
      estimatedAmount: num(b.estimatedAmount),
      isPaid: Boolean(b.isPaid),
    })),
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
  return rebalancePool(next);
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
    return {
      state: {
        ...merged,
        currentMonthKey: activeMonthKey,
        bills: merged.bills.map((b) => ({ ...b, isPaid: false })),
      },
      rolledOver: true,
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
  let totalSavings = state.totalSavings || 0;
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
      if (sameCycle && tx.envelopeId) {
        const w = tx.week === 2 ? 2 : 1;
        envelopes = envelopes.map((e) =>
          e.id === tx.envelopeId
            ? {
                ...e,
                spentByWeek: {
                  ...e.spentByWeek,
                  [w]: Math.max(0, r2(envSpent(e, w) + direction * amt)),
                },
              }
            : e
        );
      }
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
    case 'savings_add': {
      bump(tx.walletId, -direction * amt);
      totalSavings = Math.max(0, r2(totalSavings + direction * amt));
      unallocatedPool = r2(unallocatedPool - direction * num(tx.poolDebit));
      break;
    }
    case 'savings_withdraw': {
      bump(tx.walletId, direction * amt);
      totalSavings = Math.max(0, r2(totalSavings - direction * amt));
      break;
    }
    case 'bill': {
      bump(tx.walletId, -direction * amt);
      // Ang bill ng nakaraang buwan ay hindi dapat makagalaw ng PAID status ng bill ngayong buwan.
      if (monthKeyOf(tx.date) === state.currentMonthKey) {
        bills = bills.map((b) => (b.id === tx.billId ? { ...b, isPaid: direction === 1 } : b));
      }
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
    totalSavings,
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
    case 'savings_add':
      return { walletId: tx.walletId, required: amt };
    case 'transfer':
      return { walletId: tx.fromWalletId, required: r2(amt + Math.max(0, num(tx.fee))) };
    default:
      return null; // income at savings_withdraw ay nagdadagdag lang sa wallet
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
    totalSavings: 0,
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

  const status = ctx.status || getCycleStatus(prev.cycle);
  const nowIso = ctx.now || new Date().toISOString();
  const clean = { ...payload, amount };
  if (clean.type === 'transfer') clean.fee = r2(Math.max(0, num(clean.fee)));

  let base = prev;
  let oldTx = null;
  if (existingId) {
    oldTx = prev.transactions.find((t) => t.id === existingId);
    if (!oldTx) return { error: 'Hindi mahanap ang transaction.' };
    if (oldTx.type === 'leftover') {
      return { error: 'Lumang Leftover entry ito at hindi na pwedeng i-edit. I-delete na lang para maibalik ang balance.' };
    }
    base = applyTransactionEffect(prev, oldTx, -1);
  }

  const walletIds = clean.type === 'transfer' ? [clean.fromWalletId, clean.toWalletId] : [clean.walletId];
  if (!walletIds.every((id) => id && base.wallets.some((w) => w.id === id))) {
    return { error: 'Pumili ng wallet.' };
  }

  if (!existingId && clean.type === 'bill') {
    const bill = base.bills.find((b) => b.id === clean.billId);
    if (!bill) return { error: 'Hindi mahanap ang bill.' };
    if (bill.isPaid) return { error: 'Bayad na ang bill na ito ngayong buwan.' };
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
        'Hindi ma-save: nailaan na sa envelopes o nagamit na sa bills / hulugan / savings ang perang ito. Bawasan muna ang allocations.',
    };
  }

  const transactions = oldTx
    ? prev.transactions.map((t) => (t.id === oldTx.id ? tx : t))
    : [tx, ...prev.transactions];
  return { state: rebalancePool({ ...applied, transactions }), tx };
}

export function deleteTransaction(prev, txId) {
  const tx = prev.transactions.find((t) => t.id === txId);
  if (!tx) return { error: 'Hindi mahanap ang transaction.' };
  const reverted = applyTransactionEffect(prev, tx, -1);
  if (reverted.unallocatedPool < -EPS) {
    return {
      error: `Hindi ma-delete: ₱${fmt(-reverted.unallocatedPool)} ng income na ito ay nailaan na sa envelopes o nagamit na sa bills / hulugan / savings. Bawasan muna ang allocations.`,
    };
  }
  return { state: rebalancePool({ ...reverted, transactions: prev.transactions.filter((t) => t.id !== txId) }) };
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
    state: rebalancePool({
      ...prev,
      unallocatedPool: Math.max(0, r2(prev.unallocatedPool - delta)),
      envelopes: prev.envelopes.map((e) =>
        e.id === envId ? { ...e, limits: { ...e.limits, [week]: target } } : e
      ),
    }),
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

/** Cover overspend ng isang envelope gamit ang Buffer ng PAREHONG week. */
export function applyCoverOverspend(prev, envId, week) {
  if (week !== 1 && week !== 2) return { error: 'Invalid na week.' };
  const env = prev.envelopes.find((e) => e.id === envId);
  const buffer = prev.envelopes.find((e) => e.isBuffer);
  if (!env || env.isBuffer) return { error: 'Hindi pwedeng i-cover ang envelope na ito.' };
  if (!buffer) return { error: 'Walang Buffer envelope.' };
  const deficit = r2(envSpent(env, week) - envLimit(env, week));
  if (deficit <= EPS) return { error: 'Hindi overspent ang envelope.' };
  const bufferLeft = r2(envLimit(buffer, week) - envSpent(buffer, week));
  if (bufferLeft + EPS < deficit) return { error: `Kulang ang Buffer ng Week ${week}.` };
  return {
    deficit,
    state: {
      ...prev,
      envelopes: prev.envelopes.map((e) => {
        if (e.id === env.id)
          return { ...e, spentByWeek: { ...e.spentByWeek, [week]: envLimit(e, week) } };
        if (e.id === buffer.id)
          return { ...e, spentByWeek: { ...e.spentByWeek, [week]: r2(envSpent(e, week) + deficit) } };
        return e;
      }),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Start Week 1 (manual, tuwing sahod / cutoff)                         */
/* ------------------------------------------------------------------ */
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

  // Bagong sahod: bagong cycle. Targets at spent ay nagre-reset; ang Unallocated Pool ay naka-carry over.
  return {
    state: {
      ...prev,
      cycle: {
        id: newId(`cycle-${dateKey}`),
        startDate: dateKey,
      },
      envelopes: prev.envelopes.map((e) => ({
        ...e,
        limits: { 1: 0, 2: 0 },
        spentByWeek: { 1: 0, 2: 0 },
      })),
    },
  };
}
