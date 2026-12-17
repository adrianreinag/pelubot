// Paso 1 del alta: importa nombre, dirección, horario y enlace de reseñas desde Google Places.
import { CORS, env, json, requireAdmin } from "../_shared/env.ts";
import { fetchPlace } from "../_shared/google.ts";
import { reviewUrl } from "../_shared/reviews.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const admin = await requireAdmin(req);
  if (!admin) return json({ error: "unauthorized" }, 401, CORS);
  const { tenant_id, input } = await req.json().catch(() => ({}));
  if (!tenant_id || !input) return json({ error: "tenant_id e input requeridos" }, 400, CORS);
  try {
    const place = await fetchPlace(env("GOOGLE_PLACES_API_KEY"), String(input));
    const { error } = await admin.db.from("tenants").update({
      name: place.name || undefined, address: place.address, opening_hours: place.openingHours,
      google_place_id: place.placeId, google_review_url: reviewUrl(place.placeId), onboarding_places_done: true,
    }).eq("id", tenant_id);
    if (error) throw error;
    return json({ ok: true, place }, 200, CORS);
  } catch (e) {
    return json({ error: (e as Error).message }, 400, CORS);
  }
});
