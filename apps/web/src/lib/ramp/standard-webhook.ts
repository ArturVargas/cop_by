import {createHmac,timingSafeEqual} from "node:crypto";
import {RampError} from "./errors";

export function verifyStandardWebhook(raw:Uint8Array,headers:Headers,secret:string|undefined,provider:string,now=Date.now()){
 const missing=()=>new RampError("WEBHOOK_NOT_CONFIGURED",`Configura el secreto de webhook de ${provider}.`,503);
 const invalid=()=>new RampError("INVALID_WEBHOOK","Firma de webhook no válida.",401);
 if(!secret?.startsWith("whsec_"))throw missing();
 const key=Buffer.from(secret.slice(6),"base64");
 if(key.length<16)throw missing();
 const id=headers.get("webhook-id")??"",timestamp=headers.get("webhook-timestamp")??"",signatures=headers.get("webhook-signature")??"";
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(id)||!/^\d{1,12}$/.test(timestamp)||Math.abs(now/1000-Number(timestamp))>300)throw invalid();
 const expected=createHmac("sha256",key).update(`${id}.${timestamp}.`).update(raw).digest();
 const verified=signatures.split(/\s+/).some(signature=>{
  if(!signature.startsWith("v1,"))return false;
  const actual=Buffer.from(signature.slice(3),"base64");
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
 });
 if(!verified)throw invalid();
 return id;
}
