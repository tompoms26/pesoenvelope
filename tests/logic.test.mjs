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
} from '../src/logic.js';
import { readFileSync } from 'node:fs';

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
  st = setEnvelopeLimit(st, 'env-buffer', 1, 500, idle).state;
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
  assert.equal(env(b.state, 'env-buffer').limits[1], 500);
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
  assert.deepEqual(env(res.state, 'env-buffer').limits, env(st, 'env-buffer').limits);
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
