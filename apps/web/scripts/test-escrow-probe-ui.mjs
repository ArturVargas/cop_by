// Synthetic wallets only: this verifies UI orchestration, never real Cavos/Freighter signing.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {execFileSync} from "node:child_process";
const require=createRequire(import.meta.url),root=resolve(import.meta.dirname,"..");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright"),{build}=createRequire(require.resolve("wrangler/package.json"))("esbuild");
const {Keypair,Account,Asset,Networks,Operation,TransactionBuilder}=require("@stellar/stellar-sdk");
const payer=Keypair.random(),operator=Keypair.random(),treasury=Keypair.random(),directory=mkdtempSync(join(tmpdir(),"copby-probe-ui-"));
const issuer="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",contract="CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47";
let view={run:{id:"synthetic-ui-probe",payer:payer.publicKey(),operator:operator.publicKey(),contractId:null,version:0,steps:[],createdAt:Date.now()},action:"trustline",issuer,assetContract:contract,amount:"1.0000000",network:"testnet",protocolTreasury:payer.publicKey(),temporaryTreasury:true,blockers:[],collectionFundingEnabled:false};
const counts={signatures:0,submissions:0,relays:0,prepares:0,reads:0};let stored=false,origin="",browser,server;
try{
 await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {EscrowTestnet} from './src/components/collections/escrow-testnet';createRoot(document.getElementById('root')).render(<React.StrictMode><EscrowTestnet payer="${payer.publicKey()}" operator="${operator.publicKey()}"/></React.StrictMode>);`,resolveDir:root,loader:"tsx"},outfile:join(directory,"ui.js"),bundle:true,platform:"browser",jsx:"automatic",alias:{"@":join(root,"src")},define:{"process.env.NODE_ENV":'"development"'},plugins:[{name:"synthetic-wallets",setup(build){
  build.onResolve({filter:/use-stellar-wallet$/},()=>({path:"wallet",namespace:"fixture"}));
  build.onResolve({filter:/^@stellar\/freighter-api$/},()=>({path:"freighter",namespace:"fixture"}));
  build.onLoad({filter:/.*/,namespace:"fixture"},args=>({loader:"js",contents:args.path==="wallet"?`export const useStellarWallet=()=>window.fixtureWallet;`:`export const requestAccess=async()=>({address:window.operator});export const getAddress=requestAccess;export const getNetworkDetails=async()=>({networkPassphrase:window.freighterNetwork});export const signTransaction=async(xdr)=>fetch('/fixture/sign',{method:'POST',body:JSON.stringify({xdr,who:'operator'})}).then(r=>r.json());`}));
 }}]});
 execFileSync(process.execPath,[require.resolve("tailwindcss/lib/cli.js"),"-i",join(root,"src/app/globals.css"),"-o",join(directory,"style.css"),"--minify"],{cwd:root,stdio:"pipe"});
 server=createServer(async(req,res)=>{try{
  let body="";for await(const chunk of req)body+=chunk;
  const path=new URL(req.url,origin).pathname;res.setHeader("Content-Type","application/json");
  if(path==="/fixture/sign"){
   const input=JSON.parse(body),key=input.who==="payer"?payer:operator,tx=TransactionBuilder.fromXDR(input.xdr,Networks.TESTNET);tx.sign(key);counts.signatures++;res.end(JSON.stringify({signedTxXdr:tx.toXDR(),signerAddress:key.publicKey()}));return;
  }
  if(path==="/fixture/relay"){assert.equal(stored,true,"signature must be persisted before relayer submission");assert.equal(JSON.parse(body).kind,"soroban");counts.relays++;res.end(JSON.stringify({hash:"c".repeat(64)}));return;}
  if(path.endsWith("/session")){res.end(JSON.stringify({address:payer.publicKey(),network:"testnet",csrf:"fixture-token",expiresAt:Date.now()+600000}));return;}
  if(path.startsWith("/api/collections/escrow-probe")){
   assert.equal(req.headers["x-collections-csrf"],"fixture-token");
   if(path.endsWith("/prepare")){
    counts.prepares++;const action=view.action,key=action==="fund"?payer:operator;
    const operation=action==="trustline"?Operation.changeTrust({asset:new Asset("USDC",issuer),limit:"100"}):Operation.invokeContractFunction({contract,function:"fund_escrow",args:[]});
    const tx=new TransactionBuilder(new Account(key.publicKey(),"10"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(operation).setTimeout(300).build();view.run.steps.push({action,state:"prepared",unsignedXdr:tx.toXDR(),hash:tx.hash().toString("hex")});
   }else if(path.endsWith("/sign")){const step=view.run.steps.at(-1);step.signedXdr=JSON.parse(body).signedXdr;step.state="signed";stored=true;}
   else if(path.endsWith("/submit")){assert.equal(stored,true);const intent=JSON.parse(body);assert.equal(intent.runId,view.run.id);assert.equal(intent.action,view.action);assert.equal(intent.hash,view.run.steps.at(-1).hash);counts.submissions++;view.run.steps.at(-1).state="submitted";}
   else if(path.endsWith("/reconcile")){const step=view.run.steps.at(-1);if(step?.state==="submitted"){step.state="confirmed";view.action=step.action==="trustline"?"fund":null;stored=false;}else counts.reads++;}
   res.end(JSON.stringify(view));return;
  }
  if(path==="/ui.js"||path==="/style.css"){res.setHeader("Content-Type",path.endsWith(".js")?"text/javascript":"text/css");res.end(readFileSync(join(directory,path.slice(1))));return;}
  res.setHeader("Content-Type","text/html");res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><body><div id="root"></div><script>window.operator=${JSON.stringify(operator.publicKey())};window.freighterNetwork=${JSON.stringify(Networks.TESTNET)};window.fixtureWallet={status:'ready',address:${JSON.stringify(payer.publicKey())},openModal:()=>{},wallet:{chain:'stellar',network:'stellar-testnet',address:${JSON.stringify(payer.publicKey())},signXdr:async(xdr)=>(await(await fetch('/fixture/sign',{method:'POST',body:JSON.stringify({xdr,who:'payer'})})).json()).signedTxXdr,adapter:{wrapFeeBump:()=>({toXDR:()=>'synthetic-fee-bump'})},relayer:{getSource:async()=>window.operator,submit:async(kind,xdr)=>(await(await fetch('/fixture/relay',{method:'POST',body:JSON.stringify({kind,xdr})})).json()).hash}}};</script><script src="/ui.js"></script></body></html>`);
 }catch(error){res.statusCode=500;res.end(JSON.stringify({error:{message:error.message}}));}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));origin=`http://127.0.0.1:${server.address().port}`;
 browser=await chromium.launch({headless:true,executablePath:"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(10000);
 await page.goto(origin);assert.deepEqual(counts,{signatures:0,submissions:0,relays:0,prepares:0,reads:0});
 assert.equal(await page.getByRole("button",{name:"Conectar Freighter",exact:true}).isVisible(),true,"Freighter must be visible before loading the probe");
 await page.getByRole("button",{name:"Abrir prueba con Cavos",exact:true}).click();await page.getByRole("heading",{name:"Habilitar USDC en Freighter",exact:true}).waitFor();
 assert.equal(await page.getByText("Prueba con comisión temporal",{exact:true}).isVisible(),true);
 assert.equal(counts.signatures,0);assert.equal(counts.submissions,0);
 await page.getByRole("button",{name:"Preparar este paso",exact:true}).click();const sign=page.getByRole("button",{name:"Firmar con Freighter",exact:true});assert.equal(await sign.isDisabled(),true);
 await page.getByRole("button",{name:"Conectar Freighter",exact:true}).click();
 await page.evaluate(value=>window.freighterNetwork=value,Networks.PUBLIC);await sign.click();await page.getByRole("alert").waitFor();assert.equal(counts.signatures,0);
 await page.evaluate(value=>window.freighterNetwork=value,Networks.TESTNET);await sign.click();await page.getByRole("button",{name:"Enviar firma guardada",exact:true}).waitFor();assert.equal(counts.submissions,0);
 await page.reload();await page.getByRole("button",{name:"Abrir prueba con Cavos",exact:true}).click();await page.getByRole("button",{name:"Enviar firma guardada",exact:true}).click();await page.getByRole("heading",{name:"Depositar 1 USDC con Cavos",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Preparar este paso",exact:true}).isEnabled(),true);
 assert.equal(await page.getByText("Receptor temporal de la comisión",{exact:true}).isVisible(),true);
 await page.getByRole("button",{name:"Preparar este paso",exact:true}).click();await page.getByRole("button",{name:"Firmar con Cavos",exact:true}).click();await page.getByRole("button",{name:"Enviar firma guardada",exact:true}).waitFor();assert.equal(counts.relays,0);
 await page.getByRole("button",{name:"Enviar firma guardada",exact:true}).click();await page.getByText(/Recorrido confirmado en Testnet/).waitFor();assert.equal(counts.relays,1);assert.equal(counts.signatures,2);assert.equal(counts.prepares,2);
 assert.equal(await page.getByRole("heading",{name:"Prueba de escrow en Testnet",exact:true}).count(),1);
 for(const width of [1440,390,320]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);if(process.env.ESCROW_UI_CAPTURES){mkdirSync(process.env.ESCROW_UI_CAPTURES,{recursive:true});await page.screenshot({path:join(process.env.ESCROW_UI_CAPTURES,`probe-${width}.png`)});}}
 assert.deepEqual(errors,[]);console.log("Escrow UI fixture passed: StrictMode access, explicit preparation/signing/submission, wrong-network rejection, stored signature after reload, persist-before-Cavos-relay, and no overflow at 1440/390/320. Synthetic wallets only; no chain transaction or live provider request.");
}finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));rmSync(directory,{recursive:true,force:true});}
