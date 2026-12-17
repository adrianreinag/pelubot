import { useEffect, useState } from "react";
import { ConnectWhatsApp } from "../lib/whatsappSignup";
import { callFn } from "../lib/supabase";

// Página pública del enlace temporal: el dueño conecta su WhatsApp sin acceso al panel.
export default function Connect({ token }: { token: string }) {
  const [name, setName] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => { callFn<{ tenant_name: string }>("meta-signup", { action: "link_info", link_token: token }).then((r) => setName(r.tenant_name)).catch((e) => setErr(e.message)); }, [token]);
  return (
    <main style={{ maxWidth: 480 }}>
      <div className="card">
        <h2>Conectar WhatsApp{name ? ` · ${name}` : ""}</h2>
        {err && <p className="warn">{err}</p>}
        {done ? <p>✅ Listo. Ya puedes cerrar esta página.</p> : name !== null && (<>
          <p>Seguirás usando tu app WhatsApp Business como siempre. Pulsa el botón y sigue los pasos de Meta.</p>
          <ConnectWhatsApp linkToken={token} onDone={() => setDone(true)} />
        </>)}
      </div>
    </main>
  );
}
