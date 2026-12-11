import test from "node:test";
import assert from "node:assert/strict";
import { Account, Asset, Networks, Operation, TransactionBuilder, Keypair, Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { probeConfig, validateProbeEnvelope, validateProbeEscrow, probeRoles, PROBE_SAC, verifyProbeSignature, probeAction, verifyProbeRelease, type ProbeRun } from "./escrow-probe";
import { escrowTerms, grossCollection } from "./escrow-terms";

const payer=Keypair.random(), operator=Keypair.random(), treasury=Keypair.random();
const issuer="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const factory="CDHBR6AFWLSLZGAQSXGYRBUEMZHV4AYHH7EAXVOU5VKOV3P5LSERR37D";
const contract="CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47";
const env={NODE_ENV:"development",NEXT_PUBLIC_CAVOS_NETWORK:"testnet",ESCROW_TESTNET_ENABLED:"true",ESCROW_TESTNET_PAYER:payer.publicKey(),ESCROW_TESTNET_OPERATOR:operator.publicKey(),TRUSTLESS_WORK_TESTNET_API_KEY:"private-key",TRUSTLESS_WORK_TESTNET_TREASURY:treasury.publicKey(),ESCROW_TESTNET_WASM_HASH:"a".repeat(64)};
const config=()=>probeConfig(env,"http://localhost:3000");
test("temporary fee recipients require explicit local Testnet configuration and cannot replace an official recipient",()=>{
 const temporary={...env,TRUSTLESS_WORK_TESTNET_TREASURY:"",ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT:payer.publicKey()};
 const value=probeConfig(temporary,"http://localhost:3000");
 assert.equal(value.treasury,payer.publicKey());assert.equal(value.temporaryTreasury,true);
 for(const change of [{NODE_ENV:"production"},{NEXT_PUBLIC_CAVOS_NETWORK:"mainnet"},{ESCROW_TESTNET_ENABLED:"false"},{ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT:"invalid"},{TRUSTLESS_WORK_TESTNET_TREASURY:treasury.publicKey()},{ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT:operator.publicKey()}])assert.throws(()=>probeConfig({...temporary,...change},"http://localhost:3000"));
 assert.throws(()=>probeConfig(temporary,"https://stellar.copby.money"));
 assert.equal(probeConfig(env,"http://localhost:3000").temporaryTreasury,false);
});
const run=():ProbeRun=>({id:"test-run",payer:payer.publicKey(),operator:operator.publicKey(),contractId:contract,version:0,steps:[],createdAt:Date.now()});
test("collection escrow verification binds the QR amount and merchant receiver independently from operator",()=>{
 const r=run(),charge=grossCollection(10_000_000n);
 r.collection={orderId:"collection-a",mode:"USDC",receiver:payer.publicKey(),netUnits:"10000000",grossUnits:String(charge.gross),feeUnits:String(charge.fee)};
 const terms=escrowTerms(r);
 const value={amount:charge.gross,platform_fee:0,trustline:{address:PROBE_SAC},engagement_id:terms.engagementId,title:terms.title,description:terms.description,receiver_memo:0,roles:probeRoles(r),flags:{disputed:false,released:false,resolved:false},milestones:[{description:terms.milestone,approved:false,status:"pending",evidence:""}]};
 validateProbeEscrow(value,r,true);
 assert.throws(()=>validateProbeEscrow({...value,amount:charge.gross-1n},r,true));
 assert.throws(()=>validateProbeEscrow({...value,roles:{...value.roles,receiver:operator.publicKey()}},r,true));
 assert.throws(()=>validateProbeEscrow({...value,engagement_id:"another-QR"},r,true));
});
test("a newly prepared escrow accepts pending and rejects completed, approved or evidenced milestones",()=>{
 const r=run();
 const value={amount:10_000_000n,platform_fee:0,trustline:{address:PROBE_SAC},engagement_id:`copby-wallet-test-${r.id}`,title:"COP By real wallet test",description:"Testnet only. No bank payment.",receiver_memo:0,roles:probeRoles(r),flags:{disputed:false,released:false,resolved:false},milestones:[{description:"Wallet signing qualification; no CoDi payment",approved:false,status:"pending",evidence:""}]};
 validateProbeEscrow(value,r,true);
 for(const change of [{status:"completed"},{status:""},{approved:true},{evidence:"unreviewed evidence"}])assert.throws(()=>validateProbeEscrow({...value,milestones:[{...value.milestones[0],...change}]},r,true));
 for(const flag of ["disputed","released","resolved"])assert.throws(()=>validateProbeEscrow({...value,flags:{...value.flags,[flag]:true}},r,true));
});
function tx(op:ReturnType<typeof Operation.changeTrust>, source=operator.publicKey()) {
 return new TransactionBuilder(new Account(source,"100"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(op).setTimeout(300).build();
}
test("escrow probe cannot be enabled in mainnet, production or a non-local origin",()=>{
 assert.equal(config().operator,operator.publicKey());
 for(const changes of [{NODE_ENV:"production"},{NEXT_PUBLIC_CAVOS_NETWORK:"mainnet"},{ESCROW_TESTNET_ENABLED:"false"},{ESCROW_TESTNET_OPERATOR:payer.publicKey()}])assert.throws(()=>probeConfig({...env,...changes},"http://localhost:3000"));
 for(const origin of ["https://stellar.copby.money","http://localhost.evil:3000","http://127.0.0.1:3000"])assert.throws(()=>probeConfig(env,origin));
});
test("trustline draft binds the Circle issuer, exact limit, network source and one operation",()=>{
 const op=Operation.changeTrust({asset:new Asset("USDC",issuer),limit:"100"});
 const good=tx(op);validateProbeEnvelope(good.toXDR(),"trustline",run(),config());
 assert.throws(()=>validateProbeEnvelope(tx(op,payer.publicKey()).toXDR(),"trustline",run(),config()));
 assert.throws(()=>validateProbeEnvelope(tx(Operation.changeTrust({asset:new Asset("USDC",treasury.publicKey()),limit:"100"})).toXDR(),"trustline",run(),config()));
 assert.throws(()=>validateProbeEnvelope(tx(Operation.payment({destination:payer.publicKey(),asset:Asset.native(),amount:"1"}) as any).toXDR(),"trustline",run(),config()));
});
test("release draft rejects an unqualified fee recipient or unexpected Soroban authorization",()=>{
 const release=(feeAddress:string)=>tx(Operation.invokeContractFunction({contract,function:"release_funds",args:[Address.fromString(operator.publicKey()).toScVal(),Address.fromString(feeAddress).toScVal()]}) as any);
 validateProbeEnvelope(release(treasury.publicKey()).toXDR(),"release",run(),config());
 assert.throws(()=>validateProbeEnvelope(release(payer.publicKey()).toXDR(),"release",run(),config()));
 assert.throws(()=>validateProbeEnvelope(release(treasury.publicKey()).toXDR(),"release",run(),{...config(),treasury:null}));
 assert.throws(()=>validateProbeEnvelope(tx(Operation.invokeContractFunction({contract:factory,function:"release_funds",args:[nativeToScVal(1)]}) as any).toXDR(),"release",run(),config()));
});
test("a signed envelope must preserve the stored hash and satisfy the actual signer threshold",()=>{
 const unsigned=tx(Operation.changeTrust({asset:new Asset("USDC",issuer),limit:"100"}));
 const account={id:operator.publicKey(),thresholds:{low_threshold:1,med_threshold:1,high_threshold:1},signers:[{key:operator.publicKey(),type:"ed25519_public_key",weight:1}]};
 assert.throws(()=>verifyProbeSignature(unsigned.toXDR(),unsigned.toXDR(),account));
 unsigned.sign(operator);verifyProbeSignature(unsigned.toXDR(),unsigned.toXDR(),account);
 const altered=tx(Operation.changeTrust({asset:new Asset("USDC",issuer),limit:"99"}));altered.sign(operator);
 assert.throws(()=>verifyProbeSignature(altered.toXDR(),unsigned.toXDR(),account));
 assert.throws(()=>verifyProbeSignature(unsigned.toXDR(),unsigned.toXDR(),{...account,thresholds:{low_threshold:2,med_threshold:2,high_threshold:2}}));
});
test("medium-threshold signing rejects malformed hints and superfluous signatures",()=>{
 const signed=tx(Operation.changeTrust({asset:new Asset("USDC",issuer),limit:"100"}));signed.sign(operator);
 const account={id:operator.publicKey(),thresholds:{low_threshold:0,med_threshold:1,high_threshold:2},signers:[{key:operator.publicKey(),type:"ed25519_public_key",weight:1}]};
 verifyProbeSignature(signed.toXDR(),signed.toXDR(),account);
 const wrongHint=TransactionBuilder.fromXDR(signed.toXDR(),Networks.TESTNET);wrongHint.signatures[0].hint(Buffer.alloc(4));assert.throws(()=>verifyProbeSignature(wrongHint.toXDR(),signed.toXDR(),account));
 signed.sign(payer);assert.throws(()=>verifyProbeSignature(signed.toXDR(),signed.toXDR(),account));
});
test("probe advances only after canonical confirmations and never repeats an unresolved action",()=>{
 const r=run();r.contractId=null;
 assert.equal(probeAction(r),"trustline");
 r.steps.push({action:"trustline",state:"prepared",unsignedXdr:"x",hash:"a".repeat(64)});assert.equal(probeAction(r),"trustline");
 r.steps[0].state="confirmed";assert.equal(probeAction(r),"deploy");
 r.steps.push({action:"deploy",state:"confirmed",hash:"b".repeat(64)});r.contractId=contract;assert.equal(probeAction(r),"fund");
});
test("source-account authorization cannot add an unrelated invocation tree",()=>{
 const invocation=new xdr.SorobanAuthorizedInvocation({function:xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({contractAddress:Address.fromString(contract).toScAddress(),functionName:"unexpected_method",args:[]})),subInvocations:[]});
 const op=Operation.invokeContractFunction({contract,function:"release_funds",args:[Address.fromString(operator.publicKey()).toScVal(),Address.fromString(treasury.publicKey()).toScVal()],auth:[new xdr.SorobanAuthorizationEntry({credentials:xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),rootInvocation:invocation})]});
 assert.throws(()=>validateProbeEnvelope(tx(op as any).toXDR(),"release",run(),config(),[]));
});
test("release proof checks Circle transfer recipient and exact protocol/net amounts",()=>{
 const transfer=(to:string,units:bigint)=>new xdr.ContractEvent({ext:new xdr.ExtensionPoint(0),contractId:Address.fromString(new Asset("USDC",issuer).contractId(Networks.TESTNET)).toScAddress().contractId(),type:xdr.ContractEventType.contract(),body:new xdr.ContractEventBody(0,new xdr.ContractEventV0({topics:[nativeToScVal("transfer",{type:"symbol"}),Address.fromString(contract).toScVal(),Address.fromString(to).toScVal(),nativeToScVal("USDC:dummy")],data:nativeToScVal(units,{type:"i128"})}))});
 verifyProbeRelease([transfer(operator.publicKey(),9970000n),transfer(treasury.publicKey(),30000n)],run(),config());
 assert.throws(()=>verifyProbeRelease([transfer(payer.publicKey(),9970000n),transfer(treasury.publicKey(),30000n)],run(),config()));
});
