# OfflineMate

OfflineMate is a local-first notes and hybrid AI web application built with **Vite + TypeScript** and **Firebase AI Logic** for the `#BuildHybridAI 2026` hackathon.

## Project Reuse & Constraints
- **Firebase Project:** `Hybrid AI Lab` (`hybrid-ai-lab-13f06`) using the existing registered Web App.
- **Billing / Plan:** **Spark (no-cost)** plan only. Cloud inference uses `gemini-3.5-flash-lite` via `GoogleAIBackend` (Gemini Developer API free tier). No Blaze-only models or Vertex AI backend are used.
- **AI Routing:**
  - **Detailed (cloud-first)** (default): tries `InferenceMode.ONLY_IN_CLOUD` first and falls back to `InferenceMode.ONLY_ON_DEVICE` only when offline or on a network transport failure. App Check/quota/HTTP errors stay visible.
  - **Local-first (works offline)**: uses `InferenceMode.PREFER_ON_DEVICE`.
  - Every response displays the actual SDK `result.response.inferenceSource` (`ON_DEVICE` vs `IN_CLOUD`).
- **Local File Import (`.txt` / `.md`):** Reads text in-browser via the File API and saves locally in IndexedDB (`offlinemate-db`) with optional metadata (`source`, `filename`, `wordCount`). Uses a **provisional 5,000-word limit** (unverified against real 2–3 page latency and on-device context limits; to be adjusted after measurement). Full selected document text is sent with the question in cloud-first mode (no chunking or explicit context caching).

## Setup Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` (already gitignored) and fill in the `Hybrid AI Lab` Web App configuration:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_MEASUREMENT_ID`
   - `VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN=true` (local dev only)
   - `VITE_FIREBASE_FALLBACK_MODEL=gemini-3.5-flash-lite`

3. **Run development server:**
   ```bash
   npm run dev
   ```

4. **Typecheck & production build:**
   ```bash
   npm run build
   ```

5. **Local production preview (no deploy):**
   ```bash
   npm run preview
   ```
   Or test the Firebase Hosting config (`firebase.json` rewrites/headers) locally without publishing:
   ```bash
   npx firebase-tools emulators:start --only hosting
   ```

## Shareable Hosting Preparation (Firebase Hosting — Not Published)
- **Status:** Local Hosting config is prepared in `firebase.json` (static `dist` output, SPA rewrite to `/index.html`, `Cache-Control: no-cache` on `/index.html`, `/sw.js`, and `/manifest.webmanifest`, and immutable caching on `/assets/**`) and `.firebaserc` (pointing to `hybrid-ai-lab-13f06`). **Nothing has been deployed or published.**
- **Blocker Before Publishing (Production App Check):**
  - `src/firebase.ts` only activates the App Check debug token in `vite` dev mode (`import.meta.env.DEV`). Production builds (`dist/`) require a reCAPTCHA Enterprise site key in `VITE_FIREBASE_RECAPTCHA_SITE_KEY`, which is currently unset.
  - Without `VITE_FIREBASE_RECAPTCHA_SITE_KEY`, `npm run build` sets `currentAppCheckMode = "not_configured"` and production cloud AI (`IN_CLOUD`) requests will fail App Check enforcement.
  - Before any future deploy: create a reCAPTCHA Enterprise site key for `hybrid-ai-lab-13f06.web.app` / `hybrid-ai-lab-13f06.firebaseapp.com`, register it in Firebase Console → **App Check → Apps**, add `VITE_FIREBASE_RECAPTCHA_SITE_KEY=...` to `.env.local`, and re-run `npm run build`.
- **Expected Shareable URL:** If deployed later, Firebase Hosting serves on `https://hybrid-ai-lab-13f06.web.app` (and `https://hybrid-ai-lab-13f06.firebaseapp.com`).
- **Notes Remain Per-Browser & Private:** Sharing the website URL does **not** share notes. Each visitor's notes stay in their own browser's IndexedDB (`offlinemate-db`). Use **Export all notes** / **Restore backup (.json)** or **Download .txt** to move notes between browsers or devices.
- **Spark Quota Caveat:** The Firebase Spark (no-cost) plan has limited Hosting storage and monthly data transfer quotas.

## App Check Debug Token Registration (Local Development)
Firebase automatically enforces App Check for Firebase AI Logic. When running on `localhost` with `VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN=true`:
1. Start `npm run dev` and open the app in your browser.
2. Open DevTools Console and locate the log line:
   `AppCheck debug token: "<uuid>"`
3. In the Firebase Console for `hybrid-ai-lab-13f06`:
   - Go to **Build / Security > App Check > Apps**.
   - Open the overflow menu on your registered Web App and choose **Manage debug tokens**.
   - Register the generated UUID.
4. Keep debug tokens private and never commit them or `.env.local`.

## Known Limitations
- **On-Device Browser/Hardware Support:** Requires **Chrome Desktop 139+** with the Prompt API / Gemini Nano enabled (`chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`), >= 22 GB free disk space on the Chrome profile volume, and either a GPU with > 4 GB VRAM or >= 16 GB RAM + >= 4 CPU cores. Mobile browsers are unsupported for on-device inference.
- **Model Version:** Chrome's `LanguageModel.availability()` does not report whether the downloaded model is "Gemini Nano 4" or another Nano variant; do not assume Nano 4 without direct browser diagnostics verification.
- **Single-Turn Only On-Device:** Multi-turn chat, audio/video/PDF inputs, and tool calling are not supported on-device and are excluded.
- **On-Device Input Limit:** `@firebase/ai` (`3.1.0`) does not expose Chrome Prompt API session `contextUsage`/`contextWindow` before `generateContent()`, and reading them directly requires opening an extra `LanguageModel.create()` session. OfflineMate never truncates notes; if a note exceeds the device's context window, it catches `QuotaExceededError` and shows a friendly message.

## Manual Test Steps (User's Google Chrome)
*(These steps require your own Google Chrome desktop browser with your registered App Check debug token and downloaded on-device model.)*

1. **Start the app online:** Run `npm run dev` in `offlinemate` and open `http://localhost:5173` in Google Chrome. Save a short note or import a `.txt`/`.md` file.
2. **Test notes & search offline:** Open Chrome DevTools (`F12`) -> **Network** tab -> set throttling to **Offline**. Verify your notes remain visible and **Search Notes (Offline)** finds them by title, filename, and content.
3. **Ask a question offline:** With DevTools **Offline** still active (and **Technical status** showing `Prompt API: On-Device Ready`), select a saved/imported note, click **Summarize** -> **Ask OfflineMate**, and confirm the response shows `inferenceSource: ON_DEVICE` (or a friendly too-long message if the document exceeds the device's context window).
4. **Reconnect & verify cloud:** Set DevTools **Network** back to **No throttling**, ensure **Answer style** is **Detailed (cloud-first)**, ask a question, and confirm the response shows `inferenceSource: IN_CLOUD`.

## Status Checklist

### Completed (Implementation)
- [x] Vite + TypeScript app shell, `.env.local` + `.gitignore` reusing `hybrid-ai-lab-13f06`
- [x] IndexedDB local notes CRUD (`offlinemate-db`), offline case/whitespace-insensitive search, and `.txt`/`.md` browser import with provisional 5,000-word limit
- [x] Ask OfflineMate UI with note selection, quick actions (`Summarize`, `Make shorter`, `Find key points`), safe Markdown rendering, and dynamic privacy notice
- [x] `Detailed (cloud-first)` default (`ONLY_IN_CLOUD` + network-only `ONLY_ON_DEVICE` fallback) and `Local-first` (`PREFER_ON_DEVICE`)
- [x] Offline too-long-input (`QuotaExceededError`) detection and friendly error handling without silent truncation (Task C)
- [x] Standard Web App Manifest and same-origin app-shell Service Worker (`sw.js`, excluding Firebase/API requests)
- [x] Responsive phone layout (360–390px) and desktop layout
- [x] Local Firebase Hosting preparation (`firebase.json` and `.firebaserc` for `hybrid-ai-lab-13f06`; not published)
- [x] **LocalNote redesign** — renamed visible branding to "LocalNote", implemented 4-screen SPA (Home, Notes, AI Assistant, Settings) with hash-based routing (`#home`, `#notes`, `#assistant`, `#settings`), warm notebook aesthetic, responsive mobile layout (360px+, no horizontal overflow); all existing features preserved (Task #50)
- [x] **LocalNote polish (Task #52)** — added first-use starter card & Notes empty state with browser-only storage/backup guidance, accessible mobile bottom navigation bar with visible labels and safe-area clearance, clear AI source headlines (`inferenceSource` preserved), loading spinner + `30+ seconds` local timing note, and friendly AI error summary with collapsed `<details>` technical output
- [x] **LocalNote app icons & browser branding (Task #53)** — added SVG favicon (`/favicon.svg`), PWA icons (`/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-512-maskable.png`), `/apple-touch-icon.png`, updated `index.html` / `manifest.webmanifest`, and pre-cached icons in `sw.js`
- [x] **Fresh folded-L LocalNote logo & publish (Task #58 & Task #59)** — minimal folded-page `L` ribbon mark with warm paper (`#f5f3ef` / `#e2ddd8`), dark ink (`#1c1917`), and amber bookmark tab (`#fbbf24`) across header `.logo-mark`, prominent right-aligned Home hero logo (`#hero-logo-mark`, 140×140 desktop / 80×80 phone alongside left-grouped copy & actions), `/favicon.svg`, PWA PNG icons, `/apple-touch-icon.png`, SW cache (`offlinemate-shell-v8`), deployed to `https://localnote-90b88.web.app`

### In Progress
- [ ] None (implementation for Tasks A, B, and C complete)

### Planned
- [ ] Real 2–3 page document latency and on-device context-limit measurements
- [ ] Hackathon submission assets (demo video, public repo check)

### Tested (Verified)
- [x] `npm run build` (`tsc --noEmit && vite build`)
- [x] Live Chrome verification (user-reported): `IN_CLOUD` (`gemini-3.5-flash-lite`) replies working in seconds after registering the App Check debug token, and `ON_DEVICE` working both online and offline in Google Chrome 157 (note: `Detailed (cloud-first)` live `IN_CLOUD` after Task 40 is user-reported, not independently re-tested in this task's isolated browser)
- [x] IndexedDB note persistence, `.txt`/`.md` import + metadata preservation, offline search filtering, phone/desktop responsive widths (360px / 390px / 1280px), service worker registration, and controlled import/routing checks
- [x] LocalNote polish checks (Task #52): browser-verified 0-note empty states on Home & Notes, mobile bottom nav bar at 360×800 (`Home`, `Notes`, `AI Assistant`, `Settings` visible labels, >=54px tap height, 0 horizontal overflow, bottom content clearance), desktop 1280×800 nav, and both `cloud_first` & `local_first` selected-note privacy notices; controlled `esbuild` + Node assertions verified `formatSourceMeta()` and `formatInferenceErrorDetails()` across `QuotaExceededError`, `401/403`, `429`, offline, and generic errors
- [x] LocalNote icons & manifest checks (Task #53): visually inspected PNGs, verified `npm run build`, confirmed HTTP 200 for `/`, `/manifest.webmanifest`, `/favicon.svg`, `/apple-touch-icon.png`, `/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-512-maskable.png`, and `/sw.js`, and confirmed `<head>` tags, SVG/manifest rendering, 0 console errors, and 0 failed requests in browser preview

### Blocked / Not Yet Verified
- [ ] Live browser rendering of the offline AI error `<details>` collapse/expand state (isolated browser tool lacks offline/route simulation; `formatInferenceErrorDetails` logic verified via Node checks instead)
- [ ] Production App Check configuration (`VITE_FIREBASE_RECAPTCHA_SITE_KEY` + Firebase Console reCAPTCHA Enterprise setup) — required before any public Firebase Hosting deploy
- [ ] Live AI Q&A on a real 2–3 page imported `.txt`/`.md` document (cloud and on-device timing)
- [ ] Browser offline-mode page reload & offline search simulation in user's Chrome
- [ ] Active Gemini Nano version (not exposed by `LanguageModel.availability()`)
