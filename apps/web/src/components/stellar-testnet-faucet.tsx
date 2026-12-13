import { buttonVariants } from "@/components/ui/button";
import type { CavosNetwork } from "@/lib/cavos-config";

export function StellarTestnetFaucet({ network }: { network: CavosNetwork }) {
  if (network !== "testnet") return null;

  return (
    <div className="space-y-2">
      <p className="text-sm leading-6 text-wallet-muted">
        Copia tu dirección pública. En Circle, elige USDC y Stellar Testnet y pega tu dirección.
      </p>
      <a href="https://faucet.circle.com/" className={buttonVariants({ variant: "outline", className: "min-h-11 w-full" })}>
        Obtener USDC de prueba
      </a>
    </div>
  );
}
