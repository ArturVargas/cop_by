import type { RampSigningWallet } from "./wallet-ramp-client";
import type { RampNetwork } from "./ramp/types";
import type { BankInput } from "./collections/pey/client";
import type { SettlementMode, CollectionState } from "./collections/types";

export type CollectionProfile={id:string;name:string;address:string;network:RampNetwork;defaultMode:SettlementMode;version:number};
export type CollectionBankView={id:string;alias:string;name:string;clabeLast4:string;state:"registering"|"registered"|"unknown"|"rejected";codiStatus:"PENDING"|"PROCESSING"|"ACTIVE"|"ERROR"|null;checkedAt:number|null;version:number;canRefresh:boolean};
export type CollectionOrderView={id:string;merchantName:string;mode:SettlementMode;network:RampNetwork;mxnAmount:string;concept:string;state:CollectionState;version:number;createdAt:number;expiresAt:number;fundingEnabled:false;bankReceivedAt?:number};
export type CollectionQrView={orderId:string;state:"creating"|"ready"|"unknown"|"rejected";payload:string|null;shareable:boolean};
export type CollectionCapability={autoMxn?:boolean;enabled:boolean;network:RampNetwork|null;fundingEnabled:false;escrowProbeEnabled?:boolean;collectionPaymentsEnabled?:boolean;collectionOperatorAddress?:string|null;reason:string};
export type CollectionOrderInput={mxnAmount:string;concept:string;expiresInMinutes:number;merchantVersion:number};
export type CollectionIntent={key:string;input:CollectionOrderInput};
export class CollectionClientError extends Error { constructor(readonly code:string,message:string,readonly status=400){super(message);} }
type Session={address:string;network:RampNetwork;csrf:string;expiresAt:number};

export class CollectionClient {
  private csrf="";
  private disposed=false;
  private controllers=new Set<AbortController>();
  private async request<T>(path:string,body?:unknown,key?:string,method=body===undefined?"GET":"POST",authenticated=true):Promise<T>{
    if(this.disposed)throw new CollectionClientError("COLLECTION_CLOSED","La cuenta cambió. Abre Cobrar de nuevo.",409);
    if(authenticated&&!this.csrf)throw new CollectionClientError("COLLECTION_ACCESS_REQUIRED","Confirma el acceso a tu comercio.",401);
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30_000);this.controllers.add(controller);
    try{
      const result=await fetch("/api/collections/"+path,{method,credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal,headers:{...(body===undefined?{}:{"Content-Type":"application/json"}),...(authenticated&&this.csrf?{"X-Collections-CSRF":this.csrf}:{}),...(key?{"Idempotency-Key":key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
      if(this.disposed)throw new CollectionClientError("COLLECTION_CLOSED","La cuenta cambió. Abre Cobrar de nuevo.",409);
      const value=await result.json();
      if(!result.ok){if(result.status===401||value.error?.code==="INVALID_CSRF")this.csrf="";throw new CollectionClientError(value.error?.code??"COLLECTION_REQUEST_FAILED",value.error?.message??"No pudimos completar la solicitud.",result.status);}
      return value as T;
    }catch(error){
      if(error instanceof CollectionClientError)throw error;
      const message=path==="orders"&&method==="POST"?"No pudimos confirmar el resultado. Recupera el mismo cobro antes de crear otro.":path==="merchant"&&method!=="GET"?"No pudimos confirmar los cambios. Vuelve a abrir Cobrar para revisar la configuración guardada.":"No pudimos confirmar la respuesta. Revisa tu conexión y consulta el estado antes de reintentar.";
      throw new CollectionClientError("COLLECTION_RESULT_UNKNOWN",message,502);
    }
    finally{clearTimeout(timer);this.controllers.delete(controller);}
  }
  capability(){return this.request<CollectionCapability>("capabilities",undefined,undefined,"GET",false);}
  payments(){return this.request<{items:import("./collections/payment-types").CollectionPaymentView[]}>("payments");}
  payment(id:string){return this.request<import("./collections/payment-types").CollectionPaymentView>(`payments/${id}`);}
  requestPayment(payload:string){return this.request<import("./collections/payment-types").CollectionPaymentView>("payments",{payload});}
  quotePayment(id:string,version:number,operatorFeeBps:number){return this.request<import("./collections/payment-types").CollectionPaymentView>(`payments/${id}/quote`,{version,operatorFeeBps});}
  acceptPayment(id:string,version:number,quoteId:string){return this.request<import("./collections/payment-types").CollectionPaymentView>(`payments/${id}/accept`,{version,quoteId});}
  renewPaymentBankQr(id:string,version:number,previousUnpaid?:true){return this.request<import("./collections/payment-types").CollectionPaymentView>(`payments/${id}/renew-bank-qr`,{version,previousUnpaid});}
  confirmPaymentMxn(id:string,version:number,reference:string,receipt:string){return this.request<import("./collections/payment-types").CollectionPaymentView>(`payments/${id}/confirm-mxn`,{version,reference,receipt,received:true});}
  resumeMxnRelease(id:string){return this.request<import("./collections/payment-types").CollectionPaymentView>(`payments/${id}/resume-agent`,{});}
  paymentBankEvidence(id:string){return this.request<import("./collections/bank-evidence").BankEvidence>(`payments/${id}/bank-evidence`);}
  paymentAction(id:string,method:"prepare"|"sign"|"submit"|"retry"|"refresh",body:Record<string,unknown>){return this.request<import("./collections/payment-types").CollectionPaymentView>(`payments/${id}/${method}`,body);}
  probe(){return this.request<import("./escrow-probe-client").ProbeView>("escrow-probe");}
  probePrerequisites(){return this.request<import("./escrow-probe-client").ProbeView>("escrow-probe/prerequisites");}
  prepareProbe(){return this.request<import("./escrow-probe-client").ProbeView>("escrow-probe/prepare",{});}
  saveProbeSignature(signedXdr:string){return this.request<import("./escrow-probe-client").ProbeView>("escrow-probe/sign",{signedXdr});}
  submitProbe(intent:import("./collections/escrow-probe").ProbeIntent){return this.request<import("./escrow-probe-client").ProbeView>("escrow-probe/submit",intent);}
  retryProbePreparation(intent:import("./collections/escrow-probe").ProbeIntent){return this.request<import("./escrow-probe-client").ProbeView>("escrow-probe/retry-preparation",intent);}
  reconcileProbe(relayHash?:string){return this.request<import("./escrow-probe-client").ProbeView>("escrow-probe/reconcile",relayHash?{relayHash}:{});}
  async restore(address:string,network:RampNetwork){
    this.csrf="";let session:Session;
    try{session=await this.request<Session>("session",undefined,undefined,"GET",false);}catch(error){if(error instanceof CollectionClientError&&error.status===401)return false;throw error;}
    if(session.address!==address||session.network!==network||!session.csrf||!Number.isSafeInteger(session.expiresAt)||session.expiresAt<=Date.now())return false;
    this.csrf=session.csrf;return true;
  }
  async authenticate(wallet:RampSigningWallet,network:RampNetwork,guard:()=>void){
    guard();const restored=await this.restore(wallet.address,network);guard();if(restored)return;
    const challenge=await this.request<{id:string;message:string}>("challenge",{address:wallet.address,network},undefined,"POST",false);guard();
    const proof=await wallet.signMessage(challenge.message);guard();
    if(proof.curve!=="ed25519"||proof.signature.length!==64)throw new CollectionClientError("INVALID_SIGNATURE","Confirma el acceso con tu cuenta Stellar.");
    const signature=btoa(Array.from(proof.signature,byte=>String.fromCharCode(byte)).join(""));
    const session=await this.request<Session>("session",{id:challenge.id,publicKey:proof.publicKey,signature},undefined,"POST",false);guard();
    if(session.address!==wallet.address||session.network!==network||!session.csrf)throw new CollectionClientError("ACCOUNT_CHANGED","La cuenta cambió. Abre Cobrar de nuevo.",401);
    this.csrf=session.csrf;
  }
  merchant(){return this.request<CollectionProfile|null>("merchant");}
  saveMerchant(input:{name:string;defaultMode:SettlementMode},previous:CollectionProfile|null){return this.request<CollectionProfile>("merchant",previous?{...input,id:previous.id,version:previous.version}:input,undefined,previous?"PATCH":"POST");}
  bank(){return this.request<CollectionBankView|null>("bank-account");}
  registerBank(input:BankInput){return this.request<CollectionBankView>("bank-account",input);}
  linkBank(providerId:string,input:BankInput){return this.request<CollectionBankView>("bank-account/link",{providerId,...input});}
  refreshBank(){return this.request<CollectionBankView>("bank-account/refresh",{});}
  orders(){return this.request<{items:CollectionOrderView[]}>("orders");}
  order(id:string){return this.request<CollectionOrderView>("orders/"+encodeURIComponent(id));}
  resolve(payload:string){
    if(!payload.trim()||new TextEncoder().encode(payload).length>8192)return Promise.reject(new CollectionClientError("INVALID_COLLECTION_QR","Escanea o pega el código completo del cobro de COP By."));
    return this.request<CollectionOrderView>("resolve",{payload});
  }
  createOrder(input:CollectionOrderInput,key:string){return this.request<CollectionOrderView>("orders",input,key);}
  qr(id:string){return this.request<CollectionQrView|null>(`orders/${encodeURIComponent(id)}/qr`);}
  issueQr(id:string){return this.request<CollectionQrView>(`orders/${encodeURIComponent(id)}/qr`,{});}
  dispose(){this.disposed=true;this.csrf="";for(const controller of this.controllers)controller.abort();this.controllers.clear();}
}

type ContinuationStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const storageKey=(scope:string)=>"copby-collection-intent:"+scope;
function validIntent(value:unknown):value is CollectionIntent{
  if(!value||typeof value!=="object")return false;
  const v=value as CollectionIntent,b=v.input;
  return typeof v.key==="string"&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(v.key)&&!!b&&typeof b.mxnAmount==="string"&&/^\d{1,16}(?:\.\d{1,2})?$/.test(b.mxnAmount)&&typeof b.concept==="string"&&b.concept.trim().length>0&&b.concept.length<=100&&Number.isInteger(b.expiresInMinutes)&&b.expiresInMinutes>=1&&b.expiresInMinutes<=60&&Number.isSafeInteger(b.merchantVersion)&&b.merchantVersion>=0;
}
export function readCollectionIntent(storage:ContinuationStorage,scope:string):CollectionIntent|null{
  let raw:string|null;try{raw=storage.getItem(storageKey(scope));}catch{throw new CollectionClientError("COLLECTION_STORAGE_UNAVAILABLE","Permite el almacenamiento de esta sesión para recuperar tus cobros.");}
  if(raw===null)return null;
  try{if(raw.length>2048)throw Error();const value:unknown=JSON.parse(raw);if(!validIntent(value))throw Error();return value;}
  catch{throw new CollectionClientError("COLLECTION_STORAGE_INVALID","Hay un intento que no pudimos leer. Revisa tus cobros guardados antes de continuar.");}
}
export function saveCollectionIntent(storage:ContinuationStorage,scope:string,value:CollectionIntent){
  if(!validIntent(value))throw new CollectionClientError("INVALID_COLLECTION","Revisa los datos del cobro.");
  const previous=readCollectionIntent(storage,scope);
  if(previous&&JSON.stringify(previous)!==JSON.stringify(value))throw new CollectionClientError("COLLECTION_PENDING","Recupera el cobro anterior antes de crear otro.",409);
  try{const serialized=JSON.stringify(value);storage.setItem(storageKey(scope),serialized);if(storage.getItem(storageKey(scope))!==serialized)throw Error();}
  catch{throw new CollectionClientError("COLLECTION_STORAGE_UNAVAILABLE","No pudimos guardar la recuperación. Permite el almacenamiento de esta sesión y reintenta.");}
}
export function clearCollectionIntent(storage:ContinuationStorage,scope:string,key:string){
  const value=readCollectionIntent(storage,scope);if(value&&value.key!==key)throw new CollectionClientError("COLLECTION_PENDING","Hay otro cobro por recuperar.",409);
  try{storage.removeItem(storageKey(scope));}catch{throw new CollectionClientError("COLLECTION_STORAGE_UNAVAILABLE","El cobro está guardado, pero no pudimos cerrar la recuperación de esta sesión.");}
}
