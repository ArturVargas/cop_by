"use client";
import { useStellarWallet } from "@/hooks/use-stellar-wallet";
import { CAVOS_NETWORK } from "@/lib/cavos-config";
import { MerchantCollectionFlow } from "./collections/merchant-collection-flow";
export function StellarCollectPanel() {
  const {wallet,status}=useStellarWallet();
  if(!wallet||status!=="ready")return <p className="text-sm text-wallet-muted">Prepara tu cuenta Stellar antes de abrir tu comercio.</p>;
  return <MerchantCollectionFlow key={`${CAVOS_NETWORK}:${wallet.address}`} wallet={wallet} network={CAVOS_NETWORK}/>;
}
