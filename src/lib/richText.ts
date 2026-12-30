/**
 * Invoice and quote line descriptions: written in the rich-text editor (bold, italic, underline, bullet and
 * numbered lists) and stored as its HTML. Older descriptions are plain text with line breaks, so every reader goes
 * through these helpers, which accept both.
 */

export type RichRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };
export type RichBlock = { kind: "p" | "bullet" | "number"; n?: number; runs: RichRun[] };

const TAG = /<(p|ol|ul|li|strong|b|em|i|u|br|span)\b/i;

/** True when the text came from the rich-text editor. */
export const isRich = (text: string | null | undefined) => TAG.test(text ?? "");

const decode = (text: string) =>
  text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, "&");

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Plain text (lines, "•" or "-" points) as the editor's HTML, so older descriptions open with their layout. */
export function plainToRich(text: string | null | undefined): string {
  const value = text ?? "";
  if (!value.trim() || isRich(value)) return value;
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(`<ul>${list.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>`);
    list = [];
  };
  value.split("\n").forEach((line) => {
    const point = line.match(/^\s*[•\-–]\s+(.*)$/);
    if (point) {
      list.push(point[1]);
      return;
    }
    flush();
    out.push(line.trim() ? `<p>${escape(line)}</p>` : "<p><br></p>");
  });
  flush();
  return out.join("");
}

/** The description as blocks of styled text, for the PDF and the web views. Plain text gives one block per line. */
export function richBlocks(text: string | null | undefined): RichBlock[] {
  const value = text ?? "";
  if (!isRich(value)) {
    return value.split("\n").map((line) => {
      const point = line.match(/^\s*[•\-–]\s+(.*)$/);
      return point ? { kind: "bullet" as const, runs: [{ text: point[1] }] } : { kind: "p" as const, runs: line ? [{ text: line }] : [] };
    });
  }
  const blocks: RichBlock[] = [];
  const style = { bold: 0, italic: 0, underline: 0 };
  const lists: { ordered: boolean; n: number }[] = [];
  let current: RichBlock | null = null;
  const open = (kind: RichBlock["kind"], n?: number) => {
    current = { kind, n, runs: [] };
    blocks.push(current);
  };
  const push = (raw: string) => {
    const textPart = decode(raw);
    if (!textPart) return;
    if (!current) open("p");
    current!.runs.push({ text: textPart, bold: style.bold > 0 || undefined, italic: style.italic > 0 || undefined, underline: style.underline > 0 || undefined });
  };
  const tokens = value.split(/(<[^>]+>)/g);
  for (const token of tokens) {
    const tag = token.match(/^<(\/?)([a-z0-9]+)([^>]*)>$/i);
    if (!tag) {
      push(token);
      continue;
    }
    const closing = tag[1] === "/";
    const name = tag[2].toLowerCase();
    const attrs = tag[3];
    if (name === "p") {
      if (closing) current = null;
      else open("p");
    } else if (name === "ol" || name === "ul") {
      if (closing) lists.pop();
      else lists.push({ ordered: name === "ol", n: 0 });
      current = null;
    } else if (name === "li") {
      if (closing) {
        current = null;
        continue;
      }
      const list = lists[lists.length - 1];
      // Quill writes every list as <ol>, marking bullets with data-list="bullet".
      const bullet = /data-list="bullet"/.test(attrs) || (list ? !list.ordered && !/data-list="ordered"/.test(attrs) : true);
      if (bullet) open("bullet");
      else {
        if (list) list.n += 1;
        open("number", list?.n ?? 1);
      }
    } else if (name === "br") {
      if (current && (current as RichBlock).runs.length) push("\n");
    } else if (name === "strong" || name === "b") style.bold += closing ? -1 : 1;
    else if (name === "em" || name === "i") style.italic += closing ? -1 : 1;
    else if (name === "u") style.underline += closing ? -1 : 1;
  }
  return blocks;
}

/** The description as plain text: lines, with "•" for bullets and "1." for numbered points. */
export function richToPlain(text: string | null | undefined): string {
  if (!isRich(text)) return text ?? "";
  return richBlocks(text)
    .map((block) => `${block.kind === "bullet" ? "• " : block.kind === "number" ? `${block.n}. ` : ""}${block.runs.map((run) => run.text).join("")}`)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** True when nothing has been written (empty editor HTML counts as empty). */
export const isBlankRich = (text: string | null | undefined) => !richToPlain(text).trim();
