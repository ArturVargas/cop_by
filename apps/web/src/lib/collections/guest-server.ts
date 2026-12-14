import {createHmac,randomBytes,randomUUID} from "node:crypto";
import {readBytes} from "../ramp/body";
import {unitsToAmount} from "../ramp/domain";
import type {RampDatabase} from "../ramp/repository";
import {collectionAmounts,parseMarketReference} from "./pricing";
import {readPeyPaymentEvent} from "./pey/webhook";
import {guestId,guestMenu,type GuestOrder} from "./guest";

type Row = Pick<GuestOrder,"id"|"concept"|"stage"> & {created_at:number};
const lifetime=15*60_000;

// Reproduce the published example at its observation time, never as a live price.
const observed=1797113885000;
const reference=parseMarketReference({"usd-coin":{mxn:19.82734223,last_updated_at:observed/1000}},observed);
const {principal,bankFee,charge}=collectionAmounts("100",reference,200,observed);
export const guestQuote={principal:unitsToAmount(principal,7),operator:unitsToAmount(bankFee,7),
  escrow:unitsToAmount(charge.fee,7),total:unitsToAmount(charge.gross,7),rate:reference.mxnPerUsdc};

// Exercise the real signature verifier and parser with an ephemeral, unrelated test key.
// No outbound requests. Neither the event nor its signature can reach a live payment.
export function simulateReceipt(orderId:string) {
  const timestamp=Math.floor(Date.now()/1000),id=randomUUID(),key=randomBytes(32);
  const raw=Buffer.from(JSON.stringify({
    type:"codi.qr.payment_received",metadata:{externalMetadata:{orderId}},
    codiQrId:"guest-"+orderId,bankAccountId:"0".repeat(26),transactionId:"1".repeat(26),
    amount:1,datePaid:timestamp
  }));
  const mac=createHmac("sha256",key).update(`${id}.${timestamp}.`).update(raw).digest("base64");
  const event=readPeyPaymentEvent(raw,new Headers({"webhook-id":id,"webhook-timestamp":String(timestamp),
    "webhook-signature":"v1,"+mac}),"whsec_"+key.toString("base64"));
  if(event?.orderId!==orderId||event.qrId!=="guest-"+orderId||event.mxnCents!=="100")throw Error("Invalid demo event");
}

const progression={deposit:["open","deposited"],receipt:["deposited","received"],finish:["received","completed"]} as const;
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function guestRequest(request:Request,db:RampDatabase,now=Date.now()){
  const url=new URL(request.url);
  if(request.method!=="POST"||url.search||request.headers.get("origin")!==url.origin||
    request.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({},403);
  let input;
  try{input=JSON.parse(new TextDecoder().decode(await readBytes(request,256)));}
  catch{return reply({},400);}
  if(!input||typeof input!=="object"||Array.isArray(input))return reply({},400);
  const {action,concept,id}=input;
  if(typeof action!=="string"||Object.keys(input).length!==2)return reply({},400);
  const cutoff=now-lifetime;
  let order:Row|null;
  if(action==="create"){
    if(typeof concept!=="string"||!Object.prototype.hasOwnProperty.call(guestMenu,concept))return reply({},400);
    await db.prepare("DELETE FROM guest_collections WHERE created_at<=?1").bind(cutoff).run();
    order=await db.prepare(`INSERT INTO guest_collections(id,concept,created_at,stage)
      SELECT ?1,?2,?3,'open' WHERE (SELECT count(*) FROM guest_collections)<1000 RETURNING *`)
      .bind(randomUUID(),concept,now).first<Row>();
    if(!order)return reply({},429);
  }else{
    if(typeof id!=="string"||!guestId.test(id))return reply({},400);
    if(action!=="read"){
      if(!Object.prototype.hasOwnProperty.call(progression,action))return reply({},400);
      const [from,to]=progression[action as keyof typeof progression];
      if(action==="receipt")simulateReceipt(id);
      // Compare-and-set. Two tabs, duplicate taps or retries cannot skip or repeat a step.
      await db.prepare("UPDATE guest_collections SET stage=?1 WHERE id=?2 AND stage=?3 AND created_at>?4")
        .bind(to,id,from,cutoff).run();
    }
    order=await db.prepare("SELECT * FROM guest_collections WHERE id=?1 AND created_at>?2").bind(id,cutoff).first<Row>();
    if(!order)return reply({},410);
  }
  return reply({id:order.id,concept:order.concept,stage:order.stage,expiresAt:order.created_at+lifetime,
    quote:guestQuote,simulation:true} satisfies GuestOrder);
}
