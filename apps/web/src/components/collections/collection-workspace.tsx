"use client";
import {useEffect} from "react";
import Link from "next/link";
import {Button} from "@/components/ui/button";
import {StellarTestnetFaucet} from "@/components/stellar-testnet-faucet";
import {useStellarWallet} from "@/hooks/use-stellar-wallet";
import {CAVOS_NETWORK} from "@/lib/cavos-config";
import {rememberCollectionReturn} from "@/lib/collections/auth-return";
import {MerchantCollectionFlow} from "./merchant-collection-flow";
import {PayerCollectionFlow} from "./payer-collection-flow";

export function CollectionWorkspace({kind,guestEnabled=false}:{guestEnabled?:boolean;kind:"merchant"|"pay"}) {
  const w=useStellarWallet();
  const merchant=kind==="merchant",path=merchant?"/collections/merchant":"/collections/pay";
  useEffect(()=>{
    if(!w.bootstrapError&&(w.status==="undeployed"||w.status==="ready"&&!w.trustlineReady&&!w.balanceError))void w.ensureAccountAndTrustline().catch(()=>undefined);
  },[w.status,w.bootstrapError,w.trustlineReady,w.balanceError,w.ensureAccountAndTrustline]);
  const login=()=>{rememberCollectionReturn(sessionStorage,path);w.openModal();};
  return <div className="cash-workspace mx-auto max-w-xl space-y-6 px-4 py-8 text-wallet-ink">
    <header><Link href="/" className="inline-flex min-h-12 items-center text-sm font-semibold text-wallet-brand underline">Volver a mi cuenta</Link><h1 className="mt-3 text-2xl font-bold">{merchant?"Mi comercio":"Pagar un cobro"}</h1><p className="mt-2 text-sm leading-6 text-wallet-muted">{merchant?"Cobra en pesos y elige cómo recibir tu dinero.":"Escanea el QR, revisa el total y autoriza el pago con tu cuenta."}</p></header>
    {guestEnabled&&CAVOS_NETWORK==="testnet"&&<Link href="/collections/demo" className="inline-flex min-h-12 items-center font-semibold text-wallet-purple underline underline-offset-4">Probar sin cuenta ni dinero real</Link>}
    {w.address&&<div className="rounded-2xl bg-[#171719] p-4 text-white [&>p]:text-white/90 [&>button]:text-wallet-ink"><p className="text-sm font-semibold">{merchant?"Cuenta del comercio":"Cuenta que paga"}</p><p className="mt-1 select-all break-all font-mono text-xs text-wallet-muted">{w.address}</p><Button type="button" variant="outline" className="mt-3 min-h-12" onClick={()=>void w.logout()}>Cambiar cuenta</Button></div>}
    {!merchant&&w.status==="ready"&&w.trustlineReady&&<StellarTestnetFaucet network={CAVOS_NETWORK}/>}
    {w.authError&&<p role="alert" className="text-sm text-wallet-negative">{w.authError}</p>}
    {w.status==="loading"?<p role="status">Abriendo tu cuenta…</p>:w.status==="needs-device-approval"?<Button type="button" className="min-h-12 w-full" onClick={()=>void w.approveDeviceWithPasskey()}>Autorizar este dispositivo</Button>:w.wallet&&w.status==="ready"&&w.trustlineReady?(merchant?<MerchantCollectionFlow key={w.address} wallet={w.wallet} network={CAVOS_NETWORK}/>:<PayerCollectionFlow key={w.address} wallet={w.wallet} network={CAVOS_NETWORK}/>):w.status==="undeployed"||w.status==="ready"?<div><p role="status" className="text-sm text-wallet-muted">{w.bootstrapError||"Preparando tu cuenta para dólares digitales…"}</p><Button type="button" variant="outline" className="mt-3 min-h-12 w-full" disabled={w.bootstrapping} onClick={()=>void w.ensureAccountAndTrustline().catch(()=>undefined)}>{w.bootstrapping?"Preparando cuenta…":"Preparar cuenta"}</Button></div>:<Button type="button" className="min-h-12 w-full" onClick={login}>Entrar con mi correo</Button>}
    <p className="text-xs leading-5 text-wallet-muted">Piloto en Stellar Testnet. Para probar con personas distintas, abre cada cuenta en un perfil de navegador diferente. Los pagos desde una app bancaria utilizan pesos reales.</p>
  </div>;
}
