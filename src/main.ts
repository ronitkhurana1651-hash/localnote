import "./style.css";
import {
  checkOnDeviceReadiness,
  getFirebaseStatus,
  getLastAppCheckTokenError,
  prepareOnDeviceModel,
  runHybridSmokeTest,
  type AnswerStyle,
  type OnDeviceReadiness,
} from "./firebase";
import {
  deleteNote,
  filterNotes,
  listNotes,
  saveNote,
  type LocalNote,
} from "./notesDb";
import {
  buildAssistantPrompt,
  formatInferenceErrorDetails,
  formatSourceMeta,
  renderFormattedAnswer,
} from "./formatResponse";
import {
  countWords,
  MAX_IMPORT_WORDS,
  readTextFileForImport,
} from "./fileImport";
import {
  buildBackupFilename,
  buildNotesBackupPayload,
  parseAndValidateBackup,
  planBackupMerge,
} from "./notesBackup";

/* ── Helpers ─────────────────────────────────────────────────────────────── */
function esc(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    };
    return map[ch] ?? ch;
  });
}

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/* ── App shell ───────────────────────────────────────────────────────────── */
const appRoot = document.querySelector<HTMLDivElement>("#app")!;
appRoot.innerHTML = `
  <a class="skip-link" href="#main-content">Skip to content</a>

  <nav class="app-nav" aria-label="Main navigation">
    <a class="app-logo" href="#home" data-screen="home" aria-label="LocalNote home">
      <span class="logo-mark" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="60" height="60" rx="14" fill="#1c1917"/>
          <path d="M16 38 H45 A3 3 0 0 1 48 41 V48 A3 3 0 0 1 45 51 H19 A3 3 0 0 1 16 48 Z" fill="#e2ddd8"/>
          <path d="M16 16 A3 3 0 0 1 19 13 H26 A3 3 0 0 1 29 16 V51 L16 38 Z" fill="#f5f3ef"/>
          <path d="M19.5 11 H25.5 V22.5 L22.5 19.5 L19.5 22.5 Z" fill="#fbbf24"/>
        </svg>
      </span>
      <span class="logo-text">LocalNote</span>
    </a>

    <ul class="nav-links" role="list">
      <li>
        <a href="#home" data-screen="home" aria-current="page">
          <span class="nav-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>
          </span>
          <span class="nav-label">Home</span>
        </a>
      </li>
      <li>
        <a href="#notes" data-screen="notes">
          <span class="nav-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>
          </span>
          <span class="nav-label">Notes</span>
        </a>
      </li>
      <li>
        <a href="#assistant" data-screen="assistant">
          <span class="nav-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 3v4"/><path d="M21 5h-4"/></svg>
          </span>
          <span class="nav-label">AI Assistant</span>
        </a>
      </li>
      <li>
        <a href="#settings" data-screen="settings">
          <span class="nav-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.84 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.67 0-1.25.4-1.51 1Z"/></svg>
          </span>
          <span class="nav-label">Settings</span>
        </a>
      </li>
    </ul>

    <div class="nav-badges" id="header-badges" aria-label="Connection status"></div>
  </nav>

  <main id="main-content" tabindex="-1">

    <!-- ── Home ─────────────────────────────────────────────────────── -->
    <section class="screen" id="screen-home" aria-label="Home" role="region">
      <div class="home-hero">
        <div class="hero-brand-row">
          <div class="hero-copy">
            <div class="hero-text">
              <h1>Welcome to LocalNote</h1>
              <p>Your private notebook that works offline. Notes are saved only in this browser — export a backup to keep them safe.</p>
            </div>
            <div class="quick-actions-row">
              <button class="primary" id="btn-home-new-note" type="button">📝 New note</button>
              <button id="btn-home-open-assistant" type="button">✨ Open AI Assistant</button>
            </div>
          </div>
          <div class="hero-logo-wrap" id="hero-logo-mark" aria-hidden="true">
            <svg class="hero-logo-svg" width="140" height="140" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="60" height="60" rx="14" fill="#1c1917"/>
              <path d="M16 38 H45 A3 3 0 0 1 48 41 V48 A3 3 0 0 1 45 51 H19 A3 3 0 0 1 16 48 Z" fill="#e2ddd8"/>
              <path d="M16 16 A3 3 0 0 1 19 13 H26 A3 3 0 0 1 29 16 V51 L16 38 Z" fill="#f5f3ef"/>
              <path d="M19.5 11 H25.5 V22.5 L22.5 19.5 L19.5 22.5 Z" fill="#fbbf24"/>
            </svg>
          </div>
        </div>
      </div>

      <div class="card first-use-card" id="home-first-use" hidden>
        <h2 class="card-title">Get started in 3 quick steps</h2>
        <ol class="starter-steps">
          <li><strong>Write or import a note:</strong> Create a note or import a <code>.txt</code> / <code>.md</code> file on the Notes screen.</li>
          <li><strong>Ask AI about it:</strong> Summarize or ask questions on the AI Assistant screen (cloud-first when online, or on-device offline).</li>
          <li><strong>Export a backup:</strong> Notes are saved only in this browser. Clearing browser data deletes them, so export a JSON backup from Notes to keep them safe.</li>
        </ol>
        <div class="actions">
          <button class="primary" id="btn-first-use-write" type="button">Write your first note</button>
          <button id="btn-first-use-import" type="button">Import .txt / .md</button>
          <button id="btn-first-use-assistant" type="button">Explore AI Assistant</button>
        </div>
      </div>

      <div class="stat-grid" id="home-stats">
        <div class="stat-card">
          <span class="stat-icon" aria-hidden="true">📋</span>
          <div>
            <div class="stat-value" id="stat-note-count">—</div>
            <div class="stat-label">Local notes</div>
          </div>
        </div>
        <div class="stat-card">
          <span class="stat-icon" aria-hidden="true" id="stat-online-icon">🌐</span>
          <div>
            <div class="stat-value" id="stat-online-label">—</div>
            <div class="stat-label">Network</div>
          </div>
        </div>
        <div class="stat-card">
          <span class="stat-icon" aria-hidden="true">🧠</span>
          <div>
            <div class="stat-value" id="stat-ai-label">—</div>
            <div class="stat-label">On-device AI</div>
          </div>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">How it works</h2>
        <div class="kv-list">
          <div class="kv-row"><span>🔒 Browser-only storage</span><span class="muted">Notes are saved only in this browser (IndexedDB). Clearing site data removes them — export a backup to keep them safe.</span></div>
          <div class="kv-row"><span>📡 Works offline</span><span class="muted">Read, search, and edit your notes anytime without internet.</span></div>
          <div class="kv-row"><span>✨ Hybrid AI</span><span class="muted">Uses Google's cloud when online in Detailed mode, or on-device Gemini Nano offline or in Local-first mode.</span></div>
          <div class="kv-row"><span>📂 Import / export</span><span class="muted">Bring in .txt / .md files; export full backup as JSON.</span></div>
        </div>
      </div>
    </section>

    <!-- ── Notes ─────────────────────────────────────────────────────── -->
    <section class="screen" id="screen-notes" aria-label="Notes" role="region">
      <div class="page-header">
        <h1>Notes</h1>
        <p class="page-desc">Write, search, and manage your private local notes. Saved only in this browser.</p>
      </div>

      <!-- Write / Edit -->
      <div class="card" id="card-write">
        <h2 class="card-title" id="write-heading">New note</h2>
        <input type="hidden" id="note-id" />
        <label for="note-title">Title</label>
        <input id="note-title" placeholder="e.g. Weekly reflection" maxlength="120" autocomplete="off" />
        <label for="note-body">Content</label>
        <textarea id="note-body" rows="5" placeholder="Write your note here…"></textarea>
        <div class="actions">
          <button class="primary" id="btn-save-note" type="button">Save note</button>
          <button id="btn-clear-note" type="button">Clear</button>
        </div>
        <div id="note-status" class="status-msg muted" aria-live="polite"></div>
      </div>

      <!-- Import / Backup -->
      <div class="card" id="card-import-backup">
        <h2 class="card-title">Import &amp; Backup</h2>
        <div class="import-box">
          <label for="note-file-input" style="margin-top:0">Import .txt or .md file (up to ${MAX_IMPORT_WORDS.toLocaleString()} words)</label>
          <input id="note-file-input" type="file" accept=".txt,.md,text/plain,text/markdown" />
          <div id="import-status" class="status-msg muted" aria-live="polite"></div>
        </div>
        <div class="import-box backup-box">
          <div class="backup-row">
            <button id="btn-export-backup" type="button">⬇ Export all notes</button>
            <div class="backup-restore-control">
              <label for="backup-file-input" style="margin-top:0">Restore backup (.json)</label>
              <input id="backup-file-input" type="file" accept=".json,application/json" />
            </div>
          </div>
          <p class="storage-reminder">Notes are saved only in this browser. Export a backup (.json, unencrypted) periodically to keep your notes safe.</p>
          <div id="backup-status" class="status-msg muted" aria-live="polite" style="margin-top:6px"></div>
        </div>
      </div>

      <!-- Search + list -->
      <div class="card">
        <h2 class="card-title">Your notes</h2>
        <div class="search-row">
          <input id="note-search" type="search" placeholder="Search title or content…" autocomplete="off" aria-label="Search notes" />
          <button id="btn-clear-search" type="button" hidden aria-label="Clear search">Clear</button>
        </div>
        <div class="muted" id="notes-count" aria-live="polite">Loading…</div>
        <div id="undo-banner" class="undo-banner" aria-live="assertive" hidden>
          <span id="undo-banner-text" class="undo-banner-text"></span>
          <button id="btn-undo-delete" type="button">Undo delete</button>
        </div>
        <div id="notes-list" role="list"></div>
      </div>
    </section>

    <!-- ── AI Assistant ───────────────────────────────────────────────── -->
    <section class="screen" id="screen-assistant" aria-label="AI Assistant" role="region">
      <div class="page-header">
        <h1>AI Assistant</h1>
        <p class="page-desc">Ask questions about your notes or anything else. Uses on-device Gemini Nano or Google's cloud AI.</p>
      </div>

      <div class="grid-two">
        <div class="card">
          <h2 class="card-title">Ask a question</h2>

          <label for="assistant-note-select">Note to use (optional)</label>
          <select id="assistant-note-select">
            <option value="">No note selected — ask anything</option>
          </select>

          <div class="actions" role="group" aria-label="Quick actions">
            <button type="button" data-quick-action="summarize">Summarize</button>
            <button type="button" data-quick-action="shorter">Make shorter</button>
            <button type="button" data-quick-action="keypoints">Key points</button>
          </div>
          <div id="assistant-action-msg" class="action-hint" aria-live="polite" hidden></div>

          <label for="smoke-prompt">Your question</label>
          <textarea id="smoke-prompt" rows="4" placeholder="Ask a question, or select a note and use the quick actions above…"></textarea>

          <div id="privacy-notice" class="privacy-notice" aria-live="polite"></div>

          <div class="actions">
            <button class="primary" id="btn-run-smoke" type="button">Ask LocalNote</button>
          </div>
          <div id="smoke-meta" aria-live="polite" style="margin-top:12px"></div>
          <div id="smoke-output" class="output-box" aria-live="polite" hidden></div>
        </div>

        <div class="card">
          <h2 class="card-title">Answer style</h2>
          <label for="answer-style-select">Mode</label>
          <select id="answer-style-select">
            <option value="cloud_first" selected>Detailed (cloud-first)</option>
            <option value="local_first">Local-first (works offline)</option>
          </select>
          <div id="answer-style-hint" class="muted" style="margin-top:6px"></div>
          <p class="storage-reminder" style="margin-top:10px">Note: Local on-device answers stay on this device, and can take longer (often 30+ seconds depending on your device).</p>
        </div>
      </div>
    </section>

    <!-- ── Settings ──────────────────────────────────────────────────── -->
    <section class="screen" id="screen-settings" aria-label="Settings" role="region">
      <div class="page-header">
        <h1>Settings</h1>
        <p class="page-desc">Firebase status, on-device AI readiness, and technical details.</p>
      </div>

      <div class="card">
        <h2 class="card-title">System status</h2>
        <div class="kv-list" id="status-list"></div>
        <p class="muted" id="readiness-detail" style="margin:12px 0 0"></p>
        <div class="actions">
          <button id="btn-refresh-readiness" type="button">↻ Refresh readiness</button>
          <button id="btn-prepare-model" type="button">⬇ Prepare on-device model</button>
        </div>
        <div id="prepare-status" class="status-msg muted"></div>
      </div>

      <details class="card technical-panel" style="margin-top:16px">
        <summary>Technical notes &amp; How it works</summary>
        <p class="muted" style="margin:0 0 10px; font-size:13px">
          LocalNote uses Firebase AI Logic for single-turn requests.
          <strong>Detailed (cloud-first)</strong> tries <code>ONLY_IN_CLOUD</code> first and falls back to <code>ONLY_ON_DEVICE</code> on network failures.
          <strong>Local-first</strong> uses <code>PREFER_ON_DEVICE</code>.
          App Check / quota errors stay visible instead of silently falling back.
        </p>
      </details>
    </section>

  </main>
`;

/* ── Element refs ────────────────────────────────────────────────────────── */
const headerBadgesEl      = $("header-badges");
const statusListEl        = $("status-list");
const readinessDetailEl   = $("readiness-detail");
const btnRefreshReadiness = $<HTMLButtonElement>("btn-refresh-readiness");
const btnPrepareModel     = $<HTMLButtonElement>("btn-prepare-model");
const prepareStatusEl     = $("prepare-status");

const answerStyleSelectEl  = $<HTMLSelectElement>("answer-style-select");
const answerStyleHintEl    = $("answer-style-hint");
const assistantNoteSelectEl = $<HTMLSelectElement>("assistant-note-select");
const assistantActionMsgEl  = $("assistant-action-msg");
const privacyNoticeEl       = $("privacy-notice");
const smokePromptEl         = $<HTMLTextAreaElement>("smoke-prompt");
const btnRunSmoke           = $<HTMLButtonElement>("btn-run-smoke");
const smokeMetaEl           = $("smoke-meta");
const smokeOutputEl         = $("smoke-output");

const noteIdEl        = $<HTMLInputElement>("note-id");
const noteTitleEl     = $<HTMLInputElement>("note-title");
const noteBodyEl      = $<HTMLTextAreaElement>("note-body");
const writeHeadingEl  = $("write-heading");
const btnSaveNote     = $<HTMLButtonElement>("btn-save-note");
const btnClearNote    = $<HTMLButtonElement>("btn-clear-note");
const noteStatusEl    = $("note-status");

const btnExportBackup = $<HTMLButtonElement>("btn-export-backup");
const backupFileInput = $<HTMLInputElement>("backup-file-input");
const backupStatusEl  = $("backup-status");

const undoBannerEl    = $<HTMLDivElement>("undo-banner");
const undoBannerTextEl = $<HTMLSpanElement>("undo-banner-text");
const btnUndoDelete   = $<HTMLButtonElement>("btn-undo-delete");

const noteFileInputEl  = $<HTMLInputElement>("note-file-input");
const importStatusEl   = $("import-status");
const noteSearchEl     = $<HTMLInputElement>("note-search");
const btnClearSearch   = $<HTMLButtonElement>("btn-clear-search");
const notesCountEl     = $("notes-count");
const notesListEl      = $("notes-list");

const statNoteCountEl  = $("stat-note-count");
const statOnlineLabelEl = $("stat-online-label");
const statAiLabelEl    = $("stat-ai-label");
const homeFirstUseEl   = $<HTMLDivElement>("home-first-use");

/* ── Screen navigation ───────────────────────────────────────────────────── */
type ScreenId = "home" | "notes" | "assistant" | "settings";

function showScreen(id: ScreenId): void {
  document.querySelectorAll<HTMLElement>(".screen").forEach((s) => s.classList.remove("active"));
  document.querySelectorAll<HTMLAnchorElement>("nav .nav-links a").forEach((a) => {
    const isMatch = a.dataset.screen === id;
    a.setAttribute("aria-current", isMatch ? "page" : "false");
  });
  const target = document.getElementById(`screen-${id}`);
  if (target) target.classList.add("active");
  document.title = id === "home"
    ? "LocalNote — Private Notes & Hybrid AI"
    : id === "notes"
    ? "Notes — LocalNote"
    : id === "assistant"
    ? "AI Assistant — LocalNote"
    : "Settings — LocalNote";
  window.scrollTo({ top: 0 });
}

function handleHashChange(): void {
  const hash = location.hash.replace("#", "");
  const valid: ScreenId[] = ["home", "notes", "assistant", "settings"];
  showScreen(valid.includes(hash as ScreenId) ? (hash as ScreenId) : "home");
}

window.addEventListener("hashchange", handleHashChange);

document.querySelectorAll<HTMLAnchorElement>("nav .nav-links a").forEach((a) => {
  a.addEventListener("click", () => {
    const id = a.dataset.screen as ScreenId | undefined;
    if (id) showScreen(id);
  });
});

function navigateToWriteFirstNote(): void {
  location.hash = "#notes";
  showScreen("notes");
  document.getElementById("card-write")?.scrollIntoView({ behavior: "smooth", block: "start" });
  noteTitleEl.focus();
}

function navigateToImportNote(): void {
  location.hash = "#notes";
  showScreen("notes");
  document.getElementById("card-import-backup")?.scrollIntoView({ behavior: "smooth", block: "start" });
  noteFileInputEl.focus();
  noteFileInputEl.click();
}

$<HTMLButtonElement>("btn-home-new-note").addEventListener("click", navigateToWriteFirstNote);
$<HTMLButtonElement>("btn-home-open-assistant").addEventListener("click", () => {
  location.hash = "#assistant";
  showScreen("assistant");
});
$<HTMLButtonElement>("btn-first-use-write").addEventListener("click", navigateToWriteFirstNote);
$<HTMLButtonElement>("btn-first-use-import").addEventListener("click", navigateToImportNote);
$<HTMLButtonElement>("btn-first-use-assistant").addEventListener("click", () => {
  location.hash = "#assistant";
  showScreen("assistant");
});

/* ── State ───────────────────────────────────────────────────────────────── */
let latestReadiness: OnDeviceReadiness | null = null;
let cachedNotes: LocalNote[] = [];
let swStatusText = "serviceWorker" in navigator ? "Registering…" : "Not supported";

const UNDO_TIMEOUT_MS = 10_000;
let pendingUndoNote: LocalNote | null = null;
let pendingUndoTimer: number | null = null;

/* ── Undo ────────────────────────────────────────────────────────────────── */
function clearPendingUndo(expiredMessage?: string): void {
  if (pendingUndoTimer !== null) { window.clearTimeout(pendingUndoTimer); pendingUndoTimer = null; }
  pendingUndoNote = null;
  undoBannerEl.hidden = true;
  undoBannerTextEl.textContent = "";
  if (expiredMessage) noteStatusEl.textContent = expiredMessage;
}

function startPendingUndo(deleted: LocalNote): void {
  clearPendingUndo();
  pendingUndoNote = { ...deleted };
  undoBannerTextEl.textContent = `Deleted "${deleted.title}". Undo is temporary (10 s) and won't survive a reload.`;
  undoBannerEl.hidden = false;
  pendingUndoTimer = window.setTimeout(() => {
    clearPendingUndo("Undo window expired. Deleted note can no longer be restored.");
  }, UNDO_TIMEOUT_MS);
}

btnUndoDelete.addEventListener("click", async () => {
  if (!pendingUndoNote) return;
  const noteToRestore = pendingUndoNote;
  clearPendingUndo();
  try {
    await saveNote({
      id: noteToRestore.id,
      title: noteToRestore.title,
      body: noteToRestore.body,
      source: noteToRestore.source,
      filename: noteToRestore.filename,
      wordCount: noteToRestore.wordCount,
    });
    noteStatusEl.textContent = `Restored "${noteToRestore.title}" locally.`;
    await renderNotes();
  } catch (err) {
    noteStatusEl.textContent = `Restore failed: ${err instanceof Error ? err.message : String(err)}`;
  }
});

/* ── Backup export / restore ─────────────────────────────────────────────── */
btnExportBackup.addEventListener("click", async () => {
  btnExportBackup.disabled = true;
  backupStatusEl.textContent = "Preparing backup…";
  try {
    const notes = await listNotes();
    const payload = buildNotesBackupPayload(notes);
    const filename = buildBackupFilename();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = filename; link.style.display = "none";
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    backupStatusEl.textContent = `Exported ${notes.length} note(s) to "${filename}".`;
  } catch (err) {
    backupStatusEl.textContent = `Export failed: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    btnExportBackup.disabled = false;
  }
});

backupFileInput.addEventListener("change", async () => {
  const file = backupFileInput.files?.[0];
  if (!file) return;
  backupFileInput.disabled = true;
  backupStatusEl.textContent = `Validating "${file.name}"…`;
  try {
    const rawText = await file.text();
    const incomingNotes = parseAndValidateBackup(rawText);
    const existingNotes = await listNotes();
    const plan = planBackupMerge(existingNotes, incomingNotes);
    for (const note of plan.notesToAdd) {
      await saveNote({ id: note.id, title: note.title, body: note.body, updatedAt: note.updatedAt, source: note.source, filename: note.filename, wordCount: note.wordCount });
    }
    await renderNotes();
    backupStatusEl.textContent = `Restored ${plan.addedCount} note(s) from "${file.name}" (${plan.skippedCount} duplicate(s) skipped).`;
  } catch (err) {
    backupStatusEl.textContent = `Restore failed: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    backupFileInput.disabled = false;
    backupFileInput.value = "";
  }
});

/* ── File import (.txt / .md) ────────────────────────────────────────────── */
noteFileInputEl.addEventListener("change", async () => {
  const file = noteFileInputEl.files?.[0];
  if (!file) return;
  importStatusEl.className = "status-msg muted";
  importStatusEl.textContent = `Reading "${file.name}"…`;
  try {
    const res = await readTextFileForImport(file);
    if (!res.ok) { importStatusEl.className = "status-msg action-hint"; importStatusEl.textContent = res.error; return; }
    const saved = await saveNote({ title: res.title, body: res.body, source: "imported", filename: res.filename, wordCount: res.wordCount });
    await renderNotes();
    assistantNoteSelectEl.value = saved.id;
    assistantActionMsgEl.hidden = true;
    assistantActionMsgEl.textContent = "";
    renderPrivacyNotice();
    importStatusEl.textContent = `Imported "${res.filename}" (${res.wordCount.toLocaleString()} words) and selected it for Q&A.`;
  } catch (err) {
    importStatusEl.className = "status-msg action-hint";
    importStatusEl.textContent = `Import failed: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    noteFileInputEl.value = "";
  }
});

/* ── Save / clear note ───────────────────────────────────────────────────── */
btnSaveNote.addEventListener("click", async () => {
  try {
    const editingId = noteIdEl.value || undefined;
    const existing = editingId ? cachedNotes.find((n) => n.id === editingId) : undefined;
    const saved = await saveNote({
      id: editingId,
      title: noteTitleEl.value,
      body: noteBodyEl.value,
      ...(existing?.source === "imported"
        ? { source: "imported" as const, filename: existing.filename, wordCount: countWords(noteBodyEl.value) }
        : {}),
    });
    noteIdEl.value = ""; noteTitleEl.value = ""; noteBodyEl.value = "";
    writeHeadingEl.textContent = "New note";
    noteStatusEl.textContent = `Saved "${saved.title}" locally.`;
    await renderNotes();
  } catch (err) {
    noteStatusEl.textContent = `Save failed: ${err instanceof Error ? err.message : String(err)}`;
  }
});

btnClearNote.addEventListener("click", () => {
  noteIdEl.value = ""; noteTitleEl.value = ""; noteBodyEl.value = "";
  writeHeadingEl.textContent = "New note";
  noteStatusEl.textContent = "";
});

/* ── Download note as .txt ───────────────────────────────────────────────── */
function buildSafeNoteFilename(title: string): string {
  const withoutExt = title.trim().replace(/\.txt$/i, "");
  const sanitized = withoutExt
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[\.\s-]+|[\.\s-]+$/g, "")
    .slice(0, 120);
  return `${sanitized || "untitled-note"}.txt`;
}

function downloadNoteAsTextFile(note: LocalNote): string {
  const filename = buildSafeNoteFilename(note.title);
  const blob = new Blob([note.body], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.style.display = "none";
  document.body.appendChild(link); link.click(); document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

/* ── Notes rendering ─────────────────────────────────────────────────────── */
function renderFilteredNotes(): void {
  const query = noteSearchEl.value;
  const trimmed = query.trim();
  btnClearSearch.hidden = trimmed.length === 0;

  if (cachedNotes.length === 0) {
    notesCountEl.textContent = "No notes yet";
    notesListEl.innerHTML = `
      <div class="empty-state" role="listitem">
        <p class="empty-state-title">No saved notes yet</p>
        <p class="empty-state-note">
          Notes are saved only in this browser. Clearing browser site data deletes them, so export a backup (.json) from Import &amp; Backup to keep them safe.
        </p>
        <div class="actions">
          <button class="primary" type="button" id="btn-empty-write-note">Write first note</button>
          <button type="button" id="btn-empty-import-note">Import .txt / .md</button>
        </div>
      </div>`;
    document.getElementById("btn-empty-write-note")?.addEventListener("click", navigateToWriteFirstNote);
    document.getElementById("btn-empty-import-note")?.addEventListener("click", navigateToImportNote);
    return;
  }

  const visibleNotes = filterNotes(cachedNotes, query);
  notesCountEl.textContent = trimmed
    ? `Showing ${visibleNotes.length} of ${cachedNotes.length} note(s)`
    : `${cachedNotes.length} note(s) stored locally`;

  if (visibleNotes.length === 0) {
    notesListEl.innerHTML = `<div class="note-item muted" role="listitem">No notes match "${esc(trimmed)}".</div>`;
    return;
  }

  notesListEl.innerHTML = visibleNotes
    .map((n: LocalNote) => `
      <div class="note-item" data-id="${esc(n.id)}" role="listitem">
        <div class="note-header">
          <span class="note-title">${esc(n.title)}</span>
          <span class="note-meta">${new Date(n.updatedAt).toLocaleString()}</span>
        </div>
        ${n.source === "imported"
          ? `<div class="muted" style="margin-top:2px;font-size:12px">📂 Imported: ${esc(n.filename ?? n.title)}${typeof n.wordCount === "number" ? ` · ${n.wordCount.toLocaleString()} words` : ""}</div>`
          : ""}
        <div class="note-body">${esc(n.body)}</div>
        <div class="actions">
          <button type="button" data-action="edit"      data-id="${esc(n.id)}" aria-label="Edit ${esc(n.title)}">Edit</button>
          <button type="button" data-action="summarize" data-id="${esc(n.id)}" aria-label="Ask AI about ${esc(n.title)}">Ask AI</button>
          <button type="button" data-action="download"  data-id="${esc(n.id)}" aria-label="Download ${esc(n.title)} as .txt">Download .txt</button>
          <button type="button" data-action="delete"    data-id="${esc(n.id)}" aria-label="Delete ${esc(n.title)}" class="danger">Delete</button>
        </div>
      </div>`)
    .join("");

  notesListEl.querySelectorAll<HTMLButtonElement>("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id!;
      const action = btn.dataset.action!;
      const target = cachedNotes.find((x) => x.id === id);
      if (!target) return;

      if (action === "edit") {
        noteIdEl.value = target.id;
        noteTitleEl.value = target.title;
        noteBodyEl.value = target.body;
        writeHeadingEl.textContent = `Editing "${target.title}"`;
        noteStatusEl.textContent = "";
        document.getElementById("card-write")?.scrollIntoView({ behavior: "smooth", block: "start" });
        noteTitleEl.focus();
      } else if (action === "summarize") {
        assistantNoteSelectEl.value = target.id;
        assistantActionMsgEl.hidden = true;
        assistantActionMsgEl.textContent = "";
        renderPrivacyNotice();
        location.hash = "#assistant";
        showScreen("assistant");
        smokePromptEl.focus();
      } else if (action === "download") {
        const filename = downloadNoteAsTextFile(target);
        noteStatusEl.textContent = `Downloaded "${filename}".`;
      } else if (action === "delete") {
        const deletedCopy: LocalNote = { ...target };
        await deleteNote(id);
        if (noteIdEl.value === id) {
          noteIdEl.value = ""; noteTitleEl.value = ""; noteBodyEl.value = "";
          writeHeadingEl.textContent = "New note";
        }
        noteStatusEl.textContent = "Note deleted.";
        startPendingUndo(deletedCopy);
        await renderNotes();
      }
    });
  });
}

async function renderNotes(): Promise<void> {
  try {
    cachedNotes = await listNotes();
    syncAssistantNoteSelect();
    renderFilteredNotes();
    updateHomeStats();
  } catch (err) {
    notesCountEl.textContent = `IndexedDB error: ${err instanceof Error ? err.message : String(err)}`;
  }
}

noteSearchEl.addEventListener("input", renderFilteredNotes);
btnClearSearch.addEventListener("click", () => {
  noteSearchEl.value = "";
  renderFilteredNotes();
  noteSearchEl.focus();
});

/* ── Assistant note select ───────────────────────────────────────────────── */
function syncAssistantNoteSelect(): void {
  const prevId = assistantNoteSelectEl.value;
  assistantNoteSelectEl.replaceChildren();
  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "No note selected — ask anything";
  assistantNoteSelectEl.appendChild(defaultOpt);
  for (const note of cachedNotes) {
    const opt = document.createElement("option");
    opt.value = note.id;
    opt.textContent = typeof note.wordCount === "number"
      ? `${note.title} (${note.wordCount.toLocaleString()} words)`
      : note.title;
    assistantNoteSelectEl.appendChild(opt);
  }
  assistantNoteSelectEl.value = (prevId && cachedNotes.some((n) => n.id === prevId)) ? prevId : "";
  renderPrivacyNotice();
}

/* ── AI privacy notice ───────────────────────────────────────────────────── */
function getSelectedAssistantNote(): LocalNote | null {
  const id = assistantNoteSelectEl.value;
  return id ? (cachedNotes.find((n) => n.id === id) ?? null) : null;
}

function renderPrivacyNotice(): void {
  const style = answerStyleSelectEl.value as AnswerStyle;
  const selectedNote = getSelectedAssistantNote();
  if (style === "cloud_first") {
    privacyNoticeEl.classList.toggle("cloud-warn", Boolean(selectedNote));
    privacyNoticeEl.textContent = selectedNote
      ? `Privacy: In Detailed mode, your question and the full selected note text ("${selectedNote.title}") will be sent to Google's cloud when online. Switch to Local-first to prefer on-device AI.`
      : "Privacy: No note selected. Only your typed question will be sent to Google's cloud when online.";
  } else {
    privacyNoticeEl.classList.remove("cloud-warn");
    privacyNoticeEl.textContent = selectedNote
      ? `Local-first: LocalNote tries on-device AI first for "${selectedNote.title}". If on-device AI is unavailable and you are online, it may fall back to Google's cloud and send the full selected note text and your typed question.`
      : "Local-first: LocalNote tries on-device AI first. If on-device AI is unavailable and you are online, it may fall back to Google's cloud and only your typed question may be sent.";
  }
}

function renderAnswerStyleHint(): void {
  const style = answerStyleSelectEl.value as AnswerStyle;
  const fb = getFirebaseStatus();
  if (style === "cloud_first") {
    const note = fb.appCheckMode === "not_configured"
      ? " Cloud security verification (App Check) is not configured in this build, so cloud requests may fail."
      : "";
    answerStyleHintEl.textContent = navigator.onLine
      ? `Tries Google's cloud AI first; falls back to on-device AI on network failures.${note}`
      : "You are offline. Will use on-device AI instead.";
  } else {
    answerStyleHintEl.textContent = "Prefers on-device Gemini Nano; falls back to cloud AI if unavailable and online.";
  }
  renderPrivacyNotice();
}

answerStyleSelectEl.addEventListener("change", renderAnswerStyleHint);
assistantNoteSelectEl.addEventListener("change", () => {
  assistantActionMsgEl.hidden = true;
  assistantActionMsgEl.textContent = "";
  renderPrivacyNotice();
});

/* ── Quick actions ───────────────────────────────────────────────────────── */
const QUICK_PROMPTS: Record<string, string> = {
  summarize: "Summarize this note clearly in a few short bullet points.",
  shorter:   "Make this note shorter while keeping the main meaning.",
  keypoints: "Find the key points and action items from this note.",
};

document.querySelectorAll<HTMLButtonElement>("button[data-quick-action]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const actionKey = btn.dataset.quickAction ?? "";
    const selectedNote = getSelectedAssistantNote();
    if (!selectedNote) {
      assistantActionMsgEl.textContent = "Please select a saved note first.";
      assistantActionMsgEl.hidden = false;
      assistantNoteSelectEl.focus();
      return;
    }
    assistantActionMsgEl.hidden = true;
    assistantActionMsgEl.textContent = "";
    smokePromptEl.value = QUICK_PROMPTS[actionKey] ?? "";
    smokePromptEl.focus();
  });
});

/* ── Run AI query ────────────────────────────────────────────────────────── */
btnRunSmoke.addEventListener("click", async () => {
  const question = smokePromptEl.value.trim();
  if (!question) {
    smokeMetaEl.innerHTML = `<span class="badge warn">Please enter a question first.</span>`;
    return;
  }
  const selectedNote = getSelectedAssistantNote();
  const prompt = buildAssistantPrompt(question, selectedNote);
  const answerStyle = answerStyleSelectEl.value as AnswerStyle;
  const loadingStatus = answerStyle === "cloud_first" && navigator.onLine
    ? "Asking cloud AI (with local fallback if needed)…"
    : "Generating answer on this device…";

  btnRunSmoke.disabled = true;
  btnRunSmoke.setAttribute("aria-busy", "true");
  smokeMetaEl.setAttribute("aria-busy", "true");
  smokeMetaEl.innerHTML = `
    <div class="loading-row">
      <span class="spinner" aria-hidden="true"></span>
      <span class="badge warn">${loadingStatus}</span>
    </div>
    <p class="storage-reminder">Local on-device answers can take longer (often 30+ seconds) depending on your device and note length.</p>`;
  smokeOutputEl.hidden = true;

  try {
    const res = await runHybridSmokeTest(prompt, answerStyle);
    const meta = formatSourceMeta(res, answerStyle);
    smokeMetaEl.innerHTML = `
      <div class="source-meta-row">
        <span class="badge ${meta.badgeClass}">${esc(meta.badgeText)}</span>
        <span class="muted">${res.elapsedMs} ms</span>
      </div>
      <p class="source-note">${esc(meta.explanation)}</p>
      <p class="source-tech"><code>${esc(meta.technicalSource)}</code></p>`;
    renderFormattedAnswer(smokeOutputEl, res.text);
    smokeOutputEl.hidden = false;
  } catch (err) {
    const errDetails = formatInferenceErrorDetails(
      err,
      navigator.onLine,
      getLastAppCheckTokenError()
    );
    smokeMetaEl.innerHTML = `<span class="badge bad">${esc(errDetails.badgeText)}</span>`;
    smokeOutputEl.replaceChildren();

    const friendlyP = document.createElement("p");
    friendlyP.className = "error-friendly";
    friendlyP.textContent = errDetails.friendlyMessage;
    smokeOutputEl.appendChild(friendlyP);

    const detailsEl = document.createElement("details");
    detailsEl.className = "error-details";
    const summaryEl = document.createElement("summary");
    summaryEl.textContent = "Details";
    const rawPre = document.createElement("pre");
    rawPre.className = "error-raw";
    rawPre.textContent = errDetails.technicalDetails;
    detailsEl.appendChild(summaryEl);
    detailsEl.appendChild(rawPre);
    smokeOutputEl.appendChild(detailsEl);

    smokeOutputEl.hidden = false;
  } finally {
    btnRunSmoke.disabled = false;
    btnRunSmoke.removeAttribute("aria-busy");
    smokeMetaEl.removeAttribute("aria-busy");
  }
});

/* ── Status rendering ────────────────────────────────────────────────────── */
function updateHomeStats(): void {
  statNoteCountEl.textContent = String(cachedNotes.length);
  homeFirstUseEl.hidden = cachedNotes.length > 0;
  statOnlineLabelEl.textContent = navigator.onLine ? "Online" : "Offline";
  if (latestReadiness) {
    statAiLabelEl.textContent = latestReadiness.availability === "available" ? "Ready" :
      latestReadiness.availability === "downloadable" ? "Downloadable" :
      latestReadiness.availability === "downloading"  ? "Downloading" : "Unavailable";
  } else {
    statAiLabelEl.textContent = "Checking…";
  }
}

function renderStatus(): void {
  renderAnswerStyleHint();
  const online = navigator.onLine;
  const fb = getFirebaseStatus();

  const onlineBadge = online
    ? `<span class="badge ok">Online</span>`
    : `<span class="badge warn">Offline</span>`;

  let nanoBadge = `<span class="badge warn">Checking…</span>`;
  if (latestReadiness) {
    nanoBadge = latestReadiness.availability === "available"
      ? `<span class="badge ok">On-Device Ready</span>`
      : latestReadiness.availability === "downloadable" || latestReadiness.availability === "downloading"
      ? `<span class="badge warn">${esc(latestReadiness.availability)}</span>`
      : `<span class="badge bad">${esc(latestReadiness.availability)}</span>`;
  }

  headerBadgesEl.innerHTML = `${onlineBadge} ${nanoBadge}`;

  const appCheckLabel = fb.appCheckMode === "debug_provider"
    ? `<span class="badge warn">Debug Provider (local)</span>`
    : fb.appCheckMode === "recaptcha_enterprise"
    ? `<span class="badge ok">reCAPTCHA Enterprise</span>`
    : `<span class="badge bad">Not Configured</span>`;

  const browserLabel = latestReadiness?.chromeMajorVersion
    ? `Chrome ${latestReadiness.chromeMajorVersion}`
    : "Non-Chrome / Unknown";

  statusListEl.innerHTML = `
    <div class="kv-row"><span>Network</span><span>${onlineBadge}</span></div>
    <div class="kv-row"><span>Browser</span><span>${esc(browserLabel)}</span></div>
    <div class="kv-row"><span>On-Device AI (Prompt API)</span><span>${nanoBadge}</span></div>
    <div class="kv-row"><span>Firebase Project</span><span><code>${esc(fb.projectId)}</code></span></div>
    <div class="kv-row"><span>App Check</span><span>${appCheckLabel}</span></div>
    <div class="kv-row"><span>Cloud Fallback Model</span><span><code>${esc(fb.fallbackModel)}</code></span></div>
    <div class="kv-row"><span>Offline App Shell</span><span>${esc(swStatusText)}</span></div>`;

  if (fb.initError) {
    readinessDetailEl.innerHTML = `<span class="badge bad">Init Error</span> ${esc(fb.initError)}`;
  } else {
    readinessDetailEl.textContent = latestReadiness?.detail ?? "";
  }

  btnPrepareModel.disabled =
    !latestReadiness?.apiPresent ||
    latestReadiness.availability === "available" ||
    latestReadiness.availability === "unavailable";

  updateHomeStats();
}

async function refreshReadiness(): Promise<void> {
  latestReadiness = await checkOnDeviceReadiness();
  renderStatus();
}

btnRefreshReadiness.addEventListener("click", () => { void refreshReadiness(); });

btnPrepareModel.addEventListener("click", async () => {
  btnPrepareModel.disabled = true;
  prepareStatusEl.textContent = "Initiating on-device model preparation…";
  try {
    await prepareOnDeviceModel((pct) => {
      prepareStatusEl.textContent = `Downloading on-device model: ${pct}%`;
    });
    prepareStatusEl.textContent = "On-device model preparation finished.";
    await refreshReadiness();
  } catch (err) {
    prepareStatusEl.textContent = `Model preparation failed: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    await refreshReadiness();
  }
});

/* ── Service worker ──────────────────────────────────────────────────────── */
async function registerOfflineShell(): Promise<void> {
  if (!("serviceWorker" in navigator)) {
    swStatusText = "Not supported in this browser";
    renderStatus();
    return;
  }
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    void reg.update();
    swStatusText = reg.active ? "Active (offline reload ready)" : "Registered (activates on reload)";
    reg.addEventListener("updatefound", () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener("statechange", () => {
        if (installing.state === "activated") { swStatusText = "Active (offline reload ready)"; renderStatus(); }
      });
    });
  } catch (err) {
    swStatusText = `Registration failed: ${err instanceof Error ? err.message : String(err)}`;
  }
  renderStatus();
}

/* ── Boot ────────────────────────────────────────────────────────────────── */
window.addEventListener("online",  renderStatus);
window.addEventListener("offline", renderStatus);

handleHashChange();
renderStatus();
void registerOfflineShell();
void refreshReadiness();
void renderNotes();
