import React, { useState } from 'react';
import {
  Plus,
  PiggyBank,
  Wifi,
  CreditCard,
  Sparkles,
  Layers,
} from 'lucide-react';
import { numericInputProps } from './numericInput';

// Neutral ang card: walang fixed role / purpose label at walang manual Adjust.
// Ang balance ay galing lang sa initial balance at sa mga aktwal na transactions.
function PhysicalBankCard({ wallet }) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl p-3.5 bg-gradient-to-br ${
        wallet.gradient || 'from-slate-700 via-slate-800 to-slate-950'
      } border border-white/20 shadow-xl transition transform hover:-translate-y-0.5`}
    >
      <div className="pointer-events-none absolute -right-8 -top-8 w-24 h-24 rounded-full bg-white/15 blur-xl" />
      <div className="pointer-events-none absolute -left-8 -bottom-8 w-24 h-24 rounded-full bg-black/25 blur-lg" />

      <div className="relative z-10 flex flex-col justify-between min-h-[118px]">
        <div className="flex items-center gap-1.5">
          <div className="w-7 h-5 rounded-[4px] bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-600 border border-amber-100/50 shadow-inner flex items-center justify-center">
            <div className="w-4 h-3 border border-amber-900/40 rounded-[1px]" />
          </div>
          <Wifi className="w-3.5 h-3.5 text-white/75 rotate-90" />
        </div>

        <div className="mt-2.5">
          <div className="text-xs font-black tracking-wide text-white truncate">{wallet.name}</div>
          <div className="text-[10px] font-mono tracking-wider text-white/75 mt-0.5">
            {wallet.last4 === 'CASH' ? 'CASH' : `•••• ${wallet.last4}`}
          </div>
        </div>

        <div className="mt-2.5 pt-2 border-t border-white/15">
          <div className="text-[9px] font-bold uppercase tracking-wider text-white/70">Balance</div>
          <div className="text-base font-black tracking-tight text-white truncate">
            ₱{wallet.balance.toLocaleString()}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WalletsTab({
  wallets,
  totalSavings,
  onAddWallet,
  onOpenSavingsModal,
}) {
  const [newName, setNewName] = useState('');
  const [newBalance, setNewBalance] = useState('');

  const totalBalance = wallets.reduce((sum, w) => sum + w.balance, 0);
  const coreCards = wallets.filter((w) => !w.isExtra);
  const extraCards = wallets.filter((w) => w.isExtra);

  const handleAdd = (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onAddWallet(newName.trim(), Math.max(0, parseFloat(newBalance) || 0));
    setNewName('');
    setNewBalance('');
  };

  return (
    <div className="space-y-5 pb-28">
      <div className="rounded-3xl p-5 bg-gradient-to-br from-cyan-500/20 via-slate-900 to-emerald-950 border border-cyan-400/25 shadow-xl">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
          Total Across All Cards & Wallets
        </div>
        <div className="text-3xl font-black text-white mt-1">₱{totalBalance.toLocaleString()}</div>
      </div>

      <div className="rounded-2xl p-4 bg-gradient-to-r from-amber-400/15 to-orange-500/10 border border-amber-300/30 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-amber-400/20 text-amber-300">
            <PiggyBank className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-extrabold uppercase text-amber-300">Total Savings</div>
            <div className="text-xl font-black text-white">₱{totalSavings.toLocaleString()}</div>
          </div>
        </div>
        <button
          onClick={onOpenSavingsModal}
          className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold transition active:scale-95"
        >
          + / − Savings
        </button>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <CreditCard className="w-4 h-4 text-emerald-400" /> Main Cards & Wallets ({coreCards.length})
          </h2>
          <span className="text-[10px] font-bold uppercase text-slate-400">2 per row</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {coreCards.map((w) => (
            <PhysicalBankCard key={w.id} wallet={w} />
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-cyan-400" /> Extra Cards ({extraCards.length})
          </h2>
          <span className="text-[10px] font-bold uppercase text-slate-400">2 per row</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {extraCards.map((w) => (
            <PhysicalBankCard key={w.id} wallet={w} />
          ))}
        </div>
      </div>

      <form
        onSubmit={handleAdd}
        className="glass-card p-4 rounded-2xl border border-white/10 space-y-2.5"
      >
        <div className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> Add Another Card / Wallet
        </div>
        <input
          type="text"
          placeholder="Card / Bank name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className="w-full p-2.5 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
        />
        <div className="flex gap-2">
          <input
            type="number"
            placeholder="Initial Balance ₱"
            min="0"
            value={newBalance}
            inputMode="decimal"
            {...numericInputProps}
            onChange={(e) => setNewBalance(e.target.value)}
            className="flex-1 p-2.5 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="px-4 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1 transition"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" /> Add Card
          </button>
        </div>
      </form>
    </div>
  );
}