// Reglas de la reseña automática.
export const WINDOW_24H_MS = 24 * 3600_000;

// Rango de end_at elegible: citas terminadas hace entre 1 y 3 horas.
export function reviewRange(now: Date): { from: Date; to: Date } {
  return { from: new Date(now.getTime() - 3 * 3600_000), to: new Date(now.getTime() - 1 * 3600_000) };
}

// Dentro de la ventana de 24 h de WhatsApp se puede enviar texto libre (gratis).
export function insideServiceWindow(lastCustomerMsgAt: string | Date | null | undefined, now: Date): boolean {
  if (!lastCustomerMsgAt) return false;
  const age = now.getTime() - new Date(lastCustomerMsgAt).getTime();
  return age >= 0 && age < WINDOW_24H_MS;
}

export type ReviewMode = "freeform" | "template" | "skip";

export function reviewSendMode(opts: { lastCustomerMsgAt: string | null; now: Date; templateName?: string | null }): ReviewMode {
  if (insideServiceWindow(opts.lastCustomerMsgAt, opts.now)) return "freeform";
  return opts.templateName ? "template" : "skip";
}

export function reviewUrl(placeId: string): string {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
}

export function reviewText(customerName: string | null, url: string): string {
  const hi = customerName ? `¡Hola, ${customerName}!` : "¡Hola!";
  return `${hi} Qué bien que pasaras hoy por la peluquería 😊 Si te ha gustado cómo te ha quedado, nos ayudas muchísimo dejándonos 5 estrellas aquí: ${url}`;
}
