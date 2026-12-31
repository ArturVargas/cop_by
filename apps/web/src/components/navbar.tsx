"use client";
import { useWalletClient } from "./wallet-client";

import { HelpCircle } from "lucide-react";

import { CavosAccountControls } from "@/components/cavos-account";
import { OPEN_ONBOARDING_EVENT } from "@/components/onboarding-screen";

export function Navbar() {
  const client = useWalletClient();
  return (
    <header className="cash-header">
      <div>
        <a className="cash-logo" href="/" aria-label={client ? client.name + ", inicio" : "COP By, inicio"}>{client?.name ?? "copby"}<span>.</span></a>
        <div className="flex items-center gap-2">
          <CavosAccountControls />
          <button
            type="button"
            aria-label="Ayuda"
            onClick={() =>
              window.dispatchEvent(new CustomEvent(OPEN_ONBOARDING_EVENT))
            }
            className="grid h-11 w-11 place-items-center rounded-full border border-wallet-border bg-wallet-card text-wallet-muted"
          >
            <HelpCircle className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </header>
  );
}
