import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile,writeFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {tmpdir} from "node:os";
const require=createRequire(import.meta.url);
const {Keypair,Asset,Networks,Transaction,TransactionBuilder,Operation,rpc,Horizon,Address,nativeToScVal,xdr,scValToNative}=require("@stellar/stellar-sdk");
const {CavosStellar,StellarAdapter}=require("@cavos/kit/stellar");
const API="https://dev.api.trustlesswork.com",HORIZON="https://horizon-testnet.stellar.org",RPC="https://soroban-testnet.stellar.org";
const apiKey=process.env.TRUSTLESS_WORK_TESTNET_API_KEY;
if(!apiKey)throw Error("Missing TRUSTLESS_WORK_TESTNET_API_KEY; no chain action performed");
if(!process.argv.includes("--execute-testnet"))throw Error("Pass --execute-testnet to run disposable testnet-only transactions");
const stateArgument=process.argv.indexOf("--state");
const path=stateArgument>=0?process.argv[stateArgument+1]:join(tmpdir(),`copby-codi-escrow-${randomUUID()}.json`);
if(!path||!path.startsWith(tmpdir()+"/"))throw Error("Private test state must be under the OS temporary directory");
let state;
if(stateArgument>=0){state=JSON.parse(await readFile(path,"utf8"));assert.equal(state.network,"testnet");}
else{state={id:randomUUID(),network:"testnet",assetKind:"SELF_ISSUED_TEST_USDC_NOT_CIRCLE",startedAt:new Date().toISOString(),secrets:Object.fromEntries(["payer","operator","receiver","platform","resolver","issuer"].map(n=>[n,Keypair.random().secret()])),steps:{},escrows:{}};}
const keys=Object.fromEntries(Object.entries(state.secrets).map(([n,s])=>[n,Keypair.fromSecret(s)]));
const asset=new Asset("USDC",keys.issuer.publicKey()),assetContract=asset.contractId(Networks.TESTNET),server=new rpc.Server(RPC),horizon=new Horizon.Server(HORIZON);
const adapter=new StellarAdapter({network:"stellar-testnet"});
const save=()=>writeFile(path,JSON.stringify(state,null,2),{mode:0o600});
const emit=(step,data={})=>console.log(JSON.stringify({step,...data}));
const clean=s=>String(s).replaceAll(apiKey,"[redacted]").replace(/S[A-Z2-7]{55}/g,"[redacted]").slice(0,600);
async function get(url){const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error(`Public testnet request HTTP ${r.status}`);return r.json();}
async function api(endpoint,body){const r=await fetch(API+endpoint,{method:body===undefined?"GET":"POST",headers:{"x-api-key":apiKey,...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:"error",signal:AbortSignal.timeout(45000)});let b;try{b=await r.json();}catch{throw Error(`Trustless Work non-JSON response HTTP ${r.status}`);}if(!r.ok){const error=new Error(`Trustless Work ${endpoint} HTTP ${r.status}: ${clean(JSON.stringify({message:b.message,details:b.details,error:b.error,status:b.status}))}`);error.httpStatus=r.status;throw error;}return b;}
function wallet(key){
 // SDK seam only: disposable local test key, not Cavos Vault login or sponsorship.
 const w=Object.create(CavosStellar.prototype);Object.assign(w,{address:key.publicKey(),network:"stellar-testnet",adapter,statusValue:"ready",control:{publicAddress:()=>key.publicKey(),signTransaction:async(xdr,passphrase)=>{assert.equal(passphrase,Networks.TESTNET);return key.sign(TransactionBuilder.fromXDR(xdr,passphrase).hash());},signAuthEntry:async(preimage)=>{const {hash}=require("@stellar/stellar-sdk");return key.sign(hash(Buffer.from(preimage)));}}});return w;
}
async function chain(hash){for(let i=0;i<30;i++){const result=await server.getTransaction(hash);if(result.status==="SUCCESS")return result;if(result.status==="FAILED")throw Error(`Canonical testnet transaction failed: ${hash}`);await new Promise(r=>setTimeout(r,1500));}throw Error(`Unknown chain result; reconcile ${hash} before retrying`);}
function validateEscrow(escrow,body,contract){
 assert.equal(BigInt(escrow.amount),10_000_000n);assert.equal(escrow.platform_fee,0);assert.equal(escrow.trustline.address,assetContract);
 const names={approver:"operator",service_provider:"operator",release_signer:"operator",receiver:"receiver",platform:"platform",dispute_resolver:"resolver"};
 for(const [role,name]of Object.entries(names))assert.equal(escrow.roles[role],keys[name].publicKey());
 if(body?.engagementId){assert.equal(escrow.engagement_id,body.engagementId);assert.equal(escrow.title,body.title);assert.equal(escrow.description,body.description);assert.equal(escrow.milestones.length,1);assert.equal(escrow.milestones[0].description,body.milestones[0].description);assert.deepEqual(escrow.flags,{disputed:false,released:false,resolved:false});}
 else{const scenario=Object.entries(state.escrows).find(([,id])=>id===contract)?.[0];assert(scenario);assert.equal(escrow.engagement_id,`copby-test-${state.id}-${scenario}`);}
}
function validateProvider(tx,endpoint,body,contract){
 assert.equal(tx.operations.length,1);const op=tx.operations[0];assert.equal(op.type,"invokeHostFunction");assert.equal(op.source??tx.source,tx.source);
 const call=op.func.invokeContract(),target=Address.fromScAddress(call.contractAddress()).toString(),method=call.functionName().toString(),args=call.args().map(a=>scValToNative(a));
 if(endpoint==="/deployer/single-release"){assert.equal(target,"CDHBR6AFWLSLZGAQSXGYRBUEMZHV4AYHH7EAXVOU5VKOV3P5LSERR37D","Pinned observed testnet factory changed");assert.equal(method,"tw_new_single_release_escrow");assert.equal(args[0],body.signer);assert.equal(args[3],"initialize_escrow");assert.equal(args[4].length,1);validateEscrow(args[4][0],body);return;}
 assert.equal(target,contract);const expected={"/escrow/single-release/fund-escrow":"fund_escrow","/escrow/single-release/change-milestone-status":"change_milestone_status","/escrow/single-release/approve-milestone":"approve_milestone","/escrow/single-release/release-funds":"release_funds","/escrow/single-release/dispute-escrow":"dispute_escrow","/escrow/single-release/resolve-dispute":"resolve_dispute"};assert.equal(method,expected[endpoint]);
 if(method==="fund_escrow"){assert.equal(args[0],body.signer);validateEscrow(args[1],undefined,contract);assert.equal(BigInt(args[2]),10_000_000n);}
 if(method==="change_milestone_status")assert.deepEqual(args,[Number(body.milestoneIndex),body.newStatus,body.newEvidence,body.serviceProvider]);
 if(method==="approve_milestone")assert.deepEqual(args,[Number(body.milestoneIndex),body.approver]);
 if(method==="dispute_escrow")assert.deepEqual(args,[body.signer]);
 if(method==="release_funds"||method==="resolve_dispute")throw Error("Provider treasury and distribution must be explicitly qualified; use direct-contract test only for the isolated token");
}
async function signed(envelopeXdr,key,expected){const original=TransactionBuilder.fromXDR(envelopeXdr,Networks.TESTNET);assert(original instanceof Transaction);assert.equal(original.source,key.publicKey());assert.equal(original.signatures.length,0);if(expected)validateProvider(original,expected.endpoint,expected.body,expected.contract);
 const result=TransactionBuilder.fromXDR(await wallet(key).signXdr(envelopeXdr),Networks.TESTNET);assert.equal(result.hash().toString("hex"),original.hash().toString("hex"));assert(result.signatures.some(s=>key.verify(result.hash(),s.signature())));return result;}
async function classic(name,key,operations){const old=state.steps[name];if(old){if(old.pending){const receipt=await horizon.transactions().transaction(old.hash).call();assert.equal(receipt.successful,true);old.pending=false;old.confirmed=true;await save();}return;}const account=await horizon.loadAccount(key.publicKey());const tx=new TransactionBuilder(account,{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(operations[0]);for(const op of operations.slice(1))tx.addOperation(op);const built=tx.setTimeout(300).build();built.sign(key);const hash=built.hash().toString("hex");state.steps[name]={hash,envelope:built.toXDR(),pending:true};await save();const result=await horizon.submitTransaction(built);assert.equal(result.hash,hash);state.steps[name]={hash,confirmed:true};await save();emit(name,{hash});}
async function soroban(name,key,operation){const old=state.steps[name];if(old){if(!old.confirmed){await chain(old.hash);old.confirmed=true;await save();}return;}const a=await server.getAccount(key.publicKey());const tx=new TransactionBuilder(a,{fee:"10000",networkPassphrase:Networks.TESTNET}).addOperation(operation).setTimeout(300).build();const prepared=await server.prepareTransaction(tx);const envelope=await signed(prepared.toXDR(),key);const hash=envelope.hash().toString("hex");state.steps[name]={hash,envelope:envelope.toXDR(),pending:true};await save();const sent=await server.sendTransaction(envelope);if(sent.status==="ERROR")throw Error(`RPC rejected ${name}`);await chain(hash);state.steps[name]={hash,confirmed:true};await save();emit(name,{hash});}
function deployedId(canonical){const value=canonical.returnValue&&scValToNative(canonical.returnValue);const id=typeof value==="string"?value:Array.isArray(value)&&value.length===1?value[0]:null;assert(typeof id==="string"&&id.startsWith("C"),"Cannot recover deployed contract from canonical return value; keep saved hash and inspect it");return id;}
async function tw(name,endpoint,body,key,contract){
 let old=state.steps[name];if(old?.confirmed&&(endpoint!=="/deployer/single-release"||old.contractId))return old;
 if(old&&!old.hash&&process.argv.includes("--retry-validation")&&(old.rejected||state.lastError?.includes(`${endpoint} HTTP 400`))){state.rejectedRequests??=[];state.rejectedRequests.push({step:name,body:old.requestBody});delete state.steps[name];old=undefined;await save();}
 if(old&&!old.hash&&!old.submitting&&!old.envelope&&old.preparing&&process.argv.includes("--retry-unsigned")){state.rejectedRequests??=[];state.rejectedRequests.push({step:name,body:old.requestBody,reason:"unsigned draft only; no signed envelope or submission existed"});delete state.steps[name];old=undefined;await save();}
 if(old){if(!old.hash)throw Error(`Unknown provider result for ${name}; inspect private state before retrying`);const canonical=await chain(old.hash);if(endpoint==="/deployer/single-release"&&!old.contractId)old.contractId=deployedId(canonical);old.confirmed=true;await save();return old;}
 state.steps[name]={endpoint,requestBody:body,preparing:true};await save();
 let draft;try{draft=await api(endpoint,body);}catch(error){if(error.httpStatus===400){state.steps[name].rejected=true;await save();}throw error;}assert.equal(typeof draft.unsignedTransaction,"string","Provider must return unsignedTransaction");
 const envelope=await signed(draft.unsignedTransaction,key,{endpoint,body,contract}),hash=envelope.hash().toString("hex");state.steps[name]={endpoint,requestBody:body,hash,envelope:envelope.toXDR(),preparing:false,submitting:true};await save();
 const sent=await api("/helper/send-transaction",{signedXdr:envelope.toXDR()});
 if(typeof sent.contractId==="string"){state.steps[name].contractId=sent.contractId;await save();}
 const canonical=await chain(hash);const step={endpoint,requestBody:body,hash,confirmed:true,ledger:canonical.ledger,...(typeof sent.contractId==="string"?{contractId:sent.contractId}:{})};
 state.steps[name]=step;await save();emit(name,step);return step;
}
async function readEscrow(contract){const tx=new TransactionBuilder(await server.getAccount(keys.payer.publicKey()),{fee:"10000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.invokeContractFunction({contract,function:"get_escrow",args:[]})).setTimeout(120).build();const simulation=await server.simulateTransaction(tx);if(!rpc.Api.isSimulationSuccess(simulation))throw Error("Canonical escrow read failed");return scValToNative(simulation.result.retval);}
async function direct(name,contract,key,method,args){assert(process.argv.includes("--direct-contract-test"),"Explicit direct-contract test flag required");assert.equal(state.assetKind,"SELF_ISSUED_TEST_USDC_NOT_CIRCLE");await soroban(name,key,Operation.invokeContractFunction({contract,function:method,args}));}
async function balance(account){const tx=new TransactionBuilder(await server.getAccount(keys.payer.publicKey()),{fee:"10000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.invokeContractFunction({contract:assetContract,function:"balance",args:[Address.fromString(account).toScVal()]})).setTimeout(120).build();const simulation=await server.simulateTransaction(tx);if(!rpc.Api.isSimulationSuccess(simulation))throw Error("Balance simulation failed");return BigInt(scValToNative(simulation.result.retval));}
async function main(){
 await save();emit("scope",{network:"testnet",host:API,stateFile:path,assetKind:state.assetKind,assetIssuer:keys.issuer.publicKey(),assetContract,cavosSdkSeam:true,cavosVaultTested:false,cavosSponsorshipTested:false});
 await api(`/helper/get-escrows-by-signer?signer=${keys.payer.publicKey()}`);emit("authentication",{ok:true});
 for(const [name,key]of Object.entries(keys)){if(state.steps[`account-${name}`])continue;await get(`https://friendbot.stellar.org?addr=${key.publicKey()}`);state.steps[`account-${name}`]={address:key.publicKey()};await save();emit(`account-${name}`,{address:key.publicKey()});}
 for(const name of ["payer","operator","receiver","platform","resolver"]){await classic(`trust-${name}`,keys[name],[Operation.changeTrust({asset})]);}
 // Diagnostic separation: some provider role checks may resolve USDC by symbol.
 // These empty Circle testnet trustlines do not mint or claim Circle funding.
 const circle=new Asset("USDC","GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
 for(const name of ["payer","operator","receiver","platform","resolver"]){await classic(`circle-trust-${name}`,keys[name],[Operation.changeTrust({asset:circle})]);}
 await classic("issue-test-usdc",keys.issuer,[Operation.payment({destination:keys.payer.publicKey(),asset,amount:"5"})]);
 await classic("seed-role-balances",keys.issuer,["operator","receiver","platform","resolver"].map(name=>Operation.payment({destination:keys[name].publicKey(),asset,amount:"0.1"})));
 await soroban("asset-contract",keys.issuer,Operation.createStellarAssetContract({asset}));
 if(state.releaseReceiverBefore===undefined){state.releaseReceiverBefore=(await balance(keys.receiver.publicKey())).toString();await save();}
 const roles={approver:keys.operator.publicKey(),serviceProvider:keys.operator.publicKey(),disputeResolver:keys.resolver.publicKey(),receiver:keys.receiver.publicKey(),platformAddress:keys.platform.publicKey(),releaseSigner:keys.operator.publicKey()};
 for(const scenario of ["release","recovery"]){
  let id=state.escrows[scenario];if(!id){const deployed=await tw(`${scenario}-deploy`,"/deployer/single-release",{signer:keys.payer.publicKey(),engagementId:`copby-test-${state.id}-${scenario}`,title:"COP By isolated testnet probe",description:"Synthetic test-USDC. No merchant bank payment or real value.",roles,amount:1,platformFee:0,milestones:[{description:"Manual bank step simulated for protocol qualification"}],trustline:{address:keys.issuer.publicKey(),symbol:"USDC"}},keys.payer);assert.equal(typeof deployed.contractId,"string","Provider must identify deployed contract");id=state.escrows[scenario]=deployed.contractId;await save();}
  await tw(`${scenario}-fund`,"/escrow/single-release/fund-escrow",{contractId:id,signer:keys.payer.publicKey(),amount:1},keys.payer,id);
  emit(`${scenario}-funded-balance`,{contractId:id,units:(await balance(id)).toString()});
  if(scenario==="release"){
   await tw("release-complete","/escrow/single-release/change-milestone-status",{contractId:id,milestoneIndex:"0",newEvidence:"Synthetic protocol test; not a bank receipt",newStatus:"completed",serviceProvider:keys.operator.publicKey()},keys.operator,id);
   await tw("release-approve","/escrow/single-release/approve-milestone",{contractId:id,milestoneIndex:"0",approver:keys.operator.publicKey()},keys.operator,id);
   if(process.argv.includes("--direct-contract-test")){const current=await readEscrow(id);assert.equal(current.flags.disputed,false);assert.equal(current.milestones[0].approved,true);await direct("release-pay-direct",id,keys.operator,"release_funds",[Address.fromString(keys.operator.publicKey()).toScVal(),Address.fromString(keys.platform.publicKey()).toScVal()]);}
   else await tw("release-pay","/escrow/single-release/release-funds",{contractId:id,releaseSigner:keys.operator.publicKey()},keys.operator,id);
   const units=(await balance(keys.receiver.publicKey()))-BigInt(state.releaseReceiverBefore);assert(units>0n&&units<=10_000_000n);state.releaseReceiverUnits=units.toString();assert.equal(await balance(id),0n);await save();emit("release-verified",{receiverUnits:units.toString(),contractBalance:"0"});
  }else{
   if(process.argv.includes("--direct-contract-test"))await direct("recovery-open-direct",id,keys.operator,"dispute_escrow",[Address.fromString(keys.operator.publicKey()).toScVal()]);
   else await tw("recovery-open","/escrow/single-release/dispute-escrow",{contractId:id,signer:keys.operator.publicKey()},keys.operator,id);
   const before=await balance(keys.payer.publicKey());state.recoveryPayerBefore??=before.toString();await save();
   if(process.argv.includes("--direct-contract-test")){const distributions=xdr.ScVal.scvMap([new xdr.ScMapEntry({key:Address.fromString(keys.payer.publicKey()).toScVal(),val:nativeToScVal(10_000_000n,{type:"i128"})})]);await direct("recovery-return-direct",id,keys.resolver,"resolve_dispute",[Address.fromString(keys.resolver.publicKey()).toScVal(),Address.fromString(keys.platform.publicKey()).toScVal(),distributions]);}
   else await tw("recovery-return","/escrow/single-release/resolve-dispute",{contractId:id,disputeResolver:keys.resolver.publicKey(),distributions:[{address:keys.payer.publicKey(),amount:1}]},keys.resolver,id);
   const after=await balance(keys.payer.publicKey()),returned=after-BigInt(state.recoveryPayerBefore);assert(returned>0n&&returned<=10_000_000n);assert.equal(await balance(id),0n);state.recoveredUnits=returned.toString();await save();emit("recovery-verified",{returnedUnits:returned.toString(),contractBalance:"0"});
  }
 }
 state.completedAt=new Date().toISOString();await save();emit("completed",{releaseContract:state.escrows.release,recoveryContract:state.escrows.recovery,releaseReceiverUnits:state.releaseReceiverUnits,recoveredUnits:state.recoveredUnits,directContractTest:process.argv.includes("--direct-contract-test"),protocolFeeTestCollector:keys.platform.publicKey(),providerReleaseApiQualified:false,circleUsdcQualified:false,cavosVaultTested:false,cavosSponsorshipTested:false});
}
main().catch(async error=>{state.lastError=clean(error.message);await save();emit("blocked",{message:state.lastError,stateFile:path});process.exitCode=1;});
