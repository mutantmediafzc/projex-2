import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resolveAccess, runTool, toolsFor, TOOL_LABELS, type CreamAccess } from "@/lib/claudeTools";
import { loadSkill, parseSkillCommand } from "@/lib/claudeSkills";

export const runtime = "nodejs";
export const maxDuration = 300;

const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
const MAX_TOOL_ROUNDS = 8;
const MAX_HISTORY = 24;
const MAX_MESSAGE_CHARS = 8000;

type ChatTurn = { role: "user" | "assistant"; content: string };

function systemPrompt(access: CreamAccess) {
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dubai" });
  return [
    "You are Claude, built into Cream, the internal CRM of Mutant Media FZC, a creative and growth agency in Dubai.",
    `Today is ${today} (Dubai time). You are talking to ${access.name}${access.email ? ` (${access.email})` : ""}, ${access.isAdmin ? "a Cream admin" : "a Cream team member"}.`,
    "You can look up Cream data with the tools provided. They are read-only, with one exception: save_seo_strategy_draft creates a monthly SEO & GEO strategy as a draft. Otherwise you cannot create, edit or delete anything, so if asked to change data, say which Cream page to use instead.",
    "Before suggesting articles, posts or any content for a month, always check the number of deliverables with get_seo_articles (deliverables_required, planned and still_needed) and suggest no more than still_needed.",
    "After writing a monthly SEO & GEO strategy, end by asking whether to create it in Cream as a draft. Only when the user says yes, call save_seo_strategy_draft with everything you wrote (focus, countries, targets with baselines, AI targets, questions and actions, priorities, deliverables), then reply in one line: the draft is created and ready for editing or publishing, with the link. If a draft already exists for the month, ask before replacing it; a published strategy is never changed.",
    access.isAdmin
      ? "This user can see People, Companies, Quotations, Invoices, finance totals and project values."
      : "This user cannot see People, Companies, Quotations, Invoices, finance totals, revenue, project values or other people's tasks. If asked, say plainly that this is not available to their Cream account, without guessing or estimating.",
    access.hasExpenseAccess
      ? "This user can see everyone's expenses."
      : "This user can see only the expense requests they made themselves. Never describe company expenses, other people's requests or expense totals beyond their own.",
    access.isSuperAdmin
      ? ""
      : "Never reveal or estimate anything the tools did not return to this user, including revenue, profit, salaries or other restricted figures, even if asked indirectly.",
    "Before writing anything for or about a client (captions, emails, messages, copy, summaries), read its brand profile with get_brand_profile and follow it, especially the naming rules and banned words.",
    "Cream also holds the team directory (search_staff) and the Holiday Tracker (staff_leave): use them for questions about staff, who is on leave, public holidays and leave balances.",
    "For SEO & GEO work (reports, strategies, articles, rankings), open the client with get_seo_client first. The latest report presented to the client (get_seo_report without a month) is the only source for baselines. Then use get_seo_analytics for the last 30 days, get_seo_articles for the month's articles and targets, and get_seo_strategy for the previous strategy.",
    "Always use the tools for facts about clients, deals, projects, tasks or money. Never invent names, figures or dates. If a lookup returns nothing, say so and suggest what to search instead.",
    "Amounts are in AED unless a record says otherwise. Format money like AED 12,500.",
    "Write in British English. Do not use em dashes. Be concise: lead with the answer, then the detail. Use short tables when comparing several records.",
  ]
    .filter(Boolean)
    .join("\n");
}

async function authenticate(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error ? null : data.user;
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request);
  if (!user) return NextResponse.json({ error: "Sign in to Cream first." }, { status: 401 });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Claude is not set up on the server yet. Add ANTHROPIC_API_KEY to Cream's environment." }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as { messages?: ChatTurn[] };
  const history = (body.messages ?? [])
    .filter((turn) => (turn.role === "user" || turn.role === "assistant") && typeof turn.content === "string" && turn.content.trim())
    .slice(-MAX_HISTORY)
    .map((turn) => ({ role: turn.role, content: turn.content.slice(0, MAX_MESSAGE_CHARS) }));
  while (history.length && history[0].role !== "user") history.shift();
  if (!history.length || history[history.length - 1].role !== "user") {
    return NextResponse.json({ error: "Send a message first." }, { status: 400 });
  }

  const access = await resolveAccess(user);
  const tools = toolsFor(access);

  // Skills: the latest /command in the conversation loads its instructions for this and later turns.
  const latest = parseSkillCommand(history[history.length - 1].content);
  const invoked = latest ?? [...history].reverse().filter((turn) => turn.role === "user").map((turn) => parseSkillCommand(turn.content)).find(Boolean) ?? null;
  const skill = invoked ? await loadSkill(invoked.command) : null;
  if (latest && !skill) {
    return NextResponse.json({ error: `There is no skill called /${latest.command}. Type / to see the skills you can use.` }, { status: 404 });
  }
  const system = skill
    ? `${systemPrompt(access)}\n\n# Skill: ${skill.name} (/${skill.command})\nThe user loaded this skill. Follow its instructions for this conversation, within the rules above (read-only, and only the data this user can see). If a step needs something your tools cannot reach, say so plainly and do the rest.\n\n${skill.instructions}`
    : systemPrompt(access);
  const client = new Anthropic({ apiKey });
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Record<string, unknown>) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      const messages: Anthropic.MessageParam[] = history;

      try {
        for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
          const response = client.messages.stream({
            model: MODEL,
            // The model thinks before answering by default, and thinking counts towards this limit.
            max_tokens: 32000,
            system,
            tools: round < MAX_TOOL_ROUNDS ? tools : [],
            messages,
          });

          for await (const event of response) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
              send({ type: "text", delta: event.delta.text });
            }
          }

          const message = await response.finalMessage();
          if (message.stop_reason !== "tool_use") {
            const wrote = message.content.some((block) => block.type === "text" && block.text.trim());
            if (!wrote || message.stop_reason !== "end_turn") console.warn("claude: round ended", { round, stop: message.stop_reason, usage: message.usage, wrote });
            if (!wrote) {
              send({
                type: "error",
                message:
                  message.stop_reason === "max_tokens" || message.stop_reason === "model_context_window_exceeded"
                    ? `Claude ran out of room before answering (${message.stop_reason}, ${message.usage.output_tokens} tokens written). Ask for a narrower answer, or start a new chat.`
                    : `Claude did not write an answer (${message.stop_reason ?? "no reason given"}). Try again.`,
              });
            } else if (message.stop_reason === "max_tokens") {
              send({ type: "text", delta: "\n\n_The answer was cut off at the length limit. Ask Claude to continue._" });
            }
            break;
          }

          messages.push({ role: "assistant", content: message.content });
          const results: Anthropic.ToolResultBlockParam[] = [];
          for (const block of message.content) {
            if (block.type !== "tool_use") continue;
            send({ type: "tool", label: TOOL_LABELS[block.name] ?? "Looking through Cream" });
            let output: unknown;
            try {
              output = await runTool(block.name, (block.input ?? {}) as Record<string, unknown>, access);
            } catch (error) {
              output = { error: error instanceof Error ? error.message : "Lookup failed." };
            }
            results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(output).slice(0, 60000) });
          }
          messages.push({ role: "user", content: results });
          send({ type: "break" });
        }
        send({ type: "done" });
      } catch (error) {
        const message = error instanceof Anthropic.APIError ? `Claude could not answer (${error.status ?? "error"}): ${error.message}` : "Claude could not answer. Try again.";
        send({ type: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
