type Env={APP:{fetch(request:Request):Promise<Response>};RAMP_INTERNAL_API_TOKEN?:string};
type Summary={reconciled:number;events:number;errors:number};
export async function reconcileScheduled(env:Env):Promise<Summary>{
 const token=env.RAMP_INTERNAL_API_TOKEN;
 if(!token||token.length<32||!env.APP?.fetch)throw new Error("Reconciliation worker is not configured");
 const response=await env.APP.fetch(new Request("https://stellar.copby.money/api/ramp/reconcile",{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({limit:2}),redirect:"manual",signal:AbortSignal.timeout(55000)}));
 if(!response.ok){await response.body?.cancel();throw new Error(`Reconciliation returned HTTP ${response.status}`);}
 const result=await response.json() as Summary;
 if(!result||![result.reconciled,result.events,result.errors].every(v=>Number.isSafeInteger(v)&&v>=0))throw new Error("Reconciliation returned an invalid summary");
 if(result.errors)throw new Error(`Reconciliation reported ${result.errors} provider errors`);
 return {reconciled:result.reconciled,events:result.events,errors:result.errors};
}
export default {async scheduled(_event:unknown,env:Env){const summary=await reconcileScheduled(env);console.log("ramp_reconciliation",summary);}};
