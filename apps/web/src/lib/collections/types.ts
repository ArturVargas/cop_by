import type { RampNetwork } from "../ramp/types";
import type { BankInput, BankStatus } from "./pey/client";

export type CollectionIdentity = { address: string; network: RampNetwork };
export type SettlementMode = "USDC" | "MXN";
export type Merchant = {
  id: string; owner: string; address: string; network: RampNetwork;
  name: string; defaultMode: SettlementMode; version: number; updatedAt: number;
};
export type CollectionState = "draft" | "open" | "reserved" | "funding_pending" | "funded" | "settling" | "release_pending" | "paid" | "cancelled" | "expired" | "recovery_required" | "refund_pending" | "refunded";
export type CollectionDestination = { kind: "stellar"; address: string } | { kind: "codi"; bankAccountId: string; revision: number };
export type CollectionOrder = {
  id: string; merchantId: string; merchantName: string; merchantVersion: number;
  owner: string; network: RampNetwork; mode: SettlementMode; destination: CollectionDestination;
  mxnCents: string; concept: string; state: CollectionState; version: number;
  idempotencyKey: string; requestHash: string; termsHash: string;
  payer: string | null; escrowId: string | null; actor: string;
  createdAt: number; updatedAt: number; expiresAt: number;
  bankReceivedAt?: number;
};
export type CollectionBank = {
  id:string; merchantId:string; owner:string; requestHash:string; input:BankInput;
  providerId:string|null; codiStatus:BankStatus|null; checkedAt:number|null;
  state:"registering"|"registered"|"unknown"|"rejected"; version:number; updatedAt:number;
};
export type CollectionQr = {
  id:string; orderId:string; owner:string; state:"creating"|"ready"|"unknown"|"rejected";
  digest:string|null; providerId:string|null; payload:string|null; version:number; updatedAt:number;
};
