import { authorizeClient, type Membership } from "../white-label/access";
import { walletBankHistory } from "./history";
import { createHash,timingSafeEqual } from "node:crypto";
import { handleRampRequest,json,response } from "./api";
import { createRampRuntime,type RampRuntime } from "./runtime";
import { loadAndBuildRampFunding } from "./funding";
import { publicOperation } from "./service";
import { asRampError,RampError } from "./errors";
import { validateIdempotencyKey } from "./domain";
const COOKIE="copby_ramp";
type Options={authorize?:typeof authorizeClient;env?:Record<string,string|undefined>;runtime?:()=>Promise<RampRuntime>|RampRuntime};
function fail(code:string,message:string,status=403):never{throw new RampError(code,message,status);}
function checkAddress(member:Membership|null,address:string,allowNew:boolean){
 if(member && !(allowNew && member.address===null) && member.address!==address)
   fail("PRIVATE_WALLET","La wallet no corresponde a esta invitación.");
}
function only(body:Record<string,unknown>,allowed:string[]){if(Object.keys(body).some(k=>!allowed.includes(k)))fail("INVALID_REQUEST","Revisa los datos del formulario.",400);}
export async function handleWalletRampRequest(request:Request,path:string[],options:Options={}):Promise<Response>{
 try{
  const env=options.env??process.env,network=env.NEXT_PUBLIC_CAVOS_NETWORK==="mainnet"?"mainnet":"testnet";
  const publicOrigin=new URL(env.RAMP_WEB_ORIGIN??env.NEXT_PUBLIC_CAVOS_REDIRECT_URI??"http://localhost:3000/").origin;
  const incomingHost=request.headers.get("host")??new URL(request.url).host;
  const member = incomingHost.toLowerCase() === new URL(publicOrigin).host &&
    !incomingHost.toLowerCase().endsWith(".copby.money") ? null :
    await (options.authorize ?? authorizeClient)(incomingHost,request.headers);
  const expected=member?.view.origin ?? publicOrigin;
  function requireRail(currency: unknown) {
    if(member && !member.view.currencies.some(c=>c===currency))
      fail("RAIL_DISABLED","Esta forma de pago no está disponible en tu cuenta.");
  }
  if(incomingHost.toLowerCase()!==new URL(expected).host.toLowerCase()||request.headers.get("sec-fetch-site")==="cross-site"||request.headers.has("origin")&&request.headers.get("origin")!==expected||request.method!=="GET"&&request.headers.get("origin")!==expected)fail("WRONG_ORIGIN","Abre COP By desde su dirección habitual.");
  if(!expected.startsWith("https://")&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(expected))fail("INVALID_ORIGIN_CONFIG","Configura una dirección HTTPS para pagos.",503);
  const route=path.join("/");
  if(route==="session"&&request.method==="DELETE"){const result=response({signedOut:true});result.headers.set("Set-Cookie",`${COOKIE}=; Path=/api/wallet-ramp; HttpOnly; SameSite=Strict; Max-Age=0${expected.startsWith("https:")?"; Secure":""}`);return result;}
  if(env.RAMP_WALLET_ENABLED!=="true"){
   if(route==="capabilities"&&request.method==="GET")return response({enabled:false,network,reason:"PAYMENTS_DISABLED"});
   fail("PAYMENTS_DISABLED","Los pagos bancarios todavía no están habilitados.",503);
  }
  const runtime=await (options.runtime?.()??createRampRuntime(member ? {...env,RAMP_WEB_ORIGIN:expected} : env));
  const capability=runtime.providers.tucop?.capability();const available=!!capability?.available&&capability.networks.includes(network);
  if(route==="capabilities"&&request.method==="GET")return response({enabled:available,network,...(member?{currencies:member.view.currencies}:{}),reason:available?null:"NETWORK_UNAVAILABLE"});
  const podsKyc=runtime.kyc?.capability(network)??{enabled:false,network,environment:"production",reason:"KYC_NOT_CONFIGURED"};
  if(member && path[0]==="pods")fail("RAIL_DISABLED","Servicio no disponible.");
  if(path[0]==="pods"&&new URL(request.url).search)fail("INVALID_REQUEST","Esta ruta no admite parámetros de consulta.",400);
  if(route==="pods/capabilities"&&request.method==="GET")return response(podsKyc);
  if(route==="limits"&&request.method==="GET"){
   if(!available||!runtime.tucop)fail("NETWORK_UNAVAILABLE","Los pagos bancarios no están disponibles en esta red.",503);
   const query=new URL(request.url).searchParams,currency=query.get("currency");
   if(query.getAll("currency").length!==1||!["BRL","COP","MXN"].includes(currency??"")||[...query.keys()].some(key=>key!=="currency"))fail("INVALID_CURRENCY","Elige BRL, COP o MXN.",400);
   requireRail(currency);
   return response(await runtime.tucop.client.payLimits(currency as "BRL"|"COP"|"MXN"));
  }
  const sessions=runtime.walletSessions;if(!sessions)fail("WALLET_AUTH_UNAVAILABLE","El acceso a pagos todavía no está disponible.",503);
  if(route==="challenge"&&request.method==="POST"){
   if(!available&&!podsKyc.enabled)fail("NETWORK_UNAVAILABLE","Los pagos bancarios no están disponibles en esta red.",503);
   const body=await json(request);only(body,["address","network"]);if(typeof body.address!=="string"||body.network!==network)fail("INVALID_WALLET","La cuenta no coincide con la red de la app.",400);
   checkAddress(member,body.address,true);
   return response(await sessions.challenge(body.address),201);
  }
  if(route==="session"&&request.method==="POST"){
   const body=await json(request);only(body,["id","publicKey","signature"]);if(typeof body.id!=="string"||typeof body.publicKey!=="string"||typeof body.signature!=="string")fail("INVALID_PROOF","Confirma el acceso con tu wallet.",400);
   const {session,cookie}=await sessions.verify(body as {id:string;publicKey:string;signature:string});
   if(member)await member.bind(session.address);
   const result=response({address:session.address,network:session.network,expiresAt:session.expiresAt,csrf:session.csrf});
   result.headers.set("Set-Cookie",`${COOKIE}=${cookie}; Path=/api/wallet-ramp; HttpOnly; SameSite=Strict; Max-Age=900${expected.startsWith("https:")?"; Secure":""}`);return result;
  }
  const cookie=request.headers.get("cookie")?.split(/;\s*/).find(v=>v.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);if(!cookie)fail("UNAUTHORIZED","Confirma el acceso a pagos con tu wallet.",401);
  const session=sessions.read(cookie);
  checkAddress(member,session.address,false);
  if(request.method!=="GET"){
   const digest=(v:string)=>createHash("sha256").update(v).digest();if(!timingSafeEqual(digest(request.headers.get("x-ramp-csrf")??""),digest(session.csrf)))fail("INVALID_CSRF","Confirma el acceso a pagos de nuevo.");
  }
  if(route==="session"&&request.method==="GET")return response({address:session.address,network:session.network,expiresAt:session.expiresAt,csrf:session.csrf});

  const customer=(member ? "wl-"+member.id+"_" : "")+sessions.customer(session);
  if(route==="spei-quota")requireRail("MXN");
  if(member && path[0]==="destinations" && path[1] && runtime.tucop){
   const destination=await runtime.tucop.destinations.get(customer,path[1]);
   requireRail(destination.snapshot.currency);
  }
  if(route==="spei-quota"&&request.method==="GET"){if(new URL(request.url).search)fail("INVALID_REQUEST","Esta ruta no admite parámetros de consulta.",400);if(!available)fail("NETWORK_UNAVAILABLE","Los pagos bancarios no están disponibles en esta red.",503);return response(await runtime.repository.speiQuota(customer,Date.now()));}
  let action:Parameters<typeof handleRampRequest>[1];let id:string|undefined;let body:Record<string,unknown>|undefined;
  if(route==="history"&&request.method==="GET"){if(new URL(request.url).search)fail("INVALID_REQUEST","El historial no admite parámetros de consulta.",400);const history=await walletBankHistory(runtime,customer,session.address,session.network);
    if(member)history.recipients=history.recipients.filter(r=>member.view.currencies.includes(r.currency));
    return response(history);}
  if(path[0]==="pods"){
   if(!podsKyc.enabled)fail(podsKyc.reason??"KYC_NOT_CONFIGURED","La verificación de Pods todavía no está disponible para esta red y entorno.",503);
   if(route==="pods/kyc/session"&&request.method==="POST"){
    body=await json(request);only(body,["cpf","email"]);body={...body,walletAddress:session.address};action="kyc_session";
   }else if(route==="pods/kyc/status"&&request.method==="GET")action="kyc_status";
   else if(route==="pods/kyc/reset"&&request.method==="POST"){body=await json(request);only(body,[]);action="kyc_reset";}
   else if(route==="pods/limits"&&request.method==="GET")action="limits";
   else fail("NOT_FOUND","Ruta no encontrada.",404);
  }else{
  if(!available)fail("NETWORK_UNAVAILABLE","Los pagos bancarios no están disponibles en esta red.",503);
  if(path[0]==="quotes"&&path.length===2&&request.method==="GET"){const key=validateIdempotencyKey(path[1]);const operation=await runtime.repository.byKey(customer,key);if(!operation||operation.provider!=="tucop")fail("OPERATION_NOT_FOUND","No encontramos una cotización pendiente. Puedes comenzar de nuevo.",404);if(operation.request.provider==="tucop")requireRail(operation.request.currency);return response(publicOperation(operation.acceptancePending?operation:await runtime.service.getForClient(customer,operation.id)));}
  if(route==="destinations"&&request.method==="POST"){action="tucop_destination_create";body=await json(request);requireRail(body.currency);}
  else if(path[0]==="destinations"&&path.length===2&&request.method==="GET"){action="tucop_destination_get";id=path[1];}
  else if(path[0]==="destinations"&&path.length===3&&path[2]==="confirm"&&request.method==="POST"){action="tucop_destination_confirm";id=path[1];body=await json(request);}
  else if(route==="quotes"&&request.method==="POST"){
   body=await json(request);only(body,["destinationId","currency","amount"]);requireRail(body.currency);const key=validateIdempotencyKey(request.headers.get("idempotency-key"));
   body={...body,provider:"tucop",sourceAddress:session.address,network:session.network,returnMemo:`copby-${createHash("sha256").update(key).digest("hex").slice(0,16)}`};action="quotes";
  }else if(path[0]==="operations"&&path.length>=2&&path.length<=3){
   id=path[1];if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))fail("INVALID_OPERATION_ID","Operación no válida.",400);
   const owned=await runtime.service.get(customer,id);if(owned.provider!=="tucop"||owned.request.sourceAddress!==session.address||owned.request.network!==session.network)fail("OPERATION_NOT_FOUND","Operación no encontrada.",404);
   // Preserve reads, reconciliation and reporting already broadcast funds after a rail is disabled.
   if(path[2]==="prepare"||path[2]==="accept")requireRail(owned.request.provider==="tucop"?owned.request.currency:null);
   if(path.length===3&&path[2]==="prepare"&&request.method==="POST"){
    const input=await json(request);only(input,["reviewRevision"]);if(typeof input.reviewRevision!=="string"||!/^[a-f0-9]{64}$/.test(input.reviewRevision))fail("INVALID_REVIEW","Revisa los datos del pago antes de firmar.",400);
    const transaction=await runtime.service.reserveFunding(customer,id,input.reviewRevision,op=>loadAndBuildRampFunding(op,session.network));return response({transaction,operation:publicOperation(await runtime.service.get(customer,id))});
   }
   if(path.length===2&&request.method==="GET"){if(owned.acceptancePending)return response(publicOperation(owned));action="get";}
   else if(path.length===3&&request.method==="POST"&&["accept","funding","reconcile"].includes(path[2])){action=path[2] as "accept"|"funding"|"reconcile";if(action==="funding")body=await json(request);}
   else fail("NOT_FOUND","Ruta no encontrada.",404);
  }else fail("NOT_FOUND","Ruta no encontrada.",404);
  }
  const headers=new Headers({Authorization:`Bearer ${env.RAMP_INTERNAL_API_TOKEN??""}`,"X-Ramp-Customer-Id":customer});
  const key=request.headers.get("idempotency-key");if(key)headers.set("Idempotency-Key",key);if(body)headers.set("Content-Type","application/json");
  return handleRampRequest(new Request(expected+"/api/ramp",{method:request.method,headers,...(body?{body:JSON.stringify(body)}:{})}),action,id,{env,runtime:()=>runtime});
 }catch(error){const safe=asRampError(error);return response({error:{code:safe.code,message:safe.message,retryable:safe.retryable}},safe.status);}
}
