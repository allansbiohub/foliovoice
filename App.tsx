/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  AudioPlayerProvider,
  useAudioPlayer,
} from "./context/AudioPlayerContext";
import { BookmarksScreen } from "./components/BookmarksScreen";
import { GoogleDriveModal } from "./components/GoogleDriveModal";
import { HistoryScreen } from "./components/HistoryScreen";
import { LibraryScreen } from "./components/LibraryScreen";
import { PersistentPlayerDock } from "./components/PersistentPlayerDock";
import { PreferencesScreen } from "./components/PreferencesScreen";
import { ReaderScreen } from "./components/ReaderScreen";
import { MobileTabBar, TopNav } from "./components/TopNav";

function AppShell() {
  const { activeScreen, isHydrating } = useAudioPlayer();
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const isReader = !isHydrating && activeScreen === "reader";

  return (
    <div
      className={`${
        isReader ? "h-dvh overflow-hidden" : "min-h-dvh"
      } flex flex-col bg-[#F8F8F6] dark:bg-[#0D1014] text-[#141517] dark:text-[#F1F3F5]`}
    >
      <TopNav onOpenDriveImport={() => setDriveModalOpen(true)} />

      {isHydrating ? (
        <div className="flex-1 flex items-center justify-center py-24 px-4">
          <div className="flex items-center gap-2.5 text-sm text-[#5C616B] dark:text-[#98A1B0]">
            <Loader2 className="w-4 h-4 animate-spin text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
            <span>Restoring library and playback positions…</span>
          </div>
        </div>
      ) : (
        <div
          className={
            isReader ? "flex-1 min-h-0 flex flex-col overflow-hidden" : "flex-1"
          }
        >
          {activeScreen === "library" && (
            <LibraryScreen onOpenDriveImport={() => setDriveModalOpen(true)} />
          )}
          {activeScreen === "reader" && <ReaderScreen />}
          {activeScreen === "bookmarks" && <BookmarksScreen />}
          {activeScreen === "history" && <HistoryScreen />}
          {activeScreen === "preferences" && <PreferencesScreen />}
        </div>
      )}

      {/* Mounted persistently at root so audio & controls survive all screen transitions */}
      <PersistentPlayerDock />

      {/* Native iPhone thumb-zone bottom navigation bar */}
      <MobileTabBar />

      {/* Google Drive PDF / Docs import modal */}
      <GoogleDriveModal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <AudioPlayerProvider>
      <AppShell />
    </AudioPlayerProvider>
  );
}
