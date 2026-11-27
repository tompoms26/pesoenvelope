import React from 'react';
import { PieChart, TrendingUp, TrendingDown } from 'lucide-react';

export default function ReportsTab({ envelopes, transactions }) {
  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpenses = transactions
    .filter((t) => t.type === 'expense' || t.type === 'bill' || t.type === 'debt')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalWeeklySpent = envelopes.reduce((sum, e) => sum + e.spent, 0);

  const barColors = [
    'bg-emerald-400',
    'bg-cyan-400',
    'bg-amber-400',
    'bg-violet-400',
    'bg-rose-400',
  ];

  return (
    <div className="space-y-4 pb-28">
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-card p-4 rounded-2xl border border-emerald-500/20">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 mb-1">
            <TrendingUp className="w-4 h-4" /> Monthly Income
          </div>
          <div className="text-xl font-black text-white">₱{totalIncome.toLocaleString()}</div>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-rose-500/20">
          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-400 mb-1">
            <TrendingDown className="w-4 h-4" /> Monthly Expenses
          </div>
          <div className="text-xl font-black text-white">₱{totalExpenses.toLocaleString()}</div>
        </div>
      </div>

      <div className="glass-card p-5 rounded-2xl border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <PieChart className="w-4 h-4 text-emerald-400" /> Weekly Envelope Breakdown
          </h3>
          <span className="text-xs font-bold text-slate-400">₱{totalWeeklySpent.toLocaleString()}</span>
        </div>

        <div className="w-full h-4 bg-slate-900 rounded-full overflow-hidden flex p-0.5 border border-white/5">
          {envelopes.map((env, idx) => {
            const pct = totalWeeklySpent > 0 ? (env.spent / totalWeeklySpent) * 100 : 0;
            if (pct <= 0) return null;
            return (
              <div
                key={env.id}
                className={`${barColors[idx % barColors.length]} h-full first:rounded-l-full last:rounded-r-full`}
                style={{ width: `${pct}%` }}
                title={`${env.name}: ₱${env.spent}`}
              />
            );
          })}
        </div>

        <div className="space-y-2.5 pt-2">
          {envelopes.map((env, idx) => {
            const pct = totalWeeklySpent > 0 ? Math.round((env.spent / totalWeeklySpent) * 100) : 0;
            return (
              <div key={env.id} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className={`w-3 h-3 rounded-full ${barColors[idx % barColors.length]}`} />
                  <span className="font-bold text-slate-200">{env.name}</span>
                </div>
                <div className="font-semibold text-slate-400">
                  ₱{env.spent.toLocaleString()} ({pct}%)
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
