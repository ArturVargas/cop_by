import assert from "node:assert/strict";
import test from "node:test";
import { parseDestinationInput } from "../tucop/destinations";
import { tucopFixture } from "./tucop-fixtures";

const recipient={currency:"BRL",key:"recipient@example.com",ownerName:"Test Recipient"};

test("PIX accepts no document and omits empty document_number from TuCOP requests",async()=>{
 const f=await tucopFixture();
 for(const documentNumber of [undefined,"","   "]){
  const input=parseDestinationInput({...recipient,...(documentNumber===undefined?{}:{documentNumber})});
  assert.equal("documentNumber" in input,false);
  await f.destinations.register("alice",`optional-pix-${f.calls.length}`,input);
  const body=f.calls.filter(c=>c.path==="/direct/destinations"&&c.method==="POST").at(-1)!.body!;
  assert.deepEqual(body,{ownership:"third_party",rail:"pix",pix_key:"recipient@example.com",owner_name:"Test Recipient"});
 }
 // Also protect callers that already hold a typed input and skip the HTTP parser.
 await f.destinations.register("alice","empty-typed-pix",{currency:"BRL",key:recipient.key,ownerName:recipient.ownerName,documentNumber:" "});
 const body=f.calls.filter(c=>c.path==="/direct/destinations"&&c.method==="POST").at(-1)!.body!;
 assert.equal("document_number" in body,false);
});

test("PIX preserves a provided CPF or CNPJ, while rejecting malformed optional documents",async()=>{
 const f=await tucopFixture();
 for(const documentNumber of ["52998224725","11222333000181"]){
  const input=parseDestinationInput({...recipient,documentNumber:` ${documentNumber} `});
  await f.destinations.register("alice",`document-pix-${documentNumber}`,input);
  const body=f.calls.filter(c=>c.path==="/direct/destinations"&&c.method==="POST").at(-1)!.body!;
  assert.equal(body.document_number,documentNumber);
 }
 for(const documentNumber of [null,12345678901,"123","a".repeat(11),"1".repeat(15)])assert.throws(()=>parseDestinationInput({...recipient,documentNumber}));
});

test("PIX still requires a key and the full holder name without a document",()=>{
 for(const invalid of [{...recipient,key:""},{...recipient,ownerName:undefined},{...recipient,ownerName:""},{...recipient,ownerName:"Test"}])assert.throws(()=>parseDestinationInput(invalid));
});
