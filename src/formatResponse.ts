import type { AnswerStyle, HybridSmokeResult } from "./firebase";
import type { LocalNote } from "./notesDb";

export function buildAssistantPrompt(
  question: string,
  selectedNote: Pick<LocalNote, "title" | "body"> | null
): string {
  const cleanQuestion = question.trim();
  if (!selectedNote) {
    return cleanQuestion;
  }
  return [
    "Use only the following saved note as context to answer the request.",
    "",
    `Note Title: ${selectedNote.title}`,
    "Note Content:",
    selectedNote.body,
    "",
    `Request: ${cleanQuestion}`,
  ].join("\n");
}

export interface SourcePresentation {
  badgeClass: "ok" | "cloud" | "warn";
  badgeText: string;
  explanation: string;
  technicalSource: string;
}

export function formatSourceMeta(
  res: Pick<HybridSmokeResult, "inferenceSource" | "fallbackModel">,
  answerStyle: AnswerStyle = "local_first"
): SourcePresentation {
  if (res.inferenceSource === "ON_DEVICE") {
    if (answerStyle === "cloud_first") {
      return {
        badgeClass: "ok",
        badgeText: "Answered on this device (fallback)",
        explanation:
          "Detailed (cloud-first) fell back to local AI on this computer because cloud AI was unavailable (the SDK does not expose the specific fallback reason).",
        technicalSource: "inferenceSource: ON_DEVICE",
      };
    }
    return {
      badgeClass: "ok",
      badgeText: "Answered on this device",
      explanation: "Generated locally on your computer and works without internet.",
      technicalSource: "inferenceSource: ON_DEVICE",
    };
  }
  if (res.inferenceSource === "IN_CLOUD") {
    return {
      badgeClass: "cloud",
      badgeText: "Answered in the cloud",
      explanation:
        `Answered using Google's cloud AI (${res.fallbackModel}) because internet is available.`,
      technicalSource: `inferenceSource: IN_CLOUD (${res.fallbackModel})`,
    };
  }
  return {
    badgeClass: "warn",
    badgeText: "Answered (source unknown)",
    explanation:
      "Completed, but the SDK did not report whether it ran locally or in the cloud.",
    technicalSource: "inferenceSource: UNKNOWN",
  };
}

function appendInlineFormatted(parent: HTMLElement, text: string): void {
  const boldPattern = /(\*\*[^*]+\*\*|__[^_]+__)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = boldPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(
        document.createTextNode(text.slice(lastIndex, match.index))
      );
    }
    const token = match[0];
    const strong = document.createElement("strong");
    strong.textContent = token.slice(2, -2);
    parent.appendChild(strong);
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

export function isOnDeviceQuotaExceededError(err: unknown): boolean {
  if (err != null && typeof err === "object") {
    const name = (err as { name?: unknown }).name;
    if (name === "QuotaExceededError") {
      return true;
    }
  }
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.includes("429")) {
    return false;
  }
  return /quotaexceedederror|context\s*(window|overflow)|too\s*(long|large)\s*(for|input)|exceeds.*(context|window|input)/i.test(
    msg
  );
}

export interface ErrorDetailsPresentation {
  badgeText: string;
  friendlyMessage: string;
  technicalDetails: string;
}

export function formatInferenceErrorDetails(
  err: unknown,
  isOnline: boolean,
  appCheckTokenError?: string | null
): ErrorDetailsPresentation {
  const rawName = err != null && typeof err === "object" && "name" in err
    ? String((err as { name?: unknown }).name ?? "")
    : "";
  const msg = err instanceof Error ? err.message : String(err ?? "Unknown error");
  const rawDetails = rawName && !msg.startsWith(rawName) ? `${rawName}: ${msg}` : msg;
  const lower = msg.toLowerCase();

  if (isOnDeviceQuotaExceededError(err)) {
    return {
      badgeText: "Note too long for offline AI",
      friendlyMessage:
        "This note or document is too long for offline on-device AI. Try a shorter note, or switch to Detailed (cloud-first) when online.",
      technicalDetails: `${rawDetails}\n\nNote: Chrome's exact offline input limit cannot be read in advance without opening an extra model session.`,
    };
  }

  if (msg.includes("401") || msg.includes("403") || lower.includes("app check")) {
    const tokenDiag = appCheckTokenError
      ? `\nApp Check token error: ${appCheckTokenError}`
      : "";
    return {
      badgeText: "Cloud permission check failed",
      friendlyMessage:
        "Cloud AI could not verify access right now. Try again in a moment, or switch Answer style to Local-first if on-device AI is ready.",
      technicalDetails: `${rawDetails}${tokenDiag}\n\nApp Check / permission error (401/403):\n- Production site: Verify the Web App is linked to reCAPTCHA Enterprise in Firebase Console -> App Check -> Apps using the same VITE_FIREBASE_RECAPTCHA_SITE_KEY, this hostname is in the reCAPTCHA key's allowed domains, and no ad-blocker/automated browser bot check is blocking google.com/recaptcha.\n- Local dev: Use \`npm run dev\` and register the browser's debug token in Firebase Console -> App Check -> Apps.`,
    };
  }

  if (msg.includes("429") || lower.includes("quota")) {
    return {
      badgeText: "Cloud limit reached",
      friendlyMessage:
        "Cloud AI is temporarily busy or over its rate limit. Wait a moment and try again, or switch Answer style to Local-first.",
      technicalDetails: `${rawDetails}\n\nCloud quota/rate limit reached (429).`,
    };
  }

  if (!isOnline) {
    return {
      badgeText: "Unavailable offline",
      friendlyMessage:
        "You appear to be offline and on-device AI is not ready to answer in this browser yet.",
      technicalDetails: `${rawDetails || "Navigator reports offline."}\n\nNetwork status: Offline. No ready on-device model fulfilled the request.`,
    };
  }

  return {
    badgeText: "Could not get an answer",
    friendlyMessage:
      "Something went wrong while getting an AI answer. Please try again, or switch Answer style.",
    technicalDetails: rawDetails || "Unknown error.",
  };
}

export function formatInferenceErrorMessage(
  err: unknown,
  isOnline: boolean
): string {
  const details = formatInferenceErrorDetails(err, isOnline);
  return `${details.friendlyMessage} ${details.technicalDetails}`;
}

export function renderFormattedAnswer(
  container: HTMLElement,
  rawText: string
): void {
  container.replaceChildren();

  const lines = rawText.replace(/\r\n?/g, "\n").split("\n");
  let paragraphLines: string[] = [];
  let activeList: HTMLUListElement | HTMLOListElement | null = null;
  let activeListType: "ul" | "ol" | null = null;

  const flushParagraph = (): void => {
    if (paragraphLines.length === 0) return;
    const p = document.createElement("p");
    paragraphLines.forEach((line, idx) => {
      if (idx > 0) {
        p.appendChild(document.createElement("br"));
      }
      appendInlineFormatted(p, line);
    });
    container.appendChild(p);
    paragraphLines = [];
  };

  const flushList = (): void => {
    if (activeList) {
      container.appendChild(activeList);
      activeList = null;
      activeListType = null;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    const bulletMatch = line.match(/^\s*[-*+]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      if (activeListType !== "ul") {
        flushList();
        activeList = document.createElement("ul");
        activeListType = "ul";
      }
      const li = document.createElement("li");
      appendInlineFormatted(li, bulletMatch[1]);
      activeList!.appendChild(li);
      continue;
    }

    const numberedMatch = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (numberedMatch) {
      flushParagraph();
      if (activeListType !== "ol") {
        flushList();
        activeList = document.createElement("ol");
        activeListType = "ol";
      }
      const li = document.createElement("li");
      appendInlineFormatted(li, numberedMatch[1]);
      activeList!.appendChild(li);
      continue;
    }

    flushList();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();

  if (container.childNodes.length === 0) {
    const p = document.createElement("p");
    p.textContent = "(Empty response)";
    container.appendChild(p);
  }
}
