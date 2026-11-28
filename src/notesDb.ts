export interface LocalNote {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
  source?: "manual" | "imported";
  filename?: string;
  wordCount?: number;
}

const DB_NAME = "offlinemate-db";
const DB_VERSION = 1;
const STORE_NAME = "notes";

function openNotesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function listNotes(): Promise<LocalNote[]> {
  const db = await openNotesDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as LocalNote[]).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      );
      resolve(items);
    };
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to read notes from IndexedDB"));
    tx.oncomplete = () => db.close();
  });
}

export async function saveNote(
  note: Omit<LocalNote, "id" | "updatedAt"> & {
    id?: string;
    updatedAt?: string;
  }
): Promise<LocalNote> {
  const db = await openNotesDb();
  const record: LocalNote = {
    id: note.id ?? crypto.randomUUID(),
    title: note.title.trim() || "Untitled note",
    body: note.body,
    updatedAt: note.updatedAt ?? new Date().toISOString(),
    ...(note.source ? { source: note.source } : {}),
    ...(note.filename ? { filename: note.filename } : {}),
    ...(typeof note.wordCount === "number"
      ? { wordCount: note.wordCount }
      : {}),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to save note to IndexedDB"));
    tx.oncomplete = () => db.close();
  });
}

export function filterNotes(notes: LocalNote[], rawQuery: string): LocalNote[] {
  const normalized = rawQuery.trim().replace(/\s+/g, " ").toLowerCase();
  if (!normalized) {
    return notes;
  }
  const terms = normalized.split(" ");
  return notes.filter((note) => {
    const haystack = `${note.title} ${note.filename ?? ""} ${note.body}`
      .replace(/\s+/g, " ")
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export async function deleteNote(id: string): Promise<void> {
  const db = await openNotesDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () =>
      reject(req.error ?? new Error("Failed to delete note from IndexedDB"));
    tx.oncomplete = () => db.close();
  });
}
