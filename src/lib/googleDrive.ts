import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";

export const SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
];

// Google Cloud Project Number required by Google Picker to grant drive.file read access
const GOOGLE_APP_ID =
  firebaseConfig.messagingSenderId ||
  (firebaseConfig.oAuthClientId ? firebaseConfig.oAuthClientId.split("-")[0] : "");

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: "consent select_account",
  include_granted_scopes: "true",
});

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let pickerLoadPromise: Promise<void> | null = null;

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
}

export class DriveAuthError extends Error {
  constructor(
    message = "Google Drive permissions are required. Please sign in with Google and allow Drive access."
  ) {
    super(message);
    this.name = "DriveAuthError";
  }
}

declare global {
  interface Window {
    gapi?: {
      load: (
        apiName: string,
        options: {
          callback: () => void;
          onerror?: () => void;
          timeout?: number;
          ontimeout?: () => void;
        }
      ) => void;
    };
    google?: {
      picker?: {
        PickerBuilder: new () => GooglePickerBuilder;
        DocsView: new (viewId?: string) => GoogleDocsView;
        DocsViewMode: {
          GRID: string;
          LIST: string;
        };
        ViewId: {
          DOCS: string;
          PDFS: string;
          RECENTLY_PICKED: string;
        };
        Feature: {
          MULTISELECT_ENABLED: string;
          SUPPORT_DRIVES: string;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
          LOADED: string;
        };
        Response: {
          ACTION: string;
          DOCUMENTS: string;
        };
      };
    };
  }
}

interface GoogleDocsView {
  setMimeTypes: (mimeTypes: string) => GoogleDocsView;
  setIncludeFolders: (include: boolean) => GoogleDocsView;
  setSelectFolderEnabled: (enabled: boolean) => GoogleDocsView;
  setMode: (mode: string) => GoogleDocsView;
  setLabel: (label: string) => GoogleDocsView;
}

interface GooglePickerBuilder {
  addView: (view: GoogleDocsView | string) => GooglePickerBuilder;
  enableFeature: (feature: string) => GooglePickerBuilder;
  setAppId: (appId: string) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setOrigin: (origin: string) => GooglePickerBuilder;
  setTitle: (title: string) => GooglePickerBuilder;
  setCallback: (cb: (data: GooglePickerCallbackData) => void) => GooglePickerBuilder;
  build: () => { setVisible: (visible: boolean) => void };
}

interface GooglePickerCallbackData {
  action: string;
  docs?: Array<{
    id: string;
    name: string;
    mimeType: string;
    sizeBytes?: number;
  }>;
}

export function initGoogleDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

async function verifyDriveTokenScopes(accessToken: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    if (!res.ok) return false;
    const info = (await res.json()) as { scope?: string };
    const granted = new Set((info.scope ?? "").split(/\s+/).filter(Boolean));
    return (
      granted.has("https://www.googleapis.com/auth/drive.file") &&
      granted.has("https://www.googleapis.com/auth/drive.metadata.readonly")
    );
  } catch {
    // If tokeninfo is unreachable due to network policy, allow proceeding
    return true;
  }
}

export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new DriveAuthError("Could not obtain Google Drive access token.");
    }

    const hasDriveScope = await verifyDriveTokenScopes(credential.accessToken);
    if (!hasDriveScope) {
      cachedAccessToken = null;
      throw new DriveAuthError(
        "Google Drive permissions were not checked during sign-in. Click 'Sign in with Google' again and check all Google Drive access boxes."
      );
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignOut(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentGoogleUser(): User | null {
  return auth.currentUser;
}

export function loadGooglePickerApi(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser environment required."));
  }
  if (window.google?.picker) {
    return Promise.resolve();
  }
  if (pickerLoadPromise) {
    return pickerLoadPromise;
  }

  pickerLoadPromise = new Promise<void>((resolve, reject) => {
    const loadPickerModule = () => {
      if (!window.gapi) {
        pickerLoadPromise = null;
        reject(new Error("Google API loader did not initialize."));
        return;
      }
      window.gapi.load("picker", {
        callback: () => {
          if (window.google?.picker) {
            resolve();
          } else {
            pickerLoadPromise = null;
            reject(new Error("Google Picker failed to load."));
          }
        },
        onerror: () => {
          pickerLoadPromise = null;
          reject(new Error("Failed to load Google Picker script."));
        },
        timeout: 12000,
        ontimeout: () => {
          pickerLoadPromise = null;
          reject(new Error("Timed out loading Google Drive Picker."));
        },
      });
    };

    if (window.gapi) {
      loadPickerModule();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );
    if (existingScript) {
      existingScript.addEventListener("load", loadPickerModule, { once: true });
      existingScript.addEventListener(
        "error",
        () => {
          pickerLoadPromise = null;
          reject(new Error("Could not load Google API script."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.defer = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      pickerLoadPromise = null;
      reject(new Error("Could not load Google API script."));
    };
    document.head.appendChild(script);
  });

  return pickerLoadPromise;
}

export async function openGoogleDrivePicker(callbacks: {
  onPicked: (files: PickedDriveFile[]) => void;
  onCancel?: () => void;
}): Promise<void> {
  const accessToken = cachedAccessToken;
  if (!accessToken) {
    throw new DriveAuthError();
  }

  await loadGooglePickerApi();

  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error("Google Drive Picker is unavailable.");
  }

  const pickerOrigin =
    window.location.ancestorOrigins &&
    window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[
          window.location.ancestorOrigins.length - 1
        ]
      : window.location.origin;

  const builder = new pickerApi.PickerBuilder();

  if (pickerApi.DocsView) {
    const pdfsOnlyView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
      .setMimeTypes("application/pdf")
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false);
    if (pickerApi.DocsViewMode?.GRID) {
      pdfsOnlyView.setMode(pickerApi.DocsViewMode.GRID);
    }
    pdfsOnlyView.setLabel("PDF Files");

    const allDocsView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
      .setMimeTypes("application/pdf,application/vnd.google-apps.document")
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false);
    if (pickerApi.DocsViewMode?.GRID) {
      allDocsView.setMode(pickerApi.DocsViewMode.GRID);
    }
    allDocsView.setLabel("PDFs & Google Docs");

    builder.addView(pdfsOnlyView).addView(allDocsView);
  } else {
    builder.addView(pickerApi.ViewId.DOCS);
  }

  if (pickerApi.Feature?.MULTISELECT_ENABLED) {
    builder.enableFeature(pickerApi.Feature.MULTISELECT_ENABLED);
  }
  if (pickerApi.Feature?.SUPPORT_DRIVES) {
    builder.enableFeature(pickerApi.Feature.SUPPORT_DRIVES);
  }

  if (GOOGLE_APP_ID && typeof builder.setAppId === "function") {
    builder.setAppId(GOOGLE_APP_ID);
  }

  const picker = builder
    .setOAuthToken(accessToken)
    .setOrigin(pickerOrigin)
    .setTitle("Select PDFs from Google Drive")
    .setCallback((data: GooglePickerCallbackData) => {
      if (data.action === pickerApi.Action.PICKED && data.docs?.length) {
        const picked: PickedDriveFile[] = data.docs.map((d) => ({
          id: d.id,
          name: d.name,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
        }));
        callbacks.onPicked(picked);
      } else if (data.action === pickerApi.Action.CANCEL) {
        callbacks.onCancel?.();
      }
    })
    .build();

  picker.setVisible(true);
}

export async function fetchDriveFileAsPdf(
  file: PickedDriveFile
): Promise<File> {
  const token = cachedAccessToken;
  if (!token) {
    throw new DriveAuthError();
  }

  const isGoogleDoc = file.mimeType === "application/vnd.google-apps.document";
  const url = isGoogleDoc
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        file.id
      )}/export?mimeType=application/pdf`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        file.id
      )}?alt=media&supportsAllDrives=true`;

  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (res.ok || (res.status !== 403 && res.status !== 404)) {
      break;
    }
    // Brief delay in case Picker's per-file drive.file grant is still propagating
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  if (!res) {
    throw new Error(`Could not download "${file.name}" from Google Drive.`);
  }

  if (res.status === 401 || res.status === 403) {
    let message = "";
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      message = body.error?.message ?? "";
    } catch {
      // ignore
    }
    if (
      res.status === 401 ||
      message.toLowerCase().includes("insufficient") ||
      message.toLowerCase().includes("scope")
    ) {
      cachedAccessToken = null;
      throw new DriveAuthError(
        "Google Drive permission was not granted for this file. Please sign in again and allow Google Drive access."
      );
    }
    throw new Error(
      message || `Could not download "${file.name}" from Google Drive (${res.status}).`
    );
  }

  if (!res.ok) {
    let msg = `Could not download "${file.name}" from Google Drive (${res.status}).`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body.error?.message) msg = body.error.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const blob = await res.blob();
  const safeName = file.name.toLowerCase().endsWith(".pdf")
    ? file.name
    : `${file.name}.pdf`;

  return new File([blob], safeName, { type: "application/pdf" });
}
