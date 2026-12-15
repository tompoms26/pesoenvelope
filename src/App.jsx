import React, { useState, useEffect, useRef } from 'react';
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
import {
  STORAGE_KEY,
  SCHEMA_VERSION,
  fmt,
  localDateKey,
  poolMigrationChange,
  migrateState,
  createFreshState,
  checkMonthlyRollover,
  getCycleStatus,
  attributionWeek,
  cycleLabel,
  saveTransaction,
  deleteTransaction,
  topUpBuffer,
  returnBufferToPool,
  addBill,
  updateBill,
  removeBill,
  addDebt,
  updateDebt,
  removeDebt,
  cycleRestartRefund,
  dismissBillOverdue,
  billOverdue,
  formatMonthKey,
  addWallet,
  updateWallet,
  removeWallet,
  setEnvelopeLimit,
  addEnvelope,
  renameEnvelope,
  deleteEnvelope,
  startCycle,
  setPaydayDays,
} from './logic';

import DashboardTab from './components/DashboardTab';
import BudgetsTab from './components/BudgetsTab';
import WalletsTab from './components/WalletsTab';
import ReportsTab from './components/ReportsTab';
import QuickAddModal from './components/QuickAddModal';
import PayBillChooser from './components/PayBillChooser';

const OWNER_KEY = 'peso_envelope_owner';

// Mensahe pagpasok ng bagong buwan: sabihin kung may bills na hindi nabayaran noong nakaraang buwan.
const rolloverMessage = (newOverdue) =>
  newOverdue && newOverdue.billCount > 0
    ? `New month! May ${newOverdue.billCount} bill na hindi nabayaran noong nakaraang buwan (₱${fmt(newOverdue.total)} delay). Tingnan sa Upcoming Monthly Bills.`
    : 'New month detected! Monthly bills auto-spawned.';

const poolNotice = ({ before, after }) =>
  `Na-update ang Unallocated Pool: ₱${fmt(before)} → ₱${fmt(after)} (isinama ang income ngayong buwan at ang mga bayad na bills / hulugan).`;

// Mensahe na ipapakita pagka-load kung may na-adjust ang migration (isang beses kada session)
let startupNotice = '';

function saveLocal(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Hindi na-save sa localStorage', err);
  }
}

// Safe load + migration ng existing data (luma o bago). Hindi magka-crash kahit sira ang laman.
function loadInitialState() {
  let parsed = null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        parsed = JSON.parse(saved);
      } catch (err) {
        console.error('Sirang local data, ginawan ng backup', err);
        localStorage.setItem(`${STORAGE_KEY}_corrupt_backup`, saved);
      }
    }
  } catch (err) {
    console.error(err);
  }
  const base = parsed ? migrateState(parsed) : createFreshState();
  const change = parsed ? poolMigrationChange(parsed, base) : null;
  if (change) startupNotice = poolNotice(change);
  const { state } = checkMonthlyRollover(base);
  saveLocal(state);
  return state;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState('expense');
  const [prefillBill, setPrefillBill] = useState(null);
  const [billPlan, setBillPlan] = useState(null);
  const [payChooserBillId, setPayChooserBillId] = useState(null);
  const [prefillDebt, setPrefillDebt] = useState(null);
  const [editingTx, setEditingTx] = useState(null);
  const [user, setUser] = useState(null);
  const [toast, setToast] = useState('');
  const [todayKey, setTodayKey] = useState(localDateKey());

  const [data, setData] = useState(loadInitialState);

  // Laging pinakabagong data/user, para hindi stale ang mga handler at walang side effects sa loob ng setState
  const dataRef = useRef(data);
  const userRef = useRef(null);
  const toastTimer = useRef(null);
  const noticeShown = useRef(false);

  const showToast = (msg, ms = 3200) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), ms);
  };

  useEffect(() => {
    if (startupNotice) {
      noticeShown.current = true;
      showToast(startupNotice, 8000);
      startupNotice = '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Iisang daan ng pag-save: state + localStorage + (optional) Firestore
  const commit = (next) => {
    dataRef.current = next;
    setData(next);
    saveLocal(next);
    const u = userRef.current;
    if (isFirebaseConfigured && db && u) {
      setDoc(doc(db, 'users', u.uid), next).catch(console.error);
    }
  };

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      userRef.current = currentUser;
      setUser(currentUser);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !db || !user) return;
    const userDocRef = doc(db, 'users', user.uid);
    const unsub = onSnapshot(userDocRef, (snapshot) => {
      // Huwag i-apply ang "echo" ng sarili nating pending write (iwas revert at lost update)
      if (snapshot.metadata.hasPendingWrites) return;

      if (snapshot.exists()) {
        const raw = snapshot.data();
        const needsWriteBack = raw.schemaVersion !== SCHEMA_VERSION; // lumang schema -> i-save ang migrated
        const { state, rolledOver, newOverdue } = checkMonthlyRollover(raw);
        dataRef.current = state;
        setData(state);
        saveLocal(state);
        if (needsWriteBack || rolledOver) setDoc(userDocRef, state).catch(console.error);
        const change = poolMigrationChange(raw, state);
        if (change && !noticeShown.current) {
          noticeShown.current = true;
          showToast(poolNotice(change), 8000);
        } else if (rolledOver) {
          showToast(rolloverMessage(newOverdue), newOverdue?.billCount ? 9000 : undefined);
        }
      } else {
        // Cache-only na walang doc ay hindi patunay na wala sa cloud. Hintayin ang server.
        if (snapshot.metadata.fromCache) return;
        // Bagong cloud account: gamitin ang local data ng device na ito, maliban kung galing ito sa ibang user.
        const owner = localStorage.getItem(OWNER_KEY);
        const seed = owner && owner !== user.uid ? createFreshState() : dataRef.current;
        commit(seed);
      }
      localStorage.setItem(OWNER_KEY, user.uid);
    });
    return () => unsub();
  }, [user]);

  // Bumabalik ang tab / lumilipas ang oras: i-refresh ang araw (cycle) at i-check ang bagong buwan (bills)
  useEffect(() => {
    const tick = () => {
      setTodayKey(localDateKey());
      const { state, rolledOver, newOverdue } = checkMonthlyRollover(dataRef.current);
      if (rolledOver) {
        commit(state);
        showToast(rolloverMessage(newOverdue), newOverdue?.billCount ? 9000 : undefined);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(tick, 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
    // commit/showToast ay gumagamit lang ng refs at setters, kaya hindi stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cycleStatus = getCycleStatus(data.cycle, todayKey);
  const expenseWeek = attributionWeek(cycleStatus);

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

  // Return: null kapag success, o error message (string) kapag hindi na-save.
  const handleSaveTransaction = (txPayload, existingTxId = null) => {
    const res = saveTransaction(dataRef.current, txPayload, existingTxId, {
      now: new Date().toISOString(),
      status: getCycleStatus(dataRef.current.cycle, localDateKey()),
    });
    if (res.error) return res.error;
    commit(res.state);
    setPrefillBill(null);
    setBillPlan(null);
    setPrefillDebt(null);
    setEditingTx(null);
    showToast(
      existingTxId
        ? 'Updated! Na-recalculate na ang balances.'
        : txPayload.type === 'income'
        ? `Saved! +₱${fmt(txPayload.amount)} napunta sa Unallocated Pool.`
        : 'Saved! Nag-update na ang balances.'
    );
    return null;
  };

  const handleDeleteTransaction = (txId) => {
    const res = deleteTransaction(dataRef.current, txId);
    if (res.error) {
      showToast(res.error);
      return res.error;
    }
    commit(res.state);
    setEditingTx(null);
    setIsAddOpen(false);
    showToast('Deleted! Naibalik na ang balance.');
    return null;
  };

  // Buffer (rollover fund). Return: null kapag success, o error message para sa Buffer card.
  const handleTopUpBuffer = (amount) => {
    const res = topUpBuffer(dataRef.current, amount);
    if (res.error) return res.error;
    commit(res.state);
    showToast(
      res.absorbedNow > 0
        ? `Buffer topped up! ₱${fmt(res.absorbedNow)} agad na sinalo sa overspend.`
        : 'Buffer topped up mula sa Unallocated Pool!'
    );
    return null;
  };

  const handleReturnBuffer = (amount) => {
    const res = returnBufferToPool(dataRef.current, amount);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Naibalik sa Unallocated Pool.');
    return null;
  };

  // Monthly Bills at Hulugan. Return: null kapag success, o error message. Ang rules ay nasa logic.js.
  const handleAddBill = (fields) => {
    const res = addBill(dataRef.current, fields);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Bill added! Kusa itong babalik tuwing bagong buwan.');
    return null;
  };

  const handleUpdateBill = (billId, fields) => {
    const res = updateBill(dataRef.current, billId, fields);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Bill updated!');
    return null;
  };

  const handleRemoveBill = (billId) => {
    const res = removeBill(dataRef.current, billId);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Bill stopped. Hindi na ito babalik; nananatili ang history.');
    return null;
  };

  const handleAddDebt = (fields) => {
    const res = addDebt(dataRef.current, fields);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Hulugan added!');
    return null;
  };

  const handleUpdateDebt = (debtId, fields) => {
    const res = updateDebt(dataRef.current, debtId, fields);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Hulugan updated!');
    return null;
  };

  const handleRemoveDebt = (debtId, opts) => {
    const res = removeDebt(dataRef.current, debtId, opts);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Hulugan deleted. Nananatili ang history ng mga bayad.');
    return null;
  };

  // Cards / Wallets. Return: null kapag success, o error message.
  const handleAddWallet = (fields) => {
    const res = addWallet(dataRef.current, fields);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Card added!');
    return null;
  };

  const handleUpdateWallet = (walletId, fields) => {
    const res = updateWallet(dataRef.current, walletId, fields);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Card updated!');
    return null;
  };

  const handleRemoveWallet = (walletId) => {
    const res = removeWallet(dataRef.current, walletId);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Card removed.');
    return null;
  };

  // Return: null kapag success, o error message para sa banner ng Envelopes page
  const handleSetEnvelopeLimit = (envId, week, value) => {
    const res = setEnvelopeLimit(dataRef.current, envId, week, value, getCycleStatus(dataRef.current.cycle, localDateKey()));
    if (res.error) return res.error;
    commit(res.state);
    return null;
  };

  const handleAddEnvelope = (name, week, amount) => {
    const res = addEnvelope(dataRef.current, name, week, amount, getCycleStatus(dataRef.current.cycle, localDateKey()));
    if (res.error) return res.error;
    commit(res.state);
    return null;
  };

  // Return: null kapag success, o error message para sa banner ng Envelopes page
  const handleRenameEnvelope = (envId, name) => {
    const res = renameEnvelope(dataRef.current, envId, name);
    if (res.error) return res.error;
    if (res.state !== dataRef.current) {
      commit(res.state);
      showToast('Envelope renamed!');
    }
    return null;
  };

  const handleDeleteEnvelope = (envId) => {
    const res = deleteEnvelope(dataRef.current, envId, getCycleStatus(dataRef.current.cycle, localDateKey()));
    if (res.error) return res.error;
    commit(res.state);
    showToast(
      res.refund > 0
        ? `Envelope deleted. ₱${fmt(res.refund)} bumalik sa Unallocated Pool.`
        : 'Envelope deleted.'
    );
    return null;
  };

  const handleStartCycle = (dateKey) => {
    const today = localDateKey();
    const current = dataRef.current;
    const status = getCycleStatus(current.cycle, today);

    // Ulit na pindot sa parehong petsa habang tumatakbo ang cycle: walang gagawin (hindi buburahin ang targets).
    if ((status.phase === 'week1' || status.phase === 'week2') && status.startDate === dateKey) {
      showToast('Naka-start na ang cycle sa petsang iyon. Walang binago.');
      return null;
    }

    if (status.phase !== 'idle') {
      const refund = cycleRestartRefund(current, status);
      const msg =
        'Mag-Start Week 1 para sa bagong sahod?\n\nMare-reset ang targets at spent.' +
        (refund > 0 ? ` Ang hindi pa nagagastos na targets (₱${fmt(refund)}) ay ibabalik sa Unallocated Pool.` : '') +
        ' Hindi magagalaw ang wallets, transactions at Buffer.';
      if (!window.confirm(msg)) return 'cancelled';
    }

    const res = startCycle(current, dateKey, today);
    if (res.error) return res.error;
    commit(res.state);
    showToast(
      res.refund > 0
        ? `Week 1 started! ₱${fmt(res.refund)} bumalik sa Unallocated Pool. Maglaan na ulit.`
        : 'Week 1 started! Maglaan na mula sa Unallocated Pool.'
    );
    return null;
  };

  // Return: null kapag success, o error message. Sine-save sa state, localStorage at Firestore.
  const handleSetPaydayDays = (days) => {
    const res = setPaydayDays(dataRef.current, days);
    if (res.error) return res.error;
    commit(res.state);
    showToast('Payday saved!');
    return null;
  };

  const handleResetDemoData = () => {
    const msg = user
      ? 'Buburahin ang LOCAL at CLOUD data at ibabalik sa fresh start. Hindi na ito mababawi. Sigurado ka ba?'
      : 'Buburahin lahat ng local data at ibabalik sa fresh start. Sigurado ka ba?';
    if (!window.confirm(msg)) return;
    commit(createFreshState()); // kasama ang cloud, para hindi ma-resurrect ng snapshot ang lumang data
    showToast('Data reset to fresh start!');
  };

  const chooserBill = data.bills.find((b) => b.id === payChooserBillId) || null;
  useEffect(() => {
    // Isara ang chooser kung wala na ang bill o wala nang delay (hal. na-ignore lahat).
    if (payChooserBillId && !(chooserBill && billOverdue(chooserBill).length > 0)) setPayChooserBillId(null);
  }, [payChooserBillId, chooserBill]);

  // Pay Now: kapag may DELAY ang bill, itanong muna kung buo o delay muna. Kung wala, diretso sa karaniwang bayad.
  const handlePayBill = (bill) => {
    if (billOverdue(bill).length > 0) setPayChooserBillId(bill.id);
    else openModalWith({ tab: 'bill', bill });
  };

  const handleDismissOverdue = (billId, monthKey) => {
    const res = dismissBillOverdue(dataRef.current, billId, monthKey);
    if (res.error) return res.error;
    commit(res.state);
    showToast(`Na-ignore ang delay ng ${formatMonthKey(monthKey)}.`);
    return null;
  };

  const openModalWith = ({ tab = 'expense', bill = null, debt = null, tx = null, plan = null }) => {
    setModalInitialTab(tab);
    setPrefillBill(bill);
    setBillPlan(plan);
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
              {cycleLabel(cycleStatus)} • {data.currentMonthKey}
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
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] text-center bg-emerald-400 text-slate-950 text-xs font-extrabold px-4 py-2.5 rounded-full shadow-2xl animate-popIn">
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
              unallocatedPool={data.unallocatedPool}
              paydayDays={data.paydayDays}
              todayKey={todayKey}
              currentMonthKey={data.currentMonthKey}
              cycleStatus={cycleStatus}
              onSetPaydayDays={handleSetPaydayDays}
              onPayBill={handlePayBill}
              onPayDebt={(debt) => openModalWith({ tab: 'debt', debt })}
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
              wallets={data.wallets}
              unallocatedPool={data.unallocatedPool}
              leftoverPool={data.leftoverPool}
              transactions={data.transactions}
              cycleStatus={cycleStatus}
              currentMonthKey={data.currentMonthKey}
              todayKey={todayKey}
              onStartCycle={handleStartCycle}
              onSetEnvelopeLimit={handleSetEnvelopeLimit}
              onAddEnvelope={handleAddEnvelope}
              onRenameEnvelope={handleRenameEnvelope}
              onDeleteEnvelope={handleDeleteEnvelope}
              onTopUpBuffer={handleTopUpBuffer}
              onReturnBuffer={handleReturnBuffer}
              onAddBill={handleAddBill}
              onUpdateBill={handleUpdateBill}
              onRemoveBill={handleRemoveBill}
              onAddDebt={handleAddDebt}
              onUpdateDebt={handleUpdateDebt}
              onRemoveDebt={handleRemoveDebt}
            />
          )}

          {activeTab === 'wallets' && (
            <WalletsTab
              wallets={data.wallets}
              transactions={data.transactions}
              onAddWallet={handleAddWallet}
              onUpdateWallet={handleUpdateWallet}
              onRemoveWallet={handleRemoveWallet}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsTab
              envelopes={data.envelopes}
              transactions={data.transactions}
              currentMonthKey={data.currentMonthKey}
              cycleStatus={cycleStatus}
            />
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
            setBillPlan(null);
            setPrefillDebt(null);
            setEditingTx(null);
          }}
          envelopes={data.envelopes}
          wallets={data.wallets}
          bills={data.bills}
          debts={data.debts}
          unallocatedPool={data.unallocatedPool}
          expenseWeek={expenseWeek}
          initialTab={modalInitialTab}
          prefillBill={prefillBill}
          billPlan={billPlan}
          prefillDebt={prefillDebt}
          editingTx={editingTx}
          onSaveTransaction={handleSaveTransaction}
          onDeleteTransaction={handleDeleteTransaction}
        />

        {chooserBill && billOverdue(chooserBill).length > 0 && (
          <PayBillChooser
            key={chooserBill.id}
            bill={chooserBill}
            currentMonthKey={data.currentMonthKey}
            onClose={() => setPayChooserBillId(null)}
            onDismissMonth={(monthKey) => handleDismissOverdue(chooserBill.id, monthKey)}
            onContinue={(plan) => {
              setPayChooserBillId(null);
              openModalWith({ tab: 'bill', bill: chooserBill, plan });
            }}
          />
        )}
      </div>
    </div>
  );
}
