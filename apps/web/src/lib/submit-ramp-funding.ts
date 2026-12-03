import { Networks,Transaction,TransactionBuilder } from "@stellar/stellar-sdk";
import { readBytes } from "./ramp/body";
import { CAVOS_NETWORK } from "./cavos-config";
import { submitSponsoredClassic,type sendUsdc } from "./send-usdc";
import type { FundingAttempt } from "./ramp/types";
type Wallet=Parameters<typeof sendUsdc>[0]["wallet"];
/** Retries sign the same persisted inner envelope; Stellar sequence prevents a second debit. */
export async function submitRampFunding(wallet:Wallet,plan:FundingAttempt,assertActive:()=>void=()=>{}):Promise<string>{
 assertActive();
 const passphrase=CAVOS_NETWORK==="mainnet"?Networks.PUBLIC:Networks.TESTNET;
 if(wallet.address!==plan.source||plan.network!==CAVOS_NETWORK||Date.parse(plan.expiresAt)<=Date.now()+5000)throw new Error("El envío preparado venció o la cuenta cambió. Consulta el estado antes de continuar.");
 const unsigned=TransactionBuilder.fromXDR(plan.unsignedXdr,passphrase);
 if(!(unsigned instanceof Transaction)||unsigned.source!==wallet.address||unsigned.hash().toString("hex")!==plan.hash||unsigned.signatures.length)throw new Error("No pudimos verificar el envío preparado.");
 const signedXdr=await wallet.signXdr(plan.unsignedXdr),signed=TransactionBuilder.fromXDR(signedXdr,passphrase);
 assertActive();
 if(!(signed instanceof Transaction)||!signed.signatures.length||signed.hash().toString("hex")!==plan.hash)throw new Error("La firma no coincide con el pago que revisaste.");
 if(Date.parse(plan.expiresAt)<=Date.now())throw new Error("El tiempo para firmar terminó. Consulta el estado antes de continuar.");
 if(plan.submission==="horizon"){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   assertActive();const result=await fetch(`${CAVOS_NETWORK==="mainnet"?"https://horizon.stellar.org":"https://horizon-testnet.stellar.org"}/transactions`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body:new URLSearchParams({tx:signedXdr}).toString(),cache:"no-store",redirect:"error",signal:controller.signal});
   const body=JSON.parse(new TextDecoder().decode(await readBytes(result,131072)));
   if(!result.ok||body.successful!==true||body.hash!==plan.hash)throw new Error("Unconfirmed Horizon result");
   return plan.hash;
  }catch{throw new Error("No pudimos confirmar el envío en Stellar. Consulta el estado antes de repetir el pago.");}finally{clearTimeout(timer);}
 }
 if(plan.submission!==undefined)throw new Error("No pudimos verificar la forma de enviar este pago.");
 return submitSponsoredClassic(wallet,signed,()=>{assertActive();if(Date.parse(plan.expiresAt)<=Date.now())throw new Error("El tiempo para enviar terminó. Consulta el estado antes de continuar.");});
}
