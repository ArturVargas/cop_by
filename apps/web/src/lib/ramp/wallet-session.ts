import { randomBytes,randomUUID } from "node:crypto";
import { Keypair,StrKey } from "@stellar/stellar-sdk";
import type { RampCodec } from "./codec";
import { RampError } from "./errors";
import { readBytes } from "./body";
import type { RampDatabase } from "./repository";
import type { RampNetwork } from "./types";
export type WalletChallenge={id:string;address:string;message:string;expiresAt:number};
export type WalletSession={address:string;network:RampNetwork;origin:string;appId:string;environment:string;expiresAt:number;csrf:string};
export interface ChallengeStore {put(value:WalletChallenge):Promise<boolean>;get(id:string):Promise<WalletChallenge|null>;consume(id:string,now:number):Promise<boolean>}
export class D1ChallengeStore implements ChallengeStore {
 constructor(private readonly db:RampDatabase,private readonly codec:RampCodec){}
 async put(c:WalletChallenge){const walletHash=this.codec.fingerprintParts("wallet-challenge",[c.address]);const created=c.expiresAt-300000;
  const row=await this.db.prepare(`INSERT INTO ramp_wallet_challenges (id,wallet_hash,encrypted_data,created_at,expires_at) VALUES (?1,?2,?3,?4,?5)
   ON CONFLICT(wallet_hash) DO UPDATE SET id=excluded.id,encrypted_data=excluded.encrypted_data,created_at=excluded.created_at,expires_at=excluded.expires_at WHERE ramp_wallet_challenges.created_at<=?6 RETURNING id`).bind(c.id,walletHash,this.codec.encrypt(c,"wallet-challenge",c.id),created,c.expiresAt,created-30000).first();return row!==null;}
 async get(id:string){const row=await this.db.prepare("SELECT encrypted_data FROM ramp_wallet_challenges WHERE id=?1").bind(id).first();return row?this.codec.decrypt<WalletChallenge>(String(row.encrypted_data),"wallet-challenge",id):null;}
 async consume(id:string,now:number){return !!await this.db.prepare("DELETE FROM ramp_wallet_challenges WHERE id=?1 AND expires_at>?2 RETURNING id").bind(id,now).first();}
}
type Account={id:string;thresholds:{low_threshold:number;med_threshold:number;high_threshold:number};signers:{key:string;type:string;weight:number}[]};
type Config={origin:string;network:RampNetwork;appId:string;environment:string;now?:()=>number;loadAccount?:(network:RampNetwork,address:string)=>Promise<Account>};
function denied():never{throw new RampError("WALLET_PROOF_INVALID","No pudimos verificar la cuenta. Confirma el acceso de nuevo.",401);}
async function account(network:RampNetwork,address:string):Promise<Account>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const result=await fetch(`${network==="mainnet"?"https://horizon.stellar.org":"https://horizon-testnet.stellar.org"}/accounts/${address}`,{cache:"no-store",redirect:"manual",signal:controller.signal});if(!result.ok)denied();return JSON.parse(new TextDecoder().decode(await readBytes(result,131072))) as Account;}
 catch(error){if(error instanceof RampError)throw error;throw new RampError("WALLET_LOOKUP_FAILED","No pudimos consultar tu cuenta Stellar. Reintenta.",502,true);}finally{clearTimeout(timer);}
}
export class WalletSessions {
 constructor(private readonly store:ChallengeStore,private readonly codec:RampCodec,readonly config:Config){}
 private now(){return this.config.now?.()??Date.now();}
 private message(address:string,id:string,expiresAt:number){return `COP By wallet access\nOrigin: ${this.config.origin}\nApp: ${this.config.appId}\nEnvironment: ${this.config.environment}\nNetwork: ${this.config.network}\nAccount: ${address}\nNonce: ${id}\nExpires: ${new Date(expiresAt).toISOString()}\nThis signature grants temporary access to your payment history and payment setup. It does not send funds.`;}
 async challenge(address:string){
  if(!StrKey.isValidEd25519PublicKey(address))throw new RampError("INVALID_WALLET","Selecciona una cuenta Stellar válida.");
  const id=randomUUID(),expiresAt=this.now()+300000;
  const message=this.message(address,id,expiresAt);
  const value={id,address,message,expiresAt};if(!await this.store.put(value))throw new RampError("WALLET_CHALLENGE_LIMIT","Espera 30 segundos antes de confirmar el acceso de nuevo.",429,true);return value;
 }
 async verify(proof:{id:string;publicKey:string;signature:string}){
  if(!/^[\da-f-]{36}$/i.test(proof.id)||!StrKey.isValidEd25519PublicKey(proof.publicKey)||!/^[-A-Za-z0-9+/]{86}==$/.test(proof.signature))denied();
  const challenge=await this.store.get(proof.id);if(!challenge||challenge.expiresAt<=this.now()||challenge.message!==this.message(challenge.address,challenge.id,challenge.expiresAt))denied();
  const signature=Buffer.from(proof.signature,"base64"),message=Buffer.from(challenge.message,"utf8");
  // Pinned to @cavos/kit 0.6.1 prefixedMessageBytes; do not verify unprefixed user text.
  const bytes=Buffer.concat([Buffer.from(`Cavos Signed Message:\n${message.length}\n`),message]);
  if(signature.length!==64||!Keypair.fromPublicKey(proof.publicKey).verify(bytes,signature))denied();
  const state=await (this.config.loadAccount??account)(this.config.network,challenge.address);
  const threshold=Math.max(1,state.thresholds?.low_threshold,state.thresholds?.med_threshold,state.thresholds?.high_threshold);
  if(state.id!==challenge.address||!Number.isSafeInteger(threshold)||!state.signers?.some(s=>s.type==="ed25519_public_key"&&s.key===proof.publicKey&&Number.isSafeInteger(s.weight)&&s.weight>=threshold))denied();
  if(!await this.store.consume(challenge.id,this.now()))denied();
  const session:WalletSession={address:challenge.address,network:this.config.network,origin:this.config.origin,appId:this.config.appId,environment:this.config.environment,expiresAt:this.now()+900000,csrf:randomBytes(32).toString("hex")};
  return {session,cookie:Buffer.from(this.codec.encrypt(session,"wallet-session",this.config.origin)).toString("base64url")};
 }
 read(cookie:string):WalletSession {
  try{if(cookie.length>4096)denied();const session=this.codec.decrypt<WalletSession>(Buffer.from(cookie,"base64url").toString(),"wallet-session",this.config.origin);
   if(session.origin!==this.config.origin||session.network!==this.config.network||session.appId!==this.config.appId||session.environment!==this.config.environment||!StrKey.isValidEd25519PublicKey(session.address)||session.expiresAt<=this.now()||session.expiresAt>this.now()+900000||!/^[a-f0-9]{64}$/.test(session.csrf))denied();return session;
  }catch{denied();}
 }
 customer(session:WalletSession){return `wallet_${session.network}_${session.address}`;}
}
