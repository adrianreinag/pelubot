import { useEffect, useRef, useState } from "react";
import { Loader2, MessageCircle, TriangleAlert } from "lucide-react";
import { callFn } from "./supabase";
import { Button } from "@/components/ui/button";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const FB: any;
declare global { interface Window { FB?: unknown; fbAsyncInit?: () => void } }

function loadSdk(appId: string, version: string): Promise<void> {
  return new Promise((resolve) => {
    if (window.FB) return resolve();
    window.fbAsyncInit = () => { FB.init({ appId, autoLogAppEvents: true, xfbml: false, version }); resolve(); };
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/es_ES/sdk.js"; s.async = true; document.body.appendChild(s);
  });
}

export const metaConfigured = () => !!(import.meta.env.VITE_META_APP_ID && import.meta.env.VITE_META_CONFIG_ID);

// Embedded Signup con coexistence. Usa tenantId (admin) o linkToken (enlace de un solo uso).
export function ConnectWhatsApp(props: { tenantId?: string; linkToken?: string; onDone: () => void }) {
  const [state, setState] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState("");
  const ids = useRef<{ waba_id?: string; phone_number_id?: string }>({});
  const appId = import.meta.env.VITE_META_APP_ID as string | undefined;
  const configId = import.meta.env.VITE_META_CONFIG_ID as string | undefined;
  const version = (import.meta.env.VITE_META_GRAPH_VERSION as string | undefined) ?? "v23.0";

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      try { if (!/facebook\.com$/.test(new URL(e.origin).hostname)) return; } catch { return; }
      try {
        const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (d?.type === "WA_EMBEDDED_SIGNUP" && String(d.event).startsWith("FINISH")) ids.current = { waba_id: d.data?.waba_id, phone_number_id: d.data?.phone_number_id };
      } catch { /* mensajes que no son JSON */ }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  if (!appId || !configId) {
    return (
      <div className="flex gap-3 rounded-xl bg-tertiary-container p-4 text-on-tertiary-container">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" />
        <p className="type-body-md">Falta configurar la app de Meta. Añade <code>VITE_META_APP_ID</code> y <code>VITE_META_CONFIG_ID</code> en <code>admin/.env.local</code> y reinicia el panel.</p>
      </div>
    );
  }

  const start = async () => {
    setState("working"); setMsg("");
    try {
      await loadSdk(appId, version);
      const code: string = await new Promise((resolve, reject) => {
        FB.login((r: { authResponse?: { code?: string } }) => (r.authResponse?.code ? resolve(r.authResponse.code) : reject(new Error("Se ha cerrado la ventana de Meta sin terminar."))), {
          config_id: configId, response_type: "code", override_default_response_type: true,
          extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
        });
      });
      for (let i = 0; i < 20 && !ids.current.waba_id; i++) await new Promise((r) => setTimeout(r, 250));
      if (!ids.current.waba_id || !ids.current.phone_number_id) throw new Error("Meta no ha devuelto el número conectado. Vuelve a intentarlo.");
      await callFn("meta-signup", { action: "complete", code, tenant_id: props.tenantId, link_token: props.linkToken, ...ids.current });
      setState("idle"); props.onDone();
    } catch (e) { setState("error"); setMsg((e as Error).message); }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={start} disabled={state === "working"}>
        {state === "working" ? <Loader2 className="animate-spin" /> : <MessageCircle />}
        {state === "working" ? "Conectando…" : "Conectar WhatsApp"}
      </Button>
      {state === "error" && <p className="type-body-md text-error">{msg}</p>}
    </div>
  );
}
