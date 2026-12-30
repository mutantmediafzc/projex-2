"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";
import NavIcon, { type NavIconName } from "@/components/NavIcon";

type SearchResult = {
  id: string;
  type: "company" | "contact" | "project" | "quotation" | "invoice";
  title: string;
  subtitle: string;
  href: string;
};

export default function HeaderSearch() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Live search with debounce
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const query = value.trim();
    if (!query || query.length < 2) {
      setResults([]);
      setShowDropdown(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      const pattern = `%${query.toLowerCase()}%`;

      try {
        const [companiesRes, contactsRes, projectsRes, invoicesRes] = await Promise.all([
          supabaseClient
            .from("companies")
            .select("id, name, email")
            .ilike("name", pattern)
            .limit(3),
          supabaseClient
            .from("contacts")
            .select("id, first_name, last_name, email, company_id")
            .or(`first_name.ilike.${pattern},last_name.ilike.${pattern},email.ilike.${pattern}`)
            .limit(3),
          supabaseClient
            .from("projects")
            .select("id, name, status")
            .ilike("name", pattern)
            .limit(3),
          supabaseClient
            .from("invoices")
            .select("id, invoice_number, invoice_type, client_name, status, project_id")
            .or(`invoice_number.ilike.${pattern},client_name.ilike.${pattern}`)
            .limit(4),
        ]);

        const allResults: SearchResult[] = [];

        // Companies
        (companiesRes.data ?? []).forEach((c: any) => {
          allResults.push({
            id: c.id,
            type: "company",
            title: c.name,
            subtitle: c.email || "Company",
            href: `/companies/${c.id}`,
          });
        });

        // Contacts
        (contactsRes.data ?? []).forEach((c: any) => {
          allResults.push({
            id: c.id,
            type: "contact",
            title: `${c.first_name} ${c.last_name}`.trim(),
            subtitle: c.email || "Contact",
            href: c.company_id ? `/companies/${c.company_id}` : "/companies",
          });
        });

        // Projects
        (projectsRes.data ?? []).forEach((p: any) => {
          allResults.push({
            id: p.id,
            type: "project",
            title: p.name,
            subtitle: p.status || "Project",
            href: `/projects/${p.id}`,
          });
        });

        // Invoices & Quotations
        (invoicesRes.data ?? []).forEach((inv: any) => {
          const isQuote = inv.invoice_type === "quote";
          allResults.push({
            id: inv.id,
            type: isQuote ? "quotation" : "invoice",
            title: inv.invoice_number || (isQuote ? "Quotation" : "Invoice"),
            subtitle: `${inv.client_name || "Unknown"} • ${inv.status || "draft"}`,
            href: inv.project_id ? `/projects/${inv.project_id}` : "/financials",
          });
        });

        setResults(allResults);
        setShowDropdown(allResults.length > 0);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [value]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const query = value.trim();
    if (!query) return;
    setShowDropdown(false);
    router.push(`/search?q=${encodeURIComponent(query)}`);
  }

  const TYPE_ICON: Record<SearchResult["type"], NavIconName> = {
    company: "companies",
    contact: "people",
    project: "projects",
    quotation: "quote",
    invoice: "invoice",
  };

  // Cream palette only: olive, sand, gold and terracotta tints.
  const TYPE_BADGE: Record<SearchResult["type"], string> = {
    company: "bg-brand-olive-tint text-brand-brown",
    contact: "bg-brand-sand text-brand-brown",
    project: "bg-brand-cream text-brand-brown ring-1 ring-brand-hairline",
    quotation: "bg-brand-gold/20 text-brand-brown",
    invoice: "bg-brand-terracotta/15 text-brand-brown",
  };

  return (
    <div ref={containerRef} className="relative w-full z-[100]">
      <form onSubmit={handleSubmit} className="relative w-full group">
        <div className="relative flex h-10 items-center gap-2 rounded-full border border-[#ECEAE4] bg-[#F7F6F3] pl-3 pr-1.5 text-[12px] text-[#6B6A65] transition-colors focus-within:border-[#DCD9D2] focus-within:bg-white">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center text-[#8F8D87]">
            {loading ? (
              <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#ECEAE4] border-t-[#111111]" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="6" />
                <path d="m16 16 4 4" />
              </svg>
            )}
          </div>
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onFocus={() => results.length > 0 && setShowDropdown(true)}
            placeholder="Search people, companies, projects and invoices..."
            className="w-full border-0 bg-transparent text-[14px] text-[#111111] placeholder:text-[#9A9893] focus:outline-none"
          />
          <button
            type="submit"
            className="hidden sm:inline-flex h-7 items-center rounded-full bg-[#111111] px-3.5 text-[12px] font-medium text-white hover:opacity-90"
          >
            Search
          </button>
        </div>
      </form>

      {/* Live search dropdown */}
      {showDropdown && (
        <div className="absolute left-0 right-0 top-full z-[9999] mt-2 max-h-80 overflow-y-auto overflow-x-hidden rounded-[20px] border border-[#ECEAE4] bg-white shadow-[0_18px_48px_rgba(17,17,17,0.12)]">
          {results.map((result) => (
            <Link
              key={`${result.type}-${result.id}`}
              href={result.href}
              onClick={() => {
                setShowDropdown(false);
                setValue("");
              }}
              className="flex items-center gap-3 px-4 py-2.5 hover:bg-brand-cream border-b border-brand-hairline/60 last:border-b-0"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-olive-tint text-brand-olive">
                <NavIcon name={TYPE_ICON[result.type]} size={16} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">{result.title}</p>
                <p className="text-[10px] text-slate-500 truncate">{result.subtitle}</p>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-medium capitalize ${TYPE_BADGE[result.type]}`}>
                {result.type}
              </span>
            </Link>
          ))}
          <div className="px-4 py-2 border-t border-brand-hairline bg-brand-cream/60">
            <button
              type="button"
              onClick={handleSubmit}
              className="text-[10px] text-brand-olive hover:text-brand-brown font-medium"
            >
              View all results for "{value}" →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

