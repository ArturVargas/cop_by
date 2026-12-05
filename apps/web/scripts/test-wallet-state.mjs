import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve("wrangler/package.json"))("esbuild");
const candidates = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter(Boolean);
let chromePath;
for (const candidate of candidates) {
  try { await access(candidate); chromePath = candidate; break; } catch {}
}
if (!chromePath) throw new Error("Chrome/Chromium is required; set CHROME_PATH to its executable.");
const directory = await mkdtemp(join(tmpdir(), "copby-wallet-state-"));
let browser;
let timer;
let resolveReport;
const report = new Promise((resolve) => { resolveReport = resolve; });
const server = createServer(async (request, response) => {
  if (request.url === "/result" && request.method === "POST") {
    let body = "";
    for await (const chunk of request) body += chunk;
    response.end("ok");
    resolveReport(JSON.parse(body));
  } else if (request.url === "/wallet.css") {
    response.setHeader("Content-Type", "text/css");
    const cssRoot=join(root,".open-next/assets/_next/static/css");
    const css=(await readdir(cssRoot).catch(()=>[])).filter(name=>name.endsWith(".css"));
    response.end((await Promise.all(css.map(name=>readFile(join(cssRoot,name),"utf8")))).join("\n"));
  } else if (request.url === "/test.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(await readFile(join(directory, "test.js")));
  } else {
    response.setHeader("Content-Type", "text/html");
    response.end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/wallet.css"><script>window.onerror=(message)=>fetch("/result",{method:"POST",body:JSON.stringify({ok:false,error:String(message)})});</script><script type="module" src="/test.js"></script>');
  }
});
try {
  await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { useState } from "react";
        import { StellarWalletProvider, useStellarWallet } from "./src/hooks/use-stellar-wallet";
        import { StellarHome } from "./src/components/stellar-home";
        import { BankPaymentFlow } from "./src/components/stellar-spend";
        import { PodsPixFlow } from "./src/components/pods-pix-flow";
        import ActivityPage from "./src/app/activity/page";
        import { createReceiptImageBlob } from "./src/lib/receipt-share";
        const source = "GANTUVPE7JSXMMZHEOHWAWBJY5BIKDW2KYYI2ELBWBRC2TL7THMT6Z5I";
        const destination = "GBIMQFMFVQ2JGNSKL6RGPBYW3MCV7WTUEMOEBB44EAVMKRXBZW7VROGR";
        const state = { balance: "20", fail: false, defer: false, failSetup: false };
        const wallet = {
          chain: "stellar", status: "ready", address: source,
          create: async () => { state.createCalls = (state.createCalls ?? 0) + 1; if (state.failCreate) throw new Error("Request failed with status code 404"); window.__cavos.wallet.status = "ready"; },
          addTrustline: async () => { if (state.failSetup) throw new Error("change_trust low reserve"); },
          tokenBalance: async () => {
            if (state.defer) return new Promise(resolve => { state.resolve = resolve; });
            if (state.fail) throw new Error("offline");
            return state.balance;
          },
        };
        window.__cavos = { wallet, isAuthenticated: true, isLoading: false };
        function Consumer({ name }) { state[name] = useStellarWallet(); return null; }
        function App() {
          const [, setRevision] = useState(0);
          state.render = () => setRevision(value => value + 1);
          return <StellarWalletProvider><Consumer name="a"/><Consumer name="b"/>{state.home && <StellarHome/>}</StellarWalletProvider>;
        }
        const assert = (value, message) => { if (!value) throw new Error(message); };
        const wait = async (predicate) => {
          for (let i = 0; i < 300; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
          throw new Error("Wallet state did not settle");
        };
        const settle = () => new Promise(resolve => setTimeout(resolve, 30));
        const host = document.createElement("div"); document.body.append(host);
        const root = createRoot(host); root.render(<App/>);
        try {
          await wait(() => state.a?.usdcBalance === "20" && state.b?.usdcBalance === "20");
          state.balance = "8"; await state.a.refreshUsdcBalance(); await wait(() => state.b.usdcBalance === "8");
          state.fail = true; await state.a.refreshUsdcBalance(); await wait(() => state.b.balanceError);
          assert(state.b.usdcBalance === "8", "Query failure replaced a confirmed balance");
          state.fail = false; await state.a.refreshUsdcBalance(); await wait(() => state.b.balanceError === null);
          state.defer = true; void state.a.refreshUsdcBalance(); await wait(() => state.resolve);
          state.defer = false; state.balance = "6"; await state.a.refreshUsdcBalance();
          state.resolve("99"); await settle(); assert(state.b.usdcBalance === "6", "Old response overwrote new balance");
          state.resolve = null; state.defer = true; void state.a.refreshUsdcBalance(); await wait(() => state.resolve);
          state.defer = false; state.balance = "0";
          window.__cavos.wallet = { ...wallet, address: destination }; state.render();
          await wait(() => state.b.address === destination && state.b.usdcBalance === "0");
          state.resolve("99"); await settle(); assert(state.b.usdcBalance === "0", "Previous account balance leaked");
          assert(!state.b.trustlineReady, "Zero balance was mistaken for a trustline");
          await state.a.ensureAccountAndTrustline(); await wait(() => state.b.trustlineReady);
          window.__cavos.wallet = { ...wallet }; state.render();
          await wait(() => state.b.address === source && state.b.usdcBalance === "0" && !state.b.trustlineReady);
          state.failSetup = true; let rejected = false;
          try { await state.a.ensureAccountAndTrustline(); } catch { rejected = true; }
          await settle(); assert(rejected && !state.b.trustlineReady, "Failed setup was mistaken for readiness");
          assert(!state.b.bootstrapError?.includes("change_trust"), "Setup error exposed SDK internals");
          state.failSetup = false; state.failCreate = true; state.createCalls = 0; state.home = true;
          localStorage.setItem("cop_by_onboarding_seen", "true");
          window.__cavos.wallet = { ...wallet, address: destination, status: "undeployed" }; state.render();
          await wait(() => state.createCalls > 0); await new Promise(resolve => setTimeout(resolve, 100));
          assert(state.createCalls === 1, "Failed automatic setup retried " + state.createCalls + " times");
          assert(state.b.bootstrapError && !state.b.bootstrapping, "Failed setup did not settle into a retryable error");
          const prepare = () => Array.from(host.querySelectorAll("button")).find(button => button.textContent === "Preparar cuenta");
          prepare().click(); await wait(() => state.createCalls === 2 && !state.b.bootstrapping);
          await new Promise(resolve => setTimeout(resolve, 100));
          assert(state.createCalls === 2, "A failed manual retry restarted automatic setup");
          state.failCreate = false; prepare().click(); await wait(() => state.b.trustlineReady);
          await settle(); assert(state.createCalls === 3, "Successful manual setup was repeated");
          root.unmount();
          const nativeFetch=window.fetch,requests=[];let brlFailure=false,deferBrl=true,finishBrl,savedOperation=null,speiRemaining="35000",podsTesting=false,podsAuthenticated=false,podsProfile=null,podsOperation=null,podsQuoteCount=0,podsDeferStatus=false,podsFinishStatus,podsFailQuote=false,podsStatusError=null,podsNoQuote=false;
          let historyFailure=false;
          const txHash="b".repeat(64),feeWallet="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
          const bankPayment={id:"22222222-2222-4222-8222-222222222222",network:"testnet",state:"paid",txHash,innerHash:"a".repeat(64),from:destination,to:source,commissionWallet:feeWallet,amount:"1.2",commission:"0.012",total:"1.212",currency:"COP",fiatAmount:"4000",recipientName:"Test Holder",keyMasked:"***1111",destinationId:"11111111-1111-4111-8111-111111111111",createdAt:new Date().toISOString()};
          const speiId="33333333-3333-4333-8333-333333333333",clabe="032180000118359719";
          const speiDestination={id:speiId,currency:"MXN",status:"verified",active:true,holder:{name:"Nombre Apellido",bank:"Banco de prueba"},keyMasked:"***9719",holderRevision:"spei-fixture",confirmed:false};
          const pixId="44444444-4444-4444-8444-444444444444";
          const bankHistory={address:destination,network:"testnet",payments:[bankPayment],recipients:[{id:bankPayment.destinationId,currency:"COP",name:"Test Holder",keyMasked:"***1111",lastUsedAt:new Date().toISOString()},{id:speiId,currency:"MXN",name:"Nombre Apellido",keyMasked:"***9719",lastUsedAt:new Date().toISOString()},{id:pixId,currency:"BRL",name:"Pessoa Brasil",keyMasked:"***4321",lastUsedAt:new Date().toISOString()}]};
          window.fetch=async(url,init)=>{
            const path=String(url);if(path.startsWith("/api/stellar/activity"))return Response.json({items:[{id:"fee",direction:"sent",from:destination,to:feeWallet,amount:"0.012",createdAt:bankPayment.createdAt,txHash},{id:"main",direction:"sent",from:destination,to:source,amount:"1.2",createdAt:bankPayment.createdAt,txHash}],network:"testnet",nextCursor:null});if(!path.startsWith("/api/wallet-ramp/"))return nativeFetch(url,init);
            const body=typeof init?.body==="string"?JSON.parse(init.body):null;requests.push({path,method:init?.method??"GET",body,key:new Headers(init?.headers).get("Idempotency-Key")});
            if(path.startsWith("/api/wallet-ramp/pods/")){
              if(path.endsWith("capabilities"))return Response.json({enabled:true,paymentsEnabled:true,network:"testnet",environment:"production"});
              if(path.endsWith("kyc/session")){podsProfile={kycUserId:"55555555-5555-4555-8555-555555555555",status:"created",brlaEnabled:false,verificationLink:"https://hosted.example.test/verify",verificationLinkExpiresAt:new Date(Date.now()+60000).toISOString(),sandbox:false};return Response.json(podsProfile);}
              if(path.endsWith("kyc/status")){if(podsStatusError)return Response.json({error:{code:podsStatusError,message:"Usa el mismo CPF y correo para recuperar la verificación."}},{status:409});if(podsDeferStatus){podsDeferStatus=false;const snapshot={...podsProfile};return new Promise(resolve=>{podsFinishStatus=()=>resolve(Response.json(snapshot));});}return podsProfile?Response.json(podsProfile):Response.json({error:{code:"KYC_NOT_FOUND",message:"Perfil no encontrado."}},{status:404});}
              if(path.endsWith("limits")){assert(podsProfile?.status==="approved"&&podsProfile.brlaEnabled,"Pods limits loaded before approved BRL capability");return Response.json({provider:"pods",currency:"BRL",blocked:false,offramp:{remaining:"1000",remainingGlobalUsd:"200"}});}
              if(path.includes("/quotes/"))return Response.json(podsOperation);
              if(path.endsWith("quotes")&&init?.method==="POST"){podsQuoteCount++;podsOperation={id:"66666666-6666-4666-8666-66666666666"+podsQuoteCount,provider:"pods",version:1,state:"quoted",network:"testnet",quote:{reviewRevision:"pods-review",sourceAmount:"1.2345678",totalAmount:"1.2345678",destinationAmount:"6.12",destinationCurrency:"BRL",fees:[{kind:"provider",label:"Comisión Pods",amount:"0.0234567",currency:"USDC"},{kind:"service",label:"Servicio PIX",amount:"0.12",currency:"BRL"}],funding:{kind:"stellar_xdr",networkFee:"0.00001"},expiresAt:new Date(Date.now()+60000).toISOString()}};if(podsNoQuote){podsNoQuote=false;podsOperation={...podsOperation,state:"needs_attention",quote:null};}if(podsFailQuote){podsFailQuote=false;throw Error("Synthetic lost quote response");}return Response.json(podsOperation);}
              if(path.includes("/operations/")&&!path.endsWith("/prepare")&&!path.endsWith("/accept")&&!path.endsWith("/funding"))return Response.json(podsOperation);
              throw Error("Forbidden or unexpected Pods fixture request: "+path);
            }
            if(podsTesting&&path.endsWith("/session")){if(init?.method==="POST")podsAuthenticated=true;return podsAuthenticated?Response.json({address:destination,network:"testnet",csrf:"pods-fixture",expiresAt:Date.now()+60000}):Response.json({error:{code:"UNAUTHORIZED"}},{status:401});}
            if(podsTesting&&path.endsWith("/challenge"))return Response.json({id:"pods-challenge",message:"Synthetic Pods wallet proof"});
            if(path.endsWith("spei-quota"))return Response.json({month:"2026-12",limit:"35000",used:"0",reserved:"0",remaining:speiRemaining});
            if(path.endsWith("history"))return historyFailure?Response.json({error:{code:"UNAVAILABLE",message:"No se pudo consultar."}},{status:503}):Response.json(bankHistory);
            if(path.includes("/operations/"))return Response.json(savedOperation);
            if(path.includes("/destinations/"+pixId))return Response.json({id:pixId,currency:"BRL",status:"verified",active:true,holder:{name:"Pessoa Atualizada",documentLast4:"4321"},keyMasked:"***4321",holderRevision:"fresh-pix",confirmed:false});
            if(path.includes("/destinations/"+speiId))return Response.json({...speiDestination,confirmed:path.endsWith("/confirm")});
            if(path.includes("/destinations/"))return Response.json({id:bankPayment.destinationId,currency:"COP",status:"verified",active:true,holder:{name:"Current Verified Holder"},holderRevision:"fresh",confirmed:false});
            if(path.endsWith("capabilities"))return Response.json({enabled:true,network:"testnet"});
            if(path.includes("limits?")){const currency=new URL(path,location.origin).searchParams.get("currency");if(currency==="BRL"&&deferBrl){deferBrl=false;return new Promise(resolve=>{finishBrl=()=>resolve(Response.json({currency:"BRL",minimum:"20"}));});}if(currency==="BRL"&&brlFailure)return Response.json({error:{code:"UNAVAILABLE",message:"No pudimos consultar los límites."}},{status:503});return Response.json({currency,minimum:currency==="COP"?"4000":currency==="MXN"?"50":"20",maximum:currency==="COP"?"1000000":currency==="MXN"?"35000":"1000"});}
            if(path.endsWith("session"))return Response.json({address:destination,network:"testnet",csrf:"fixture",expiresAt:Date.now()+10000});
            if(path.endsWith("quotes")){savedOperation={id:bankPayment.id,provider:"tucop",version:1,state:"quoted",network:"testnet",quote:{destinationCurrency:"MXN",destinationAmount:"50",sourceAmount:"3",totalAmount:"3.03",fees:[{kind:"consumer",amount:"0.03"}],recipientName:"Nombre Apellido",expiresAt:new Date(Date.now()+60000).toISOString()}};return Response.json(savedOperation);}
            if(path.endsWith("destinations")&&body?.currency==="MXN")return Response.json(speiDestination);
            if(path.endsWith("destinations"))return Response.json({id:"11111111-1111-4111-8111-111111111111",currency:"COP",status:"verified",active:true,holder:{name:"Test Holder"},holderRevision:"fixture",confirmed:false});
            throw Error("Unexpected payment request: "+path);
          };
          host.className="mx-auto w-full max-w-md px-4 py-8";const paymentRoot=createRoot(host);paymentRoot.render(<BankPaymentFlow wallet={{...wallet,address:destination}} onBalance={async()=>{}}/>);
          await wait(()=>host.querySelector('input[name="amount"]')&&!host.querySelector('fieldset[disabled]'));
          const radio=value=>host.querySelector('input[type="radio"][value="'+value+'"]');
          const setInput=(name,value)=>{const input=host.querySelector('input[name="'+name+'"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));return input;};
          await wait(()=>finishBrl);radio("COP").click();await settle();
          assert(host.textContent.includes("Test Holder")&&!host.textContent.includes("Pessoa Brasil")&&!host.textContent.includes("Nombre Apellido"),"Country selector mixed saved recipients");
          assert(host.textContent.includes("4.000 COP"),"Effective COP minimum is not shown before submitting");
          finishBrl();await settle();assert(host.textContent.includes("4.000 COP"),"Late BRL limits replaced the active COP limits");
          let amountInput=setInput("amount","3999");setInput("recipientKey","@TEST-KEY");await settle();amountInput.focus();amountInput.blur();await settle();
          assert(amountInput.getAttribute("aria-invalid")==="true","Below-minimum error is not associated with the amount");
          host.querySelector("form").requestSubmit();await settle();assert(document.activeElement===amountInput,"Invalid amount did not receive focus");
          assert(!requests.some(r=>r.method==="POST"),"Invalid amount contacted authentication or destination creation");
          assert(amountInput.value==="3999","Validation discarded the amount");
          amountInput=setInput("amount","1000001");await settle();amountInput.focus();amountInput.blur();await settle();assert(host.textContent.includes("El máximo por pago"),"Optional per-operation maximum was ignored");
          setInput("amount","4000");await settle();host.querySelector("form").requestSubmit();await wait(()=>host.textContent.includes("Confirma el destinatario"));
          assert(requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length===1,"Exact minimum could not proceed");
          Array.from(host.querySelectorAll("button")).find(b=>b.textContent==="Cambiar destinatario").click();await settle();
          brlFailure=true;radio("BRL").click();await wait(()=>host.textContent.includes("Reintentar límites"));
          assert(host.querySelector('input[name="amount"]').value==="4000","Limits failure discarded the form");
          brlFailure=false;Array.from(host.querySelectorAll("button")).find(b=>b.textContent==="Reintentar límites").click();await wait(()=>host.textContent.includes("20,00 BRL"));
          amountInput=setInput("amount","19,99");await settle();amountInput.focus();amountInput.blur();await settle();assert(amountInput.getAttribute("aria-invalid")==="true","BRL decimal minimum was not checked");
          radio("COP").click();await wait(()=>host.textContent.includes("4.000 COP"));amountInput=setInput("amount","3999");await settle();amountInput.focus();amountInput.blur();await settle();window.scrollTo(0,0);
          assert(document.documentElement.scrollWidth<=window.innerWidth,"Payment validation overflows the viewport");
          radio("MXN").click();await wait(()=>host.textContent.includes("50,00 MXN"));
          assert(!host.querySelector('input[name="documentNumber"]')&&!host.querySelector('input[name="address"]'),"SPEI requested PIX document or address");
          let clabeInput=setInput("recipientKey",clabe.slice(0,-1)+"8");setInput("ownerName","Nombre Apellido");setInput("amount","50");await settle();
          assert(clabeInput.getAttribute("aria-invalid")!=="true","CLABE was marked invalid before interaction");
          clabeInput.focus();clabeInput.blur();await settle();
          assert(clabeInput.getAttribute("aria-invalid")==="true","Checksum error was not attached to CLABE");
          const beforeSpei=requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length;
          host.querySelector("form").requestSubmit();await settle();assert(requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length===beforeSpei,"Invalid CLABE reached destination registration");
          clabeInput=setInput("recipientKey",clabe);await settle();assert(clabeInput.getAttribute("aria-invalid")!=="true","CLABE error persisted while correcting input");
          setInput("amount","49.99");await settle();host.querySelector("form").requestSubmit();await settle();assert(requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length===beforeSpei,"SPEI below minimum reached registration");
          setInput("amount","50");await settle();speiRemaining="49.99";host.querySelector("form").requestSubmit();await wait(()=>host.textContent.includes("disponible mensual para SPEI"));
          assert(requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length===beforeSpei,"Fresh monthly quota was not checked before registration");
          assert(host.querySelector('input[name="recipientKey"]').value===clabe,"Quota failure discarded CLABE");
          speiRemaining="35000",historyFailure=false;host.querySelector("form").requestSubmit();await wait(()=>host.textContent.includes("Confirma el destinatario"));
          const speiRequest=requests.find(r=>r.path.endsWith("destinations")&&r.method==="POST"&&r.body?.currency==="MXN");
          assert(speiRequest?.body.key===clabe&&speiRequest.body.ownerName==="Nombre Apellido","SPEI lost CLABE leading zero or holder name");
          assert(Object.keys(speiRequest.body).sort().join(",")==="currency,key,ownerName","SPEI sent address, document, or extra destination fields");
          host.querySelector('input[name="confirmHolder"]').click();await settle();host.querySelector("form").requestSubmit();await wait(()=>host.textContent.includes("Revisa la cotización"));
          const quoteRequest=requests.find(r=>r.path.endsWith("quotes")&&r.method==="POST");assert(quoteRequest?.body.currency==="MXN"&&quoteRequest.body.destinationId===speiId&&quoteRequest.body.amount==="50","SPEI quote did not retain exact currency, amount, and destination");
          assert(!requests.some(r=>r.path.endsWith("/prepare")),"Fixture prepared a financial transaction");
          paymentRoot.unmount();
          const cacheKey="copby-ramp:testnet:"+destination;
          localStorage.setItem(cacheKey,JSON.stringify({id:bankPayment.id}));savedOperation={id:bankPayment.id,provider:"tucop",version:1,state:"paid",network:"testnet"};
          let recoveryRoot=createRoot(host);recoveryRoot.render(<BankPaymentFlow wallet={{...wallet,address:destination}} onBalance={async()=>{}}/>);
          await wait(()=>host.querySelector('input[name="amount"]')&&localStorage.getItem(cacheKey)===null);
          assert(!host.textContent.includes("Comprobar envío"),"Completed operation reappeared as pending");
          assert(radio("BRL").checked&&host.textContent.includes("Pessoa Brasil")&&!host.textContent.includes("Test Holder"),"Default PIX recipients are not filtered");
          const beforeReuse=requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length;
          Array.from(host.querySelectorAll("button")).find(b=>b.textContent.includes("Pessoa Brasil")).click();await settle();
          assert(host.querySelector('input[name="savedRecipientKey"]').value==="***4321"&&host.querySelector('input[name="savedOwnerName"]').value==="Pessoa Brasil","Saved PIX did not fill its protected key and holder");
          assert(!host.querySelector('input[name="documentNumber"]'),"Saved PIX asked for CPF again");
          setInput("amount","20");await settle();host.querySelector("form").requestSubmit();await wait(()=>host.textContent.includes("Pessoa Atualizada"));
          Array.from(host.querySelectorAll("button")).find(b=>b.textContent==="Cambiar destinatario").click();await settle();
          Array.from(host.querySelectorAll("button")).find(b=>b.textContent==="Nuevo destinatario").click();await settle();assert(host.querySelector('input[name="recipientKey"]').value===""&&host.querySelector('input[name="ownerName"]').value==="","New recipient retained the previous contact details");
          radio("MXN").click();await wait(()=>host.textContent.includes("50,00 MXN"));Array.from(host.querySelectorAll("button")).find(b=>b.textContent.includes("Nombre Apellido")).click();await settle();
          assert(host.querySelector('input[name="savedRecipientKey"]').value==="***9719"&&host.querySelector('input[name="savedOwnerName"]').readOnly,"Saved SPEI did not fill its recipient fields");
          setInput("amount","50");await settle();host.querySelector("form").requestSubmit();await wait(()=>host.textContent.includes("Confirma el destinatario"));
          assert(requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length===beforeReuse,"Saved PIX or SPEI was registered a second time");
          Array.from(host.querySelectorAll("button")).find(b=>b.textContent==="Cambiar destinatario").click();await settle();radio("COP").click();await wait(()=>host.textContent.includes("4.000 COP"));
          assert(!host.querySelector('input[name="savedRecipientKey"]')&&host.querySelector('input[name="recipientKey"]').value==="","Switching method retained another country's selected contact");
          const chosen=Array.from(host.querySelectorAll("button")).find(button=>button.textContent.includes("Test Holder"));assert(chosen,"Successful recipient is not available for reuse");chosen.click();await wait(()=>host.textContent.includes("4.000 COP"));
          assert(!host.querySelector('input[name="recipientKey"]'),"Reusing a recipient requested the full key again");
          setInput("amount","4000");await settle();const registrations=requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length;
          host.querySelector("form").requestSubmit();await wait(()=>host.textContent.includes("Current Verified Holder"));
          assert(requests.filter(r=>r.path.endsWith("destinations")&&r.method==="POST").length===registrations,"Reusing a recipient created a new registration");
          assert(localStorage.getItem(cacheKey)===null,"An unsigned recipient draft was cached");recoveryRoot.unmount();
          const speiPayment={...bankPayment,currency:"MXN",fiatAmount:"60",amount:"3.1386139",commission:"0.0313861",total:"3.17",recipientName:"Persona Mexico",keyMasked:"***9719"};
          bankHistory.payments=[{...speiPayment,state:"processing"}];
          localStorage.setItem(cacheKey,JSON.stringify({id:bankPayment.id}));savedOperation={id:bankPayment.id,provider:"tucop",version:2,state:"processing",network:"testnet"};
          recoveryRoot=createRoot(host);recoveryRoot.render(<BankPaymentFlow wallet={{...wallet,address:destination}} onBalance={async()=>{}}/>);
          await wait(()=>host.textContent.includes("Pago en proceso"));assert(localStorage.getItem(cacheKey)!==null,"Uncertain funded payment lost its recovery reference");
          assert(!host.querySelector('[data-receipt="bank"]'),"Pending bank payout was shown as completed receipt");
          bankHistory.payments=[speiPayment];historyFailure=true;
          savedOperation={...savedOperation,state:"paid",version:3};Array.from(host.querySelectorAll("button")).find(button=>button.textContent==="Consultar estado").click();await wait(()=>host.textContent.includes("Pago completado"));
          await wait(()=>Array.from(host.querySelectorAll("button")).some(button=>button.textContent==="Reintentar comprobante"&&!button.disabled));
          assert(!host.querySelector('[data-receipt="bank"]'),"Failed receipt lookup displayed an invented receipt");
          assert(localStorage.getItem(cacheKey)===null,"Confirmed payment retained a stale marker");
          historyFailure=false;Array.from(host.querySelectorAll("button")).find(button=>button.textContent==="Reintentar comprobante").click();
          await wait(()=>host.querySelector('[data-receipt="bank"]')&&Array.from(host.querySelectorAll("button")).some(button=>button.textContent.includes("Descargar imagen")&&!button.disabled));
          assert(host.textContent.includes("MXN")&&host.textContent.includes("60,00"),"SPEI completion did not show the fiat payout receipt");
          assert(host.textContent.includes("3,17")&&host.textContent.includes("0,0313861"),"Completion receipt lost total or exact secondary commission");
          assert(host.querySelectorAll('[data-receipt="bank"]').length===1,"Completion created duplicate payment and fee receipts");
          assert(document.activeElement?.id==="payment-receipt-title","Completion did not focus the new receipt heading");
          Array.from(host.querySelectorAll("button")).find(button=>button.textContent==="Nuevo pago").click();await wait(()=>host.querySelector('input[name="amount"]'));assert(!host.querySelector('[data-receipt="bank"]'),"New payment retained old completion receipt");
          recoveryRoot.unmount();bankHistory.payments=[bankPayment];
          const activityRoot=createRoot(host);activityRoot.render(<StellarWalletProvider><ActivityPage/></StellarWalletProvider>);
          await wait(()=>host.textContent.includes("4.000 COP")&&host.querySelectorAll("li").length===1);
          assert(Array.from(host.querySelectorAll("button")).filter(button=>button.textContent==="Ver comprobante").length===1,"Bank transaction produced duplicate receipt buttons");
          Array.from(host.querySelectorAll("button")).find(button=>button.textContent==="Ver comprobante").click();await wait(()=>host.textContent.includes("Comisión COP By")&&host.textContent.includes("Total enviado"));
          assert(host.textContent.includes("0,012"),"Unified receipt rounded away the exact commission");
          const receiptNode=host.querySelector('[data-receipt="bank"]');assert(receiptNode.scrollWidth<=receiptNode.clientWidth,"Bank receipt clips horizontal content");
          const blob=await createReceiptImageBlob(receiptNode),bitmap=await createImageBitmap(blob),bounds=receiptNode.getBoundingClientRect();
          assert(Math.abs(bitmap.width-bounds.width*2)<=2&&Math.abs(bitmap.height-bounds.height*2)<=2,"Export cropped the bank receipt");
          let receiptPng=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(blob);});
          const podsHost=document.createElement("div");podsHost.className="mx-auto w-full max-w-md px-4 py-8";document.body.append(podsHost);host.hidden=true;podsTesting=true;
          let podsProofs=0,podsLocked=false;
          const podsWallet={...wallet,address:destination,signMessage:async message=>{assert(message==="Synthetic Pods wallet proof","Unexpected wallet challenge");podsProofs++;return {curve:"ed25519",publicKey:destination,signature:new Uint8Array(64)};},signXdr:async()=>{throw Error("Signing forbidden in fixture");}};
          let podsRoot=createRoot(podsHost);podsRoot.render(<PodsPixFlow wallet={podsWallet} onBalance={async()=>{}} onLockChange={value=>{podsLocked=value;}}/>);
          const podsButton=text=>Array.from(podsHost.querySelectorAll("button")).find(button=>button.textContent===text);
          const podsInput=(name,value)=>{const input=podsHost.querySelector('input[name="'+name+'"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));return input;};
          await wait(()=>podsButton("Conectar con Pods")&&!podsButton("Conectar con Pods").disabled);assert(!podsHost.querySelector('input[name="cpf"]'),"Identity appeared before wallet authentication");
          podsButton("Conectar con Pods").click();await wait(()=>podsHost.querySelector('input[name="cpf"]'));assert(podsProofs===1,"Pods did not authenticate the wallet");
          podsInput("cpf","12345678909");podsInput("email","owner@example.test");await settle();podsHost.querySelector("form").requestSubmit();await wait(()=>podsHost.querySelector('a[href="https://hosted.example.test/verify"]'));
          const hostedLink=podsHost.querySelector("a");assert(hostedLink.target==="_blank"&&hostedLink.rel.includes("noopener")&&hostedLink.rel.includes("noreferrer"),"Hosted KYC link lacks safe new-tab attributes");
          const kycRequest=requests.find(r=>r.path.endsWith("pods/kyc/session"));assert(Object.keys(kycRequest.body).sort().join(",")==="cpf,email","KYC sent wallet, profile, or extra applicant fields");assert(kycRequest.body.cpf==="12345678909"&&kycRequest.body.email==="owner@example.test","KYC lost the owner's submitted identity");
          assert(!podsHost.querySelector('input[name="amount"]'),"Hosted pending profile was mistaken for approval");
          assert(!podsHost.querySelector('input[name="cpf"]'),"Valid hosted link offered an unnecessary applicant form");
          const podsReconnect=async()=>{podsRoot.unmount();podsRoot=createRoot(podsHost);podsRoot.render(<PodsPixFlow wallet={podsWallet} onBalance={async()=>{}} onLockChange={value=>{podsLocked=value;}}/>);await wait(()=>podsButton("Conectar con Pods")&&!podsButton("Conectar con Pods").disabled);podsButton("Conectar con Pods").click();};
          const hostedPosts=()=>requests.filter(r=>r.path.endsWith("pods/kyc/session"));
          const recoverHosted=async()=>{const before=hostedPosts().length;await wait(()=>podsHost.querySelector('input[name="cpf"]')||podsHost.querySelector('[role="alert"]'));assert(podsHost.querySelector('input[name="cpf"]'),"Pending hosted reservation did not offer same-applicant recovery");assert(podsHost.textContent.includes("mismo CPF y correo"),"Hosted recovery did not require the same applicant");assert(hostedPosts().length===before,"Hosted recovery reposted identity without user input");assert(podsHost.querySelector('input[name="cpf"]').value===""&&podsHost.querySelector('input[name="email"]').value==="","Hosted recovery retained applicant data");podsInput("cpf","12345678909");podsInput("email","owner@example.test");await settle();podsStatusError=null;podsHost.querySelector("form").requestSubmit();await wait(()=>podsHost.querySelector('a[href="https://hosted.example.test/verify"]'));assert(hostedPosts().length===before+1,"Hosted recovery did not repeat session POST");assert(hostedPosts().at(-1).body.cpf===kycRequest.body.cpf&&hostedPosts().at(-1).body.email===kycRequest.body.email,"Hosted recovery changed the applicant");assert(!podsHost.querySelector('input[name="cpf"]'),"Valid recovered link kept the recovery form open");};
          podsStatusError="KYC_SESSION_PENDING";podsProfile=null;await podsReconnect();await recoverHosted();
          for(const missing of [true,false]){podsProfile={...podsProfile,verificationLink:missing?null:"https://hosted.example.test/verify",verificationLinkExpiresAt:missing?null:new Date(Date.now()-60000).toISOString()};if(missing)podsButton("Actualizar verificación").click();else await podsReconnect();await recoverHosted();}
          for(const status of ["blocked","rejected","provider_pending"]){podsProfile={...podsProfile,status};await podsReconnect();await wait(()=>podsButton("Actualizar verificación"));assert(!podsHost.querySelector('input[name="cpf"]'),status+" offered hosted recovery");}
          podsStatusError="KYC_PROFILE_CONFLICT";podsProfile=null;await podsReconnect();await wait(()=>podsHost.querySelector('[role="alert"]'));assert(!podsHost.querySelector('input[name="cpf"]'),"Foreign applicant conflict offered hosted recovery");podsStatusError=null;
          podsProfile={kycUserId:"55555555-5555-4555-8555-555555555555",status:"created",brlaEnabled:false,verificationLink:"https://hosted.example.test/verify",verificationLinkExpiresAt:new Date(Date.now()+60000).toISOString(),sandbox:false};await podsReconnect();await wait(()=>podsButton("Actualizar verificación"));
          podsDeferStatus=true;await new Promise(resolve=>setTimeout(resolve,5100));await wait(()=>podsFinishStatus);
          podsProfile={...podsProfile,status:"approved",brlaEnabled:false};podsButton("Actualizar verificación").click();await wait(()=>podsHost.textContent.includes("PIX pendiente de habilitar"));podsFinishStatus();await settle();assert(podsHost.textContent.includes("PIX pendiente de habilitar"),"Late KYC poll replaced the newer manual status");assert(!podsHost.querySelector('input[name="amount"]'),"Approval without BRL capability enabled PIX");
          podsProfile={...podsProfile,brlaEnabled:true};podsButton("Actualizar verificación").click();await wait(()=>podsHost.querySelector('input[name="amount"]'));
          assert(podsHost.textContent.includes("1000 BRL")&&podsHost.textContent.includes("200 USD"),"Directional private limits are not visible");
          podsInput("amount","1.2345678");podsInput("pixKey","recipient@example.test");podsHost.querySelector('input[name="pixOwnership"][value="own"]').click();await settle();podsHost.querySelector("form").requestSubmit();await wait(()=>podsHost.textContent.includes("Revisa la cotización PIX"));
          const ownQuote=requests.find(r=>r.path.endsWith("pods/quotes")&&r.method==="POST");assert(ownQuote.body.amount==="1.2345678"&&ownQuote.body.thirdParty===false,"Own-account quote changed precision or ownership");assert(Object.keys(ownQuote.body).sort().join(",")==="amount,pixKey,thirdParty","Quote sent untrusted profile or wallet fields");
          assert(podsHost.textContent.includes("1.2345678 USDC")&&podsHost.textContent.includes("0.0234567 USDC")&&podsHost.textContent.includes("0.12 BRL")&&podsHost.textContent.includes("0.00001 XLM"),"Pods review lost exact gross, currency fees, or Stellar fee");assert(!podsHost.textContent.includes("1.2580245"),"Pods added provider fees to the already-gross debit");assert(podsLocked,"Active Pods quote did not lock parent selectors");
          const podsCache="copby-pods-ramp:testnet:"+destination;assert(localStorage.getItem(podsCache)===null,"Unsigned Pods quote was persisted");
          podsButton("Descartar borrador").click();await wait(()=>podsHost.querySelector('input[name="amount"]')&&!podsLocked);podsInput("amount","1.2345678");podsInput("pixKey","thirdparty@example.test");podsHost.querySelector('input[name="pixOwnership"][value="thirdParty"]').click();await settle();podsHost.querySelector("form").requestSubmit();await wait(()=>podsQuoteCount===2&&podsHost.textContent.includes("Revisa la cotización PIX"));
          const thirdQuote=requests.filter(r=>r.path.endsWith("pods/quotes")&&r.method==="POST")[1];assert(thirdQuote.body.thirdParty===true,"Third-party PIX flag was not explicit");
          podsButton("Descartar borrador").click();await wait(()=>podsHost.querySelector('input[name="amount"]'));podsInput("amount","1.2345678");podsInput("pixKey","uncertain@example.test");podsHost.querySelector('input[name="pixOwnership"][value="own"]').click();await settle();podsFailQuote=true;podsHost.querySelector("form").requestSubmit();await wait(()=>podsButton("Consultar cotización PIX"));assert(podsHost.querySelector('input[name="amount"]').disabled||podsHost.querySelector('input[name="amount"]').closest("fieldset").disabled,"Unknown quote allowed a different amount before recovery");const quotesBeforeRecovery=podsQuoteCount;podsButton("Consultar cotización PIX").click();await wait(()=>podsHost.textContent.includes("Revisa la cotización PIX"));assert(podsQuoteCount===quotesBeforeRecovery,"Lost quote response created a duplicate quote instead of lookup");
          podsButton("Descartar borrador").click();await wait(()=>podsHost.querySelector('input[name="amount"]')&&!podsLocked);podsInput("amount","1.2345678");podsInput("pixKey","retry@example.test");podsHost.querySelector('input[name="pixOwnership"][value="own"]').click();await settle();podsNoQuote=true;podsHost.querySelector("form").requestSubmit();await wait(()=>podsHost.textContent.includes("Estamos verificando el pago"));assert(podsLocked,"No-quote operation did not lock parent selectors");const failedQuote=requests.filter(r=>r.path.endsWith("pods/quotes")&&r.method==="POST").at(-1);assert(podsButton("Descartar borrador"),"Unfunded no-quote operation trapped the user");podsButton("Descartar borrador").click();await wait(()=>podsHost.querySelector('input[name="amount"]')&&!podsLocked);assert(localStorage.getItem(podsCache)===null,"Discard retained the local operation cache");podsInput("amount","1.2345678");podsInput("pixKey","retry@example.test");podsHost.querySelector('input[name="pixOwnership"][value="own"]').click();await settle();podsHost.querySelector("form").requestSubmit();await wait(()=>podsHost.textContent.includes("Revisa la cotización PIX"));const restartedQuote=requests.filter(r=>r.path.endsWith("pods/quotes")&&r.method==="POST").at(-1);assert(failedQuote.key&&restartedQuote.key&&failedQuote.key!==restartedQuote.key,"Discard reused the failed quote idempotency key");
          assert(!requests.some(r=>r.path.startsWith("/api/wallet-ramp/pods/")&&(r.path.endsWith("/prepare")||r.path.endsWith("/accept")||r.path.endsWith("/funding"))),"Browser fixture attempted Pods funding");
          podsRoot.unmount();assert(!podsLocked,"Unmount left parent selectors locked");
          const recoveryId="77777777-7777-4777-8777-777777777777";localStorage.setItem(podsCache,JSON.stringify({id:recoveryId}));podsOperation={...podsOperation,id:recoveryId,state:"processing",providerStatus:"fulfilled",version:2};
          podsRoot=createRoot(podsHost);podsRoot.render(<PodsPixFlow wallet={podsWallet} onBalance={async()=>{}}/>);await wait(()=>podsHost.textContent.includes("PIX solicitado"));assert(podsHost.textContent.includes("comprobante pendiente")&&!podsHost.textContent.includes("PIX confirmado"),"Fulfilled status falsely completed PIX");assert(localStorage.getItem(podsCache)!==null,"Uncertain Pods payment lost its recovery reference");
          podsOperation={...podsOperation,state:"paid",receiptId:"synthetic-pix-receipt",version:3};podsButton("Consultar estado").click();await wait(()=>podsHost.textContent.includes("PIX confirmado"));assert(podsHost.textContent.includes("synthetic-pix-receipt")&&localStorage.getItem(podsCache)===null,"Confirmed receipt did not clear recovery marker");
          assert(!Array.from({length:localStorage.length},(_,i)=>localStorage.getItem(localStorage.key(i))).some(value=>/12345678909|owner@example.test|recipient@example.test|hosted.example.test/.test(value??"")),"Pods persisted identity, PIX key, or bearer link");
          podsRoot.unmount();podsProfile={...podsProfile,status:"created",brlaEnabled:false};podsDeferStatus=true;podsFinishStatus=null;podsRoot=createRoot(podsHost);podsRoot.render(<PodsPixFlow wallet={podsWallet} onBalance={async()=>{}}/>);await wait(()=>podsButton("Conectar con Pods")&&!podsButton("Conectar con Pods").disabled);podsButton("Conectar con Pods").click();await wait(()=>podsFinishStatus);
          podsRoot.render(<PodsPixFlow wallet={{...podsWallet,address:source}} onBalance={async()=>{}}/>);await wait(()=>podsButton("Conectar con Pods")&&!podsButton("Conectar con Pods").disabled);podsFinishStatus();await settle();assert(!podsHost.querySelector("a")&&!podsHost.querySelector('input[name="cpf"]')&&!podsHost.textContent.includes("Verificación pendiente"),"Previous wallet's KYC response leaked after account switch");
          podsRoot.unmount();podsHost.remove();host.hidden=false;podsTesting=false;
          if(${JSON.stringify(process.env.WALLET_STATE_SURFACE === "spei")}){activityRoot.unmount();const speiRoot=createRoot(host);speiRoot.render(<BankPaymentFlow wallet={{...wallet,address:destination}} onBalance={async()=>{}}/>);await wait(()=>radio("MXN"));radio("MXN").click();await wait(()=>host.textContent.includes("50,00 MXN"));setInput("amount","50.00");Array.from(host.querySelectorAll("button")).find(b=>b.textContent.includes("Nombre Apellido")).click();await settle();}
          if(${JSON.stringify(["pods","pods-review","pods-kyc"].includes(process.env.WALLET_STATE_SURFACE))}){activityRoot.unmount();podsTesting=true;podsProfile=${JSON.stringify(process.env.WALLET_STATE_SURFACE === "pods-kyc")}?null:{...podsProfile,status:"approved",brlaEnabled:true};const podsSurfaceRoot=createRoot(host);podsSurfaceRoot.render(<BankPaymentFlow wallet={podsWallet} onBalance={async()=>{}}/>);await wait(()=>radio("pods"));radio("pods").click();await wait(()=>Array.from(host.querySelectorAll("button")).some(b=>b.textContent==="Conectar con Pods"&&!b.disabled));Array.from(host.querySelectorAll("button")).find(b=>b.textContent==="Conectar con Pods").click();await wait(()=>host.querySelector('input[name="${process.env.WALLET_STATE_SURFACE === "pods-kyc" ? "cpf" : "amount"}"]'));if(${JSON.stringify(process.env.WALLET_STATE_SURFACE === "pods-review")}){setInput("amount","1.2345678");setInput("pixKey","review@example.test");host.querySelector('input[name="pixOwnership"][value="own"]').click();await settle();host.querySelector("form").requestSubmit();await wait(()=>host.textContent.includes("Revisa la cotización PIX"));}}
          if(${JSON.stringify(process.env.WALLET_STATE_SURFACE === "completion")}){activityRoot.unmount();bankHistory.payments=[speiPayment];savedOperation={id:bankPayment.id,provider:"tucop",version:4,state:"processing",network:"testnet"};localStorage.setItem(cacheKey,JSON.stringify({id:bankPayment.id}));const completionRoot=createRoot(host);completionRoot.render(<BankPaymentFlow wallet={{...wallet,address:destination}} onBalance={async()=>{}}/>);await wait(()=>host.textContent.includes("Pago en proceso"));savedOperation={...savedOperation,state:"paid",version:5};Array.from(host.querySelectorAll("button")).find(button=>button.textContent==="Consultar estado").click();await wait(()=>host.querySelector('[data-receipt="bank"]')&&Array.from(host.querySelectorAll("button")).some(button=>button.textContent.includes("Descargar imagen")&&!button.disabled));const finalBlob=await createReceiptImageBlob(host.querySelector('[data-receipt="bank"]'));receiptPng=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(finalBlob);});}
          window.__bankUi={activityRoot,host,receiptPng};window.scrollTo(0,0);
          await fetch("/result", {method:"POST",body:JSON.stringify({ok:true,checked:["shared balance","offline retention","retry","request order","account switch","zero balance","setup success/failure","bounded automatic setup","explicit manual retry","effective payment minimum","no invalid destination requests","exact minimum accepted","limits retry","decimal and currency validation","SPEI checksum before registration","SPEI no address or document","SPEI exact minimum","fresh monthly quota before destination","SPEI holder confirmation and quote","terminal cache cleanup","funded recovery retention","successful recipient reuse","three country buttons with filtered recipients","saved PIX and SPEI prefilled","new recipient clears contact","country switch clears selected contact","fresh holder verification","one bank receipt","automatic SPEI completion receipt","receipt lookup failure and safe retry","exact 3.17 USDC total and commission","completion receipt focus and new payment cleanup","exact secondary commission","full bank receipt image export","Pods wallet proof and private identity payload","Pods hosted KYC requires approval and BRL capability","Pods pending reservation and missing or expired link recover by same-applicant POST","Pods blocked rejected and foreign profile recovery guards","Pods own and third-party PIX flags","Pods exact gross USDC and authoritative fee currencies","Pods conservative fulfilled status and confirmed receipt","Pods private recovery retention and terminal cleanup","Pods selector locks and cleanup","Pods unfunded no-quote discard unlocks selectors with a fresh idempotency key"]})});
        } catch (error) {
          root.unmount();
          await fetch("/result", {method:"POST",body:JSON.stringify({ok:false,error:String(error)+"; rendered UI: "+host.textContent.slice(-1600)})});
        }
`,
      resolveDir: root,
      loader: "tsx",
    },
    define: { "process.env": JSON.stringify({ NODE_ENV: "production", NEXT_PUBLIC_CAVOS_APP_ID: "qa", NEXT_PUBLIC_CAVOS_NETWORK: "testnet" }), "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "cavos-fixture", setup(build) {
      build.onResolve({filter: /^@cavos\/kit\/react$/}, () => ({path: "cavos", namespace: "fixture"}));
      build.onLoad({filter: /.*/, namespace: "fixture"}, () => ({contents: "export const useCavos = () => window.__cavos;", loader: "js"}));
      build.onResolve({filter: /^@\/components\/(stellar-receive|stellar-spend|send-usdc-panel)$/}, () => ({path: "panels", namespace: "panels"}));
      build.onLoad({filter: /.*/, namespace: "panels"}, () => ({contents: "export const StellarReceivePanel = () => null; export const StellarSpendPanel = () => null; export const SendUsdcPanel = () => null;", loader: "js"}));
      build.onResolve({filter: /^@\/lib\/submit-ramp-funding$/}, () => ({path: "funding", namespace: "funding"}));
      build.onLoad({filter: /.*/, namespace: "funding"}, () => ({contents: "export const submitRampFunding = async () => { throw Error('Funding is forbidden in this fixture'); };", loader: "js"}));
      build.onResolve({filter: /^next\/link$/}, () => ({path: "link", namespace: "link"}));
      build.onLoad({filter: /.*/, namespace: "link"}, () => ({contents: "export default function Link({children}) { return children; }", loader: "js"}));
    }}],
    jsx: "automatic",
    outfile: join(directory, "test.js"),
    bundle: true,
    platform: "browser",
    format: "esm",
    alias: { "@": join(root, "src") },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  browser = spawn(chromePath, ["--headless", "--disable-gpu", "--disable-dev-shm-usage", ...(process.env.WALLET_STATE_SCREENSHOT ? ["--remote-debugging-port=0"] : []), ...(process.platform === "linux" ? ["--no-sandbox"] : []), "--no-first-run", "--no-default-browser-check", `--user-data-dir=${join(directory, "profile")}`, `http://127.0.0.1:${port}`], { stdio: "ignore" });
  browser.once("error", (error) => resolveReport({ok:false,error:String(error)}));
  browser.once("exit", (code) => resolveReport({ok:false,error:`Chrome exited before wallet check (${code})`}));
  timer = setTimeout(() => resolveReport({ok:false,error:"Wallet state check timed out"}), 30_000);
  const result = await report;
  assert.equal(result.ok, true, result.error);
  console.log("Wallet state verified:", JSON.stringify(result.checked));
  if(process.env.WALLET_STATE_SCREENSHOT){
    const [port]=(await readFile(join(directory,"profile/DevToolsActivePort"),"utf8")).split("\n");
    const targets=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(),target=targets.find(item=>item.type==="page");
    const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
    let sequence=0;const pending=new Map();socket.onmessage=event=>{const message=JSON.parse(event.data),entry=pending.get(message.id);if(!entry)return;clearTimeout(entry.timer);pending.delete(message.id);message.error?entry.reject(new Error(message.error.message)):entry.resolve(message.result);};
    const command=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(new Error("Browser capture timed out"));},5000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
    try{
      const [width,height]=(process.env.WALLET_STATE_VIEWPORT??"1280,1000").split(",").map(Number);
      await command("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
      await command("Runtime.evaluate",{expression:"new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",awaitPromise:true});
      if(process.env.WALLET_STATE_SURFACE==="spei"){
        await command("Runtime.evaluate",{expression:`document.querySelector('input[name="currency"][value="MXN"]').focus()`});
        for(const [key,code,expected] of [["ArrowLeft",37,"COP"],["ArrowRight",39,"MXN"]]){
          await command("Input.dispatchKeyEvent",{type:"keyDown",key,code:key,windowsVirtualKeyCode:code});await command("Input.dispatchKeyEvent",{type:"keyUp",key,code:key,windowsVirtualKeyCode:code});
          await command("Runtime.evaluate",{expression:"new Promise(resolve=>setTimeout(resolve,100))",awaitPromise:true});
          const selected=await command("Runtime.evaluate",{expression:`document.querySelector('input[name="currency"]:checked').value`,returnByValue:true});assert.equal(selected.result.value,expected,"Country selector lost native arrow-key navigation");
        }
        await command("Runtime.evaluate",{expression:`Array.from(document.querySelectorAll('button')).find(button=>button.textContent.includes('Nombre Apellido')).click();window.scrollTo(0,0)`});
        await command("Runtime.evaluate",{expression:"new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",awaitPromise:true});
        console.log("Payment method keyboard navigation verified");
      }
      const metrics=await command("Runtime.evaluate",{expression:"({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})",returnByValue:true});assert.equal(metrics.result.value.width,width);assert.ok(metrics.result.value.scrollWidth<=width,"Validation overflows emulated viewport");
      const exported=await command("Runtime.evaluate",{expression:"window.__bankUi?.receiptPng",returnByValue:true});if(exported.result.value)await writeFile(process.env.WALLET_STATE_SCREENSHOT.replace(/\.png$/, "-export.png"),Buffer.from(exported.result.value.split(",")[1],"base64"));
      const capture=await command("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await writeFile(process.env.WALLET_STATE_SCREENSHOT,Buffer.from(capture.data,"base64"));
    }finally{socket.close();}
  }
} finally {
  clearTimeout(timer);
  if (browser && browser.exitCode === null) {
    const closed = new Promise((resolve) => browser.once("exit", resolve));
    browser.kill();
    await closed;
  }
  await new Promise((resolve) => server.close(resolve));
  await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
