import { randomUUID } from "node:crypto";
import type { RampDatabase } from "../ramp/repository";
import type { RampCodec } from "../ramp/codec";
import { probeFail, type ProbeRun, type ProbeConfig } from "./escrow-probe";
export class EscrowProbeRepository {
 constructor(private readonly db:RampDatabase,private readonly codec:RampCodec){}
 private decode(row:Record<string,unknown>){
  const value=this.codec.decrypt<ProbeRun>(String(row.encrypted_data),"escrow-probe",String(row.id));
  if(value.id!==row.id||value.payer!==row.payer||value.version!==row.version)throw Error("Probe snapshot mismatch");return value;
 }
 async read(payer:string){const row=await this.db.prepare("SELECT * FROM collection_escrow_probes WHERE payer=?1").bind(payer).first();return row?this.decode(row):null;}
 async open(config:ProbeConfig){
  const value:ProbeRun={id:randomUUID(),payer:config.payer,operator:config.operator,contractId:null,version:0,steps:[],createdAt:Date.now(),wasmHash:config.wasmHash,factoryWasmHash:config.factoryWasmHash??null,treasury:config.treasury,temporaryTreasury:!!config.temporaryTreasury};
  const row=await this.db.prepare("INSERT INTO collection_escrow_probes(payer,id,version,encrypted_data) VALUES(?1,?2,0,?3) ON CONFLICT(payer) DO NOTHING RETURNING *").bind(value.payer,value.id,this.codec.encrypt(value,"escrow-probe",value.id)).first();
  return row?this.decode(row):(await this.read(config.payer))!;
 }
 async save(value:ProbeRun){
  const next={...value,version:value.version+1};
  const row=await this.db.prepare("UPDATE collection_escrow_probes SET version=?1,encrypted_data=?2 WHERE payer=?3 AND id=?4 AND version=?5 RETURNING *").bind(next.version,this.codec.encrypt(next,"escrow-probe",next.id),value.payer,value.id,value.version).first();
  if(!row)probeFail("Otro paso está en curso. Actualiza la misma prueba.","ESCROW_PROBE_BUSY");return this.decode(row);
 }
}
