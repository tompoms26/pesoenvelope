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

## Ano ang Puwede Mong I-test Agad (Demo Mode)
- **Quick Add (`+` button sa gitna):** Mag-log ng *Expense*, *Income*, o *Transfer* (may optional ₱15 fee).
- **Cover from Buffer:** Pansinin na ang *For Office / Coffee* envelope ay naka-overspend (`-₱90`) sa sample data—pindutin ang **"Cover ₱90 from Buffer Envelope"** button para makita kung paano niya sinasalo ang negative budget.
- **Horizontal Bills + Pay Now:** I-scroll ang bills cards at pindutin ang **Pay Now** sa Meralco—editable ang amount, ibabawas sa wallet nang hindi nagagalaw ang weekly budget, at mawawala ang bill card pagkabayad.
- **Weekly Auto-Sweep Simulator:** Pumunta sa **Envelopes** tab at pindutin ang **Simulate New Week Reset** para makita kung paano napupunta ang natirang weekly budget sa *Leftover Pool*.

## Paano Ikabit ang Cloud Sync (Firebase)
1. Gumawa ng libreng project sa [Firebase Console](https://console.firebase.google.com/).
2. I-enable ang **Authentication (Google Sign-In)** at **Cloud Firestore**.
3. Kopyahin ang `firebaseConfig` keys at i-paste sa `src/firebase.js`.
