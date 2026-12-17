import { useState } from "react";
import { supabase } from "../lib/supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { emailRedirectTo: window.location.origin } });
    if (error) setErr(error.message); else setSent(true);
  };
  return (
    <main style={{ maxWidth: 380 }}>
      <form className="card" onSubmit={submit}>
        <h2>pelubot · panel</h2>
        {sent ? <p>Te hemos enviado un enlace de acceso a {email}.</p> : (<>
          <label>Email autorizado</label>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <p><button type="submit">Enviar enlace</button></p>
          {err && <p className="warn">{err}</p>}
        </>)}
      </form>
    </main>
  );
}
