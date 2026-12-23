// Runs inside a Milanote board tab (pasted by the importer). Reads the board into Cream board cards and
// posts it to Cream's import endpoint. Milanote columns become Cream columns with their cards inside.
window.__creamExtract = async function ({ includeImages = true } = {}) {
  document.querySelectorAll('[style*="content-visibility"]').forEach((node) => { node.style.contentVisibility = "visible"; });
  await new Promise((r) => setTimeout(r, 300));
  const size = (node) => {
    const m = /contain-intrinsic-size:\s*([\d.]+)px\s+([\d.]+)px/.exec(node.getAttribute("style") || "");
    if (m) return { w: +m[1], h: +m[2] };
    return { w: node.offsetWidth || 240, h: node.offsetHeight || 120 };
  };
  const md = (root) => {
    const out = [];
    const walk = (n, bold) => {
      if (n.nodeType === 3) { out.push(bold && n.textContent.trim() ? `**${n.textContent}**` : n.textContent); return; }
      if (n.nodeType !== 1 || n.tagName === "IMG") return;
      const tag = n.tagName;
      if (tag === "BR") { out.push("\n"); return; }
      const isBold = bold || tag === "STRONG" || tag === "B" || Number(getComputedStyle(n).fontWeight) >= 600;
      const block = /^(DIV|P|LI|H\d|UL|OL|TR)$/.test(tag);
      if (tag === "LI") out.push("• ");
      [...n.childNodes].forEach((c) => walk(c, isBold));
      if (block) out.push("\n");
    };
    walk(root, false);
    return out.join("").replace(/\*\*\*\*/g, "").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  };
  const toData = async (src) => {
    try {
      const res = await fetch(src, { credentials: "include" });
      const blob = await res.blob();
      if (!blob.type.startsWith("image/")) return null;
      return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
    } catch { return null; }
  };
  const tableData = (node) => {
    const rows = [...node.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("td,th")].map((c) => (c.innerText || c.textContent || "").replace(/\n{3,}/g, "\n\n").trim()));
    let body = rows.filter((r) => r.length);
    if (body.length && body[0].every((c, i) => (i === 0 ? c === "" : /^[A-Z]{1,2}$/.test(c)))) body = body.slice(1);
    if (body.length && body.every((r) => r[0] === "" || /^\d+$/.test(r[0]))) body = body.map((r) => r.slice(1));
    const headers = body[0] || [];
    const headerRow = [...node.querySelectorAll("tr")].find((tr) => tr.innerText.trim() && !/^[\sA-Z]+$/.test(tr.innerText.replace(/\s+/g, "")) ) || node.querySelector("tr");
    const widths = headerRow ? [...headerRow.children].slice(-headers.length).map((c) => Math.max(60, Math.round(c.offsetWidth || 160))) : [];
    return { headers, rows: body.slice(1), colWidths: widths.length === headers.length ? widths : undefined };
  };
  const kind = (node) => {
    const inner = node.querySelector(":scope > div > div, :scope > div") || node;
    const cls = `${inner.className || ""} ${node.querySelector("[class]")?.className || ""}`;
    if (/\bColumn\b/.test(cls)) return "column";
    if (/\bTable\b/.test(cls)) return "table";
    if (/LinkContainer|\bLink\b/.test(cls)) return "link";
    if (/\bImage\b|ImageElement/.test(cls) || (node.querySelector("img[src]") && !node.innerText.trim())) return "image";
    if (/TaskList/.test(cls)) return "todo";
    if (/\bBoard\b/.test(cls) && !/Card/.test(cls)) return "board";
    return "card";
  };
  let ref = 0;
  let z = 1;
  const elements = [];
  const cardRects = []; // column cards that are mostly text, so pictures laid over them can join them
  // One Milanote card -> one Cream card (in a column, x/y don't matter; childIndex orders them).
  const convert = async (node, x, y, extra) => {
    const k = kind(node);
    const { w, h } = size(node);
    const r = `e${ref++}`;
    const base = { ref: r, x, y, width: w, height: h, z: z++, ...extra };
    if (k === "table") {
      const t = tableData(node);
      elements.push({ ...base, type: "table", width: Math.max(w, (t.colWidths || []).reduce((a, b) => a + b, 0) + 60), height: h + 40, content: JSON.stringify(t) });
    } else if (k === "image") {
      const img = node.querySelector("img[src]");
      elements.push({ ...base, type: "image", content: "", imageData: includeImages && img ? await toData(img.currentSrc || img.src) : null, color: "transparent" });
    } else if (k === "link") {
      const a = node.querySelector("a[href]");
      const url = a ? a.href : "";
      const lines = (node.innerText || "").split("\n").map((s) => s.trim()).filter((s) => s && s !== url && !url.startsWith(s.replace(/…$/, "")));
      elements.push({ ...base, type: "note", height: Math.max(h, 90), content: `${lines.length ? `**${lines[0]}**\n` : ""}${lines.slice(1).join("\n")}${lines.length > 1 ? "\n" : ""}${url}`, color: "#ffffff" });
    } else if (k === "board") {
      elements.push({ ...base, type: "note", content: `**Board:** ${(node.innerText || "").trim()}`, color: "#f1f5f9" });
    } else {
      // A card: its text, plus any pictures inside it kept on the card (labelled when the card is just labels).
      const imgs = [...node.querySelectorAll("img[src]")].filter((img) => (img.naturalWidth || img.width) > 60);
      let text = md(node);
      const metadata = { ...(extra.metadata || {}) };
      if (imgs.length) {
        const shortLines = text.split(/\n+/).map((s) => s.replace(/\*\*/g, "").trim()).filter(Boolean);
        const labels = shortLines.length === imgs.length && shortLines.every((s) => s.length <= 24) ? shortLines : [];
        if (labels.length) text = "";
        metadata.imagesData = [];
        for (const [i, img] of imgs.entries()) {
          const data = includeImages ? await toData(img.currentSrc || img.src) : null;
          if (data) metadata.imagesData.push({ label: labels[i], data });
        }
      }
      const el = { ...base, type: "note", content: text, color: "#ffffff", metadata };
      elements.push(el);
      if (extra.parentRef) cardRects.push({ el, rect: node.getBoundingClientRect() });
    }
    return r;
  };
  const tops = [...document.querySelectorAll(".CanvasElement[data-element-id]")];
  const inside = (r, box) => { const cx = r.x + r.width / 2, cy = r.y + r.height / 2; return cx > box.x && cx < box.x + box.width && cy > box.y && cy < box.y + box.height; };
  const floating = [];
  for (const top of tops) {
    const st = top.getAttribute("style") || "";
    const x = parseFloat((/left:\s*(-?[\d.]+)px/.exec(st) || [0, 0])[1]);
    const y = parseFloat((/top:\s*(-?[\d.]+)px/.exec(st) || [0, 0])[1]);
    const all = [...top.querySelectorAll(".Element[data-element-id]")];
    const first = all[0];
    if (!first) continue;
    if (kind(first) === "column") {
      const colSize = size(first);
      const title = (first.querySelector("[class*=itle]")?.innerText || first.innerText.split("\n")[0] || "").trim();
      const colRef = `e${ref++}`;
      elements.push({ ref: colRef, type: "column", x, y, width: colSize.w, height: 160, content: title, color: "#ffffff", z: z++ });
      const items = all.slice(1).filter((c) => c.parentElement.closest(".Element[data-element-id]") === first);
      for (const [index, item] of items.entries()) await convert(item, x, y, { parentRef: colRef, metadata: { childIndex: index } });
      if (!items.length) {
        const count = (first.innerText.match(/(\d+) cards?/) || [])[1];
        if (count) elements.push({ ref: `e${ref++}`, parentRef: colRef, type: "note", x, y, width: colSize.w, height: 60, content: `Collapsed in Milanote: ${count} cards not copied. Open the Milanote board to see them.`, color: "#fef3c7", metadata: { childIndex: 0 }, z: z++ });
      }
    } else if (kind(first) === "image") {
      floating.push({ node: first, x, y });
    } else {
      await convert(first, x, y, {});
    }
  }
  // Pictures laid on top of a column card (e.g. CAM A / CAM B frames) become part of that card, left to right.
  floating.sort((a, b) => a.node.getBoundingClientRect().x - b.node.getBoundingClientRect().x);
  for (const pic of floating) {
    const rect = pic.node.getBoundingClientRect();
    const host = cardRects.find((c) => inside(rect, c.rect));
    if (host) {
      const img = pic.node.querySelector("img[src]");
      const data = includeImages && img ? await toData(img.currentSrc || img.src) : null;
      if (!data) continue;
      host.el.metadata.imagesData = host.el.metadata.imagesData || [];
      host.el.metadata.imagesData.push({ data });
      host.el.metadata.labelSource = host.el.metadata.labelSource ?? host.el.content;
    } else {
      await convert(pic.node, pic.x, pic.y, {});
    }
  }
  // Short labels in the card (e.g. "CAM A  CAM B") become captions over the pictures.
  for (const { el } of cardRects) {
    const pics = el.metadata.imagesData;
    if (!pics || el.metadata.labelSource === undefined) continue;
    const labels = String(el.metadata.labelSource).replace(/\*\*/g, "").split(/\s{3,}|\n+/).map((t) => t.trim()).filter(Boolean);
    if (labels.length === pics.length && labels.every((t) => t.length <= 24)) {
      pics.forEach((p, i) => { p.label = labels[i]; });
      el.content = "";
    }
    delete el.metadata.labelSource;
  }
  // Child cards carry their childIndex inside metadata; merge any card metadata (images) with it.
  elements.forEach((el) => { if (el.parentRef && el.metadata && el.metadata.childIndex === undefined) el.metadata.childIndex = 0; });
  const name = (document.title || "").replace(/\s*-\s*Milanote\s*$/, "").trim() || "Untitled";
  return { name, elements };
};

window.__creamImport = async function (milanoteId, key) {
  const endpoint = "https://www.creamcrm.io/api/boards/import";
  const headers = { "content-type": "application/json", "x-import-key": key };
  const upload = async (data) => {
    const res = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify({ milanoteId, upload: data }) });
    const out = await res.json().catch(() => ({}));
    return out.url || null;
  };
  const board = await window.__creamExtract({ includeImages: true });
  let failed = 0;
  // Pictures first, one per request; the board then carries their Cream addresses.
  for (const el of board.elements) {
    if (el.imageData) {
      const url = await upload(el.imageData);
      if (url) el.content = url; else failed += 1;
      delete el.imageData;
    }
    if (el.metadata && Array.isArray(el.metadata.imagesData)) {
      const images = [];
      for (const pic of el.metadata.imagesData) {
        const url = await upload(pic.data);
        if (url) images.push({ label: pic.label, url }); else failed += 1;
      }
      el.metadata.images = images;
      delete el.metadata.imagesData;
    }
  }
  board.elements = board.elements.filter((el) => !(el.type === "image" && !el.content));
  const res = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify({ milanoteId, name: board.name, elements: board.elements }) });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, name: board.name, sent: board.elements.length, failedPictures: failed, ...body };
};
