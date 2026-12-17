// Cliente mínimo de Google OAuth + Calendar + Places (fetch, sin SDK).
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/calendar"];

export function authUrl(opts: { clientId: string; redirectUri: string; state: string }): string {
  const p = new URLSearchParams({
    client_id: opts.clientId, redirect_uri: opts.redirectUri, response_type: "code",
    scope: GOOGLE_SCOPES.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state: opts.state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export class GoogleAuthError extends Error {}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleAuthError(j?.error_description ?? j?.error ?? `HTTP ${res.status}`);
  return j as { access_token: string; refresh_token?: string; expires_in: number };
}

export const exchangeCode = (o: { code: string; clientId: string; clientSecret: string; redirectUri: string }) =>
  tokenRequest({ code: o.code, client_id: o.clientId, client_secret: o.clientSecret, redirect_uri: o.redirectUri, grant_type: "authorization_code" });

export async function accessTokenFromRefresh(o: { refreshToken: string; clientId: string; clientSecret: string }): Promise<string> {
  const j = await tokenRequest({ refresh_token: o.refreshToken, client_id: o.clientId, client_secret: o.clientSecret, grant_type: "refresh_token" });
  return j.access_token;
}

async function gcal(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
    ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (res.status === 204) return null;
  const j = await res.json().catch(() => ({}));
  if (res.status === 401) throw new GoogleAuthError("token de Google no válido");
  if (!res.ok) throw new Error(j?.error?.message ?? `Google Calendar HTTP ${res.status}`);
  return j;
}

export async function listCalendars(token: string): Promise<{ id: string; summary: string; primary?: boolean }[]> {
  const j = await gcal(token, "users/me/calendarList?minAccessRole=writer");
  return (j?.items ?? []).map((c: { id: string; summary: string; primary?: boolean }) => ({ id: c.id, summary: c.summary, primary: c.primary }));
}

export async function freeBusy(token: string, calendarId: string, timeMinIso: string, timeMaxIso: string, tz: string) {
  const j = await gcal(token, "freeBusy", {
    method: "POST", body: JSON.stringify({ timeMin: timeMinIso, timeMax: timeMaxIso, timeZone: tz, items: [{ id: calendarId }] }),
  });
  return (j?.calendars?.[calendarId]?.busy ?? []) as { start: string; end: string }[];
}

export async function createEvent(token: string, calendarId: string, ev: { summary: string; description?: string; startIso: string; endIso: string; tz: string }) {
  const j = await gcal(token, `calendars/${encodeURIComponent(calendarId)}/events`, {
    method: "POST",
    body: JSON.stringify({
      summary: ev.summary, description: ev.description,
      start: { dateTime: ev.startIso, timeZone: ev.tz }, end: { dateTime: ev.endIso, timeZone: ev.tz },
    }),
  });
  return j.id as string;
}

export async function patchEvent(token: string, calendarId: string, eventId: string, startIso: string, endIso: string, tz: string) {
  await gcal(token, `calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: "PATCH", body: JSON.stringify({ start: { dateTime: startIso, timeZone: tz }, end: { dateTime: endIso, timeZone: tz } }),
  });
}

export async function deleteEvent(token: string, calendarId: string, eventId: string) {
  try { await gcal(token, `calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, { method: "DELETE" }); }
  catch (e) { if (!String((e as Error).message).match(/Resource has been deleted|Not Found|410|404/i)) throw e; }
}

// ---- Places API (New): extrae place_id de una URL de Maps o busca por texto.
export function placeIdFromInput(input: string): string | null {
  const m = /place_id[=:]([A-Za-z0-9_-]{20,})/.exec(input) ?? /^(ChIJ[A-Za-z0-9_-]{15,})$/.exec(input.trim());
  return m ? m[1] : null;
}

export async function fetchPlace(apiKey: string, input: string) {
  let id = placeIdFromInput(input);
  if (!id) {
    const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "places.id" },
      body: JSON.stringify({ textQuery: input, languageCode: "es" }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message ?? `Places HTTP ${r.status}`);
    id = j?.places?.[0]?.id ?? null;
    if (!id) throw new Error("No se encontró ningún negocio con ese texto");
  }
  const r = await fetch(`https://places.googleapis.com/v1/places/${id}?languageCode=es`, {
    headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "id,displayName,formattedAddress,regularOpeningHours,nationalPhoneNumber" },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message ?? `Places HTTP ${r.status}`);
  return {
    placeId: j.id as string, name: (j.displayName?.text ?? "") as string, address: (j.formattedAddress ?? "") as string,
    openingHours: j.regularOpeningHours ?? null,
  };
}
