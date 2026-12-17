import { useQuery } from "@tanstack/react-query";
import { supabase, TENANT_COLS, unwrap, type Tenant } from "@/lib/supabase";

export function useTenants() {
  return useQuery({
    queryKey: ["tenants"],
    queryFn: async () => unwrap(await supabase.from("tenants").select(TENANT_COLS).order("created_at")) as unknown as Tenant[],
  });
}

export function useTenant(id: string | undefined) {
  return useQuery({
    queryKey: ["tenant", id], enabled: !!id,
    queryFn: async () => unwrap(await supabase.from("tenants").select(TENANT_COLS).eq("id", id!).single()) as unknown as Tenant,
  });
}

export function useGlobalPause() {
  return useQuery({
    queryKey: ["global_pause"],
    queryFn: async () => (unwrap(await supabase.from("app_settings").select("value").eq("key", "global_pause").maybeSingle()) as { value: unknown } | null)?.value === true,
  });
}

// Refresca un mapa nombre por id, útil para etiquetar filas.
export function useTenantNames() {
  const q = useTenants();
  return Object.fromEntries((q.data ?? []).map((t) => [t.id, t.name])) as Record<string, string>;
}
