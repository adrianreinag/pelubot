// Ejecutar: node --test supabase/functions/_shared/   (Node >= 22.18, sin dependencias)
import { test } from "node:test";
import assert from "node:assert/strict";
import { encrypt, decrypt } from "./crypto.ts";
import { signBody, verifySignature } from "./signature.ts";
import { botGate, isPaused, pauseUntil, pausedMinutesLeft } from "./pause.ts";
import { insideServiceWindow, reviewRange, reviewSendMode, reviewUrl } from "./reviews.ts";
import { zonedToUtc, localHHmm } from "./tz.ts";
import { computeSlots, isSlotValid, pickOptions } from "./slots.ts";
import { parseWebhook } from "./whatsapp.ts";

const KEY = Buffer.alloc(32, 7).toString("base64");

test("AES-GCM: ida y vuelta, y cada cifrado es distinto", async () => {
  const a = await encrypt("token-secreto", KEY);
  const b = await encrypt("token-secreto", KEY);
  assert.notEqual(a, b);
  assert.equal(await decrypt(a, KEY), "token-secreto");
  await assert.rejects(decrypt(a, Buffer.alloc(32, 9).toString("base64")));
});

test("HMAC: acepta firma válida, rechaza alterada o ausente", async () => {
  const body = '{"entry":[]}';
  const sig = await signBody(body, "secreto");
  assert.ok(await verifySignature(body, sig, "secreto"));
  assert.ok(!(await verifySignature(body + " ", sig, "secreto")));
  assert.ok(!(await verifySignature(body, null, "secreto")));
  assert.ok(!(await verifySignature(body, sig, "otro")));
});

test("pausa por eco: 30 min y reanudación", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  const until = pauseUntil(now, 30);
  assert.equal(until.toISOString(), "2026-12-17T10:30:00.000Z");
  assert.ok(isPaused(until, new Date("2026-12-17T10:29:59Z")));
  assert.ok(!isPaused(until, new Date("2026-12-17T10:30:00Z")));
  assert.equal(pausedMinutesLeft(until, new Date("2026-12-17T10:12:00Z")), 18);
  assert.ok(!isPaused(null, now));
});

test("botGate: orden de prioridades", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  const base = { tenantActive: true, tenantPanelPaused: false, globalPause: false, botPausedUntil: null, now };
  assert.deepEqual(botGate(base), { respond: true });
  assert.deepEqual(botGate({ ...base, globalPause: true }), { respond: false, reason: "global_pause" });
  assert.deepEqual(botGate({ ...base, tenantActive: false }), { respond: false, reason: "tenant_inactive" });
  assert.deepEqual(botGate({ ...base, tenantPanelPaused: true }), { respond: false, reason: "panel_paused" });
  assert.deepEqual(botGate({ ...base, botPausedUntil: "2026-12-17T10:10:00Z" }), { respond: false, reason: "owner_pause" });
});

test("reseñas: ventana 24 h y rango 1-3 h", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  assert.ok(insideServiceWindow("2026-12-16T13:00:00Z", now));
  assert.ok(!insideServiceWindow("2026-12-16T11:59:00Z", now));
  assert.ok(!insideServiceWindow(null, now));
  assert.equal(reviewSendMode({ lastCustomerMsgAt: "2026-12-17T08:00:00Z", now }), "freeform");
  assert.equal(reviewSendMode({ lastCustomerMsgAt: "2026-12-10T08:00:00Z", now }), "skip");
  assert.equal(reviewSendMode({ lastCustomerMsgAt: "2026-12-10T08:00:00Z", now, templateName: "resena" }), "template");
  const r = reviewRange(now);
  assert.equal(r.from.toISOString(), "2026-12-17T09:00:00.000Z");
  assert.equal(r.to.toISOString(), "2026-12-17T11:00:00.000Z");
  assert.equal(reviewUrl("ChIJ abc"), "https://search.google.com/local/writereview?placeid=ChIJ%20abc");
});

test("zona horaria: invierno (+1) y verano (+2), y salto de hora", () => {
  assert.equal(zonedToUtc(2026, 12, 18, 10, 0, "Europe/Madrid").toISOString(), "2026-12-18T09:00:00.000Z");
  assert.equal(zonedToUtc(2026, 7, 10, 10, 0, "Europe/Madrid").toISOString(), "2026-07-10T08:00:00.000Z");
  // 2026-03-29: a las 02:00 se pasa a las 03:00. 10:00 local ya es CEST (+2).
  assert.equal(zonedToUtc(2026, 3, 29, 10, 0, "Europe/Madrid").toISOString(), "2026-03-29T08:00:00.000Z");
  assert.equal(zonedToUtc(2026, 3, 28, 10, 0, "Europe/Madrid").toISOString(), "2026-03-28T09:00:00.000Z");
  assert.equal(localHHmm(new Date("2026-12-18T09:00:00Z"), "Europe/Madrid"), "10:00");
});

// Viernes = 5. Abre 10:00-14:00 y 16:00-20:00.
const periods = [
  { open: { day: 5, hour: 10 }, close: { day: 5, hour: 14 } },
  { open: { day: 5, hour: 16 }, close: { day: 5, hour: 20 } },
];
const now = new Date("2026-12-15T08:00:00Z");

test("huecos: respeta horario partido y duración", () => {
  const s = computeSlots({ date: "2026-12-18", tz: "Europe/Madrid", periods, busy: [], durationMin: 150, now });
  // Mañana: 10:00 (hasta 12:30) ... último que cabe antes de las 14:00 es 11:30
  assert.deepEqual(s.map((x) => x.label).slice(0, 4), ["10:00", "10:30", "11:00", "11:30"]);
  assert.ok(!s.some((x) => x.label === "12:00")); // 12:00 + 2h30 = 14:30 > cierre
  assert.ok(s.some((x) => x.label === "17:30")); // 17:30 + 2h30 = 20:00 justo
  assert.ok(!s.some((x) => x.label === "18:00"));
});

test("huecos: excluye ocupados (freebusy) y pasado/antelación mínima", () => {
  const busy = [{ start: "2026-12-18T09:30:00Z", end: "2026-12-18T10:30:00Z" }]; // 10:30-11:30 local
  const s = computeSlots({ date: "2026-12-18", tz: "Europe/Madrid", periods, busy, durationMin: 60, now });
  const labels = s.map((x) => x.label);
  // 10:00-11:00 solapa con el ocupado 10:30-11:30 (local)
  assert.ok(!labels.includes("10:00"));
  assert.ok(!labels.includes("10:30") && !labels.includes("11:00"));
  assert.ok(labels.includes("11:30"));
  const same = computeSlots({ date: "2026-12-18", tz: "Europe/Madrid", periods, busy: [], durationMin: 60, now: new Date("2026-12-18T09:10:00Z"), minLeadMin: 60 });
  assert.equal(same[0].label, "11:30"); // 10:10 local + 60 min => primer hueco 11:30
});

test("huecos: día sin apertura y recomprobación de un hueco", () => {
  assert.deepEqual(computeSlots({ date: "2026-12-19", tz: "Europe/Madrid", periods, busy: [], durationMin: 30, now }), []); // sábado
  const input = { tz: "Europe/Madrid", periods, busy: [{ start: "2026-12-18T09:00:00Z", end: "2026-12-18T10:00:00Z" }], durationMin: 60, now };
  assert.ok(!isSlotValid("2026-12-18T09:00:00Z", input, "2026-12-18"));
  assert.ok(isSlotValid("2026-12-18T10:00:00Z", input, "2026-12-18"));
  assert.ok(!isSlotValid("2026-12-18T05:00:00Z", input, "2026-12-18")); // fuera de horario
});

test("pickOptions reparte opciones", () => {
  const s = computeSlots({ date: "2026-12-18", tz: "Europe/Madrid", periods, busy: [], durationMin: 60, now });
  const o = pickOptions(s, 3);
  assert.equal(o.length, 3);
  assert.equal(o[0].start, s[0].start);
  assert.equal(o[2].start, s[s.length - 1].start);
});

test("parseWebhook: mensaje, eco y estados", () => {
  const msg = {
    entry: [{ changes: [{ field: "messages", value: {
      metadata: { phone_number_id: "PN1" }, contacts: [{ wa_id: "34600", profile: { name: "Laura" } }],
      messages: [{ from: "34600", id: "wamid.A", timestamp: "1", type: "text", text: { body: "Hola" } }],
    } }] }],
  };
  assert.deepEqual(parseWebhook(msg), [{ kind: "message", phoneNumberId: "PN1", customerPhone: "34600", customerName: "Laura", waMessageId: "wamid.A", text: "Hola", timestamp: 1 }]);
  const echo = { entry: [{ changes: [{ field: "smb_message_echoes", value: {
    metadata: { phone_number_id: "PN1" }, message_echoes: [{ from: "34911", to: "34600", id: "wamid.B", timestamp: "2", type: "text", text: { body: "Dime" } }],
  } }] }] };
  assert.deepEqual(parseWebhook(echo), [{ kind: "echo", phoneNumberId: "PN1", customerPhone: "34600", waMessageId: "wamid.B", text: "Dime", timestamp: 2 }]);
  const status = { entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "PN1" }, statuses: [{ id: "x", status: "read" }] } }] }] };
  assert.deepEqual(parseWebhook(status), []);
  assert.deepEqual(parseWebhook({}), []);
});

import { buildHistory } from "./llm.ts";
import { buildSystemPrompt } from "./prompt.ts";
import { findService } from "./tools.ts";

test("buildHistory: fusiona turnos, marca ecos y empieza por user", () => {
  const h = buildHistory([
    { role: "assistant", content: "huérfano" },
    { role: "user", content: "Hola" },
    { role: "user", content: "¿Hueco el jueves?" },
    { role: "owner_echo", content: "Ahora te contesto" },
    { role: "assistant", content: "ok" },
    { role: "user", content: "gracias" },
  ]);
  assert.deepEqual(h.map((m) => m.role), ["user", "assistant", "user"]);
  assert.equal(h[0].content, "Hola\n¿Hueco el jueves?");
  assert.match(String(h[1].content), /\[Mensaje del dueño de la peluquería a la clienta\]: Ahora te contesto\nok/);
});

test("prompt: incluye servicios, no inventa precios y la fecha local", () => {
  const p = buildSystemPrompt({
    name: "Lola", address: "C/ Sol 1", tone: "cercano", system_prompt: "", services: [{ name: "Corte", duration_min: 30, price_eur: 15 }, { name: "Mechas", duration_min: 90 }],
    opening_hours: { weekdayDescriptions: ["viernes: 10:00-14:00"] }, timezone: "Europe/Madrid", customerName: null, now: new Date("2026-12-17T10:00:00Z"),
  });
  assert.match(p, /Corte: 30 min, 15 €/);
  assert.match(p, /Mechas: 90 min, precio no configurado/);
  assert.match(p, /jueves, 17 de diciembre/);
  assert.match(p, /pídelo antes de reservar/);
});

test("findService: ignora tildes y mayúsculas", () => {
  const s = [{ name: "Corte + Tinte", duration_min: 150 }, { name: "Peinado", duration_min: 40 }];
  assert.equal(findService(s, "corte + tinte")?.name, "Corte + Tinte");
  assert.equal(findService(s, "PEINADO")?.name, "Peinado");
  assert.equal(findService(s, "manicura"), null);
});
