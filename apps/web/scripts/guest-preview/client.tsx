import {createRoot} from "react-dom/client";
import {GuestCheckout} from "../../src/components/collections/guest-checkout";
import {guestId,guestMenu,type GuestConcept,type GuestOrder} from "../../src/lib/collections/guest";

// Stateless preview. Only a preset, timestamp and random demo ID cross devices.
// Progress stays in this tab. The private application and its session are never contacted.
const lifetime=900000;
const memory=new Map<string,GuestOrder>();
const preview={
  fragment:(o:GuestOrder)=>[o.id,o.concept,o.expiresAt].join("."),
  async request(input:{action:string;concept?:GuestConcept;id?:string}){
    const create=input.action==="create";
    const [id,concept,expiration]=create?[crypto.randomUUID(),input.concept!,String(Date.now()+lifetime)]:
      location.hash.slice(1).split(".");
    const expiresAt=Number(expiration);
    if(!guestId.test(id)||!Object.prototype.hasOwnProperty.call(guestMenu,concept)||
      !Number.isSafeInteger(expiresAt)||expiresAt<=Date.now()||expiresAt>Date.now()+lifetime+30000||
      !create&&id!==input.id)return Response.json({},{status:410});
    const key="copby-demo-"+id;
    let order=memory.get(id);
    if(!order){
      let stage:GuestOrder["stage"]="open";
      try{
        const saved=sessionStorage.getItem(key);
        if(saved==="deposited"||saved==="received"||saved==="completed")stage=saved;
      }catch{}
      order={id,concept:concept as GuestConcept,expiresAt,quote:DEMO_QUOTE,stage,simulation:true};
    }
    if(input.action==="deposit"&&order.stage==="open")order.stage="deposited";
    if(input.action==="receipt"&&order.stage==="deposited"){
      const result=await fetch("/api/guest-receipt",{method:"POST",credentials:"omit",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({id}),signal:AbortSignal.timeout(10000)});
      if(!result.ok||(await result.json()).verified!==true)throw Error("Demo receipt failed");
      order.stage="received";
    }
    if(input.action==="finish"&&order.stage==="received")order.stage="completed";
    memory.set(id,order);
    try{sessionStorage.setItem(key,order.stage);}catch{}
    return Response.json(order);
  }
};
declare const DEMO_QUOTE:GuestOrder["quote"];
createRoot(document.getElementById("root")!).render(<GuestCheckout preview={preview}/>);
