"use client";

import { useState, useEffect, useRef } from "react";
import { calculateInvoiceTotals } from "@/lib/invoiceTax";
import { supabaseClient } from "@/lib/supabaseClient";
import { notifyInvoiceCreated } from "@/lib/invoiceNotifyClient";
import type { InvoiceType, InvoiceSettings } from "./InvoiceManagement";
import { formatMoney as sharedFormatMoney } from "@/lib/money";

type Company = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  street_address: string | null;
  town: string | null;
  country: string | null;
};

type Contact = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  is_primary: boolean;
};

type PaymentBreakdownStatus = "pending" | "paid" | "due" | "cancelled";

type PaymentBreakdownForm = {
  description: string;
  amount: number;
  due_date: string;
  status: PaymentBreakdownStatus;
};

type Props = {
  projectId: string;
  projectName: string;
  clientName?: string;
  type: InvoiceType;
  settings: InvoiceSettings | null;
  onClose: () => void;
  onCreated: () => void;
};

export default function InvoiceCreateModal({ projectId, projectName, clientName, type, settings, onClose, onCreated }: Props) {
  // Company search
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companySearch, setCompanySearch] = useState("");
  const [showCompanyDropdown, setShowCompanyDropdown] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const companyRef = useRef<HTMLDivElement>(null);

  // Form state
  const [formClientName, setFormClientName] = useState(clientName || "");
  const [formContactName, setFormContactName] = useState("");
  const [companyContacts, setCompanyContacts] = useState<{ name: string; email: string | null; phone: string | null }[]>([]);
  const [formClientEmail, setFormClientEmail] = useState("");
  const [formClientPhone, setFormClientPhone] = useState("");
  const [formClientAddress, setFormClientAddress] = useState("");
  const [formIssueDate, setFormIssueDate] = useState(new Date().toISOString().split("T")[0]);
  const [formDueDate, setFormDueDate] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formItems, setFormItems] = useState<{ description: string; quantity: number; unit_price: number; tax_rate: number | null }[]>([{ description: "", quantity: 1, unit_price: 0, tax_rate: 5 }]);
  const formTaxRate = 5;
  const [formDiscount, setFormDiscount] = useState(0);
  const [formPaymentBreakdowns, setFormPaymentBreakdowns] = useState<PaymentBreakdownForm[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [aiContext, setAiContext] = useState("");
  const [generatingAi, setGeneratingAi] = useState<number | null>(null);

  // Load companies
  useEffect(() => {
    async function loadCompanies() {
      const { data } = await supabaseClient
        .from("companies")
        .select("id, name, email, phone, street_address, town, country")
        .order("name");
      if (data) setCompanies(data as Company[]);
    }
    loadCompanies();
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (companyRef.current && !companyRef.current.contains(e.target as Node)) {
        setShowCompanyDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Select company and auto-fill: company as client, primary contact as the person
  async function handleSelectCompany(company: Company) {
    setSelectedCompany(company);
    setFormClientName(company.name);
    setCompanySearch(company.name);
    setShowCompanyDropdown(false);

    const addressParts = [company.street_address, company.town, company.country].filter(Boolean);
    setFormClientAddress(addressParts.join(", "));

    const contacts = await loadCompanyContacts(company.id);
    const primary = contacts[0];
    setFormContactName(primary?.name ?? "");
    setFormClientEmail(primary?.email || company.email || "");
    setFormClientPhone(primary?.phone || company.phone || "");
  }

  // Contacts at the chosen company: picking one fills the contact name, email and phone.
  async function loadCompanyContacts(companyId: string) {
    const { data } = await supabaseClient
      .from("contacts")
      .select("first_name, last_name, email, phone, is_primary")
      .eq("company_id", companyId)
      .order("is_primary", { ascending: false });
    const list = ((data ?? []) as { first_name: string | null; last_name: string | null; email: string | null; phone: string | null }[])
      .map((contact) => ({ name: [contact.first_name, contact.last_name].filter(Boolean).join(" ").trim(), email: contact.email, phone: contact.phone }))
      .filter((contact) => contact.name);
    setCompanyContacts(list);
    return list;
  }

  function handleContactNameChange(value: string) {
    setFormContactName(value);
    const match = companyContacts.find((contact) => contact.name.toLowerCase() === value.trim().toLowerCase());
    if (match) {
      if (match.email) setFormClientEmail(match.email);
      if (match.phone) setFormClientPhone(match.phone);
    }
  }

  const filteredCompanies = companies.filter(c =>
    c.name.toLowerCase().includes(companySearch.toLowerCase())
  );

  // AI generation for line item description
  async function handleGenerateDescription(index: number) {
    if (!aiContext.trim()) return;
    setGeneratingAi(index);
    try {
      const response = await fetch("/api/ai/generate-description", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ context: aiContext, projectName, type }),
      });
      if (response.ok) {
        const { description } = await response.json();
        if (description) {
          updateItem(index, "description", description);
        }
      }
    } catch (err) {
      console.error("AI generation failed:", err);
    } finally {
      setGeneratingAi(null);
    }
  }

  const hasPerItemVat = formItems.some((item) => item.tax_rate !== null);
  const { subtotal, taxAmount, total } = calculateInvoiceTotals(formItems, formDiscount, formTaxRate);
  const formCurrency = settings?.currency || "AED";
  const paymentBreakdownTotal = formPaymentBreakdowns.reduce((sum, item) => sum + Math.max(0, item.amount), 0);
  const paidBreakdownTotal = formPaymentBreakdowns
    .filter((item) => item.status === "paid")
    .reduce((sum, item) => sum + Math.max(0, item.amount), 0);
  const paymentBalance = Math.max(0, total - paidBreakdownTotal);
  const paymentBreakdownError = paymentBreakdownTotal > total + 0.01
    ? `The payment schedule is more than the total by ${sharedFormatMoney(paymentBreakdownTotal - total, formCurrency, 2)}.`
    : null;

  function addItem() {
    setFormItems([...formItems, { description: "", quantity: 1, unit_price: 0, tax_rate: 5 }]);
  }

  function removeItem(index: number) {
    setFormItems(formItems.filter((_, i) => i !== index));
  }

  function updateItem(index: number, field: string, value: string | number) {
    const updated = [...formItems];
    updated[index] = { ...updated[index], [field]: value };
    setFormItems(updated);
  }

  function addPaymentBreakdown() {
    setFormPaymentBreakdowns((items) => [
      ...items,
      { description: "", amount: 0, due_date: "", status: "pending" },
    ]);
  }

  function removePaymentBreakdown(index: number) {
    setFormPaymentBreakdowns((items) => items.filter((_, itemIndex) => itemIndex !== index));
  }

  function updatePaymentBreakdown(index: number, field: keyof PaymentBreakdownForm, value: string | number) {
    setFormPaymentBreakdowns((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item));
  }

  async function handleSubmit() {
    if (!formClientName.trim()) return;
    if (paymentBreakdownError) {
      setFormError(paymentBreakdownError);
      return;
    }
    try {
      setSaving(true);
      setFormError(null);
      const { data: authData } = await supabaseClient.auth.getUser();
      if (!authData?.user) return;

      const prefix = type === "quote" ? (settings?.quote_prefix || "QUO") : (settings?.invoice_prefix || "INV");
      const invoiceNumber = `${prefix}-${Date.now().toString().slice(-6)}`;

      const { data: invoice, error } = await supabaseClient.from("invoices").insert({
        project_id: projectId,
        invoice_number: invoiceNumber,
        invoice_type: type,
        status: type === "invoice" ? "active" : "draft",
        client_name: formClientName,
        contact_name: formContactName.trim() || null,
        client_email: formClientEmail || null,
        client_phone: formClientPhone || null,
        client_address: formClientAddress || null,
        issue_date: formIssueDate,
        due_date: formDueDate || null,
        subtotal,
        tax_rate: formTaxRate,
        tax_amount: taxAmount,
        discount_amount: formDiscount,
        total,
        currency: formCurrency,
        notes: formNotes || null,
        company_name: settings?.company_name,
        company_logo_url: settings?.company_logo_url,
        company_address: settings?.company_address,
        company_phone: settings?.company_phone,
        company_email: settings?.company_email,
        bank_name: settings?.bank_name,
        bank_account_number: settings?.bank_account_number,
        bank_iban: settings?.bank_iban,
        created_by: authData.user.id,
      }).select().single();

      if (error) throw error;

      const itemsToInsert = formItems.filter(item => item.description.trim()).map((item, index) => ({
        invoice_id: invoice.id,
        description: item.description,
        quantity: item.quantity,
        unit_price: item.unit_price,
        amount: item.quantity * item.unit_price,
        tax_rate: item.tax_rate,
        sort_order: index,
      }));

      if (itemsToInsert.length > 0) {
        const { error: itemsError } = await supabaseClient.from("invoice_items").insert(itemsToInsert);
        if (itemsError) throw itemsError;
      }

      const breakdownsToInsert = formPaymentBreakdowns
        .filter((item) => item.amount > 0)
        .map((item, index) => ({
          invoice_id: invoice.id,
          description: item.description.trim() || "Payment installment",
          amount: Number(item.amount.toFixed(2)),
          due_date: item.due_date || null,
          status: item.status,
          sort_order: index,
        }));

      if (breakdownsToInsert.length > 0) {
        const { error: breakdownError } = await supabaseClient
          .from("invoice_payment_breakdowns")
          .insert(breakdownsToInsert);
        if (breakdownError) throw breakdownError;
      }

      void notifyInvoiceCreated(invoice.id);
      onCreated();
      onClose();
    } catch (err) {
      console.error("Failed to create invoice:", err);
      setFormError(err instanceof Error ? err.message : "Failed to create invoice.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4 py-6">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-brand-olive-tint px-6 py-5">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">New {type === "quote" ? "quote" : "invoice"}</h3>
            <p className="text-xs text-slate-500">Project: {projectName}</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-white/60">×</button>
        </div>

        <div className="p-6 space-y-6">
          <div>
            <h4 className="mb-3 text-base font-semibold text-slate-900">Client details</h4>
            <div className="space-y-4">
              {/* Company Search Dropdown */}
              <div ref={companyRef} className="relative">
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Company <span className="font-normal text-slate-500">(required)</span></label>
                <input
                  type="text"
                  value={companySearch}
                  onChange={(e) => { setCompanySearch(e.target.value); setShowCompanyDropdown(true); }}
                  onFocus={() => setShowCompanyDropdown(true)}
                  placeholder="Search companies..."
                  className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                />
                {showCompanyDropdown && filteredCompanies.length > 0 && (
                  <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
                    {filteredCompanies.map((company) => (
                      <button
                        key={company.id}
                        type="button"
                        onClick={() => handleSelectCompany(company)}
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-violet-50 transition-colors"
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-olive-tint text-[11px] font-semibold text-brand-olive">
                          {(company.name || "C")[0]}
                        </div>
                        <div>
                          <p className="text-[13px] font-medium text-slate-900">{company.name}</p>
                          {company.email && <p className="text-xs text-slate-500">{company.email}</p>}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

<div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Client name</label>
                  <input type="text" value={formClientName} readOnly tabIndex={-1} title="Comes from the company you choose above" className="h-11 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500 focus:outline-none" />
                  <p className="mt-1 text-xs text-slate-500">From the company above.</p>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Contact name</label>
                  <input
                    type="text"
                    list="invoice-company-contacts"
                    value={formContactName}
                    onChange={(e) => handleContactNameChange(e.target.value)}
                    placeholder="Person this is addressed to"
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                  />
                  <datalist id="invoice-company-contacts">
                    {companyContacts.map((contact) => <option key={contact.name} value={contact.name} />)}
                  </datalist>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Email</label>
                  <input type="email" value={formClientEmail} onChange={(e) => setFormClientEmail(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Phone</label>
                  <input type="text" value={formClientPhone} onChange={(e) => setFormClientPhone(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
                <div className="col-span-2">
                  <label className="mb-1.5 block text-sm font-semibold text-slate-900">Address</label>
                  <input type="text" value={formClientAddress} onChange={(e) => setFormClientAddress(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                </div>
              </div>
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-base font-semibold text-slate-900">Dates</h4>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">Issue date</label>
                <input type="date" value={formIssueDate} onChange={(e) => setFormIssueDate(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-900">{type === "quote" ? "Valid until" : "Due date"}</label>
                <input type="date" value={formDueDate} onChange={(e) => setFormDueDate(e.target.value)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-base font-semibold text-slate-900">Line items</h4>
              <button type="button" onClick={addItem} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-olive hover:underline">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14m-7-7h14" /></svg>
                Add item
              </button>
            </div>

            {/* AI Context Input */}
            <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 p-3">
              <div className="flex items-center gap-2 mb-2">
                <svg className="h-4 w-4 text-violet-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z" />
                </svg>
                <span className="text-[11px] font-semibold text-violet-700">AI description generator</span>
              </div>
              <textarea
                value={aiContext}
                onChange={(e) => setAiContext(e.target.value)}
                placeholder="Describe what this quote/invoice is for (e.g., 'Website redesign with 5 pages, SEO optimization, and mobile responsiveness')"
                rows={2}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none py-2"
              />
            </div>

            <div className="space-y-4">
              {formItems.map((item, index) => (
                <div key={index} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <input
                        type="checkbox"
                        checked={(item.tax_rate ?? formTaxRate) > 0}
                        onChange={(event) => updateItem(index, "tax_rate", event.target.checked ? 5 : 0)}
                        className="h-4 w-4 rounded border-slate-300 accent-brand-olive"
                      />
                      5% VAT
                    </label>
                    {formItems.length > 1 && (
                      <button type="button" onClick={() => removeItem(index)} aria-label={`Remove item ${index + 1}`} className="flex h-8 w-8 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-600 hover:bg-rose-50">×</button>
                    )}
                  </div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Description</label>
                  <textarea
                    placeholder="Item description..."
                    value={item.description}
                    onChange={(e) => updateItem(index, "description", e.target.value)}
                    rows={Math.min(14, Math.max(4, item.description.split("\n").length + 1))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none py-2 resize-y"
                  />
                  {aiContext.trim() && (
                    <button
                      type="button"
                      onClick={() => handleGenerateDescription(index)}
                      disabled={generatingAi === index}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-violet-100 px-3 py-1.5 text-[10px] font-semibold text-violet-700 hover:bg-violet-200 disabled:opacity-50"
                    >
                      {generatingAi === index ? (
                        <>
                          <div className="h-3 w-3 animate-spin rounded-full border-2 border-violet-300 border-t-violet-700" />
                          Generating...
                        </>
                      ) : (
                        <>
                          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z" />
                          </svg>
                          Generate with AI
                        </>
                      )}
                    </button>
                  )}
                  <div className="mt-3 grid grid-cols-[96px_160px_minmax(0,1fr)] items-end gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">Qty</label>
                      <input type="number" value={item.quantity} onChange={(e) => updateItem(index, "quantity", parseFloat(e.target.value) || 0)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none text-center" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">Price</label>
                      <input type="number" value={item.unit_price} onChange={(e) => updateItem(index, "unit_price", parseFloat(e.target.value) || 0)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none text-right" />
                    </div>
                    <div className="text-right">
                      <label className="mb-1 block text-xs font-semibold text-slate-600">Amount</label>
                      <p className="py-2 text-[14px] font-bold text-slate-900">{sharedFormatMoney(item.quantity * item.unit_price, formCurrency, 2)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <p className="text-xs text-slate-500">VAT is calculated per item. Uncheck 5% VAT to exempt an item. Discounts are shared proportionally.</p>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-900">Discount</label>
              <input type="number" value={formDiscount} onChange={(e) => setFormDiscount(parseFloat(e.target.value) || 0)} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-4 space-y-2">
            <div className="flex justify-between text-sm"><span className="text-slate-700">Subtotal</span><span className="font-semibold text-slate-900">{sharedFormatMoney(subtotal, formCurrency, 2)}</span></div>
            {formDiscount > 0 && <div className="flex justify-between text-sm"><span className="text-slate-700">Discount</span><span className="font-semibold text-red-600">-{sharedFormatMoney(formDiscount, formCurrency, 2)}</span></div>}
            <div className="flex justify-between text-sm"><span className="text-slate-700">{hasPerItemVat ? "VAT (per item)" : `Tax (${formTaxRate}%)`}</span><span className="font-semibold text-slate-900">{sharedFormatMoney(taxAmount, formCurrency, 2)}</span></div>
            <div className="flex justify-between text-[15px] font-bold border-t border-slate-200 pt-2"><span className="text-slate-900">Total</span><span className="text-slate-900">{sharedFormatMoney(total, formCurrency, 2)}</span></div>
          </div>

          {/* Payment schedule */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h4 className="text-base font-semibold text-slate-900">Payment schedule</h4>
                <p className="mt-1 text-xs text-slate-500">Split the total into instalments with due dates. Together they cannot exceed the total.</p>
              </div>
              <button type="button" onClick={addPaymentBreakdown} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-olive hover:underline">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14m-7-7h14" /></svg>
                Add payment
              </button>
            </div>

            {formPaymentBreakdowns.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center text-[12px] text-slate-500">No payment schedule yet. Use Add payment to split the total.</div>
            ) : (
              <div className="space-y-3">
                {formPaymentBreakdowns.map((item, index) => (
                  <div key={index} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_110px_140px_130px_auto] sm:items-end">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">Description</label>
                        <input type="text" value={item.description} onChange={(event) => updatePaymentBreakdown(index, "description", event.target.value)} placeholder="e.g. First installment" className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">Amount</label>
                        <input type="number" min="0" step="0.01" value={item.amount || ""} onChange={(event) => updatePaymentBreakdown(index, "amount", parseFloat(event.target.value) || 0)} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">Due date</label>
                        <input type="date" value={item.due_date} onChange={(event) => updatePaymentBreakdown(index, "due_date", event.target.value)} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none" />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">Status</label>
                        <select value={item.status} onChange={(event) => updatePaymentBreakdown(index, "status", event.target.value as PaymentBreakdownStatus)} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none">
                          <option value="pending">Pending</option>
                          <option value="paid">Paid</option>
                          <option value="due">Due</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </div>
                      <button type="button" onClick={() => removePaymentBreakdown(index)} aria-label={`Remove payment breakdown ${index + 1}`} className="mb-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-500 hover:bg-red-100">×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(paymentBreakdownError || formError) && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{paymentBreakdownError || formError}</p>}
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-600">Scheduled total</span><span className="font-semibold text-slate-900">{sharedFormatMoney(paymentBreakdownTotal, formCurrency, 2)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-600">Paid so far</span><span className="font-semibold text-violet-600">{sharedFormatMoney(paidBreakdownTotal, formCurrency, 2)}</span></div>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-[14px] font-bold"><span className="text-slate-900">Balance</span><span className={paymentBalance > 0.01 ? "text-amber-700" : "text-emerald-700"}>{sharedFormatMoney(paymentBalance, formCurrency, 2)}</span></div>
              {paidBreakdownTotal > 0 && <p className="text-xs text-slate-500">Balance counts the instalments marked as paid.</p>}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-900">Notes</label>
            <textarea value={formNotes} onChange={(e) => setFormNotes(e.target.value)} rows={3} className="w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none py-2" />
          </div>
        </div>

        <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-slate-200 bg-white px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">Cancel</button>
          <button type="button" onClick={handleSubmit} disabled={saving || !formClientName.trim() || Boolean(paymentBreakdownError)} className="rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {saving ? "Creating..." : `Create ${type === "quote" ? "quote" : "invoice"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
