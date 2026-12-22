"use client";

import { useState, useEffect } from "react";
import { supabaseClient } from "@/lib/supabaseClient";
import type { InvoiceSettings } from "./InvoiceManagement";

type Props = {
  settings: InvoiceSettings | null;
  onClose: () => void;
  onSaved: () => void;
};

export default function InvoiceSettingsModal({ settings, onClose, onSaved }: Props) {
  const [companyName, setCompanyName] = useState(settings?.company_name || "");
  const [companyLogoUrl, setCompanyLogoUrl] = useState(settings?.company_logo_url || "");
  const [companyAddress, setCompanyAddress] = useState(settings?.company_address || "");
  const [companyPhone, setCompanyPhone] = useState(settings?.company_phone || "");
  const [companyEmail, setCompanyEmail] = useState(settings?.company_email || "");
  const [bankName, setBankName] = useState(settings?.bank_name || "");
  const [bankAccountNumber, setBankAccountNumber] = useState(settings?.bank_account_number || "");
  const [bankIban, setBankIban] = useState(settings?.bank_iban || "");
  const [invoicePrefix, setInvoicePrefix] = useState(settings?.invoice_prefix || "INV");
  const [quotePrefix, setQuotePrefix] = useState(settings?.quote_prefix || "QUO");
  const [currency, setCurrency] = useState(settings?.currency || "AED");
  const [taxRate, setTaxRate] = useState(settings?.tax_rate || 5);
  // PDF Layout Settings
  const [pdfPagePadding, setPdfPagePadding] = useState(settings?.pdf_page_padding ?? 40);
  const [pdfFontSize, setPdfFontSize] = useState(settings?.pdf_font_size ?? 10);
  const [pdfHeaderMargin, setPdfHeaderMargin] = useState(settings?.pdf_header_margin ?? 24);
  const [pdfFooterMargin, setPdfFooterMargin] = useState(settings?.pdf_footer_margin ?? 30);
  const [pdfLineSpacing, setPdfLineSpacing] = useState(settings?.pdf_line_spacing ?? 1.5);
  const [pdfLogoSize, setPdfLogoSize] = useState<"small" | "medium" | "large">(settings?.pdf_logo_size ?? "medium");
  const [pdfHeaderStyle, setPdfHeaderStyle] = useState<"compact" | "standard" | "detailed">(settings?.pdf_header_style ?? "detailed");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    try {
      setSaving(true);
      const { data: authData } = await supabaseClient.auth.getUser();
      if (!authData?.user) return;

      const settingsData = {
        user_id: authData.user.id,
        company_name: companyName || null,
        company_logo_url: companyLogoUrl || null,
        company_address: companyAddress || null,
        company_phone: companyPhone || null,
        company_email: companyEmail || null,
        bank_name: bankName || null,
        bank_account_number: bankAccountNumber || null,
        bank_iban: bankIban || null,
        invoice_prefix: invoicePrefix,
        quote_prefix: quotePrefix,
        currency,
        tax_rate: taxRate,
        // PDF Layout Settings
        pdf_page_padding: pdfPagePadding,
        pdf_font_size: pdfFontSize,
        pdf_header_margin: pdfHeaderMargin,
        pdf_footer_margin: pdfFooterMargin,
        pdf_line_spacing: pdfLineSpacing,
        pdf_logo_size: pdfLogoSize,
        pdf_header_style: pdfHeaderStyle,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabaseClient
        .from("invoice_settings")
        .upsert(settingsData, { onConflict: "user_id" });

      if (error) throw error;
      onSaved();
      onClose();
    } catch (err) {
      console.error("Failed to save settings:", err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-brand-olive-tint px-6 py-5">
          <h3 className="text-xl font-semibold text-slate-900">Invoice settings</h3>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-white/60">×</button>
        </div>

        <div className="p-6 space-y-6">
          <div>
            <h4 className="mb-3 text-base font-semibold text-slate-900">Company details</h4>
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Company name</label>
                <input type="text" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Logo URL</label>
                <input type="text" value={companyLogoUrl} onChange={(e) => setCompanyLogoUrl(e.target.value)} placeholder="https://..." className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Address</label>
                <textarea value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none py-2" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Phone</label>
                  <input type="text" value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Email</label>
                  <input type="email" value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
              </div>
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-base font-semibold text-slate-900">Bank details</h4>
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Bank name</label>
                <input type="text" value={bankName} onChange={(e) => setBankName(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Account number</label>
                  <input type="text" value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">IBAN</label>
                  <input type="text" value={bankIban} onChange={(e) => setBankIban(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
              </div>
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-base font-semibold text-slate-900">Defaults</h4>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Invoice prefix</label>
                <input type="text" value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Quote prefix</label>
                <input type="text" value={quotePrefix} onChange={(e) => setQuotePrefix(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Currency</label>
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none">
                  <option value="AED">AED</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Tax Rate (%)</label>
                <input type="number" value={taxRate} onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              </div>
            </div>
          </div>

          {/* PDF Layout Settings */}
          <div>
            <h4 className="mb-3 text-base font-semibold text-slate-900">PDF layout settings</h4>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Page Padding (px)</label>
                  <input type="number" min="20" max="80" value={pdfPagePadding} onChange={(e) => setPdfPagePadding(parseInt(e.target.value) || 40)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Base Font Size (pt)</label>
                  <input type="number" min="8" max="14" value={pdfFontSize} onChange={(e) => setPdfFontSize(parseInt(e.target.value) || 10)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Header Margin Bottom (px)</label>
                  <input type="number" min="10" max="50" value={pdfHeaderMargin} onChange={(e) => setPdfHeaderMargin(parseInt(e.target.value) || 24)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Footer Margin Top (px)</label>
                  <input type="number" min="20" max="60" value={pdfFooterMargin} onChange={(e) => setPdfFooterMargin(parseInt(e.target.value) || 30)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Logo size</label>
                <div className="flex gap-2">
                  {(["small", "medium", "large"] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setPdfLogoSize(size)}
                      className={`flex-1 rounded-lg border px-3 py-2 text-[12px] font-medium capitalize transition-colors ${
                        pdfLogoSize === size
                          ? "border-violet-500 bg-violet-50 text-violet-700"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Header style</label>
                <div className="flex gap-2">
                  {(["compact", "standard", "detailed"] as const).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setPdfHeaderStyle(style)}
                      className={`flex-1 rounded-lg border px-3 py-2 text-[12px] font-medium capitalize transition-colors ${
                        pdfHeaderStyle === style
                          ? "border-violet-500 bg-violet-50 text-violet-700"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  {pdfHeaderStyle === "compact" && "Minimal header with just company name and TRN"}
                  {pdfHeaderStyle === "standard" && "Balanced header with logo, company info and TRN"}
                  {pdfHeaderStyle === "detailed" && "Full header with logo, TRN, bank details and contact info"}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-slate-200 bg-white px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">Cancel</button>
          <button type="button" onClick={handleSave} disabled={saving} className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {saving ? "Saving..." : "Save settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
