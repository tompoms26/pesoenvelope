const currentMonthKey = (() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
})();

export const INITIAL_DATA = {
  schemaVersion: 6,
  currentMonthKey,
  weekStartDay: 'Monday', // legacy field: hindi na ginagamit (Start Week 1 na ang batayan), iniwan para hindi masira ang lumang data
  // Pera na wala pang "trabaho": nadadagdagan ng Income; binabawasan ng bayad sa bills / hulugan / savings
  // at ng allocations sa envelopes
  unallocatedPool: 0,
  // Cycle: Week 1 (Day 1-7) -> Week 2 (Day 8-14) -> Ended. Manual ang Start Week 1.
  cycle: {
    id: 'legacy',
    startDate: null,
  },
  // Legacy (display lang): dating swept leftover. Hindi na ginagamit at hindi nagagalaw ang wallets.
  leftoverPool: 0,
  totalSavings: 0,
  wallets: [
    // Primary Core Cards
    {
      id: 'w-gotyme',
      name: 'GoTyme Bank',
      type: 'bank',
      role: 'Salary Hub',
      last4: '4821',
      balance: 0,
      isExtra: false,
      gradient: 'from-emerald-400 via-teal-600 to-slate-900',
      badgeColor: 'bg-emerald-400/20 text-emerald-200 border-emerald-300/30',
    },
    {
      id: 'w-maya',
      name: 'Maya',
      type: 'savings',
      role: 'Savings Vault',
      last4: '9034',
      balance: 0,
      isExtra: false,
      gradient: 'from-cyan-400 via-emerald-600 to-slate-950',
      badgeColor: 'bg-cyan-400/20 text-cyan-200 border-cyan-300/30',
    },
    {
      id: 'w-gcash',
      name: 'GCash',
      type: 'ewallet',
      role: 'Bills & Debts',
      last4: '7712',
      balance: 0,
      isExtra: false,
      gradient: 'from-blue-500 via-indigo-700 to-slate-950',
      badgeColor: 'bg-blue-400/20 text-blue-200 border-blue-300/30',
    },
    {
      id: 'w-hellomoney',
      name: 'HelloMoney',
      type: 'ewallet',
      role: 'Tithes',
      last4: '3189',
      balance: 0,
      isExtra: false,
      gradient: 'from-violet-500 via-purple-700 to-slate-950',
      badgeColor: 'bg-violet-400/20 text-violet-200 border-violet-300/30',
    },
    {
      id: 'w-cash',
      name: 'Cash on Hand',
      type: 'cash',
      role: 'Physical Cash',
      last4: 'CASH',
      balance: 0,
      isExtra: false,
      gradient: 'from-amber-400 via-orange-600 to-stone-900',
      badgeColor: 'bg-amber-400/20 text-amber-200 border-amber-300/30',
    },

    // Extra Cards
    {
      id: 'w-unionbank',
      name: 'UnionBank',
      type: 'bank',
      role: 'Extra Bank',
      last4: '6509',
      balance: 0,
      isExtra: true,
      gradient: 'from-orange-500 via-amber-700 to-slate-950',
      badgeColor: 'bg-orange-400/20 text-orange-200 border-orange-300/30',
    },
    {
      id: 'w-maribank',
      name: 'MariBank',
      type: 'bank',
      role: 'Extra Digital Bank',
      last4: '1128',
      balance: 0,
      isExtra: true,
      gradient: 'from-rose-500 via-pink-700 to-slate-950',
      badgeColor: 'bg-rose-400/20 text-rose-200 border-rose-300/30',
    },
    {
      id: 'w-grabpay',
      name: 'GrabPay',
      type: 'ewallet',
      role: 'Extra E-Wallet',
      last4: '8840',
      balance: 0,
      isExtra: true,
      gradient: 'from-lime-500 via-green-700 to-slate-950',
      badgeColor: 'bg-lime-400/20 text-lime-200 border-lime-300/30',
    },
  ],
  envelopes: [
    // limits / spentByWeek = target at nagastos para sa Week 1 at Week 2 ng kasalukuyang cycle
    { id: 'env-food', name: 'Food & Meals', limits: { 1: 0, 2: 0 }, spentByWeek: { 1: 0, 2: 0 }, isBuffer: false, icon: 'Utensils', accent: 'emerald' },
    { id: 'env-baon', name: 'Baon / Transpo', limits: { 1: 0, 2: 0 }, spentByWeek: { 1: 0, 2: 0 }, isBuffer: false, icon: 'Bus', accent: 'cyan' },
    { id: 'env-office', name: 'For Office / Coffee', limits: { 1: 0, 2: 0 }, spentByWeek: { 1: 0, 2: 0 }, isBuffer: false, icon: 'Briefcase', accent: 'amber' },
    { id: 'env-buffer', name: 'Buffer / Oops', limits: { 1: 0, 2: 0 }, spentByWeek: { 1: 0, 2: 0 }, isBuffer: true, icon: 'ShieldAlert', accent: 'violet' },
  ],
  bills: [],
  debts: [],
  transactions: [],
};