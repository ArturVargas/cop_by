import { preparePodsFunding } from "./providers/pods-xdr";
import { Account,Asset,BASE_FEE,Memo,MuxedAccount,Networks,Operation,StrKey,TransactionBuilder } from "@stellar/stellar-sdk";
import { STELLAR_USDC_MAINNET,STELLAR_USDC_TESTNET } from "@/lib/cavos-config";
import { amountToUnits,unitsToAmount } from "./domain";
import { RampError } from "./errors";
import { readBytes } from "./body";
import type { FundingAttempt,RampNetwork,RampOperation } from "./types";
function invalid(message="No pudimos verificar las instrucciones Stellar del pago."):never{throw new RampError("INVALID_FUNDING",message,409);}
export function buildRampFunding(operation:RampOperation,account:Account,balance:string,network:RampNetwork,now=Date.now()):FundingAttempt {
 const q=operation.quote,f=q?.funding,issuer=(network==="mainnet"?STELLAR_USDC_MAINNET:STELLAR_USDC_TESTNET).issuer;
 if(operation.provider!=="tucop"||operation.request.network!==network||f?.kind!=="stellar_payment"||f.network!==network||f.sourceAddress!==operation.request.sourceAddress||account.accountId()!==f.sourceAddress||f.assetCode!=="USDC"||f.assetIssuer!==issuer||!StrKey.isValidEd25519PublicKey(f.destination))invalid();
 const memo=f.memo;if(!memo||! /^[\x20-\x7e]{1,28}$/.test(memo)||memo.trim()!==memo)invalid();
 const amount=amountToUnits(f.amount,7);if(amount<=0n||amount!==amountToUnits(q!.sourceAmount,7))invalid();
 const consumer=q!.fees.filter(v=>v.kind==="consumer");if(consumer.length>1||q!.fees.some(v=>v.currency!=="USDC"))invalid();const fee=amountToUnits(consumer[0]?.amount??"0",7),total=amount+fee;
 if(amountToUnits(q!.totalAmount??q!.sourceAmount,7)!==total)invalid();
 if(amountToUnits(balance,7)<total)throw new RampError("INSUFFICIENT_USDC","Tu saldo USDC no cubre el depósito y la comisión.",422);
 if(fee>0n&&(!q!.consumerFeeWallet||!StrKey.isValidEd25519PublicKey(q!.consumerFeeWallet)))throw new RampError("UNSUPPORTED_FEE_WALLET","La comisión de este pago requiere una cuenta Stellar. Contacta a soporte antes de enviar.",409);
 let destination=f.destination;
 if(f.memolessDestination){if(!StrKey.isValidMed25519PublicKey(f.memolessDestination)||!/^\d{1,20}$/.test(memo))invalid();const muxed=MuxedAccount.fromAddress(f.memolessDestination,"0");if(muxed.baseAccount().accountId()!==f.destination||BigInt(muxed.id())!==BigInt(memo))invalid();destination=f.memolessDestination;}
 const expiry=Math.floor(Math.min(Date.parse(q!.expiresAt),now+120000)/1000);if(!Number.isFinite(expiry)||expiry*1000<=now+10000)invalid("El tiempo para firmar terminó. Consulta el estado del pago.");
 const asset=new Asset("USDC",issuer),builder=new TransactionBuilder(account,{fee:BASE_FEE,networkPassphrase:network==="mainnet"?Networks.PUBLIC:Networks.TESTNET}).addOperation(Operation.payment({destination,asset,amount:unitsToAmount(amount,7)}));
 if(!f.memolessDestination)builder.addMemo(Memo.text(memo));
 if(fee>0n)builder.addOperation(Operation.payment({destination:q!.consumerFeeWallet!,asset,amount:unitsToAmount(fee,7)}));
 const tx=builder.setTimebounds(0,expiry).build();return {unsignedXdr:tx.toXDR(),hash:tx.hash().toString("hex"),expiresAt:new Date(expiry*1000).toISOString(),reviewRevision:"",source:f.sourceAddress,network};
}
export async function loadAndBuildRampFunding(operation:RampOperation,network:RampNetwork):Promise<FundingAttempt>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const source=operation.quote?.funding.kind==="stellar_xdr"?operation.quote.funding.sourceAddress:operation.request.sourceAddress;
  const horizon=network==="mainnet"?"https://horizon.stellar.org":"https://horizon-testnet.stellar.org";
  const result=await fetch(`${network==="mainnet"?"https://horizon.stellar.org":"https://horizon-testnet.stellar.org"}/accounts/${source}`,{cache:"no-store",redirect:"manual",signal:controller.signal});if(!result.ok)invalid("No pudimos consultar la cuenta Stellar. Reintenta.");
  const body=JSON.parse(new TextDecoder().decode(await readBytes(result,131072))),issuer=(network==="mainnet"?STELLAR_USDC_MAINNET:STELLAR_USDC_TESTNET).issuer;
  if(body.account_id!==source||typeof body.sequence!=="string"||!/^\d+$/.test(body.sequence)||!Array.isArray(body.balances))invalid();
  const credit=body.balances.find((v:any)=>v.asset_code==="USDC"&&v.asset_issuer===issuer&&v.is_authorized!==false);if(!credit)invalid("Tu cuenta necesita tener USDC habilitado.");
  const spendable=amountToUnits(credit.balance,7)-amountToUnits(credit.selling_liabilities??"0",7);if(spendable<0n)invalid();
  if(operation.provider==="pods"){
   if(credit.is_authorized!==true)invalid("Tu cuenta necesita una trustline USDC autorizada.");
   const ledgerResponse=await fetch(`${horizon}/ledgers?order=desc&limit=1`,{cache:"no-store",redirect:"manual",signal:controller.signal});if(!ledgerResponse.ok)invalid("No pudimos consultar la reserva de Stellar.");
   const ledger=JSON.parse(new TextDecoder().decode(await readBytes(ledgerResponse,131072)))?._embedded?.records?.[0],reserve=ledger?.base_reserve_in_stroops;
   if(!Number.isSafeInteger(reserve)||reserve<=0)invalid();
   const entries=[body.subentry_count,body.num_sponsoring,body.num_sponsored];if(entries.some(v=>!Number.isSafeInteger(v)||v<0))invalid();
   const minimumEntries=2+entries[0]+entries[1]-entries[2];if(!Number.isSafeInteger(minimumEntries)||minimumEntries<0)invalid();
   const native=body.balances.find((v:any)=>v.asset_type==="native");if(!native)invalid();
   const spendableNative=amountToUnits(native.balance,7)-amountToUnits(native.selling_liabilities??"0",7)-BigInt(minimumEntries)*BigInt(reserve);
   if(spendableNative<0n)invalid("La cuenta no cubre su reserva mínima de XLM.");
   return preparePodsFunding(operation,new Account(body.account_id,body.sequence),unitsToAmount(spendable,7),unitsToAmount(spendableNative,7),network);
  }
  return buildRampFunding(operation,new Account(body.account_id,body.sequence),unitsToAmount(spendable,7),network);
 }catch(error){if(error instanceof RampError)throw error;throw new RampError("FUNDING_UNAVAILABLE","No pudimos preparar el envío. Consulta el estado y reintenta.",502,true);}finally{clearTimeout(timer);}
}
