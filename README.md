# Ajay Trader's – Price List & Billing (web app)

Plumbing + Electrical price list (3,204 items from your Finolex, Havells and REO lists), search, edit / add / delete rates,
estimate & final-bill maker with print/PDF + WhatsApp, and Google Sheet sync between phones/PCs.
Works offline and can be installed on a phone ("Add to Home screen") like an app.

## 1. Put it on GitHub Pages (5 minutes)
1. Create a GitHub account → **New repository** (e.g. `ajay-traders`, Public).
2. Click **Add file → Upload files**, drag **everything inside this folder** (index.html, app.js, style.css, catalog.json, logo.png, sw.js, manifest.webmanifest, icons/ and apps-script/) → **Commit**.
3. Repository **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: main / (root) → Save**.
4. After ~1 minute your app is live at `https://<your-username>.github.io/ajay-traders/`.
5. On Android Chrome: open the link → ⋮ menu → **Install app / Add to Home screen**.

## 2. Google Sheet sync (so every device shows the same rates and bills)
1. Create a new Google Sheet (name it "Ajay Traders Data").
2. **Extensions → Apps Script**. Delete the sample code, paste all of `apps-script/Code.gs`.
3. **Save**. (No password needed.)
4. **Deploy → New deployment → ⚙ Web app** → Execute as: **Me**, Who has access: **Anyone** → Deploy → allow permissions
   (Advanced → Go to project (unsafe) → Allow). Copy the **Web app URL**.
5. In the app: ⚙ Settings → paste **Web app URL** → Save settings.
6. On the first device press **Upload full catalogue to Sheet** once (puts all items in the sheet so you can also edit rates there).
7. On every other device just enter the same URL – items, rates, estimates and bills appear automatically.
Sync runs automatically a few seconds after every change and when you open the app.

If you change the script later: Deploy → Manage deployments → ✎ → New version.

## Notes
* **My rate vs List price** – the PDFs give list prices (MRP). Set a trade discount % per brand in Settings, or type your own selling rate on any item (✎). *Bulk price update* changes all items currently shown by ±%.
* Prices come from: Havells Consumer Lighting (1 Oct 2026), REO/EWA revised list, Finolex price list (printed "w.e.f. 1st March 2023" – old, please update).
* REO wires/cables are "price on request" in the REO list – set your own rate on them.
* To refresh with a new PDF price list, send it to Claude to regenerate `catalog.json`.

## Build an Android APK (PWABuilder)

1. Turn on GitHub Pages: repo **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**. Wait ~1 minute.
2. Open https://ajaynepte.github.io/ajay-traders/ in a browser to confirm the app loads.
3. Go to https://www.pwabuilder.com, paste that URL, press **Start**.
4. When the report shows manifest + service worker + icons as OK, press **Package for stores → Android**.
5. Keep the defaults (package ID e.g. `io.github.ajaynepte.ajaytraders`), press **Generate**, and download the zip. It contains the `.apk` (install directly on a phone) and `.aab` (for Play Store), plus the signing key. **Keep the signing key safe.**

The repo already includes the manifest, maskable + standard icons (from the Ajay Trader's logo), screenshots, and the service worker PWABuilder checks for.
