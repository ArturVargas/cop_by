"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {Button} from "@/components/ui/button";
import {useStellarWallet} from "@/hooks/use-stellar-wallet";
import {CollectionClient} from "@/lib/collection-client";
import {walletSigningGuard} from "@/lib/wallet-signing-guard";
import type {CollectionPaymentView} from "@/lib/collections/payment-types";
import {CollectionPaymentPanel,paymentLabel} from "./collection-payment-panel";
export function CollectionOperator({address}:{address:string}){
 const wallet=useStellarWallet(),scope=useMemo(()=>({client:null as CollectionClient|null,guard:walletSigningGuard()}),[wallet.address]),active=useRef(scope);active.current=scope;
 const [items,setItems]=useState<CollectionPaymentView[]>([]),[selected,setSelected]=useState<CollectionPaymentView|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const guard=()=>{scope.guard();if(active.current!==scope||wallet.address!==address||wallet.status!=="ready")throw Error("Entra con la cuenta Cavos del operador autorizado.");};
 useEffect(()=>{scope.client=new CollectionClient();setReady(false);setSelected(null);setItems([]);return()=>{scope.client?.dispose();scope.client=null;};},[scope]);
 const load=async()=>{if(busy)return;setBusy(true);setError("");try{guard();if(!wallet.wallet)throw Error("Entra con Cavos.");await scope.client!.authenticate(wallet.wallet,"testnet",guard);const list=await scope.client!.payments();guard();setItems(list.items);setReady(true);}catch(e){if(active.current===scope)setError(e instanceof Error?e.message:"Actualiza la lista de cobros.");}finally{if(active.current===scope)setBusy(false);}};
 useEffect(()=>{if(!ready||selected)return;let running=false,closed=false;const timer=setInterval(()=>{if(running||closed||document.visibilityState!=="visible")return;running=true;void scope.client!.payments().then(v=>{guard();if(!closed)setItems(v.items);}).catch(e=>{if(!closed)setError(e instanceof Error?e.message:"Actualiza la lista.");}).finally(()=>{running=false;});},5000);return()=>{closed=true;clearInterval(timer);};},[scope,ready,selected?.id]);
 return <main className="mx-auto max-w-xl space-y-5 px-4 py-8 text-wallet-ink"><header><h1 className="text-2xl font-bold">Operar cobros de prueba</h1><p className="mt-3 text-sm leading-6 text-wallet-muted">Cotiza el total, crea el escrow y confirma la liquidación con Freighter. En MXN, registra la recepción bancaria antes de liberar. Stellar Testnet · Comisión temporal.</p><Link href="/" className="inline-flex min-h-12 items-center text-sm font-semibold text-wallet-brand underline">Volver a COP By</Link></header>
 {error&&<p role="alert" className="text-sm text-wallet-negative">{error}</p>}
 {wallet.status!=="ready"?<Button type="button" className="min-h-12 w-full" onClick={()=>wallet.openModal()}>Entrar con Cavos</Button>:wallet.address!==address?<p role="alert">Entra con la cuenta Cavos autorizada para operar los cobros.</p>:selected?<CollectionPaymentPanel key={selected.id+wallet.address} payment={selected} client={scope.client!} walletAddress={wallet.address} wallet={wallet.wallet!} operator guard={guard} onChange={setSelected} onClose={()=>{setSelected(null);void load();}}/>:<>
 <Button type="button" variant="outline" className="min-h-12 w-full" disabled={busy} onClick={()=>void load()}>{busy?"Consultando cobros…":ready?"Actualizar cobros":"Abrir operación de cobros"}</Button>
 {ready&&<section aria-label="Cobros por operar"><h2 className="text-lg font-semibold">Cobros solicitados</h2>{items.length?<ul className="mt-3 divide-y divide-wallet-border">{items.map(p=><li key={p.id}><button type="button" className="min-h-12 w-full py-4 text-left" onClick={()=>{setError("");setSelected(p);}}><span className="block font-semibold">{p.merchantName} · {p.mxnAmount} MXN</span><span className="mt-1 block text-sm text-wallet-muted">{p.mode} · {paymentLabel(p)}</span></button></li>)}</ul>:<p className="mt-3 text-sm text-wallet-muted">Cuando alguien solicite pagar un QR de Cobrar, aparecerá aquí para cotizarlo.</p>}</section>}
 </>}
 </main>;
}
