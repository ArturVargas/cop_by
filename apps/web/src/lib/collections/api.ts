import {BANK_EVIDENCE_MAX_BYTES} from "./bank-evidence";
import { createHash, timingSafeEqual } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";
import { json, response } from "../ramp/api";
import { asRampError, RampError } from "../ramp/errors";
import { readBytes } from "../ramp/body";
import { unitsToAmount } from "../ramp/domain";
import { createCollectionRuntime, type CollectionRuntime } from "./runtime";
import type { CollectionOrder, Merchant, CollectionBank, CollectionQr } from "./types";
import { collectionPaymentConfig } from "./payment-service";
import { isSettlementAction, PROBE_ACTIONS, probeConfig, type ProbeIntent } from "./escrow-probe";
import type { CollectionPaymentView } from "./payment-types";
import { readPeyPaymentEvent } from "./pey/webhook";

type Options = { env?: Record<string,string|undefined>; runtime?: () => CollectionRuntime | Promise<CollectionRuntime>; schedule?: (task:()=>Promise<void>)=>void };
const COOKIE = "copby_collections";
function fail(code: string, message: string, status = 400): never { throw new RampError(code,message,status); }
function only(body: Record<string,unknown>, fields: string[]) {
  if (Object.keys(body).some(key => !fields.includes(key))) fail("INVALID_REQUEST","Revisa los datos del formulario.");
}
function probeIntent(body:Record<string,unknown>):ProbeIntent{
 only(body,["runId","action","hash"]);
 if(typeof body.runId!=="string"||typeof body.action!=="string"||!PROBE_ACTIONS.includes(body.action as ProbeIntent["action"])||body.hash!==null&&(typeof body.hash!=="string"||!/^[a-f\d]{64}$/.test(body.hash)))fail("INVALID_REQUEST","Actualiza el paso de la prueba antes de continuar.");
 return body as ProbeIntent;
}
function merchantView(value: Merchant | null) {
  return value && { id:value.id, name:value.name, address:value.address, network:value.network, defaultMode:value.defaultMode, version:value.version };
}
export function collectionView(value: CollectionOrder) {
  return { id:value.id, merchantName:value.merchantName, mode:value.mode, network:value.network, mxnAmount:unitsToAmount(BigInt(value.mxnCents),2), concept:value.concept, state:value.state, version:value.version, createdAt:value.createdAt, expiresAt:value.expiresAt, fundingEnabled:false,bankReceivedAt:value.bankReceivedAt };
}
function bankView(value: CollectionBank | null) {
  return value && {id:value.id,alias:value.input.alias,name:value.input.name,clabeLast4:value.input.clabe.slice(-4),state:value.state,codiStatus:value.codiStatus,checkedAt:value.checkedAt,version:value.version,canRefresh:!!value.providerId};
}
function qrView(value: (CollectionQr & {shareable:boolean}) | null) {
  return value && {orderId:value.orderId,state:value.state,payload:value.shareable?value.payload:null,shareable:value.shareable};
}
export async function handleCollectionRequest(request: Request, path: string[], options: Options = {}): Promise<Response> {
  try {
    const env=options.env ?? process.env, route=path.join("/"), url=new URL(request.url);
    const network=env.NEXT_PUBLIC_CAVOS_NETWORK;
    const enabled=env.COLLECTIONS_ENABLED==="true" && network==="testnet";
    if(route==="webhooks/pey"){
      if(request.method!=="POST"||url.search)fail("NOT_FOUND","Ruta no disponible.",404);
      if(!enabled||env.PEY_COLLECTIONS_ENABLED!=="true")fail("COLLECTIONS_DISABLED","Los cobros CoDi están disponibles solo en el piloto de Testnet.",503);
      const event=readPeyPaymentEvent(await readBytes(request,32_768),request.headers,env.PEY_WEBHOOK_SECRET);
      if(event){
        const runtime=await (options.runtime?.() ?? createCollectionRuntime(env));
        if(!runtime.recordPeyPayment)fail("COLLECTIONS_NOT_CONFIGURED","Falta configurar el backend de cobros.",503);
        await runtime.recordPeyPayment(event);
      }
      return response({received:true});
    }
    const expected=new URL(env.RAMP_WEB_ORIGIN ?? env.NEXT_PUBLIC_CAVOS_REDIRECT_URI ?? "http://localhost:3000/").origin;
    if (!expected.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(expected)) fail("INVALID_ORIGIN_CONFIG","Configura una dirección HTTPS para cobros.",503);
    if (url.origin!==expected || (request.headers.get("host") ?? url.host).toLowerCase()!==new URL(expected).host.toLowerCase() || request.headers.get("sec-fetch-site")==="cross-site" || request.headers.has("origin") && request.headers.get("origin")!==expected || request.method!=="GET" && request.headers.get("origin")!==expected) fail("WRONG_ORIGIN","Abre COP By desde su dirección habitual.",403);
    if (url.search) fail("INVALID_REQUEST","Esta ruta no admite parámetros de consulta.");
    // Same-origin logout must clear an existing cookie even after pilot access is disabled.
    if (route==="session" && request.method==="DELETE") {
      const result=response({signedOut:true});
      result.headers.set("Set-Cookie",`${COOKIE}=; Path=/api/collections; HttpOnly; SameSite=Strict; Max-Age=0${expected.startsWith("https:")?"; Secure":""}`);
      return result;
    }
    if (route==="capabilities" && request.method==="GET") {
      let escrowProbeEnabled=false,collectionPaymentsEnabled=false,collectionOperatorAddress:string|null=null;
      if(enabled) { try { probeConfig(env,url.origin); escrowProbeEnabled=true; } catch {} }
      if(enabled) { try { const c=collectionPaymentConfig(env,url.origin); collectionPaymentsEnabled=true;collectionOperatorAddress=c.operatorAccount; } catch {} }
      return response({ enabled, ...(enabled&&env.COLLECTION_AUTO_MXN_TESTNET_ENABLED==="true"?{autoMxn:true}:{}), network:network ?? null, fundingEnabled:false, escrowProbeEnabled,collectionPaymentsEnabled,collectionOperatorAddress, reason:!enabled ? "COLLECTIONS_DISABLED" : "FUNDING_NOT_QUALIFIED" });
    }
    if (!enabled) fail("COLLECTIONS_DISABLED","Los cobros están disponibles solo en el piloto de testnet.",503);
    const invites=(env.COLLECTIONS_PILOT_WALLETS ?? "").split(",").map(value=>value.trim()).filter(Boolean);
    if (!invites.length || invites.some(address=>!StrKey.isValidEd25519PublicKey(address))) fail("COLLECTIONS_NOT_CONFIGURED","Falta configurar los comercios del piloto.",503);
    const invited=(address: string) => { if (!invites.includes(address)) fail("PILOT_ACCESS_REQUIRED","Esta cuenta todavía no tiene acceso al piloto de cobros.",403); };
    const runtime=await (options.runtime?.() ?? createCollectionRuntime(env));
    if (route==="challenge" && request.method==="POST") {
      const body=await json(request); only(body,["address","network"]);
      if (typeof body.address!=="string" || body.network!==network) fail("INVALID_WALLET","Selecciona la cuenta y red del piloto.");
      invited(body.address);
      return response(await runtime.sessions.challenge(body.address),201);
    }
    if (route==="session" && request.method==="POST") {
      const body=await json(request); only(body,["id","publicKey","signature"]);
      if (typeof body.id!=="string" || typeof body.publicKey!=="string" || typeof body.signature!=="string") fail("INVALID_PROOF","Confirma el acceso con tu wallet.");
      const { session,cookie }=await runtime.sessions.verify(body as { id:string; publicKey:string; signature:string });
      invited(session.address);
      const result=response({ address:session.address, network:session.network, csrf:session.csrf, expiresAt:session.expiresAt });
      result.headers.set("Set-Cookie",`${COOKIE}=${cookie}; Path=/api/collections; HttpOnly; SameSite=Strict; Max-Age=900${expected.startsWith("https:")?"; Secure":""}`);
      return result;
    }
    const cookie=request.headers.get("cookie")?.split(/;\s*/).find(value=>value.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
    if (!cookie) fail("UNAUTHORIZED","Confirma el acceso a cobros con tu wallet.",401);
    const session=runtime.sessions.read(cookie);
    if (session.network!==network) fail("UNAUTHORIZED","La sesión no corresponde a la red del piloto.",401);
    invited(session.address);
    if (!(route==="session" && request.method==="GET")) {
      const digest=(value:string)=>createHash("sha256").update(value).digest();
      if (!timingSafeEqual(digest(request.headers.get("x-collections-csrf") ?? ""),digest(session.csrf))) fail("INVALID_CSRF","Confirma el acceso a cobros de nuevo.",403);
    }
    if (route==="session" && request.method==="GET") return response({ address:session.address, network:session.network, csrf:session.csrf, expiresAt:session.expiresAt });
    if(path[0]==="payments"){
      if(!runtime.payments)fail("COLLECTION_PAYMENTS_DISABLED","El pago con QR todavía no está habilitado.",503);
      const payments=runtime.payments(),actor=session.address;
      const scheduleDeploy=(payment:CollectionPaymentView,recover=false)=>{
        if(payment.autoMxn&&payment.payer===actor&&payment.action==="deploy"&&payment.acceptedAt&&payment.agentAvailable){
          const step=payment.transactions.find(t=>t.action==="deploy");
          if(!recover&&step&&["preparing","failed"].includes(step.state))return;
          options.schedule?.(()=>payments.deployMxn(actor,payment.id,recover).catch(()=>{console.warn("CoDi Testnet: escrow deployment pending recovery");}));
        }
      };
      const scheduleSettlement=(payment:CollectionPaymentView,recover=false)=>{
        if(payment.agentAvailable&&payment.bankEvidenceAttached&&isSettlementAction(payment.action)){
          options.schedule?.(()=>payments.advanceMxnRelease(actor,payment.id,recover).catch(()=>{}));
        }
      };
      if(path.length===1&&request.method==="GET")return response({items:await payments.list(actor)});
      if(path.length===1&&request.method==="POST"){const body=await json(request);only(body,["payload"]);if(typeof body.payload!=="string")fail("INVALID_REQUEST","Escanea un QR registrado.");return response(await payments.request({address:actor,network:"testnet"},body.payload));}
      if(path.length>=2&&!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(path[1]))fail("NOT_FOUND","Pago no encontrado.",404);
      if(path.length===2&&request.method==="GET")return response(await payments.status(actor,path[1]));
      if(path.length===3&&path[2]==="bank-evidence"&&request.method==="GET")return response(await payments.bankEvidence(actor,path[1]));
      if(path.length===3&&request.method==="POST"){
        const method=path[2],body=await json(request,method==="confirm-mxn"?4*Math.ceil(BANK_EVIDENCE_MAX_BYTES/3)+4096:undefined);
        if(method==="quote"){only(body,["version","operatorFeeBps"]);if(typeof body.version!=="number"||typeof body.operatorFeeBps!=="number")fail("INVALID_REQUEST","Revisa la cotización.");return response(await payments.quote(actor,path[1],body.version,body.operatorFeeBps));}
        if(method==="accept"){only(body,["version","quoteId"]);if(typeof body.version!=="number"||typeof body.quoteId!=="string")fail("INVALID_REQUEST","Revisa el total antes de aceptar.");const payment=await payments.accept(actor,path[1],body.version,body.quoteId);
          scheduleDeploy(payment,true);
          return response(payment);}
        if(method==="renew-bank-qr"){
          only(body,["version","previousUnpaid"]);
          if(typeof body.version!=="number"||body.previousUnpaid!==undefined&&body.previousUnpaid!==true)fail("INVALID_REQUEST","Actualiza el QR antes de continuar.");
          return response(await payments.renewBankQr(actor,path[1],body.version,body.previousUnpaid===true));
        }
        if(method==="confirm-mxn"){
          only(body,["version","reference","receipt","received"]);
          if(typeof body.version!=="number"||typeof body.reference!=="string"||typeof body.receipt!=="string"||body.received!==true)fail("INVALID_REQUEST","Confirma el pago en pesos con su referencia.");
          const payment=await payments.confirmMxn(actor,path[1],body.version,body.reference,body.receipt);
          scheduleSettlement(payment);
          return response(payment);
        }
        if(method==="resume-agent"){
          only(body,[]);
          const payment=await payments.status(actor,path[1]);
          if(actor!==payment.operatorAccount)fail("Esta acción corresponde al operador.","OPERATOR_REQUIRED",403);
          if(!payment.agentAvailable)fail("La firma del agente del cobro no está disponible.","SETTLEMENT_AGENT_UNAVAILABLE",503);
          if(!payment.bankEvidenceAttached)fail("Confirma la recepción en pesos y adjunta el comprobante antes de liberar.","MXN_CONFIRMATION_REQUIRED",409);
          scheduleSettlement(payment,true);
          return response(payment);
        }
        if(["prepare","sign","submit","retry","refresh"].includes(method)){
          only(body,method==="refresh"?["relayHash"]:method==="sign"?["version","action","signedXdr"]:method==="submit"||method==="retry"?["version","action","runId","hash"]:["version","action"]);
          if(method!=="refresh"&&(typeof body.version!=="number"||typeof body.action!=="string"))fail("INVALID_REQUEST","Actualiza el paso antes de continuar.");
          if(method==="sign"&&(typeof body.signedXdr!=="string"||body.signedXdr.length>14000))fail("INVALID_REQUEST","La firma no es válida.");
          if(body.relayHash!==undefined&&(typeof body.relayHash!=="string"||!/^([a-f\d]{64})$/.test(body.relayHash)))fail("INVALID_REQUEST","El hash no es válido.");
          const intent=method==="submit"||method==="retry"?probeIntent({runId:body.runId,action:body.action,hash:body.hash}):undefined;
          const payment=await payments.act(actor,path[1],method as "prepare"|"sign"|"submit"|"retry"|"refresh",{version:body.version as number,action:body.action as string,signedXdr:body.signedXdr as string,relayHash:body.relayHash as string,intent});
          if(method==="refresh"&&payment.state!=="recovery_required"){scheduleDeploy(payment);scheduleSettlement(payment);}
          return response(payment);
        }
      }
      fail("NOT_FOUND","Ruta de pago no encontrada.",404);
    }
    if(path[0]==="escrow-probe"){
      if(!runtime.probe)fail("ESCROW_PROBE_DISABLED","La prueba local de escrow no está habilitada.",503);
      const probe=runtime.probe();
      if(route==="escrow-probe"&&request.method==="GET")return response(await probe.status(session.address));
      if(route==="escrow-probe/prerequisites"&&request.method==="GET")return response(await probe.prerequisites(session.address));
      if(request.method==="POST"){
        const body=await json(request);
        if(route==="escrow-probe/prepare"){only(body,[]);return response(await probe.prepare(session.address));}
        if(route==="escrow-probe/sign"){only(body,["signedXdr"]);if(typeof body.signedXdr!=="string")fail("INVALID_REQUEST","Falta la transacción firmada.");return response(await probe.sign(session.address,body.signedXdr));}
        if(route==="escrow-probe/submit")return response(await probe.submit(session.address,probeIntent(body)));
        if(route==="escrow-probe/retry-preparation")return response(await probe.retryPreparation(session.address,probeIntent(body)));
        if(route==="escrow-probe/reconcile"){only(body,["relayHash"]);if(body.relayHash!==undefined&&typeof body.relayHash!=="string")fail("INVALID_REQUEST","El hash no es válido.");return response(await probe.reconcile(session.address,body.relayHash as string|undefined));}
      }
      fail("NOT_FOUND","Ruta de prueba no disponible.",404);
    }
    const identity={ address:session.address, network:session.network }, service=runtime.service;
    if (route==="bank-account" && request.method==="GET") return response(bankView(await runtime.qr.bank(identity)));
    if (route==="bank-account" && request.method==="POST") return response(bankView(await runtime.qr.registerBank(identity,await json(request))),201);
    if (route==="bank-account/link" && request.method==="POST") {
      const body=await json(request);only(body,["providerId","alias","name","clabe","entity","taxId"]);
      if(typeof body.providerId!=="string")fail("INVALID_BANK_ACCOUNT","Indica el identificador de la cuenta bancaria de Pey.");
      const {providerId,...input}=body;
      return response(bankView(await runtime.qr.linkBank(identity,providerId,input)),201);
    }
    if (route==="bank-account/refresh" && request.method==="POST") {
      only(await json(request),[]);
      return response(bankView(await runtime.qr.refreshBank(identity)));
    }
    if (route==="resolve" && request.method==="POST") {
      const body=await json(request); only(body,["payload"]);
      if (typeof body.payload!=="string") fail("INVALID_COLLECTION_QR","Escanea o pega el QR de COP By.");
      return response(collectionView(await runtime.qr.resolve(identity,body.payload)));
    }
    if (route==="merchant" && request.method==="GET") return response(merchantView(await service.merchant(identity)));
    if (route==="merchant" && ["POST","PATCH"].includes(request.method)) {
      const body=await json(request); only(body,request.method==="POST" ? ["name","defaultMode"] : ["id","version","name","defaultMode"]);
      if (typeof body.name!=="string" || typeof body.defaultMode!=="string") fail("INVALID_MERCHANT","Revisa los datos del comercio.");
      const settings={ name:body.name, defaultMode:body.defaultMode };
      if (request.method==="POST") return response(merchantView(await service.createMerchant(identity,settings)),201);
      if (typeof body.id!=="string" || typeof body.version!=="number") fail("INVALID_REVISION","Actualiza la configuración del comercio.");
      return response(merchantView(await service.updateMerchant(identity,body.id,body.version,settings)));
    }
    if (route==="orders" && request.method==="GET") return response({ items:(await service.orders(identity)).map(collectionView) });
    if (route==="orders" && request.method==="POST") {
      const body=await json(request); only(body,["mxnAmount","concept","expiresInMinutes","merchantVersion"]);
      if (typeof body.mxnAmount!=="string" || typeof body.concept!=="string" || typeof body.expiresInMinutes!=="number" || typeof body.merchantVersion!=="number") fail("INVALID_COLLECTION","Revisa los datos del cobro.");
      return response(collectionView(await service.createOrder(identity,request.headers.get("idempotency-key") ?? "",body as { mxnAmount:string; concept:string; expiresInMinutes:number; merchantVersion:number })),201);
    }
    if (path[0]==="orders" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(path[1] ?? "")) {
      const order=await service.order(identity,path[1]);
      if (path.length===2 && request.method==="GET") return response(collectionView(order));
      if (path.length===3 && path[2]==="qr") {
        if (request.method==="GET") return response(qrView(await runtime.qr.read(identity,order.id)));
        if (request.method==="POST") { only(await json(request),[]); return response(qrView(await runtime.qr.issue(identity,order.id)),201); }
      }
      if (path.length===3 && ["accept","prepare","funding"].includes(path[2]) && request.method==="POST") fail("FUNDING_NOT_QUALIFIED","Todavía estamos validando la firma, las comisiones y la recuperación del escrow.",503);
    }
    fail("NOT_FOUND","Ruta no encontrada.",404);
  } catch (error) {
    const safe=asRampError(error);
    return response({ error:{ code:safe.code, message:safe.message, retryable:safe.retryable } },safe.status);
  }
}
