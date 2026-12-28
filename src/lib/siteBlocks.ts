import { parse, type HTMLElement, type Node, NodeType } from "node-html-parser";

/**
 * Article body conversion between Cream (HTML from the rich text editor) and Mutant-built sites
 * (structured blocks: paragraphs, h2/h3, lists, quotes, tables; inline **bold** and [text](url) links).
 */
export type SiteBlock =
  | { type: "p"; text: string }
  | { type: "h2"; text: string }
  | { type: "h3"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[]; start?: number }
  | { type: "quote"; text: string; cite?: string }
  | { type: "table"; head: string[]; rows: string[][] };

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&rsquo;": "’", "&lsquo;": "‘", "&rdquo;": "”", "&ldquo;": "“", "&ndash;": "–", "&hellip;": "…" };

function decode(text: string) {
  return text
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39|rsquo|lsquo|rdquo|ldquo|ndash|hellip);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\u00a0/g, " ");
}

/** Inline content of an element as site text: **bold** and [text](url) kept, everything else plain. */
function inline(node: Node): string {
  if (node.nodeType === NodeType.TEXT_NODE) return decode(node.rawText);
  if (node.nodeType !== NodeType.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName?.toLowerCase();
  const inner = el.childNodes.map(inline).join("");
  if (tag === "br") return " ";
  if ((tag === "strong" || tag === "b") && inner.trim()) return `**${inner.trim()}**`;
  if (tag === "a") {
    const href = el.getAttribute("href");
    return href && inner.trim() ? `[${inner.trim()}](${href})` : inner;
  }
  return inner;
}

const clean = (text: string) => text.replace(/\s+/g, " ").replace(/\*\*\s*\*\*/g, "").trim();

/** Cream HTML to site blocks. Headings h1/h2 become h2, h3 and below become h3. */
export function htmlToBlocks(html: string | null | undefined): SiteBlock[] {
  if (!html) return [];
  const root = parse(html);
  const blocks: SiteBlock[] = [];
  const walk = (nodes: Node[]) => {
    for (const node of nodes) {
      if (node.nodeType === NodeType.TEXT_NODE) {
        const text = clean(decode(node.rawText));
        if (text) blocks.push({ type: "p", text });
        continue;
      }
      if (node.nodeType !== NodeType.ELEMENT_NODE) continue;
      const el = node as HTMLElement;
      const tag = el.tagName?.toLowerCase();
      if (tag === "h1" || tag === "h2") {
        const text = clean(inline(el).replace(/\*\*/g, ""));
        if (text) blocks.push({ type: "h2", text });
      } else if (tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
        const text = clean(inline(el).replace(/\*\*/g, ""));
        if (text) blocks.push({ type: "h3", text });
      } else if (tag === "ul" || tag === "ol") {
        const items = el.childNodes
          .filter((child): child is HTMLElement => child.nodeType === NodeType.ELEMENT_NODE && (child as HTMLElement).tagName?.toLowerCase() === "li")
          .map((li) => clean(inline(li)))
          .filter(Boolean);
        if (!items.length) continue;
        if (tag === "ol") {
          const start = Number(el.getAttribute("start"));
          blocks.push(Number.isFinite(start) && start > 1 ? { type: "ol", items, start } : { type: "ol", items });
        } else blocks.push({ type: "ul", items });
      } else if (tag === "blockquote") {
        const text = clean(inline(el));
        if (text) blocks.push({ type: "quote", text });
      } else if (tag === "table") {
        const rows = el.querySelectorAll("tr").map((tr) => tr.querySelectorAll("th, td").map((cell) => clean(inline(cell))));
        if (!rows.length) continue;
        // Cream's editor writes every cell as <td data-row>; its tables always have a header row.
        const fromEditor = !el.querySelector("th") && el.querySelector("td[data-row]") !== null && rows.length > 1;
        const hasHead = fromEditor || el.querySelectorAll("thead th, tr:first-child th").length > 0;
        const [head, ...rest] = rows;
        blocks.push(hasHead ? { type: "table", head, rows: rest } : { type: "table", head: [], rows });
      } else if (tag === "p" || tag === "div" || tag === "section" || tag === "article") {
        // A wrapper holding block elements is walked; a plain paragraph becomes one block.
        const hasBlocks = el.childNodes.some((child) => child.nodeType === NodeType.ELEMENT_NODE && /^(p|div|h[1-6]|ul|ol|blockquote|table)$/i.test((child as HTMLElement).tagName ?? ""));
        if (hasBlocks) walk(el.childNodes);
        else {
          const text = clean(inline(el));
          if (text) blocks.push({ type: "p", text });
        }
      } else {
        const text = clean(inline(el));
        if (text) blocks.push({ type: "p", text });
      }
    }
  };
  walk(root.childNodes);
  return blocks;
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Site text (with **bold** and [text](url)) to HTML. */
function inlineHtml(text: string) {
  return escape(text)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (_, label: string, href: string) => `<a href="${href.replace(/"/g, "&quot;")}">${label}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

/** Site blocks to Cream HTML (import). */
export function blocksToHtml(blocks: unknown): string {
  if (!Array.isArray(blocks)) return "";
  return (blocks as SiteBlock[])
    .map((block) => {
      switch (block?.type) {
        case "p":
          return `<p>${inlineHtml(block.text ?? "")}</p>`;
        case "h2":
          return `<h2>${inlineHtml(block.text ?? "")}</h2>`;
        case "h3":
          return `<h3>${inlineHtml(block.text ?? "")}</h3>`;
        case "ul":
          return `<ul>${(block.items ?? []).map((item) => `<li>${inlineHtml(item)}</li>`).join("")}</ul>`;
        case "ol":
          return `<ol${block.start && block.start > 1 ? ` start="${block.start}"` : ""}>${(block.items ?? []).map((item) => `<li>${inlineHtml(item)}</li>`).join("")}</ol>`;
        case "quote":
          return `<blockquote>${inlineHtml(block.text ?? "")}</blockquote>`;
        case "table": {
          const head = block.head?.length ? `<thead><tr>${block.head.map((cell) => `<th>${inlineHtml(cell)}</th>`).join("")}</tr></thead>` : "";
          const rows = (block.rows ?? []).map((row) => `<tr>${row.map((cell) => `<td>${inlineHtml(cell)}</td>`).join("")}</tr>`).join("");
          return `<table>${head}<tbody>${rows}</tbody></table>`;
        }
        default:
          return "";
      }
    })
    .join("");
}

/** Plain text of HTML (for excerpts, GBP drafts and word counts). */
export function htmlToText(html: string | null | undefined) {
  if (!html) return "";
  return clean(decode(parse(html.replace(/<\/(p|h[1-6]|li|td|th|blockquote|div|tr)>|<br\s*\/?>/gi, "$& ")).textContent));
}

/** URL slug from a title. */
export function slugify(title: string) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}
