import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/app-shell";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (error) setErr(/invalid login credentials/i.test(error.message) ? "Email o contraseña incorrectos." : error.message);
  };
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col justify-between border-b border-outline-variant bg-card p-8 lg:border-r lg:border-b-0 lg:p-14">
        <div className="flex items-center gap-2.5"><BrandMark /><span className="type-title-md">Cardan Agents</span></div>
        <div className="my-12 lg:my-0">
          <p className="type-display-sm max-w-[18ch]">El bot de citas de tus peluquerías, configurado desde un sitio.</p>
          <p className="mt-4 max-w-[48ch] type-body-lg text-on-surface-variant">Da de alta salones nuevos en tres pasos, ajusta sus servicios y el tono del bot, y vigila que WhatsApp y Google Calendar sigan conectados.</p>
        </div>
        <p className="hidden type-body-sm text-on-surface-variant lg:block">Panel interno. Solo para administradores.</p>
      </div>
      <div className="grid place-items-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm">
          <h1 className="type-headline-sm">Entrar</h1>
          <Label htmlFor="email" className="mt-8 mb-2 block type-label-lg">Email</Label>
          <Input id="email" type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" />
          <Label htmlFor="password" className="mt-4 mb-2 block type-label-lg">Contraseña</Label>
          <div className="relative">
            <Input id="password" type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="pr-11" />
            <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-1.5 -translate-y-1/2 text-on-surface-variant" onClick={() => setShow(!show)} aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}>{show ? <EyeOff /> : <Eye />}</Button>
          </div>
          {err && <p className="mt-3 type-body-md text-error" role="alert">{err}</p>}
          <Button type="submit" className="mt-6 w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Entrar</Button>
          <p className="mt-4 type-body-sm text-on-surface-variant">¿Olvidaste la contraseña? Pide a otro administrador que te ponga una nueva desde Ajustes.</p>
        </form>
      </div>
    </div>
  );
}
