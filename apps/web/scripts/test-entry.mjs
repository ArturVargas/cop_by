import assert from "node:assert/strict";
import { createRequire } from "node:module";
import worker from "../landing-worker/index.mjs";
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const url=process.env.LANDING_TEST_URL || "http://localhost:3000/landing";
const pesos="https://celo.copby.money/";
const res=await worker.fetch(new Request("https://copby.money/",{headers:{"user-agent":"MiniPay"}}));
assert.equal(res.headers.get("location"),pesos);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
try {
  for(const late of [false,true]){
    const page=await browser.newPage();
    await page.route(pesos,r=>r.fulfill({body:"Celo"}));
    await page.addInitScript(delayed=>{
      localStorage.setItem("copby:wallet-choice","dolares");
      const inject=()=>{window.ethereum={isMiniPay:true};window.dispatchEvent(new Event("ethereum#initialized"));};
      if(delayed) window.addEventListener("load",()=>setTimeout(inject,300));
      else inject();
    },late);
    await page.goto(url,{waitUntil:"commit"});
    await page.waitForURL(pesos,{timeout:10000});
    await page.close();
  }
  const chooser=new URL("/empezar",url).href;
  const page=await browser.newPage();
  page.setDefaultTimeout(7000);
  const dollars="https://stellar.copby.money/";
  for(const dest of [pesos,dollars]) await page.route(dest,r=>r.fulfill({body:"wallet"}));
  await page.goto(url,{waitUntil:"networkidle"});
  const entry=page.getByRole("link",{name:"Ir a la app",exact:true}).first();
  await entry.click();
  await page.waitForURL(chooser);
  assert.doesNotMatch(await page.locator("main").innerText(),/Stellar|Celo/i);
  for(const width of [320,390,532,1440]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(width===390 && process.env.LANDING_CAPTURES)await page.screenshot({path:process.env.LANDING_CAPTURES+"/selector.png",fullPage:true});
  }
  for(const [name,dest] of [["pesos",pesos],["dólares",dollars]]){
    await page.waitForLoadState("networkidle");
    await page.getByRole("link",{name:"Continuar con "+name}).click();
    await page.waitForURL(dest);
    await page.goto(url,{waitUntil:"networkidle"});
    assert.equal(await entry.getAttribute("href"),dest);
    await entry.click();await page.waitForURL(dest);
    await page.goto(url,{waitUntil:"networkidle"});
    await page.getByRole("link",{name:"Cambiar de cuenta"}).first().click();
    await page.waitForURL(chooser);
  }
  await page.addInitScript(()=>Object.defineProperty(window,"localStorage",{get(){throw new Error("disabled")}}));
  await page.goto(url,{waitUntil:"networkidle"});
  await entry.click();await page.waitForURL(chooser);
  await page.getByRole("link",{name:"Continuar con pesos"}).click();
  await page.waitForURL(pesos);
  console.log("MiniPay priority, selector, both destinations, switching and disabled storage passed");
} finally {await browser.close();}
