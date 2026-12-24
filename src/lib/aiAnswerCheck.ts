import Anthropic from "@anthropic-ai/sdk";

/**
 * Server-only: ask Claude (with web search, located in Dubai) each of a client's AI questions, the way a buyer would,
 * and record whether the client and its competitors are named. Replaces typing in AI answers by hand for Claude.
 */

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

function mentioned(text: string, names: string[]) {
  const t = text.toLowerCase();
  return names.some((n) => n && t.includes(n.toLowerCase()));
}

const domainName = (d: string) => d.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase();

export async function aiAnswerCheck(input: { clientName: string; website: string; prompts: string[]; competitors: string[] }) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is missing from Cream's settings.");
  const client = new Anthropic({ apiKey });
  const domain = domainName(input.website);
  const clientNames = [input.clientName, domain, domain.split(".")[0]].filter((n) => n && n.length > 2);

  const answers = [];
  for (const prompt of input.prompts.slice(0, 10)) {
    try {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 1200,
        system: "Answer the question the way you would for a buyer in Dubai, UAE. Search the web first. Name specific businesses where relevant.",
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3, user_location: { type: "approximate", city: "Dubai", country: "AE", timezone: "Asia/Dubai" } }],
        messages: [{ role: "user", content: prompt }],
      });
      const text = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
      answers.push({
        engine: "Claude",
        prompt,
        named: mentioned(text, clientNames),
        competitorsNamed: input.competitors.map(domainName).filter((c) => mentioned(text, [c, c.split(".")[0]])),
        answer: text.slice(0, 2000),
      });
    } catch (error) {
      answers.push({ engine: "Claude", prompt, named: null, competitorsNamed: [], error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { checkedAt: new Date().toISOString(), answers, namedCount: answers.filter((a) => a.named).length };
}
