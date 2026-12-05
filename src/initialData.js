const currentMonthKey = (() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
})();

export const INITIAL_DATA = {
  schemaVersion: 6,
  currentMonthKey,
  weekStartDay: 'Monday', // legacy field: hindi na ginagamit (Start Week 1 na ang batayan), iniwan para hindi masira ang lumang data
  // Pera na wala pang "trabaho": nadadagdagan ng Income; binabawasan ng bayad sa bills / hulugan,
  // ng allocations sa envelopes at ng top-up sa Buffer
  unallocatedPool: 0,
  // Cycle: Week 1 (Day 1-7) -> Week 2 (Day 8-14) -> Ended. Manual ang Start Week 1.
  cycle: {
    id: 'legacy',
    startDate: null,
  },
  // Legacy (display lang): dating swept leftover. Hindi na ginagamit at hindi nagagalaw ang wallets.
  leftoverPool: 0,
  // Payday day(s) ng buwan (hal. [15, 30]). Para lang sa countdown ng DAYS BEFORE PAYDAY; walang epekto sa pera.
  paydayDays: [],
  // Isang starter card lang. Idagdag ang mga aktwal mong ginagamit sa Wallets tab (pwedeng i-edit / i-remove).
  wallets: [
    {
      id: 'w-cash',
      name: 'Cash on Hand',
      type: 'cash',
      last4: 'CASH',
      balance: 0,
      gradient: 'from-amber-400 via-orange-600 to-stone-900',
      badgeColor: 'bg-amber-400/20 text-amber-200 border-amber-300/30',
    },
  ],
  envelopes: [
    // limits / spentByWeek = target at nagastos para sa Week 1 at Week 2 ng kasalukuyang cycle.
    // covered = bahagi ng overspend na kusang sinalo ng Buffer. Ang Buffer ay rollover fund: running `balance` (hindi nagre-reset).
    { id: 'env-food', name: 'Food & Meals', limits: { 1: 0, 2: 0 }, spentByWeek: { 1: 0, 2: 0 }, covered: { 1: 0, 2: 0 }, isBuffer: false, icon: 'Utensils', accent: 'emerald' },
    { id: 'env-baon', name: 'Baon / Transpo', limits: { 1: 0, 2: 0 }, spentByWeek: { 1: 0, 2: 0 }, covered: { 1: 0, 2: 0 }, isBuffer: false, icon: 'Bus', accent: 'cyan' },
    { id: 'env-office', name: 'For Office / Coffee', limits: { 1: 0, 2: 0 }, spentByWeek: { 1: 0, 2: 0 }, covered: { 1: 0, 2: 0 }, isBuffer: false, icon: 'Briefcase', accent: 'amber' },
    { id: 'env-buffer', name: 'Buffer / Oops', limits: { 1: 0, 2: 0 }, spentByWeek: { 1: 0, 2: 0 }, isBuffer: true, balance: 0, icon: 'ShieldAlert', accent: 'violet' },
  ],
  bills: [],
  debts: [],
  transactions: [],
};