export const MAX_IMPORT_WORDS = 5000;

export type ImportValidationResult =
  | {
      ok: true;
      title: string;
      body: string;
      filename: string;
      wordCount: number;
    }
  | {
      ok: false;
      error: string;
    };

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function isSupportedImportFilename(filename: string): boolean {
  return /\.(txt|md)$/i.test(filename.trim());
}

export function deriveTitleFromFilename(filename: string): string {
  const stripped = filename.trim().replace(/\.(txt|md)$/i, "").trim();
  return stripped || filename.trim() || "Imported note";
}

export function validateAndPrepareImport(
  filename: string,
  rawText: string
): ImportValidationResult {
  const cleanName = filename.trim();
  if (!isSupportedImportFilename(cleanName)) {
    return {
      ok: false,
      error:
        "Unsupported file type. Please choose a .txt or .md file.",
    };
  }

  const normalized = rawText.replace(/\r\n?/g, "\n");
  if (!normalized.trim()) {
    return {
      ok: false,
      error:
        "This file is empty. Please choose a .txt or .md file with text content.",
    };
  }

  const wordCount = countWords(normalized);
  if (wordCount > MAX_IMPORT_WORDS) {
    return {
      ok: false,
      error: `File "${cleanName}" has ${wordCount.toLocaleString()} words, which exceeds the provisional ${MAX_IMPORT_WORDS.toLocaleString()}-word import limit. Please shorten or split the file first.`,
    };
  }

  return {
    ok: true,
    title: deriveTitleFromFilename(cleanName),
    body: normalized,
    filename: cleanName,
    wordCount,
  };
}

export async function readTextFileForImport(
  file: File
): Promise<ImportValidationResult> {
  if (!isSupportedImportFilename(file.name)) {
    return {
      ok: false,
      error:
        "Unsupported file type. Please choose a .txt or .md file.",
    };
  }
  const text = await file.text();
  return validateAndPrepareImport(file.name, text);
}
