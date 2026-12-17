import { useState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/app-shell";

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setState("sending");
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { emailRedirectTo: window.location.origin } });
    if (error) { setErr(error.message); setState("idle"); } else setState("sent");
  };
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col justify-between border-b border-outline-variant bg-card p-8 lg:border-r lg:border-b-0 lg:p-14">
        <div className="flex items-center gap-2.5"><BrandMark /><span className="type-title-md">pelubot</span></div>
        <div className="my-12 lg:my-0">
          <p className="type-display-sm max-w-[18ch]">El bot de citas de tus peluquerías, configurado desde un sitio.</p>
          <p className="mt-4 max-w-[48ch] type-body-lg text-on-surface-variant">Da de alta salones nuevos en tres pasos, ajusta sus servicios y el tono del bot, y vigila que WhatsApp y Google Calendar sigan conectados.</p>
        </div>
        <p className="hidden type-body-sm text-on-surface-variant lg:block">Panel interno. Solo para administradores.</p>
      </div>
      <div className="grid place-items-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm">
          {state === "sent" ? (
            <div className="flex flex-col items-start gap-3">
              <span className="grid size-12 place-items-center rounded-xl bg-primary-container text-on-primary-container"><MailCheck className="size-5" /></span>
              <h1 className="type-headline-sm">Revisa tu correo</h1>
              <p className="type-body-md text-on-surface-variant">Hemos enviado un enlace de acceso a <strong className="text-on-surface">{email}</strong>. Caduca en una hora.</p>
              <Button type="button" variant="ghost" className="-ml-3" onClick={() => setState("idle")}>Usar otro email</Button>
            </div>
          ) : (
            <>
              <h1 className="type-headline-sm">Entrar</h1>
              <p className="mt-1 type-body-md text-on-surface-variant">Te enviamos un enlace al correo; no hace falta contraseña.</p>
              <Label htmlFor="email" className="mt-8 mb-2 block type-label-lg">Email</Label>
              <Input id="email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" />
              {err && <p className="mt-2 type-body-md text-error">{err}</p>}
              <Button type="submit" className="mt-6 w-full" disabled={state === "sending"}>{state === "sending" && <Loader2 className="animate-spin" />}Enviar enlace de acceso</Button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
