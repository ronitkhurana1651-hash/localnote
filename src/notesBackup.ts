import type { LocalNote } from "./notesDb";

export const BACKUP_FORMAT = "offlinemate-notes-backup";
export const BACKUP_VERSION = 1;

export interface NotesBackupPayload {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  notes: LocalNote[];
}

export interface BackupMergePlan {
  notesToAdd: LocalNote[];
  addedCount: number;
  skippedCount: number;
  totalInBackup: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function buildBackupFilename(now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `offlinemate-backup-${yyyy}-${mm}-${dd}.json`;
}

export function buildNotesBackupPayload(notes: LocalNote[]): NotesBackupPayload {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    notes: notes.map((note) => ({
      id: note.id,
      title: note.title,
      body: note.body,
      updatedAt: note.updatedAt,
      ...(note.source ? { source: note.source } : {}),
      ...(note.filename ? { filename: note.filename } : {}),
      ...(typeof note.wordCount === "number" ? { wordCount: note.wordCount } : {}),
    })),
  };
}

export function parseAndValidateBackup(rawText: string): LocalNote[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Backup file is not valid JSON.");
  }

  if (!isPlainObject(parsed)) {
    throw new Error("Invalid backup file: expected a JSON object.");
  }

  if (parsed.format !== BACKUP_FORMAT) {
    throw new Error(
      "Unsupported backup format. Please select an OfflineMate .json backup file."
    );
  }

  if (parsed.version !== BACKUP_VERSION) {
    throw new Error(
      `Unsupported backup version (${String(parsed.version)}). Expected version ${BACKUP_VERSION}.`
    );
  }

  if (!Array.isArray(parsed.notes)) {
    throw new Error("Invalid backup file: missing notes array.");
  }

  const validated: LocalNote[] = [];
  for (let i = 0; i < parsed.notes.length; i++) {
    const item = parsed.notes[i];
    if (!isPlainObject(item)) {
      throw new Error(`Invalid note record at index ${i}: expected an object.`);
    }
    if (typeof item.id !== "string" || item.id.trim().length === 0) {
      throw new Error(`Invalid note record at index ${i}: missing valid id.`);
    }
    if (typeof item.title !== "string") {
      throw new Error(`Invalid note record at index ${i}: missing string title.`);
    }
    if (typeof item.body !== "string") {
      throw new Error(`Invalid note record at index ${i}: missing string body.`);
    }
    if (
      typeof item.updatedAt !== "string" ||
      Number.isNaN(Date.parse(item.updatedAt))
    ) {
      throw new Error(
        `Invalid note record at index ${i}: missing valid updatedAt timestamp.`
      );
    }
    if (
      item.source !== undefined &&
      item.source !== "manual" &&
      item.source !== "imported"
    ) {
      throw new Error(
        `Invalid note record at index ${i}: invalid source value.`
      );
    }
    if (item.filename !== undefined && typeof item.filename !== "string") {
      throw new Error(
        `Invalid note record at index ${i}: filename must be a string.`
      );
    }
    if (
      item.wordCount !== undefined &&
      (typeof item.wordCount !== "number" ||
        !Number.isFinite(item.wordCount) ||
        item.wordCount < 0)
    ) {
      throw new Error(
        `Invalid note record at index ${i}: wordCount must be a non-negative number.`
      );
    }

    validated.push({
      id: item.id,
      title: item.title.trim() || "Untitled note",
      body: item.body,
      updatedAt: item.updatedAt,
      ...(item.source ? { source: item.source } : {}),
      ...(item.filename ? { filename: item.filename } : {}),
      ...(typeof item.wordCount === "number"
        ? { wordCount: item.wordCount }
        : {}),
    });
  }

  return validated;
}

export function planBackupMerge(
  existingNotes: LocalNote[],
  incomingNotes: LocalNote[]
): BackupMergePlan {
  const usedIds = new Set(existingNotes.map((n) => n.id));
  const seenContent = new Set(
    existingNotes.map((n) => `${n.title.trim() || "Untitled note"}\0${n.body}`)
  );

  const notesToAdd: LocalNote[] = [];
  let skippedCount = 0;

  for (const note of incomingNotes) {
    const normalizedTitle = note.title.trim() || "Untitled note";
    const contentKey = `${normalizedTitle}\0${note.body}`;
    if (seenContent.has(contentKey)) {
      skippedCount += 1;
      continue;
    }

    const resolvedId = usedIds.has(note.id) ? crypto.randomUUID() : note.id;
    usedIds.add(resolvedId);
    seenContent.add(contentKey);

    notesToAdd.push({
      ...note,
      id: resolvedId,
      title: normalizedTitle,
    });
  }

  return {
    notesToAdd,
    addedCount: notesToAdd.length,
    skippedCount,
    totalInBackup: incomingNotes.length,
  };
}
