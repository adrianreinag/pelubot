import { useEffect, useRef, useState } from "react";
import { callFn } from "./supabase";

// deno-lint-ignore no-explicit-any
declare const FB: any;
declare global { interface Window { FB?: unknown; fbAsyncInit?: () => void } }

function loadSdk(appId: string, version: string): Promise<void> {
  return new Promise((resolve) => {
    if (window.FB) return resolve();
    window.fbAsyncInit = () => { FB.init({ appId, autoLogAppEvents: true, xfbml: false, version }); resolve(); };
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/en_US/sdk.js"; s.async = true; document.body.appendChild(s);
  });
}

// Botón de Embedded Signup con coexistence. Usa tenantId (admin) o linkToken (enlace de un solo uso).
export function ConnectWhatsApp(props: { tenantId?: string; linkToken?: string; onDone: () => void }) {
  const [state, setState] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState("");
  const ids = useRef<{ waba_id?: string; phone_number_id?: string }>({});
  const appId = import.meta.env.VITE_META_APP_ID as string | undefined;
  const configId = import.meta.env.VITE_META_CONFIG_ID as string | undefined;
  const version = (import.meta.env.VITE_META_GRAPH_VERSION as string | undefined) ?? "v23.0";

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!/facebook\.com$/.test(new URL(e.origin).hostname)) return;
      try {
        const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (d?.type === "WA_EMBEDDED_SIGNUP" && String(d.event).startsWith("FINISH")) ids.current = { waba_id: d.data?.waba_id, phone_number_id: d.data?.phone_number_id };
      } catch { /* mensajes que no son JSON */ }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  if (!appId || !configId) return <p className="warn">Faltan VITE_META_APP_ID y VITE_META_CONFIG_ID en admin/.env.local.</p>;

  const start = async () => {
    setState("working"); setMsg("");
    try {
      await loadSdk(appId, version);
      const code: string = await new Promise((resolve, reject) => {
        FB.login((r: { authResponse?: { code?: string } }) => (r.authResponse?.code ? resolve(r.authResponse.code) : reject(new Error("Registro cancelado"))), {
          config_id: configId, response_type: "code", override_default_response_type: true,
          extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
        });
      });
      // El evento con waba_id / phone_number_id puede llegar un instante después del code.
      for (let i = 0; i < 20 && !ids.current.waba_id; i++) await new Promise((r) => setTimeout(r, 250));
      if (!ids.current.waba_id || !ids.current.phone_number_id) throw new Error("Meta no devolvió waba_id / phone_number_id");
      await callFn("meta-signup", { action: "complete", code, tenant_id: props.tenantId, link_token: props.linkToken, ...ids.current });
      setState("idle"); props.onDone();
    } catch (e) { setState("error"); setMsg((e as Error).message); }
  };

  return (
    <div>
      <button onClick={start} disabled={state === "working"}>{state === "working" ? "Conectando…" : "Conectar WhatsApp"}</button>
      {state === "error" && <p className="warn">{msg}</p>}
    </div>
  );
}
