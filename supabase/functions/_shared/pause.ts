// Pausa del bot cuando el dueño escribe desde su móvil (eco de coexistence).
export function pauseUntil(now: Date, minutes: number): Date {
  return new Date(now.getTime() + minutes * 60_000);
}

export function isPaused(botPausedUntil: string | Date | null | undefined, now: Date): boolean {
  if (!botPausedUntil) return false;
  return now.getTime() < new Date(botPausedUntil).getTime();
}

export function pausedMinutesLeft(botPausedUntil: string | Date | null | undefined, now: Date): number {
  if (!isPaused(botPausedUntil, now)) return 0;
  return Math.ceil((new Date(botPausedUntil!).getTime() - now.getTime()) / 60_000);
}

export type Gate = { respond: true } | { respond: false; reason: "tenant_inactive" | "panel_paused" | "global_pause" | "owner_pause" | "needs_human" };

// Decide si el bot puede contestar. El orden importa: primero lo más "global".
export function botGate(opts: {
  tenantActive: boolean;
  tenantPanelPaused: boolean;
  globalPause: boolean;
  botPausedUntil: string | null;
  now: Date;
}): Gate {
  if (opts.globalPause) return { respond: false, reason: "global_pause" };
  if (!opts.tenantActive) return { respond: false, reason: "tenant_inactive" };
  if (opts.tenantPanelPaused) return { respond: false, reason: "panel_paused" };
  if (isPaused(opts.botPausedUntil, opts.now)) return { respond: false, reason: "owner_pause" };
  return { respond: true };
}
