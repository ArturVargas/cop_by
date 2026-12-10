import test from "node:test";
import assert from "node:assert/strict";
import { CollectionClient, readCollectionIntent, saveCollectionIntent, clearCollectionIntent } from "./collection-client";
const address="GANTUVPE7JSXMMZHEOHWAWBJY5BIKDW2KYYI2ELBWBRC2TL7THMT6Z5I";
const input={mxnAmount:"100.00",concept:"Café",merchantVersion:0,expiresInMinutes:15};
const key="11111111-1111-4111-8111-111111111111";

test("collection resolution posts only a bounded exact QR payload with the scoped session",async()=>{
  const original=global.fetch;const payload="copby:collection:80ff7472-4d9e-4693-a6a4-abd41bc923af";let resolutions=0;
  global.fetch=async(url,init)=>{
    if(String(url).endsWith("/session"))return Response.json({address,network:"testnet",csrf:"collection-csrf",expiresAt:Date.now()+900000});
    assert.equal(String(url),"/api/collections/resolve");assert.equal(init?.method,"POST");
    assert.equal(new Headers(init?.headers).get("x-collections-csrf"),"collection-csrf");
    assert.deepEqual(JSON.parse(String(init?.body)),{payload});resolutions++;
    return Response.json({id:"80ff7472-4d9e-4693-a6a4-abd41bc923af",fundingEnabled:false});
  };
  try{
    const client=new CollectionClient();await client.restore(address,"testnet");
    assert.equal((await client.resolve(payload)).fundingEnabled,false);
    for(const value of [""," ","x".repeat(8193),"é".repeat(4097)])await assert.rejects(()=>client.resolve(value),{code:"INVALID_COLLECTION_QR"});
    assert.equal(resolutions,1);client.dispose();
  }finally{global.fetch=original;}
});

test("collection access never signs on restore and reuses its own scoped session with CSRF",async()=>{
  const original=global.fetch;let signedIn=false,proofs=0,created=0;
  global.fetch=async(url,init)=>{
    assert.equal(init?.credentials,"same-origin");const path=String(url),headers=new Headers(init?.headers);
    if(path.endsWith("/session")&&init?.method==="GET")return signedIn?Response.json({address,network:"testnet",csrf:"collection-csrf",expiresAt:Date.now()+900000}):Response.json({error:{code:"UNAUTHORIZED",message:"Confirma acceso"}},{status:401});
    if(path.endsWith("/challenge"))return Response.json({id:"challenge",message:"Collection access proof"});
    if(path.endsWith("/session")){signedIn=true;return Response.json({address,network:"testnet",csrf:"collection-csrf",expiresAt:Date.now()+900000});}
    assert.equal(headers.get("x-collections-csrf"),"collection-csrf");
    if(path.endsWith("/merchant"))return Response.json({name:"My merchant"});
    assert.equal(path,"/api/collections/orders");assert.equal(headers.get("idempotency-key"),key);created++;
    return Response.json({id:"saved-order"});
  };
  try{
    const client=new CollectionClient();
    assert.equal(await client.restore(address,"testnet"),false);assert.equal(proofs,0);
    const wallet={address,signMessage:async(message:string)=>{assert.equal(message,"Collection access proof");proofs++;return {curve:"ed25519",publicKey:address,signature:new Uint8Array(64)};}};
    await client.authenticate(wallet,"testnet",()=>undefined);
    await client.authenticate(wallet,"testnet",()=>undefined);
    assert.equal(proofs,1);
    await client.merchant();
    await client.createOrder(input,key);assert.equal(created,1);
    client.dispose();
  }finally{global.fetch=original;}
});

test("wrong-wallet sessions and unmounted authentication cannot authorize collection mutations",async()=>{
  const original=global.fetch;let signatures=0,valid=true;
  global.fetch=async(url,init)=>String(url).endsWith("/challenge")?Response.json({id:"challenge",message:"proof"}):Response.json({address:"different-account",network:"testnet",csrf:"wrong",expiresAt:Date.now()+900000});
  try{
    const client=new CollectionClient();assert.equal(await client.restore(address,"testnet"),false);
    await assert.rejects(()=>client.authenticate({address,signMessage:async()=>{signatures++;return {curve:"ed25519",publicKey:address,signature:new Uint8Array(64)};}},"testnet",()=>{if(!valid)throw Error("unmounted");valid=false;}));
    assert.equal(signatures,0);
    await assert.rejects(()=>client.createOrder(input,key),{code:"COLLECTION_ACCESS_REQUIRED"});
  }finally{global.fetch=original;}
});

test("connection failures reserve order recovery instructions for order creation, not merchant edits or reads",async()=>{
  const original=global.fetch;let failedRequests=0;
  global.fetch=async(url)=>{
    if(String(url).endsWith("/session"))return Response.json({address,network:"testnet",csrf:"collection-csrf",expiresAt:Date.now()+900000});
    failedRequests++;throw new TypeError("Failed to fetch");
  };
  try{
    const client=new CollectionClient();await client.restore(address,"testnet");
    const previous={id:"merchant",name:"Café",address,network:"testnet" as const,defaultMode:"MXN" as const,version:0};
    await assert.rejects(()=>client.saveMerchant({name:"Café",defaultMode:"USDC"},previous),error=>{
      assert.match((error as Error).message,/cambios/);
      assert.match((error as Error).message,/Cobrar/);
      assert.doesNotMatch((error as Error).message,/Recupera el mismo cobro/);return true;
    });
    await assert.rejects(()=>client.orders(),error=>{
      assert.doesNotMatch((error as Error).message,/Recupera el mismo cobro/);return true;
    });
    await assert.rejects(()=>client.createOrder(input,key),error=>{
      assert.match((error as Error).message,/Recupera el mismo cobro/);return true;
    });
    assert.equal(failedRequests,3);client.dispose();
  }finally{global.fetch=original;}
});

test("pending create continuation preserves one key/body across reload and is scoped by wallet",()=>{
  const values=new Map<string,string>();const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);},removeItem:(k:string)=>{values.delete(k);}};
  const scope=`testnet:${address}`;
  const intent={key,input};saveCollectionIntent(storage,scope,intent);
  assert.deepEqual(readCollectionIntent(storage,scope),intent);
  assert.equal(readCollectionIntent(storage,"mainnet:"+address),null);
  assert.throws(()=>saveCollectionIntent(storage,scope,{key:"22222222-2222-4222-8222-222222222222",input:{...input,mxnAmount:"200"}}),{code:"COLLECTION_PENDING"});
  clearCollectionIntent(storage,scope,key);assert.equal(readCollectionIntent(storage,scope),null);
  values.set("copby-collection-intent:"+scope,'{"key":"invalid"}');assert.throws(()=>readCollectionIntent(storage,scope),{code:"COLLECTION_STORAGE_INVALID"});
});

test("unavailable browser storage blocks creation continuation instead of pretending it is saved",()=>{
  const storage={getItem:()=>null,setItem:()=>{throw Error("storage denied");},removeItem:()=>undefined};
  assert.throws(()=>saveCollectionIntent(storage,"testnet:"+address,{key,input}),{code:"COLLECTION_STORAGE_UNAVAILABLE"});
});
