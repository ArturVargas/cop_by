"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useCavos } from "@cavos/kit/react";
import type { ClientView } from "@/lib/white-label/access";
import { Button } from "./ui/button";

const ClientContext = createContext<ClientView | null>(null);
export const useWalletClient = () => useContext(ClientContext);

async function stillAuthorized(client: ClientView) {
  const result = await fetch("/api/private-wallet", { cache: "no-store", redirect: "error" });
  return result.ok && JSON.stringify(await result.json()) === JSON.stringify(client);
}

export function PrivateWallet({ client, children }: { client: ClientView; children: ReactNode }) {
  const { isLoading, isAuthenticated, user, logout, sendOtp, verifyOtp } = useCavos();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void stillAuthorized(client).then(ok => {
        if (!ok) setBlocked(true);
      }).catch(() => setBlocked(true));
    };
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, [client]);

  async function submit(verify: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!await stillAuthorized(client)) return setBlocked(true);
      if (verify) await verifyOtp(client.email, code.trim().toUpperCase());
      else {
        await sendOtp(client.email);
        setSent(true);
      }
      setCode("");
    } catch {
      setError(verify ? "No pudimos verificar el código. Revisa tu correo e inténtalo de nuevo." : "No pudimos enviar el código. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  if (blocked) return <div className="cash-intro"><p>Tu acceso cambió. Vuelve a entrar para continuar.</p><a href="/">Volver a entrar</a></div>;
  if (isLoading && !isAuthenticated) return <p className="p-6" role="status">Verificando tu cuenta…</p>;
  if (isAuthenticated) {
    if (user?.email?.toLowerCase() !== client.email) return <div className="cash-intro">
      <p>La sesión abierta corresponde a otro correo.</p>
      <Button onClick={() => void logout()}>Cerrar sesión</Button>
    </div>;
    return <ClientContext.Provider value={client}>{children}</ClientContext.Provider>;
  }
  return <form className="cash-intro cash-login" onSubmit={event => { event.preventDefault(); void submit(sent); }}>
    <h1>{client.name}</h1>
    <p>{sent ? "Escribe el código de tu wallet que enviamos a" : "Acceso por invitación para"} <strong>{client.email}</strong></p>
    {sent && <label>Código de la wallet
      <input className="block w-full rounded border p-3" autoComplete="one-time-code" required
        value={code} onChange={e=>setCode(e.target.value.replace(/[\s-]/g,""))} minLength={9} maxLength={9}/>
    </label>}
    {error && <p role="alert">{error}</p>}
    <Button type="submit" disabled={busy}>{busy ? "Un momento…" : sent ? "Entrar" : "Recibir código de acceso"}</Button>
    {sent && <Button type="button" variant="outline" disabled={busy} onClick={()=>void submit(false)}>Reenviar código</Button>}
    <a href="/cdn-cgi/access/logout">Salir</a>
  </form>;
}
