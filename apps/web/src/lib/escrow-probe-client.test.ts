import test from "node:test";
import assert from "node:assert/strict";
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, FeeBumpTransaction, SorobanDataBuilder } from "@stellar/stellar-sdk";
import { signCavosProbe, relayCavosProbe, connectProbeFreighter, signFreighterProbe } from "./escrow-probe-client";
const key=Keypair.random(),other=Keypair.random();
function draft(){return new TransactionBuilder(new Account(key.publicKey(),"2"),{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:new Asset("USDC",other.publicKey()),limit:"10"})).setTimeout(300).build();}
test("Cavos signing is separate from submission and an account change blocks its result",async()=>{
 const tx=draft();let relayed=0,active=true;
 const wallet={chain:"stellar",network:"stellar-testnet",address:key.publicKey(),signXdr:async(xdr:string)=>{const value=TransactionBuilder.fromXDR(xdr,Networks.TESTNET);value.sign(key);return value.toXDR();},adapter:{wrapFeeBump:()=>({toXDR:()=>"bump"})},relayer:{getSource:async()=>other.publicKey(),submit:async(kind:string)=>{assert.equal(kind,"soroban");relayed++;return "a".repeat(64);}}};
 const guard=()=>{if(!active)throw Error("account changed");};
 const signed=await signCavosProbe(wallet,tx.toXDR(),key.publicKey(),guard);assert.equal(relayed,0);
 await relayCavosProbe(wallet,signed,key.publicKey(),guard);assert.equal(relayed,1);
 active=false;await assert.rejects(signCavosProbe(wallet,tx.toXDR(),key.publicKey(),guard));assert.equal(relayed,1);
 await assert.rejects(signCavosProbe({...wallet,network:"stellar-mainnet"},tx.toXDR(),key.publicKey(),()=>{}));
});
test("Freighter requires the selected Testnet account before signing and returns the same envelope",async()=>{
 const tx=draft();let signed=0;
 const api={requestAccess:async()=>({address:key.publicKey()}),getAddress:async()=>({address:key.publicKey()}),getNetworkDetails:async()=>({networkPassphrase:Networks.TESTNET}),signTransaction:async(xdr:string,opts:any)=>{assert.equal(opts.address,key.publicKey());assert.equal(opts.networkPassphrase,Networks.TESTNET);signed++;const value=TransactionBuilder.fromXDR(xdr,Networks.TESTNET);value.sign(key);return {signedTxXdr:value.toXDR(),signerAddress:key.publicKey()};}};
 assert.equal(await connectProbeFreighter(api,key.publicKey()),key.publicKey());
 await signFreighterProbe(api,tx.toXDR(),key.publicKey(),()=>{});assert.equal(signed,1);
 await assert.rejects(signFreighterProbe({...api,getNetworkDetails:async()=>({networkPassphrase:Networks.PUBLIC})},tx.toXDR(),key.publicKey(),()=>{}));assert.equal(signed,1);
 await assert.rejects(signFreighterProbe({...api,getAddress:async()=>({address:other.publicKey()})},tx.toXDR(),key.publicKey(),()=>{}));assert.equal(signed,1);
});
test("Cavos fee bump preserves the inner Soroban envelope when inclusion fee exceeds 100 stroops",async()=>{
 const data=new SorobanDataBuilder().setResourceFee("50000").build();
 const inner=new TransactionBuilder(new Account(key.publicKey(),"2"),{fee:"1000",networkPassphrase:Networks.TESTNET,sorobanData:data}).addOperation(Operation.invokeContractFunction({contract:"CBZGKFKOXSO4NZSQUYOKXCQVX2GZ3V33LZUOSE22B2BLMURUQINWKD47",function:"fund_escrow",args:[]})).setTimeout(300).build();inner.sign(key);
 const wallet={chain:"stellar",network:"stellar-testnet",address:key.publicKey(),signXdr:async(xdr:string)=>xdr,relayer:{getSource:async()=>other.publicKey(),submit:async(kind:string,xdr:string)=>{assert.equal(kind,"soroban");const bumped=TransactionBuilder.fromXDR(xdr,Networks.TESTNET);assert.ok(bumped instanceof FeeBumpTransaction);assert.equal(bumped.innerTransaction.hash().toString("hex"),inner.hash().toString("hex"));assert.equal(bumped.fee,"52000");return "b".repeat(64);}}};
 await relayCavosProbe(wallet,inner.toXDR(),key.publicKey(),()=>{});
});
