"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  /** Called with a PNG data URL, or null when cleared. */
  onChange: (dataUrl: string | null) => void;
  /** Show "Upload a signature" next to drawing. */
  allowUpload?: boolean;
  height?: number;
};

/** Draw a signature with a finger, pen or mouse, or upload an image of one. */
export default function SignaturePad({ onChange, allowUpload = false, height = 180 }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const ratio = window.devicePixelRatio || 1;
    const width = element.offsetWidth;
    element.width = width * ratio;
    element.height = height * ratio;
    const context = element.getContext("2d");
    if (!context) return;
    context.scale(ratio, ratio);
    context.lineWidth = 2.2;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#1f2937";
  }, [height, uploaded]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    last.current = point(event);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    const next = point(event);
    context.beginPath();
    context.moveTo(last.current.x, last.current.y);
    context.lineTo(next.x, next.y);
    context.stroke();
    last.current = next;
    if (empty) setEmpty(false);
  }

  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    if (canvas.current && !empty) onChange(canvas.current.toDataURL("image/png"));
  }

  function clear() {
    const element = canvas.current;
    if (element) element.getContext("2d")?.clearRect(0, 0, element.width, element.height);
    setEmpty(true);
    setUploaded(null);
    onChange(null);
  }

  function upload(file: File) {
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Upload an image (PNG or JPG).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      // Scale down so the saved signature stays small.
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 600 / image.width, 240 / image.height);
        const out = document.createElement("canvas");
        out.width = Math.round(image.width * scale);
        out.height = Math.round(image.height * scale);
        out.getContext("2d")?.drawImage(image, 0, 0, out.width, out.height);
        const dataUrl = out.toDataURL("image/png");
        setUploaded(dataUrl);
        onChange(dataUrl);
      };
      image.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  }

  return (
    <div>
      {uploaded ? (
        <div className="flex items-center justify-center rounded-lg border border-slate-300 bg-white" style={{ height }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={uploaded} alt="Uploaded signature" className="max-h-full max-w-full object-contain p-3" />
        </div>
      ) : (
        <div className="relative">
          <canvas
            ref={canvas}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerLeave={end}
            className="w-full touch-none rounded-lg border border-slate-300 bg-white"
            style={{ height }}
            aria-label="Signature pad"
          />
          {empty && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">Sign here</span>}
          <span className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-dashed border-slate-300" aria-hidden />
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <button type="button" onClick={clear} className="font-semibold text-slate-600 hover:underline">
          Clear
        </button>
        {allowUpload && (
          <label className="cursor-pointer font-semibold text-brand-olive hover:underline">
            Upload a signature instead
            <input type="file" accept="image/*" className="hidden" onChange={(event) => event.target.files?.[0] && upload(event.target.files[0])} />
          </label>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
    </div>
  );
}
