import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
const require=createRequire(import.meta.url),root=resolve(import.meta.dirname,"..");
const {buildSync}=createRequire(require.resolve("wrangler/package.json"))("esbuild"),{getPlatformProxy}=require("wrangler");
const directory=mkdtempSync(join(tmpdir(),"copby-ramp-d1-"));symlinkSync(join(root,"node_modules"),join(directory,"node_modules"),"dir");
const config=join(directory,"wrangler.json");
writeFileSync(config,JSON.stringify({name:"copby-ramp-d1-test",compatibility_date:"2026-11-25",d1_databases:[{binding:"RAMP_DB",database_name:"copby-ramp-test",database_id:"00000000-0000-0000-0000-000000000001"}]}));
let proxy;
try {
  proxy=await getPlatformProxy({configPath:config,persist:false});const db=proxy.env.RAMP_DB;
  for(const name of ["0001_ramp.sql","0002_kyc.sql","0003_tucop_destinations.sql","0004_wallet_challenges.sql","0005_spei_budget.sql"])for(const sql of readFileSync(join(root,"migrations/d1",name),"utf8").split("-- statement-breakpoint").filter(v=>v.trim())) await db.prepare(sql).run();
  buildSync({entryPoints:[join(root,"src/lib/ramp/repository.ts"),join(root,"src/lib/ramp/codec.ts"),join(root,"src/lib/ramp/service.ts"),join(root,"src/lib/ramp/providers/mock.ts"),join(root,"src/lib/ramp/kyc-repository.ts"),join(root,"src/lib/ramp/tucop/destination-store.ts"),join(root,"src/lib/ramp/wallet-session.ts")],outdir:directory,outbase:join(root,"src/lib/ramp"),bundle:true,platform:"node",format:"cjs",packages:"external",alias:{"@":join(root,"src")},logLevel:"silent"});
  const {D1RampRepository}=require(join(directory,"repository.js")),{RampCodec}=require(join(directory,"codec.js")),{RampService}=require(join(directory,"service.js")),{MockRampProvider}=require(join(directory,"providers/mock.js"));
  const codec=new RampCodec(Buffer.alloc(32,9).toString("base64")),repo=new D1RampRepository(db,codec),provider=new MockRampProvider(),service=new RampService(repo,()=>provider,codec);
  const request={provider:"mock",network:"testnet",sourceAddress:"GANTUVPE7JSXMMZHEOHWAWBJY5BIKDW2KYYI2ELBWBRC2TL7THMT6Z5I",amount:"15",pixKey:"private'key@example.com",thirdParty:true,kycUserId:"11111111-1111-4111-8111-111111111111"};
  const operations=await Promise.all(Array.from({length:8},()=>service.create("alice","d1-test-key",request)));assert.equal(new Set(operations.map(v=>v.id)).size,1);
  const operation=await service.get("alice",operations[0].id);assert.equal(operation.state,"quoted");assert.equal(await repo.get("bob",operation.id),null);
  const a=await repo.get("alice",operation.id),b=await repo.get("alice",operation.id);a.version++;b.version++;a.state="awaiting_funding";a.fundingAttempt={unsignedXdr:"serialized-funding-envelope",hash:"f".repeat(64),expiresAt:new Date(Date.now()+120000).toISOString(),reviewRevision:"e".repeat(64),source:request.sourceAddress,network:"testnet"};b.state="failed";
  const saves=await Promise.all([repo.save(a,a.version-1),repo.save(b,b.version-1)]);assert.equal(saves.filter(Boolean).length,1);
  const encrypted=await db.prepare("SELECT encrypted_data FROM ramp_operations").first();assert.ok(!encrypted.encrypted_data.includes(request.pixKey));assert.ok(!encrypted.encrypted_data.includes("serialized-funding-envelope"));assert.equal((await repo.byKey("alice","d1-test-key")).id,operation.id);assert.equal(await repo.byKey("bob","d1-test-key"),null);
  const audit=await db.prepare("SELECT COUNT(*) AS total FROM ramp_operation_events").first();assert.equal(audit.total,3);
  const event={id:"event-1",digest:"a".repeat(64),actionId:operation.quote.providerActionId,relevant:true};assert.equal(await repo.inbox("mock",event),true);assert.equal(await repo.inbox("mock",event),false);assert.equal((await repo.pendingEvents(10)).length,1);await assert.rejects(()=>repo.inbox("mock",{...event,digest:"b".repeat(64)}));
  assert.equal((await repo.byAction("mock",event.actionId)).id,operation.id);await repo.completeEvent("mock",event.id);assert.equal((await repo.pendingEvents(10)).length,0);
  await repo.inbox("tucop",{...event,id:"orphan",actionId:"unlinked"});
  await repo.inbox("tucop",{...event,id:"early",actionId:"not-yet-linked"});
  await db.prepare("UPDATE ramp_webhook_events SET received_at='2020-01-01T00:00:00Z' WHERE event_id='orphan'").run();
  await repo.inbox("mock",{...event,id:"matched"});
  assert.equal((await repo.pendingEvents(1))[0].event.id,"matched");
  assert.equal((await db.prepare("SELECT processed FROM ramp_webhook_events WHERE event_id='orphan'").first()).processed,1);
  assert.equal((await db.prepare("SELECT processed FROM ramp_webhook_events WHERE event_id='early'").first()).processed,0);
  await repo.completeEvent("mock","matched");
  const second=await service.create("alice","d1-other-key",{...request,pixKey:"other@example.com"});const first=await repo.candidates(1),next=await repo.candidates(1);assert.notEqual(first[0].id,next[0].id);
  const lookups=[];provider.getStatus=async(_request,quote)=>{lookups.push(quote.providerQuoteId);if(quote.providerQuoteId===operation.quote.providerQuoteId)throw new Error("Provider unavailable");return {state:"processing",observedAt:Date.now()};};
  await service.reconcileBatch(1);await service.reconcileBatch(1);assert.equal(new Set(lookups).size,2);assert.equal((await repo.get("alice",second.id)).state,"processing");
  const {D1KycRepository}=require(join(directory,"kyc-repository.js"));const kyc=new D1KycRepository(db);
  const binding={customerId:"alice",identityHash:"identity-hash",walletHash:"wallet-hash",requestHash:"request-hash",encryptedWallet:codec.encrypt({walletAddress:request.sourceAddress},"alice","pods-kyc-wallet-v1"),providerProfileId:null};
  await kyc.reserve(binding);await kyc.attach("alice","550e8400-e29b-41d4-a716-446655440000");assert.equal((await kyc.get("alice")).providerProfileId,"550e8400-e29b-41d4-a716-446655440000");assert.equal(await kyc.get("bob"),null);
  await assert.rejects(()=>kyc.reserve({...binding,customerId:"bob"}));await assert.rejects(()=>kyc.attach("alice","550e8400-e29b-41d4-a716-446655440001"));
  await kyc.reserve({...binding,customerId:"bob",identityHash:"other-identity",walletHash:"other-wallet"});await assert.rejects(()=>kyc.attach("bob","550e8400-e29b-41d4-a716-446655440000"));
  const {D1DestinationStore}=require(join(directory,"tucop/destination-store.js"));const destinationStore=new D1DestinationStore(db,codec);
  const destination={externalId:"dst_"+"0".repeat(26),currency:"BRL",status:"verified",active:true,confirmedAt:new Date().toISOString(),holder:{name:"Encrypted Test Recipient",bank:"Synthetic Bank",documentLast4:"0000"}};
  const aliceDestination=await destinationStore.put("alice",destination),bobDestination=await destinationStore.put("bob",destination);assert.notEqual(aliceDestination.id,bobDestination.id);assert.equal(await destinationStore.get("bob",aliceDestination.id),null);
  const stale=structuredClone(aliceDestination);aliceDestination.version++;aliceDestination.confirmedHash="a".repeat(64);assert.equal(await destinationStore.save(aliceDestination,0),true);stale.version++;assert.equal(await destinationStore.save(stale,0),false);assert.equal((await destinationStore.get("bob",bobDestination.id)).confirmedHash,null);
  const encryptedDestination=await db.prepare("SELECT encrypted_data FROM ramp_tucop_destinations WHERE id=?1").bind(aliceDestination.id).first();assert.ok(!encryptedDestination.encrypted_data.includes(destination.holder.name));
  const {D1ChallengeStore}=require(join(directory,"wallet-session.js"));const challenges=new D1ChallengeStore(db,codec);const stamp=Date.now();
  const challenge={id:"challenge-one",address:request.sourceAddress,message:"Private wallet auth message",expiresAt:stamp+300000};
  assert.equal(await challenges.put(challenge),true);assert.equal(await challenges.put({...challenge,id:"too-soon"}),false);assert.equal((await challenges.get(challenge.id)).message,challenge.message);
  const consumed=await Promise.all([challenges.consume(challenge.id,stamp),challenges.consume(challenge.id,stamp)]);assert.equal(consumed.filter(Boolean).length,1);
  const expired={...challenge,id:"expired",expiresAt:stamp-1};assert.equal(await challenges.put(expired),true);assert.equal(await challenges.consume(expired.id,stamp),false);
  const bankRecord={...structuredClone(operation),id:"dddddddd-dddd-4ddd-8ddd-dddddddddddd",customerId:"bank-owner",provider:"tucop",state:"quoting",version:0,quote:undefined,fundingAttempt:undefined,idempotencyKey:"bank-history-key"};
  bankRecord.request={provider:"tucop",network:"testnet",sourceAddress:request.sourceAddress,amount:"4000",currency:"COP",destinationId:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",returnMemo:"test"};
  await repo.reserve(bankRecord);assert.equal((await repo.history("bank-owner"))[0].id,bankRecord.id);assert.equal((await repo.history("other-owner")).length,0);assert.equal((await repo.history("alice")).length,0);
  // The same real workerd database exercises the authoritative first-XDR budget guard.
  const budgetOwner="wallet_testnet_synthetic",budgetTime=Date.now(),budgetMonth=new Date(budgetTime).toISOString().slice(0,7);
  const {quoteRevision}=require(join(directory,"service.js"));
  const budgetOperation=(amount,state="awaiting_funding",customer=budgetOwner,acceptedAt=new Date(budgetTime).toISOString())=>{
    const id=randomUUID();return {id,customerId:customer,provider:"tucop",idempotencyKey:id,requestHash:id,state,version:0,
      request:{provider:"tucop",network:"testnet",sourceAddress:request.sourceAddress,amount,currency:"MXN",destinationId:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",returnMemo:"synthetic"},
      createdAt:new Date(budgetTime).toISOString(),updatedAt:new Date(budgetTime).toISOString(),acceptedAt,
      quote:{providerQuoteId:id,expiresAt:new Date(budgetTime+120000).toISOString(),sourceAmount:"5",destinationAmount:amount,destinationCurrency:"MXN",fees:[],funding:{kind:"simulation"}}};
  };
  const seedBudget=async(op)=>{await repo.reserve({...op,state:"quoting",quote:undefined,acceptedAt:undefined,fundingAttempt:undefined});op.version++;assert.equal(await repo.save(op,0),true);return op;};
  const budgetPlan=(op)=>({unsignedXdr:"private-synthetic-xdr-"+op.id,hash:op.id.replaceAll("-","").padEnd(64,"0"),expiresAt:new Date(budgetTime+60000).toISOString(),reviewRevision:quoteRevision(op.quote),source:op.request.sourceAddress,network:op.request.network});
  const reserveBudget=(op)=>service.reserveFunding(op.customerId,op.id,quoteRevision(op.quote),budgetPlan);
  const draft=await seedBudget(budgetOperation("35000","quoted"));delete draft.acceptedAt;draft.version++;await repo.save(draft,draft.version-1);
  assert.deepEqual(await repo.speiQuota(budgetOwner,budgetTime),{month:budgetMonth,limit:"35000",used:"0",reserved:"0",remaining:"35000"});
  const race=await Promise.all([seedBudget(budgetOperation("20000")),seedBudget(budgetOperation("20000"))]);
  const raced=await Promise.allSettled(race.map(reserveBudget));assert.equal(raced.filter(v=>v.status==="fulfilled").length,1);
  const rejected=raced.find(v=>v.status==="rejected");assert.equal(rejected.reason.code,"SPEI_MONTHLY_LIMIT");assert.equal(rejected.reason.status,422);assert.match(rejected.reason.message,/15000/);
  const held=await repo.get(budgetOwner,race[raced.findIndex(v=>v.status==="fulfilled")].id);
  const replayed=await Promise.all([reserveBudget(held),reserveBudget(held)]);assert.equal(replayed[0].hash,held.fundingAttempt.hash);assert.equal(replayed[1].hash,held.fundingAttempt.hash);
  const staleBudget=structuredClone(held);staleBudget.version++;assert.equal(await repo.save(staleBudget,held.version-1),false);
  const cents=await seedBudget(budgetOperation("14999.99"));await reserveBudget(cents);const lastCent=await seedBudget(budgetOperation("0.01"));await reserveBudget(lastCent);
  assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).reserved,"35000");
  const overflow=await seedBudget(budgetOperation("0.01"));await assert.rejects(()=>reserveBudget(overflow),e=>e.code==="SPEI_MONTHLY_LIMIT"&&e.status===422);assert.equal((await repo.get(budgetOwner,overflow.id)).fundingAttempt,undefined);
  const metadata=await db.prepare("SELECT mxn_cents,mxn_month,mxn_reserved,typeof(mxn_cents) AS storage,encrypted_data FROM ramp_operations WHERE id=?1").bind(cents.id).first();
  assert.equal(metadata.mxn_cents,1499999);assert.equal(metadata.mxn_month,budgetMonth);assert.equal(metadata.mxn_reserved,1);assert.equal(metadata.storage,"integer");assert.ok(!metadata.encrypted_data.includes("private-synthetic-xdr"));
  held.state="needs_attention";held.version++;await repo.save(held,held.version-1);assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).reserved,"35000");
  held.state="processing";held.version++;await repo.save(held,held.version-1);assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).used,"20000");assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).reserved,"15000");
  held.state="paid";held.version++;await repo.save(held,held.version-1);assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).used,"20000");
  held.state="refunded";held.version++;await repo.save(held,held.version-1);assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).remaining,"20000");
  for(const terminal of ["failed","expired"]){const terminalOp=await seedBudget(budgetOperation("1"));await reserveBudget(terminalOp);const latest=await repo.get(budgetOwner,terminalOp.id);latest.state=terminal;latest.version++;await repo.save(latest,latest.version-1);assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).remaining,"20000");}
  const mainnetOwner="wallet_mainnet_synthetic";await seedBudget(budgetOperation("35000","paid",mainnetOwner));assert.equal((await repo.speiQuota(mainnetOwner,budgetTime)).used,"35000");assert.equal((await repo.speiQuota("another-owner",budgetTime)).remaining,"35000");
  const date=new Date(budgetTime),previousMonth=Date.UTC(date.getUTCFullYear(),date.getUTCMonth()-1,1);
  await seedBudget(budgetOperation("35000","paid",budgetOwner,new Date(previousMonth).toISOString()));assert.equal((await repo.speiQuota(budgetOwner,previousMonth)).used,"35000");assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).used,"0");
  // Late canonical observations can exceed policy; they must still be recorded truthfully.
  const late=await seedBudget(budgetOperation("35000","failed"));late.state="paid";late.version++;assert.equal(await repo.save(late,late.version-1),true);assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).used,"35000");assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).remaining,"0");
  held.state="paid";held.version++;assert.equal(await repo.save(held,held.version-1),true);assert.equal((await repo.speiQuota(budgetOwner,budgetTime)).used,"55000");
  const exact=await seedBudget(budgetOperation("90071992547409.93","paid","exact-cents-owner"));
  const integer=await db.prepare("SELECT CAST(mxn_cents AS TEXT) AS cents,typeof(mxn_cents) AS storage FROM ramp_operations WHERE id=?1").bind(exact.id).first();assert.equal(integer.cents,"9007199254740993");assert.equal(integer.storage,"integer");assert.equal((await repo.speiQuota("exact-cents-owner",budgetTime)).used,"90071992547409.93");
  console.log("D1 workerd integration passed: encrypted persistence, owner isolation, concurrent idempotency/CAS, atomic audit, webhook dedupe, fair polling, and exact SPEI monthly quota/atomic funding reservation.");
} finally {if(proxy)await proxy.dispose();rmSync(directory,{recursive:true,force:true});}
