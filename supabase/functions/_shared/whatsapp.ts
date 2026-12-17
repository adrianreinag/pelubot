// Parseo tolerante de webhooks de Meta (mensajes, ecos de coexistence, estados) y envío por Graph API.
export type InboundEvent =
  | { kind: "message"; phoneNumberId: string; customerPhone: string; customerName: string | null; waMessageId: string; text: string; timestamp: number }
  | { kind: "echo"; phoneNumberId: string; customerPhone: string; waMessageId: string; text: string; timestamp: number };

// deno-lint-ignore no-explicit-any
type Json = any;

function textOf(m: Json): string {
  if (m?.text?.body) return String(m.text.body);
  if (m?.button?.text) return String(m.button.text);
  if (m?.interactive?.button_reply?.title) return String(m.interactive.button_reply.title);
  if (m?.interactive?.list_reply?.title) return String(m.interactive.list_reply.title);
  if (m?.type && m.type !== "text") return `[${m.type}]`; // audio, imagen... el bot lo verá como adjunto
  return "";
}

export function parseWebhook(payload: Json): InboundEvent[] {
  const out: InboundEvent[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const v = change?.value ?? {};
      const phoneNumberId: string | undefined = v?.metadata?.phone_number_id;
      if (!phoneNumberId) continue;
      if (change.field === "smb_message_echoes") {
        // Mensajes enviados por el dueño desde la app WhatsApp Business. `to` es la clienta.
        const echoes = v.message_echoes ?? v.messages ?? [];
        for (const m of echoes) {
          const customerPhone = String(m.to ?? m.recipient_id ?? "");
          if (!customerPhone) continue;
          out.push({ kind: "echo", phoneNumberId, customerPhone, waMessageId: String(m.id ?? ""), text: textOf(m), timestamp: Number(m.timestamp ?? 0) });
        }
      } else if (change.field === "messages") {
        const names = new Map<string, string>();
        for (const c of v.contacts ?? []) if (c?.wa_id) names.set(String(c.wa_id), c?.profile?.name ?? "");
        for (const m of v.messages ?? []) {
          const from = String(m.from ?? "");
          if (!from) continue;
          out.push({
            kind: "message", phoneNumberId, customerPhone: from, customerName: names.get(from) || null,
            waMessageId: String(m.id ?? ""), text: textOf(m), timestamp: Number(m.timestamp ?? 0),
          });
        }
        // v.statuses (entregado/leído) se ignora a propósito.
      }
    }
  }
  return out;
}

export function graphUrl(path: string, version = "v23.0"): string {
  return `https://graph.facebook.com/${version}/${path}`;
}

export async function sendText(opts: { phoneNumberId: string; accessToken: string; to: string; body: string; version?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const res = await fetch(graphUrl(`${opts.phoneNumberId}/messages`, opts.version), {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: opts.to, type: "text", text: { body: opts.body, preview_url: true } }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: j?.error?.message ?? `HTTP ${res.status}` };
  return { ok: true, id: j?.messages?.[0]?.id };
}

export async function sendTemplate(opts: { phoneNumberId: string; accessToken: string; to: string; name: string; language: string; params: string[]; version?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const res = await fetch(graphUrl(`${opts.phoneNumberId}/messages`, opts.version), {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: opts.to, type: "template",
      template: { name: opts.name, language: { code: opts.language }, components: [{ type: "body", parameters: opts.params.map((text) => ({ type: "text", text })) }] },
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: j?.error?.message ?? `HTTP ${res.status}` };
  return { ok: true, id: j?.messages?.[0]?.id };
}
