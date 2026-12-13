import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync, symlinkSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const require=createRequire(import.meta.url),root=resolve(import.meta.dirname,"..");
let chromium;
try{({chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright"));}catch{throw Error("Install/use an existing Playwright test runtime and set PLAYWRIGHT_MODULE to its module path. No application dependency is required.");}
const {buildSync,build}=createRequire(require.resolve("wrangler/package.json"))("esbuild");
const {DatabaseSync}=require("node:sqlite"),{Keypair}=require("@stellar/stellar-sdk");
const directory=mkdtempSync(join(tmpdir(),"copby-collect-ui-"));symlinkSync(join(root,"node_modules"),join(directory,"node_modules"),"dir");
const database=new DatabaseSync(":memory:");
for(const name of ["0006_collections.sql","0007_collection_qr.sql"])database.exec(readFileSync(join(root,"migrations/d1",name),"utf8"));
const db={prepare(sql){let args=[];return{bind(...values){args=values;return this;},async first(){return database.prepare(sql).get(...args)??null;},async all(){return{results:database.prepare(sql).all(...args)};},async run(){return database.prepare(sql).run(...args);}};}};
const nodeFile=join(directory,"api.cjs");
buildSync({stdin:{contents:`export {handleCollectionRequest} from './src/lib/collections/api';export {RampCodec} from './src/lib/ramp/codec';export {WalletSessions} from './src/lib/ramp/wallet-session';export {D1CollectionRepository} from './src/lib/collections/repository';export {CollectionService} from './src/lib/collections/service';export {CollectionQrService} from './src/lib/collections/qr';export {PeyClient} from './src/lib/collections/pey/client';`,resolveDir:root,loader:"ts"},outfile:nodeFile,bundle:true,platform:"node",format:"cjs",packages:"external"});
const {handleCollectionRequest,RampCodec,WalletSessions,D1CollectionRepository,CollectionService,CollectionQrService,PeyClient}=require(nodeFile);
const keys=[Keypair.random(),Keypair.random()],challenges=new Map(),controls={dropCreate:false,dropQr:false,bankStatus:"PENDING",bankPosts:0,qrPosts:0};
const codec=new RampCodec(Buffer.alloc(32,31).toString("base64")),repo=new D1CollectionRepository(db,codec),service=new CollectionService(repo,codec);
const bank={alias:"Cuenta del local",name:"Titular de prueba",clabe:"032180000118359719",entity:"BUSINESS"};
const pey=new PeyClient({enabled:true,apiKey:"synthetic-test-key",fetch:async(url)=>{
  if(String(url).endsWith("/bank-account")){controls.bankPosts++;return Response.json({id:"01JBAVWE4NS5TGXHWGMX3KH23Q",codiStatus:"PENDING"});}
  if(String(url).includes("bank-account/"))return controls.bankGetFails?Response.json({error:{type:"SERVICE_UNAVAILABLE"}},{status:503}):Response.json({...bank,id:"01JBAVWE4NS5TGXHWGMX3KH23Q",codiStatus:controls.bankStatus});
  controls.qrPosts++;return Response.json({id:"UI-QR-"+controls.qrPosts,qrString:JSON.stringify({TYP:1,IDC:"UI-QR-"+controls.qrPosts})},{status:201});
}});
let origin="",runtime;
const env={COLLECTIONS_ENABLED:"true",COLLECTIONS_PILOT_WALLETS:keys.map(k=>k.publicKey()).join(","),NEXT_PUBLIC_CAVOS_NETWORK:"testnet"};
await build({stdin:{contents:`import {createRoot} from 'react-dom/client';import {MerchantCollectionFlow} from './src/components/collections/merchant-collection-flow';import {PayerCollectionFlow} from './src/components/collections/payer-collection-flow';import {StellarHome} from './src/components/stellar-home';const root=createRoot(document.getElementById('root'));window.renderAccount=(index=0,kind="merchant")=>{const address=window.fixtureAddresses[index];const wallet={address,signMessage:async(message)=>{const value=await (await fetch('/__fixture/sign',{method:'POST',body:JSON.stringify({index,message})})).json();return {...value,signature:Uint8Array.from(atob(value.signature),c=>c.charCodeAt(0))};}};window.fixtureWallet={wallet,address,status:'ready',trustlineReady:true,configured:true,isAuthenticated:true,usdcBalance:'100',usdc:{code:'USDC',issuer:'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'},ensureAccountAndTrustline:async()=>{},refreshUsdcBalance:async()=>{},openModal:()=>{},logout:async()=>{}};document.getElementById("root").classList.toggle("cash-workspace",kind!=="home");root.render(kind==='home'?<StellarHome key={address}/>:kind==="payer"?<PayerCollectionFlow key={address} wallet={wallet} network="testnet"/>:<MerchantCollectionFlow key={address} wallet={wallet} network="testnet"/>);};window.renderAccount();`,resolveDir:root,loader:"tsx"},outfile:join(directory,"ui.js"),bundle:true,platform:"browser",jsx:"automatic",alias:{"@":join(root,"src")},define:{"process.env.NODE_ENV":'"production"',"process.env":'{}'},plugins:[{name:"role-wallet",setup(b){b.onResolve({filter:/use-stellar-wallet$/},()=>({path:"wallet",namespace:"role-fixture"}));b.onResolve({filter:/^next\/navigation$/},()=>({path:"navigation",namespace:"role-fixture"}));b.onLoad({filter:/.*/,namespace:"role-fixture"},args=>({loader:"js",contents:args.path==="wallet"?"export const useStellarWallet=()=>window.fixtureWallet;":"export const useRouter=()=>({replace:path=>window.location.assign(path)});"}));}}]});
execFileSync(process.execPath,[require.resolve("tailwindcss/lib/cli.js"),"-i",join(root,"src/app/globals.css"),"-o",join(directory,"style.css"),"--minify"],{cwd:root,stdio:"pipe"});
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,origin||"http://127.0.0.1");let body="";for await(const chunk of req)body+=chunk;
    if(url.pathname==="/__fixture/sign"){
      controls.signatures=(controls.signatures??0)+1;const input=JSON.parse(body),bytes=Buffer.from(input.message),key=keys[input.index];
      res.setHeader("Content-Type","application/json");res.end(JSON.stringify({curve:"ed25519",publicKey:key.publicKey(),signature:key.sign(Buffer.concat([Buffer.from(`Cavos Signed Message:\n${bytes.length}\n`),bytes])).toString("base64")}));return;
    }
    if(url.pathname==="/__fixture/control"){Object.assign(controls,JSON.parse(body));res.end("ok");return;}
    if(url.pathname.startsWith("/api/collections/")){
      const path=url.pathname.slice("/api/collections/".length).split("/");
      const result=await handleCollectionRequest(new Request(url,{method:req.method,headers:req.headers,...(req.method==="GET"||req.method==="HEAD"?{}:{body})}),path,{env,runtime:()=>runtime});
      if(req.method==="POST"&&path.join("/")==="orders"&&controls.dropCreate){controls.dropCreate=false;res.writeHead(200,{"Content-Type":"application/json"});res.end("{");return;}
      if(req.method==="POST"&&path.at(-1)==="qr"&&controls.dropQr){controls.dropQr=false;res.writeHead(200,{"Content-Type":"application/json"});res.end("{");return;}
      if(path.join("/")==="resolve"){
        controls.resolvePosts=(controls.resolvePosts??0)+1;
        if(controls.holdResolve)await new Promise(resolve=>{controls.releaseResolve=resolve;});
        if(controls.failResolve){res.writeHead(503,{"Content-Type":"application/json"});res.end(JSON.stringify({error:{code:"UNAVAILABLE",message:"No pudimos consultar el cobro. Reintenta."}}));return;}
      }
      res.writeHead(result.status,Object.fromEntries(result.headers));res.end(await result.text());return;
    }
    if(url.pathname==="/ui.js"||url.pathname==="/style.css"){res.setHeader("Content-Type",url.pathname.endsWith(".js")?"text/javascript":"text/css");res.end(readFileSync(join(directory,url.pathname.slice(1))));return;}
    res.setHeader("Content-Type","text/html");res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cobrar · prueba local</title><link rel="stylesheet" href="/style.css"><style>${readFileSync(join(root,"src/app/wallet.css"),"utf8")}#root:has(> .cash-home){max-width:none;padding-inline:0}</style><body class="cash-shell bg-wallet-surface text-wallet-ink"><main id="root" class="mx-auto w-full max-w-md px-4 py-8 sm:max-w-lg"></main><script>window.fixtureAddresses=${JSON.stringify(keys.map(k=>k.publicKey()))}</script><script type="module" src="/ui.js"></script></body></html>`);
  }catch(error){res.statusCode=500;res.end("Local fixture failed");console.error(error.message);}
});
let browser;
const captures=process.env.COLLECTION_UI_CAPTURES;const checked=[];
try{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));origin=`http://127.0.0.1:${server.address().port}`;env.RAMP_WEB_ORIGIN=origin;
  const sessions=new WalletSessions({async put(v){challenges.set(v.id,v);return true;},async get(id){return challenges.get(id)??null;},async consume(id){return challenges.delete(id);}},codec,{origin,network:"testnet",appId:"ui-test",environment:"development",loadAccount:async(_,address)=>({id:address,thresholds:{low_threshold:1,med_threshold:1,high_threshold:1},signers:[{key:address,type:"ed25519_public_key",weight:1}]})});
  runtime={sessions,service,qr:new CollectionQrService(repo,service,codec,pey)};
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
  const page=await browser.newPage({viewport:{width:1440,height:1050}});page.setDefaultTimeout(6000);
  const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error("Role fixture browser:",e.message);});
  const shot=async(name,width=390)=>{if(!captures)return;mkdirSync(captures,{recursive:true});await page.setViewportSize({width,height:1000});await page.evaluate(async()=>{document.activeElement?.blur();window.scrollTo(0,0);await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});await page.screenshot({path:join(captures,name+".png"),fullPage:true,animations:"disabled",caret:"hide"});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.ok(await page.locator("main").evaluate(el=>{const home=el.querySelector(".cash-home");return home?home.getBoundingClientRect().width<=1032:el.getBoundingClientRect().width<=512;}));};
  const button=name=>page.getByRole("button",{name,exact:true});
  await page.goto(origin);await page.waitForFunction(()=>typeof window.renderAccount==="function");await page.evaluate(()=>{localStorage.setItem("cop_by_onboarding_seen","true");window.renderAccount(0,"home");});
  await page.getByRole("link",{name:"Quiero cobrar con COP By en mi negocio",exact:true}).waitFor();assert.equal(await page.getByRole("link",{name:"Cobrar",exact:true}).count(),0);assert.equal(await page.getByRole("link",{name:/Operar cobros|Abrir prueba de escrow/}).count(),0);
  assert.equal(await page.getByRole("tab").count(),3);await shot("wallet-personal-mobile");await shot("wallet-personal-desktop",1440);checked.push("personal wallet hides merchant and operator actions until explicit merchant setup");
  await page.getByRole("tab",{name:"Recibir",exact:true}).click();
  assert.equal(await page.getByRole("link",{name:"Obtener USDC de prueba"}).getAttribute("href"),"https://faucet.circle.com/");
  await shot("mobile-testnet-faucet");
  await page.evaluate(()=>window.renderAccount(0));await button("Abrir mi comercio").click();
  await page.getByLabel("Nombre del comercio").fill("Café del Parque");await page.getByLabel("USDC en mi wallet").check();
  await button("Crear comercio").click();await page.getByRole("heading",{name:"Cobrar en pesos"}).waitFor();checked.push("signed wallet proof and durable profile");
  await page.evaluate(()=>window.renderAccount(0,"home"));await page.getByRole("link",{name:"Cobrar",exact:true}).waitFor();assert.equal(await page.getByRole("link",{name:"Cobrar",exact:true}).getAttribute("href"),"/collections/merchant");assert.equal(await page.getByRole("link",{name:"Quiero cobrar con COP By en mi negocio",exact:true}).count(),0);await shot("wallet-merchant-mobile");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const fits = await page.locator(".cash-tools").evaluate(row => {
      const actions = Array.from(row.querySelectorAll("button,a"));
      return actions.length === 5 && actions.every((action, i) => {
        const box = action.getBoundingClientRect();
        return box.width >= 44 && box.right <= innerWidth &&
          (!i || actions[i - 1].getBoundingClientRect().right <= box.left + 1);
      });
    });
    assert.ok(fits, "Merchant wallet actions fit at " + width);
  }
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.evaluate(()=>window.renderAccount(0));await page.getByRole("heading",{name:"Cobrar en pesos"}).waitFor();checked.push("merchant opt-in restores from authenticated saved profile on the wallet home");
  await shot("desktop",1440);await shot("mobile-form");
  await page.getByLabel("Monto en MXN").fill("100,25");await page.getByLabel("Concepto").fill("Desayuno");
  await button("Generar QR").click();await page.getByRole("img",{name:/QR del cobro/}).waitFor();checked.push("saved MXN order and real QR encoding");await shot("mobile-qr");
  const first=database.prepare("SELECT id FROM collection_orders ORDER BY created_at DESC LIMIT 1").get().id;
  await page.reload();await page.getByRole("heading",{name:"Cobrar en pesos"}).waitFor();await button("Ver cobro de 100.25 MXN").click();await page.getByRole("img",{name:/QR del cobro/}).waitFor();checked.push("reload and reopen persisted QR");
  await button("Volver a cobrar").click();await button("Editar comercio").click();await page.getByLabel("MXN en mi cuenta").check();await button("Guardar cambios").click();
  assert.equal((await service.order({address:keys[0].publicKey(),network:"testnet"},first)).mode,"USDC");checked.push("default change preserves old order");
  const existingBank=process.env.COLLECTION_BANK_SETUP==="existing";
  assert.match(await page.getByRole("link",{name:"cuenta de prueba de Pey"}).getAttribute("href"),/^https:\/\/docs\.pey\.mx\//);
  if(existingBank){await page.getByLabel("Identificador de cuenta bancaria en Pey",{exact:true}).fill("01JBAVWE4NS5TGXHWGMX3KH23Q");await shot("mobile-link-existing");await shot("desktop-link-existing",1440);}else await page.getByLabel("Registrar una cuenta nueva",{exact:true}).check();
  await page.getByLabel("Titular de la cuenta").fill(bank.name);await page.getByLabel("CLABE").fill(bank.clabe);await page.getByLabel("Alias de la cuenta").fill(bank.alias);await page.getByLabel("Empresa").check();
  await button(existingBank?"Vincular mi cuenta Pey":"Registrar cuenta CoDi").click();await page.getByText("Registro pendiente",{exact:true}).waitFor();assert.equal(controls.bankPosts,existingBank?0:1);await shot("mobile-bank-pending");
  controls.bankStatus="ACTIVE";await button("Actualizar cuenta CoDi").click();await page.getByText("Cuenta CoDi activa",{exact:true}).waitFor();checked.push("owned bank registration and canonical ACTIVE refresh");
  await page.getByLabel("Monto en MXN").fill("100");await page.getByLabel("Concepto").fill("Compra CoDi");controls.dropQr=true;
  await button("Generar QR").click();await button("Actualizar estado del QR").waitFor();await button("Actualizar estado del QR").click();await page.getByRole("img",{name:/QR del cobro/}).waitFor();assert.equal(controls.qrPosts,0);checked.push("unknown checkout QR response resumes without issuing a bank QR before funding");
  controls.bankStatus="ERROR";await button("Actualizar cuenta CoDi").click();await page.getByText("Revisar cuenta CoDi",{exact:true}).waitFor();assert.equal(await page.getByRole("img",{name:/QR del cobro/}).count(),0);assert.equal(await button("Copiar código").count(),0);
  controls.bankStatus="ACTIVE";await button("Actualizar cuenta CoDi").click();await button("Actualizar estado del QR").click();await page.getByRole("img",{name:/QR del cobro/}).waitFor();
  controls.bankGetFails=true;await button("Actualizar cuenta CoDi").click();await page.getByRole("alert").waitFor();assert.equal(await page.getByRole("img",{name:/QR del cobro/}).count(),0);controls.bankGetFails=false;await button("Actualizar cuenta CoDi").click();await button("Actualizar estado del QR").click();await page.getByRole("img",{name:/QR del cobro/}).waitFor();checked.push("inactive bank and failed bank refresh suppress QR and copy control");await shot("mobile-codi-qr");
  await button("Volver a cobrar").click();controls.dropCreate=true;await page.getByLabel("Monto en MXN").fill("120");await page.getByLabel("Concepto").fill("Cobro por recuperar");await button("Generar QR").click();await button("Recuperar cobro").waitFor();
  const count=database.prepare("SELECT COUNT(*) count FROM collection_orders").get().count;
  await page.reload();await button("Recuperar cobro").click();await page.getByRole("img",{name:/QR del cobro/}).waitFor();assert.equal(database.prepare("SELECT COUNT(*) count FROM collection_orders").get().count,count);checked.push("unknown create survives real reload with same idempotency key");
  await button("Volver a cobrar").click();await page.getByLabel("Monto en MXN").fill("0");await page.getByLabel("Concepto").fill("Validación");await button("Generar QR").click();assert.equal(await page.getByLabel("Monto en MXN").evaluate(el=>el===document.activeElement),true);assert.equal(database.prepare("SELECT COUNT(*) count FROM collection_orders").get().count,count);checked.push("invalid amount focuses field without creating order");
  await page.getByLabel("Monto en MXN").fill("140");await page.evaluate(()=>{window.originalStorageWrite=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new Error("storage blocked");};});await button("Generar QR").click();await page.getByRole("alert").waitFor();assert.equal(database.prepare("SELECT COUNT(*) count FROM collection_orders").get().count,count);await page.evaluate(()=>{Storage.prototype.setItem=window.originalStorageWrite;});checked.push("blocked storage prevents an unrecoverable create request");
  await button("Ver cobro de 120.00 MXN").click();await page.getByRole("img",{name:/QR del cobro/}).waitFor();
  await page.evaluate(()=>{const original=Date.now;window.restoreClock=()=>{Date.now=original;};Date.now=()=>original()+16*60*1000;});await page.getByText("Cobro vencido",{exact:true}).waitFor({timeout:4000});assert.equal(await page.getByRole("img",{name:/QR del cobro/}).count(),0);checked.push("local expiry hides QR");await shot("mobile-expired");
  await page.evaluate(()=>window.renderAccount(1));await button("Abrir mi comercio").click();await page.getByLabel("Nombre del comercio").waitFor();assert.equal(await page.getByText("Café del Parque",{exact:true}).count(),0);checked.push("account switch removes private merchant data");
  await page.evaluate(()=>{window.restoreClock();window.renderAccount(1,"payer");});
  await page.getByRole("heading",{name:"Pagar un cobro",exact:true}).waitFor();
  const signCount=controls.signatures,orderCount=database.prepare("SELECT count(*) count FROM collection_orders").get().count;
  const payload=`copby:collection:${first}`,code=page.getByLabel("Código del cobro",{exact:true});
  assert.equal(controls.signatures,signCount);await shot("payer-mobile-input");await shot("payer-desktop-input",1440);
  await page.evaluate(()=>{Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:async()=>{throw new DOMException("denied","NotAllowedError");}}});});
  await button("Escanear QR").click();await page.getByRole("alert").filter({hasText:"No tenemos permiso"}).waitFor();
  await code.fill(payload);await button("Revisar cobro").click();await page.getByRole("heading",{name:"Revisar cobro",exact:true}).waitFor();
  assert.equal(await page.getByRole("heading",{name:"Revisar cobro",exact:true}).evaluate(el=>el===document.activeElement),true);
  await page.getByText("Café del Parque",{exact:true}).waitFor();await page.getByText("USDC en su wallet",{exact:true}).waitFor();await page.getByText("Por cotizar",{exact:true}).waitFor();await page.getByText("Por confirmar",{exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:/Firmar|Pagar ahora|Confirmar pago/}).count(),0);
  assert.equal(database.prepare("SELECT state,payer FROM collection_orders WHERE id=?").get(first).payer,null);
  await shot("payer-mobile-review");await shot("payer-desktop-review",1440);
  checked.push("payer resolves another wallet's exact QR after denied camera permission; no quote or payment is invented");
  controls.failResolve=true;await button("Actualizar cobro").click();await page.getByRole("alert").waitFor();assert.equal(await page.getByRole("region",{name:"Revisión del cobro"}).count(),0);controls.failResolve=false;
  for(const invalid of [payload+"tampered","copby:collection:00000000-0000-4000-8000-000000000000","https://example.com/untrusted"]){
    await code.fill(invalid);await button("Revisar cobro").click();await page.getByRole("alert").waitFor();assert.equal(await page.getByRole("region",{name:"Revisión del cobro"}).count(),0);
  }
  await shot("payer-mobile-unknown");checked.push("failed refresh and unknown or tampered codes remove the old review");
  const owner={address:keys[0].publicKey(),network:"testnet"},merchant=await service.merchant(owner);
  const updated=await service.updateMerchant(owner,merchant.id,merchant.version,{name:merchant.name,defaultMode:"USDC"});
  const expired=await service.createOrder(owner,"payer-expired-order",{mxnAmount:"20",concept:"Expired",merchantVersion:updated.version,expiresInMinutes:15});
  await runtime.qr.issue(owner,expired.id);await repo.closeUnfunded(expired.id,0,"expired",Date.now());
  await code.fill(`copby:collection:${expired.id}`);await button("Revisar cobro").click();await page.getByRole("alert").filter({hasText:"ya no está disponible"}).waitFor();
  checked.push("closed/expired QR is rejected by the canonical API");
  await code.fill(payload);await button("Revisar cobro").click();await page.getByRole("heading",{name:"Revisar cobro",exact:true}).waitFor();
  await page.evaluate(()=>{const original=Date.now;window.restoreClock=()=>{Date.now=original;};Date.now=()=>original()+16*60*1000;});
  await page.getByRole("heading",{name:"Cobro vencido",exact:true}).waitFor({timeout:4000});assert.equal(await button("Actualizar cobro").count(),0);await shot("payer-mobile-expired");
  await page.evaluate(()=>window.restoreClock());await button("Leer otro QR").click();
  const beforeRace=controls.resolvePosts;controls.holdResolve=true;
  await code.fill(payload);await button("Revisar cobro").click();
  await page.waitForFunction(()=>document.querySelector('[role="status"]')?.textContent.includes("Confirmando"));
  const raceDeadline=Date.now()+6000;while(controls.resolvePosts===beforeRace&&Date.now()<raceDeadline)await new Promise(resolve=>setTimeout(resolve,20));
  assert.notEqual(controls.resolvePosts,beforeRace);
  await page.evaluate(()=>window.renderAccount(0,"payer"));await page.getByRole("heading",{name:"Pagar un cobro",exact:true}).waitFor();
  controls.holdResolve=false;controls.releaseResolve();await page.waitForTimeout(100);
  assert.equal(await code.inputValue(),"");assert.equal(await page.getByRole("region",{name:"Revisión del cobro"}).count(),0);
  checked.push("account change ignores a late QR response and clears the previous review");
  const png=await require("qrcode").toDataURL(payload,{width:320,margin:4});
  await page.evaluate(async png=>{
    const image=new Image();image.src=png;await image.decode();
    const canvas=document.createElement("canvas");canvas.width=canvas.height=320;canvas.getContext("2d").drawImage(image,0,0,320,320);
    window.cameraStops=0;window.makeCameraStream=()=>{const stream=canvas.captureStream(10),frames=setInterval(()=>canvas.getContext("2d").drawImage(image,0,0,320,320),50);for(const track of stream.getTracks()){const stop=track.stop.bind(track);track.stop=()=>{clearInterval(frames);window.cameraStops++;stop();};}return stream;};
    navigator.mediaDevices.getUserMedia=async()=>window.makeCameraStream();
  },png);
  const beforeScan=controls.resolvePosts;
  await button("Escanear QR").click();
  try{await page.waitForFunction(expected=>document.querySelector('textarea[name="payload"]')?.value===expected,payload);}
  catch(error){console.error("Camera fixture state:",await page.evaluate(()=>({text:document.body.innerText,video:document.querySelector("video")&&{ready:document.querySelector("video").readyState,width:document.querySelector("video").videoWidth,height:document.querySelector("video").videoHeight,active:document.querySelector("video").srcObject?.active},stops:window.cameraStops})));throw error;}
  assert.equal(await page.getByLabel("Cámara para leer el QR del cobro").count(),0);assert.ok(await page.evaluate(()=>window.cameraStops)>0);assert.equal(controls.resolvePosts,beforeScan);
  checked.push("real QR camera frames decode locally, stop tracks and wait for explicit review");
  await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{window.grantCamera=resolve;});});
  await button("Escanear QR").click();await page.getByLabel("Cámara para leer el QR del cobro").waitFor();await page.waitForFunction(()=>!!window.grantCamera);
  await button("Cerrar cámara").click();const beforeClose=await page.evaluate(()=>window.cameraStops);
  await page.evaluate(()=>window.grantCamera(window.makeCameraStream()));await page.waitForFunction(n=>window.cameraStops>n,beforeClose);
  checked.push("camera permission granted after cancellation is immediately stopped");
  await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{const canvas=document.createElement("canvas");canvas.width=canvas.height=320;canvas.getContext("2d").fillRect(0,0,320,320);const stream=canvas.captureStream(10);for(const track of stream.getTracks()){const stop=track.stop.bind(track);track.stop=()=>{window.cameraStops++;stop();};}return stream;};});
  await button("Escanear QR").click();await page.getByLabel("Cámara para leer el QR del cobro").waitFor();await page.waitForFunction(()=>!!document.querySelector("video")?.srcObject);
  const beforeHide=await page.evaluate(()=>window.cameraStops);
  await page.evaluate(()=>{Object.defineProperty(document,"hidden",{configurable:true,value:true});document.dispatchEvent(new Event("visibilitychange"));});
  await page.getByRole("alert").filter({hasText:"La cámara se pausó"}).waitFor();assert.ok(await page.evaluate(()=>window.cameraStops)>beforeHide);
  await page.evaluate(()=>Reflect.deleteProperty(document,"hidden"));
  checked.push("hiding the page stops camera capture and offers paste fallback");
  await page.reload();await page.evaluate(()=>window.renderAccount(0,"payer"));await code.waitFor();assert.equal(await code.inputValue(),"");assert.equal(await page.getByRole("region",{name:"Revisión del cobro"}).count(),0);
  assert.equal(database.prepare("SELECT count(*) count FROM collection_orders").get().count,orderCount+1);
  checked.push("payer reload does not restore stale payment terms and resolution creates no orders");
  assert.deepEqual(errors,[]);console.log("Collection UI verified:",JSON.stringify(checked));if(captures)writeFileSync(join(captures,"checks.json"),JSON.stringify({checked,bankPosts:controls.bankPosts,qrPosts:controls.qrPosts,pageErrors:errors},null,2));
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));database.close();rmSync(directory,{recursive:true,force:true});}
