import assert from "node:assert/strict";
import test from "node:test";
import * as worker from "../../../../workers/reconciler";
test("scheduled reconciliation uses only the internal binding and server token",async()=>{
 const run=(worker as any).reconcileScheduled;assert.equal(typeof run,"function","scheduled reconciliation must exist");let calls=0;
 const result=await run({RAMP_INTERNAL_API_TOKEN:"x".repeat(40),APP:{fetch:async(request:Request)=>{calls++;assert.equal(request.url,"https://stellar.copby.money/api/ramp/reconcile");assert.equal(request.method,"POST");assert.equal(request.headers.get("Authorization"),"Bearer "+"x".repeat(40));assert.equal(request.redirect,"manual");assert.deepEqual(await request.json(),{limit:2});return Response.json({reconciled:0,events:0,errors:0});}}});
 assert.deepEqual(result,{reconciled:0,events:0,errors:0});assert.equal(calls,1);
});
test("scheduled reconciliation fails closed for missing credentials and failed responses",async()=>{
 const run=(worker as any).reconcileScheduled;assert.equal(typeof run,"function");let calls=0;
 await assert.rejects(()=>run({APP:{fetch:async()=>{calls++;return Response.json({});}}}));assert.equal(calls,0);
 await assert.rejects(()=>run({RAMP_INTERNAL_API_TOKEN:"x".repeat(40),APP:{fetch:async()=>new Response("private provider payload",{status:401})}}),(error:any)=>!error.message.includes("private"));
 await assert.rejects(()=>run({RAMP_INTERNAL_API_TOKEN:"x".repeat(40),APP:{fetch:async()=>Response.json({reconciled:0,events:0,errors:1})}}));
});
