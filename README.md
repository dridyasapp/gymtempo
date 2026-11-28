# Tempo · Strength

Workout tracker (PWA) with live heart rate from a Garmin watch, breathing cues during each set, HR-based rest, strength statistics and export.

## Install on Android (5 minutes, free)

Web Bluetooth and installing to the home screen need **HTTPS**, so put the folder online once:

**Option A: Netlify Drop (easiest)**
1. On a computer, open https://app.netlify.com/drop
2. Drag this whole `tempo` folder onto the page. You get an `https://….netlify.app` address.

**Option B: GitHub Pages**
1. Create a new repository, upload every file in this folder.
2. Settings › Pages › Deploy from branch › `main` / root. You get `https://<you>.github.io/<repo>/`.

Then, on your Android phone:
1. Open that address in **Chrome**.
2. Menu ⋮ › **Add to Home screen / Install app**.
3. Open Tempo from the home screen. It now works offline.

## Connect your Garmin
1. On the watch: hold UP (or MENU) › Health & Wellness / Sensors › Wrist Heart Rate › **Broadcast Heart Rate** › START.
   (Menu names differ slightly by model. You can also enable "broadcast during activity" in activity settings.)
2. In Tempo: Home › heart card › **Connect Garmin / HR sensor** › pick your watch.
Any Bluetooth heart-rate strap (Polar, Wahoo, Coospo…) works the same way.
No sensor? Turn on **Demo mode** to try everything with a simulated heart rate.

## Privacy & security
- All data stays on the phone (browser storage). No account, no analytics, no ads.
- No network requests: the app loads no third-party code; the service worker only caches the app's own files.
- Strict Content Security Policy: only the app's own script can run.
- No `innerHTML`/`eval`; everything shown on screen is inserted as plain text. Imported backups are validated field by field.
- CSV export guards against spreadsheet formula injection.
- Back up from Profile › Back up (JSON); restore with Profile › Restore.

## Files
`index.html`, `app.js` (all logic), `sw.js` (offline cache), `manifest.json`, `icons/`, `fonts/`.

Fonts: Cormorant Garamond and Jost, SIL Open Font License 1.1 (via Fontsource).

Heart rate figures are training guidance only, not a medical device.
