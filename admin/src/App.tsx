import { Navigate, Route, Routes } from "react-router";
import { Loader2 } from "lucide-react";
import { useIsAdmin, useSession } from "@/hooks/use-auth";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import Login from "@/pages/login";
import Connect from "@/pages/connect";
import Overview from "@/pages/overview";
import Conversations from "@/pages/conversations";
import Bookings from "@/pages/bookings";
import Tenants from "@/pages/tenants";
import TenantDetail from "@/pages/tenant-detail";
import Onboarding from "@/pages/onboarding";
import Settings from "@/pages/settings";
import NotFound from "@/pages/not-found";

function Splash() {
  return <div className="grid min-h-dvh place-items-center bg-surface"><Loader2 className="size-6 animate-spin text-primary" /></div>;
}

function Guarded() {
  const { session, ready } = useSession();
  const admin = useIsAdmin(!!session);
  if (!ready || (session && admin.isLoading)) return <Splash />;
  if (!session) return <Login />;
  if (!admin.data) {
    return (
      <div className="grid min-h-dvh place-items-center bg-surface px-6">
        <div className="max-w-md rounded-xl bg-surface-container-high p-8">
          <h1 className="type-headline-sm">Este email no tiene acceso</h1>
          <p className="mt-2 type-body-md text-on-surface-variant">{session.user.email} no está en la lista de administradores. Pide a un administrador que te añada desde Ajustes.</p>
          <Button className="mt-6" variant="tonal" onClick={() => supabase.auth.signOut()}>Usar otro email</Button>
        </div>
      </div>
    );
  }
  return (
    <Routes>
      <Route element={<AppShell email={session.user.email ?? ""} />}>
        <Route index element={<Overview />} />
        <Route path="conversaciones" element={<Conversations />} />
        <Route path="conversaciones/:id" element={<Conversations />} />
        <Route path="citas" element={<Bookings />} />
        <Route path="peluquerias" element={<Tenants />} />
        <Route path="peluquerias/:id" element={<TenantDetail />} />
        <Route path="peluquerias/:id/:tab" element={<TenantDetail />} />
        <Route path="alta" element={<Onboarding />} />
        <Route path="alta/:id" element={<Onboarding />} />
        <Route path="ajustes" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <Routes>
      {/* Enlace temporal de un solo uso para que el dueño conecte su WhatsApp. Público. */}
      <Route path="/connect/:token" element={<Connect />} />
      {/* Vuelta de Google OAuth: el backend redirige a /?google=ok&tenant=... */}
      <Route path="/*" element={<GoogleReturn><Guarded /></GoogleReturn>} />
    </Routes>
  );
}

function GoogleReturn({ children }: { children: React.ReactNode }) {
  const p = new URLSearchParams(window.location.search);
  const tenant = p.get("tenant");
  if (p.get("google") && tenant && window.location.pathname === "/") {
    return <Navigate to={`/alta/${tenant}?google=${p.get("google")}${p.get("reason") ? `&reason=${encodeURIComponent(p.get("reason")!)}` : ""}`} replace />;
  }
  return <>{children}</>;
}
