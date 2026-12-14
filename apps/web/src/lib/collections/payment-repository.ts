import {randomUUID} from "node:crypto";
import type {RampDatabase} from "../ramp/repository";
import type {RampCodec} from "../ramp/codec";
import {RampError} from "../ramp/errors";
import type {CollectionOrder,CollectionState} from "./types";
import type {D1CollectionRepository} from "./repository";
import type {CollectionPayment} from "./payment-types";
export function newPayment(order:CollectionOrder,payer:string,operator:string,treasury:string,wasmHash:string,factoryWasmHash:string):CollectionPayment{
 const id=randomUUID(),at=Date.now();
 return{id,order,payer,operator,treasury,temporaryTreasury:true,quote:null,acceptedAt:null,manualConfirmation:null,version:0,createdAt:at,run:{id,payer,operator,contractId:null,version:0,steps:[],createdAt:at,treasury,temporaryTreasury:true,wasmHash,factoryWasmHash}};
}
export function paymentState(p:CollectionPayment):CollectionState{
 const steps=p.run.steps,confirmed=(action:string)=>steps.some(s=>s.action===action&&s.state==="confirmed");
 if(confirmed("release"))return "paid";
 if(steps.some(s=>s.state==="failed"&&s.signedXdr))return "recovery_required";
 if(confirmed("approve"))return "release_pending";
 if(confirmed("fund"))return p.order.mode==="MXN"&&!p.manualConfirmation?"settling":"funded";
 if(steps.some(s=>s.action==="fund"))return "funding_pending";
 return "reserved";
}
export class CollectionPaymentRepository{
 constructor(private readonly db:RampDatabase,private readonly codec:RampCodec,private readonly orders:D1CollectionRepository){}
 private decode(row:Record<string,unknown>){
  const p=this.codec.decrypt<CollectionPayment>(String(row.encrypted_data),"collection-payment",String(row.id));
  if(p.id!==row.id||p.order.id!==row.order_id||p.payer!==row.payer||p.order.owner!==row.merchant_owner||p.version!==row.version||p.run.version!==p.version||paymentState(p)!==row.state||p.run.contractId!==row.contract_id||this.acceptedHash(p)!==row.accepted_hash)throw Error("Payment snapshot mismatch");
  return p;
 }
 private acceptedHash(p:CollectionPayment){return p.acceptedAt===null?null:this.codec.fingerprintParts("collection-payment-accepted",[p.order.termsHash,p.payer,p.quote,p.run.collection,p.operator,p.treasury,p.temporaryTreasury,...(p.run.settlementSigner?[p.run.settlementSigner]:[])]);}
 async byOrder(id:string){const row=await this.db.prepare("SELECT * FROM collection_payments WHERE order_id=?1").bind(id).first();return row?this.decode(row):null;}
 async read(id:string){const row=await this.db.prepare("SELECT * FROM collection_payments WHERE id=?1").bind(id).first();return row?this.decode(row):null;}
 async list(address?:string){const rows=await this.db.prepare(address?"SELECT * FROM collection_payments WHERE payer=?1 OR merchant_owner=?2 ORDER BY updated_at DESC LIMIT 100":"SELECT * FROM collection_payments ORDER BY updated_at DESC LIMIT 100").bind(...(address?[address,`wallet_testnet_${address}`]:[])).all();return rows.results.map(r=>this.decode(r));}
 async page(before?:{at:number;id:string}){
  const rows=(await this.db.prepare(`SELECT * FROM collection_payments ${before?"WHERE updated_at<?1 OR (updated_at=?1 AND id<?2)":""} ORDER BY updated_at DESC,id DESC LIMIT 100`).bind(...(before?[before.at,before.id]:[])).all()).results;
  const last=rows.at(-1);
  return{items:rows.map(row=>this.decode(row)),cursor:last?{at:Number(last.updated_at),id:String(last.id)}:undefined};
 }
 private orderData(p:CollectionPayment,order:CollectionOrder,now:number){return this.codec.encrypt({...order,state:paymentState(p),bankReceivedAt:p.peyReceipt?.receivedAt,payer:p.payer,escrowId:p.run.contractId,version:order.version+1,actor:p.payer,updatedAt:now},`collection-order:${order.owner}`,order.id);}
 async insert(p:CollectionPayment,order:CollectionOrder){
  const now=Date.now();
  try{
   const row=await this.db.prepare(`INSERT INTO collection_payments(id,order_id,payer,merchant_owner,version,state,accepted_hash,contract_id,encrypted_data,order_version,order_data,updated_at)
    SELECT ?1,?2,?3,?4,0,?5,NULL,NULL,?6,?7,?8,?9 WHERE EXISTS(SELECT 1 FROM collection_orders WHERE id=?2 AND state='open' AND payer IS NULL AND version=?7 AND expires_at>?9)
    ON CONFLICT(order_id) DO NOTHING RETURNING *`).bind(p.id,order.id,p.payer,order.owner,paymentState(p),this.codec.encrypt(p,"collection-payment",p.id),order.version,this.orderData(p,order,now),now).first();
   return row?this.decode(row):null;
  }catch(e){if(String(e).includes("COLLECTION_ALREADY_RESERVED"))return null;throw e;}
 }
 async save(p:CollectionPayment,expected:number){
  const old=await this.read(p.id),order=await this.orders.order(p.order.id);
  if(!old||!order||old.version!==expected||p.autoMxn!==old.autoMxn||p.payer!==old.payer||p.order.termsHash!==old.order.termsHash||p.operator!==old.operator||p.run.settlementSigner!==old.run.settlementSigner||p.operatorAccount!==old.operatorAccount||p.operatorSigning!==old.operatorSigning||p.treasury!==old.treasury||p.temporaryTreasury!==old.temporaryTreasury||old.acceptedAt!==null&&this.acceptedHash(p)!==this.acceptedHash(old)||old.manualConfirmation&&JSON.stringify(p.manualConfirmation)!==JSON.stringify(old.manualConfirmation)||old.peyReceipt&&JSON.stringify(p.peyReceipt)!==JSON.stringify(old.peyReceipt)||old.additionalPeyPayment&&p.additionalPeyPayment!==old.additionalPeyPayment||old.run.contractId&&p.run.contractId!==old.run.contractId)throw new RampError("PAYMENT_CONFLICT","El pago cambió. Recupera el mismo pago antes de continuar.",409);
  const now=Date.now(),next={...p,version:expected+1,run:{...p.run,version:expected+1},...(p.completedAt||paymentState(p)!=="paid"?{}:{completedAt:now})};
  const due=paymentState(next)==="settling"&&!next.peyReceipt&&!!next.run.contractId&&next.acceptedAt!==null;
  const row=await this.db.prepare(`UPDATE collection_payments SET liquidation_due=?12,version=?1,state=?2,accepted_hash=?3,contract_id=?4,encrypted_data=?5,order_version=?6,order_data=?7,updated_at=?8 WHERE id=?9 AND version=?10 AND EXISTS(SELECT 1 FROM collection_orders WHERE id=?11 AND version=?6) RETURNING *`).bind(next.version,paymentState(next),this.acceptedHash(next),next.run.contractId,this.codec.encrypt(next,"collection-payment",next.id),order.version,this.orderData(next,order,now),now,next.id,expected,order.id,due?1:0).first();
  if(!row)throw new RampError("PAYMENT_CONFLICT","Otro paso está en curso. Actualiza el pago.",409);
  return this.decode(row);
 }
}
