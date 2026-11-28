import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  initializeAppCheck,
  onTokenChanged,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";
import {
  AIError,
  AIErrorCode,
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  type GenerativeModel,
} from "firebase/ai";

export type AppCheckMode =
  | "debug_provider"
  | "recaptcha_enterprise"
  | "not_configured";

export type ActualInferenceSource = "ON_DEVICE" | "IN_CLOUD" | "UNKNOWN";

export type AnswerStyle = "local_first" | "cloud_first";

export interface HybridSmokeResult {
  text: string;
  inferenceSource: ActualInferenceSource;
  elapsedMs: number;
  fallbackModel: string;
}

export interface OnDeviceReadiness {
  apiPresent: boolean;
  availability:
    | "available"
    | "downloadable"
    | "downloading"
    | "unavailable"
    | "unsupported_browser"
    | "error";
  chromeMajorVersion: number | null;
  detail: string;
}

interface LanguageModelGlobal {
  availability: () => Promise<
    "available" | "downloadable" | "downloading" | "unavailable"
  >;
}

const REQUIRED_ENV_KEYS = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_APP_ID",
] as const;

export function getMissingEnvKeys(): string[] {
  return REQUIRED_ENV_KEYS.filter((k) => !import.meta.env[k]);
}

export const FALLBACK_MODEL =
  (import.meta.env.VITE_FIREBASE_FALLBACK_MODEL as string | undefined)?.trim() ||
  "gemini-3.5-flash-lite";

let firebaseApp: FirebaseApp | null = null;
let appCheckInstance: AppCheck | null = null;
let hybridModel: GenerativeModel | null = null;
let onlyInCloudModel: GenerativeModel | null = null;
let onlyOnDeviceModel: GenerativeModel | null = null;
let currentAppCheckMode: AppCheckMode = "not_configured";
let initError: string | null = null;
let lastAppCheckTokenError: string | null = null;

function initFirebaseServices(): void {
  const missing = getMissingEnvKeys();
  if (missing.length > 0) {
    initError = `Missing Firebase env vars in .env.local: ${missing.join(", ")}`;
    return;
  }

  try {
    firebaseApp = initializeApp({
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
      measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
    });

    const debugEnv = (
      import.meta.env.VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN as string | undefined
    )?.trim();
    const recaptchaKey = (
      import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY as string | undefined
    )?.trim();

    if (import.meta.env.DEV && debugEnv) {
      // Enable App Check debug provider only in local development.
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
        debugEnv.toLowerCase() === "true" ? true : debugEnv;
      appCheckInstance = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider(
          recaptchaKey || "debug-mode-local-placeholder-key"
        ),
        isTokenAutoRefreshEnabled: true,
      });
      currentAppCheckMode = "debug_provider";
    } else if (recaptchaKey) {
      appCheckInstance = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider(recaptchaKey),
        isTokenAutoRefreshEnabled: true,
      });
      currentAppCheckMode = "recaptcha_enterprise";
    } else {
      currentAppCheckMode = "not_configured";
    }

    if (appCheckInstance) {
      onTokenChanged(
        appCheckInstance,
        () => {
          lastAppCheckTokenError = null;
        },
        (err) => {
          lastAppCheckTokenError =
            err instanceof Error ? err.message : String(err);
        }
      );
    }

    const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() });
    hybridModel = getGenerativeModel(ai, {
      mode: InferenceMode.PREFER_ON_DEVICE,
      inCloudParams: {
        model: FALLBACK_MODEL,
      },
    });
    onlyInCloudModel = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: FALLBACK_MODEL,
      },
    });
    onlyOnDeviceModel = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
    });
  } catch (err) {
    initError = err instanceof Error ? err.message : String(err);
  }
}

initFirebaseServices();

export function getLastAppCheckTokenError(): string | null {
  return lastAppCheckTokenError;
}

export function getFirebaseStatus(): {
  initialized: boolean;
  projectId: string;
  appCheckMode: AppCheckMode;
  appCheckInitialized: boolean;
  fallbackModel: string;
  initError: string | null;
} {
  return {
    initialized: Boolean(
      firebaseApp &&
        hybridModel &&
        onlyInCloudModel &&
        onlyOnDeviceModel &&
        !initError
    ),
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "(unset)",
    appCheckMode: currentAppCheckMode,
    appCheckInitialized: Boolean(appCheckInstance),
    fallbackModel: FALLBACK_MODEL,
    initError,
  };
}

export function detectChromeMajorVersion(): number | null {
  const match = navigator.userAgent.match(/Chrome\/(\d+)\./);
  return match ? Number(match[1]) : null;
}

export async function checkOnDeviceReadiness(): Promise<OnDeviceReadiness> {
  const chromeMajorVersion = detectChromeMajorVersion();
  const lm = (globalThis as unknown as { LanguageModel?: LanguageModelGlobal })
    .LanguageModel;

  if (!lm || typeof lm.availability !== "function") {
    return {
      apiPresent: false,
      availability: "unsupported_browser",
      chromeMajorVersion,
      detail:
        chromeMajorVersion && chromeMajorVersion < 139
          ? `Chrome ${chromeMajorVersion} detected; Chrome Desktop 139+ with Prompt API enabled is required for on-device inference.`
          : "Browser Prompt API (LanguageModel) is not available in this browser/environment. Cloud fallback will be used when online.",
    };
  }

  try {
    const availability = await lm.availability();
    const detailMap: Record<string, string> = {
      available:
        "On-device model reports ready (Prompt API available). Actual Nano version is not exposed by this API.",
      downloadable:
        "On-device model is downloadable. Click 'Prepare On-Device Model' to trigger download.",
      downloading: "On-device model is currently downloading in Chrome.",
      unavailable:
        "On-device model is unavailable on this device (hardware, disk space, or flag requirement not met).",
    };
    return {
      apiPresent: true,
      availability,
      chromeMajorVersion,
      detail: detailMap[availability] ?? `Status: ${availability}`,
    };
  } catch (err) {
    return {
      apiPresent: true,
      availability: "error",
      chromeMajorVersion,
      detail: `Error checking LanguageModel.availability(): ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}

export async function prepareOnDeviceModel(
  onProgress: (percent: number) => void
): Promise<void> {
  if (!hybridModel) {
    throw new Error(
      initError || "Firebase AI Logic hybrid model is not initialized."
    );
  }

  // Trigger on-device model initialization/download via Firebase AI Logic
  // only from an explicit user gesture.
  await hybridModel.initializeDeviceModel((progressValue) => {
    onProgress(Math.round(progressValue * 100));
  });
}

export function getModelForStyle(style: AnswerStyle): GenerativeModel | null {
  return style === "cloud_first" ? onlyInCloudModel : hybridModel;
}

export function isNetworkFailureError(err: unknown): boolean {
  if (!navigator.onLine) {
    return true;
  }
  if (err instanceof AIError) {
    const status = (err.customErrorData as { status?: unknown } | undefined)
      ?.status;
    // HTTP responses (401, 403, 429, 5xx, etc.) and API_NOT_ENABLED are not
    // network transport failures and must stay visible to the user.
    if (
      typeof status === "number" ||
      err.code === AIErrorCode.API_NOT_ENABLED ||
      err.code === AIErrorCode.FETCH_ERROR
    ) {
      return false;
    }
    if (err.code === AIErrorCode.ERROR) {
      return /failed to fetch|networkerror|load failed|network/i.test(
        err.message
      );
    }
    return false;
  }
  if (err instanceof Error && err.name === "AbortError") {
    return true;
  }
  return false;
}

function normalizeInferenceSource(rawSource: unknown): ActualInferenceSource {
  const normalized =
    typeof rawSource === "string" ? rawSource.toUpperCase() : "";
  return normalized === "ON_DEVICE" || normalized === "IN_CLOUD"
    ? normalized
    : "UNKNOWN";
}

export async function runHybridSmokeTest(
  prompt: string,
  style: AnswerStyle = "local_first"
): Promise<HybridSmokeResult> {
  if (!hybridModel || !onlyInCloudModel || !onlyOnDeviceModel) {
    throw new Error(
      initError || "Firebase AI Logic hybrid model is not initialized."
    );
  }

  const started = performance.now();

  if (style === "local_first") {
    const result = await hybridModel.generateContent(prompt);
    return {
      text: result.response.text(),
      inferenceSource: normalizeInferenceSource(
        result.response.inferenceSource
      ),
      elapsedMs: Math.round(performance.now() - started),
      fallbackModel: FALLBACK_MODEL,
    };
  }

  // Detailed (cloud-first): if known offline, go straight to ONLY_ON_DEVICE.
  if (!navigator.onLine) {
    const localResult = await onlyOnDeviceModel.generateContent(prompt);
    return {
      text: localResult.response.text(),
      inferenceSource: normalizeInferenceSource(
        localResult.response.inferenceSource
      ),
      elapsedMs: Math.round(performance.now() - started),
      fallbackModel: FALLBACK_MODEL,
    };
  }

  try {
    const cloudResult = await onlyInCloudModel.generateContent(prompt);
    return {
      text: cloudResult.response.text(),
      inferenceSource: normalizeInferenceSource(
        cloudResult.response.inferenceSource
      ),
      elapsedMs: Math.round(performance.now() - started),
      fallbackModel: FALLBACK_MODEL,
    };
  } catch (cloudErr) {
    if (!isNetworkFailureError(cloudErr)) {
      throw cloudErr;
    }
    const localResult = await onlyOnDeviceModel.generateContent(prompt);
    return {
      text: localResult.response.text(),
      inferenceSource: normalizeInferenceSource(
        localResult.response.inferenceSource
      ),
      elapsedMs: Math.round(performance.now() - started),
      fallbackModel: FALLBACK_MODEL,
    };
  }
}
