import { Account, MuxedAccount, Networks, StrKey, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { STELLAR_USDC_MAINNET } from "@/lib/cavos-config";
import { amountToUnits, unitsToAmount } from "../domain";
import { RampError } from "../errors";
import type { FundingAttempt, FundingInstructions, RampNetwork, RampOperation } from "../types";

type PodsFunding = Extract<FundingInstructions, {kind:"stellar_xdr"}>;
type PodsXdrInput = {unsignedXdr:string; originAddress:string; destination:string; amount:string; expiresAt:string};
function invalid():never { throw new RampError("INVALID_FUNDING", "No pudimos verificar las instrucciones Stellar de Pods.", 409); }
function classicAddress(origin:string):string {
  if (StrKey.isValidEd25519PublicKey(origin)) return origin;
  if (StrKey.isValidMed25519PublicKey(origin)) return MuxedAccount.fromAddress(origin,"0").baseAccount().accountId();
  return invalid();
}
function inspect(input:PodsXdrInput, now:number): {funding:PodsFunding; transaction:Transaction} {
  try {
    if (typeof input.unsignedXdr!=="string" || input.unsignedXdr.length>32768 || !StrKey.isValidMed25519PublicKey(input.destination)) return invalid();
    const source=classicAddress(input.originAddress), amount=amountToUnits(input.amount,7), deadline=Date.parse(input.expiresAt);
    if(amount<=0n || !Number.isFinite(now) || !Number.isFinite(deadline) || deadline<=now) return invalid();
    // Unsigned XDR has no network identifier; bind the Circle issuer and hash to PUBLIC.
    const tx=TransactionBuilder.fromXDR(input.unsignedXdr,Networks.PUBLIC);
    if(!(tx instanceof Transaction) || tx.toEnvelope().switch().name!=="envelopeTypeTx" || tx.toXDR()!==input.unsignedXdr || tx.signatures.length!==0 || tx.source!==source || tx.operations.length!==1 || BigInt(tx.sequence)<=0n || tx.tx.ext().switch()!==0 || tx.toEnvelope().v1().tx().cond().switch().name!=="precondTime") return invalid();
    const op=tx.operations[0], bounds=tx.timeBounds;
    if(op.type!=="payment" || op.source!==undefined && op.source!==source || op.destination!==input.destination || op.asset.isNative() || op.asset.code!=="USDC" || op.asset.issuer!==STELLAR_USDC_MAINNET.issuer || amountToUnits(op.amount,7)!==amount || tx.memo.type!=="id") return invalid();
    if(!bounds || BigInt(bounds.minTime)>BigInt(Math.floor(now/1000)) || BigInt(bounds.maxTime)<=BigInt(Math.floor(now/1000)) || BigInt(bounds.maxTime)>BigInt(Math.floor(deadline/1000))) return invalid();
    const fee=BigInt(tx.fee);
    // A single classic payment may spend at most 0.1 XLM on network fees.
    if(fee<100n || fee>1_000_000n) return invalid();
    return {funding:{kind:"stellar_xdr",network:"mainnet",sourceAddress:source,originAddress:input.originAddress,destination:input.destination,amount:unitsToAmount(amount,7),assetCode:"USDC",assetIssuer:STELLAR_USDC_MAINNET.issuer,unsignedXdr:input.unsignedXdr,networkFee:unitsToAmount(fee,7)},transaction:tx};
  } catch(error) { if(error instanceof RampError && error.code==="INVALID_FUNDING") throw error; return invalid(); }
}
export function inspectPodsXdr(input:PodsXdrInput, now=Date.now()):PodsFunding { return inspect(input,now).funding; }

export function preparePodsFunding(operation:RampOperation, account:Account, spendableUsdc:string, nativeBalance:string, network:RampNetwork, now=Date.now()):FundingAttempt {
  const quote=operation.quote, funding=quote?.funding;
  if(operation.provider!=="pods" || operation.request.provider!=="pods" || network!=="mainnet" || operation.request.network!==network || funding?.kind!=="stellar_xdr" || funding.network!==network || funding.originAddress!==operation.request.sourceAddress) return invalid();
  const {funding:verified,transaction}=inspect({unsignedXdr:funding.unsignedXdr,originAddress:operation.request.sourceAddress,destination:funding.destination,amount:quote!.sourceAmount,expiresAt:quote!.expiresAt},now);
  if(funding.sourceAddress!==verified.sourceAddress || funding.assetCode!==verified.assetCode || funding.assetIssuer!==verified.assetIssuer || funding.networkFee!==verified.networkFee || amountToUnits(funding.amount,7)!==amountToUnits(verified.amount,7) || amountToUnits(operation.request.amount,7)!==amountToUnits(verified.amount,7) || account.accountId()!==verified.sourceAddress || BigInt(transaction.sequence)!==BigInt(account.sequenceNumber())+1n) return invalid();
  const expiry=Number(transaction.timeBounds!.maxTime)*1000;
  if(!Number.isSafeInteger(expiry) || expiry<=now+10000) return invalid();
  if(amountToUnits(spendableUsdc,7)<amountToUnits(verified.amount,7)) throw new RampError("INSUFFICIENT_USDC","Tu saldo USDC no cubre el depósito de Pods.",422);
  if(amountToUnits(nativeBalance,7)<amountToUnits(verified.networkFee,7)) throw new RampError("INSUFFICIENT_XLM","Tu cuenta necesita XLM disponible para la comisión de red de Pods.",422);
  return {unsignedXdr:funding.unsignedXdr,hash:transaction.hash().toString("hex"),expiresAt:new Date(expiry).toISOString(),reviewRevision:"",source:verified.sourceAddress,network,submission:"horizon"};
}
