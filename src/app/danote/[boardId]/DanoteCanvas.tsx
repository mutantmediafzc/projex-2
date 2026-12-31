"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import DanoteComments from "./DanoteComments";
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, chooseFromDropbox, isVideoFile, toDropboxRawLink } from "@/lib/dropbox";

type ElementType = "note" | "text-header" | "text-paragraph" | "text-sentence" | "image" | "todo" | "color-swatch" | "column" | "rectangle" | "circle" | "line" | "arrow" | "container" | "audio" | "video" | "table";

type BoardElement = {
  id: string;
  board_id: string;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  content: string;
  color: string;
  locked: boolean;
  z_index: number;
  parent_id: string | null; // For column parent-child relationships
  metadata: {
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    childIndex?: number; // Position in parent's children list
    [key: string]: any;
  };
};

const NOTE_COLORS = [
  { name: "Yellow", value: "#fef3c7" },
  { name: "Pink", value: "#fce7f3" },
  { name: "Blue", value: "#dbeafe" },
  { name: "Green", value: "#dcfce7" },
  { name: "Purple", value: "#f3e8ff" },
];

const ELEMENT_DEFAULTS: Record<ElementType, { width: number; height: number; color: string; metadata?: Record<string, any> }> = {
  note: { width: 240, height: 160, color: "#fef3c7" },
  "text-header": { width: 300, height: 50, color: "transparent" },
  "text-paragraph": { width: 300, height: 100, color: "transparent" },
  "text-sentence": { width: 200, height: 30, color: "transparent" },
  image: { width: 300, height: 200, color: "transparent" },
  todo: { width: 260, height: 180, color: "#f1f5f9" },
  column: { width: 280, height: 400, color: "#f8fafc" },
  "color-swatch": { width: 80, height: 80, color: "#6366f1" },
  rectangle: { width: 150, height: 100, color: "#1e293b", metadata: { fillColor: "#1e293b", strokeColor: "transparent", strokeWidth: 2 } },
  circle: { width: 100, height: 100, color: "#1e293b", metadata: { fillColor: "#1e293b", strokeColor: "transparent", strokeWidth: 2 } },
  line: { width: 200, height: 4, color: "#1e293b", metadata: { strokeColor: "#1e293b", strokeWidth: 3 } },
  arrow: { width: 200, height: 4, color: "#1e293b", metadata: { strokeColor: "#1e293b", strokeWidth: 3 } },
  container: { width: 320, height: 450, color: "#ffffff" },
  audio: { width: 280, height: 100, color: "#1e293b" },
  video: { width: 320, height: 200, color: "#1e293b" },
  table: { width: 500, height: 300, color: "#ffffff" },
};

const SHAPE_COLORS = [
  { name: "None", value: "transparent" },
  { name: "Black", value: "#1e293b" },
  { name: "White", value: "#ffffff" },
  { name: "Gray", value: "#64748b" },
  { name: "Red", value: "#ef4444" },
  { name: "Orange", value: "#f97316" },
  { name: "Yellow", value: "#f59e0b" },
  { name: "Green", value: "#10b981" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Purple", value: "#8b5cf6" },
];

export default function DanoteCanvas({ boardId }: { boardId: string }) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [elements, setElements] = useState<BoardElement[]>([]);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [sidebarDragType, setSidebarDragType] = useState<ElementType | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; elementId: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [drawingMode, setDrawingMode] = useState<ElementType | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState({ x: 0, y: 0 });
  
  // Resize state
  const [resizingId, setResizingId] = useState<string | null>(null);
  const [resizeHandle, setResizeHandle] = useState<string | null>(null);
  const [resizeStart, setResizeStart] = useState({ x: 0, y: 0, width: 0, height: 0, elX: 0, elY: 0 });
  const replaceImageInputRef = useRef<HTMLInputElement>(null);
  const [replacingImageId, setReplacingImageId] = useState<string | null>(null);
  
  // Rotation state
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [rotateStart, setRotateStart] = useState({ angle: 0, centerX: 0, centerY: 0 });
  
  // Column drop zone state
  const [hoveredColumnId, setHoveredColumnId] = useState<string | null>(null);
  
  // Comments state
  const [showComments, setShowComments] = useState(false);
  const [dropInsertIndex, setDropInsertIndex] = useState<number>(0);

  // Get children of a column sorted by childIndex
  const getColumnChildren = useCallback((columnId: string) => {
    return elements
      .filter(el => el.parent_id === columnId)
      .sort((a, b) => (a.metadata?.childIndex ?? 0) - (b.metadata?.childIndex ?? 0));
  }, [elements]);

  // Check if point is inside element bounds
  const isPointInElement = useCallback((x: number, y: number, el: BoardElement) => {
    return x >= el.x && x <= el.x + el.width && y >= el.y && y <= el.y + el.height;
  }, []);

  useEffect(() => {
    supabaseClient.from("danote_elements").select("*").eq("board_id", boardId).order("z_index")
      .then(({ data }) => { if (data) setElements(data as BoardElement[]); });
  }, [boardId]);

  const screenToCanvas = useCallback((sx: number, sy: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (sx - rect.left - offset.x) / scale, y: (sy - rect.top - offset.y) / scale };
  }, [offset, scale]);

  async function saveElement(el: Partial<BoardElement> & { id: string }) {
    await supabaseClient.from("danote_elements").update(el).eq("id", el.id);
  }

  async function addElement(type: ElementType, x: number, y: number) {
    const defaults = ELEMENT_DEFAULTS[type];
    const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.z_index)) + 1 : 1;
    const content = type === "todo" ? JSON.stringify([{ id: crypto.randomUUID(), text: "", checked: false }]) : "";
    const { data, error } = await supabaseClient.from("danote_elements")
      .insert({ board_id: boardId, type, x, y, width: defaults.width, height: defaults.height, content, color: defaults.color, locked: false, z_index: maxZ, parent_id: null, metadata: {} })
      .select().single();
    if (!error && data) {
      setElements((prev) => [...prev, data as BoardElement]);
      if (type === "note" || type.startsWith("text-")) setEditingId(data.id);
    }
  }

  async function deleteElement(id: string) {
    await supabaseClient.from("danote_elements").delete().eq("id", id);
    setElements((prev) => prev.filter((e) => e.id !== id));
    setSelectedIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
  }

  async function duplicateElement(el: BoardElement) {
    const maxZ = Math.max(...elements.map((e) => e.z_index)) + 1;
    const newEl = { ...el, x: el.x + 20, y: el.y + 20, z_index: maxZ };
    delete (newEl as any).id;
    const { data, error } = await supabaseClient.from("danote_elements").insert(newEl).select().single();
    if (!error && data) setElements((prev) => [...prev, data as BoardElement]);
  }

  // Z-index arrangement functions
  async function bringForward(id: string) {
    const el = elements.find(e => e.id === id);
    if (!el) return;
    const sorted = [...elements].sort((a, b) => a.z_index - b.z_index);
    const idx = sorted.findIndex(e => e.id === id);
    if (idx < sorted.length - 1) {
      const nextEl = sorted[idx + 1];
      const newZ = nextEl.z_index + 1;
      setElements(prev => prev.map(e => e.id === id ? { ...e, z_index: newZ } : e));
      await saveElement({ id, z_index: newZ });
    }
  }

  async function sendBackward(id: string) {
    const el = elements.find(e => e.id === id);
    if (!el) return;
    const sorted = [...elements].sort((a, b) => a.z_index - b.z_index);
    const idx = sorted.findIndex(e => e.id === id);
    if (idx > 0) {
      const prevEl = sorted[idx - 1];
      const newZ = Math.max(0, prevEl.z_index - 1);
      setElements(prev => prev.map(e => e.id === id ? { ...e, z_index: newZ } : e));
      await saveElement({ id, z_index: newZ });
    }
  }

  async function bringToFront(id: string) {
    const maxZ = Math.max(...elements.map(e => e.z_index)) + 1;
    setElements(prev => prev.map(e => e.id === id ? { ...e, z_index: maxZ } : e));
    await saveElement({ id, z_index: maxZ });
  }

  async function sendToBack(id: string) {
    const minZ = Math.min(...elements.map(e => e.z_index));
    const newZ = Math.max(0, minZ - 1);
    setElements(prev => prev.map(e => e.id === id ? { ...e, z_index: newZ } : e));
    await saveElement({ id, z_index: newZ });
  }

  // Helper to detect URL type
  function detectUrlType(url: string): { type: 'music' | 'video' | 'image' | null; platform?: string; embedUrl?: string } {
    const lowerUrl = url.toLowerCase();
    
    // Spotify
    if (lowerUrl.includes('spotify.com') || lowerUrl.includes('open.spotify')) {
      const match = url.match(/(?:spotify\.com\/|open\.spotify\.com\/)(track|album|playlist|artist)\/([a-zA-Z0-9]+)/);
      if (match) {
        return { type: 'music', platform: 'spotify', embedUrl: `https://open.spotify.com/embed/${match[1]}/${match[2]}` };
      }
      return { type: 'music', platform: 'spotify' };
    }
    
    // Apple Music
    if (lowerUrl.includes('music.apple.com')) {
      return { type: 'music', platform: 'apple-music' };
    }
    
    // SoundCloud
    if (lowerUrl.includes('soundcloud.com')) {
      return { type: 'music', platform: 'soundcloud' };
    }
    
    // YouTube
    if (lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')) {
      let videoId = '';
      if (lowerUrl.includes('youtu.be/')) {
        videoId = url.split('youtu.be/')[1]?.split(/[?&#]/)[0] || '';
      } else if (lowerUrl.includes('youtube.com/watch')) {
        const urlParams = new URLSearchParams(url.split('?')[1]);
        videoId = urlParams.get('v') || '';
      } else if (lowerUrl.includes('youtube.com/embed/')) {
        videoId = url.split('embed/')[1]?.split(/[?&#]/)[0] || '';
      }
      if (videoId) {
        return { type: 'video', platform: 'youtube', embedUrl: `https://www.youtube.com/embed/${videoId}` };
      }
      return { type: 'video', platform: 'youtube' };
    }
    
    // Vimeo
    if (lowerUrl.includes('vimeo.com')) {
      const match = url.match(/vimeo\.com\/(\d+)/);
      if (match) {
        return { type: 'video', platform: 'vimeo', embedUrl: `https://player.vimeo.com/video/${match[1]}` };
      }
      return { type: 'video', platform: 'vimeo' };
    }
    
    // Image URLs
    if (lowerUrl.match(/\.(jpg|jpeg|png|gif|webp|svg|bmp)(\?|$)/i)) {
      return { type: 'image' };
    }
    
    return { type: null };
  }

  // Clipboard paste handler
  async function handlePaste(e: ClipboardEvent) {
    if (editingId) return; // Don't interfere with text editing
    const pasteTarget = e.target as HTMLElement | null;
    if (pasteTarget && (pasteTarget.tagName === "INPUT" || pasteTarget.tagName === "TEXTAREA" || pasteTarget.isContentEditable)) return;
    const plain = e.clipboardData?.getData("text/plain") ?? "";
    if (plain.startsWith("cream-board-cards:")) {
      e.preventDefault();
      await pasteCards(plain.slice("cream-board-cards:".length));
      return;
    }
    const items = e.clipboardData?.items;
    if (!items) return;
    
    // Check for text first (URLs)
    const textItem = Array.from(items).find(item => item.type === 'text/plain');
    if (textItem) {
      textItem.getAsString(async (text) => {
        const trimmed = text.trim();
        if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return;
        
        const detected = detectUrlType(trimmed);
        const pos = screenToCanvas(window.innerWidth / 2, window.innerHeight / 2);
        const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.z_index)) + 1 : 1;
        
        if (detected.type === 'music') {
          e.preventDefault();
          const defaults = ELEMENT_DEFAULTS.audio;
          const { data, error } = await supabaseClient.from("danote_elements")
            .insert({ 
              board_id: boardId, 
              type: "audio", 
              x: pos.x - defaults.width / 2, 
              y: pos.y - defaults.height / 2, 
              width: defaults.width, 
              height: defaults.height, 
              content: trimmed.split('/').pop()?.split('?')[0] || 'Music Track', 
              color: defaults.color, 
              locked: false, 
              z_index: maxZ, 
              metadata: { url: trimmed, platform: detected.platform, embedUrl: detected.embedUrl } 
            })
            .select().single();
          if (!error && data) setElements((prev) => [...prev, data as BoardElement]);
        } else if (detected.type === 'video') {
          e.preventDefault();
          const defaults = ELEMENT_DEFAULTS.video;
          const { data, error } = await supabaseClient.from("danote_elements")
            .insert({ 
              board_id: boardId, 
              type: "video", 
              x: pos.x - defaults.width / 2, 
              y: pos.y - defaults.height / 2, 
              width: defaults.width, 
              height: defaults.height, 
              content: trimmed, 
              color: defaults.color, 
              locked: false, 
              z_index: maxZ, 
              metadata: { url: trimmed, platform: detected.platform, embedUrl: detected.embedUrl } 
            })
            .select().single();
          if (!error && data) setElements((prev) => [...prev, data as BoardElement]);
        } else if (detected.type === 'image') {
          e.preventDefault();
          const defaults = ELEMENT_DEFAULTS.image;
          const { data, error } = await supabaseClient.from("danote_elements")
            .insert({ 
              board_id: boardId, 
              type: "image", 
              x: pos.x - defaults.width / 2, 
              y: pos.y - defaults.height / 2, 
              width: defaults.width, 
              height: defaults.height, 
              content: trimmed, 
              color: "transparent", 
              locked: false, 
              z_index: maxZ, 
              metadata: {} 
            })
            .select().single();
          if (!error && data) setElements((prev) => [...prev, data as BoardElement]);
        }
      });
      return;
    }
    
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const blob = item.getAsFile();
        if (!blob) continue;
        
        setUploading(true);
        const reader = new FileReader();
        reader.onload = async (ev) => {
          const pos = screenToCanvas(window.innerWidth / 2, window.innerHeight / 2);
          const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.z_index)) + 1 : 1;
          const { data, error } = await supabaseClient.from("danote_elements")
            .insert({ board_id: boardId, type: "image", x: pos.x - 150, y: pos.y - 100, width: 300, height: 200, content: ev.target?.result as string, color: "transparent", locked: false, z_index: maxZ, metadata: {} })
            .select().single();
          if (!error && data) setElements((prev) => [...prev, data as BoardElement]);
          setUploading(false);
        };
        reader.onerror = () => setUploading(false);
        reader.readAsDataURL(blob);
        break;
      }
    }
  }

  useEffect(() => {
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [editingId, elements, screenToCanvas]);

  // Pinch or Ctrl/Cmd + scroll zooms the board only, never the page (toolbar and header stay the same size).
  // React's wheel listener is passive and can't stop the browser zoom, so a native one is used.
  const viewRef = useRef({ scale, offset });
  useEffect(() => {
    viewRef.current = { scale, offset };
  }, [scale, offset]);
  useEffect(() => {
    function onWheel(e: WheelEvent) {
      const canvas = canvasRef.current;
      const overCanvas = Boolean(canvas && e.target instanceof Node && canvas.contains(e.target));
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (!overCanvas || !canvas) return;
        const { scale: current, offset: at } = viewRef.current;
        const factor = Math.exp(-e.deltaY * 0.01);
        const next = Math.min(Math.max(current * factor, 0.1), 3);
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        setScale(next);
        setOffset({ x: mx - (mx - at.x) * (next / current), y: my - (my - at.y) * (next / current) });
        return;
      }
      if (!overCanvas) return;
      // Plain scrolling pans, unless it's inside something that scrolls itself (a table, a note).
      let node = e.target as HTMLElement | null;
      while (node && node !== canvas) {
        const style = getComputedStyle(node);
        if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return;
        node = node.parentElement;
      }
      e.preventDefault();
      setOffset((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    }
    // Safari pinch gestures
    function stopGesture(e: Event) {
      e.preventDefault();
    }
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("gesturestart", stopGesture);
    window.addEventListener("gesturechange", stopGesture);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("gesturestart", stopGesture);
      window.removeEventListener("gesturechange", stopGesture);
    };
  }, []);

  const handleCanvasMouseDown = useCallback((e: React.MouseEvent) => {
    // Allow drawing mode to work even if clicking on inner elements
    if (drawingMode && e.button === 0 && !e.shiftKey) {
      e.preventDefault();
      const pos = screenToCanvas(e.clientX, e.clientY);
      setIsDrawing(true);
      setDrawStart(pos);
      setContextMenu(null);
      return;
    }
    
    if (e.target !== canvasRef.current) return;
    setContextMenu(null);
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
    } else if (e.button === 0 && !e.ctrlKey && !e.metaKey) setSelectedIds(new Set());
  }, [offset, drawingMode, screenToCanvas]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (isPanning) setOffset({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
    else if (rotatingId) {
      const pos = screenToCanvas(e.clientX, e.clientY);
      const angle = Math.atan2(pos.y - rotateStart.centerY, pos.x - rotateStart.centerX) * (180 / Math.PI) + 90;
      setElements((prev) => prev.map((el) => {
        if (el.id !== rotatingId) return el;
        return { ...el, metadata: { ...el.metadata, rotation: angle } };
      }));
    } else if (resizingId && resizeHandle) {
      const pos = screenToCanvas(e.clientX, e.clientY);
      const dx = pos.x - resizeStart.x;
      const dy = pos.y - resizeStart.y;
      
      setElements((prev) => prev.map((el) => {
        if (el.id !== resizingId) return el;
        let newX = resizeStart.elX, newY = resizeStart.elY;
        let newW = resizeStart.width, newH = resizeStart.height;
        
        if (resizeHandle.includes('e')) newW = Math.max(20, resizeStart.width + dx);
        if (resizeHandle.includes('w')) { newW = Math.max(20, resizeStart.width - dx); newX = resizeStart.elX + dx; }
        if (resizeHandle.includes('s')) newH = Math.max(20, resizeStart.height + dy);
        if (resizeHandle.includes('n')) { newH = Math.max(20, resizeStart.height - dy); newY = resizeStart.elY + dy; }
        
        return { ...el, x: newX, y: newY, width: newW, height: newH };
      }));
    } else if (draggingId) {
      const pos = screenToCanvas(e.clientX, e.clientY);
      const dx = pos.x - dragOffset.x;
      const dy = pos.y - dragOffset.y;
      
      // Get all elements being dragged (including children if dragging a column)
      const draggedElement = elements.find(el => el.id === draggingId);
      const childIds = draggedElement?.type === 'column' 
        ? elements.filter(el => el.parent_id === draggingId).map(el => el.id)
        : [];
      
      setElements((prev) => prev.map((el) => {
        const isDragged = (selectedIds.has(el.id) || el.id === draggingId) && !el.locked;
        const isChild = childIds.includes(el.id);
        
        if (isDragged || isChild) {
          // For lines and arrows, also update the metadata coordinates
          if (el.type === 'line' || el.type === 'arrow') {
            const meta = el.metadata || {};
            return { 
              ...el, 
              x: el.x + dx, 
              y: el.y + dy,
              metadata: {
                ...meta,
                startX: (meta.startX ?? el.x) + dx,
                startY: (meta.startY ?? el.y) + dy,
                endX: (meta.endX ?? el.x + el.width) + dx,
                endY: (meta.endY ?? el.y) + dy
              }
            };
          }
          return { ...el, x: el.x + dx, y: el.y + dy };
        }
        return el;
      }));
      setDragOffset(pos);
      
      // Detect if dragging over a column for drop zone highlighting
      const draggedEl = elements.find(el => el.id === draggingId);
      if (draggedEl && draggedEl.type !== 'column') {
        const columns = elements.filter(el => el.type === 'column' && el.id !== draggingId);
        const dragCenterX = draggedEl.x + draggedEl.width / 2;
        const dragCenterY = draggedEl.y + draggedEl.height / 2;
        
        let foundColumn: BoardElement | null = null;
        for (const col of columns) {
          if (isPointInElement(dragCenterX, dragCenterY, col)) {
            foundColumn = col;
            break;
          }
        }
        
        if (foundColumn) {
          setHoveredColumnId(foundColumn.id);
          // Calculate insert index based on Y position
          const children = getColumnChildren(foundColumn.id);
          const headerHeight = 48; // Approximate header height
          const padding = 8;
          let insertIdx = children.length;
          let cumulativeY = foundColumn.y + headerHeight + padding;
          
          for (let i = 0; i < children.length; i++) {
            if (dragCenterY < cumulativeY + children[i].height / 2) {
              insertIdx = i;
              break;
            }
            cumulativeY += children[i].height + padding;
          }
          setDropInsertIndex(insertIdx);
        } else {
          setHoveredColumnId(null);
        }
      }
    }
  }, [isPanning, panStart, draggingId, dragOffset, selectedIds, screenToCanvas, resizingId, resizeHandle, resizeStart, rotatingId, rotateStart, elements, isPointInElement, getColumnChildren]);

  const handleCanvasMouseUp = useCallback(async (e: React.MouseEvent) => {
    if (isDrawing && drawingMode) {
      const pos = screenToCanvas(e.clientX, e.clientY);
      const x = Math.min(drawStart.x, pos.x);
      const y = Math.min(drawStart.y, pos.y);
      const width = Math.max(Math.abs(pos.x - drawStart.x), 20);
      const height = Math.max(Math.abs(pos.y - drawStart.y), 20);
      
      const defaults = ELEMENT_DEFAULTS[drawingMode];
      const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.z_index)) + 1 : 1;
      
      // For lines and arrows, store start/end points in metadata
      const metadata = (drawingMode === 'line' || drawingMode === 'arrow') 
        ? { startX: drawStart.x, startY: drawStart.y, endX: pos.x, endY: pos.y }
        : {};
      
      // Merge default metadata with line/arrow specific metadata
      const finalMetadata = { ...(defaults.metadata || {}), ...metadata };
      
      const { data, error } = await supabaseClient.from("danote_elements")
        .insert({ 
          board_id: boardId, 
          type: drawingMode, 
          x: drawingMode === 'line' || drawingMode === 'arrow' ? Math.min(drawStart.x, pos.x) : x, 
          y: drawingMode === 'line' || drawingMode === 'arrow' ? Math.min(drawStart.y, pos.y) : y, 
          width: drawingMode === 'line' || drawingMode === 'arrow' ? Math.abs(pos.x - drawStart.x) : width, 
          height: drawingMode === 'line' || drawingMode === 'arrow' ? Math.abs(pos.y - drawStart.y) : height, 
          content: '', 
          color: defaults.color, 
          locked: false, 
          z_index: maxZ, 
          metadata: finalMetadata 
        })
        .select().single();
      
      if (!error && data) setElements((prev) => [...prev, data as BoardElement]);
      setIsDrawing(false);
      setDrawingMode(null);
    }
  }, [isDrawing, drawingMode, drawStart, screenToCanvas, elements, boardId]);

  const handleMouseUp = useCallback((e: React.MouseEvent) => {
    setIsPanning(false);
    if (rotatingId) {
      const el = elements.find((e) => e.id === rotatingId);
      if (el) saveElement({ id: el.id, metadata: el.metadata });
      setRotatingId(null);
    }
    if (resizingId) {
      const el = elements.find((e) => e.id === resizingId);
      if (el) saveElement({ id: el.id, x: el.x, y: el.y, width: el.width, height: el.height });
      setResizingId(null);
      setResizeHandle(null);
    }
    if (draggingId) {
      const draggedEl = elements.find(el => el.id === draggingId);
      
      // Check if dropped on a column - reparent the element
      if (hoveredColumnId && draggedEl && draggedEl.type !== 'column') {
        const parentCol = elements.find(el => el.id === hoveredColumnId);
        if (parentCol) {
          // Update childIndex for all children and insert at dropInsertIndex
          const children = getColumnChildren(hoveredColumnId);
          const updatedChildren = children.map((child, idx) => {
            const newIndex = idx >= dropInsertIndex ? idx + 1 : idx;
            return { ...child, metadata: { ...child.metadata, childIndex: newIndex } };
          });
          
          // Calculate position inside column
          const headerHeight = 48;
          const padding = 8;
          let newY = parentCol.y + headerHeight + padding;
          for (let i = 0; i < dropInsertIndex; i++) {
            if (children[i]) newY += children[i].height + padding;
          }
          
          // Update the dragged element with parent_id and position
          const updatedEl = {
            ...draggedEl,
            parent_id: hoveredColumnId,
            x: parentCol.x + padding,
            y: newY,
            width: parentCol.width - padding * 2,
            metadata: { ...draggedEl.metadata, childIndex: dropInsertIndex }
          };
          
          setElements(prev => prev.map(el => {
            if (el.id === draggingId) return updatedEl;
            const updatedChild = updatedChildren.find(c => c.id === el.id);
            return updatedChild || el;
          }));
          
          // Save all changes
          saveElement({ id: updatedEl.id, parent_id: updatedEl.parent_id, x: updatedEl.x, y: updatedEl.y, width: updatedEl.width, metadata: updatedEl.metadata });
          updatedChildren.forEach(child => saveElement({ id: child.id, metadata: child.metadata }));
        }
      } else {
        // Normal drag - just save position
        const draggedEl = elements.find(el => el.id === draggingId);
        const childIds = draggedEl?.type === 'column' 
          ? elements.filter(el => el.parent_id === draggingId).map(el => el.id)
          : [];
        
        elements.forEach((el) => { 
          if (selectedIds.has(el.id) || el.id === draggingId || childIds.includes(el.id)) {
            // For lines/arrows, also save the updated metadata coordinates
            if (el.type === 'line' || el.type === 'arrow') {
              saveElement({ id: el.id, x: el.x, y: el.y, metadata: el.metadata });
            } else {
              saveElement({ id: el.id, x: el.x, y: el.y });
            }
          }
        });
      }
      
      setDraggingId(null);
      setHoveredColumnId(null);
    }
    setSidebarDragType(null);
    if (isDrawing) handleCanvasMouseUp(e);
  }, [draggingId, selectedIds, elements, isDrawing, handleCanvasMouseUp, resizingId, rotatingId, hoveredColumnId, dropInsertIndex, getColumnChildren]);

  const handleRotateStart = useCallback((e: React.MouseEvent, el: BoardElement) => {
    e.stopPropagation();
    e.preventDefault();
    const centerX = el.x + el.width / 2;
    const centerY = el.y + el.height / 2;
    setRotatingId(el.id);
    setRotateStart({ angle: el.metadata?.rotation ?? 0, centerX, centerY });
  }, []);

  const handleResizeStart = useCallback((e: React.MouseEvent, el: BoardElement, handle: string) => {
    e.stopPropagation();
    e.preventDefault();
    const pos = screenToCanvas(e.clientX, e.clientY);
    setResizingId(el.id);
    setResizeHandle(handle);
    setResizeStart({ x: pos.x, y: pos.y, width: el.width, height: el.height, elX: el.x, elY: el.y });
  }, [screenToCanvas]);

  const handleElementMouseDown = useCallback((e: React.MouseEvent, el: BoardElement) => {
    e.stopPropagation();
    setContextMenu(null);
    if (el.locked) return;
    const pos = screenToCanvas(e.clientX, e.clientY);
    if (e.ctrlKey || e.metaKey) setSelectedIds((prev) => { const n = new Set(prev); n.has(el.id) ? n.delete(el.id) : n.add(el.id); return n; });
    else if (!selectedIds.has(el.id)) setSelectedIds(new Set([el.id]));
    setDraggingId(el.id);
    setDragOffset(pos);
    const maxZ = Math.max(...elements.map((e) => e.z_index)) + 1;
    setElements((prev) => prev.map((e) => (e.id === el.id ? { ...e, z_index: maxZ } : e)));
    saveElement({ id: el.id, z_index: maxZ });
  }, [screenToCanvas, selectedIds, elements]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (sidebarDragType) { const pos = screenToCanvas(e.clientX, e.clientY); addElement(sidebarDragType, pos.x, pos.y); setSidebarDragType(null); }
  }, [sidebarDragType, screenToCanvas]);

  async function handleReplaceImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !replacingImageId) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      setElements((p) => p.map((el) => el.id === replacingImageId ? { ...el, content: ev.target?.result as string } : el));
      await saveElement({ id: replacingImageId, content: ev.target?.result as string });
      setUploading(false);
      setReplacingImageId(null);
    };
    reader.onerror = () => { setUploading(false); setReplacingImageId(null); };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function clearImage(id: string) {
    setElements((p) => p.map((el) => el.id === id ? { ...el, content: "" } : el));
    saveElement({ id, content: "" });
  }

  /** Adds images (and videos, as links) picked from Dropbox in the middle of the view. */
  async function addFromDropbox() {
    try {
      const files = await chooseFromDropbox({ extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS], multiselect: true });
      if (!files.length) return;
      const rect = canvasRef.current?.getBoundingClientRect();
      const centre = rect ? screenToCanvas(rect.left + rect.width / 2, rect.top + rect.height / 2) : { x: 0, y: 0 };
      let maxZ = elements.length > 0 ? Math.max(...elements.map((el) => el.z_index)) + 1 : 1;
      const rows = files.map((file, index) => {
        const url = toDropboxRawLink(file.link);
        const video = isVideoFile(file.name);
        const defaults = video ? ELEMENT_DEFAULTS.video : ELEMENT_DEFAULTS.image;
        return {
          board_id: boardId,
          type: video ? "video" : "image",
          x: centre.x - defaults.width / 2 + index * 30,
          y: centre.y - defaults.height / 2 + index * 30,
          width: defaults.width,
          height: defaults.height,
          content: url,
          color: video ? defaults.color : "transparent",
          locked: false,
          z_index: maxZ++,
          metadata: video ? { url, platform: "file" } : {},
        };
      });
      const { data, error } = await supabaseClient.from("danote_elements").insert(rows).select();
      if (!error && data) setElements((prev) => [...prev, ...(data as BoardElement[])]);
    } catch {
      // Dropbox closed or not configured: nothing to add.
    }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const pos = screenToCanvas(window.innerWidth / 2, window.innerHeight / 2);
      const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.z_index)) + 1 : 1;
      const { data, error } = await supabaseClient.from("danote_elements")
        .insert({ board_id: boardId, type: "image", x: pos.x - 150, y: pos.y - 100, width: 300, height: 200, content: ev.target?.result as string, color: "transparent", locked: false, z_index: maxZ, metadata: {} })
        .select().single();
      if (!error && data) setElements((prev) => [...prev, data as BoardElement]);
      setUploading(false);
    };
    reader.onerror = () => setUploading(false);
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  // ---- Undo / redo ----
  // The board's state settles into a snapshot shortly after each change; undo and redo
  // move between snapshots and write the difference back to the database.
  const committedRef = useRef<BoardElement[] | null>(null);
  const undoStack = useRef<BoardElement[][]>([]);
  const redoStack = useRef<BoardElement[][]>([]);
  const applyingHistory = useRef(false);
  useEffect(() => {
    if (committedRef.current === null) {
      if (elements.length) committedRef.current = elements;
      return;
    }
    if (applyingHistory.current) {
      applyingHistory.current = false;
      committedRef.current = elements;
      return;
    }
    const timer = setTimeout(() => {
      const previous = committedRef.current;
      if (previous && JSON.stringify(previous) !== JSON.stringify(elements)) {
        undoStack.current.push(previous);
        if (undoStack.current.length > 100) undoStack.current.shift();
        redoStack.current = [];
        committedRef.current = elements;
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [elements]);

  async function syncTo(target: BoardElement[], current: BoardElement[]) {
    const currentById = new Map(current.map((el) => [el.id, el]));
    const targetById = new Map(target.map((el) => [el.id, el]));
    const removed = current.filter((el) => !targetById.has(el.id)).map((el) => el.id);
    const restored = target.filter((el) => !currentById.has(el.id));
    const changed = target.filter((el) => currentById.has(el.id) && JSON.stringify(el) !== JSON.stringify(currentById.get(el.id)));
    if (removed.length) await supabaseClient.from("danote_elements").delete().in("id", removed);
    if (restored.length) await supabaseClient.from("danote_elements").insert(restored);
    await Promise.all(
      changed.map((el) => {
        const { id, ...fields } = el;
        return supabaseClient.from("danote_elements").update(fields).eq("id", id);
      }),
    );
  }

  async function undo() {
    const target = undoStack.current.pop();
    if (!target) return;
    const current = elements;
    redoStack.current.push(committedRef.current ?? current);
    applyingHistory.current = true;
    setElements(target);
    setSelectedIds(new Set());
    await syncTo(target, current);
  }

  async function redo() {
    const target = redoStack.current.pop();
    if (!target) return;
    const current = elements;
    undoStack.current.push(committedRef.current ?? current);
    applyingHistory.current = true;
    setElements(target);
    setSelectedIds(new Set());
    await syncTo(target, current);
  }

  // ---- Copy, cut and paste ----
  // Copied cards go on the system clipboard too, so they can be pasted onto another board.
  const CLIPBOARD_PREFIX = "cream-board-cards:";
  async function copySelection(cut = false) {
    const chosen = elements.filter((el) => selectedIds.has(el.id));
    if (!chosen.length) return;
    // A column brings its cards with it.
    const withChildren = [...chosen, ...elements.filter((el) => el.parent_id && selectedIds.has(el.parent_id) && !selectedIds.has(el.id))];
    try {
      await navigator.clipboard.writeText(CLIPBOARD_PREFIX + JSON.stringify(withChildren));
    } catch {
      /* clipboard blocked: nothing to paste later */
    }
    if (cut) withChildren.forEach((el) => void deleteElement(el.id));
  }

  async function pasteCards(json: string) {
    let cards: BoardElement[];
    try {
      cards = JSON.parse(json) as BoardElement[];
    } catch {
      return;
    }
    if (!Array.isArray(cards) || !cards.length) return;
    const ids = new Map(cards.map((el) => [el.id, crypto.randomUUID()]));
    let maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.z_index)) + 1 : 1;
    const rows = cards.map((el) => {
      const copy: Record<string, unknown> = { ...el };
      delete copy.created_at;
      delete copy.updated_at;
      return {
        ...copy,
        id: ids.get(el.id),
        board_id: boardId,
        x: el.x + 30,
        y: el.y + 30,
        z_index: maxZ++,
        parent_id: el.parent_id ? ids.get(el.parent_id) ?? null : null,
      };
    });
    // Columns first, so their cards can point at them.
    rows.sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0));
    const { data, error } = await supabaseClient.from("danote_elements").insert(rows).select();
    if (!error && data) {
      setElements((prev) => [...prev, ...(data as BoardElement[])]);
      setSelectedIds(new Set((data as BoardElement[]).filter((el) => !el.parent_id).map((el) => el.id)));
    }
  }

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (editingId) return;
      // Typing in a field (table cells, titles) keeps the browser's own keys.
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        void (e.shiftKey ? redo() : undo());
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        void redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "c" && selectedIds.size) {
        e.preventDefault();
        void copySelection(false);
        return;
      }
      if (mod && e.key.toLowerCase() === "x" && selectedIds.size) {
        e.preventDefault();
        void copySelection(true);
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") selectedIds.forEach((id) => deleteElement(id));
      if (e.key === "Escape") { setSelectedIds(new Set()); setContextMenu(null); }
      if ((e.ctrlKey || e.metaKey) && e.key === "a") { e.preventDefault(); setSelectedIds(new Set(elements.map((e) => e.id))); }
      if ((e.ctrlKey || e.metaKey) && e.key === "d") { e.preventDefault(); selectedIds.forEach((id) => { const el = elements.find((e) => e.id === id); if (el) duplicateElement(el); }); }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selectedIds, elements, editingId]);

  const sidebarItems = [
    { type: "note" as ElementType, icon: "M19 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2zM7 7h10M7 11h10M7 15h4", label: "Note Card" },
    { type: "container" as ElementType, icon: "M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z", label: "Container" },
    { type: "audio" as ElementType, icon: "M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z", label: "Audio" },
    { type: "video" as ElementType, icon: "M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z", label: "Video" },
    { type: "table" as ElementType, icon: "M3 10h18M3 14h18M10 3v18M14 3v18M3 6a2 2 0 012-2h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6z", label: "Table" },
    { type: "todo" as ElementType, icon: "M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11", label: "To-Do List" },
    { type: "column" as ElementType, icon: "M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2V9M9 21H5a2 2 0 01-2-2V9m0 0h18", label: "Column" },
    { type: "color-swatch" as ElementType, icon: "M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01", label: "Color Swatch" },
  ];

  const textItems = [
    { type: "text-header" as ElementType, icon: "M4 7V4h16v3M9 20h6M12 4v16", label: "Header" },
    { type: "text-paragraph" as ElementType, icon: "M4 6h16M4 10h16M4 14h10", label: "Paragraph" },
    { type: "text-sentence" as ElementType, icon: "M4 12h12", label: "Sentence" },
  ];

  const shapeItems = [
    { type: "rectangle" as ElementType, icon: "M3 3h18v18H3z", label: "Rectangle" },
    { type: "circle" as ElementType, icon: "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z", label: "Circle" },
    { type: "line" as ElementType, icon: "M5 19L19 5", label: "Line" },
    { type: "arrow" as ElementType, icon: "M5 19L19 5M19 5v10M19 5H9", label: "Arrow" },
  ];

  return (
    <div className="flex flex-1 overflow-hidden">
      {/* Milanote-style toolbar: click to add in the middle of the view, or drag onto the board */}
      <div className="flex w-[76px] flex-shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-[#ECEAE4] bg-white py-3">
        {[...sidebarItems, ...textItems].map((item) => (
          <button
            key={item.type}
            type="button"
            draggable
            onDragStart={() => setSidebarDragType(item.type)}
            onClick={() => {
              const rect = canvasRef.current?.getBoundingClientRect();
              const pos = rect ? screenToCanvas(rect.left + rect.width / 2, rect.top + rect.height / 2) : { x: 0, y: 0 };
              void addElement(item.type, pos.x, pos.y);
            }}
            title={`Add ${item.label.toLowerCase()} (or drag it onto the board)`}
            className="flex w-16 cursor-grab flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium text-[#6B6A65] hover:bg-[#F4F3EF] hover:text-[#111111] active:cursor-grabbing"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#ECEAE4] bg-white text-[#111111]">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={item.icon} /></svg>
            </span>
            <span className="leading-tight">{item.label.replace(" Card", "").replace("To-Do List", "To-do").replace("Color Swatch", "Colour")}</span>
          </button>
        ))}
        <div className="my-1 h-px w-10 bg-[#ECEAE4]" />
        {shapeItems.map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => setDrawingMode(drawingMode === item.type ? null : item.type)}
            title={`Draw a ${item.label.toLowerCase()}: click, then drag on the board`}
            className={`flex w-16 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium ${drawingMode === item.type ? "bg-[#111111] text-white" : "text-[#6B6A65] hover:bg-[#F4F3EF] hover:text-[#111111]"}`}
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-xl border ${drawingMode === item.type ? "border-[#111111] bg-[#111111] text-[color:var(--g-d4f26a)]" : "border-[#ECEAE4] bg-white text-[#111111]"}`}>
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={item.icon} /></svg>
            </span>
            <span className="leading-tight">{item.label}</span>
          </button>
        ))}
        <div className="my-1 h-px w-10 bg-[#ECEAE4]" />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="Upload an image from your computer"
          className="flex w-16 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium text-[#6B6A65] hover:bg-[#F4F3EF] hover:text-[#111111] disabled:opacity-50"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#ECEAE4] bg-white text-[#111111]">
            {uploading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand-olive" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>
            )}
          </span>
          <span className="leading-tight">{uploading ? "Uploading" : "Image"}</span>
        </button>
        <button
          type="button"
          onClick={() => void addFromDropbox()}
          title="Add images or videos from Dropbox"
          className="flex w-16 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-brand-olive-tint hover:text-brand-brown"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#ECEAE4] bg-white text-[#111111]">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M6 2l6 3.75L6 9.5 0 5.75 6 2zm12 0l6 3.75-6 3.75-6-3.75L18 2zM0 13.25L6 9.5l6 3.75L6 17 0 13.25zm18-3.75l6 3.75L18 17l-6-3.75 6-3.75zM6 18.25l6-3.75 6 3.75L12 22l-6-3.75z" /></svg>
          </span>
          <span className="leading-tight">Dropbox</span>
        </button>
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
      </div>
      <div ref={canvasRef} className={`relative flex-1 overflow-hidden ${drawingMode ? 'cursor-crosshair' : ''}`} style={showGrid ? { backgroundColor: "#F7F6F3", backgroundImage: "radial-gradient(#DCD9D2 1px, transparent 1px)", backgroundSize: `${20 * scale}px ${20 * scale}px`, backgroundPosition: `${offset.x}px ${offset.y}px` } : { backgroundColor: "#F7F6F3" }}
        onMouseDown={handleCanvasMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp} onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
        <div style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, transformOrigin: "0 0" }}>
          {elements.filter(el => !el.parent_id).map((el) => <CanvasElement key={el.id} element={el} isSelected={selectedIds.has(el.id)} isEditing={editingId === el.id} onMouseDown={(e) => handleElementMouseDown(e, el)} onDoubleClick={() => !el.locked && setEditingId(el.id)} onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, elementId: el.id }); }} onContentChange={async (c) => { setElements((p) => p.map((e) => e.id === el.id ? { ...e, content: c } : e)); await saveElement({ id: el.id, content: c }); }} onEditEnd={() => setEditingId(null)} onColorChange={async (c) => { setElements((p) => p.map((e) => e.id === el.id ? { ...e, color: c } : e)); await saveElement({ id: el.id, color: c }); }} onMetadataChange={async (meta) => { setElements((p) => p.map((e) => e.id === el.id ? { ...e, metadata: { ...e.metadata, ...meta } } : e)); await saveElement({ id: el.id, metadata: { ...el.metadata, ...meta } }); }} onResizeStart={(e, handle) => handleResizeStart(e, el, handle)} onRotateStart={(e) => handleRotateStart(e, el)} isColumnHovered={el.type === 'column' && hoveredColumnId === el.id} dropInsertIndex={el.type === 'column' && hoveredColumnId === el.id ? dropInsertIndex : undefined} columnChildren={el.type === 'column' ? getColumnChildren(el.id) : undefined} onChildContentChange={async (childId, content) => { setElements((p) => p.map((e) => e.id === childId ? { ...e, content } : e)); await saveElement({ id: childId, content }); }} onChildContextMenu={(e, childId) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, elementId: childId }); }} />)}
        </div>
        <input ref={replaceImageInputRef} type="file" accept="image/*" className="hidden" onChange={handleReplaceImage} />
        {contextMenu && (() => {
          const el = elements.find((e) => e.id === contextMenu.elementId);
          const isImage = el?.type === 'image';
          return <div className="fixed z-50 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg" style={{ left: contextMenu.x, top: contextMenu.y }}>
            {isImage && (
              <>
                <button onClick={() => { setReplacingImageId(contextMenu.elementId); replaceImageInputRef.current?.click(); setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100 flex items-center gap-2">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                  Replace Image
                </button>
                <button onClick={() => { clearImage(contextMenu.elementId); setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100 flex items-center gap-2">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 18L18 6M6 6l12 12" /></svg>
                  Clear Image
                </button>
                <div className="my-1 border-t border-slate-100" />
              </>
            )}
            <button onClick={() => { if (el) duplicateElement(el); setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100">Duplicate</button>
            <button onClick={async () => { if (el) { setElements((p) => p.map((e) => e.id === el.id ? { ...e, locked: !e.locked } : e)); await saveElement({ id: el.id, locked: !el.locked }); } setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100">Lock/Unlock</button>
            <div className="my-1 border-t border-slate-100" />
            <p className="px-3 py-1 text-xs font-medium text-slate-400">Arrange</p>
          <button onClick={() => { bringToFront(contextMenu.elementId); setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100 flex items-center gap-2">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 11V5h14v6M12 5v14M8 19h8" /></svg>
            Bring to Front
          </button>
          <button onClick={() => { bringForward(contextMenu.elementId); setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100 flex items-center gap-2">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            Bring Forward
          </button>
          <button onClick={() => { sendBackward(contextMenu.elementId); setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100 flex items-center gap-2">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12l7 7 7-7" /></svg>
            Send Backward
          </button>
          <button onClick={() => { sendToBack(contextMenu.elementId); setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100 flex items-center gap-2">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 13v6h14v-6M12 19V5M8 5h8" /></svg>
            Send to Back
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button onClick={() => { deleteElement(contextMenu.elementId); setContextMenu(null); }} className="w-full px-3 py-1.5 text-left text-sm text-red-600 hover:bg-red-50">Delete</button>
          </div>;
        })()}
        
        {drawingMode && (
          <p className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-full bg-[#111111] px-3 py-1.5 text-xs font-medium text-white shadow">Click and drag on the board to draw</p>
        )}

        {/* Zoom and grid */}
        <div className="absolute bottom-4 right-24 z-30 flex items-center gap-1 rounded-full border border-[#ECEAE4] bg-white px-2 py-1 text-xs text-[#3A3A36] shadow-[0_8px_24px_rgba(17,17,17,0.08)]" onMouseDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => setScale((v) => Math.max(v - 0.1, 0.1))} className="h-7 w-7 rounded-full hover:bg-slate-100" aria-label="Zoom out">−</button>
          <button type="button" onClick={() => { setScale(1); setOffset({ x: 0, y: 0 }); }} className="min-w-12 rounded-full px-2 py-1 font-medium hover:bg-slate-100" title="Reset zoom">{Math.round(scale * 100)}%</button>
          <button type="button" onClick={() => setScale((v) => Math.min(v + 0.1, 3))} className="h-7 w-7 rounded-full hover:bg-slate-100" aria-label="Zoom in">+</button>
          <span className="mx-1 h-4 w-px bg-slate-200" />
          <button type="button" onClick={() => setShowGrid((v) => !v)} className={`rounded-full px-2 py-1 font-medium ${showGrid ? "bg-[color:var(--g-d4f26a)] text-[#111111]" : "text-slate-400"} hover:bg-slate-100`}>Grid</button>
        </div>

        {/* Comments */}
        <button
          onClick={() => setShowComments(!showComments)}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-4 right-4 p-3 bg-brand-olive text-white rounded-full shadow-lg hover:shadow-xl transition-all z-30"
          title="Comments"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
          </svg>
        </button>
      </div>
      
      {/* Comments Panel */}
      <DanoteComments boardId={boardId} isOpen={showComments} onClose={() => setShowComments(false)} />
    </div>
  );
}

// Component for rendering children inside columns with proper styling
function ColumnChildElement({ child, onContentChange, onMetadataChange, onContextMenu }: { 
  child: BoardElement; 
  onContentChange: (c: string) => void; 
  onMetadataChange: (meta: Record<string, any>) => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  const [isChildEditing, setIsChildEditing] = useState(false);
  
  // Image element
  if (child.type === 'image') {
    return (
      <div className="relative bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden group cursor-pointer hover:ring-2 hover:ring-brand-olive" style={{ minHeight: 80 }} onContextMenu={onContextMenu}>
        {child.content ? (
          <img src={child.content} alt="" className="w-full h-auto object-contain" draggable={false} />
        ) : (
          <div className="flex items-center justify-center h-20 bg-slate-50 text-slate-400 text-xs">No image</div>
        )}
      </div>
    );
  }
  
  // Text header
  if (child.type === 'text-header') {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-3 cursor-pointer hover:ring-2 hover:ring-brand-olive" onDoubleClick={() => setIsChildEditing(true)} onContextMenu={onContextMenu}>
        {isChildEditing ? (
          <input autoFocus type="text" defaultValue={child.content} onBlur={(e) => { onContentChange(e.target.value); setIsChildEditing(false); }} onKeyDown={(e) => e.key === 'Enter' && setIsChildEditing(false)} className="w-full bg-transparent text-xl font-bold text-slate-900 focus:outline-none" />
        ) : (
          <h3 className="text-xl font-bold text-slate-900">{child.content || <span className="text-slate-400">Add header...</span>}</h3>
        )}
      </div>
    );
  }
  
  // Text paragraph
  if (child.type === 'text-paragraph') {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-3 cursor-pointer hover:ring-2 hover:ring-brand-olive" onDoubleClick={() => setIsChildEditing(true)} onContextMenu={onContextMenu}>
        {isChildEditing ? (
          <textarea autoFocus defaultValue={child.content} onBlur={(e) => { onContentChange(e.target.value); setIsChildEditing(false); }} className="w-full bg-transparent text-sm text-slate-700 focus:outline-none resize-none min-h-[60px]" />
        ) : (
          <p className="text-sm text-slate-700 whitespace-pre-wrap [overflow-wrap:anywhere]">{child.content ? <Linkified text={child.content} /> : <span className="text-slate-400">Add paragraph...</span>}</p>
        )}
      </div>
    );
  }
  
  // Text sentence
  if (child.type === 'text-sentence') {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-2 cursor-pointer hover:ring-2 hover:ring-brand-olive" onDoubleClick={() => setIsChildEditing(true)} onContextMenu={onContextMenu}>
        {isChildEditing ? (
          <input autoFocus type="text" defaultValue={child.content} onBlur={(e) => { onContentChange(e.target.value); setIsChildEditing(false); }} onKeyDown={(e) => e.key === 'Enter' && setIsChildEditing(false)} className="w-full bg-transparent text-sm text-slate-600 focus:outline-none" />
        ) : (
          <span className="text-sm text-slate-600">{child.content || <span className="text-slate-400">Add text...</span>}</span>
        )}
      </div>
    );
  }
  
  // Audio element
  if (child.type === 'audio') {
    const meta = child.metadata || {};
    return (
      <div className="bg-gradient-to-br from-violet-500 to-purple-600 rounded-lg shadow-sm p-3 text-white cursor-pointer hover:ring-2 hover:ring-brand-olive" onContextMenu={onContextMenu}>
        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-medium text-sm truncate">{child.content || 'Audio Track'}</div>
            <div className="text-xs text-white/70">{meta.duration || '0:00'}</div>
          </div>
        </div>
        <div className="h-1 bg-white/20 rounded-full">
          <div className="h-full w-1/3 bg-white rounded-full" />
        </div>
      </div>
    );
  }
  
  // Note element
  if (child.type === 'note') {
    return (
      <div className="rounded-lg shadow-sm p-3 cursor-pointer hover:ring-2 hover:ring-brand-olive" style={{ backgroundColor: child.color }} onDoubleClick={() => setIsChildEditing(true)} onContextMenu={onContextMenu}>
        {isChildEditing ? (
          <textarea autoFocus defaultValue={child.content} onBlur={(e) => { onContentChange(e.target.value); setIsChildEditing(false); }} className="w-full bg-transparent text-sm text-slate-700 focus:outline-none resize-none min-h-[40px]" />
        ) : (
          <>
            <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap [overflow-wrap:anywhere]">{child.content ? <FormattedText text={child.content} /> : <span className="text-slate-400">Note...</span>}</p>
            <CardImages images={child.metadata?.images} />
          </>
        )}
      </div>
    );
  }
  
  // Container element
  if (child.type === 'container') {
    const meta = child.metadata || {};
    return (
      <div className="bg-slate-800 rounded-lg shadow-sm overflow-hidden cursor-pointer hover:ring-2 hover:ring-brand-olive" onContextMenu={onContextMenu}>
        <div className="px-3 py-2 border-b border-slate-700">
          <div className="text-white font-medium text-sm">{child.content || 'Scene'}</div>
          {meta.subtitle && <div className="text-slate-400 text-xs">{meta.subtitle}</div>}
        </div>
        <div className="h-16 bg-slate-700 flex items-center justify-center">
          <svg className="w-6 h-6 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>
        </div>
      </div>
    );
  }
  
  // Table inside a column
  if (child.type === 'table') {
    return (
      <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm" onContextMenu={onContextMenu}>
        <TableCard content={child.content} onContentChange={onContentChange} />
      </div>
    );
  }

  // Video inside a column
  if (child.type === 'video') {
    const url = (child.metadata?.url as string | undefined) || child.content;
    const embed = child.metadata?.embedUrl as string | undefined;
    return (
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-black shadow-sm" onContextMenu={onContextMenu}>
        {embed ? (
          <iframe src={embed} className="aspect-video w-full border-0" allowFullScreen title="Video" />
        ) : (
          <video src={url} controls playsInline preload="metadata" className="w-full" onMouseDown={(e) => e.stopPropagation()} />
        )}
      </div>
    );
  }

  // Default fallback
  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-2 text-xs text-slate-600">
      <div className="font-medium">{child.type}</div>
      <div className="text-slate-400 truncate">{child.content || 'No content'}</div>
    </div>
  );
}

function CanvasElement({ element, isSelected, isEditing, onMouseDown, onDoubleClick, onContextMenu, onContentChange, onEditEnd, onColorChange, onMetadataChange, onResizeStart, onRotateStart, isColumnHovered, dropInsertIndex, columnChildren, onChildContentChange, onChildContextMenu }: { element: BoardElement; isSelected: boolean; isEditing: boolean; onMouseDown: (e: React.MouseEvent) => void; onDoubleClick: () => void; onContextMenu: (e: React.MouseEvent) => void; onContentChange: (c: string) => void; onEditEnd: () => void; onColorChange: (c: string) => void; onMetadataChange: (meta: Record<string, any>) => void; onResizeStart: (e: React.MouseEvent, handle: string) => void; onRotateStart: (e: React.MouseEvent) => void; isColumnHovered?: boolean; dropInsertIndex?: number; columnChildren?: BoardElement[]; onChildContentChange?: (childId: string, content: string) => void; onChildContextMenu?: (e: React.MouseEvent, childId: string) => void; }) {
  
  const rotation = element.metadata?.rotation ?? 0;
  const isRotatable = ['rectangle', 'circle', 'line', 'arrow', 'image', 'container'].includes(element.type);
  
  // Resize and rotate handles component
  const ResizeHandles = () => {
    if (!isSelected || element.locked) return null;
    const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    const cursorMap: Record<string, string> = { nw: 'nwse-resize', n: 'ns-resize', ne: 'nesw-resize', e: 'ew-resize', se: 'nwse-resize', s: 'ns-resize', sw: 'nesw-resize', w: 'ew-resize' };
    // Each handle has a 20px grab area centred on the edge or corner, with a visible dot inside.
    const posMap: Record<string, React.CSSProperties> = {
      nw: { top: -10, left: -10 }, n: { top: -10, left: '50%', transform: 'translateX(-50%)' },
      ne: { top: -10, right: -10 }, e: { top: '50%', right: -10, transform: 'translateY(-50%)' },
      se: { bottom: -10, right: -10 }, s: { bottom: -10, left: '50%', transform: 'translateX(-50%)' },
      sw: { bottom: -10, left: -10 }, w: { top: '50%', left: -10, transform: 'translateY(-50%)' }
    };
    return <>
      {handles.map((h) => (
        <div key={h} className="absolute z-50 flex h-5 w-5 items-center justify-center" style={{ ...posMap[h], cursor: cursorMap[h] }} onMouseDown={(e) => onResizeStart(e, h)}>
          <span className={`block rounded-full border-2 border-brand-olive bg-white shadow-sm ${h.length === 2 ? "h-3.5 w-3.5" : "h-2.5 w-2.5"}`} />
        </div>
      ))}
      {/* Rotation handle - appears above the element */}
      {isRotatable && (
        <div 
          className="absolute left-1/2 -translate-x-1/2 w-3 h-3 bg-brand-olive border-2 border-white rounded-full z-50 cursor-grab" 
          style={{ top: -24 }} 
          onMouseDown={onRotateStart}
          title="Rotate"
        >
          <div className="absolute left-1/2 -translate-x-1/2 w-px h-4 bg-brand-olive" style={{ top: 10 }} />
        </div>
      )}
    </>;
  };
  
  const base: React.CSSProperties = { 
    position: "absolute", 
    left: element.x, 
    top: element.y, 
    width: element.width, 
    height: element.height, 
    zIndex: element.z_index, 
    cursor: element.locked ? "not-allowed" : "grab",
    transform: rotation ? `rotate(${rotation}deg)` : undefined,
    transformOrigin: 'center center'
  };
  const sel = isSelected ? "ring-2 ring-brand-olive ring-offset-2" : "";

  if (element.type === "note") {
    const [noteTextareaRef, setNoteTextareaRef] = useState<HTMLTextAreaElement | null>(null);
    
    const applyFormat = (format: 'bold' | 'italic' | 'underline') => {
      if (!noteTextareaRef) return;
      const start = noteTextareaRef.selectionStart;
      const end = noteTextareaRef.selectionEnd;
      const text = noteTextareaRef.value;
      const selectedText = text.substring(start, end);
      if (!selectedText) return;
      
      let formatted = selectedText;
      if (format === 'bold') formatted = `**${selectedText}**`;
      if (format === 'italic') formatted = `*${selectedText}*`;
      if (format === 'underline') formatted = `__${selectedText}__`;
      
      const newText = text.substring(0, start) + formatted + text.substring(end);
      onContentChange(newText);
      noteTextareaRef.value = newText;
      noteTextareaRef.focus();
    };
    
    // Parse markdown-style formatting for display
    const renderFormattedText = (text: string) => {
      if (!text) return <span className="text-slate-400">Double-click to edit...</span>;
      // Replace **text** with bold, *text* with italic, __text__ with underline
      const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|__[^_]+__)/g);
      return parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={idx}>{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('*') && part.endsWith('*') && !part.startsWith('**')) {
          return <em key={idx}>{part.slice(1, -1)}</em>;
        }
        if (part.startsWith('__') && part.endsWith('__')) {
          return <u key={idx}>{part.slice(2, -2)}</u>;
        }
        return <Linkified key={idx} text={part} />;
      });
    };
    
    return <div style={{ ...base, backgroundColor: element.color }} className={`rounded-lg shadow-lg ${sel}`} onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}>
      {element.locked && <div className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-500 text-white"><svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0110 0v4" /></svg></div>}
      {isEditing ? (
        <>
          {/* Formatting toolbar */}
          <div className="absolute -top-9 left-0 flex gap-1 bg-white rounded-lg shadow-lg border border-slate-200 p-1 z-50">
            <button 
              onClick={(e) => { e.stopPropagation(); applyFormat('bold'); }}
              className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-100 font-bold text-slate-700"
              title="Bold (select text first)"
            >B</button>
            <button 
              onClick={(e) => { e.stopPropagation(); applyFormat('italic'); }}
              className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-100 italic text-slate-700"
              title="Italic (select text first)"
            >I</button>
            <button 
              onClick={(e) => { e.stopPropagation(); applyFormat('underline'); }}
              className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-100 underline text-slate-700"
              title="Underline (select text first)"
            >U</button>
          </div>
          <textarea 
            ref={(el) => setNoteTextareaRef(el)}
            autoFocus 
            defaultValue={element.content} 
            onBlur={(e) => { onContentChange(e.target.value); onEditEnd(); }} 
            onKeyDown={(e) => {
              if (e.key === "Escape") onEditEnd();
              // Ctrl+B for bold, Ctrl+I for italic, Ctrl+U for underline
              if (e.ctrlKey && e.key === 'b') { e.preventDefault(); applyFormat('bold'); }
              if (e.ctrlKey && e.key === 'i') { e.preventDefault(); applyFormat('italic'); }
              if (e.ctrlKey && e.key === 'u') { e.preventDefault(); applyFormat('underline'); }
            }} 
            className="h-full w-full resize-none bg-transparent p-3 text-sm text-black focus:outline-none" 
            placeholder="Type your note..." 
          />
        </>
      ) : (
        <div className="h-full w-full overflow-auto p-3 text-sm text-slate-700 whitespace-pre-wrap [overflow-wrap:anywhere]">{renderFormattedText(element.content)}<CardImages images={element.metadata?.images} /></div>
      )}
      {isSelected && <div className="absolute -bottom-8 left-0 flex gap-1">{NOTE_COLORS.map((c) => <button key={c.value} onClick={() => onColorChange(c.value)} className="h-5 w-5 rounded-full border-2 border-white shadow" style={{ backgroundColor: c.value }} />)}</div>}
      <ResizeHandles />
    </div>;
  }

  // Text: Header
  if (element.type === "text-header") {
    return <div style={base} className={sel} onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}>
      {isEditing ? <input autoFocus type="text" defaultValue={element.content} onBlur={(e) => { onContentChange(e.target.value); onEditEnd(); }} onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && onEditEnd()} className="h-full w-full bg-transparent text-2xl font-bold text-black focus:outline-none" placeholder="Add header..." />
        : <div className="text-2xl font-bold text-slate-900">{element.content || <span className="text-slate-400">Double-click to add header...</span>}</div>}
    </div>;
  }

  // Text: Paragraph
  if (element.type === "text-paragraph") {
    return <div style={base} className={sel} onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}>
      {isEditing ? <textarea autoFocus defaultValue={element.content} onBlur={(e) => { onContentChange(e.target.value); onEditEnd(); }} onKeyDown={(e) => e.key === "Escape" && onEditEnd()} className="h-full w-full resize-none bg-transparent text-sm leading-relaxed text-black focus:outline-none" placeholder="Add paragraph text..." />
        : <div className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap [overflow-wrap:anywhere]">{element.content ? <Linkified text={element.content} /> : <span className="text-slate-400">Double-click to add paragraph...</span>}</div>}
    </div>;
  }

  // Text: Sentence
  if (element.type === "text-sentence") {
    return <div style={base} className={sel} onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}>
      {isEditing ? <input autoFocus type="text" defaultValue={element.content} onBlur={(e) => { onContentChange(e.target.value); onEditEnd(); }} onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && onEditEnd()} className="h-full w-full bg-transparent text-sm text-black focus:outline-none" placeholder="Add sentence..." />
        : <div className="text-sm text-slate-700">{element.content || <span className="text-slate-400">Double-click to add sentence...</span>}</div>}
    </div>;
  }

  if (element.type === "todo") {
    let todoData: { title?: string; items: { id: string; text: string; checked: boolean }[] } = { items: [] };
    try { 
      const parsed = JSON.parse(element.content || "[]");
      // Support both old array format and new object format
      if (Array.isArray(parsed)) {
        todoData = { title: "", items: parsed };
      } else {
        todoData = parsed;
      }
    } catch {}
    const todos = todoData.items || [];
    const listTitle = todoData.title || "";
    
    const updateTodos = (newItems: typeof todos, newTitle?: string) => {
      onContentChange(JSON.stringify({ title: newTitle ?? listTitle, items: newItems }));
    };
    
    const addNewItem = () => {
      updateTodos([...todos, { id: crypto.randomUUID(), text: "", checked: false }]);
    };
    
    const deleteItem = (idx: number) => {
      const n = [...todos];
      n.splice(idx, 1);
      updateTodos(n);
    };
    
    return <div style={{ ...base, backgroundColor: element.color }} className={`rounded-lg shadow-lg ${sel}`} onMouseDown={onMouseDown} onContextMenu={onContextMenu}>
      <div className="p-3">
        <input 
          type="text" 
          value={listTitle} 
          onChange={(e) => updateTodos(todos, e.target.value)} 
          placeholder="List title..." 
          className="mb-2 w-full bg-transparent text-xs font-semibold uppercase tracking-wide text-slate-600 placeholder:text-slate-400 focus:outline-none border-b border-transparent focus:border-slate-300"
        />
        <div className="space-y-1.5">{todos.map((todo, idx) => <div key={todo.id} className="flex items-center gap-2 text-sm group">
          <input type="checkbox" checked={todo.checked} onChange={(e) => { const n = [...todos]; n[idx] = { ...todo, checked: e.target.checked }; updateTodos(n); }} className="rounded border-slate-300" />
          <input 
            type="text" 
            value={todo.text} 
            onChange={(e) => { const n = [...todos]; n[idx] = { ...todo, text: e.target.value }; updateTodos(n); }} 
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addNewItem();
                // Focus the new input after render
                setTimeout(() => {
                  const inputs = e.currentTarget.closest('.space-y-1\\.5')?.querySelectorAll('input[type="text"]');
                  if (inputs) (inputs[inputs.length - 1] as HTMLInputElement)?.focus();
                }, 50);
              }
              if (e.key === "Backspace" && todo.text === "" && todos.length > 1) {
                e.preventDefault();
                deleteItem(idx);
              }
            }}
            placeholder="Task..." 
            className={`flex-1 bg-transparent text-black focus:outline-none ${todo.checked ? "text-slate-400 line-through" : ""}`} 
          />
          <button 
            onClick={(e) => { e.stopPropagation(); deleteItem(idx); }} 
            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-500 transition-opacity p-0.5"
            title="Delete item"
          >
            <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>)}
          <button onClick={(e) => { e.stopPropagation(); addNewItem(); }} className="mt-1 text-xs text-brand-olive hover:underline">+ Add item</button>
        </div></div></div>;
  }

  if (element.type === "image") {
    return (
      <div style={base} className={`overflow-hidden rounded-lg shadow-lg ${sel}`} onMouseDown={onMouseDown} onContextMenu={onContextMenu}>
        {element.content ? (
          <img src={element.content} alt="Uploaded" className="h-full w-full object-cover" draggable={false} />
        ) : (
          <div className="h-full w-full bg-slate-100 flex items-center justify-center">
            <div className="text-center text-slate-400">
              <svg className="h-10 w-10 mx-auto mb-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="M21 15l-5-5L5 21" />
              </svg>
              <p className="text-xs">Right-click to add image</p>
            </div>
          </div>
        )}
        <ResizeHandles />
      </div>
    );
  }

  if (element.type === "color-swatch") {
    const [showPicker, setShowPicker] = useState(false);
    const [hexInput, setHexInput] = useState(element.color);
    const [pickerPos, setPickerPos] = useState({ saturation: 100, brightness: 50 });
    const [hue, setHue] = useState(0);
    
    // Convert hex to RGB for display
    const hexToRgb = (hex: string) => {
      const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return result ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16)
      } : { r: 0, g: 0, b: 0 };
    };
    
    const rgb = hexToRgb(element.color);
    
    return (
      <div style={{ ...base, backgroundColor: element.color }} className={`rounded-xl shadow-lg ${sel} group`} onMouseDown={onMouseDown} onContextMenu={onContextMenu} onDoubleClick={(e) => { e.stopPropagation(); setShowPicker(true); }}>
        {/* Color display with hex */}
        <div className="absolute bottom-1 left-1 right-1 rounded bg-black/50 px-2 py-0.5 text-center text-[10px] font-mono text-white">{element.color.toUpperCase()}</div>
        
        {/* Color name label (optional) */}
        {element.content && (
          <div className="absolute top-1 left-1 right-1 rounded bg-white/90 px-2 py-0.5 text-center text-[10px] font-medium text-slate-700 truncate">{element.content}</div>
        )}
        
        {/* Color picker modal */}
        {(isSelected || showPicker) && (
          <div className="absolute -bottom-48 left-0 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-50 w-56" onClick={(e) => e.stopPropagation()}>
            {/* Gradient picker area */}
            <div 
              className="w-full h-32 rounded-lg mb-3 relative cursor-crosshair"
              style={{
                background: `linear-gradient(to right, white, hsl(${hue}, 100%, 50%))`,
              }}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                setPickerPos({ saturation: x, brightness: 100 - y });
              }}
            >
              <div className="absolute inset-0 rounded-lg" style={{ background: 'linear-gradient(to bottom, transparent, black)' }} />
              <div 
                className="absolute w-4 h-4 border-2 border-white rounded-full shadow-md -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                style={{ left: `${pickerPos.saturation}%`, top: `${100 - pickerPos.brightness}%` }}
              />
            </div>
            
            {/* Hue slider */}
            <div className="flex items-center gap-2 mb-3">
              <div 
                className="w-8 h-8 rounded-full border-2 border-slate-200 flex-shrink-0"
                style={{ backgroundColor: element.color }}
              />
              <input 
                type="range" 
                min="0" 
                max="360" 
                value={hue}
                onChange={(e) => setHue(Number(e.target.value))}
                className="flex-1 h-3 rounded-full appearance-none cursor-pointer"
                style={{
                  background: 'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'
                }}
              />
            </div>
            
            {/* RGB values */}
            <div className="flex gap-2 mb-3">
              <div className="flex-1 text-center">
                <input type="text" value={rgb.r} readOnly className="w-full text-center text-sm font-mono border border-slate-200 rounded py-1 bg-slate-50 text-black" />
                <span className="text-[10px] text-slate-500">R</span>
              </div>
              <div className="flex-1 text-center">
                <input type="text" value={rgb.g} readOnly className="w-full text-center text-sm font-mono border border-slate-200 rounded py-1 bg-slate-50 text-black" />
                <span className="text-[10px] text-slate-500">G</span>
              </div>
              <div className="flex-1 text-center">
                <input type="text" value={rgb.b} readOnly className="w-full text-center text-sm font-mono border border-slate-200 rounded py-1 bg-slate-50 text-black" />
                <span className="text-[10px] text-slate-500">B</span>
              </div>
            </div>
            
            {/* Hex input */}
            <div className="flex gap-2">
              <input 
                type="text" 
                value={hexInput}
                onChange={(e) => setHexInput(e.target.value)}
                onBlur={() => {
                  if (/^#[0-9A-Fa-f]{6}$/.test(hexInput)) {
                    onColorChange(hexInput);
                  } else {
                    setHexInput(element.color);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && /^#[0-9A-Fa-f]{6}$/.test(hexInput)) {
                    onColorChange(hexInput);
                  }
                }}
                className="flex-1 text-sm font-mono border border-slate-200 rounded px-2 py-1 text-black"
                placeholder="#000000"
              />
              <button 
                onClick={() => {
                  if (/^#[0-9A-Fa-f]{6}$/.test(hexInput)) {
                    onColorChange(hexInput);
                  }
                }}
                className="px-3 py-1 bg-brand-olive text-white rounded text-xs hover:bg-brand-olive"
              >
                Apply
              </button>
            </div>
            
            {/* Quick colors */}
            <div className="flex gap-1 mt-3 flex-wrap">
              {['#ef4444', '#f97316', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#1e293b', '#ffffff'].map((c) => (
                <button
                  key={c}
                  onClick={() => { onColorChange(c); setHexInput(c); }}
                  className={`w-6 h-6 rounded-full border-2 ${element.color === c ? 'border-brand-olive' : 'border-slate-200'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            
            {/* Color name input */}
            <input 
              type="text"
              value={element.content}
              onChange={(e) => onContentChange(e.target.value)}
              placeholder="Color name (e.g. Glacier)"
              className="w-full mt-3 text-sm border border-slate-200 rounded px-2 py-1 text-black"
            />
          </div>
        )}
        <ResizeHandles />
      </div>
    );
  }

  if (element.type === "column") {
    const children = columnChildren || [];
    const headerHeight = 48;
    const padding = 8;
    // Grows with its cards, like a Milanote column; the saved height is the minimum.
    void headerHeight;
    void padding;
    
    return (
      <div 
        style={{ 
          ...base, 
          height: "auto",
          minHeight: Math.min(element.height, 160),
          backgroundColor: element.color && element.color !== "#f8fafc" ? element.color : "#ffffff",
          transition: isColumnHovered ? 'border-color 0.2s, box-shadow 0.2s' : undefined
        }} 
        className={`rounded-sm border shadow-sm ${isColumnHovered ? 'border-brand-olive shadow-lg shadow-brand-olive-tint' : 'border-slate-200'} ${sel}`} 
        onMouseDown={onMouseDown} 
        onDoubleClick={onDoubleClick} 
        onContextMenu={onContextMenu}
      >
        {/* Header */}
        <div className="px-4 pb-3 pt-5 text-center">
          {isEditing ? (
            <input autoFocus type="text" defaultValue={element.content} onBlur={(e) => { onContentChange(e.target.value); onEditEnd(); }} className="w-full bg-transparent font-semibold text-slate-700 focus:outline-none" />
          ) : (
            <>
              <h3 className="text-[15px] font-semibold uppercase tracking-[0.08em] text-[#111111]">{element.content || "Untitled Column"}</h3>
              <p className="mt-0.5 text-xs text-slate-500">{children.length} {children.length === 1 ? "card" : "cards"}</p>
            </>
          )}
        </div>
        
        {/* Children area with flex layout */}
        <div className="px-2 pb-2 flex flex-col gap-3 min-h-[60px]">
          {children.length === 0 ? (
            <div className="text-center text-xs text-slate-400 py-4">
              {isColumnHovered ? '📥 Drop here' : 'Drop cards here'}
            </div>
          ) : (
            children.map((child, idx) => (
              <div key={child.id}>
                {/* Insert indicator */}
                {isColumnHovered && dropInsertIndex === idx && (
                  <div className="h-1 bg-brand-olive rounded-full mb-2 animate-pulse" />
                )}
                {/* Render child based on type */}
                <ColumnChildElement 
                  child={child} 
                  onContentChange={(c) => onChildContentChange?.(child.id, c)} 
                  onMetadataChange={onMetadataChange}
                  onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onChildContextMenu?.(e, child.id); }}
                />
              </div>
            ))
          )}
          {/* Insert indicator at end */}
          {isColumnHovered && dropInsertIndex === children.length && (
            <div className="h-1 bg-brand-olive rounded-full animate-pulse" />
          )}
        </div>
        <ResizeHandles />
      </div>
    );
  }

  // Container (Scene/Reel card with header and content area)
  if (element.type === "container") {
    const meta = element.metadata || {};
    const subtitle = meta.subtitle || "";
    const location = meta.location || "";
    const camera = meta.camera || "";
    const action = meta.action || "";
    
    return (
      <div 
        style={{ ...base, backgroundColor: element.color }} 
        className={`rounded-2xl border border-slate-200 shadow-lg overflow-hidden ${sel}`} 
        onMouseDown={onMouseDown} 
        onDoubleClick={onDoubleClick} 
        onContextMenu={onContextMenu}
      >
        {/* Header */}
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-center">
          {isEditing ? (
            <input 
              autoFocus 
              type="text" 
              defaultValue={element.content} 
              onBlur={(e) => { onContentChange(e.target.value); onEditEnd(); }} 
              className="w-full bg-transparent text-center font-bold text-black focus:outline-none" 
              placeholder="Container Title..."
            />
          ) : (
            <h3 className="font-bold text-slate-900">{element.content || "Untitled Container"}</h3>
          )}
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        
        {/* Content area */}
        <div className="p-4 flex-1 min-h-[200px] bg-white">
          {location && (
            <p className="text-xs text-slate-600 mb-2">
              <span className="text-slate-400">Location:</span> {location}
            </p>
          )}
          
          {/* Image placeholder area */}
          <div className="aspect-[4/5] bg-slate-100 rounded-lg border-2 border-dashed border-slate-200 flex items-center justify-center mb-3">
            <div className="text-center text-slate-400">
              <svg className="h-8 w-8 mx-auto mb-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="M21 15l-5-5L5 21" />
              </svg>
              <p className="text-xs">Drop image here</p>
            </div>
          </div>
          
          {camera && (
            <p className="text-xs text-slate-600 mb-1">
              <span className="text-slate-400">Camera:</span> {camera}
            </p>
          )}
          {action && (
            <p className="text-xs text-slate-600">
              <span className="text-slate-400">Action:</span> {action}
            </p>
          )}
        </div>
        <ResizeHandles />
      </div>
    );
  }

  // Audio element (Spotify-style embed)
  if (element.type === "audio") {
    const meta = element.metadata || {};
    const audioUrl = meta.url || "";
    const artist = meta.artist || "Unknown Artist";
    
    return (
      <div 
        style={{ ...base, backgroundColor: element.color }} 
        className={`rounded-xl shadow-lg overflow-hidden ${sel}`} 
        onMouseDown={onMouseDown} 
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
      >
        <div className="flex items-center gap-3 p-3 h-full">
          {/* Album art placeholder */}
          <div className="w-16 h-16 flex-shrink-0 bg-gradient-to-br from-green-400 to-green-600 rounded-lg flex items-center justify-center">
            <svg className="h-8 w-8 text-white" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/>
            </svg>
          </div>
          
          {/* Track info */}
          <div className="flex-1 min-w-0">
            {isEditing ? (
              <input 
                autoFocus 
                type="text" 
                defaultValue={element.content} 
                onBlur={(e) => { onContentChange(e.target.value); onEditEnd(); }} 
                className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none" 
                placeholder="Track name..."
              />
            ) : (
              <p className="text-sm font-semibold text-white truncate">{element.content || "Audio Track"}</p>
            )}
            <p className="text-xs text-slate-300 truncate">{artist}</p>
            {audioUrl && (
              <a href={audioUrl} target="_blank" rel="noopener noreferrer" className="text-[10px] text-green-400 hover:underline truncate block mt-1">
                🔗 {audioUrl.length > 30 ? audioUrl.substring(0, 30) + '...' : audioUrl}
              </a>
            )}
          </div>
          
          {/* Play button */}
          <button className="w-10 h-10 flex-shrink-0 bg-green-500 hover:bg-green-400 rounded-full flex items-center justify-center transition-colors">
            <svg className="h-5 w-5 text-white ml-0.5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z"/>
            </svg>
          </button>
        </div>
      </div>
    );
  }

  // Video element (YouTube/Vimeo embed)
  if (element.type === "video") {
    const meta = element.metadata || {};
    const embedUrl = meta.embedUrl || "";
    const platform = meta.platform || "";
    const videoUrl = meta.url || element.content || "";
    
    return (
      <div 
        style={{ ...base, backgroundColor: element.color }} 
        className={`rounded-xl shadow-lg overflow-hidden ${sel}`} 
        onMouseDown={onMouseDown} 
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
      >
        {platform === "file" && videoUrl ? (
          <video src={videoUrl} controls playsInline preload="metadata" className="h-full w-full bg-black object-contain" onMouseDown={(e) => e.stopPropagation()} />
        ) : embedUrl ? (
          <iframe 
            src={embedUrl}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            title="Video embed"
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center bg-slate-900 p-4">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-3 ${platform === 'youtube' ? 'bg-red-500' : platform === 'vimeo' ? 'bg-blue-400' : 'bg-slate-700'}`}>
              {platform === 'youtube' ? (
                <svg className="h-8 w-8 text-white" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                </svg>
              ) : platform === 'vimeo' ? (
                <svg className="h-8 w-8 text-white" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M23.977 6.416c-.105 2.338-1.739 5.543-4.894 9.609-3.268 4.247-6.026 6.37-8.29 6.37-1.409 0-2.578-1.294-3.553-3.881L5.322 11.4C4.603 8.816 3.834 7.522 3.01 7.522c-.179 0-.806.378-1.881 1.132L0 7.197c1.185-1.044 2.351-2.084 3.501-3.128C5.08 2.701 6.266 1.984 7.055 1.91c1.867-.18 3.016 1.1 3.447 3.838.465 2.953.789 4.789.971 5.507.539 2.45 1.131 3.674 1.776 3.674.502 0 1.256-.796 2.265-2.385 1.004-1.589 1.54-2.797 1.612-3.628.144-1.371-.395-2.061-1.614-2.061-.574 0-1.167.121-1.777.391 1.186-3.868 3.434-5.757 6.762-5.637 2.473.06 3.628 1.664 3.493 4.797l-.013.01z"/>
                </svg>
              ) : (
                <svg className="h-8 w-8 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              )}
            </div>
            
            <div className="text-center">
              {isEditing ? (
                <input 
                  autoFocus 
                  type="text" 
                  defaultValue={element.content} 
                  onBlur={(e) => { onContentChange(e.target.value); onEditEnd(); }} 
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none text-center" 
                  placeholder="Paste video URL..."
                />
              ) : (
                <p className="text-sm font-semibold text-white">{element.content || "Double-click to add video URL"}</p>
              )}
              {platform && <p className="text-xs text-slate-400 mt-1 capitalize">{platform}</p>}
              {videoUrl && (
                <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="text-[10px] text-brand-olive hover:underline truncate block mt-2 max-w-full">
                  Open in new tab →
                </a>
              )}
            </div>
          </div>
        )}
        <ResizeHandles />
      </div>
    );
  }

  // Table element (Schedule/Sheet)
  if (element.type === "table") {
    return (
      <div
        style={{ ...base, backgroundColor: element.color }}
        className={`flex flex-col rounded-xl shadow-lg overflow-hidden border border-slate-200 ${sel}`}
        onMouseDown={onMouseDown}
        onContextMenu={onContextMenu}
      >
        <TableCard content={element.content} onContentChange={onContentChange} />
        <ResizeHandles />
      </div>
    );
  }

  // Shape: Rectangle
  if (element.type === "rectangle") {
    const fillColor = element.metadata?.fillColor ?? element.color;
    const strokeColor = element.metadata?.strokeColor ?? 'transparent';
    const strokeWidth = element.metadata?.strokeWidth ?? 2;
    
    return (
      <div 
        style={{ 
          ...base, 
          backgroundColor: fillColor,
          border: strokeColor !== 'transparent' ? `${strokeWidth}px solid ${strokeColor}` : 'none',
          boxSizing: 'border-box'
        }} 
        className={`rounded-md ${sel}`} 
        onMouseDown={onMouseDown} 
        onContextMenu={onContextMenu}
      >
        {isSelected && (
          <div className="absolute -bottom-16 left-0 bg-white rounded-lg shadow-lg border border-slate-200 p-2 z-50">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[10px] font-medium text-slate-500 w-10">Fill:</span>
              <div className="flex gap-1">
                {SHAPE_COLORS.map((c) => (
                  <button key={c.value} onClick={() => onMetadataChange({ fillColor: c.value })} className={`h-4 w-4 rounded-full border ${fillColor === c.value ? 'ring-2 ring-brand-olive ring-offset-1' : 'border-slate-300'}`} style={{ backgroundColor: c.value === 'transparent' ? 'white' : c.value, backgroundImage: c.value === 'transparent' ? 'linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%)' : 'none', backgroundSize: '6px 6px', backgroundPosition: '0 0, 0 3px, 3px -3px, -3px 0px' }} />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium text-slate-500 w-10">Stroke:</span>
              <div className="flex gap-1">
                {SHAPE_COLORS.map((c) => (
                  <button key={c.value} onClick={() => onMetadataChange({ strokeColor: c.value })} className={`h-4 w-4 rounded-full border ${strokeColor === c.value ? 'ring-2 ring-brand-olive ring-offset-1' : 'border-slate-300'}`} style={{ backgroundColor: c.value === 'transparent' ? 'white' : c.value, backgroundImage: c.value === 'transparent' ? 'linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%)' : 'none', backgroundSize: '6px 6px', backgroundPosition: '0 0, 0 3px, 3px -3px, -3px 0px' }} />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Shape: Circle
  if (element.type === "circle") {
    const fillColor = element.metadata?.fillColor ?? element.color;
    const strokeColor = element.metadata?.strokeColor ?? 'transparent';
    const strokeWidth = element.metadata?.strokeWidth ?? 2;
    
    return (
      <div 
        style={{ 
          ...base, 
          backgroundColor: fillColor, 
          borderRadius: '50%',
          border: strokeColor !== 'transparent' ? `${strokeWidth}px solid ${strokeColor}` : 'none',
          boxSizing: 'border-box'
        }} 
        className={sel} 
        onMouseDown={onMouseDown} 
        onContextMenu={onContextMenu}
      >
        {isSelected && (
          <div className="absolute -bottom-16 left-0 bg-white rounded-lg shadow-lg border border-slate-200 p-2 z-50">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[10px] font-medium text-slate-500 w-10">Fill:</span>
              <div className="flex gap-1">
                {SHAPE_COLORS.map((c) => (
                  <button key={c.value} onClick={() => onMetadataChange({ fillColor: c.value })} className={`h-4 w-4 rounded-full border ${fillColor === c.value ? 'ring-2 ring-brand-olive ring-offset-1' : 'border-slate-300'}`} style={{ backgroundColor: c.value === 'transparent' ? 'white' : c.value, backgroundImage: c.value === 'transparent' ? 'linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%)' : 'none', backgroundSize: '6px 6px', backgroundPosition: '0 0, 0 3px, 3px -3px, -3px 0px' }} />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium text-slate-500 w-10">Stroke:</span>
              <div className="flex gap-1">
                {SHAPE_COLORS.map((c) => (
                  <button key={c.value} onClick={() => onMetadataChange({ strokeColor: c.value })} className={`h-4 w-4 rounded-full border ${strokeColor === c.value ? 'ring-2 ring-brand-olive ring-offset-1' : 'border-slate-300'}`} style={{ backgroundColor: c.value === 'transparent' ? 'white' : c.value, backgroundImage: c.value === 'transparent' ? 'linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%)' : 'none', backgroundSize: '6px 6px', backgroundPosition: '0 0, 0 3px, 3px -3px, -3px 0px' }} />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Shape: Line
  if (element.type === "line") {
    const meta = element.metadata || {};
    const startX = meta.startX ?? element.x;
    const startY = meta.startY ?? element.y;
    const endX = meta.endX ?? (element.x + element.width);
    const endY = meta.endY ?? element.y;
    const strokeColor = meta.strokeColor ?? element.color;
    const strokeWidth = meta.strokeWidth ?? 3;
    
    // Calculate SVG viewport
    const minX = Math.min(startX, endX);
    const minY = Math.min(startY, endY);
    const svgWidth = Math.max(Math.abs(endX - startX), 10);
    const svgHeight = Math.max(Math.abs(endY - startY), 10);
    
    return (
      <div 
        style={{ 
          position: 'absolute', 
          left: minX, 
          top: minY, 
          width: svgWidth, 
          height: svgHeight, 
          zIndex: element.z_index,
          cursor: element.locked ? "not-allowed" : "grab",
          padding: 8,
          margin: -8
        }} 
        className={sel}
        onMouseDown={onMouseDown} 
        onContextMenu={onContextMenu}
      >
        <svg width={svgWidth} height={svgHeight} style={{ overflow: 'visible' }}>
          <line 
            x1={startX - minX} 
            y1={startY - minY} 
            x2={endX - minX} 
            y2={endY - minY} 
            stroke={strokeColor} 
            strokeWidth={strokeWidth} 
            strokeLinecap="round"
          />
        </svg>
        {isSelected && (
          <>
            {/* Start endpoint handle */}
            <div 
              className="absolute w-4 h-4 bg-white border-2 border-brand-olive rounded-full cursor-move z-10 hover:bg-brand-olive-tint"
              style={{ left: startX - minX - 8, top: startY - minY - 8 }}
              onMouseDown={(e) => {
                e.stopPropagation();
                const handleDrag = (moveE: MouseEvent) => {
                  const newStartX = moveE.clientX;
                  const newStartY = moveE.clientY;
                  // Hold Shift to make straight (snap to horizontal/vertical)
                  if (moveE.shiftKey) {
                    const dx = Math.abs(endX - newStartX);
                    const dy = Math.abs(endY - newStartY);
                    if (dx > dy) {
                      onMetadataChange({ startX: newStartX, startY: endY });
                    } else {
                      onMetadataChange({ startX: endX, startY: newStartY });
                    }
                  } else {
                    onMetadataChange({ startX: newStartX, startY: newStartY });
                  }
                };
                const handleUp = () => {
                  window.removeEventListener('mousemove', handleDrag);
                  window.removeEventListener('mouseup', handleUp);
                };
                window.addEventListener('mousemove', handleDrag);
                window.addEventListener('mouseup', handleUp);
              }}
              title="Drag to move start point (Shift for straight)"
            />
            {/* End endpoint handle */}
            <div 
              className="absolute w-4 h-4 bg-white border-2 border-brand-olive rounded-full cursor-move z-10 hover:bg-brand-olive-tint"
              style={{ left: endX - minX - 8, top: endY - minY - 8 }}
              onMouseDown={(e) => {
                e.stopPropagation();
                const handleDrag = (moveE: MouseEvent) => {
                  const newEndX = moveE.clientX;
                  const newEndY = moveE.clientY;
                  // Hold Shift to make straight (snap to horizontal/vertical)
                  if (moveE.shiftKey) {
                    const dx = Math.abs(newEndX - startX);
                    const dy = Math.abs(newEndY - startY);
                    if (dx > dy) {
                      onMetadataChange({ endX: newEndX, endY: startY });
                    } else {
                      onMetadataChange({ endX: startX, endY: newEndY });
                    }
                  } else {
                    onMetadataChange({ endX: newEndX, endY: newEndY });
                  }
                };
                const handleUp = () => {
                  window.removeEventListener('mousemove', handleDrag);
                  window.removeEventListener('mouseup', handleUp);
                };
                window.addEventListener('mousemove', handleDrag);
                window.addEventListener('mouseup', handleUp);
              }}
              title="Drag to move end point (Shift for straight)"
            />
            {/* Color picker and make straight button */}
            <div className="absolute -bottom-16 left-0 bg-white rounded-lg shadow-lg border border-slate-200 p-2 z-50">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[10px] font-medium text-slate-500 w-10">Color:</span>
                <div className="flex gap-1">
                  {SHAPE_COLORS.filter(c => c.value !== 'transparent').map((c) => (
                    <button key={c.value} onClick={() => onMetadataChange({ strokeColor: c.value })} className={`h-4 w-4 rounded-full border ${strokeColor === c.value ? 'ring-2 ring-brand-olive ring-offset-1' : 'border-slate-300'}`} style={{ backgroundColor: c.value }} />
                  ))}
                </div>
              </div>
              <button 
                onClick={() => onMetadataChange({ startY: endY })}
                className="text-[10px] px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 w-full"
              >
                Make Horizontal
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  // Shape: Arrow
  if (element.type === "arrow") {
    const meta = element.metadata || {};
    const startX = meta.startX ?? element.x;
    const startY = meta.startY ?? element.y;
    const endX = meta.endX ?? (element.x + element.width);
    const endY = meta.endY ?? element.y;
    const strokeColor = meta.strokeColor ?? element.color;
    const strokeWidth = meta.strokeWidth ?? 3;
    
    // Calculate SVG viewport with padding for arrowhead
    const padding = 16;
    const minX = Math.min(startX, endX) - padding;
    const minY = Math.min(startY, endY) - padding;
    const svgWidth = Math.abs(endX - startX) + padding * 2;
    const svgHeight = Math.abs(endY - startY) + padding * 2;
    
    // Calculate arrowhead points
    const angle = Math.atan2(endY - startY, endX - startX);
    const arrowLength = 12;
    const arrowAngle = Math.PI / 6;
    
    const arrow1X = endX - arrowLength * Math.cos(angle - arrowAngle);
    const arrow1Y = endY - arrowLength * Math.sin(angle - arrowAngle);
    const arrow2X = endX - arrowLength * Math.cos(angle + arrowAngle);
    const arrow2Y = endY - arrowLength * Math.sin(angle + arrowAngle);
    
    return (
      <div 
        style={{ 
          position: 'absolute', 
          left: minX, 
          top: minY, 
          width: svgWidth, 
          height: svgHeight, 
          zIndex: element.z_index,
          cursor: element.locked ? "not-allowed" : "grab"
        }} 
        className={sel}
        onMouseDown={onMouseDown} 
        onContextMenu={onContextMenu}
      >
        <svg width={svgWidth} height={svgHeight} style={{ overflow: 'visible' }}>
          <line 
            x1={startX - minX + padding} 
            y1={startY - minY + padding} 
            x2={endX - minX + padding} 
            y2={endY - minY + padding} 
            stroke={strokeColor} 
            strokeWidth={strokeWidth} 
            strokeLinecap="round"
          />
          <polygon 
            points={`${endX - minX + padding},${endY - minY + padding} ${arrow1X - minX + padding},${arrow1Y - minY + padding} ${arrow2X - minX + padding},${arrow2Y - minY + padding}`}
            fill={strokeColor}
          />
        </svg>
        {isSelected && (
          <>
            {/* Start endpoint handle */}
            <div 
              className="absolute w-4 h-4 bg-white border-2 border-brand-olive rounded-full cursor-move z-10 hover:bg-brand-olive-tint"
              style={{ left: startX - minX + padding - 8, top: startY - minY + padding - 8 }}
              onMouseDown={(e) => {
                e.stopPropagation();
                const handleDrag = (moveE: MouseEvent) => {
                  const newStartX = moveE.clientX;
                  const newStartY = moveE.clientY;
                  if (moveE.shiftKey) {
                    const dx = Math.abs(endX - newStartX);
                    const dy = Math.abs(endY - newStartY);
                    if (dx > dy) {
                      onMetadataChange({ startX: newStartX, startY: endY });
                    } else {
                      onMetadataChange({ startX: endX, startY: newStartY });
                    }
                  } else {
                    onMetadataChange({ startX: newStartX, startY: newStartY });
                  }
                };
                const handleUp = () => {
                  window.removeEventListener('mousemove', handleDrag);
                  window.removeEventListener('mouseup', handleUp);
                };
                window.addEventListener('mousemove', handleDrag);
                window.addEventListener('mouseup', handleUp);
              }}
              title="Drag to move start point (Shift for straight)"
            />
            {/* End endpoint handle (arrow tip) */}
            <div 
              className="absolute w-4 h-4 bg-brand-olive border-2 border-white rounded-full cursor-move z-10 hover:bg-brand-olive"
              style={{ left: endX - minX + padding - 8, top: endY - minY + padding - 8 }}
              onMouseDown={(e) => {
                e.stopPropagation();
                const handleDrag = (moveE: MouseEvent) => {
                  const newEndX = moveE.clientX;
                  const newEndY = moveE.clientY;
                  if (moveE.shiftKey) {
                    const dx = Math.abs(newEndX - startX);
                    const dy = Math.abs(newEndY - startY);
                    if (dx > dy) {
                      onMetadataChange({ endX: newEndX, endY: startY });
                    } else {
                      onMetadataChange({ endX: startX, endY: newEndY });
                    }
                  } else {
                    onMetadataChange({ endX: newEndX, endY: newEndY });
                  }
                };
                const handleUp = () => {
                  window.removeEventListener('mousemove', handleDrag);
                  window.removeEventListener('mouseup', handleUp);
                };
                window.addEventListener('mousemove', handleDrag);
                window.addEventListener('mouseup', handleUp);
              }}
              title="Drag to move arrow tip (Shift for straight)"
            />
            {/* Color picker and make straight button */}
            <div className="absolute -bottom-16 left-0 bg-white rounded-lg shadow-lg border border-slate-200 p-2 z-50">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[10px] font-medium text-slate-500 w-10">Color:</span>
                <div className="flex gap-1">
                  {SHAPE_COLORS.filter(c => c.value !== 'transparent').map((c) => (
                    <button key={c.value} onClick={() => onMetadataChange({ strokeColor: c.value })} className={`h-4 w-4 rounded-full border ${strokeColor === c.value ? 'ring-2 ring-brand-olive ring-offset-1' : 'border-slate-300'}`} style={{ backgroundColor: c.value }} />
                  ))}
                </div>
              </div>
              <button 
                onClick={() => onMetadataChange({ startY: endY })}
                className="text-[10px] px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 w-full"
              >
                Make Horizontal
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return null;
}


type TableData = { headers: string[]; rows: string[][]; colWidths?: number[] };

const DEFAULT_TABLE: TableData = {
  headers: ["Time", "Activity", "Person", "Notes"],
  rows: [
    ["", "", "", ""],
    ["", "", "", ""],
    ["", "", "", ""],
  ],
};

/** Board table: text wraps in every cell, columns are resized by dragging their edge, rows are reordered by dragging their handle. */
function TableCard({ content, onContentChange }: { content: string; onContentChange: (value: string) => void }) {
  const parse = (value: string): TableData => {
    try {
      const parsed = JSON.parse(value) as TableData;
      if (Array.isArray(parsed.headers) && Array.isArray(parsed.rows)) return parsed;
    } catch {
      /* not a table yet */
    }
    return DEFAULT_TABLE;
  };
  const [data, setData] = useState<TableData>(() => parse(content));
  const [dragRow, setDragRow] = useState<number | null>(null);
  const [overRow, setOverRow] = useState<number | null>(null);
  const latest = useRef(data);

  useEffect(() => {
    latest.current = data;
  }, [data]);

  // Someone else's change (or a reload) replaces what is shown, unless a column is being resized.
  const resizing = useRef(false);
  useEffect(() => {
    if (!resizing.current) setData(parse(content));
  }, [content]);

  const widths = data.headers.map((_, i) => data.colWidths?.[i] ?? 200);

  function save(next: TableData) {
    setData(next);
    onContentChange(JSON.stringify(next));
  }

  const updateCell = (rowIdx: number, colIdx: number, value: string) =>
    save({ ...data, rows: data.rows.map((row, r) => (r === rowIdx ? row.map((cell, c) => (c === colIdx ? value : cell)) : row)) });
  const updateHeader = (colIdx: number, value: string) => save({ ...data, headers: data.headers.map((h, c) => (c === colIdx ? value : h)) });
  const addRow = () => save({ ...data, rows: [...data.rows, data.headers.map(() => "")] });
  const addColumn = () => save({ headers: [...data.headers, `Column ${data.headers.length + 1}`], rows: data.rows.map((row) => [...row, ""]), colWidths: [...widths, 200] });
  const deleteRow = (idx: number) => {
    if (data.rows.length <= 1) return;
    save({ ...data, rows: data.rows.filter((_, i) => i !== idx) });
  };
  const deleteColumn = (idx: number) => {
    if (data.headers.length <= 1) return;
    save({ headers: data.headers.filter((_, i) => i !== idx), rows: data.rows.map((row) => row.filter((_, i) => i !== idx)), colWidths: widths.filter((_, i) => i !== idx) });
  };
  const moveRow = (from: number, to: number) => {
    if (from === to) return;
    const rows = [...data.rows];
    const [moved] = rows.splice(from, 1);
    rows.splice(to, 0, moved);
    save({ ...data, rows });
  };

  function startColumnResize(event: React.MouseEvent, colIdx: number) {
    event.preventDefault();
    event.stopPropagation();
    resizing.current = true;
    const startX = event.clientX;
    const startWidth = widths[colIdx];
    // The board may be zoomed: measure the zoom from the header cell's on-screen size.
    const th = (event.currentTarget as HTMLElement).parentElement;
    const zoom = th && th.offsetWidth ? th.getBoundingClientRect().width / th.offsetWidth : 1;
    function onMove(move: MouseEvent) {
      const next = Math.max(60, Math.round(startWidth + (move.clientX - startX) / (zoom || 1)));
      setData((current) => {
        const colWidths = current.headers.map((_, i) => current.colWidths?.[i] ?? 200);
        colWidths[colIdx] = next;
        return { ...current, colWidths };
      });
    }
    function onUp() {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      resizing.current = false;
      onContentChange(JSON.stringify(latest.current));
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  return (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className="text-xs font-semibold text-slate-600">Table</span>
        <div className="flex gap-1">
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              addColumn();
            }}
            className="rounded bg-slate-200 px-2 py-0.5 text-[10px] text-slate-600 hover:bg-slate-300"
          >
            + Column
          </button>
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              addRow();
            }}
            className="rounded bg-brand-olive-tint px-2 py-0.5 text-[10px] text-brand-olive hover:bg-brand-olive hover:text-white"
          >
            + Row
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="table-fixed border-collapse text-xs" style={{ width: widths.reduce((sum, w) => sum + w, 0) + 48 }}>
          <colgroup>
            <col style={{ width: 20 }} />
            {widths.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
            <col style={{ width: 28 }} />
          </colgroup>
          <thead>
            <tr className="bg-slate-100">
              <th className="border-b border-slate-200" />
              {data.headers.map((header, idx) => (
                <th key={idx} className="group/th relative border-b border-r border-slate-200 px-2 py-1.5 text-left font-semibold text-slate-700">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={header}
                      onChange={(e) => updateHeader(idx, e.target.value)}
                      className="min-w-0 flex-1 rounded bg-transparent px-1 text-black focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand-olive"
                    />
                    {data.headers.length > 1 && (
                      <button
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteColumn(idx);
                        }}
                        title="Delete column"
                        className="text-red-400 opacity-0 transition-opacity hover:text-red-600 group-hover/th:opacity-100"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {/* Drag this edge to resize the column */}
                  <span
                    onMouseDown={(e) => startColumnResize(e, idx)}
                    title="Drag to resize"
                    className="absolute -right-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-brand-olive/40"
                  />
                </th>
              ))}
              <th className="border-b border-slate-200" />
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, rowIdx) => (
              <tr
                key={rowIdx}
                onDragOver={(e) => {
                  if (dragRow === null) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setOverRow(rowIdx);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragRow !== null) moveRow(dragRow, rowIdx);
                  setDragRow(null);
                  setOverRow(null);
                }}
                className={`group hover:bg-slate-50 ${dragRow === rowIdx ? "opacity-40" : ""} ${overRow === rowIdx && dragRow !== null && dragRow !== rowIdx ? "outline outline-2 -outline-offset-2 outline-brand-olive" : ""}`}
              >
                <td className="border-b border-slate-200 align-top">
                  {/* Drag this handle to move the row */}
                  <span
                    draggable
                    onMouseDown={(e) => e.stopPropagation()}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(rowIdx));
                      setDragRow(rowIdx);
                    }}
                    onDragEnd={() => {
                      setDragRow(null);
                      setOverRow(null);
                    }}
                    title="Drag to move the row"
                    className="mt-1.5 flex h-5 w-5 cursor-grab items-center justify-center text-slate-300 opacity-0 transition-opacity hover:text-slate-600 active:cursor-grabbing group-hover:opacity-100"
                  >
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                      <circle cx="9" cy="6" r="1.6" />
                      <circle cx="15" cy="6" r="1.6" />
                      <circle cx="9" cy="12" r="1.6" />
                      <circle cx="15" cy="12" r="1.6" />
                      <circle cx="9" cy="18" r="1.6" />
                      <circle cx="15" cy="18" r="1.6" />
                    </svg>
                  </span>
                </td>
                {row.map((cell, colIdx) => (
                  <td key={colIdx} className="border-b border-r border-slate-200 px-2 py-1 align-top">
                    <textarea
                      value={cell}
                      rows={1}
                      onChange={(e) => updateCell(rowIdx, colIdx, e.target.value)}
                      className="block w-full resize-none whitespace-pre-wrap break-words rounded bg-transparent px-1 leading-relaxed text-black focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand-olive [field-sizing:content]"
                    />
                  </td>
                ))}
                <td className="border-b border-slate-200 text-center align-top">
                  <button
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteRow(rowIdx);
                    }}
                    title="Delete row"
                    className="mt-1 text-red-400 opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}


/** Text with web addresses turned into links that open in a new tab (clicking one doesn't start a drag). */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/g);
  return (
    <>
      {parts.map((part, index) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={index}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            onMouseDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            className="text-brand-olive underline decoration-brand-olive/40 underline-offset-2 hover:decoration-brand-olive"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}


/** Note text: **bold**, *italic*, __underline__, and web addresses as links. */
function FormattedText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|__[^_]+__)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={idx}><Linkified text={part.slice(2, -2)} /></strong>;
        if (part.startsWith("__") && part.endsWith("__") && part.length > 4) return <u key={idx}><Linkified text={part.slice(2, -2)} /></u>;
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={idx}><Linkified text={part.slice(1, -1)} /></em>;
        return <Linkified key={idx} text={part} />;
      })}
    </>
  );
}

/** Pictures attached to a card (e.g. CAM A / CAM B frames), side by side. */
function CardImages({ images }: { images?: unknown }) {
  const list = Array.isArray(images) ? (images as { url?: string; label?: string }[]).filter((item) => item && item.url) : [];
  if (!list.length) return null;
  return (
    <div className={`mt-3 grid gap-3 ${list.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
      {list.map((item, index) => (
        <figure key={index} className="min-w-0">
          {item.label && <figcaption className="mb-1 text-xs text-slate-600">{item.label}</figcaption>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.url} alt={item.label ?? ""} className="w-full rounded border border-slate-200 object-cover" draggable={false} />
        </figure>
      ))}
    </div>
  );
}
