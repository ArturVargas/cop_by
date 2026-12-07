import assert from "node:assert/strict";
import test from "node:test";
import { parsePixInput } from "./pix-code";

const avenia="00020126580014br.gov.bcb.pix0136ff439919-4119-405d-838a-6c3e3efd8b555204000053039865802BR5925Avenia Sociedade Prestado6009Sao Paulo622905256537e988c8644b5ea7f0dfb89630406F9";
const fixedAmount="00020126430014br.gov.bcb.pix0121recipient@example.com520400005303986540525.505802BR5914Test Recipient6009Sao Paulo62070503***6304B235";

test("PIX accepts existing plain keys without changing their spelling",()=>{
 for(const key of ["recipient@example.com","000201@example.com","000201customer@example.com","br.gov.bcb.pix@example.com","+5511999999999","52998224725","00020112345678","ff439919-4119-405d-838a-6c3e3efd8b55"]){
  assert.deepEqual(parsePixInput(` ${key} `),{key,code:null,error:null});
 }
});
test("PIX extracts the key and exposes the unverified merchant and reconciliation reference",()=>{
 assert.deepEqual(parsePixInput(avenia),{key:"ff439919-4119-405d-838a-6c3e3efd8b55",code:{merchantName:"Avenia Sociedade Prestado",amount:null,reference:"6537e988c8644b5ea7f0dfb89"},error:null});
});
test("PIX preserves a fixed BRL amount exactly and recognizes the absent reference marker",()=>{
 assert.deepEqual(parsePixInput(fixedAmount),{key:"recipient@example.com",code:{merchantName:"Test Recipient",amount:"25.50",reference:null},error:null});
});
test("PIX rejects corrupted, truncated, oversized or ambiguous codes rather than extracting a payable key",()=>{
 const duplicate="00020126430014br.gov.bcb.pix0121recipient@example.com520400005303986540525.505802BR5914Test Recipient6009Sao Paulo62070503***26390014br.gov.bcb.pix0117other@example.com63045FF0";
 for(const value of [avenia.slice(0,-1)+"0",avenia.slice(0,-8),"000201".repeat(400),duplicate]){
  const result=parsePixInput(value);assert.ok(result.error);assert.equal(result.key,"");assert.equal(result.code,null);
 }
});
test("PIX dynamic payment URLs cannot be mistaken for keys",()=>{
 const result=parsePixInput("00020126410014br.gov.bcb.pix2519example.com/cob/abc520400005303986540525.505802BR5914Test Recipient6009Sao Paulo62070503***6304DE69");
 assert.match(result.error??"",/dinámico/);assert.equal(result.key,"");
});
test("PIX refuses non-BRL codes and unsupported payment conditions",()=>{
 for(const value of [
  "00020126430014br.gov.bcb.pix0121recipient@example.com520400005303840540525.505802BR5914Test Recipient6009Sao Paulo62070503***6304B49E",
  "00020126430014br.gov.bcb.pix0121recipient@example.com520400005303986540525.505802BR5914Test Recipient6009Sao Paulo62070503***550201630478C3",
  "00020126550014br.gov.bcb.pix0121recipient@example.com030812345678520400005303986540525.505802BR5914Test Recipient6009Sao Paulo62070503***63042A00",
 ]){const result=parsePixInput(value);assert.ok(result.error);assert.equal(result.key,"");}
});
