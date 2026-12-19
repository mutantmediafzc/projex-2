"use client";

import { useState } from "react";
import { chooseFromDropbox, isDropboxConfigured, type DropboxFile } from "@/lib/dropbox";

type Props = {
  onChoose: (file: DropboxFile) => void;
  extensions?: string[];
  folderselect?: boolean;
  label?: string;
  className?: string;
  compact?: boolean;
};

/** "Choose from Dropbox" button. Hidden when Dropbox is not configured. */
export default function DropboxChooseButton({ onChoose, extensions, folderselect, label = "Choose from Dropbox", className = "", compact = false }: Props) {
  const [error, setError] = useState<string | null>(null);
  if (!isDropboxConfigured()) return null;

  async function open() {
    setError(null);
    try {
      const [file] = await chooseFromDropbox({ extensions, folderselect });
      if (file) onChoose(file);
    } catch (chooseError) {
      setError(chooseError instanceof Error ? chooseError.message : "Could not open Dropbox.");
    }
  }

  return (
    <span className={`inline-flex flex-col ${className}`}>
      <button
        type="button"
        onClick={() => void open()}
        title={label}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0061FE]/30 bg-white font-medium text-[#0061FE] hover:bg-[#0061FE]/5 ${
          compact ? "h-9 w-9 shrink-0" : "w-full px-3 py-2 text-xs"
        }`}
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d="M6 2 0 5.9l6 3.9 6-3.9L6 2Zm12 0-6 3.9 6 3.9 6-3.9L18 2ZM0 13.7l6 3.9 6-3.9-6-3.9-6 3.9Zm18-3.9-6 3.9 6 3.9 6-3.9-6-3.9ZM6 18.9l6 3.9 6-3.9-6-3.9-6 3.9Z" />
        </svg>
        {!compact && label}
      </button>
      {error && <span className="mt-1 text-[11px] text-rose-600">{error}</span>}
    </span>
  );
}
