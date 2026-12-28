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

/**
 * Server-only: asks Claude for plain text with each part wrapped in <tag>...</tag>, for long writing (posts,
 * releases) where JSON breaks easily. Returns the parts it found, or throws with what went wrong.
 */
export async function askClaudeTagged<K extends string>(params: Anthropic.MessageCreateParamsNonStreaming, tags: readonly K[]): Promise<Record<K, string>> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  let res: Anthropic.Message;
  try {
    res = await client.messages.create(params);
  } catch (e) {
    if (e instanceof Error && /credit balance is too low/i.test(e.message)) throw new Error("Cream's Claude API credit has run out. Top it up in the Claude Console (Plans & Billing), then try again.");
    throw e;
  }
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const out = {} as Record<K, string>;
  for (const tag of tags) {
    const match = text.match(new RegExp(`<${tag}>([\\s\\S]*?)(?:</${tag}>|$)`));
    out[tag] = (match?.[1] ?? "").replace(/\s*\u2014\s*/g, ", ").trim();
  }
  if (!tags.some((tag) => out[tag])) {
    console.error("askClaudeTagged: nothing usable", { stop: res.stop_reason, head: text.slice(0, 300) });
    throw new Error(res.stop_reason === "refusal" ? "Claude declined to write this one." : "Claude didn't return anything usable. Try again.");
  }
  return out;
}
