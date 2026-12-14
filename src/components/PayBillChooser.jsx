import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, CalendarClock } from 'lucide-react';
import { fmt, billOverdue, planBillPayment, formatMonthKey } from '../logic';

/**
 * Lumalabas kapag may DELAY ang bill na babayaran. Itinatanong kung:
 *  - Bayaran nang BUO (lahat ng delay + ang kasalukuyang buwan), o
 *  - DELAY MUNA (mga delay lang; UNPAID pa rin ang kasalukuyang buwan).
 * Pwede ring pumili ng ilang buwan lang. Ang "Ignore" ay nag-aalis ng delay nang walang gagalaw na pera.
 * Ang kuwenta ng halaga ay galing sa logic (planBillPayment); ang pagbabayad mismo ay sa Quick Add.
 */
export default function PayBillChooser({ bill, currentMonthKey, onClose, onContinue, onDismissMonth }) {
  const overdue = billOverdue(bill);
  const allMonths = overdue.map((o) => o.monthKey);
  const [months, setMonths] = useState(allMonths);
  const [includeCurrent, setIncludeCurrent] = useState(!bill.isPaid);
  const [error, setError] = useState('');

  // Kapag may na-ignore na buwan, alisin ito sa mga napili.
  useEffect(() => {
    setMonths((sel) => sel.filter((m) => allMonths.includes(m)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allMonths.join('|')]);

  const plan = planBillPayment(bill, { includeCurrent, months });
  const fullPlan = planBillPayment(bill, { includeCurrent: !bill.isPaid, months: allMonths });
  const delayPlan = planBillPayment(bill, { includeCurrent: false, months: allMonths });

  const toggleMonth = (m) => {
    setError('');
    setMonths((sel) => (sel.includes(m) ? sel.filter((x) => x !== m) : [...sel, m]));
  };

  const dismiss = (m) => {
    if (
      !window.confirm(
        `I-ignore ang delay ng "${bill.name}" para sa ${formatMonthKey(m)}?\n\nHindi na ito lalabas bilang delay. Walang pera na gagalaw at walang transaction na gagawin.`
      )
    )
      return;
    const err = onDismissMonth(m);
    if (err) setError(err);
  };

  const proceed = () => {
    if (plan.error) {
      setError(plan.error);
      return;
    }
    onContinue(plan);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Bayaran ang ${bill.name}`}
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-[#111827] border border-white/10 text-slate-100 rounded-t-3xl sm:rounded-3xl shadow-2xl animate-popIn"
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-white/10">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3 py-1 rounded-full">
            <AlertTriangle className="w-3.5 h-3.5" /> May delay: {bill.name}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:bg-white/10 hover:text-white transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-300 leading-snug">
            Hindi nabayaran ang bill na ito sa {overdue.length === 1 ? 'nakaraang buwan' : `${overdue.length} nakaraang buwan`}. Ano ang
            babayaran mo ngayon?
          </p>

          <div className="grid grid-cols-1 gap-2">
            {!bill.isPaid && (
              <button
                type="button"
                onClick={() => {
                  setIncludeCurrent(true);
                  setMonths(allMonths);
                  setError('');
                }}
                className="text-left p-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 hover:bg-emerald-500/20 transition"
              >
                <div className="text-sm font-extrabold text-emerald-200">Bayaran nang buo • ₱{fmt(fullPlan.amount)}</div>
                <div className="text-[11px] text-slate-400">Lahat ng delay + ang bill ngayong buwan</div>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIncludeCurrent(false);
                setMonths(allMonths);
                setError('');
              }}
              className="text-left p-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20 transition"
            >
              <div className="text-sm font-extrabold text-amber-200">Delay muna • ₱{fmt(delayPlan.amount)}</div>
              <div className="text-[11px] text-slate-400">
                {bill.isPaid ? 'Bayad na ang bill ngayong buwan' : 'UNPAID pa rin ang bill ngayong buwan'}
              </div>
            </button>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Piliin ang babayaran</legend>
            {overdue.map((o) => (
              <div key={o.monthKey} className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-950/60 border border-white/5 text-xs">
                <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                  <input type="checkbox" checked={months.includes(o.monthKey)} onChange={() => toggleMonth(o.monthKey)} className="accent-rose-400" />
                  <span className="font-bold text-white truncate">{formatMonthKey(o.monthKey)}</span>
                  <span className="text-[10px] font-extrabold text-rose-300 bg-rose-500/15 px-1.5 py-0.5 rounded">DELAY</span>
                </label>
                <span className="font-bold text-rose-200 shrink-0">₱{fmt(o.amount)}</span>
                <button type="button" onClick={() => dismiss(o.monthKey)} className="text-[10px] font-bold text-slate-400 hover:text-white underline underline-offset-2 shrink-0">
                  Ignore
                </button>
              </div>
            ))}
            <div className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs ${bill.isPaid ? 'bg-emerald-500/5 border-emerald-400/10 opacity-70' : 'bg-slate-950/60 border-white/5'}`}>
              <label className={`flex items-center gap-2 flex-1 min-w-0 ${bill.isPaid ? '' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  disabled={bill.isPaid}
                  checked={includeCurrent && !bill.isPaid}
                  onChange={() => {
                    setError('');
                    setIncludeCurrent((v) => !v);
                  }}
                  className="accent-emerald-400"
                />
                <CalendarClock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="font-bold text-white truncate">
                  {currentMonthKey ? formatMonthKey(currentMonthKey) : 'Ngayong buwan'} (ngayong buwan)
                </span>
              </label>
              <span className="font-bold text-amber-200 shrink-0">{bill.isPaid ? 'PAID' : `₱${fmt(bill.estimatedAmount)}`}</span>
            </div>
          </fieldset>

          {error && (
            <div role="alert" className="text-xs font-bold text-rose-100 bg-rose-500/15 border border-rose-400/40 rounded-xl px-3 py-2.5 leading-snug">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={proceed}
            disabled={Boolean(plan.error)}
            className="w-full py-3.5 rounded-2xl font-extrabold shadow-lg transition active:scale-[0.98] bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {plan.error ? 'Pumili ng babayaran' : `Magpatuloy • ₱${fmt(plan.amount)}`}
          </button>
          <p className="text-[10px] text-slate-500 leading-snug">
            Makikita mo pa ang halaga at wallet sa susunod na screen bago i-save. Ang bayad ay ibabawas sa Unallocated Pool.
          </p>
        </div>
      </div>
    </div>
  );
}
