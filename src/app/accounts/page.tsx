"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseClient } from "@/lib/supabaseClient";
import RequireAdmin from "@/components/RequireAdmin";

type AccountClient = {
  id: string;
  company_id: string | null;
  client_name: string;
  industry: string | null;
  avatar_url: string | null;
  client_type: string | null;
  client_category: string | null;
  client_since: string | null;
  end_date: string | null;
  services_signed: string[];
  contract_type: string | null;
  invoice_due_day: string | null;
  retainer_fee: number;
  service_based_fee: number;
  adhoc_fee: number;
  currency: string;
  created_at: string | null;
};

type Company = {
  id: string;
  name: string;
  industry: string | null;
};

type Project = {
  id: string;
  name: string;
  company_id: string;
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatCurrency(amount: number, currency: string = "AED"): string {
  return new Intl.NumberFormat("en-AE", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount) + " " + currency;
}

function formatContractType(type: string | null): string {
  if (!type) return "—";
  const map: Record<string, string> = {
    service_based: "Service-Based",
    "3_month": "3-Month Contract",
    "6_month": "6-Month Contract",
    "12_month": "12-Month Contract",
    project_based: "Project-Based",
  };
  return map[type] || type;
}

export default function AccountsPage() {
  const [clients, setClients] = useState<AccountClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    loadClients();
  }, []);

  async function loadClients() {
    try {
      setLoading(true);
      setError(null);

      const { data, error: loadError } = await supabaseClient
        .from("account_clients")
        .select("*")
        .order("created_at", { ascending: false });

      if (loadError) {
        setError(loadError.message);
        setClients([]);
      } else {
        setClients((data || []).map((c) => ({
          ...c,
          services_signed: Array.isArray(c.services_signed) ? c.services_signed : [],
          retainer_fee: Number(c.retainer_fee) || 0,
          service_based_fee: Number(c.service_based_fee) || 0,
          adhoc_fee: Number(c.adhoc_fee) || 0,
        })));
      }
    } catch {
      setError("Failed to load clients.");
      setClients([]);
    } finally {
      setLoading(false);
    }
  }

  const { filteredClients, totalFees } = useMemo(() => {
    let result = clients;

    if (categoryFilter) {
      result = result.filter((c) => c.client_category === categoryFilter);
    }

    const term = search.trim().toLowerCase();
    if (term) {
      result = result.filter((c) => {
        const hay = [c.client_name, c.industry, c.client_type, c.contract_type]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(term);
      });
    }

    const total = result.reduce((sum, c) => sum + c.retainer_fee + c.service_based_fee + c.adhoc_fee, 0);

    return {
      filteredClients: result,
      totalFees: total,
    };
  }, [clients, search, categoryFilter]);

  function handleClientCreated(client: AccountClient) {
    setClients((prev) => [client, ...prev]);
    setShowForm(false);
  }

  return (
    <RequireAdmin>
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Accounts</h1>
          <p className="mt-1 text-sm text-slate-500">Client contracts, services signed and monthly fees.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className={showForm
            ? "rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            : "rounded-full bg-brand-brown px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90"}
        >
          {showForm ? "Cancel" : "+ New client"}
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Clients</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{clients.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {clients.filter((c) => c.client_category === "active_retainer").length} retainers • {clients.filter((c) => c.client_category === "project_based").length} project based
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Paying clients</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">{clients.filter((c) => c.retainer_fee + c.service_based_fee > 0).length}</p>
          <p className="mt-0.5 text-xs text-slate-500">With a monthly fee set</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Monthly fees</p>
          <p className="mt-1 text-xl font-semibold text-brand-olive">{formatCurrency(clients.reduce((sum, c) => sum + c.retainer_fee + c.service_based_fee, 0))}</p>
          <p className="mt-0.5 text-xs text-slate-500">Retainer and service fees</p>
        </div>
      </div>

      {/* New Client Form */}
      {showForm && <NewClientForm onCreated={handleClientCreated} onCancel={() => setShowForm(false)} />}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search clients, industries or contracts"
          className="h-9 w-full rounded-full border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none sm:w-72"
        />
        <div className="flex flex-wrap gap-1.5">
          {([["", "All"], ["active_retainer", "Retainers"], ["project_based", "Project based"]] as const).map(([value, label]) => (
            <button
              key={value || "all"}
              type="button"
              onClick={() => setCategoryFilter(value)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${categoryFilter === value ? "border-brand-olive bg-brand-olive text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-slate-500">{filteredClients.length} of {clients.length} clients</span>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500">Loading clients...</div>
      ) : error ? (
        <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
      ) : filteredClients.length === 0 ? (
        <div className="flex h-40 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white text-center">
          <p className="text-sm font-semibold text-slate-800">No clients found</p>
          <p className="mt-1 text-xs text-slate-500">{search || categoryFilter ? "Try another search or filter." : "Use + New client to add the first one."}</p>
        </div>
      ) : (
        <ClientTable clients={filteredClients} totalFees={totalFees} />
      )}
    </div>
    </RequireAdmin>
  );
}

const CONTRACT_BADGE = "inline-flex whitespace-nowrap rounded-full bg-brand-olive-tint px-2 py-0.5 text-[11px] font-semibold text-brand-olive";

function ClientTable({ clients, totalFees }: { clients: AccountClient[]; totalFees: number }) {
  // Only show columns that hold something for at least one client.
  const has = {
    industry: clients.some((c) => c.industry),
    services: clients.some((c) => c.services_signed.length > 0),
    contract: clients.some((c) => c.contract_type),
    since: clients.some((c) => c.client_since),
    end: clients.some((c) => c.end_date),
    due: clients.some((c) => c.invoice_due_day),
  };
  const sorted = [...clients].sort((a, b) => a.client_name.localeCompare(b.client_name));
  const columns = 2 + Object.values(has).filter(Boolean).length;

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Client</th>
            {has.industry && <th className="px-3 py-3 font-semibold">Industry</th>}
            {has.services && <th className="px-3 py-3 font-semibold">Services</th>}
            {has.contract && <th className="px-3 py-3 font-semibold">Contract</th>}
            {has.since && <th className="px-3 py-3 font-semibold">Since</th>}
            {has.end && <th className="px-3 py-3 font-semibold">Ends</th>}
            {has.due && <th className="px-3 py-3 font-semibold">Invoice due</th>}
            <th className="px-4 py-3 text-right font-semibold">Monthly fee</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sorted.map((client) => {
            const totalFee = client.retainer_fee + client.service_based_fee + client.adhoc_fee;
            return (
              <tr key={client.id} className="group hover:bg-slate-50/60">
                <td className="px-4 py-2.5">
                  <Link href={`/accounts/${client.id}`} className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-olive-tint text-xs font-semibold text-brand-olive">
                      {client.avatar_url ? <img src={client.avatar_url} alt="" className="h-full w-full object-cover" /> : client.client_name.charAt(0).toUpperCase()}
                    </span>
                    <span className="font-medium text-slate-900 group-hover:text-brand-olive">{client.client_name}</span>
                  </Link>
                </td>
                {has.industry && <td className="px-3 py-2.5 text-slate-600">{client.industry || "—"}</td>}
                {has.services && (
                  <td className="max-w-[220px] truncate px-3 py-2.5">
                    {client.services_signed.length > 0 ? (
                      <span className="text-slate-600">
                        {client.services_signed.slice(0, 2).join(", ")}
                        {client.services_signed.length > 2 && <span className="text-slate-400"> +{client.services_signed.length - 2}</span>}
                      </span>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                )}
                {has.contract && <td className="px-3 py-2.5">{client.contract_type ? <span className={CONTRACT_BADGE}>{formatContractType(client.contract_type)}</span> : <span className="text-slate-400">—</span>}</td>}
                {has.since && <td className="px-3 py-2.5 text-slate-600">{formatDate(client.client_since)}</td>}
                {has.end && <td className="px-3 py-2.5 text-slate-600">{formatDate(client.end_date)}</td>}
                {has.due && <td className="px-3 py-2.5 text-slate-600">{client.invoice_due_day || "—"}</td>}
                <td className={`px-4 py-2.5 text-right font-semibold ${totalFee > 0 ? "text-slate-900" : "text-slate-400"}`}>
                  {totalFee > 0 ? formatCurrency(totalFee, client.currency) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-200 bg-slate-50">
            <td colSpan={columns - 1} className="px-4 py-3 text-xs font-semibold text-slate-500">Total monthly fees</td>
            <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatCurrency(totalFees)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function NewClientForm({
  onCreated,
  onCancel,
}: {
  onCreated: (client: AccountClient) => void;
  onCancel: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [services, setServices] = useState<string[]>([]);
  const [serviceInput, setServiceInput] = useState("");
  
  // Company selection
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
  const [companySearch, setCompanySearch] = useState("");
  
  // Project association
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [showNewProjectForm, setShowNewProjectForm] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);

  useEffect(() => {
    loadCompanies();
  }, []);

  useEffect(() => {
    if (selectedCompanyId) {
      loadProjects(selectedCompanyId);
    } else {
      setProjects([]);
      setSelectedProjectIds([]);
    }
  }, [selectedCompanyId]);

  async function loadCompanies() {
    const { data } = await supabaseClient
      .from("companies")
      .select("id, name, industry")
      .order("name");
    setCompanies(data || []);
  }

  async function loadProjects(companyId: string) {
    const { data } = await supabaseClient
      .from("projects")
      .select("id, name, company_id")
      .eq("company_id", companyId)
      .order("name");
    setProjects(data || []);
  }

  async function handleCreateProject() {
    if (!newProjectName.trim() || !selectedCompanyId) return;
    setCreatingProject(true);
    try {
      const { data, error } = await supabaseClient
        .from("projects")
        .insert({ name: newProjectName.trim(), company_id: selectedCompanyId })
        .select("id, name, company_id")
        .single();
      if (data) {
        setProjects((prev) => [...prev, data]);
        setSelectedProjectIds((prev) => [...prev, data.id]);
        setNewProjectName("");
        setShowNewProjectForm(false);
      }
    } catch (err) {
      console.error("Failed to create project:", err);
    } finally {
      setCreatingProject(false);
    }
  }

  function toggleProject(projectId: string) {
    setSelectedProjectIds((prev) =>
      prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId]
    );
  }

  const serviceOptions = [
    "CRM Development",
    "Hubspot Management",
    "Website Maintenance",
    "Social Media Management",
    "SEO Services",
    "CDN Services",
    "Email Marketing",
    "Content Creation",
    "Branding",
    "UI/UX Design",
  ];

  function addService(service: string) {
    if (service && !services.includes(service)) {
      setServices([...services, service]);
    }
    setServiceInput("");
  }

  function removeService(service: string) {
    setServices(services.filter((s) => s !== service));
  }

  const selectedCompany = companies.find((c) => c.id === selectedCompanyId);
  const filteredCompanies = companies.filter((c) =>
    c.name.toLowerCase().includes(companySearch.toLowerCase())
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    if (!selectedCompanyId) {
      setError("Please select a company.");
      return;
    }

    const clientName = selectedCompany?.name || "";

    setLoading(true);
    setError(null);

    try {
      const payload = {
        company_id: selectedCompanyId,
        client_name: clientName,
        industry: selectedCompany?.industry || (formData.get("industry") as string)?.trim() || null,
        client_type: (formData.get("client_type") as string) || null,
        client_category: (formData.get("client_category") as string) || "active_retainer",
        client_since: (formData.get("client_since") as string) || null,
        end_date: (formData.get("end_date") as string) || null,
        services_signed: services,
        contract_type: (formData.get("contract_type") as string) || null,
        invoice_due_day: (formData.get("invoice_due_day") as string)?.trim() || null,
        retainer_fee: parseFloat((formData.get("retainer_fee") as string) || "0") || 0,
        service_based_fee: parseFloat((formData.get("service_based_fee") as string) || "0") || 0,
        adhoc_fee: 0,
        currency: "AED",
      };

      const { data, error: insertError } = await supabaseClient
        .from("account_clients")
        .insert(payload)
        .select("*")
        .single();

      if (insertError || !data) {
        setError(insertError?.message || "Failed to create client.");
        setLoading(false);
        return;
      }

      // Create project associations
      if (selectedProjectIds.length > 0) {
        await supabaseClient.from("account_client_projects").insert(
          selectedProjectIds.map((projectId) => ({
            account_client_id: data.id,
            project_id: projectId,
          }))
        );
      }

      onCreated({
        ...data,
        services_signed: Array.isArray(data.services_signed) ? data.services_signed : [],
        retainer_fee: Number(data.retainer_fee) || 0,
        service_based_fee: Number(data.service_based_fee) || 0,
        adhoc_fee: Number(data.adhoc_fee) || 0,
      });
    } catch {
      setError("Failed to create client.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-5"
    >

      <div className="space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">New client</h2>
          <p className="text-xs text-slate-500">Choose the company, then fill in the contract and fees.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Company Selection */}
          <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Select Company *
            </label>
            <div className="relative">
              <input
                type="text"
                value={selectedCompany ? selectedCompany.name : companySearch}
                onChange={(e) => {
                  setCompanySearch(e.target.value);
                  setSelectedCompanyId("");
                }}
                placeholder="Search for a company..."
                className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
              />
              {!selectedCompanyId && companySearch && filteredCompanies.length > 0 && (
                <div className="absolute z-10 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg max-h-48 overflow-y-auto">
                  {filteredCompanies.slice(0, 10).map((company) => (
                    <button
                      key={company.id}
                      type="button"
                      onClick={() => {
                        setSelectedCompanyId(company.id);
                        setCompanySearch("");
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-slate-900 hover:bg-brand-olive-tint"
                    >
                      <span className="font-medium">{company.name}</span>
                      {company.industry && (
                        <span className="text-[10px] rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{company.industry}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {selectedCompany && (
              <div className="flex items-center gap-2 mt-2">
                <span className="inline-flex items-center gap-2 rounded-full bg-brand-olive-tint px-3 py-1.5 text-xs font-semibold text-brand-olive">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3 21h18" />
                    <path d="M5 21V7l8-4v18" />
                    <path d="M19 21V11l-6-4" />
                  </svg>
                  {selectedCompany.name}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCompanyId("");
                      setCompanySearch("");
                    }}
                    className="ml-1 text-brand-olive hover:opacity-70"
                  >
                    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M18 6 6 18" />
                      <path d="m6 6 12 12" />
                    </svg>
                  </button>
                </span>
                {selectedCompany.industry && (
                  <span className="text-[11px] text-slate-500">Industry: {selectedCompany.industry}</span>
                )}
              </div>
            )}
          </div>

          {/* Project Association */}
          {selectedCompanyId && (
            <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-semibold text-slate-900">
                  Associate Projects (Optional)
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewProjectForm(!showNewProjectForm)}
                  className="flex items-center gap-1 text-xs font-semibold text-brand-olive hover:underline"
                >
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                  Create New Project
                </button>
              </div>
              
              {showNewProjectForm && (
                <div className="flex gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <input
                    type="text"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="New project name..."
                    className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCreateProject}
                    disabled={creatingProject || !newProjectName.trim()}
                    className="rounded-full bg-brand-olive px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {creatingProject ? "Creating..." : "Create"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewProjectForm(false)}
                    className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {projects.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {projects.map((project) => (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => toggleProject(project.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium border transition-all ${
                        selectedProjectIds.includes(project.id)
                          ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      {selectedProjectIds.includes(project.id) && (
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                      {project.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-slate-400">No projects found for this company. Create one above.</p>
              )}
              
              {selectedProjectIds.length > 0 && (
                <p className="text-xs font-medium text-brand-olive">
                  {selectedProjectIds.length} project(s) will be associated
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Client Type
            </label>
            <select
              name="client_type"
              className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            >
              <option value="">Select type</option>
              <option value="high_maintenance">High Maintenance</option>
              <option value="mid_maintenance">Mid Maintenance</option>
              <option value="low_maintenance">Low Maintenance</option>
              <option value="standard">Standard</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Client Category
            </label>
            <select
              name="client_category"
              className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            >
              <option value="active_retainer">Active Retainer</option>
              <option value="project_based">Project Based</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Client Since
            </label>
            <input
              name="client_since"
              type="date"
              className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              End Date
            </label>
            <input
              name="end_date"
              type="date"
              className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Contract Type
            </label>
            <select
              name="contract_type"
              className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            >
              <option value="">Select contract</option>
              <option value="service_based">Service-Based</option>
              <option value="3_month">3-Month Contract</option>
              <option value="6_month">6-Month Contract</option>
              <option value="12_month">12-Month Contract</option>
              <option value="project_based">Project-Based</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Invoice Due Every
            </label>
            <input
              name="invoice_due_day"
              type="text"
              placeholder="e.g., 1st, 15th, 30th"
              className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Retainer Fee (AED)
            </label>
            <input
              name="retainer_fee"
              type="number"
              step="0.01"
              placeholder="0.00"
              className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Service-Based Fee (AED)
            </label>
            <input
              name="service_based_fee"
              type="number"
              step="0.01"
              placeholder="0.00"
              className="block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none"
            />
          </div>

          {/* Services Multi-select */}
          <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
            <label className="block text-sm font-semibold text-slate-900">
              Services Signed
            </label>
            <div className="flex flex-wrap gap-2 mb-2">
              {services.map((service) => (
                <span
                  key={service}
                  className="inline-flex items-center gap-1 rounded-full bg-brand-olive-tint px-3 py-1 text-xs font-semibold text-brand-olive"
                >
                  {service}
                  <button
                    type="button"
                    onClick={() => removeService(service)}
                    className="ml-1 text-brand-olive hover:opacity-70"
                  >
                    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M18 6 6 18" />
                      <path d="m6 6 12 12" />
                    </svg>
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <select
                value={serviceInput}
                onChange={(e) => setServiceInput(e.target.value)}
                className="h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-brand-olive focus:outline-none"
              >
                <option value="">Select a service...</option>
                {serviceOptions
                  .filter((s) => !services.includes(s))
                  .map((service) => (
                    <option key={service} value={service}>
                      {service}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => addService(serviceInput)}
                disabled={!serviceInput}
                className="inline-flex h-11 items-center gap-1 rounded-full bg-brand-olive px-4 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 5v14" />
                  <path d="M5 12h14" />
                </svg>
                Add
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-full bg-brand-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Creating...
              </>
            ) : (
              <>
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 5v14" />
                  <path d="M5 12h14" />
                </svg>
                Create Client
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
