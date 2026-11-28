import assert from "node:assert/strict";
import test from "node:test";
import {Account,Asset,BASE_FEE,Keypair,Networks,Operation,TransactionBuilder} from "@stellar/stellar-sdk";
import * as submit from "./submit-ramp-funding";
import { CAVOS_NETWORK,getStellarUsdc } from "./cavos-config";
const key=Keypair.random(),passphrase=CAVOS_NETWORK==="mainnet"?Networks.PUBLIC:Networks.TESTNET;
test("Cavos signs the reserved inner transaction; relay failure never creates a second transaction",async()=>{
 const fn=(submit as any).submitRampFunding;assert.equal(typeof fn,"function","reserved signing must exist");
 const tx=new TransactionBuilder(new Account(key.publicKey(),"10"),{fee:BASE_FEE,networkPassphrase:passphrase}).addOperation(Operation.payment({destination:key.publicKey(),asset:new Asset("USDC",getStellarUsdc().issuer),amount:"1.0000001"})).setTimeout(120).build();
 const plan={unsignedXdr:tx.toXDR(),hash:tx.hash().toString("hex"),source:key.publicKey(),network:CAVOS_NETWORK,expiresAt:new Date(Date.now()+100000).toISOString(),reviewRevision:"review"};let calls=0;
 const wallet={chain:"stellar",address:key.publicKey(),invokeContract:async()=>{throw new Error("must not use SAC");},signXdr:async(xdr:string)=>{const inner=TransactionBuilder.fromXDR(xdr,passphrase) as any;inner.sign(key);return inner.toXDR();},adapter:{wrapFeeBump:(inner:any)=>{assert.equal(inner.hash().toString("hex"),plan.hash);return {toXDR:()=>"fee-bump"};}},relayer:{getSource:async()=>key.publicKey(),submit:async()=>{calls++;throw new Error("unknown relay outcome");}}};
 await assert.rejects(()=>fn(wallet,plan),/unknown relay/);await assert.rejects(()=>fn(wallet,plan),/unknown relay/);assert.equal(calls,2);
 let active=true;wallet.signXdr=async(xdr:string)=>{const inner=TransactionBuilder.fromXDR(xdr,passphrase) as any;inner.sign(key);active=false;return inner.toXDR();};
 await assert.rejects(()=>fn(wallet,plan,()=>{if(!active)throw Error("account switched");}),/account switched/);assert.equal(calls,2);
 wallet.signXdr=async()=>{const other=new TransactionBuilder(new Account(key.publicKey(),"11"),{fee:BASE_FEE,networkPassphrase:passphrase}).addOperation(Operation.payment({destination:key.publicKey(),asset:Asset.native(),amount:"2"})).setTimeout(120).build();other.sign(key);return other.toXDR();};
 await assert.rejects(()=>fn(wallet,plan));assert.equal(calls,2);
});
