import { useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, LinkIcon } from "lucide-react";
import { useState } from "react";
import { ConnectWhatsApp } from "@/lib/whatsappSignup";
import { callFn } from "@/lib/supabase";
import { BrandMark } from "@/components/app-shell";

// Página pública del enlace temporal: el dueño conecta su WhatsApp sin acceso al panel.
export default function Connect() {
  const { token = "" } = useParams();
  const [done, setDone] = useState(false);
  const info = useQuery({ queryKey: ["link", token], retry: false, queryFn: () => callFn<{ tenant_name: string }>("meta-signup", { action: "link_info", link_token: token }) });
  return (
    <div className="grid min-h-dvh place-items-center bg-surface px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center gap-3"><BrandMark /><span className="type-title-lg">Cardan Agents</span></div>
        <div className="rounded-2xl border border-outline-variant bg-card p-7">
          {info.isLoading && <Loader2 className="size-6 animate-spin text-primary" />}
          {info.error && (
            <div className="flex flex-col items-start gap-3">
              <span className="grid size-12 place-items-center rounded-xl bg-error-container text-on-error-container"><LinkIcon className="size-5" /></span>
              <h1 className="type-headline-sm">Este enlace ya no sirve</h1>
              <p className="type-body-md text-on-surface-variant">Los enlaces caducan a las 24 horas y solo se pueden usar una vez. Pide uno nuevo a quien te lo envió.</p>
            </div>
          )}
          {info.data && (done ? (
            <div className="flex flex-col items-start gap-3">
              <span className="grid size-12 place-items-center rounded-xl bg-success-container text-on-success-container"><CheckCircle2 className="size-6" /></span>
              <h1 className="type-headline-sm">WhatsApp conectado</h1>
              <p className="type-body-md text-on-surface-variant">Sigue usando la app WhatsApp Business como siempre. Ya puedes cerrar esta página.</p>
            </div>
          ) : (
            <div className="flex flex-col items-start gap-4">
              <h1 className="type-headline-sm">Conecta el WhatsApp de {info.data.tenant_name}</h1>
              <ul className="list-disc space-y-1.5 pl-5 type-body-md text-on-surface-variant">
                <li>Mantienes tu número y tu app WhatsApp Business.</li>
                <li>El asistente responde a las clientas y reserva en tu calendario.</li>
                <li>Si escribes tú a una clienta, el asistente se calla en esa conversación.</li>
              </ul>
              <p className="type-body-md text-on-surface-variant">Ten el móvil a mano: Meta te pedirá escanear un código desde la app.</p>
              <ConnectWhatsApp linkToken={token} onDone={() => setDone(true)} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
