import assert from "node:assert/strict";
import test from "node:test";
import * as settings from "../providers/pods-client";
import { PodsClient } from "../providers/pods-client";

test("Pods environment selects dedicated credentials without a sandbox to production fallback",async()=>{
 const resolve=(settings as any).podsSettings;assert.equal(typeof resolve,"function","environment selector must exist");
 const env={PODS_ENVIRONMENT:"sandbox",PODS_SANDBOX_ENABLED:"true",PODS_SANDBOX_API_KEY:"staging-key",PODS_API_KEY:"production-key"};
 let observed:any;const client=new PodsClient({...resolve(env),fetcher:async(url:any,init:any)=>{observed={url:String(url),key:init.headers["x-api-key"]};return Response.json({status:"ok"});}});
 await client.request("/health");assert.deepEqual(observed,{url:"https://staging-api.pods.finance/health",key:"staging-key"});
 let calls=0;const missing=resolve({...env,PODS_SANDBOX_API_KEY:undefined});
 await assert.rejects(()=>new PodsClient({...missing,fetcher:async()=>{calls++;return Response.json({});}}).request("/health"));assert.equal(calls,0);
 assert.equal(resolve({PODS_API_KEY:"production-key"}).baseUrl,"https://api.pods.finance");
 for(const input of [{...env,PODS_SANDBOX_API_BASE_URL:"https://api.pods.finance"},{PODS_API_BASE_URL:"https://staging-api.pods.finance"},{PODS_API_BASE_URL:"https://api.pods.finance/extra"},{PODS_API_BASE_URL:"https://api.pods.finance?key=value"},{PODS_API_BASE_URL:"https://evil.example"},{PODS_ENVIRONMENT:"staging"},{...env,PODS_SANDBOX_ENABLED:"false"}])assert.throws(()=>resolve(input));
});
