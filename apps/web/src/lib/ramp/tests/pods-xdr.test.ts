import assert from "node:assert/strict";
import test from "node:test";
import { Account, Asset, Keypair, Memo, MuxedAccount, Networks, Operation, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { inspectPodsXdr } from "../providers/pods-xdr";
import * as podsXdr from "../providers/pods-xdr";
import { STELLAR_USDC_MAINNET } from "@/lib/cavos-config";
import type { RampOperation } from "../types";
import { address, muxed, now, otherAddress, podsUnsignedXdr, request } from "./fixtures";
const expiresAt=new Date(now+300000).toISOString();
function input(unsignedXdr=podsUnsignedXdr()) {return {unsignedXdr,originAddress:address,destination:muxed,amount:"15",expiresAt};}
function operation():RampOperation {return {id:"pods-operation",customerId:"alice",provider:"pods",idempotencyKey:"pods-key",requestHash:"hash",request,state:"awaiting_funding",version:1,createdAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString(),acceptedAt:new Date(now).toISOString(),quote:{providerQuoteId:"pods-quote",sourceAmount:"15",destinationAmount:"75",expiresAt,fees:[],funding:inspectPodsXdr(input(),now)}};}
function prepare() {const fn=(podsXdr as any).preparePodsFunding;assert.equal(typeof fn,"function","Pods must prepare the original provider transaction");return fn as typeof podsXdr.preparePodsFunding;}
function custom(operation:ReturnType<typeof Operation.payment>,memo=Memo.id("123456789")) {return new TransactionBuilder(new Account(address,"42"),{fee:"100",networkPassphrase:Networks.PUBLIC}).addOperation(operation).addMemo(memo).setTimebounds(0,(now+300000)/1000).build();}
test("Pods preserves unsigned XDR bytes, memo ID, muxed destination and public transaction hash",()=>{
  const original=podsUnsignedXdr(),funding=inspectPodsXdr(input(original),now);
  assert.equal(funding.unsignedXdr,original);assert.equal(funding.networkFee,"0.00001");assert.equal(funding.sourceAddress,address);
  const tx=TransactionBuilder.fromXDR(funding.unsignedXdr,Networks.PUBLIC) as Transaction;
  assert.equal(tx.memo.type,"id");assert.equal(tx.memo.value,"123456789");assert.equal((tx.operations[0] as any).destination,muxed);assert.equal(tx.sequence,"43");
  const plan=prepare()(operation(),new Account(address,"42"),"15","0.00001","mainnet",now);
  assert.equal(plan.unsignedXdr,original);assert.equal(plan.hash,tx.hash().toString("hex"));assert.equal(plan.submission,"horizon");assert.equal(plan.expiresAt,expiresAt);assert.equal(plan.source,address);
});
test("Pods derives the classic signing source from original M identity without replacing it",()=>{
  const origin=new MuxedAccount(new Account(address,"42"),"987654321").accountId();
  const funding=inspectPodsXdr({...input(),originAddress:origin},now);assert.equal(funding.sourceAddress,address);assert.equal(funding.originAddress,origin);
  const op=operation();op.request={...request,sourceAddress:origin};op.quote!.funding=funding;
  assert.equal(prepare()(op,new Account(address,"42"),"15","1","mainnet",now).source,address);
  assert.throws(()=>inspectPodsXdr({...input(),originAddress:new MuxedAccount(new Account(otherAddress,"42"),"987654321").accountId()},now));
  assert.throws(()=>inspectPodsXdr(input(podsUnsignedXdr({source:origin})),now));
});
test("Pods rejects extra debits, wrong source, asset, amount, memo, signature and fee bump",()=>{
  const native=custom(Operation.payment({destination:muxed,asset:Asset.native(),amount:"15"}));
  const wrongCode=custom(Operation.payment({destination:muxed,asset:new Asset("EURC",STELLAR_USDC_MAINNET.issuer),amount:"15"}));
  const textMemo=custom(Operation.payment({destination:muxed,asset:new Asset("USDC",STELLAR_USDC_MAINNET.issuer),amount:"15"}),Memo.text("123456789") as any);
  const signed=TransactionBuilder.fromXDR(podsUnsignedXdr(),Networks.PUBLIC) as Transaction;signed.sign(Keypair.random());
  const feeBump=TransactionBuilder.buildFeeBumpTransaction(address,"100",TransactionBuilder.fromXDR(podsUnsignedXdr(),Networks.PUBLIC) as Transaction,Networks.PUBLIC);
  for(const unsignedXdr of [podsUnsignedXdr({extraPayment:true}),podsUnsignedXdr({source:otherAddress}),podsUnsignedXdr({operationSource:otherAddress}),podsUnsignedXdr({issuer:otherAddress}),podsUnsignedXdr({amount:"14.9999999"}),podsUnsignedXdr({destination:otherAddress}),native.toXDR(),wrongCode.toXDR(),textMemo.toXDR(),signed.toXDR(),feeBump.toXDR(),"not base64",podsUnsignedXdr()+"AAAA"])
    assert.throws(()=>inspectPodsXdr(input(unsignedXdr),now));
});
test("Pods rejects unavailable time, unsafe fees, nonclassic preconditions and extensions",()=>{
  const envelope=(TransactionBuilder.fromXDR(podsUnsignedXdr(),Networks.PUBLIC) as Transaction).toEnvelope();
  envelope.v1().tx().cond(xdr.Preconditions.precondV2(new xdr.PreconditionsV2({timeBounds:new xdr.TimeBounds({minTime:xdr.Uint64.fromString("0"),maxTime:xdr.Uint64.fromString(String((now+300000)/1000))}),ledgerBounds:null,minSeqNum:null,minSeqAge:xdr.Uint64.fromString("0"),minSeqLedgerGap:0,extraSigners:[]})));
  for(const unsignedXdr of [podsUnsignedXdr({minTime:now/1000+1}),podsUnsignedXdr({maxTime:now/1000}),podsUnsignedXdr({maxTime:(now+301000)/1000}),podsUnsignedXdr({fee:"99"}),podsUnsignedXdr({fee:"1000001"}),envelope.toXDR("base64")])
    assert.throws(()=>inspectPodsXdr(input(unsignedXdr),now));
  assert.throws(()=>inspectPodsXdr({...input(),expiresAt:"invalid"},now));
});
test("Pods preparation checks fresh sequence, exact gross balance and native fee balance",()=>{
  const fn=prepare(),op=operation(),account=new Account(address,"42");
  assert.equal(fn(op,account,"15","0.00001","mainnet",now).unsignedXdr,podsUnsignedXdr());assert.equal(account.sequenceNumber(),"42");
  for(const [account,usdc,native,network,clock] of [[new Account(address,"43"),"15","1","mainnet",now],[new Account(otherAddress,"42"),"15","1","mainnet",now],[new Account(address,"42"),"14.9999999","1","mainnet",now],[new Account(address,"42"),"15","0.0000099","mainnet",now],[new Account(address,"42"),"15","1","testnet",now],[new Account(address,"42"),"15","1","mainnet",now+290000]] as const)
    assert.throws(()=>fn(op,account,usdc,native,network,clock));
  for(const funding of [{...op.quote!.funding,amount:"14"},{...op.quote!.funding,networkFee:"0"},{...op.quote!.funding,sourceAddress:otherAddress},{...op.quote!.funding,assetIssuer:otherAddress}])
    assert.throws(()=>fn({...op,quote:{...op.quote!,funding}},new Account(address,"42"),"15","1","mainnet",now));
  assert.throws(()=>fn({...op,provider:"tucop"},new Account(address,"42"),"15","1","mainnet",now));
});
