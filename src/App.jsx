import React, { useState, useEffect } from 'react';
import {
  Home,
  Layers,
  Plus,
  Wallet,
  BarChart3,
  Cloud,
  CloudOff,
  RotateCcw,
} from 'lucide-react';
import { signInWithPopup, onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from './firebase';
import { INITIAL_DATA } from './initialData';

import DashboardTab from './components/DashboardTab';
import BudgetsTab from './components/BudgetsTab';
import WalletsTab from './components/WalletsTab';
import ReportsTab from './components/ReportsTab';
import QuickAddModal from './components/QuickAddModal';

const STORAGE_KEY = 'peso_envelope_data_v3';

const getCurrentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const createFreshState = () => ({
  ...INITIAL_DATA,
  currentMonthKey: getCurrentMonthKey(),
});

// Reverses (-1) or applies (+1) a transaction's effect on balances, envelopes, bills, debts, and savings
function applyTransactionEffect(state, tx, direction = 1) {
  let updatedWallets = [...state.wallets];
  let updatedEnvelopes = [...state.envelopes];
  let updatedBills = [...state.bills];
  let updatedDebts = [...state.debts];
  let updatedSavings = state.totalSavings || 0;

  if (tx.type === 'expense') {
    updatedWallets = updatedWallets.map((w) =>
      w.id === tx.walletId ? { ...w, balance: w.balance - direction * tx.amount } : w
    );
    updatedEnvelopes = updatedEnvelopes.map((e) =>
      e.id === tx.envelopeId ? { ...e, spent: Math.max(0, e.spent + direction * tx.amount) } : e
    );
  } else if (tx.type === 'income') {
    updatedWallets = updatedWallets.map((w) =>
      w.id === tx.walletId ? { ...w, balance: w.balance + direction * tx.amount } : w
    );
  } else if (tx.type === 'transfer') {
    const totalDeduction = tx.amount + (tx.fee || 0);
    updatedWallets = updatedWallets.map((w) => {
      if (w.id === tx.fromWalletId) return { ...w, balance: w.balance - direction * totalDeduction };
      if (w.id === tx.toWalletId) return { ...w, balance: w.balance + direction * tx.amount };
      return w;
    });
  } else if (tx.type === 'savings_add') {
    updatedWallets = updatedWallets.map((w) =>
      w.id === tx.walletId ? { ...w, balance: w.balance - direction * tx.amount } : w
    );
    updatedSavings = Math.max(0, updatedSavings + direction * tx.amount);
  } else if (tx.type === 'savings_withdraw') {
    updatedWallets = updatedWallets.map((w) =>
      w.id === tx.walletId ? { ...w, balance: w.balance + direction * tx.amount } : w
    );
    updatedSavings = Math.max(0, updatedSavings - direction * tx.amount);
  } else if (tx.type === 'bill') {
    updatedWallets = updatedWallets.map((w) =>
      w.id === tx.walletId ? { ...w, balance: w.balance - direction * tx.amount } : w
    );
    updatedBills = updatedBills.map((b) =>
      b.id === tx.billId ? { ...b, isPaid: direction === 1 } : b
    );
  } else if (tx.type === 'debt') {
    updatedWallets = updatedWallets.map((w) =>
      w.id === tx.walletId ? { ...w, balance: w.balance - direction * tx.amount } : w
    );
    updatedDebts = updatedDebts.map((d) =>
      d.id === tx.debtId
        ? { ...d, remainingAmount: Math.max(0, d.remainingAmount - direction * tx.amount) }
        : d
    );
  }

  return {
    ...state,
    totalSavings: updatedSavings,
    wallets: updatedWallets,
    envelopes: updatedEnvelopes,
    bills: updatedBills,
    debts: updatedDebts,
  };
}

// Auto-spawns recurring monthly bills when calendar enters a new YYYY-MM
function checkMonthlyRollover(rawState) {
  const activeMonthKey = getCurrentMonthKey();
  const merged = { ...INITIAL_DATA, ...rawState };

  if (!merged.currentMonthKey) {
    return {
      state: { ...merged, currentMonthKey: activeMonthKey },
      rolledOver: false,
    };
  }

  if (merged.currentMonthKey !== activeMonthKey) {
    return {
      state: {
        ...merged,
        currentMonthKey: activeMonthKey,
        bills: (merged.bills || []).map((b) => ({ ...b, isPaid: false })),
      },
      rolledOver: true,
    };
  }

  return { state: merged, rolledOver: false };
}

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState('expense');
  const [prefillBill, setPrefillBill] = useState(null);
  const [prefillDebt, setPrefillDebt] = useState(null);
  const [editingTx, setEditingTx] = useState(null);
  const [user, setUser] = useState(null);
  const [toast, setToast] = useState('');

  const [data, setData] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    const parsed = saved ? JSON.parse(saved) : createFreshState();
    const { state } = checkMonthlyRollover(parsed);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return state;
  });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !db || !user) return;
    const userDocRef = doc(db, 'users', user.uid);
    const unsub = onSnapshot(userDocRef, (snapshot) => {
      if (snapshot.exists()) {
        const { state, rolledOver } = checkMonthlyRollover(snapshot.data());
        setData(state);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        if (rolledOver) {
          setDoc(userDocRef, state).catch(console.error);
          showToast('New month detected! Monthly bills auto-spawned.');
        }
      } else {
        const freshState = createFreshState();
        setData(freshState);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(freshState));
        setDoc(userDocRef, freshState).catch(console.error);
      }
    });
    return () => unsub();
  }, [user]);

  const updateState = (updater) => {
    setData((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      if (isFirebaseConfigured && db && user) {
        setDoc(doc(db, 'users', user.uid), next).catch(console.error);
      }
      return next;
    });
  };

  // Auto-check month rollover when phone/browser tab becomes active again
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setData((prev) => {
          const { state, rolledOver } = checkMonthlyRollover(prev);
          if (rolledOver) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            if (isFirebaseConfigured && db && user) {
              setDoc(doc(db, 'users', user.uid), state).catch(console.error);
            }
            showToast('New month detected! Monthly bills auto-spawned.');
            return state;
          }
          return prev;
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [user]);

  const handleGoogleLogin = async () => {
    if (!isFirebaseConfigured) {
      showToast('Demo Mode: Add Firebase keys in src/firebase.js to enable Cloud Sync');
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Cloud Sync connected!');
    } catch (err) {
      console.error(err);
      showToast('Login failed. Check Firebase console settings.');
    }
  };

  const handleSaveTransaction = (txPayload, existingTxId = null) => {
    updateState((prev) => {
      if (existingTxId) {
        const oldTx = prev.transactions.find((t) => t.id === existingTxId);
        if (!oldTx) return prev;

        const revertedState = applyTransactionEffect(prev, oldTx, -1);
        const updatedTx = {
          ...oldTx,
          ...txPayload,
          id: oldTx.id,
          date: oldTx.date,
        };
        const appliedState = applyTransactionEffect(revertedState, updatedTx, 1);

        return {
          ...appliedState,
          transactions: prev.transactions.map((t) => (t.id === existingTxId ? updatedTx : t)),
        };
      }

      const newTx = {
        id: 'tx-' + Date.now(),
        date: new Date().toISOString(),
        ...txPayload,
      };

      const appliedState = applyTransactionEffect(prev, newTx, 1);
      return {
        ...appliedState,
        transactions: [newTx, ...prev.transactions],
      };
    });

    setPrefillBill(null);
    setPrefillDebt(null);
    setEditingTx(null);
    showToast(existingTxId ? 'Updated! Na-recalculate na ang balances.' : 'Saved! Nag-update na ang balances.');
  };

  const handleDeleteTransaction = (txId) => {
    updateState((prev) => {
      const targetTx = prev.transactions.find((t) => t.id === txId);
      if (!targetTx) return prev;

      const revertedState = applyTransactionEffect(prev, targetTx, -1);
      return {
        ...revertedState,
        transactions: prev.transactions.filter((t) => t.id !== txId),
      };
    });

    setEditingTx(null);
    setIsAddOpen(false);
    showToast('Deleted! Naibalik na ang balance.');
  };

  const handleCoverOverspend = (overspentEnvId, deficitAmount) => {
    updateState((prev) => ({
      ...prev,
      envelopes: prev.envelopes.map((env) => {
        if (env.id === overspentEnvId) {
          return { ...env, spent: env.spent - deficitAmount };
        }
        if (env.isBuffer) {
          return { ...env, spent: env.spent + deficitAmount };
        }
        return env;
      }),
    }));
    showToast(`Covered ₱${deficitAmount.toLocaleString()} from Buffer!`);
  };

  const handleTriggerWeeklyReset = () => {
    updateState((prev) => {
      let sweptTotal = 0;
      const resetEnvelopes = prev.envelopes.map((env) => {
        const leftover = Math.max(0, env.limit - env.spent);
        sweptTotal += leftover;
        return { ...env, spent: 0 };
      });

      showToast(`New week started! Swept ₱${sweptTotal.toLocaleString()} to Leftover Pool.`);
      return {
        ...prev,
        leftoverPool: prev.leftoverPool + sweptTotal,
        envelopes: resetEnvelopes,
      };
    });
  };

  const handleResetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    const fresh = createFreshState();
    setData(fresh);
    if (isFirebaseConfigured && db && user) {
      setDoc(doc(db, 'users', user.uid), fresh).catch(console.error);
    }
    showToast('Data reset to fresh start!');
  };

  const openModalWith = ({ tab = 'expense', bill = null, debt = null, tx = null }) => {
    setModalInitialTab(tab);
    setPrefillBill(bill);
    setPrefillDebt(debt);
    setEditingTx(tx);
    setIsAddOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex justify-center relative overflow-x-hidden">
      <div className="pointer-events-none fixed -top-24 left-1/2 -translate-x-1/2 w-[480px] h-[280px] bg-emerald-500/10 rounded-full blur-3xl" />

      <div className="w-full max-w-md min-h-screen flex flex-col relative z-10">
        <header className="px-5 pt-5 pb-3 bg-[#070b14]/85 backdrop-blur-md sticky top-0 z-20 flex items-center justify-between border-b border-white/5">
          <div>
            <h1 className="text-lg font-black tracking-tight text-white">
              Peso<span className="text-emerald-400">Envelope</span>
            </h1>
            <p className="text-[11px] font-semibold text-slate-400">
              Weekly Cycle • {data.weekStartDay} • {data.currentMonthKey}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleResetDemoData}
              title="Reset Data to Fresh Start"
              className="p-2 rounded-full bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={user ? () => signOut(auth) : handleGoogleLogin}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                user
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                  : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
              }`}
            >
              {user ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-emerald-400" /> Synced
                </>
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5 text-slate-400" />
                  {isFirebaseConfigured ? 'Sign In' : 'Demo Mode'}
                </>
              )}
            </button>
          </div>
        </header>

        {toast && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-emerald-400 text-slate-950 text-xs font-extrabold px-4 py-2.5 rounded-full shadow-2xl animate-popIn">
            {toast}
          </div>
        )}

        <main className="flex-1 px-4 pt-4">
          {activeTab === 'home' && (
            <DashboardTab
              envelopes={data.envelopes}
              bills={data.bills}
              debts={data.debts}
              wallets={data.wallets}
              transactions={data.transactions}
              leftoverPool={data.leftoverPool}
              totalSavings={data.totalSavings}
              currentMonthKey={data.currentMonthKey}
              onPayBill={(bill) => openModalWith({ tab: 'bill', bill })}
              onPayDebt={(debt) => openModalWith({ tab: 'debt', debt })}
              onOpenSavingsModal={() => openModalWith({ tab: 'savings' })}
              onGoToEnvelopes={() => setActiveTab('budgets')}
              onEditTransaction={(tx) => openModalWith({ tx })}
              onDeleteTransaction={handleDeleteTransaction}
            />
          )}

          {activeTab === 'budgets' && (
            <BudgetsTab
              envelopes={data.envelopes}
              bills={data.bills}
              debts={data.debts}
              leftoverPool={data.leftoverPool}
              weekStartDay={data.weekStartDay}
              onChangeWeekStartDay={(day) => updateState((p) => ({ ...p, weekStartDay: day }))}
              onTriggerWeeklyReset={handleTriggerWeeklyReset}
              onResetMonthlyBills={() => {
                updateState((p) => ({
                  ...p,
                  currentMonthKey: getCurrentMonthKey(),
                  bills: p.bills.map((b) => ({ ...b, isPaid: false })),
                }));
                showToast('All monthly bills restored for the new month!');
              }}
              onCoverOverspend={handleCoverOverspend}
              onAddEnvelope={(name, limit) =>
                updateState((p) => ({
                  ...p,
                  envelopes: [
                    ...p.envelopes,
                    {
                      id: 'env-' + Date.now(),
                      name,
                      limit,
                      spent: 0,
                      isBuffer: false,
                      icon: 'Utensils',
                    },
                  ],
                }))
              }
              onUpdateEnvelopeLimit={(id, limit) =>
                updateState((p) => ({
                  ...p,
                  envelopes: p.envelopes.map((e) => (e.id === id ? { ...e, limit } : e)),
                }))
              }
              onAddBill={(name, estimatedAmount, dueDay) =>
                updateState((p) => ({
                  ...p,
                  bills: [
                    ...p.bills,
                    {
                      id: 'bill-' + Date.now(),
                      name,
                      estimatedAmount,
                      dueDay,
                      isPaid: false,
                      walletHint: 'GCash',
                    },
                  ],
                }))
              }
              onAddDebt={(name, totalAmount, monthlySuggested) =>
                updateState((p) => ({
                  ...p,
                  debts: [
                    ...p.debts,
                    {
                      id: 'debt-' + Date.now(),
                      name,
                      totalAmount,
                      remainingAmount: totalAmount,
                      monthlySuggested,
                      dueDay: 15,
                    },
                  ],
                }))
              }
            />
          )}

          {activeTab === 'wallets' && (
            <WalletsTab
              wallets={data.wallets}
              totalSavings={data.totalSavings}
              onUpdateWalletBalance={(id, balance) =>
                updateState((p) => ({
                  ...p,
                  wallets: p.wallets.map((w) => (w.id === id ? { ...w, balance } : w)),
                }))
              }
              onAddWallet={(name, role, balance) =>
                updateState((p) => ({
                  ...p,
                  wallets: [
                    ...p.wallets,
                    {
                      id: 'w-' + Date.now(),
                      name,
                      type: 'ewallet',
                      role,
                      last4: String(Math.floor(1000 + Math.random() * 9000)),
                      balance,
                      isExtra: true,
                      gradient: 'from-sky-500 via-indigo-700 to-slate-950',
                      badgeColor: 'bg-sky-400/20 text-sky-200 border-sky-300/30',
                    },
                  ],
                }))
              }
              onOpenSavingsModal={() => openModalWith({ tab: 'savings' })}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsTab envelopes={data.envelopes} transactions={data.transactions} />
          )}
        </main>

        <nav className="fixed bottom-0 w-full max-w-md bg-[#0b101d]/95 backdrop-blur-xl border-t border-white/10 px-3 py-2 flex items-center justify-around z-30">
          <button
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition ${
              activeTab === 'home' ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-bold">Home</span>
          </button>

          <button
            onClick={() => setActiveTab('budgets')}
            className={`flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition ${
              activeTab === 'budgets' ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Layers className="w-5 h-5" />
            <span className="text-[10px] font-bold">Envelopes</span>
          </button>

          <button
            onClick={() => openModalWith({ tab: 'expense' })}
            className="-mt-7 w-14 h-14 rounded-full bg-gradient-to-tr from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 shadow-xl shadow-emerald-500/30 flex items-center justify-center transition transform active:scale-95 ring-4 ring-[#070b14]"
            aria-label="Quick Add Transaction"
          >
            <Plus className="w-7 h-7 stroke-[2.5]" />
          </button>

          <button
            onClick={() => setActiveTab('wallets')}
            className={`flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition ${
              activeTab === 'wallets' ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Wallet className="w-5 h-5" />
            <span className="text-[10px] font-bold">Wallets</span>
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            className={`flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition ${
              activeTab === 'reports' ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span className="text-[10px] font-bold">Reports</span>
          </button>
        </nav>

        <QuickAddModal
          isOpen={isAddOpen}
          onClose={() => {
            setIsAddOpen(false);
            setPrefillBill(null);
            setPrefillDebt(null);
            setEditingTx(null);
          }}
          envelopes={data.envelopes}
          wallets={data.wallets}
          bills={data.bills}
          debts={data.debts}
          totalSavings={data.totalSavings}
          initialTab={modalInitialTab}
          prefillBill={prefillBill}
          prefillDebt={prefillDebt}
          editingTx={editingTx}
          onSaveTransaction={handleSaveTransaction}
          onDeleteTransaction={handleDeleteTransaction}
        />
      </div>
    </div>
  );
}