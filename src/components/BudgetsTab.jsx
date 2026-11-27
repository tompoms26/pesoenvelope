import React, { useState } from 'react';
import {
  Utensils,
  Bus,
  Briefcase,
  ShieldAlert,
  RefreshCw,
  Plus,
  Sparkles,
  Receipt,
  RotateCcw,
  LifeBuoy,
  Landmark,
} from 'lucide-react';

const ICON_MAP = {
  Utensils,
  Bus,
  Briefcase,
  ShieldAlert,
};

export default function BudgetsTab({
  envelopes,
  bills,
  debts,
  leftoverPool,
  weekStartDay,
  onChangeWeekStartDay,
  onTriggerWeeklyReset,
  onResetMonthlyBills,
  onCoverOverspend,
  onAddEnvelope,
  onUpdateEnvelopeLimit,
  onAddBill,
  onAddDebt,
}) {
  const [newEnvName, setNewEnvName] = useState('');
  const [newEnvLimit, setNewEnvLimit] = useState('');
  const [newBillName, setNewBillName] = useState('');
  const [newBillAmount, setNewBillAmount] = useState('');
  const [newBillDue, setNewBillDue] = useState('15');
  const [newDebtName, setNewDebtName] = useState('');
  const [newDebtTotal, setNewDebtTotal] = useState('');
  const [newDebtMonthly, setNewDebtMonthly] = useState('');

  const bufferEnvelope = envelopes.find((e) => e.isBuffer);
  const totalWeeklyLimit = envelopes.reduce((s, e) => s + e.limit, 0);
  const totalWeeklySpent = envelopes.reduce((s, e) => s + e.spent, 0);
  const totalWeeklyLeft = totalWeeklyLimit - totalWeeklySpent;

  const handleCreateEnvelope = (e) => {
    e.preventDefault();
    if (!newEnvName.trim() || !parseFloat(newEnvLimit)) return;
    onAddEnvelope(newEnvName.trim(), parseFloat(newEnvLimit));
    setNewEnvName('');
    setNewEnvLimit('');
  };

  const handleCreateBill = (e) => {
    e.preventDefault();
    if (!newBillName.trim() || !parseFloat(newBillAmount)) return;
    onAddBill(newBillName.trim(), parseFloat(newBillAmount), parseInt(newBillDue, 10) || 15);
    setNewBillName('');
    setNewBillAmount('');
  };

  const handleCreateDebt = (e) => {
    e.preventDefault();
    if (!newDebtName.trim() || !parseFloat(newDebtTotal)) return;
    const total = parseFloat(newDebtTotal);
    const monthly = parseFloat(newDebtMonthly) || Math.round(total / 6);
    onAddDebt(newDebtName.trim(), total, monthly);
    setNewDebtName('');
    setNewDebtTotal('');
    setNewDebtMonthly('');
  };

  return (
    <div className="space-y-6 pb-28">
      <div className="rounded-3xl p-5 bg-gradient-to-br from-violet-600/25 via-slate-900 to-emerald-950 border border-violet-400/25 shadow-xl">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-violet-300">
            Weekly Envelopes Hub
          </span>
          <span className="text-[11px] font-bold bg-emerald-400/15 text-emerald-300 px-2.5 py-0.5 rounded-full">
            Leftover Pool: ₱{leftoverPool.toLocaleString()}
          </span>
        </div>

        <div className="flex items-baseline gap-2 my-1">
          <div className="text-3xl font-black text-white">₱{totalWeeklyLeft.toLocaleString()}</div>
          <div className="text-xs text-slate-400">
            left of ₱{totalWeeklyLimit.toLocaleString()} weekly budget
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/10 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400">Week starts:</span>
            <select
              value={weekStartDay}
              onChange={(e) => onChangeWeekStartDay(e.target.value)}
              className="text-xs font-bold bg-slate-950 border border-white/15 px-2.5 py-1 rounded-lg text-white"
            >
              <option value="Monday">Monday</option>
              <option value="Friday">Friday</option>
              <option value="Saturday">Saturday</option>
              <option value="Sunday">Sunday</option>
            </select>
          </div>

          <button
            onClick={onTriggerWeeklyReset}
            className="px-3 py-1.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-extrabold rounded-xl flex items-center gap-1.5 transition active:scale-95"
          >
            <RefreshCw className="w-3 h-3" /> New Week Sweep
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-emerald-400" /> Daily Envelopes (This Week)
          </h2>
          <span className="text-[10px] font-bold text-slate-400 uppercase">Set limit anytime</span>
        </div>

        {envelopes.map((env) => {
          const IconComponent = ICON_MAP[env.icon] || Utensils;
          const remaining = env.limit - env.spent;
          const isOver = remaining < 0;
          const pct = Math.min(100, (env.spent / (env.limit || 1)) * 100);
          const bufferAvailable = bufferEnvelope ? bufferEnvelope.limit - bufferEnvelope.spent : 0;

          return (
            <div
              key={env.id}
              className={`glass-card p-3.5 rounded-2xl border transition ${
                isOver ? 'border-rose-400/50 bg-rose-950/20' : 'border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`p-2 rounded-xl ${
                      env.isBuffer
                        ? 'bg-violet-500/20 text-violet-300'
                        : isOver
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    <IconComponent className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                      {env.name}
                      {env.isBuffer && (
                        <span className="text-[9px] font-extrabold uppercase bg-violet-500/20 text-violet-300 px-1.5 py-0.5 rounded">
                          Buffer
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Spent ₱{env.spent.toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="text-right mr-1">
                    <div
                      className={`text-sm font-black ${
                        isOver ? 'text-rose-400' : 'text-emerald-300'
                      }`}
                    >
                      {isOver ? `-₱${Math.abs(remaining).toLocaleString()}` : `₱${remaining.toLocaleString()}`}
                    </div>
                    <div className="text-[10px] text-slate-400">{isOver ? 'over' : 'left'}</div>
                  </div>

                  <div className="flex items-center bg-slate-950/80 border border-white/10 rounded-xl px-2 py-1">
                    <span className="text-[11px] text-slate-400 mr-0.5">₱</span>
                    <input
                      type="number"
                      value={env.limit}
                      onChange={(e) => onUpdateEnvelopeLimit(env.id, parseFloat(e.target.value) || 0)}
                      className="w-16 bg-transparent text-right text-xs font-extrabold text-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    isOver
                      ? 'bg-rose-500'
                      : pct > 80
                      ? 'bg-amber-400'
                      : env.isBuffer
                      ? 'bg-violet-400'
                      : 'bg-emerald-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              {isOver && !env.isBuffer && bufferAvailable >= Math.abs(remaining) && (
                <button
                  onClick={() => onCoverOverspend(env.id, Math.abs(remaining))}
                  className="mt-2.5 w-full py-1.5 px-3 bg-violet-500 hover:bg-violet-400 text-white text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 transition"
                >
                  <LifeBuoy className="w-3.5 h-3.5" />
                  Cover ₱{Math.abs(remaining).toLocaleString()} from Buffer Envelope
                </button>
              )}
            </div>
          );
        })}

        <form onSubmit={handleCreateEnvelope} className="flex gap-2 pt-1">
          <input
            type="text"
            placeholder="New envelope (e.g. Tithes / Grab)"
            value={newEnvName}
            onChange={(e) => setNewEnvName(e.target.value)}
            className="flex-1 p-2.5 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <input
            type="number"
            placeholder="Weekly ₱"
            value={newEnvLimit}
            onChange={(e) => setNewEnvLimit(e.target.value)}
            className="w-24 p-2.5 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="px-3.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold rounded-xl transition"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </div>

      <div className="glass-card p-4 rounded-2xl border border-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <Receipt className="w-4 h-4 text-amber-400" /> Monthly Bills Setup
          </h3>
          <button
            onClick={onResetMonthlyBills}
            className="text-[11px] font-bold text-amber-300 bg-amber-400/15 hover:bg-amber-400/25 px-2.5 py-1 rounded-lg flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" /> Restore Month
          </button>
        </div>

        <div className="space-y-1.5">
          {bills.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between p-2.5 bg-slate-950/60 rounded-xl text-xs border border-white/5"
            >
              <div>
                <span className="font-bold text-white">{b.name}</span>
                <span className="text-slate-400 ml-2">Due {b.dueDay}th</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-amber-200">~₱{b.estimatedAmount.toLocaleString()}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    b.isPaid
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-400/20 text-amber-300'
                  }`}
                >
                  {b.isPaid ? 'PAID' : 'UNPAID'}
                </span>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateBill} className="grid grid-cols-[1fr_76px_54px_auto] gap-1.5 pt-1">
          <input
            type="text"
            placeholder="Bill name"
            value={newBillName}
            onChange={(e) => setNewBillName(e.target.value)}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <input
            type="number"
            placeholder="Est. ₱"
            value={newBillAmount}
            onChange={(e) => setNewBillAmount(e.target.value)}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <input
            type="number"
            min="1"
            max="31"
            placeholder="Day"
            value={newBillDue}
            onChange={(e) => setNewBillDue(e.target.value)}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="p-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl font-bold"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </div>

      <div className="glass-card p-4 rounded-2xl border border-white/10 space-y-3">
        <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
          <Landmark className="w-4 h-4 text-purple-400" /> Debts / Hulugan Setup
        </h3>

        <div className="space-y-1.5">
          {debts.map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between p-2.5 bg-slate-950/60 rounded-xl text-xs border border-white/5"
            >
              <span className="font-bold text-white">{d.name}</span>
              <span className="font-bold text-purple-300">
                ₱{d.remainingAmount.toLocaleString()} left
              </span>
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateDebt} className="grid grid-cols-[1fr_76px_76px_auto] gap-1.5 pt-1">
          <input
            type="text"
            placeholder="Hulugan name"
            value={newDebtName}
            onChange={(e) => setNewDebtName(e.target.value)}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <input
            type="number"
            placeholder="Total ₱"
            value={newDebtTotal}
            onChange={(e) => setNewDebtTotal(e.target.value)}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <input
            type="number"
            placeholder="Hulog/mo"
            value={newDebtMonthly}
            onChange={(e) => setNewDebtMonthly(e.target.value)}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="p-2 bg-purple-500 hover:bg-purple-400 text-white rounded-xl font-bold"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
