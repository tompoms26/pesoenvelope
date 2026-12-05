import React, { useState, useEffect, useRef } from 'react';
import {
  Utensils,
  Bus,
  Briefcase,
  ShieldAlert,
  Plus,
  Sparkles,
  Receipt,
  Landmark,
  Lock,
  CalendarDays,
  PlayCircle,
  PiggyBank,
  AlertTriangle,
  Pencil,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import {
  fmt,
  r2,
  envLimit,
  envSpent,
  weekTotals,
  weekLeftover,
  editableWeeks,
  finishedWeeks,
  formatDateKey,
  ordinal,
  poolShortfall,
  envRemaining,
  envCovered,
  bufferAbsorbed,
  envelopeRefund,
  MAX_ENVELOPE_NAME,
} from '../logic';
import { numericInputProps } from './numericInput';

const ICON_MAP = {
  Utensils,
  Bus,
  Briefcase,
  ShieldAlert,
};

const WEEKS = [1, 2];

// Local draft: nagko-commit lang sa blur/Enter (iwas write kada keystroke at iwas limit=0 kapag binura ang field)
function TargetInput({ value, onCommit }) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = parseFloat(draft);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraft(String(value));
      return;
    }
    if (r2(parsed) === value) {
      setDraft(String(value));
      return;
    }
    const err = onCommit(r2(parsed));
    if (err) setDraft(String(value)); // kulang ang pool / invalid: ibalik sa dating halaga
  };

  return (
    <input
      type="number"
      min="0"
      step="0.01"
      inputMode="decimal"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      {...numericInputProps}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className="w-16 bg-transparent text-right text-xs font-extrabold text-white focus:outline-none"
    />
  );
}

export default function BudgetsTab({
  envelopes,
  bills,
  debts,
  wallets,
  unallocatedPool,
  leftoverPool,
  transactions = [],
  cycleStatus,
  currentMonthKey,
  todayKey,
  onStartCycle,
  onSetEnvelopeLimit,
  onAddEnvelope,
  onRenameEnvelope,
  onDeleteEnvelope,
  onTopUpBuffer,
  onReturnBuffer,
  onAddBill,
  onAddDebt,
}) {
  const [selectedWeek, setSelectedWeek] = useState(cycleStatus.phase === 'week2' || cycleStatus.phase === 'ended' ? 2 : 1);
  const [allocError, setAllocError] = useState('');
  const errTimer = useRef(null);

  const [showStart, setShowStart] = useState(false);
  const [startDate, setStartDate] = useState(todayKey);
  const [startError, setStartError] = useState('');

  const bufferRef = useRef(null);
  const [bufAmount, setBufAmount] = useState('');
  const [bufError, setBufError] = useState('');
  const [editingEnvId, setEditingEnvId] = useState(null);
  const [editEnvName, setEditEnvName] = useState('');
  const [newEnvName, setNewEnvName] = useState('');
  const [newEnvLimit, setNewEnvLimit] = useState('');
  const [newBillName, setNewBillName] = useState('');
  const [newBillAmount, setNewBillAmount] = useState('');
  const [newBillDue, setNewBillDue] = useState('15');
  const [newDebtName, setNewDebtName] = useState('');
  const [newDebtTotal, setNewDebtTotal] = useState('');
  const [newDebtMonthly, setNewDebtMonthly] = useState('');

  // Kapag nagbago ang phase (hal. Week 1 -> Week 2), sundan ang aktibong week
  const lastPhase = useRef(cycleStatus.phase);
  useEffect(() => {
    if (lastPhase.current !== cycleStatus.phase) {
      lastPhase.current = cycleStatus.phase;
      setSelectedWeek(cycleStatus.phase === 'week2' || cycleStatus.phase === 'ended' ? 2 : 1);
    }
  }, [cycleStatus.phase]);

  const flashError = (msg) => {
    setAllocError(msg);
    clearTimeout(errTimer.current);
    errTimer.current = setTimeout(() => setAllocError(''), 6000);
  };

  const editable = editableWeeks(cycleStatus);
  const finished = finishedWeeks(cycleStatus);
  const isEditable = editable.includes(selectedWeek);
  const isFinished = finished.includes(selectedWeek);

  const totals = {
    1: weekTotals(envelopes, 1),
    2: weekTotals(envelopes, 2),
  };
  const totalAllocated = r2(totals[1].limit + totals[2].limit);
  const bufferEnvelope = envelopes.find((e) => e.isBuffer) || null;
  const regularEnvelopes = envelopes.filter((e) => !e.isBuffer);
  const bufferBalance = bufferEnvelope ? bufferEnvelope.balance : 0;
  const bufferAbsorbedNow = bufferAbsorbed(envelopes);
  const bufferSpentDirect = bufferEnvelope ? r2(envSpent(bufferEnvelope, 1) + envSpent(bufferEnvelope, 2)) : 0;

  const handleSetLimit = (envId, week, value) => {
    const err = onSetEnvelopeLimit(envId, week, value);
    if (err) flashError(err);
    else setAllocError('');
    return err;
  };

  const handleCreateEnvelope = (e) => {
    e.preventDefault();
    if (!newEnvName.trim()) return;
    const amount = newEnvLimit === '' ? 0 : parseFloat(newEnvLimit);
    if (!Number.isFinite(amount) || amount < 0) {
      flashError('Maglagay ng valid na amount (0 o higit pa).');
      return;
    }
    const err = onAddEnvelope(newEnvName.trim(), selectedWeek, amount);
    if (err) {
      flashError(err);
      return;
    }
    setAllocError('');
    setNewEnvName('');
    setNewEnvLimit('');
  };

  const startRename = (env) => {
    setEditingEnvId(env.id);
    setEditEnvName(env.name);
    setAllocError('');
  };

  const cancelRename = () => {
    setEditingEnvId(null);
    setEditEnvName('');
  };

  const saveRename = () => {
    const err = onRenameEnvelope(editingEnvId, editEnvName);
    if (err) {
      flashError(err);
      return;
    }
    setAllocError('');
    cancelRename();
  };

  const handleDeleteEnvelope = (env) => {
    const refund = envelopeRefund(env, cycleStatus);
    const msg =
      refund.total > 0
        ? `I-delete ang "${env.name}"?\n\nMay ₱${fmt(refund.total)} pang hindi nagagastos na nakalaan dito` +
          ` (Week 1: ₱${fmt(refund.week1)}, Week 2: ₱${fmt(refund.week2)}). Kapag itinuloy, babalik ang ₱${fmt(refund.total)} sa Unallocated Pool.` +
          `\n\nMananatili sa Recent Transactions ang mga nagastos na rito.`
        : `I-delete ang "${env.name}"?\n\nWalang nakalaang halaga na maibabalik sa Unallocated Pool. Mananatili sa Recent Transactions ang mga nagastos na rito.`;
    if (!window.confirm(msg)) return;
    const err = onDeleteEnvelope(env.id);
    if (err) flashError(err);
    else if (editingEnvId === env.id) cancelRename();
  };

  const runBufferAction = (fn) => {
    const err = fn(parseFloat(bufAmount));
    if (err) {
      setBufError(err);
      return;
    }
    setBufError('');
    setBufAmount('');
  };

  const openStartPanel = () => {
    setStartDate(todayKey);
    setStartError('');
    setShowStart((v) => !v);
  };

  const confirmStart = () => {
    const err = onStartCycle(startDate);
    if (err === 'cancelled') return;
    if (err) {
      setStartError(err);
      return;
    }
    setShowStart(false);
    setStartError('');
    setSelectedWeek(1);
  };

  const handleCreateBill = (e) => {
    e.preventDefault();
    if (!newBillName.trim() || !parseFloat(newBillAmount)) return;
    onAddBill(
      newBillName.trim(),
      parseFloat(newBillAmount),
      Math.min(31, Math.max(1, parseInt(newBillDue, 10) || 15))
    );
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

  const getWalletName = (id) => wallets.find((w) => w.id === id)?.name || 'Wallet';

  // Pangalan ng envelope: may pencil (rename) at trash (delete, maliban sa Buffer). Gamit din ng Buffer card.
  const renderName = (env, subText) => (
    <>
      {editingEnvId === env.id ? (
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <input
              type="text"
              autoFocus
              maxLength={MAX_ENVELOPE_NAME}
              value={editEnvName}
              onChange={(e) => setEditEnvName(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  saveRename();
                } else if (e.key === 'Escape') cancelRename();
              }}
              aria-label="Envelope name"
              className="w-full min-w-0 px-2 py-1 text-sm font-bold bg-slate-950/80 border border-emerald-400/50 text-white rounded-lg focus:outline-none"
            />
            <button
              type="button"
              onClick={saveRename}
              title="Save name"
              className="p-1.5 rounded-lg bg-emerald-400 text-slate-950 hover:bg-emerald-300 transition shrink-0"
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
            <button
              type="button"
              onClick={cancelRename}
              title="Cancel"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">{subText}</div>
        </div>
      ) : (
        <div className="min-w-0">
          <div className="text-sm font-bold text-white flex items-center gap-1.5 min-w-0">
            <span className="truncate">{env.name}</span>
            {env.isBuffer && (
              <span className="text-[9px] font-extrabold uppercase bg-violet-500/20 text-violet-300 px-1.5 py-0.5 rounded shrink-0">
                Buffer
              </span>
            )}
            <button
              type="button"
              onClick={() => startRename(env)}
              title="Rename envelope"
              aria-label={`Rename ${env.name}`}
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition shrink-0"
            >
              <Pencil className="w-3 h-3" />
            </button>
            {!env.isBuffer && (
              <button
                type="button"
                onClick={() => handleDeleteEnvelope(env)}
                title="Delete envelope"
                aria-label={`Delete ${env.name}`}
                className="p-1 rounded-md text-rose-300/70 hover:text-rose-200 hover:bg-rose-500/15 transition shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="text-[11px] text-slate-400">{subText}</div>
        </div>
      )}
    </>
  );

  /* ---------- Cycle status presentation ---------- */
  const phase = cycleStatus.phase;
  const phaseTheme =
    phase === 'week1'
      ? { chip: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30', bar: 'bg-emerald-400' }
      : phase === 'week2'
      ? { chip: 'bg-cyan-400/15 text-cyan-300 border-cyan-400/30', bar: 'bg-cyan-400' }
      : phase === 'ended'
      ? { chip: 'bg-rose-400/15 text-rose-300 border-rose-400/30', bar: 'bg-rose-400' }
      : { chip: 'bg-amber-400/15 text-amber-300 border-amber-400/30', bar: 'bg-amber-400' };

  const phaseTitle =
    phase === 'week1'
      ? `Week 1 • Day ${cycleStatus.weekDay} of 7`
      : phase === 'week2'
      ? `Week 2 • Day ${cycleStatus.weekDay} of 7`
      : phase === 'ended'
      ? 'Cycle Ended • Waiting for Next Payday'
      : 'Cycle not started';

  const phaseHint =
    phase === 'idle'
      ? 'Pindutin ang Start Week 1 sa araw ng sahod / cutoff.'
      : phase === 'ended'
      ? `Tapos na noong ${formatDateKey(cycleStatus.endDate)}. Hindi ito mag-a-auto-restart: pindutin ang Start Week 1 pag dumating ang sahod.`
      : `${formatDateKey(cycleStatus.startDate)} → ${formatDateKey(cycleStatus.endDate)} (14 days)`;

  const elapsed = phase === 'idle' ? 0 : Math.min(14, cycleStatus.dayNumber);

  const zeroBased = unallocatedPool <= 0.005 && totalAllocated > 0;
  // Bayad na hindi pa sakop ng pool (kusang aayusin pagdating ng Income / pagbawas ng allocation)
  const unfunded = poolShortfall(transactions);
  const selectedTotals = totals[selectedWeek];
  const selectedLeftover = weekLeftover(envelopes, selectedWeek);

  return (
    <div className="space-y-6 pb-28">
      {/* ===== UNALLOCATED POOL ===== */}
      <div className="rounded-3xl p-5 bg-gradient-to-br from-violet-600/25 via-slate-900 to-emerald-950 border border-violet-400/25 shadow-xl">
        <div className="flex items-center justify-between mb-1 gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-violet-300">
            Unallocated Pool
          </span>
          <span
            className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
              zeroBased
                ? 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30'
                : unallocatedPool > 0.005
                ? 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                : 'bg-white/5 text-slate-400 border-white/10'
            }`}
          >
            {zeroBased ? '✓ Zero-based' : unallocatedPool > 0.005 ? 'May hindi pa naka-assign' : 'Walang laman'}
          </span>
        </div>

        <div className="flex items-baseline gap-2 my-1">
          <div
            className={`text-3xl font-black ${unallocatedPool > 0.005 ? 'text-white' : 'text-emerald-300'}`}
          >
            ₱{fmt(unallocatedPool)}
          </div>
          <div className="text-xs text-slate-400">pera na wala pang trabaho</div>
        </div>

        {zeroBased && (
          <p className="text-[11px] text-slate-400 leading-snug">
            Lahat ng pera may trabaho na. Madadagdagan ito kapag may bagong Income.
          </p>
        )}

        {unfunded > 0.005 && (
          <div
            role="status"
            className="mt-3 text-[11px] text-amber-100 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2 leading-snug"
          >
            May ₱{fmt(unfunded)} na bayad (bills / hulugan) na hindi pa sakop ng pool. Kusa itong ibabawas pagdating ng bagong
            Income o kapag binawasan mo ang allocations.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
          {WEEKS.map((w) => (
            <div key={w} className="bg-slate-950/50 border border-white/10 rounded-xl px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-slate-400">Week {w} allocated</div>
              <div className="text-sm font-black text-white">₱{fmt(totals[w].limit)}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ===== CYCLE STATUS + START WEEK 1 ===== */}
      <div className="glass-card p-4 rounded-2xl border border-white/10 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${phaseTheme.chip}`}
            >
              <CalendarDays className="w-3.5 h-3.5" /> {phaseTitle}
            </span>
            <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">{phaseHint}</p>
          </div>

          <button
            onClick={openStartPanel}
            className="shrink-0 px-3 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-extrabold rounded-xl flex items-center gap-1.5 transition active:scale-95"
          >
            <PlayCircle className="w-3.5 h-3.5" /> Start Week 1
          </button>
        </div>

        <div className="grid gap-[3px]" style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}>
          {Array.from({ length: 14 }).map((_, i) => (
            <div
              key={i}
              className={`h-1.5 rounded-full ${
                i < elapsed ? phaseTheme.bar : 'bg-slate-800'
              } ${i === 6 ? 'mr-[2px]' : ''}`}
              title={`Day ${i + 1}`}
            />
          ))}
        </div>

        {showStart && (
          <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/5 p-3 space-y-2">
            <label className="block text-[11px] font-bold text-slate-300">
              Petsa ng sahod / cutoff (Day 1)
            </label>
            <input
              type="date"
              value={startDate}
              max={todayKey}
              onChange={(e) => {
                setStartDate(e.target.value);
                setStartError('');
              }}
              className="w-full p-2.5 text-sm rounded-xl bg-slate-900 border border-white/10 text-white"
            />
            <p className="text-[10px] text-slate-400 leading-snug">
              Day 1–7 = Week 1, Day 8–14 = Week 2. Pagkatapos ng Day 14, hihinto ang cycle hanggang pindutin mo ulit ito.
              {phase !== 'idle' && ' Mare-reset ang targets at spent; ang Unallocated Pool ay mananatili.'}
            </p>
            {startError && (
              <div role="alert" className="text-[11px] font-bold text-rose-200 bg-rose-500/15 border border-rose-400/40 rounded-lg px-2.5 py-1.5">
                {startError}
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={confirmStart}
                className="flex-1 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-extrabold rounded-xl transition active:scale-95"
              >
                Confirm Start
              </button>
              <button
                onClick={() => setShowStart(false)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs font-bold rounded-xl transition"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ===== LEGACY LEFTOVER POOL (display lang) ===== */}
      {leftoverPool > 0.005 && (
        <div className="rounded-2xl p-3.5 border border-amber-400/25 bg-amber-500/5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
            Dating Leftover Pool (info lang)
          </div>
          <div className="text-lg font-black text-amber-100">₱{fmt(leftoverPool)}</div>
          <div className="text-[10px] text-amber-200/70 leading-snug">
            Galing sa lumang weekly sweep. Hindi ito nagagalaw ang wallets at hindi na ginagamit sa bagong cycle.
          </div>
        </div>
      )}

      {/* ===== WEEK TABS ===== */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-900/90 border border-white/5 rounded-2xl">
          {WEEKS.map((w) => {
            const active = cycleStatus.activeWeek === w;
            const done = finished.includes(w);
            const selected = selectedWeek === w;
            return (
              <button
                key={w}
                onClick={() => setSelectedWeek(w)}
                className={`py-2 px-3 rounded-xl text-left transition ${
                  selected
                    ? 'bg-emerald-500/20 border border-emerald-400/50 ring-1 ring-emerald-400/40'
                    : 'border border-transparent hover:bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`text-sm font-black ${selected ? 'text-white' : 'text-slate-300'}`}>Week {w}</span>
                  {active && (
                    <span className="text-[9px] font-extrabold uppercase bg-emerald-400 text-slate-950 px-1.5 py-0.5 rounded">
                      Active
                    </span>
                  )}
                  {done && (
                    <span className="text-[9px] font-extrabold uppercase bg-slate-700 text-slate-200 px-1.5 py-0.5 rounded">
                      Done
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  ₱{fmt(totals[w].spent)} / ₱{fmt(totals[w].limit)}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-emerald-400" /> Week {selectedWeek} Daily Envelopes
          </h2>
          <span className="text-[10px] font-bold text-slate-400 uppercase">
            ₱{fmt(selectedTotals.left)} left
          </span>
        </div>

        {allocError && (
          <div
            role="alert"
            className="flex items-start gap-2 text-xs font-bold text-rose-100 bg-rose-500/15 border border-rose-400/40 rounded-xl px-3 py-2.5"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-px text-rose-300" />
            <span>{allocError}</span>
          </div>
        )}

        {!isEditable && (
          <div className="flex items-start gap-2 text-[11px] text-slate-300 bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-px text-slate-400" />
            <span>
              {phase === 'ended'
                ? 'Cycle Ended / Waiting for Next Payday. Naka-lock ang targets. Mag-log ng Income at pindutin ang Start Week 1 para sa bagong cycle.'
                : `Tapos na ang Week ${selectedWeek}. Naka-lock na ang targets nito.`}
            </span>
          </div>
        )}

        {/* ===== NATIRANG BUDGET (display lang) ===== */}
        <div className="rounded-2xl p-3.5 border border-cyan-400/25 bg-cyan-500/5 space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <PiggyBank className="w-3.5 h-3.5" /> Week {selectedWeek} Natirang Budget
                {isFinished && (
                  <span className="text-[9px] font-extrabold uppercase bg-slate-700 text-slate-200 px-1.5 py-0.5 rounded">
                    Final
                  </span>
                )}
              </div>
              <div className="text-xl font-black text-white">₱{fmt(selectedLeftover)}</div>
              <div className="text-[10px] text-slate-400">hindi nagastos sa ₱{fmt(selectedTotals.limit)} na target</div>
            </div>
            {bufferEnvelope && (
              <button
                type="button"
                onClick={() => bufferRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                title="Pumunta sa Buffer"
                className="shrink-0 text-right rounded-xl border border-violet-400/40 bg-violet-500/15 hover:bg-violet-500/25 px-2.5 py-1.5 transition active:scale-95"
              >
                <div className="flex items-center justify-end gap-1 text-[9px] font-extrabold uppercase tracking-wider text-violet-300">
                  <ShieldAlert className="w-3 h-3" /> Buffer
                </div>
                <div className="text-sm font-black text-violet-100 leading-tight">₱{fmt(bufferBalance)}</div>
                {bufferAbsorbedNow > 0 && (
                  <div className="text-[9px] font-bold text-violet-300/90 leading-tight">sinalo ₱{fmt(bufferAbsorbedNow)}</div>
                )}
              </button>
            )}
          </div>
          <p className="text-[10px] text-slate-400 leading-snug">
            Impormasyon lang ito (kasama ang overspend na sinalo ng Buffer). Walang binabago sa wallets. Nasa wallets mo na ang perang hindi nagastos.
          </p>
        </div>

        {regularEnvelopes.map((env) => {
          const IconComponent = ICON_MAP[env.icon] || Utensils;
          const limit = envLimit(env, selectedWeek);
          const spent = envSpent(env, selectedWeek);
          const covered = envCovered(env, selectedWeek);
          const remaining = envRemaining(env, selectedWeek); // kasama ang sinalo ng Buffer
          const isOver = remaining < 0;
          const pct = Math.min(100, (spent / (limit || 1)) * 100);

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
                  {renderName(env, `Spent ₱${fmt(spent)}`)}
                </div>

                <div className="flex items-center gap-2">
                  <div className="text-right mr-1">
                    <div className={`text-sm font-black ${isOver ? 'text-rose-400' : 'text-emerald-300'}`}>
                      {isOver ? `-₱${fmt(Math.abs(remaining))}` : `₱${fmt(remaining)}`}
                    </div>
                    <div className="text-[10px] text-slate-400">{isOver ? 'over' : 'left'}</div>
                  </div>

                  <div
                    className={`flex items-center border rounded-xl px-2 py-1 ${
                      isEditable ? 'bg-slate-950/80 border-white/10' : 'bg-slate-900/50 border-white/5'
                    }`}
                  >
                    <span className="text-[11px] text-slate-400 mr-0.5">₱</span>
                    {isEditable ? (
                      <TargetInput
                        value={limit}
                        onCommit={(v) => handleSetLimit(env.id, selectedWeek, v)}
                      />
                    ) : (
                      <span className="w-16 text-right text-xs font-extrabold text-slate-300">{fmt(limit)}</span>
                    )}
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
                      : 'bg-emerald-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              {covered > 0 && (
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-bold text-violet-200 bg-violet-500/15 border border-violet-400/30 rounded-lg px-2.5 py-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-violet-300" />
                  Sinalo ng Buffer: ₱{fmt(covered)}
                </div>
              )}
              {isOver && bufferEnvelope && (
                <div className="mt-2.5 text-[11px] text-rose-200 leading-snug">
                  Kulang ang Buffer para saluhin ang natitirang ₱{fmt(Math.abs(remaining))}. Mag-top up sa Buffer sa ibaba
                  at kusa itong sasaluhin.
                </div>
              )}
            </div>
          );
        })}

        {/* ===== BUFFER: iisang rollover fund, laging pinakababa ng listahan ===== */}
        {bufferEnvelope && (
          <div
            ref={bufferRef}
            className="rounded-2xl p-4 border-2 border-dashed border-violet-400/45 bg-gradient-to-br from-violet-600/25 via-slate-900 to-slate-950 shadow-xl space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="p-2 rounded-xl bg-violet-500/25 text-violet-200 shrink-0">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                {renderName(bufferEnvelope, 'Rollover fund')}
              </div>
              <span className="shrink-0 text-[9px] font-extrabold uppercase tracking-wider bg-violet-500/25 text-violet-200 border border-violet-400/40 px-2 py-1 rounded-full">
                Buffer • Rollover
              </span>
            </div>

            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300/80">Running balance</div>
                <div className="text-3xl font-black text-white leading-none mt-1">₱{fmt(bufferBalance)}</div>
              </div>
              <div className="text-right text-[10px] text-slate-400 leading-snug">
                <div>
                  Sinalo ngayong cycle: <span className="font-extrabold text-violet-200">₱{fmt(bufferAbsorbedNow)}</span>
                </div>
                <div>
                  Direktang nagastos: <span className="font-extrabold text-violet-200">₱{fmt(bufferSpentDirect)}</span>
                </div>
              </div>
            </div>

            <p className="text-[10px] text-slate-400 leading-snug">
              Iisang fund ito na hindi nagre-reset kada linggo o cycle. Kusa nitong sinasalo ang overspend ng ibang
              envelopes, at bumababa ang balance kapag may nasalo o nagastos mula rito.
            </p>

            <div className="space-y-2">
              <div className="flex gap-2">
                <div className="flex-1 flex items-center border border-violet-400/30 rounded-xl px-3 bg-slate-950/70">
                  <span className="text-xs text-slate-400 mr-1">₱</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="Top-up amount"
                    aria-label="Buffer top-up amount"
                    value={bufAmount}
                    onChange={(e) => {
                      setBufAmount(e.target.value);
                      setBufError('');
                    }}
                    {...numericInputProps}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        runBufferAction(onTopUpBuffer);
                      }
                    }}
                    className="w-full py-2.5 bg-transparent text-sm font-extrabold text-white placeholder:text-slate-500 placeholder:font-semibold focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => runBufferAction(onTopUpBuffer)}
                  className="px-4 bg-violet-500 hover:bg-violet-400 text-white text-xs font-extrabold rounded-xl flex items-center gap-1 transition active:scale-95"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" /> Top up
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>
                  Kukunin sa Unallocated Pool: <span className="font-bold text-slate-200">₱{fmt(unallocatedPool)}</span>{' '}
                  available
                </span>
                <button
                  type="button"
                  onClick={() => runBufferAction(onReturnBuffer)}
                  className="shrink-0 font-bold text-violet-300 hover:text-violet-200 underline underline-offset-4"
                >
                  Ibalik sa Pool
                </button>
              </div>
              {bufError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 text-xs font-bold text-rose-100 bg-rose-500/15 border border-rose-400/40 rounded-xl px-3 py-2.5 leading-snug"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-px text-rose-300" />
                  <span>{bufError}</span>
                </div>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleCreateEnvelope} className="flex gap-2 pt-1">
          <input
            type="text"
            placeholder="New envelope (e.g. Grocery)"
            value={newEnvName}
            onChange={(e) => setNewEnvName(e.target.value)}
            className="flex-1 min-w-0 p-2.5 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder={`Wk ${selectedWeek} ₱`}
            value={newEnvLimit}
            onChange={(e) => setNewEnvLimit(e.target.value)}
            {...numericInputProps}
            className="w-24 p-2.5 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            className="px-3.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold rounded-xl transition"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>
        <p className="text-[10px] text-slate-500 px-1 -mt-1">
          Ang bagong envelope ay lilitaw sa Week 1 at Week 2. Ang amount ay ilalaan para sa Week {selectedWeek} mula sa Unallocated Pool.
        </p>
      </div>

      {/* ===== MONTHLY BILLS SETUP (auto-spawn kada buwan, walang manual restore) ===== */}
      <div className="glass-card p-4 rounded-2xl border border-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <Receipt className="w-4 h-4 text-amber-400" /> Monthly Bills Setup
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300/80">
            {currentMonthKey} • Auto-spawns monthly
          </span>
        </div>

        <div className="space-y-1.5">
          {bills.length === 0 && (
            <div className="text-[11px] text-slate-500 px-1">Wala pang bills. Idagdag sa ibaba. Kusa silang babalik tuwing bagong buwan.</div>
          )}
          {bills.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between p-2.5 bg-slate-950/60 rounded-xl text-xs border border-white/5"
            >
              <div>
                <span className="font-bold text-white">{b.name}</span>
                <span className="text-slate-400 ml-2">Due {ordinal(b.dueDay)}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-amber-200">~₱{b.estimatedAmount.toLocaleString()}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                    b.isPaid ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-400/20 text-amber-300'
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
            inputMode="decimal"
            placeholder="Est. ₱"
            value={newBillAmount}
            onChange={(e) => setNewBillAmount(e.target.value)}
            {...numericInputProps}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <input
            type="number"
            min="1"
            max="31"
            inputMode="numeric"
            placeholder="Day"
            value={newBillDue}
            onChange={(e) => setNewBillDue(e.target.value)}
            {...numericInputProps}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <button type="submit" className="p-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl font-bold">
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* ===== DEBTS ===== */}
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
              <span className="font-bold text-purple-300">₱{d.remainingAmount.toLocaleString()} left</span>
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
            inputMode="decimal"
            placeholder="Total ₱"
            value={newDebtTotal}
            onChange={(e) => setNewDebtTotal(e.target.value)}
            {...numericInputProps}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <input
            type="number"
            inputMode="decimal"
            placeholder="Hulog/mo"
            value={newDebtMonthly}
            onChange={(e) => setNewDebtMonthly(e.target.value)}
            {...numericInputProps}
            className="p-2 text-xs rounded-xl bg-slate-900 border border-white/10 text-white placeholder:text-slate-500"
          />
          <button type="submit" className="p-2 bg-purple-500 hover:bg-purple-400 text-white rounded-xl font-bold">
            <Plus className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
