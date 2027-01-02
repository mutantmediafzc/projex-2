"use client";

import PageSkeleton from "@/components/PageSkeleton";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import ActionLabel, { PHONE_ICON_BUTTON } from "@/components/ActionLabel";

type Board = {
  id: string;
  name: string;
  folder_id: string | null;
  position: number;
  thumbnail_color: string | null;
  updated_at: string;
  cards: number;
};

type Folder = { id: string; name: string; position: number };

const UNSORTED = "unsorted";

/** Soft tile colours for the board icons, picked from the board id so each board keeps its colour. */
// The portal's soft tile colours.
const TILE_COLOURS = ["#EEF7D8", "#FDF0E3", "#E3F1F1", "#F3E8FB", "#E6EEFB", "#FBE7EE"];
function tileColour(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TILE_COLOURS[hash % TILE_COLOURS.length];
}

function BoardGlyph({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />
    </svg>
  );
}

async function fetchBoardsAndFolders(): Promise<{ boards: Board[]; folders: Folder[] }> {
  const [{ data: boardRows }, { data: folderRows }] = await Promise.all([
    supabaseClient.from("danote_boards").select("id, name, folder_id, position, thumbnail_color, updated_at, danote_elements(count)").order("position").order("updated_at", { ascending: false }),
    supabaseClient.from("danote_folders").select("id, name, position").order("position"),
  ]);
  return {
    boards: ((boardRows ?? []) as (Omit<Board, "cards"> & { danote_elements?: { count: number }[] })[]).map((row) => ({
      id: row.id,
      name: row.name,
      folder_id: row.folder_id,
      position: row.position ?? 0,
      thumbnail_color: row.thumbnail_color,
      updated_at: row.updated_at,
      cards: row.danote_elements?.[0]?.count ?? 0,
    })),
    folders: (folderRows ?? []) as Folder[],
  };
}

export default function BoardsPage() {
  const router = useRouter();
  const [boards, setBoards] = useState<Board[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editingFolder, setEditingFolder] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [drag, setDrag] = useState<{ kind: "board" | "folder"; id: string } | null>(null);
  const [dropAt, setDropAt] = useState<{ folder: string; index: number } | null>(null);
  const [folderDropAt, setFolderDropAt] = useState<number | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchBoardsAndFolders().then(({ boards: boardList, folders: folderList }) => {
      if (!alive) return;
      setBoards(boardList);
      setFolders(folderList);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const term = search.trim().toLowerCase();
  const columns = useMemo(() => {
    const byFolder = new Map<string, Board[]>();
    for (const board of boards) {
      if (term && !board.name.toLowerCase().includes(term)) continue;
      const key = board.folder_id && folders.some((f) => f.id === board.folder_id) ? board.folder_id : UNSORTED;
      byFolder.set(key, [...(byFolder.get(key) ?? []), board]);
    }
    for (const list of byFolder.values()) list.sort((a, b) => a.position - b.position);
    return byFolder;
  }, [boards, folders, term]);

  const unsorted = columns.get(UNSORTED) ?? [];

  async function newBoard(folderId: string | null) {
    const {
      data: { user },
    } = await supabaseClient.auth.getUser();
    const siblings = boards.filter((b) => (b.folder_id ?? null) === folderId);
    const position = siblings.length ? Math.max(...siblings.map((b) => b.position)) + 1 : 0;
    const { data } = await supabaseClient
      .from("danote_boards")
      .insert({ name: "Untitled", user_id: user?.id, folder_id: folderId, position, thumbnail_color: "from-brand-olive to-brand-olive" })
      .select("id")
      .single();
    if (data) router.push(`/danote/${(data as { id: string }).id}`);
  }

  async function newFolder() {
    const position = folders.length ? Math.max(...folders.map((f) => f.position)) + 1 : 0;
    const { data } = await supabaseClient.from("danote_folders").insert({ name: "Untitled", position }).select("id, name, position").single();
    if (data) {
      setFolders((prev) => [...prev, data as Folder]);
      setEditingFolder((data as Folder).id);
      setFolderName("Untitled");
    }
  }

  async function renameFolder(id: string) {
    const name = folderName.trim() || "Untitled";
    setEditingFolder(null);
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)));
    await supabaseClient.from("danote_folders").update({ name }).eq("id", id);
  }

  async function deleteFolder(folder: Folder) {
    setMenuFor(null);
    const count = boards.filter((b) => b.folder_id === folder.id).length;
    if (!confirm(count ? `Delete the folder "${folder.name}"? Its ${count} boards move to Unsorted.` : `Delete the folder "${folder.name}"?`)) return;
    setFolders((prev) => prev.filter((f) => f.id !== folder.id));
    setBoards((prev) => prev.map((b) => (b.folder_id === folder.id ? { ...b, folder_id: null } : b)));
    await supabaseClient.from("danote_folders").delete().eq("id", folder.id);
  }

  async function deleteBoard(board: Board) {
    setMenuFor(null);
    if (!confirm(`Delete the board "${board.name}"? This can't be undone.`)) return;
    setBoards((prev) => prev.filter((b) => b.id !== board.id));
    await supabaseClient.from("danote_boards").delete().eq("id", board.id);
  }

  /** Drop a board into a folder at a position; renumbers that folder so the order sticks. */
  async function moveBoard(boardId: string, folderKey: string, index: number) {
    const folderId = folderKey === UNSORTED ? null : folderKey;
    const moving = boards.find((b) => b.id === boardId);
    if (!moving) return;
    const list = boards.filter((b) => (b.folder_id ?? null) === folderId && b.id !== boardId).sort((a, b) => a.position - b.position);
    list.splice(Math.min(index, list.length), 0, { ...moving, folder_id: folderId });
    const updates = list.map((b, position) => ({ ...b, folder_id: folderId, position }));
    setBoards((prev) => prev.map((b) => updates.find((u) => u.id === b.id) ?? b));
    await Promise.all(
      updates
        .filter((u) => {
          const before = boards.find((b) => b.id === u.id);
          return !before || before.position !== u.position || (before.folder_id ?? null) !== folderId;
        })
        .map((u) => supabaseClient.from("danote_boards").update({ folder_id: folderId, position: u.position }).eq("id", u.id)),
    );
  }

  async function moveFolder(folderId: string, index: number) {
    const list = folders.filter((f) => f.id !== folderId);
    const moving = folders.find((f) => f.id === folderId);
    if (!moving) return;
    list.splice(Math.min(index, list.length), 0, moving);
    const updates = list.map((f, position) => ({ ...f, position }));
    setFolders(updates);
    await Promise.all(
      updates.filter((u) => folders.find((f) => f.id === u.id)?.position !== u.position).map((u) => supabaseClient.from("danote_folders").update({ position: u.position }).eq("id", u.id)),
    );
  }

  function endDrag() {
    setDrag(null);
    setDropAt(null);
    setFolderDropAt(null);
  }

  if (loading) {
    return (
      <PageSkeleton />
    );
  }

  const renderColumn = (key: string, title: string, list: Board[], folder: Folder | null, folderIndex: number) => (
    <div
      key={key}
      className={`relative flex w-64 shrink-0 flex-col rounded-[24px] border bg-white p-1 ${drag?.kind === "board" && dropAt?.folder === key ? "border-[#111111]" : "border-[#ECEAE4]"}`}
      onDragOver={(e) => {
        if (drag?.kind === "folder" && folder) {
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          setFolderDropAt(e.clientX < rect.left + rect.width / 2 ? folderIndex : folderIndex + 1);
          return;
        }
        if (drag?.kind !== "board") return;
        e.preventDefault();
        if (dropAt?.folder !== key) setDropAt({ folder: key, index: list.length });
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (drag?.kind === "board" && dropAt) void moveBoard(drag.id, dropAt.folder, dropAt.index);
        if (drag?.kind === "folder" && folderDropAt !== null) void moveFolder(drag.id, folderDropAt > folders.findIndex((f) => f.id === drag.id) ? folderDropAt - 1 : folderDropAt);
        endDrag();
      }}
    >
      {drag?.kind === "folder" && folderDropAt === folderIndex && folder && <div className="absolute -left-2.5 top-0 h-full w-1 rounded bg-brand-olive" />}
      {drag?.kind === "folder" && folderDropAt === folderIndex + 1 && folder && <div className="absolute -right-2.5 top-0 h-full w-1 rounded bg-brand-olive" />}

      {/* Folder title: drag it to reorder folders, click to rename */}
      <div
        className={`group/head relative px-3 pb-2 pt-4 text-center ${folder ? "cursor-grab active:cursor-grabbing" : ""}`}
        draggable={!!folder && editingFolder !== folder.id}
        onDragStart={(e) => {
          if (!folder) return;
          e.dataTransfer.effectAllowed = "move";
          setDrag({ kind: "folder", id: folder.id });
        }}
        onDragEnd={endDrag}
      >
        {folder && editingFolder === folder.id ? (
          <input
            autoFocus
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={() => void renameFolder(folder.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void renameFolder(folder.id);
              if (e.key === "Escape") setEditingFolder(null);
            }}
            className="w-full rounded border border-brand-olive px-2 py-0.5 text-center text-[15px] font-semibold text-[#111111] focus:outline-none"
          />
        ) : (
          <h2
            className={`truncate text-[15px] font-semibold tracking-[-0.01em] text-[#111111] ${folder ? "cursor-text" : ""}`}
            onClick={() => {
              if (!folder) return;
              setEditingFolder(folder.id);
              setFolderName(folder.name);
            }}
            title={folder ? "Click to rename" : undefined}
          >
            {title}
          </h2>
        )}
        <p className="text-[11px] text-slate-500">
          {list.length} {list.length === 1 ? "board" : "boards"}
        </p>
        {folder && (
          <div className="absolute right-1.5 top-2">
            <button
              onClick={() => setMenuFor(menuFor === `f:${folder.id}` ? null : `f:${folder.id}`)}
              className="flex h-6 w-6 items-center justify-center rounded text-slate-400 opacity-0 hover:bg-slate-100 hover:text-slate-700 group-hover/head:opacity-100"
              aria-label="Folder options"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
            </button>
            {menuFor === `f:${folder.id}` && (
              <div className="absolute right-0 z-20 mt-1 w-40 rounded-lg border border-slate-200 bg-white py-1 text-left text-sm shadow-lg">
                <button className="block w-full px-3 py-1.5 text-left hover:bg-slate-50" onClick={() => { setMenuFor(null); setEditingFolder(folder.id); setFolderName(folder.name); }}>Rename</button>
                <button className="block w-full px-3 py-1.5 text-left text-red-600 hover:bg-red-50" onClick={() => void deleteFolder(folder)}>Delete folder</button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Boards in the folder */}
      <div className="flex flex-col gap-1.5 px-2 pb-2">
        {list.map((board, index) => (
          <div key={board.id}>
            {drag?.kind === "board" && dropAt?.folder === key && dropAt.index === index && <div className="mb-1.5 h-0.5 rounded bg-brand-olive" />}
            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                setDrag({ kind: "board", id: board.id });
              }}
              onDragEnd={endDrag}
              onDragOver={(e) => {
                if (drag?.kind !== "board") return;
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const at = e.clientY < rect.top + rect.height / 2 ? index : index + 1;
                if (dropAt?.folder !== key || dropAt.index !== at) setDropAt({ folder: key, index: at });
              }}
              onClick={() => router.push(`/danote/${board.id}`)}
              className={`group/board relative flex cursor-pointer items-center gap-2.5 rounded-[16px] border border-[#ECEAE4] bg-white p-2 transition hover:border-[#DCD9D2] hover:bg-[#F7F6F3] ${drag?.id === board.id ? "opacity-40" : ""}`}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#111111]" style={{ backgroundColor: tileColour(board.id) }}>
                <BoardGlyph className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[13px] font-medium leading-snug text-slate-900">{board.name}</p>
                <p className="text-[11px] text-slate-500">
                  {board.cards} {board.cards === 1 ? "card" : "cards"}
                </p>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  void deleteBoard(board);
                }}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-300 opacity-0 hover:bg-red-50 hover:text-red-500 group-hover/board:opacity-100"
                aria-label="Delete board"
                title="Delete board"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /></svg>
              </button>
            </div>
          </div>
        ))}
        {drag?.kind === "board" && dropAt?.folder === key && dropAt.index >= list.length && <div className="h-0.5 rounded bg-brand-olive" />}
        {!list.length && !term && <p className="py-4 text-center text-xs text-slate-400">Drag boards here</p>}
        <button
          onClick={() => void newBoard(folder?.id ?? null)}
          aria-label="New board" title="New board" className={`${PHONE_ICON_BUTTON} mt-1 flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-medium text-[#6B6A65] hover:bg-[color:var(--g-d4f26a)] hover:text-[#111111]`}
        >
          <svg className="hidden sm:block h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          <ActionLabel icon="plus" label="New board" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col" onClick={() => menuFor && setMenuFor(null)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Boards</h1>
          <p className="text-sm text-slate-500">
            {boards.length} boards in {folders.length} folders
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search boards"
            className="w-56 min-w-0 rounded-full border border-[#ECEAE4] bg-white px-4 py-2 text-sm focus:border-[#111111] focus:outline-none max-sm:flex-1"
          />
          <button onClick={() => void newFolder()} aria-label="New folder" title="New folder" className={`${PHONE_ICON_BUTTON} rounded-full border border-[#ECEAE4] bg-white px-4 py-2 text-sm font-semibold text-[#111111] hover:bg-[#F7F6F3]`}>
            <ActionLabel icon="folder" label="New folder" />
          </button>
          <button onClick={() => void newBoard(null)} aria-label="New board" title="New board" className={`${PHONE_ICON_BUTTON} inline-flex items-center gap-2 rounded-full bg-[#111111] px-5 py-2 text-sm font-semibold text-white hover:opacity-90`}>
            <svg className="h-4 w-4 max-sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            <ActionLabel icon="plus" label="New board" />
          </button>
        </div>
      </div>

      {/* Folders side by side on a dotted canvas, like Milanote's home */}
      <div
        className="min-h-0 flex-1 overflow-auto rounded-[24px] border border-[#ECEAE4] p-5"
        style={{ backgroundColor: "#F7F6F3", backgroundImage: "radial-gradient(#DCD9D2 1px, transparent 1px)", backgroundSize: "22px 22px" }}
      >
        <div className="flex items-start gap-5">
          {(unsorted.length > 0 || drag?.kind === "board") && renderColumn(UNSORTED, "Unsorted", unsorted, null, -1)}
          {folders.map((folder, index) => renderColumn(folder.id, folder.name, columns.get(folder.id) ?? [], folder, index))}
          <button
            onClick={() => void newFolder()}
            className="flex h-24 w-64 shrink-0 items-center justify-center gap-2 rounded-[24px] border-2 border-dashed border-[#DCD9D2] text-sm font-medium text-[#6B6A65] hover:border-[#111111] hover:text-[#111111]"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            New folder
          </button>
        </div>
      </div>
    </div>
  );
}
