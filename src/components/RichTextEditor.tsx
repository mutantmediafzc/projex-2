"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import "react-quill-new/dist/quill.snow.css";

const ReactQuill = dynamic(() => import("react-quill-new"), {
  ssr: false,
  loading: () => (
    <div className="h-32 w-full animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
  ),
});

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minHeight?: string;
  /** "article" adds headings, links and quotes for long-form writing. */
  toolbar?: "basic" | "article";
  /** "rtl" for Arabic. */
  dir?: "ltr" | "rtl";
};

function isEmptyHtml(html: string): boolean {
  if (!html) return true;
  const stripped = html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  return stripped.length === 0;
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder = "Enter text...",
  minHeight = "100px",
  toolbar = "basic",
  dir = "ltr",
}: RichTextEditorProps) {
  const modules = useMemo(
    () => ({
      toolbar:
        toolbar === "article"
          ? [[{ header: 2 }, { header: 3 }], ["bold", "italic", "underline"], [{ list: "ordered" }, { list: "bullet" }], ["link", "blockquote"], ["clean"]]
          : [["bold", "italic", "underline"], [{ list: "ordered" }, { list: "bullet" }], ["clean"]],
    }),
    [toolbar]
  );

  const formats = toolbar === "article" ? ["header", "bold", "italic", "underline", "list", "bullet", "link", "blockquote"] : ["bold", "italic", "underline", "list", "bullet"];

  const handleChange = (content: string, _delta: unknown, source: string) => {
    // Only the person's own edits count: Quill re-renders HTML it can't hold (tables, for one) when it loads,
    // and passing that back would quietly rewrite content nobody touched.
    if (source !== "user") return;
    // If content is empty HTML like <p><br></p>, convert to empty string
    if (isEmptyHtml(content)) {
      onChange("");
    } else {
      onChange(content);
    }
  };

  return (
    <div className={`rich-text-editor${dir === "rtl" ? " rich-text-rtl" : ""}`} dir={dir}>
      <ReactQuill
        theme="snow"
        value={value}
        onChange={handleChange}
        modules={modules}
        formats={formats}
        placeholder={placeholder}
      />
      <style jsx global>{`
        .rich-text-editor .ql-container {
          border-bottom-left-radius: 0.75rem;
          border-bottom-right-radius: 0.75rem;
          border-color: rgb(226 232 240);
          font-size: 0.875rem;
          min-height: ${minHeight};
        }
        .rich-text-editor .ql-toolbar {
          border-top-left-radius: 0.75rem;
          border-top-right-radius: 0.75rem;
          border-color: rgb(226 232 240);
          background: rgb(248 250 252);
        }
        .rich-text-editor .ql-editor {
          min-height: ${minHeight};
          color: black;
        }
        .rich-text-editor .ql-editor.ql-blank::before {
          color: rgb(148 163 184);
          font-style: normal;
        }
        .rich-text-editor .ql-container:focus-within {
          border-color: rgb(244 114 182);
        }
        .rich-text-editor.rich-text-rtl .ql-editor {
          direction: rtl;
          text-align: right;
        }
        .rich-text-editor.rich-text-rtl .ql-editor.ql-blank::before {
          left: auto;
          right: 15px;
        }
        .rich-text-editor .ql-toolbar.ql-snow + .ql-container.ql-snow {
          border-top: 0;
        }
      `}</style>
    </div>
  );
}
