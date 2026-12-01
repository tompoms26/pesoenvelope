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
} from '../src/logic.js';

const MONTH = '2026-12';
const fresh = (over = {}) => {
  const s = createFreshState();
  return { ...s, currentMonthKey: MONTH, ...over };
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
  assert.ok(saveTransaction(s, { type: 'savings_add', amount: 1500, walletId: 'w-gcash', title: 'x' }).error);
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
