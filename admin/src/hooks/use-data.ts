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

export type TenantStats = { tenant_id: string; bookings_month: number; reviews_sent_month: number; tokens_in_month: number; tokens_out_month: number };

// Uso del mes en curso por peluquería, indexado por id.
export function useTenantStats() {
  return useQuery({
    queryKey: ["tenant_stats"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("tenant_stats");
      if (error) throw error;
      return Object.fromEntries((data as TenantStats[]).map((s) => [s.tenant_id, s])) as Record<string, TenantStats>;
    },
  });
}
