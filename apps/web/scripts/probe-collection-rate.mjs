import {createRequire} from "node:module";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const root=fileURLToPath(new URL("../",import.meta.url)),require=createRequire(import.meta.url);
const key=process.env.COIN_GECKO_API_KEY,publicProbe=process.argv.includes("--public-reference");
if(!key&&!publicProbe)throw Error("Configure COIN_GECKO_API_KEY, or explicitly use --public-reference for a non-fundable public reference probe");
const {build}=createRequire(require.resolve("wrangler/package.json"))("esbuild"),directory=await mkdtemp(join(tmpdir(),"copby-rate-probe-"));
try{
 const output=join(directory,"probe.cjs");
 await build({stdin:{resolveDir:root,loader:"ts",contents:`import {parseMarketReference,previewCollection} from "./src/lib/collections/pricing";
async function main(){
 const key=process.env.COIN_GECKO_API_KEY;
 const response=await fetch("https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=mxn&include_last_updated_at=true&precision=8",{headers:key?{"x-cg-demo-api-key":key}:{},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("CoinGecko HTTP "+response.status);
 const body=await response.json(),now=Date.now(),rate=parseMarketReference(body,now);
 const preview=previewCollection({mxnAmount:"100",rate,feesUsdc:[]},now);
 console.log(JSON.stringify({kind:preview.kind,source:rate.source,pair:rate.pair,mxnPerUsdc:rate.mxnPerUsdc,observedAt:new Date(rate.observedAt).toISOString(),expiresAt:new Date(rate.expiresAt).toISOString(),merchantMxn:preview.merchantMxn,principalUsdc:preview.merchantUsdc,liveProviderFeesQualified:false,credentialConfigured:!!key,liveFundsMoved:false},null,2));
}
main().catch(e=>{console.error(JSON.stringify({status:"unavailable",message:e.message}));process.exitCode=1;});`},outfile:output,bundle:true,platform:"node",packages:"external"});
 execFileSync(process.execPath,[output],{stdio:"inherit",env:{...process.env,NODE_PATH:join(root,"node_modules")}});
}finally{await rm(directory,{recursive:true,force:true});}
