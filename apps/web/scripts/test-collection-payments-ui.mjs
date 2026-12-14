import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,symlinkSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
const require=createRequire(import.meta.url),root=resolve(import.meta.dirname,".."),{build}=createRequire(require.resolve("wrangler/package.json"))("esbuild"),{chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const directory=mkdtempSync(join(tmpdir(),"copby-payment-ui-"));let browser,server,fixture,lastPage,dropSubmit=false;const pageErrors=[];
symlinkSync(join(root,"node_modules"),join(directory,"node_modules"),"dir");
try{
 await build({entryPoints:[join(root,"src/lib/collections/payment-browser.fixture.ts")],outfile:join(directory,"api.cjs"),bundle:true,platform:"node",packages:"external"});
 server=createServer(async(req,res)=>{try{
  const path=new URL(req.url,"http://127.0.0.1").pathname;let body="";for await(const chunk of req)body+=chunk;const input=body?JSON.parse(body):{};
  res.setHeader("Content-Type","application/json");
  if(path==="/fixture/sign-message"){res.end(JSON.stringify(fixture.signMessage(input.message,input.operatorLogin)));return;}
  if(path==="/fixture/sign"){res.end(JSON.stringify(fixture.sign(input.xdr,input.who)));return;}
  if(path==="/fixture/relay"){res.end(JSON.stringify({hash:await fixture.relay(input.xdr)}));return;}
  if(path==="/fixture/control"){dropSubmit=input.dropSubmit;res.end("{}");return;}
  if(path==="/fixture/report"){res.end(JSON.stringify(await fixture.report()));return;}
  if(path.startsWith("/api/collections/")){
   const result=await fixture.api(new Request(origin+req.url,{method:req.method,headers:req.headers,...(req.method==="GET"?{}:{body})}),path.slice("/api/collections/".length).split("/"));
   res.statusCode=result.status;result.headers.forEach((value,key)=>res.setHeader(key,value));
   if(dropSubmit&&path.endsWith("/submit")&&input.action===(dropSubmit===true?"fund":dropSubmit)&&result.ok){dropSubmit=false;res.end("{");return;}
   res.end(await result.text());return;
  }
  if(path==="/ui.js"||path==="/style.css"){res.setHeader("Content-Type",path.endsWith(".js")?"text/javascript":"text/css");res.end(readFileSync(join(directory,path.slice(1))));return;}
  res.setHeader("Content-Type","text/html");res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><style>${readFileSync(join(root,"src/app/wallet.css"),"utf8")}</style><body class="cash-shell bg-wallet-surface"><div id="root"></div><script>window.operator=${JSON.stringify(fixture.operator)};window.address=${JSON.stringify(fixture.admin)};if(location.pathname==="/operator")window.address=${JSON.stringify(fixture.operatorAccount)};window.fixtureWallet={status:'ready',trustlineReady:true,address:window.address,openModal:()=>{},wallet:{address:window.address,chain:'stellar',network:'stellar-testnet',signMessage:async(message)=>{const proof=await(await fetch('/fixture/sign-message',{method:'POST',body:JSON.stringify({message,operatorLogin:window.address===window.operator})})).json();return {...proof,signature:Uint8Array.from(atob(proof.signature),c=>c.charCodeAt(0))};},signXdr:async(xdr)=>(await(await fetch('/fixture/sign',{method:'POST',body:JSON.stringify({xdr,who:window.address===window.operator?'operator':'payer'})})).json()).signedTxXdr,relayer:{getSource:async()=>window.operator,submit:async(kind,xdr)=>(await(await fetch('/fixture/relay',{method:'POST',body:JSON.stringify({xdr})})).json()).hash}}};</script><script src="/ui.js"></script></body></html>`);
 }catch(e){res.statusCode=500;res.end(JSON.stringify({error:{message:e.stack??e.message}}));}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));var origin=`http://127.0.0.1:${server.address().port}`;
 const autoMxn=process.env.COLLECTION_AUTO_MXN_TESTNET_ENABLED==="true";
 const agent=process.env.COLLECTION_AGENT_RELEASE==="true";
 fixture=await require(join(directory,"api.cjs")).paymentBrowserFixture(origin,process.env.COLLECTION_OPERATOR_SIGNER==="cavos",agent,autoMxn);
 await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{PayerCollectionFlow}from'./src/components/collections/payer-collection-flow';import{CollectionOperator}from'./src/components/collections/collection-operator';const root=createRoot(document.getElementById('root'));window.renderFixture=()=>root.render(<React.StrictMode>{location.pathname==='/operator'?<CollectionOperator address={window.address}/>:<div style={{maxWidth:512,margin:"auto",padding:16}}><PayerCollectionFlow wallet={window.fixtureWallet.wallet} network="testnet"/></div>}</React.StrictMode>);window.renderFixture();`,resolveDir:root,loader:"tsx"},outfile:join(directory,"ui.js"),bundle:true,platform:"browser",jsx:"automatic",alias:{"@":join(root,"src")},define:{"process.env.NODE_ENV":'"development"',"process.env":'{}'},plugins:[{name:"synthetic-wallets",setup(b){b.onResolve({filter:/use-stellar-wallet$/},()=>({path:"wallet",namespace:"fixture"}));b.onResolve({filter:/^@stellar\/freighter-api$/},()=>({path:"freighter",namespace:"fixture"}));b.onLoad({filter:/.*/,namespace:"fixture"},args=>({loader:"js",contents:args.path==="wallet"?`export const useStellarWallet=()=>window.fixtureWallet;`:`export const requestAccess=async()=>({address:window.operator});export const getAddress=requestAccess;export const getNetworkDetails=async()=>({networkPassphrase:'Test SDF Network ; September 2015'});export const signTransaction=async(xdr)=>fetch('/fixture/sign',{method:'POST',body:JSON.stringify({xdr,who:'operator'})}).then(r=>r.json());`}));}}]});
 execFileSync(process.execPath,[require.resolve("tailwindcss/lib/cli.js"),"-i",join(root,"src/app/globals.css"),"-o",join(directory,"style.css"),"--minify"],{cwd:root,stdio:"pipe"});
 browser=await chromium.launch({headless:true,executablePath:"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});const context=await browser.newContext(),page=await context.newPage(),errors=[];lastPage=page;page.on("pageerror",e=>{errors.push(e.message);pageErrors.push(e.message);});page.setDefaultTimeout(15000);
 const report=async()=>{const r=await fetch(origin+"/fixture/report");return r.json();};
 const button=name=>page.getByRole("button",{name,exact:true});
 const open=async(mode,operator=false)=>{await page.goto(origin+(operator?"/operator":"/payer"));if(operator)await button("Abrir operación de cobros").click();else await button("Recuperar mis pagos de cobros").click();await page.getByRole("button",{name:new RegExp(`Tienda ${mode}.*${autoMxn&&mode==="MXN"?"1":"100"}`)}).click();};
 const captureOperator=async phase=>{
  if(!process.env.COLLECTION_PAYMENT_CAPTURES)return;mkdirSync(process.env.COLLECTION_PAYMENT_CAPTURES,{recursive:true});
  assert.equal(await page.getByRole("heading",{level:1}).count(),1);
  for(const width of [390,1440]){await page.setViewportSize({width,height:1000});await page.evaluate(async()=>{scrollTo(0,0);await document.fonts.ready;await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});await page.screenshot({path:join(process.env.COLLECTION_PAYMENT_CAPTURES,`operator-${phase}-${width}.png`),fullPage:width>390,animations:"disabled"});}
 };
 const cavos=process.env.COLLECTION_OPERATOR_SIGNER==="cavos";
 const step=async()=>{if(cavos)await page.getByRole("button",{name:/^(Crear garantía del pago|Autorizar confirmación del pago|Autorizar liberación|Liberar USDC al destinatario)$/}).click();else{await button("Preparar este paso").click();await button("Firmar con Freighter").click();await button("Enviar firma guardada").click();}};
 if(cavos){
  await page.goto(origin+"/operator");await page.evaluate(()=>{window.fixtureWallet.status="loading";window.renderFixture();});await page.getByText("Abriendo cuenta del operador…",{exact:true}).waitFor();
  await page.evaluate(()=>{window.fixtureWallet.status="needs-device-approval";window.fixtureWallet.approveDeviceWithPasskey=async()=>{window.approvedDevice=true;};window.renderFixture();});await button("Autorizar este dispositivo").click();assert.equal(await page.evaluate(()=>window.approvedDevice),true);
 }
 for(const mode of ["USDC","MXN"]){
  await page.goto(origin+"/payer");await page.getByLabel("Código del cobro",{exact:true}).fill(fixture.seeded[mode].payload);await button("Revisar cobro").click();await button("Solicitar cotización para pagar").click();
  const automatic=autoMxn&&mode==="MXN";
  if(automatic){
   await page.getByText("Comisión del operador (2 %)",{exact:true}).waitFor();
   await page.getByText("0.05 USDC",{exact:true}).waitFor();
  }else{
  await page.getByRole("heading",{name:"Esperando cotización",exact:true}).waitFor();
  await open(mode,true);
  if(mode==="MXN")await captureOperator("quote");
  if(mode==="MXN"){await page.getByLabel("6 %",{exact:true}).check();await button("Publicar cotización").click();await button("Actualizar cotización").waitFor();await open(mode,true);assert.equal(await page.getByLabel("6 %",{exact:true}).isChecked(),true);await page.getByLabel("2 %",{exact:true}).check();}
  await button(mode==="MXN"?"Actualizar cotización":"Publicar cotización").click();await page.getByText("5 USDC",{exact:true}).waitFor();if(mode==="MXN")await page.getByText("Comisión del operador (2 %)",{exact:true}).waitFor();
  }
  await open(mode);await page.getByRole("button",{name:/^Aceptar total de/}).click();await page.getByRole("heading",{name:"Preparando el escrow",exact:true}).waitFor();
  if(!automatic){
  await open(mode,true);if(!cavos)await button("Conectar Freighter").click();
  if(cavos&&mode==="USDC")await fetch(origin+"/fixture/control",{method:"POST",body:JSON.stringify({dropSubmit:"deploy"})});
  await step();
  if(cavos&&mode==="USDC"){await page.getByRole("alert").waitFor();await open(mode,true);await button("Recuperar el mismo envío").click();}
  }
  await page.getByRole("heading",{name:"Listo para depositar",exact:true}).waitFor();
  await open(mode);
  if(mode==="USDC"){
   await page.evaluate(()=>{const sign=window.fixtureWallet.wallet.signXdr;window.fixtureWallet.wallet.signXdr=async()=>{window.fixtureWallet.wallet.signXdr=sign;throw Error("Firma cancelada por la persona");};});
   await page.getByRole("button",{name:/^Pagar .* USDC$/}).click();await page.getByRole("alert").filter({hasText:"Firma cancelada"}).waitFor();assert.equal((await report()).counts.walletSignatures,0);
  }
  if(mode==="USDC")await fetch(origin+"/fixture/control",{method:"POST",body:JSON.stringify({dropSubmit:true})});
  await page.getByRole("button",{name:/^Pagar .* USDC$/}).click();
  if(mode==="USDC"){
   await page.getByRole("alert").waitFor();assert.equal((await report()).counts.relays,cavos?1:0);
   await context.clearCookies();await page.goto(origin+"/payer");assert.equal(await page.getByRole("button",{name:/Tienda USDC.*100/}).count(),0);
   await button("Recuperar mis pagos de cobros").click();await page.getByRole("button",{name:/Tienda USDC.*100/}).click();await button("Recuperar el mismo envío").click();
  }
  await page.getByRole("heading",{name:mode==="MXN"?"Depósito confirmado · pago en pesos pendiente":"Depósito confirmado · liberación pendiente",exact:true}).waitFor();
  let result=await report(),p=result.payments.find(p=>p.mode===mode);assert.notEqual(p.state,"paid");assert.equal(result.counts.relays,cavos?(mode==="USDC"?2:automatic?6:7):(mode==="USDC"?1:2));assert.equal(result.counts.fundingPrepares,mode==="USDC"?1:2);
  await open(mode,true);
  if(mode==="MXN")await captureOperator("settlement");
  if(mode==="MXN"){
   assert.equal(result.counts.bankQrCreations,0);await button("Generar QR CoDi del comercio").click();
   assert.equal(await button("Preparar este paso").count(),0);await page.getByLabel("Referencia o nota del pago (obligatoria)",{exact:true}).fill("SPEI test reference - manual fixture");
   await page.getByRole("img",{name:/QR del cobro/}).waitFor();
   if(agent){
    await fixture.receiveBankPayment();
    await page.getByRole("heading",{name:"MXN recibidos · pendiente de liberación",exact:true}).waitFor();
    assert.equal(await page.getByRole("img",{name:/QR del cobro/}).count(),0);
    const received=await report();
    assert.equal(received.counts.agentSettlements,0);
    assert.equal(received.payments.find(p=>p.mode===mode).manualConfirmation,null);
    assert.ok(received.orders.find(o=>o.mode===mode).bankReceivedAt);
   }
   await page.getByLabel("Comprobante de tu banco",{exact:true}).setInputFiles({name:"receipt.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==","base64")});
   await page.getByRole("checkbox").check();await button(automatic?"Registrar recepción de 1.00 MXN":"Registrar recepción de 100.00 MXN").click();if(!agent)assert.notEqual((await report()).payments.find(p=>p.mode===mode).state,"paid");
  }
  if(mode==="USDC"||!agent){
   if(!cavos)await button("Conectar Freighter").click();
   await step();await page.getByText(cavos?"Autorizar liberación":"Aprobar liberación",{exact:true}).waitFor();
   await step();await page.getByText(cavos?"Liberar USDC al destinatario":"Liberar fondos",{exact:true}).waitFor();
   await step();
  }
  if(mode==="MXN"&&agent){
   await page.getByRole("heading",{name:"Pago por revisar",exact:true}).waitFor();
   assert.equal((await report()).counts.agentFailures,1);
   await page.getByText("Pey registró más de un abono. Revisa los movimientos en tu banco.",{exact:true}).waitFor();
   await button("Reintentar liberación").click();
  }
  await page.getByRole("heading",{name:"Pago completado",exact:true,level:2}).waitFor();
  if(mode==="MXN"){
   await button("Descargar comprobante bancario").waitFor();
   if(agent){
    const settled=await report();
    assert.equal(settled.counts.agentSettlements,3);
    assert.equal(settled.counts.relays,result.counts.relays);
    assert.equal(settled.counts.freighterSignatures,result.counts.freighterSignatures);
   }
  }
  result=await report();p=result.payments.find(p=>p.mode===mode);assert.equal(p.state,"paid");assert.equal(result.orders.find(o=>o.mode===mode).state,"paid");assert.equal(p.transactions.filter(t=>t.state==="confirmed").length,6);
  await context.clearCookies();await open(mode);await page.getByRole("heading",{name:"Pago completado",exact:true,level:2}).waitFor();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll("button")).some(b=>b.textContent==="Descargar imagen"&&!b.disabled));
  if(process.env.COLLECTION_PAYMENT_CAPTURES){mkdirSync(process.env.COLLECTION_PAYMENT_CAPTURES,{recursive:true});const download=page.waitForEvent("download");await button("Descargar imagen").click();await(await download).saveAs(join(process.env.COLLECTION_PAYMENT_CAPTURES,`receipt-${mode}.png`));}

 }
 const final=await report();assert.notEqual(final.payments[0].contractId,final.payments[1].contractId);assert.equal(final.counts.bankTransfers,0);assert.equal(final.counts.bankQrCreations,1);assert.equal(final.counts.walletSignatures,2);
 for(const width of [1440,390,320]){await page.setViewportSize({width,height:1000});await page.evaluate(()=>scrollTo(0,0));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);if(process.env.COLLECTION_PAYMENT_CAPTURES){mkdirSync(process.env.COLLECTION_PAYMENT_CAPTURES,{recursive:true});await page.screenshot({path:join(process.env.COLLECTION_PAYMENT_CAPTURES,`payment-${width}.png`)});}}
 assert.deepEqual(errors,[]);console.log(`Collection payment browser workflows passed (${agent?"agent release":"manual release"}): USDC exact merchant net (including shared fee recipient), manual MXN settlement, real API/SQLite/cryptographic fixture signatures, distinct escrows, lost-submit recovery without duplicate funding, expired-cookie restore, receipt and 1440/390/320 layouts. Synthetic Stellar/Pey only; no real bank transfer or live wallet signature.`);
}catch(e){console.error("Browser diagnostics:",pageErrors);if(lastPage)console.error((await lastPage.locator("body").innerText()).slice(0,6000));throw e;}finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));fixture?.close();rmSync(directory,{recursive:true,force:true});}
