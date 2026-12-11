import test from "node:test";
import assert from "node:assert/strict";
import {rememberCollectionReturn,takeCollectionReturn} from "./auth-return";
test("login returns only to a fresh permitted role route, once",()=>{
 const items=new Map<string,string>(),storage={getItem:(k:string)=>items.get(k)??null,setItem:(k:string,v:string)=>{items.set(k,v);},removeItem:(k:string)=>{items.delete(k);}};
 rememberCollectionReturn(storage,"/collections/operator",1000);assert.equal(takeCollectionReturn(storage,2000),"/collections/operator");assert.equal(takeCollectionReturn(storage,2000),null);
 for(const path of ["https://evil.test","//evil.test","/collections/operator?next=evil","/activity"]){rememberCollectionReturn(storage,path,1000);assert.equal(takeCollectionReturn(storage,2000),null);}
 rememberCollectionReturn(storage,"/collections/pay",1000);assert.equal(takeCollectionReturn(storage,601001),null);
});
