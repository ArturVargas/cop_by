import { Networks,Transaction,TransactionBuilder } from "@stellar/stellar-sdk";
import { CAVOS_NETWORK } from "./cavos-config";
import { submitSponsoredClassic,type sendUsdc } from "./send-usdc";
import type { FundingAttempt } from "./ramp/types";
type Wallet=Parameters<typeof sendUsdc>[0]["wallet"];
export type FundingProgress="signing"|"submitting";
/** Retries sign the same persisted inner envelope; Stellar sequence prevents a second debit. */
export async function submitRampFunding(wallet:Wallet,plan:FundingAttempt,assertActive:()=>void=()=>{},onProgress?:(phase:FundingProgress)=>void):Promise<string>{
 assertActive();
 const passphrase=CAVOS_NETWORK==="mainnet"?Networks.PUBLIC:Networks.TESTNET;
 if(wallet.address!==plan.source||plan.network!==CAVOS_NETWORK||Date.parse(plan.expiresAt)<=Date.now()+5000)throw new Error("El envío preparado venció o la cuenta cambió. Consulta el estado antes de continuar.");
 const unsigned=TransactionBuilder.fromXDR(plan.unsignedXdr,passphrase);
 if(!(unsigned instanceof Transaction)||unsigned.source!==wallet.address||unsigned.hash().toString("hex")!==plan.hash||unsigned.signatures.length)throw new Error("No pudimos verificar el envío preparado.");
 onProgress?.("signing");
 const signed=TransactionBuilder.fromXDR(await wallet.signXdr(plan.unsignedXdr),passphrase);
 assertActive();
 if(!(signed instanceof Transaction)||!signed.signatures.length||signed.hash().toString("hex")!==plan.hash)throw new Error("La firma no coincide con el pago que revisaste.");
 if(Date.parse(plan.expiresAt)<=Date.now())throw new Error("El tiempo para firmar terminó. Consulta el estado antes de continuar.");
 onProgress?.("submitting");
 return submitSponsoredClassic(wallet,signed,()=>{assertActive();if(Date.parse(plan.expiresAt)<=Date.now())throw new Error("El tiempo para enviar terminó. Consulta el estado antes de continuar.");});
}
