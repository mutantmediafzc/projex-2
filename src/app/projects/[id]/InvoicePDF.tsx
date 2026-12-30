"use client";

import { Document, Page, Text, View, StyleSheet, PDFViewer, Image } from "@react-pdf/renderer";
import type { Invoice, InvoiceSettings } from "./InvoiceManagement";
import { pdfMoney } from "@/lib/pdfMoney";
import { richBlocks } from "@/lib/richText";
import { MUTANT_BANK } from "@/lib/mutantBank";

const MUTANT = {
  name: "Mutant Media Fzc.",
  trn: "104081933400003",
  // Office address for header
  officeAddress1: "Office 303, O2 Tower",
  officeAddress2: "Business District 14,",
  officeAddress3: "JVC, Dubai, UAE",
  phone: "+971 4 433 2156",
  website: "www.mutant.ae",
  email: "finance@mutant.ae",
  // Bank details for payment section (shared with the portal and the shared invoice link)
  ...MUTANT_BANK,
  logoUrl: "https://www.creamcrm.io/logos/mutant-logo.png",
};

// Brand palette (cream background, olive accent) matching the Mutant quote template
const C = {
  page: "#F5EDE1",
  panel: "#E9DFCC",
  rule: "#D9CEBB",
  accent: "#6B6F3A",
  ink: "#2B2118",
  body: "#3D342A",
  muted: "#8A8274",
  noteBg: "#EFE3C8",
  noteBorder: "#A88B4A",
  noteText: "#5C4A22",
};

// Logo size mapping
const LOGO_SIZES = {
  small: { width: 60, height: 40 },
  medium: { width: 80, height: 50 },
  large: { width: 100, height: 60 },
};

// Function to create dynamic styles based on settings
function createStyles(settings?: InvoiceSettings | null, isQuote = false) {
  // For quotes, use compact single-page settings
  const padding = isQuote ? 30 : (settings?.pdf_page_padding ?? 40);
  const fontSize = isQuote ? 9 : (settings?.pdf_font_size ?? 10);
  const headerMargin = isQuote ? 12 : (settings?.pdf_header_margin ?? 24);
  const footerMargin = isQuote ? 10 : (settings?.pdf_footer_margin ?? 30);
  const logoSize = isQuote ? LOGO_SIZES.small : LOGO_SIZES[settings?.pdf_logo_size ?? "medium"];
  const headerStyle = settings?.pdf_header_style ?? "detailed";

  return StyleSheet.create({
    page: {
      padding,
      fontSize,
      fontFamily: "Helvetica",
      backgroundColor: C.page,
      color: C.body,
      // For quotes, ensure content fits on single page
      ...(isQuote && {
        minHeight: "100%",
        maxHeight: "100%",
      }),
    },
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      marginBottom: headerMargin,
      paddingBottom: isQuote ? 10 : 16,
      borderBottomWidth: 2,
      borderBottomColor: C.accent,
    },
    headerLeft: { flexDirection: "column", alignItems: "flex-start", gap: 8 },
    headerTextBlock: { flexDirection: "column", alignItems: "flex-start" },
    headerCompanyName: { fontSize: isQuote ? 9 : 10, color: C.muted, marginBottom: 6 },
    headerTrn: { fontSize: 9, color: C.muted, marginBottom: 6 },
    headerLine: { fontSize: isQuote ? 8 : 9, color: C.body, marginBottom: 2 },
    headerLogo: { width: 115, height: 24, objectFit: "contain", marginBottom: 4 },
    logo: { width: logoSize.width, height: logoSize.height, objectFit: "contain" },
    companyInfo: { textAlign: "right" },
    companyName: { fontSize: 16, fontWeight: "bold", marginBottom: 4 },
    title: { fontSize: isQuote ? 20 : 24, fontWeight: "bold", marginBottom: isQuote ? 12 : 20, color: C.accent },
    row: { flexDirection: "row", justifyContent: "space-between", marginBottom: isQuote ? 12 : 20 },
    col: { width: "48%" },
    label: { fontSize: isQuote ? 7 : 8, color: C.muted, marginBottom: 2, textTransform: "uppercase" },
    value: { fontSize, color: C.ink },
    table: { marginTop: isQuote ? 12 : 8 },
    tableHeader: { flexDirection: "row", backgroundColor: C.panel, paddingVertical: isQuote ? 7 : 9, paddingHorizontal: 8, borderRadius: 4 },
    tableHeaderCell: { fontFamily: "Helvetica-Bold", color: C.body, fontSize },
    tableRow: { flexDirection: "row", paddingVertical: isQuote ? 7 : 8, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: C.rule },
    tableCell: { color: C.body, fontSize, lineHeight: 1.35 },
    // Keep the numeric columns compact so Description uses the available space.
    descCol: { width: "54%" },
    qtyCol: { width: "8%", textAlign: "right" },
    priceCol: { width: "19%", textAlign: "right" },
    amountCol: { width: "19%", textAlign: "right" },
    totals: { marginTop: isQuote ? 12 : 12, alignItems: "flex-end" },
    totalRow: { flexDirection: "row", width: isQuote ? 160 : 200, justifyContent: "space-between", paddingVertical: isQuote ? 2 : 4 },
    totalLabel: { color: C.muted, fontSize },
    totalValue: { fontFamily: "Helvetica-Bold", color: C.ink, fontSize },
    grandTotal: { flexDirection: "row", width: isQuote ? 160 : 200, justifyContent: "space-between", paddingVertical: isQuote ? 6 : 8, borderTopWidth: 2, borderTopColor: C.accent, marginTop: isQuote ? 4 : 6 },
    grandTotalLabel: { fontSize: isQuote ? 11 : 12, fontFamily: "Helvetica-Bold", color: C.ink },
    grandTotalValue: { fontSize: isQuote ? 11 : 12, fontFamily: "Helvetica-Bold", color: C.accent },
    breakdownSection: { marginTop: 20 },
    sectionTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", color: C.accent, marginBottom: 8, textTransform: "uppercase" },
    breakdownInvoiceCol: { width: "19%" },
    breakdownDescCol: { width: "31%" },
    breakdownAmountCol: { width: "18%", textAlign: "right" },
    breakdownDateCol: { width: "20%", textAlign: "right" },
    breakdownStatusCol: { width: "12%", textAlign: "right" },
    footer: { marginTop: footerMargin, paddingTop: isQuote ? 10 : 16, borderTopWidth: 1, borderTopColor: C.rule },
    bankTitle: { fontSize: isQuote ? 9 : 10, fontFamily: "Helvetica-Bold", marginBottom: isQuote ? 5 : 7, color: C.ink },
    bankRow: { fontSize: isQuote ? 7 : 9, color: C.body, marginBottom: 3 },
    bankLabel: { fontFamily: "Helvetica-Bold", color: C.ink },
    paymentNote: { marginTop: isQuote ? 6 : 10, padding: isQuote ? 6 : 10, backgroundColor: C.noteBg, borderRadius: 4, borderLeftWidth: 3, borderLeftColor: C.noteBorder },
    paymentNoteText: { fontSize: isQuote ? 7 : 9, color: C.noteText, lineHeight: 1.5 },
    notes: { marginTop: isQuote ? 10 : 14, padding: isQuote ? 8 : 10, backgroundColor: C.panel, borderRadius: 6 },
    notesTitle: { fontSize: isQuote ? 8 : 9, fontFamily: "Helvetica-Bold", marginBottom: isQuote ? 3 : 5, color: C.ink },
    notesText: { fontSize: isQuote ? 7 : 9, color: C.body, lineHeight: 1.45 },
    // Quote-specific compressed styles
    quoteCompactHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
    quoteHeaderLeft: { flexDirection: "column", alignItems: "flex-start", gap: 6 },
    quoteHeaderRight: { alignItems: "flex-end" },
  });
}

function formatMoney(amount: number, currency = "AED") {
  return pdfMoney(amount, currency, 2);
}

function formatDate(date: string | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function InvoiceDocument({ invoice, settings }: { invoice: Invoice; settings?: InvoiceSettings | null }) {
  const items = invoice.items || [];
  const paymentBreakdowns = invoice.payment_breakdowns || [];
  const totalPaid = (invoice.is_payment_breakdown_invoice ? [] : paymentBreakdowns)
    .filter((breakdown) => breakdown.status === "paid")
    .reduce((sum, breakdown) => sum + Number(breakdown.amount), 0);
  const finalAmount = Math.max(0, invoice.total - totalPaid);
  const isQuote = invoice.invoice_type === "quote";
  const styles = createStyles(settings, isQuote);
  const headerStyle = settings?.pdf_header_style ?? "detailed";

  // Determine what to show in header based on header style
  const showBankDetails = headerStyle === "detailed";
  const logoSrc = typeof window !== "undefined" ? `${window.location.origin}/logos/mutant-logo.png` : MUTANT.logoUrl;
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header — Logo on top, text left-aligned */}
        <View style={styles.header}>
          <View style={isQuote ? styles.quoteHeaderLeft : styles.headerLeft}>
            <View style={styles.headerTextBlock}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={logoSrc} style={styles.headerLogo} />
              <Text style={styles.headerCompanyName}>{MUTANT.name}  |  TRN: {MUTANT.trn}</Text>
              {showBankDetails && (
                <>
                  <Text style={styles.headerLine}>{MUTANT.officeAddress1}</Text>
                  <Text style={styles.headerLine}>{MUTANT.officeAddress2}</Text>
                  <Text style={styles.headerLine}>{MUTANT.officeAddress3}</Text>
                  <Text style={styles.headerLine}>{MUTANT.phone}</Text>
                  <Text style={styles.headerLine}>{MUTANT.website}</Text>
                  <Text style={styles.headerLine}>{MUTANT.email}</Text>
                </>
              )}
            </View>
          </View>
          <View style={isQuote ? styles.quoteHeaderRight : { alignItems: "flex-end" }}>
            <Text style={{ fontSize: isQuote ? 24 : 26, fontFamily: "Helvetica-Bold", color: C.accent }}>
              {isQuote ? "QUOTE" : "TAX INVOICE"}
            </Text>
            <Text style={{ fontSize: 16, fontFamily: "Helvetica-Bold", marginTop: 6, color: C.ink }}>{invoice.invoice_number}</Text>
          </View>
        </View>

        {/* Invoice Details & Client */}
        <View style={styles.row}>
          <View style={styles.col}>
            <Text style={styles.label}>{isQuote ? "Quote" : "Invoice"} Number</Text>
            <Text style={styles.value}>{invoice.invoice_number}</Text>
            <Text style={[styles.label, { marginTop: 8 }]}>Issue Date</Text>
            <Text style={styles.value}>{formatDate(invoice.issue_date)}</Text>
            {invoice.due_date && (
              <>
                <Text style={[styles.label, { marginTop: 8 }]}>{isQuote ? "Valid Until" : "Due Date"}</Text>
                <Text style={styles.value}>{formatDate(invoice.due_date)}</Text>
              </>
            )}
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Bill To</Text>
            <Text style={[styles.value, { fontFamily: "Helvetica-Bold" }]}>{invoice.client_name}</Text>
            {invoice.contact_name && <Text style={styles.value}>Attn: {invoice.contact_name}</Text>}
            {invoice.client_trn && <Text style={styles.value}>TRN: {invoice.client_trn}</Text>}
            {invoice.client_address && <Text style={styles.value}>{invoice.client_address}</Text>}
            {invoice.client_email && <Text style={styles.value}>{invoice.client_email}</Text>}
            {invoice.client_phone && <Text style={styles.value}>{invoice.client_phone}</Text>}
          </View>
        </View>

        {/* Items Table */}
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeaderCell, invoice.is_payment_breakdown_invoice ? { width: "100%" } : styles.descCol]}>Description</Text>
            {!invoice.is_payment_breakdown_invoice && (
              <>
                <Text style={[styles.tableHeaderCell, styles.qtyCol]}>Qty</Text>
                <Text style={[styles.tableHeaderCell, styles.priceCol]}>Price</Text>
                <Text style={[styles.tableHeaderCell, styles.amountCol]}>Amount</Text>
              </>
            )}
          </View>
          {items.map((item, index) => (
            <View key={index} style={styles.tableRow}>
              <View style={invoice.is_payment_breakdown_invoice ? { width: "100%" } : styles.descCol}>
                {richBlocks(item.description).map((block, b) => (
                  <View key={b} style={{ flexDirection: "row" }}>
                    {block.kind !== "p" && <Text style={[styles.tableCell, { width: 12 }]}>{block.kind === "bullet" ? "•" : `${block.n}.`}</Text>}
                    <Text style={[styles.tableCell, { flex: 1 }]}>
                      {block.runs.length
                        ? block.runs.map((run, r) => (
                            <Text key={r} style={{ fontFamily: run.bold ? (run.italic ? "Helvetica-BoldOblique" : "Helvetica-Bold") : run.italic ? "Helvetica-Oblique" : "Helvetica", textDecoration: run.underline ? "underline" : "none" }}>
                              {run.text}
                            </Text>
                          ))
                        : " "}
                    </Text>
                  </View>
                ))}
                {item.tax_rate != null && <Text style={styles.tableCell}>VAT: {item.tax_rate}%</Text>}
              </View>
              {!invoice.is_payment_breakdown_invoice && (
                <>
                  <Text style={[styles.tableCell, styles.qtyCol]}>{item.quantity}</Text>
                  <Text style={[styles.tableCell, styles.priceCol]}>{formatMoney(item.unit_price, invoice.currency)}</Text>
                  <Text style={[styles.tableCell, styles.amountCol]}>{formatMoney(item.amount, invoice.currency)}</Text>
                </>
              )}
            </View>
          ))}
        </View>

        {paymentBreakdowns.length > 0 && (
          <View style={styles.breakdownSection} wrap={false}>
            <Text style={styles.sectionTitle}>Payment Schedule</Text>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderCell, styles.breakdownInvoiceCol]}>#</Text>
              <Text style={[styles.tableHeaderCell, styles.breakdownDescCol]}>Description</Text>
              <Text style={[styles.tableHeaderCell, styles.breakdownAmountCol]}>Amount</Text>
              <Text style={[styles.tableHeaderCell, styles.breakdownDateCol]}>Due Date</Text>
              <Text style={[styles.tableHeaderCell, styles.breakdownStatusCol]}>Status</Text>
            </View>
            {paymentBreakdowns.map((breakdown, index) => (
              <View key={breakdown.id} style={styles.tableRow}>
                <Text style={[styles.tableCell, styles.breakdownInvoiceCol]}>{index + 1}</Text>
                <Text style={[styles.tableCell, styles.breakdownDescCol]}>{breakdown.description}</Text>
                <Text style={[styles.tableCell, styles.breakdownAmountCol]}>{formatMoney(Number(breakdown.amount), invoice.currency)}</Text>
                <Text style={[styles.tableCell, styles.breakdownDateCol]}>{formatDate(breakdown.due_date)}</Text>
                <Text style={[styles.tableCell, styles.breakdownStatusCol]}>{breakdown.status.charAt(0).toUpperCase() + breakdown.status.slice(1)}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Totals */}
        <View style={styles.totals} wrap={false}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Subtotal</Text>
            <Text style={styles.totalValue}>{formatMoney(invoice.subtotal, invoice.currency)}</Text>
          </View>
          {invoice.discount_amount > 0 && (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Discount</Text>
              <Text style={styles.totalValue}>-{formatMoney(invoice.discount_amount, invoice.currency)}</Text>
            </View>
          )}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>{items.some((item) => item.tax_rate != null) ? "VAT (per item)" : `Tax (${invoice.tax_rate}%)`}</Text>
            <Text style={styles.totalValue}>{formatMoney(invoice.tax_amount, invoice.currency)}</Text>
          </View>
          {totalPaid > 0 ? (
            <>
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>{formatMoney(invoice.total, invoice.currency)}</Text>
              </View>
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total Paid</Text>
                <Text style={styles.totalValue}>-{formatMoney(totalPaid, invoice.currency)}</Text>
              </View>
              <View style={styles.grandTotal}>
                <Text style={styles.grandTotalLabel}>Final Amount</Text>
                <Text style={styles.grandTotalValue}>{formatMoney(finalAmount, invoice.currency)}</Text>
              </View>
            </>
          ) : (
            <View style={styles.grandTotal}>
              <Text style={styles.grandTotalLabel}>Total</Text>
              <Text style={styles.grandTotalValue}>{formatMoney(invoice.total, invoice.currency)}</Text>
            </View>
          )}
        </View>

        {/* Notes */}
        {invoice.notes && (
          <View style={styles.notes}>
            <Text style={styles.notesTitle}>Notes</Text>
            <Text style={styles.notesText}>{invoice.notes}</Text>
          </View>
        )}

        {/* Bank Details — always shown */}
        <View style={styles.footer}>
          <Text style={styles.bankTitle}>Payment Details</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Company: </Text>{MUTANT.name}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Bank: </Text>{MUTANT.bank}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Address: </Text>{MUTANT.bankAddress}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Account #: </Text>{MUTANT.account}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>IBAN: </Text>{MUTANT.iban}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Swift Code: </Text>{MUTANT.swift}</Text>

          {/* Invoice-only payment reference note */}
          {!isQuote && (
            <View style={styles.paymentNote} wrap={false}>
              <Text style={styles.paymentNoteText}>
                Please include the INVOICE NUMBER as a reference when making your payment so we can track and confirm. Note that bank transfer charges should be borne by the client.
              </Text>
            </View>
          )}
        </View>
      </Page>
    </Document>
  );
}

export function InvoicePDFViewer({ invoice, settings }: { invoice: Invoice; settings?: InvoiceSettings | null }) {
  return (
    <PDFViewer width="100%" height="100%" style={{ border: "none" }}>
      <InvoiceDocument invoice={invoice} settings={settings} />
    </PDFViewer>
  );
}

export default InvoiceDocument;
