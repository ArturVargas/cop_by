import { randomUUID } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";
import { RampError } from "../ramp/errors";
import { amountToUnits, validateIdempotencyKey } from "../ramp/domain";
import type { RampCodec } from "../ramp/codec";
import type { CollectionIdentity, Merchant, CollectionOrder, CollectionDestination } from "./types";
import type { D1CollectionRepository } from "./repository";
import { peyMxnAmount } from "./pey/client";

export function collectionOwner(identity: CollectionIdentity) {
  if (!identity || !StrKey.isValidEd25519PublicKey(identity.address) || !["testnet","mainnet"].includes(identity.network)) throw new RampError("INVALID_WALLET", "Confirma tu cuenta Stellar.");
  return `wallet_${identity.network}_${identity.address}`;
}
function settings(input: { name: string; defaultMode: string }) {
  if (typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 100 || /[\u0000-\u001f\u007f]/.test(input.name) || !["USDC","MXN"].includes(input.defaultMode)) throw new RampError("INVALID_MERCHANT", "Revisa el nombre y la forma de recibir del comercio.");
  return { name: input.name.trim(), defaultMode: input.defaultMode as Merchant["defaultMode"] };
}
export class CollectionService {
  constructor(readonly repository: D1CollectionRepository, private readonly codec: RampCodec, private readonly now = Date.now, private readonly autoMxn = false) {}
  merchant(identity: CollectionIdentity) { return this.repository.merchant(collectionOwner(identity)); }
  async createMerchant(identity: CollectionIdentity, input: { name: string; defaultMode: string }) {
    const owner = collectionOwner(identity), values = settings(input);
    const result = await this.repository.insertMerchant({ id: randomUUID(), owner, ...identity, ...values, version: 0, updatedAt: this.now() });
    if (result) return result;
    const existing = await this.repository.merchant(owner);
    if (existing && existing.name === values.name && existing.defaultMode === values.defaultMode) return existing;
    throw new RampError("MERCHANT_EXISTS", "Ya tienes un comercio. Actualiza su configuración.", 409);
  }
  async updateMerchant(identity: CollectionIdentity, id: string, version: number, input: { name: string; defaultMode: string }) {
    const current = await this.merchant(identity);
    if (!current || current.id !== id) throw new RampError("MERCHANT_NOT_FOUND", "No encontramos tu comercio.", 404);
    if (!Number.isSafeInteger(version) || current.version !== version) throw new RampError("REVISION_CONFLICT", "La configuración cambió. Actualiza antes de guardar.", 409);
    const value = { ...current, ...settings(input), version: version + 1, updatedAt: this.now() };
    if (!await this.repository.saveMerchant(value, version)) throw new RampError("REVISION_CONFLICT", "La configuración cambió. Actualiza antes de guardar.", 409);
    return value;
  }
  async createOrder(identity: CollectionIdentity, key: string, input: { mxnAmount: string; concept: string; expiresInMinutes: number; merchantVersion:number }) {
    const owner = collectionOwner(identity); validateIdempotencyKey(key);
    const cents = amountToUnits(input.mxnAmount, 2);
    if (cents <= 0n || typeof input.concept !== "string" || !input.concept.trim() || input.concept.trim().length > 100 || /[\u0000-\u001f\u007f]/.test(input.concept) || !Number.isInteger(input.expiresInMinutes) || input.expiresInMinutes < 1 || input.expiresInMinutes > 60) throw new RampError("INVALID_COLLECTION", "Revisa el monto, concepto y vigencia del cobro.");
    if (!Number.isSafeInteger(input.merchantVersion) || input.merchantVersion<0) throw new RampError("INVALID_REVISION", "Actualiza la configuración del comercio.");
    const requestHash = this.codec.fingerprintParts("collection-create-v1", [cents.toString(), input.concept.trim(), input.expiresInMinutes, input.merchantVersion]);
    const replay = (value: CollectionOrder) => { if (value.requestHash !== requestHash) throw new RampError("IDEMPOTENCY_CONFLICT", "Este intento ya tiene otros datos. Actualiza el cobro.", 409); return value; };
    const existing = await this.repository.byKey(owner, key); if (existing) return replay(existing);
    const merchant = await this.merchant(identity);
    if (!merchant) throw new RampError("MERCHANT_NOT_FOUND", "Crea tu comercio antes de cobrar.", 404);
    if (merchant.version!==input.merchantVersion) throw new RampError("REVISION_CONFLICT", "La configuración cambió. Revisa cómo recibir antes de crear el cobro.",409);
    const now = this.now();
    let destination: CollectionDestination={kind:"stellar",address:identity.address};
    if (merchant.defaultMode === "MXN") {
      if (this.autoMxn && cents !== 100n) throw new RampError("DEMO_AMOUNT_REQUIRED", "En esta demo el cobro CoDi es de $1 MXN.",400);
      const bank=await this.repository.bank(owner);
      if (!bank || bank.state!=="registered" || bank.codiStatus!=="ACTIVE" || bank.checkedAt===null || bank.checkedAt<now-60_000 || bank.checkedAt>now+5000) throw new RampError("BANK_ACCOUNT_NOT_READY", "Actualiza y activa la cuenta del comercio en CoDi antes de cobrar en pesos.", 409);
      // Reserve one minute to issue a QR with Pey's minimum 360-second expiration.
      if (input.expiresInMinutes<7 || input.concept.trim().length>40) throw new RampError("INVALID_CODI_QR","Usa un concepto de hasta 40 caracteres y al menos 7 minutos para crear el cobro CoDi.");
      peyMxnAmount(cents.toString());
      destination={kind:"codi",bankAccountId:bank.id,revision:0};
    }
    const terms = { merchantId: merchant.id, merchantName: merchant.name, merchantVersion: merchant.version, owner, network: identity.network, mode: merchant.defaultMode, destination, mxnCents: cents.toString(), concept: input.concept.trim(), createdAt: now, expiresAt: now + input.expiresInMinutes * 60_000 };
    const value: CollectionOrder = { ...terms, id: randomUUID(), idempotencyKey: key, requestHash, termsHash: this.codec.fingerprintParts("collection-terms-v1", [terms]), state: "open", version: 0, payer: null, escrowId: null, actor: owner, updatedAt: now };
    const created = await this.repository.insertOrder(value, merchant.version); if (created) return created;
    const concurrent = await this.repository.byKey(owner, key); if (concurrent) return replay(concurrent);
    throw new RampError("REVISION_CONFLICT", "La configuración cambió. Revisa el cobro antes de crearlo.", 409);
  }
  async order(identity: CollectionIdentity, id: string) {
    const value = await this.repository.order(id);
    if (!value || value.owner !== collectionOwner(identity)) throw new RampError("ORDER_NOT_FOUND", "No encontramos este cobro.", 404);
    return value;
  }
  orders(identity: CollectionIdentity) { return this.repository.orders(collectionOwner(identity)); }
}
