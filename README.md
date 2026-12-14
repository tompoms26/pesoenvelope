# PesoEnvelope — Weekly Budget & Monthly Bills PWA

## Paano Patakbuhin sa VS Code
1. I-extract ang `.zip` file at buksan ang `peso-envelope-pwa` folder sa **VS Code**.
2. Buksan ang terminal (`Ctrl + ~`) at i-run:
   ```bash
   npm install
   npm run dev
   ```
3. Buksan ang URL na lalabas (karaniwan `http://localhost:5173`).
   - *Tip:* Sa Chrome, pindutin ang `F12` -> `Toggle Device Toolbar` (`Ctrl+Shift+M`) para makita ang eksaktong mobile view sa Android!

## Paano Gumagana ang Budgeting (Zero-Based, 2-Week Cycle)

### 1. Unallocated Pool
**Unallocated Pool = Income − (Bayad na Bills + Bayad na Hulugan + Week 1 & Week 2 Targets + Buffer top-ups)**
- Nadadagdagan kapag nag-log ka ng **Income** (hal. +₱14,000 = +₱14,000).
- Ibinabawas agad ang bayad sa **Monthly Bills**, **Debts / Hulugan** (hal. ₱14,000 − ₱1,000 internet − ₱1,800 electricity & water = **₱11,200**), para ang totoong natitirang pondo lang ang ilalaan sa variable envelopes.
- Bawat peso na ilalaan mo bilang target sa isang envelope (Week 1 o Week 2) ay ibinabawas din hanggang maging ₱0. Hindi pwedeng lumampas sa laman ng pool (may malinaw na error). Kapag binawasan mo ang target, bumabalik ang pera sa pool.
- **Workflow:** Income → bayaran ang bills / hulugan → ilaan ang matitira sa variable envelopes. 
- **Hindi ito nagiging negative.** Kapag kulang ang pool sa bayad (hal. pool ₱500, bill ₱1,800), ang available lang ang ibabawas (₱500) at ₱0 ang pool. Naka-save kung magkano talaga ang naibawas, kaya eksakto ang pagbalik kapag na-edit o na-delete. Ang kulang ay **kusang ibinabawas** pagdating ng bagong Income, o kapag binawasan mo ang allocations (priority muna ang bills / hulugan). Hangga't kulang, may babala sa Envelopes tab.
- Kahit nauna ang bayad kaysa Income (o naka-allocate na ang lahat bago magbayad), tama pa rin ang kalalabasan: `pool = Income − bayad − allocations`, nang hindi nagiging negative.
- **Edit / Delete:** kapag in-edit ang bayad sa bill/hulugan, nag-a-adjust ang pool (ibinabalik ang dating ibinawas, tapos ibabawas ang bago). Kapag dinelete, ibinabalik ito nang buo.
- Hindi nakakaapekto sa pool: Transfer sa pagitan ng wallets, at ang regular na Expense (ang expense ay nasa envelope na).
- Hindi nauubos ang natirang pool: nananatili ito (carry-over) at madadagdagan kapag may bagong Income. Hindi ito kaugnay ng kabuuang wallet balance.

### 2. Week 1 / Week 2 (Manual Start)
- Pindutin ang **Start Week 1** sa araw ng sahod/cutoff at piliin ang petsa (hanggang ngayon lang, hanggang 14 days na nakalipas).
- **Day 1–7** = Week 1, **Day 8–14** = Week 2 (awtomatikong lilipat).
- Pagkatapos ng Day 14: **Cycle Ended / Waiting for Next Payday**. Walang Week 3/4/5 at walang auto-restart. Hihintayin nito ang susunod mong pindot ng Start Week 1, kahit advance o delayed ang sahod.
- Ang bagong Start Week 1 (kapag may umiiral nang cycle) ay nagre-reset ng targets at spent; ang Unallocated Pool ay nananatili.
- Ang expense ay napupunta sa aktibong week (Week 2 pa rin pagkatapos ng Day 14 hanggang may bagong Start).

### 3. Natirang Budget (Display Lang)
- Sa Envelopes tab, ipinapakita kung magkano ang **natirang hindi nagastos** ng bawat envelope at ng buong Week 1 / Week 2 (net ng overspend ng ibang envelope).
- **Impormasyon lang ito**: walang transaction na nagagawa at walang binabago sa wallets, kaya walang double counting. Nasa wallets mo na ang perang hindi nagastos.
- Kapag nag-Start Week 1 ulit, nagre-reset ang targets at spent. Hindi na naglilipat ang natirang budget kahit saan.

### 4. Monthly Bills (Auto-Spawn)
- Pagpalit ng buwan (`YYYY-MM`), awtomatikong babalik sa **UNPAID** ang lahat ng naka-setup na bills. Walang manual na Restore at walang duplicate.
- Sinusuri ito pag-open ng app, pag-balik sa tab, at kada minuto.

## Data Migration
- Awtomatiko at ligtas ang pag-upgrade ng lumang localStorage at Firestore data (`schemaVersion: 6`).
- Ang dating weekly limit/spent ng bawat envelope ay napupunta sa **Week 1**. Ang dating Leftover Pool ay nananatili bilang info lang (hindi nagagalaw ang wallets).
- Kung may **Leftover transaction** na nagawa ka sa nakaraang bersyon, makikita pa rin ito sa history bilang "Lumang Leftover entry". Pwede itong i-**delete** para maibalik ang wallet balance (hindi na pwedeng i-edit).
- Hindi nagagalaw ang wallets, debts, bills at transactions.
- **Pool adjustment (isang beses, schema 6):** ang **lumang income ng kasalukuyang buwan** (na-log bago ang Unallocated Pool) ay ibinibilang na sa pool; ang mas lumang buwan ay hindi kailanman ibibilang. Ang mga bayad na bills / hulugan simula sa unang araw ng buwan ng pinakaunang pool-credited income ay ibinabawas (pinakaluma muna, hindi lalampas sa laman ng pool). Ang mga data na na-migrate na ng nakaraang bersyon pero ₱0 pa rin ang pool ay kusang naaayos pagka-load. May notice kung ano ang nagbago (hal. ₱0 → ₱12,000), at hindi ito nauulit sa susunod na load.

## Ano ang Puwede Mong I-test Agad
1. Mag-log ng **Income** (+ button) at tingnan ang Unallocated Pool sa Envelopes tab.
2. Pindutin ang **Start Week 1**, tapos maglaan sa Week 1 at Week 2 hanggang ₱0.
3. Mag-log ng **Expense**, pwedeng mag-overspend at gamitin ang **Cover from Buffer**.
4. Para i-test ang Week 2 / Cycle Ended nang hindi naghihintay, pumili ng Start date na 8 o 14 na araw ang nakalipas.
5. Tingnan ang **Natirang Budget** card sa Envelopes tab (display lang) habang gumagastos ka.

## Paano Ikabit ang Cloud Sync (Firebase)
1. Gumawa ng libreng project sa [Firebase Console](https://console.firebase.google.com/).
2. I-enable ang **Authentication (Google Sign-In)** at **Cloud Firestore**.
3. Kopyahin ang `firebaseConfig` keys at i-paste sa `src/firebase.js`.

## Payday countdown, balance guards at neutral cards
- **Days Before Payday (Home):** i-set ang payday day(s) kada buwan (hal. 15 at 30) sa **Set**. Nakadepende lang ito sa naka-set na payday at sa petsa ngayon (`min(paydayDay, lastDayOfMonth)`), kaya hindi nagre-reset kapag may pumasok na income o advance na sahod.
- **Guards:** hindi tinatanggap ang amount na `<= 0`, at hindi tinutuloy ang bayad / expense / transfer kung kulang ang balance ng napiling card.
- **Neutral cards:** walang fixed role label at walang manual Adjust; ang balance ay initial balance + transactions lang.
- `npm test` ay nagra-run ng logic tests.

## Envelopes: rename, delete at Buffer
- Pencil icon sa tabi ng pangalan para i-rename (walang blangko / duplicate); trash icon para i-delete. Ang hindi pa nagagastos na allocation ng dinelete na envelope ay babalik sa Unallocated Pool (may confirmation). Protektado ang Buffer at laging nasa pinakababa.
- Walang spinner arrows ang number inputs; napipili ang laman kapag nag-focus para madaling palitan sa mobile.

## Walang Savings; Buffer bilang rollover fund; sariling mga card
- **Walang Total Savings / savings logic** (Home, Wallets, Quick Add). Cash flow na lang para sa gastusin, bills, hulugan at envelopes. Ang mga lumang savings entry sa history ay nananatili (delete-only).
- **Buffer = iisang rollover fund:** running `balance` na hindi nagre-reset kada linggo o cycle. Pinopondohan sa **Top up** mula sa Unallocated Pool (hindi pwedeng lumampas sa available na pool). Kusa nitong sinasalo ang overspend ng ibang envelopes, at bumababa ang balance kapag may nasalo o nagastos. Laging pinakababa ng listahan at protektado sa delete. May compact na Buffer pill sa tabi ng `Natirang Budget`.
- **Cards / Wallets:** isang starter card (Cash on Hand) lang. Idagdag ang mga aktwal mong ginagamit, i-edit (pangalan, uri, last 4) o i-remove. Hindi pwedeng i-remove ang card na may balance o ang huling card; may warning kapag may history pa.

## Swipe rows
Swipe a row right to edit, left to delete (envelopes, monthly bills, hulugan). Works by touch and by mouse drag. Buffer can only be renamed. Removing a bill or hulugan never changes past transactions or wallet balances.

## Delay bills
Ang bill na hindi nabayaran sa isang buwan ay nagiging DELAY (hiwalay na entry kada buwan, hindi nagpapatong ng halaga). Sa Pay Now, pipili ka: bayaran nang buo, o delay muna. Ang delay ay hindi nagre-reserve ng pera sa pool.
