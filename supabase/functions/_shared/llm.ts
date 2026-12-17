// Adaptador de LLM (Anthropic Messages API) con bucle de herramientas.
export interface ToolDef { name: string; description: string; input_schema: Record<string, unknown> }
export interface HistoryRow { role: "user" | "assistant" | "owner_echo"; content: string }
export interface LlmMessage { role: "user" | "assistant"; content: string | unknown[] }
export interface ToolCallLog { name: string; input: unknown; output: unknown }
export interface AgentResult { text: string; toolCalls: ToolCallLog[]; tokensIn: number; tokensOut: number }

// Convierte el historial a mensajes alternados. Los ecos del dueño entran como contexto del lado "assistant".
export function buildHistory(rows: HistoryRow[]): LlmMessage[] {
  const out: LlmMessage[] = [];
  for (const r of rows) {
    if (!r.content?.trim()) continue;
    const role: "user" | "assistant" = r.role === "user" ? "user" : "assistant";
    const content = r.role === "owner_echo" ? `[Mensaje del dueño de la peluquería a la clienta]: ${r.content}` : r.content;
    const last = out[out.length - 1];
    if (last && last.role === role && typeof last.content === "string") last.content += `\n${content}`;
    else out.push({ role, content });
  }
  while (out.length && out[0].role !== "user") out.shift(); // la API exige empezar por user
  return out;
}

export async function runAgent(opts: {
  apiKey: string; model: string; system: string; messages: LlmMessage[]; tools: ToolDef[];
  executeTool: (name: string, input: Record<string, unknown>) => Promise<unknown>;
  maxSteps?: number;
}): Promise<AgentResult> {
  const messages: LlmMessage[] = [...opts.messages];
  const toolCalls: ToolCallLog[] = [];
  let tokensIn = 0, tokensOut = 0;
  for (let step = 0; step < (opts.maxSteps ?? 6); step++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": opts.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: opts.model, max_tokens: 700, system: opts.system, messages, tools: opts.tools }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`LLM ${res.status}: ${j?.error?.message ?? "error"}`);
    tokensIn += j.usage?.input_tokens ?? 0;
    tokensOut += j.usage?.output_tokens ?? 0;
    const blocks: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[] = j.content ?? [];
    const uses = blocks.filter((b) => b.type === "tool_use");
    if (j.stop_reason !== "tool_use" || uses.length === 0) {
      return { text: blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(), toolCalls, tokensIn, tokensOut };
    }
    messages.push({ role: "assistant", content: blocks });
    const results: unknown[] = [];
    for (const u of uses) {
      let output: unknown;
      try { output = await opts.executeTool(u.name!, u.input ?? {}); }
      catch (e) { output = { error: (e as Error).message }; }
      toolCalls.push({ name: u.name!, input: u.input, output });
      results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(output) });
    }
    messages.push({ role: "user", content: results });
  }
  return { text: "", toolCalls, tokensIn, tokensOut };
}
