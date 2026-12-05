import type { RampNetwork,RampState } from "./ramp/types";
export type BankPayment = {id:string;network:RampNetwork;state:RampState;txHash:string;innerHash:string;from:string;to:string;commissionWallet?:string;amount:string;commission:string;total:string;currency:"COP"|"BRL"|"MXN";fiatAmount:string;recipientName?:string;keyMasked?:string;destinationId:string;createdAt:string;memo?:string};
export type BankRecipient = {id:string;currency:"COP"|"BRL"|"MXN";name:string;keyMasked?:string;lastUsedAt:string};
export type BankPaymentHistory = {address:string;network:RampNetwork;payments:BankPayment[];recipients:BankRecipient[]};

function units(value:string):bigint|null{if(!/^\d+(?:\.\d{1,7})?$/.test(value))return null;const [whole,fraction=""]=value.split(".");return BigInt(whole)*10000000n+BigInt(fraction.padEnd(7,"0"));}
export function groupBankPayments(items:import("./stellar-activity").StellarActivityItem[],payments:BankPayment[]):import("./stellar-activity").StellarActivityItem[]{
 const replacements=new Map<string,import("./stellar-activity").StellarActivityItem>(),hidden=new Set<string>();
 for(const payment of payments){
  const matching=items.filter(item=>!item.kind&&item.direction==="sent"&&item.from===payment.from&&(item.txHash===payment.txHash||item.txHash===payment.innerHash||item.innerHash===payment.innerHash));
  const main=matching.find(item=>item.to===payment.to&&units(item.amount)===units(payment.amount));
  const fee=units(payment.commission)===0n?null:matching.find(item=>item.id!==main?.id&&item.to===payment.commissionWallet&&units(item.amount)===units(payment.commission));
  if(!main||units(payment.commission)!==0n&&!fee)continue;
  const members=fee?[main,fee]:[main],anchor=items.find(item=>members.some(member=>member.id===item.id))!;
  replacements.set(anchor.id,{...main,id:`bank:${payment.id}`,kind:"bank",amount:payment.amount,bankPayment:payment});
  for(const member of members)if(member.id!==anchor.id)hidden.add(member.id);
 }
 return items.filter(item=>!hidden.has(item.id)).map(item=>replacements.get(item.id)??item);
}
export function bankPaymentTitle(state:RampState){return state==="paid"?"Pago completado":state==="refunded"?"Pago devuelto":state==="failed"||state==="expired"?"Pago no completado":"Pago bancario en proceso";}
