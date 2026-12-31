"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import Link from "next/link";
import { useParams } from "next/navigation";
import DanoteCanvas from "./DanoteCanvas";

type Board = {
  id: string;
  name: string;
  description: string | null;
};

export default function BoardPage() {
  const params = useParams();
  const boardId = params.boardId as string;
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState("");

  useEffect(() => {
    async function loadBoard() {
      const { data } = await supabaseClient
        .from("danote_boards")
        .select("*")
        .eq("id", boardId)
        .single();
      if (data) setBoard(data as Board);
      setLoading(false);
    }
    loadBoard();
  }, [boardId]);

  async function saveBoardName() {
    if (!board || !editName.trim()) {
      setIsEditingName(false);
      return;
    }
    const { error } = await supabaseClient
      .from("danote_boards")
      .update({ name: editName.trim() })
      .eq("id", boardId);
    if (!error) {
      setBoard({ ...board, name: editName.trim() });
    }
    setIsEditingName(false);
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-cyan-500 border-t-transparent" />
      </div>
    );
  }

  if (!board) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center">
        <p className="text-slate-500">Board not found</p>
        <Link href="/danote" className="mt-4 text-[color:var(--g-3b6e1f)] hover:underline">
          Back to boards
        </Link>
      </div>
    );
  }

  // A board opens full screen, over the sidebar and header; the back arrow returns to Boards.
  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#ECEAE4] bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            href="/danote"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111] hover:bg-[#ECEAE4]"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </Link>
          <div>
            {isEditingName ? (
              <input
                autoFocus
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onBlur={saveBoardName}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveBoardName();
                  if (e.key === "Escape") setIsEditingName(false);
                }}
                className="rounded-lg border border-[#ECEAE4] bg-white px-2 py-0.5 text-lg font-semibold text-[#111111] focus:border-[#111111] focus:outline-none"
              />
            ) : (
              <h1 
                className="-ml-2 cursor-pointer rounded-lg px-2 py-0.5 text-lg font-semibold tracking-[-0.02em] text-[#111111] hover:bg-[#F7F6F3]"
                onClick={() => { setEditName(board.name); setIsEditingName(true); }}
                title="Click to rename"
              >
                {board.name}
              </h1>
            )}
            {board.description && (
              <p className="text-xs text-[#6B6A65]">{board.description}</p>
            )}
          </div>
        </div>
      </div>

      {/* Canvas */}
      <DanoteCanvas boardId={boardId} />
    </div>
  );
}
