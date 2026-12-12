import {amountToUnits} from "../../ramp/domain";
import {RampError} from "../../ramp/errors";
import {verifyStandardWebhook} from "../../ramp/standard-webhook";
import type {CollectionPaymentRepository} from "../payment-repository";
import type {D1CollectionRepository} from "../repository";

type PeyPaymentEvent={orderId:string;qrId:string;bankAccountId:string;transactionId:string;mxnCents:string;receivedAt:number};
const object=(value:unknown)=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;
const hasId=(value:unknown,pattern:RegExp):value is string=>typeof value==="string"&&pattern.test(value);
const ulid=/^[0-9A-HJKMNP-TV-Z]{26}$/;

export function readPeyPaymentEvent(raw:Uint8Array,headers:Headers,secret:string|undefined):PeyPaymentEvent|null{
 verifyStandardWebhook(raw,headers,secret,"Pey");
 const invalid=()=>new RampError("INVALID_WEBHOOK_BODY","Evento CoDi inválido.");
 let event:Record<string,unknown>|null;
 try{event=object(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)));}catch{throw invalid();}
 if(!event)throw invalid();
 if(event.type!=="codi.qr.payment_received")return null;
 const metadata=object(event.metadata);
 const orderId=object(metadata?.externalMetadata)?.orderId;
 if(!hasId(orderId,/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i))return null;
 const {codiQrId,bankAccountId,transactionId,amount,datePaid}=event;
 if(!hasId(codiQrId,/^[a-z\d_-]{1,128}$/i)||!hasId(bankAccountId,ulid)||!hasId(transactionId,ulid)||typeof amount!=="number"||amount<=0||typeof datePaid!=="number"||!Number.isSafeInteger(datePaid)||datePaid<=0||datePaid>Date.now()/1000+300)throw invalid();
 return {orderId,qrId:codiQrId,bankAccountId,transactionId,mxnCents:String(amountToUnits(String(amount),2)),receivedAt:datePaid*1000};
}

export async function recordPeyPayment(event:PeyPaymentEvent,payments:CollectionPaymentRepository,orders:D1CollectionRepository){
 for(let attempt=0;attempt<3;attempt++){
  const payment=await payments.byOrder(event.orderId);
  if(!payment||payment.order.network!=="testnet"||payment.order.mode!=="MXN"||payment.order.destination.kind!=="codi"||
     payment.order.mxnCents!==event.mxnCents)return;
  if(payment.peyReceipt?.transactionId===event.transactionId||payment.additionalPeyPayment)return;
  const [bank,legacy]=await Promise.all([orders.bank(payment.order.owner),orders.qr(event.orderId)]);
  if(!bank||bank.id!==payment.order.destination.bankAccountId||bank.providerId!==event.bankAccountId||
     ![legacy?.providerId,payment.renewedBankQr?.providerId,...(payment.bankQrIds??[])].includes(event.qrId))return;
  const funding=payment.run.steps.find(step=>step.action==="fund");
  if(funding?.state==="submitted")throw new RampError("PEY_PAYMENT_UPDATE_PENDING","El depósito está por confirmar. Reintenta la entrega.",503,true);
  if(!payment.run.contractId||funding?.state!=="confirmed")return;
  try{
   await payments.save({
    ...payment,
    peyReceipt:payment.peyReceipt??{transactionId:event.transactionId,qrId:event.qrId,receivedAt:event.receivedAt},
    ...(payment.peyReceipt?{additionalPeyPayment:event.transactionId}:{}),
   },payment.version);
   return;
  }catch(error){
   if(!(error instanceof RampError)||error.code!=="PAYMENT_CONFLICT")throw error;
  }
 }
 throw new RampError("PEY_PAYMENT_UPDATE_PENDING","El cobro está cambiando. Reintenta la entrega.",503,true);
}
