import { MuxedAccount,Networks,StrKey,Transaction,TransactionBuilder } from "@stellar/stellar-sdk";
import { STELLAR_USDC_MAINNET,STELLAR_USDC_TESTNET } from "@/lib/cavos-config";
import type { BankPayment,BankPaymentHistory } from "@/lib/bank-payment-history";
import { amountToUnits,unitsToAmount } from "./domain";
import type { RampRuntime } from "./runtime";
import type { RampNetwork,RampOperation } from "./types";

function payment(operation:RampOperation):BankPayment|null{
 try{
  const q=operation.quote,plan=operation.fundingAttempt,request=operation.request;
  if(operation.provider!=="tucop"||request.provider!=="tucop"||!q||!plan)return null;
  const tx=TransactionBuilder.fromXDR(plan.unsignedXdr,request.network==="mainnet"?Networks.PUBLIC:Networks.TESTNET);
  if(!(tx instanceof Transaction)||tx.hash().toString("hex")!==plan.hash||tx.source!==request.sourceAddress||tx.operations.length<1||tx.operations.length>2)return null;
  const issuer=(request.network==="mainnet"?STELLAR_USDC_MAINNET:STELLAR_USDC_TESTNET).issuer;
  for(const op of tx.operations)if(op.type!=="payment"||op.source&&op.source!==tx.source||op.asset.getCode()!=="USDC"||op.asset.getIssuer()!==issuer)return null;
  const main=tx.operations[0],fee=tx.operations[1];if(main.type!=="payment"||fee&&fee.type!=="payment")return null;
  const amount=amountToUnits(main.amount,7),commission=fee?amountToUnits(fee.amount,7):0n;if(amount<=0n)return null;
  const muxed=StrKey.isValidMed25519PublicKey(main.destination)?MuxedAccount.fromAddress(main.destination,"0"):null;
  return {id:operation.id,network:request.network,state:operation.state,txHash:operation.reportedTxHash??plan.hash,innerHash:plan.hash,from:tx.source,to:muxed?.baseAccount().accountId()??main.destination,...(fee?{commissionWallet:fee.destination}:{}),amount:unitsToAmount(amount,7),commission:unitsToAmount(commission,7),total:unitsToAmount(amount+commission,7),currency:request.currency,fiatAmount:q.destinationAmount,recipientName:q.recipientName,destinationId:request.destinationId,createdAt:operation.createdAt,...(tx.memo.type==="text"?{memo:String(tx.memo.value)}:muxed?{memo:muxed.id()}:{} )};
 }catch{return null;}
}
export async function walletBankHistory(runtime:RampRuntime,customer:string,address:string,network:RampNetwork):Promise<BankPaymentHistory>{
 const operations=await runtime.repository.history(customer),payments:BankPayment[]=[],recipients:BankPaymentHistory["recipients"]=[],seen=new Set<string>();
 for(const operation of operations){
  if(operation.request.sourceAddress!==address||operation.request.network!==network)continue;
  const item=payment(operation);if(!item)continue;payments.push(item);
  if(item.state!=="paid"||!runtime.tucop)continue;
  const key=`${item.currency}:${item.destinationId}`;if(seen.has(key))continue;
  try{const owned=await runtime.tucop.destinations.get(customer,item.destinationId),destination=runtime.tucop.destinations.view(owned);
   if(destination.currency!==item.currency||!destination.holder)continue;
   item.keyMasked=destination.keyMasked;seen.add(key);recipients.push({id:item.destinationId,currency:item.currency,name:destination.holder.name,keyMasked:destination.keyMasked,lastUsedAt:operation.updatedAt});
  }catch{ /* A missing destination must not hide the immutable payment history. */ }
 }
 return {address,network,payments,recipients};
}
