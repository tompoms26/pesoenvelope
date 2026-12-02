# PesoEnvelope: Envelope rename / delete, Buffer-last, cleaner Pool card, smoother amount inputs

## Mga pagbabago
1. **Rename envelope (pencil icon):** nasa tabi ng pangalan ng bawat envelope sa Envelopes tab (Enter = save, Esc = cancel). Hindi nagbabago ang `Spent`, left, Week 1 / Week 2 allocations at `BUFFER` flag. Bawal ang blangko, duplicate (hindi case-sensitive) at lampas 30 characters. Naka-sync sa state, localStorage at Firestore. Ang Buffer ay pwede ring i-rename pero Buffer pa rin.
2. **Delete envelope (trash icon):** para sa lahat ng envelope maliban sa Buffer (walang trash icon ito at may proteksyon din sa logic). May confirmation na nagsasabi kung magkano ang babalik sa **Unallocated Pool** (Week 1 at Week 2), at kapag nag-confirm ay naibabalik ito at nawawala ang envelope.
   - Ang ibinabalik ay ang **hindi pa nagagastos** na allocation (`limit - spent`, hindi bababa sa 0) ng mga week na pwede pang baguhin. Ang nagastos na ay wala na sa wallets, at ang tapos na (locked) na week ay hindi ibinabalik, gaya ng leftover pagkatapos ng cycle. Kaya hindi nagkakaroon ng "pekeng" pera ang pool.
   - Nananatili sa Recent Transactions ang mga nagastos na sa dinelete na envelope (lalabas na "Deleted envelope"). Hindi na ito kasama sa Reports.
3. **Buffer laging pinakababa:** sa Add, Delete, Rename at sa pag-load ng lumang data (`sortBufferLast`, idempotent).
4. **Unallocated Pool card:** tinanggal ang formula instruction, ang `BILLS / HULUGAN / SAVINGS PAID` tiles at ang kaugnay na note. Nanatili ang halaga, ang status badge, ang Week 1 / Week 2 allocated, at ang babala kapag may bayad na hindi pa sakop ng pool.
5. **Number inputs:** walang spinner arrows (`-webkit-inner/outer-spin-button`, `appearance: textfield`) sa lahat ng number inputs. Kapag nag-focus, napipili ang buong laman (kaya mapapalitan ang `0` o default nang walang backspace), at hindi nagbabago ang halaga kapag nag-scroll sa ibabaw ng input. Nanatili ang numeric keypad (`inputMode`) at ang `<= 0` amount guard (`src/components/numericInput.js`).
6. **Natirang Budget box:** inilipat sa itaas ng listahan ng envelopes (sa ilalim ng week header at mga alert), kaya agad itong makita kahit dumami ang envelopes.

Dagdag: ang pagdagdag ng envelope na may kaparehong pangalan ay tinatanggihan na rin (para pareho sa rename).

## Hindi ginalaw
`schemaVersion` (6), Unallocated Pool logic, Days Before Payday + Set, wallet balance / zero guards, Firestore sync, at ang dark neon glassmorphism UI.

## Mga binagong file
`src/logic.js`, `src/App.jsx`, `src/index.css`, `src/components/BudgetsTab.jsx`, `QuickAddModal.jsx`, `WalletsTab.jsx`, `PaydayModal.jsx`, `DashboardTab.jsx` (fallback na pangalan lang), bagong `src/components/numericInput.js`, `tests/logic.test.mjs` (26 tests na), `CHANGES.md`, `README.md`.

## Paano i-test
`npm install` -> `npm test` (26 tests) -> `npm run dev`. Sa Envelopes: pencil para i-rename, trash sa envelope na may allocation para makita ang warning at ang pagbalik sa pool, at mag-add ng bagong envelope (nasa itaas pa rin ng Buffer).

---

# Nakaraang update (Payday countdown, balance guards, neutral cards)

## PesoEnvelope: Payday countdown, compact bills, balance guards, neutral cards

## Mga pagbabago
1. **DAYS BEFORE PAYDAY (Home):** pinalitan nito ang `TOTAL SAVINGS` card sa tabi ng `WALLETS TOTAL`. May **Set** button/modal para sa payday day(s) kada buwan (hal. 15 at 30, hanggang 4). Naka-save sa state (`paydayDays`), localStorage at Firestore. Ang bilang ay galing lang sa naka-set na payday at sa petsa ngayon, gamit ang `min(paydayDay, lastDayOfMonth)` (hal. 30 -> Feb 28/29). **Hindi ito naaapektuhan ng income, transactions o Start Week 1.** Ang Total Savings ay nasa Wallets tab pa rin (at ang Savings sa Quick Add).
2. **Upcoming Monthly Bills:** mas compact na cards (3 kasya sa isang view; horizontal scroll pa rin kapag mas marami).
3. **Debts / Hulugan:** tinanggal ang `Suggested hulugan ... • Due ...` line.
4. **Zero / invalid amount guard:** ang amount na `<= 0` (o hindi number) ay hindi nagiging transaction; may malinaw na error.
5. **Insufficient balance guard:** bago ang bayad sa bill / hulugan, expense, savings deposit at transfer (kasama ang fee), chine-check ang balance ng napiling card. Kung kulang, walang magagalaw sa wallets / transactions / pool at lalabas ang available vs kailangan. Sa edit, ibinabalik muna ang dating bayad bago i-check. May live warning din sa Quick Add.
6. **Neutral na cards:** tinanggal ang `role` labels (Salary Hub, Savings Vault, Bills & Debts, Tithes, Physical Cash, Extra Bank / Digital Bank / E-Wallet) sa cards, dropdowns at Add Card form. Tinatanggal din ng migration ang `role` sa lumang data. Wala nang hardcoded na GCash / Maya na default sa pagbabayad: ang default ay ang unang card na sapat ang balance, at palitan mo kahit kailan.
7. **Tinanggal ang manual Adjust** sa Wallets. Ang balance ay initial balance + transactions lang.

## Hindi ginalaw
`schemaVersion` (nananatiling **6**, gaya ng nasa zip), Unallocated Pool logic, `rebalancePool`, Firestore sync (`commit` / `onSnapshot`), at ang dark neon glassmorphism UI. Ang `paydayDays` ay idinagdag sa migration nang walang schema bump (idempotent; ang lumang data ay default na `[]`).

## Mga binagong file
`src/logic.js`, `src/initialData.js`, `src/App.jsx`, `src/components/DashboardTab.jsx`, `src/components/WalletsTab.jsx`, `src/components/QuickAddModal.jsx`, bagong `src/components/PaydayModal.jsx`, bagong `tests/`, `package.json` (`npm test` script), `CHANGES.md`.

## Paano i-test
- `npm install` -> `npm run dev`; `npm test` para sa logic tests (15 tests: payday, zero amount, balance guard, pool).
- Home -> **Set** sa Days Before Payday -> 15 at 30 -> Save. Mag-log ng income: hindi magbabago ang bilang.
- Pay Now sa bill na mas malaki sa balance ng card -> may warning at walang nagbabago.

---

# Nakaraang update (schema 6)

## PesoEnvelope: bug fix (Unallocated Pool = ₱0, BILLS PAID = −₱0)

## Ano ang sanhi (na-reproduce ko sa totoong logic)
Ang income at bill mo ay na-log **bago** ang update na may Unallocated Pool:
1. Walang `poolCredit` ang lumang income, kaya **hindi ito kailanman napasok sa pool** (₱0).
2. Ang bill ay minarkahan ng nakaraang migration bilang "hindi naka-link" (`poolDebit: null`), at ang mga **BILLS / HULUGAN / SAVINGS PAID** ay nagpapakita ng *naibawas sa pool*, hindi ng *binayad*, kaya −₱0 kahit PAID na.
3. Hiwalay na bug na nakita ko: kapag nauna ang bayad kaysa income (o naka-allocate na ang lahat), hindi na ito nababawasan kahit dumating na ang income.

## Mga ayos (`schemaVersion: 6`)
- **Legacy income:** ang lumang income ng **kasalukuyang buwan** ay ibinibilang na sa pool (`poolCredit: true`). Ang mas lumang buwan ay minamarkahang `poolCredit: false` at hindi kailanman ibibilang (kaya walang inflation).
- **Stale schema 5 / lumang data:** sa migration, ang mga bayad na dating `poolDebit: null` ay sinusuri ulit. Ang mga data na ₱0 ang pool ay kusang naaayos pagka-load (hal. ₱0 → ₱12,000). May notice sa app, at isang beses lang ito mangyayari (idempotent; ang schema 6 na data ay hindi na ginagalaw).
- **Catch-up (`rebalancePool`):** ang bayad na kulang ang naibawas (nauna ang bayad, o naka-allocate na ang lahat) ay kusang dinadagdagan ng bawas pagdating ng Income, pagbura ng ibang bayad, o pagbawas ng allocation. Priority muna ang bills / hulugan / savings, pinakaluma muna. Hindi nagiging negative ang pool at laging tama ang equation: `pool = Income − Σ poolDebit − allocations`.
- **BILLS / HULUGAN / SAVINGS PAID:** ang ipinapakita ay ang **aktuwal na binayad ngayong buwan** (`priorityPaid`). Ang buwan ay galing sa orasan ng device, kaya walang mismatch sa `monthKey`.
- **Babala sa Envelopes tab** kapag may bayad na hindi pa sakop ng pool ("May ₱X na bayad ... kusa itong ibabawas pagdating ng bagong Income ..."). Ang preview sa Quick Add ay nagpapaliwanag din nito.
- Ang sagot mo sa workflow (income → priority payments → ilaan ang matitira) ay ang default na daloy. Hindi hinaharangan ang pagbabayad ng bill.

## Mga binagong file
| File | Ano ang nagbago |
|---|---|
| `src/logic.js` | `creditLegacyIncome`, `rebalancePool`, `priorityPaid`, `poolShortfall`, `poolMigrationChange`; ang `migrateState` ay may version gate; `SCHEMA_VERSION = 6` |
| `src/initialData.js` | `schemaVersion: 6` |
| `src/App.jsx` | bagong notice (₱before → ₱after) |
| `src/components/BudgetsTab.jsx` | PAID chips = aktuwal na binayad; babala kapag may hindi pa sakop |
| `src/components/QuickAddModal.jsx` | mas malinaw na text kapag kulang ang pool |
| `README.md`, `CHANGES.md` | na-update |

Hindi binago: `DashboardTab.jsx`, `ReportsTab.jsx`, `WalletsTab.jsx`, `firebase.js`, `main.jsx`, configs, `public/`, `package.json`.

## Paano i-test sa local
- **Gamit ang kasalukuyang (luma) data mo:** i-run ang app. Dapat kusang maging tama ang pool (hal. ₱14,000 income − ₱2,000 electricity = ₱12,000) at lalabas ang notice. Ang BILLS PAID ay ₱2,000.
- **Fresh start (reset):** Income → bayaran ang bill/hulugan/savings → tingnan ang Envelopes tab → ilaan ang matitira.
