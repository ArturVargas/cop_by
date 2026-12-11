import test from "node:test";
import assert from "node:assert/strict";
import { grossCollection } from "./escrow-terms";
test("gross-up preserves the exact recipient net at protocol rounding boundaries",()=>{
 for(const net of [1n,333n,334n,9970n,10_000_000n,124_999_999n]){
  const result=grossCollection(net);
  assert.equal(result.gross-result.fee,net);
  assert.equal(result.fee,result.gross*30n/10000n);
  assert.ok(result.gross===1n||(result.gross-1n)-(result.gross-1n)*30n/10000n<net);
 }
 assert.throws(()=>grossCollection(0n));assert.throws(()=>grossCollection(-1n));
});
