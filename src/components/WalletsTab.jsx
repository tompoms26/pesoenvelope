import React, { useState } from 'react';
import { Plus, Wifi, CreditCard, Sparkles, Pencil, Trash2, Check, X, AlertTriangle } from 'lucide-react';
import { fmt, WALLET_TYPES, MAX_WALLET_NAME, walletRemovalInfo } from '../logic';
import { numericInputProps } from './numericInput';

const typeLabel = (type) => WALLET_TYPES.find((t) => t.id === type)?.label || 'Card';

// Neutral ang card: walang fixed role / purpose label at walang manual Adjust.
// Ang balance ay galing lang sa initial balance at sa mga aktwal na transactions.
function PhysicalBankCard({ wallet, isEditing, onEdit, onRemove }) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl p-3.5 bg-gradient-to-br ${
        wallet.gradient || 'from-slate-700 via-slate-800 to-slate-950'
      } border shadow-xl transition ${isEditing ? 'border-cyan-300 ring-2 ring-cyan-300/60' : 'border-white/20'}`}
    >
      <div className="pointer-events-none absolute -right-8 -top-8 w-24 h-24 rounded-full bg-white/15 blur-xl" />
      <div className="pointer-events-none absolute -left-8 -bottom-8 w-24 h-24 rounded-full bg-black/25 blur-lg" />

      <div className="relative z-10 flex flex-col justify-between min-h-[118px]">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5">
            <div className="w-7 h-5 rounded-[4px] bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-600 border border-amber-100/50 shadow-inner flex items-center justify-center">
              <div className="w-4 h-3 border border-amber-900/40 rounded-[1px]" />
            </div>
            <Wifi className="w-3.5 h-3.5 text-white/75 rotate-90" />
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onEdit}
              title="Edit card"
              aria-label={`Edit ${wallet.name}`}
              className="p-1.5 rounded-lg bg-black/25 hover:bg-black/45 text-white/90 transition"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onRemove}
              title="Remove card"
              aria-label={`Remove ${wallet.name}`}
              className="p-1.5 rounded-lg bg-black/25 hover:bg-rose-600/70 text-white/90 transition"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="mt-2.5">
          <div className="text-xs font-black tracking-wide text-white truncate">{wallet.name}</div>
          <div className="text-[10px] font-mono tracking-wider text-white/75 mt-0.5">
            {wallet.last4 === 'CASH' ? 'CASH' : wallet.last4 ? `•••• ${wallet.last4}` : typeLabel(wallet.type)}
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

const inputCls =
  'w-full p-2.5 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400';

export default function WalletsTab({ wallets, transactions = [], onAddWallet, onUpdateWallet, onRemoveWallet }) {
  const [error, setError] = useState('');

  // Add
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('bank');
  const [newLast4, setNewLast4] = useState('');
  const [newBalance, setNewBalance] = useState('');

  // Edit
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState('bank');
  const [editLast4, setEditLast4] = useState('');

  const totalBalance = wallets.reduce((sum, w) => sum + w.balance, 0);
  const editingWallet = wallets.find((w) => w.id === editingId) || null;

  const handleAdd = (e) => {
    e.preventDefault();
    const err = onAddWallet({
      name: newName,
      type: newType,
      last4: newLast4,
      balance: Math.max(0, parseFloat(newBalance) || 0),
    });
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setNewName('');
    setNewLast4('');
    setNewBalance('');
  };

  const startEdit = (w) => {
    setEditingId(w.id);
    setEditName(w.name);
    setEditType(w.type || 'bank');
    setEditLast4(w.last4 === 'CASH' ? '' : w.last4 || '');
    setError('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setError('');
  };

  const saveEdit = (e) => {
    e.preventDefault();
    const err = onUpdateWallet(editingId, { name: editName, type: editType, last4: editLast4 });
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setEditingId(null);
  };

  const handleRemove = (w) => {
    const info = walletRemovalInfo({ wallets, transactions }, w.id);
    // Guard: may balance pa o huling card (hindi pwedeng i-remove)
    if (info.isLast) {
      setError('Kailangan ng kahit isang card. Magdagdag muna ng bago bago i-remove ito.');
      return;
    }
    if (Math.abs(info.balance) > 0.005) {
      setError(`May ₱${fmt(info.balance)} pang balance ang ${w.name}. I-transfer muna sa ibang card bago i-remove.`);
      return;
    }
    // Warning: may history pa
    const msg =
      info.txCount > 0
        ? `I-remove ang "${w.name}"?\n\nMay ${info.txCount} transaction sa history na gumamit sa card na ito. Mananatili ang mga iyon sa Recent Transactions, pero lalabas na "Card" na lang ang pangalan nito at hindi na ito mapipili sa bagong transaction.`
        : `I-remove ang "${w.name}"? Walang balance at walang history ang card na ito.`;
    if (!window.confirm(msg)) return;
    const err = onRemoveWallet(w.id);
    if (err) setError(err);
    else {
      setError('');
      if (editingId === w.id) setEditingId(null);
    }
  };

  return (
    <div className="space-y-5 pb-28">
      <div className="rounded-3xl p-5 bg-gradient-to-br from-cyan-500/20 via-slate-900 to-emerald-950 border border-cyan-400/25 shadow-xl">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
          Total Across All Cards & Wallets
        </div>
        <div className="text-3xl font-black text-white mt-1">₱{totalBalance.toLocaleString()}</div>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <CreditCard className="w-4 h-4 text-emerald-400" /> My Cards & Wallets ({wallets.length})
          </h2>
          <span className="text-[10px] font-bold uppercase text-slate-400">2 per row</span>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 text-xs font-bold text-rose-100 bg-rose-500/15 border border-rose-400/40 rounded-xl px-3 py-2.5 leading-snug"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-px text-rose-300" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          {wallets.map((w) => (
            <PhysicalBankCard
              key={w.id}
              wallet={w}
              isEditing={editingId === w.id}
              onEdit={() => startEdit(w)}
              onRemove={() => handleRemove(w)}
            />
          ))}
        </div>
      </div>

      {editingWallet && (
        <form
          onSubmit={saveEdit}
          className="glass-card p-4 rounded-2xl border border-cyan-300/40 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="text-xs font-extrabold text-cyan-200 flex items-center gap-1.5">
              <Pencil className="w-3.5 h-3.5" /> Edit Card
            </div>
            <button
              type="button"
              onClick={cancelEdit}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition"
              aria-label="Cancel edit"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            autoFocus
            maxLength={MAX_WALLET_NAME}
            placeholder="Card / Bank name"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            className={inputCls}
          />
          <div className="grid grid-cols-2 gap-2">
            <select value={editType} onChange={(e) => setEditType(e.target.value)} className={inputCls}>
              {WALLET_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="Last 4 digits (optional)"
              value={editType === 'cash' ? '' : editLast4}
              disabled={editType === 'cash'}
              onChange={(e) => setEditLast4(e.target.value.replace(/\D/g, ''))}
              onFocus={(e) => e.currentTarget.select()}
              className={`${inputCls} disabled:opacity-40`}
            />
          </div>
          <p className="text-[10px] text-slate-400 leading-snug">
            Ang balance ay galing lang sa initial balance at sa mga transaction (income, expense, transfer), kaya hindi ito
            mano-manong binabago.
          </p>
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 py-2.5 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
            >
              <Check className="w-4 h-4 stroke-[2.5]" /> Save
            </button>
            <button
              type="button"
              onClick={cancelEdit}
              className="px-4 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 font-bold text-xs rounded-xl transition"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <form onSubmit={handleAdd} className="glass-card p-4 rounded-2xl border border-white/10 space-y-2.5">
        <div className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> Add Card / Wallet
        </div>
        <p className="text-[10px] text-slate-400 leading-snug -mt-1">
          Idagdag lang ang mga card at wallet na aktwal mong ginagamit.
        </p>
        <input
          type="text"
          maxLength={MAX_WALLET_NAME}
          placeholder="Card / Bank name (hal. GCash, BDO)"
          value={newName}
          onChange={(e) => {
            setNewName(e.target.value);
            setError('');
          }}
          className={inputCls}
        />
        <div className="grid grid-cols-2 gap-2">
          <select value={newType} onChange={(e) => setNewType(e.target.value)} className={inputCls}>
            {WALLET_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            placeholder="Last 4 (optional)"
            value={newType === 'cash' ? '' : newLast4}
            disabled={newType === 'cash'}
            onChange={(e) => setNewLast4(e.target.value.replace(/\D/g, ''))}
            className={`${inputCls} disabled:opacity-40`}
          />
        </div>
        <div className="flex gap-2">
          <input
            type="number"
            placeholder="Initial Balance ₱"
            min="0"
            value={newBalance}
            inputMode="decimal"
            {...numericInputProps}
            onChange={(e) => setNewBalance(e.target.value)}
            className={`flex-1 ${inputCls}`}
          />
          <button
            type="submit"
            className="px-4 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1 transition active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" /> Add Card
          </button>
        </div>
      </form>
    </div>
  );
}
