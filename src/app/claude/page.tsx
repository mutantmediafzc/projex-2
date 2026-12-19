"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabaseClient } from "@/lib/supabaseClient";
import { useUserRole } from "@/app/profile/hooks/useUserRole";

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
  const endRef = useRef<HTMLDivElement>(null);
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
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void ask(input);
    }
  }

  const starters = role === "admin" ? [...STARTERS_ADMIN, ...STARTERS_ALL].slice(0, 4) : STARTERS_ALL;

  return (
    <div className="mx-auto flex h-[calc(100vh-7rem)] max-w-4xl flex-col">
      <div className="flex items-center justify-between gap-3 pb-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Claude</h1>
          <p className="text-sm text-slate-500">Ask about your deals, projects, tasks{role === "admin" ? ", clients and finances" : ""}. Claude reads Cream and changes nothing.</p>
        </div>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              setTurns([]);
            }}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            New chat
          </button>
        )}
      </div>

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

      <form onSubmit={onSubmit} className="mt-3 flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-2 focus-within:border-brand-olive">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder="Ask Claude about Cream…"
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
