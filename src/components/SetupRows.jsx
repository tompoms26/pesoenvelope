import React, { useState } from 'react';
import { Check, X, AlertTriangle } from 'lucide-react';
import { fmt, ordinal, billRemovalInfo, debtRemovalInfo, billDueSummary, formatMonthKey, MAX_BILL_NAME, MAX_DEBT_NAME } from '../logic';
import { numericInputProps } from './numericInput';
import SwipeRow from './SwipeRow';

const inputCls =
  'p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400';

function EditActions({ onSave, onCancel, error }) {
  return (
    <>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-1.5 text-[11px] font-bold text-rose-100 bg-rose-500/15 border border-rose-400/40 rounded-lg px-2.5 py-2 leading-snug"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px text-rose-300" />
          <span>{error}</span>
        </div>
      )}
      <div className="flex gap-1.5">
        <button
          type="submit"
          className="flex-1 py-2 bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
        >
          <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-2 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs font-bold rounded-xl transition flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" /> Cancel
        </button>
      </div>
    </>
  );
}

const rowShell = 'bg-slate-950/60 rounded-xl text-xs border border-white/5';

/**
 * Isang Monthly Bill. Swipe pakanan = Edit (pangalan, estimated amount, due day).
 * Swipe pakaliwa = Itigil / i-delete (hihinto ang auto-spawn; mananatili ang PAID history at wallet balances).
 * Ang validation at ang pag-save ay nasa logic (onUpdate / onRemove ay bumabalik ng error message o null).
 */
export function BillRow({ bill, transactions, onUpdate, onRemove }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState('');

  const startEdit = () => {
    setName(bill.name);
    setAmount(String(bill.estimatedAmount));
    setDue(String(bill.dueDay));
    setError('');
    setEditing(true);
  };

  const save = (e) => {
    e.preventDefault();
    const err = onUpdate(bill.id, { name, estimatedAmount: parseFloat(amount), dueDay: due });
    if (err) setError(err);
    else setEditing(false);
  };

  const remove = () => {
    const info = billRemovalInfo({ bills: [bill], transactions }, bill.id);
    const msg =
      `Itigil ang "${bill.name}"?\n\nHindi na ito babalik tuwing bagong buwan.` +
      (info.paidCount > 0
        ? ` Mananatili sa history ang ${info.paidCount} bayad (₱${fmt(info.paidTotal)})${info.paidThisMonth ? ', kasama ang PAID ngayong buwan' : ''}.`
        : '') +
      (info.overdueCount > 0
        ? `\n\nMay ${info.overdueCount} buwan na delay (₱${fmt(info.overdueTotal)}) na hindi na masusubaybayan kapag itinigil.`
        : '') +
      `\nHindi magbabago ang wallet balances.`;
    if (!window.confirm(msg)) return;
    const err = onRemove(bill.id);
    if (err) setError(err);
  };

  const dueInfo = billDueSummary(bill);

  if (editing) {
    return (
      <form noValidate onSubmit={save} className={`${rowShell} p-2.5 space-y-2`} aria-label={`Edit ${bill.name}`}>
        <div className="grid grid-cols-[1fr_76px_54px] gap-1.5">
          <input
            type="text"
            autoFocus
            maxLength={MAX_BILL_NAME}
            aria-label="Bill name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            className={inputCls}
          />
          <input
            type="number"
            inputMode="decimal"
            aria-label="Estimated amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            {...numericInputProps}
            className={inputCls}
          />
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="31"
            aria-label="Due day"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            {...numericInputProps}
            className={inputCls}
          />
        </div>
        <EditActions onSave={save} onCancel={() => setEditing(false)} error={error} />
      </form>
    );
  }

  return (
    <div>
      <SwipeRow
        id={`bill-${bill.id}`}
        label={bill.name}
        editLabel={`Edit ${bill.name}`}
        deleteLabel={`Stop ${bill.name}`}
        onEdit={startEdit}
        onDelete={remove}
        className="rounded-xl"
      >
        <div className={`flex items-center justify-between gap-2 p-2.5 ${rowShell}`}>
          <div className="min-w-0">
            <span className="font-bold text-white">{bill.name}</span>
            <span className="text-slate-400 ml-2">Due {ordinal(bill.dueDay)}</span>
            {dueInfo.hasOverdue && (
              <div className="text-[10px] font-bold text-rose-300 mt-0.5">
                Delay: {dueInfo.overdue.map((o) => formatMonthKey(o.monthKey)).join(', ')} • ₱{fmt(dueInfo.overdueTotal)}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-bold text-amber-200">~₱{bill.estimatedAmount.toLocaleString()}</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                bill.isPaid ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-400/20 text-amber-300'
              }`}
            >
              {bill.isPaid ? 'PAID' : 'UNPAID'}
            </span>
          </div>
        </div>
      </SwipeRow>
      {error && (
        <div role="alert" className="mt-1 text-[11px] font-bold text-rose-200">
          {error}
        </div>
      )}
    </div>
  );
}

/**
 * Isang Hulugan. Swipe pakanan = Edit (pangalan, total, hulog kada buwan). Swipe pakaliwa = Delete.
 * Kapag may bayad na, may babala at kailangan ng kumpirmasyon; mananatili ang mga bayad sa history at
 * walang magbabago sa wallet balances.
 */
export function DebtRow({ debt, transactions, onUpdate, onRemove }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [total, setTotal] = useState('');
  const [monthly, setMonthly] = useState('');
  const [error, setError] = useState('');

  const startEdit = () => {
    setName(debt.name);
    setTotal(String(debt.totalAmount));
    setMonthly(String(debt.monthlySuggested));
    setError('');
    setEditing(true);
  };

  const save = (e) => {
    e.preventDefault();
    const err = onUpdate(debt.id, { name, totalAmount: parseFloat(total), monthlySuggested: parseFloat(monthly) });
    if (err) setError(err);
    else setEditing(false);
  };

  const remove = () => {
    const info = debtRemovalInfo({ debts: [debt], transactions }, debt.id);
    let msg;
    if (info.paymentCount > 0) {
      msg =
        `I-delete ang "${debt.name}"?\n\nMay ${info.paymentCount} bayad (₱${fmt(info.paidTotal)}) nang naka-record dito. ` +
        `Mananatili ang mga iyon sa history at hindi magbabago ang wallet balances.` +
        (info.remaining > 0 ? `\n\nMay natitira pang ₱${fmt(info.remaining)} na hindi na masusubaybayan kapag na-delete.` : '');
    } else {
      msg = `I-delete ang "${debt.name}"? Wala pang bayad na naka-record dito.`;
    }
    if (!window.confirm(msg)) return;
    const err = onRemove(debt.id, { acknowledgeHistory: info.paymentCount > 0 });
    if (err) setError(err);
  };

  if (editing) {
    return (
      <form noValidate onSubmit={save} className={`${rowShell} p-2.5 space-y-2`} aria-label={`Edit ${debt.name}`}>
        <div className="grid grid-cols-[1fr_76px_76px] gap-1.5">
          <input
            type="text"
            autoFocus
            maxLength={MAX_DEBT_NAME}
            aria-label="Hulugan name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            className={inputCls}
          />
          <input
            type="number"
            inputMode="decimal"
            aria-label="Total amount"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            {...numericInputProps}
            className={inputCls}
          />
          <input
            type="number"
            inputMode="decimal"
            aria-label="Monthly hulog"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
            {...numericInputProps}
            className={inputCls}
          />
        </div>
        <EditActions onSave={save} onCancel={() => setEditing(false)} error={error} />
      </form>
    );
  }

  return (
    <div>
      <SwipeRow
        id={`debt-${debt.id}`}
        label={debt.name}
        editLabel={`Edit ${debt.name}`}
        deleteLabel={`Delete ${debt.name}`}
        onEdit={startEdit}
        onDelete={remove}
        className="rounded-xl"
      >
        <div className={`flex items-center justify-between gap-2 p-2.5 ${rowShell}`}>
          <span className="font-bold text-white min-w-0 truncate">{debt.name}</span>
          <span className="font-bold text-purple-300 shrink-0">
            {debt.remainingAmount > 0 ? `₱${debt.remainingAmount.toLocaleString()} left` : 'Fully paid'}
          </span>
        </div>
      </SwipeRow>
      {error && (
        <div role="alert" className="mt-1 text-[11px] font-bold text-rose-200">
          {error}
        </div>
      )}
    </div>
  );
}
