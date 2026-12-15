# PesoEnvelope: Ayos sa Start Week 1 (nawawalang allocation)

## Ang bug
Kapag pinindot ang **Start Week 1 nang ikalawang beses** habang tumatakbo na ang cycle, binubura nito ang lahat ng targets sa envelopes **pero hindi ibinabalik ang pera sa Unallocated Pool**. Ang inilaan mo ay nawawala sa budget (nasa wallet pa rin ang pera, pero wala na sa pool o envelopes). Ang confirm message ay nagsasabi pa na "Mananatili ang Unallocated Pool." Ang unang pindot (cycle pa lang na "not started") ay tama: pinapanatili nito ang targets na inilaan bago mag-Start.

## Ang ayos (src/logic.js, src/App.jsx)
- **Ulit na pindot sa parehong petsa** habang tumatakbo ang cycle = walang binabago (may toast na "Naka-start na ang cycle sa petsang iyon").
- **Restart sa ibang petsa habang tumatakbo pa ang cycle:** ang **hindi pa nagagastos** na targets (limit - spent) ay **ibinabalik sa Unallocated Pool** bago mag-reset. Ang nagastos na at ang naka-lock na week ay hindi ibinabalik (parehong rule ng pag-delete ng envelope). Ang confirm ay nagpapakita na ng eksaktong halagang ibabalik (`cycleRestartRefund`).
- **Pagkatapos ng cycle (ended):** hindi nagbago. Nagre-reset ang targets at walang ibinabalik. Ang Buffer at wallets ay hindi ginagalaw sa lahat ng kaso.

## Tests
`npm test`: **80 tests, 0 fail** (74 dati + 6 bago). Na-verify na bumabagsak ang 3 sa mga ito kapag ibinalik ang lumang behavior.

## Paalala
Ang mga allocation na nabura na ng lumang bug ay **hindi awtomatikong naibabalik** ng update na ito.

---

# PesoEnvelope: Delay (overdue) Bills

## Ano ang bago
- **Hindi na basta nawawala ang bill na hindi nabayaran.** Sa pagpasok ng bagong buwan, ang bill na UNPAID noong nakaraang buwan ay nagiging **DELAY**. Bawat buwan ay **hiwalay na entry** (hal. Oct ₱1,200, Nov ₱1,200). Hindi pinagsasama sa iisang halaga.
- Kasama ang mga buwang nalampasan nang hindi nabuksan ang app. Hindi nade-delay ang mga buwan bago naidagdag ang bill (`startMonthKey`). Safety: hanggang 24 na buwan lang ang gagawin kada rollover (laban sa maling orasan ng device). Walang limit sa dami ng naipapatong sa paglipas ng panahon.
- Ang delay ay **hindi nagre-reserve ng pera** sa Unallocated Pool. Ang pool ay nababawasan lang kapag may aktwal na bayad.

## Pay Now sa bill na may delay
Nagtatanong ang app (`PayBillChooser`):
- **Bayaran nang buo**: lahat ng delay + ang kasalukuyang buwan.
- **Delay muna**: mga delay lang. UNPAID pa rin ang kasalukuyang buwan.
- Pwede ring pumili ng ilang buwan lang (checkboxes). Pagkatapos, sa Quick Add makikita ang halaga, wallet, ang saklaw ng bayad, at ang bawas sa Unallocated Pool bago i-save.
- **Ignore** (may confirm) sa bawat delay na buwan kung nabayaran na pala sa labas ng app. Walang pera o transaction na gagalaw.
- Isang transaction lang kada bayad. Nire-record nito ang `payCurrent` at `settledOverdue` (snapshot), kaya **reversible** ang edit at delete (bumabalik ang delay at ang UNPAID). Ang wallet at pool ay nababawasan ayon sa halaga ng transaction, at may balance guard sa wallet gaya ng dati.

## Saan makikita
- **Dashboard:** pulang babala na may kabuuang delay at mga bill; ang bawat bill card ay may total (delay + ngayong buwan) at "Delay: Nov 2026". Lumalabas din ang bill na bayad na ngayong buwan pero may delay pa.
- **Monthly Bills Setup:** "Delay: Oct 2026, Nov 2026 • ₱2,400" sa bawat bill. Ang pag-stop ng bill ay nagbababala rin tungkol sa delay.
- Toast pagpasok ng bagong buwan na nagsasabi kung ilang bill ang na-delay.

## Logic (src/logic.js)
`checkMonthlyRollover` (nagbabalik din ng `newOverdue`), `billDueSummary`, `overdueSummary`, `planBillPayment`, `dismissBillOverdue`, `formatMonthKey`, `monthsBefore`; `saveTransaction` at `applyTransactionEffect` ay sumusuporta sa `payCurrent` / `overdueMonths`. Ang mga lumang transaction at bills ay gumagana pa rin (migration, walang schema bump).

## Tests
`npm test`: **74 tests, 0 fail** (58 dati + 16 bago). Ang tests ay gumagamit na ng **fixed na orasan** (Dec 14, 2026) para hindi sila masira kapag lumipat ang tunay na buwan.

---

# PesoEnvelope: Swipe-to-reveal Edit / Delete

## Behavior
- **Swipe RIGHT** on a row reveals a circular **Edit** button on the left. **Swipe LEFT** reveals a circular **Delete** button on the right. The row slides (it is not resized), so its label stays readable.
- Works with **touch** and with **mouse / pen drag** on desktop (Pointer Events, one code path). Vertical gestures still scroll the page; dragging inside an amount input does not swipe.
- **Only one row is open at a time.** Swiping another row, tapping outside, tapping the open row, or pressing Escape snaps it back. Keyboard: focus a row, then Arrow Right (edit) / Arrow Left (delete) / Escape.

## Where it applies
1. **Envelopes:** swipe right = rename (same validation: blank, case-insensitive duplicate, max 30). Swipe left = delete (same confirm, Unallocated Pool refund and locked-week rules). **Buffer**: swipe right = rename only. It has no delete action, stays pinned at the bottom and keeps its rollover balance. The old inline pencil/trash icons were removed (swipe replaces them).
2. **Monthly Bills:** swipe right = edit name, estimated amount, due day. Swipe left = **stop** the bill. It never auto-spawns again; PAID history, wallets, pool and Buffer are untouched, and old payments can still be edited or deleted.
3. **Debts / Hulugan:** swipe right = edit name, total, monthly hulog (remaining is recomputed as total - paid; the total cannot go below what is already paid). Swipe left = delete; if payments exist it warns and requires confirmation. Payments stay in history and balances do not change.

## Logic (src/logic.js, src/swipe.js)
`addBill / updateBill / removeBill / billRemovalInfo`, `addDebt / updateDebt / removeDebt / debtRemovalInfo / debtPaymentSummary` (validation, duplicate names, due day 1-31, zero guard). `removeDebt` returns `code: 'HAS_PAYMENTS'` unless `acknowledgeHistory: true`. New debt payments to a deleted/unknown debt are now rejected. Gesture math and the one-open-row store are pure functions in `src/swipe.js`.

## Fixes found while testing
- The Day input's `max="31"` made the browser silently block submit before our validation message could show. The Add/Edit bill and hulugan forms now use `noValidate`.

## Tests
`npm test`: **58 tests, 0 fail** (41 existing + 17 new: bills, debts, envelope swipe rules, gesture math, open-row store).

---

# PesoEnvelope: Walang Savings, Buffer rollover fund, setable na cards

## Mga pagbabago
1. **Tinanggal ang Total Savings at savings logic.** Wala na ang Total Savings card at `+ / − Savings` sa Wallets, ang Savings tab sa Quick Add, at ang `totalSavings` sa state (tinatanggal ng migration). Hindi na pwedeng mag-log ng savings (may malinaw na error). Ang mga **lumang savings entry** sa history ay hindi na ma-edit pero pwedeng i-delete (ibinabalik ang wallet balance at pool). Tinanggal din ang `Savings paid` sa mga mensahe.
2. **Buffer = non-resetting rollover fund.**
   - May running `balance` ang Buffer (hindi weekly envelope; walang weekly target at hindi kasama sa weekly totals / Natirang Budget).
   - **Top up** mula sa Unallocated Pool, na may guard laban sa lampas sa available na pool at sa `<= 0` amount. May maliit na **Ibalik sa Pool** para sa pagkakamali.
   - **Kusang sinasalo** ang overspend ng ibang envelopes. Bumababa ang Buffer; ang envelope ay may `Sinalo ng Buffer: ₱X` at hindi na "over". Reversible: kapag na-edit/na-delete ang gastos o tinaasan ang target, ibinabalik sa Buffer ang sobrang nasalo. Kapag kulang ang Buffer, ang sobra ay "over" at kusang sasaluhin kapag nag-top up. Wala nang manual `Cover` button.
   - **Gastos direkta sa Buffer** (Expense -> Buffer): bumababa ang balance; may guard kapag lampas sa balance.
   - **Hindi nagre-reset sa Start Week 1** (targets, spent at sinalo lang ang nagre-reset). Naka-pin sa pinakababa, protektado sa delete, at may hiwalay na dashed violet na fund card (Buffer • Rollover) na may balance, sinalo / nagastos, at top-up input.
   - Ang lumang weekly Buffer ay awtomatikong ginagawang `balance` (hindi nagamit na allocation), kaya hindi nawawala ang pera.
3. **Buffer pill** sa kanang bahagi ng `Natirang Budget` box (balance + `sinalo ₱X`); i-tap para pumunta sa Buffer card.
4. **Setable na cards / wallets.** Isang starter card (Cash on Hand) na lang ang default sa bagong data (hindi ginagalaw ang mga card ng existing users). **Add** (pangalan, uri, last 4, initial balance), **Edit** (pangalan, uri, last 4; hindi ang balance) at **Remove** na may guard: bawal kung may balance pa o kung huling card; may warning/confirm kapag may history pa (nananatili ang mga transaction, lalabas na "Card"). Walang blangko / duplicate na pangalan.
5. **Pinanatili:** rename (pencil), delete ng envelope na may refund warning (walang refund kung zero, hindi ibinabalik ang nagastos o naka-lock na week, protektado ang Buffer), at walang spinner arrows sa number inputs.

## Hindi ginalaw
`schemaVersion` (6), Unallocated Pool logic, Days Before Payday + Set, wallet balance / zero guards, Firestore sync, dark neon glassmorphism UI.

## Mga binagong file
`src/logic.js`, `src/initialData.js`, `src/App.jsx`, `src/components/BudgetsTab.jsx`, `WalletsTab.jsx` (rewrite), `QuickAddModal.jsx`, `DashboardTab.jsx`, `tests/logic.test.mjs`, `README.md`, `CHANGES.md`.

---

# Nakaraang update (Envelope rename / delete, Buffer-last)

## PesoEnvelope: Envelope rename / delete, Buffer-last, cleaner Pool card, smoother amount inputs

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
