import { createHash } from "node:crypto";
import { RampError } from "../errors";
import { verifyStandardWebhook } from "../standard-webhook";
import type { ProviderEvent } from "../types";
export function verifyTucopWebhook(raw:Uint8Array,headers:Headers,secret:string|undefined,now=Date.now()):ProviderEvent {
  const id=verifyStandardWebhook(raw,headers,secret,"TuCOP",now);
  let envelope:Record<string,unknown>;try{envelope=JSON.parse(new TextDecoder().decode(raw));if(!envelope||typeof envelope!=="object"||Array.isArray(envelope))throw new Error();}catch{throw new RampError("INVALID_WEBHOOK_BODY","Webhook no válido.");}
  if(typeof envelope.id!=="string"||envelope.id.toLowerCase()!==id.toLowerCase())throw new RampError("INVALID_WEBHOOK_BODY","El identificador del webhook no coincide.");
  const data=envelope.data&&typeof envelope.data==="object"?envelope.data as Record<string,unknown>:null;
  const relevant=envelope.api_version==="2026-10-08"&&envelope.type==="operation.updated"&&data?.product==="pay"&&typeof data.operation_id==="string"&&/^op_[0-9a-hjkmnp-tv-z]{26}$/i.test(data.operation_id);
  return {id:id.toLowerCase(),digest:createHash("sha256").update(raw).digest("hex"),relevant,actionId:relevant?String(data!.operation_id).toLowerCase():null};
}
