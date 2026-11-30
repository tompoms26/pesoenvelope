import React, { useState } from 'react';
import { PieChart, TrendingUp, TrendingDown } from 'lucide-react';
import { fmt, monthKeyOf, envSpent, getCurrentMonthKey } from '../logic';

export default function ReportsTab({ envelopes, transactions, currentMonthKey, cycleStatus }) {
  // 'all' = Week 1 + Week 2 ng kasalukuyang cycle
  const [view, setView] = useState('all');

  const monthKey = currentMonthKey || getCurrentMonthKey();
  const monthTx = transactions.filter((t) => monthKeyOf(t.date) === monthKey);

  const totalIncome = monthTx
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpenses = monthTx
    .filter((t) => t.type === 'expense' || t.type === 'bill' || t.type === 'debt')
    .reduce((sum, t) => sum + t.amount, 0);

  const spentFor = (env) =>
    view === 'all' ? envSpent(env, 1) + envSpent(env, 2) : envSpent(env, view);

  const totalSpent = envelopes.reduce((sum, e) => sum + spentFor(e), 0);

  const barColors = [
    'bg-emerald-400',
    'bg-cyan-400',
    'bg-amber-400',
    'bg-violet-400',
    'bg-rose-400',
  ];

  const tabs = [
    { id: 'all', label: 'Cycle' },
    { id: 1, label: 'Week 1' },
    { id: 2, label: 'Week 2' },
  ];

  return (
    <div className="space-y-4 pb-28">
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-card p-4 rounded-2xl border border-emerald-500/20">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 mb-1">
            <TrendingUp className="w-4 h-4" /> Monthly Income
          </div>
          <div className="text-xl font-black text-white">₱{fmt(totalIncome)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">{monthKey}</div>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-rose-500/20">
          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-400 mb-1">
            <TrendingDown className="w-4 h-4" /> Monthly Expenses
          </div>
          <div className="text-xl font-black text-white">₱{fmt(totalExpenses)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">{monthKey}</div>
        </div>
      </div>

      <div className="glass-card p-5 rounded-2xl border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <PieChart className="w-4 h-4 text-emerald-400" /> Envelope Breakdown
          </h3>
          <span className="text-xs font-bold text-slate-400">₱{fmt(totalSpent)}</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-900/90 border border-white/5 rounded-xl">
          {tabs.map((t) => (
            <button
              key={String(t.id)}
              onClick={() => setView(t.id)}
              className={`py-1.5 text-[11px] font-extrabold rounded-lg transition ${
                view === t.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {cycleStatus?.phase === 'ended' && (
          <p className="text-[10px] text-slate-500 -mt-2">Cycle Ended. Ito ang final na gastos ng huling cycle.</p>
        )}

        <div className="w-full h-4 bg-slate-900 rounded-full overflow-hidden flex p-0.5 border border-white/5">
          {envelopes.map((env, idx) => {
            const pct = totalSpent > 0 ? (spentFor(env) / totalSpent) * 100 : 0;
            if (pct <= 0) return null;
            return (
              <div
                key={env.id}
                className={`${barColors[idx % barColors.length]} h-full first:rounded-l-full last:rounded-r-full`}
                style={{ width: `${pct}%` }}
                title={`${env.name}: ₱${fmt(spentFor(env))}`}
              />
            );
          })}
        </div>

        <div className="space-y-2.5 pt-2">
          {envelopes.map((env, idx) => {
            const spent = spentFor(env);
            const pct = totalSpent > 0 ? Math.round((spent / totalSpent) * 100) : 0;
            return (
              <div key={env.id} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className={`w-3 h-3 rounded-full ${barColors[idx % barColors.length]}`} />
                  <span className="font-bold text-slate-200">{env.name}</span>
                </div>
                <div className="font-semibold text-slate-400">
                  ₱{fmt(spent)} ({pct}%)
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
