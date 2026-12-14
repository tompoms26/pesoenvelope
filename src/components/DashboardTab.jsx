import React, { useState } from 'react';
import {
  Wallet,
  PiggyBank,
  CalendarDays,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  CalendarClock,
  Landmark,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Sparkles,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  fmt,
  ordinal,
  monthKeyOf,
  displayWeek as getDisplayWeek,
  weekTotals,
  cycleLabel,
  daysBeforePayday,
  formatDateKey,
  billDueSummary,
  overdueSummary,
  formatMonthKey,
} from '../logic';
import PaydayModal from './PaydayModal';

export default function DashboardTab({
  envelopes,
  bills,
  debts,
  wallets,
  transactions,
  unallocatedPool = 0,
  paydayDays = [],
  todayKey,
  currentMonthKey,
  cycleStatus,
  onSetPaydayDays,
  onPayBill,
  onPayDebt,
  onGoToEnvelopes,
  onEditTransaction,
  onDeleteTransaction,
}) {
  const [showAllTx, setShowAllTx] = useState(false);
  const [isPaydayOpen, setIsPaydayOpen] = useState(false);

  // Countdown: nakadepende lang sa naka-set na payday day(s) at sa petsa ngayon (hindi sa income)
  const payday = daysBeforePayday(paydayDays, todayKey);

  // Ipinapakita ang aktibong week ng cycle (Week 2 pa rin kapag Cycle Ended, hanggang may bagong Start)
  const displayWeek = getDisplayWeek(cycleStatus);
  // Ang Buffer ay hindi kasama dito (rollover fund). Kasama ang overspend na sinalo na ng Buffer.
  const { limit: totalDailyLimit, left: totalRemainingBudget } = weekTotals(envelopes, displayWeek);

  const totalCashInWallets = wallets.reduce((sum, w) => sum + w.balance, 0);

  // Local-time na buwan (hindi UTC), kaya tama kahit madaling-araw ng 1st sa PH
  const currentMonthTx = transactions.filter((t) => monthKeyOf(t.date) === currentMonthKey);

  const monthlyIncome = currentMonthTx
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const monthlyExpenses = currentMonthTx
    .filter((t) => t.type === 'expense' || t.type === 'bill' || t.type === 'debt')
    .reduce((sum, t) => sum + t.amount, 0);

  // Bills na may kailangang bayaran: hindi pa bayad ngayong buwan O may delay mula sa nakaraang buwan
  const unpaidBills = bills.filter((b) => billDueSummary(b).needsPayment);
  const lateSummary = overdueSummary(bills);
  const activeDebts = debts.filter((d) => d.remainingAmount > 0);

  const getWalletName = (id) => wallets.find((w) => w.id === id)?.name || 'Card';
  const getEnvelopeName = (id) => envelopes.find((e) => e.id === id)?.name || 'Deleted envelope';

  const remPercent = Math.min(
    100,
    Math.max(0, (totalRemainingBudget / (totalDailyLimit || 1)) * 100)
  );

  const visibleTransactions = showAllTx ? transactions : transactions.slice(0, 8);

  return (
    <div className="space-y-5 pb-28">
      {/* 1. HERO CARD */}
      <div className="relative overflow-hidden rounded-3xl p-5 bg-gradient-to-br from-emerald-500/20 via-slate-900 to-indigo-950 border border-emerald-400/25 shadow-2xl">
        <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-emerald-400/20 blur-2xl animate-floatSlow" />
        <div className="absolute -left-10 -bottom-10 w-36 h-36 rounded-full bg-cyan-400/15 blur-2xl" />

        <div className="relative z-10">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
              Week {displayWeek} Remaining Budget
            </span>
            <span className="inline-flex items-center gap-1 bg-white/10 border border-white/10 text-emerald-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold">
              <Sparkles className="w-3 h-3 text-amber-300" /> Unallocated: ₱{fmt(unallocatedPool)}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 my-1">
            <div className="flex items-baseline gap-2">
              <h1
                className={`text-4xl font-black tracking-tight ${
                  totalRemainingBudget < 0 ? 'text-rose-400' : 'text-white'
                }`}
              >
                ₱{fmt(totalRemainingBudget)}
              </h1>
              <span className="text-xs text-slate-400 font-semibold">
                / ₱{fmt(totalDailyLimit)}
              </span>
            </div>

            <button
              onClick={onGoToEnvelopes}
              className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200 underline underline-offset-4"
            >
              Envelopes →
            </button>
          </div>

          <div className="text-[11px] font-semibold text-slate-400 mt-1">
            {cycleLabel(cycleStatus)}
            {cycleStatus.phase === 'idle' && ' • Start Week 1 sa Envelopes'}
          </div>

          <div className="w-full h-2.5 bg-slate-950/70 rounded-full overflow-hidden mt-3 mb-4 p-0.5 border border-white/5">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                totalRemainingBudget < 0
                  ? 'bg-gradient-to-r from-rose-500 to-orange-400'
                  : 'bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400'
              }`}
              style={{ width: `${remPercent}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-white/10">
            <div className="bg-slate-950/60 border border-white/10 rounded-2xl p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                <Wallet className="w-3 h-3 text-cyan-400" /> Wallets Total
              </div>
              <div className="text-base font-extrabold text-white mt-0.5">
                ₱{totalCashInWallets.toLocaleString()}
              </div>
            </div>

            <div className="bg-gradient-to-br from-sky-400/15 to-indigo-500/10 border border-sky-300/25 rounded-2xl p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase text-sky-300 flex items-center gap-1 whitespace-nowrap">
                  <CalendarDays className="w-3 h-3 shrink-0" /> Days Before Payday
                </div>
                {payday ? (
                  <>
                    <div className="text-base font-extrabold text-sky-100 mt-0.5">
                      {payday.days === 0 ? 'Payday today!' : `${payday.days} ${payday.days === 1 ? 'day' : 'days'}`}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">Next: {formatDateKey(payday.date)}</div>
                  </>
                ) : (
                  <>
                    <div className="text-base font-extrabold text-slate-300 mt-0.5">Not set</div>
                    <div className="text-[10px] text-slate-400 truncate">I-set ang payday</div>
                  </>
                )}
              </div>
              <button
                onClick={() => setIsPaydayOpen(true)}
                title="Set Payday"
                className="px-3 py-1.5 rounded-xl bg-sky-400 text-slate-950 hover:bg-sky-300 transition shadow-md active:scale-95 text-[11px] font-extrabold shrink-0"
              >
                Set
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. MONTHLY INCOME & EXPENSES */}
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-card border border-emerald-500/20 rounded-2xl p-3.5 shadow-lg">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-400 mb-1">
            <span>MONTHLY INCOME</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="text-xl font-black text-white">+₱{monthlyIncome.toLocaleString()}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">{currentMonthKey} total</div>
        </div>

        <div className="glass-card border border-rose-500/20 rounded-2xl p-3.5 shadow-lg">
          <div className="flex items-center justify-between text-[11px] font-bold text-rose-400 mb-1">
            <span>MONTHLY EXPENSES</span>
            <TrendingDown className="w-4 h-4" />
          </div>
          <div className="text-xl font-black text-white">-₱{monthlyExpenses.toLocaleString()}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Spend + Bills + Debts</div>
        </div>
      </div>

      {/* 3. UPCOMING MONTHLY BILLS */}
      <div>
        <div className="flex items-center justify-between mb-2.5 px-1">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-amber-400" />
            Upcoming Monthly Bills ({unpaidBills.length})
          </h2>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Auto-spawns next mo.
          </span>
        </div>

        {lateSummary.billCount > 0 && (
          <div
            role="alert"
            className="mb-2.5 flex items-start gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-3 py-2.5 text-[11px] leading-snug text-rose-100"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-px text-rose-300" />
            <span>
              <span className="font-extrabold">May delay na bills: ₱{lateSummary.total.toLocaleString()}</span> —{' '}
              {lateSummary.items.map((i) => `${i.name} (${i.months.length === 1 ? formatMonthKey(i.months[0]) : `${i.months.length} buwan`})`).join(', ')}
              . Hindi ito nagpapatong; bawat buwan ay hiwalay. Pindutin ang Pay Now para pumili.
            </span>
          </div>
        )}

        {unpaidBills.length === 0 ? (
          <div className="bg-emerald-500/10 border border-emerald-400/25 rounded-2xl p-4 text-center">
            <p className="text-xs font-bold text-emerald-300">
              All monthly bills paid! Babalik ulit next month.
            </p>
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {unpaidBills.map((bill) => {
              const due = billDueSummary(bill);
              return (
              <div
                key={bill.id}
                className="w-[calc((100%_-_1rem)/3)] min-w-[112px] glass-card border border-white/10 hover:border-amber-400/40 rounded-xl p-2.5 shadow-lg flex flex-col justify-between shrink-0 transition"
              >
                <div className="min-w-0">
                  <span className="inline-block text-[9px] font-extrabold text-amber-300 bg-amber-400/15 border border-amber-400/25 px-1.5 py-0.5 rounded-md mb-1.5 whitespace-nowrap">
                    Every {ordinal(bill.dueDay)}
                  </span>
                  <div className="text-xs font-bold text-white truncate">{bill.name}</div>
                  <div className="text-sm font-black text-amber-200 mt-0.5 truncate">
                    ~₱{due.total.toLocaleString()}
                  </div>
                  {due.hasOverdue ? (
                    <div className="text-[9px] font-bold text-rose-300 mt-0.5 leading-tight">
                      Delay: {due.overdue.length === 1 ? formatMonthKey(due.overdue[0].monthKey) : `${due.overdue.length} buwan`}
                      {due.currentDue > 0 ? ' + ngayon' : ''}
                    </div>
                  ) : (
                    <div className="text-[9px] text-slate-400 mt-0.5">Est. amount</div>
                  )}
                </div>

                <button
                  onClick={() => onPayBill(bill)}
                  className="mt-2 w-full py-1.5 bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 text-[11px] font-extrabold rounded-lg transition active:scale-95"
                >
                  Pay Now
                </button>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. DEBTS / HULUGAN */}
      <div>
        <div className="flex items-center justify-between mb-2.5 px-1">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <Landmark className="w-4 h-4 text-purple-400" />
            Debts / Hulugan ({activeDebts.length})
          </h2>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Custom amount
          </span>
        </div>

        {activeDebts.length === 0 ? (
          <div className="bg-purple-500/10 border border-purple-400/25 rounded-2xl p-4 text-center">
            <p className="text-xs font-bold text-purple-300">
              Wala nang remaining hulugan! Debt-free na.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeDebts.map((debt) => {
              const paidPct = Math.min(
                100,
                Math.max(0, ((debt.totalAmount - debt.remainingAmount) / (debt.totalAmount || 1)) * 100)
              );

              return (
                <div
                  key={debt.id}
                  className="glass-card border border-purple-400/20 rounded-2xl p-4 shadow-lg"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-extrabold text-white">{debt.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Remaining:{' '}
                        <span className="font-bold text-purple-300">
                          ₱{debt.remainingAmount.toLocaleString()}
                        </span>{' '}
                        of ₱{debt.totalAmount.toLocaleString()}
                      </div>
                    </div>

                    <button
                      onClick={() => onPayDebt(debt)}
                      className="px-3.5 py-2 rounded-xl bg-purple-500 hover:bg-purple-400 text-white text-xs font-extrabold shadow-md shadow-purple-500/25 transition active:scale-95 shrink-0"
                    >
                      Pay Now
                    </button>
                  </div>

                  <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden mt-3">
                    <div
                      className="h-full bg-gradient-to-r from-purple-400 to-fuchsia-400 rounded-full"
                      style={{ width: `${paidPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. RECENT TRANSACTIONS (EDITABLE & DELETABLE) */}
      <div>
        <div className="flex items-center justify-between mb-2.5 px-1">
          <h2 className="text-sm font-extrabold text-white">Recent Transactions</h2>
          {transactions.length > 8 && (
            <button
              onClick={() => setShowAllTx((prev) => !prev)}
              className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 hover:text-emerald-300"
            >
              {showAllTx ? 'Show Less' : `View All (${transactions.length})`}
            </button>
          )}
        </div>

        {transactions.length === 0 ? (
          <div className="glass-card rounded-2xl border border-white/10 p-6 text-center text-xs text-slate-400">
            Wala pang transactions. Tap + sa baba para mag-log.
          </div>
        ) : (
          <div className="glass-card rounded-2xl border border-white/10 divide-y divide-white/5 shadow-lg overflow-hidden">
            {visibleTransactions.map((tx) => {
              const isIncome = tx.type === 'income';
              const isTransfer = tx.type === 'transfer';
              // Lumang entry (wala nang Savings / Leftover feature): hindi na ma-edit, pero pwedeng i-delete
              const isSavings = tx.type === 'savings_add' || tx.type === 'savings_withdraw';
              const isLeftover = tx.type === 'leftover';
              const isLegacy = isSavings || isLeftover;

              return (
                <div
                  key={tx.id}
                  onClick={() => !isLegacy && onEditTransaction && onEditTransaction(tx)}
                  className={`p-3.5 flex items-center justify-between gap-2.5 hover:bg-white/[0.03] active:bg-white/[0.06] transition ${
                    isLegacy ? '' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`p-2 rounded-xl shrink-0 ${
                        isIncome || isLeftover
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : isTransfer
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : isSavings
                          ? 'bg-amber-400/15 text-amber-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {isLeftover ? (
                        <Sparkles className="w-4 h-4" />
                      ) : isIncome ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : isTransfer ? (
                        <ArrowLeftRight className="w-4 h-4" />
                      ) : isSavings ? (
                        <PiggyBank className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{tx.title}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {isLeftover
                          ? `Lumang Leftover entry → ${getWalletName(tx.walletId)} • i-delete para maibalik ang balance`
                          : isTransfer
                          ? `${getWalletName(tx.fromWalletId)} → ${getWalletName(tx.toWalletId)}${
                              tx.fee ? ` (+₱${tx.fee} fee)` : ''
                            }`
                          : isSavings
                          ? `Lumang Savings entry • ${getWalletName(tx.walletId)} • i-delete para maibalik ang balance`
                          : isIncome
                          ? `To ${getWalletName(tx.walletId)}`
                          : tx.type === 'bill'
                          ? `Monthly Bill • ${getWalletName(tx.walletId)}`
                          : tx.type === 'debt'
                          ? `Hulugan • ${getWalletName(tx.walletId)}`
                          : `${getEnvelopeName(tx.envelopeId)} • ${getWalletName(tx.walletId)}`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className={`text-sm font-black ${
                        isIncome || isLeftover
                          ? 'text-emerald-400'
                          : isTransfer
                          ? 'text-cyan-300'
                          : isSavings
                          ? 'text-amber-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {isIncome || isLeftover ? '+' : isTransfer ? '⇄ ' : isSavings ? '🐷 ' : '-'}₱
                      {tx.amount.toLocaleString()}
                    </div>

                    <div
                      className="flex items-center gap-1 pl-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isLegacy && (
                        <button
                          type="button"
                          onClick={() => onEditTransaction && onEditTransaction(tx)}
                          title="Edit Transaction"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white transition"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete "${tx.title}" (₱${tx.amount.toLocaleString()})?`)) {
                            onDeleteTransaction && onDeleteTransaction(tx.id);
                          }
                        }}
                        title="Delete Transaction"
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 hover:text-rose-200 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <PaydayModal
        isOpen={isPaydayOpen}
        onClose={() => setIsPaydayOpen(false)}
        paydayDays={paydayDays}
        onSave={onSetPaydayDays}
      />
    </div>
  );
}
