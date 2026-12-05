import assert from "node:assert/strict";
import test from "node:test";
import * as guards from "./wallet-signing-guard";
test("logout invalidates signing immediately while the session DELETE is still pending",async()=>{
 const capture=(guards as any).walletSigningGuard,logout=(guards as any).logoutWallet;assert.equal(typeof capture,"function");assert.equal(typeof logout,"function");
 const guard=capture();guard();let release!:()=>void;let signedOut=false;
 const pending=logout(()=>new Promise<void>(resolve=>{release=resolve;}),()=>{signedOut=true;});
 assert.throws(guard,/cuenta|sesión/i);assert.equal(signedOut,false);release();await pending;assert.equal(signedOut,true);capture()();
});
