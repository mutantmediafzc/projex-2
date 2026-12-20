"use client";

import { useEffect, useRef } from "react";
import "quill/dist/quill.snow.css";
import type Quill from "quill";

type Props = {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
};

type TableModule = {
  insertTable: (rows: number, columns: number) => void;
  insertRowBelow: () => void;
  insertColumnRight: () => void;
  deleteRow: () => void;
  deleteColumn: () => void;
  deleteTable: () => void;
};

/** Rich text for documents: headings, bold, lists and tables (Quill 2's table module). */
export default function DocumentEditor({ value, onChange, placeholder = "Write the document..." }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const quill = useRef<Quill | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const initial = useRef(value);

  useEffect(() => {
    let disposed = false;
    void import("quill").then(({ default: QuillClass }) => {
      if (disposed || !host.current || quill.current) return;
      const editorEl = document.createElement("div");
      host.current.appendChild(editorEl);
      const instance = new QuillClass(editorEl, {
        theme: "snow",
        placeholder,
        modules: {
          table: true,
          toolbar: [[{ header: 2 }, { header: 3 }], ["bold", "italic", "underline"], [{ list: "ordered" }, { list: "bullet" }], ["clean"]],
        },
      });
      instance.clipboard.dangerouslyPasteHTML(initial.current || "");
      instance.on("text-change", () => {
        const html = instance.root.innerHTML;
        onChangeRef.current(instance.getText().trim() || html.includes("<table") ? html : "");
      });
      quill.current = instance;
    });
    return () => {
      disposed = true;
    };
  }, [placeholder]);

  function table(action: keyof TableModule, ...args: number[]) {
    const instance = quill.current;
    if (!instance) return;
    instance.focus();
    const tableModule = instance.getModule("table") as TableModule;
    (tableModule[action] as (...values: number[]) => void)(...args);
  }

  const button = "rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50";

  return (
    <div className="document-editor overflow-hidden rounded-lg border border-slate-300">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
        <span className="mr-1 text-xs font-semibold text-slate-500">Table</span>
        <button type="button" className={button} onClick={() => table("insertTable", 3, 3)}>
          Insert table
        </button>
        <button type="button" className={button} onClick={() => table("insertRowBelow")}>
          + Row
        </button>
        <button type="button" className={button} onClick={() => table("insertColumnRight")}>
          + Column
        </button>
        <button type="button" className={button} onClick={() => table("deleteRow")}>
          − Row
        </button>
        <button type="button" className={button} onClick={() => table("deleteColumn")}>
          − Column
        </button>
        <button type="button" className={button} onClick={() => table("deleteTable")}>
          Delete table
        </button>
      </div>
      <div ref={host} className="[&_.ql-container]:min-h-[320px] [&_.ql-container]:border-0 [&_.ql-editor]:min-h-[320px] [&_.ql-editor]:text-sm [&_.ql-toolbar]:border-0 [&_.ql-toolbar]:border-b [&_.ql-toolbar]:border-slate-200 [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5" />
    </div>
  );
}
