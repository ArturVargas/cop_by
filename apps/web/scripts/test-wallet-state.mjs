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
          const nativeFetch=window.fetch,requests=[];let brlFailure=false,deferBrl=true,finishBrl;
          window.fetch=async(url,init)=>{
            const path=String(url);if(!path.startsWith("/api/wallet-ramp/"))return nativeFetch(url,init);
            requests.push({path,method:init?.method??"GET"});
            if(path.endsWith("capabilities"))return Response.json({enabled:true,network:"testnet"});
            if(path.includes("limits?")){const currency=new URL(path,location.origin).searchParams.get("currency");if(currency==="BRL"&&deferBrl){deferBrl=false;return new Promise(resolve=>{finishBrl=()=>resolve(Response.json({currency:"BRL",minimum:"20"}));});}if(currency==="BRL"&&brlFailure)return Response.json({error:{code:"UNAVAILABLE",message:"No pudimos consultar los límites."}},{status:503});return Response.json({currency,minimum:currency==="COP"?"4000":"20",maximum:currency==="COP"?"1000000":"1000"});}
            if(path.endsWith("session"))return Response.json({address:destination,network:"testnet",csrf:"fixture",expiresAt:Date.now()+10000});
            if(path.endsWith("destinations"))return Response.json({id:"11111111-1111-4111-8111-111111111111",currency:"COP",status:"verified",active:true,holder:{name:"Test Holder"},holderRevision:"fixture",confirmed:false});
            throw Error("Unexpected payment request: "+path);
          };
          host.className="mx-auto w-full max-w-md px-4 py-8";const paymentRoot=createRoot(host);paymentRoot.render(<BankPaymentFlow wallet={{...wallet,address:destination}} onBalance={async()=>{}}/>);
          await wait(()=>host.querySelector('input[name="amount"]')&&!host.querySelector('fieldset[disabled]'));
          const radio=value=>host.querySelector('input[type="radio"][value="'+value+'"]');
          const setInput=(name,value)=>{const input=host.querySelector('input[name="'+name+'"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));return input;};
          await wait(()=>finishBrl);radio("COP").click();await settle();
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
          await fetch("/result", {method:"POST",body:JSON.stringify({ok:true,checked:["shared balance","offline retention","retry","request order","account switch","zero balance","setup success/failure","bounded automatic setup","explicit manual retry","effective payment minimum","no invalid destination requests","exact minimum accepted","limits retry","decimal and currency validation"]})});
        } catch (error) {
          root.unmount();
          await fetch("/result", {method:"POST",body:JSON.stringify({ok:false,error:String(error)})});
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
      const metrics=await command("Runtime.evaluate",{expression:"({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})",returnByValue:true});assert.equal(metrics.result.value.width,width);assert.ok(metrics.result.value.scrollWidth<=width,"Validation overflows emulated viewport");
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
