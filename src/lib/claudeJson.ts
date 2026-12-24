import Anthropic from "@anthropic-ai/sdk";

/** Server-only: asks Claude for JSON and reads it, forgiving trailing commas and retrying once when the reply can't be read. */
export async function askClaudeJson<T>(params: Anthropic.MessageCreateParamsNonStreaming, tries = 2): Promise<T | null> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  for (let attempt = 0; attempt < tries; attempt++) {
    const res = await client.messages.create(params);
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1).replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(json) as T;
    } catch {
      // try again
    }
  }
  return null;
}
