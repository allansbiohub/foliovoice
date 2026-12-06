import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  X,
} from "lucide-react";
import { User } from "firebase/auth";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import {
  DriveAuthError,
  fetchDriveFileAsPdf,
  getCurrentGoogleUser,
  getDriveAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleDriveAuth,
  loadGooglePickerApi,
  openGoogleDrivePicker,
  PickedDriveFile,
} from "../lib/googleDrive";

interface GoogleDriveModalProps {
  open: boolean;
  onClose: () => void;
}

export function GoogleDriveModal({ open, onClose }: GoogleDriveModalProps) {
  const { uploadPdfFile } = useAudioPlayer();

  const [user, setUser] = useState<User | null>(() => getCurrentGoogleUser());
  const [needsAuth, setNeedsAuth] = useState<boolean>(
    () => !getDriveAccessToken()
  );
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isOpeningPicker, setIsOpeningPicker] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [importingStatus, setImportingStatus] = useState<{
    fileName: string;
    index: number;
    total: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoLaunchedRef = useRef(false);

  // Preload Google Picker script quietly in the background
  useEffect(() => {
    loadGooglePickerApi().catch(() => {
      // Will retry on demand when user clicks
    });
  }, []);

  // Keep auth state synchronized with Firebase Auth & in-memory token
  useEffect(() => {
    const unsubscribe = initGoogleDriveAuth(
      (authedUser) => {
        setUser(authedUser);
        setNeedsAuth(false);
      },
      () => {
        setNeedsAuth(true);
      }
    );
    return unsubscribe;
  }, []);

  const importPickedFiles = useCallback(
    async (pickedFiles: PickedDriveFile[]) => {
      setPickerVisible(false);
      setError(null);

      try {
        for (let i = 0; i < pickedFiles.length; i++) {
          const item = pickedFiles[i];
          setImportingStatus({
            fileName: item.name,
            index: i + 1,
            total: pickedFiles.length,
          });
          const pdfFile = await fetchDriveFileAsPdf(item);
          await uploadPdfFile(pdfFile);
        }
        setImportingStatus(null);
        onClose();
      } catch (err: unknown) {
        setImportingStatus(null);
        if (err instanceof DriveAuthError) {
          setNeedsAuth(true);
          setError(err.message);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to import selected file from Google Drive."
          );
        }
      }
    },
    [onClose, uploadPdfFile]
  );

  const launchDrivePicker = useCallback(async () => {
    setIsOpeningPicker(true);
    setError(null);
    try {
      setPickerVisible(true);
      await openGoogleDrivePicker({
        onPicked: (pickedFiles) => {
          importPickedFiles(pickedFiles);
        },
        onCancel: () => {
          setPickerVisible(false);
        },
      });
    } catch (err: unknown) {
      setPickerVisible(false);
      if (err instanceof DriveAuthError) {
        setNeedsAuth(true);
        setError(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not open the Google Drive file picker."
        );
      }
    } finally {
      setIsOpeningPicker(false);
    }
  }, [importPickedFiles]);

  // If user is already signed in when opening the Drive import flow, open Picker directly!
  useEffect(() => {
    if (!open) {
      autoLaunchedRef.current = false;
      setPickerVisible(false);
      setError(null);
      return;
    }

    if (getDriveAccessToken()) {
      setNeedsAuth(false);
      if (!autoLaunchedRef.current) {
        autoLaunchedRef.current = true;
        launchDrivePicker();
      }
    } else {
      setNeedsAuth(true);
    }
  }, [open, launchDrivePicker]);

  // Escape key closes modal when picker isn't active
  useEffect(() => {
    if (!open || pickerVisible || importingStatus) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, pickerVisible, importingStatus, onClose]);

  if (!open) return null;

  // Hide our modal backdrop while Google Picker's own native modal is visible on screen
  if (pickerVisible) {
    return null;
  }

  const handleSignInAndBrowse = async () => {
    setIsSigningIn(true);
    setError(null);
    try {
      const res = await googleSignIn();
      setUser(res.user);
      setNeedsAuth(false);
      autoLaunchedRef.current = true;
      // Immediately launch the native Google Drive Picker right after sign-in!
      await launchDrivePicker();
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: string }).code)
          : "";
      if (code === "auth/popup-closed-by-user") {
        setError("Sign-in window was closed before completing.");
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not sign in with Google."
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await googleSignOut();
    setUser(null);
    setNeedsAuth(true);
    setError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-modal-title"
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !importingStatus) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-xl bg-white dark:bg-[#151A21] border-t sm:border border-[#E6E6E2] dark:border-[#262D38] shadow-xl overflow-hidden pb-safe">
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <span className="w-10 h-1 rounded-full bg-[#D8D8D2] dark:bg-[#323B49]" />
        </div>
        {/* Header */}
        <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-b border-[#E6E6E2] dark:border-[#232A35] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="drive-modal-title"
              className="font-serif text-lg font-semibold text-[#141517] dark:text-[#F1F3F5]"
            >
              Import from Google Drive
            </h2>
            {!needsAuth && user && (
              <div className="mt-0.5 flex items-center gap-2 text-xs text-[#5C616B] dark:text-[#98A1B0]">
                <span className="truncate">
                  {user.email || user.displayName}
                </span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 hover:text-[#141517] dark:hover:text-[#F1F3F5] cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={Boolean(importingStatus)}
            onClick={onClose}
            aria-label="Close Google Drive dialog"
            className="min-w-[44px] min-h-[44px] -mr-2 sm:mr-0 sm:min-w-0 sm:min-h-0 sm:p-1.5 inline-flex items-center justify-center rounded-full sm:rounded-md text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 sm:px-6 py-7 sm:py-8 flex flex-col items-center text-center">
          {importingStatus ? (
            <>
              <div className="w-12 h-12 rounded-xl bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 flex items-center justify-center text-[#0F766E] dark:text-[#2DD4BF] mb-4">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
              <h3 className="font-serif text-lg font-semibold text-[#141517] dark:text-[#F1F3F5]">
                Importing from Google Drive…
              </h3>
              <p className="mt-2 text-sm text-[#5C616B] dark:text-[#98A1B0] max-w-sm truncate">
                {importingStatus.fileName}
              </p>
              {importingStatus.total > 1 && (
                <p className="mt-1 text-xs font-mono tabular-nums text-[#7C828D]">
                  File {importingStatus.index} of {importingStatus.total}
                </p>
              )}
            </>
          ) : needsAuth ? (
            <>
              <div className="w-12 h-12 rounded-xl bg-[#F4F4F1] dark:bg-[#1F2631] flex items-center justify-center text-[#0F766E] dark:text-[#2DD4BF] mb-4">
                <HardDrive className="w-6 h-6" />
              </div>
              <h3 className="font-serif text-xl font-semibold text-[#141517] dark:text-[#F1F3F5]">
                Browse your Google Drive PDFs
              </h3>
              <p className="mt-2 text-sm text-[#5C616B] dark:text-[#98A1B0] leading-relaxed">
                Sign in with Google to open the native Google Drive file picker,
                browse your folders visually, and select one or more PDFs to
                import.
              </p>

              {/* Official-style Sign in with Google button */}
              <button
                type="button"
                disabled={isSigningIn}
                onClick={handleSignInAndBrowse}
                className="mt-6 inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-full bg-white hover:bg-[#F8FAFC] text-[#1F1F1F] border border-[#747775] shadow-xs text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F766E]"
              >
                {isSigningIn ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
                ) : (
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="w-[18px] h-[18px] shrink-0 block"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                )}
                <span>
                  {isSigningIn ? "Connecting…" : "Sign in with Google"}
                </span>
              </button>
            </>
          ) : (
            <>
              <div className="w-12 h-12 rounded-xl bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 flex items-center justify-center text-[#0F766E] dark:text-[#2DD4BF] mb-4">
                <FolderOpen className="w-6 h-6" />
              </div>
              <h3 className="font-serif text-xl font-semibold text-[#141517] dark:text-[#F1F3F5]">
                Google Drive Connected
              </h3>
              <p className="mt-2 text-sm text-[#5C616B] dark:text-[#98A1B0] leading-relaxed">
                Open the Google Drive file picker to browse your folders, preview
                your PDFs and Google Docs, and import them directly.
              </p>

              <button
                type="button"
                disabled={isOpeningPicker}
                onClick={launchDrivePicker}
                className="mt-6 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isOpeningPicker ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FolderOpen className="w-4 h-4" />
                )}
                <span>
                  {isOpeningPicker
                    ? "Opening Google Drive…"
                    : "Open Google Drive Picker"}
                </span>
              </button>
            </>
          )}

          {error && (
            <div className="mt-5 w-full p-3 rounded-lg bg-[#FEF2F2] dark:bg-[#2B1517] border border-[#FECACA] dark:border-[#5C2327] text-xs text-[#991B1B] dark:text-[#FCA5A5] text-left leading-relaxed">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
