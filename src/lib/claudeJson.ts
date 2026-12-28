import Anthropic from "@anthropic-ai/sdk";

/** Server-only: asks Claude for JSON and reads it, forgiving trailing commas and retrying once when the reply can't be read. */
export async function askClaudeJson<T>(params: Anthropic.MessageCreateParamsNonStreaming, tries = 2): Promise<T | null> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  for (let attempt = 0; attempt < tries; attempt++) {
    let res: Anthropic.Message;
    try {
      res = await client.messages.create(params);
    } catch (e) {
      // Say plainly when the API account is out of credit, instead of a generic failure.
      if (e instanceof Error && /credit balance is too low/i.test(e.message)) throw new Error("Cream's Claude API credit has run out. Top it up in the Claude Console (Plans & Billing), then try again.");
      throw e;
    }
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1).replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(json) as T;
    } catch {
      // Claude often puts real line breaks inside long strings (posts, releases), which JSON doesn't allow.
      try {
        return JSON.parse(escapeControlCharsInStrings(json)) as T;
      } catch {
        // try again
      }
    }
  }
  return null;
}

/** Escapes raw line breaks and tabs that sit inside JSON strings, leaving the structure between them alone. */
function escapeControlCharsInStrings(json: string) {
  let out = "";
  let inString = false;
  let escaped = false;
  for (const char of json) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      else if (char === "\n") { out += "\\n"; continue; }
      else if (char === "\r") continue;
      else if (char === "\t") { out += "\\t"; continue; }
    } else if (char === '"') inString = true;
    out += char;
  }
  return out;
}
