"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {Button} from "@/components/ui/button";
import {useStellarWallet} from "@/hooks/use-stellar-wallet";
import {CollectionClient} from "@/lib/collection-client";
import {rememberCollectionReturn} from "@/lib/collections/auth-return";
import {walletSigningGuard} from "@/lib/wallet-signing-guard";
import type {CollectionPaymentView} from "@/lib/collections/payment-types";
import {CollectionPaymentPanel,paymentLabel} from "./collection-payment-panel";
export function CollectionOperator({address}:{address:string}){
 const wallet=useStellarWallet(),scope=useMemo(()=>({client:null as CollectionClient|null,guard:walletSigningGuard()}),[wallet.address]),active=useRef(scope);active.current=scope;
 const [items,setItems]=useState<CollectionPaymentView[]>([]),[selected,setSelected]=useState<CollectionPaymentView|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const guard=()=>{scope.guard();if(active.current!==scope||!wallet.address||wallet.status!=="ready")throw Error("Entra con la cuenta Cavos del operador autorizado.");};
 useEffect(()=>{scope.client=new CollectionClient();setReady(false);setSelected(null);setItems([]);return()=>{scope.client?.dispose();scope.client=null;};},[scope]);
 useEffect(()=>{if(!wallet.bootstrapError&&(wallet.status==="undeployed"||wallet.status==="ready"&&!wallet.trustlineReady&&!wallet.balanceError))void wallet.ensureAccountAndTrustline().catch(()=>undefined);},[wallet.status,wallet.trustlineReady,wallet.bootstrapError,wallet.balanceError,wallet.ensureAccountAndTrustline]);
 const load=async()=>{if(busy)return;setBusy(true);setError("");try{guard();if(!wallet.wallet)throw Error("Entra con Cavos.");await scope.client!.authenticate(wallet.wallet,"testnet",guard);const list=await scope.client!.payments();guard();setItems(list.items.filter(p=>p.operatorAccount===wallet.address));setReady(true);}catch(e){if(active.current===scope)setError(e instanceof Error?e.message:"Actualiza la lista de cobros.");}finally{if(active.current===scope)setBusy(false);}};
 useEffect(()=>{if(!ready||selected)return;let running=false,closed=false;const timer=setInterval(()=>{if(running||closed||document.visibilityState!=="visible")return;running=true;void scope.client!.payments().then(v=>{guard();if(!closed)setItems(v.items.filter(p=>p.operatorAccount===wallet.address));}).catch(e=>{if(!closed)setError(e instanceof Error?e.message:"Actualiza la lista.");}).finally(()=>{running=false;});},5000);return()=>{closed=true;clearInterval(timer);};},[scope,ready,selected?.id]);
 return <div className="mx-auto max-w-xl space-y-5 px-4 py-8 text-wallet-ink"><header><h1 className="text-2xl font-bold">Operador</h1><p className="mt-3 text-sm leading-6 text-wallet-muted">Atiende un cobro, publica tu comisión y confirma que el comercio recibió sus pesos. Autoriza cada paso con tu cuenta.</p><Link href="/" className="inline-flex min-h-12 items-center text-sm font-semibold text-wallet-brand underline">Mi cuenta</Link></header>
 {wallet.address&&<div className="border-y border-wallet-border py-3"><p className="text-sm font-semibold">Cuenta del operador</p><p className="mt-1 break-all font-mono text-xs text-wallet-muted">{wallet.address}</p><Button type="button" variant="outline" className="mt-3 min-h-12" onClick={()=>void wallet.logout()}>Cambiar cuenta</Button></div>}
 <p className="text-xs leading-5 text-wallet-muted">Stellar Testnet · Fondos de prueba. Usa un perfil de navegador distinto al del pagador. El pago desde tu banco utiliza pesos reales.</p>
 {error&&<p role="alert" className="text-sm text-wallet-negative">{error}</p>}
 {wallet.status==="undeployed"||wallet.status==="ready"&&!wallet.trustlineReady?<div><p role="status">{wallet.bootstrapError||"Preparando cuenta del operador…"}</p><Button type="button" className="mt-3 min-h-12 w-full" disabled={wallet.bootstrapping} onClick={()=>void wallet.ensureAccountAndTrustline().catch(()=>undefined)}>Preparar cuenta</Button></div>:wallet.status!=="ready"?<Button type="button" className="min-h-12 w-full" onClick={()=>{rememberCollectionReturn(sessionStorage,"/collections/operator");wallet.openModal();}}>Entrar con mi correo</Button>:selected?<CollectionPaymentPanel key={selected.id+wallet.address} payment={selected} client={scope.client!} walletAddress={wallet.address!} wallet={wallet.wallet!} operator guard={guard} onChange={setSelected} onClose={()=>{setSelected(null);void load();}}/>:<>
 <Button type="button" variant="outline" className="min-h-12 w-full" disabled={busy} onClick={()=>void load()}>{busy?"Consultando cobros…":ready?"Actualizar cobros":"Abrir operación de cobros"}</Button>
 {wallet.address!==address&&<p className="text-sm text-wallet-muted">Esta cuenta solo puede operar los cobros que tenga asignados. Para nuevos cobros, entra con la cuenta de operador autorizada.</p>}
 {ready&&<section aria-label="Cobros por operar"><h2 className="text-lg font-semibold">Cobros solicitados</h2>{items.length?<ul className="mt-3 divide-y divide-wallet-border">{items.map(p=><li key={p.id}><button type="button" className="min-h-12 w-full py-4 text-left" onClick={()=>{setError("");setSelected(p);}}><span className="block font-semibold">{p.merchantName} · {p.mxnAmount} MXN</span><span className="mt-1 block text-sm text-wallet-muted">{p.mode} · {paymentLabel(p)}</span></button></li>)}</ul>:<p className="mt-3 text-sm text-wallet-muted">Cuando alguien solicite pagar un QR de Cobrar, aparecerá aquí para cotizarlo.</p>}</section>}
 </>}
 </div>;
}
