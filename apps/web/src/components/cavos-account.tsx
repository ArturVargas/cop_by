"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LogOut, User, ArrowLeftRight } from "lucide-react";


import { useStellarWallet } from "@/hooks/use-stellar-wallet";

export function CavosAccountControls() {
  const {
    configured,
    status,
    logout,
    isAuthenticated,
  } = useStellarWallet();
  const [menuOpen, setMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  if (!configured) {
    return (
      <span className="inline-flex h-11 items-center rounded-full border border-wallet-warning bg-wallet-warning-soft px-3 text-xs font-semibold text-wallet-ink">
        Cuenta no disponible
      </span>
    );
  }

  if (status === "loading") {
    return (
      <span className="inline-flex h-11 items-center rounded-full border border-wallet-border bg-wallet-card px-3 text-xs font-semibold text-wallet-muted">
        Cargando
      </span>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div ref={accountRef} className="relative flex items-center gap-1.5" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMenuOpen(false); }}>
      <button
        type="button"
        ref={buttonRef}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        aria-label="Cuenta"
        onClick={() => setMenuOpen((open) => !open)}
        className="inline-flex h-11 items-center rounded-full border border-wallet-border bg-wallet-card px-3 text-xs font-semibold text-wallet-ink"
      >
        <User size={18} aria-hidden="true"/>
      </button>
      {menuOpen && (
        <div id={menuId} className="absolute right-0 top-12 z-50 w-52 rounded-[8px] border border-wallet-border bg-wallet-card p-1 shadow-sm">
          <a href="https://copby.money/empezar" className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-wallet-surface">
            <ArrowLeftRight size={16} aria-hidden="true"/> Cambiar de cuenta
          </a>
          <button
            type="button"
            onClick={() => {
              logout();
              setMenuOpen(false);
            }}
            className="flex min-h-11 w-full items-center gap-2 rounded-[6px] px-3 py-2 text-left text-xs font-semibold text-wallet-ink hover:bg-wallet-surface"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );
}
