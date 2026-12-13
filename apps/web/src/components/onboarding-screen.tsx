"use client";

import { useEffect, useId, useRef } from "react";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

export const ONBOARDING_STORAGE_KEY = "cop_by_onboarding_seen";
export const OPEN_ONBOARDING_EVENT = "cop_by:open-onboarding";

export function hasSeenOnboarding() {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === "true";
}

export function markOnboardingSeen() {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ONBOARDING_STORAGE_KEY, "true");
}

export function OnboardingScreen({ onStart }: { onStart: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    dialog.scrollTop = 0;
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} onClose={() => { if (!dialogRef.current?.open) onStart(); }} className="onboarding-dialog m-0 h-[100dvh] max-h-none w-full max-w-none overflow-y-auto border-0 bg-wallet-surface p-4">
      <div className="cash-intro">
        <div className="cash-logo">copby<span>.</span></div>
        <h1 ref={titleRef} tabIndex={-1} id={titleId}>
          Pagos con QR<br/><em>en México.</em>
        </h1>
        <p>Cobra en pesos o escanea un código para pagar con dólares digitales.</p>
        <img src="/landing/barrio-copby.webp" width="1983" height="793" alt="" />
        <Button className="w-full min-h-12 gap-3 bg-wallet-brand text-wallet-on-brand hover:bg-wallet-brand-hover" onClick={() => dialogRef.current?.close()}>
          Empezar <ArrowRight size={18} aria-hidden="true"/>
        </Button>
        <small>USDC de prueba en Stellar Testnet · Los pagos bancarios usan pesos reales.</small>
      </div>
    </dialog>
  );
}
