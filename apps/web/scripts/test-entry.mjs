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
      const inject=()=>{window.ethereum={isMiniPay:true};window.dispatchEvent(new Event("ethereum#initialized"));};
      if(delayed) window.addEventListener("load",()=>setTimeout(inject,300));
      else inject();
    },late);
    await page.goto(url,{waitUntil:"commit"});
    await page.waitForURL(pesos,{timeout:10000});
    await page.close();
  }
  console.log("MiniPay entry passed");
} finally {await browser.close();}
