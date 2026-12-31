import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { authorizeClient } from "../../white-label/access";
import type { RampDatabase } from "../repository";

test("private hosts require signed Access claims, correct audience and active membership", async () => {
  const issuer = "https://example.cloudflareaccess.com";
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const db = {prepare:(sql:string)=>({bind:(a:string,b?:string)=>({first:async()=>
    sql.includes("wallet_clients") ? (a==="one.copby.money" ? {id:"one",access_aud:"client1",name:"One",spei:1} : null)
    : (a==="one" && b==="ana@example.org" ? {address:null} : null)})})} as unknown as RampDatabase;
  const sign = (email="Ana@example.org",aud="client1",exp="1h") => new SignJWT({email})
    .setProtectedHeader({alg:"RS256"}).setIssuer(issuer).setAudience(aud).setExpirationTime(exp).sign(privateKey);
  const check = (jwt:string,host="one.copby.money") => authorizeClient(host,new Headers({
    "Cf-Access-Jwt-Assertion":jwt,"Cf-Access-Authenticated-User-Email":"ana@example.org"
  }),{db,issuer,keys:async()=>publicKey});
  assert.equal(await check("","stellar.copby.money"),null);
  const valid=await sign();
  for(const token of ["",valid+"x",await sign("other@example.org"),await sign(undefined,"client2"),await sign(undefined,undefined,"-1h")]){
    await assert.rejects(check(token),{code:"PRIVATE_WALLET"});
  }
  await assert.rejects(check(valid,"two.copby.money"),{code:"PRIVATE_WALLET"});
  const member=await check(valid);
  assert.deepEqual(member?.view,{name:"One",email:"ana@example.org",origin:"https://one.copby.money",currencies:["MXN"],receive:false,send:false});
});
