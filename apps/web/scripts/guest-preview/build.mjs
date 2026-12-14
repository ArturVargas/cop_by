// Builds into an existing copy of the juror preview, keeping its video + range handler.
// No app credentials, real database, Cavos or live payment bindings.
import {createRequire} from "node:module";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {resolve,join} from "node:path";
import {execFileSync} from "node:child_process";
const require=createRequire(import.meta.url);
const {buildSync}=createRequire(require.resolve("wrangler/package.json"))("esbuild");
const dir=resolve(process.argv[2]),assets=join(dir,"public");
const config=JSON.parse(readFileSync(join(dir,"jurado.jsonc"),"utf8"));
if(config.name!=="copby-pey-jurado"||config.workers_dev!==false||!config.preview_urls)throw Error("Expected jury preview");
const index=join(assets,"index.html");
const html=readFileSync(index,"utf8").replace('href="https://codi.copby.money/collections/demo"','href="/collections/demo"');
if(!html.includes('href="/collections/demo"'))throw Error("Expected guest button");
writeFileSync(index,html);
const run=buildSync({entryPoints:["src/lib/collections/guest-server.ts"],write:false,bundle:true,platform:"node",format:"cjs",packages:"external"});
const mod={exports:{}};
new Function("module","require",run.outputFiles[0].text)(mod,require);
const client=join(assets,"guest.js");
buildSync({entryPoints:["scripts/guest-preview/client.tsx"],bundle:true,jsx:"automatic",minify:true,
 define:{DEMO_QUOTE:JSON.stringify(mod.exports.guestQuote)},outfile:client,alias:{"@":resolve("src")}});
mkdirSync(join(assets,"collections"),{recursive:true});
const css=join(assets,"guest.css");
const base=execFileSync(process.execPath,[require.resolve("tailwindcss/lib/cli.js"),"-i","src/app/globals.css","--minify"],{encoding:"utf8"});
writeFileSync(css,base+"\n"+readFileSync("src/app/wallet.css","utf8")+"\n"+readFileSync(css,"utf8"));
writeFileSync(join(assets,"collections/demo.html"),`<!doctype html><html lang="es-MX"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Prueba de cobros · COP By</title><link rel="stylesheet" href="/guest.css"></head>
<body class="cash-shell min-h-screen bg-wallet-surface"><main id="root"></main><script src="/guest.js" defer></script></body></html>`);
buildSync({stdin:{resolveDir:process.cwd(),loader:"ts",contents:`
import {simulateReceipt} from "./src/lib/collections/guest-server";
import {guestId} from "./src/lib/collections/guest";
import {readBytes} from "./src/lib/ramp/body";
import video from ${JSON.stringify(join(dir,"video-range.mjs"))};
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname!=="/api/guest-receipt")return video.fetch(request,env);
  if(request.method!=="POST"||request.headers.get("origin")!==url.origin||request.headers.get("content-type")!=="application/json")return new Response(null,{status:403});
  try{
    const body=JSON.parse(new TextDecoder().decode(await readBytes(request,100)));
    if(typeof body.id!=="string"||!guestId.test(body.id)||Object.keys(body).length!==1)throw Error();
    simulateReceipt(body.id);
    return Response.json({verified:true,simulation:true},{headers:{"Cache-Control":"no-store"}});
  }catch{return new Response(null,{status:400});}
 }
};`},bundle:true,minify:true,platform:"node",format:"esm",outfile:join(dir,"preview.mjs")});
writeFileSync(join(dir,"preview.jsonc"),JSON.stringify({name:config.name,compatibility_date:"2026-11-25",compatibility_flags:["nodejs_compat"],workers_dev:false,preview_urls:true,main:"preview.mjs",assets:{directory:"./public",binding:"ASSETS",run_worker_first:["/copby-pey-demo.mp4","/api/guest-receipt"]}},null,2));
