import { handleRampRequest,json,response } from "./api";
import { RampError } from "./errors";
import { validateIdempotencyKey } from "./domain";
import { loadAndBuildRampFunding } from "./funding";
import { publicOperation } from "./service";
import type { RampRuntime } from "./runtime";
import type { RampNetwork } from "./types";
function fail(code:string,message:string,status=400):never{throw new RampError(code,message,status);}
function only(body:Record<string,unknown>,fields:string[]){if(Object.keys(body).some(key=>!fields.includes(key)))fail("INVALID_REQUEST","Revisa los datos del formulario.");}
/** Called only after the wallet facade verifies session, same-origin and CSRF. */
export async function handlePodsWalletRequest(request:Request,path:string[],context:{runtime:RampRuntime;customer:string;session:{address:string;network:RampNetwork};env:Record<string,string|undefined>;origin:string}):Promise<Response>{
 const {runtime,customer,session,env,origin}=context,route=path.join("/");
 const capability=runtime.kyc?.capability(session.network),provider=runtime.providers.pods?.capability();
 const paymentsEnabled=capability?.enabled&&provider?.available&&provider.networks.includes(session.network);
 const enabled=()=>{if(!capability?.enabled)fail(capability?.reason??"KYC_NOT_CONFIGURED","La verificación de Pods no está disponible en esta red.",503);};
 const payEnabled=()=>{if(!paymentsEnabled)fail("PROVIDER_NOT_CONFIGURED","Los pagos PIX con Pods no están disponibles.",503);};
 const forward=(action:Parameters<typeof handleRampRequest>[1],body?:unknown,id?:string)=>{
  const headers=new Headers({Authorization:`Bearer ${env.RAMP_INTERNAL_API_TOKEN??""}`,"X-Ramp-Customer-Id":customer});const key=request.headers.get("idempotency-key");if(key)headers.set("Idempotency-Key",key);if(body!==undefined)headers.set("Content-Type","application/json");
  return handleRampRequest(new Request(origin+"/api/ramp",{method:request.method,headers,...(body!==undefined?{body:JSON.stringify(body)}:{})}),action,id,{env,runtime:()=>runtime});
 };
 if(route==="kyc/session"&&request.method==="POST"){enabled();const body=await json(request);only(body,["cpf","email"]);return forward("kyc_session",{...body,walletAddress:session.address});}
 if(route==="kyc/status"&&request.method==="GET"){enabled();return forward("kyc_status");}
 if(route==="kyc/reset"&&request.method==="POST"){enabled();only(await json(request),[]);return forward("kyc_reset",{});}
 if(route==="limits"&&request.method==="GET"){enabled();return forward("limits");}
 if(path[0]==="quotes"&&path.length===2&&request.method==="GET"){
  const key=validateIdempotencyKey(path[1]),operation=await runtime.repository.byKey(customer,key);
  if(!operation||operation.provider!=="pods"||operation.request.sourceAddress!==session.address||operation.request.network!==session.network)fail("OPERATION_NOT_FOUND","No encontramos esa cotización de Pods.",404);
  return response(publicOperation(await runtime.service.getForClient(customer,operation.id)));
 }
 if(route==="quotes"&&request.method==="POST"){
  payEnabled();const body=await json(request);only(body,["amount","pixKey","thirdParty"]);validateIdempotencyKey(request.headers.get("idempotency-key"));
  const profile=await runtime.kyc!.status(customer);
  return forward("quotes",{...body,provider:"pods",network:session.network,sourceAddress:session.address,kycUserId:profile.kycUserId});
 }
 if(path[0]!=="operations"||path.length<2||path.length>3)fail("NOT_FOUND","Ruta no encontrada.",404);
 const id=path[1];if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))fail("INVALID_OPERATION_ID","Operación no válida.");
 const owned=await runtime.service.get(customer,id);
 if(owned.provider!=="pods"||owned.request.sourceAddress!==session.address||owned.request.network!==session.network)fail("OPERATION_NOT_FOUND","Operación no encontrada.",404);
 if(path.length===2&&request.method==="GET")return forward("get",undefined,id);
 if(request.method!=="POST")fail("NOT_FOUND","Ruta no encontrada.",404);
 if(path[2]==="prepare"){
  payEnabled();if(owned.request.provider!=="pods")fail("INVALID_PROVIDER","Operación no encontrada.",404);
  await runtime.kyc!.assertApproved(customer,owned.request.kycUserId,session.address);
  const input=await json(request);only(input,["reviewRevision"]);if(typeof input.reviewRevision!=="string"||!/^[a-f0-9]{64}$/.test(input.reviewRevision))fail("INVALID_REVIEW","Revisa los datos del pago antes de firmar.");
  const transaction=await runtime.service.reserveFunding(customer,id,input.reviewRevision,op=>loadAndBuildRampFunding(op,session.network));return response({transaction,operation:publicOperation(await runtime.service.get(customer,id))});
 }
 if(path[2]==="accept"){payEnabled();only(await json(request),[]);return forward("accept",{},id);}
 if(path[2]==="reconcile"){only(await json(request),[]);return forward("reconcile",{},id);}
 if(path[2]==="funding")return forward("funding",await json(request),id);
 fail("NOT_FOUND","Ruta no encontrada.",404);
}
