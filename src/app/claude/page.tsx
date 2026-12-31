"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";
import { SKILL_SERVICES, serviceLabel, skillGroup } from "@/lib/claudeSkillGroups";

type SkillOption = { command: string; name: string; description: string; service?: string | null };

type Turn = { role: "user" | "assistant"; content: string; steps?: string[]; error?: boolean };

const STORAGE_KEY = "cream-claude-conversation";

const STARTERS_ALL = [
  "Which deals are assigned to me, and what stage is each at?",
  "What tasks do I have this week?",
  "Which projects are due in the next 30 days?",
];

const STARTERS_ADMIN = [
  "Which quotations are still in draft, and for how much?",
  "Who owes us money right now, and how much is overdue?",
  "Give me a summary of Julian's Barbershop: people, projects and invoices.",
];

function readConversation(): Turn[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as Turn[]) : [];
  } catch {
    return [];
  }
}

export default function ClaudePage() {
  const { role } = useUserRole();
  const [turns, setTurns] = useState<Turn[]>(() => (typeof window === "undefined" ? [] : readConversation()));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [skills, setSkills] = useState<SkillOption[]>([]);
  const [canManageSkills, setCanManageSkills] = useState(false);
  const [pick, setPick] = useState(0);
  const [skillSearch, setSkillSearch] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabaseClient.auth.getSession();
      const response = await fetch("/api/claude/skills", { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } }).catch(() => null);
      if (!alive || !response?.ok) return;
      const payload = (await response.json()) as { skills?: (SkillOption & { enabled?: boolean })[]; canManage?: boolean };
      setSkills((payload.skills ?? []).filter((skill) => skill.enabled !== false));
      setCanManageSkills(!!payload.canManage);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Typing "/" at the start shows the skills; the list narrows as you type the command.
  const slash = input.match(/^\/([a-z0-9-]*)$/i);
  const matches = slash ? skills.filter((skill) => skill.command.startsWith(slash[1].toLowerCase())) : [];

  function chooseSkill(skill: SkillOption) {
    setInput(`/${skill.command} `);
    setPick(0);
    inputRef.current?.focus();
  }
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(turns.filter((turn) => !turn.error)));
    } catch {
      // The conversation still works without storage.
    }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  function updateLast(update: (turn: Turn) => Turn) {
    setTurns((previous) => {
      const next = [...previous];
      next[next.length - 1] = update(next[next.length - 1]);
      return next;
    });
  }

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    const history: Turn[] = [...turns.filter((turn) => !turn.error), { role: "user", content: text }];
    setTurns([...history, { role: "assistant", content: "", steps: [] }]);
    setInput("");
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { data } = await supabaseClient.auth.getSession();
      const response = await fetch("/api/claude", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ messages: history.map(({ role: turnRole, content }) => ({ role: turnRole, content })) }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        updateLast((turn) => ({ ...turn, content: payload.error || "Claude could not answer. Try again.", error: true }));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let round = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as { type: string; delta?: string; label?: string; message?: string };
          if (event.type === "text" && event.delta) {
            round += event.delta;
            const current = round;
            updateLast((turn) => ({ ...turn, content: current }));
          } else if (event.type === "tool" && event.label) {
            const label = event.label;
            updateLast((turn) => ({ ...turn, steps: [...new Set([...(turn.steps ?? []), label])] }));
          } else if (event.type === "break") {
            // Text written before a lookup is just narration; the answer follows.
            round = "";
            updateLast((turn) => ({ ...turn, content: "" }));
          } else if (event.type === "error") {
            const message = event.message ?? "Claude could not answer.";
            updateLast((turn) => ({ ...turn, content: message, error: true }));
          }
        }
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        updateLast((turn) => ({ ...turn, content: "Claude could not answer. Check your connection and try again.", error: true }));
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (matches.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setPick((current) => (current + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        chooseSkill(matches[Math.min(pick, matches.length - 1)]);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void ask(input);
    }
  }

  const starters = role === "admin" ? [...STARTERS_ADMIN, ...STARTERS_ALL].slice(0, 4) : STARTERS_ALL;

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col">
      <div className="flex items-center justify-between gap-3 pb-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Claude</h1>
          <p className="text-sm text-slate-500">Ask about your deals, projects, tasks{role === "admin" ? ", clients and finances" : ""}. Claude reads Cream and changes nothing.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
        {canManageSkills && (
          <Link href="/claude/skills" className="shrink-0 whitespace-nowrap rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 lg:hidden">
            Skills
          </Link>
        )}
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              setTurns([]);
            }}
            className="shrink-0 whitespace-nowrap rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            New chat
          </button>
        )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-h-0 flex-col">
      <div className="flex-1 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        {turns.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-olive-tint text-brand-olive">
              <SparkIcon className="h-6 w-6" />
            </div>
            <p className="mt-4 text-lg font-semibold text-slate-900">What would you like to know?</p>
            <div className="mt-6 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
              {starters.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => void ask(starter)}
                  className="rounded-xl border border-brand-hairline bg-brand-cream/50 px-4 py-3 text-left text-sm text-brand-body hover:border-brand-olive hover:bg-brand-cream"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {turns.map((turn, index) =>
              turn.role === "user" ? (
                <div key={index} className="flex justify-end">
                  <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-brown px-4 py-2.5 text-sm text-white">{turn.content}</div>
                </div>
              ) : (
                <div key={index} className="flex gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-olive-tint text-brand-olive">
                    <SparkIcon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    {turn.steps && turn.steps.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {turn.steps.map((step) => (
                          <span key={step} className="rounded-full bg-brand-cream px-2.5 py-0.5 text-xs text-brand-muted ring-1 ring-brand-hairline">
                            {step}
                          </span>
                        ))}
                      </div>
                    )}
                    {turn.content ? (
                      <div className={`cream-markdown text-sm leading-relaxed ${turn.error ? "text-rose-700" : "text-slate-800"}`}>
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{turn.content}</ReactMarkdown>
                      </div>
                    ) : (
                      busy && index === turns.length - 1 && (
                        <div className="flex items-center gap-1.5 py-2" aria-label="Claude is thinking">
                          {[0, 1, 2].map((dot) => (
                            <span key={dot} className="h-2 w-2 animate-bounce rounded-full bg-brand-olive/60" style={{ animationDelay: `${dot * 150}ms` }} />
                          ))}
                        </div>
                      )
                    )}
                  </div>
                </div>
              ),
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {matches.length > 0 && (
        <ul className="mt-3 max-h-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-sm" role="listbox" aria-label="Skills">
          {matches.map((skill, index) => (
            <li key={skill.command}>
              <button
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault();
                  chooseSkill(skill);
                }}
                className={`flex w-full items-baseline gap-3 rounded-xl px-3 py-2 text-left ${index === Math.min(pick, matches.length - 1) ? "bg-brand-olive-tint" : "hover:bg-slate-50"}`}
              >
                <span className="shrink-0 font-mono text-sm font-semibold text-slate-900">/{skill.command}</span>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{serviceLabel(skillGroup(skill))}</span>
                <span className="min-w-0 truncate text-sm text-slate-500">
                  {skill.name}
                  {skill.description ? `: ${skill.description}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={onSubmit} className="mt-3 flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-2 focus-within:border-brand-olive">
        <textarea
          ref={inputRef}
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setPick(0);
          }}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder={skills.length ? "Ask Claude about Cream, or type / for skills…" : "Ask Claude about Cream…"}
          className="max-h-40 min-h-[40px] flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
        {busy ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            className="rounded-xl bg-brand-brown px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
          >
            Send
          </button>
        )}
      </form>
      <p className="mt-2 text-center text-[11px] text-slate-400">Claude can make mistakes. Check important figures in Cream before sharing them.</p>
      </div>

      <SkillsPanel skills={skills} search={skillSearch} onSearch={setSkillSearch} onPick={chooseSkill} canManage={canManageSkills} />
      </div>
    </div>
  );
}

/** The right-hand list of skills, searchable and grouped by service; picking one starts the message with it. */
function SkillsPanel({
  skills,
  search,
  onSearch,
  onPick,
  canManage,
}: {
  skills: SkillOption[];
  search: string;
  onSearch: (value: string) => void;
  onPick: (skill: SkillOption) => void;
  canManage: boolean;
}) {
  const [service, setService] = useState("all");
  const term = search.trim().toLowerCase();
  const shown = skills.filter((skill) => !term || `${skill.command} ${skill.name} ${skill.description}`.toLowerCase().includes(term));
  const groups = SKILL_SERVICES.filter((group) => service === "all" || group.key === service)
    .map((group) => ({ ...group, items: shown.filter((skill) => skillGroup(skill) === group.key) }))
    .filter((group) => group.items.length);
  return (
    <aside className="hidden min-h-0 flex-col rounded-2xl border border-slate-200 bg-white lg:flex">
      <div className="border-b border-slate-100 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[15px] font-semibold text-slate-900">Skills</p>
          {canManage && (
            <Link href="/claude/skills" className="text-xs font-semibold text-slate-500 hover:text-slate-900">
              Manage
            </Link>
          )}
        </div>
        <select
          value={service}
          onChange={(event) => setService(event.target.value)}
          aria-label="Filter skills by service"
          className="mt-3 h-10 w-full rounded-full border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-brand-olive focus:bg-white focus:outline-none"
        >
          <option value="all">All services</option>
          {SKILL_SERVICES.filter((group) => skills.some((skill) => skillGroup(skill) === group.key)).map((group) => (
            <option key={group.key} value={group.key}>
              {group.label}
            </option>
          ))}
        </select>
        <div className="relative mt-2">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Search skills"
            aria-label="Search skills"
            className="h-10 w-full rounded-full border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:bg-white focus:outline-none"
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {groups.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-slate-500">{skills.length ? "No skill matches." : "No skills yet."}</p>
        ) : (
          groups.map((group) => (
            <div key={group.key} className="mb-3 last:mb-0">
              <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{group.label}</p>
              <ul className="space-y-1">
                {group.items.map((skill) => (
                  <li key={skill.command}>
                    <button type="button" onClick={() => onPick(skill)} className="w-full rounded-xl px-2.5 py-2 text-left hover:bg-slate-50">
                      <span className="block text-sm font-medium text-slate-900">{skill.name}</span>
                      <span className="block font-mono text-[12px] text-slate-500">/{skill.command}</span>
                      {skill.description && <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug text-slate-500">{skill.description}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}

function SparkIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </svg>
  );
}
