# PesoEnvelope: bug fix (Unallocated Pool = ₱0, BILLS PAID = −₱0)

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
