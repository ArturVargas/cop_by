"use client";

import { useEffect, useState } from "react";
import { WalletRampError, type RampDestination, type WalletRampClient } from "@/lib/wallet-ramp-client";
import { Button } from "./ui/button";

export function destinationReady(destination: RampDestination) {
  return destination.status === "verified" && destination.active && !!destination.holder;
}

export function VerificationSpinner() {
  return <span aria-hidden="true" className="inline-block h-5 w-5 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" />;
}

export function DestinationVerification({ destination, client, onResult }: {
  destination: RampDestination;
  client: WalletRampClient;
  onResult: (result: RampDestination) => void;
}) {
  const { id, currency, status, active } = destination;
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<"checking" | "slow" | "offline">("checking");
  const target = currency === "MXN" ? "la CLABE" : currency === "BRL" ? "la llave Pix" : "la llave Bre-B";
  const rejected = status === "rejected" || (status === "verified" && !active);

  useEffect(() => {
    if (rejected) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.now() + 90_000;
    const timeout = setTimeout(() => {
      cancelled = true;
      clearTimeout(timer);
      setPhase("slow");
    }, 90_000);

    async function check() {
      if (cancelled || Date.now() >= deadline) return;
      try {
        const next = await client.request<RampDestination>(`destinations/${id}`);
        if (cancelled) return;
        if (next.id !== id || next.currency !== currency) {
          clearTimeout(timeout);
          setPhase("offline");
          return;
        }
        if (next.status !== "pending" && !(next.status === "verified" && next.active && !next.holder)) {
          clearTimeout(timeout);
          onResult(next);
          return;
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof WalletRampError && error.status < 500 && !["DESTINATION_BUSY", "DESTINATION_STALE"].includes(error.code)) {
          clearTimeout(timeout);
          setPhase("offline");
          return;
        }
      }
      timer = setTimeout(check, 5000);
    }
    timer = setTimeout(check, attempt ? 0 : 5000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(timeout);
    };
  }, [attempt, client, currency, id, onResult, rejected]);

  return <div className="space-y-3">
    <div role="status" className="flex items-start gap-3 rounded-xl bg-wallet-surface p-4 text-sm text-wallet-ink">
      {!rejected && phase === "checking" && <VerificationSpinner />}
      <div>
        {rejected ? `No se pudo validar ${target}. Revisa los datos del destinatario.`
          : phase === "slow" ? "La verificación está tardando más de lo habitual. Puedes volver a consultar sin ingresar los datos otra vez."
          : phase === "offline" ? "No pudimos consultar el estado de la verificación."
          : <><strong>Estamos verificando {target}…</strong><p className="mt-1">Puede tardar alrededor de un minuto. Esta pantalla se actualizará automáticamente.</p></>}
      </div>
    </div>
    {!rejected && phase !== "checking" && <Button type="button" className="h-12 w-full" onClick={() => {
      setPhase("checking");
      setAttempt(value => value + 1);
    }}>Volver a consultar</Button>}
  </div>;
}
