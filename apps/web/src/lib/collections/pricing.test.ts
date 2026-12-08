import test from "node:test";
import assert from "node:assert/strict";
import * as pricing from "./pricing";
const now=1_796_691_900_000;
const market=(mxn:unknown=20,seconds=now/1000)=>({"usd-coin":{mxn,last_updated_at:seconds}});
test("collection preview preserves 100 MXN net and adds supplied external fees once",()=>{
 const parse=(pricing as any).parseMarketReference,preview=(pricing as any).previewCollection;assert.equal(typeof parse,"function");assert.equal(typeof preview,"function");
 const rate=parse(market(),now),q=preview({mxnAmount:"100.00",rate,feesUsdc:["0.0150452","0.0000001"]},now);
 assert.equal(q.merchantMxn,"100");assert.equal(q.merchantUsdc,"5");assert.equal(q.externalFeesUsdc,"0.0150453");assert.equal(q.totalUsdc,"5.0150453");assert.equal(q.copbyFeeUsdc,"0");assert.equal(q.kind,"reference_only");assert.equal(q.expiresAt,now+60_000);
});
test("USDC conversion rounds up to one stroop without floating-point arithmetic",()=>{
 const parse=(pricing as any).parseMarketReference,preview=(pricing as any).previewCollection;
 const q=preview({mxnAmount:"1",rate:parse(market(3),now),feesUsdc:[]},now);assert.equal(q.merchantUsdc,"0.3333334");assert.equal(q.totalUsdc,q.merchantUsdc);
});
test("market reference rejects stale, future, missing, nonpositive and overprecise rates",()=>{
 const parse=(pricing as any).parseMarketReference;
 for(const v of [market(20,now/1000-121),market(20,now/1000+6),market(0),market(-1),market("20"),market(19.123456789),{},market(Infinity),market(20,1.5)])assert.throws(()=>parse(v,now));
 const rate=parse(market(19.83569149,now/1000-100),now);assert.equal(rate.mxnPerUsdc,"19.83569149");assert.equal(rate.expiresAt,now+20_000);
});
test("expired and forged references cannot produce a preview",()=>{
 const parse=(pricing as any).parseMarketReference,preview=(pricing as any).previewCollection,rate=parse(market(),now);
 assert.throws(()=>preview({mxnAmount:"100",rate,feesUsdc:[]},rate.expiresAt));
 assert.throws(()=>preview({mxnAmount:"100",rate:{...rate,mxnPerUsdc:"0"},feesUsdc:[]},now));
 assert.throws(()=>preview({mxnAmount:"100",rate:{...rate,source:"untrusted"},feesUsdc:[]},now));
 assert.throws(()=>preview({mxnAmount:"100",rate:{...rate,expiresAt:now+999_999},feesUsdc:[]},now));
});
test("invalid amounts, negative fees, excess precision and overflow fail closed",()=>{
 const parse=(pricing as any).parseMarketReference,preview=(pricing as any).previewCollection,rate=parse(market(),now);
 for(const mxnAmount of ["0","-1","1.001","1e2","1,00","9999999999999999999999999999"])assert.throws(()=>preview({mxnAmount,rate,feesUsdc:[]},now));
 for(const feesUsdc of [["-1"],["0.00000001"],Array(33).fill("1"),["922337203685.4775807"]])assert.throws(()=>preview({mxnAmount:"100",rate,feesUsdc},now));
});
