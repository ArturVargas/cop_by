import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const root=fileURLToPath(new URL("../",import.meta.url));
const require=createRequire(join(root,"package.json"));
const {build}=createRequire(require.resolve("wrangler/package.json"))("esbuild");
const temporary=await mkdtemp(join(tmpdir(),"copby-pods-fee-bump-"));
try {
 const output=join(temporary,"probe.cjs");
 await build({stdin:{resolveDir:root,loader:"ts",contents:`
import assert from "node:assert/strict";
import {Account,Asset,FeeBumpTransaction,Keypair,Memo,MuxedAccount,Networks,Operation,Transaction,TransactionBuilder} from "@stellar/stellar-sdk";
import {StellarAdapter} from "@cavos/kit/stellar";
import {submitSponsoredClassic} from "@/lib/send-usdc";
import {inspectPodsXdr,preparePodsFunding} from "@/lib/ramp/providers/pods-xdr";
import {STELLAR_USDC_MAINNET} from "@/lib/cavos-config";
import {RampService} from "@/lib/ramp/service";
import {RampCodec} from "@/lib/ramp/codec";
import {MemoryRepository} from "@/lib/ramp/tests/memory";
async function main(){
 globalThis.fetch=async()=>{throw Error("Offline probe: network requests are disabled");};
 const now=Date.now(),source=Keypair.random(),sponsor=Keypair.random(),receiver=Keypair.random();
 const destination=new MuxedAccount(new Account(receiver.publicKey(),"0"),"123456789").accountId();
 const unsigned=new TransactionBuilder(new Account(source.publicKey(),"42"),{fee:"100",networkPassphrase:Networks.PUBLIC}).addMemo(Memo.id("123456789")).addOperation(Operation.payment({destination,asset:new Asset("USDC",STELLAR_USDC_MAINNET.issuer),amount:"0.1"})).setTimeout(120).build();
 const expiresAt=new Date(now+120000).toISOString(),funding=inspectPodsXdr({unsignedXdr:unsigned.toXDR(),originAddress:source.publicKey(),destination,amount:"0.1",expiresAt},now);
 const operation:any={id:"probe",customerId:"probe",provider:"pods",idempotencyKey:"probe-fee-bump",requestHash:"probe",request:{provider:"pods",network:"mainnet",sourceAddress:source.publicKey(),amount:"0.1",pixKey:"fixture@example.invalid",thirdParty:false,kycUserId:"550e8400-e29b-41d4-a716-446655440000"},state:"awaiting_funding",version:1,acceptedAt:new Date(now).toISOString(),createdAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString(),quote:{providerQuoteId:"probe-only",sourceAmount:"0.1",destinationAmount:"0.5",expiresAt,fees:[],funding}};
 let prepareWithZeroXlm="accepted";
 try{preparePodsFunding(operation,new Account(source.publicKey(),"42"),"1","0","mainnet",now);}catch(error){prepareWithZeroXlm=error.code??"unexpected_error";}
 const plan=preparePodsFunding(operation,new Account(source.publicKey(),"42"),"1","1","mainnet",now);
 const signed=TransactionBuilder.fromXDR(plan.unsignedXdr,Networks.PUBLIC) as Transaction;signed.sign(source);
 const signedXdr=signed.toXDR(),adapter=new StellarAdapter({network:"stellar-mainnet"});let relayCalls=0,outerHash="";
 const wallet:any={chain:"stellar",address:source.publicKey(),adapter,relayer:{getSource:async()=>sponsor.publicKey(),submit:async(kind:string,envelope:string)=>{
  relayCalls++;assert.equal(kind,"fee-bump");
  const bump=TransactionBuilder.fromXDR(envelope,Networks.PUBLIC);assert(bump instanceof FeeBumpTransaction);
  assert.equal(bump.innerTransaction.toXDR(),signedXdr,"Cavos changed the inner signed envelope");
  assert.equal(bump.feeSource,sponsor.publicKey());assert.equal(bump.innerTransaction.hash().toString("hex"),plan.hash);
  assert.equal(bump.innerTransaction.memo.value,"123456789");assert.equal(bump.innerTransaction.operations[0].destination,destination);
  bump.sign(sponsor);assert(sponsor.verify(bump.hash(),bump.signatures[0].signature()));
  outerHash=bump.hash().toString("hex");assert.notEqual(outerHash,plan.hash);return outerHash;
 }}};
 assert.equal(await submitSponsoredClassic(wallet,signed),outerHash);assert.equal(relayCalls,1);
 const repository=new MemoryRepository();operation.fundingAttempt={...plan,reviewRevision:"probe"};await repository.reserve(operation);
 const service=new RampService(repository,()=>{throw Error("This offline probe must never call a provider");},new RampCodec(Buffer.alloc(32,7).toString("base64")),()=>now);
 let reportOuterHash="accepted";try{await service.reportFunding("probe","probe",outerHash);}catch(error){reportOuterHash=error.code??"unexpected_error";}
 const result=await service.reportFunding("probe","probe",plan.hash);assert.equal(result.reportedTxHash,plan.hash);
 console.log(JSON.stringify({mode:"OFFLINE_ONLY",actualCavosSdkAdapter:true,innerEnvelopeUnchanged:true,memoAndMuxedDestinationPreserved:true,sponsorSignatureValid:true,innerHash:plan.hash,outerHash,prepareWithZeroXlm,reportOuterHash,reportInnerHash:"accepted",livePaymentTested:false}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
`},outfile:output,bundle:true,platform:"node",packages:"external",alias:{"@":join(root,"src")}});
 execFileSync(process.execPath,[output],{stdio:"inherit",env:{...process.env,NODE_PATH:join(root,"node_modules")}});
} finally {await rm(temporary,{recursive:true,force:true});}
