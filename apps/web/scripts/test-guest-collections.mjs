import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const jsQR=require("jsqr");
const preview=process.env.JURY_PREVIEW==="true";
const origin=process.env.GUEST_ORIGIN??"http://localhost:8791";
assert.ok(["http://localhost:8791","https://codi.copby.money","https://demo-copby-pey-jurado.elartur.workers.dev"].includes(origin));
const route=origin+"/collections/demo";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
const errors=[],calls=[];
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const heading=(page,name)=>page.getByRole("heading",{name,exact:true}).waitFor();
const checkWidth=async page=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
async function device(width){
  const page=await browser.newPage({viewport:{width,height:840}});
  page.setDefaultTimeout(16000);
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",req=>{
    const url=new URL(req.url());
    // Cloudflare injects this static analytics script on the public CoDi domain.
    // Keep checking every API call, including any requests made by the script.
    if(origin==="https://codi.copby.money"&&req.resourceType()==="script"&&
       url.origin==="https://static.cloudflareinsights.com"&&url.pathname.startsWith("/beacon.min.js/"))return;
    if(url.pathname.startsWith("/api/")||url.protocol==="https:"&&url.origin!==origin)calls.push(url.origin+url.pathname);
  });
  return page;
}
try{
  const shop=await device(390),buyer=await device(320);
  if(preview){
    await shop.goto(origin);
    await shop.getByRole("link",{name:"Probar sin cuenta"}).click();
  }else await shop.goto(route);
  await heading(shop,"Cobra en pesos");
  await button(shop,"Pan dulce").click();
  await button(shop,"Generar QR de prueba").click();
  await heading(shop,"Tu QR está listo");
  await checkWidth(shop);
  const pixels=await shop.getByRole("img",{name:/QR del cobro/}).evaluate(async svg=>{
    const image=new Image();
    image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await image.decode();
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=420;
    const ctx=canvas.getContext("2d");
    ctx.drawImage(image,0,0,420,420);
    return Array.from(ctx.getImageData(0,0,420,420).data);
  });
  const decoded=jsQR(Uint8ClampedArray.from(pixels),420,420)?.data;
  assert.equal(decoded,shop.url());
  assert.ok(decoded.startsWith(route+"#"));
  await buyer.goto(decoded);
  await heading(buyer,"Revisa tu pago");
  await checkWidth(buyer);
  await button(buyer,"Simular depósito").click();
  await heading(buyer,"Abono pendiente");
  if(!preview)await heading(shop,"Abono pendiente");
  await button(buyer,"Simular aviso de Pey").click();
  await heading(buyer,"Aviso de prueba recibido");
  await buyer.reload();
  await heading(buyer,"Aviso de prueba recibido");
  await checkWidth(buyer);
  await button(buyer,"Simular confirmación y liberación").click();
  await heading(buyer,"Prueba completada");
  if(!preview)await heading(shop,"Prueba completada");
  await buyer.getByText(/COP By registró el abono/).waitFor();
  await checkWidth(buyer);
  await shop.setViewportSize({width:1440,height:1000});
  await button(shop,"Crear otra prueba").click();
  await button(shop,"Generar QR de prueba").click();
  await button(shop,"Continuar como cliente").click();
  await heading(shop,"Revisa tu pago");
  await checkWidth(shop);
  assert.notEqual(shop.url(),decoded);
  assert.deepEqual(errors,[]);
  assert.deepEqual([...new Set(calls)],[origin+(preview?"/api/guest-receipt":"/api/guest-collections")]);
  console.log("Guest checkout passed across two isolated browsers and a single screen. QR decoded. No live APIs.");
}finally{await browser.close();}
