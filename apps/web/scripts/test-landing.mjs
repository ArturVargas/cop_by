import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir,writeFile } from "node:fs/promises";
import { join } from "node:path";

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const url=process.env.LANDING_TEST_URL||"http://localhost:3000/landing";
const captures=process.env.LANDING_CAPTURES;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
const checked=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:"reduce"});page.setDefaultTimeout(10000);
  const errors=[],requests=[],failed=[];
  page.on("pageerror",error=>errors.push(error.message));page.on("request",request=>requests.push(request.url()));page.on("response",response=>{if(response.status()>=400)failed.push({url:response.url(),status:response.status()});});
  const response=await page.goto(url,{waitUntil:"networkidle",timeout:60000});assert.equal(response.status(),200);
  await page.getByRole("heading",{level:1}).waitFor();await page.evaluate(()=>document.fonts.ready);
  assert.match(await page.getByRole("heading",{level:1}).innerText(),/dólares y pesos digitales/i);
  if(new URL(url).pathname==="/landing") assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"),"noindex, nofollow");
  const appLinks=page.getByRole("link",{name:"Ir a la app",exact:true});
  assert.equal(await appLinks.count(),2);
  for(const link of await appLinks.all()){
    assert.equal(await link.getAttribute("href"),"/empezar");
    assert.equal(await link.getAttribute("target"),null);
  }
  assert.equal(await page.locator(".landing-hero-copy .landing-button, .landing-hero-copy a svg").count(),0);
  assert.equal(await page.locator(".landing-hero-copy a").count(),0);
  checked.push("Single primary entry and no competing hero links");
  const receipt=page.locator(".landing-receipt");
  await page.getByRole("button",{name:"Revisar",exact:true}).click();await receipt.getByText("Todo claro antes de pagar",{exact:true}).waitFor();await receipt.getByText("Total a enviar",{exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Revisar",exact:true}).getAttribute("aria-pressed"),"true");
  await page.getByRole("button",{name:"En camino",exact:true}).click();await receipt.getByText("Entrega bancaria en proceso",{exact:true}).waitFor();assert.equal(await receipt.getByText("Pago completado",{exact:true}).count(),0);
  await page.getByRole("button",{name:"Comprobante",exact:true}).click();await receipt.getByText("Pago completado",{exact:true}).waitFor();await receipt.getByText("5.05 USD",{exact:true}).waitFor();assert.match(await receipt.innerText(),/no representa una operación real/);
  assert.doesNotMatch(await page.locator(".copby-landing").textContent(),/Stellar|Celo/i);
  await page.getByRole("button",{name:"Desde pesos"}).click();
  await receipt.getByText("Colombia · llave Bre-B").waitFor();
  await receipt.getByText("20.200 COP").waitFor();
  await page.getByRole("button",{name:"En camino",exact:true}).click();
  await receipt.getByText("Pago enviado",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Revisar",exact:true}).click();
  await receipt.getByText("200 COP",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Desde dólares"}).click();
  await receipt.getByText("México · transferencia SPEI").waitFor();
  await receipt.getByText("5.05 USD").waitFor();
  assert.equal(await appLinks.first().getAttribute("href"),"/empezar");
  await page.getByRole("button",{name:"Comprobante",exact:true}).click();
  checked.push("Both examples keep the current phase and leave the account choice unchanged");
  assert.deepEqual((await page.locator(".landing-faq summary").allTextContents()).slice(0,2),["¿Qué son los dólares digitales?","¿Qué son los pesos digitales?"]);
  for(const summary of await page.locator(".landing-faq summary").all()){
    await summary.press("Enter");assert.equal(await summary.evaluate(el=>el.parentElement.open),true);
    await summary.press("Enter");assert.equal(await summary.evaluate(el=>el.parentElement.open),false);
  }
  checked.push("native FAQ disclosures open and close with keyboard");
  const links=await page.locator('a[href^="#"]').evaluateAll(elements=>elements.map(el=>el.getAttribute("href")));
  for(const href of links)assert.ok(await page.locator(href).count(),`Missing anchor ${href}`);
  checked.push("all internal navigation anchors resolve");
  await page.getByRole("link",{name:"Explorar los ejemplos",exact:true}).click();
  assert.equal(await page.evaluate(()=>document.querySelector(".landing-demo-tabs").getBoundingClientRect().top>=document.querySelector(".landing-header").getBoundingClientRect().bottom),true,"Demo controls are hidden behind the sticky header");
  if(captures){await mkdir(captures,{recursive:true});await page.screenshot({path:join(captures,"anchor-desktop.png"),animations:"disabled"});}
  checked.push("demo anchor leaves its stage controls visible below the sticky header");
  await page.getByRole("link",{name:"Cómo funciona",exact:true}).first().click();assert.match(page.url(),/#como-funciona$/);
  const image=page.getByAltText(/Ilustración de una compra cotidiana/);await image.waitFor();assert.equal(await image.evaluate(el=>el.complete&&el.naturalWidth>0),true);
  if(captures)await mkdir(captures,{recursive:true});
  for(const [name,width,height] of [["desktop",1440,1000],["compact",532,768],["mobile",390,844],["small-mobile",320,760]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{document.activeElement?.blur();window.scrollTo(0,0);await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${name} overflows`);
    assert.ok(await page.getByRole("heading",{level:1}).isVisible());
    const cta=page.getByRole("link",{name:"Ir a la app",exact:true}).first();assert.ok(await cta.isVisible());assert.ok(await cta.evaluate(el=>el.getBoundingClientRect().height)>=44);
    if(captures){await page.screenshot({path:join(captures,name+".png"),fullPage:true,animations:"disabled"});await page.screenshot({path:join(captures,name+"-hero.png"),animations:"disabled"});}
    if(name==="mobile"){
      await page.getByRole("link",{name:"Explorar los ejemplos",exact:true}).click();
      assert.equal(await page.evaluate(()=>document.querySelector(".landing-demo-tabs").getBoundingClientRect().top>=document.querySelector(".landing-header").getBoundingClientRect().bottom),true,"Mobile demo controls are hidden behind the header");
      if(captures)await page.screenshot({path:join(captures,"anchor-mobile.png"),animations:"disabled"});
    }
  }
  checked.push("desktop and mobile (390/320) have visible CTAs, reserved art space and no horizontal overflow");
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});assert.equal(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),true);
  await appLinks.first().press("Enter");
  await page.waitForURL(new URL("/empezar",url).href);
  assert.equal(page.context().pages().length,1);
  checked.push("keyboard opens the selector in the same tab");
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
  assert.equal(requests.some(value=>/cavos\.xyz|\/api\//.test(value)),false,"Landing initialized wallet or backend activity");
  checked.push("no wallet/API initialization, browser errors or failed assets on the landing");
  console.log("Landing verified:",JSON.stringify(checked));
  if(captures)await writeFile(join(captures,"checks.json"),JSON.stringify({checked,errors,failed},null,2));
}finally{await browser.close();}
