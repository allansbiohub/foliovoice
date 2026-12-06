import React, { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  Clock,
  HardDrive,
  Library,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import { AppScreen } from "../types";

const NAV_ITEMS: Array<{
  id: AppScreen;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "library", label: "Library", mobileLabel: "Library", icon: Library },
  { id: "reader", label: "Reader", mobileLabel: "Reader", icon: BookOpen },
  { id: "bookmarks", label: "Bookmarks", mobileLabel: "Marks", icon: Bookmark },
  { id: "history", label: "History", mobileLabel: "History", icon: Clock },
  {
    id: "preferences",
    label: "Preferences",
    mobileLabel: "Voices",
    icon: SlidersHorizontal,
  },
];

interface TopNavProps {
  onOpenDriveImport: () => void;
}

export function TopNav({ onOpenDriveImport }: TopNavProps) {
  const { activeScreen, setActiveScreen, uploadPdfFile, uploadProgress } =
    useAudioPlayer();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
    };
  }, [menuOpen]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      await uploadPdfFile(file);
    }
  };

  return (
    <header className="relative md:sticky md:top-0 z-30 pt-safe bg-[#F8F8F6]/95 dark:bg-[#0D1014]/95 backdrop-blur-sm border-b border-[#E6E6E2] dark:border-[#232A35] shrink-0">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-13 md:h-14 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveScreen("library")}
          className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-[#141517] dark:text-[#F1F3F5] whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm cursor-pointer"
        >
          FolioVoice
        </button>

        {/* Zone 2: Clean single-line text nav links (Desktop / Tablet; iPhone uses thumb-zone MobileTabBar) */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 py-1"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveScreen(item.id)}
                className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm ${
                  isActive
                    ? "text-[#141517] dark:text-[#F1F3F5]"
                    : "text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5]"
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[11px] h-[2px] bg-[#0F766E] dark:bg-[#2DD4BF]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div ref={menuRef} className="relative shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload PDF document"
          />
          <button
            type="button"
            disabled={Boolean(uploadProgress)}
            onClick={() => setMenuOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 min-h-[40px] md:min-h-0 py-2 text-xs sm:text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#0F766E] dark:hover:bg-[#11847B] disabled:opacity-60 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F766E]"
          >
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{uploadProgress ? "Importing…" : "Upload PDF"}</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-80 shrink-0" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-2 w-60 sm:w-56 p-1.5 rounded-xl bg-white dark:bg-[#1A2029] border border-[#E6E6E2] dark:border-[#2C3442] shadow-lg z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className="w-full flex items-center gap-3 px-3 min-h-[44px] sm:min-h-0 py-2.5 sm:py-2 rounded-lg text-left text-sm sm:text-xs font-medium text-[#141517] dark:text-[#F1F3F5] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
                <span>Upload from Device</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenDriveImport();
                }}
                className="w-full flex items-center gap-3 px-3 min-h-[44px] sm:min-h-0 py-2.5 sm:py-2 rounded-lg text-left text-sm sm:text-xs font-medium text-[#141517] dark:text-[#F1F3F5] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] transition-colors cursor-pointer"
              >
                <HardDrive className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
                <span>Import from Google Drive</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export function MobileTabBar() {
  const { activeScreen, setActiveScreen } = useAudioPlayer();

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#12161D]/95 backdrop-blur-md border-t border-[#E6E6E2] dark:border-[#232A35] pb-safe"
    >
      <div className="grid grid-cols-5 h-14">
        {NAV_ITEMS.map((item) => {
          const isActive = activeScreen === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveScreen(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E] ${
                isActive
                  ? "text-[#0F766E] dark:text-[#2DD4BF]"
                  : "text-[#6E747F] dark:text-[#8E98A8]"
              }`}
            >
              <Icon className="w-[19px] h-[19px] shrink-0" aria-hidden="true" />
              <span
                className={`text-[10px] leading-tight whitespace-nowrap ${
                  isActive ? "font-semibold" : "font-medium"
                }`}
              >
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
