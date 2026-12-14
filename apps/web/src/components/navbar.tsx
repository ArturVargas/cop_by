"use client";

import {usePathname} from "next/navigation";
import {guestPath} from "@/lib/collections/guest";
import { HelpCircle } from "lucide-react";

import { CavosAccountControls } from "@/components/cavos-account";
import { OPEN_ONBOARDING_EVENT } from "@/components/onboarding-screen";

export function Navbar() {
  if(usePathname()===guestPath)return null;
  return (
    <header className="cash-header">
      <div>
        <a className="cash-logo" href="/" aria-label="COP By, inicio">copby<span>.</span></a>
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
