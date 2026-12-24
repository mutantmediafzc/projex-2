import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type ClaudeSkill = {
  id: string;
  command: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
  updated_at?: string;
};

export const COMMAND_PATTERN = /^[a-z0-9][a-z0-9-]{1,40}$/;

/** "/operation-rank Nuhoud" -> { command: "operation-rank", rest: "Nuhoud" } */
export function parseSkillCommand(text: string): { command: string; rest: string } | null {
  const match = text.trim().match(/^\/([a-z0-9][a-z0-9-]{1,40})(?:\s+([\s\S]*))?$/i);
  return match ? { command: match[1].toLowerCase(), rest: (match[2] ?? "").trim() } : null;
}

/** Server-only: the enabled skill for a command, if any. */
export async function loadSkill(command: string): Promise<ClaudeSkill | null> {
  const { data } = await supabaseAdmin
    .from("claude_skills")
    .select("id, command, name, description, instructions, enabled")
    .eq("command", command)
    .eq("enabled", true)
    .maybeSingle();
  return (data as ClaudeSkill | null) ?? null;
}
