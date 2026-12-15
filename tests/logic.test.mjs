import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION,
  createFreshState,
  migrateState,
  saveTransaction,
  deleteTransaction,
  daysBeforePayday,
  setPaydayDays,
  sanitizePaydayDays,
  walletShortage,
  walletsWithoutTx,
  ZERO_AMOUNT_ERROR,
  addEnvelope,
  renameEnvelope,
  deleteEnvelope,
  envelopeRefund,
  envelopeNameError,
  setEnvelopeLimit,
  sortBufferLast,
  getCycleStatus,
  topUpBuffer,
  returnBufferToPool,
  settleBuffer,
  bufferAbsorbed,
  startCycle,
  weekTotals,
  weekLeftover,
  envRemaining,
  addWallet,
  updateWallet,
  removeWallet,
  walletRemovalInfo,
  walletNameError,
  addBill,
  updateBill,
  removeBill,
  billRemovalInfo,
  addDebt,
  updateDebt,
  removeDebt,
  debtRemovalInfo,
  debtPaymentSummary,
  checkMonthlyRollover,
  MAX_BILL_NAME,
  billDueSummary,
  overdueSummary,
  planBillPayment,
  dismissBillOverdue,
  formatMonthKey,
  monthsBefore,
  MAX_OVERDUE_MONTHS_PER_ROLLOVER,
  cycleRestartRefund,
} from '../src/logic.js';
import {
  SWIPE_ACTION_WIDTH,
  swipeIntent,
  clampSwipeOffset,
  snapSwipeOffset,
  swipeSide,
  getOpenSwipeId,
  setOpenSwipeId,
  closeSwipe,
  subscribeOpenSwipe,
} from '../src/swipe.js';
import { INITIAL_DATA } from '../src/initialData.js';
import { readFileSync } from 'node:fs';


// Fixed na orasan: ang mga test ay hindi dapat nakadepende sa tunay na petsa (hal. paglipat ng buwan).
const FIXED_NOW = Date.UTC(2026, 11, 14, 4, 0, 0); // Dec 14, 2026
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(FIXED_NOW);
    else super(...args);
  }
  static now() {
    return FIXED_NOW;
  }
};

const MONTH = '2026-12';
// Maliit na default: isang Cash card lang. Ang tests ay gumagawa ng sarili nilang mga card.
const TEST_WALLETS = ['w-gotyme', 'w-maya', 'w-gcash', 'w-cash'].map((id) => ({
  id,
  name: { 'w-gotyme': 'GoTyme Bank', 'w-maya': 'Maya', 'w-gcash': 'GCash', 'w-cash': 'Cash on Hand' }[id],
  type: 'bank',
  last4: '0000',
  balance: 0,
  gradient: 'from-slate-700 to-slate-900',
  badgeColor: '',
}));
const fresh = (over = {}) => {
  const s = createFreshState();
  return { ...s, currentMonthKey: MONTH, wallets: TEST_WALLETS.map((w) => ({ ...w })), ...over };
};
const withBalance = (state, id, balance) => ({
  ...state,
  wallets: state.wallets.map((w) => (w.id === id ? { ...w, balance } : w)),
});
const bal = (state, id) => state.wallets.find((w) => w.id === id).balance;

/* ---------------- schema / neutral wallets ---------------- */
test('schemaVersion ay hindi nagbago at walang fixed role sa wallets', () => {
  const s = createFreshState();
  assert.equal(s.schemaVersion, SCHEMA_VERSION);
  assert.equal(SCHEMA_VERSION, 6);
  assert.ok(s.wallets.length > 0);
  assert.ok(s.wallets.every((w) => !('role' in w)));
});

test('migration: tinatanggal ang lumang role at idempotent', () => {
  const old = { ...createFreshState(), wallets: [{ id: 'w1', name: 'A', role: 'Salary Hub', balance: 5 }] };
  const m = migrateState(old);
  assert.ok(!('role' in m.wallets[0]));
  assert.deepEqual(migrateState(m), m);
});

/* ---------------- payday countdown ---------------- */
test('daysBeforePayday: pinakamalapit na payday sa 15 at 30', () => {
  assert.deepEqual(daysBeforePayday([15, 30], '2026-12-01'), { days: 14, date: '2026-12-15', paydayDay: 15 });
  assert.equal(daysBeforePayday([15, 30], '2026-12-15').days, 0); // ngayon mismo
  assert.equal(daysBeforePayday([15, 30], '2026-12-16').days, 14); // 30th
  assert.equal(daysBeforePayday([15, 30], '2026-12-30').days, 0);
  assert.equal(daysBeforePayday([15, 30], '2026-12-31').days, 15); // Jan 15
});

test('daysBeforePayday: min(paydayDay, lastDayOfMonth) sa maikling buwan', () => {
  assert.deepEqual(daysBeforePayday([30], '2027-02-10'), { days: 18, date: '2027-02-28', paydayDay: 30 });
  assert.equal(daysBeforePayday([30], '2028-02-10').date, '2028-02-29'); // leap year
  assert.equal(daysBeforePayday([31], '2026-04-01').date, '2026-04-30');
  assert.equal(daysBeforePayday([30], '2027-02-28').days, 0);
});

test('daysBeforePayday: walang naka-set = null; tumatawid ng taon', () => {
  assert.equal(daysBeforePayday([], '2026-12-01'), null);
  assert.equal(daysBeforePayday(undefined, '2026-12-01'), null);
  assert.equal(daysBeforePayday([5], '2026-12-20').date, '2027-01-05');
});

test('setPaydayDays: validation at sanitize', () => {
  assert.deepEqual(sanitizePaydayDays(['30', 15, 15, 0, 32, 'x']), [15, 30]);
  assert.ok(setPaydayDays(fresh(), []).error);
  assert.ok(setPaydayDays(fresh(), [1, 2, 3, 4, 5]).error);
  assert.deepEqual(setPaydayDays(fresh(), [30, 15]).state.paydayDays, [15, 30]);
});

test('payday countdown HINDI nagbabago kapag may income', () => {
  let s = { ...fresh(), paydayDays: [15, 30] };
  const before = daysBeforePayday(s.paydayDays, '2026-12-05');
  const res = saveTransaction(s, { type: 'income', amount: 25000, title: 'Advance', walletId: 'w-gotyme' });
  assert.ok(!res.error);
  assert.deepEqual(res.state.paydayDays, [15, 30]);
  assert.deepEqual(daysBeforePayday(res.state.paydayDays, '2026-12-05'), before);
  // nananatili rin ang setting sa migration (reload / Firestore snapshot)
  assert.deepEqual(migrateState(res.state).paydayDays, [15, 30]);
});

/* ---------------- zero / invalid amount ---------------- */
test('amount <= 0 ay hindi ginagawang transaction', () => {
  const s = withBalance(fresh(), 'w-gotyme', 1000);
  for (const amount of [0, -5, '', 'abc', 0.001]) {
    for (const type of ['expense', 'income', 'transfer', 'savings_add', 'savings_withdraw']) {
      const res = saveTransaction(s, {
        type,
        amount,
        walletId: 'w-gotyme',
        fromWalletId: 'w-gotyme',
        toWalletId: 'w-cash',
        envelopeId: 'env-food',
        title: 't',
      });
      assert.equal(res.error, ZERO_AMOUNT_ERROR, `${type} ${amount}`);
      assert.equal(res.state, undefined);
    }
  }
});

/* ---------------- insufficient balance ---------------- */
const bill = { id: 'b1', name: 'Electricity', estimatedAmount: 2000, dueDay: 15, isPaid: false };
const debt = { id: 'd1', name: 'Loan', totalAmount: 10000, remainingAmount: 10000, monthlySuggested: 833, dueDay: 15 };
const base = () => withBalance({ ...fresh(), bills: [bill], debts: [debt] }, 'w-gcash', 1000);

test('Pay Bill: kulang ang balance -> error, walang nagalaw', () => {
  const s = base();
  const res = saveTransaction(s, { type: 'bill', billId: 'b1', amount: 2000, title: 'x', walletId: 'w-gcash' });
  assert.match(res.error, /Kulang ang balance ng GCash/);
  assert.match(res.error, /Available: ₱1,000/);
  assert.match(res.error, /Kailangan: ₱2,000/);
  assert.equal(res.state, undefined);
  assert.equal(bal(s, 'w-gcash'), 1000);
  assert.equal(s.transactions.length, 0);
  assert.equal(s.bills[0].isPaid, false);
});

test('Pay Bill: sapat ang balance (kasama ang exact balance) -> naproseso', () => {
  const ok = saveTransaction(base(), { type: 'bill', billId: 'b1', amount: 1000, title: 'x', walletId: 'w-gcash' });
  assert.ok(!ok.error);
  assert.equal(bal(ok.state, 'w-gcash'), 0);
  assert.equal(ok.state.transactions.length, 1);
  assert.equal(ok.state.bills[0].isPaid, true);
});

test('Hulugan, Expense at Savings add ay may balance guard', () => {
  const s = base();
  assert.ok(saveTransaction(s, { type: 'debt', debtId: 'd1', amount: 1000.01, walletId: 'w-gcash', title: 'x' }).error);
  assert.ok(saveTransaction(s, { type: 'expense', envelopeId: 'env-food', amount: 1500, walletId: 'w-gcash', title: 'x' }).error);
  assert.ok(!saveTransaction(s, { type: 'expense', envelopeId: 'env-food', amount: 999.99, walletId: 'w-gcash', title: 'x' }).error);
});

test('Transfer: kasama ang fee sa required; income at withdraw ay hindi hinaharang', () => {
  const s = base();
  const t = { type: 'transfer', amount: 990, fee: 15, fromWalletId: 'w-gcash', toWalletId: 'w-cash', title: 'x' };
  const res = saveTransaction(s, t);
  assert.match(res.error, /Kailangan: ₱1,005/);
  const ok = saveTransaction(s, { ...t, fee: 10 });
  assert.ok(!ok.error);
  assert.equal(bal(ok.state, 'w-gcash'), 0);
  assert.equal(bal(ok.state, 'w-cash'), 990);
  assert.ok(!saveTransaction(fresh(), { type: 'income', amount: 500, walletId: 'w-cash', title: 'x' }).error);
});

test('Edit: ibinabalik muna ang dating bayad bago i-check ang balance', () => {
  const paid = saveTransaction(base(), { type: 'bill', billId: 'b1', amount: 800, title: 'x', walletId: 'w-gcash' });
  const tx = paid.state.transactions[0];
  assert.equal(bal(paid.state, 'w-gcash'), 200);
  // 800 -> 1000 ay kaya (200 + 800 ibinalik); 800 -> 1200 ay hindi
  const up = saveTransaction(paid.state, { ...tx, amount: 1000 }, tx.id);
  assert.ok(!up.error);
  assert.equal(bal(up.state, 'w-gcash'), 0);
  const tooMuch = saveTransaction(paid.state, { ...tx, amount: 1200 }, tx.id);
  assert.match(tooMuch.error, /Available: ₱1,000/);
  assert.equal(bal(paid.state, 'w-gcash'), 200);
});

test('walletShortage / walletsWithoutTx helpers', () => {
  const s = base();
  assert.equal(walletShortage(s.wallets, { type: 'income', amount: 1e9, walletId: 'w-gcash' }), null);
  assert.equal(walletShortage(s.wallets, { type: 'expense', amount: 1000, walletId: 'w-gcash' }), null);
  assert.equal(walletShortage(s.wallets, { type: 'expense', amount: 1000.5, walletId: 'w-gcash' }).available, 1000);
  const paid = saveTransaction(s, { type: 'expense', envelopeId: 'env-food', amount: 300, walletId: 'w-gcash', title: 'x' });
  const back = walletsWithoutTx(paid.state.wallets, paid.state.transactions[0]);
  assert.equal(back.find((w) => w.id === 'w-gcash').balance, 1000);
});

/* ---------------- Unallocated Pool logic nananatiling tama ---------------- */
test('Unallocated Pool: income -> bill ay nababawasan pa rin gaya ng dati', () => {
  let s = withBalance({ ...fresh(), bills: [bill] }, 'w-gcash', 0);
  s = saveTransaction(s, { type: 'income', amount: 14000, title: 'Salary', walletId: 'w-gcash' }).state;
  assert.equal(s.unallocatedPool, 14000);
  s = saveTransaction(s, { type: 'bill', billId: 'b1', amount: 2000, title: 'x', walletId: 'w-gcash' }).state;
  assert.equal(s.unallocatedPool, 12000);
  assert.equal(s.transactions.find((t) => t.type === 'bill').poolDebit, 2000);
  const del = deleteTransaction(s, s.transactions.find((t) => t.type === 'bill').id);
  assert.equal(del.state.unallocatedPool, 14000);
});

/* ================= Envelopes: rename / delete / Buffer-last ================= */
const idle = { phase: 'idle', activeWeek: null };
const names = (st) => st.envelopes.map((e) => e.name);
const env = (st, id) => st.envelopes.find((e) => e.id === id);

// May ₱20,000 sa pool, tapos allocation sa ilang envelope
function funded() {
  let st = withBalance(fresh(), 'w-gotyme', 0);
  st = saveTransaction(st, { type: 'income', amount: 20000, title: 'Salary', walletId: 'w-gotyme' }).state;
  st = setEnvelopeLimit(st, 'env-food', 1, 1500, idle).state;
  st = setEnvelopeLimit(st, 'env-food', 2, 1000, idle).state;
  st = topUpBuffer(st, 500).state;
  return st;
}

test('Buffer ay laging nasa pinakababa: default, add, at pagkatapos ng migration', () => {
  let st = fresh();
  assert.equal(st.envelopes.at(-1).isBuffer, true);
  st = addEnvelope(st, 'Grocery', 1, 0, idle).state;
  st = addEnvelope(st, 'Load', 1, 0, idle).state;
  assert.deepEqual(names(st).slice(-3), ['Grocery', 'Load', 'Buffer / Oops']);
  assert.equal(st.envelopes.at(-1).isBuffer, true);
  // lumang data na nasa gitna ang Buffer ay inaayos at idempotent
  const messy = { ...st, envelopes: [st.envelopes.at(-1), ...st.envelopes.slice(0, -1)] };
  const fixed = migrateState(messy);
  assert.equal(fixed.envelopes.at(-1).isBuffer, true);
  assert.deepEqual(migrateState(fixed).envelopes, fixed.envelopes);
  assert.deepEqual(sortBufferLast(messy.envelopes).map((e) => e.id), fixed.envelopes.map((e) => e.id));
});

test('Add envelope na may amount: nasa itaas ng Buffer at nababawasan ang pool', () => {
  const st = funded();
  const res = addEnvelope(st, 'Grocery', 1, 700, idle);
  assert.ok(!res.error);
  assert.equal(res.state.envelopes.at(-1).isBuffer, true);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool - 700);
});

test('Rename: pinapanatili ang spent, limits at Buffer flag', () => {
  let st = funded();
  st = saveTransaction(st, { type: 'expense', envelopeId: 'env-food', amount: 300, walletId: 'w-gotyme', title: 'x' }, null, { status: idle }).state;
  const before = env(st, 'env-food');
  const res = renameEnvelope(st, 'env-food', '  Pagkain   at   Meryenda ');
  assert.ok(!res.error);
  const after = env(res.state, 'env-food');
  assert.equal(after.name, 'Pagkain at Meryenda'); // trimmed at collapsed spaces
  assert.deepEqual(after.limits, before.limits);
  assert.deepEqual(after.spentByWeek, before.spentByWeek);
  assert.equal(after.spentByWeek[1], 300);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool);
  assert.deepEqual(res.state.wallets, st.wallets);
  // Buffer ay pwedeng i-rename pero Buffer pa rin at nasa baba pa rin
  const b = renameEnvelope(res.state, 'env-buffer', 'Emergency');
  assert.equal(env(b.state, 'env-buffer').isBuffer, true);
  assert.equal(b.state.envelopes.at(-1).id, 'env-buffer');
  assert.equal(env(b.state, 'env-buffer').balance, 500);
});

test('Rename: blangko, duplicate (case-insensitive) at masyadong mahaba ay tinatanggihan', () => {
  const st = funded();
  for (const bad of ['', '   ', null, undefined]) assert.ok(renameEnvelope(st, 'env-food', bad).error, String(bad));
  assert.match(renameEnvelope(st, 'env-food', 'baon / transpo').error, /May envelope na may pangalang/);
  assert.match(renameEnvelope(st, 'env-food', ' BUFFER / OOPS ').error, /May envelope na may pangalang/);
  assert.ok(renameEnvelope(st, 'env-food', 'x'.repeat(31)).error);
  assert.ok(renameEnvelope(st, 'nope', 'Okay').error);
  // sariling pangalan (o iba lang ang laki ng letra) ay ok; walang binago sa state
  assert.equal(renameEnvelope(st, 'env-food', 'Food & Meals').state, st);
  assert.equal(renameEnvelope(st, 'env-food', 'FOOD & MEALS').state.envelopes[0].name, 'FOOD & MEALS');
  assert.equal(envelopeNameError(st.envelopes, 'Food & Meals', 'env-food'), null);
  // duplicate sa Add ay tinatanggihan din
  assert.match(addEnvelope(st, 'food & meals', 1, 0, idle).error, /May envelope na may pangalang/);
});

test('Delete: Buffer ay protektado at walang nagbabago', () => {
  const st = funded();
  const res = deleteEnvelope(st, 'env-buffer', idle);
  assert.match(res.error, /Buffer/);
  assert.equal(res.state, undefined);
  assert.equal(deleteEnvelope(st, 'nope', idle).error, 'Hindi mahanap ang envelope.');
});

test('Delete: ibinabalik ang nakalaan sa Unallocated Pool at nawawala ang envelope', () => {
  const st = funded(); // food: wk1 1500, wk2 1000
  assert.deepEqual(envelopeRefund(env(st, 'env-food'), idle), { week1: 1500, week2: 1000, total: 2500 });
  const res = deleteEnvelope(st, 'env-food', idle);
  assert.ok(!res.error);
  assert.equal(res.refund, 2500);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool + 2500);
  assert.ok(!env(res.state, 'env-food'));
  assert.equal(res.state.envelopes.at(-1).isBuffer, true);
  assert.equal(res.state.envelopes.length, st.envelopes.length - 1);
  // allocation ng ibang envelope ay hindi nagalaw
  assert.equal(env(res.state, 'env-buffer').balance, env(st, 'env-buffer').balance);
  // pwede ulit ilaan ang ibinalik
  const again = setEnvelopeLimit(res.state, 'env-baon', 1, 2500, idle);
  assert.ok(!again.error);
});

test('Delete: walang laman na envelope = walang refund; custom envelope pwedeng i-delete', () => {
  let st = addEnvelope(funded(), 'Grocery', 1, 0, idle).state;
  const id = st.envelopes.find((e) => e.name === 'Grocery').id;
  const res = deleteEnvelope(st, id, idle);
  assert.equal(res.refund, 0);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool);
  assert.ok(!env(res.state, id));
});

test('Delete: ang nagastos na ay hindi ibinabalik sa pool; nananatili ang transaction history', () => {
  let st = funded();
  st = saveTransaction(st, { type: 'expense', envelopeId: 'env-food', amount: 400, walletId: 'w-gotyme', title: 'Jollibee' }, null, { status: idle }).state;
  assert.equal(st.wallets.find((w) => w.id === 'w-gotyme').balance, 20000 - 400);
  assert.equal(envelopeRefund(env(st, 'env-food'), idle).total, 2500 - 400); // wk1: 1500-400, wk2: 1000
  const res = deleteEnvelope(st, 'env-food', idle);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool + 2100);
  assert.equal(res.state.transactions.length, st.transactions.length);
  // pwede pa ring i-delete ang lumang expense: bumabalik ang wallet, hindi nagka-crash
  const tx = res.state.transactions.find((t) => t.type === 'expense');
  const del = deleteTransaction(res.state, tx.id);
  assert.ok(!del.error);
  assert.equal(del.state.wallets.find((w) => w.id === 'w-gotyme').balance, 20000);
  // overspent: walang negatibong refund
  assert.equal(envelopeRefund({ limits: { 1: 100, 2: 0 }, spentByWeek: { 1: 250, 2: 0 } }, idle).total, 0);
});

test('Delete: tapos na (locked) na week ay hindi ibinabalik sa pool', () => {
  let st = funded(); // food: wk1 1500, wk2 1000
  st = { ...st, cycle: { id: 'c1', startDate: '2026-12-01' } };
  const week2 = getCycleStatus(st.cycle, '2026-12-09'); // Week 1 tapos na
  assert.equal(week2.phase, 'week2');
  assert.deepEqual(envelopeRefund(env(st, 'env-food'), week2), { week1: 0, week2: 1000, total: 1000 });
  assert.equal(deleteEnvelope(st, 'env-food', week2).state.unallocatedPool, st.unallocatedPool + 1000);
  const ended = getCycleStatus(st.cycle, '2026-12-20');
  assert.equal(deleteEnvelope(st, 'env-food', ended).refund, 0);
});

test('Delete + rename ay hindi sumisira sa pool equation / migration / schema', () => {
  const st = funded();
  const res = deleteEnvelope(renameEnvelope(st, 'env-baon', 'Transpo').state, 'env-food', idle).state;
  assert.equal(res.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(migrateState(res), res); // ligtas sa reload / Firestore snapshot
  assert.ok(res.unallocatedPool >= 0);
});

/* ================= Number inputs (CSS) ================= */
test('index.css: walang spinner arrows sa number inputs', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(css, /::-webkit-inner-spin-button/);
  assert.match(css, /::-webkit-outer-spin-button/);
  assert.match(css, /appearance:\s*textfield/);
});

/* ================= Savings: tinanggal na ================= */
test('Walang totalSavings sa state at hindi na pwedeng mag-log ng savings', () => {
  assert.ok(!('totalSavings' in createFreshState()));
  assert.ok(!('totalSavings' in INITIAL_DATA));
  const old = { ...fresh(), totalSavings: 5000 };
  assert.ok(!('totalSavings' in migrateState(old)));
  const s = withBalance(fresh(), 'w-gcash', 5000);
  for (const type of ['savings_add', 'savings_withdraw']) {
    const res = saveTransaction(s, { type, amount: 100, walletId: 'w-gcash', title: 'x' });
    assert.match(res.error, /Wala nang Savings/);
    assert.equal(res.state, undefined);
  }
});

test('Lumang savings entry sa history: hindi ma-edit pero ma-delete (bumabalik ang wallet at pool)', () => {
  const legacy = { id: 'tx-old', type: 'savings_add', amount: 300, walletId: 'w-gcash', title: 'Old', date: new Date().toISOString(), poolDebit: 300 };
  let s = withBalance(fresh(), 'w-gcash', 700);
  s = { ...s, transactions: [legacy], unallocatedPool: 0 };
  assert.match(saveTransaction(s, { type: 'expense', envelopeId: 'env-food', amount: 1, walletId: 'w-gcash' }, 'tx-old').error, /Lumang Savings/);
  const del = deleteTransaction(s, 'tx-old');
  assert.ok(!del.error);
  assert.equal(bal(del.state, 'w-gcash'), 1000);
  assert.equal(del.state.unallocatedPool, 300);
  assert.ok(!('totalSavings' in del.state));
});

/* ================= Buffer: rollover fund ================= */
const bufOf = (st) => st.envelopes.find((e) => e.isBuffer);

test('Buffer top-up: galing sa pool, may balance guard at zero guard', () => {
  let st = withBalance(fresh(), 'w-gotyme', 0);
  st = saveTransaction(st, { type: 'income', amount: 1000, title: 'Salary', walletId: 'w-gotyme' }).state;
  assert.equal(st.unallocatedPool, 1000);
  const up = topUpBuffer(st, 400);
  assert.equal(up.state.unallocatedPool, 600);
  assert.equal(bufOf(up.state).balance, 400);
  // dagdag pa: tumataas ang running balance
  assert.equal(bufOf(topUpBuffer(up.state, 100).state).balance, 500);
  // lampas sa pool = error, walang nagbago
  const over = topUpBuffer(up.state, 601);
  assert.match(over.error, /Kulang ang Unallocated Pool/);
  assert.match(over.error, /Available ₱600/);
  assert.equal(over.state, undefined);
  assert.ok(!topUpBuffer(up.state, 600).error); // eksaktong pool ay ok
  for (const bad of [0, -5, '', 'abc']) assert.equal(topUpBuffer(st, bad).error, ZERO_AMOUNT_ERROR);
});

test('Buffer: walang weekly target at hindi kasama sa weekly totals', () => {
  const st = funded();
  assert.match(setEnvelopeLimit(st, 'env-buffer', 1, 100, idle).error, /rollover fund/);
  const t = weekTotals(st.envelopes, 1);
  assert.equal(t.limit, 1500); // food lang; wala ang Buffer
  assert.equal(weekLeftover(st.envelopes, 1), 1500);
  assert.equal(bufOf(st).balance, 500);
});

test('Buffer: hindi nagre-reset sa Start Week 1 / bagong cycle at hindi nadadamay sa weekly leftover', () => {
  let st = funded();
  st = { ...st, cycle: { id: 'c1', startDate: '2026-12-01' } };
  const next = startCycle(st, '2026-12-16', '2026-12-16').state;
  assert.notEqual(next.cycle.id, st.cycle.id);
  assert.equal(bufOf(next).balance, 500); // rollover
  assert.equal(env(next, 'env-food').limits[1], 0); // ang ibang envelope ay nagre-reset
  assert.equal(next.unallocatedPool, st.unallocatedPool);
  assert.deepEqual(migrateState(next).envelopes, next.envelopes); // ligtas sa reload
});

test('Overspend ay kusang sinasalo ng Buffer at nababawasan ang balance', () => {
  let st = funded(); // food wk1 1500, buffer 500
  st = saveTransaction(st, { type: 'expense', envelopeId: 'env-food', amount: 1800, walletId: 'w-gotyme', title: 'Handaan' }, null, { status: idle }).state;
  const food = env(st, 'env-food');
  assert.equal(food.spentByWeek[1], 1800); // totoong gastos ang nakatala
  assert.equal(food.covered[1], 300);
  assert.equal(bufOf(st).balance, 200);
  assert.equal(bufferAbsorbed(st.envelopes), 300);
  assert.equal(envRemaining(food, 1), 0); // hindi "over"
  assert.equal(weekTotals(st.envelopes, 1).left, 0);
});

test('Buffer na kulang: partial na salo, ang sobra ay "over" at kusang sasaluhin kapag nag-top up', () => {
  let st = funded(); // buffer 500
  st = saveTransaction(st, { type: 'expense', envelopeId: 'env-food', amount: 2300, walletId: 'w-gotyme', title: 'Malaki' }, null, { status: idle }).state;
  assert.equal(env(st, 'env-food').covered[1], 500); // 800 overspend, 500 lang ang Buffer
  assert.equal(bufOf(st).balance, 0);
  assert.equal(envRemaining(env(st, 'env-food'), 1), -300); // over pa ng 300
  const up = topUpBuffer(st, 1000);
  assert.equal(up.absorbedNow, 300);
  assert.equal(env(up.state, 'env-food').covered[1], 800);
  assert.equal(bufOf(up.state).balance, 700);
  assert.equal(envRemaining(env(up.state, 'env-food'), 1), 0);
});

test('Edit / delete ng overspend na gastos ay ibinabalik ang nasalo sa Buffer', () => {
  let st = funded();
  const saved = saveTransaction(st, { type: 'expense', envelopeId: 'env-food', amount: 1800, walletId: 'w-gotyme', title: 'x' }, null, { status: idle });
  assert.equal(bufOf(saved.state).balance, 200);
  const tx = saved.state.transactions[0];
  // i-edit pababa: 1800 -> 1600, 100 na lang ang overspend
  const edited = saveTransaction(saved.state, { ...tx, amount: 1600 }, tx.id, { status: idle });
  assert.equal(env(edited.state, 'env-food').covered[1], 100);
  assert.equal(bufOf(edited.state).balance, 400);
  // i-delete: bumabalik lahat
  const del = deleteTransaction(edited.state, tx.id);
  assert.equal(bufOf(del.state).balance, 500);
  assert.equal(env(del.state, 'env-food').covered[1], 0);
  assert.equal(bal(del.state, 'w-gotyme'), 20000);
  // pagtaas ng target ay naglalabas din ng nasalo
  const raised = setEnvelopeLimit(saved.state, 'env-food', 1, 1800, idle);
  assert.equal(bufOf(raised.state).balance, 500);
});

test('Gastos direkta mula sa Buffer: bumababa ang balance, may guard, at reversible', () => {
  const st = funded(); // buffer 500
  const tooMuch = saveTransaction(st, { type: 'expense', envelopeId: 'env-buffer', amount: 501, walletId: 'w-gotyme', title: 'x' }, null, { status: idle });
  assert.match(tooMuch.error, /Kulang ang Buffer/);
  assert.equal(tooMuch.state, undefined);
  const ok = saveTransaction(st, { type: 'expense', envelopeId: 'env-buffer', amount: 200, walletId: 'w-gotyme', title: 'Emergency' }, null, { status: idle });
  assert.ok(!ok.error);
  assert.equal(bufOf(ok.state).balance, 300);
  assert.equal(bal(ok.state, 'w-gotyme'), 20000 - 200);
  const del = deleteTransaction(ok.state, ok.state.transactions[0].id);
  assert.equal(bufOf(del.state).balance, 500);
  // edit: 200 -> 500 kaya (ibinabalik muna ang 200)
  const edit = saveTransaction(ok.state, { ...ok.state.transactions[0], amount: 500 }, ok.state.transactions[0].id, { status: idle });
  assert.ok(!edit.error);
  assert.equal(bufOf(edit.state).balance, 0);
});

test('Buffer: return to pool, protektado sa delete, laging pinakababa, at hindi nawawala sa migration', () => {
  const st = funded();
  const back = returnBufferToPool(st, 200);
  assert.equal(bufOf(back.state).balance, 300);
  assert.equal(back.state.unallocatedPool, st.unallocatedPool + 200);
  assert.match(returnBufferToPool(st, 501).error, /Kulang ang Buffer/);
  assert.equal(returnBufferToPool(st, 0).error, ZERO_AMOUNT_ERROR);
  assert.match(deleteEnvelope(st, 'env-buffer', idle).error, /Buffer/);
  assert.equal(addEnvelope(st, 'Grocery', 1, 0, idle).state.envelopes.at(-1).id, 'env-buffer');
  const noBuffer = migrateState({ ...st, envelopes: st.envelopes.filter((e) => !e.isBuffer) });
  assert.equal(noBuffer.envelopes.at(-1).isBuffer, true);
});

test('Migration: lumang weekly Buffer ay nagiging balance (hindi nawawala ang pera)', () => {
  const legacy = fresh();
  legacy.envelopes = legacy.envelopes.map((e) =>
    e.isBuffer
      ? { id: e.id, name: e.name, isBuffer: true, limits: { 1: 800, 2: 200 }, spentByWeek: { 1: 300, 2: 0 }, icon: 'ShieldAlert' }
      : e
  );
  const m = migrateState(legacy);
  const b = bufOf(m);
  assert.equal(b.balance, 700); // (800-300) + 200
  assert.deepEqual(b.limits, { 1: 0, 2: 0 });
  assert.deepEqual(migrateState(m), m); // isang beses lang
  assert.deepEqual(settleBuffer(m), m);
});

/* ================= Cards / Wallets ================= */
test('Default: isang starter card lang', () => {
  const w = createFreshState().wallets;
  assert.equal(w.length, 1);
  assert.equal(w[0].id, 'w-cash');
});

test('Add card: validation at neutral na card', () => {
  const st = fresh();
  assert.match(addWallet(st, { name: '  ' }).error, /pangalan/);
  assert.match(addWallet(st, { name: ' gcash ' }).error, /May card na may pangalang/);
  assert.ok(addWallet(st, { name: 'x'.repeat(25) }).error);
  assert.match(addWallet(st, { name: 'Seabank', balance: -1 }).error, /negatibo/);
  const res = addWallet(st, { name: '  Sea   Bank ', balance: '1500.5', type: 'ewallet', last4: '12a3456' });
  assert.ok(!res.error);
  const w = res.wallet;
  assert.equal(w.name, 'Sea Bank');
  assert.equal(w.balance, 1500.5);
  assert.equal(w.last4, '1234');
  assert.equal(w.type, 'ewallet');
  assert.ok(!('role' in w));
  assert.equal(res.state.wallets.length, st.wallets.length + 1);
  assert.equal(addWallet(st, { name: 'Pera', type: 'cash' }).wallet.last4, 'CASH');
  assert.deepEqual(migrateState(res.state).wallets, res.state.wallets);
});

test('Edit card: pangalan / last4 / uri lang; hindi nagagalaw ang balance; walang duplicate', () => {
  let st = withBalance(fresh(), 'w-gcash', 750);
  const res = updateWallet(st, 'w-gcash', { name: 'GCash Main', last4: '9988' });
  assert.ok(!res.error);
  const w = res.state.wallets.find((x) => x.id === 'w-gcash');
  assert.equal(w.name, 'GCash Main');
  assert.equal(w.last4, '9988');
  assert.equal(w.balance, 750);
  assert.match(updateWallet(st, 'w-gcash', { name: 'maya' }).error, /May card na may pangalang/);
  assert.match(updateWallet(st, 'w-gcash', { name: '' }).error, /pangalan/);
  assert.ok(!updateWallet(st, 'w-gcash', { name: 'gcash' }).error); // sariling pangalan (iba ang letra) ay ok
  assert.equal(updateWallet(st, 'w-gcash', { type: 'cash' }).state.wallets[2].last4, 'CASH');
  assert.ok(updateWallet(st, 'nope', { name: 'X' }).error);
});

test('Remove card: guard kapag may balance, huling card; warning info kapag may history', () => {
  let st = withBalance(fresh(), 'w-gcash', 500);
  const blocked = removeWallet(st, 'w-gcash');
  assert.match(blocked.error, /May ₱500 pang balance/);
  assert.equal(blocked.state, undefined);
  // zero balance, walang history: ok
  const clean = removeWallet(st, 'w-maya');
  assert.ok(!clean.error);
  assert.equal(clean.txCount, 0);
  assert.ok(!clean.state.wallets.some((w) => w.id === 'w-maya'));
  // may history: may txCount para sa warning; nananatili ang transactions
  let h = withBalance(fresh(), 'w-gotyme', 1000);
  h = saveTransaction(h, { type: 'expense', envelopeId: 'env-food', amount: 1000, walletId: 'w-gotyme', title: 'x' }, null, { status: idle }).state;
  assert.equal(bal(h, 'w-gotyme'), 0);
  const info = walletRemovalInfo(h, 'w-gotyme');
  assert.equal(info.txCount, 1);
  const gone = removeWallet(h, 'w-gotyme');
  assert.ok(!gone.error);
  assert.equal(gone.txCount, 1);
  assert.equal(gone.state.transactions.length, 1);
  // pwede pa ring i-delete ang lumang transaction na gumamit ng na-remove na card (walang crash)
  assert.ok(!deleteTransaction(gone.state, gone.state.transactions[0].id).error);
  // huling card ay hindi pwedeng i-remove
  const one = { ...fresh(), wallets: [TEST_WALLETS[0]] };
  assert.match(removeWallet(one, 'w-gotyme').error, /kahit isang card/);
  assert.equal(walletNameError(st.wallets, 'New'), null);
});

/* ================= Monthly Bills Setup: add / edit / stop ================= */
const snapshot = (st) => JSON.stringify({ w: st.wallets, p: st.unallocatedPool, t: st.transactions, e: st.envelopes });

test('addBill: validation, normalized name, default due day', () => {
  const st = fresh();
  assert.match(addBill(st, { name: '  ', estimatedAmount: 100 }).error, /pangalan ng bill/);
  assert.match(addBill(st, { name: 'x'.repeat(MAX_BILL_NAME + 1), estimatedAmount: 100 }).error, /Hanggang 30/);
  assert.equal(addBill(st, { name: 'Meralco', estimatedAmount: 0 }).error, ZERO_AMOUNT_ERROR);
  assert.equal(addBill(st, { name: 'Meralco', estimatedAmount: -5 }).error, ZERO_AMOUNT_ERROR);
  assert.equal(addBill(st, { name: 'Meralco', estimatedAmount: 'abc' }).error, ZERO_AMOUNT_ERROR);
  assert.match(addBill(st, { name: 'Meralco', estimatedAmount: 100, dueDay: 0 }).error, /due day/);
  assert.match(addBill(st, { name: 'Meralco', estimatedAmount: 100, dueDay: 32 }).error, /due day/);
  assert.match(addBill(st, { name: 'Meralco', estimatedAmount: 100, dueDay: 1.5 }).error, /due day/);
  const ok = addBill(st, { name: '  Motor   Loan ', estimatedAmount: '2500.456', dueDay: '' });
  assert.ok(!ok.error);
  assert.equal(ok.bill.name, 'Motor Loan');
  assert.equal(ok.bill.estimatedAmount, 2500.46);
  assert.equal(ok.bill.dueDay, 15);
  assert.equal(ok.bill.isPaid, false);
  assert.match(addBill(ok.state, { name: 'motor loan', estimatedAmount: 1 }).error, /May bill na may pangalang/);
});

test('updateBill: edit name / amount / due day; keeps id, PAID status and history', () => {
  let st = withBalance(fresh({ bills: [{ id: 'b1', name: 'Motor Loan', estimatedAmount: 2500, dueDay: 10, isPaid: false }, { id: 'b2', name: 'Wifi', estimatedAmount: 1200, dueDay: 5, isPaid: false }] }), 'w-gcash', 10000);
  st = saveTransaction(st, { type: 'bill', billId: 'b1', amount: 2500, walletId: 'w-gcash', title: 'Motor Loan' }).state;
  assert.equal(st.bills[0].isPaid, true);
  const res = updateBill(st, 'b1', { name: 'Motorcycle Loan', estimatedAmount: 2600, dueDay: 12 });
  assert.ok(!res.error);
  const b = res.state.bills.find((x) => x.id === 'b1');
  assert.deepEqual([b.id, b.name, b.estimatedAmount, b.dueDay, b.isPaid], ['b1', 'Motorcycle Loan', 2600, 12, true]);
  // walang ginalaw sa pera / history
  assert.equal(snapshot(res.state), snapshot(st));
  // validation
  assert.match(updateBill(st, 'b1', { name: ' ', estimatedAmount: 1, dueDay: 1 }).error, /pangalan/);
  assert.match(updateBill(st, 'b1', { name: 'WIFI', estimatedAmount: 1, dueDay: 1 }).error, /May bill na may pangalang/);
  assert.equal(updateBill(st, 'b1', { name: 'Motor Loan', estimatedAmount: 0, dueDay: 1 }).error, ZERO_AMOUNT_ERROR);
  assert.match(updateBill(st, 'b1', { name: 'Motor Loan', estimatedAmount: 5, dueDay: 40 }).error, /due day/);
  assert.match(updateBill(st, 'nope', { name: 'X', estimatedAmount: 1, dueDay: 1 }).error, /Hindi mahanap/);
  // palit lang ng letra / parehong pangalan ay ok
  assert.ok(!updateBill(st, 'b1', { name: 'MOTOR LOAN', estimatedAmount: 2500, dueDay: 10 }).error);
});

test('updateBill: hindi hinaharang ng dati nang duplicate kung hindi pinalitan ang pangalan', () => {
  const st = fresh({ bills: [{ id: 'a', name: 'Rent', estimatedAmount: 1, dueDay: 1, isPaid: false }, { id: 'b', name: 'rent', estimatedAmount: 1, dueDay: 2, isPaid: false }] });
  assert.ok(!updateBill(st, 'a', { name: 'Rent', estimatedAmount: 500, dueDay: 1 }).error);
});

test('removeBill: humihinto ang auto-spawn, hindi nagagalaw ang PAID history, wallets, pool', () => {
  let st = withBalance(fresh({ currentMonthKey: '2026-12', bills: [{ id: 'b1', name: 'Motor Loan', estimatedAmount: 2500, dueDay: 10, isPaid: false }, { id: 'b2', name: 'Wifi', estimatedAmount: 1200, dueDay: 5, isPaid: false }] }), 'w-gotyme', 0);
  st = saveTransaction(st, { type: 'income', amount: 10000, title: 'Sahod', walletId: 'w-gotyme' }).state;
  st = saveTransaction(st, { type: 'bill', billId: 'b1', amount: 2500, walletId: 'w-gotyme', title: 'Motor Loan' }).state;
  const before = snapshot(st);
  const info = billRemovalInfo(st, 'b1');
  assert.deepEqual([info.paidCount, info.paidTotal, info.paidThisMonth], [1, 2500, true]);
  const res = removeBill(st, 'b1');
  assert.ok(!res.error);
  assert.deepEqual(res.state.bills.map((b) => b.id), ['b2']);
  assert.equal(snapshot(res.state), before); // wallets, pool, envelopes, transactions: pareho
  assert.equal(res.state.transactions.filter((t) => t.type === 'bill').length, 1);
  // bagong buwan: ang tinigil na bill ay hindi na bumabalik; ang iba ay bumabalik UNPAID
  const paidWifi = saveTransaction(res.state, { type: 'bill', billId: 'b2', amount: 1200, walletId: 'w-gotyme', title: 'Wifi' }).state;
  const next = checkMonthlyRollover(paidWifi, '2027-01');
  assert.equal(next.rolledOver, true);
  assert.deepEqual(next.state.bills.map((b) => [b.id, b.isPaid]), [['b2', false]]);
  assert.equal(next.state.transactions.length, paidWifi.transactions.length); // PAID history nananatili
  assert.equal(bal(next.state, 'w-gotyme'), bal(paidWifi, 'w-gotyme'));
  assert.equal(next.state.unallocatedPool, paidWifi.unallocatedPool);
  assert.deepEqual(migrateState(next.state).bills, next.state.bills); // ligtas sa reload / Firestore
  assert.ok(removeBill(st, 'nope').error);
});

test('Tinigil na bill: ang lumang bayad ay pwede pa ring i-edit at i-delete nang tama; hindi na mababayaran', () => {
  let st = withBalance(fresh({ currentMonthKey: '2026-12', bills: [{ id: 'b1', name: 'Motor Loan', estimatedAmount: 2500, dueDay: 10, isPaid: false }] }), 'w-gotyme', 0);
  st = saveTransaction(st, { type: 'income', amount: 10000, title: 'Sahod', walletId: 'w-gotyme' }).state;
  st = saveTransaction(st, { type: 'bill', billId: 'b1', amount: 2500, walletId: 'w-gotyme', title: 'Motor Loan' }).state;
  st = removeBill(st, 'b1').state;
  const tx = st.transactions.find((t) => t.type === 'bill');
  // hindi na pwedeng magbayad ng bagong bill na wala na
  assert.match(saveTransaction(st, { type: 'bill', billId: 'b1', amount: 100, walletId: 'w-gotyme', title: 'x' }).error, /Hindi mahanap ang bill/);
  // edit ng lumang bayad: 2500 -> 2000 (bumabalik ang 500 sa wallet at pool)
  const poolBefore = st.unallocatedPool;
  const edited = saveTransaction(st, { ...tx, amount: 2000 }, tx.id);
  assert.ok(!edited.error);
  assert.equal(bal(edited.state, 'w-gotyme'), 10000 - 2000);
  assert.equal(edited.state.unallocatedPool, poolBefore + 500);
  assert.equal(edited.state.bills.length, 0);
  // delete ng lumang bayad: buong ibinabalik, walang crash
  const del = deleteTransaction(edited.state, tx.id);
  assert.ok(!del.error);
  assert.equal(bal(del.state, 'w-gotyme'), 10000);
  assert.equal(del.state.unallocatedPool, 10000);
});

test('Pag-remove ng bill na hindi pa bayad: walang epekto sa pera at transactions', () => {
  const st = withBalance(fresh({ bills: [{ id: 'b1', name: 'Gym', estimatedAmount: 500, dueDay: 1, isPaid: false }] }), 'w-cash', 700);
  const res = removeBill(st, 'b1');
  assert.deepEqual(res.info, { bill: st.bills[0], paidCount: 0, paidTotal: 0, paidThisMonth: false, overdueCount: 0, overdueTotal: 0 });
  assert.equal(snapshot(res.state), snapshot(st));
});

/* ================= Debts / Hulugan Setup: add / edit / delete ================= */
const debtFixture = () => {
  let st = withBalance(fresh({ debts: [] }), 'w-gotyme', 0);
  st = saveTransaction(st, { type: 'income', amount: 20000, title: 'Sahod', walletId: 'w-gotyme' }).state;
  st = addDebt(st, { name: 'Phone', totalAmount: 6000, monthlySuggested: '' }).state;
  return st;
};

test('addDebt: validation at default na hulog = 1/6 ng total', () => {
  const st = fresh();
  assert.match(addDebt(st, { name: ' ', totalAmount: 100 }).error, /pangalan ng hulugan/);
  assert.equal(addDebt(st, { name: 'Phone', totalAmount: 0 }).error, ZERO_AMOUNT_ERROR);
  assert.equal(addDebt(st, { name: 'Phone', totalAmount: -1 }).error, ZERO_AMOUNT_ERROR);
  const ok = addDebt(st, { name: ' Phone ', totalAmount: '6000' });
  assert.deepEqual([ok.debt.name, ok.debt.totalAmount, ok.debt.remainingAmount, ok.debt.monthlySuggested], ['Phone', 6000, 6000, 1000]);
  assert.match(addDebt(ok.state, { name: 'PHONE', totalAmount: 5 }).error, /May hulugan na may pangalang/);
  assert.equal(addDebt(st, { name: 'Phone', totalAmount: 6000, monthlySuggested: 750 }).debt.monthlySuggested, 750);
});

test('updateDebt (walang bayad pa): bagong total = bagong remaining', () => {
  const st = debtFixture();
  const id = st.debts[0].id;
  const res = updateDebt(st, id, { name: 'Phone Loan', totalAmount: 9000, monthlySuggested: 1500 });
  assert.ok(!res.error);
  const d = res.state.debts[0];
  assert.deepEqual([d.name, d.totalAmount, d.remainingAmount, d.monthlySuggested], ['Phone Loan', 9000, 9000, 1500]);
  assert.equal(snapshot(res.state), snapshot(st));
  assert.equal(updateDebt(st, id, { name: 'Phone', totalAmount: 0, monthlySuggested: 1 }).error, ZERO_AMOUNT_ERROR);
  assert.match(updateDebt(st, id, { name: '', totalAmount: 10, monthlySuggested: 1 }).error, /pangalan/);
});

test('updateDebt (may bayad na): remaining = total - nabayad; bawal ang total na mas mababa sa nabayad', () => {
  let st = debtFixture();
  const id = st.debts[0].id;
  st = saveTransaction(st, { type: 'debt', debtId: id, amount: 1000, walletId: 'w-gotyme', title: 'Phone' }).state;
  st = saveTransaction(st, { type: 'debt', debtId: id, amount: 500, walletId: 'w-gotyme', title: 'Phone' }).state;
  assert.deepEqual(debtPaymentSummary(st.transactions, id), { count: 2, total: 1500 });
  assert.equal(st.debts[0].remainingAmount, 4500);
  const up = updateDebt(st, id, { name: 'Phone', totalAmount: 8000, monthlySuggested: 1000 });
  assert.equal(up.state.debts[0].remainingAmount, 6500); // 8000 - 1500
  const tooLow = updateDebt(st, id, { name: 'Phone', totalAmount: 1400, monthlySuggested: 100 });
  assert.match(tooLow.error, /₱1,500 na nabayad na/);
  assert.equal(tooLow.state, undefined);
  const exact = updateDebt(st, id, { name: 'Phone', totalAmount: 1500, monthlySuggested: 100 });
  assert.equal(exact.state.debts[0].remainingAmount, 0);
  // history at pera: hindi ginagalaw
  assert.equal(snapshot(up.state), snapshot(st));
  // ang susunod na bayad ay tama ang kuwenta sa bagong total
  const pay = saveTransaction(up.state, { type: 'debt', debtId: id, amount: 500, walletId: 'w-gotyme', title: 'Phone' }).state;
  assert.equal(pay.debts[0].remainingAmount, 6000);
  assert.ok(!updateDebt(st, id, { name: 'Phone', totalAmount: 6000, monthlySuggested: 1000 }).error);
});

test('removeDebt: walang bayad = diretso; may bayad = kailangan ng kumpirmasyon (guard)', () => {
  const st = debtFixture();
  const id = st.debts[0].id;
  const clean = removeDebt(st, id);
  assert.ok(!clean.error);
  assert.equal(clean.state.debts.length, 0);

  const paid = saveTransaction(st, { type: 'debt', debtId: id, amount: 1000, walletId: 'w-gotyme', title: 'Phone' }).state;
  const blocked = removeDebt(paid, id);
  assert.equal(blocked.code, 'HAS_PAYMENTS');
  assert.equal(blocked.state, undefined);
  assert.match(blocked.error, /May 1 bayad \(₱1,000\)/);
  assert.deepEqual(debtRemovalInfo(paid, id), { debt: paid.debts[0], paymentCount: 1, paidTotal: 1000, remaining: 5000 });
  assert.equal(paid.debts.length, 1); // walang nagbago
  assert.ok(removeDebt(paid, 'nope').error);
});

test('removeDebt na may bayad (kinumpirma): nananatili ang history, wallets at pool; pwede pa ring i-delete ang lumang bayad', () => {
  let st = debtFixture();
  const id = st.debts[0].id;
  st = saveTransaction(st, { type: 'debt', debtId: id, amount: 1000, walletId: 'w-gotyme', title: 'Phone' }).state;
  const before = snapshot(st);
  const res = removeDebt(st, id, { acknowledgeHistory: true });
  assert.ok(!res.error);
  assert.equal(res.state.debts.length, 0);
  assert.equal(snapshot(res.state), before); // transactions, wallets, pool: pareho
  assert.equal(res.state.transactions.filter((t) => t.type === 'debt').length, 1);
  // hindi na pwedeng magbayad sa nabura na hulugan
  assert.match(saveTransaction(res.state, { type: 'debt', debtId: id, amount: 100, walletId: 'w-gotyme', title: 'x' }).error, /Hindi mahanap ang hulugan/);
  // lumang bayad: edit at delete ay gumagana, tama ang wallet at pool
  const tx = res.state.transactions.find((t) => t.type === 'debt');
  const edited = saveTransaction(res.state, { ...tx, amount: 800 }, tx.id);
  assert.ok(!edited.error);
  assert.equal(bal(edited.state, 'w-gotyme'), 20000 - 800);
  const del = deleteTransaction(edited.state, tx.id);
  assert.ok(!del.error);
  assert.equal(bal(del.state, 'w-gotyme'), 20000);
  assert.equal(del.state.unallocatedPool, 20000);
  assert.deepEqual(migrateState(res.state).debts, res.state.debts);
});

/* ================= Envelopes: swipe-edit / swipe-delete rules ================= */
test('Swipe-edit (rename) ng envelope: parehong validation; Buffer ay pwede lang i-rename', () => {
  const st = funded();
  assert.match(renameEnvelope(st, 'env-food', '   ').error, /Maglagay ng pangalan/);
  assert.match(renameEnvelope(st, 'env-food', 'BAON / TRANSPO').error, /May envelope na may pangalang/);
  assert.match(renameEnvelope(st, 'env-food', 'y'.repeat(31)).error, /Hanggang 30/);
  const named = renameEnvelope(st, 'env-food', 'Pamalengke');
  assert.equal(env(named.state, 'env-food').name, 'Pamalengke');
  assert.deepEqual(env(named.state, 'env-food').limits, env(st, 'env-food').limits);
  const buf = renameEnvelope(named.state, 'env-buffer', 'Emergency Fund');
  assert.equal(bufOf(buf.state).isBuffer, true);
  assert.equal(bufOf(buf.state).balance, 500);
  assert.equal(buf.state.envelopes.at(-1).id, 'env-buffer');
});

test('Swipe-delete ng envelope: Buffer ay hindi ma-delete; refund rules at rollover ng Buffer ay buo', () => {
  let st = funded(); // food wk1 1500 / wk2 1000, buffer 500
  assert.match(deleteEnvelope(st, 'env-buffer', idle).error, /Buffer/);
  assert.equal(bufOf(st).balance, 500);
  const res = deleteEnvelope(st, 'env-food', idle);
  assert.equal(res.refund, 2500);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool + 2500);
  assert.equal(bufOf(res.state).balance, 500); // rollover fund: hindi nagagalaw
  assert.equal(res.state.envelopes.at(-1).id, 'env-buffer'); // pinned sa ibaba
  // naka-lock na week ay hindi ibinabalik sa pool
  const locked = { ...st, cycle: { id: 'c1', startDate: '2026-12-01' } };
  const week2 = getCycleStatus(locked.cycle, '2026-12-09');
  assert.equal(deleteEnvelope(locked, 'env-food', week2).refund, 1000);
  // hindi nire-reset ng Start Week 1
  const next = startCycle(res.state, '2026-12-16', '2026-12-16').state;
  assert.equal(bufOf(next).balance, 500);
});

/* ================= Swipe gesture math ================= */
test('swipeIntent: pahalang vs patayo (pantay = patayo para hindi maagaw ang scroll)', () => {
  assert.equal(swipeIntent(3, 2), null);
  assert.equal(swipeIntent(20, 4), 'horizontal');
  assert.equal(swipeIntent(-20, 4), 'horizontal');
  assert.equal(swipeIntent(4, 20), 'vertical');
  assert.equal(swipeIntent(10, 10), 'vertical');
});

test('clampSwipeOffset: pakanan = Edit, pakaliwa = Delete; walang action = hindi gumagalaw', () => {
  const W = SWIPE_ACTION_WIDTH;
  const both = { canEdit: true, canDelete: true };
  assert.equal(clampSwipeOffset(500, both), W);
  assert.equal(clampSwipeOffset(-500, both), -W);
  assert.equal(clampSwipeOffset(30, both), 30);
  // Buffer: Edit lang (walang Delete)
  const editOnly = { canEdit: true, canDelete: false };
  assert.equal(clampSwipeOffset(-80, editOnly), 0);
  assert.equal(clampSwipeOffset(80, editOnly), W);
  assert.equal(clampSwipeOffset(50, { canEdit: false, canDelete: true }), 0);
  assert.equal(clampSwipeOffset(50, {}), 0);
  assert.equal(clampSwipeOffset(NaN, both), 0);
});

test('snapSwipeOffset: bumubukas lang kapag lagpas sa 40% ng lapad; kung hindi, bumabalik', () => {
  const W = SWIPE_ACTION_WIDTH;
  const both = { canEdit: true, canDelete: true };
  assert.equal(snapSwipeOffset(W * 0.39, both), 0);
  assert.equal(snapSwipeOffset(W * 0.4, both), W);
  assert.equal(snapSwipeOffset(W * 3, both), W);
  assert.equal(snapSwipeOffset(-W * 0.39, both), 0);
  assert.equal(snapSwipeOffset(-W * 0.41, both), -W);
  assert.equal(snapSwipeOffset(-W, { canEdit: true, canDelete: false }), 0); // Buffer: hindi pwedeng bumukas pakaliwa
  assert.equal(swipeSide(W), 'edit');
  assert.equal(swipeSide(-W), 'delete');
  assert.equal(swipeSide(0), null);
});

test('Open-row store: isang row lang ang bukas; may notification at ligtas na pag-close', () => {
  setOpenSwipeId(null);
  let notified = 0;
  const off = subscribeOpenSwipe(() => notified++);
  setOpenSwipeId('a');
  assert.equal(getOpenSwipeId(), 'a');
  setOpenSwipeId('b'); // pagbukas ng iba = awtomatikong sara ang 'a'
  assert.equal(getOpenSwipeId(), 'b');
  closeSwipe('a'); // hindi ang bukas: walang epekto
  assert.equal(getOpenSwipeId(), 'b');
  closeSwipe('b');
  assert.equal(getOpenSwipeId(), null);
  setOpenSwipeId(null); // walang pagbabago = walang notification
  assert.equal(notified, 3);
  off();
  setOpenSwipeId('c');
  assert.equal(notified, 3);
  setOpenSwipeId(null);
});

/* ================= Delay (overdue) bills ================= */
const wifi = (over = {}) => ({ id: 'bw', name: 'Wifi', estimatedAmount: 1200, dueDay: 5, isPaid: false, overdue: [], startMonthKey: '2026-10', ...over });
const billState = (bills, over = {}) => fresh({ currentMonthKey: '2026-11', bills, ...over });
const fund = (st, amount = 20000, wallet = 'w-gotyme') =>
  saveTransaction(withBalance(st, wallet, 0), { type: 'income', amount, title: 'Sahod', walletId: wallet }, null, { status: idle }).state;
const bl = (st, id = 'bw') => st.bills.find((b) => b.id === id);
const mo = (st, id = 'bw') => bl(st, id).overdue.map((o) => o.monthKey);

test('Month helpers', () => {
  assert.equal(formatMonthKey('2026-11'), 'Nov 2026');
  assert.equal(formatMonthKey('bad'), 'bad');
  assert.deepEqual(monthsBefore('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01']);
  assert.deepEqual(monthsBefore('2026-11', '2026-11'), []);
  assert.equal(monthsBefore('2000-01', '2026-11').length, MAX_OVERDUE_MONTHS_PER_ROLLOVER);
  assert.equal(monthsBefore('2000-01', '2026-11').at(-1), '2026-10');
});

test('Rollover: ang hindi nabayarang bill ay nagiging DELAY (hindi nagpapatong ng halaga)', () => {
  const st = billState([wifi(), wifi({ id: 'bp', name: 'Motor', isPaid: true })]);
  const r = checkMonthlyRollover(st, '2026-12');
  assert.equal(r.rolledOver, true);
  assert.deepEqual(bl(r.state).overdue, [{ monthKey: '2026-11', amount: 1200 }]);
  assert.deepEqual(bl(r.state, 'bp').overdue, []); // bayad = walang delay
  assert.deepEqual(r.state.bills.map((b) => b.isPaid), [false, false]); // parehong UNPAID sa bagong buwan
  assert.deepEqual(r.newOverdue, { billCount: 1, total: 1200 });
  // sa susunod na buwan ulit: dalawang HIWALAY na entry, hindi 2,400 sa isang entry
  const r2 = checkMonthlyRollover(r.state, '2027-01');
  assert.deepEqual(bl(r2.state).overdue, [{ monthKey: '2026-11', amount: 1200 }, { monthKey: '2026-12', amount: 1200 }]);
  assert.equal(billDueSummary(bl(r2.state)).total, 3600); // 2 delay + kasalukuyang buwan
  // walang pagbabago kung parehong buwan pa rin (idempotent)
  const again = checkMonthlyRollover(r2.state, '2027-01');
  assert.equal(again.rolledOver, false);
  assert.deepEqual(again.state.bills, r2.state.bills);
  assert.deepEqual(migrateState(r2.state).bills, r2.state.bills);
});

test('Rollover: kasama ang mga buwang nalampasan (hindi nabuksan ang app) at iginagalang ang startMonthKey', () => {
  const st = billState([wifi({ startMonthKey: '2026-10' }), wifi({ id: 'late', name: 'New', startMonthKey: '2027-01' })]);
  const r = checkMonthlyRollover(st, '2027-02'); // Nov, Dec, Jan ang nalampasan
  assert.deepEqual(mo(r.state), ['2026-11', '2026-12', '2027-01']);
  assert.deepEqual(mo(r.state, 'late'), ['2027-01']); // nagsimula lang noong Jan
  // nagbayad nang Nov pa lang: hindi delay ang Nov
  const paidNov = checkMonthlyRollover(billState([wifi({ isPaid: true })]), '2027-02');
  assert.deepEqual(mo(paidNov.state), ['2026-12', '2027-01']);
});

test('Rollover: walang gagalaw na pera / pool; hindi nagre-reserve ang delay', () => {
  const st = fund(billState([wifi()]));
  const r = checkMonthlyRollover(st, '2026-12');
  assert.equal(r.state.unallocatedPool, st.unallocatedPool);
  assert.deepEqual(r.state.wallets, st.wallets);
});

test('Legacy bill (walang overdue / startMonthKey) ay na-migrate nang ligtas', () => {
  const m = migrateState(billState([{ id: 'x', name: 'Old', estimatedAmount: 500, dueDay: 1, isPaid: false }]));
  assert.deepEqual(m.bills[0].overdue, []);
  assert.equal(m.bills[0].startMonthKey, '2026-11');
  const junk = migrateState(billState([wifi({ overdue: [{ monthKey: 'x', amount: 5 }, { monthKey: '2026-09', amount: 0 }, { monthKey: '2026-09', amount: 100 }, { monthKey: '2026-09', amount: 200 }] })]));
  assert.deepEqual(junk.bills[0].overdue, [{ monthKey: '2026-09', amount: 100 }]);
  assert.equal(addBill(billState([]), { name: 'New', estimatedAmount: 1 }).bill.startMonthKey, '2026-11');
});

const delayed = () => {
  let st = fund(billState([wifi({ startMonthKey: '2026-09' })], { currentMonthKey: '2026-10' }));
  st = checkMonthlyRollover(st, '2026-12').state; // delay: Oct, Nov ; kasalukuyan: Dec
  return st;
};

test('Bayad NANG BUO (kasalukuyan + lahat ng delay): isang transaction, tama ang wallet at pool', () => {
  const st = delayed();
  const plan = planBillPayment(bl(st), { includeCurrent: true, months: mo(st) });
  assert.deepEqual(plan, { amount: 3600, payCurrent: true, overdueMonths: ['2026-10', '2026-11'] });
  const res = saveTransaction(st, { type: 'bill', billId: 'bw', amount: plan.amount, walletId: 'w-gotyme', title: 'Wifi', ...plan, amount: plan.amount });
  assert.ok(!res.error, res.error);
  assert.equal(bal(res.state, 'w-gotyme'), 20000 - 3600);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool - 3600); // ayon sa transaction
  assert.equal(res.tx.poolDebit, 3600);
  assert.equal(bl(res.state).isPaid, true);
  assert.deepEqual(bl(res.state).overdue, []);
  assert.deepEqual(res.tx.settledOverdue, [{ monthKey: '2026-10', amount: 1200 }, { monthKey: '2026-11', amount: 1200 }]);
  assert.ok(!('overdueMonths' in res.tx));
});

test('DELAY MUNA: bayad lang ang mga delay; UNPAID pa rin ang kasalukuyang buwan', () => {
  const st = delayed();
  const plan = planBillPayment(bl(st), { includeCurrent: false, months: mo(st) });
  assert.equal(plan.amount, 2400);
  const res = saveTransaction(st, { type: 'bill', billId: 'bw', walletId: 'w-gotyme', title: 'Wifi', ...plan });
  assert.ok(!res.error, res.error);
  assert.equal(bl(res.state).isPaid, false);
  assert.deepEqual(bl(res.state).overdue, []);
  assert.equal(bal(res.state, 'w-gotyme'), 20000 - 2400);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool - 2400);
  // pwede pang bayaran ang kasalukuyang buwan pagkatapos
  const cur = saveTransaction(res.state, { type: 'bill', billId: 'bw', amount: 1200, walletId: 'w-gotyme', title: 'Wifi' });
  assert.ok(!cur.error);
  assert.equal(bl(cur.state).isPaid, true);
});

test('Isang delay na buwan lang ang babayaran; at delay kahit bayad na ang kasalukuyang buwan', () => {
  let st = delayed();
  const one = planBillPayment(bl(st), { months: ['2026-11'] });
  let res = saveTransaction(st, { type: 'bill', billId: 'bw', walletId: 'w-gotyme', title: 'Wifi', ...one });
  assert.deepEqual(mo(res.state), ['2026-10']);
  // bayaran ang kasalukuyan, tapos ang natitirang delay
  res = saveTransaction(res.state, { type: 'bill', billId: 'bw', amount: 1200, walletId: 'w-gotyme', title: 'Wifi' });
  assert.equal(bl(res.state).isPaid, true);
  assert.deepEqual(mo(res.state), ['2026-10']); // hindi nabayaran ng pagbayad ng kasalukuyan
  assert.equal(billDueSummary(bl(res.state)).needsPayment, true);
  assert.match(planBillPayment(bl(res.state), { includeCurrent: true }).error, /Bayad na/);
  const last = saveTransaction(res.state, { type: 'bill', billId: 'bw', walletId: 'w-gotyme', title: 'Wifi', ...planBillPayment(bl(res.state), { months: ['2026-10'] }) });
  assert.ok(!last.error);
  assert.equal(billDueSummary(bl(last.state)).needsPayment, false);
});

test('Bayad na may delay: guards (kulang na balance, maling buwan, walang piniling buwan, bayad na)', () => {
  const st = delayed();
  const poor = withBalance(st, 'w-gotyme', 100);
  const noMoney = saveTransaction(poor, { type: 'bill', billId: 'bw', amount: 3600, walletId: 'w-gotyme', title: 'x', payCurrent: true, overdueMonths: ['2026-10'] });
  assert.match(noMoney.error, /Kulang ang balance ng GoTyme/);
  assert.equal(noMoney.state, undefined);
  assert.match(saveTransaction(st, { type: 'bill', billId: 'bw', amount: 10, walletId: 'w-gotyme', title: 'x', overdueMonths: ['2020-01'] }).error, /Walang delay na Jan 2020/);
  assert.match(saveTransaction(st, { type: 'bill', billId: 'bw', amount: 10, walletId: 'w-gotyme', title: 'x', payCurrent: false, overdueMonths: [] }).error, /Pumili ng buwan/);
  assert.equal(saveTransaction(st, { type: 'bill', billId: 'bw', walletId: 'w-gotyme', title: 'x', ...planBillPayment(bl(st), { months: ['2026-10'] }), amount: 0 }).error, ZERO_AMOUNT_ERROR);
  assert.match(planBillPayment(bl(st), { months: ['2020-01'] }).error, /Walang delay/);
  assert.match(planBillPayment(bl(st), {}).error, /Pumili ng buwan/);
});

test('Pool: ang bawas ay ayon sa transaction (hanggang sa kaya ng pool); walang negatibong pool', () => {
  let st = delayed();
  st = { ...st, unallocatedPool: 1000 };
  const res = saveTransaction(st, { type: 'bill', billId: 'bw', walletId: 'w-gotyme', title: 'Wifi', ...planBillPayment(bl(st), { includeCurrent: true, months: mo(st) }) });
  assert.ok(!res.error);
  assert.equal(res.tx.poolDebit, 1000);
  assert.equal(res.state.unallocatedPool, 0);
  assert.equal(bal(res.state, 'w-gotyme'), 20000 - 3600);
});

test('Delete / edit ng bayad: ibinabalik ang delay at ang UNPAID; reversible', () => {
  const st = delayed();
  const plan = planBillPayment(bl(st), { includeCurrent: true, months: mo(st) });
  const paid = saveTransaction(st, { type: 'bill', billId: 'bw', walletId: 'w-gotyme', title: 'Wifi', ...plan });
  const tx = paid.tx;
  // delete: bumabalik lahat
  const del = deleteTransaction(paid.state, tx.id);
  assert.ok(!del.error);
  assert.deepEqual(bl(del.state).overdue, bl(st).overdue);
  assert.equal(bl(del.state).isPaid, false);
  assert.equal(bal(del.state, 'w-gotyme'), 20000);
  assert.equal(del.state.unallocatedPool, st.unallocatedPool);
  // edit ng halaga lang: pareho pa rin ang saklaw
  const edit = saveTransaction(paid.state, { ...tx, amount: 3000 }, tx.id);
  assert.ok(!edit.error, edit.error);
  assert.deepEqual(bl(edit.state).overdue, []);
  assert.equal(bl(edit.state).isPaid, true);
  assert.equal(bal(edit.state, 'w-gotyme'), 20000 - 3000);
  assert.deepEqual(edit.tx.settledOverdue, tx.settledOverdue);
  // edit ng saklaw: gawing delay lang (hindi na kasama ang kasalukuyan)
  const narrowed = saveTransaction(paid.state, { ...tx, payCurrent: false, overdueMonths: ['2026-10', '2026-11'], amount: 2400 }, tx.id);
  assert.ok(!narrowed.error, narrowed.error);
  assert.equal(bl(narrowed.state).isPaid, false);
  assert.deepEqual(bl(narrowed.state).overdue, []);
});

test('I-ignore ang delay: walang gagalaw na pera, ibang buwan ay nananatili', () => {
  const st = delayed();
  const res = dismissBillOverdue(st, 'bw', '2026-10');
  assert.ok(!res.error);
  assert.deepEqual(mo(res.state), ['2026-11']);
  assert.equal(snapshot(res.state), snapshot(st));
  assert.match(dismissBillOverdue(st, 'bw', '2020-01').error, /Walang delay/);
  assert.match(dismissBillOverdue(st, 'nope', '2026-10').error, /Hindi mahanap/);
});

test('billDueSummary at overdueSummary', () => {
  const st = delayed();
  const d = billDueSummary(bl(st));
  assert.deepEqual([d.currentDue, d.overdueTotal, d.total, d.hasOverdue], [1200, 2400, 3600, true]);
  assert.deepEqual(billDueSummary(wifi({ isPaid: true })).needsPayment, false);
  const o = overdueSummary([...st.bills, wifi({ id: 'z', name: 'Clean' })]);
  assert.deepEqual([o.billCount, o.monthCount, o.total], [1, 2, 2400]);
  assert.deepEqual(o.items[0], { billId: 'bw', name: 'Wifi', months: ['2026-10', '2026-11'], total: 2400 });
});

test('I-edit ang estimated amount: hindi nagagalaw ang halaga ng mga lumang delay', () => {
  const st = delayed();
  const up = updateBill(st, 'bw', { name: 'Wifi', estimatedAmount: 1500, dueDay: 5 });
  assert.deepEqual(bl(up.state).overdue, bl(st).overdue);
  assert.equal(billDueSummary(bl(up.state)).total, 2400 + 1500);
});

test('Itigil ang bill na may delay: wala na ring delay; history at pera ay buo', () => {
  const st = delayed();
  const info = billRemovalInfo(st, 'bw');
  assert.deepEqual([info.overdueCount, info.overdueTotal], [2, 2400]);
  const res = removeBill(st, 'bw');
  assert.equal(res.state.bills.length, 0);
  assert.equal(snapshot(res.state), snapshot(st));
});

test('Lumang bill transaction (walang payCurrent / settledOverdue) ay gumagana pa rin', () => {
  let st = fund(billState([wifi()], { currentMonthKey: '2026-12' }));
  st = checkMonthlyRollover(st, '2026-12').state;
  const res = saveTransaction(st, { type: 'bill', billId: 'bw', amount: 1200, walletId: 'w-gotyme', title: 'Wifi' });
  assert.ok(!res.error);
  assert.equal(bl(res.state).isPaid, true);
  const legacy = { ...res.tx };
  delete legacy.settledOverdue;
  delete legacy.payCurrent;
  const st2 = { ...res.state, transactions: [legacy] };
  assert.equal(bl(deleteTransaction(st2, legacy.id).state).isPaid, false);
});

/* ================= Start Week 1: hindi dapat mawala ang pera sa pool ================= */
const TODAY = '2026-12-14';
const cycleFixture = () => {
  let st = fund(fresh({ currentMonthKey: '2026-12' }), 28000);
  for (const [id, a, b] of [['env-food', 5000, 5000], ['env-baon', 3000, 3000], ['env-office', 1000, 1000]]) {
    st = setEnvelopeLimit(st, id, 1, a, idle).state;
    st = setEnvelopeLimit(st, id, 2, b, idle).state;
  }
  return st; // pool = 28000 - 18000 = 10000
};
const limitsTotal = (st) => st.envelopes.filter((e) => !e.isBuffer).reduce((n, e) => n + e.limits[1] + e.limits[2], 0);

test('Start Week 1 (unang beses): pinapanatili ang targets na inilaan bago mag-Start', () => {
  const st = cycleFixture();
  assert.equal(st.unallocatedPool, 10000);
  const res = startCycle(st, TODAY, TODAY);
  assert.ok(!res.error);
  assert.equal(limitsTotal(res.state), 18000);
  assert.equal(res.state.unallocatedPool, 10000);
  assert.equal(getCycleStatus(res.state.cycle, TODAY).phase, 'week1');
});

test('Ulit na pindot ng Start Week 1 sa parehong petsa: walang binabago (hindi na nabubura ang targets)', () => {
  const started = startCycle(cycleFixture(), TODAY, TODAY).state;
  const again = startCycle(started, TODAY, TODAY);
  assert.ok(!again.error);
  assert.equal(again.unchanged, true);
  assert.equal(again.state, started);
  assert.equal(limitsTotal(again.state), 18000);
  assert.equal(again.state.unallocatedPool, 10000);
  assert.equal(again.state.cycle.id, started.cycle.id);
});

test('Restart habang tumatakbo ang cycle (ibang petsa): ibinabalik sa pool ang hindi pa nagagastos; walang nawawalang pera', () => {
  const started = startCycle(cycleFixture(), '2026-12-10', TODAY).state;
  const status = getCycleStatus(started.cycle, TODAY);
  assert.equal(status.phase, 'week1');
  assert.equal(cycleRestartRefund(started, status), 18000); // preview = totoo
  const res = startCycle(started, TODAY, TODAY);
  assert.equal(res.refund, 18000);
  assert.equal(res.state.unallocatedPool, 28000); // 10000 + 18000: buo ulit ang pera
  assert.equal(limitsTotal(res.state), 0);
  assert.notEqual(res.state.cycle.id, started.cycle.id);
  assert.deepEqual(res.state.wallets, started.wallets); // wallets, hindi gumalaw
  assert.equal(bufOf(res.state).balance, bufOf(started).balance);
  // pwede ulit ilaan ang buong halaga
  const re = setEnvelopeLimit(res.state, 'env-food', 1, 28000, getCycleStatus(res.state.cycle, TODAY));
  assert.ok(!re.error);
  assert.equal(re.state.unallocatedPool, 0);
});

test('Restart: ang nagastos na ay hindi ibinabalik; ang naka-lock na week ay hindi ibinabalik', () => {
  let st = startCycle(cycleFixture(), '2026-12-10', TODAY).state;
  const status = getCycleStatus(st.cycle, TODAY); // week1
  st = saveTransaction(st, { type: 'expense', envelopeId: 'env-food', amount: 400, walletId: 'w-gotyme', title: 'Palengke' }, null, { status, now: '2026-12-14T04:00:00.000Z' }).state;
  assert.equal(cycleRestartRefund(st, status), 18000 - 400);
  const res = startCycle(st, TODAY, TODAY);
  assert.equal(res.state.unallocatedPool, 10000 + 17600);
  assert.equal(bal(res.state, 'w-gotyme'), 28000 - 400);
  assert.equal(res.state.transactions.length, st.transactions.length);
  // Week 2 na (naka-lock ang Week 1): Week 2 lang ang ibinabalik
  const w2 = startCycle(cycleFixture(), '2026-12-05', TODAY).state; // day 10 = week2
  assert.equal(getCycleStatus(w2.cycle, TODAY).phase, 'week2');
  assert.equal(startCycle(w2, TODAY, TODAY).refund, 9000);
});

test('Restart pagkatapos ng cycle (ended): gaya ng dati, walang ibinabalik at nagre-reset ang targets', () => {
  const st = { ...cycleFixture(), cycle: { id: 'old', startDate: '2026-11-20' } };
  assert.equal(getCycleStatus(st.cycle, TODAY).phase, 'ended');
  const res = startCycle(st, TODAY, TODAY);
  assert.equal(res.refund, 0);
  assert.equal(res.state.unallocatedPool, st.unallocatedPool);
  assert.equal(limitsTotal(res.state), 0);
  assert.equal(bufOf(res.state).balance, bufOf(st).balance);
});

test('Start Week 1: validation ay hindi nagbago', () => {
  const st = cycleFixture();
  assert.match(startCycle(st, 'bad', TODAY).error, /valid na petsa/);
  assert.match(startCycle(st, '2026-12-20', TODAY).error, /future date/);
  assert.match(startCycle(st, '2026-11-01', TODAY).error, /Lampas 14 days/);
});
