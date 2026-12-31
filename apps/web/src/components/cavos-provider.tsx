"use client";

import { PrivateWallet } from "./private-wallet";
import type { ClientView } from "@/lib/white-label/access";
import { StellarWalletProvider } from "@/hooks/use-stellar-wallet";

import { CavosProvider } from "@cavos/kit/react";

import {
  CAVOS_APP_ID,
  CAVOS_APP_SALT,
  CAVOS_ENVIRONMENT,
  CAVOS_NETWORK,
  CAVOS_REDIRECT_URI,
  isCavosConfigured,
} from "@/lib/cavos-config";

/**
 * Always mounts CavosProvider so `useCavos` is safe under the tree.
 * Without NEXT_PUBLIC_CAVOS_APP_ID, login/relayer will not work — UI shows setup.
 */
export function AppCavosProvider({ children, client }: { children: React.ReactNode; client?: ClientView }) {
  const appId = isCavosConfigured() ? CAVOS_APP_ID : "unconfigured";

  const wallet = <StellarWalletProvider>{children}</StellarWalletProvider>;
  return (
    <CavosProvider
      config={{
        appId,
        chains: ["stellar"],
        defaultChain: "stellar",
        network: CAVOS_NETWORK,
        appSalt: CAVOS_APP_SALT,
        socialRecovery: true,
        deviceApproval: "enclave",
        environment: CAVOS_ENVIRONMENT,
        redirectUri: client ? client.origin + "/" : CAVOS_REDIRECT_URI,
      }}
      modal={{
        appName: client?.name ?? "COP By",
        theme: "light",
        primaryColor: "#171717",
        providers: client ? ["email"] : ["google", "apple", "email"],
      }}
    >
      {client ? <PrivateWallet client={client}>{wallet}</PrivateWallet> : wallet}
    </CavosProvider>
  );
}
