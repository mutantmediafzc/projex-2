"use client";

import type { ReactNode } from "react";
import { Document, Page, Text, View, StyleSheet, PDFViewer, PDFDownloadLink, Image } from "@react-pdf/renderer";
import { contractPeriod, docReference, docTypeMeta, documentDate, formatDocDate, projectNames, MUTANT_PARTY, clientPartyLines, type CompanyDocument } from "@/lib/documents";

/** Same palette and header as the Mutant Media invoice PDF. */
const C = {
  page: "#F5EDE1",
  panel: "#E9DFCC",
  rule: "#D9CEBB",
  accent: "#6B6F3A",
  ink: "#2B2118",
  body: "#3D342A",
  muted: "#8A8274",
};

const MUTANT = {
  name: "Mutant Media FZC",
  trn: "104081933400003",
  address: ["Office 303, O2 Tower", "Business District 14,", "JVC, Dubai, UAE"],
  phone: "+971 4 433 2156",
  website: "www.mutant.ae",
};

const s = StyleSheet.create({
  page: { padding: 40, paddingBottom: 56, fontSize: 10, fontFamily: "Helvetica", backgroundColor: C.page, color: C.body, lineHeight: 1.45 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, paddingBottom: 14, borderBottomWidth: 2, borderBottomColor: C.accent },
  logo: { width: 115, height: 24, objectFit: "contain", marginBottom: 6 },
  headerLine: { fontSize: 8.5, color: C.body, marginBottom: 1.5 },
  headerMuted: { fontSize: 9, color: C.muted, marginBottom: 5 },
  title: { fontSize: 20, fontFamily: "Helvetica-Bold", color: C.accent, textAlign: "right", maxWidth: 260 },
  reference: { fontSize: 12, fontFamily: "Helvetica-Bold", color: C.ink, marginTop: 6, textAlign: "right" },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 16 },
  col: { width: "48%" },
  label: { fontSize: 7.5, color: C.muted, marginBottom: 2, textTransform: "uppercase" },
  value: { fontSize: 10, color: C.ink },
  strong: { fontFamily: "Helvetica-Bold" },
  projectBar: { backgroundColor: C.panel, borderRadius: 4, paddingVertical: 7, paddingHorizontal: 10, marginBottom: 16 },
  h2: { fontSize: 12.5, fontFamily: "Helvetica-Bold", color: C.accent, marginTop: 10, marginBottom: 5 },
  h3: { fontSize: 11, fontFamily: "Helvetica-Bold", color: C.ink, marginTop: 8, marginBottom: 4 },
  p: { marginBottom: 6 },
  li: { flexDirection: "row", marginBottom: 3 },
  liMarker: { width: 16 },
  liBody: { flex: 1 },
  table: { marginTop: 4, marginBottom: 10, borderTopWidth: 1, borderLeftWidth: 1, borderColor: C.rule },
  tr: { flexDirection: "row" },
  td: { flex: 1, padding: 5, borderRightWidth: 1, borderBottomWidth: 1, borderColor: C.rule },
  thRow: { backgroundColor: C.panel },
  signatures: { marginTop: 24, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.rule, flexDirection: "row", justifyContent: "space-between" },
  sigCol: { width: "47%" },
  sigBox: { height: 70, borderBottomWidth: 1, borderBottomColor: C.ink, justifyContent: "flex-end", marginBottom: 6 },
  sigImage: { maxHeight: 64, maxWidth: 200, objectFit: "contain" },
  footer: { position: "absolute", bottom: 22, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: C.muted },
});

type Marks = { bold?: boolean; italic?: boolean; underline?: boolean };

/** Inline runs (bold, italic, underline, line breaks) inside a block. */
function runs(node: Node, key: string, marks: Marks = {}): ReactNode[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    if (!text) return [];
    const fontFamily = marks.bold && marks.italic ? "Helvetica-BoldOblique" : marks.bold ? "Helvetica-Bold" : marks.italic ? "Helvetica-Oblique" : undefined;
    return [
      <Text key={key} style={{ ...(fontFamily ? { fontFamily } : {}), ...(marks.underline ? { textDecoration: "underline" } : {}) }}>
        {text}
      </Text>,
    ];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const element = node as HTMLElement;
  const tag = element.tagName.toLowerCase();
  if (tag === "br") return [<Text key={key}>{"\n"}</Text>];
  const next: Marks = {
    bold: marks.bold || tag === "strong" || tag === "b",
    italic: marks.italic || tag === "em" || tag === "i",
    underline: marks.underline || tag === "u",
  };
  return Array.from(element.childNodes).flatMap((child, index) => runs(child, `${key}.${index}`, next));
}

/** Turns the editor's HTML into PDF blocks: headings, paragraphs, lists and tables. */
function blocks(html: string): ReactNode[] {
  if (typeof window === "undefined") return [];
  const root = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html").body.firstElementChild;
  if (!root) return [];
  const out: ReactNode[] = [];
  Array.from(root.children).forEach((element, index) => {
    const tag = element.tagName.toLowerCase();
    const key = `b${index}`;
    if (tag === "h1" || tag === "h2") out.push(<Text key={key} style={s.h2}>{runs(element, key)}</Text>);
    else if (tag === "h3" || tag === "h4") out.push(<Text key={key} style={s.h3}>{runs(element, key)}</Text>);
    else if (tag === "ol" || tag === "ul") {
      let number = 0;
      Array.from(element.children).forEach((item, itemIndex) => {
        const ordered = tag === "ol" && (item.getAttribute("data-list") ?? "ordered") === "ordered";
        if (ordered) number += 1;
        out.push(
          <View key={`${key}-${itemIndex}`} style={s.li} wrap={false}>
            <Text style={s.liMarker}>{ordered ? `${number}.` : "•"}</Text>
            <Text style={s.liBody}>{runs(item, `${key}-${itemIndex}`)}</Text>
          </View>,
        );
      });
    } else if (tag === "table") {
      const rows = Array.from(element.querySelectorAll("tr"));
      out.push(
        <View key={key} style={s.table}>
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} style={rowIndex === 0 ? [s.tr, s.thRow] : s.tr} wrap={false}>
              {Array.from(row.children).map((cell, cellIndex) => (
                <Text key={cellIndex} style={s.td}>
                  {runs(cell, `${key}-${rowIndex}-${cellIndex}`)}
                </Text>
              ))}
            </View>
          ))}
        </View>,
      );
    } else {
      const content = runs(element, key);
      out.push(<Text key={key} style={s.p}>{content.length ? content : " "}</Text>);
    }
  });
  return out;
}

export function DocumentPdf({ doc }: { doc: CompanyDocument }) {
  const meta = docTypeMeta(doc.doc_type);
  const company = doc.company;
  const clientName = company?.legal_name || company?.name || "Client";
  const logo = typeof window !== "undefined" ? `${window.location.origin}/logos/mutant-logo.png` : "https://www.creamcrm.io/logos/mutant-logo.png";
  const reference = docReference(doc);

  return (
    <Document title={`${reference} ${meta.title}`} author="Mutant Media FZC">
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={logo} style={s.logo} />
            <Text style={s.headerMuted}>
              {MUTANT.name}  |  TRN: {MUTANT.trn}
            </Text>
            {MUTANT.address.map((line) => (
              <Text key={line} style={s.headerLine}>
                {line}
              </Text>
            ))}
            <Text style={s.headerLine}>{MUTANT.phone}</Text>
            <Text style={s.headerLine}>{MUTANT.website}</Text>
          </View>
          <View>
            <Text style={s.title}>{meta.title.toUpperCase()}</Text>
            <Text style={s.reference}>{reference}</Text>
          </View>
        </View>

        <View style={s.row}>
          <View style={s.col}>
            <Text style={s.label}>Between</Text>
            <Text style={[s.value, s.strong]}>{MUTANT_PARTY.name}</Text>
            <Text style={s.value}>{MUTANT_PARTY.address}</Text>
            <Text style={s.value}>{MUTANT_PARTY.phone}</Text>
            <Text style={s.value}>{MUTANT_PARTY.website}</Text>
          </View>
          <View style={s.col}>
            <Text style={s.label}>And</Text>
            <Text style={[s.value, s.strong]}>{clientName}</Text>
            {clientPartyLines(company).map((line) => (
              <Text key={line} style={s.value}>
                {line}
              </Text>
            ))}
          </View>
        </View>

        <View style={s.projectBar}>
          <Text>
            <Text style={s.strong}>{doc.project_names?.length > 1 ? "Projects: " : "Project: "}</Text>
            {projectNames(doc) || "Not set"}
            <Text style={s.strong}>{"     "}Date: </Text>
            {formatDocDate(documentDate(doc))}
          </Text>
          {contractPeriod(doc) ? (
            <Text style={{ marginTop: 3 }}>
              <Text style={s.strong}>Contract period: </Text>
              {contractPeriod(doc)}
            </Text>
          ) : null}
        </View>

        {blocks(doc.content)}

        <View style={s.signatures} wrap={false}>
          <View style={s.sigCol}>
            <Text style={s.label}>For {MUTANT.name}</Text>
            <View style={s.sigBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              {doc.mutant_signature ? <Image src={doc.mutant_signature} style={s.sigImage} /> : null}
            </View>
            <Text style={[s.value, s.strong]}>{doc.mutant_signatory_name}</Text>
            {doc.mutant_signatory_title ? <Text style={s.value}>{doc.mutant_signatory_title}</Text> : null}
            <Text style={s.value}>Date: {formatDocDate(documentDate(doc))}</Text>
          </View>
          <View style={s.sigCol}>
            <Text style={s.label}>For {clientName}</Text>
            <View style={s.sigBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              {doc.client_signature ? <Image src={doc.client_signature} style={s.sigImage} /> : null}
            </View>
            <Text style={[s.value, s.strong]}>{doc.client_signatory_name}</Text>
            {doc.client_signatory_title ? <Text style={s.value}>{doc.client_signatory_title}</Text> : null}
            <Text style={s.value}>Date: {doc.client_signed_at ? formatDocDate(doc.client_signed_at) : "Awaiting signature"}</Text>
          </View>
        </View>

        <View style={s.footer} fixed>
          <Text>
            {reference} · {meta.title}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function DocumentPdfViewer({ doc }: { doc: CompanyDocument }) {
  return (
    <PDFViewer width="100%" height="100%" style={{ border: "none" }}>
      <DocumentPdf doc={doc} />
    </PDFViewer>
  );
}

export function DocumentPdfDownload({ doc, className, label = "Download as PDF" }: { doc: CompanyDocument; className?: string; label?: string }) {
  return (
    <PDFDownloadLink document={<DocumentPdf doc={doc} />} fileName={`${docReference(doc)} ${docTypeMeta(doc.doc_type).title}.pdf`} className={className}>
      {({ loading }) => (loading ? "Preparing PDF..." : label)}
    </PDFDownloadLink>
  );
}
