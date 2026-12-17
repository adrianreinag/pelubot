import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import Login from "./pages/Login";
import Wizard from "./pages/Wizard";
import Tenants from "./pages/Tenants";
import Conversations from "./pages/Conversations";
import Connect from "./pages/Connect";

type Tab = "wizard" | "tenants" | "conversations";

export default function App() {
  // Página pública del enlace temporal de un solo uso: /connect/<token>
  const m = /^\/connect\/([A-Za-z0-9]+)$/.exec(window.location.pathname);
  if (m) return <Connect token={m[1]} />;

  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tab, setTab] = useState<Tab>("tenants");
  const [wizardTenant, setWizardTenant] = useState<string | null>(new URLSearchParams(window.location.search).get("tenant"));

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setIsAdmin(false); return; }
    supabase.rpc("is_admin").then(({ data }) => setIsAdmin(data === true));
  }, [session]);

  useEffect(() => { if (wizardTenant && session) setTab("wizard"); }, [wizardTenant, session]);

  if (!ready) return null;
  if (!session) return <Login />;
  if (!isAdmin) return <main><div className="card"><p className="warn">Tu email ({session.user.email}) no está autorizado.</p><button onClick={() => supabase.auth.signOut()}>Salir</button></div></main>;

  return (
    <>
      <header>
        <h1>pelubot</h1>
        <nav>
          {(["tenants", "conversations", "wizard"] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {{ tenants: "Establecimientos", conversations: "Conversaciones", wizard: "Alta rápida" }[t]}
            </button>
          ))}
        </nav>
        <span className="spacer" />
        <span>{session.user.email}</span>
        <button className="ghost" onClick={() => supabase.auth.signOut()}>Salir</button>
      </header>
      <main>
        {tab === "wizard" && <Wizard initialTenantId={wizardTenant} onFinish={() => { setWizardTenant(null); window.history.replaceState({}, "", "/"); setTab("tenants"); }} />}
        {tab === "tenants" && <Tenants onContinueSetup={(id) => { setWizardTenant(id); setTab("wizard"); }} />}
        {tab === "conversations" && <Conversations />}
      </main>
    </>
  );
}
