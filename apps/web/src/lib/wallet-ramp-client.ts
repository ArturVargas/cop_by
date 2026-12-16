import type { SpeiQuota } from "./spei";
import type { BankPaymentHistory } from "./bank-payment-history";
import type { TucopPayLimits } from "./tucop-pay-limits";
import type { publicOperation } from "./ramp/service";
import type { FundingAttempt,RampNetwork } from "./ramp/types";
export type WalletRampOperation=ReturnType<typeof publicOperation>;
export type RampDestination={id:string;currency:"BRL"|"COP"|"MXN";status:string;active:boolean;holder:{name:string;bank?:string;documentLast4?:string}|null;holderRevision:string;confirmed:boolean;keyMasked?:string};
export type RampCapability={enabled:boolean;network:RampNetwork;reason?:string|null};
export type RampSigningWallet={address:string;signMessage:(message:string)=>Promise<{curve:string;publicKey:string;signature:Uint8Array}>};
export class WalletRampError extends Error {constructor(readonly code:string,message:string,readonly status:number){super(message);}}
function paymentMessage(code:string, message:string) {
 switch (code) {
  case "STELLAR_ACCOUNT_UNAVAILABLE": return "No pudimos verificar tu saldo. Actualízalo e intenta de nuevo.";
  case "UNSUPPORTED_FEE_WALLET": return "No podemos procesar la comisión de este pago. Contacta a soporte antes de continuar.";
  case "TUCOP_PAYMENT_CREATING": return "Estamos preparando tu pago. Consulta el estado en unos momentos.";
  case "TUCOP_AMOUNT_BELOW_MINIMUM":
   return message.replace(" desde Stellar","").replace(" de TuCOP","").replace(" USDC"," USD");
 }
 if (/TuCOP|Stellar|USDC|Cavos/i.test(message)) {
  return "No pudimos completar la solicitud. Consulta el estado del pago antes de reintentar.";
 }
 return message;
}
export class WalletRampClient {
 private csrf="";
 async request<T>(path:string,body?:unknown,key?:string,method=body===undefined?"GET":"POST"):Promise<T>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{
   const result=await fetch("/api/wallet-ramp/"+path,{method,credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal,headers:{...(body!==undefined?{"Content-Type":"application/json"}:{}),...(method!=="GET"&&this.csrf?{"X-Ramp-CSRF":this.csrf}:{}),...(key?{"Idempotency-Key":key}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
   const value=await result.json();if(!result.ok)throw new WalletRampError(value.error?.code??"REQUEST_FAILED",paymentMessage(value.error?.code,value.error?.message??"No pudimos completar la solicitud."),result.status);return value as T;
  }catch(error){if(error instanceof WalletRampError)throw error;throw new WalletRampError("CONNECTION_FAILED","No pudimos confirmar el resultado. Consulta el estado antes de repetir el pago.",502);}finally{clearTimeout(timer);}
 }
 speiQuota(){return this.request<SpeiQuota>("spei-quota");}
 history(){return this.request<BankPaymentHistory>("history");}
 capability(){return this.request<RampCapability>("capabilities");}
 payLimits(currency:"BRL"|"COP"|"MXN"){return this.request<TucopPayLimits>("limits?currency="+currency);}
 async authenticate(wallet:RampSigningWallet,network:RampNetwork){
  type Session={address:string;network:RampNetwork;csrf:string;expiresAt:number};let session:Session|null=null;
  try{session=await this.request<Session>("session");}catch(error){if(!(error instanceof WalletRampError)||!["UNAUTHORIZED","WALLET_PROOF_INVALID"].includes(error.code))throw error;}
  if(!session||session.address!==wallet.address||session.network!==network){
   const challenge=await this.request<{id:string;message:string}>("challenge",{address:wallet.address,network});const proof=await wallet.signMessage(challenge.message);
   if(proof.curve!=="ed25519")throw new WalletRampError("INVALID_SIGNATURE","No pudimos verificar la firma de tu cuenta.",400);
   let binary="";for(const byte of proof.signature)binary+=String.fromCharCode(byte);
   session=await this.request<Session>("session",{id:challenge.id,publicKey:proof.publicKey,signature:btoa(binary)});
  }
  if(session.address!==wallet.address||session.network!==network)throw new WalletRampError("ACCOUNT_CHANGED","La cuenta cambió. Abre el pago de nuevo.",401);this.csrf=session.csrf;
 }
 destination(body:unknown,key:string){return this.request<RampDestination>("destinations",body,key);}
 confirm(destination:RampDestination,key:string){return this.request<RampDestination>(`destinations/${destination.id}/confirm`,{holderRevision:destination.holderRevision},key);}
 quote(body:unknown,key:string){return this.request<WalletRampOperation>("quotes",body,key);}
 findQuote(key:string){return this.request<WalletRampOperation>("quotes/"+encodeURIComponent(key));}
 operation(id:string){return this.request<WalletRampOperation>(`operations/${id}`);}
 accept(id:string){return this.request<WalletRampOperation>(`operations/${id}/accept`,{});}
 reconcile(id:string){return this.request<WalletRampOperation>(`operations/${id}/reconcile`,{});}
 prepare(op:WalletRampOperation){return this.request<{transaction:FundingAttempt;operation:WalletRampOperation}>(`operations/${op.id}/prepare`,{reviewRevision:op.quote!.reviewRevision});}
 report(id:string,hash:string){return this.request<WalletRampOperation>(`operations/${id}/funding`,{txHash:hash});}
}
export const paymentTerminal=(op:WalletRampOperation)=>["paid","refunded","expired","failed"].includes(op.state);
