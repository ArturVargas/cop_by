import { randomUUID } from "node:crypto";
import { RampError } from "../ramp/errors";
import type { RampCodec } from "../ramp/codec";
import type { D1CollectionRepository } from "./repository";
import { CollectionService, collectionOwner } from "./service";
import { PeyClient, parseBankInput } from "./pey/client";
import type { CollectionBank, CollectionIdentity, CollectionQr, CollectionOrder } from "./types";

export class CollectionQrService {
  constructor(private readonly repository:D1CollectionRepository,private readonly service:CollectionService,private readonly codec:RampCodec,private readonly pey:PeyClient,private readonly now=Date.now) {}
  bank(identity: CollectionIdentity) { return this.repository.bank(collectionOwner(identity)); }
  async linkBank(identity:CollectionIdentity,providerId:string,body:unknown):Promise<CollectionBank>{
    this.pey.assertConfigured();
    const input=parseBankInput(body),owner=collectionOwner(identity),merchant=await this.service.merchant(identity);
    if(!merchant)throw new RampError("MERCHANT_NOT_FOUND","Crea tu comercio antes de vincular su cuenta.",404);
    const canonical=await this.pey.bank(providerId);
    if(canonical.clabe!==input.clabe||canonical.name!==input.name||canonical.entity!==input.entity||input.taxId&&canonical.taxId!==input.taxId)throw new RampError("PEY_BANK_MISMATCH","Los datos no coinciden con la cuenta de Pey. Revisa el identificador, titular y CLABE.",422);
    const requestHash=this.codec.fingerprintParts("collection-bank-link-v1",[providerId,input]);
    const value:CollectionBank={id:randomUUID(),owner,merchantId:merchant.id,input,requestHash,providerId,codiStatus:canonical.codiStatus,checkedAt:this.now(),state:"registered",version:0,updatedAt:this.now()};
    if(await this.repository.insertLinkedBank(value))return value;
    const old=await this.bank(identity);
    if(old?.requestHash===requestHash&&old.providerId===providerId)return this.refreshBank(identity);
    throw new RampError("BANK_ACCOUNT_LOCKED","No pudimos vincular esta cuenta al comercio. Revisa la asociación existente con soporte.",409);
  }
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
    return this.refreshBankForOwner(collectionOwner(identity));
  }
  private async refreshBankForOwner(owner: string) {
    const old=await this.repository.bank(owner);
    if (!old?.providerId) throw new RampError("BANK_ACCOUNT_NOT_FOUND","No hay una cuenta registrada que podamos consultar. Revisa la solicitud con soporte.",404);
    const result=await this.pey.bank(old.providerId);
    if (result.clabe!==old.input.clabe || result.name!==old.input.name || result.entity!==old.input.entity || old.input.taxId && result.taxId!==old.input.taxId) {
      // A definitive mismatch must revoke the previous ACTIVE observation too.
      for(let attempt=0;attempt<3;attempt++) {
        const current=await this.repository.bank(owner);if(!current)break;
        if(await this.repository.saveBank({...current,state:"rejected",codiStatus:"ERROR",checkedAt:null,version:current.version+1,updatedAt:this.now()},current.version))break;
      }
      throw new RampError("PEY_BANK_MISMATCH","Los datos de Pey no coinciden con la cuenta registrada del comercio.",502);
    }
    const next:CollectionBank={...old,state:"registered",codiStatus:result.codiStatus,checkedAt:this.now(),version:old.version+1,updatedAt:this.now()};
    if (!await this.repository.saveBank(next,old.version)) throw new RampError("REVISION_CONFLICT","El estado de la cuenta cambió. Actualiza de nuevo.",409);
    return next;
  }
  private async eligible(order: CollectionOrder | null, refreshStale=false): Promise<{order: CollectionOrder; providerId?: string}> {
    if (!order || !['open','reserved'].includes(order.state) || order.expiresAt<=this.now()) throw new RampError("COLLECTION_EXPIRED","Este cobro ya no está disponible.",409);
    if (order.destination.kind!=="codi") return {order};

    const bank=await this.repository.bank(order.owner);
    const now=this.now();
    if (bank?.id===order.destination.bankAccountId && bank.state==="registered" && bank.codiStatus==="ACTIVE" && bank.providerId && bank.checkedAt!==null && bank.checkedAt<=now+5000) {
      if (bank.checkedAt>=now-60_000) return {order,providerId:bank.providerId};
      if (refreshStale) {
        await this.refreshBankForOwner(order.owner);
        return this.eligible(await this.repository.order(order.id));
      }
    }
    throw new RampError("BANK_ACCOUNT_NOT_READY","Actualiza el estado de la cuenta CoDi antes de compartir el cobro.",409);
  }
  private async visible(value: CollectionQr) {
    const order=await this.repository.order(value.orderId);
    let shareable=false;
    if(order) { try { await this.eligible(order);shareable=value.state==="ready"; } catch(error) { if(!(error instanceof RampError))throw error; } }
    return {...value,payload:shareable?value.payload:null,shareable};
  }
  async read(identity: CollectionIdentity,id: string) {
    await this.service.order(identity,id);
    const value=await this.repository.qr(id);return value?this.visible(value):null;
  }
  async issue(identity: CollectionIdentity, id: string): Promise<CollectionQr & {shareable:boolean}> {
    const order=await this.service.order(identity,id);
    const {providerId}=await this.eligible(order);
    const existing=await this.repository.qr(id); if(existing) return this.visible(existing);
    const expiration=Math.floor((order.expiresAt-this.now())/1000);
    if(order.destination.kind==="codi") {
      this.pey.assertConfigured();
      if(expiration<360) throw new RampError("COLLECTION_EXPIRED","Quedan menos de 6 minutos. Crea otro cobro CoDi.",409);
    }
    const pending:CollectionQr={id:randomUUID(),orderId:id,owner:order.owner,state:"creating",digest:null,providerId:null,payload:null,version:0,updatedAt:this.now()};
    if(!await this.repository.insertQr(pending,order,this.now())) {
      const concurrent=await this.repository.qr(id);if(concurrent)return this.visible(concurrent);
      await this.eligible(await this.service.order(identity,id));
      throw new RampError("COLLECTION_EXPIRED","El cobro cambió antes de generar el QR. Actualiza su estado.",409);
    }
    let next:CollectionQr;
    try {
      const result=providerId ? await this.pey.createQr({bankAccountId:providerId,mxnCents:order.mxnCents,concept:order.concept,expiration,orderId:id}) : {id:null,qrString:`copby:collection:${id}`};
      next={...pending,state:"ready",providerId:result.id,payload:result.qrString,digest:this.codec.fingerprintParts("collection-qr-payload-v1",[result.qrString]),version:1,updatedAt:this.now()};
    } catch(error) { next={...pending,state:error instanceof RampError && error.code==="PEY_REQUEST_REJECTED"?"rejected":"unknown",version:1,updatedAt:this.now()}; }
    if(!await this.repository.saveQr(next,0)) throw new RampError("REVISION_CONFLICT","Actualiza el estado del QR antes de compartirlo.",409);
    return this.visible(next);
  }
  async resolve(identity: CollectionIdentity, payload: string) {
    collectionOwner(identity);
    if(typeof payload!=="string" || !payload || Buffer.byteLength(payload)>8192) throw new RampError("UNKNOWN_COLLECTION_QR","Este QR no corresponde a un cobro registrado en COP By.",404);
    const qr=await this.repository.qrByDigest(this.codec.fingerprintParts("collection-qr-payload-v1",[payload]));
    if(!qr || qr.payload!==payload) throw new RampError("UNKNOWN_COLLECTION_QR","Este QR no corresponde a un cobro registrado en COP By.",404);
    const order=await this.repository.order(qr.orderId);
    if(!order || order.network!==identity.network) throw new RampError("UNKNOWN_COLLECTION_QR","Este QR no corresponde a la red de tu wallet.",404);
    return (await this.eligible(order,true)).order;
  }
  async renewFundedQr(order: CollectionOrder) {
    const bank = await this.refreshBankForOwner(order.owner);
    if (order.destination.kind !== "codi" || bank.id !== order.destination.bankAccountId ||
        bank.merchantId !== order.merchantId || bank.state !== "registered" || bank.codiStatus !== "ACTIVE" || !bank.providerId) {
      throw new RampError("BANK_ACCOUNT_NOT_READY", "La cuenta CoDi original del comercio no está activa.", 409);
    }
    return this.pey.createQr({bankAccountId:bank.providerId,mxnCents:order.mxnCents,concept:order.concept,expiration:900,orderId:order.id});
  }
}
