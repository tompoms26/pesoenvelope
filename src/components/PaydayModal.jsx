import React, { useState, useEffect } from 'react';
import { X, CalendarDays, Plus, Check } from 'lucide-react';
import { MAX_PAYDAYS, ordinal } from '../logic';
import { numericInputProps } from './numericInput';

// Modal para i-set ang payday day(s) kada buwan (hal. 15 at 30).
// onSave(days) -> null kapag success, o error message (string).
export default function PaydayModal({ isOpen, onClose, paydayDays = [], onSave }) {
  const [days, setDays] = useState([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDays(paydayDays);
      setInput('');
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const addDay = () => {
    const n = parseInt(input, 10);
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      setError('Maglagay ng araw mula 1 hanggang 31.');
      return;
    }
    if (days.includes(n)) {
      setError(`Nakalista na ang ${ordinal(n)}.`);
      return;
    }
    if (days.length >= MAX_PAYDAYS) {
      setError(`Hanggang ${MAX_PAYDAYS} payday lang kada buwan.`);
      return;
    }
    setDays([...days, n].sort((a, b) => a - b));
    setInput('');
    setError('');
  };

  const handleSave = () => {
    const err = onSave(days);
    if (err) {
      setError(err);
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-[#111827] border border-white/10 text-slate-100 rounded-t-3xl sm:rounded-3xl shadow-2xl animate-popIn">
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-white/10">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-sky-300 bg-sky-500/15 border border-sky-400/30 px-3 py-1 rounded-full">
            <CalendarDays className="w-3.5 h-3.5" /> Set Payday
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
          <p className="text-[11px] text-slate-400 leading-snug">
            Piliin ang araw ng sahod kada buwan (hal. <span className="font-bold text-slate-200">15</span> at{' '}
            <span className="font-bold text-slate-200">30</span>). Kapag mas maikli ang buwan, ang huling araw ng buwan
            ang gagamitin. Hindi nagbabago ang countdown kapag may pumasok na income o advance na sahod.
          </p>

          <div className="flex flex-wrap gap-2 min-h-[34px]">
            {days.length === 0 && <span className="text-xs text-slate-500 py-1.5">Wala pang payday.</span>}
            {days.map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-sky-400/15 border border-sky-300/30 text-xs font-extrabold text-sky-200"
              >
                Every {ordinal(d)}
                <button
                  type="button"
                  onClick={() => {
                    setDays(days.filter((x) => x !== d));
                    setError('');
                  }}
                  className="p-0.5 rounded-full hover:bg-white/15 text-sky-200"
                  aria-label={`Remove ${ordinal(d)}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="31"
              placeholder="Araw (1-31)"
              value={input}
              {...numericInputProps}
              onChange={(e) => {
                setInput(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addDay();
                }
              }}
              className="flex-1 p-3 rounded-xl border border-white/10 bg-slate-900 text-sm font-bold text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
            <button
              type="button"
              onClick={addDay}
              className="px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-extrabold flex items-center gap-1 transition active:scale-95"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" /> Add
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setDays([15, 30]);
              setError('');
            }}
            className="text-[11px] font-bold text-sky-300 hover:text-sky-200 underline underline-offset-4"
          >
            Gamitin ang 15th at 30th
          </button>

          {error && (
            <div
              role="alert"
              className="text-xs font-bold text-rose-100 bg-rose-500/15 border border-rose-400/40 rounded-xl px-3 py-2.5 leading-snug"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleSave}
            className="w-full py-3.5 rounded-2xl font-extrabold shadow-lg transition active:scale-[0.98] flex items-center justify-center gap-2 bg-gradient-to-r from-sky-400 to-cyan-400 text-slate-950"
          >
            <Check className="w-4 h-4 stroke-[2.5]" /> Save Payday
          </button>
        </div>
      </div>
    </div>
  );
}
