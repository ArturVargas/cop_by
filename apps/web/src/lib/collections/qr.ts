import { randomUUID } from "node:crypto";
import { RampError } from "../ramp/errors";
import type { RampCodec } from "../ramp/codec";
import type { D1CollectionRepository } from "./repository";
import { CollectionService, collectionOwner } from "./service";
import { PeyClient, parseBankInput } from "./pey/client";
import type { CollectionBank, CollectionIdentity, CollectionQr } from "./types";

export class CollectionQrService {
  constructor(private readonly repository:D1CollectionRepository,private readonly service:CollectionService,private readonly codec:RampCodec,private readonly pey:PeyClient,private readonly now=Date.now) {}
  bank(identity: CollectionIdentity) { return this.repository.bank(collectionOwner(identity)); }
  async registerBank(identity: CollectionIdentity, body: unknown): Promise<CollectionBank> {
    this.pey.assertConfigured();
    const input=parseBankInput(body), owner=collectionOwner(identity), merchant=await this.service.merchant(identity);
    if (!merchant) throw new RampError("MERCHANT_NOT_FOUND","Crea tu comercio antes de registrar su cuenta.",404);
    const requestHash=this.codec.fingerprintParts("collection-bank-register-v1",[input]);
    const pending:CollectionBank={id:randomUUID(),owner,merchantId:merchant.id,input,requestHash,providerId:null,codiStatus:null,checkedAt:null,state:"registering",version:0,updatedAt:this.now()};
    if (!await this.repository.insertBank(pending)) {
      const old=await this.repository.bank(owner);
      if (!old || old.requestHash!==requestHash) throw new RampError("BANK_ACCOUNT_LOCKED","Este comercio ya tiene otra solicitud de cuenta. Revisa su estado antes de cambiarla.",409);
      return old;
    }
    let next:CollectionBank;
    try { const result=await this.pey.registerBank(input); next={...pending,providerId:result.id,codiStatus:result.codiStatus,state:"registered",version:1,updatedAt:this.now()}; }
    catch (error) { next={...pending,state:error instanceof RampError && error.code==="PEY_REQUEST_REJECTED"?"rejected":"unknown",version:1,updatedAt:this.now()}; }
    if (!await this.repository.saveBank(next,0)) throw new RampError("REVISION_CONFLICT","Actualiza el estado de la cuenta del comercio.",409);
    return next;
  }
  async refreshBank(identity: CollectionIdentity) {
    const old=await this.bank(identity);
    if (!old?.providerId) throw new RampError("BANK_ACCOUNT_NOT_FOUND","No hay una cuenta registrada que podamos consultar. Revisa la solicitud con soporte.",404);
    const result=await this.pey.bank(old.providerId);
    if (result.clabe!==old.input.clabe || result.name!==old.input.name || result.entity!==old.input.entity || old.input.taxId && result.taxId!==old.input.taxId) throw new RampError("PEY_BANK_MISMATCH","Los datos de Pey no coinciden con la cuenta registrada del comercio.",502);
    const next:CollectionBank={...old,state:"registered",codiStatus:result.codiStatus,checkedAt:this.now(),version:old.version+1,updatedAt:this.now()};
    if (!await this.repository.saveBank(next,old.version)) throw new RampError("REVISION_CONFLICT","El estado de la cuenta cambió. Actualiza de nuevo.",409);
    return next;
  }
  async issue(identity: CollectionIdentity, id: string): Promise<CollectionQr> {
    const order=await this.service.order(identity,id);
    if (!['open','reserved'].includes(order.state) || order.expiresAt<=this.now()) throw new RampError("COLLECTION_EXPIRED","Este cobro ya no está disponible.",409);
    const existing=await this.repository.qr(id); if(existing) return existing;
    let providerId:string|undefined;
    if(order.destination.kind==="codi") {
      this.pey.assertConfigured();
      const bank=await this.bank(identity);
      if(!bank || bank.id!==order.destination.bankAccountId || bank.state!=="registered" || bank.codiStatus!=="ACTIVE" || !bank.providerId || bank.checkedAt===null || bank.checkedAt<this.now()-60_000) throw new RampError("BANK_ACCOUNT_NOT_READY","Actualiza el estado de la cuenta CoDi antes de generar el QR.",409);
      providerId=bank.providerId;
      if(Math.floor((order.expiresAt-this.now())/1000)<360) throw new RampError("COLLECTION_EXPIRED","Quedan menos de 6 minutos. Crea otro cobro CoDi.",409);
    }
    const pending:CollectionQr={id:randomUUID(),orderId:id,owner:order.owner,state:"creating",digest:null,providerId:null,payload:null,version:0,updatedAt:this.now()};
    if(!await this.repository.insertQr(pending)) return (await this.repository.qr(id))!;
    let next:CollectionQr;
    try {
      const result=providerId ? await this.pey.createQr({bankAccountId:providerId,mxnCents:order.mxnCents,concept:order.concept,expiration:Math.floor((order.expiresAt-this.now())/1000),orderId:id}) : {id:null,qrString:`copby:collection:${id}`};
      next={...pending,state:"ready",providerId:result.id,payload:result.qrString,digest:this.codec.fingerprintParts("collection-qr-payload-v1",[result.qrString]),version:1,updatedAt:this.now()};
    } catch(error) { next={...pending,state:error instanceof RampError && error.code==="PEY_REQUEST_REJECTED"?"rejected":"unknown",version:1,updatedAt:this.now()}; }
    if(!await this.repository.saveQr(next,0)) throw new RampError("REVISION_CONFLICT","Actualiza el estado del QR antes de compartirlo.",409);
    return next;
  }
  async resolve(identity: CollectionIdentity, payload: string) {
    collectionOwner(identity);
    if(typeof payload!=="string" || !payload || Buffer.byteLength(payload)>8192) throw new RampError("UNKNOWN_COLLECTION_QR","Este QR no corresponde a un cobro registrado en COP By.",404);
    const qr=await this.repository.qrByDigest(this.codec.fingerprintParts("collection-qr-payload-v1",[payload]));
    if(!qr || qr.payload!==payload) throw new RampError("UNKNOWN_COLLECTION_QR","Este QR no corresponde a un cobro registrado en COP By.",404);
    const order=await this.repository.order(qr.orderId);
    if(!order || order.network!==identity.network) throw new RampError("UNKNOWN_COLLECTION_QR","Este QR no corresponde a la red de tu wallet.",404);
    if(!["open","reserved"].includes(order.state) || order.expiresAt<=this.now()) throw new RampError("COLLECTION_EXPIRED","Este cobro ya no está disponible.",409);
    return order;
  }
}
