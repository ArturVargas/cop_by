"use client";

import { useEffect, useState } from "react";
import { MoveRight } from "lucide-react";
import { inMiniPay, pesosUrl } from "./minipay";

const destinations = { pesos: pesosUrl, dolares: "https://stellar.copby.money/" };
type Choice = keyof typeof destinations;
const key = "copby:wallet-choice";

function readChoice(): Choice | null {
  try {
    const value = localStorage.getItem(key);
    if (value === "pesos" || value === "dolares") return value;
  } catch { /* Storage is optional in private browsers. */ }
  return null;
}

export function AppEntry({ className, label = "Ir a la app" }: { className?: string; label?: string }) {
  const [choice, setChoice] = useState<Choice | null>(null);
  useEffect(() => {
    const refresh = () => setChoice(readChoice());
    refresh();
    window.addEventListener("pageshow", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return <a className={className} href={choice ? destinations[choice] : "/empezar"}
    onClick={event => {
      if (inMiniPay()) event.currentTarget.href = pesosUrl;
    }}>{label}<MoveRight aria-hidden="true"/></a>;
}

export function WalletChoice({ currency }: { currency: Choice }) {
  return <a className="landing-button" href={destinations[currency]} onClick={event => {
    if (inMiniPay()) {
      event.currentTarget.href = pesosUrl;
      return;
    }
    try { localStorage.setItem(key, currency); } catch { /* Continue without saving. */ }
  }}>Continuar con {currency === "pesos" ? "pesos" : "dólares"}<MoveRight aria-hidden="true"/></a>;
}
