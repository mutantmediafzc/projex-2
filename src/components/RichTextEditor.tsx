"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import "react-quill-new/dist/quill.snow.css";

// Table buttons for the article toolbar, labelled in words so nobody has to guess an icon.
const TABLE_BUTTONS: Record<string, string> = {
  "table-insert": "Table",
  "table-row": "+ Row",
  "table-column": "+ Column",
  "table-row-delete": "− Row",
  "table-column-delete": "− Column",
  "table-delete": "Delete table",
};

const ReactQuill = dynamic(async () => {
  const mod = await import("react-quill-new");
  const icons = mod.Quill.import("ui/icons") as Record<string, string>;
  for (const [name, text] of Object.entries(TABLE_BUTTONS)) icons[name] = `<span class="ql-table-label">${text}</span>`;
  return mod.default;
}, {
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
  const modules = useMemo(() => {
    if (toolbar !== "article") return { toolbar: [["bold", "italic", "underline"], [{ list: "ordered" }, { list: "bullet" }], ["clean"]] };
    type TableModule = {
      insertTable: (rows: number, columns: number) => void;
      insertRowBelow: () => void;
      insertColumnRight: () => void;
      deleteRow: () => void;
      deleteColumn: () => void;
      deleteTable: () => void;
    };
    const run = (action: (table: TableModule) => void) =>
      function (this: { quill: { getModule: (name: string) => unknown } }) {
        action(this.quill.getModule("table") as TableModule);
      };
    return {
      table: true,
      toolbar: {
        container: [
          [{ header: 2 }, { header: 3 }],
          ["bold", "italic", "underline"],
          [{ list: "ordered" }, { list: "bullet" }],
          ["link", "blockquote"],
          ["clean"],
          Object.keys(TABLE_BUTTONS),
        ],
        handlers: {
          "table-insert": run((table) => table.insertTable(3, 3)),
          "table-row": run((table) => table.insertRowBelow()),
          "table-column": run((table) => table.insertColumnRight()),
          "table-row-delete": run((table) => table.deleteRow()),
          "table-column-delete": run((table) => table.deleteColumn()),
          "table-delete": run((table) => table.deleteTable()),
        },
      },
    };
  }, [toolbar]);

  const formats =
    toolbar === "article"
      ? ["header", "bold", "italic", "underline", "list", "bullet", "link", "blockquote", "table", "table-row", "table-body", "table-container"]
      : ["bold", "italic", "underline", "list", "bullet"];

  // Quill reads table cells as <td> only: header cells are shown as ordinary cells (the first row stays the header
  // when the article is sent to the website).
  const shown = toolbar === "article" ? value.replace(/<(\/?)th(?=[\s>])/gi, "<$1td").replace(/<(\/?)thead(?=[\s>])/gi, "<$1tbody") : value;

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
        value={shown}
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
        .rich-text-editor .ql-toolbar button:has(.ql-table-label) {
          width: auto;
          padding: 2px 6px;
        }
        .rich-text-editor .ql-table-label {
          font-size: 12px;
          font-weight: 600;
          color: rgb(71 85 105);
          white-space: nowrap;
        }
        .rich-text-editor .ql-toolbar button:hover .ql-table-label {
          color: #66683f;
        }
        .rich-text-editor .ql-editor table {
          width: 100%;
          border-collapse: collapse;
          margin: 0.75rem 0;
        }
        .rich-text-editor .ql-editor td {
          border: 1px solid rgb(203 213 225);
          padding: 6px 8px;
          vertical-align: top;
        }
        .rich-text-editor .ql-editor tr:first-child td {
          background: rgb(248 245 240);
          font-weight: 600;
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
