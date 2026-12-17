import { CheckCircle2, CircleDashed, CircleSlash, PauseCircle, TriangleAlert, Hand } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { isOnboarded, type Tenant } from "@/lib/supabase";
import { isPausedNow, minutesLeft } from "@/lib/format";

export function TenantStatus({ t }: { t: Tenant }) {
  if (!isOnboarded(t)) return <Badge variant="secondary"><CircleDashed /> Alta a medias</Badge>;
  if (t.panel_paused) return <Badge variant="warning"><PauseCircle /> Pausada</Badge>;
  if (!t.is_active) return <Badge variant="secondary"><CircleSlash /> Inactiva</Badge>;
  return <Badge variant="success"><CheckCircle2 /> Atendiendo</Badge>;
}

export function ConnectionStatus({ status, label, error }: { status: "ok" | "error" | "unknown"; label: string; error?: string | null }) {
  if (status === "ok") return <Badge variant="success" title={label}><CheckCircle2 /> {label}</Badge>;
  if (status === "error") return <Badge variant="destructive" title={error ?? ""}><TriangleAlert /> {label}</Badge>;
  return <Badge variant="secondary"><CircleDashed /> {label}</Badge>;
}

export function ConversationFlags({ needsHuman, pausedUntil }: { needsHuman: boolean; pausedUntil: string | null }) {
  return (
    <>
      {needsHuman && <Badge variant="destructive"><Hand /> Para el dueño</Badge>}
      {!needsHuman && isPausedNow(pausedUntil) && <Badge variant="warning"><PauseCircle /> Bot en pausa · {minutesLeft(pausedUntil)} min</Badge>}
    </>
  );
}
