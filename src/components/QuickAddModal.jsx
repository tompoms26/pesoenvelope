import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ArrowRight,
  Receipt,
  PlusCircle,
  ArrowLeftRight,
  Landmark,
  PiggyBank,
  Trash2,
  Check,
} from 'lucide-react';
import {
  fmt,
  envLimit,
  envSpent,
  previewPoolDebit,
  walletShortage,
  walletsWithoutTx,
  insufficientMessage,
  ZERO_AMOUNT_ERROR,
} from '../logic';
import { numericInputProps } from './numericInput';

export default function QuickAddModal({
  isOpen,
  onClose,
  envelopes,
  wallets,
  bills = [],
  debts = [],
  totalSavings,
  unallocatedPool = 0,
  expenseWeek = 1,
  onSaveTransaction,
  onDeleteTransaction,
  prefillBill = null,
  prefillDebt = null,
  editingTx = null,
  initialTab = 'expense',
}) {
  const [tab, setTab] = useState(initialTab);
  const [savingsMode, setSavingsMode] = useState('add');
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [envelopeId, setEnvelopeId] = useState(envelopes[0]?.id || '');
  const [walletId, setWalletId] = useState(wallets[0]?.id || '');
  const [fromWalletId, setFromWalletId] = useState(wallets[0]?.id || '');
  const [toWalletId, setToWalletId] = useState(wallets[2]?.id || wallets[1]?.id || '');
  const [fee, setFee] = useState('');
  const [error, setError] = useState('');
  const wasOpen = useRef(false);

  // Neutral na default: unang card na sapat ang balance (kung wala, ang unang card). Pwedeng palitan ng user.
  const pickWalletId = (amt) =>
    (wallets.find((w) => w.balance >= amt && amt > 0) || wallets[0])?.id || '';

  // I-initialize LANG sa mismong pagbukas ng modal.
  // (Dati nagre-run ito sa bawat pagbabago ng wallets/envelopes kaya nabubura ang tina-type mo kapag may sync.)
  useEffect(() => {
    if (!isOpen) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;
    setError('');

    if (editingTx) {
      if (editingTx.type === 'savings_add' || editingTx.type === 'savings_withdraw') {
        setTab('savings');
        setSavingsMode(editingTx.type === 'savings_add' ? 'add' : 'withdraw');
      } else {
        setTab(editingTx.type);
      }
      setAmount(String(editingTx.amount));
      setTitle(editingTx.title || '');
      if (editingTx.envelopeId) setEnvelopeId(editingTx.envelopeId);
      if (editingTx.walletId) setWalletId(editingTx.walletId);
      if (editingTx.fromWalletId) setFromWalletId(editingTx.fromWalletId);
      if (editingTx.toWalletId) setToWalletId(editingTx.toWalletId);
      setFee(editingTx.fee ? String(editingTx.fee) : '');
    } else if (prefillBill) {
      setTab('bill');
      setAmount(String(prefillBill.estimatedAmount));
      setTitle(prefillBill.name);
      setWalletId(pickWalletId(prefillBill.estimatedAmount));
    } else if (prefillDebt) {
      setTab('debt');
      const suggested = Math.min(prefillDebt.monthlySuggested, prefillDebt.remainingAmount);
      setAmount(String(suggested));
      setTitle(`${prefillDebt.name} (Hulugan)`);
      setWalletId(pickWalletId(suggested));
    } else {
      setTab(initialTab || 'expense');
      setSavingsMode('add');
      setAmount('');
      setTitle('');
      setFee('');
      if (envelopes.length > 0) setEnvelopeId(envelopes[0].id);
      if (wallets.length > 0) setWalletId(wallets[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Derived tab: hindi na pwedeng ma-stuck sa 'bill' / 'debt' kapag walang kaukulang prefill
  const view = editingTx
    ? editingTx.type === 'savings_add' || editingTx.type === 'savings_withdraw'
      ? 'savings'
      : editingTx.type
    : prefillBill
    ? 'bill'
    : prefillDebt
    ? 'debt'
    : tab === 'bill' || tab === 'debt'
    ? 'expense'
    : tab;

  if (!isOpen) return null;

  const budgetWeek = editingTx ? (editingTx.week === 2 ? 2 : 1) : expenseWeek;

  // Bills, Hulugan at Savings Deposit ay ibinabawas sa Unallocated Pool
  const poolType = view === 'savings' ? (savingsMode === 'add' ? 'savings_add' : 'savings_withdraw') : view;
  const typedAmount = parseFloat(amount) > 0 ? parseFloat(amount) : 0;
  const poolPreview = previewPoolDebit(poolType, typedAmount, unallocatedPool, editingTx);

  const activeBill =
    prefillBill || (editingTx?.type === 'bill' ? bills.find((b) => b.id === editingTx.billId) : null);
  const activeDebt =
    prefillDebt || (editingTx?.type === 'debt' ? debts.find((d) => d.id === editingTx.debtId) : null);

  // Live check ng balance ng babawasang card (sa edit, ibinabalik muna ang dating bayad)
  const numericFee = parseFloat(fee);
  const checkPayload =
    view === 'transfer'
      ? { type: 'transfer', amount: typedAmount, fee: numericFee > 0 ? numericFee : 0, fromWalletId }
      : { type: poolType, amount: typedAmount, walletId };
  const liveShortage =
    typedAmount > 0 ? walletShortage(walletsWithoutTx(wallets, editingTx), checkPayload) : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError(ZERO_AMOUNT_ERROR);
      return;
    }

    const existingId = editingTx ? editingTx.id : null;
    let payload = null;

    if (view === 'bill' && (activeBill || editingTx?.billId)) {
      payload = {
        type: 'bill',
        billId: activeBill?.id || editingTx.billId,
        amount: numericAmount,
        title: title.trim() || activeBill?.name || 'Monthly Bill',
        walletId,
      };
    } else if (view === 'debt' && (activeDebt || editingTx?.debtId)) {
      payload = {
        type: 'debt',
        debtId: activeDebt?.id || editingTx.debtId,
        amount: numericAmount,
        title: title.trim() || `${activeDebt?.name || 'Hulugan'} Payment`,
        walletId,
      };
    } else if (view === 'expense') {
      const env = envelopes.find((item) => item.id === envelopeId);
      payload = {
        type: 'expense',
        amount: numericAmount,
        title: title.trim() || env?.name || 'Expense',
        envelopeId,
        walletId,
      };
    } else if (view === 'income') {
      payload = {
        type: 'income',
        amount: numericAmount,
        title: title.trim() || 'Salary / Income',
        walletId,
      };
    } else if (view === 'transfer') {
      if (fromWalletId === toWalletId) {
        setError('Dapat magkaiba ang From at To na card.');
        return;
      }
      if (fee !== '' && (!Number.isFinite(numericFee) || numericFee < 0)) {
        setError('Hindi pwedeng negatibo ang transfer fee.');
        return;
      }
      payload = {
        type: 'transfer',
        amount: numericAmount,
        fee: Number.isFinite(numericFee) ? numericFee : 0,
        title: title.trim() || 'Card Transfer',
        fromWalletId,
        toWalletId,
      };
    } else if (view === 'savings') {
      payload = {
        type: savingsMode === 'add' ? 'savings_add' : 'savings_withdraw',
        amount: numericAmount,
        title:
          title.trim() ||
          (savingsMode === 'add' ? 'Added to Total Savings' : 'Withdrawn from Savings'),
        walletId,
      };
    }

    if (!payload) return;

    // Huwag ituloy kung kulang ang balance ng card (walang magagalaw sa wallets o transactions)
    const shortage = walletShortage(walletsWithoutTx(wallets, editingTx), payload);
    if (shortage) {
      setError(insufficientMessage(shortage));
      return;
    }

    // Null kapag success, o error message. Huwag isara ang modal kapag may error.
    const err = onSaveTransaction(payload, existingId);
    if (err) {
      setError(err);
      return;
    }
    onClose();
  };

  const isLockedMode = Boolean(prefillBill || prefillDebt || editingTx);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-[#111827] border border-white/10 text-slate-100 rounded-t-3xl sm:rounded-3xl shadow-2xl animate-popIn">
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-white/10">
          <div>
            {editingTx ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-cyan-300 bg-cyan-500/15 border border-cyan-400/30 px-3 py-1 rounded-full">
                Edit Transaction
              </span>
            ) : prefillBill ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300 bg-amber-500/15 border border-amber-400/30 px-3 py-1 rounded-full">
                <Receipt className="w-3.5 h-3.5" /> Pay Monthly Bill
              </span>
            ) : prefillDebt ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-purple-300 bg-purple-500/15 border border-purple-400/30 px-3 py-1 rounded-full">
                <Landmark className="w-3.5 h-3.5" /> Hulugan / Debt Payment
              </span>
            ) : (
              <span className="text-base font-extrabold tracking-tight text-white">Quick Add</span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:bg-white/10 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isLockedMode && (
          <div className="grid grid-cols-4 gap-1 p-1.5 mx-5 mt-4 bg-slate-900/90 border border-white/5 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setTab('expense');
                setError('');
              }}
              className={`py-2 text-[11px] font-bold rounded-xl transition ${
                view === 'expense'
                  ? 'bg-rose-500 text-white shadow-md shadow-rose-500/25'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Expense
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('income');
                setError('');
              }}
              className={`py-2 text-[11px] font-bold rounded-xl transition ${
                view === 'income'
                  ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Income
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('transfer');
                setError('');
              }}
              className={`py-2 text-[11px] font-bold rounded-xl transition ${
                view === 'transfer'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/25'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Transfer
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('savings');
                setError('');
              }}
              className={`py-2 text-[11px] font-bold rounded-xl transition ${
                view === 'savings'
                  ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/25'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Savings
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {view === 'savings' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Current Total Savings:</span>
                <span className="font-extrabold text-amber-300">
                  ₱{totalSavings.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-slate-900 p-1 rounded-xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setSavingsMode('add')}
                  className={`py-2 text-xs font-extrabold rounded-lg transition ${
                    savingsMode === 'add'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  + Dagdag Savings
                </button>

                <button
                  type="button"
                  onClick={() => setSavingsMode('withdraw')}
                  className={`py-2 text-xs font-extrabold rounded-lg transition ${
                    savingsMode === 'withdraw'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  − Bawas / Withdraw
                </button>
              </div>
            </div>
          )}

          <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-4 text-center">
            <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
              {view === 'bill'
                ? 'Actual Bill Amount (Editable)'
                : view === 'debt' && activeDebt
                ? `Hulugan Amount (Remaining: ₱${activeDebt.remainingAmount.toLocaleString()})`
                : 'Amount (PHP)'}
            </label>

            <div className="flex items-center justify-center gap-1">
              <span className="text-2xl font-bold text-slate-500">₱</span>
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                autoFocus
                required
                placeholder="0.00"
                value={amount}
                {...numericInputProps}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError('');
                }}
                className="w-48 text-center text-4xl font-black text-white bg-transparent focus:outline-none"
              />
            </div>
          </div>

          {view === 'expense' && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  Daily Envelope • Week {budgetWeek}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {envelopes.map((env) => {
                    const rem = envLimit(env, budgetWeek) - envSpent(env, budgetWeek);
                    const selected = envelopeId === env.id;
                    return (
                      <button
                        type="button"
                        key={env.id}
                        onClick={() => setEnvelopeId(env.id)}
                        className={`p-2.5 rounded-xl border text-left transition ${
                          selected
                            ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400'
                            : 'border-white/10 bg-slate-900/60 hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-xs font-bold text-white truncate">{env.name}</div>
                        <div
                          className={`text-[11px] font-semibold ${
                            rem < 0 ? 'text-rose-400' : 'text-slate-400'
                          }`}
                        >
                          ₱{fmt(rem)} left
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  Paid Using Card / Wallet
                </label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full p-3 rounded-xl border border-white/10 bg-slate-900 text-sm font-bold text-white focus:outline-none focus:border-emerald-400"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} (₱{w.balance.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {(view === 'bill' || view === 'debt') && (
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Pay From Card / Wallet
              </label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full p-3 rounded-xl border border-white/10 bg-slate-900 text-sm font-bold text-white focus:outline-none focus:border-amber-400"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} (₱{w.balance.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          {view === 'income' && (
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Deposit To Card / Wallet
              </label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full p-3 rounded-xl border border-white/10 bg-slate-900 text-sm font-bold text-white focus:outline-none focus:border-emerald-400"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} (₱{w.balance.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          {view === 'income' && (!editingTx || editingTx.poolCredit) && (
            <div className="text-[11px] text-emerald-200/90 bg-emerald-500/10 border border-emerald-400/25 rounded-xl px-3 py-2 leading-snug">
              Madadagdag sa <span className="font-extrabold">Unallocated Pool</span>
              {!editingTx && (
                <>
                  : ₱{fmt(unallocatedPool)} → ₱{fmt(unallocatedPool + (parseFloat(amount) > 0 ? parseFloat(amount) : 0))}
                </>
              )}
              . Ilaan ito sa Week 1 / Week 2 sa Envelopes tab.
            </div>
          )}

          {poolPreview && poolPreview.linked && typedAmount > 0 && (
            <div
              className={`text-[11px] rounded-xl px-3 py-2 leading-snug border ${
                poolPreview.shortfall > 0
                  ? 'text-amber-100 bg-amber-500/10 border-amber-400/30'
                  : 'text-violet-100 bg-violet-500/10 border-violet-400/25'
              }`}
            >
              Ibabawas sa <span className="font-extrabold">Unallocated Pool</span>: ₱{fmt(poolPreview.before)} → ₱
              {fmt(poolPreview.after)}
              {poolPreview.shortfall > 0 && (
                <>
                  . Kulang ang pool ng ₱{fmt(poolPreview.shortfall)}: ₱{fmt(poolPreview.debit)} lang ang ibabawas ngayon (hindi
                  magiging negative ang pool). Ang kulang ay kusang ibabawas pagdating ng bagong Income o kapag binawasan mo ang
                  allocations.
                </>
              )}
            </div>
          )}
          {poolPreview && poolPreview.linked === false && editingTx && (
            <div className="text-[11px] text-slate-400 bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 leading-snug">
              Lumang entry: hindi ito nakakaapekto sa Unallocated Pool.
            </div>
          )}

          {view === 'transfer' && (
            <div className="space-y-3">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    From Card
                  </label>
                  <select
                    value={fromWalletId}
                    onChange={(e) => setFromWalletId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-white/10 bg-slate-900 text-xs font-bold text-white"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>

                <ArrowRight className="w-4 h-4 text-cyan-400 mt-4" />

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    To Card
                  </label>
                  <select
                    value={toWalletId}
                    onChange={(e) => setToWalletId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-white/10 bg-slate-900 text-xs font-bold text-white"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Transfer Fee (Optional, e.g. ₱15)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0"
                  value={fee}
                  {...numericInputProps}
                  onChange={(e) => {
                    setFee(e.target.value);
                    setError('');
                  }}
                  className="w-full p-2.5 rounded-xl border border-white/10 bg-slate-900 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>
          )}

          {view === 'savings' && (
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {savingsMode === 'add' ? 'Source Card (Bawas dito)' : 'Destination Card (Pasok dito)'}
              </label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full p-3 rounded-xl border border-white/10 bg-slate-900 text-sm font-bold text-white focus:outline-none focus:border-amber-400"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} (₱{w.balance.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">Note (Optional)</label>
            <input
              type="text"
              placeholder={
                view === 'savings'
                  ? 'e.g., Maya Savings, MP2, Emergency Fund'
                  : view === 'expense'
                  ? 'e.g., Jollibee, Grab, Tithes'
                  : 'Optional note...'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full p-3 rounded-xl border border-white/10 bg-slate-900 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
            />
          </div>

          {liveShortage && !error && (
            <div
              role="alert"
              className="text-xs font-bold text-amber-100 bg-amber-500/15 border border-amber-400/40 rounded-xl px-3 py-2.5 leading-snug"
            >
              {insufficientMessage(liveShortage)}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="text-xs font-bold text-rose-100 bg-rose-500/15 border border-rose-400/40 rounded-xl px-3 py-2.5 leading-snug"
            >
              {error}
            </div>
          )}

          <div className="flex gap-2">
            {editingTx && onDeleteTransaction && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Delete "${editingTx.title}"?`)) {
                    const err = onDeleteTransaction(editingTx.id);
                    if (err) setError(err);
                  }
                }}
                className="px-4 py-3.5 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-extrabold transition flex items-center justify-center"
                title="Delete Transaction"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}

            <button
              type="submit"
              className={`flex-1 py-3.5 rounded-2xl font-extrabold shadow-lg transition active:scale-[0.98] flex items-center justify-center gap-2 ${
                editingTx
                  ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950'
                  : view === 'bill' || view === 'debt'
                  ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950'
                  : view === 'income'
                  ? 'bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950'
                  : view === 'transfer'
                  ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950'
                  : view === 'savings'
                  ? 'bg-gradient-to-r from-amber-300 to-yellow-500 text-slate-950'
                  : 'bg-gradient-to-r from-rose-500 to-pink-500 text-white'
              }`}
            >
              {editingTx ? (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" /> Save Changes
                </>
              ) : view === 'bill' ? (
                <>
                  <Receipt className="w-4 h-4" /> Confirm Bill Payment
                </>
              ) : view === 'debt' ? (
                <>
                  <Landmark className="w-4 h-4" /> Save Hulugan Payment
                </>
              ) : view === 'transfer' ? (
                <>
                  <ArrowLeftRight className="w-4 h-4" /> Complete Transfer
                </>
              ) : view === 'savings' ? (
                <>
                  <PiggyBank className="w-4 h-4" />
                  {savingsMode === 'add' ? 'Add to Savings' : 'Withdraw from Savings'}
                </>
              ) : (
                <>
                  <PlusCircle className="w-4 h-4" /> Save Transaction
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}