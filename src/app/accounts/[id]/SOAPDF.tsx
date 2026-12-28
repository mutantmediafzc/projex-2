"use client";

import { useRef, useState } from "react";
import { Document, Font, Image, Page, pdf, PDFViewer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { pdfMoney } from "@/lib/pdfMoney";
import { dubaiDate } from "@/lib/dubaiDate";

export type AccountCompanyForPDF = {
  name: string;
  legal_name: string | null;
  website: string | null;
  street_address: string | null;
  postal_code: string | null;
  trn: string | null;
  town: string | null;
  country: string | null;
};

export type AccountSOAPDFInvoice = {
  id: string;
  issue_date: string;
  due_date?: string | null;
  invoice_number: string;
  project_name: string;
  total: number;
  currency: string;
};

export type AccountSOAPDFPayment = {
  invoice_id: string;
  amount: number;
  payment_date?: string | null;
};

// Same identity, palette and layout as Mutant's invoices (src/app/projects/[id]/InvoicePDF.tsx).
const MUTANT = {
  name: "Mutant Media Fzc.",
  trn: "104081933400003",
  officeAddress1: "Office 303, O2 Tower",
  officeAddress2: "Business District 14,",
  officeAddress3: "JVC, Dubai, UAE",
  phone: "+971 4 433 2156",
  website: "www.mutant.ae",
  email: "finance@mutant.ae",
  bank: "Mashreq Bank",
  bankAddress: "Al Ghurair City, 339-C, AGC, Al Riqqa Street, Dubai, UAE",
  account: "019100924426",
  iban: "AE320330000019100924426",
  swift: "BOMLAEAD",
};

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
  overdue: "#9F1239",
};

// Wrap whole words only: no "Social Me-dia" breaks in narrow columns.
Font.registerHyphenationCallback((word) => [word]);

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 10, fontFamily: "Helvetica", backgroundColor: C.page, color: C.body },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, paddingBottom: 16, borderBottomWidth: 2, borderBottomColor: C.accent },
  headerLogo: { width: 115, height: 24, objectFit: "contain", marginBottom: 4 },
  headerCompanyName: { fontSize: 10, color: C.muted, marginBottom: 6 },
  headerLine: { fontSize: 9, color: C.body, marginBottom: 2 },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 20 },
  col: { width: "48%" },
  label: { fontSize: 8, color: C.muted, marginBottom: 2, textTransform: "uppercase" },
  value: { fontSize: 10, color: C.ink },
  tableHeader: { flexDirection: "row", alignItems: "flex-end", backgroundColor: C.panel, paddingVertical: 9, paddingHorizontal: 8, borderRadius: 4 },
  tableHeaderCell: { fontFamily: "Helvetica-Bold", color: C.body, fontSize: 8, paddingRight: 6 },
  tableRow: { flexDirection: "row", paddingVertical: 10, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: C.rule },
  tableCell: { color: C.body, fontSize: 8, lineHeight: 1.45, paddingRight: 6 },
  dateCol: { width: "10.5%" },
  invoiceCol: { width: "14.5%" },
  descCol: { width: "17%" },
  dueCol: { width: "10.5%" },
  paidOnCol: { width: "10.5%" },
  amountCol: { width: "12.5%", textAlign: "right" },
  paidCol: { width: "12.5%", textAlign: "right" },
  balanceCol: { width: "12%", textAlign: "right", paddingRight: 0 },
  totals: { marginTop: 12, alignItems: "flex-end" },
  totalRow: { flexDirection: "row", width: 220, justifyContent: "space-between", paddingVertical: 4 },
  totalLabel: { color: C.muted, fontSize: 10 },
  totalValue: { fontFamily: "Helvetica-Bold", color: C.ink, fontSize: 10 },
  grandTotal: { flexDirection: "row", width: 220, justifyContent: "space-between", paddingVertical: 8, borderTopWidth: 2, borderTopColor: C.accent, marginTop: 6 },
  grandTotalLabel: { fontSize: 12, fontFamily: "Helvetica-Bold", color: C.ink },
  grandTotalValue: { fontSize: 12, fontFamily: "Helvetica-Bold", color: C.accent },
  footer: { marginTop: 30, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.rule },
  bankTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", marginBottom: 7, color: C.ink },
  bankRow: { fontSize: 9, color: C.body, marginBottom: 3 },
  bankLabel: { fontFamily: "Helvetica-Bold", color: C.ink },
  paymentNote: { marginTop: 10, padding: 10, backgroundColor: C.noteBg, borderRadius: 4, borderLeftWidth: 3, borderLeftColor: C.noteBorder },
  paymentNoteText: { fontSize: 9, color: C.noteText, lineHeight: 1.5 },
});

function formatMoney(amount: number, currency = "AED") {
  return pdfMoney(amount, currency, 2);
}

function formatDate(value: string | Date | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function extractTrn(company: AccountCompanyForPDF | null) {
  if (company?.trn) return company.trn.replace(/^trn\s*:\s*/i, "");
  const embeddedTrn = [company?.street_address, company?.postal_code, company?.town, company?.country]
    .find((part) => part?.match(/trn\s*:\s*([^\s]+)/i))
    ?.match(/trn\s*:\s*([^\s]+)/i)?.[1];
  return embeddedTrn || null;
}

export function SOADocument({
  clientName,
  company,
  invoices,
  payments,
  accountBalance,
  generatedAt,
  period,
}: {
  clientName: string;
  company: AccountCompanyForPDF | null;
  invoices: AccountSOAPDFInvoice[];
  payments: AccountSOAPDFPayment[];
  accountBalance: number;
  generatedAt: Date;
  period?: string;
}) {
  const paidByInvoice = payments.reduce<Record<string, number>>((totals, payment) => {
    totals[payment.invoice_id] = (totals[payment.invoice_id] || 0) + payment.amount;
    return totals;
  }, {});
  // Date of the latest payment against each invoice.
  const paidOnByInvoice = payments.reduce<Record<string, string>>((dates, payment) => {
    const day = payment.payment_date?.slice(0, 10);
    if (day && (!dates[payment.invoice_id] || day > dates[payment.invoice_id])) dates[payment.invoice_id] = day;
    return dates;
  }, {});
  const companyName = company?.legal_name || company?.name || clientName;
  const address = company
    ? [company.street_address, company.postal_code, company.town, company.country].filter((part): part is string => Boolean(part && !/trn\s*:/i.test(part) && !/^0+$/.test(part.trim())))
    : [];
  const companyTrn = extractTrn(company);
  const series = invoices.find((invoice) => invoice.invoice_number.match(/^INV-([^-\s]+)-/))?.invoice_number.match(/^INV-([^-\s]+)-/)?.[1];
  const statementSeries = series?.endsWith("MM") ? series : `${series || generatedAt.getFullYear().toString().slice(-2)}MM`;
  const statementNumber = `SOA-${statementSeries}-${String(invoices.length).padStart(3, "0")}`;
  const logoSrc = typeof window === "undefined" ? "https://www.creamcrm.io/logos/mutant-logo.png" : `${window.location.origin}/logos/mutant-logo.png`;
  const currency = invoices[0]?.currency ?? "AED";
  const today = dubaiDate(generatedAt);
  const rows = invoices.map((invoice) => {
    const paid = Math.min(invoice.total, paidByInvoice[invoice.id] || 0);
    return { invoice, paid, balance: Math.max(0, invoice.total - paid) };
  });
  const totalAmount = rows.reduce((sum, row) => sum + row.invoice.total, 0);
  const totalPaid = rows.reduce((sum, row) => sum + row.paid, 0);
  // Balance Due is what is due today or earlier (Dubai date); later due dates show as Not Yet Due.
  const notYetDue = rows.reduce((sum, row) => sum + (row.invoice.due_date && row.invoice.due_date.slice(0, 10) > today ? row.balance : 0), 0);
  const pastDue = Math.max(0, accountBalance - notYetDue);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={logoSrc} style={styles.headerLogo} />
            <Text style={styles.headerCompanyName}>{MUTANT.name}  |  TRN: {MUTANT.trn}</Text>
            <Text style={styles.headerLine}>{MUTANT.officeAddress1}</Text>
            <Text style={styles.headerLine}>{MUTANT.officeAddress2}</Text>
            <Text style={styles.headerLine}>{MUTANT.officeAddress3}</Text>
            <Text style={styles.headerLine}>{MUTANT.phone}</Text>
            <Text style={styles.headerLine}>{MUTANT.website}</Text>
            <Text style={styles.headerLine}>{MUTANT.email}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ fontSize: 22, fontFamily: "Helvetica-Bold", color: C.accent }}>STATEMENT OF ACCOUNT</Text>
            <Text style={{ fontSize: 16, fontFamily: "Helvetica-Bold", marginTop: 6, color: C.ink }}>{statementNumber}</Text>
          </View>
        </View>

        <View style={styles.row}>
          <View style={styles.col}>
            <Text style={styles.label}>Statement Number</Text>
            <Text style={styles.value}>{statementNumber}</Text>
            <Text style={[styles.label, { marginTop: 8 }]}>Statement Date</Text>
            <Text style={styles.value}>{formatDate(generatedAt)}</Text>
            <Text style={[styles.label, { marginTop: 8 }]}>Period</Text>
            <Text style={styles.value}>{period || "All dates"}</Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Bill To</Text>
            <Text style={[styles.value, { fontFamily: "Helvetica-Bold" }]}>{companyName}</Text>
            {companyTrn && <Text style={styles.value}>TRN: {companyTrn}</Text>}
            {address.length > 0 && <Text style={styles.value}>{address.join(", ")}</Text>}
          </View>
        </View>

        <View>
          <View style={styles.tableHeader} fixed>
            <Text style={[styles.tableHeaderCell, styles.dateCol]}>Date</Text>
            <Text style={[styles.tableHeaderCell, styles.invoiceCol]}>Invoice #</Text>
            <Text style={[styles.tableHeaderCell, styles.descCol]}>Description</Text>
            <Text style={[styles.tableHeaderCell, styles.dueCol]}>Due Date</Text>
            <Text style={[styles.tableHeaderCell, styles.paidOnCol]}>Paid On</Text>
            <Text style={[styles.tableHeaderCell, styles.amountCol]}>Amount</Text>
            <Text style={[styles.tableHeaderCell, styles.paidCol]}>Paid</Text>
            <Text style={[styles.tableHeaderCell, styles.balanceCol]}>Balance</Text>
          </View>
          {rows.map(({ invoice, paid, balance }) => {
            const overdue = balance > 0 && invoice.due_date && invoice.due_date.slice(0, 10) <= today;
            return (
              <View key={invoice.id} style={styles.tableRow} wrap={false}>
                <Text style={[styles.tableCell, styles.dateCol]}>{formatDate(invoice.issue_date)}</Text>
                <Text style={[styles.tableCell, styles.invoiceCol]}>{invoice.invoice_number}</Text>
                <Text style={[styles.tableCell, styles.descCol]}>{invoice.project_name}</Text>
                <Text style={[styles.tableCell, styles.dueCol, overdue ? { color: C.overdue, fontFamily: "Helvetica-Bold" } : {}]}>{formatDate(invoice.due_date)}</Text>
                <Text style={[styles.tableCell, styles.paidOnCol]}>{paidOnByInvoice[invoice.id] ? formatDate(paidOnByInvoice[invoice.id]) : "-"}</Text>
                <Text style={[styles.tableCell, styles.amountCol]}>{formatMoney(invoice.total, invoice.currency)}</Text>
                <Text style={[styles.tableCell, styles.paidCol]}>{formatMoney(paid, invoice.currency)}</Text>
                <Text style={[styles.tableCell, styles.balanceCol, { fontFamily: "Helvetica-Bold", color: balance > 0 ? C.ink : C.accent }]}>{balance > 0 ? formatMoney(balance, invoice.currency) : "Paid"}</Text>
              </View>
            );
          })}
        </View>

        <View style={styles.totals} wrap={false}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Invoiced</Text>
            <Text style={styles.totalValue}>{formatMoney(totalAmount, currency)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Paid</Text>
            <Text style={styles.totalValue}>-{formatMoney(totalPaid, currency)}</Text>
          </View>
          {notYetDue > 0 && (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Not Yet Due</Text>
              <Text style={styles.totalValue}>{formatMoney(notYetDue, currency)}</Text>
            </View>
          )}
          <View style={styles.grandTotal}>
            <Text style={styles.grandTotalLabel}>Balance Due</Text>
            <Text style={styles.grandTotalValue}>{formatMoney(pastDue, currency)}</Text>
          </View>
        </View>

        <View style={styles.footer} wrap={false}>
          <Text style={styles.bankTitle}>Payment Details</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Company: </Text>{MUTANT.name}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Bank: </Text>{MUTANT.bank}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Address: </Text>{MUTANT.bankAddress}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Account #: </Text>{MUTANT.account}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>IBAN: </Text>{MUTANT.iban}</Text>
          <Text style={styles.bankRow}><Text style={styles.bankLabel}>Swift Code: </Text>{MUTANT.swift}</Text>
          <View style={styles.paymentNote}>
            <Text style={styles.paymentNoteText}>
              Please include the INVOICE NUMBER as a reference when making your payment so we can track and confirm. Note that bank transfer charges should be borne by the client. For any questions about this statement, contact {MUTANT.email}.
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

/** The statement shown in the browser's PDF viewer, like an invoice preview. */
export function SOAPDFViewer(props: { clientName: string; company: AccountCompanyForPDF | null; invoices: AccountSOAPDFInvoice[]; payments: AccountSOAPDFPayment[]; accountBalance: number; period?: string }) {
  const [generatedAt] = useState(() => new Date());
  return (
    <PDFViewer width="100%" height="100%" style={{ border: "none" }}>
      <SOADocument {...props} generatedAt={generatedAt} />
    </PDFViewer>
  );
}

export function AccountSOAPDFDownload({
  clientName,
  company,
  invoices,
  payments,
  accountBalance,
  period,
  disabled = false,
}: {
  clientName: string;
  company: AccountCompanyForPDF | null;
  invoices: AccountSOAPDFInvoice[];
  payments: AccountSOAPDFPayment[];
  accountBalance: number;
  period?: string;
  disabled?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exporting = useRef(false);

  async function handleDownload() {
    if (disabled || exporting.current) return;
    exporting.current = true;
    setLoading(true);
    setError(null);
    let url: string | null = null;
    try {
      const generatedAt = new Date();
      const fileName = `SOA_${clientName.replace(/[^a-z0-9]+/gi, "_")}_${generatedAt.toISOString().slice(0, 10)}.pdf`;
      // A fresh renderer avoids reconciling invoice rows while the date range changes.
      const blob = await pdf(
        <SOADocument clientName={clientName} company={company} invoices={invoices} payments={payments} accountBalance={accountBalance} generatedAt={generatedAt} period={period} />,
      ).toBlob();
      url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error("Failed to export account PDF:", error);
      setError("Unable to export PDF. Please try again.");
    } finally {
      if (url) {
        const downloadUrl = url;
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      }
      exporting.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={handleDownload}
        disabled={disabled || loading}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <svg className="h-4 w-4 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
        {loading ? "Preparing PDF..." : "Export PDF"}
      </button>
      {error && <p role="alert" className="text-[12px] text-red-600">{error}</p>}
    </div>
  );
}
